import {createHash, randomBytes, randomUUID} from 'node:crypto';
import {teamAccess, requireRole} from './team-access.js';

const digest = value => createHash('sha256').update(value).digest('hex');
const session = env => env.DB.withSession ? env.DB.withSession('first-primary') : env.DB;
const json = (data,status=200) => Response.json(data,{status,headers:{'Cache-Control':'no-store'}});
export async function verifyAccessCode(code,env) {
  if (!/^hc_[A-Za-z0-9_-]{43}$/.test(code)) throw Error('Invalid access code');
  const row = await session(env).prepare('SELECT value FROM records WHERE area=? AND id=?').bind('mcp-keys',digest(code)).first();
  const key = row && JSON.parse(row.value);
  if (!key || key.revoked_at || Date.parse(key.expires_at) <= Date.now()) throw Error('Access code expired or revoked');
  return {id:'access-code:'+key.id,email:key.email};
}
export async function accessCodeMcp(request,env,dashboard) {
  if (new URL(request.url).pathname !== '/connect-mcp') return null;
  if (request.method !== 'POST') return new Response(null,{status:405});
  const code = request.headers.get('authorization')?.match(/^Bearer ([^\s]+)$/i)?.[1];
  let identity;
  try { identity = await verifyAccessCode(code || '',env); }
  catch { return new Response('Valid access code required',{status:401,headers:{'WWW-Authenticate':'Bearer realm="Hey Chloe Arts"','Cache-Control':'no-store'}}); }
  const headers = new Headers(request.headers);
  for (const name of [...headers.keys()]) if (name.startsWith('oai-authenticated-')) headers.delete(name);
  headers.delete('authorization');
  headers.set('oai-authenticated-user-id',identity.id);
  headers.set('oai-authenticated-user-email',identity.email);
  const url = new URL(request.url);url.pathname='/mcp';
  // The existing dispatcher rechecks current team membership for every call.
  return dashboard(new Request(url,{method:'POST',headers,body:request.body,duplex:'half'}),env);
}
export async function accessCodeAdmin(request,env) {
  if (new URL(request.url).pathname !== '/api/access-codes') return null;
  try {
    const access = await teamAccess(request,env);requireRole(access,'admin');
    const db=session(env);
    if(request.method==='GET') {
      const rows=await db.prepare('SELECT id,value FROM records WHERE area=?').bind('mcp-keys').all();
      return json({codes:rows.results.map(row=>{const k=JSON.parse(row.value);return {id:k.id,email:k.email,created_at:k.created_at,expires_at:k.expires_at,revoked_at:k.revoked_at||null};})});
    }
    if(request.method!=='POST')return json({error:'Method not allowed'},405);
    if(request.headers.get('origin')!==new URL(request.url).origin)return json({error:'Same-origin browser request required'},403);
    if(!request.headers.get('content-type')?.includes('application/json'))return json({error:'JSON required'},415);
    const body=await request.json();
    if(body.action==='create') {
      const email=String(body.email||'').trim().toLowerCase();
      if(!access.team.members.some(m=>m.email===email))return json({error:'Add this teammate to Team first.'},400);
      const code='hc_'+randomBytes(32).toString('base64url');
      const key={id:randomUUID(),email,created_by:access.email,created_at:new Date().toISOString(),expires_at:new Date(Date.now()+90*86400000).toISOString()};
      await db.prepare('INSERT INTO records(area,id,value) VALUES(?,?,?)').bind('mcp-keys',digest(code),JSON.stringify(key)).run();
      return json({code,...key},201);
    }
    if(body.action==='revoke' && typeof body.id==='string') {
      const rows=await db.prepare('SELECT id,value FROM records WHERE area=?').bind('mcp-keys').all();
      const row=rows.results.find(row=>JSON.parse(row.value).id===body.id);
      if(!row)return json({error:'Code not found'},404);
      const key={...JSON.parse(row.value),revoked_at:new Date().toISOString()};
      await db.prepare('UPDATE records SET value=? WHERE area=? AND id=?').bind(JSON.stringify(key),'mcp-keys',row.id).run();
      return json({revoked:true});
    }
    return json({error:'Invalid action'},400);
  }catch(error){return json({error:error.httpStatus?error.message:'Could not manage access codes'},error.httpStatus||500);}
}
