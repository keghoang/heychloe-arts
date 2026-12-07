const poseStyle=document.createElement('style');poseStyle.textContent="\n.pose-reference-trigger{position:absolute;right:12px;bottom:12px;z-index:24;width:88px;height:66px;padding:3px;border:1px solid #d9dce0;border-radius:8px;background:#fff;opacity:.5;cursor:pointer;transition:opacity .18s,transform .18s,box-shadow .18s}\n.pose-reference-trigger:hover,.pose-reference-trigger:focus-visible{opacity:1;transform:translateY(-3px) scale(1.04);box-shadow:0 5px 16px #00000018}\n.pose-reference-trigger:focus-visible{outline:2px solid #1870b9;outline-offset:3px}\n.pose-reference-trigger img{position:absolute;inset:3px;width:calc(100% - 6px);height:calc(100% - 6px);object-fit:contain;display:block}\n.pose-reference-trigger span{position:absolute;bottom:4px;left:5px;font:11px system-ui;color:#42474d;background:#ffffffd9;border-radius:3px;padding:1px 3px}\n.pose-reference-dialog{width:min(900px,calc(100vw - 32px));max-height:90dvh;padding:0;border:1px solid #ddd;border-radius:16px;background:#fff;color:#25282c;box-shadow:0 20px 70px #0003}\n.pose-reference-dialog::backdrop{background:#0006}\n.pose-reference-dialog header{display:flex;align-items:center;gap:12px;padding:16px 20px;border-bottom:1px solid #eee}\n.pose-reference-dialog header strong{flex:1}.pose-reference-dialog header button{width:32px;height:32px;border-radius:8px;border:1px solid #ddd;background:white;cursor:pointer}\n.pose-reference-stage{position:relative;height:min(65dvh,650px);background:white}.pose-reference-stage img{position:absolute;inset:0;display:block;width:100%;height:100%;object-fit:contain}.pose-play-notice{padding:8px 20px;font-size:13px}\n.pose-reference-dialog footer{padding:12px 20px;color:#697078;font-size:12px}\n@media(prefers-reduced-motion:reduce){.pose-reference-trigger{transition:none}.pose-reference-trigger:hover,.pose-reference-trigger:focus-visible{transform:none}}\n";document.head.append(poseStyle);



document.addEventListener('DOMContentLoaded',()=>{

 if(window.poseReferenceMounted)return;window.poseReferenceMounted=true;

 let references={},indexLoaded=false,current=null,returnFocus=null,pairKey='',pair=[],timer=0,localFrame=null,request=0;

 const cache=new Map();

 const button=document.createElement('button');button.type='button';button.className='pose-reference-trigger';button.hidden=false;

 const label=document.createElement('span');

 const placeholder=document.createElement('div');placeholder.className='pose-reference-placeholder';placeholder.textContent='Loading pose…';

 button.append(placeholder,label);document.querySelector('.preview-stage')?.append(button);

 const placeholderStyle=document.createElement('style');placeholderStyle.textContent='.pose-reference-placeholder{position:absolute;inset:3px;display:grid;place-content:center;text-align:center;font:11px system-ui;color:#697078;padding:4px}.pose-reference-placeholder[hidden]{display:none}';document.head.append(placeholderStyle);

 const dialog=document.createElement('dialog');dialog.className='pose-reference-dialog';dialog.setAttribute('aria-labelledby','pose-reference-title');

 dialog.innerHTML='<header><strong id="pose-reference-title">Pose reference</strong><button type="button" class="pose-play" aria-label="Play pose animation" title="Play pose animation" aria-pressed="false">▶</button><button type="button" class="pose-close" aria-label="Close pose reference">×</button></header><div class="pose-reference-stage"></div><p class="pose-play-notice" role="status" hidden></p>';

 document.body.append(dialog);

 const play=dialog.querySelector('.pose-play'),notice=dialog.querySelector('.pose-play-notice'),stage=dialog.querySelector('.pose-reference-stage');

 function load(url){

  if(!url)return null;

  if(!cache.has(url)){

   const thumb=new Image(),large=new Image();thumb.alt='';large.alt='';

   const entry={thumb,large,ready:false};cache.set(url,entry);

   entry.promise=Promise.all([thumb,large].map(img=>{img.src=url;return img.decode();})).then(()=>{entry.ready=true;render();return true;}).catch(()=>{entry.failed=true;render();return false;});

  }

  return cache.get(url);

 }

 function mainPlaying(){return document.querySelector('#preview-play')?.getAttribute('aria-pressed')==='true';}

 function stop(){clearInterval(timer);timer=0;request++;play.removeAttribute('aria-busy');}

 function updatePlay(){const active=!!timer||mainPlaying();play.textContent=active?'Ⅱ':'▶';play.setAttribute('aria-pressed',String(active));play.setAttribute('aria-label',active?'Pause pose animation':'Play pose animation');play.title=play.getAttribute('aria-label');}

 dialog.querySelector('.pose-close').onclick=()=>dialog.close();

 dialog.addEventListener('click',e=>{if(e.target!==dialog)return;const r=dialog.getBoundingClientRect();if(e.clientX<r.left||e.clientX>r.right||e.clientY<r.top||e.clientY>r.bottom)dialog.close();});

 dialog.addEventListener('close',()=>{stop();localFrame=null;render();returnFocus?.focus({preventScroll:true});});

 button.onclick=e=>{e.stopPropagation();if(!current)return;returnFocus=button;notice.hidden=true;dialog.showModal();render();};

 play.onclick=async()=>{

  if(timer||mainPlaying()){stop();if(mainPlaying())document.querySelector('#preview-play').click();render();return;}

  if(pair.length!==2||pair.some(p=>!p)){notice.textContent='Both pose images are needed to play the animation.';notice.hidden=false;return;}

  const ticket=++request;play.setAttribute('aria-busy','true');const ready=await Promise.all(pair.map(p=>p.promise));

  if(ticket!==request||!dialog.open)return;play.removeAttribute('aria-busy');

  if(!ready.every(Boolean)){notice.textContent='Could not load both pose images. Please try again.';notice.hidden=false;return;}

  notice.hidden=true;localFrame=current?.frame??state.frame;

  timer=setInterval(()=>{localFrame=localFrame===1?0:1;render();},1000/1.2);render();

 };

 function render(){

  const a=asset();if(!a)return;

  if(a.asset_type==='pose'){button.hidden=true;stop();return;}
  const pose=state.assets.find(p=>p.asset_type==='pose'&&p.parent_asset_id===a.id);
  const urls=['A','B'].map((letter,i)=>pose?.frames?.find(f=>f?.name===(i+1)+'.png')?.url||references[a.id+'-'+letter]);const key=a.id+'|'+urls.join('|');

  if(key!==pairKey){stop();localFrame=null;pairKey=key;pair=urls.map(load);button.replaceChildren(...pair.filter(Boolean).map(p=>p.thumb),placeholder,label);stage.replaceChildren(...pair.filter(Boolean).map(p=>p.large));current=null;}

  const animation=document.querySelector('.animation-preview');

  // Playback may announce itself before its first frame is assigned.
  // An uninitialized clock is not a missing pose.
  const requestedFrame=dialog.open&&localFrame!==null?localFrame:animation&&mainPlaying()?Number(animation.dataset.frame):state.frame;
  const frame=requestedFrame===0||requestedFrame===1?requestedFrame:(current?.frame??(state.frame===1?1:0));

  const target=pair[frame];

  const previewStage=document.querySelector('.preview-stage');if(previewStage&&button.parentElement!==previewStage)previewStage.append(button);

  button.hidden=false;

  const letter=frame===1?'B':'A',title=a.name+' · Pose '+letter;

  const ready=!!target?.ready,unavailable=indexLoaded&&(!target||target.failed);

  pair.forEach((p,i)=>{if(p)p.thumb.style.visibility=p.large.style.visibility=ready&&i===frame?'visible':'hidden';});

  placeholder.hidden=ready;

  placeholder.textContent=unavailable?'Pose Unavailable':'Loading pose…';

  label.textContent=letter;

  current=ready?{frame,title}:null;

  button.setAttribute('aria-busy',String(!ready&&!unavailable));

  button.setAttribute('aria-disabled',String(!ready));

  button.setAttribute('aria-label',ready?'Enlarge '+title:title+' — '+placeholder.textContent);

  button.title=ready?'Pose reference':placeholder.textContent;

  dialog.querySelector('strong').textContent=title;

  if(ready)target.large.alt=title;

  updatePlay();

 }

 const previous=renderFrame;renderFrame=function(){const result=previous.apply(this,arguments);render();return result;};

 const animation=document.querySelector('.animation-preview');

 if(animation)new MutationObserver(render).observe(animation,{attributes:true,attributeFilter:['data-frame','hidden']});

 document.addEventListener('visibilitychange',()=>{if(document.hidden){stop();localFrame=null;render();}});

 render();

 fetch('/pose-guides/index.json').then(r=>r.ok?r.json():{}).then(data=>{references=data;indexLoaded=true;render();}).catch(()=>{indexLoaded=true;render();});

});
