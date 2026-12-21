import webpush from 'web-push';
import {z} from 'zod';
import type {Env} from './providers.ts';
export function safePushEndpoint(value:string){try{const u=new URL(value),h=u.hostname;return u.protocol==='https:'&&!u.username&&!u.password&&(!u.port||u.port==='443')&&(h==='fcm.googleapis.com'||h==='updates.push.services.mozilla.com'||h.endsWith('.push.apple.com')||h.endsWith('.notify.windows.com'));}catch{return false;}}
export const subscriptionSchema=z.object({endpoint:z.string().max(2048).refine(safePushEndpoint,'不支持此通知服务地址'),keys:z.object({p256dh:z.string().regex(/^[A-Za-z0-9_-]{87}={0,2}$/),auth:z.string().regex(/^[A-Za-z0-9_-]{22}={0,2}$/)})});
export type PushSubscriptionData=z.infer<typeof subscriptionSchema>;
export async function sendBriefPush(subscription:PushSubscriptionData,payload:{title:string;body:string;day:string;kind?:'market';deviceId?:string},env:Env){
 const input=subscriptionSchema.parse(subscription);
 if(!(env.BRIEF_VAPID_SUBJECT||env.SUPABASE_URL)||!env.BRIEF_VAPID_PUBLIC_KEY||!env.BRIEF_VAPID_PRIVATE_KEY)throw new Error('通知服务尚未配置');
 return webpush.sendNotification(input,JSON.stringify(payload),{vapidDetails:{subject:env.BRIEF_VAPID_SUBJECT||env.SUPABASE_URL!,publicKey:env.BRIEF_VAPID_PUBLIC_KEY,privateKey:env.BRIEF_VAPID_PRIVATE_KEY},TTL:3600,urgency:'normal',timeout:12000,contentEncoding:'aes128gcm',topic:payload.kind==='market'?'ideac-market':'ideac-daily-brief'});
}
export async function deviceDigest(token:string){const bytes=await crypto.subtle.digest('SHA-256',new TextEncoder().encode(token));return [...new Uint8Array(bytes)].map(b=>b.toString(16).padStart(2,'0')).join('');}
export function newDeviceToken(){const bytes=crypto.getRandomValues(new Uint8Array(32));return 'ideac_brief_'+btoa(String.fromCharCode(...bytes)).replace(/\+/g,'-').replace(/\//g,'_').replace(/=+$/,'');}
