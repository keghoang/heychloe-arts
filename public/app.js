let selectedSpirit='monkey';
const frameIndices=a=>a?.asset_type==='animal_spirit'?[0]:[0,1];
const frameLetter=(a,i=0)=>a?.asset_type==='animal_spirit'?(a.spirit_id==='spirit.bison'?'B':'M'):'AB'[i];
const frameIdentity=(a,i=0)=>{const letter=frameLetter(a,i);if(a?.asset_type==='animal_spirit')return '<span class="spirit-image-label">'+(a.spirit_id==='spirit.bison'?'Bison':'Monkey')+'</span>';return `<span class="image-identity image-identity-${letter.toLowerCase()}"><span class="image-letter" aria-hidden="true">${letter}</span><span class="image-text">Image ${letter}</span></span>`;};
const personIdentity=name=>escape(name||'Unknown');
const assetInView=a=>state.view==='spirits'?a.asset_type==='animal_spirit'&&a.spirit_id==='spirit.'+selectedSpirit:state.view==='poses'?a.asset_type==='pose':(!a.asset_type||a.asset_type==='character');
const queueIcon=()=>'<svg class="queue-icon" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.7" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><circle cx="12" cy="12" r="9"/><path d="M12 7v5l3 2"/></svg>';
const $ = s => document.querySelector(s);



const state = {assets: [], notes: [], selected: null, frame: 0, filter: 'all', pin: null, annotating: false, view: 'library', sort: 'name', direction: 1};



const escape = value => String(value ?? '').replace(/[&<>"']/g, c => ({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]));



const label = value => String(value).replaceAll('_', ' ').replaceAll('-', ' ');



const statusLabel = value => ({'awaiting-approval':'Approval','needs-review':'For Review','reviewed':'Reviewed','pending':'Pending','unreviewed':'Unreviewed','queued':'Queued','in_progress':'Queued','blocked':'Blocked','done':'Done','note':'Unqueued','for_review':'For Review'}[value] || label(value));



const badge = value => `<span class="badge ${escape(value)}">${escape(statusLabel(value))}</span>`;



const versionLabel = value => /^v\d+$/.test(value || '') ? 'v'+String(Number(value.slice(1))).padStart(3,'0') : (value==='unversioned'?'—':value || '—');



const expected = () => 2;



const frameVersions=new Map(),versionCatalog=new Map();

const baseAsset=()=>state.assets.find(a=>a.id===state.selected);

const selectedFrameVersion=(a,index)=>{
 const frame=(index+1)+'.png',versions=versionCatalog.get(a.id),selected=frameVersions.get(a.id)?.[index];
 if(selected&&(!versions||versions.some(v=>v.version===selected&&v.files?.[frame])))return selected;
 return (a.in_use?a.in_use[frame]||null:a.version)||versions?.find(v=>v.files?.[frame])?.version||null;
};
const previewImageURL=url=>new URL(url,location.href).href;

const asset=(source=baseAsset())=>{

  const a=source;if(!a)return a;

  const frames=[a.frames.find(f=>f?.name==='1.png')||null,a.frames.find(f=>f?.name==='2.png')||null];

  for(let i=0;i<2;i++){

    const version=selectedFrameVersion(a,i);

    if(version===(a.in_use?a.in_use[(i+1)+'.png']||null:a.version))continue;

    const snapshot=versionCatalog.get(a.id)?.find(v=>v.version===version);

    const name=snapshot?.files?.[(i+1)+'.png']?(i+1)+'.png':null;

    if(name)frames[i]={name,url:`/assets/${a.id}/.versions/${version}/${name}?image=${encodeURIComponent(snapshot.files[name])}`,dimensions:null};

  }

  return {...a,frames,version:selectedFrameVersion(a,state.frame),historical:selectedFrameVersion(a,state.frame)!==(a.in_use?a.in_use[(state.frame+1)+'.png']||null:a.version)};

};



const stamp = s => new Date(s).toLocaleString([], {month:'short',day:'numeric',hour:'numeric',minute:'2-digit'});



function fail(message) { $('#error').textContent = message; $('#error').hidden = false; }



async function api(url, body, options={}) {

  const region=url.startsWith('/api/settings')?$('#ground'):url.startsWith('/api/history')?$('#change-history'):url.includes('/versions')?$('#history'):url.includes('/properties')?$('#brief'):url.startsWith('/api/notes')?$('.discussion'):url.startsWith('/api/assets')?$('.queue'):null;

  const finish=options.silent?null:window.DashboardLoading?.start(region);

  try{

    const response=await fetch(url,body?{method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify(body)}:{});

    const data=await response.json();

    if(response.status===401){$('#login').hidden=false;$('#app').hidden=true;}

    if(!response.ok)throw Error(data.error||'Request failed');

    return data;

  }finally{finish?.();}

}



function matchesFilter(a,filter=state.filter){



  if(filter==='all')return true;



  const states=frameIndices(a).map(i=>frameState(a,i));



  if(filter==='missing')return states.some(s=>s==='missing');



  if(filter==='queued')return state.notes.some(n=>n.asset_id===a.id&&['queued','in_progress'].includes(n.status));



  if(filter==='ready')return a.frames.filter(Boolean).length>=frameIndices(a).length && states.every(s=>s==='ready');



  return states.some(s=>s==='review');



}



function visibleAssets() {



  const query = $('#search').value.toLowerCase().trim();



  return state.assets.filter(a => assetInView(a) && matchesFilter(a) && (a.name.toLowerCase().includes(query) || a.id.includes(query))).sort((a,b)=>{const x=state.sort==='frames'?a.frames.filter(Boolean).length:a[state.sort];const y=state.sort==='frames'?b.frames.filter(Boolean).length:b[state.sort];return state.direction*(typeof x==='number'?x-y:String(x).localeCompare(String(y)));});



}



function frameState(a,index) {



  const frame=a.frames[index];



  const notes=state.notes.filter(n=>n.asset_id===a.id && (!n.frame || n.frame===(index+1)+'.png'));



  if(notes.some(n=>n.status==='blocked'))return 'attention';



  if(notes.some(n=>n.status==='in_progress'))return 'queued';



  if(notes.some(n=>n.status==='queued'))return 'queued';



  if(notes.some(n=>n.status==='for_review'&&n.result))return 'review';

  if(!frame)return 'missing';



  return 'ready';



}



const frameStatusText={ready:'Ready',queued:'Queued for agent edits',review:'For Review',attention:'Needs attention',missing:'No frame yet'};



function renderQueue() {

  const queueScroll=$('#asset-list').scrollTop;



  const filterIcons={all:'<path d="m12 3 9 5-9 5-9-5 9-5Zm-9 9 9 5 9-5M3 16l9 5 9-5"/>',review:'<circle cx="12" cy="12" r="9"/><path d="M12 7v6m0 3h.01"/>',ready:'<circle cx="12" cy="12" r="9"/><path d="m7 12 3 3 7-7"/>',queued:'<circle cx="12" cy="12" r="9"/><path d="M12 7v5l3 2"/>',missing:'<circle cx="12" cy="12" r="9"/><path d="M8 12h8"/>'};

  const filterLabels={all:'All',review:'For Review',ready:'Ready',queued:'Queued for agents',missing:'Missing frames'};

  document.querySelectorAll('[data-filter]').forEach(b=>{const f=b.dataset.filter,count=state.assets.filter(a=>assetInView(a)&&matchesFilter(a,f)).length;b.innerHTML=`<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.7" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">${filterIcons[f]}</svg><span class="filter-count">${count}</span>`;b.setAttribute('aria-label',`${filterLabels[f]}: ${count} movements`);b.title=filterLabels[f];});

  const items=visibleAssets();



  $('#results').textContent=`${items.length} ${items.length===1?'movement':'movements'}`;



  $('#asset-list').innerHTML=items.length?items.map(a=>{



    const members=a.asset_type==='animal_spirit'?['monkey','bison'].map(k=>state.assets.find(x=>x.id==='animal-'+k+'--'+a.parent_asset_id)).filter(Boolean):[a];const slots=a.asset_type==='animal_spirit'?members.map(x=>({a:x,i:0})):frameIndices(a).map(i=>({a,i}));const statuses=slots.map(x=>frameState(x.a,x.i));



    const activity=['attention','queued','review','missing'].find(s=>statuses.includes(s))||'ready';



    const symbols={ready:'✓',queued:queueIcon(),review:'!',attention:'!',missing:'−'};



    const description=statuses.map((s,i)=>`${slots[i].a.spirit_id?slots[i].a.spirit_id.split('.')[1]:'Frame '+frameLetter(a,i)}: ${frameStatusText[s]}`).join('. ');



    return `<div role="group" class="asset-row activity-${activity} ${a.id===state.selected?'selected':''}" aria-label="${escape(a.name)}"><button class="asset-open" data-asset="${escape(a.id)}" aria-current="${a.id===state.selected}" aria-label="${escape(a.name+'. '+description)}"></button>${window.pairedTilePreview?.(a)|| (a.thumbnail || a.frames[0]?.url?`<img class="asset-thumb" src="${escape(a.thumbnail || a.frames[0].url)}" alt="" loading="lazy">`:'<span class="asset-placeholder" aria-hidden="true">—</span>')}<span class="asset-copy"><span class="asset-title"><span class="asset-name">${escape(a.name)}</span></span><span class="frame-indicators">${statuses.map((s,i)=>{const slot=slots[i],target=slot.a,index=slot.i;return `<button type="button" class="frame-indicator ${s}" data-asset-frame="${escape(target.id)}" data-index="${index}" aria-pressed="${target.id===state.selected&&index===state.frame}" aria-label="${escape(a.name)}, ${target.spirit_id?target.spirit_id.split('.')[1]:'frame '+frameLetter(a,i)}: ${frameStatusText[s]}" title="${target.spirit_id?target.spirit_id.split('.')[1]:'Frame '+frameLetter(a,i)}: ${frameStatusText[s]}"><span class="frame-letter">${frameLetter(target,index)}</span><span class="frame-symbol">${symbols[s]}</span></button>`;}).join('')}</span></span></div>`;



  }).join(''):'<p class="empty">No movements found</p>';



  $('#asset-list').scrollTop=queueScroll;

  document.querySelectorAll('[data-asset]').forEach(b=>b.onclick=()=>selectAsset(b.dataset.asset));

  document.querySelectorAll('[data-asset-frame]').forEach(b=>b.onclick=()=>{const id=b.dataset.assetFrame,index=Number(b.dataset.index);if(id.startsWith('animal-'))selectedSpirit=id.startsWith('animal-bison--')?'bison':'monkey';if(state.selected!==id)selectAsset(id);if(state.selected===id)$('#frames').querySelector(`[data-frame="${index}"]`)?.click();});



}



function renderSummary() {



  const needs = state.assets.filter(a => a.status === 'needs-review').length;



  const pending = state.notes.filter(n => ['queued','in_progress','blocked','for_review'].includes(n.status)).length;



  $('#queue-count').textContent = pending;



}



function renderFrame() {



  const a = asset(); if (!a) return;



  const frame = a.frames[state.frame];

  document.querySelectorAll('[data-asset-frame]').forEach(b=>b.setAttribute('aria-pressed',String(b.dataset.assetFrame===state.selected&&Number(b.dataset.index)===state.frame)));



  if($('#frame-size'))$('#frame-size').textContent='—';



  $('#preview').hidden = !frame; $('#image-empty').hidden = !!frame; $('#image-empty').textContent=frame?'Loading image…':'No image yet.';



  if (frame) { const nextSrc=previewImageURL(frame.url); if($('#preview').getAttribute('src')!==nextSrc)$('#preview').src=nextSrc; $('#preview').alt = `${a.name}, ${frame.name}, ${a.version}`; }



  $('#frames').innerHTML = [0,1].map(i => `<button data-frame="${i}" aria-pressed="${i === state.frame}">${i===0?'A':'B'}${a.frames[i]?'':' · Missing'}</button>`).join('');



  document.querySelectorAll('[data-frame]').forEach(b => b.onclick = () => {state.frame = Number(b.dataset.frame); state.pin = null; renderFrame();});



  $('#annotate').disabled = !frame;



  $('#pin-help').textContent = '';



  $('#annotate').setAttribute('aria-pressed', state.annotating);



  $('.preview-stage').classList.toggle('annotating',state.annotating);



  if(!state.annotating){$('#preview').removeAttribute('tabindex');$('#preview').removeAttribute('role');$('#preview').removeAttribute('aria-label');}



  $('#pin-state').hidden = !state.pin;



  $('#pin-state').textContent = state.pin ? `Pin attached to ${frame?.name}. Your note will include this location.` : '';



  const pins = state.notes.filter(n => n.asset_id === a.id && n.version === a.version && n.frame === frame?.name && n.pin);



  $('#pins').replaceChildren();



  [...pins,...(state.pin ? [{pin:state.pin,body:'New annotation'}] : [])].forEach((n,i) => {



    const b=document.createElement('button');b.className='pin'+(n.id?'':' draft-pin');b.textContent=String(i+1);b.style.left=`${n.pin.x*100}%`;b.style.top=`${n.pin.y*100}%`;b.setAttribute('aria-label',`Annotation ${i+1}: ${n.body}`);b.onclick = event => {event.stopPropagation(); if(n.id)document.getElementById(`note-${n.id}`)?.scrollIntoView({block:'center'});else $('#note-body').focus({preventScroll:true});};$('#pins').append(b);



  });



}



const noteUI={selected:null,editor:null,drafts:new Map(),expanded:new Set(),pending:new Set(),errors:new Map()};

function noteHTML(n) {

  const a=asset(),index=a?.frames.findIndex(f=>f?.name===n.frame),current=n.version===a?.version&&index>=0;

  const status=n.status==='note'?'Not queued':statusLabel(n.status);

  const replies=n.updates||[],visible=noteUI.expanded.has(n.id)?replies:replies.slice(-2);

  const editor=noteUI.editor?.id===n.id?noteUI.editor:null;

  return `<article class="note ${noteUI.selected===n.id?'selected-note':''}" id="note-${escape(n.id)}" data-note-id="${escape(n.id)}"><div class="note-head"><span class="note-avatar" data-person="${escape(n.author)}" aria-hidden="true">${escape(n.author?.slice(0,1)||'?')}</span><strong>${personIdentity(n.author)}</strong><time title="${escape(stamp(n.created_at))}">${escape(new Date(n.created_at).toLocaleTimeString([],{hour:'numeric',minute:'2-digit'}))}${n.edited_at?' · edited':''}</time>${!n.local_pending?'<details class="note-menu"><summary aria-label="Note actions">&#8943;</summary><div><button data-action="edit">Edit</button><button data-action="remove">Remove</button></div></details>':''}</div><div class="note-content"><div class="note-reference">${current?`<button class="note-frame-link" data-action="select">Frame ${'AB'[index]||escape(n.frame)}</button>`:`<span>${escape(n.frame||'Whole movement')}</span>`}<span class="version-pill">${escape(versionLabel(n.version))}</span>${n.drawing?'<span class="note-attachment">Draw-over</span>':''}</div><p class="note-text">${escape(n.body)}</p>${replies.length?`<div class="note-thread">${replies.length>2&&!noteUI.expanded.has(n.id)?`<button data-action="expand">Show ${replies.length-2} earlier replies</button>`:''}${visible.map(u=>`<div class="note-reply"><div><strong>${personIdentity(u.author)}</strong><time>${escape(stamp(u.created_at))}</time></div><p>${escape(u.body)}</p></div>`).join('')}</div>`:''}${editor?`<div class="note-editor"><textarea rows="3" aria-label="${editor.action==='edit'?'Edit note':'Reply'}">${escape(noteUI.drafts.get(n.id+'/'+editor.action)||'')}</textarea><div><button data-action="cancel">Cancel</button><button data-action="save">${editor.action==='edit'?'Save':'Reply'}</button></div></div>`:''}${!n.local_pending?`<div class="note-actions"><span class="note-status ${escape(n.status)}">${escape(status)}</span><button data-action="reply">Reply</button>${n.status==='note'?`<button class="queue-note" data-action="queue" ${noteUI.pending.has(n.id)?'disabled aria-busy="true"':''}>${noteUI.pending.has(n.id)?'<span class="loading-spinner" aria-hidden="true"></span><span>Sending</span>':'Queue for Agent'}</button>${noteUI.errors.has(n.id)?'<span class="note-action-error" role="status">Could not send. Try again.</span>':''}`:''}</div>`:''}</div></article>`;

}

let noteFilter='all';

function selectNote(id,scroll=false,jump=false){

  const n=state.notes.find(n=>n.id===id);if(!n)return;noteUI.selected=id;

  if(jump){const i=asset()?.frames.findIndex(f=>f?.name===n.frame);if(n.version===asset()?.version&&i>=0){state.frame=i;renderFrame();}}

  noteFilter='all';$('#note-search').value='';document.querySelectorAll('[data-note-filter]').forEach(b=>b.setAttribute('aria-pressed',String(b.dataset.noteFilter==='all')));renderNotes();

  if(scroll){const el=document.getElementById('note-'+id);if(el){const feed=$('#notes'),r=el.getBoundingClientRect(),f=feed.getBoundingClientRect();if(r.top<f.top||r.bottom>f.bottom)feed.scrollTop+=r.top-f.top;}}

}

async function mutateNote(n,action,body={}){

  const updated=await api('/api/notes/'+encodeURIComponent(n.id)+'/'+action,{revision:n.revision,author:$('#author').value,...body},{silent:action==='queue'});

  noteEpoch++;state.notes=updated.removed?state.notes.filter(x=>x.id!==n.id):state.notes.map(x=>x.id===n.id?updated:x);

  renderNotes();renderFrame();renderQueue();renderSummary();renderHistory(action==='queue').catch(e=>fail(e.message));return updated;

}

function renderNotes() {

  const focused=$('#notes textarea:focus'),caret=focused?[focused.selectionStart,focused.selectionEnd]:null;

  const all=state.notes.filter(n=>n.asset_id===state.selected),q=$('#note-search').value.trim().toLowerCase();

  const notes=all.filter(n=>(noteFilter==='all'||(noteFilter==='done'?n.status==='done':n.status!=='done'))&&(!q||[n.body,n.author,...(n.updates||[]).flatMap(u=>[u.body,u.author])].join(' ').toLowerCase().includes(q)));

  $('#note-count').textContent=all.length;

  document.querySelectorAll('[data-note-filter]').forEach(b=>{const k=b.dataset.noteFilter,count=k==='all'?all.length:all.filter(n=>k==='done'?n.status==='done':n.status!=='done').length;b.textContent=({all:'All',open:'Open',done:'Done'})[k]+' '+count;});

  $('#notes').innerHTML=notes.length?notes.map(noteHTML).join(''):'<p class="empty">'+(all.length?'No matching notes.':'No notes yet.')+'</p>';

  $('#notes').querySelectorAll('.note').forEach(el=>{

    const n=all.find(n=>n.id===el.dataset.noteId);

    el.onclick=e=>{if(!e.target.closest('button,summary,textarea,input'))selectNote(n.id,false,true);};

    const input=el.querySelector('textarea');if(input)input.oninput=()=>noteUI.drafts.set(n.id+'/'+noteUI.editor.action,input.value);

    el.querySelectorAll('[data-action]').forEach(button=>button.onclick=async()=>{

      const action=button.dataset.action;

      if(action==='select'){selectNote(n.id,false,true);return;}

      if(action==='expand'){noteUI.expanded.add(n.id);renderNotes();return;}

      if(action==='edit'||action==='reply'){noteUI.editor={id:n.id,action};const k=n.id+'/'+action;if(!noteUI.drafts.has(k))noteUI.drafts.set(k,action==='edit'?n.body:'');renderNotes();document.getElementById('note-'+n.id)?.querySelector('textarea')?.focus();return;}

      if(action==='cancel'){noteUI.editor=null;renderNotes();return;}

      if(action==='remove'&&!await window.confirmAction({title:'Remove note?',message:'This note will be removed for everyone.',confirmLabel:'Remove',destructive:true}))return;

      if(action==='queue'){if(noteUI.pending.has(n.id))return;noteUI.pending.add(n.id);noteUI.errors.delete(n.id);renderNotes();try{await mutateNote(n,'queue');}catch(error){noteUI.errors.set(n.id,error.message);}finally{noteUI.pending.delete(n.id);renderNotes();}return;}

      const editor=noteUI.editor,saveAction=action==='save'?editor?.action:action,text=action==='save'?noteUI.drafts.get(n.id+'/'+saveAction):null;

      if(action==='save'&&!text?.trim())return;

      button.disabled=true;

      try{await mutateNote(n,saveAction,text?{body:text}:{});if(action==='save'){noteUI.drafts.delete(n.id+'/'+saveAction);noteUI.editor=null;renderNotes();}}catch(error){button.disabled=false;fail(error.message);}

    });

  });

  if(caret){const input=$('#notes textarea');input?.focus({preventScroll:true});input?.setSelectionRange(...caret);}

}

document.querySelectorAll('[data-note-filter]').forEach(b=>b.onclick=()=>{noteFilter=b.dataset.noteFilter;document.querySelectorAll('[data-note-filter]').forEach(x=>x.setAttribute('aria-pressed',String(x===b)));renderNotes();});

$('#note-search').oninput=renderNotes;



async function renderVersions() {



  const id = state.selected;



  const data = await api(`/api/assets/${encodeURIComponent(id)}/versions`);



  if(id !== state.selected) return;



  $('#version-list').innerHTML = data.versions.length ? `<div class="table-scroll"><table><thead><tr><th>Version</th><th>By / date</th><th>Frames</th><th></th></tr></thead><tbody>${data.versions.map(v=>`<tr><td class="mono">${escape(versionLabel(v.version))}${v.version===data.current?' •':''}</td><td>${personIdentity(v.author)}<small>${escape(stamp(v.created_at))}</small></td><td>${Object.keys(v.files).map(f=>`<a target="_blank" rel="noopener" href="/assets/${encodeURIComponent(id)}/.versions/${encodeURIComponent(v.version)}/${encodeURIComponent(f)}?image=${encodeURIComponent(v.files[f])}">${escape(f)}</a>`).join(' · ')}</td><td>${v.version!==data.current?`<button data-restore-version="${escape(v.version)}">Restore</button>`:''}</td></tr>`).join('')}</tbody></table></div>` : '<p class="muted">No versions.</p>';



  document.querySelectorAll('[data-restore-version]').forEach(b=>b.onclick=async()=>{try{const author=historyAuthor();if(!author)return;await api(`/api/assets/${encodeURIComponent(id)}/restore`,{version:b.dataset.restoreVersion,expected:data.expected,author});await refresh();await selectAsset(id);await renderHistory();}catch(e){$('#history-status').textContent=e.message;}});



}



function selectAsset(id) {

  if(noteUI.drawing&&id!==state.selected){return Promise.reject(Error('Save the drawing first.'));}



  if(state.selected !== id && $('#note-body').value.trim()) { return window.confirmAction({title:'Discard unsent note?',message:'Your unsent note will be cleared when you switch movements.',confirmLabel:'Discard',destructive:true}).then(ok=>{if(ok){$('#note-body').value='';return selectAsset(id);}}); }



  state.selected=id;state.frame=0;state.pin=null;state.annotating=false;



  const a=asset(); if(!a)return;



  history.replaceState(null,'',`${location.pathname}#${encodeURIComponent(id)}`);



  $('#asset-heading').innerHTML=`<h2>${escape(a.name)}</h2>`;



  $('#brief').innerHTML = `<h3>Context</h3><dl class="facts"><dt>Frames</dt><dd>${a.frames.filter(Boolean).length} / ${expected(a)}</dd><dt>Version</dt><dd>${a.version==='unversioned'?'—':escape(versionLabel(a.version))}</dd><dt>Size</dt><dd id="frame-size">${a.dimensions?.join(' × ') || '—'}</dd><dt>Hero</dt><dd>Unassigned</dd></dl>${a.brief?`<p class="context-line"><b>Task</b> ${escape(a.brief)}</p>`:''}${a.qa_notes?`<p class="context-line"><b>QA</b> ${escape(a.qa_notes)}</p>`:''}`;



  $('#submit-status').textContent='';renderQueue();renderFrame();renderNotes();renderVersions().catch(e=>fail(e.message));renderHistory().catch(e=>fail(e.message));



}



const inboxUI={query:'',filter:'all',sort:'newest',page:0,pageSize:50};
function inboxTasks(notes,assets,options){
 const names=new Map(assets.map(a=>[a.id,a.name])),q=options.query.trim().toLowerCase();
 const time=n=>Date.parse(options.sort==='updated'?([...(n.updates||[])].reverse().find(u=>u.kind!=='progress')?.created_at||n.queued_at||n.created_at):(n.queued_at||n.created_at))||0;
 return notes.filter(n=>n.queued_at||n.queue_generation||n.result||['queued','in_progress','blocked','for_review','done'].includes(n.status)).filter(n=>options.filter==='all'||(options.filter==='queued'?['queued','in_progress'].includes(n.status):n.status===options.filter)).filter(n=>!q||[names.get(n.asset_id),n.body,n.author,n.frame==='2.png'?'Image B':'Image A'].join(' ').toLowerCase().includes(q)).sort((a,b)=>(options.sort==='oldest'?time(a)-time(b):time(b)-time(a))||a.id.localeCompare(b.id));
}
function renderInbox() {
 const root=$('#inbox-list');
 if(!root.querySelector('.inbox-toolbar')){
  root.innerHTML='<div class="inbox-heading"><h2>Agent Inbox</h2></div><div class="inbox-toolbar"><input type="search" aria-label="Search agent tasks" placeholder="Search tasks"><select aria-label="Task status"><option value="all">All tasks</option><option value="done">Approved</option><option value="note">Unqueued</option><option value="queued">Queued</option><option value="for_review">For Review</option><option value="blocked">Needs attention</option></select><select aria-label="Sort tasks"><option value="newest">Newest queued</option><option value="oldest">Oldest queued</option><option value="updated">Last updated</option></select><div class="inbox-pagination"><span aria-live="polite"></span><button data-page="-1" aria-label="Previous page">‹</button><button data-page="1" aria-label="Next page">›</button></div></div><div class="inbox-tasks"></div>';
  root.querySelector('input').value=inboxUI.query;root.querySelector('[aria-label="Task status"]').value=inboxUI.filter;root.querySelector('[aria-label="Sort tasks"]').value=inboxUI.sort;
  root.querySelector('input').oninput=e=>{inboxUI.query=e.target.value;inboxUI.page=0;renderInbox();};
  root.querySelector('[aria-label="Task status"]').onchange=e=>{inboxUI.filter=e.target.value;inboxUI.page=0;renderInbox();};
  root.querySelector('[aria-label="Sort tasks"]').onchange=e=>{inboxUI.sort=e.target.value;inboxUI.page=0;renderInbox();};
  root.querySelectorAll('[data-page]').forEach(button=>button.onclick=()=>{inboxUI.page+=Number(button.dataset.page);renderInbox();root.scrollIntoView({block:'start'});});
 }
 const tasks=inboxTasks(state.notes,state.assets,inboxUI),pages=Math.max(1,Math.ceil(tasks.length/inboxUI.pageSize));inboxUI.page=Math.max(0,Math.min(inboxUI.page,pages-1));
 const start=inboxUI.page*inboxUI.pageSize,visible=tasks.slice(start,start+inboxUI.pageSize),labels={queued:'Queued',in_progress:'Queued',blocked:'Needs attention',for_review:'For Review',done:'Approved',note:'Unqueued'},assets=new Map(state.assets.map(a=>[a.id,a]));
 root.querySelector('.inbox-pagination span').textContent=(tasks.length?`${start+1}–${start+visible.length}`:'0')+' of '+tasks.length;
 root.querySelector('[data-page="-1"]').disabled=inboxUI.page===0;root.querySelector('[data-page="1"]').disabled=inboxUI.page===pages-1;
 let lastDay='';const today=new Date().toDateString(),yesterday=new Date(Date.now()-86400000).toDateString();
 root.querySelector('.inbox-tasks').innerHTML=visible.length?visible.map(n=>{
  const a=assets.get(n.asset_id),thumbnail=n.result?.url||a?.thumbnail,date=new Date(inboxUI.sort==='updated'?([...(n.updates||[])].reverse().find(u=>u.kind!=='progress')?.created_at||n.queued_at||n.created_at):(n.queued_at||n.created_at));
  const day=date.toDateString(),label=day===today?'Today':day===yesterday?'Yesterday':date.toLocaleDateString([],{month:'long',day:'numeric',year:date.getFullYear()!==new Date().getFullYear()?'numeric':undefined});
  const group=day!==lastDay?'<div class="inbox-date-group">'+escape(label)+'</div>':'';lastDay=day;
  return group+`<button class="inbox-task" data-task="${escape(n.id)}"><span class="inbox-thumb">${thumbnail?`<img src="${escape(thumbnail)}" alt="" loading="lazy">`:'—'}</span><span class="inbox-task-copy"><strong>${escape(a?.name||n.asset_id)}</strong><span class="inbox-task-request">${escape(n.body)}</span><small>${frameIdentity(a,n.frame==='2.png'?1:0)} ${personIdentity(n.author)}</small></span><span class="inbox-status ${n.status}">${['queued','in_progress'].includes(n.status)?queueIcon():''}${labels[n.status]}</span><time class="inbox-time" title="${escape(date.toLocaleString())}">${escape(date.toLocaleTimeString([],{hour:'numeric',minute:'2-digit'}))}</time></button>`;
 }).join(''):'<p class="inbox-empty">'+(inboxUI.query||inboxUI.filter!=='all'?'No matching tasks.':'No tasks yet.')+'</p>';
 root.querySelectorAll('[data-task]').forEach(button=>button.onclick=async()=>{const note=state.notes.find(n=>n.id===button.dataset.task);if(!note)return;if(note.asset_id.startsWith('animal-')){selectedSpirit=note.asset_id.startsWith('animal-bison--')?'bison':'monkey';}switchView(state.assets.find(a=>a.id===note.asset_id)?.asset_type==='animal_spirit'?'spirits':state.assets.find(a=>a.id===note.asset_id)?.asset_type==='pose'?'poses':'library');await selectAsset(note.asset_id);if(state.selected!==note.asset_id)return;state.frame=note.frame==='2.png'?1:0;renderFrame();selectNote(note.id,true);});
}

function updateViewIndicator(){const nav=$('.views'),active=nav.querySelector('.active');if(!active)return;let indicator=nav.querySelector('.view-indicator');if(!indicator){indicator=document.createElement('span');indicator.className='view-indicator';indicator.setAttribute('aria-hidden','true');nav.prepend(indicator);}indicator.style.width=active.offsetWidth+'px';indicator.style.height=active.offsetHeight+'px';indicator.style.transform=`translate(${active.offsetLeft}px,${active.offsetTop}px)`;}
new ResizeObserver(updateViewIndicator).observe($('.views'));

function switchView(view){

 const previousView=state.view;state.view=view;const settingsView=['ground','keyarts'].includes(view);

 $('#library').hidden=!['library','spirits','poses'].includes(view);$('#inbox').hidden=view!=='inbox';$('#ground').hidden=!settingsView;

 history.replaceState(null,'',`${view==='poses'?'/poses':view==='spirits'?'/animal-spirits':view==='keyarts'?'/key-arts':view==='ground'?'/global-settings':view==='inbox'?'/agent-inbox':'/'}${state.selected?'#'+encodeURIComponent(state.selected):''}`);

 document.querySelectorAll('[data-view]').forEach(b=>{const active=b.dataset.view===(['spirits','poses'].includes(view)?'library':view);b.classList.toggle('active',active);b.setAttribute('aria-pressed',active);});
 document.querySelectorAll('[data-art-mode]').forEach(b=>b.setAttribute('aria-pressed',String(b.dataset.artMode===view)));
 updateViewIndicator();

 if(settingsView){const arts=view==='keyarts';$('#ground .settings-heading h2').textContent=arts?'Key Arts':'Global Settings';$('#ground').classList.toggle('keyarts-page',arts);$('#keyart-submenu').hidden=!arts;document.querySelectorAll('[data-settings-tab]').forEach(b=>b.hidden=arts||b.dataset.settingsTab==='keyarts');$('#ground .settings-heading button[type=submit]').hidden=arts;setSettingsTab(arts?'keyarts':'resolutions');renderGround().catch(e=>fail(e.message));}

 if(['library','spirits','poses'].includes(view)){renderQueue();const current=state.assets.find(a=>a.id===state.selected);if(current&&!assetInView(current)){const target=view==='poses'?'pose--'+(current.parent_asset_id||current.id):view==='spirits'?'animal-'+selectedSpirit+'--'+(current.parent_asset_id||current.id):current.parent_asset_id;state.frame=0;selectAsset(target||state.assets.find(assetInView)?.id);}else if(!current){const first=state.assets.find(assetInView);if(first)selectAsset(first.id);}}
 if(view==='inbox')renderInbox();renderHistory().catch(e=>fail(e.message));

}



let noteEpoch=0;



async function refresh() {



  const startedEpoch=noteEpoch;



  const [data, library] = await Promise.all([api('/api/notes',null,{silent:true}), api('/api/assets',null,{silent:true})]);



  library.assets.forEach(a=>{a.frames=[a.frames.find(f=>f?.name==='1.png')||null,a.frames.find(f=>f?.name==='2.png')||null];});

  const libraryChanged = JSON.stringify(state.assets)!==JSON.stringify(library.assets);



  const previous = baseAsset(); const latest = library.assets.find(a=>a.id===state.selected);



  const versionChanged = previous && latest && latest.version !== previous.version;



  state.assets = library.assets;



  if(versionChanged && ($('#note-body').value.trim() || window.WorkoutViewer?.hasDraft() || $('#frame-prompt')?.dataset.dirty==='true')) {



    // Keep the reviewed version attached to an unsent draft; never silently move its pin.



    state.assets = state.assets.map(a=>a.id===previous.id ? previous : a);



    $('#submit-status').textContent='A new version is available. Copy your draft, then reload to review it before submitting.';



  } else if(versionChanged) { selectAsset(state.selected); }



  const incoming=startedEpoch===noteEpoch&&!state.notes.some(n=>n.local_pending)?data.notes:state.notes;



  const changed=JSON.stringify(incoming)!==JSON.stringify(state.notes); state.notes=incoming;



  if(libraryChanged){renderSummary();renderQueue();}



  if(changed){renderSummary();renderQueue();renderNotes();renderFrame();if(state.view==='inbox')renderInbox();renderHistory(true).catch(e=>fail(e.message));}



  $('#sync').textContent='Updated';



}



async function load() {



  const [a,n] = await Promise.all([api('/api/assets'),api('/api/notes')]);



  a.assets.forEach(a=>{a.frames=[a.frames.find(f=>f?.name==='1.png')||null,a.frames.find(f=>f?.name==='2.png')||null];});

  state.assets=a.assets;state.notes=n.notes;$('#app').hidden=false;$('#login').hidden=true;$('#error').hidden=true;



  await window.WorkoutViewer?.refreshSettings();



  $('#search').disabled=false;document.querySelectorAll('[data-filter]').forEach(b=>b.disabled=false);

  renderSummary();renderQueue();



  const hash=decodeURIComponent(location.hash.slice(1));const initial=state.assets.find(a=>a.id===hash) || state.assets.find(a=>a.status==='needs-review' && a.frames.filter(Boolean).length) || state.assets[0];



  if(initial)selectAsset(initial.id);else{$('#workspace').innerHTML='<div class="empty"><strong>Waiting for the library</strong><p>Download the source assets, then reload this page.</p></div>';$('#note-form').hidden=true;}



  $('#sync').textContent='Updated';



  if(location.pathname==='/poses'||state.selected?.startsWith('pose--'))switchView('poses');else if(['/ground-truth','/global-settings'].includes(location.pathname))switchView('ground');else if(location.pathname==='/animal-spirits'){selectedSpirit=state.selected?.startsWith('animal-bison--')?'bison':'monkey';switchView('spirits');}else if(location.pathname==='/key-arts')switchView('keyarts');else if(['/inbox','/agent-inbox'].includes(location.pathname))switchView('inbox');



}



$('#search').oninput=()=>{$('#clear-search').hidden=!$('#search').value;renderQueue();};



$('#clear-search').onclick=()=>{$('#search').value='';$('#clear-search').hidden=true;renderQueue();$('#search').focus();};







document.querySelectorAll('[data-filter]').forEach(b=>b.onclick=()=>{state.filter=b.dataset.filter;document.querySelectorAll('[data-filter]').forEach(x=>{x.classList.toggle('active',x===b);x.setAttribute('aria-pressed',x===b);});renderQueue();});



document.querySelectorAll('[data-view]').forEach(b=>b.onclick=()=>switchView(b.dataset.view));
document.querySelectorAll('[data-art-mode]').forEach(b=>b.onclick=()=>switchView(b.dataset.artMode));




let themePaint;



$('#theme').onclick=()=>{cancelAnimationFrame(themePaint);document.documentElement.classList.add('theme-switching');const dark=document.documentElement.dataset.theme!=='dark';document.documentElement.dataset.theme=dark?'dark':'light';$('#theme').textContent=dark?'Light':'Dark';$('#theme').setAttribute('aria-label',`Switch to ${dark?'light':'dark'} appearance`);themePaint=requestAnimationFrame(()=>{themePaint=requestAnimationFrame(()=>document.documentElement.classList.remove('theme-switching'));});};



$('#annotate').onclick=()=>{state.annotating=!state.annotating;if(!state.annotating)state.pin=null;renderFrame();if(state.annotating){$('#preview').tabIndex=0;$('#preview').setAttribute('role','button');$('#preview').setAttribute('aria-label','Press Enter to place a pin at the center of this frame');$('#preview').focus({preventScroll:true});}else{$('#preview').removeAttribute('tabindex');$('#preview').removeAttribute('role');$('#preview').removeAttribute('aria-label');}};



function placePin(x,y){state.pin={x,y};state.annotating=false;renderFrame();$('#note-body').focus({preventScroll:true});}



$('#preview').onclick=e=>{if(!state.annotating)return;const r=e.target.getBoundingClientRect();placePin((e.clientX-r.left)/r.width,(e.clientY-r.top)/r.height);};



$('#preview').onkeydown=e=>{if(state.annotating && ['Enter',' '].includes(e.key)){e.preventDefault();placePin(.5,.5);}if(e.key==='Escape'){state.annotating=false;state.pin=null;renderFrame();$('#annotate').focus();}};



$('#preview').onload=()=>{if($('#frame-size'))$('#frame-size').textContent=`${$('#preview').naturalWidth} × ${$('#preview').naturalHeight}`;};



$('#preview').onerror=()=>{$('#preview').hidden=true;$('#image-empty').hidden=false;$('#image-empty').textContent='Couldn’t load this image.';};



$('#note-form').onsubmit=async e=>{



  e.preventDefault();const a=asset();if(!a||!a.frames[state.frame]||$('#submit-note').disabled)return;



  const drawingDraft=window.WorkoutViewer?.payload();



  const body={drawing:drawingDraft?.value||null,asset_id:a.id,version:a.version,frame:a.frames[state.frame]?.name||null,pin:state.pin,author:$('#author').value,body:$('#note-body').value,submit:false};



  const pending={...body,id:'pending-'+crypto.randomUUID(),created_at:new Date().toISOString(),status:'saving',updates:[],local_pending:true};



  const sameContext=()=>state.selected===body.asset_id&&asset()?.version===body.version&&asset()?.frames[state.frame]?.name===body.frame;



  $('#submit-note').disabled=true;$('#submit-status').textContent='Saving note';



  noteEpoch++;state.notes.unshift(pending);state.pin=null;



  noteFilter='all';$('#note-search').value='';document.querySelectorAll('[data-note-filter]').forEach(b=>b.setAttribute('aria-pressed',String(b.dataset.noteFilter==='all')));



  renderNotes();renderFrame();$('#notes').scrollTop=0;



  try{



    const saved=await api('/api/notes',body);



    noteEpoch++;state.notes=state.notes.filter(n=>n.id!==pending.id&&n.id!==saved.id);state.notes.unshift(saved);



    if(sameContext()&&$('#note-body').value===body.body){$('#note-body').value='';window.WorkoutViewer?.committed(drawingDraft?.key);}



    $('#submit-status').textContent='Saved.';renderNotes();renderFrame();



    refresh().catch(e=>fail(e.message));



  }catch(error){



    noteEpoch++;state.notes=state.notes.filter(n=>n.id!==pending.id);



    if(sameContext())state.pin=body.pin;



    $('#submit-status').textContent=error.message;renderNotes();renderFrame();



  }finally{$('#submit-note').disabled=false;}



};



$('#login').onsubmit=async e=>{e.preventDefault();try{await api('/api/session',{token:$('#token').value});$('#token').value='';await load();}catch(e){fail(e.message);}};



const angleNames=['Front','Front left','Left','Back left','Back','Back right','Right','Front right'];



let canvasZoom=1,canvasPan={x:32,y:48},canvasNeedsFit=true;



let keyartCategory="chloe", uploadCategory="chloe", uploadReference=null, selectedReference=null;



const keyartLabels={chloe:"Chloe",carlos:"Carlos",shirts:"Shirts",pants:"Pants",accessories:"Accessories","animal-spirits":"Animal Spirits","gym-equipment":"Gym Equipments"};



let globalSettings=null, selectedAngle=0, uploadSlot=0, settingsDirty=false, historyRequest=0;



function setSettingsTab(tab){



  $('#system-view').hidden=tab!=='system';$('#ground .settings-heading button[type=submit]').hidden=tab!=='resolutions';$('#keyarts-view').hidden=tab!=='keyarts';$('#resolutions-view').hidden=tab!=='resolutions';



  document.querySelectorAll('[data-settings-tab]').forEach(b=>{b.classList.toggle('active',b.dataset.settingsTab===tab);b.setAttribute('aria-pressed',b.dataset.settingsTab===tab);});



  if(tab==='resolutions'){canvasNeedsFit=true;renderSizePreview();}



}



document.querySelectorAll('[data-settings-tab]').forEach(b=>b.onclick=()=>{



  if(b.dataset.settingsTab==='keyarts'){



    const submenu=$('#keyart-submenu');



    submenu.hidden=!$('#keyarts-view').hidden&&!submenu.hidden;



    b.setAttribute('aria-expanded',String(!submenu.hidden));



  }



  setSettingsTab(b.dataset.settingsTab);



});



function toggleHistory(open){



  $('#change-history').hidden=!open;



  $('#history-toggle').setAttribute('aria-expanded',String(open));



  if(open){renderHistory().catch(e=>fail(e.message));$('#history-close').focus();}



}



$('#history-toggle').onclick=()=>toggleHistory($('#change-history').hidden);



$('#history-close').onclick=()=>{toggleHistory(false);$('#history-toggle').focus();};



document.addEventListener('keydown',e=>{if(e.key==='Escape'&&!$('#change-history').hidden){toggleHistory(false);$('#history-toggle').focus();}});



document.addEventListener('pointerdown',e=>{if(!$('#change-history').hidden&&!$('#history-floating').contains(e.target))toggleHistory(false);});



function historyAuthor(){return $('#author').value.trim() || 'Dashboard';}



async function renderHistory(silent=false){

  if($('#history-floating').hidden)return;



  const request=++historyRequest,scope=['ground','keyarts'].includes(state.view)?'settings':state.view==='inbox'?'inbox':'asset';



  const data=await api(`/api/history?scope=${scope}&asset_id=${encodeURIComponent(state.selected || '')}`,null,{silent});



  if(request!==historyRequest)return;



  $('#history-context').textContent=state.view==='keyarts'?'Key Arts':state.view==='ground'?'Global Settings':state.view==='inbox'?'Agent Inbox':(asset()?.name||'Assets');



  $('#history-stack').innerHTML=data.events.length?data.events.map(e=>`<article class="history-entry"><div><strong>${escape(e.summary.replace(/v\d+/g,versionLabel))}</strong><small>${escape(e.actor)} · ${escape(stamp(e.created_at))}${e.asset_id?' · '+escape(e.asset_id):''}</small></div><button data-restore-event="${escape(e.id)}" ${e.can_restore?'':'disabled'}>${escape(e.restore_label)}</button></article>`).join(''):'<p class="muted">No changes recorded yet.</p>';



  document.querySelectorAll('[data-restore-event]').forEach(button=>button.onclick=async()=>{



    const e=data.events.find(e=>e.id===button.dataset.restoreEvent),author=historyAuthor();if(!author)return;



    button.disabled=true;



    try{await api(`/api/history/${encodeURIComponent(e.id)}/restore`,{expected:e.expected,author});$('#history-status').textContent='Restored. Saved in history.';await refresh();if(['ground','keyarts'].includes(state.view))await renderGround(true);else if(state.view==='library'&&state.selected)selectAsset(state.selected);await renderHistory();}



    catch(error){$('#history-status').textContent=error.message;button.disabled=false;}



  });



}



async function renderGround(force=false){



  if(!force && settingsDirty && globalSettings){renderSizePreview();return;}



  globalSettings=await api('/api/settings');settingsDirty=false;



  for(const [id,value] of Object.entries({'main-width':globalSettings.main.width,'main-height':globalSettings.main.height,'thumb-width':globalSettings.thumbnail.width,'thumb-height':globalSettings.thumbnail.height,'safety-margin':globalSettings.safety_margin,'margin-range':globalSettings.safety_margin}))$('#'+id).value=value;



  renderKeyarts();renderSystemPrompt();



  canvasNeedsFit=true;renderSizePreview();



}



function renderKeyarts(){



  if(!globalSettings)return;



  renderReferenceUsage();

  renderCharacterDescription();

  const character=keyartCategory==='chloe'||keyartCategory==='carlos';



  const artworks=keyartCategory==='chloe'?globalSettings.artworks:(globalSettings.keyart_collections?.[keyartCategory]||[]);



  const names=character?angleNames:Array.from({length:Math.min(artworks.length+1,100)},(_,i)=>artworks[i]?.name||'New reference');



  $('#keyart-title').textContent=keyartLabels[keyartCategory];



  document.querySelectorAll('[data-keyart]').forEach(b=>{const active=b.dataset.keyart===keyartCategory;b.classList.toggle('active',active);b.setAttribute('aria-pressed',String(active));});



  $('#angle-grid').innerHTML=names.map((name,i)=>{const art=artworks[i];return `<article class="angle-slot"><div class="keyart-tile-media"><button class="angle-preview ${keyartCategory==='chloe'&&selectedAngle===i?'selected':''}" data-angle="${i}" aria-label="Preview ${name}" aria-pressed="${keyartCategory==='chloe'&&selectedAngle===i}">${art?`<img src="${escape(art.url)}" alt="${escape(name+' key artwork')}">`:'<span class="muted">Unassigned</span>'}</button><div class="keyart-tile-actions"><button data-upload-angle="${i}" aria-label="${art?'Replace':'Add'} ${escape(name)} artwork">${art?'Replace':'Add'}</button>${art?`<button data-remove-angle="${i}" aria-label="Remove ${escape(name)} artwork">Remove</button>`:''}</div></div><div class="angle-name">${escape(name)}</div></article>`;}).join('');



  const previewAngle=i=>{if(keyartCategory==='chloe')selectedAngle=i;openKeyartPreview({category:keyartCategory,slot:i,title:names[i],art:artworks[i],referenceId:character?'character.'+keyartCategory:null});};

  document.querySelectorAll('[data-angle]').forEach(b=>b.onclick=()=>previewAngle(Number(b.dataset.angle)));

  document.querySelectorAll('[data-upload-angle]').forEach(b=>b.onclick=()=>previewAngle(Number(b.dataset.uploadAngle)));



  document.querySelectorAll('[data-remove-angle]').forEach(b=>b.onclick=()=>removeKeyartImage(keyartCategory,Number(b.dataset.removeAngle),names[Number(b.dataset.removeAngle)]));



}



document.querySelectorAll('[data-keyart]').forEach(b=>b.onclick=()=>{keyartCategory=b.dataset.keyart;setSettingsTab('keyarts');renderKeyarts();});



function settingsAuthor(){return $('#author').value.trim() || 'Dashboard';}



function renderSizePreview(){



  if(!globalSettings)return;



  const w=Number($('#main-width').value),h=Number($('#main-height').value),tw=Number($('#thumb-width').value),th=Number($('#thumb-height').value),margin=Number($('#safety-margin').value);



  if(![w,h,tw,th].every(x=>Number.isFinite(x)&&x>0))return;



  const image=globalSettings.artworks[selectedAngle]?.url || asset()?.frames[0]?.url;



  $('#preview-source').textContent=globalSettings.artworks[selectedAngle]?`Keyart · ${angleNames[selectedAngle]}`:`Preview · ${asset()?.name || 'No artwork'}`;



  for(const [id,width,height] of [['main-canvas',w,h],['thumb-canvas',tw,th]]){



    const inset=Math.min(40,Math.max(0,Number.isFinite(margin)?margin:0));
    const canvas=$('#'+id);canvas.style.width=`${width}px`;canvas.style.height=`${height}px`;canvas.querySelector('.safe-area').style.inset=`${inset}%`;const img=canvas.querySelector('img');img.style.position='absolute';img.style.inset=`${inset}%`;img.style.width=`${100-inset*2}%`;img.style.height=`${100-inset*2}%`;img.hidden=!image;if(image)img.src=image;



  }



  $('#thumb-board').style.left=`${w+120}px`;



  $('#main-caption').textContent=`Main · ${w} × ${h}`;$('#thumb-caption').textContent=`Thumbnail · ${tw} × ${th}`;



  if($('#resolutions-view').hidden)return;



  if(canvasNeedsFit){fitCanvas();canvasNeedsFit=false;}else updateCanvasTransform();



}



function updateCanvasTransform(){



  $('#canvas-world').style.transform=`translate(${canvasPan.x}px,${canvasPan.y}px) scale(${canvasZoom})`;



  $('#canvas-world').style.setProperty('--canvas-inverse',1/canvasZoom);



  $('#zoom-value').textContent=Math.round(canvasZoom*100)+'%';



}



function fitCanvas(){



  const area=$('#size-preview'),w=Number($('#main-width').value)+Number($('#thumb-width').value)+120,h=Math.max(Number($('#main-height').value),Number($('#thumb-height').value));



  canvasZoom=Math.max(.02,Math.min((area.clientWidth-64)/w,(area.clientHeight-100)/h,1));



  canvasPan={x:Math.max(32,(area.clientWidth-w*canvasZoom)/2),y:Math.max(48,(area.clientHeight-h*canvasZoom)/2)};updateCanvasTransform();



}



function zoomCanvas(factor,x=$('#size-preview').clientWidth/2,y=$('#size-preview').clientHeight/2){const next=Math.min(4,Math.max(.02,canvasZoom*factor));canvasPan={x:x-(x-canvasPan.x)*next/canvasZoom,y:y-(y-canvasPan.y)*next/canvasZoom};canvasZoom=next;updateCanvasTransform();}



$('#zoom-in').onclick=()=>zoomCanvas(1.2);$('#zoom-out').onclick=()=>zoomCanvas(1/1.2);$('#zoom-fit').onclick=fitCanvas;



$('#size-preview').addEventListener('wheel',e=>{e.preventDefault();const r=e.currentTarget.getBoundingClientRect();zoomCanvas(Math.exp(-e.deltaY*.001),e.clientX-r.left,e.clientY-r.top);},{passive:false});



let canvasDrag=null;



$('#size-preview').onpointerdown=e=>{



  if(e.button!==0)return;const resize=e.target.closest('[data-resize]'),margin=e.target.closest('[data-margin]');



  if(!resize&&!margin&&e.target.closest('.size-canvas'))return;



  canvasDrag={type:resize?'resize':margin?'margin':'pan',kind:resize?.dataset.resize||margin?.dataset.margin,x:e.clientX,y:e.clientY,pan:{...canvasPan},margin:Number($('#safety-margin').value)};



  if(canvasDrag.kind){canvasDrag.width=Number($('#'+canvasDrag.kind+'-width').value);canvasDrag.height=Number($('#'+canvasDrag.kind+'-height').value);}



  e.currentTarget.setPointerCapture(e.pointerId);e.preventDefault();



};



$('#size-preview').onpointermove=e=>{



  if(!canvasDrag)return;const d=canvasDrag,dx=(e.clientX-d.x)/canvasZoom,dy=(e.clientY-d.y)/canvasZoom;



  if(d.type==='pan'){canvasPan={x:d.pan.x+e.clientX-d.x,y:d.pan.y+e.clientY-d.y};updateCanvasTransform();return;}



  if(d.type==='resize'){for(const [axis,value] of [['width',d.width+dx],['height',d.height+dy]])$('#'+d.kind+'-'+axis).value=Math.round(Math.min(8192,Math.max(16,value)));}



  else{$('#safety-margin').value=Math.round(Math.min(40,Math.max(0,d.margin+dy/d.height*100)));$('#margin-range').value=$('#safety-margin').value;}



  settingsDirty=true;renderSizePreview();



};



$('#size-preview').onpointerup=$('#size-preview').onpointercancel=()=>{canvasDrag=null;};



$('#size-preview').onkeydown=e=>{if(e.target!==e.currentTarget)return;if(e.key==='0'){e.preventDefault();fitCanvas();}if(e.key==='+'||e.key==='='){e.preventDefault();zoomCanvas(1.2);}if(e.key==='-'){e.preventDefault();zoomCanvas(1/1.2);}};



for(const button of document.querySelectorAll('[data-resize],[data-margin]'))button.onkeydown=e=>{



  if(!['ArrowLeft','ArrowRight','ArrowUp','ArrowDown'].includes(e.key))return;e.preventDefault();const sign=['ArrowRight','ArrowDown'].includes(e.key)?1:-1;



  if(button.dataset.resize){const axis=['ArrowLeft','ArrowRight'].includes(e.key)?'width':'height',input=$('#'+button.dataset.resize+'-'+axis);input.value=Math.max(16,Math.min(8192,Number(input.value)+16*sign));}



  else{$('#safety-margin').value=Math.max(0,Math.min(40,Number($('#safety-margin').value)+sign));$('#margin-range').value=$('#safety-margin').value;}



  settingsDirty=true;renderSizePreview();



};



$('#settings-form').oninput=e=>{settingsDirty=true;if(e.target.id==='margin-range')$('#safety-margin').value=e.target.value;if(e.target.id==='safety-margin')$('#margin-range').value=e.target.value;renderSizePreview();};



$('#settings-form').onsubmit=async e=>{e.preventDefault();const author=settingsAuthor();if(!author)return;const button=e.submitter;button.disabled=true;try{await api('/api/settings',{author,revision:globalSettings.revision,main:{width:Number($('#main-width').value),height:Number($('#main-height').value)},thumbnail:{width:Number($('#thumb-width').value),height:Number($('#thumb-height').value)},safety_margin:Number($('#safety-margin').value)});await renderGround(true);await window.WorkoutViewer?.refreshSettings();await renderHistory();$('#settings-status').textContent='Saved.';}catch(error){$('#settings-status').textContent=error.message;}finally{button.disabled=false;}};



$('#artwork-upload').onchange=async e=>{const file=e.target.files[0];if(file)await saveKeyartFile(file,keyartTarget||{category:uploadCategory,slot:uploadSlot,referenceId:uploadReference,title:file.name});e.target.value='';};



new ResizeObserver(()=>{if(state.view==='ground')renderSizePreview();}).observe($('#size-preview'));



load().catch(e=>fail(e.message));



setInterval(()=>{if(!document.hidden && !$('#app').hidden)refresh().catch(()=>{$('#sync').textContent='Connection lost · retrying';});},5000);





async function openRecipeReference(id){

  selectedReference=id;switchView('keyarts');await renderGround(true);

  const ref=globalSettings.reference_assets.find(r=>r.id===id);if(!ref)return;

  keyartCategory=ref.category;setSettingsTab('keyarts');renderKeyarts();

  document.getElementById('reference-'+id)?.scrollIntoView({block:'nearest'});

}

function referenceFrameIndex(a,name){const i=a.frames.findIndex(f=>f?.name===name);return i>=0?i:name==='2.png'?1:0;}

function referenceExercises(id){return state.assets.filter(a=>Object.values(a.properties||{}).some(p=>p.recipe?.includes(id))).sort((a,b)=>a.name.localeCompare(b.name));}

let usagePopover=null,usageAnchor=null;

function closeUsagePopover(){usagePopover?.remove();usagePopover=null;usageAnchor?.setAttribute('aria-expanded','false');usageAnchor=null;}

function openUsagePopover(ref,anchor){

  const same=usageAnchor===anchor;closeUsagePopover();if(same)return;

  const exercises=referenceExercises(ref.id);usageAnchor=anchor;anchor.setAttribute('aria-expanded','true');

  const panel=document.createElement('section');usagePopover=panel;panel.className='usage-popover';panel.setAttribute('role','dialog');panel.setAttribute('aria-label',ref.name+' used in');

  panel.innerHTML=`<header><strong>${escape(ref.name)}</strong><button class="usage-close" aria-label="Close usage">×</button></header><input type="search" placeholder="Search exercises" aria-label="Search linked exercises"><div class="usage-results"></div>`;

  document.body.append(panel);

  const input=panel.querySelector('input'),results=panel.querySelector('.usage-results');

  function draw(){const q=input.value.trim().toLowerCase(),matches=exercises.filter(a=>a.name.toLowerCase().includes(q));results.innerHTML=matches.length?matches.map(a=>`<button class="usage-exercise" data-exercise="${escape(a.id)}"><span class="usage-thumb">${a.thumbnail?`<img src="${escape(a.thumbnail)}" alt="" loading="lazy">`:'—'}</span><span>${escape(a.name)}</span></button>`).join(''):'<p class="usage-empty">'+(exercises.length?'No matching exercises':'Not used yet')+'</p>';results.querySelectorAll('[data-exercise]').forEach(b=>b.onclick=()=>{const id=b.dataset.exercise;closeUsagePopover();switchView('library');selectAsset(id);});}

  draw();input.oninput=draw;panel.querySelector('.usage-close').onclick=()=>{closeUsagePopover();anchor.focus({preventScroll:true});};

  const r=anchor.getBoundingClientRect(),width=Math.min(340,innerWidth-24);panel.style.width=width+'px';panel.style.left=Math.max(12,Math.min(r.left,innerWidth-width-12))+'px';panel.style.top=Math.max(12,Math.min(r.bottom+8,innerHeight-panel.offsetHeight-12))+'px';input.focus({preventScroll:true});

}

document.addEventListener('pointerdown',e=>{if(usagePopover&&!usagePopover.contains(e.target)&&!usageAnchor?.contains(e.target))closeUsagePopover();},true);

document.addEventListener('keydown',e=>{if(e.key==='Escape'&&usagePopover){const anchor=usageAnchor;closeUsagePopover();anchor?.focus({preventScroll:true});}});

window.addEventListener('resize',closeUsagePopover);

document.addEventListener('scroll',e=>{if(usagePopover&&!usagePopover.contains(e.target))closeUsagePopover();},true);

function renderReferenceUsage(){

  closeUsagePopover();

  let panel=$('#reference-usage');if(!panel){panel=document.createElement('section');panel.id='reference-usage';$('#angle-grid').after(panel);}

  const refs=(globalSettings.reference_assets||[]).filter(r=>r.category===keyartCategory),characterCategory=['chloe','carlos'].includes(keyartCategory);

  panel.classList.toggle('equipment-reference-grid',!characterCategory);$('#angle-grid').hidden=!characterCategory;

  panel.innerHTML=refs.map(ref=>{

    const count=referenceExercises(ref.id).length,arts=ref.category==='chloe'?globalSettings.artworks:(globalSettings.keyart_collections?.[ref.category]||[]),art=ref.kind==='Character'?arts.find(Boolean):arts.find(x=>x?.reference_id===ref.id);

    const usage=`<button class="reference-usage-count" data-usage="${escape(ref.id)}" aria-label="${escape(ref.name)} used in ${count} exercises" aria-haspopup="dialog" aria-expanded="false">${count} ${count===1?'exercise':'exercises'}</button>`;

    if(characterCategory)return `<div class="reference-character-usage" id="reference-${escape(ref.id)}"><span>Used in</span>${usage}</div>`;

    return `<article class="angle-slot reference-equipment ${selectedReference===ref.id?'reference-selected':''}" id="reference-${escape(ref.id)}"><div class="keyart-tile-media"><button class="angle-preview" data-reference-upload="${escape(ref.id)}" aria-label="View ${escape(ref.name)} reference">${art?`<img src="${escape(art.url)}" alt="${escape(ref.name)}">`:'<span class="muted">Unassigned</span>'}</button><div class="keyart-tile-actions">${ref.kind==='Animal Spirit'?`<button data-spirit-description="${escape(ref.id)}" aria-label="${escape(ref.name)} description">Description</button>`:''}<button data-reference-upload="${escape(ref.id)}" aria-label="${art?'Replace':'Add'} ${escape(ref.name)} artwork">${art?'Replace':'Add'}</button>${art?`<button data-reference-remove="${escape(ref.id)}" aria-label="Remove ${escape(ref.name)} artwork">Remove</button>`:''}</div></div><div class="reference-caption"><div class="angle-name">${escape(ref.name)}</div>${usage}</div></article>`;

  }).join('');

  panel.hidden=!panel.children.length;

  panel.querySelectorAll('[data-spirit-description]').forEach(b=>b.onclick=()=>openSpiritDescription(b.dataset.spiritDescription));

  panel.querySelectorAll('[data-usage]').forEach(b=>b.onclick=()=>openUsagePopover(refs.find(r=>r.id===b.dataset.usage),b));

  panel.querySelectorAll('[data-reference-remove]').forEach(b=>b.onclick=()=>{const ref=refs.find(r=>r.id===b.dataset.referenceRemove),arts=globalSettings.keyart_collections?.[ref.category]||[];removeKeyartImage(ref.category,arts.findIndex(a=>a?.reference_id===ref.id),ref.name);});

  panel.querySelectorAll('[data-reference-upload]').forEach(b=>b.onclick=()=>{const ref=refs.find(r=>r.id===b.dataset.referenceUpload),arts=globalSettings.keyart_collections?.[ref.category]||[],slot=arts.findIndex(a=>a?.reference_id===ref.id);openKeyartPreview({category:ref.category,slot:slot<0?arts.length:slot,referenceId:ref.id,title:ref.name,art:slot<0?null:arts[slot]});});

}

function referenceDescriptionEditor(section,ref){

 if(section.dataset.reference===ref.id&&section.querySelector('textarea')?.readOnly===false)return;

 section.dataset.reference=ref.id;

 section.innerHTML=`<div class="description-editor"><label class="property-label reference-description-label" for="ref-description-${escape(ref.id)}">Description <span class="muted">for agents</span></label><textarea id="ref-description-${escape(ref.id)}" rows="4" readonly disabled placeholder="Describe appearance and visual style…">${escape(ref.description||'')}</textarea><div class="property-actions description-controls"><span role="status"></span><button data-ref-cancel style="visibility:hidden">Cancel</button><button data-ref-save class="primary">Edit</button></div></div>`;

 const input=section.querySelector('textarea'),button=section.querySelector('[data-ref-save]'),cancel=section.querySelector('[data-ref-cancel]'),status=section.querySelector('[role=status]');let editing=false,baseline=input.value,revision=globalSettings.revision;

 const mode=value=>{editing=value;input.readOnly=!value;input.disabled=!value;button.textContent=value?'Save':'Edit';cancel.style.visibility=value?'visible':'hidden';};

 cancel.onclick=()=>{input.value=baseline;status.textContent='';mode(false);};

 button.onclick=async()=>{

  if(!editing){baseline=input.value;revision=globalSettings.revision;mode(true);status.textContent='';return;}

  button.disabled=true;cancel.disabled=true;input.readOnly=true;input.disabled=true;

  try{globalSettings=await api('/api/settings',{revision,reference_id:ref.id,description:input.value,author:settingsAuthor()},{silent:true});baseline=input.value;mode(false);}

  catch(e){status.textContent=e.message;mode(true);}

  finally{button.disabled=false;cancel.disabled=false;}

 };

}

function renderCharacterDescription(){

 let section=$('#character-description-panel');if(!section){section=document.createElement('section');section.id='character-description-panel';$('#angle-grid').before(section);}

 const ref=globalSettings.reference_assets.find(r=>r.category===keyartCategory&&r.kind==='Character');section.hidden=!ref;if(ref)referenceDescriptionEditor(section,ref);

}

function openSpiritDescription(id){

 const ref=globalSettings.reference_assets.find(r=>r.id===id&&r.kind==='Animal Spirit');if(!ref)return;

 let dialog=$('#spirit-description-dialog');if(!dialog){dialog=document.createElement('dialog');dialog.id='spirit-description-dialog';dialog.className='reference-description-dialog';document.body.append(dialog);dialog.addEventListener('click',e=>{if(e.target===dialog){const r=dialog.getBoundingClientRect();if(e.clientX<r.left||e.clientX>r.right||e.clientY<r.top||e.clientY>r.bottom)dialog.close();}});}

 dialog.innerHTML=`<header><strong>${escape(ref.name)}</strong><button aria-label="Close description">×</button></header><section></section>`;dialog.querySelector('header button').onclick=()=>dialog.close();referenceDescriptionEditor(dialog.querySelector('section'),ref);dialog.showModal();

}



let systemPromptEditing=false,systemPromptDraft=null;

function renderSystemPrompt(){

 const panel=$('#system-view');if(!globalSettings)return;

 panel.innerHTML=`<div class="character-description-heading"><h3>System prompt <span class="muted">for agents</span></h3>${systemPromptEditing?'':'<button data-system-edit>Edit</button>'}</div>${systemPromptEditing?`<textarea aria-label="System prompt" rows="12">${escape(systemPromptDraft??globalSettings.system_prompt??'')}</textarea><div class="property-actions"><span role="status"></span><button data-system-cancel>Cancel</button><button data-system-save class="primary">Save</button></div>`:`<div class="system-rules">${(globalSettings.system_prompt||'No instructions yet.').split(/\n\s*\n/).map(rule=>{const split=rule.indexOf(':');return split>0&&split<24?`<div class="system-rule"><strong>${escape(rule.slice(0,split))}</strong><p>${escape(rule.slice(split+1).trim())}</p></div>`:`<div class="system-rule"><p>${escape(rule)}</p></div>`;}).join('')}</div>`}`;

 panel.querySelector('[data-system-edit]')?.addEventListener('click',()=>{systemPromptEditing=true;renderSystemPrompt();panel.querySelector('textarea').focus();});

 if(!systemPromptEditing)return;const input=panel.querySelector('textarea');input.oninput=()=>systemPromptDraft=input.value;

 panel.querySelector('[data-system-cancel]').onclick=()=>{systemPromptEditing=false;systemPromptDraft=null;renderSystemPrompt();};

 panel.querySelector('[data-system-save]').onclick=async()=>{const text=input.value;panel.querySelectorAll('button,textarea').forEach(x=>x.disabled=true);try{globalSettings=await api('/api/settings',{revision:globalSettings.revision,system_prompt:text,author:$('#author').value||'Dashboard'},{silent:true});systemPromptEditing=false;systemPromptDraft=null;renderSystemPrompt();}catch(e){panel.querySelector('[role=status]').textContent=e.message;panel.querySelectorAll('button,textarea').forEach(x=>x.disabled=false);}};

}



async function removeKeyartImage(category,slot,name){

 if(slot<0||!await window.confirmAction({title:'Remove artwork?',message:`Remove ${name}'s reference image?`,confirmLabel:'Remove',destructive:true}))return;

 try{globalSettings=await api('/api/settings/artwork',{category,slot,remove:true,revision:globalSettings.revision,author:settingsAuthor()},{silent:true});renderKeyarts();renderSizePreview();await window.WorkoutViewer?.refreshSettings();}catch(e){$('#settings-status').textContent=e.message;}

}
