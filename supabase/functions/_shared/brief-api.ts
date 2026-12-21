import {z} from 'zod';
import {headers,publicError} from './http.ts';
import {briefDue,briefPreview,briefTime} from './brief.ts';
import {dayInShanghai} from './jobs.ts';
import {deviceDigest,newDeviceToken,subscriptionSchema,sendBriefPush} from './brief-push.ts';
import {BriefStore,type BriefDevice} from './brief-store.ts';
import type {Env} from './providers.ts';
const schema=z.discriminatedUnion('action',[
 z.object({action:z.literal('brief-status'),deviceId:z.uuid().optional()}),
 z.object({action:z.literal('brief-register'),deviceId:z.uuid(),kind:z.enum(['web','android']),subscription:subscriptionSchema.optional(),preview:z.boolean().default(false)}),
 z.object({action:z.literal('brief-disable'),deviceId:z.uuid()}),
 z.object({action:z.literal('brief-test'),deviceId:z.uuid()}),
 z.object({action:z.literal('brief-poll')}),z.object({action:z.literal('brief-revoke')})
]);
type Auth=(token:string)=>Promise<string|null>;
export function createBriefApi(env:Env,auth:Auth,store:BriefStore,push=sendBriefPush){
 return async(req:Request)=>{
  let cors:Record<string,string>;try{cors=headers(req,env);}catch{return new Response('Forbidden',{status:403});}
  if(req.method==='OPTIONS')return new Response(null,{status:204,headers:cors});if(req.method!=='POST')return new Response('Method not allowed',{status:405,headers:cors});
  const reply=(data:unknown,status=200)=>Response.json(data,{status,headers:cors});
  try{
   const token=(req.headers.get('Authorization')??'').replace(/^Bearer /,'');if(!token)return reply({error:'请先登录'},401);
   const text=await req.text();if(text.length>6000)return reply({error:'请求过大'},413);const input=schema.parse(JSON.parse(text));
   if(/^ideac_brief_[A-Za-z0-9_-]{43}$/.test(token)){
    if(!['brief-poll','brief-revoke'].includes(input.action))return reply({error:'设备凭据仅可读取简报'},403);
    const device=await store.token(await deviceDigest(token));if(!device)return reply({error:'请打开 IdeaC 重新开启通知'},401);
    if(input.action==='brief-revoke'){await store.patch(device.id,device.owner_id,{enabled:false});return reply({ok:true});}
    const settings=await store.settings(device.owner_id),now=new Date(),day=dayInShanghai(now);
    const marketEnabled = env.MARKET_ENABLED === 'true';
    const marketKey = marketEnabled ? await store.market(device.owner_id).catch(() => undefined) : undefined;
    if(!briefDue(settings,now))return reply({marketKey,ready:false,time:briefTime(settings),enabled:settings.dailyBrief,nextCheckSeconds:3600});
    const brief=await store.latest(device.owner_id,day);if(!brief)return reply({marketKey,ready:false,time:briefTime(settings),enabled:true,nextCheckSeconds:600});
    return reply({marketKey,ready:true,time:briefTime(settings),day,id:brief.id,title:'IdeaC · 每日简报',body:device.preview?briefPreview(brief.payload.content,brief.payload.ideaIds):'今天的想法简报已准备好，点开看看下一步。',nextCheckSeconds:3600});
   }
   const owner=await auth(token);if(!owner)return reply({error:'登录已过期，请重新登录'},401);
   if(input.action==='brief-poll'||input.action==='brief-revoke')return reply({error:'此接口需要通知设备凭据'},403);
   const device=input.deviceId?await store.device(input.deviceId):null;if(device&&device.owner_id!==owner)return reply({error:'通知设备不属于当前账号'},403);
   if(input.action==='brief-status'){const lastSeen=await store.health();return reply({enabled:!!device?.enabled&&Date.parse(device.expires_at)>Date.now(),kind:device?.kind,preview:device?.preview??false,expiresAt:device?.expires_at??null,publicKey:env.BRIEF_VAPID_PUBLIC_KEY??null,webPush:!!(env.BRIEF_VAPID_PUBLIC_KEY&&env.BRIEF_VAPID_PRIVATE_KEY),lastSeen:lastSeen??null,scheduler:!!lastSeen&&Date.now()-Date.parse(lastSeen)<900000});}
   if(input.action==='brief-disable'){if(device)await store.patch(device.id,owner,{enabled:false});return reply({ok:true});}
   if(input.action==='brief-test'){
    if(!device?.enabled||device.kind!=='web'||!device.subscription)return reply({error:'请先在此设备开启通知'},400);
    if(Date.parse(device.next_attempt_at)>Date.now())return reply({error:'请稍后再发测试通知'},429);
    await store.patch(device.id,owner,{next_attempt_at:new Date(Date.now()+60000).toISOString()});await push(device.subscription,{title:'IdeaC 通知已连接',body:'这是测试通知，不调用 AI。每日简报会按你设置的时间提醒。',day:'test'},env);return reply({ok:true});
   }
   if(input.kind==='web'&&!input.subscription)return reply({error:'缺少此设备的通知订阅'},400);
   if(input.kind==='web'&&(!env.BRIEF_VAPID_PUBLIC_KEY||!env.BRIEF_VAPID_PRIVATE_KEY))return reply({error:'iPad 通知服务尚未启用'},503);
   const deviceToken=input.kind==='android'?newDeviceToken():null;
   const next:BriefDevice={id:input.deviceId,owner_id:owner,kind:input.kind,subscription:input.kind==='web'?input.subscription!:null,token_hash:deviceToken?await deviceDigest(deviceToken):null,preview:input.preview,enabled:true,last_day:device?.last_day??null,next_attempt_at:new Date().toISOString(),expires_at:new Date(Date.now()+180*86400000).toISOString()};
   await store.save(next);return reply({ok:true,deviceToken,expiresAt:next.expires_at});
  }catch(error){return reply({error:error instanceof z.ZodError?'通知请求格式无效':publicError(error)},error instanceof z.ZodError?400:502);}
 };
}
