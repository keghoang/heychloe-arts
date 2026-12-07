import assert from 'node:assert/strict';
import {accessCodeAdmin,accessCodeMcp,verifyAccessCode} from '../lib/dashboard/access-codes.js';
const rows=new Map();
const DB={withSession(){return this;},prepare(sql){return {args:[],bind(...args){this.args=args;return this;},async first(){const value=rows.get(this.args.join('/'));return value?{value}:null;},async all(){return {results:[...rows].filter(([k])=>k.startsWith(this.args[0]+'/')).map(([k,value])=>({id:k.split('/')[1],value}))};},async run(){if(sql.startsWith('INSERT')){const [a,id,v]=this.args;rows.set(a+'/'+id,v);}else{const [v,a,id]=this.args;rows.set(a+'/'+id,v);}return {success:true};}};}};
const env={DB,TEAM_BOOTSTRAP_ADMINS:'admin@example.com'};
rows.set('settings/team-access',JSON.stringify({schema:1,revision:1,members:[{email:'admin@example.com',role:'admin'},{email:'member@example.com',role:'reviewer'}]}));
function request(body,email='admin@example.com',origin='https://art.example'){return new Request('https://art.example/api/access-codes',{method:body?'POST':'GET',headers:{'Content-Type':'application/json',...(origin?{Origin:origin}:{}),...(email?{'oai-authenticated-user-id':'test','oai-authenticated-user-email':email}:{})},...(body?{body:JSON.stringify(body)}:{})});}
assert.equal((await accessCodeAdmin(request(null,null),env)).status,401);
assert.equal((await accessCodeAdmin(request(null,'member@example.com'),env)).status,403);
assert.equal((await accessCodeAdmin(request({action:'create',email:'member@example.com'},'admin@example.com','https://evil.example'),env)).status,403);
assert.equal((await accessCodeAdmin(request({action:'create',email:'outsider@example.com'}),env)).status,400);
const response=await accessCodeAdmin(request({action:'create',email:'member@example.com'}),env);
assert.equal(response.status,201);const issued=await response.json();
assert.equal((await verifyAccessCode(issued.code,env)).email,'member@example.com');
assert(!JSON.stringify([...rows]).includes(issued.code));
assert(!(await(await accessCodeAdmin(request(),env)).text()).includes(issued.code));
let calls=0;
const dispatch=async r=>{calls++;assert.equal(r.headers.get('oai-authenticated-user-email'),'member@example.com');assert.equal(r.headers.get('authorization'),null);return Response.json({ok:true});};
function mcp(code){return new Request('https://art.example/connect-mcp',{method:'POST',headers:{Authorization:'Bearer '+code,'oai-authenticated-user-email':'admin@example.com','Content-Type':'application/json'},body:'{}'});}
assert.equal((await accessCodeMcp(mcp('wrong'),env,dispatch)).status,401);assert.equal(calls,0);
assert.equal((await accessCodeMcp(mcp(issued.code),env,dispatch)).status,200);assert.equal(calls,1);
assert.equal((await accessCodeAdmin(request({action:'revoke',id:issued.id}),env)).status,200);
assert.equal((await accessCodeMcp(mcp(issued.code),env,dispatch)).status,401);
const expired=await(await accessCodeAdmin(request({action:'create',email:'member@example.com'}),env)).json();
const key=[...rows.keys()].find(k=>k.startsWith('mcp-keys/')&&JSON.parse(rows.get(k)).id===expired.id);const value=JSON.parse(rows.get(key));value.expires_at='2000-01-01';rows.set(key,JSON.stringify(value));
await assert.rejects(verifyAccessCode(expired.code,env));
console.log('Access codes passed: Admin-only issuance, member validation, origin check, hash-only storage, hidden listing, header spoofing rejection, expiry and revocation.');
