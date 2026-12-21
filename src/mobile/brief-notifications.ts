import {Capacitor,registerPlugin} from '@capacitor/core';
import {iosBriefs,reconcileIOSOwner} from './ios-briefs';
export type BriefNativeStatus={clockRegistered?:boolean;reminderLocked?:boolean;probeLocked?:boolean;standbyGapBefore?:number;standbyGapAt?:number;standbyGapMs?:number;reminderExpectedAt?:number;reminderSource?:string;standbyEnabled?:boolean;standbyRunning?:boolean;standbyResult?:string;standbyTickAt?:number;batteryUnrestricted?:boolean;appVersion?:string;probeAt?:number;probeHandledAt?:number;probeResult?:string;reminderAttemptAt?:number;reminderAttemptResult?:string;permission:'granted'|'denied'|'prompt';enabled:boolean;bannerReady?:boolean;owner?:string;deviceId?:string;time?:string;jobScheduled?:boolean;backgroundRestricted?:boolean;lastCheckAt?:number;lastResult?:string;lastSource?:string;last_day?:string;backgroundCheckAt?:number;backgroundResult?:string;exactReminderAllowed?:boolean;reminderScheduled?:boolean;reminderAt?:number;reminderExact?:boolean;reminderError?:string;reminderFiredAt?:number};
export const NativeBriefs=registerPlugin<{
 status():Promise<BriefNativeStatus>;requestPermission():Promise<{permission:BriefNativeStatus['permission']}>;
 configure(o:{owner:string;deviceId:string;token:string;time:string;enabled:boolean;expiresAt:number}):Promise<void>;
 updateTime(o:{owner:string;time:string;enabled:boolean;cloudPending:boolean}):Promise<void>;
 setStandby(o:{enabled:boolean;owner:string}):Promise<BriefNativeStatus>;openBatterySettings():Promise<void>;openReminderSettings():Promise<BriefNativeStatus|void>;openBackgroundSettings():Promise<void>;testLater():Promise<BriefNativeStatus>;cancelTest():Promise<BriefNativeStatus>;
 checkNow(o:{owner:string;automatic?:boolean}):Promise<BriefNativeStatus>;
 disable():Promise<void>;test():Promise<void>;openSettings():Promise<void>;pendingOpen():Promise<{open:boolean}>;
}>('IdeaCBriefs');
export const androidBriefs=()=>Capacitor.getPlatform()==='android';
const key=(owner:string)=>`ideac:brief-device:${owner}`;
export function briefDeviceId(owner:string){let id=localStorage.getItem(key(owner));if(!id){id=crypto.randomUUID();localStorage.setItem(key(owner),id);}return id;}
let lifecycle=Promise.resolve();
export function briefLifecycleReady(){return lifecycle;}
export function syncNativeBriefSchedule(owner:string,time:string,enabled:boolean,cloudPending:boolean){
 lifecycle=lifecycle.catch(()=>{}).then(async()=>{if(!androidBriefs())return;const state=await NativeBriefs.status();if(state.owner===owner&&state.enabled)await NativeBriefs.updateTime({owner,time,enabled,cloudPending});});
 return lifecycle;
}
export async function checkNativeBrief(owner:string,automatic=false){
 await lifecycle;const state=await NativeBriefs.status();
 if(state.owner!==owner||!state.enabled)return state;
 return NativeBriefs.checkNow({owner,automatic});
}
export function briefCheckLabel(result?:string){return ({checking:'正在连接简报服务…',schedule_changed:'提醒设置已更改，将按新设置检查。',notified:'今日简报提醒已交给系统；是否弹窗还取决于系统通知设置。',already_notified:'今日提醒已提交过，未重复发送。',waiting:'连接正常，今天的简报尚未就绪或未到提醒时间。',brief_disabled:'云端每日简报未开启。',expired:'通知登记已失效，请重新开启此设备通知。',permission_blocked:'系统通知权限未允许。',connection_failed:'连接未完成，下次会重试；可点“检查今日简报”立即重试。',interrupted:'上次检查被系统中断，将在下次重试。',invalid_response:'简报响应未能识别，请重试。'} as Record<string,string>)[result??'']??'尚无检查记录';}
export function reconcileBriefOwner(owner:string|null){
 lifecycle=lifecycle.catch(()=>{}).then(async()=>{
  if(iosBriefs()){await reconcileIOSOwner(owner);return;}
  if(androidBriefs()){const state=await NativeBriefs.status();if(state.owner&&state.owner!==owner)await NativeBriefs.disable();return;}
  // This origin-local binding contains only the random subscription ID. Clear it before any network request.
  const binding=await globalThis.caches?.open('ideac-notification-binding').catch(()=>undefined);
  if(binding){
   if(owner)await binding.put('/__ideac-active-device',new Response(briefDeviceId(owner)));
   else await binding.delete('/__ideac-active-device');
  }
  const previous=localStorage.getItem('ideac:brief-account');if(previous&&previous!==owner){const reg=await navigator.serviceWorker?.getRegistration();await (await reg?.pushManager?.getSubscription())?.unsubscribe();for(const note of await reg?.getNotifications?.()??[])note.close();localStorage.removeItem(key(previous));}
  if(owner)localStorage.setItem('ideac:brief-account',owner);else localStorage.removeItem('ideac:brief-account');
 });return lifecycle;
}
export function webNotificationSupport(){
 const ipad=/iPad|iPhone|iPod/.test(navigator.userAgent)||(navigator.platform==='MacIntel'&&navigator.maxTouchPoints>1);
 const installed=matchMedia('(display-mode: standalone)').matches||(navigator as Navigator&{standalone?:boolean}).standalone===true;
 if(ipad&&!installed)return '请先在 Safari 分享菜单选择“添加到主屏幕”，再从桌面图标打开并开启通知。';
 if(!('Notification' in window)||!('PushManager' in window)||!('serviceWorker' in navigator))return '当前浏览器不支持系统通知，请使用新版 Safari 主屏幕应用或安卓安装包。';
 return '';
}
export async function subscribeBrief(publicKey:string){
 // Permission is requested directly from the user's click, before network work.
 const permission=await Notification.requestPermission();if(permission!=='granted')throw new Error('系统通知未获允许，请到系统设置中允许 IdeaC 通知。');
 await lifecycle;const registration=await navigator.serviceWorker.ready;
 const current=await registration.pushManager.getSubscription();if(current)return current;
 const padded=publicKey.replace(/-/g,'+').replace(/_/g,'/');const binary=atob(padded),bytes=Uint8Array.from(binary,c=>c.charCodeAt(0));
 return registration.pushManager.subscribe({userVisibleOnly:true,applicationServerKey:bytes});
}
export async function unsubscribeBrief(){if(androidBriefs()){await NativeBriefs.disable();return;}const registration=await navigator.serviceWorker?.getRegistration();await (await registration?.pushManager?.getSubscription())?.unsubscribe();}

