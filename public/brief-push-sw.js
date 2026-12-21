/* Loaded by the PWA service worker; notification payloads are display data only. */
self.addEventListener('push',event=>{
 let data={};try{data=event.data?.json()??{};}catch{/* Use a safe visible fallback. */}
 event.waitUntil((async()=>{
 if(data.deviceId || data.kind==='market'){
  if(!data.deviceId || typeof data.deviceId!=='string')return;
  const binding=await self.caches?.open('ideac-notification-binding');
  const device=await binding?.match('/__ideac-active-device');
  if(!device||await device.text()!==data.deviceId)return;
 }
 if(data.kind==='market'){
  return self.registration.showNotification('IdeaC · 市场变化',{body:'你关注的指标有更新，打开消息中心查看。',icon:'/icon-192.png',tag:'ideac-market',renotify:false});
 }
 const day=typeof data.day==='string'&&/^(\d{4}-\d{2}-\d{2}|test)$/.test(data.day)?data.day:'latest';
 // Old cloud workers also send a dated brief. Keep generation wording on the
 // device so updating the website does not require a new cloud deployment.
 const title=day==='test'?'每日简报通知测试':day==='latest'?'IdeaC · 每日简报':'今日每日简报已生成';
 const body=data.deviceId&&typeof data.body==='string'?data.body.slice(0,240):'你的简报已更新，点开查看。';
 return self.registration.showNotification(title,{body,icon:'/icon-192.png',badge:'/icon-192.png',tag:'ideac-brief-'+day,renotify:false,data:{day}});
 })());
});
self.addEventListener('notificationclick',event=>{
 event.notification.close();
 const target=new URL('/?view=briefs',self.location.origin).href;
 event.waitUntil(self.clients.matchAll({type:'window',includeUncontrolled:true}).then(async clients=>{
  const current=clients.find(client=>new URL(client.url).origin===self.location.origin);
  if(current){await current.focus();current.postMessage({type:'ideac:open-briefs'});return;}
  await self.clients.openWindow(target);
 }));
});
