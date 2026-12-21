import {Directory,Filesystem} from '@capacitor/filesystem';
import {Share} from '@capacitor/share';

// On iOS the share sheet offers “Save to Files” as well as a choice of apps.
export async function exportIOSFile(name:string,bytes:Uint8Array){
 const directory=Directory.Cache;
 const folder='ideac-'+crypto.randomUUID();
 let binary='';
 for(let offset=0;offset<bytes.length;offset+=16384){
  binary+=String.fromCharCode(...bytes.subarray(offset,offset+16384));
 }
 try{
  const {uri}=await Filesystem.writeFile({directory,path:folder+'/'+name,data:btoa(binary),recursive:true});
  await Share.share({files:[uri],title:name});
  return true;
 }catch(error){
  if(error instanceof Error&&error.message==='Share canceled')return false;
  throw error;
 }finally{
  await Filesystem.rmdir({directory,path:folder,recursive:true}).catch(()=>{});
 }
}
