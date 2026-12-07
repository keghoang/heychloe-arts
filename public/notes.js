function agentUpdateText(u,n){if(u.kind==='result'){if(u.message_code==='note_addressed')return 'Addressed: '+(u.request_text||'');if(u.message_code==='first_image_generated'||(!u.source_version&&n?.generation_mode==='generate'))return 'First image generated.';if(u.message_code==='update_generated')return 'Update generated.';return 'New image generated.';}return u.kind==='progress'?'Needs attention.':u.body;}
/* Note-owned drawings and review actions. Loaded after the canvas controller. */
const noteIcon=name=>`<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.7" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">${CarlosInk.ICONS[name]||CarlosInk.ICONS.edit}</svg>`;
noteUI.drawing=null;
noteUI.pendingActions=new Map();
noteUI.allVersions=false;
$('#note-scope').onclick=()=>{noteUI.allVersions=!noteUI.allVersions;renderNotes();};
const noteStage=n=>['queued','in_progress','blocked'].includes(n.status)?'queued':n.status==='for_review'?'for_review':n.status==='done'?'done':'note';
const noteLocked=n=>['queued','in_progress'].includes(n.status);
async function noteWritable(n){
 if(!noteLocked(n))return n;
 const ok=await window.confirmAction({title:'Unqueue to edit?',message:n.status==='in_progress'?'This cancels the current agent claim. Its unfinished result will not be accepted.':'This removes the note from the agent queue.',confirmLabel:'Unqueue & edit'});
 return ok?await mutateNote(n,'unqueue'):null;
}
async function showNoteFrame(n,version=n.version){
 if(noteUI.drawing||window.WorkoutViewer.hasDraft()||$('#note-body').value.trim())throw Error('Submit your note or save your drawing first.');
 if(state.selected!==n.asset_id)await selectAsset(n.asset_id);
 const data=await api(`/api/assets/${encodeURIComponent(n.asset_id)}/versions`,null,{silent:true});versionCatalog.set(n.asset_id,data.versions);
 const index=n.frame==='2.png'?1:0,selected=frameVersions.get(n.asset_id)||{};selected[index]=version;frameVersions.set(n.asset_id,selected);state.frame=index;noteUI.selected=n.id;state.pin=null;renderFrame();renderNotes();const label=document.querySelector('#result-inspector .inspection-version');if(label)label.textContent=versionLabel(version);
}
function openApprovedImage(n,version){
 const result=(n.updates||[]).findLast(u=>u.kind==='result'&&u.version===version);if(!result?.url)return;
 const dialog=document.createElement('dialog');dialog.className='recipe-image-preview approved-image-preview';dialog.setAttribute('aria-label','Approved image');
 dialog.innerHTML=`<header><strong>${frameIdentity(state.assets.find(a=>a.id===n.asset_id),n.frame==='2.png'?1:0)} Â· ${escape(versionLabel(version))}</strong><button aria-label="Close image preview">Ã—</button></header><img src="${escape(result.url)}" alt="Approved image ${escape(versionLabel(version))}">`;
 document.body.append(dialog);dialog.querySelector('button').onclick=()=>dialog.close();dialog.onclose=()=>dialog.remove();dialog.onclick=e=>{if(e.target===dialog){const r=dialog.getBoundingClientRect();if(e.clientX<r.left||e.clientX>r.right||e.clientY<r.top||e.clientY>r.bottom)dialog.close();}};dialog.showModal();
}
// Reuse the canvas and note submission path so inspection never edits the version in use.
async function openResultInspector(n,version){
 if(window.WorkoutViewer.hasDraft()||$('#note-body').value.trim()||noteUI.drawing){await window.confirmAction({title:'Finish your note first',message:'Submit your note or save your drawing before opening another result.',confirmLabel:'OK'});return;}
 await showNoteFrame(n,version);
 if(document.getElementById('result-inspector'))return;
 const returnFocus=document.activeElement,workspace=$('#workspace'),discussion=$('.discussion');
 const anchors=[workspace,discussion].map(el=>{const marker=document.createComment('inspection return');el.before(marker);return [el,marker];});
 const overlay=document.createElement('div');overlay.id='result-inspector';overlay.setAttribute('role','dialog');overlay.setAttribute('aria-modal','true');overlay.setAttribute('aria-label','Inspect result');
 overlay.innerHTML='<section class="result-inspector-panel"><header><strong>Inspect result</strong><span class="inspection-version"></span><button type="button" data-inspect-close aria-label="Close result">Ã—</button></header><div class="result-inspector-body"></div></section>';
 overlay.querySelector('.inspection-version').textContent=versionLabel(version);
 overlay.querySelector('.result-inspector-body').append(workspace,discussion);document.body.append(overlay);
 const context=document.createElement('section');context.className='inspection-context';context.innerHTML='<h2>Result feedback</h2><div>'+frameIdentity(state.assets.find(a=>a.id===n.asset_id),n.frame==='2.png'?1:0)+' <span>'+escape(versionLabel(version))+'</span></div><p>'+escape(n.body)+'</p>';discussion.prepend(context);
 const drawButton=document.createElement('button');drawButton.type='button';drawButton.className='inspection-draw';drawButton.innerHTML=noteIcon('edit')+'Draw-over';drawButton.setAttribute('aria-pressed','false');$('#annotation-entry').after(drawButton);
 const previousOverflow=document.body.style.overflow;document.body.style.overflow='hidden';
 const close=()=>{if(noteUI.drawing){noteUI.errors.set(noteUI.drawing.id,'Save your drawing before closing.');renderNotes();return;}if(window.WorkoutViewer.hasDraft()||$('#note-body').value.trim()){$('#note-body').focus();return;}state.pin=null;$('#annotation-bubble [data-bubble-close]')?.click();drawButton.remove();context.remove();anchors.forEach(([el,marker])=>marker.replaceWith(el));overlay.remove();document.body.style.overflow=previousOverflow;window.WorkoutViewer.render();returnFocus?.focus({preventScroll:true});};
 overlay.querySelector('[data-inspect-close]').onclick=close;
 overlay.onclick=e=>{if(e.target===overlay)close();};
 drawButton.onclick=()=>{const active=drawButton.getAttribute('aria-pressed')==='true';if(active){window.WorkoutViewer.stopDrawing();drawButton.setAttribute('aria-pressed','false');}else{window.WorkoutViewer.editNoteDrawing(null);drawButton.setAttribute('aria-pressed','true');}};
 overlay.onkeydown=e=>{if(e.key==='Escape'){e.preventDefault();e.stopPropagation();close();}if(e.key==='Tab'){const items=[...overlay.querySelectorAll('button,input,textarea,[tabindex="0"]')].filter(el=>!el.disabled&&el.getClientRects().length),first=items[0],last=items.at(-1);if(e.shiftKey&&document.activeElement===first){e.preventDefault();last?.focus();}else if(!e.shiftKey&&document.activeElement===last){e.preventDefault();first?.focus();}}};
 window.WorkoutViewer.render();overlay.querySelector('[data-inspect-close]').focus();
}
noteHTML=function(n){
 const editor=noteUI.editor?.id===n.id?noteUI.editor:null,painting=noteUI.drawing?.id===n.id,pending=noteUI.pending.has(n.id),stage=noteStage(n);
 const result=n.result,updates=(n.updates||[]).filter(u=>(u.kind!=='progress'||u.status==='blocked')&&!(u.kind==='activity'&&['Queued','Unqueued'].includes(u.body)));
 const action=(name,text,cls='',version='')=>{const saving=pending&&noteUI.pendingActions.get(n.id)?.action===name,label=name==='approve'?'Approvingâ€¦':name==='unapprove'?'Unapprovingâ€¦':'Savingâ€¦';return `<button type="button" class="${cls}" data-action="${name}" ${version?`data-version="${escape(version)}"`:''} ${pending?'disabled':''} ${saving?`aria-busy="true" aria-label="${label}" style="min-width:${noteUI.pendingActions.get(n.id).width}px;cursor:wait"`:''}>${saving?'<span class="loading-spinner" aria-hidden="true"></span> '+label:text}</button>`;};
 const noteAsset=state.assets.find(a=>a.id===n.asset_id);
 const metadata=`${frameIdentity(noteAsset,n.frame==='2.png'?1:0)}${n.version?' Â· '+escape(versionLabel(n.version)):''}`;
 const textEditor=editor?.action==='edit'?`<textarea aria-label="Edit note">${escape(noteUI.drafts.get(n.id+'/edit')||'')}</textarea>${action('save',noteIcon('check'),'note-icon-action')}${action('cancel','Ã—','note-icon-action')}`:`<p class="note-text">${escape(n.body)}</p>${action('edit',noteIcon('edit'),'note-edit-icon')}`;
 const editorHTML=editor&&editor.action!=='edit'?`<div class="note-editor"><textarea aria-label="${editor.action==='request_changes'?'Further notes':'Reply'}">${escape(noteUI.drafts.get(n.id+'/'+editor.action)||'')}</textarea><div>${action('cancel','Cancel')}${action('save',editor.action==='request_changes'?queueIcon()+'Queue for Agent':'Submit')}</div></div>`:'';
 const queue=(stage==='note'||n.status==='blocked')?action('queue',pending?'<span class="loading-spinner"></span>':queueIcon()+'Queue for Agent','queue-note'):stage==='queued'?action('unqueue',pending?'<span class="loading-spinner"></span>':queueIcon()+'<span class="queue-label-rest">Queued</span><span class="queue-label-hover">Unqueue?</span>','queue-note is-queued'):'';
 const currentResultIndex=updates.findLastIndex(u=>u.kind==='result'&&u.version===result?.version);
 const thread=updates.map((u,i)=>{
  const isResult=u.kind==='result',current=isResult&&i===currentResultIndex,review=current&&stage==='for_review';
  const controls=review?(editor?.action==='request_changes'?editorHTML:`<div class="note-review-actions">${action('approve','Approve & use','note-approve',u.version)}${action('request_changes','Request changes','',u.version)}</div>`):current&&stage==='done'?`<div class="note-review-actions">${action('unapprove','<span class="approval-rest">Approved</span><span class="approval-hover">Unapprove?</span>','note-unapprove',u.version)}</div>`:'';
  return `<div class="note-reply ${isResult?'note-result-card':''} ${review?'review-target':''}" ${isResult?`data-result-version="${escape(u.version)}"`:''}><div class="note-reply-head"><span class="note-avatar">${escape(u.author?.slice(0,1)||'?')}</span><strong>${personIdentity(u.author)}</strong><time>${escape(stamp(u.created_at))}</time></div>${isResult?`<button class="note-result" data-action="view-result" data-version="${escape(u.version)}" aria-label="Returned image ${escape(u.version)}"><img src="${escape(u.url)}" alt="Returned image"><span><strong>${frameIdentity(noteAsset,n.frame==='2.png'?1:0)} Â· ${escape(versionLabel(u.version))}</strong>${review?'<span class="note-status for_review">For Review</span>':''}</span></button>`:''}<p>${['Queued','Unqueued'].includes(agentUpdateText(u,n))?queueIcon():''}${escape(agentUpdateText(u,n))}</p>${controls}</div>`;
 }).join('');
 return `<article class="note ${stage==='done'?'note-done':''} ${noteUI.selected===n.id?'selected-note':''}" id="note-${escape(n.id)}" data-note-id="${escape(n.id)}"><div class="note-head"><span class="note-avatar">${escape(n.author?.slice(0,1)||'?')}</span><strong>${personIdentity(n.author)}</strong><time>${escape(new Date(n.created_at).toLocaleTimeString([],{hour:'numeric',minute:'2-digit'}))}</time>${action('remove','Ã—','note-remove-icon')}</div><div class="note-content"><div class="note-reference">${action('select',metadata,'note-frame-link')}</div><div class="note-body-edit">${textEditor}</div>${n.reference_images?.length?`<div class="note-references">${n.reference_images.map(r=>`<a href="${escape(r.url)}" target="_blank" rel="noopener"><img src="${escape(r.url)}" alt="${escape(r.name)}"></a>`).join('')}</div>`:''}${queue?`<div class="note-request-actions">${queue}</div>`:''}${thread?`<details class="note-history" ${stage==='for_review'?'open':''}><summary>${stage==='for_review'?'Result ready for review':'Activity · '+updates.length}</summary><div class="note-thread">${thread}</div></details>`:''}${editor?.action==='reply'?editorHTML:''}<div class="note-actions"><span class="note-secondary-actions">${n.version?action('draw',noteIcon(painting?'check':'edit')+(painting?'Save drawing':(n.drawing||noteUI.revisionDrawing?.id===n.id)?'Edit draw-over':'Add draw-over'),'note-draw-action'):''}${action('reply','Reply')}</span></div>${pending?'<span class="sr-only" role="status">Saving</span>':''}${noteUI.errors.has(n.id)?`<p class="note-action-error" role="status">${escape(noteUI.errors.get(n.id))}</p>`:''}</div></article>`;
};
window.focusFrameReview=async index=>{
 const id=state.selected,frame=(index+1)+'.png';
 const n=state.notes.find(n=>n.asset_id===id&&n.frame===frame&&n.status==='for_review'&&n.result?.version);
 if(!n)return;
 await showNoteFrame(n,n.result.version);
 if(state.selected!==id||state.frame!==index)return;
 selectNote(n.id,true);
 const target=document.getElementById('note-'+n.id)?.querySelector('.review-target');
 if(target){target.classList.add('review-highlight');const feed=$('#notes'),r=target.getBoundingClientRect(),f=feed.getBoundingClientRect();if(r.top<f.top||r.bottom>f.bottom)feed.scrollTop+=r.top-f.top;}
};

mutateNote=async function(n,action,body={}){
 const updated=await api('/api/notes/'+encodeURIComponent(n.id)+'/'+action,{revision:n.revision,author:$('#author').value,...body},{silent:true});
 noteEpoch++;state.notes=updated.removed?state.notes.filter(x=>x.id!==n.id):state.notes.map(x=>x.id===n.id?updated:x);renderNotes();renderFrame();renderQueue();renderSummary();return updated;
};
renderNotes=function(){
 const focus=$('#notes textarea:focus'),caret=focus?[focus.selectionStart,focus.selectionEnd]:null;
 const asset=state.assets.find(a=>a.id===state.selected),frame=(state.frame+1)+'.png',version=asset?selectedFrameVersion(asset,state.frame):null;
 const scope=$('#note-scope');scope.textContent=noteUI.allVersions?'All versions':'Relevant';scope.setAttribute('aria-pressed',String(noteUI.allVersions));scope.title=noteUI.allVersions?'Showing every version of this image; click for relevant notes':'Showing this version, its parent and linked results; click for all versions';
 const all=state.notes.filter(n=>NoteRelevance.matches(n,{assetId:state.selected,frame,version,versions:versionCatalog.get(state.selected)||[],allVersions:noteUI.allVersions})),q=$('#note-search').value.trim().toLowerCase();
 const notes=all.filter(n=>(noteFilter==='all'||noteStage(n)===noteFilter)&&(!q||[n.body,n.author,...(n.updates||[]).map(u=>agentUpdateText(u,n))].join(' ').toLowerCase().includes(q)));
 $('#note-count').textContent=all.length;
 document.querySelectorAll('[data-note-filter]').forEach(b=>{const k=b.dataset.noteFilter;b.innerHTML=(['queued','note'].includes(k)?queueIcon():'')+({all:'All',note:'Unqueued',queued:'Queued',for_review:'For Review',done:'Done'})[k];b.setAttribute('aria-pressed',String(k===noteFilter));});
 $('#notes').innerHTML=notes.length?notes.filter(n=>noteStage(n)!=='done').map(noteHTML).join('')+(notes.some(n=>noteStage(n)==='done')?'<details class="resolved-notes"><summary>Approved · '+notes.filter(n=>noteStage(n)==='done').length+'</summary>'+notes.filter(n=>noteStage(n)==='done').map(noteHTML).join('')+'</details>':''):'<p class="empty">'+(all.length?'No matching notes.':'No notes yet.')+'</p>';
 $('#notes').querySelectorAll('.note').forEach(el=>{
  const n=all.find(n=>n.id===el.dataset.noteId);const input=el.querySelector('textarea');if(input)input.oninput=()=>noteUI.drafts.set(n.id+'/'+noteUI.editor.action,input.value);
  el.querySelector('[data-action=unqueue]')?.setAttribute('aria-label','Unqueue note');
  el.querySelector('.note-edit-icon')?.setAttribute('aria-label','Edit note');el.querySelector('.note-remove-icon')?.setAttribute('aria-label','Remove note');
  el.querySelectorAll('[data-action]').forEach(button=>button.onclick=async()=>{
   let current=state.notes.find(x=>x.id===n.id);if(!current||noteUI.pending.has(n.id))return;
   const action=button.dataset.action;noteUI.errors.delete(n.id);
   try{
    if(['approve','unapprove','request_changes'].includes(action)&&button.dataset.version!==current.result?.version)throw Error('The result changed. Review the latest image first.');
    if(action==='prompt'){await openPromptTrace(current.id);return;}
    if(action==='cancel'){noteUI.revisionDrawing=null;noteUI.editor=null;renderNotes();return;}
    if(action==='view-result'){if(noteStage(current)==='done'){openApprovedImage(current,button.dataset.version);}else{await openResultInspector(current,button.dataset.version);}return;}
    if(action==='select'){await showNoteFrame(current,current.version);if(current.pin)window.openNoteRegion?.(current);return;}
    if(['edit','draw'].includes(action)){current=await noteWritable(current);if(!current)return;}
    if(['edit','reply','request_changes'].includes(action)){
     if(noteUI.drawing)throw Error('Save the drawing first.');
     if(action==='request_changes')await showNoteFrame(current,current.result.version);
     noteUI.editor={id:n.id,action};const k=n.id+'/'+action;if(!noteUI.drafts.has(k))noteUI.drafts.set(k,action==='edit'?current.body:'');renderNotes();document.getElementById('note-'+n.id)?.querySelector('textarea')?.focus({preventScroll:true});return;
    }
    if(action==='draw'&&noteUI.drawing?.id!==n.id){
     if(window.WorkoutViewer.hasDraft())throw Error('Submit or clear your current draft drawing first.');
     const revision=noteUI.editor?.id===n.id&&noteUI.editor.action==='request_changes';
     await showNoteFrame(current,revision?current.result.version:current.version);
     noteUI.drawing={id:n.id,revision};try{window.WorkoutViewer.editNoteDrawing(revision?(noteUI.revisionDrawing?.id===n.id?noteUI.revisionDrawing.value:null):current.drawing);}catch(e){noteUI.drawing=null;throw e;}renderNotes();return;
    }
    if(action==='unqueue'&&!await window.confirmAction({title:'Unqueue note?',message:current.status==='in_progress'?'This cancels the current agent claim. Its unfinished result will not be accepted.':'Remove this note from the agent queue? You can queue it again later.',confirmLabel:'Unqueue'}))return;
    if(action==='remove'&&!await window.confirmAction({title:'Remove note?',message:'This note and its replies will be removed.',confirmLabel:'Remove',destructive:true}))return;
    if(action==='unapprove'&&!await window.confirmAction({title:'Unapprove this version?',message:current.result.base_in_use?'Return this result to For Review and restore '+versionLabel(current.result.base_in_use)+' as the version in use.':'Return this result to For Review. This image will have no approved version.',confirmLabel:'Unapprove'}))return;
    noteUI.pendingActions.set(n.id,{action,width:Math.ceil(button.getBoundingClientRect().width)});noteUI.pending.add(n.id);renderNotes();
    if(action==='draw'){
     const payload=window.WorkoutViewer.payload();if(!payload)throw Error('Draw on the image before saving.');
     if(noteUI.drawing.revision)noteUI.revisionDrawing={id:n.id,value:payload.value};else await mutateNote(current,'drawing',{drawing:payload.value});
     noteUI.drawing=null;window.WorkoutViewer.finishNoteDrawing(payload.key);
    }else if(action==='approve'||action==='unapprove'){if(window.WorkoutViewer.hasDraft()||$('#note-body').value.trim())throw Error('Submit your note or save your drawing first.');await mutateNote(current,action,{version:current.result.version});frameVersions.delete(n.asset_id);await refresh();await renderVersions();}
    else if(action==='save'){
     const edit=noteUI.editor,body=noteUI.drafts.get(n.id+'/'+edit.action);if(!body?.trim())return;
     if(noteUI.drawing)throw Error('Save the drawing first.');
     await mutateNote(current,edit.action,{body,...(edit.action==='request_changes'?{drawing:noteUI.revisionDrawing?.id===n.id?noteUI.revisionDrawing.value:null}:{})});noteUI.drafts.delete(n.id+'/'+edit.action);noteUI.editor=null;noteUI.revisionDrawing=null;
    }else {if(noteUI.drawing)throw Error('Save the drawing first.');if(action==='remove'&&noteLocked(current))current=await mutateNote(current,'unqueue');await mutateNote(current,action);}
   }catch(e){noteUI.errors.set(n.id,e.message);}finally{noteUI.pending.delete(n.id);noteUI.pendingActions.delete(n.id);renderNotes();}
  });
 });
 if(caret){const input=$('#notes textarea');input?.focus({preventScroll:true});input?.setSelectionRange(...caret);}
};
const filterBar=$('[data-note-filter]').parentElement;
filterBar.innerHTML=['all','note','queued','for_review','done'].map(k=>`<button data-note-filter="${k}" aria-pressed="${k==='all'}"></button>`).join('');
filterBar.querySelectorAll('button').forEach(b=>b.onclick=()=>{noteFilter=b.dataset.noteFilter;renderNotes();});
$('#note-search').oninput=renderNotes;
renderNotes();
document.addEventListener('click',e=>{
 if(noteUI.drawing&&e.target.closest('[data-asset],[data-asset-frame],[data-frame],[data-version-step],[data-view],#submit-note,#preview-play')){
  e.preventDefault();e.stopImmediatePropagation();noteUI.errors.set(noteUI.drawing.id,'Save the drawing before switching.');renderNotes();
 }
},true);
renderVersions=async function(){
 const id=state.selected,data=await api(`/api/assets/${encodeURIComponent(id)}/versions`,null,{silent:true});if(id!==state.selected)return;
 versionCatalog.set(id,data.versions);renderFrame();renderNotes();const frame=(state.frame+1)+'.png',chosen=data.in_use?data.in_use[frame]||null:data.current;
 $('#version-list').innerHTML=data.versions.filter(v=>v.files?.[frame]).map(entry=>{const v={...entry,...entry.frame_metadata?.[frame]};return `<article class="version-entry"><div class="version-entry-head"><span class="version-pill">${escape(versionLabel(v.version))}</span>${v.version===chosen?'<span class="version-current">In use</span>':`<button data-use-version="${escape(v.version)}">Use this version</button>`}<time>${escape(stamp(v.created_at))}</time></div><p class="version-summary">${escape(v.summary||'Initial import')}</p><div class="version-by">${personIdentity(v.author||'Unknown author')}</div></article>`;}).join('');
 $('#version-list').querySelectorAll('[data-use-version]').forEach(b=>b.onclick=async()=>{try{
  if(noteUI.drawing)throw Error('Save the drawing first.');
  const note=state.notes.find(n=>n.status==='for_review'&&n.result?.version===b.dataset.useVersion&&n.asset_id===id&&n.frame===frame);
  if(note){await showNoteFrame(note,note.result.version);selectNote(note.id,true);return;}
  await api(`/api/assets/${encodeURIComponent(id)}/restore`,{version:b.dataset.useVersion,frame,expected:data.expected,author:$('#author').value},{silent:true});frameVersions.delete(id);await refresh();await renderVersions();
 }catch(e){fail(e.message);}});
};

window.generationPending=new Set();
window.beginGeneration=async index=>{
 const a=baseAsset();if(!a)return;const key=a.id+'/'+index,frame=(index+1)+'.png';
 if(window.generationPending.has(key))return;
 if(noteUI.drawing||window.WorkoutViewer?.hasDraft()){await window.confirmAction({title:'Save your drawing first',message:'Save the current drawing before starting a generation request.',confirmLabel:'OK'});return;}
 const show=n=>{if(state.selected!==n.asset_id)return;state.frame=index;noteFilter='all';$('#note-search').value='';noteUI.selected=n.id;renderFrame();renderNotes();document.getElementById('note-'+n.id)?.scrollIntoView({block:'nearest'});};
 const existing=state.notes.find(n=>n.asset_id===a.id&&n.frame===frame&&(n.status==='for_review'&&n.result||n.kind==='generation'&&['note','queued','in_progress','blocked'].includes(n.status)));if(existing){if(existing.status==='for_review'&&existing.result){noteFilter='all';$('#note-search').value='';await window.focusFrameReview(index);}else show(existing);return;}
 const hasImage=!!a.frames[index],author=settingsAuthor();if(!author)return;
 window.generationPending.add(key);renderFrame();
 try{const n=await api('/api/notes',{asset_id:a.id,frame,version:hasImage?(a.in_use?.[frame]||a.version):null,kind:'generation',generation_mode:hasImage?'regenerate':'generate',body:hasImage?'Regenerate from scratch using Description, Recipe and Key Arts.':'Generate using Description, Recipe and Key Arts.',author,submit:true},{silent:true});noteEpoch++;state.notes=state.notes.filter(x=>x.id!==n.id);state.notes.unshift(n);renderQueue();renderSummary();show(n);}catch(e){await window.confirmAction({title:'Could not create request',message:e.message,confirmLabel:'OK'});}finally{window.generationPending.delete(key);renderFrame();}
};
