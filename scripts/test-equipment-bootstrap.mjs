import fs from 'node:fs/promises';
import vm from 'node:vm';
import assert from 'node:assert/strict';
const source=await fs.readFile(new URL('../lib/dashboard/equipment-client.js',import.meta.url),'utf8');
for(const compatibility of [true,false]){
 const messages=[],listeners=[],elements=new Map(),timers=new Set();
 const data={equipment:[],exercises:[]};
 const element=id=>{if(!elements.has(id))elements.set(id,{textContent:'',replaceChildren(){},querySelector:selector=>element(selector),querySelectorAll:()=>[],setAttribute(){},removeAttribute(){}});return elements.get(id);};
 const parent={postMessage(message){messages.push(message);if(message.id)queueMicrotask(()=>listeners.forEach(fn=>fn({source:parent,data:{jsonrpc:'2.0',id:message.id,result:message.method==='tools/call'?{structuredContent:data}:{}}})));}};
 const window={addEventListener(type,listener){if(type==='message')listeners.push(listener);},...(compatibility?{openai:{toolOutput:data,callTool:async()=>({structuredContent:data})}}:{})};
 const context={window,parent,document:{getElementById:element},setTimeout(fn,ms){const timer=setTimeout(fn,ms);timers.add(timer);return timer;},clearTimeout(timer){clearTimeout(timer);timers.delete(timer);},console};
 vm.runInNewContext(source,context);
 await new Promise(resolve=>setTimeout(resolve,10));
 for(const timer of timers)clearTimeout(timer);
 assert(messages.some(m=>m.method==='ui/initialize'),'The UI must initialize the host bridge even when window.openai.callTool exists');
 assert(messages.some(m=>m.method==='ui/notifications/initialized'),'The UI must signal readiness to the host');
 assert.equal(element('#er-name').textContent,'No equipment references yet');
}
console.log('Equipment bootstrap passed with and without the ChatGPT compatibility API.');
