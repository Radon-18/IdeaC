import {requestCloudApi} from './cloud-api-request';
import { createClient, type SupabaseClient } from '@supabase/supabase-js';
import {Capacitor} from '@capacitor/core';
import {Preferences} from '@capacitor/preferences';
import {nativeAuthStorage} from './mobile/native-auth-storage';
import { parseRecord, type PushResult, type SyncTransport, type Operation } from './domain';

export function cloudConfiguration(){
 const url=import.meta.env.VITE_SUPABASE_URL as string|undefined,key=import.meta.env.VITE_SUPABASE_ANON_KEY as string|undefined;
 if(!url||!key)return {client:null,error:null};
 try{
  if(!/^https:\/\//.test(url)&&!/^http:\/\/(localhost|127\.0\.0\.1):/.test(url))throw new Error('Supabase URL 无效');
  if(key.startsWith('sb_secret_'))throw new Error('禁止将服务端密钥配置到前端');
  if(key.split('.').length===3){const payload=JSON.parse(atob(key.split('.')[1].replace(/-/g,'+').replace(/_/g,'/'))) as {role?:string};if(payload.role==='service_role')throw new Error('禁止将 service_role 密钥配置到前端');}
  const storage=Capacitor.isNativePlatform()?nativeAuthStorage(Preferences,{getItem:k=>{try{return localStorage.getItem(k);}catch{return null;}},removeItem:k=>{try{localStorage.removeItem(k);}catch{/* Native storage remains authoritative. */}}}):undefined;
  return {client:createClient(url,key,{auth:{persistSession:true,autoRefreshToken:true,detectSessionInUrl:true,storage}}),error:null};
 }catch(error){return {client:null,error:error instanceof Error?error.message:'云端配置无效'};}
}
export const cloud=cloudConfiguration();
export function cloudTransport(client:SupabaseClient,userId:string):SyncTransport{
 async function authorization(){const {data:{session},error}=await client.auth.getSession();if(error||!session||session.user.id!==userId)throw new Error('登录账号已变化或失效，请重新登录原账号后同步；本机队列保留。');return `Bearer ${session.access_token}`;}
 function failure(stage:string,status:number,code:string){return new Error(`${stage}失败（HTTP ${status}${code?` · ${code}`:''}）。${status===401?'请重新登录。':status===0?'请检查网络后重试。':'请重试；若持续失败，请提供此错误代码。'}`);}
 return {
 async push(op:Operation){const jwt=await authorization();const {data,error,status}=await client.rpc('mutate_record',{p_operation:op}).setHeader('Authorization',jwt).abortSignal(AbortSignal.timeout(30000));if(error)throw failure('上传',status,error.code);const result=data as PushResult;if(!result||!['applied','conflict'].includes(result.status))throw new Error('上传返回格式无效，本机队列已保留。');return {status:result.status,record:parseRecord(result.record)};},
 async pull(){const records=[];let after='';for(;;){const jwt=await authorization();let q=client.from('records').select('*').eq('owner_id',userId).order('id').limit(500).setHeader('Authorization',jwt).abortSignal(AbortSignal.timeout(30000));if(after)q=q.gt('id',after);const {data,error,status}=await q;if(error)throw failure('读取云端',status,error.code);for(const r of data)records.push(parseRecord({id:r.id,kind:r.kind,payload:r.payload,version:r.version,createdAt:r.created_at,updatedAt:r.updated_at,deleted:r.deleted}));if(data.length<500)break;after=data[data.length-1].id;}return records;}
 };}

export async function callApi(action:string,payload:Record<string,unknown>={},expectedOwner?:string){
 if(!cloud.client)throw new Error('AI 服务尚未连接，请先配置 Supabase 并登录。');
 const {data:{session}}=await cloud.client.auth.getSession();if(!session)throw new Error('请先登录私人账号');
 if(expectedOwner&&session.user.id!==expectedOwner)throw new Error('账号已切换，本次建议已停止。');
 return requestCloudApi({url:import.meta.env.VITE_SUPABASE_URL,key:import.meta.env.VITE_SUPABASE_ANON_KEY,session,refresh:async()=>{const {data,error}=await cloud.client!.auth.refreshSession();return error||(expectedOwner&&data.session?.user.id!==expectedOwner)?null:data.session;}},action,payload);
}
