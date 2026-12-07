/* Immutable image identities; disk-backed cache survives a fresh browser session. */
const alignmentStore=fetch('/api/alignment-cache').then(r=>r.ok?r.json():{}).catch(()=>({}));
const alignmentKey=k=>k.split('|').map(part=>{try{const u=new URL(part,location.href);return u.pathname+u.search;}catch{return part;}}).join('|');
function workoutAlignmentCache(kind,storage){
 const durable=!storage;
 if(!storage)try{storage=window.localStorage;}catch{}
 const key='workout-alignment-v3-'+kind,limit=2000;
 const valid=v=>kind==='bounds'?Array.isArray(v)&&v.length===4&&v.every(Number.isFinite):v&&['matched','uncertain'].includes(v.status)&&v.cacheable!==false&&(v.status!=='matched'||[v.dx,v.dy,v.width,v.height].every(Number.isFinite));
 let saved=[];try{const data=JSON.parse(storage.getItem(key)||'[]');if(Array.isArray(data))saved=data.filter(e=>Array.isArray(e)&&typeof e[0]==='string'&&valid(e[1])).slice(-limit);}catch{}
 const entries=new Map(saved.map(([k,v])=>[alignmentKey(k),v]));let timer;
 const flush=()=>{clearTimeout(timer);const data=[...entries].filter(([,v])=>valid(v)).slice(-limit);try{storage.setItem(key,JSON.stringify(data));}catch{}if(durable&&data.length)fetch('/api/alignment-cache',{method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify({kind,entries:data}),keepalive:true}).catch(()=>{});};
 const ready=durable?alignmentStore.then(data=>{for(const [k,v]of data[kind]||[])if(valid(v)&&!entries.has(alignmentKey(k)))entries.set(alignmentKey(k),v);flush();}):Promise.resolve();
 return {ready,get:k=>entries.get(alignmentKey(k)),set(k,v){k=alignmentKey(k);entries.delete(k);entries.set(k,v);while(entries.size>limit)entries.delete(entries.keys().next().value);if(valid(v)){clearTimeout(timer);timer=setTimeout(flush,100);}return this;},flush};
}
/* CPU patch matching in a worker. Confidence is geometric, never anatomical. */
function workoutMatchRegions(a,b,w,h){
 const radius=8,search=24;
 function patch(data,x,y){if(x<radius||y<radius||x>=w-radius||y>=h-radius)return null;const v=[];let mean=0;for(let j=-radius;j<=radius;j++)for(let i=-radius;i<=radius;i++){const z=data[(y+j)*w+x+i];v.push(z);mean+=z;}mean/=v.length;let norm=0;for(let i=0;i<v.length;i++){v[i]-=mean;norm+=v[i]*v[i];}norm=Math.sqrt(norm);if(norm<100||mean>248)return null;return {v,norm};}
 function score(p,data,x,y){let sum=0,sq=0,dot=0,k=0;for(let j=-radius;j<=radius;j++)for(let i=-radius;i<=radius;i++){const v=data[(y+j)*w+x+i];sum+=v;sq+=v*v;dot+=p.v[k++]*v;}const norm=Math.sqrt(Math.max(0,sq-sum*sum/p.v.length));return norm<100?-1:dot/(p.norm*norm);}
 function match(p,data,cx,cy){let best={score:-1,x:cx,y:cy},samples=[];const l=Math.max(radius,cx-search),r=Math.min(w-radius-1,cx+search),t=Math.max(radius,cy-search),bottom=Math.min(h-radius-1,cy+search);for(let y=t;y<=bottom;y+=2)for(let x=l;x<=r;x+=2){const s=score(p,data,x,y);samples.push({x,y,score:s});if(s>best.score)best={x,y,score:s};}const bx=best.x,by=best.y;for(let y=Math.max(t,by-2);y<=Math.min(bottom,by+2);y++)for(let x=Math.max(l,bx-2);x<=Math.min(r,bx+2);x++){const s=score(p,data,x,y);if(s>best.score)best={x,y,score:s};}const second=Math.max(-1,...samples.filter(s=>Math.hypot(s.x-best.x,s.y-best.y)>4).map(s=>s.score));const peak=(before,center,after)=>{const d=before-2*center+after;return d<-.00001?Math.max(-.5,Math.min(.5,.5*(before-after)/d)):0;};
 const fx=best.x>l&&best.x<r?peak(score(p,data,best.x-1,best.y),best.score,score(p,data,best.x+1,best.y)):0,fy=best.y>t&&best.y<bottom?peak(score(p,data,best.x,best.y-1),best.score,score(p,data,best.x,best.y+1)):0;
 return {...best,fx:best.score>.999999?0:fx,fy:best.score>.999999?0:fy,uniqueness:best.score-second};}
 const points=[];
 for(let gy=0;gy<8;gy++)for(let gx=0;gx<12;gx++){
  let best=null;for(let y=Math.max(radius,Math.floor(gy*h/8));y<Math.min(h-radius,(gy+1)*h/8);y+=2)for(let x=Math.max(radius,Math.floor(gx*w/12));x<Math.min(w-radius,(gx+1)*w/12);x+=2){const p=patch(a,x,y);if(p&&(!best||p.norm>best.p.norm))best={x,y,p};}
  if(!best)continue;const m=match(best.p,b,best.x,best.y);if(m.score<.88||m.uniqueness<.025)continue;const bp=patch(b,m.x,m.y);if(!bp)continue;const back=match(bp,a,m.x,m.y);if(Math.hypot(back.x-best.x,back.y-best.y)>2)continue;points.push({x:best.x,y:best.y,dx:m.x+m.fx-best.x,dy:m.y+m.fy-best.y,score:m.score});
 }
 const median=v=>{v=v.slice().sort((a,b)=>a-b);return v.length%2?v[(v.length-1)/2]:(v[v.length/2-1]+v[v.length/2])/2;};
 const groups=points.map(p=>points.filter(q=>Math.hypot(p.dx-q.dx,p.dy-q.dy)<=2)).filter(g=>g.length>=4).map(g=>{const dx=g.reduce((s,p)=>s+p.dx,0)/g.length,dy=g.reduce((s,p)=>s+p.dy,0)/g.length,spanX=Math.max(...g.map(p=>p.x))-Math.min(...g.map(p=>p.x)),spanY=Math.max(...g.map(p=>p.y))-Math.min(...g.map(p=>p.y));return {dx,dy,support:g.length,score:median(g.map(p=>p.score)),residual:median(g.map(p=>Math.hypot(p.dx-dx,p.dy-dy))),spanX,spanY};}).filter(g=>g.spanX>20&&g.spanY>8&&g.score>=.94&&g.residual<=1.5).sort((a,b)=>b.support-a.support||b.spanX*b.spanY-a.spanX*a.spanY||a.residual-b.residual);
 const best=groups[0];return best?{status:'matched',...best,width:w,height:h,matched_points:points.length}:{status:'uncertain',matched_points:points.length,width:w,height:h};
}
window.WorkoutAutoalign={createCache:workoutAlignmentCache,match:workoutMatchRegions,async detect(a,b){
 const w=384,h=Math.round(w*a.naturalHeight/a.naturalWidth);
 if(Math.abs(a.naturalWidth/a.naturalHeight-b.naturalWidth/b.naturalHeight)>.001||h>640)return {status:'uncertain'};
 const gray=im=>{const c=document.createElement('canvas');c.width=w;c.height=h;const ctx=c.getContext('2d',{willReadFrequently:true});ctx.fillStyle='#fff';ctx.fillRect(0,0,w,h);ctx.drawImage(im,0,0,w,h);const d=ctx.getImageData(0,0,w,h).data,g=new Uint8Array(w*h);for(let i=0;i<g.length;i++)g[i]=Math.round(.299*d[i*4]+.587*d[i*4+1]+.114*d[i*4+2]);return g;};
 let worker,url;try{const ga=gray(a),gb=gray(b);url=URL.createObjectURL(new Blob(['const match='+workoutMatchRegions.toString()+';onmessage=e=>{const {a,b,w,h}=e.data;postMessage(match(a,b,w,h));};'],{type:'text/javascript'}));worker=new Worker(url);return await new Promise((resolve,reject)=>{const timer=setTimeout(()=>reject(Error('timeout')),15000);worker.onmessage=e=>{clearTimeout(timer);resolve(e.data);};worker.onerror=e=>{clearTimeout(timer);reject(e);};worker.postMessage({a:ga,b:gb,w,h},[ga.buffer,gb.buffer]);});}catch{return {status:'uncertain',cacheable:false};}finally{worker?.terminate();if(url)URL.revokeObjectURL(url);}
}};
