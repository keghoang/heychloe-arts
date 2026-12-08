(()=>{
 const root=document.getElementById('equipment-review-board'),$=s=>root.querySelector(s);
 let library=null,index=0,busy=false,rpcId=0,ready,initialized=false,initialData=null;const pending=new Map();
 function rpc(method,params){return new Promise((resolve,reject)=>{const id=++rpcId,timer=setTimeout(()=>{pending.delete(id);reject(Error('Connection timed out. Please retry.'));},30000);pending.set(id,{resolve,reject,timer});parent.postMessage({jsonrpc:'2.0',id,method,params},'*');});}
 window.addEventListener('message',e=>{if(e.source!==parent||e.data?.jsonrpc!=='2.0')return;const m=e.data,p=pending.get(m.id);if(p){clearTimeout(p.timer);pending.delete(m.id);m.error?p.reject(Error(m.error.message)):p.resolve(m.result);}else if(m.method==='ui/notifications/tool-result'&&m.params?.structuredContent?.equipment&&!busy){initialData=m.params.structuredContent;if(initialized)apply(initialData);}});
 async function call(name,args={}){let out;if(parent!==window){await ready;out=await rpc('tools/call',{name,arguments:args});}else if(window.openai?.callTool)out=await window.openai.callTool(name,args);else throw Error('Open this card from the equipment connector.');const d=out.structuredContent||JSON.parse(out.content?.find(c=>c.type==='text')?.text||'{}');if(out.isError)throw Error(d.error||'Could not save.');return d;}
 function apply(data){const old=library?.equipment[index]?.id;library=data;const id=old||data.equipment_id||window.openai?.widgetState?.equipmentId;index=Math.max(0,data.equipment.findIndex(e=>e.id===id));if(!id)index=Math.max(0,data.equipment.findIndex(e=>e.status!=='approved'));render();}
 function element(tag,text,cls){const el=document.createElement(tag);if(text!==undefined)el.textContent=text;if(cls)el.className=cls;return el;}
 function remember(){window.openai?.setWidgetState?.({equipmentId:library.equipment[index]?.id});}
 function render(){
  const data=library.equipment,e=data[index];$('#er-options').replaceChildren();if(!e){$('#er-name').textContent='No equipment references yet';return;}
  const select=$('#er-machine');select.replaceChildren();data.forEach((v,i)=>{const o=element('option',(v.status==='approved'?'✓ ':'○ ')+v.name);o.value=i;select.append(o);});select.value=index;select.disabled=busy;
  $('#er-count').textContent=data.filter(e=>e.status==='approved').length+' / '+data.length+' approved';$('#er-position').textContent=(index+1)+' / '+data.length;
  $('#er-name').textContent=e.name;$('#er-configuration').textContent=e.config||'';$('#er-status').textContent=e.selected_option_id?'✓ Approved':e.options.length?'Needs review':'Missing reference';$('#er-status').dataset.approved=String(!!e.selected_option_id);
  $('#er-prev').disabled=busy||index===0;$('#er-next').disabled=busy||index===data.length-1;$('#er-empty').hidden=!!e.options.length;$('#er-empty-detail').textContent='Reference photos have not been added yet.';
  const usage=(library.exercises||[]).filter(x=>x.equipment_ids.includes(e.id));$('#er-usage').textContent=usage.length+' exercises';$('#er-context-label').textContent='Shared use · '+usage.length+' exercises';$('#er-context-body').replaceChildren();const ul=element('ul');for(const x of usage)ul.append(element('li',x.name));$('#er-context-body').append(ul);
  $('#er-note').value=e.note||'';$('#er-note').disabled=busy;$('#er-save-note').disabled=busy;
  for(const [i,o]of e.options.entries()){
   const approved=o.id===e.selected_option_id,card=element('section',undefined,'card er-choice');card.dataset.selected=String(approved);
   const head=element('div',undefined,'er-option-label text-small');head.append(element('span','Option '+String.fromCharCode(65+i)),element('span',approved?'✓ Approved':'','er-approved'));
   const im=element('img',undefined,'er-photo');if(o.image_url)im.src=new URL(o.image_url,window.EQUIPMENT_ORIGIN).href;im.alt=o.name;
   const model=element('div',undefined,'er-model');model.append(element('span',o.brand||'','text-small'),element('strong',o.name),element('span',o.simplicity||o.description||'Manufacturer product photo','text-small'));
   const actions=element('div',undefined,'er-actions'),link=element('a','Source','text-small');if(o.source_url){link.href=o.source_url;link.target='_blank';link.rel='noopener noreferrer';}else link.hidden=true;
   const button=element('button',approved?'Unapprove':'Approve','btn');button.type='button';button.disabled=busy;button.setAttribute('aria-pressed',String(approved));button.onclick=()=>save('review_equipment_reference',{id:e.id,expected:e.revision,option_id:approved?null:o.id},button);
   actions.append(link,button);card.append(head,im,model,actions);$('#er-options').append(card);
  }
  $('#er-support-audit').textContent=(library.exercises||[]).length+' exercise mappings · '+(library.exercises||[]).filter(x=>x.mapping_status==='reviewed').length+' reviewed. Draft tags still need review.';
  remember();
 }
 async function save(name,args,button){if(busy)return;busy=true;root.setAttribute('aria-busy','true');root.querySelectorAll('button,select,textarea').forEach(el=>el.disabled=true);button.textContent='Saving…';$('#er-save').textContent='Saving…';try{const out=await call(name,args);for(const r of out.records||[])if(r.area==='equipment'){const at=library.equipment.findIndex(e=>e.id===r.value.id);if(at>=0)library.equipment[at]=r.value;}if(!out.records?.length)library=await call('read_equipment_library');$('#er-save').textContent='Saved.';}catch(e){$('#er-save').textContent=e.message;try{library=await call('read_equipment_library');}catch{}}finally{busy=false;root.removeAttribute('aria-busy');render();}}
 $('#er-machine').onchange=e=>{if(!busy){index=+e.target.value;$('#er-save').textContent='';render();}};
 for(const [id,delta]of [['#er-prev',-1],['#er-next',1]])$(id).onclick=()=>{if(!busy){index+=delta;$('#er-save').textContent='';render();}};
 $('#er-save-note').onclick=()=>{const e=library.equipment[index];save('save_equipment_note',{id:e.id,expected:e.revision,note:$('#er-note').value},$('#er-save-note'));};
 async function init(){if(parent!==window){ready=rpc('ui/initialize',{appInfo:{name:'hey-chloe-equipment',version:'1.0.1'},appCapabilities:{},protocolVersion:'2026-01-26'}).then(()=>parent.postMessage({jsonrpc:'2.0',method:'ui/notifications/initialized',params:{}},'*'));await ready;}initialized=true;const initial=initialData||window.openai?.toolOutput;apply(initial?.equipment?initial:await call('read_equipment_library'));}
 if(typeof ResizeObserver!=='undefined')new ResizeObserver(()=>parent.postMessage({jsonrpc:'2.0',method:'ui/notifications/size-changed',params:{height:Math.ceil(document.body.getBoundingClientRect().height)}},'*')).observe(root);
 init().catch(e=>{$('#er-save').textContent=e.message;});
})();
