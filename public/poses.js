/* Poses uses the same assets, viewer, review layout and notes as Character. */
(()=>{
 const switcher=document.querySelector('.asset-art-switch');
 const tab=document.createElement('button');tab.type='button';tab.dataset.artMode='poses';tab.textContent='Poses';tab.setAttribute('aria-pressed',String(state.view==='poses'));
 switcher.querySelector('[data-art-mode="library"]').after(tab);
 tab.onclick=()=>switchView('poses');
})();
