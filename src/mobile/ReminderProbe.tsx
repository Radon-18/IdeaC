import {Clock} from 'lucide-react';
import {NativeBriefs,type BriefNativeStatus} from './brief-notifications';
const time=(value:number)=>new Date(value).toLocaleTimeString('zh-CN',{hour:'2-digit',minute:'2-digit',second:'2-digit',hourCycle:'h23'});
export function ReminderProbe({device,busy,perform,onStatus}:{device:BriefNativeStatus;busy:boolean;perform:(work:()=>Promise<void>)=>Promise<void>;onStatus:(status:BriefNativeStatus)=>void}){
 const pending=device.probeResult==='pending';
 const description=pending?(device.probeAt!>Date.now()?`计划在 ${time(device.probeAt!)} 提醒。现在返回桌面并锁屏，先不要打开 IdeaC。`:'已到测试时间，尚未记录到系统执行；应用不会主动补发。若返回后才弹出，说明系统执行有延迟。'):
  device.probeResult==='posted'?`系统已在 ${time(device.probeHandledAt!)} 提交通知。${device.probeLocked===true?'当时手机处于锁屏状态。':device.probeLocked===false?'当时手机已解锁。':''}`:
  device.probeResult==='expired'?'系统执行已延迟超过 15 分钟，本次测试未补发。':
  device.probeResult==='blocked'?'系统执行了测试，但通知权限未允许。':
  device.probeResult==='failed'?'系统执行了测试，但提交通知失败。':'通过系统定时提醒，两分钟后尝试通知；不联网，也不调用 AI。';
 return <div className="reminder-probe" aria-label="待机提醒测试"><b><Clock size={16}/>锁屏后测试提醒</b><p role="status">{description}</p>
  <div className="button-row">{pending?<button className="secondary" disabled={busy} onClick={()=>void perform(async()=>onStatus(await NativeBriefs.cancelTest()))}>取消待机测试</button>:<button className="secondary" disabled={busy||!device.enabled||device.permission!=='granted'||device.exactReminderAllowed!==true} onClick={()=>void perform(async()=>onStatus(await NativeBriefs.testLater()))}>两分钟后测试提醒</button>}
  <button className="text-button" disabled={busy} onClick={()=>void perform(async()=>onStatus(await NativeBriefs.status()))}>检查本机状态</button>
  <button className="text-button" disabled={busy} onClick={()=>void perform(()=>NativeBriefs.openBackgroundSettings())}>系统后台设置</button></div>
  <small>在系统的 IdeaC 应用设置中检查电池和后台运行限制；vivo 也需允许自启动。一次测试通过不代表隔夜一定送达。</small>
  {device.exactReminderAllowed===false&&<small>测试前请先点上方“允许准时提醒”。</small>}
  {device.appVersion&&<small>IdeaC {device.appVersion}</small>}
 </div>;
}
