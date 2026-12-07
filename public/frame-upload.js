// Replacement creates a new snapshot; the other image and prior versions survive.
(() => {
  const dialog=document.createElement('dialog');
  dialog.id='frame-upload-dialog';dialog.className='image-upload-dialog';
  dialog.setAttribute('aria-labelledby','frame-upload-title');
  dialog.innerHTML='<header><strong id="frame-upload-title"></strong><button type="button" aria-label="Close image replacement">×</button></header><div class="keyart-large-image"></div><footer><span role="status"></span><button type="button" data-paste>Paste image</button><label class="native-image-upload">Upload image<input type="file" aria-label="Upload image" accept="image/png,image/jpeg,image/webp"></label></footer>';
  document.body.append(dialog);
  let target=null,saving=false;
  const status=dialog.querySelector('[role=status]'),input=dialog.querySelector('input');
  function close(){if(!saving)dialog.close();}
  dialog.querySelector('header button').onclick=close;
  dialog.addEventListener('cancel',e=>{if(saving)e.preventDefault();});
  window.openFrameUpload=index=>{
    if(saving)return;
    const a=baseAsset();if(!a)return;
    target={id:a.id,index,version:a.version,otherVersion:selectedFrameVersion(a,1-index)};
    dialog.querySelector('strong').textContent=`${a.name} · Image ${frameLetter(a,index)}`;
    const frame=asset()?.frames[index];
    dialog.querySelector('.keyart-large-image').innerHTML=frame?`<img src="${escape(frame.url)}" alt="Image ${frameLetter(a,index)}">`:'<span class="muted">No image</span>';
    status.textContent='';dialog.showModal();
  };
  async function save(file){
    if(!file||saving||!target)return;
    if($('#note-body').value.trim()||window.WorkoutViewer?.hasDraft()||$('#frame-prompt')?.dataset.dirty==='true'){status.textContent='Save your note or drawing before replacing this image.';return;}
    if(!['image/png','image/jpeg','image/webp'].includes(file.type)||file.size>20*1024*1024){status.textContent='Choose PNG, JPEG or WebP under 20 MB.';return;}
    const t={...target};saving=true;status.textContent='Uploading…';dialog.setAttribute('aria-busy','true');dialog.querySelectorAll('button,input').forEach(b=>b.disabled=true);
    try{
      const image=await createImageBitmap(file);
      if(image.width*image.height>40000000){image.close();throw Error('Choose an image under 40 megapixels.');}
      const canvas=document.createElement('canvas');canvas.width=image.width;canvas.height=image.height;canvas.getContext('2d').drawImage(image,0,0);image.close();
      const data=canvas.toDataURL('image/png').split(',')[1];
      if(data.length>28*1024*1024)throw Error('The converted image exceeds 20 MB.');
      const result=await api(`/api/assets/${encodeURIComponent(t.id)}/versions`,{expected_version:t.version,agent:settingsAuthor()||'Dashboard',summary:`Replaced Image ${frameLetter(state.assets.find(a=>a.id===t.id),t.index)}`,files:{[(t.index+1)+'.png']:data}},{silent:true});
      const selected=frameVersions.get(t.id)||{};selected[t.index]=result.version;selected[1-t.index]=t.otherVersion;frameVersions.set(t.id,selected);
      await refresh();if(state.selected===t.id){state.frame=t.index;await renderVersions();renderFrame();renderNotes();}
      dialog.close();
    }catch(e){status.textContent=e.message;}
    finally{saving=false;input.value='';dialog.removeAttribute('aria-busy');dialog.querySelectorAll('button,input').forEach(b=>b.disabled=false);}
  }
  input.onchange=()=>save(input.files[0]);
  dialog.querySelector('[data-paste]').onclick=async()=>{try{for(const item of await navigator.clipboard.read()){const type=item.types.find(t=>t.startsWith('image/'));if(type){await save(await item.getType(type));return;}}status.textContent='Copy an image, then paste here.';}catch{status.textContent='Press Ctrl+V to paste, or upload an image.';}};
  document.addEventListener('paste',e=>{if(!dialog.open||saving)return;const item=[...(e.clipboardData?.items||[])].find(i=>i.type.startsWith('image/'));if(item){e.preventDefault();save(item.getAsFile());}});
})();
