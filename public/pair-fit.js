/* Shared by the website and embedded review. One transform for the whole pair. */
(()=>{
 function bounds(im){
  const w=im.naturalWidth,h=im.naturalHeight,c=document.createElement('canvas'),ratio=Math.min(1,1024/Math.max(w,h));c.width=Math.max(1,Math.round(w*ratio));c.height=Math.max(1,Math.round(h*ratio));
  const full=[0,0,1,1];try{const ctx=c.getContext('2d',{willReadFrequently:true});ctx.drawImage(im,0,0,c.width,c.height);const d=ctx.getImageData(0,0,c.width,c.height).data,pw=c.width,ph=c.height,bg=i=>d[i+3]<24||(d[i]>242&&d[i+1]>242&&d[i+2]>242);if(![0,(pw-1)*4,(ph-1)*pw*4,(pw*ph-1)*4].every(bg))return full;let l=pw,t=ph,r=-1,b=-1,count=0;for(let y=0;y<ph;y++)for(let x=0;x<pw;x++)if(!bg((y*pw+x)*4)){l=Math.min(l,x);t=Math.min(t,y);r=Math.max(r,x);b=Math.max(b,y);count++;}return count>4?[Math.max(0,l-2)/pw,Math.max(0,t-2)/ph,Math.min(pw,r+3)/pw,Math.min(ph,b+3)/ph]:full;}catch{return full;}
 }
 function fit(boxes,margin=.07){const l=Math.min(...boxes.map(b=>b[0])),t=Math.min(...boxes.map(b=>b[1])),r=Math.max(...boxes.map(b=>b[2])),b=Math.max(...boxes.map(b=>b[3])),z=Math.min((1-2*margin)/(r-l),(1-2*margin)/(b-t));return {z,x:.5-(l+r)*z/2,y:.5-(t+b)*z/2};}
 window.ChloePairFit={bounds,fit};
})();
