import { business } from './business.js';
import html from './interface.js';
import { agentMcp, validAgentRequest } from './agent-mcp.js';
import { createHash, randomUUID, timingSafeEqual } from 'node:crypto';
import { Buffer } from 'node:buffer';
import { measureMargins } from './margin-check.js';
import reviewHtml from './review-ui.js';
import {teamAccess, requireRole, apiRole, updateTeam, publicAccess} from './team-access.js';
import teamHtml from './team-page.js';
import {equipmentApi} from './equipment.js';

const json=(data,status=200)=>Response.json(data,{status,headers:{'Cache-Control':'no-store'}});
const validArea=a=>['assets','notes','history','settings'].includes(a);
const recordKey=(a,id)=>a+'/'+id;
async function read(db,area,id){const row=await db.prepare('SELECT value FROM records WHERE area=? AND id=?').bind(area,id).first();return row?JSON.parse(row.value):null;}
const upsert=(db,area,id,value)=>db.prepare('INSERT INTO records(area,id,value) VALUES(?,?,?) ON CONFLICT(area,id) DO UPDATE SET value=excluded.value').bind(area,id,JSON.stringify(value));

// Every content mutation and its history are committed in one D1 batch. The guard
// rolls the entire batch back if another reviewer changed data during the read.
async function commit(env,revision,rules){
 if(!rules.writes.size)return;
 const saved=[];
 try{
  for(const u of rules.uploads){await env.BUCKET.put('media/'+u.id,u.bytes,{httpMetadata:{contentType:u.mime},customMetadata:{name:u.name}});saved.push(u.id);}
  const guard=randomUUID();
  await env.DB.batch([
   env.DB.prepare("UPDATE state SET revision=revision+1 WHERE id='library' AND revision=?").bind(revision),
   env.DB.prepare('INSERT INTO write_guard(id,valid) VALUES(?,changes())').bind(guard),
   ...[...rules.writes].map(([key,value])=>{const i=key.indexOf('/');return upsert(env.DB,key.slice(0,i),key.slice(i+1),value);}),
   env.DB.prepare('DELETE FROM write_guard WHERE id=?').bind(guard),
  ]);
 }catch(e){await Promise.all(saved.map(id=>env.BUCKET.delete('media/'+id)));if(String(e).includes('concurrent_write'))throw Object.assign(Error('Another change was saved. Please try again.'),{httpStatus:409});throw e;}
}

async function media(request,env,path){
 const p=path.split('/').filter(Boolean).map(decodeURIComponent);let id;
 if(p.length===4&&p[1]==='_notes'&&p[3].endsWith('.png')){const note=await read(env.DB,'notes',p[2]),jobId=p[3].slice(0,-4),job=note?.prompt_runs?.find(r=>r.job_id===jobId)?.received|| (note?.job?.job_id===jobId?note.job:null),memberId=new URL(request.url).searchParams.get('note'),png=memberId?job?.request?.notes?.find(n=>n.note_id===memberId)?.drawing?.png:job?.annotations?.drawing?.png;if(!png)return json({error:'Drawing not found'},404);return new Response(request.method==='HEAD'?null:Buffer.from(png,'base64'),{headers:{'Content-Type':'image/png','Cache-Control':'private, max-age=31536000, immutable','X-Content-Type-Options':'nosniff'}});}
 if(p.length===4&&p[1]==='_settings'&&p[2]==='artworks')id=p[3];
 else if(p.length===3&&p[2]==='thumb.png')id=(await read(env.DB,'assets',p[1]))?.thumbnailFileId;
 else if(p.length===5&&p[2]==='.versions'){
  let asset=await read(env.DB,'assets',p[1]);
  if(!asset&&p[1].startsWith('pose--')){const base=await read(env.DB,'assets',p[1].slice(6));if(base)asset=business(new Map([['assets/'+base.id,base]])).asset(p[1]);}
  const entry=asset?.versions?.[p[3]],requested=new URL(request.url).searchParams.get('image');
  const image=requested?Object.values(entry?.images||{}).find(im=>im.fileId===requested):entry?.images?.[p[4]];
  if(image?.source_url&&/^\/pose-guides\/[a-zA-Z0-9_.-]+\.(png|webp)$/.test(image.source_url)){
   const upstream=await fetch(new URL(image.source_url,request.url),{method:request.method});
   const headers=new Headers(upstream.headers);headers.set('Access-Control-Allow-Origin','*');
   return new Response(upstream.body,{status:upstream.status,headers});
  }
  id=image?.fileId;
 }
 if(typeof id!=='string'||!/^[a-zA-Z0-9_.-]+$/.test(id))return json({error:'Image not found'},404);
 const object=await env.BUCKET.get('media/'+id);
 if(!object)return json({error:'Image not found'},404);
 const headers=new Headers();object.writeHttpMetadata(headers);headers.set('ETag',object.httpEtag);
 // Original version URLs and content hashes are immutable. The thumbnail alias can change.
 headers.set('Cache-Control',p[2]==='thumb.png'?'private, max-age=60':'private, max-age=31536000, immutable');
 headers.set('X-Content-Type-Options','nosniff');
 headers.set('Access-Control-Allow-Origin','*');
 if(request.headers.get('If-None-Match')===object.httpEtag)return new Response(null,{status:304,headers});
 return new Response(request.method==='HEAD'?null:object.body,{headers});
}

function importAuthorized(request,env){
 const supplied=request.headers.get('Authorization')||'',expected=env.MIGRATION_TOKEN?'Bearer '+env.MIGRATION_TOKEN:'';
 return !!expected&&Buffer.byteLength(expected)===Buffer.byteLength(supplied)&&timingSafeEqual(Buffer.from(supplied),Buffer.from(expected));
}
async function migration(request,env,path){
 if(!importAuthorized(request,env))return json({error:'Not found'},404);
 if(path==='/migration/status'){
  const counts=await env.DB.prepare('SELECT area,count(*) AS count FROM records GROUP BY area').all();
  return json({counts:counts.results,state:await env.DB.prepare("SELECT revision FROM state WHERE id='library'").first()});
 }
 if(path==='/migration/records'&&request.method==='POST'){
  const {records}=await request.json();
  if(!Array.isArray(records)||records.length>50||records.some(r=>!validArea(r.area)||typeof r.id!=='string'))return json({error:'Invalid batch'},400);
  await env.DB.batch([env.DB.prepare("INSERT OR IGNORE INTO state(id,revision) VALUES('library',0)"),...records.map(r=>upsert(env.DB,r.area,r.id,r.value))]);
  return json({saved:records.length});
 }
 const m=path.match(/^\/migration\/media\/([a-f0-9]{64}|[a-zA-Z0-9_-]{8,160})$/);
 if(m&&request.method==='HEAD'){const o=await env.BUCKET.head('media/'+m[1]);return new Response(null,{status:o?200:404,headers:o?{'X-Content-SHA256':o.customMetadata?.sha256||'','Content-Length':String(o.size)}:{}});}
 if(m&&request.method==='PUT'){
  const bytes=await request.arrayBuffer();if(bytes.byteLength>25*1024*1024)return json({error:'Too large'},413);
  const sha=createHash('sha256').update(Buffer.from(bytes)).digest('hex');
  if(request.headers.get('X-Content-SHA256')!==sha)return json({error:'Checksum mismatch'},400);
  const type=request.headers.get('Content-Type');if(!['image/png','image/jpeg','image/webp','image/gif'].includes(type))return json({error:'Unsupported image'},400);
  await env.BUCKET.put('media/'+m[1],bytes,{httpMetadata:{contentType:type},customMetadata:{sha256:sha}});
  return json({saved:m[1],sha256:sha,bytes:bytes.byteLength});
 }
 return json({error:'Not found'},404);
}

export async function dashboard(request,env){
 const url=new URL(request.url),path=url.pathname,method=request.method;
 try{
  if(path==='/api/equipment')return equipmentApi(request,env);
  if(path==='/mcp')return agentMcp(request,env,dashboard);
  if(path==='/team'&&method==='GET')return new Response(teamHtml,{headers:{'Content-Type':'text/html; charset=utf-8','Cache-Control':'no-store','X-Robots-Tag':'noindex, nofollow'}});
  if(path==='/review'&&method==='GET')return new Response(reviewHtml,{headers:{'Content-Type':'text/html; charset=utf-8','Cache-Control':'no-cache'}});
  if(path.startsWith('/migration/'))return await migration(request,env,path);
  if(['/', '/poses', '/animal-spirits', '/key-arts', '/global-settings', '/ground-truth', '/inbox', '/agent-inbox'].includes(path)&&method==='GET')return new Response(html,{headers:{'Content-Type':'text/html; charset=utf-8','Cache-Control':'no-cache','X-Content-Type-Options':'nosniff','X-Robots-Tag':'noindex, nofollow'}});
  if(path==='/robots.txt')return new Response('User-agent: *\nDisallow: /\n',{headers:{'Content-Type':'text/plain'}});
  // Keep published media readable at the existing public Site URLs, including
  // cross-origin review-card thumbnails. Team roles protect data APIs and writes.
  if(path.startsWith('/assets/')&&['GET','HEAD'].includes(method))return await media(request,env,path);
  if(!path.startsWith('/api/'))return null;
  if(path==='/api/health')return json({ok:true,mode:'sites',storage:{sync:'sites-d1-r2'}});
  const access=await teamAccess(request,env);
  if(path==='/api/access'&&method==='GET')return json(publicAccess(access));
  requireRole(access,apiRole(path,method));
  if(!['GET','POST'].includes(method))return json({error:'Method not allowed'},405);
  if(method==='POST'){
   const origin=request.headers.get('Origin');
   if(origin&&origin!==url.origin)return json({error:'Cross-site request rejected'},403);
   if(!request.headers.get('Content-Type')?.includes('application/json'))return json({error:'JSON required'},415);
   if(Number(request.headers.get('Content-Length'))>30*1024*1024)return json({error:'Upload too large'},413);
  }
  const session=env.DB.withSession('first-primary');
  if(path==='/api/team'){
   if(method==='GET')return json(access.team);
   const body=await request.json(),team=updateTeam(access,body);
   const current=await session.prepare("SELECT revision FROM state WHERE id='library'").first();
   if(!current)return json({error:'Library is being prepared'},503);
   // Serialize all team edits against the shared library revision, and re-read
   // after that revision so an intervening membership edit cannot be overwritten.
   const latest=await teamAccess(request,env);requireRole(latest,'admin');
   if(latest.team.revision!==access.team.revision)return json({error:'Team access changed. Reload before saving.'},409);
   const audit=randomUUID();
   await commit(env,current.revision,{uploads:[],writes:new Map([
    ['settings/team-access',team],
    ['history/'+audit,{id:audit,kind:'team-access',scope:'team',author:access.email,created_at:team.updated_at,member:body.email.trim().toLowerCase(),role:body.role,revision:team.revision}],
   ])});
   return json(team);
  }
  if(path==='/api/alignment-cache'){
   const cache=await read(session,'settings','alignment-cache')||{bounds:[],pairs:[]};
   if(method==='POST'){
    const raw=await request.text();if(raw.length>2*1024*1024)return json({error:'Alignment cache too large'},413);
    const body=JSON.parse(raw);
    if(!['bounds','pairs'].includes(body.kind)||!Array.isArray(body.entries)||body.entries.length>2000)return json({error:'Invalid alignment cache'},400);
    const valid=v=>body.kind==='bounds'?Array.isArray(v)&&v.length===4&&v.every(Number.isFinite):v&&['matched','uncertain'].includes(v.status)&&v.cacheable!==false&&(v.status!=='matched'||['dx','dy','width','height'].every(k=>Number.isFinite(v[k])));
    if(body.entries.some(e=>!Array.isArray(e)||e.length!==2||typeof e[0]!=='string'||e[0].length>2000||!valid(e[1])))return json({error:'Invalid alignment entry'},400);
    cache[body.kind]=[...new Map([...(cache[body.kind]||[]),...body.entries])].slice(-2000);
    const revision=await session.prepare("SELECT revision FROM state WHERE id='library'").first();
    if(!revision)return json({error:'Library is being prepared'},503);
    requireRole(await teamAccess(request,env));
    await commit(env,revision.revision,{uploads:[],writes:new Map([['settings/alignment-cache',cache]])});
   }
   return json(cache);
  }
  const revision=await session.prepare("SELECT revision FROM state WHERE id='library'").first();
  if(!revision)return json({error:'Library is being prepared'},503);
  if(method==='POST')requireRole(await teamAccess(request,env),apiRole(path,method));
  const areas=path.includes('/history')?['assets','notes','settings','history']:path==='/api/settings'&&method==='GET'?['settings']:path==='/api/notes'&&method==='GET'?['notes']:['assets','notes','settings'];
  const rows=await session.prepare('SELECT area,id,value FROM records WHERE area IN ('+areas.map(()=>'?').join(',')+')').bind(...areas).all();
  const records=new Map(rows.results.map(r=>[recordKey(r.area,r.id),JSON.parse(r.value)]));
  const rules=business(records),q=url.searchParams,b=method==='POST'?await request.json():{};let result,m;
  if(method==='POST'&&!path.startsWith('/api/agent/'))b.author=access.name||access.email;
  if(path.startsWith('/api/review/')&&method==='POST'){
   const action=path.slice('/api/review/'.length),user=request.headers.get('oai-authenticated-user-id');
   if(action!=='read'&&!user)return json({error:'Sign in to save notes or approve images.'},401);
   let author=request.headers.get('oai-authenticated-user-full-name')||request.headers.get('oai-authenticated-user-email')||'Reviewer';try{author=decodeURIComponent(author);}catch{}
   if(action==='read'){
    if(b.asset_id)result=rules.reviewRead(b.asset_id);
    else result={assets:rules.catalog().filter(a=>a.asset_type===(b.mode||'pose')).map(a=>({id:a.id,name:a.name,type:a.asset_type,parent_asset_id:a.parent_asset_id,thumbnail:a.thumbnail,frames:a.frames,frame_status:a.frame_status})),mode:b.mode||'pose'};
   }else if(action==='note'){
    const old=rules.notes().find(n=>n.asset_id===b.asset_id&&n.review_client_id===b.client_id);
    if(old)result=old;else{const version=rules.asset(b.asset_id).versions[b.version],keys=[b.frame,...(version?.options?.[b.frame]||[]).map(o=>o.key)],image=b.image_id?keys.map(k=>version?.images?.[k]).find(im=>im?.fileId===b.image_id):version?.images?.[b.frame];if(b.image_id&&!image)return json({error:'Image option is unavailable. Reload before saving the note.'},409);result=rules.createNote({...b,author,submit:false});result.review_client_id=b.client_id;result.image_id=image?.fileId||null;rules.writes.set('notes/'+result.id,result);}
   }else if(action==='queue-generation')result=rules.queueReviewGeneration(b.asset_id,{...b,author});
   else if(action==='select')result=rules.reviewSelect(b.asset_id,{...b,author});
   else if(action==='unapprove')result=rules.reviewUnapprove(b.asset_id,{...b,author});
   else if(action==='pose-prompts')result=rules.readPosePrompts(b.asset_id);
   else if(action==='group-options')result=rules.groupReviewOptions(b.asset_id,{...b,author});
   else if(action==='consolidate-versions')result=rules.consolidateVersions(b.asset_id,{...b,author});
   else if(action==='save-pose-prompt')result=rules.savePosePrompt(b.asset_id,{...b,author});
   else if(action==='edit')result=rules.noteAction(b.note_id,'edit',{revision:b.revision,body:b.body,pin:b.pin,author});
   else if(action==='approve')result=rules.reviewApprove(b.asset_id,{...b,author});
   else if(action==='generation'){
    const note=rules.notes().find(n=>n.id===b.request_id);
    if(note?.review_request)result={request_id:note.id,...note.review_request};
    else if(note?.job?.context?.model_request){
     const plan=note.job.context.model_request;
     const execution='This is a claimed-note workflow, not a prepare_art_generation request. Check the available image-generation tool before claiming work. Use claim_note for this note_id if not already claimed, then record_prompt with the returned job_id, current revision and private claim_token before generating. Submit model_request.prompt verbatim and attach every supplied reference image in order using the generator supported reference mechanism. These MCP results contain actual image attachments, not just URLs. Generate one standalone PNG for this option. Return the generated file with return_note_file; ChatGPT supplies the file download reference. If the runtime instead exposes actual PNG bytes, use return_note_result. Do not transcribe or invent base64, file IDs or URLs. Do not call record_art_generation or return_art_candidates for this note. If generation or attachment transfer is unavailable or fails, report the exact missing capability or tool error and release any claim with update_note_job status blocked. Never approve or change artwork selection automatically.';
     result={request_id:note.id,note_id:note.id,job_id:note.job.job_id,asset_id:note.asset_id,frame:note.frame,version:note.option_group?.version||null,option:note.option_group?.option||null,workflow:'note',model_request:plan,prompt:plan.prompt,references:plan.references,export:plan.export,execution};
    }else return json({error:'Generation request missing. Use the exact note_id of a queued option or the request_id returned by prepare_art_generation.'},404);
   }
   else if(action==='generate')result=rules.reviewGenerate(b.asset_id,{...b,author});
   else if(action==='trace')result=rules.reviewTrace(b.request_id,{...b,author});
   else if(action==='candidates')result=rules.reviewCandidates(b.request_id,{...b,author});
   else return json({error:'Unknown review action'},404);
   await commit(env,revision.revision,rules);return json(result);
  }
  if(method==='GET'){
   if(path==='/api/agent/queue')result={schema_version:'workout.queue.v1',jobs:rules.agentQueue(Math.max(1,Math.min(20,Number(q.get('limit'))||10)))};
   else if(path==='/api/assets')result={assets:rules.catalog()};
   else if(path==='/api/settings')result=rules.settings();
   else if((m=path.match(/^\/api\/assets\/([^/]+)\/versions\/([^/]+)\/margins$/))){
    const asset=records.get(recordKey('assets',decodeURIComponent(m[1]))),frame=q.get('frame'),image=asset?.versions?.[decodeURIComponent(m[2])]?.images?.[frame];
    if(!image)return json({error:'Image not found'},404);
    const object=await env.BUCKET.get('media/'+image.fileId);
    if(!object)return json({error:'Image not found'},404);
    result={...measureMargins(Buffer.from(await object.arrayBuffer()),rules.settings().safety_margin),settings_revision:rules.settings().revision,version:decodeURIComponent(m[2]),frame};
   }
   else if(path==='/api/notes')result={notes:rules.notes().map(n=>{const {claim_token,job,prompt_runs,...note}=n;return {...note,has_prompt_trace:!!job||!!prompt_runs?.length||n.updates?.some(u=>['result','progress'].includes(u.kind))};}).filter(n=>(!q.get('asset_id')||n.asset_id===q.get('asset_id'))&&(!q.get('status')||n.status===q.get('status'))).sort((a,b)=>b.created_at.localeCompare(a.created_at))};
   else if((m=path.match(/^\/api\/notes\/([^/]+)\/prompts$/)))result=rules.prompts(m[1]);
   else if(path==='/api/history')result={events:rules.history(q.get('scope'),q.get('asset_id'))};
   else if((m=path.match(/^\/api\/assets\/([^/]+)\/versions$/)))result=rules.versions(m[1]);
  }else{
   if((m=path.match(/^\/api\/agent\/notes\/([^/]+)\/(claim|heartbeat|trace|result)$/))){if(b.note_id!==m[1]||!validAgentRequest(m[2],b))return json({error:'Agent request does not match the contract'},400);if(m[2]==='result')result=rules.agentResult(m[1],b);else if(m[2]==='trace')result=rules.noteAction(m[1],'trace',b);else if(m[2]==='heartbeat')result=rules.noteAction(m[1],'update',{...b,status:b.status||'in_progress',body:b.body});else {result=rules.noteAction(m[1],'claim',{...b,job_schema:'workout.job.v1'});result={schema_version:'workout.claim.v1',note_id:result.id,revision:result.revision,claim_token:result.claim_token,lease_until:result.lease_until,job:result.job};}}
   else if(path==='/api/notes')result=rules.createNote(b);
   else if(path==='/api/settings')result=rules.saveSettings(b);
   else if((m=path.match(/^\/api\/assets\/([^/]+)\/consolidate-versions$/)))result=rules.consolidateVersions(m[1],b);
   else if((m=path.match(/^\/api\/assets\/([^/]+)\/reset-test-candidates$/)))result=rules.resetTestCandidates(m[1],b);
   else if((m=path.match(/^\/api\/assets\/([^/]+)\/retire-candidate$/)))result=rules.retireCandidate(m[1],b);
   else if(path==='/api/settings/artwork')result=rules.artwork(b);
   else if((m=path.match(/^\/api\/assets\/([^/]+)\/properties$/)))result=rules.properties(m[1],b);
   else if((m=path.match(/^\/api\/assets\/([^/]+)\/versions$/)))result=rules.createVersion(m[1],b);
   else if((m=path.match(/^\/api\/assets\/([^/]+)\/restore$/)))result=rules.restoreVersion(m[1],b);
   else if((m=path.match(/^\/api\/notes\/([^/]+)\/(claim|update|queue|unqueue|edit|drawing|reply|remove|result|approve|unapprove|request_changes|clear_resolved_blockers)$/))){result=rules.noteAction(m[1],m[2],b);if(m[2]==='claim'){const settings=rules.settings(),asset=rules.catalog().find(a=>a.id===result.asset_id),properties=asset?.properties?.[result.frame]||{};result={...result,generation_context:{mode:result.kind==='generation'&&!result.updates.some(u=>u.kind==='revision')?result.generation_mode:'edit',source_version:result.version,paired_image:asset?.frames?.find(f=>f.name!==result.frame)||null,system_prompt:settings.system_prompt,deliverables:{main:settings.main,thumbnail:settings.thumbnail,safety_margin:settings.safety_margin},exercise_description:asset?.exercise_description||'',action_description:properties.action_description||'',references:settings.reference_assets.filter(r=>(properties.recipe||[]).includes(r.id)).map(r=>{const arts=r.category==='chloe'?settings.artworks:settings.keyart_collections?.[r.category]||[];const artwork=r.kind==='Character'?arts.filter(Boolean):arts.filter(a=>a?.reference_id===r.id);const source=settings.reference_assets.find(x=>x.id===r.reference_source),sourceArts=source?(settings.keyart_collections?.[source.category]||[]).filter(a=>a?.reference_id===source.id):[];return {...r,artwork,reference_fallback:artwork.length?[]:sourceArts.map(a=>({...a,scope:'Use only the animal graphic on the shirt as identity reference; adapt its pose to the frame action.'}))};})}};}}
   else if((m=path.match(/^\/api\/history\/([^/]+)\/restore$/)))result=rules.restoreChange(m[1],b);
  }
  if(result===undefined)return json({error:'Not found'},404);
  await commit(env,revision.revision,rules);
  return json(result);
 }catch(e){console.error('Dashboard request failed',path,e.message);return json({error:e.httpStatus?e.message:'Could not save this change. Try again.'},e.httpStatus||500);}
}
