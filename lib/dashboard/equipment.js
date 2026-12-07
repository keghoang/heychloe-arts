import {randomUUID,createHash} from 'node:crypto';
import {Buffer} from 'node:buffer';
import {teamAccess,requireRole,teamError} from './team-access.js';
const json=(data,status=200)=>Response.json(data,{status,headers:{'Cache-Control':'no-store'}});
const idOK=id=>typeof id==='string'&&/^[a-z0-9][a-z0-9._-]{0,150}$/i.test(id);
const fail=(message,status=400)=>{throw teamError(message,status);};
const areas=['equipment','exercise-equipment'];
export async function equipmentApi(request,env) {
 if(new URL(request.url).pathname!=='/api/equipment')return null;
 try {
  const access=await teamAccess(request,env);requireRole(access);
  if(!['GET','POST'].includes(request.method))return json({error:'Method not allowed'},405);
  const db=env.DB.withSession?env.DB.withSession('first-primary'):env.DB;
  let b=null;
  if(request.method==='POST'){
   const origin=request.headers.get('Origin');if(origin&&origin!==new URL(request.url).origin)fail('Cross-site request rejected',403);
   if(!request.headers.get('content-type')?.includes('application/json'))fail('JSON required',415);
   const raw=await request.text();if(raw.length>8*1024*1024)fail('Request too large',413);b=JSON.parse(raw);
  }
  // Approval and reference edits read one indexed record, not the whole library.
  const single=b&&['select','note','upload-reference','save-record'].includes(b.action)&&b.area!=='exercise-equipment';
  if(b?.action==='save-record')b.id=b.record?.id;
  const result=single?await db.prepare('SELECT area,id,value FROM records WHERE area=? AND id=?').bind('equipment',b.id).all():await db.prepare('SELECT area,id,value FROM records WHERE area IN (?,?)').bind(...areas).all();
  const records=new Map(result.results.map(r=>[r.area+'/'+r.id,JSON.parse(r.value)]));
  if(request.method==='GET')return json({schema:1,equipment:[...records].filter(([k])=>k.startsWith('equipment/')).map(([,v])=>v),exercises:[...records].filter(([k])=>k.startsWith('exercise-equipment/')).map(([,v])=>v)});
  const now=new Date().toISOString(),writes=[];
  const put=(area,value)=>writes.push({area,id:value.id,value:{...value,updated_at:now,updated_by:access.email}});
  const validateEquipment=e=>{
   if(!idOK(e.id)||typeof e.name!=='string'||!e.name.trim()||!Array.isArray(e.options)||e.options.length>4)fail('Invalid equipment record');
   if(new Set(e.options.map(o=>o.id)).size!==e.options.length)fail('Duplicate reference option');
   for(const o of e.options){if(typeof o.id!=='string'||typeof o.name!=='string')fail('Invalid reference');for(const field of ['image_url','source_url'])if(o[field]){const u=new URL(o[field],'https://local.example');if(!['https:'].includes(u.protocol))fail('References must use HTTPS');}}
   if(e.selected_option_id&&!e.options.some(o=>o.id===e.selected_option_id))fail('Selected reference not found');
   if(e.status!==(e.selected_option_id?'approved':'needs_review'))fail('Equipment status must match its selection');
  };
  if(b.action==='import'){
   requireRole(access,'admin');if(!Array.isArray(b.records)||!b.records.length||b.records.length>25)fail('Import 1–25 records per batch');
   const seen=new Set();
   for(const entry of b.records){if(!areas.includes(entry.area)||!idOK(entry.value?.id))fail('Invalid import record');const key=entry.area+'/'+entry.value.id;if(seen.has(key))fail('Duplicate import record');seen.add(key);if(records.has(key))continue;
    if(entry.area==='equipment')validateEquipment(entry.value);
    else if(!Array.isArray(entry.value.equipment_ids)||new Set(entry.value.equipment_ids).size!==entry.value.equipment_ids.length||!['draft','reviewed'].includes(entry.value.mapping_status)||entry.value.equipment_ids.some(id=>!records.has('equipment/'+id)&&!b.records.some(r=>r.area==='equipment'&&r.value.id===id)))fail('Unknown equipment tag or mapping status');
    put(entry.area,{...entry.value,revision:1});
   }
  }else if(b.action==='save-record'){
   requireRole(access,'admin');if(!areas.includes(b.area)||!idOK(b.record?.id))fail('Invalid record');
   const old=records.get(b.area+'/'+b.record.id);if(b.expected!==(old?.revision||0))fail('Record changed. Read again before saving.',409);
   const value={...b.record,revision:(old?.revision||0)+1};
   if(b.area==='equipment')validateEquipment(value);
   else if(typeof value.name!=='string'||!Array.isArray(value.equipment_ids)||new Set(value.equipment_ids).size!==value.equipment_ids.length||!['draft','reviewed'].includes(value.mapping_status)||value.equipment_ids.some(id=>!records.has('equipment/'+id)))fail('Invalid exercise mapping');
   put(b.area,value);
  }else if(b.action==='upload-reference'){
   requireRole(access,'admin');const old=records.get('equipment/'+b.id);if(!old)fail('Equipment not found',404);if(b.expected!==old.revision)fail('Equipment changed. Reload before saving.',409);
   const option=old.options.find(o=>o.id===b.option_id);if(!option)fail('Reference option not found');
   if(typeof b.data!=='string'||!b.data.length||b.data.length>7*1024*1024||!/^[A-Za-z0-9+/]+={0,2}$/.test(b.data))fail('Invalid image bytes');
   const bytes=Buffer.from(b.data,'base64');let mime;
   if(bytes.subarray(0,8).equals(Buffer.from([137,80,78,71,13,10,26,10])))mime='image/png';
   else if(bytes[0]===255&&bytes[1]===216&&bytes[2]===255)mime='image/jpeg';
   else if(bytes.toString('ascii',0,4)==='RIFF'&&bytes.toString('ascii',8,12)==='WEBP')mime='image/webp';
   else fail('Reference must be PNG, JPEG or WebP');
   const hash=createHash('sha256').update(bytes).digest('hex'),image_url='/equipment-media/'+hash;
   if(option.image_url===image_url)return json({saved:0});
   // Content-addressed objects are shared across options; never delete on a
   // conflict because another record may already reference the same bytes.
   await env.BUCKET.put('equipment/'+hash,bytes,{httpMetadata:{contentType:mime},customMetadata:{sha256:hash}});
   put('equipment',{...old,revision:old.revision+1,options:old.options.map(o=>o.id===b.option_id?{...o,source_image_url:o.source_image_url||o.image_url,image_url,sha256:hash,bytes:bytes.length,mime_type:mime}:o)});
  }else if(['select','note'].includes(b.action)){
   requireRole(access,'reviewer');const old=records.get('equipment/'+b.id);if(!old)fail('Equipment not found',404);if(b.expected!==old.revision)fail('Equipment changed. Reload before saving.',409);
   if(b.action==='select'&&b.option_id!==null&&!old.options.some(o=>o.id===b.option_id))fail('Reference option not found');
   if(b.action==='note'&&(typeof b.note!=='string'||b.note.length>4000))fail('Invalid note');
   if(b.action==='select'&&old.selected_option_id===b.option_id||b.action==='note'&&old.note===b.note)return json({saved:0});
   put('equipment',{...old,...(b.action==='select'?{selected_option_id:b.option_id,status:b.option_id?'approved':'needs_review'}:{note:b.note}),revision:old.revision+1});
  }else if(b.action==='tag'){
   requireRole(access,'editor');const old=records.get('exercise-equipment/'+b.id);if(!old)fail('Exercise mapping not found',404);if(b.expected!==old.revision)fail('Tags changed. Reload before saving.',409);
   if(!Array.isArray(b.equipment_ids)||new Set(b.equipment_ids).size!==b.equipment_ids.length||b.equipment_ids.some(id=>!records.has('equipment/'+id)))fail('Unknown or duplicate equipment tag');
   put('exercise-equipment',{...old,equipment_ids:b.equipment_ids,mapping_status:'reviewed',revision:old.revision+1});
  }else fail('Unknown equipment action');
  if(!writes.length)return json({saved:0});
  const revision=await db.prepare("SELECT revision FROM state WHERE id='library'").first();if(!revision)fail('Library is being prepared',503);
  // Check the old JSON too: a concurrent approval must not be silently overwritten.
  for(const w of writes){const current=await db.prepare('SELECT value FROM records WHERE area=? AND id=?').bind(w.area,w.id).first();const old=records.get(w.area+'/'+w.id);if((current?JSON.stringify(JSON.parse(current.value)):null)!==(old?JSON.stringify(old):null))fail('Equipment changed. Reload before saving.',409);}
  const guard=randomUUID(),audit=randomUUID();
  await db.batch([
   db.prepare("UPDATE state SET revision=revision+1 WHERE id='library' AND revision=?").bind(revision.revision),
   db.prepare('INSERT INTO write_guard(id,valid) VALUES(?,changes())').bind(guard),
   ...writes.map(w=>db.prepare('INSERT INTO records(area,id,value) VALUES(?,?,?) ON CONFLICT(area,id) DO UPDATE SET value=excluded.value').bind(w.area,w.id,JSON.stringify(w.value))),
   db.prepare('INSERT INTO records(area,id,value) VALUES(?,?,?)').bind('history',audit,JSON.stringify({id:audit,kind:'equipment-'+b.action,author:access.email,created_at:now,records:writes.map(w=>{const before=records.get(w.area+'/'+w.id);const fields=b.action==='select'?['selected_option_id','status','revision']:b.action==='note'?['note','revision']:b.action==='tag'?['equipment_ids','mapping_status','revision']:null;const pick=v=>v&&fields?Object.fromEntries(fields.map(k=>[k,v[k]])):v||null;return {area:w.area,id:w.id,before:pick(before),after:pick(w.value)};})})),
   db.prepare('DELETE FROM write_guard WHERE id=?').bind(guard),
  ]);
  return json({saved:writes.length,records:writes.map(w=>({area:w.area,value:w.value}))});
 }catch(e){return json({error:e.httpStatus?e.message:String(e).includes('concurrent_write')?'Another change was saved. Reload before saving.':'Could not save equipment data'},e.httpStatus||(String(e).includes('concurrent_write')?409:500));}
}
