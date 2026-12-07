// Accept the host-provided file attachment, never a fabricated base64 string.
export async function readGeneratedPng(file,fetcher=fetch){
 const url=new URL(file.download_url);
 const host=url.hostname.toLowerCase();
 if(url.protocol!=='https:'||url.username||url.password||url.port||!['oaiusercontent.com','usercontent.openai.com','files.openai.com'].some(d=>host===d||host.endsWith('.'+d)))throw Error('Generated image needs a ChatGPT file attachment with an OpenAI download URL.');
 const response=await fetcher(url,{redirect:'error',signal:AbortSignal.timeout(30000)});
 if(!response.ok)throw Error('Generated image download failed ('+response.status+'). Attach the file again to refresh its download URL.');
 const limit=20*1024*1024;
 if(Number(response.headers.get('content-length'))>limit)throw Error('Generated PNG exceeds 20 MB.');
 const reader=response.body.getReader(),chunks=[];let length=0;
 while(true){const {done,value}=await reader.read();if(done)break;length+=value.length;if(length>limit){await reader.cancel();throw Error('Generated PNG exceeds 20 MB.');}chunks.push(value);}
 const bytes=Buffer.concat(chunks.map(c=>Buffer.from(c)));
 if(!bytes.subarray(0,8).equals(Buffer.from([137,80,78,71,13,10,26,10])))throw Error('The generated attachment must be a PNG image.');
 return {mime_type:'image/png',data:bytes.toString('base64')};
}
