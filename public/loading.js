(()=>{
  const indicator=document.createElement('div');indicator.id='loading-status';indicator.hidden=true;indicator.setAttribute('role','status');indicator.setAttribute('aria-live','polite');
  indicator.innerHTML='<span class="loading-spinner" aria-hidden="true"></span><span>Loading</span>';
  document.body.append(indicator);
  const counts=new Map(),overlays=new Map();let pending=0;
  function position(){
    for(const [region,overlay] of overlays){
      const r=region.getBoundingClientRect();
      const left=Math.max(0,r.left),right=Math.min(innerWidth,r.right),top=Math.max(0,region.matches('.queue')?(region.querySelector('.queue-tools')?.getBoundingClientRect().bottom??r.top):r.top),bottom=Math.min(innerHeight,r.bottom);
      overlay.hidden=right<=left||bottom<=top||!region.getClientRects().length;
      overlay.style.left=(left+right)/2+'px';overlay.style.top=(top+bottom)/2+'px';
    }
  }
  window.addEventListener('scroll',position,true);window.addEventListener('resize',position);
  window.DashboardLoading={start(region){
    pending++;indicator.hidden=false;
    if(region){counts.set(region,(counts.get(region)||0)+1);region.setAttribute('aria-busy','true');region.classList.add('is-loading');
      if(!overlays.has(region)){const overlay=document.createElement('div');overlay.className='region-loading';overlay.setAttribute('aria-hidden','true');overlay.innerHTML='<span class="loading-spinner"></span>';document.body.append(overlay);overlays.set(region,overlay);}position();}
    let finished=false;
    return ()=>{if(finished)return;finished=true;pending--;indicator.hidden=pending===0;
      if(region){const n=(counts.get(region)||1)-1;counts.set(region,n);if(!n){region.setAttribute('aria-busy','false');region.classList.remove('is-loading');overlays.get(region)?.remove();overlays.delete(region);}}
    };
  }};
  const preview=document.querySelector('#preview');let finishImage=null;
  const finish=()=>{finishImage?.();finishImage=null;};
  preview.addEventListener('load',finish);preview.addEventListener('error',finish);
  new MutationObserver(()=>{finish();if(preview.getAttribute('src')&&!preview.complete)finishImage=window.DashboardLoading.start(document.querySelector('.preview-stage'));}).observe(preview,{attributes:true,attributeFilter:['src']});
})();

(()=>{
 const dialog=document.createElement('dialog');dialog.id='confirm-action';dialog.setAttribute('aria-labelledby','confirm-title');dialog.setAttribute('aria-describedby','confirm-message');
 dialog.innerHTML='<form method="dialog"><h2 id="confirm-title"></h2><p id="confirm-message"></p><footer><button value="cancel" autofocus>Cancel</button><button value="confirm" class="confirm-primary"></button></footer></form>';document.body.append(dialog);
 let pending=null,origin=null;
 window.confirmAction=({title,message,confirmLabel='Confirm',destructive=false})=>{
  if(pending)return Promise.resolve(false);origin=document.activeElement;
  dialog.querySelector('h2').textContent=title;dialog.querySelector('p').textContent=message;
  const button=dialog.querySelector('.confirm-primary');button.textContent=confirmLabel;button.classList.toggle('destructive',destructive);
  dialog.returnValue='cancel';dialog.showModal();return new Promise(resolve=>pending=resolve);
 };
 dialog.addEventListener('close',()=>{const done=pending;pending=null;origin?.focus({preventScroll:true});done?.(dialog.returnValue==='confirm');});
})();

// Image loading stays inside its reserved tile; never moves surrounding content.
(()=>{
 const selector='.asset-thumb, .angle-preview img, .ingredient-picture img, .thumb-art img';
 const tracked=new WeakSet();
 function watch(img){
  if(!(img instanceof HTMLImageElement)||tracked.has(img))return;
  tracked.add(img);
  let tile=img.parentElement;
  if(img.matches('.asset-thumb')){tile=document.createElement('span');tile.className='asset-thumb image-tile';img.before(tile);tile.append(img);img.classList.remove('asset-thumb');}
  tile.classList.add('image-tile');
  const marker=document.createElement('span');marker.className='tile-image-loader';marker.setAttribute('role','status');marker.setAttribute('aria-label','Loading image');marker.innerHTML='<span class="loading-spinner" aria-hidden="true"></span>';tile.append(marker);
  function update(){const source=img.getAttribute('src');const pending=!!source&&!img.complete;const failed=!!source&&img.complete&&!img.naturalWidth;marker.hidden=!pending&&!failed;tile.classList.toggle('image-pending',pending||failed);marker.classList.toggle('image-failed',failed);marker.setAttribute('aria-label',failed?'Image unavailable':'Loading image');marker.innerHTML=failed?'<span aria-hidden="true">—</span>':'<span class="loading-spinner" aria-hidden="true"></span>';}
  img.addEventListener('load',update);img.addEventListener('error',update);new MutationObserver(update).observe(img,{attributes:true,attributeFilter:['src']});update();
 }
 function scan(root){if(root.nodeType!==1)return;if(root.matches(selector))watch(root);root.querySelectorAll(selector).forEach(watch);}
 scan(document.body);new MutationObserver(records=>records.forEach(r=>r.addedNodes.forEach(scan))).observe(document.body,{childList:true,subtree:true});
})();

// Outside clicks dismiss transient dialogs without submitting or discarding drafts.
document.addEventListener('pointerdown',event=>{
 const dialog=event.target;
 if(!(dialog instanceof HTMLDialogElement)||!dialog.open||dialog.id==='team-picker')return;
 const r=dialog.getBoundingClientRect();
 if(event.clientX<r.left||event.clientX>r.right||event.clientY<r.top||event.clientY>r.bottom)dialog.close('cancel');
});
