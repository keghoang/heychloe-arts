// Access UI is guidance only: every operation is authorized again on the server.
(() => {
  const nativeFetch = window.fetch.bind(window);
  window.fetch = async function(input, init) {
    const response = await nativeFetch(input, init);
    const url = new URL(typeof input === 'string' ? input : input.url, location.href);
    if (url.origin === location.origin && url.pathname.startsWith('/api/') && response.status === 401) {
      const login = document.getElementById('login');
      if (login) {
        login.replaceChildren();
        const title = document.createElement('h1'); title.textContent='Sign in to Hey Chloe';
        const link = document.createElement('a'); link.textContent='Continue with ChatGPT';link.href='/signin-with-chatgpt?return_to='+encodeURIComponent(location.pathname+location.search+location.hash);link.target='_top';
        login.append(title,link);login.hidden=false;
      }
    }
    return response;
  };
  nativeFetch('/api/access').then(r=>r.json()).then(access=>{
    const header=document.querySelector('.header-right');
    if (!header) return;
    const identity=document.createElement('span');identity.style.fontSize='14px';identity.textContent=access.role ? access.role[0].toUpperCase()+access.role.slice(1) : '';
    header.prepend(identity);
    const link=document.createElement('a');link.textContent=access.can_admin?'Team':access.signed_in?'Switch account':'Sign in';
    link.href=access.can_admin?'/team':access.signed_in?'/signout-with-chatgpt?return_to=%2F':'/signin-with-chatgpt?return_to=%2F';link.target='_top';header.append(link);
  }).catch(()=>{});
})();
