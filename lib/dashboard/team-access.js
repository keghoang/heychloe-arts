// Identity headers are supplied by Sites authentication, never by request JSON.
const ranks = {reviewer: 1, editor: 2, admin: 3};
const emailKey = value => String(value || '').trim().toLowerCase();
const emailValid = value => /^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(value) && value.length <= 254;
export const teamError = (message, status) => Object.assign(new Error(message), {httpStatus: status});

export async function teamAccess(request, env) {
  const id = request.headers.get('oai-authenticated-user-id');
  const email = emailKey(request.headers.get('oai-authenticated-user-email'));
  let name = request.headers.get('oai-authenticated-user-full-name') || email;
  try { name = decodeURIComponent(name); } catch {}
  const db = env.DB.withSession ? env.DB.withSession('first-primary') : env.DB;
  const row = await db.prepare('SELECT value FROM records WHERE area=? AND id=?').bind('settings', 'team-access').first();
  let team;
  if (row) {
    team = JSON.parse(row.value);
    if (team.schema !== 1 || !Array.isArray(team.members)) throw teamError('Team access configuration is unavailable.', 503);
  } else {
    // Explicit deployment configuration bootstraps a new team without modifying
    // artwork/settings or treating the first visitor as an administrator.
    const admins = [...new Set(String(env.TEAM_BOOTSTRAP_ADMINS || '').split(',').map(emailKey).filter(emailValid))];
    team = {schema: 1, revision: 0, members: admins.map(email => ({email, role: 'admin'}))};
  }
  const member = id && email ? team.members.find(member => member.email === email) : null;
  const role = member && ranks[member.role] ? member.role : null;
  return {id: id || null, email: id ? email : '', name: id ? name : '', role, team};
}

export function requireRole(access, role = 'reviewer') {
  if (!access.id) throw teamError('Sign in with ChatGPT to access the artwork library.', 401);
  if ((ranks[access.role] || 0) < ranks[role]) throw teamError(access.role ? `${role[0].toUpperCase() + role.slice(1)} access is required.` : 'This account is not a member of the artwork team. Ask an Admin for access.', 403);
}

export function apiRole(path, method) {
  if (path === '/api/team') return 'admin';
  if (path.startsWith('/api/agent/')) return 'editor';
  if (method === 'GET') return 'reviewer';
  if (path === '/api/alignment-cache') return 'reviewer';
  if (path.startsWith('/api/settings')) return 'admin';
  if (path.startsWith('/api/review/')) {
    const action = path.slice('/api/review/'.length);
    if (['read', 'pose-prompts', 'generation', 'note', 'edit', 'approve', 'unapprove'].includes(action)) return 'reviewer';
    return 'editor';
  }
  if (path === '/api/notes' || /^\/api\/notes\/[^/]+\/(edit|drawing|reply|approve|unapprove|request_changes)$/.test(path)) return 'reviewer';
  return 'editor';
}

export function updateTeam(access, body) {
  requireRole(access, 'admin');
  if (body.expected !== access.team.revision) throw teamError('Team access changed. Reload before saving.', 409);
  const email = emailKey(body.email);
  if (!emailValid(email) || !['reviewer', 'editor', 'admin', 'remove'].includes(body.role)) throw teamError('Enter a valid email and role.', 400);
  const members = access.team.members.filter(member => member.email !== email);
  if (body.role !== 'remove') members.push({email, role: body.role});
  if (!members.some(member => member.role === 'admin')) throw teamError('Keep at least one Admin.', 400);
  if (members.length > 200) throw teamError('The team supports up to 200 members.', 400);
  return {schema: 1, revision: access.team.revision + 1, members: members.sort((a,b) => a.email.localeCompare(b.email)), updated_at: new Date().toISOString(), updated_by: access.email};
}

export const publicAccess = access => ({signed_in: !!access.id, email: access.email, name: access.name, role: access.role, can_review: !!access.role, can_edit: ['editor','admin'].includes(access.role), can_admin: access.role === 'admin', sign_in_url: '/signin-with-chatgpt?return_to=%2F'});
