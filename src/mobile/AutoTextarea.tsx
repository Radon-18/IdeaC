import {useLayoutEffect,useRef,type TextareaHTMLAttributes} from 'react';

/** Fits short explanations without leaving a large empty field. */
export function AutoTextarea(props:TextareaHTMLAttributes<HTMLTextAreaElement>){
 const ref=useRef<HTMLTextAreaElement>(null);
 useLayoutEffect(()=>{
  const el=ref.current;if(!el)return;
  const fit=()=>{el.style.height='0px';const height=Math.min(200,Math.max(48,el.scrollHeight+2));el.style.height=`${height}px`;el.style.overflowY=el.scrollHeight>height?'auto':'hidden';};
  fit();let width=el.clientWidth;
  const observer=new ResizeObserver(()=>{if(el.clientWidth!==width){width=el.clientWidth;fit();}});observer.observe(el);return()=>observer.disconnect();
 },[props.value]);
 return <textarea {...props} ref={ref} rows={1} className={`auto-textarea ${props.className??''}`}/>;
}
