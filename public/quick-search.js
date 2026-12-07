/* Galt-style, separator-insensitive quick search over the current art library. */
(()=>{
 const launcher=document.querySelector('#search');
 const dialog=document.createElement('dialog');dialog.className='exercise-quick-search';dialog.setAttribute('aria-label','Quick search exercises');
 dialog.innerHTML='<div class="quick-search-heading"><input type="search" placeholder="Search exercises…" aria-label="Quick search exercises" role="combobox" aria-autocomplete="list" aria-expanded="true" aria-controls="quick-search-results"><button type="button" aria-label="Close quick search">Esc</button></div><div id="quick-search-results" role="listbox" aria-label="Matching exercises"></div><div class="quick-search-footer"><span role="status" aria-live="polite"></span></div>';
 document.body.append(dialog);
 const input=dialog.querySelector('input'),list=dialog.querySelector('[role=listbox]'),status=dialog.querySelector('[role=status]');
 let results=[],active=0,origin=null,busy=false,inline=false;
 const searchInput=()=>inline?launcher:input;
 function position(){if(!dialog.open||!inline)return;const rect=launcher.closest('.search-field').getBoundingClientRect();const width=Math.min(rect.width,innerWidth-24);Object.assign(dialog.style,{left:Math.max(12,Math.min(rect.left,innerWidth-width-12))+'px',top:rect.bottom+6+'px',width:width+'px'});list.style.maxHeight=Math.max(80,Math.min(420,innerHeight-rect.bottom-90))+'px';}
 const normalize=text=>text.toLowerCase().replace(/[\s_-]/g,'');
 function highlighted(name,query){
  const text=document.createDocumentFragment(),map=[];let normalized='';
  [...name].forEach((char,index)=>{const value=normalize(char);if(value){normalized+=value;map.push(index);}});
  const start=normalized.indexOf(query);if(!query||start<0){text.append(name);return text;}
  const first=map[start],last=map[start+query.length-1]+1,mark=document.createElement('mark');mark.textContent=name.slice(first,last);text.append(name.slice(0,first),mark,name.slice(last));return text;
 }
 function updateActive(){[...list.children].forEach((row,i)=>row.setAttribute('aria-selected',String(i===active)));const row=list.children[active];if(row){searchInput().setAttribute('aria-activedescendant',row.id);const a=row.getBoundingClientRect(),b=list.getBoundingClientRect();if(a.bottom>b.bottom)list.scrollTop+=a.bottom-b.bottom;else if(a.top<b.top)list.scrollTop+=a.top-b.top;}else searchInput().removeAttribute('aria-activedescendant');}
 function render(){
  const query=normalize(searchInput().value);
  results=state.assets.filter(assetInView).map(a=>({a,position:normalize(a.name).indexOf(query)})).filter(r=>r.position>=0).sort((a,b)=>a.position-b.position||a.a.name.length-b.a.name.length||a.a.name.localeCompare(b.a.name)).map(r=>r.a);
  const total=results.length;results=results.slice(0,80);active=0;list.replaceChildren();
  for(const [index,a]of results.entries()){
   const row=document.createElement('div');row.id='quick-exercise-'+index;row.setAttribute('role','option');row.className='quick-search-result';
   const img=document.createElement('img');img.alt='';img.loading='lazy';const src=a.thumbnail||a.frames.find(Boolean)?.url;if(src)img.src=src;else img.style.visibility='hidden';
   const name=document.createElement('span');name.append(highlighted(a.name,query));row.append(img,name);
   row.onpointermove=()=>{active=index;updateActive();};row.onmousedown=e=>e.preventDefault();row.onclick=()=>choose(index);list.append(row);
  }
  status.textContent=total?(total>80?'Showing 80 of '+total:total+' matches'):'No matching exercises';updateActive();
 }
 async function choose(index){
  const result=results[index];if(!result||busy)return;busy=true;dialog.close('selected');
  try{
   await selectAsset(result.id);if(state.selected!==result.id)return;
   const target=result.asset_type==='animal_spirit'?'spirits':'library';if(state.view!==target){switchView(target);if(state.view!==target)switchView(target);}
   launcher.value='';document.querySelector('#clear-search').hidden=true;state.filter='all';document.querySelectorAll('[data-filter]').forEach(b=>b.classList.toggle('active',b.dataset.filter==='all'));renderQueue();
   const button=[...document.querySelectorAll('#asset-list [data-asset]')].find(b=>b.dataset.asset===result.id);
   button?.scrollIntoView({block:'nearest'});button?.focus({preventScroll:true});
  }catch(error){fail(error.message);}finally{busy=false;}
 }
 function open(anchored=false){if(dialog.open)return;if(document.querySelector('dialog[open]'))return;inline=anchored;origin=document.activeElement;dialog.classList.toggle('quick-search-inline',inline);dialog.removeAttribute('style');list.style.maxHeight='';input.value=launcher.value;if(inline){dialog.show();launcher.setAttribute('aria-expanded','true');position();launcher.focus();}else{dialog.showModal();input.focus();input.select();}render();}
 launcher.readOnly=false;launcher.placeholder='Search exercises…  F4';launcher.setAttribute('role','combobox');launcher.setAttribute('aria-autocomplete','list');launcher.setAttribute('aria-haspopup','listbox');launcher.setAttribute('aria-controls','quick-search-results');launcher.setAttribute('aria-expanded','false');launcher.onclick=()=>open(true);
 launcher.oninput=()=>{if(!dialog.open)open(true);render();};
 document.addEventListener('keydown',event=>{if(event.key==='F4'&&!event.altKey&&!event.ctrlKey&&!event.metaKey){event.preventDefault();if(dialog.open&&!inline)dialog.close();else{if(dialog.open)dialog.close();open(false);}}});
 input.oninput=render;
 function keys(event){if(!dialog.open){if(event.key==='ArrowDown'){event.preventDefault();open(true);}return;}if(event.key==='Escape'){event.preventDefault();event.stopPropagation();dialog.close();}else if(event.key==='Tab'&&inline){dialog.close();}else if(['ArrowDown','ArrowUp'].includes(event.key)){event.preventDefault();if(results.length)active=(active+(event.key==='ArrowDown'?1:-1)+results.length)%results.length;updateActive();}else if(event.key==='Enter'){event.preventDefault();choose(active);}}
 dialog.addEventListener('keydown',keys);launcher.addEventListener('keydown',keys);
 document.addEventListener('pointerdown',event=>{if(inline&&dialog.open&&!dialog.contains(event.target)&&!launcher.closest('.search-field').contains(event.target))dialog.close();});
 window.addEventListener('resize',position);window.addEventListener('scroll',event=>{if(!dialog.contains(event.target))position();},true);
 dialog.querySelector('button').onclick=()=>dialog.close();
 dialog.addEventListener('close',()=>{if(dialog.open)return;launcher.setAttribute('aria-expanded','false');launcher.removeAttribute('aria-activedescendant');if(!inline&&dialog.returnValue!=='selected')origin?.focus({preventScroll:true});dialog.returnValue='';});
})();
