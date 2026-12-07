// Shared by the embedded card and its handoff tests. No image prompt is rewritten here.
globalThis.reviewGeneration = (() => {
 const sending = new Map(), sent = new Set();
 async function start({assetId, name, frame, queue, send}) {
  const key=assetId+'/'+frame;
  if(sending.has(key))return sending.get(key);
  const work=(async()=>{
   const record=await queue();
   const round=record.frames.find(f=>f.frame===frame)?.versions.find(v=>v.generation?.jobs?.some(j=>['queued','in_progress'].includes(j.status)));
   if(!round)throw Error('No pending options found. Refresh the image history.');
   const requestKey=key+'/'+round.version+'/'+(round.generation.resume_client_id||'initial');
   if(!send)return {record,status:'scheduled'};
   if(sent.has(requestKey))return {record,status:'sent'};
   const prompt='Generate the four '+(frame==='2.png'?'Image B':'Image A')+' options for '+name+' now in this chat. Use Hey Chloe’s Arts Dashboard: read_art_review for '+assetId+', generation '+round.version+'. Process only its queued option jobs with claim_note, then read_art_generation_images with request_id set to the option note_id, then record_prompt using the frozen prompt and actual ordered reference images. Return the generated PNG attachment with return_note_file (or return_note_result when actual bytes are available). Check available generation and file tools before claiming; on failure report the concrete missing capability or error and release the claim as blocked. Do not use record_art_generation or return_art_candidates for these option jobs. Return each result into this same version, then open_art_review with asset_id '+assetId+'. Do not queue another round, change the selected artwork, or approve. Present the completed options through the review card only. Do not add a separate image gallery or repeat the options in a completion summary; at most one brief confirmation. Report any actual failure clearly.';
   await send(prompt);
   sent.add(requestKey);
   return {record,status:'sent'};
  })();
  sending.set(key,work);
  try{return await work;}finally{sending.delete(key);}
 }
 function hostSender(sendMessage) {
  if(typeof sendMessage!=='function') {
   throw Error('This host cannot send a chat message. Nothing was queued or posted to chat.');
  }
  return async prompt=>{
   const result=await sendMessage({role:'user',content:[{type:'text',text:prompt}]});
   if(result?.isError)throw Error('The chat message failed. Retry the same round.');
   return result;
  };
 }
 return {start,hostSender};
})();
