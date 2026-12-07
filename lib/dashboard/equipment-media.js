export async function equipmentMedia(request,env){
 const path=new URL(request.url).pathname;
 if(!path.startsWith('/equipment-media/'))return null;
 if(!['GET','HEAD'].includes(request.method))return new Response(null,{status:405});
 const hash=path.slice('/equipment-media/'.length);if(!/^[a-f0-9]{64}$/.test(hash))return new Response(null,{status:404});
 const obj=await env.BUCKET.get('equipment/'+hash);if(!obj)return new Response(null,{status:404});
 const headers=new Headers({'Content-Type':obj.httpMetadata?.contentType||'application/octet-stream','Cache-Control':'public,max-age=31536000,immutable','X-Content-Type-Options':'nosniff','Access-Control-Allow-Origin':'*','ETag':'"'+hash+'"'});
 if(request.headers.get('if-none-match')===headers.get('etag'))return new Response(null,{status:304,headers});
 return new Response(request.method==='HEAD'?null:obj.body,{headers});
}
