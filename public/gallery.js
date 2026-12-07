/* Additive layout adapter: original state, selection, notes, viewer and API stay authoritative. */
(()=>{
 const library=$('#library'),queue=$('.queue'),tools=$('.queue-tools'),workspace=$('#workspace'),discussion=$('.discussion');
 const controls=document.createElement('section');controls.className='library-mode-controls';controls.setAttribute('aria-label','Asset display');
 controls.innerHTML='<div class="library-mode-switch" role="group" aria-label="Asset layout"><button data-library-layout="gallery" aria-pressed="true">Library</button><button data-library-layout="review" aria-pressed="false">Review</button></div><details class="library-view-menu"><summary aria-label="View options">View <span aria-hidden="true">⌄</span></summary><div class="library-view-options"><label class="library-size">Tile size <input type="range" min="140" max="340" step="10" value="210" aria-label="Library tile size"></label><button id="library-inspector-toggle" aria-pressed="true">Hide inspector</button></div></details><span class="library-test-label">Separate test workspace</span>';
 const toolsHome=document.createComment('queue tools home');tools.before(toolsHome);
 const workspaceHome=document.createComment('workspace home'),discussionHome=document.createComment('discussion home');workspace.before(workspaceHome);discussion.before(discussionHome);
 const toolDock=document.createElement('div');toolDock.className='library-toolbar';
 const inspector=document.createElement('div');inspector.className='library-inspector';
 library.before(toolDock);library.append(inspector);queue.append(controls);
 controls.querySelector('.library-test-label').remove();
 const tileTools=document.createElement('div');tileTools.className='library-tile-tools';tileTools.append(tools.querySelector('.filters'),$('#results'));$('#asset-list').before(tileTools);
 let layout='gallery',panel=true,transition=null,initialized=false,revision=0;const scroll={gallery:0,review:0};
 const slider=controls.querySelector('input[type=range]');
 const sizeControl=controls.querySelector('.library-size');
 tools.append(sizeControl);queue.append($('#library-inspector-toggle'));
 const inspectorToggle=$('#library-inspector-toggle');inspectorToggle.className='inspector-pull-tab';
 // Selected design: Hairline. Prototype query parameters no longer change it.
 library.dataset.pullStyle='line';
 function updateInspectorTab(){inspectorToggle.innerHTML='<span class="pull-arrow" aria-hidden="true">'+(panel?'›':'‹')+'</span><span class="pull-label" aria-hidden="true">Inspector</span><span class="pull-grip" aria-hidden="true">⋮</span>';inspectorToggle.title=panel?'Hide inspector':'Show inspector';inspectorToggle.setAttribute('aria-label',inspectorToggle.title);inspectorToggle.setAttribute('aria-expanded',String(panel));inspectorToggle.setAttribute('aria-pressed',String(panel));}
 updateInspectorTab();
 const annotateButton=$('#annotation-entry');annotateButton.setAttribute('aria-label','Annotate');annotateButton.title='Annotate';
 controls.querySelector('.library-view-menu').remove();
 $('#results').hidden=true;
 function syncView(){const visible=['library','spirits','poses'].includes(state.view);controls.hidden=!visible;toolDock.hidden=!visible;document.body.classList.toggle('library-gallery-active',visible&&layout==='gallery');}
 function applyLayout(next){
  const focused=controls.contains(document.activeElement)?document.activeElement:null;
  if(getComputedStyle(queue).display!=='none')scroll[layout]=$('#asset-list').scrollTop;layout=next;const gallery=layout==='gallery';
  library.classList.toggle('gallery-layout',gallery);library.classList.toggle('inspector-closed',gallery&&!panel);
  updateInspectorTab();
  controls.querySelectorAll('[data-library-layout]').forEach(b=>b.setAttribute('aria-pressed',String(b.dataset.libraryLayout===next)));
  sizeControl.hidden=!gallery;$('#library-inspector-toggle').hidden=!gallery;
  library.dataset.reviewLayout=gallery?'':'column';
  if(gallery){toolDock.append(tools);inspector.append(workspace,discussion);inspector.hidden=!panel;}
  else{toolDock.append(tools);workspaceHome.after(workspace);discussionHome.after(discussion);inspector.hidden=true;}
  syncView();if(getComputedStyle(queue).display!=='none')$('#asset-list').scrollTop=scroll[layout];window.WorkoutViewer?.render();
  if(focused)focused.focus({preventScroll:true});
 }
 async function setLayout(next){
  if(!['gallery','review'].includes(next))return;
  if(document.getElementById('result-inspector'))return;
  const ticket=++revision;transition?.skipTransition();
  document.documentElement.dataset.libraryTransition=layout==='review'&&next==='gallery'?'expand':'compact';
  const animate=initialized&&document.startViewTransition&&!matchMedia('(prefers-reduced-motion: reduce)').matches;
  if(animate){
   library.classList.add('mode-transitioning');
   transition=document.startViewTransition(()=>{if(ticket===revision)applyLayout(next);});
   await transition.finished.catch(()=>{});
   if(ticket===revision){library.classList.remove('mode-transitioning');delete document.documentElement.dataset.libraryTransition;}
  }else{library.classList.remove('mode-transitioning');applyLayout(next);delete document.documentElement.dataset.libraryTransition;}
  initialized=true;
 }
 controls.querySelectorAll('[data-library-layout]').forEach(b=>b.onclick=()=>setLayout(b.dataset.libraryLayout));
 inspectorToggle.onclick=()=>{panel=!panel;setLayout('gallery');};
 slider.oninput=()=>library.style.setProperty('--library-tile-size',slider.value+'px');slider.oninput();
 const hoverList=$('#asset-list');let hoverSession=null;
 function stopTileAnimation(){if(!hoverSession)return;clearInterval(hoverSession.timer);hoverSession.overlay.remove();hoverSession=null;}
 hoverList.addEventListener('pointerover',async event=>{
  const row=event.target.closest('.asset-row');if(!row||row.contains(event.relatedTarget)||matchMedia('(prefers-reduced-motion: reduce)').matches)return;
  stopTileAnimation();const id=row.querySelector('[data-asset]')?.dataset.asset,a=state.assets.find(a=>a.id===id),frames=a?.frames.filter(Boolean)||[];
  if(frames.length<2||window.tileDisplayMode==='pair')return;
  const host=row.querySelector('.asset-thumb');if(!host)return;
  const overlay=document.createElement('span');overlay.className='tile-hover-animation';overlay.setAttribute('aria-hidden','true');
  const session={overlay,timer:null};hoverSession=session;
  const images=frames.slice(0,2).map(frame=>{const im=new Image();im.src=frame.url;im.alt='';return im;});
  try{await Promise.all(images.map(im=>im.decode()));}catch{if(hoverSession===session)stopTileAnimation();return;}
  if(hoverSession!==session||!row.isConnected)return;
  overlay.append(...images);host.append(overlay);let index=0;images[1].hidden=true;
  session.timer=setInterval(()=>{if(!row.isConnected||document.hidden){stopTileAnimation();return;}images[index].hidden=true;index=1-index;images[index].hidden=false;},650);
 });
 hoverList.addEventListener('pointerout',event=>{const row=event.target.closest('.asset-row');if(row&&!row.contains(event.relatedTarget))stopTileAnimation();});
 hoverList.addEventListener('pointerdown',stopTileAnimation);
 document.addEventListener('visibilitychange',()=>{if(document.hidden)stopTileAnimation();});
 let navigating=false;
 document.addEventListener('keydown',async event=>{
  const list=$('#asset-list'),target=event.target;
  if(!['library','spirits','poses'].includes(state.view)||library.hidden)return;
  if(event.key==='Escape'&&list.contains(target)){controls.querySelector('[aria-pressed="true"]').focus();return;}
  if(event.key!=='Tab'||event.ctrlKey||event.altKey||event.metaKey||event.defaultPrevented)return;
  if(target.closest('input,textarea,select,[contenteditable="true"],[role="dialog"],dialog'))return;
  if([...document.querySelectorAll('[role="dialog"],dialog[open]')].some(el=>el.getClientRects().length))return;
  if(target!==document.body&&!list.contains(target)&&!target.matches('#preview,#drawing-canvas'))return;
  const items=[...list.querySelectorAll('[data-asset]')];if(!items.length)return;
  event.preventDefault();if(navigating)return;
  const index=items.findIndex(item=>item.dataset.asset===state.selected),next=items[(index+(event.shiftKey?-1:1)+items.length)%items.length];
  navigating=true;
  try{await selectAsset(next.dataset.asset);if(state.selected===next.dataset.asset){const button=[...list.querySelectorAll('[data-asset]')].find(item=>item.dataset.asset===state.selected);button?.focus({preventScroll:true});const row=button?.closest('.asset-row');if(row){const a=row.getBoundingClientRect(),b=list.getBoundingClientRect();if(a.top<b.top)list.scrollTop+=a.top-b.top;else if(a.bottom>b.bottom)list.scrollTop+=a.bottom-b.bottom;}}}catch(error){fail(error.message);}finally{navigating=false;}
 });
 $('#asset-list').addEventListener('wheel',event=>{if(layout!=='gallery'||!event.ctrlKey||event.deltaY===0)return;event.preventDefault();const list=$('#asset-list'),rows=[...list.querySelectorAll('.asset-row')],top=list.getBoundingClientRect().top,anchor=rows.find(r=>r.getBoundingClientRect().bottom>top),before=anchor?.getBoundingClientRect().top;slider.value=Math.max(+slider.min,Math.min(+slider.max,+slider.value+(event.deltaY<0?10:-10)));slider.oninput();if(anchor)list.scrollTop+=anchor.getBoundingClientRect().top-before;},{passive:false});
 const originalSwitch=switchView;
 let lastAssetView=['library','spirits','poses'].includes(state.view)?state.view:'library',resume=null;
 const assetView=view=>['library','spirits','poses'].includes(view);
 switchView=function(view,...args){
  const prior=state.view,returning=!assetView(prior)&&assetView(view);
  if(assetView(prior)&&!assetView(view)){
   lastAssetView=prior;
   resume={selected:state.selected,list:$('#asset-list').scrollTop,inspector:inspector.scrollTop,notes:$('#notes').scrollTop,page:window.scrollY};
  }
  // The Assets navigation returns to its last Character/Animal Spirit sub-view.
  if(returning&&view==='library'&&(!resume||resume.selected===state.selected))view=lastAssetView;
  const result=originalSwitch.call(this,view,...args);syncView();
  if(returning&&assetView(state.view)){
   if(resume&&resume.selected===state.selected){
    $('#asset-list').scrollTop=resume.list;inspector.scrollTop=resume.inspector;$('#notes').scrollTop=resume.notes;window.scrollTo({top:resume.page,behavior:'instant'});
   }
   window.WorkoutViewer?.render();
   if(!matchMedia('(prefers-reduced-motion: reduce)').matches)library.animate([{opacity:.65},{opacity:1}],{duration:200,easing:'ease-out'});
  }
  return result;
 };
 // Existing result-inspection dialogs, frame versions and unsaved-note guards are left intact.
 const originalFocusReview=window.focusFrameReview;
 if(originalFocusReview)window.focusFrameReview=async(index,...args)=>{const frame=(index+1)+'.png';if(state.notes.some(n=>n.asset_id===state.selected&&n.frame===frame&&n.status==='for_review'&&n.result?.version))setLayout('review');return originalFocusReview(index,...args);};
 const caption=document.createElement('div');caption.className='library-snapshot-caption';caption.textContent='Experimental layout · Connected to the original live database';library.after(caption);
 const originalRenderFrame=renderFrame;
 renderFrame=function(...args){const result=originalRenderFrame.apply(this,args);caption.hidden=!['library','spirits','poses'].includes(state.view);return result;};
 window.LibraryLayout={set:setLayout,get:()=>layout};setLayout('gallery');renderQueue();
})();

// Recompute usable height after browser resize, zoom, and toolbar wrapping.
(()=>{let scheduled=false;const fit=()=>{scheduled=false;const panel=document.querySelector('#library');if(!panel||panel.hidden)return;const top=panel.getBoundingClientRect().top;panel.style.setProperty('--library-available-height',Math.max(180,window.innerHeight-top-80)+'px');};const schedule=()=>{if(!scheduled){scheduled=true;requestAnimationFrame(fit);}};window.addEventListener('resize',schedule);const observer=new ResizeObserver(schedule);for(const el of document.querySelectorAll('.topbar,.library-toolbar'))observer.observe(el);schedule();})();
