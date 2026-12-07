import { decode } from 'fast-png';

// Source pixels, before any viewer fit. White/transparent backgrounds only.
// Keep the threshold versioned so results remain reproducible.
export function measureMargins(bytes, requiredPercent) {
 const base={method:'white-alpha-bounds-v1',space:'source',required_percent:requiredPercent};
 try {
  if(!Number.isFinite(requiredPercent)||requiredPercent<0||requiredPercent>=50)return {...base,status:'unknown',reason:'invalid_margin'};
  if(bytes.length<24||bytes.toString('hex',0,8)!=='89504e470d0a1a0a')return {...base,status:'unknown',reason:'unsupported_format'};
  const width=bytes.readUInt32BE(16),height=bytes.readUInt32BE(20);
  if(!width||!height||width*height>12000000)return {...base,status:'unknown',reason:'image_too_large'};
  const image=decode(bytes,{checkCrc:true}),data=image.data,c=image.channels,max=image.depth===16?65535:255;
  if(image.palette||![8,16].includes(image.depth)||image.transparency)return {...base,width,height,status:'unknown',reason:'unsupported_color_mode'};
  const background=p=>{const i=p*c,alpha=c===2||c===4?data[i+c-1]:max;if(alpha/max<24/255)return true;return c<3?data[i]/max>242/255:data[i]/max>242/255&&data[i+1]/max>242/255&&data[i+2]/max>242/255;};
  if(![0,width-1,(height-1)*width,width*height-1].every(background))return {...base,width,height,status:'unknown',reason:'background_or_cropped_content'};
  let left=width,top=height,right=-1,bottom=-1;
  for(let y=0;y<height;y++)for(let x=0;x<width;x++)if(!background(y*width+x)){left=Math.min(left,x);top=Math.min(top,y);right=Math.max(right,x);bottom=Math.max(bottom,y);}
  if(right<0)return {...base,width,height,status:'unknown',reason:'no_detectable_artwork'};
  const margins_px={left,top,right:width-right-1,bottom:height-bottom-1};
  const margins_percent=Object.fromEntries(Object.entries(margins_px).map(([side,pixels])=>[side,100*pixels/(['left','right'].includes(side)?width:height)]));
  const failing_sides=Object.keys(margins_px).filter(side=>margins_percent[side]+1e-9<requiredPercent);
  return {...base,width,height,status:failing_sides.length?'fail':'pass',bounds:{left,top,right:right+1,bottom:bottom+1},margins_px,margins_percent,failing_sides};
 } catch {return {...base,status:'unknown',reason:'decode_failed'};}
}
