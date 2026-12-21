import {Capacitor,registerPlugin} from '@capacitor/core';
const nativeFiles=registerPlugin<{saveBackup(options:{content:string}):Promise<{saved:boolean}>}>('IdeaCFiles');
export async function downloadBackup(content:string){
 if(Capacitor.getPlatform()==='android')return (await nativeFiles.saveBackup({content})).saved;
 if(Capacitor.getPlatform()==='ios'){
  const {exportIOSFile}=await import('./ios-file');
  return exportIOSFile(`IdeaC-${new Date().toISOString().slice(0,10)}.json`,new TextEncoder().encode(content));
 }
 const url=URL.createObjectURL(new Blob([content],{type:'application/json'}));
 const a=document.createElement('a');a.href=url;a.download=`ideac-${new Date().toISOString().slice(0,10)}.json`;a.click();setTimeout(()=>URL.revokeObjectURL(url),1000);return true;
}
