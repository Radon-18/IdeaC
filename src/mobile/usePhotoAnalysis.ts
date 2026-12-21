import {useEffect,useRef,useState} from 'react';
import {useStore} from '../state';
import {errorMessage} from '../domain';
import {applyPhotoAnalysis,type Pages,type Photo} from './photo-analysis';
type State={busy?:boolean;error?:string;result?:string};
export function usePhotoAnalysis(pages:Pages,onChange:(pages:Pages)=>void,context:string){
 const {api,user,localEnabled,settings}=useStore();
 const [states,setStates]=useState<Record<string,State>>({});const working=useRef(new Set<string>()),alive=useRef(true);
 const latest=useRef({pages,onChange,context});latest.current={pages,onChange,context};
 useEffect(()=>{alive.current=true;return()=>{alive.current=false;};},[]);
 async function recognize(pageId:string,photo:Photo){
  if(working.current.has(photo.id))return;working.current.add(photo.id);setStates(s=>({...s,[photo.id]:{busy:true}}));
  try{
   if(!settings.chat)throw new Error('AI 对话已关闭，可在设置中开启后识别。');
   if(!user&&!localEnabled)throw new Error('图片已插入；登录后可识别图片。');
   if(!navigator.onLine)throw new Error('图片已插入；恢复网络后点击识别。');
   const status=await api('status');if(status.vision!==true)throw new Error('图片已插入；当前服务尚未启用图片识别。');
   const result=await api('vision',{src:photo.src,context:latest.current.context.slice(0,2000)});
   if(typeof result.analysis!=='string'||!result.analysis.trim()||result.analysis.length>480)throw new Error('图片识别结果无效，请重试。');
   if(!alive.current)return;
   const current=latest.current.pages.find(p=>p.id===pageId)?.blocks.find(b=>b.id===photo.id);
   if(!current||current.type!=='image'||current.src!==photo.src)return;
   if(current.caption===photo.caption){latest.current.onChange(applyPhotoAnalysis(latest.current.pages,pageId,photo,result.analysis));setStates(s=>({...s,[photo.id]:{}}));}
   else setStates(s=>({...s,[photo.id]:{result:result.analysis as string}}));
  }catch(e){if(alive.current)setStates(s=>({...s,[photo.id]:{error:errorMessage(e)}}));}
  finally{working.current.delete(photo.id);}
 }
 return {states,recognize,mayAnalyze:settings.chat&&!!(user||localEnabled)};
}
