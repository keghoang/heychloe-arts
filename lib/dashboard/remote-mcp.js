import {createRemoteJWKSet, jwtVerify} from 'jose';

// Separate from Sites' managed /mcp route. The provider must issue verified
// email claims in access tokens; membership remains in the existing team table.
const keysets = new Map();
export function remoteMcpConfig(env) {
  const issuer = env.MCP_OAUTH_ISSUER;
  const resource = env.MCP_RESOURCE_URL;
  const jwks = env.MCP_OAUTH_JWKS_URL;
  if (!issuer || !resource || !jwks) return null;
  for (const value of [issuer, resource, jwks]) {
    const url = new URL(value);
    if (url.protocol !== 'https:' || url.username || url.password || url.hash) throw Error('MCP OAuth URLs must use HTTPS.');
  }
  return {issuer, resource, jwks, audience: env.MCP_OAUTH_AUDIENCE || resource};
}

export async function verifyRemoteIdentity(token, config, keys) {
  if (!keys) {
    if (!keysets.has(config.jwks)) keysets.set(config.jwks, createRemoteJWKSet(new URL(config.jwks)));
    keys = keysets.get(config.jwks);
  }
  const {payload} = await jwtVerify(token, keys, {
    issuer: config.issuer, audience: config.audience,
    algorithms: ['RS256', 'ES256'], requiredClaims: ['sub', 'exp', 'iat'],
  });
  const scopes = typeof payload.scope === 'string' ? payload.scope.split(' ') : [];
  if (!scopes.includes('art:access')) throw Error('Missing art:access scope.');
  const email = payload['https://heychloe.app/email'] ?? payload.email;
  const emailVerified = payload['https://heychloe.app/email_verified'] ?? payload.email_verified;
  if (typeof payload.sub !== 'string' || !payload.sub.trim() || emailVerified !== true ||
      typeof email !== 'string' || !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email)) {
    throw Error('A verified email identity is required.');
  }
  return {id: config.issuer + '|' + payload.sub, email: email.toLowerCase(), name: payload.name};
}

export async function remoteMcp(request, env, dashboard, verify = verifyRemoteIdentity) {
  const url = new URL(request.url);
  const metadataPath = '/remote-mcp/resource-metadata';
  if (url.pathname !== '/remote-mcp' && url.pathname !== metadataPath) return null;
  let config;
  try { config = remoteMcpConfig(env); } catch { return new Response('Invalid MCP OAuth configuration', {status:503}); }
  if (!config) return new Response('Remote MCP login is not configured', {status:503});
  const metadata = new URL(metadataPath, config.resource).href;
  if (url.pathname === metadataPath) {
    if (request.method !== 'GET') return new Response(null, {status:405});
    return Response.json({resource:config.resource, authorization_servers:[config.issuer], scopes_supported:['art:access'], bearer_methods_supported:['header']});
  }
  const unauthorized = () => new Response('Sign in to connect Hey Chloe Arts', {status:401, headers:{'WWW-Authenticate':`Bearer resource_metadata="${metadata}", scope="art:access"`, 'Cache-Control':'no-store'}});
  if (request.method !== 'POST') return new Response(null, {status:405});
  const token = request.headers.get('authorization')?.match(/^Bearer ([^\s]+)$/i)?.[1];
  if (!token) return unauthorized();
  let identity;
  try { identity = await verify(token, config); } catch { return unauthorized(); }
  // Never accept identity headers from remote clients, including when a token
  // belongs to a legitimate but different user.
  const headers = new Headers(request.headers);
  for (const name of [...headers.keys()]) if (name.startsWith('oai-authenticated-')) headers.delete(name);
  headers.delete('authorization');
  headers.set('oai-authenticated-user-id', identity.id);
  headers.set('oai-authenticated-user-email', identity.email);
  if (identity.name) headers.set('oai-authenticated-user-full-name', encodeURIComponent(identity.name));
  url.pathname = '/mcp';
  return dashboard(new Request(url, {method:'POST', headers, body:request.body, duplex:'half'}), env);
}
