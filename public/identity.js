(()=>{
  const members=['Alex','Kien','May','Chloe'];
  const picker=document.createElement('dialog');picker.id='team-picker';picker.setAttribute('aria-labelledby','team-title');
  picker.innerHTML='<h2 id="team-title">Who are you?</h2><div class="team-members"></div>';
  const chip=document.createElement('button');chip.id='team-identity';chip.type='button';chip.setAttribute('aria-label','Change team member');
  document.body.append(picker);document.querySelector('.header-right').prepend(chip);
  function select(name){document.querySelector('#author').value=name;chip.innerHTML=personIdentity(name);try{localStorage.setItem('workout-team-member',name);}catch{}picker.close();}
  for(const name of members){const b=document.createElement('button');b.type='button';b.innerHTML=personIdentity(name);b.onclick=()=>select(name);picker.querySelector('.team-members').append(b);}
  let stored=null;try{stored=localStorage.getItem('workout-team-member');}catch{}
  if(members.includes(stored))select(stored);else{chip.textContent='Team';picker.showModal();}
  chip.onclick=()=>picker.showModal();
  picker.addEventListener('cancel',e=>{if(!members.includes(document.querySelector('#author').value))e.preventDefault();});
})();
