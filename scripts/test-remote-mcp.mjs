import assert from 'node:assert/strict';
import {generateKeyPair, SignJWT} from 'jose';
import {remoteMcp, verifyRemoteIdentity} from '../lib/dashboard/remote-mcp.js';
const {publicKey, privateKey} = await generateKeyPair('RS256');
const config = {issuer:'https://login.example/',resource:'https://art.example/remote-mcp',audience:'https://art.example/remote-mcp',jwks:'https://login.example/jwks'};
const env = {MCP_OAUTH_ISSUER:config.issuer,MCP_RESOURCE_URL:config.resource,MCP_OAUTH_JWKS_URL:config.jwks};
async function token(changes = {}) {
  return new SignJWT({sub:'user-1',email:'editor@example.com',email_verified:true,scope:'art:access',iss:config.issuer,aud:config.audience,iat:Math.floor(Date.now()/1000),exp:Math.floor(Date.now()/1000)+300,...changes}).setProtectedHeader({alg:'RS256'}).sign(privateKey);
}
const verify = (value,c) => verifyRemoteIdentity(value,c,publicKey);
assert.equal((await verify(await token(),config)).email,'editor@example.com');
assert.equal((await verify(await token({email:undefined,email_verified:undefined,'https://heychloe.app/email':'auth0@example.com','https://heychloe.app/email_verified':true}),config)).email,'auth0@example.com');
for (const changes of [{aud:'other'},{iss:'https://other.example'},{exp:1},{email_verified:false},{scope:'openid'},{sub:''}]) {
  await assert.rejects(verify(await token(changes),config));
}
const request = (auth) => new Request(config.resource,{method:'POST',headers:{'Content-Type':'application/json','oai-authenticated-user-id':'spoof','oai-authenticated-user-email':'admin@example.com',...(auth?{Authorization:'Bearer '+auth}:{})},body:JSON.stringify({method:'tools/list'})});
let calls=0;
const dispatch = async req => {
  calls++;
  assert.equal(new URL(req.url).pathname,'/mcp');
  assert.equal(req.headers.get('oai-authenticated-user-email'),'editor@example.com');
  assert.equal(req.headers.get('authorization'),null);
  return Response.json({ok:true});
};
assert.equal((await remoteMcp(request(),env,dispatch,verify)).status,401);
assert.equal((await remoteMcp(request('invalid'),env,dispatch,verify)).status,401);
assert.equal(calls,0);
assert.equal((await remoteMcp(request(await token()),env,dispatch,verify)).status,200);
assert.equal(calls,1);
const challenge = await remoteMcp(request(),env,dispatch,verify);
assert.match(challenge.headers.get('www-authenticate'),/resource_metadata=/);
const metadata = await remoteMcp(new Request('https://art.example/remote-mcp/resource-metadata'),env,dispatch,verify);
assert.equal((await metadata.json()).authorization_servers[0],config.issuer);
assert.equal((await remoteMcp(request(),{},dispatch,verify)).status,503);
console.log('Remote MCP: signed tokens, issuer/audience/expiry/scope/email, identity spoofing and metadata passed.');
