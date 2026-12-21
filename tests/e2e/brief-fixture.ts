import type {Page} from '@playwright/test';
const owner='00000000-0000-4000-8000-000000000001';
export async function fixture(page:Page,permission:'granted'|'denied'='granted',initiallyEnabled=false){
 const user={id:owner,email:'brief@example.test',aud:'authenticated',role:'authenticated',app_metadata:{provider:'email'},user_metadata:{},created_at:new Date().toISOString()};
 const token=[{alg:'HS256',typ:'JWT'},{sub:owner,role:'authenticated',exp:Math.floor(Date.now()/1000)+3600},'fixture'].map(v=>Buffer.from(typeof v==='string'?v:JSON.stringify(v)).toString('base64url')).join('.');
 await page.addInitScript(({session,permission})=>{
  localStorage.setItem('sb-demo-auth-token',JSON.stringify(session));
  Object.defineProperty(navigator,'standalone',{value:true,configurable:true});
  const checks:boolean[]=[];(window as unknown as {briefPermissionChecks:boolean[]}).briefPermissionChecks=checks;
  Object.defineProperty(window,'Notification',{value:class {static permission=permission;static requestPermission(){checks.push(navigator.userActivation.isActive);return Promise.resolve(permission);}},configurable:true});
  Object.defineProperty(window,'PushManager',{value:class {},configurable:true});
  let subscribed=false;const subscription={toJSON:()=>({endpoint:'https://web.push.apple.com/fixture',keys:{p256dh:'fixture',auth:'fixture'}}),unsubscribe:async()=>{subscribed=false;return true;}};
  const registration={pushManager:{getSubscription:async()=>subscribed?subscription:null,subscribe:async()=>{subscribed=true;return subscription;}},getNotifications:async()=>[]};
  Object.defineProperty(navigator.serviceWorker,'ready',{get:()=>Promise.resolve(registration)});
  Object.defineProperty(navigator.serviceWorker,'getRegistration',{value:async()=>registration});
 },{session:{access_token:token,refresh_token:'fixture-only',expires_at:Math.floor(Date.now()/1000)+3600,expires_in:3600,token_type:'bearer',user},permission});
 const actions:string[]=[];let enabled=initiallyEnabled;let rows:Record<string,unknown>[]=[];
 await page.routeWebSocket(/wss:\/\/.*/,socket=>socket.close());
 await page.route('https://demo.supabase.invalid/**',async route=>{
  const path=new URL(route.request().url()).pathname;
  if(path.endsWith('/user'))return route.fulfill({json:user});
  if(path.endsWith('/logout'))return route.fulfill({status:204});
  if(path==='/rest/v1/records')return route.fulfill({json:rows});
  if(path.endsWith('/mutate_record')){const op=route.request().postDataJSON().p_operation,record={...op,version:op.baseVersion+1,updatedAt:new Date().toISOString()};rows=[{...record,created_at:op.createdAt,updated_at:record.updatedAt}];return route.fulfill({json:{status:'applied',record}});}
  if(path.endsWith('/briefs')){const data=route.request().postDataJSON();actions.push(data.action);if(data.action==='brief-register')enabled=true;if(data.action==='brief-disable')enabled=false;return route.fulfill({json:data.action==='brief-status'?{enabled,preview:false,webPush:true,scheduler:true,publicKey:'B'.repeat(87)}:{ok:true}});}
  return route.fulfill({status:400,json:{error:'Unexpected fixture request'}});
 });return {actions,rows:()=>rows};
}
