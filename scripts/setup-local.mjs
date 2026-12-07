import {mkdir,copyFile,access} from 'node:fs/promises';
const folder=new URL('../.openai/',import.meta.url),target=new URL('hosting.json',folder);
await mkdir(folder,{recursive:true});
try{await access(target);console.log('Existing local hosting configuration retained.');}
catch{await copyFile(new URL('../hosting.example.json',import.meta.url),target);console.log('Created ignored local hosting configuration. Set your own project ID before deploying.');}
