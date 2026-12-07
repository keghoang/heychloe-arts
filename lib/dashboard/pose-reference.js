export default `<style>
.pose-reference-trigger{position:absolute;right:12px;bottom:12px;z-index:24;width:88px;height:66px;padding:3px;border:1px solid #d9dce0;border-radius:8px;background:#fff;opacity:.5;cursor:pointer;transition:opacity .18s,transform .18s,box-shadow .18s}
.pose-reference-trigger:hover,.pose-reference-trigger:focus-visible{opacity:1;transform:translateY(-3px) scale(1.04);box-shadow:0 5px 16px #00000018}
.pose-reference-trigger:focus-visible{outline:2px solid #1870b9;outline-offset:3px}
.pose-reference-trigger img{position:absolute;inset:3px;width:calc(100% - 6px);height:calc(100% - 6px);object-fit:contain;display:block}
.pose-reference-trigger span{position:absolute;bottom:4px;left:5px;font:11px system-ui;color:#42474d;background:#ffffffd9;border-radius:3px;padding:1px 3px}
.pose-reference-dialog{width:min(900px,calc(100vw - 32px));max-height:90dvh;padding:0;border:1px solid #ddd;border-radius:16px;background:#fff;color:#25282c;box-shadow:0 20px 70px #0003}
.pose-reference-dialog::backdrop{background:#0006}
.pose-reference-dialog header{display:flex;align-items:center;gap:12px;padding:16px 20px;border-bottom:1px solid #eee}
.pose-reference-dialog header strong{flex:1}.pose-reference-dialog header button{width:32px;height:32px;border-radius:8px;border:1px solid #ddd;background:white;cursor:pointer}
.pose-reference-stage{position:relative;height:min(65dvh,650px);background:white}.pose-reference-stage img{position:absolute;inset:0;display:block;width:100%;height:100%;object-fit:contain}.pose-play-notice{padding:8px 20px;font-size:13px}
.pose-reference-dialog footer{padding:12px 20px;color:#697078;font-size:12px}
@media(prefers-reduced-motion:reduce){.pose-reference-trigger{transition:none}.pose-reference-trigger:hover,.pose-reference-trigger:focus-visible{transform:none}}
</style><script>
document.addEventListener('DOMContentLoaded',()=>{
 let references={},current=null,returnFocus=null,pairKey='',pair=[],timer=0,localFrame=null,request=0;
 const cache=new Map();
 const button=document.createElement('button');button.type='button';button.className='pose-reference-trigger';button.hidden=true;
 const label=document.createElement('span');
 const dialog=document.createElement('dialog');dialog.className='pose-reference-dialog';dialog.setAttribute('aria-labelledby','pose-reference-title');
 dialog.innerHTML='<header><strong id="pose-reference-title">Pose reference</strong><button type="button" class="pose-play" aria-label="Play pose animation" title="Play pose animation" aria-pressed="false">▶</button><button type="button" class="pose-close" aria-label="Close pose reference">×</button></header><div class="pose-reference-stage"></div><p class="pose-play-notice" role="status" hidden></p>';
 document.body.append(dialog);
 const play=dialog.querySelector('.pose-play'),notice=dialog.querySelector('.pose-play-notice'),stage=dialog.querySelector('.pose-reference-stage');
 function load(url){
  if(!url)return null;
  if(!cache.has(url)){
   const thumb=new Image(),large=new Image();thumb.alt='';large.alt='';
   const entry={thumb,large,ready:false};cache.set(url,entry);
   entry.promise=Promise.all([thumb,large].map(img=>{img.src=url;return img.decode();})).then(()=>{entry.ready=true;render();return true;}).catch(()=>false);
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
  const urls=['A','B'].map(letter=>references[a.id+'-'+letter]);const key=a.id+'|'+urls.join('|');
  if(key!==pairKey){stop();localFrame=null;pairKey=key;pair=urls.map(load);button.replaceChildren(...pair.filter(Boolean).map(p=>p.thumb),label);stage.replaceChildren(...pair.filter(Boolean).map(p=>p.large));current=null;}
  const animation=document.querySelector('.animation-preview');
  const frame=dialog.open&&localFrame!==null?localFrame:animation&&!animation.hidden?Number(animation.dataset.frame):state.frame;
  const target=pair[frame];
  const previewStage=document.querySelector('.preview-stage');if(previewStage&&button.parentElement!==previewStage)previewStage.append(button);
  if(a.asset_type==='animal_spirit'||!pair.some(Boolean)){button.hidden=true;current=null;return;}
  // Keep the last decoded frame visible while the next pose is loading.
  if(target?.ready){
   pair.forEach((p,i)=>{if(p){p.thumb.style.visibility=p.large.style.visibility=i===frame?'visible':'hidden';}});
   const letter=frame===1?'B':'A',title=a.name+' · Pose '+letter;
   current={frame,title};label.textContent=letter;button.hidden=false;
   target.large.alt=title;dialog.querySelector('strong').textContent=title;button.setAttribute('aria-label','Enlarge '+title);button.title='Pose reference';
  }else if(!current){button.hidden=true;pair.forEach(p=>{if(p)p.thumb.style.visibility=p.large.style.visibility='hidden';});}
  updatePlay();
 }
 const previous=renderFrame;renderFrame=function(){const result=previous.apply(this,arguments);render();return result;};
 const animation=document.querySelector('.animation-preview');
 if(animation)new MutationObserver(render).observe(animation,{attributes:true,attributeFilter:['data-frame','hidden']});
 document.addEventListener('visibilitychange',()=>{if(document.hidden){stop();localFrame=null;render();}});
 fetch('/pose-guides/index.json').then(r=>r.ok?r.json():{}).then(data=>{references=data;render();}).catch(()=>{});
});
</script>`;