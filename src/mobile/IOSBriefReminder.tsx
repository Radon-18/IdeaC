import {Bell} from 'lucide-react';
import {useEffect,useState} from 'react';
import {syncIOSReminder} from './ios-briefs';

export function IOSBriefReminder({owner,time,enabled}:{owner:string;time:string;enabled:boolean}){
 const [active,setActive]=useState(false);
 const [busy,setBusy]=useState(false);
 const [error,setError]=useState('');
 useEffect(()=>{
  if(!enabled){setActive(false);setError('');return;}
  let disposed=false;
  function refresh(event?:Event){
   if(document.hidden||(event instanceof CustomEvent&&event.detail===false))return;
   void syncIOSReminder(owner,time,enabled).then(value=>{
    if(!disposed){setActive(value);setError('');}
   }).catch(e=>{if(!disposed){setActive(false);setError(e.message);}});
  }
  refresh();
  window.addEventListener('ideac:activity',refresh);
  return ()=>{disposed=true;window.removeEventListener('ideac:activity',refresh);};
 },[owner,time,enabled]);
 async function toggle(){
  setBusy(true);
  try{setActive(await syncIOSReminder(owner,time,enabled,!active));setError('');}
  catch(e){setError(e instanceof Error?e.message:'设置提醒失败，请重试。');}
  finally{setBusy(false);}
 }
 return <>
  <div className="brief-device-row">
   <div><b><Bell size={17}/>此设备的系统通知</b>
    <p>{active&&enabled?`每天 ${time} 提醒 · 北京时间`:enabled?'到点由系统提醒查看简报':'请先开启每日简报'}</p>
   </div>
   <button className="secondary" disabled={busy||!enabled} onClick={()=>void toggle()}>{active?'关闭本机提醒':'开启本机提醒'}</button>
  </div>
  {error&&<p role="alert" className="error-text">{error}</p>}
 </>;
}
