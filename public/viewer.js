/* Workout-specific controller. Rendering and brush presets come from Carlos5 unchanged. */



(() => {



  const C = window.CarlosInk;



  let config = null, activeKey = '', ink = null, drag = null, tool = 'ballpoint', enabled = false, paintFrame = 0;



  const drafts = new Map();



  const stage = $('.preview-stage');



  const toolbar = document.createElement('div'); toolbar.className = 'drawing-tools'; toolbar.setAttribute('aria-label','Annotation tools');



  const icon = name => `<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.7" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">${C.ICONS[name] || C.ICONS.pen}</svg>`;
  const regenerateIcon='<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M20 7v5h-5M19.1 8a8 8 0 1 0 .5 7"/></svg>';
  const generateIcon='<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.7" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="m12 3 2.7 6.3L21 12l-6.3 2.7L12 21l-2.7-6.3L3 12l6.3-2.7L12 3ZM4 2v4M2 4h4M20 18v4M18 20h4"/></svg>';



  toolbar.innerHTML = [['ballpoint','pen','Ballpoint'],['brush','brush','Brush'],['arrow','arrow','Arrow'],['rect','rect','Box'],['ellipse','ellipse','Circle'],['eraser','eraser','Eraser']].map(([id,ic,label])=>`<button type="button" data-ink-tool="${id}" aria-label="${label}" title="${label}" aria-pressed="false">${icon(ic)}</button>`).join('') + '<span class="tool-divider"></span><input id="ink-color" type="color" value="#f5372f" aria-label="Ink color"><label>Size<input id="ink-size" type="range" min="2" max="40" value="12"></label><label>Opacity<input id="ink-opacity" type="range" min="10" max="100" value="100"></label>' + `<button id="ink-undo" aria-label="Undo drawing" title="Undo">${icon('undo')}</button><button id="ink-redo" aria-label="Redo drawing" title="Redo">${icon('redo')}</button>`; // od-ignore: original Carlos5 annotation ink default, not UI color



  stage.before(toolbar);
  const drawingActions=document.createElement('span');drawingActions.className='drawing-session-actions';
  drawingActions.innerHTML='<button type="button" id="ink-save">Save drawing</button><button type="button" id="ink-close" aria-label="Close draw-over" title="Close draw-over">×</button>';
  toolbar.append(drawingActions);
  $('#ink-save').onclick=()=>document.getElementById('note-'+noteUI.drawing?.id)?.querySelector('[data-action="draw"]')?.click();
  $('#ink-close').onclick=async()=>{
    finish();
    const drawing=window.WorkoutViewer.payload();
    if(drawing&&!await window.confirmAction({title:'Discard drawing changes?',message:'Close draw-over without saving your changes? The saved note and drawing will be kept.',confirmLabel:'Discard changes',destructive:true}))return;
    noteUI.drawing=null;window.WorkoutViewer.finishNoteDrawing(drawing?.key||activeKey);renderNotes();
  };
  document.addEventListener('keydown',e=>{if(e.key==='Escape'&&!toolbar.hidden&&!document.querySelector('dialog[open]')){e.preventDefault();e.stopImmediatePropagation();$('#ink-close').click();}},true);




  $('#annotate').textContent = 'Pin'; $('#annotate').setAttribute('aria-label','Add pin'); toolbar.append($('#annotate'));



  const guide = document.createElement('div');guide.className='viewer-safe';stage.append(guide);



  const overlay=document.createElement('div');overlay.className='saved-ink';stage.append(overlay);



  const canvas=document.createElement('canvas');canvas.id='drawing-canvas';canvas.tabIndex=-1;canvas.setAttribute('aria-label','Annotation drawing surface');stage.append(canvas);



  const footer=document.createElement('div');footer.className='canvas-readout';stage.after(footer);const resolutionLabel=document.createElement('span');footer.append(resolutionLabel);



  const strip=$('.preview-toolbar');strip.classList.add('thumbnail-strip');



  const play=document.createElement('button');play.id='preview-play';play.type='button';play.setAttribute('aria-label','Play A/B preview at 1.2 fps');play.title='Play A/B preview · 1.2 fps';play.setAttribute('aria-pressed','false');footer.append(play);

  const animation=document.createElement('div');animation.className='animation-preview';animation.hidden=true;stage.append(animation);

  let playbackRequest=0,playbackTick=0,playing=false,playbackContext='',playLoading=false,playRelease=null;

  const decodedImages=new Map(),readyImages=new Map();

  function decodedImage(url){

    if(!decodedImages.has(url)){

      const im=new Image();im.alt='';im.src=url;

      let timeout;const job=Promise.race([im.decode().then(()=>{readyImages.set(url,im);if(asset()?.frames.some(f=>f?.url===url))requestAnimationFrame(()=>render());return im;}),new Promise((_,reject)=>timeout=setTimeout(()=>reject(Error('Image loading timed out')),12000))]).finally(()=>clearTimeout(timeout)).catch(e=>{decodedImages.delete(url);throw e;});

      decodedImages.set(url,job);

      if(decodedImages.size>12)decodedImages.delete(decodedImages.keys().next().value);

    }return decodedImages.get(url);

  }

  const playbackKey=()=>`${state.selected}/${state.frame}/${asset()?.frames.map(f=>f?.url).join('|')}/${state.view}`;

  function playIcon(){play.innerHTML=`<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.7" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">${playing?'<path d="M9 5v14M15 5v14"/>':'<path d="m8 5 11 7-11 7Z"/>'}</svg><span>${playing?'Pause Animation':'Preview Animation'}</span>`;play.setAttribute('aria-pressed',String(playing));play.setAttribute('aria-label',playing?'Pause Animation':'Preview Animation');}

  function stopPlayback(){playRelease?.();playRelease=null;playLoading=false;play.removeAttribute('aria-busy');playbackRequest++;cancelAnimationFrame(playbackTick);playing=false;animation.hidden=true;animation.replaceChildren();stage.classList.remove('playing-preview');playIcon();}

  const previewNotice=document.createElement('div');previewNotice.className='preview-notice';previewNotice.hidden=true;previewNotice.setAttribute('role','status');previewNotice.setAttribute('aria-live','polite');document.body.append(previewNotice);let noticeTimer;
  function hidePreviewNotice(){clearTimeout(noticeTimer);previewNotice.hidden=true;}
  document.addEventListener('pointerdown',event=>{if(!play.contains(event.target)&&!previewNotice.contains(event.target))hidePreviewNotice();});
  document.addEventListener('keydown',event=>{if(event.key==='Escape')hidePreviewNotice();});
  window.addEventListener('resize',hidePreviewNotice);window.addEventListener('scroll',hidePreviewNotice,true);
  play.onclick=async()=>{

    if(playing||playLoading){stopPlayback();return;}

    const frames=asset()?.frames;hidePreviewNotice();
    if(!frames?.[0]||!frames?.[1]){
      const first=state.frame===1?1:0;
      playbackContext=playbackKey();playing=true;playIcon();
      animation.dataset.frame=String(first);
      // Run the shared clock for pose references while retaining the current artwork.
      const start=performance.now();let shown=first;
      const tick=now=>{if(!playing)return;const index=(first+Math.floor((now-start)/(1000/1.2)))%2;if(index!==shown){animation.dataset.frame=String(index);shown=index;}playbackTick=requestAnimationFrame(tick);};tick(start);
      return;
    }

    const request=++playbackRequest,context=playbackKey();playLoading=true;play.setAttribute('aria-busy','true');

    // Keep the current frame visible while decoding; only the button is busy.
    const release=null;

    try{

      const images=await Promise.all(frames.slice(0,2).map(f=>decodedImage(f.url)));

      if(request!==playbackRequest||context!==playbackKey())return;

      const first=state.frame===1?1:0;
      playbackContext=context;images.forEach((img,i)=>{if(config)applyFit(img,pairedFit(img));img.style.visibility=i===first?'visible':'hidden';});animation.replaceChildren(...images);animation.dataset.frame=String(first);animation.hidden=false;stage.classList.add('playing-preview');playing=true;playIcon();

      document.querySelector('[data-bubble-close]')?.click();

      const start=performance.now();let shown=first;

      const tick=now=>{if(!playing)return;const index=(first+Math.floor((now-start)/(1000/1.2)))%2;if(index!==shown){images.forEach((img,i)=>img.style.visibility=i===index?'visible':'hidden');animation.dataset.frame=String(index);shown=index;}playbackTick=requestAnimationFrame(tick);};tick(start);

    }catch(error){fail('Preview could not load both images.');}finally{release?.();playLoading=false;play.removeAttribute('aria-busy');play.disabled=false;}

  };

  playIcon();document.addEventListener('visibilitychange',()=>{if(document.hidden)stopPlayback();});



  const warnings=document.createElement('div');warnings.className='canvas-warnings';strip.append(warnings);



  const tabs=document.createElement('div');tabs.className='detail-tabs';tabs.setAttribute('role','tablist');tabs.innerHTML='<button id="versions-tab" role="tab" aria-selected="true" aria-controls="history">Versions</button><button id="properties-tab" role="tab" aria-selected="false" aria-controls="brief">Description</button><button id="recipe-tab" role="tab" aria-selected="false" aria-controls="recipe-panel">Recipe</button>';



  $('#brief').before(tabs);$('#history').setAttribute('role','tabpanel');$('#history').setAttribute('aria-labelledby','versions-tab');$('#brief').setAttribute('role','tabpanel');$('#brief').setAttribute('aria-labelledby','properties-tab');$('#brief').hidden=true;



  const recipePanel=document.createElement('section');recipePanel.id='recipe-panel';recipePanel.hidden=true;recipePanel.setAttribute('role','tabpanel');recipePanel.setAttribute('aria-labelledby','recipe-tab');$('#brief').after(recipePanel);

  $('#history').querySelector('h3')?.remove();



  tabs.querySelectorAll('button').forEach((button,index)=>{button.onclick=()=>{tabs.querySelectorAll('button').forEach(b=>b.setAttribute('aria-selected',String(b===button)));$('#history').hidden=index!==0;$('#brief').hidden=index!==1;recipePanel.hidden=index!==2;};button.onkeydown=e=>{if(['ArrowLeft','ArrowRight'].includes(e.key)){e.preventDefault();const next=tabs.querySelectorAll('button')[(index+(e.key==='ArrowRight'?1:2))%3];next.click();next.focus();}};});



  const key=()=>`${state.selected}/${asset()?.version}/${state.frame}`;



  const currentDraft=()=>drafts.get(activeKey);



  function paint(box){



    if(!box || !ink)return;



    const [x0,y0,x1,y1]=[Math.max(0,box[0]),Math.max(0,box[1]),Math.min(canvas.width,box[2]),Math.min(canvas.height,box[3])].map(Math.round);



    if(x1>x0&&y1>y0)canvas.getContext('2d').putImageData(new ImageData(ink.renderRectRGBA8(x0,y0,x1,y1),x1-x0,y1-y0),x0,y0);



  }



  function replay(){



    const draft=currentDraft();if(!draft)return;



    ink=new C.BrushEngine(draft.width,draft.height);canvas.width=draft.width;canvas.height=draft.height;



    for(const rec of draft.strokes){ink.beginStroke(rec,rec.pts[0]);for(let i=1;i<rec.pts.length;i+=64)ink.addPoints(rec.pts.slice(i,i+64));ink.endStroke();}



    paint(ink.inkBox);updateUndo();



  }



  const edits=new Map();

  const editStack=()=>{if(!edits.has(key()))edits.set(key(),{undo:[],redo:[]});return edits.get(key());};

  function recordEdit(action){const s=editStack();s.undo.push(action);s.redo=[];updateUndo();}

  function updateUndo(){const s=editStack();$('#ink-undo').disabled=!s.undo.some(a=>!a.valid||a.valid());$('#ink-redo').disabled=!s.redo.length;}

  function undoEdit(){if(drag)finish();const s=editStack();let a;while((a=s.undo.pop())){if(a.valid&&!a.valid())continue;a.undo();s.redo.push(a);break;}updateUndo();}

  function redoEdit(){const s=editStack(),a=s.redo.pop();if(a){a.redo();s.undo.push(a);}updateUndo();}

  document.addEventListener('keydown',e=>{if(!(e.ctrlKey||e.metaKey)||e.altKey||!['library','spirits','poses'].includes(state.view)||document.querySelector('dialog[open]'))return;const target=e.target;if(target.closest('input,textarea,[contenteditable=true]')&&!(target.id==='bubble-text'&&!target.value))return;if(e.key.toLowerCase()==='z'){e.preventDefault();e.shiftKey?redoEdit():undoEdit();}else if(e.key.toLowerCase()==='y'){e.preventDefault();redoEdit();}});



  function setTool(next){document.querySelector('.inspection-draw')?.setAttribute('aria-pressed','true');tool=next;enabled=true;state.annotating=false;$('#annotate').setAttribute('aria-pressed','false');canvas.classList.add('drawing-enabled');toolbar.querySelectorAll('[data-ink-tool]').forEach(b=>b.setAttribute('aria-pressed',String(b.dataset.inkTool===tool)));}



  toolbar.querySelectorAll('[data-ink-tool]').forEach(b=>b.onclick=()=>{if(tool===b.dataset.inkTool && enabled){enabled=false;canvas.classList.remove('drawing-enabled');b.setAttribute('aria-pressed','false');}else setTool(b.dataset.inkTool);});



  $('#annotate').addEventListener('click',()=>{document.querySelector('.inspection-draw')?.setAttribute('aria-pressed','false');enabled=false;canvas.classList.remove('drawing-enabled');toolbar.querySelectorAll('[data-ink-tool]').forEach(b=>b.setAttribute('aria-pressed','false'));});



  $('#ink-undo').onclick=undoEdit;



  $('#ink-redo').onclick=redoEdit;



  function point(e,t0){const r=canvas.getBoundingClientRect();return [C.r2((e.clientX-r.left)*canvas.width/r.width),C.r2((e.clientY-r.top)*canvas.height/r.height),Math.round((e.pressure||.5)*1000)/1000,Math.round((e.timeStamp-t0)*10)/10];}



  function flush(){paintFrame=0;if(!drag||!ink)return;if(drag.shape){ink.cancelStroke();drag.rec.pts=C.shapePoints(tool,drag.start,drag.end,drag.rec.pxScale,+$('#ink-size').value/C.SIZE_REF);ink.beginStroke(drag.rec,drag.rec.pts[0]);ink.addPoints(drag.rec.pts.slice(1));}else if(drag.queue.length){ink.addPoints(drag.queue);drag.queue=[];}paint(ink.takeBatchBox());}



  canvas.onpointerdown=e=>{



    if(!enabled||!asset()?.frames[state.frame]||!ink||e.button!==0||drag)return;



    e.preventDefault();canvas.focus({preventScroll:true});canvas.setPointerCapture(e.pointerId);const pxScale=canvas.width/canvas.getBoundingClientRect().width;const shape=C.SHAPE_TOOLS.has(tool);



    const rec={tool,brush:{...C.BRUSHES[shape?'shape':tool]},color:C.hexToRgb($('#ink-color').value),erase:tool==='eraser',sizeMult:C.r4((+$('#ink-size').value/C.SIZE_REF)*pxScale),flowMult:tool==='eraser'?1:+$('#ink-opacity').value/100,isPen:e.pointerType==='pen',seed:(Math.random()*0x7fffffff)|0,pxScale:C.r4(pxScale),raw:shape,pts:[]};



    const pt=point(e,e.timeStamp);drag={rec,shape,start:pt,end:pt,t0:e.timeStamp,queue:[]};if(!shape){rec.pts.push(pt);ink.beginStroke(rec,pt);paint(ink.takeBatchBox());}



  };



  canvas.onpointermove=e=>{if(!drag)return;const samples=e.getCoalescedEvents?.()||[];for(const ev of samples.length?samples:[e]){const pt=point(ev,drag.t0);if(drag.shape)drag.end=pt;else{drag.rec.pts.push(pt);drag.queue.push(pt);}}if(!paintFrame)paintFrame=requestAnimationFrame(flush);};



  function finish(){if(!drag)return;cancelAnimationFrame(paintFrame);flush();ink.endStroke();paint(ink.takeBatchBox());const d=currentDraft(),rec=drag.rec;d.strokes.push(rec);d.redo=[];drag=null;recordEdit({valid:()=>d.strokes.includes(rec),undo:()=>{d.strokes.splice(d.strokes.indexOf(rec),1);replay();},redo:()=>{d.strokes.push(rec);replay();}});}



  canvas.onpointerup=finish;canvas.onpointercancel=()=>{if(drag){cancelAnimationFrame(paintFrame);ink.cancelStroke();drag=null;replay();}};



  const boundsCache=window.WorkoutAutoalign?.createCache('bounds')||new Map();
  const alignCache=window.WorkoutAutoalign?.createCache('pairs')||new Map();
  let alignmentReady=false;Promise.all([boundsCache.ready,alignCache.ready]).then(()=>{alignmentReady=true;render();});
  window.addEventListener('pagehide',()=>{boundsCache.flush?.();alignCache.flush?.();});
  const alignLabel=document.createElement('label');alignLabel.className='autoalign-control';
  alignLabel.innerHTML='<input type="checkbox" checked> Auto-align<span class="align-progress" aria-hidden="true"></span>';
  resolutionLabel.after(alignLabel);const alignToggle=alignLabel.querySelector('input');
  alignToggle.checked=localStorage.getItem('workout-autoalign')!=='off';
  alignToggle.onchange=()=>{localStorage.setItem('workout-autoalign',alignToggle.checked?'on':'off');stopPlayback();render();};
  let imageFit=null;

  function artworkBounds(im){

    const cached=boundsCache.get(im.src);if(cached)return cached;

    const w=im.naturalWidth,h=im.naturalHeight,probe=document.createElement('canvas');

    const ratio=Math.min(1,1024/Math.max(w,h));probe.width=Math.max(1,Math.round(w*ratio));probe.height=Math.max(1,Math.round(h*ratio));

    const ctx=probe.getContext('2d',{willReadFrequently:true});ctx.drawImage(im,0,0,probe.width,probe.height);

    let bounds=[0,0,w,h];

    try{

      const {data}=ctx.getImageData(0,0,probe.width,probe.height),pw=probe.width,ph=probe.height;

      const bg=i=>data[i+3]<24||(data[i]>242&&data[i+1]>242&&data[i+2]>242);

      const corners=[0,(pw-1)*4,(ph-1)*pw*4,(pw*ph-1)*4];

      if(corners.every(bg)){

        let l=pw,t=ph,r=-1,b=-1,count=0;

        for(let y=0;y<ph;y++)for(let x=0;x<pw;x++){if(!bg((y*pw+x)*4)){l=Math.min(l,x);t=Math.min(t,y);r=Math.max(r,x);b=Math.max(b,y);count++;}}

        if(count>4){l=Math.max(0,l-2);t=Math.max(0,t-2);r=Math.min(pw,r+3);b=Math.min(ph,b+3);bounds=[l/pw*w,t/ph*h,r/pw*w,b/ph*h];}

      }

    }catch(error){return bounds;/* Retry transient image/canvas failures next time. */}

    boundsCache.set(im.src,bounds);return bounds;

  }

  function fitArtwork(im){

    const [l,t,r,b]=artworkBounds(im),w=config.main.width,h=config.main.height,m=config.safety_margin/100;

    const scale=Math.min(w*(1-2*m)/(r-l),h*(1-2*m)/(b-t));

    return {x:w/2-(l+r)/2*scale,y:h/2-(t+b)/2*scale,width:im.naturalWidth*scale,height:im.naturalHeight*scale};

  }

  function pairedFit(im){
    const w=config.main.width,h=config.main.height;
    if(!alignToggle.checked){const scale=Math.min(w/im.naturalWidth,h/im.naturalHeight);return {x:(w-im.naturalWidth*scale)/2,y:(h-im.naturalHeight*scale)/2,width:im.naturalWidth*scale,height:im.naturalHeight*scale};}
    const pair=asset()?.frames.slice(0,2).map(f=>readyImages.get(f?.url)).filter(Boolean)||[];
    const ready=pair.length?pair:[im],boxes=ready.map(image=>window.ChloePairFit.bounds(image)),fit=window.ChloePairFit.fit(boxes,config.safety_margin/100);
    alignLabel.classList.remove('matching');alignLabel.title='Both images fitted together with the same transform';
    return {x:fit.x*w,y:fit.y*h,width:w*fit.z,height:h*fit.z};
  }

  function applyFit(element,fit){Object.assign(element.style,{inset:'auto',left:fit.x/config.main.width*100+'%',top:fit.y/config.main.height*100+'%',width:fit.width/config.main.width*100+'%',height:fit.height/config.main.height*100+'%',transform:'none'});}

  function conformity(){

    if(!config)return;const im=$('#preview'),frame=asset()?.frames[state.frame],w=config.main.width,h=config.main.height;

    stage.style.aspectRatio=`${w} / ${h}`;guide.style.inset=`${config.safety_margin}%`;resolutionLabel.textContent=`${w} × ${h}`;warnings.replaceChildren();warnings.hidden=true;

    imageFit=null;alignLabel.title='Fit both images and align reliable matching regions';alignToggle.disabled=!frame||!im.complete||!im.naturalWidth;alignLabel.classList.remove('matching');if(alignToggle.disabled)return;

    imageFit=pairedFit(im);applyFit($('#image-wrap'),imageFit);

  }



  const recipeEdits=new Map(),recipeSaves=new Map();

  const recipePicker=document.createElement('dialog');recipePicker.id='recipe-picker';document.body.append(recipePicker);

  function recipeImage(ref){const settings=globalSettings||config;const arts=ref.category==='chloe'?settings?.artworks:settings?.keyart_collections?.[ref.category];return (ref.kind==='Character'?arts?.find(Boolean):arts?.find(a=>a?.reference_id===ref.id))?.url;}

  function recipePicture(ref){const url=recipeImage(ref);return `<span class="ingredient-picture">${url?`<img src="${escape(url)}" alt="${escape(ref.name)}">`:'<span class="muted">No reference yet</span>'}</span>`;}

  function renderRecipe(){

    const a=asset(),frame=a?.frames[state.frame];if(!a||!config)return;

    const frameName=frame?.name||`${state.frame+1}.png`;

    const recipeKey=key(),refs=(globalSettings||config).reference_assets||[],edit=recipeEdits.get(recipeKey),ids=edit?.ids||a.properties?.[frameName]?.recipe||[],readOnly=a.historical;

    recipePanel.innerHTML=`<div class="ingredient-grid">${ids.map(id=>refs.find(r=>r.id===id)).filter(Boolean).map(ref=>`<article class="ingredient-card"><button class="ingredient-open" data-reference="${escape(ref.id)}" aria-label="Preview ${escape(ref.name)}">${recipePicture(ref)}<span class="ingredient-caption"><strong>${escape(ref.name)}</strong><small>${escape(ref.kind)}</small></span></button></article>`).join('')}<button class="ingredient-add" aria-label="Add ingredient" ${readOnly||edit?.saving?'disabled':''}>+</button></div><div class="recipe-save-status muted" role="status">${edit?.saving?'Saving…':edit?.error?'Could not save. <button id="retry-recipe">Retry</button>':''}</div>`;

    const persist=next=>{

      const change={ids:next,saving:true};recipeEdits.set(recipeKey,change);renderRecipe();

      const job=(recipeSaves.get(a.id)||Promise.resolve()).catch(()=>{}).then(async()=>{

        try{const base=state.assets.find(x=>x.id===a.id);const result=await api(`/api/assets/${encodeURIComponent(a.id)}/properties`,{expected:base.property_revision,frame:frameName,recipe:next,author:$('#author').value}, {silent:true});const current=state.assets.find(x=>x.id===a.id)||base;current.property_revision=result.expected;current.properties=current.properties||{};current.properties[frameName]={...(current.properties[frameName]||{}),recipe:next};recipeEdits.delete(recipeKey);}

        catch(error){change.saving=false;change.error=true;}

        if(key()===recipeKey)renderRecipe();

      });recipeSaves.set(a.id,job);

    };

    recipePanel.querySelectorAll('[data-reference]').forEach(b=>{

      const ref=refs.find(r=>r.id===b.dataset.reference);

      b.onclick=()=>{const dialog=document.createElement('dialog');dialog.className='recipe-image-preview';dialog.innerHTML=`<header><div class="recipe-preview-title"><strong>${escape(ref.name)}</strong><span>${escape(ref.kind)}</span></div><button aria-label="Close asset preview">×</button></header>${recipeImage(ref)?`<img src="${escape(recipeImage(ref))}" alt="${escape(ref.name)}">`:'<p>No reference yet</p>'}`;document.body.append(dialog);dialog.querySelector('button').onclick=()=>dialog.close();dialog.onclose=()=>dialog.remove();dialog.showModal();};

      b.oncontextmenu=e=>{e.preventDefault();if(readOnly||edit?.saving)return;document.querySelector('.recipe-context')?.remove();const menu=document.createElement('div');menu.className='recipe-context';menu.setAttribute('role','menu');const remove=document.createElement('button');remove.textContent='Remove';remove.setAttribute('role','menuitem');menu.append(remove);document.body.append(menu);menu.style.left=Math.max(8,Math.min(e.clientX,innerWidth-190))+'px';menu.style.top=Math.max(8,Math.min(e.clientY,innerHeight-52))+'px';const close=()=>{menu.remove();document.removeEventListener('pointerdown',outside);};const outside=ev=>{if(!menu.contains(ev.target))close();};document.addEventListener('pointerdown',outside);menu.onkeydown=ev=>{if(ev.key==='Escape'){close();b.focus();}};remove.onclick=async()=>{close();if(await window.confirmAction({title:'Remove ingredient?',message:`Remove ${ref.name} from Image ${'AB'[state.frame]}'s recipe?`,confirmLabel:'Remove',destructive:true}))persist(ids.filter(id=>id!==ref.id));};remove.focus();};

    });

    $('#retry-recipe')?.addEventListener('click',()=>persist(ids));

    recipePanel.querySelector('.ingredient-add').onclick=()=>{

      recipePicker.innerHTML='<div class="recipe-picker-heading"><strong>Add ingredient</strong><button aria-label="Close ingredient picker" id="close-recipe-picker">&#215;</button></div><input type="search" aria-label="Search ingredients" placeholder="Search assets"><div class="ingredient-grid"></div>';

      const draw=()=>{const query=recipePicker.querySelector('input').value.toLowerCase();recipePicker.querySelector('.ingredient-grid').innerHTML=refs.filter(r=>!ids.includes(r.id)&&(r.name+' '+r.kind).toLowerCase().includes(query)).map(ref=>`<button class="ingredient-card ingredient-open" data-add="${escape(ref.id)}">${recipePicture(ref)}<span class="ingredient-caption"><strong>${escape(ref.name)}</strong><small>${escape(ref.kind)}</small></span></button>`).join('');recipePicker.querySelectorAll('[data-add]').forEach(b=>b.onclick=()=>{recipePicker.close();persist([...ids,b.dataset.add]);});};

      recipePicker.querySelector('input').oninput=draw;$('#close-recipe-picker').onclick=()=>recipePicker.close();draw();recipePicker.showModal();

    };

  }



  const descriptionEditing=new Set();

  function properties(){

    const a=asset();if(!a)return;

    const pose=a.asset_type==='pose';
    $('#properties-tab').textContent=pose?'Prompts':'Description';
    if(pose){
      const old=$('#pose-prompt-a');
      if(old?.dataset.key===a.id&&(!old.disabled||old.dataset.revision===a.property_revision))return;
      $('#brief').innerHTML='<div class="description-editor">'+['1.png','2.png'].map((f,i)=>'<label class="property-label" for="pose-prompt-'+('ab'[i])+'">Image '+('AB'[i])+' Prompt</label><textarea id="pose-prompt-'+('ab'[i])+'" data-key="'+escape(a.id)+'" rows="12" readonly disabled>'+escape(a.pose_prompts?.[f]||'')+'</textarea>').join('')+'<div class="property-actions description-controls"><span role="status"></span><button data-cancel hidden>Cancel</button><button data-save class="primary">Edit</button></div></div>';
      const fields=[$('#pose-prompt-a'),$('#pose-prompt-b')],save=$('#brief [data-save]'),cancel=$('#brief [data-cancel]'),status=$('#brief [role=status]');$('#pose-prompt-a').dataset.revision=a.property_revision;let editing=false,baseline=fields.map(t=>t.value),revision=a.property_revision;
      function mode(v){editing=v;fields.forEach(t=>{t.readOnly=!v;t.disabled=!v;});save.textContent=v?'Save':'Edit';cancel.hidden=!v;}
      cancel.onclick=()=>{fields.forEach((t,i)=>t.value=baseline[i]);mode(false);};
      save.onclick=async()=>{if(!editing){revision=asset().property_revision;mode(true);return;}save.disabled=true;try{await api('/api/assets/'+encodeURIComponent(a.id)+'/properties',{expected:revision,pose_prompts:{'1.png':fields[0].value,'2.png':fields[1].value},author:$('#author').value||'Dashboard'},{silent:true});baseline=fields.map(t=>t.value);mode(false);old?.removeAttribute('data-key');$('#pose-prompt-a')?.removeAttribute('data-key');await refresh();}catch(e){status.textContent=e.message;}finally{save.disabled=false;}};
      return;
    }


    const existing=$('#frame-prompt');

    if(existing?.dataset.key===a.id){

      if(!descriptionEditing.has(a.id)){

        const values=[a.exercise_description||'',a.properties?.['1.png']?.action_description||'',a.properties?.['2.png']?.action_description||''];

        ['exercise-description','frame-prompt','frame-b-action'].forEach((id,i)=>{if($('#'+id).value!==values[i])$('#'+id).value=values[i];});

      }return;

    }

    descriptionEditing.delete(a.id);

    $('#brief').innerHTML=`<div class="description-editor"><label class="property-label" for="exercise-description">Exercise description</label><textarea id="exercise-description" rows="3" readonly disabled placeholder="Describe the exercise…">${escape(a.exercise_description||'')}</textarea><label class="property-label" for="frame-prompt">${a.asset_type==='animal_spirit'?(a.spirit_id==='spirit.bison'?'Bison action':'Monkey action'):'Image A action'}</label><textarea id="frame-prompt" data-key="${escape(a.id)}" rows="4" readonly disabled placeholder="Describe the action in Image A…">${escape(a.properties?.['1.png']?.action_description||'')}</textarea><label class="property-label" for="frame-b-action" ${a.asset_type==='animal_spirit'?'hidden':''}>Image B action</label><textarea id="frame-b-action" ${a.asset_type==='animal_spirit'?'hidden':''} rows="4" readonly disabled placeholder="Describe the action in Image B…">${escape(a.properties?.['2.png']?.action_description||'')}</textarea><div class="property-actions description-controls"><span id="property-status" role="status"></span><button id="cancel-properties" style="visibility:hidden">Cancel</button><button id="save-properties" class="primary">Edit</button></div></div>`;

    const fields=[$('#exercise-description'),$('#frame-prompt'),$('#frame-b-action')],button=$('#save-properties'),cancel=$('#cancel-properties'),status=$('#property-status');let baseline=fields.map(t=>t.value),expected=a.property_revision;

    function mode(editing){fields.forEach(t=>{t.readOnly=!editing;t.disabled=!editing;});button.textContent=editing?'Save':'Edit';cancel.style.visibility=editing?'visible':'hidden';if(editing)descriptionEditing.add(a.id);else{descriptionEditing.delete(a.id);fields[1].dataset.dirty='false';}}

    fields.forEach(t=>t.oninput=()=>fields[1].dataset.dirty='true');

    cancel.onclick=()=>{fields.forEach((t,i)=>t.value=baseline[i]);status.textContent='';mode(false);};

    button.onclick=async()=>{

      if(!descriptionEditing.has(a.id)){baseline=fields.map(t=>t.value);expected=asset().property_revision;mode(true);status.textContent='';return;}

      const values=fields.map(t=>t.value);button.disabled=true;cancel.disabled=true;fields.forEach(t=>{t.readOnly=true;t.disabled=true;});

      try{await api(`/api/assets/${encodeURIComponent(a.id)}/properties`,{expected,exercise_description:values[0],actions:{'1.png':values[1],'2.png':values[2]},author:$('#author').value||'Dashboard'},{silent:true});baseline=values;mode(false);await refresh();}

      catch(e){if(state.selected===a.id){status.textContent=e.message;mode(true);}}

      finally{button.disabled=false;cancel.disabled=false;}

    };

  }



  function render(){



    const a=asset();if(!a)return;if(playing&&playbackContext!==playbackKey())stopPlayback();play.disabled=false;if(previewNotice.dataset.asset!==a.id)hidePreviewNotice();play.hidden=a.asset_type==='animal_spirit';alignLabel.hidden=a.asset_type==='animal_spirit';const frame=a.frames[state.frame];a.frames.slice(0,2).forEach(f=>{if(f)decodedImage(f.url).catch(()=>{});});const next=key();const prior=drafts.get(next);if(config && prior && !prior.strokes.length && (prior.revision!==config.revision)){drafts.delete(next);ink=null;}



    if(next!==activeKey&&drag)finish();



    if(next!==activeKey || !ink){activeKey=next;if(config){if(!drafts.has(next))drafts.set(next,{width:config.main.width,height:config.main.height,revision:config.revision,margin:config.safety_margin,strokes:[],redo:[]});replay();}}



    $('#asset-heading').innerHTML=`<div class="viewer-title"><h2>${escape(a.name)}</h2></div>`;



    const statusNames={ready:'Ready',missing:'Missing',review:'For Review',attention:'Blocked',queued:'Queued'};

    const statusIcon=status=>{if(status==='queued')return queueIcon();const shape=status==='ready'?'<path d="m5 12 4 4 10-10"/>':status==='queued'?'<circle cx="12" cy="12" r="9"/><path d="M12 7v5l3 2"/>':status==='missing'?'<path d="M6 12h12"/>':'<circle cx="12" cy="12" r="9"/><path d="M12 7v6m0 3h.01"/>';return '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.7" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">'+shape+'</svg>';};

    const base=baseAsset(),versions=versionCatalog.get(a.id)||[];

    const choices=i=>versions.filter(v=>v.files?.[(i+1)+'.png']).sort((x,y)=>Number(y.version.slice(1))-Number(x.version.slice(1)));

    const frameSlots=a.asset_type==='animal_spirit'?state.assets.filter(x=>x.asset_type==='animal_spirit'&&x.parent_asset_id===a.parent_asset_id).map(base=>({base,i:0})):frameIndices(a).map(i=>({base,i}));
    $('#frames').innerHTML=frameSlots.map(({base,i})=>{
      const a=asset(base),choices=i=>(versionCatalog.get(base.id)||[]).filter(v=>v.files?.[(i+1)+'.png']).sort((x,y)=>Number(y.version.slice(1))-Number(x.version.slice(1)));
      const active=base.id===state.selected&&i===state.frame;

      const status=frameState(base,i),list=choices(i),version=selectedFrameVersion(base,i),at=list.findIndex(v=>v.version===version);

      const request=state.notes.find(n=>n.asset_id===a.id&&n.frame===(i+1)+'.png'&&(n.status==='for_review'&&n.result||n.kind==='generation'&&['note','queued','in_progress','blocked'].includes(n.status)));

      return `<div class="frame-pill ${status==='review'?'for-review':status==='queued'?'is-queued':''} ${active?'selected':''}" data-frame-asset="${escape(base.id)}" role="group" aria-label="${a.asset_type==='animal_spirit'?(a.spirit_id==='spirit.bison'?'Bison':'Monkey'):'Image '+frameLetter(a,i)}"><button class="frame-thumb" data-frame="${i}" aria-pressed="${active}" aria-label="Select image ${frameLetter(a,i)}, ${statusNames[status]}"><span class="thumb-art">${a.frames[i]?`<img src="${escape(a.frames[i].url)}" alt="">`:'<span aria-hidden="true">-</span>'}</span><span class="thumb-copy"><span class="thumb-label">${frameIdentity(a,i)}</span><span class="thumb-state ${status}" title="${statusNames[status]}">${statusIcon(status)}<span>${statusNames[status]}</span></span></span></button><button class="frame-replace" data-replace-frame="${i}" aria-label="${a.frames[i]?'Replace':'Upload'} Image ${frameLetter(a,i)}" title="${a.frames[i]?'Replace':'Upload'} image">${a.frames[i]?'Replace':'Upload'}</button><div class="frame-stepper"><button data-version-step="-1" data-version-frame="${i}" aria-label="Newer version of image ${frameLetter(a,i)}" ${!a.frames[i]||at<=0?'disabled':''}><svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.7" aria-hidden="true"><path d="m7 14 5-5 5 5"/></svg></button><span class="frame-version" data-version-menu="${i}">${a.frames[i]?escape(versionLabel(version)):"—"}</span><button data-version-step="1" data-version-frame="${i}" aria-label="Older version of image ${frameLetter(a,i)}" ${!a.frames[i]||at<0||at>=list.length-1?'disabled':''}><svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.7" aria-hidden="true"><path d="m7 10 5 5 5-5"/></svg></button></div><button class="frame-generate ${request?'view-request':base.frames[i]?'regenerate':'generate'}" data-generate-frame="${i}" ${!request&&base.generation_reference_ready===false?'disabled title="Add a reference in Key Arts first"':''} ${window.generationPending?.has(a.id+'/'+i)?'disabled aria-busy="true"':''}>${window.generationPending?.has(a.id+'/'+i)?'<span class="loading-spinner"></span>':request?(request.status==='for_review'&&request.result?'Go to Result':'Go to Note'):(base.frames[i]?regenerateIcon+'Regenerate':generateIcon+'Generate')}</button></div>`;

    }).join('');

    $('#frames').querySelectorAll('[data-replace-frame]').forEach(b=>b.onclick=()=>window.openFrameUpload?.(+b.dataset.replaceFrame));

    $('#frames').querySelectorAll('[data-generate-frame]').forEach(b=>b.onclick=()=>b.classList.contains('view-request')?window.beginGeneration?.(+b.dataset.generateFrame):window.confirmFrameGeneration?.(b));

    const maySwitch=async()=>!($('#frame-prompt')?.dataset.dirty==='true')||await window.confirmAction({title:'Discard instructions?',message:'Your unsaved frame instructions will be cleared.',confirmLabel:'Discard',destructive:true});

    $('#frames').querySelectorAll('[data-frame]').forEach(b=>b.onclick=async()=>{if(!await maySwitch())return;state.frame=+b.dataset.frame;state.pin=null;renderFrame();renderNotes();await window.focusFrameReview?.(state.frame);});

    const chooseVersion=async(i,target)=>{

      if(noteUI.drawing)return; if(!target||target.version===selectedFrameVersion(base,i))return;

      if($('#note-body').value.trim()||window.WorkoutViewer.hasDraft()){await window.confirmAction({title:'Draft not submitted',message:'Submit or clear your draft before switching versions.',confirmLabel:'OK'});return;}

      if(!await maySwitch())return;

      const selected=frameVersions.get(a.id)||{};selected[i]=target.version;frameVersions.set(a.id,selected);state.frame=i;state.pin=null;renderFrame();renderNotes();

    };

    $('#frames').querySelectorAll('[data-version-step]').forEach(b=>b.onclick=()=>{const i=+b.dataset.versionFrame,list=choices(i),at=list.findIndex(v=>v.version===selectedFrameVersion(base,i));return chooseVersion(i,list[at+Number(b.dataset.versionStep)]);});

    $('#frames').querySelectorAll('[data-version-menu]').forEach(label=>label.oncontextmenu=e=>{

      e.preventDefault();const i=+label.dataset.versionMenu,list=choices(i);if(!a.frames[i]||!list.length)return;

      document.querySelector('.version-context')?.remove();const menu=document.createElement('div');menu.className='recipe-context version-context';menu.setAttribute('role','menu');menu.setAttribute('aria-label','Image '+'AB'[i]+' versions');

      const close=()=>{menu.remove();document.removeEventListener('pointerdown',outside);};const outside=ev=>{if(!menu.contains(ev.target))close();};

      list.forEach(v=>{const b=document.createElement('button'),current=v.version===selectedFrameVersion(base,i);b.setAttribute('role','menuitemradio');b.setAttribute('aria-checked',String(current));b.textContent=versionLabel(v.version)+(current?'  ✓':'');b.onclick=()=>{close();chooseVersion(i,v);};menu.append(b);});

      document.body.append(menu);menu.style.left=Math.max(8,Math.min(e.clientX,innerWidth-menu.offsetWidth-8))+'px';menu.style.top=Math.max(8,Math.min(e.clientY,innerHeight-menu.offsetHeight-8))+'px';document.addEventListener('pointerdown',outside);menu.onkeydown=ev=>{if(ev.key==='Escape'){close();return;}if(['ArrowDown','ArrowUp'].includes(ev.key)){ev.preventDefault();const buttons=[...menu.querySelectorAll('button')],at=buttons.indexOf(document.activeElement);buttons[(at+(ev.key==='ArrowDown'?1:buttons.length-1))%buttons.length].focus();}};menu.querySelector('[aria-checked=true]')?.focus();

    });



    $('#frames').querySelectorAll('[data-frame-asset]').forEach(card=>{
      if(card.dataset.frameAsset===state.selected)return;
      card.querySelectorAll('button,[data-version-menu]').forEach(control=>{
        const activate=async event=>{
          event.preventDefault();event.stopImmediatePropagation();
          const id=card.dataset.frameAsset;
          await selectAsset(id);if(state.selected!==id)return;
          selectedSpirit=id.startsWith('animal-bison--')?'bison':'monkey';renderQueue();
          const key=['data-frame','data-replace-frame','data-generate-frame','data-version-step','data-version-menu'].find(k=>control.hasAttribute(k));
          const next=[...$('#frames').querySelectorAll('[data-frame-asset]')].find(x=>x.dataset.frameAsset===id)?.querySelector('['+key+'="'+control.getAttribute(key)+'"]');
          if(event.type==='contextmenu')next?.dispatchEvent(new MouseEvent('contextmenu',{bubbles:true,clientX:event.clientX,clientY:event.clientY}));else next?.click();
        };
        control.onclick=activate;if(control.hasAttribute('data-version-menu'))control.oncontextmenu=activate;
      });
    });

    conformity();

    overlay.replaceChildren();for(const note of state.notes.filter(n=>n.asset_id===a.id&&n.version===a.version&&n.frame===frame?.name&&n.id!==noteUI.drawing?.id&&n.drawing?.png)){

      const image=document.createElement('img');image.src='data:image/png;base64,'+note.drawing.png;image.alt='';

      if(config&&imageFit){

        const old=note.drawing,sw=$('#preview').naturalWidth,sh=$('#preview').naturalHeight,k=Math.min(old.width/sw,old.height/sh);

        const prior=old.image_fit||{x:(old.width-sw*k)/2,y:(old.height-sh*k)/2,width:sw*k,height:sh*k};

        const scale=imageFit.width/prior.width;

        applyFit(image,{x:imageFit.x-prior.x*scale,y:imageFit.y-prior.y*scale,width:old.width*scale,height:old.height*scale});

      }overlay.append(image);

    }



    $('#composer-frame').innerHTML=frame?frameIdentity(a,state.frame)+' · '+escape(versionLabel(a.version)):'No frame';



    canvas.hidden=!frame;toolbar.querySelectorAll('[data-ink-tool]').forEach(b=>b.disabled=!frame);$('#annotate').disabled=!frame;$('#note-body').disabled=!frame;$('#submit-note').disabled=!frame;$('#note-body').placeholder='Add a note or draw over the frame…';guide.hidden=!frame;properties();renderRecipe();



  }



  const originalFrame=renderFrame;renderFrame=function(){originalFrame();render();};



  const originalSelect=selectAsset;selectAsset=function(id){if(id!==state.selected&&$('#frame-prompt')?.dataset.dirty==='true')return window.confirmAction({title:'Discard instructions?',message:'Your unsaved frame instructions will be cleared.',confirmLabel:'Discard',destructive:true}).then(ok=>{if(ok){$('#frame-prompt').dataset.dirty='false';return originalSelect(id);}});return originalSelect(id);};



  const originalSwitch=switchView;switchView=function(view){stopPlayback();originalSwitch(view);if(['library','spirits','poses'].includes(view))window.WorkoutViewer.refreshSettings().catch(e=>fail(e.message));};



  const originalLoad=$('#preview').onload;$('#preview').onload=()=>{originalLoad?.();render();};



  renderVersions=async function(){



    const id=state.selected,data=await api(`/api/assets/${encodeURIComponent(id)}/versions`);if(id!==state.selected)return;versionCatalog.set(id,data.versions);renderFrame();



    $('#version-list').innerHTML=data.versions.map(v=>`<article class="version-entry"><div class="version-entry-head"><span class="version-pill">${escape(versionLabel(v.version))}</span>${v.version===data.current?'<span class="version-current">Current</span>':`<button data-restore-version="${escape(v.version)}">Restore</button>`}<time>${escape(stamp(v.created_at))}</time></div><p class="version-summary">${escape(v.summary==='Verified original Drive snapshot. Original files are preserved.'?'Initial import':v.summary||'Initial import')}</p><div class="version-by">${personIdentity(v.author||'Unknown author')}</div><div class="version-frames">${Object.keys(v.files).slice(0,2).map((f,i)=>`<a target="_blank" rel="noopener" href="/assets/${encodeURIComponent(id)}/.versions/${encodeURIComponent(v.version)}/${encodeURIComponent(f)}?image=${encodeURIComponent(v.files[f])}">${frameIdentity(state.assets.find(a=>a.id===id),Number(f[0])-1)}</a>`).join('')}</div>${state.notes.filter(n=>n.asset_id===id).flatMap(n=>(n.updates||[]).filter(u=>u.version===v.version).map(u=>`<div class="version-return"><strong>${personIdentity(u.author)}</strong><p>${escape(agentUpdateText(u))}</p></div>`)).join('')}</article>`).join('')||'<p class="empty">No versions.</p>';



    $('#version-list').querySelectorAll('[data-restore-version]').forEach(b=>b.onclick=async()=>{try{await api(`/api/assets/${encodeURIComponent(id)}/restore`,{version:b.dataset.restoreVersion,expected:data.expected,author:$('#author').value.trim()||'Dashboard'});await refresh();await renderVersions();await renderHistory();}catch(e){fail(e.message);}});







  };



  window.WorkoutViewer={

    recordEdit,

    editNoteDrawing:(drawing)=>{

      if(drawing&&config&&drawing.settings_revision!==config.revision)throw Error('Deliverables changed. This drawing must be reviewed before editing.');

      render();

      if(drawing){drafts.set(activeKey,{width:drawing.width,height:drawing.height,revision:drawing.settings_revision,margin:drawing.safety_margin,strokes:structuredClone(drawing.strokes),redo:[]});replay();}

      $('#ink-save').hidden=!noteUI.drawing;toolbar.hidden=false;canvas.hidden=false;toolbar.querySelectorAll('[data-ink-tool]').forEach(b=>b.disabled=false);setTool('ballpoint');

    },

    finishNoteDrawing:k=>{enabled=false;canvas.classList.remove('drawing-enabled');toolbar.hidden=true;drafts.delete(k);edits.delete(k);activeKey='';render();},

    startDrawing:()=>setTool(tool),



    stopDrawing:()=>{toolbar.hidden=true;document.querySelector('.inspection-draw')?.setAttribute('aria-pressed','false');enabled=false;canvas.classList.remove('drawing-enabled');toolbar.querySelectorAll('[data-ink-tool]').forEach(b=>b.setAttribute('aria-pressed','false'));},



    hasAnyDraft:()=>[...drafts.values()].some(d=>d.strokes.length),



    hasDraft:()=>[...drafts].some(([k,d])=>k.startsWith(state.selected+'/')&&d.strokes.length),



    payload:()=>{finish();const d=currentDraft();return d?.strokes.length?{key:activeKey,value:{width:d.width,height:d.height,png:canvas.toDataURL('image/png').split(',')[1],strokes:d.strokes,image_fit:imageFit,settings_revision:d.revision,safety_margin:d.margin}}:null;},



    committed:k=>{edits.delete(key());if(k)drafts.delete(k);if(k===activeKey){activeKey='';render();}},



    refreshSettings:async()=>{config=await api('/api/settings');render();},render



  };



  window.addEventListener('beforeunload',e=>{if(window.WorkoutViewer.hasAnyDraft()){e.preventDefault();e.returnValue='';}});



  window.WorkoutViewer.refreshSettings().catch(e=>fail(e.message));



})();
