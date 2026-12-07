/* Explicit confirmation before the existing live generation workflow. */
(()=>{
 let armed=null;
 function cancel(focus=false){const current=armed;if(!current)return;armed=null;if(current.group.isConnected){current.group.replaceWith(current.button);if(focus)current.button.focus({preventScroll:true});}}
 window.confirmFrameGeneration=button=>{
  if(button.disabled)return;cancel();
  const asset=baseAsset(),index=Number(button.dataset.generateFrame),frame=(index+1)+'.png';if(!asset)return;
  const verb=button.classList.contains('regenerate')?'Regenerate':'Generate';
  const group=document.createElement('div');group.className='frame-generation-confirm';group.setAttribute('role','group');group.setAttribute('aria-label',verb+' image '+frameLetter(asset,index)+'?');
  const rect=button.getBoundingClientRect(),style=getComputedStyle(button);
  Object.assign(group.style,{height:rect.height+'px',margin:style.margin,borderRadius:style.borderRadius,borderTop:style.borderTop,boxSizing:'border-box'});
  const yes=document.createElement('button'),no=document.createElement('button');yes.type=no.type='button';yes.className='generation-confirm-yes';no.className='generation-confirm-no';yes.textContent='✓';no.textContent='×';yes.setAttribute('aria-label','Confirm '+verb.toLowerCase());no.setAttribute('aria-label','Cancel '+verb.toLowerCase());yes.title=yes.getAttribute('aria-label');no.title=no.getAttribute('aria-label');
  const current={button,group,id:asset.id,version:asset.in_use?.[frame]||null};armed=current;
  no.onclick=()=>cancel(true);
  yes.onclick=()=>{
   if(armed!==current||!group.isConnected||yes.disabled)return;
   const latest=baseAsset();if(latest?.id!==current.id||(latest.in_use?.[frame]||null)!==current.version){cancel();renderFrame();return;}
   yes.disabled=no.disabled=true;armed=null;
   group.replaceWith(button);button.disabled=true;
   Promise.resolve(window.beginGeneration(index)).finally(()=>{if(button.isConnected)button.disabled=false;});
  };
  group.onkeydown=event=>{if(event.key==='Escape'){event.preventDefault();event.stopPropagation();cancel(true);}};
  group.append(yes,no);button.replaceWith(group);yes.focus({preventScroll:true});
 };
 document.addEventListener('pointerdown',event=>{if(armed&&!armed.group.contains(event.target))cancel();},true);
 new MutationObserver(()=>{if(armed&&!armed.group.isConnected)armed=null;}).observe(document.querySelector('#frames'),{childList:true,subtree:true});
})();
