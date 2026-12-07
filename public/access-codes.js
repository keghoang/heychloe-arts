(() => {
  const $=id=>document.getElementById(id);
  $('endpoint').textContent=location.origin+'/connect-mcp';
  async function api(body){const r=await fetch('/api/access-codes',{method:body?'POST':'GET',headers:{'Content-Type':'application/json'},...(body?{body:JSON.stringify(body)}:{})});const data=await r.json();if(!r.ok)throw Error(data.error);return data;}
  async function load(){const data=await api();$('panel').hidden=false;$('status').textContent='';$('codes').replaceChildren();for(const k of data.codes){const li=document.createElement('li');const inactive=k.revoked_at||Date.parse(k.expires_at)<=Date.now();li.textContent=k.email+' · '+(inactive?'Inactive':'Expires '+new Date(k.expires_at).toLocaleDateString());if(!inactive){const b=document.createElement('button');b.textContent='Revoke';b.onclick=async()=>{b.disabled=true;try{await api({action:'revoke',id:k.id});await load();}catch(e){$('status').textContent=e.message;b.disabled=false;}};li.append(b);}$('codes').append(li);}}
  $('create').onsubmit=async e=>{e.preventDefault();const b=e.submitter;b.disabled=true;try{const d=await api({action:'create',email:$('email').value});$('code').textContent=d.code;$('secret').hidden=false;await load();}catch(e){$('status').textContent=e.message;}finally{b.disabled=false;}};
  $('copy').onclick=()=>navigator.clipboard.writeText($('code').textContent).then(()=>{$('status').textContent='Copied.';}).catch(()=>{$('status').textContent='Select and copy the code above.';});
  $('hide').onclick=()=>{$('code').textContent='';$('secret').hidden=true;};
  load().catch(e=>{$('status').textContent=e.message;$('signin').hidden=false;});
})();
