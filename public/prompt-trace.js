async function openPromptTrace(id){
 const dialog=document.createElement('dialog');dialog.className='prompt-trace-dialog';dialog.setAttribute('aria-label','Agent prompt');
 dialog.innerHTML='<header><strong>Prompt</strong><button aria-label="Close">×</button></header><div class="prompt-trace-content" aria-live="polite">Loading…</div>';
 document.body.append(dialog);dialog.querySelector('header button').onclick=()=>dialog.close();dialog.onclose=()=>dialog.remove();
 dialog.onclick=e=>{if(e.target===dialog){const r=dialog.getBoundingClientRect();if(e.clientX<r.left||e.clientX>r.right||e.clientY<r.top||e.clientY>r.bottom)dialog.close();}};dialog.showModal();
 try{const data=await api('/api/notes/'+encodeURIComponent(id)+'/prompts',null,{silent:true});if(!dialog.open)return;
 dialog.querySelector('.prompt-trace-content').innerHTML=data.runs.map((run,i)=>`<section><h3>Run ${i+1}</h3><details><summary>Received from queue</summary><pre>${escape(JSON.stringify(run.received,null,2))}</pre></details>${run.attempts.map((a,j)=>`<details ${j===run.attempts.length-1?'open':''}><summary>Sent to image model · ${j+1}</summary><pre>${escape(a.prompt)}</pre><div class="prompt-reference-grid">${a.references.map(r=>`<figure>${r.url?`<img src="${escape(r.url)}" alt="${escape(r.name)}">`:''}<figcaption><strong>${escape(r.name)}</strong><span>${escape(r.role)}</span></figcaption></figure>`).join('')}</div></details>`).join('')}</section>`).join('')+(data.diagnostics?.length?'<details><summary>Previous agent reports</summary><pre>'+escape(JSON.stringify(data.diagnostics,null,2))+'</pre></details>':'');
 }catch(e){dialog.querySelector('.prompt-trace-content').textContent=e.message;}
}
