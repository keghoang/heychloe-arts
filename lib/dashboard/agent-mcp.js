import {reviewTools,reviewResource,reviewUri,callReview,equipmentUri,equipmentResource} from './review-mcp.js';
import {readGeneratedPng} from './generated-file.js';
import {teamAccess,requireRole,apiRole} from './team-access.js';
// The queue lives on note records. This adapter exposes only worker actions.
const string={type:'string',minLength:1};
const object=properties=>({type:'object',properties,required:Object.keys(properties),additionalProperties:false});
const identity={note_id:string,revision:{type:'integer',minimum:1},agent:string};
const tools=[
 {name:'list_queued_notes',description:'List runnable artwork jobs, oldest first. Correction notes coordinate A/B dependencies. Independent generation options freeze their selected A input and do not autoqueue B. Never process draft notes.',inputSchema:object({})},
 {name:'claim_note',description:'Atomically claim a frame batch for 15 minutes. The immutable workout.job.v1 includes all batched request.notes and the exact Image A dependency for B. Generate one result for the entire batch using context.model_request exactly. Preserve claim_token privately.',inputSchema:object(identity)},
 {name:'update_note_job',description:'Renew a claim or report a blocker in the same note. Use the latest revision returned by each call.',inputSchema:object({...identity,claim_token:string,status:{enum:['in_progress','blocked']},body:{type:'string'}})},
 {name:'record_prompt',description:'Before the single first-pass image generation, record the exact prompt and actual attachment manifest. Immutable per attempt id.',inputSchema:object({...identity,claim_token:string,job_id:string,attempt:object({id:string,prompt:string,references:{type:'array',items:object({name:string,role:string,url:{type:['string','null']}})}})})},
 {name:'return_note_result',description:'Return one PNG and predefined review flags; no freeform result message to the claimed note as For Review. This never approves or changes the version in use.',inputSchema:object({schema_version:{const:'workout.result.v2'},job_id:string,...identity,claim_token:string,source:object({asset_id:string,frame:{enum:['1.png','2.png']},version:{type:['string','null']}}),review_flags:{type:'array',items:{enum:['animal_pose','equipment_alignment','pair_alignment','character_match','exercise_pose']}},image:object({mime_type:{const:'image/png'},data:string})})}
];
const resultTool=tools.find(t=>t.name==='return_note_result');
const {image,...fileResultProperties}=resultTool.inputSchema.properties;
tools.push({name:'return_note_file',description:'Preferred for ChatGPT-native generated images: attach the generated PNG file directly. The host supplies the file download reference; do not transcribe image bytes, invent a URL, or require a shell. Uses the same claimed job, recorded prompt and existing option version as return_note_result. Never selects or approves.',inputSchema:object({...fileResultProperties,image_file:{type:'object',properties:{download_url:string,file_id:string,mime_type:{type:'string'},file_name:{type:'string'}},required:['download_url','file_id'],additionalProperties:false}}),_meta:{'openai/fileParams':['image_file']},annotations:{readOnlyHint:false,destructiveHint:false,openWorldHint:false}});
function validate(value,s){
 if(value===null)return s.type==='null'||Array.isArray(s.type)&&s.type.includes('null');
 if(s.const!==undefined&&value!==s.const)return false;
 if(s.enum&&!s.enum.includes(value))return false;
 if(s.type){const kinds=Array.isArray(s.type)?s.type:[s.type];if(!kinds.some(t=>t==='null'?value===null:t==='array'?Array.isArray(value):t==='integer'?Number.isInteger(value):t==='object'?value!==null&&typeof value==='object'&&!Array.isArray(value):typeof value===t))return false;}
 if(s.minimum!==undefined&&value<s.minimum||s.maximum!==undefined&&value>s.maximum||s.exclusiveMinimum!==undefined&&value<=s.exclusiveMinimum||s.minLength&&value.length<s.minLength||s.minItems&&value.length<s.minItems||s.maxItems&&value.length>s.maxItems)return false;
 if(s.type==='array'&&(!Array.isArray(value)||!value.every(v=>validate(v,s.items))))return false;
 if(s.properties){if(s.required.some(k=>!(k in value))||Object.keys(value).some(k=>!s.properties[k]))return false;return Object.entries(value).every(([k,v])=>validate(v,s.properties[k]));}return true;
}
export function validAgentRequest(action,args){const name={claim:'claim_note',heartbeat:'update_note_job',trace:'record_prompt',result:'return_note_result'}[action];const tool=tools.find(t=>t.name===name);return !!tool&&validate(args,tool.inputSchema);}
export async function agentMcp(request,env,dashboard){
 if(request.method!=='POST')return new Response('POST required',{status:405});
 if(!request.headers.get('Content-Type')?.includes('application/json'))return new Response('JSON required',{status:415});
 let message;try{message=await request.json();}catch{return Response.json({error:'Invalid JSON'},{status:400});}
 const cacheable=new Set(['server/discover','tools/list','resources/list','resources/templates/list','resources/read','prompts/list']);
 const reply=result=>Response.json({jsonrpc:'2.0',id:message.id??null,result:{resultType:'complete',...(cacheable.has(message.method)?{ttlMs:0,cacheScope:'private'}:{}),...result}});
 const fail=(code,messageText)=>Response.json({jsonrpc:'2.0',id:message.id??null,error:{code,message:messageText}});
 if(message.method==='server/discover')return reply({supportedVersions:['2026-07-28'],capabilities:{tools:{},resources:{}}});
 if(message.method==='tools/list')return reply({tools:[...tools,...reviewTools]});
 if(message.method==='initialize')return reply({protocolVersion:'2025-06-18',capabilities:{tools:{},resources:{}},serverInfo:{name:'hey-chloe-art-review',version:'1.0.0'}});
 if(message.method==='notifications/initialized')return new Response(null,{status:202});
 if(message.method==='resources/list')return reply({resources:[{uri:equipmentUri,name:'Equipment references',mimeType:'text/html;profile=mcp-app'},{uri:reviewUri,name:'Hey Chloe review',mimeType:'text/html;profile=mcp-app'}]});
 if(message.method==='resources/read'&&message.params?.uri===equipmentUri)return reply({contents:[equipmentResource(new URL(request.url).origin)]});
 if(message.method==='resources/read'&&[reviewUri,'ui://hey-chloe/focus-review-v13.html','ui://hey-chloe/focus-review-v12.html','ui://hey-chloe/focus-review-v11.html','ui://hey-chloe/focus-review-v10.html','ui://hey-chloe/focus-review-v9.html','ui://hey-chloe/focus-review-v1.html','ui://hey-chloe/focus-review-v2.html','ui://hey-chloe/focus-review-v3.html','ui://hey-chloe/focus-review-v4.html','ui://hey-chloe/focus-review-v5.html','ui://hey-chloe/focus-review-v6.html','ui://hey-chloe/focus-review-v8.html','ui://hey-chloe/focus-review-v7.html'].includes(message.params?.uri))return reply({contents:[{...reviewResource(new URL(request.url).origin),uri:message.params.uri}]});
 if(message.method!=='tools/call')return fail(-32601,'Method not found');
 if(!request.headers.get('oai-authenticated-user-id'))return new Response('Authenticated Site caller required',{status:401});
 const tool=[...tools,...reviewTools].find(t=>t.name===message.params?.name);let args=message.params?.arguments||{};
 if(!tool||!validate(args,tool.inputSchema))return fail(-32602,'Arguments do not match the tool schema');
 try{
  const readOnly=tool.annotations?.readOnlyHint===true;
  const reviewAction={add_art_note:'note',edit_art_note:'edit',approve_art_frames:'approve',unapprove_art_frame:'unapprove',read_art_team:'team-read',set_art_team_member:'team-write'}[tool.name];
  const role=tool.name==='read_art_team'||tool.name==='set_art_team_member'?'admin':readOnly||['review_equipment_reference','save_equipment_note'].includes(tool.name)?'reviewer':reviewAction?apiRole('/api/review/'+reviewAction,'POST'):'editor';
  requireRole(await teamAccess(request,env),role);
 }catch(error){return reply({content:[{type:'text',text:error.message}],isError:true});}
 if(reviewTools.includes(tool))return reply(await callReview(tool.name,args,request,env,dashboard));
 if(tool.name==='return_note_file'){
  try{const {image_file,...rest}=args;args={...rest,image:await readGeneratedPng(image_file)};}
  catch(e){return reply({content:[{type:'text',text:e.message}],isError:true});}
 }
 const action={claim_note:'claim',update_note_job:'heartbeat',record_prompt:'trace',return_note_result:'result',return_note_file:'result'}[tool.name];
 const path=action?'/api/agent/notes/'+encodeURIComponent(args.note_id)+'/'+action:'/api/agent/queue';
 const headers=new Headers(request.headers);headers.set('Content-Type','application/json');headers.delete('content-length');headers.delete('origin');
 const response=await dashboard(new Request(new URL(path,request.url),{method:action?'POST':'GET',headers,...(action?{body:JSON.stringify(args)}:{})}),env);
 return reply({content:[{type:'text',text:JSON.stringify(await response.json())}],isError:!response.ok});
}
