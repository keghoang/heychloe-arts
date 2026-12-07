(() => {
  const $ = id => document.getElementById(id);
  let team;
  async function api(body) {
    const response = await fetch('/api/team', {method: body ? 'POST' : 'GET', headers: {'Content-Type':'application/json'}, ...(body ? {body:JSON.stringify(body)} : {})});
    const data = await response.json();
    if (!response.ok) throw new Error(data.error || 'Could not load team access.');
    return data;
  }
  function render() {
    $('members').replaceChildren();
    for (const member of team.members) {
      const row = document.createElement('tr');
      for (const value of [member.email, member.role[0].toUpperCase() + member.role.slice(1)]) {
        const cell = document.createElement('td'); cell.textContent = value; row.append(cell);
      }
      const cell = document.createElement('td'), button = document.createElement('button');
      button.textContent = 'Edit'; button.type = 'button'; button.setAttribute('aria-label','Edit access for '+member.email);
      button.onclick = () => { $('email').value = member.email; $('role').value = member.role; $('email').focus(); };
      cell.append(button); row.append(cell); $('members').append(row);
    }
  }
  async function load() {
    const response = await fetch('/api/access'), access = await response.json();
    $('identity').textContent = access.signed_in ? access.email + ' · ' + (access.role || 'No team access') : 'Sign in to manage your team.';
    $('signin').hidden = access.signed_in;
    if (!access.can_admin) { $('status').textContent = access.signed_in ? 'Admin access is required to manage the team.' : ''; return; }
    team = await api(); render(); $('panel').hidden = false;
    const remove = document.createElement('option'); remove.value='remove';remove.textContent='Remove access';$('role').append(remove);
  }
  $('form').onsubmit = async event => {
    event.preventDefault(); $('save').disabled = true; $('status').textContent = 'Saving…';
    try { team = await api({email:$('email').value,role:$('role').value,expected:team.revision});render();$('status').textContent='Access saved.'; }
    catch(error) { $('status').textContent=error.message; }
    finally { $('save').disabled=false; }
  };
  load().catch(error => { $('status').textContent=error.message; });
})();
