import {Capacitor} from '@capacitor/core';
import {LocalNotifications} from '@capacitor/local-notifications';

export const iosBriefs=()=>Capacitor.getPlatform()==='ios';
const reminderID=41041;
const preference='ideac:ios-brief-owner';
let queue:Promise<unknown>=Promise.resolve();

function serialize<T>(work:()=>Promise<T>){
 const result=queue.then(work,work);
 queue=result;
 return result;
}

// Calendar triggers use the device's time zone. Recalculate on return from travel.
export function localReminderTime(time:string,now=Date.now()){
 if(!/^([01]\d|2[0-3]):[0-5]\d$/.test(time))throw new Error('请先保存提醒时间');
 const [hour,minute]=time.split(':').map(Number);
 const beijing=new Date(now+8*3600000);
 const next=Date.UTC(beijing.getUTCFullYear(),beijing.getUTCMonth(),beijing.getUTCDate(),hour-8,minute);
 const local=new Date(next>now?next:next+86400000);
 return {hour:local.getHours(),minute:local.getMinutes()};
}

async function cancel(){
 await LocalNotifications.cancel({notifications:[{id:reminderID}]});
 localStorage.removeItem(preference);
}

export function reconcileIOSOwner(owner:string|null){
 return serialize(async()=>{
  const previous=localStorage.getItem(preference);
  if(previous&&previous!==owner)await cancel();
 });
}

export function syncIOSReminder(owner:string,time:string,enabled:boolean,choice?:boolean){
 return serialize(async()=>{
  const chosen=localStorage.getItem(preference)===owner;
  if(!enabled||choice===false){
   if(chosen)await cancel();
   return false;
  }
  if(!chosen&&!choice)return false;
  const status=choice?await LocalNotifications.requestPermissions():await LocalNotifications.checkPermissions();
  if(status.display!=='granted'){
   if(chosen)await cancel();
   throw new Error('请在系统的「设置 → 通知 → IdeaC」允许通知。');
  }
  const on=localReminderTime(time);
  const pending=async()=>(await LocalNotifications.getPending()).notifications.find(item=>item.id===reminderID);
  const matches=async()=>{
   const scheduled=(await pending())?.schedule?.on;
   return scheduled?.hour===on.hour&&scheduled.minute===on.minute;
  };
  if(!await matches()){
   await LocalNotifications.schedule({notifications:[{
    id:reminderID,title:'每日简报提醒',body:'点开 IdeaC，看看今天的想法与下一步。',sound:'default',
    schedule:{on},foreground:true
   }]});
   if(!await matches())throw new Error('系统尚未登记这次提醒，请重试。');
  }
  localStorage.setItem(preference,owner);
  return true;
 });
}

export function onIOSBriefOpen(open:()=>void){
 return LocalNotifications.addListener('localNotificationActionPerformed',event=>{
  if(event.notification.id===reminderID)open();
 });
}
