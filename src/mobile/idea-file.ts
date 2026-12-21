import {Capacitor,registerPlugin} from '@capacitor/core';
import {exportName,type IdeaFileFormat} from '../data/export-name';
const files=registerPlugin<{
 saveIdea(options:{name:string;mime:string;base64:string}):Promise<{saved:boolean}>;
 shareIdea(options:{name:string;mime:string;base64:string}):Promise<{opened:boolean}>;
}>('IdeaCFiles');
export async function deliverIdeaFile(bytes:Uint8Array<ArrayBuffer>,format:IdeaFileFormat,share:boolean,title='我的想法'){
 const name=exportName(title,format,'我的想法'),mime={zip:'application/zip',html:'text/html',docx:'application/vnd.openxmlformats-officedocument.wordprocessingml.document'}[format];
 if(Capacitor.getPlatform()==='android'){
  let binary='';for(let offset=0;offset<bytes.length;offset+=16384)binary+=String.fromCharCode(...bytes.subarray(offset,offset+16384));
  const options={name,mime,base64:btoa(binary)};
  if(share){await files.shareIdea(options);return '已打开系统分享，请选择接收方';}
  return (await files.saveIdea(options)).saved?'文件已保存':'已取消保存';
 }
 if(Capacitor.getPlatform()==='ios'){
  const {exportIOSFile}=await import('./ios-file');
  if(!await exportIOSFile(name,bytes))return '已取消导出';
  return share?'文件已分享':'文件已导出';
 }
 const file=new File([bytes],name,{type:mime});
 if(share&&navigator.canShare?.({files:[file]})){
  try{await navigator.share({files:[file],title:'IdeaC 想法分享'});return '已交给系统分享';}catch(error){if(error instanceof DOMException&&error.name==='AbortError')return '已取消分享';throw error;}
 }
 const url=URL.createObjectURL(file),link=document.createElement('a');link.href=url;link.download=name;link.click();setTimeout(()=>URL.revokeObjectURL(url),60000);
 return share?'文件已下载，可在文件中选择分享':'文件已下载';
}
