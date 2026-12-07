import fs from 'node:fs/promises';import assert from 'node:assert/strict';import http from 'node:http';
const data=s=>'data:text/javascript;base64,'+Buffer.from(s).toString('base64');
const business=(await fs.readFile(new URL('../lib/dashboard/business.js',import.meta.url),'utf8')).replace("import catalog from './catalog.json';",'const catalog=[];');
let source=await fs.readFile(new URL('../lib/dashboard/server.js',import.meta.url),'utf8');source=source.replace("'./business.js'",JSON.stringify(data(business))).replace("import html from './interface.js';","const html='test';");for(const name of ['agent-mcp','margin-check','review-ui','team-access','team-page','equipment'])source=source.replace("'./"+name+".js'",JSON.stringify(new URL('../lib/dashboard/'+name+'.js',import.meta.url).href));
const {dashboard}=await import(data(source));
const png='iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAQAAAC1HAwCAAAAC0lEQVR42mP8/x8AAwMCAO+aX1cAAAAASUVORK5CYII=';
const a={id:'ab-wheel-rollout',name:'Ab Wheel Rollout',files:['1.png','2.png'],current_version:'v001',versions:{v001:{version:'v001',files:{'1.png':'a','2.png':'b'},images:{'1.png':{fileId:'a'},'2.png':{fileId:'b'}}}},frame_properties:{'1.png':{action_description:'Kneeling start'},'2.png':{action_description:'Extend torso, knees planted'}}};
const rows=new Map([['assets/'+a.id,a]]);let revision=0;
const DB={withSession(){return this},prepare(sql){return {sql,args:[],bind(...args){this.args=args;return this},async first(){if(sql.includes('SELECT revision'))return {revision};const v=rows.get(this.args.join('/'));return v?{value:JSON.stringify(v)}:null;},async all(){return {results:[...rows].filter(([k,v])=>v&&this.args.includes(k.split('/')[0])).map(([k,v])=>({area:k.split('/')[0],id:k.slice(k.indexOf('/')+1),value:JSON.stringify(v)}))};}};},async batch(ss){for(const s of ss){if(s.sql.startsWith('UPDATE state')){assert.equal(s.args[0],revision);revision++;}if(s.sql.startsWith('INSERT INTO records'))rows.set(s.args[0]+'/'+s.args[1],JSON.parse(s.args[2]));}}};
const media=new Map([['media/a',Buffer.from(png,'base64')],['media/b',Buffer.from(png,'base64')]]),BUCKET={async put(id,bytes){media.set(id,bytes)},async delete(id){media.delete(id)},async get(id){const b=media.get(id);return b?{body:b,arrayBuffer:async()=>b,httpEtag:'"test"',writeHttpMetadata(h){h.set('Content-Type','image/png')}}:null;}};
const env={DB,BUCKET,TEAM_BOOTSTRAP_ADMINS:'qa@example.com'};
async function request(path,body,auth=true){const res=await dashboard(new Request('http://127.0.0.1:8981'+path,{method:body?'POST':'GET',headers:{'Content-Type':'application/json',...(auth?{'oai-authenticated-user-email':'qa@example.com','oai-authenticated-user-id':'test-reviewer','oai-authenticated-user-full-name':'QA Reviewer'}:{})},...(body?{body:JSON.stringify(body)}:{})}),env);return {status:res.status,body:await res.json()};}
const id='pose--ab-wheel-rollout';const read=async()=> (await request('/api/review/read',{asset_id:id})).body;
const beforeStale=rows.size;
const stale=await request('/api/review/generate',{asset_id:id,frame:'1.png',version:'v001',body:'Generate two alternatives addressing the saved notes.',client_id:'old-card'});
assert.equal(stale.status,409);assert.match(stale.body.error,/outdated/);assert.equal(rows.size,beforeStale);
assert.equal((await request('/api/review/note',{},false)).status,401);
let d=await read();assert.equal(d.frames.length,2);assert.equal(d.asset.type,'pose');
const n=(await request('/api/review/note',{asset_id:id,frame:'1.png',version:'v001',body:'Fix hand',pin:{x:.2,y:.3},client_id:'note1'})).body;assert.equal(n.author,'QA Reviewer');assert.equal(n.status,'note');
assert.equal((await request('/api/review/note',{asset_id:id,frame:'1.png',version:'v001',body:'Fix hand',pin:null,client_id:'note1'})).body.id,n.id);
const edited=(await request('/api/review/edit',{note_id:n.id,revision:n.revision,body:n.body,pin:{x:.2,y:.3,width:.2,height:.2}})).body;assert.equal(edited.pin.width,.2);assert.equal((await request('/api/review/edit',{note_id:n.id,revision:n.revision,body:n.body,pin:null})).status,409);
d=await read();const plan=(await request('/api/review/generate',{asset_id:id,frame:'1.png',version:'v001',expected:d.expected,body:'Repair',client_id:'gen1'})).body;assert(plan.prompt.includes('Fix hand'));assert.equal(plan.candidate_count,1);assert.equal((await request('/api/agent/queue')).body.jobs.length,0);
assert.equal((await request('/api/review/generate',{asset_id:id,frame:'1.png',version:'v001',expected:d.expected,body:'Repair',client_id:'gen1'})).body.request_id,plan.request_id);
assert.equal((await request('/api/review/generation',{request_id:plan.request_id},false)).status,401);
assert.deepEqual((await request('/api/review/generation',{request_id:plan.request_id})).body.references,plan.references);
assert.equal((await request('/api/review/generation',{request_id:'missing'})).status,404);
assert.equal((await request('/api/review/candidates',{request_id:plan.request_id,images:[png]})).status,409);
assert.equal((await request('/api/review/trace',{request_id:plan.request_id,candidate:1,model:'test',prompt:plan.prompt+' shortened',references:plan.references})).status,409);
const attempt_ids=[];for(const candidate of [1]){const t=await request('/api/review/trace',{request_id:plan.request_id,candidate,model:'test',prompt:plan.prompt,references:plan.references});assert.equal(t.status,200);attempt_ids.push(t.body.id);}
assert.equal((await request('/api/review/candidates',{request_id:plan.request_id,images:[png,png],attempt_ids})).status,400);
const candidates=await request('/api/review/candidates',{request_id:plan.request_id,images:[png],attempt_ids});assert.equal(candidates.status,200);assert.equal(candidates.body.candidates.length,1);assert.equal((await read()).frames[0].in_use,'v001');
assert.deepEqual((await request('/api/review/candidates',{request_id:plan.request_id,images:[png]})).body,candidates.body);
// A frozen legacy request can return one result without rewriting its saved prompt.
d=await read();const legacy=(await request('/api/review/generate',{asset_id:id,frame:'2.png',version:'v001',expected:d.expected,body:'Legacy one-result recovery',client_id:'legacy-recovery'})).body;
rows.get('notes/'+legacy.request_id).review_request.candidate_count=2;
const legacyTrace=await request('/api/review/trace',{request_id:legacy.request_id,candidate:1,model:'test',prompt:legacy.prompt,references:legacy.references});
const legacyResult=await request('/api/review/candidates',{request_id:legacy.request_id,images:[png],attempt_ids:[legacyTrace.body.id]});assert.equal(legacyResult.status,200);assert.equal(legacyResult.body.candidates.length,1);assert.equal((await read()).frames[1].in_use,'v001');
d=await read();const selected=candidates.body.candidates[0].version;let approved=await request('/api/review/approve',{asset_id:id,expected:d.expected,frames:[{frame:'1.png',version:selected}]});assert.equal(approved.status,200);assert.equal(approved.body.frames[0].in_use,selected);assert.equal(approved.body.frames[1].in_use,'v001');assert.equal(rows.get('assets/ab-wheel-rollout').current_version,'v001');assert.equal((await request('/api/review/approve',{asset_id:id,expected:d.expected,frames:[{frame:'1.png',version:selected}]})).status,409);
const m=await request('/mcp',{jsonrpc:'2.0',id:1,method:'tools/list'});assert(m.body.result.tools.some(t=>t.name==='open_art_review'&&t._meta.ui.resourceUri));const returnTool=m.body.result.tools.find(t=>t.name==='return_art_candidates');assert.equal(returnTool.inputSchema.properties.images.minItems,1);assert.equal(returnTool.inputSchema.properties.attempt_ids.minItems,1);const resource=await request('/mcp',{jsonrpc:'2.0',id:2,method:'resources/read',params:{uri:'ui://hey-chloe/focus-review-v1.html'}});assert.equal(resource.body.result.ttlMs,0);assert.equal(resource.body.result.cacheScope,'private');assert.equal(resource.body.result.resultType,'complete');assert.equal(m.body.result.ttlMs,0);assert.equal(m.body.result.cacheScope,'private');assert(resource.body.result.contents[0].text.includes('aria-label="Artwork type"'));
const pointMcp=await request('/mcp',{jsonrpc:'2.0',id:3,method:'tools/call',params:{name:'add_art_note',arguments:{asset_id:id,frame:'2.png',version:'v001',body:'Frame note',pin:null,client_id:'mcp1'}}});assert.equal(pointMcp.body.result.isError,false);
console.log('Review card checks passed: auth, real records, idempotency, point/box edits, revision conflicts, one result, unchanged in-use until selection, character isolation, resources and MCP tools.');
// Four-option jobs must use the same reference loader as legacy prepared requests.
d=await read();const round=(await request('/api/review/queue-generation',{asset_id:id,frame:'2.png',expected:d.expected,client_id:'loader-regression'})).body;
const optionNotes=[...rows.values()].filter(n=>n.kind==='review_option'&&n.asset_id===id);
assert.equal(optionNotes.length,4);
for(const note of optionNotes){
 const loaded=await request('/api/review/generation',{request_id:note.id});
 assert.equal(loaded.status,200);assert.equal(loaded.body.workflow,'note');
 assert.equal(loaded.body.prompt,note.job.context.model_request.prompt);
 assert.deepEqual(loaded.body.references,note.job.context.model_request.references);
 assert.equal(loaded.body.version,note.option_group.version);
 assert.match(loaded.body.execution,/record_prompt/);assert.match(loaded.body.execution,/return_note_result/);
 const mcp=await request('/mcp',{jsonrpc:'2.0',id:4,method:'tools/call',params:{name:'read_art_generation_images',arguments:{request_id:note.id}}});
 assert.equal(mcp.body.result.isError,false);
 assert.equal(mcp.body.result.content.filter(c=>c.type==='image').length,loaded.body.references.length);
}
assert.equal((await read()).frames[1].in_use,round.frames[1].in_use);
console.log('Queued option loader verified through API and MCP: frozen inputs, actual attached images, no selection changes.');
const toolList=(await request('/mcp',{jsonrpc:'2.0',id:5,method:'tools/list'})).body.result.tools;
const fileTool=toolList.find(t=>t.name==='return_note_file');
assert.deepEqual(fileTool._meta['openai/fileParams'],['image_file']);
assert.deepEqual(fileTool.inputSchema.properties.image_file.required,['download_url','file_id']);
for(const key of ['download_url','file_id','mime_type','file_name'])assert(fileTool.inputSchema.properties.image_file.properties[key]);
const invoke=async(name,args)=>{const out=(await request('/mcp',{jsonrpc:'2.0',id:6,method:'tools/call',params:{name,arguments:args}})).body;assert(!out.error,JSON.stringify(out.error));assert(!out.result.isError,JSON.stringify(out.result.content));return JSON.parse(out.result.content.find(c=>c.type==='text').text);};
let claimed=await invoke('claim_note',{note_id:optionNotes[0].id,revision:optionNotes[0].revision,agent:'File QA'});
const planFile=claimed.job.context.model_request;
claimed=await invoke('record_prompt',{note_id:claimed.note_id,revision:claimed.revision,agent:'File QA',claim_token:claimed.claim_token,job_id:claimed.job.job_id,attempt:{id:'file-qa',prompt:planFile.prompt,references:planFile.references}});
const realFetch=globalThis.fetch;
try{
 globalThis.fetch=async()=>new Response(Buffer.from(png,'base64'),{headers:{'content-type':'image/png'}});
 const returned=await invoke('return_note_file',{schema_version:'workout.result.v2',note_id:claimed.id,revision:claimed.revision,agent:'File QA',claim_token:claimed.claim_token,job_id:claimed.job.job_id,source:{asset_id:id,frame:claimed.frame,version:claimed.version},review_flags:[],image_file:{file_id:'file-generated',download_url:'https://files.oaiusercontent.com/result.png',mime_type:'image/png',file_name:'result.png'}});
 assert.equal(returned.result.version,claimed.option_group.version);
 assert.equal((await read()).frames[1].in_use,round.frames[1].in_use);
}finally{globalThis.fetch=realFetch;}
console.log('Host file descriptor returns PNG into the claimed option version through MCP without selecting or approving.');
if(process.argv.includes('--serve')){
 rows.clear();rows.set('assets/ab-wheel-rollout',a);rows.set('assets/air-bike',{...structuredClone(a),id:'air-bike',name:'Air Bike'});revision=0;
 // Isolated in-memory fixtures; never forwards write requests to production.
 const dir=new URL('../public/',import.meta.url);
 http.createServer(async(req,res)=>{try{let chunks=[];for await(const c of req)chunks.push(c);const body=Buffer.concat(chunks);const url=new URL(req.url,'http://127.0.0.1:8981');if(url.pathname.startsWith('/pose-guides/')){const bytes=await fs.readFile(new URL('.'+url.pathname,dir));res.writeHead(200,{'Content-Type':'image/webp','Access-Control-Allow-Origin':'*'});res.end(bytes);return;}const r=await dashboard(new Request(url,{method:req.method,headers:{...req.headers,'oai-authenticated-user-email':'qa@example.com','oai-authenticated-user-id':'test-reviewer','oai-authenticated-user-full-name':'QA Reviewer'},...(body.length?{body}:{} )}),env);res.writeHead(r.status,Object.fromEntries(r.headers));res.end(Buffer.from(await r.arrayBuffer()));}catch(e){res.writeHead(500);res.end(e.message)}}).listen(8981,'127.0.0.1',()=>console.log('Review fixture: http://127.0.0.1:8981/review'));
}
