/* One saved display preference shared by Character and Poses. */
(()=>{
 window.tileDisplayMode=localStorage.getItem('art-tile-display')==='pair'?'pair':'single';
 const control=document.createElement('div');control.className='tile-display-switch';control.setAttribute('role','group');control.setAttribute('aria-label','Tile images');
 control.innerHTML='<button type="button" data-tile-display="single" title="Show one image per tile">Single</button><button type="button" data-tile-display="pair" title="Show both A and B images per tile">A + B</button>';
 document.querySelector('.library-toolbar .queue-tools').append(control);
 function sync(){control.querySelectorAll('button').forEach(b=>b.setAttribute('aria-pressed',String(b.dataset.tileDisplay===window.tileDisplayMode)));document.body.dataset.tileDisplay=window.tileDisplayMode;}
 control.onclick=e=>{const b=e.target.closest('[data-tile-display]');if(!b)return;window.tileDisplayMode=b.dataset.tileDisplay;localStorage.setItem('art-tile-display',window.tileDisplayMode);sync();renderQueue();window.dispatchEvent(new Event('tile-display-change'));};
 window.pairedTilePreview=a=>window.tileDisplayMode!=='pair'||a.asset_type==='animal_spirit'?'':`<span class="asset-thumb paired-tile">${[0,1].map(i=>`<span class="paired-frame"><span class="paired-letter">${'AB'[i]}</span>${a.frames[i]?.url?`<img src="${escape(a.frames[i].url)}" alt="${escape(a.name)} image ${'AB'[i]}" loading="lazy">`:'<span class="paired-missing">Unavailable</span>'}</span>`).join('')}</span>`;
 const slider=document.querySelector('.library-size input');const size=()=>{document.documentElement.style.setProperty('--shared-tile-size',slider.value+'px');};slider.addEventListener('input',size);size();sync();renderQueue();
})();
