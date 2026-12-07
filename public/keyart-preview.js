// Shared preview and replacement controls for every Global Settings image tile.
const keyartDialog=document.createElement('dialog');
keyartDialog.id='keyart-preview-dialog';
keyartDialog.innerHTML='<header><strong id="keyart-preview-title"></strong><button aria-label="Close image preview" id="close-keyart-preview">&#215;</button></header><div class="keyart-large-image"></div><footer><span role="status" id="keyart-preview-status"></span><button id="paste-keyart-image">Paste image</button><label class="native-image-upload">Upload image<input id="upload-keyart-image" type="file" aria-label="Upload image" accept="image/png,image/jpeg,image/webp"></label></footer>';
keyartDialog.setAttribute('aria-labelledby','keyart-preview-title');document.body.append(keyartDialog);
let keyartTarget=null,keyartSaving=false;
function openKeyartPreview(target){
  if(keyartSaving)return;
  keyartTarget=target;
  $('#keyart-preview-title').textContent=target.title;
  $('.keyart-large-image').innerHTML=target.art?`<img src="${escape(target.art.url)}" alt="${escape(target.title)}">`:'<span class="muted">No image</span>';
  $('#keyart-preview-status').textContent='';
  if(!keyartDialog.open)keyartDialog.showModal();
}
$('#close-keyart-preview').onclick=()=>keyartDialog.close();
keyartDialog.addEventListener('click',e=>{if(e.target===keyartDialog){const r=keyartDialog.getBoundingClientRect();if(e.clientX<r.left||e.clientX>r.right||e.clientY<r.top||e.clientY>r.bottom)keyartDialog.close();}});
$('#upload-keyart-image').onchange=async e=>{if(e.target.files[0])await saveKeyartFile(e.target.files[0],keyartTarget);e.target.value='';};
async function saveKeyartFile(file,target){
  if(!file||keyartSaving)return;
  const status=$('#keyart-preview-status'),author=settingsAuthor();if(!author)return;
  if(settingsDirty){status.textContent='Save Deliverables changes first.';return;}
  if(!file.type.startsWith('image/')||file.size>20*1024*1024){status.textContent='Choose an image under 20 MB.';return;}
  keyartSaving=true;status.textContent='Saving…';keyartDialog.setAttribute('aria-busy','true');
  keyartDialog.querySelectorAll('footer button,footer input').forEach(b=>b.disabled=true);
  try{
    const decoded=await createImageBitmap(file);const pixels=decoded.width*decoded.height;decoded.close();if(pixels>40000000)throw Error('Choose an image under 40 megapixels.');
    const data=await new Promise((resolve,reject)=>{const r=new FileReader();r.onload=()=>resolve(r.result.split(',')[1]);r.onerror=reject;r.readAsDataURL(file);});
    const result=await api('/api/settings/artwork',{author,revision:globalSettings.revision,category:target.category,slot:target.slot,reference_id:target.referenceId||null,name:file.name||'Clipboard.png',data},{silent:true});
    globalSettings=result;if(target.category==='chloe')selectedAngle=target.slot;
    renderKeyarts();renderSizePreview();await window.WorkoutViewer?.refreshSettings();
    const art=target.category==='chloe'?result.artworks[target.slot]:result.keyart_collections[target.category][target.slot];
    if(keyartDialog.open&&keyartTarget===target){target.art=art;$('.keyart-large-image').innerHTML=`<img src="${escape(art.url)}" alt="${escape(target.title)}">`;status.textContent='Saved';}
  }catch(e){status.textContent=e.message;}
  finally{keyartSaving=false;keyartDialog.removeAttribute('aria-busy');keyartDialog.querySelectorAll('footer button,footer input').forEach(b=>b.disabled=false);}
}
$('#paste-keyart-image').onclick=async()=>{
  if(keyartSaving)return;
  try{const items=await navigator.clipboard.read();for(const item of items){const type=item.types.find(t=>t.startsWith('image/'));if(type){await saveKeyartFile(await item.getType(type),keyartTarget);return;}}$('#keyart-preview-status').textContent='Copy an image, then paste here.';}
  catch(e){$('#keyart-preview-status').textContent='Press Ctrl+V to paste, or upload an image.';}
};
document.addEventListener('paste',e=>{if(!keyartDialog.open||keyartSaving)return;const item=[...(e.clipboardData?.items||[])].find(i=>i.type.startsWith('image/'));if(item){e.preventDefault();saveKeyartFile(item.getAsFile(),keyartTarget);}});
