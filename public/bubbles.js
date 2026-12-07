/* Regions use image-relative coordinates so resize and auto-align preserve their targets. */
(()=>{
 const stage=$('.preview-stage'),preview=$('#preview'),tools=$('.drawing-tools');
 const panel=document.createElement('section');panel.id='annotation-bubble';panel.hidden=true;panel.setAttribute('role','dialog');panel.setAttribute('aria-label','Edit annotation');
 panel.innerHTML='<textarea id="bubble-text" aria-label="Annotation note" placeholder="Describe your edit. Type @ to point at a region" maxlength="10000"></textarea><div class="region-actions"><button type="button" data-reference>⊕ Reference</button><span class="region-reference-name"></span><button type="button" data-delete aria-label="Delete annotation">♲</button><button type="button" data-bubble-send aria-label="Save annotation">✓</button><button type="button" data-bubble-close aria-label="Close annotation">×</button></div><p class="region-error" role="status" hidden></p>';
 document.body.append(panel);
 const svg=path=>'<svg viewBox="0 0 24 24" width="18" height="18" fill="none" stroke="currentColor" stroke-width="1.6" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">'+path+'</svg>';
 panel.querySelector('[data-delete]').innerHTML=svg('<path d="M4 7h16M9 7V4h6v3M6 7l1 13h10l1-13M10 11v5m4-5v5"/>');
 panel.querySelector('[data-bubble-send]').innerHTML=svg('<path d="m5 12 4 4L19 6"/>');
 panel.querySelector('[data-reference]').innerHTML=svg('<path d="M14 3H6a3 3 0 0 0-3 3v12a3 3 0 0 0 3 3h12a3 3 0 0 0 3-3v-8M18 2v6m-3-3h6M3 16l5-5 4 4 4-3 5 5"/>')+'Reference';

 const layer=document.createElement('div');layer.id='annotation-regions';$('#image-wrap').append(layer);
 const entry=document.createElement('button');entry.id='annotation-entry';entry.type='button';entry.innerHTML=svg('<path d="M4 9V4h5m6 0h5v5M4 15v5h5m6 0h5v-5"/>')+'<span>Annotate</span>';entry.setAttribute('aria-pressed','false');$('.canvas-readout').insertBefore(entry,$('#preview-play'));
 tools.hidden=true;$('#annotate').hidden=true;
 let selected=null,box=null,context='',drag=null,busy=false,reference=null;
 const key=()=>`${state.selected}/${asset()?.version}/${state.frame}`;
 const clamp=v=>Math.max(0,Math.min(1,v));
 const point=e=>{const r=preview.getBoundingClientRect();return {x:clamp((e.clientX-r.left)/r.width),y:clamp((e.clientY-r.top)/r.height)};};
 const relevant=()=>state.notes.filter(n=>n.asset_id===state.selected&&n.version===asset()?.version&&n.frame===asset()?.frames[state.frame]?.name&&n.pin);
 function close(){panel.hidden=true;selected=null;box=null;reference=null;if(typeof mentions!=='undefined')mentions.hidden=true;paint();}
 function error(message){const el=panel.querySelector('.region-error');el.textContent=message;el.hidden=!message;}
 function position(){if(panel.hidden||!box)return;const r=preview.getBoundingClientRect(),w=panel.offsetWidth,h=panel.offsetHeight;panel.style.left=Math.max(12,Math.min(innerWidth-w-12,r.left+box.x*r.width))+'px';const bottom=r.top+(box.y+(box.height||0))*r.height+18;panel.style.top=Math.max(12,Math.min(innerHeight-h-12,bottom))+'px';}
 function open(n,p){selected=n?.id||null;box={...p};context=key();panel.hidden=false;error('');$('#bubble-text').value=n?.body||$('#note-body').value;reference=n?.reference_images?.[0]||null;panel.querySelector('.region-reference-name').textContent=reference?.name||'';paint();position();$('#bubble-text').focus({preventScroll:true});}
 function paint(){
  layer.replaceChildren();const items=relevant().map(n=>({n,p:n.id===selected?box:n.pin}));if(!selected&&state.pin)items.push({n:null,p:box||state.pin});
  items.forEach(({n,p},i)=>{if(!p)return;const el=document.createElement('div');el.className='annotation-region'+((n?.id===selected||!n)?' active':'');Object.assign(el.style,{left:p.x*100+'%',top:p.y*100+'%',width:(p.width||0)*100+'%',height:(p.height||0)*100+'%'});el.dataset.noteId=n?.id||'';
   const marker=document.createElement('button');marker.type='button';marker.className='region-marker';marker.textContent=i+1;marker.setAttribute('aria-label',`Annotation ${i+1}: ${n?.body||'New note'}`);el.append(marker);
   if(p.width)for(const corner of ['nw','ne','sw','se']){const handle=document.createElement('button');handle.type='button';handle.className='region-handle '+corner;handle.dataset.corner=corner;handle.setAttribute('aria-label','Resize '+corner+' corner');el.append(handle);}
   el.onpointerdown=e=>{if(e.button!==0||busy)return;e.stopPropagation();e.preventDefault();if(n&&['queued','in_progress'].includes(n.status)){open(n,p);error('Unqueue this note before changing its region.');return;}if((n?n.id!==selected:selected!==null)||panel.hidden)open(n,p);const start=point(e);drag={start,origin:{...box},corner:e.target.dataset.corner,move:true,target:[...layer.children].find(x=>x.dataset.noteId===(n?.id||''))};layer.setPointerCapture(e.pointerId);};
   el.onpointermove=move;el.onpointerup=finish;el.onpointercancel=cancel;
   marker.onkeydown=e=>{if(e.key==='Enter'||e.key===' '){e.preventDefault();open(n,p);}if(e.key.startsWith('Arrow')&&box&&(n?.id===selected||!n)){e.preventDefault();const step=e.shiftKey?.02:.005;box.x=Math.max(0,Math.min(1-(box.width||0),box.x+(e.key==='ArrowRight'?step:e.key==='ArrowLeft'?-step:0)));box.y=Math.max(0,Math.min(1-(box.height||0),box.y+(e.key==='ArrowDown'?step:e.key==='ArrowUp'?-step:0)));sync();paint();position();}};
   layer.append(el);
  });
 }
 function sync(){if(!selected)state.pin={...box};}
 function move(e){if(!drag)return;e.preventDefault();const p=point(e),o=drag.origin;
  if(drag.move&&!drag.corner){box={...o,x:Math.max(0,Math.min(1-(o.width||0),o.x+p.x-drag.start.x)),y:Math.max(0,Math.min(1-(o.height||0),o.y+p.y-drag.start.y))};}
  else {const fixed=drag.corner?{x:drag.corner.includes('w')?o.x+o.width:o.x,y:drag.corner.includes('n')?o.y+o.height:o.y}:drag.start;box={x:Math.min(fixed.x,p.x),y:Math.min(fixed.y,p.y),width:Math.max(.005,Math.abs(p.x-fixed.x)),height:Math.max(.005,Math.abs(p.y-fixed.y))};box.width=Math.min(box.width,1-box.x);box.height=Math.min(box.height,1-box.y);}
  sync();const el=drag.target;Object.assign(el.style,{left:box.x*100+'%',top:box.y*100+'%',width:(box.width||0)*100+'%',height:(box.height||0)*100+'%'});position();
 }
 function finish(){if(!drag)return;drag=null;sync();if(panel.hidden)open(null,box);else{paint();position();}}
 function cancel(){if(!drag)return;box=drag.origin;drag=null;sync();paint();}
 layer.onpointermove=move;layer.onpointerup=finish;layer.onpointercancel=cancel;
 entry.onclick=()=>{const next=!state.annotating;window.WorkoutViewer.stopDrawing();state.annotating=next;entry.setAttribute('aria-pressed',String(state.annotating));stage.classList.toggle('region-creating',state.annotating);};
 preview.onclick=null;
 preview.addEventListener('pointerdown',e=>{if(!state.annotating||e.button!==0||busy)return;if(state.pin&&$('#note-body').value.trim()){open(null,state.pin);return;}e.preventDefault();const p=point(e);selected=null;box={...p,width:.005,height:.005};state.pin=box;paint();drag={start:p,origin:{...box},target:layer.lastElementChild};preview.setPointerCapture(e.pointerId);panel.hidden=true;});
 preview.addEventListener('pointermove',move);preview.addEventListener('pointerup',finish);preview.addEventListener('pointercancel',cancel);
 const previousPlace=placePin;placePin=function(x,y){previousPlace(x,y);open(null,state.pin);};
 const mentions=document.createElement('div');mentions.className='region-mentions';mentions.hidden=true;panel.append(mentions);
 function updateMentions(){const input=$('#bubble-text'),at=input.value.slice(0,input.selectionStart).match(/@$/);mentions.hidden=!at;if(!at)return;mentions.replaceChildren();relevant().forEach((n,i)=>{const b=document.createElement('button');b.type='button';b.textContent='@'+(i+1)+' '+n.body.slice(0,45);b.onclick=()=>{const pos=input.selectionStart;input.setRangeText(String(i+1),pos,pos,'end');if(!selected)$('#note-body').value=input.value;mentions.hidden=true;input.focus({preventScroll:true});};mentions.append(b);});if(!mentions.children.length){mentions.hidden=true;}}
 $('#bubble-text').oninput=()=>{updateMentions();if(!selected)$('#note-body').value=$('#bubble-text').value;};
 $('#bubble-text').onkeydown=e=>{if(e.key==='Enter'&&(e.ctrlKey||e.metaKey)){e.preventDefault();panel.querySelector('[data-bubble-send]').click();}};
 panel.querySelector('[data-bubble-close]').onclick=close;
 panel.querySelector('[data-delete]').onclick=async()=>{try{if(selected){const n=state.notes.find(n=>n.id===selected);if(!await window.confirmAction({title:'Remove note?',message:'Remove this annotation and its replies?',confirmLabel:'Remove',destructive:true}))return;await mutateNote(n,'remove');}else{state.pin=null;$('#note-body').value='';}close();renderFrame();}catch(e){error(e.message);}};
 const file=document.createElement('input');file.type='file';file.accept='image/png,image/jpeg,image/webp';file.hidden=true;panel.append(file);panel.querySelector('[data-reference]').onclick=()=>file.click();file.onchange=async()=>{const f=file.files[0];if(!f)return;if(f.size>8*1024*1024){error('Choose a reference smaller than 8 MB.');return;}reference={name:f.name,data:await new Promise((resolve,reject)=>{const r=new FileReader();r.onload=()=>resolve(r.result.split(',')[1]);r.onerror=reject;r.readAsDataURL(f);})};panel.querySelector('.region-reference-name').textContent=f.name;};
 panel.querySelector('[data-bubble-send]').onclick=async()=>{if(busy)return;const body=$('#bubble-text').value.trim();if(!body){error('Add a note first.');return;}busy=true;panel.querySelector('[data-bubble-send]').disabled=true;error('');try{if(selected){await mutateNote(state.notes.find(n=>n.id===selected),'edit',{body,pin:box,region_references:relevant().filter((n,i)=>new RegExp('@'+(i+1)+'(?![0-9])').test(body)).map(n=>({note_id:n.id,pin:n.pin})),...(reference?.data?{reference_images:[reference]}:{})});}else{const a=asset(),draft=window.WorkoutViewer.payload();const n=await api('/api/notes',{asset_id:a.id,version:a.version,frame:a.frames[state.frame].name,author:$('#author').value,body,pin:box,region_references:relevant().filter((n,i)=>new RegExp('@'+(i+1)+'(?![0-9])').test(body)).map(n=>({note_id:n.id,pin:n.pin})),drawing:draft?.value||null,reference_images:reference?[reference]:[],submit:false},{silent:true});noteEpoch++;state.notes.unshift(n);state.pin=null;$('#note-body').value='';window.WorkoutViewer.committed(draft?.key);}close();state.annotating=false;stage.classList.remove('region-creating');renderNotes();renderFrame();renderQueue();renderSummary();}catch(e){error(e.message);}finally{busy=false;panel.querySelector('[data-bubble-send]').disabled=false;}};
 panel.onkeydown=e=>{if(e.key==='Escape'){e.stopPropagation();close();}};
 const oldRender=renderFrame;renderFrame=function(){oldRender();entry.disabled=!asset()?.frames[state.frame];entry.setAttribute('aria-pressed',String(state.annotating));if(context!==key())close();if(!drag)paint();position();};
 window.openNoteRegion=n=>{open(n,n.pin);};
 $('#preview-play').addEventListener('click',close);
 window.addEventListener('resize',()=>{paint();position();});window.addEventListener('scroll',position,true);
})();
