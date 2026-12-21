import {useEffect,useRef,useState} from 'react';
import {Bell,Clock,RefreshCw} from 'lucide-react';
import {useStore} from '../state';
import {errorMessage} from '../domain';
import {androidBriefs,briefLifecycleReady,briefDeviceId,NativeBriefs,subscribeBrief,unsubscribeBrief,webNotificationSupport,checkNativeBrief,briefCheckLabel,type BriefNativeStatus} from './brief-notifications';
import './brief-controls.css';
import {ReminderProbe} from './ReminderProbe';
import {BriefDiagnostics} from './BriefDiagnostics';
import {reminderModeLabel} from './brief-diagnostics';
import {BriefStandby} from './BriefStandby';
import {iosBriefs} from './ios-briefs';
import {IOSBriefReminder} from './IOSBriefReminder';
type Service={enabled?:boolean;preview?:boolean;publicKey?:string;webPush?:boolean;scheduler?:boolean;lastSeen?:string|null};
export function BriefControls({onSettings}:{onSettings:()=>void}){
 const {settings,updateSettings,user,api,sync,online,syncing,pending,conflicts,syncError,lastSync}=useStore();const [time,setTime]=useState(settings.briefTime??'21:00'),[service,setService]=useState<Service|null>(null),[permission,setPermission]=useState(''),[preview,setPreview]=useState(false),[busy,setBusy]=useState(false),[error,setError]=useState(''),[message,setMessage]=useState('');
 const timeDirty=useRef(false),timeBase=useRef(settings.briefTime);const [timeConflict,setTimeConflict]=useState(false);const [enabled,setEnabled]=useState(settings.dailyBrief);useEffect(()=>setEnabled(settings.dailyBrief),[settings.dailyBrief]);
 const native=androidBriefs(),ios=iosBriefs(),deviceId=user&&!ios?briefDeviceId(user.id):undefined,unsupported=native||ios?'':webNotificationSupport();
 const [bannerReady,setBannerReady]=useState<boolean|null>(null);
 const [delivery,setDelivery]=useState<BriefNativeStatus|null>(null);
 const [checking,setChecking]=useState(false),[serviceError,setServiceError]=useState('');
 const statusRequest=useRef<Promise<Service>|null>(null);
 useEffect(()=>{if(!timeDirty.current){setTime(settings.briefTime??'21:00');timeBase.current=settings.briefTime;}else setTimeConflict((settings.briefTime??'21:00')!==(timeBase.current??'21:00'));},[settings.briefTime]);
 async function check(){
  if(!user||!deviceId)return;if(statusRequest.current)return statusRequest.current;
  setChecking(true);
  const request=(async()=>{try{
   const value=await api('brief-status',{deviceId}) as Service;setService(value);setPreview(value.preview===true);
   if(native){const local=await NativeBriefs.status();setDelivery(local);setPermission(local.permission);setBannerReady(local.bannerReady??null);if(!local.enabled)setService(v=>v?{...v,enabled:false}:v);}else setPermission('Notification' in window?Notification.permission:'unsupported');
   setServiceError('');return value;
  }catch(e){setService(null);setServiceError(errorMessage(e));throw e;}finally{setChecking(false);}})();
  statusRequest.current=request;try{await request;}finally{statusRequest.current=null;}
 }
 useEffect(()=>{
  if(!user)return;let last=0;
  const refresh=()=>{if(document.hidden||Date.now()-last<500)return;last=Date.now();void check().catch(()=>{});};
  refresh();window.addEventListener('focus',refresh);window.addEventListener('ideac:activity',refresh);window.addEventListener('online',refresh);document.addEventListener('visibilitychange',refresh);
  return()=>{window.removeEventListener('focus',refresh);window.removeEventListener('ideac:activity',refresh);window.removeEventListener('online',refresh);document.removeEventListener('visibilitychange',refresh);};
 },[user?.id]);
 useEffect(()=>{
  if(!native)return;let alive=true;
  let loading=false;
  const refresh=(event?:Event)=>{if(document.hidden||(event instanceof CustomEvent&&event.detail===false)||loading)return;loading=true;void NativeBriefs.status().then(value=>{if(alive&&(!value.owner||value.owner===user?.id)){setDelivery(value);setPermission(value.permission);setBannerReady(value.bannerReady??null);}}).catch(()=>{}).finally(()=>loading=false);};
  const events=['ideac:brief-checked','ideac:activity','focus','online'];for(const name of events)window.addEventListener(name,refresh);document.addEventListener('visibilitychange',refresh);refresh();
  return()=>{alive=false;for(const name of events)window.removeEventListener(name,refresh);document.removeEventListener('visibilitychange',refresh);};
 },[native,user?.id]);
 async function perform(work:()=>Promise<void>){if(busy)return;setBusy(true);setError('');setMessage('');try{await work();}catch(e){setEnabled(settings.dailyBrief);setError(errorMessage(e));}finally{setBusy(false);}}
 async function saveSchedule(selected?:boolean){
  if(!/^([01]\d|2[0-3]):[0-5]\d$/.test(time))throw new Error('请选择有效时间');
  if(selected!==undefined)await updateSettings({dailyBrief:selected});
  else await updateSettings({briefTime:time},{briefTime:timeBase.current});
  if(selected===undefined){timeDirty.current=false;setTimeConflict(false);timeBase.current=time;}
  setMessage(selected===false?'每日简报已关闭':selected===true?'每日简报已开启':`提醒时间已保存 · 北京时间 ${time}`);
 }
 async function enableDevice(){
  if(!user||!deviceId)return;
  if(native){await briefLifecycleReady();const permission=await NativeBriefs.requestPermission();setPermission(permission.permission);if(permission.permission!=='granted')throw new Error('请先在系统设置中允许 IdeaC 通知。');const result=await api('brief-register',{deviceId,kind:'android',preview});if(typeof result.deviceToken!=='string'||typeof result.expiresAt!=='string')throw new Error('通知设备注册失败');await NativeBriefs.configure({owner:user.id,deviceId,token:result.deviceToken,time:settings.briefTime??'21:00',enabled:settings.dailyBrief,expiresAt:Date.parse(result.expiresAt)});}
  else{if(!service?.publicKey||!service.webPush)throw new Error('系统通知服务尚未启用');const subscription=await subscribeBrief(service.publicKey);try{await api('brief-register',{deviceId,kind:'web',subscription:subscription.toJSON(),preview});}catch(e){await subscription.unsubscribe();throw e;}}
  await check();setMessage('此设备已开启系统通知');
 }
 const serviceReady=!!service&&(native||!!(service.webPush&&service.publicKey));
 const deviceReason=unsupported||(!online?'当前离线，联网后可重新检查通知。':checking?'正在检查通知连接…':serviceError?'通知连接未完成，请重试。':!service?'尚未检查通知连接。':!serviceReady?'通知服务尚未就绪，可重新检查。':permission==='denied'?(native?'系统通知已被关闭，请点下方“系统通知设置”允许通知。':'系统通知已被关闭，请在设备的“设置 → 通知 → IdeaC”中允许通知。'):'');
 const deviceAction=checking?'正在检查…':service?.enabled?'关闭此设备通知':!serviceReady?'重新检查通知':'开启此设备通知';
 async function changeDevice(){
  await perform(async()=>{
   if(service?.enabled){await api('brief-disable',{deviceId});await unsubscribeBrief();await check();setMessage('此设备通知已关闭');}
   else if(!serviceReady){const value=await check();if(value&&(native||(value.webPush&&value.publicKey)))setMessage('检查已完成，请点击“开启此设备通知”允许系统通知。');}
   // Keep permission request on a fresh user click, never after a network retry.
   else await enableDevice();
  });
 }
 if(!user)return <section className="panel brief-controls brief-sign-in" aria-label="每日简报设置">
  <Bell size={19}/><button className="secondary" onClick={onSettings}>登录后开启通知</button>
 </section>;
 return <section className="panel brief-controls" aria-label="每日简报设置">
  <div className="brief-control-heading"><div><h2>每日生成</h2><small>每天最多一份，使用 AI 额度</small></div><label className="brief-switch"><input type="checkbox" role="switch" aria-label="开启每日 AI 简报" checked={enabled} disabled={busy||!user} onChange={e=>{const next=e.target.checked;setEnabled(next);void perform(()=>saveSchedule(next));}}/><span>{enabled?'已开启':'未开启'}</span></label></div>

  <div className="brief-sync-status" role="status">{!online?'离线 · 修改保存在本机，联网后继续同步':conflicts?'设置存在同步冲突，请在顶部同步状态中处理':syncError?'同步未完成 · 请检查网络或重新登录':syncing?'正在同步账号设置…':pending?'本机已保存 · 等待上传':lastSync?'已与云端核对':'正在读取账号设置'}</div>
  {timeConflict&&<p className="info-banner">提醒时间已在另一台设备更新为 {settings.briefTime??'21:00'}。<button className="text-button" onClick={()=>{setTime(settings.briefTime??'21:00');timeBase.current=settings.briefTime;timeDirty.current=false;setTimeConflict(false);}}>使用最新时间</button></p>}
  <div className="brief-time-row"><label><Clock size={17}/>提醒时间<input type="time" aria-label="每日简报时间" value={time} onChange={e=>{timeDirty.current=true;setTime(e.target.value);}} disabled={busy} required/></label><span>北京时间</span><button className="secondary" disabled={!user||busy||!time} onClick={()=>void perform(()=>saveSchedule())}>保存时间</button></div>
  {ios?<IOSBriefReminder owner={user.id} time={settings.briefTime??'21:00'} enabled={settings.dailyBrief}/>:<>
  <div className="brief-device-row"><div><b><Bell size={17}/>此设备的系统通知</b><p>{permission==='denied'?'系统权限未允许':service?.enabled?'已开启':'尚未开启'}{service&&!service.scheduler?' · 后台调度尚未就绪':''}</p></div><button className="secondary" aria-describedby="brief-device-help" disabled={busy||checking||!!(user&&unsupported&&!service?.enabled)} onClick={()=>void changeDevice()}>{deviceAction}</button></div>
  <div id="brief-device-help" className="brief-device-help" role="status">{deviceReason&&<p>{deviceReason}</p>}{serviceError&&<small>{serviceError}</small>}</div>
  {native&&permission==='granted'&&bannerReady===false&&<p className="info-banner"><span>当前通知级别不支持横幅</span>。<button className="text-button" disabled={busy} onClick={()=>void perform(()=>NativeBriefs.openSettings())}>开启横幅提醒</button><small>在系统页面允许“悬浮通知”或“横幅”；返回后会自动检查。</small></p>}
  {native&&delivery?.enabled&&enabled&&<div className="brief-reminder" aria-label="本机定时提醒">
   <b><Clock size={17}/>{reminderModeLabel(delivery)}</b>
   <p role="status">{delivery.reminderError||(!delivery.reminderScheduled?'定时提醒尚未安排，请重新检查。':`${delivery.reminderAt!<Date.now()-60000?'原定提醒':'下次提醒'}：${new Date(delivery.reminderAt!).toLocaleString('zh-CN',{timeZone:'Asia/Shanghai',month:'long',day:'numeric',hour:'2-digit',minute:'2-digit',hourCycle:'h23'})} · 北京时间`)}</p>
   {delivery.reminderScheduled&&delivery.reminderAt!<Date.now()-60000&&<small>这次安排尚未记录到系统执行，可在下方“通知帮助”测试待机提醒。</small>}
   {delivery.exactReminderAllowed===false&&<><button className="primary" disabled={busy} onClick={()=>void perform(async()=>{
    const updated=await NativeBriefs.openReminderSettings();
    if(updated?.owner===user?.id&&updated?.enabled)setDelivery(updated);
   })}>允许准时提醒</button><small>在系统页面为 IdeaC 开启「允许设置闹钟和提醒」，然后返回这里。原来的提醒时间会自动生效。</small></>}
   {delivery.backgroundRestricted&&<p className="error-text">系统限制了 IdeaC 后台运行，可能只有打开应用后才能提醒。<button className="text-button" disabled={busy} onClick={()=>void perform(()=>NativeBriefs.openBackgroundSettings())}>查看后台限制</button></p>}
   {delivery.exactReminderAllowed&&delivery.clockRegistered&&delivery.reminderScheduled&&<small>系统会按这个时间唤醒提醒。可到「通知帮助」测试锁屏送达。</small>}
  </div>}

  <label className="brief-preview"><input type="checkbox" aria-label="通知显示简报摘要" checked={preview} onChange={e=>setPreview(e.target.checked)} disabled={busy||service?.enabled}/>通知中显示简报摘要{service?.enabled&&<small>（关闭此设备通知后可修改）</small>}</label>
  {native&&delivery?.enabled&&delivery.owner===user?.id&&enabled&&delivery.standbyEnabled!==undefined&&<BriefStandby device={delivery} busy={busy} perform={perform} onStatus={setDelivery}/>}
  <details className="brief-help"><summary>通知帮助</summary><p>生成时间随账号同步，通知需要在每台设备上开启。只在通知中心看到提醒时，请检查系统横幅权限。</p>{native&&user&&delivery?.enabled&&delivery.owner===user.id&&<BriefDiagnostics owner={user.id} busy={busy} perform={perform} onStatus={setDelivery}/>}
  {native&&delivery?.owner===user?.id&&delivery?.enabled&&<ReminderProbe device={delivery} busy={busy} perform={perform} onStatus={value=>{setDelivery(value);setPermission(value.permission);setBannerReady(value.bannerReady??null);}}/>}
  {native&&<div className="brief-delivery" aria-label="简报接收检查"><button className="secondary" disabled={!user||!delivery?.enabled||busy} onClick={()=>void perform(async()=>{const result=await checkNativeBrief(user!.id);setDelivery(result);setPermission(result.permission);if(!result.enabled)await check();})}><RefreshCw size={16}/>检查今日简报</button><small>读取已生成的简报，不调用 AI。本机弹窗测试不检查这条连接。</small><p role="status">{briefCheckLabel(delivery?.lastResult)}</p>{!!delivery?.lastCheckAt&&<small>最近检查：{new Date(delivery.lastCheckAt).toLocaleString('zh-CN')} · {delivery.lastSource==='background'?'后台':delivery.lastSource==='manual'?'手动':'打开应用时'}</small>}{delivery?.enabled&&<small>后台任务：{delivery.jobScheduled?'已登记':'尚未登记，点击检查可恢复'}{delivery.backgroundRestricted?' · 系统限制了后台运行':''}</small>}{delivery?.enabled&&<small>最近后台检查：{delivery.backgroundCheckAt?`${new Date(delivery.backgroundCheckAt).toLocaleString('zh-CN')} · ${briefCheckLabel(delivery.backgroundResult)}`:'尚无记录（本版开始记录）'}</small>}{delivery?.last_day&&<small>最近提交提醒：{delivery.last_day}（不代表已经显示横幅）</small>}</div>}
  <div className="button-row"><button className="text-button" disabled={!service?.enabled||busy} onClick={()=>void perform(async()=>{if(native)await NativeBriefs.test();else await api('brief-test',{deviceId});setMessage('测试通知已提交，不消耗 AI 额度');})}>发送测试通知</button>{native&&<button className="text-button" onClick={()=>void perform(()=>NativeBriefs.openSettings())}>系统通知设置</button>}<button className="text-button" disabled={!user||busy} onClick={()=>void perform(async()=>{await sync(true);await check();})}><RefreshCw size={15}/>检查状态</button></div>
  {native&&!!delivery?.reminderAttemptAt&&<small>最近定时执行：{new Date(delivery.reminderAttemptAt).toLocaleString('zh-CN')} · {({posted:'已提交通知',blocked:'通知权限未允许',failed:'提交通知失败',already_notified:'当天已提醒，未重复发送',disabled:'提醒已关闭或登记失效',stale_alarm:'旧安排，未发送'} as Record<string,string>)[delivery.reminderAttemptResult??'']??'已执行'}</small>}
  {native&&!!delivery?.reminderFiredAt&&<small>最近定时提醒提交：{new Date(delivery.reminderFiredAt).toLocaleString('zh-CN')}（是否弹窗取决于系统通知设置）</small>}
  <small>{native?'到点提醒由此手机安排，云端简报仍定期检查；断网时无法取得其他设备修改的时间或开关。vivo 请允许 IdeaC 通知和自启动；强行停止应用、关机或系统限制仍可能阻止提醒。':'系统省电、勿扰模式或断网可能延迟提醒。'}</small>
  </details>
  </>}
  {busy&&<p role="status">正在处理…</p>}{message&&<p role="status" className="brief-success">{message}</p>}{syncError&&<p className="error-text">{syncError}</p>}{error&&<p role="alert" className="error-text">{error}</p>}
 </section>;
}


