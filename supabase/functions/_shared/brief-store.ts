import type {SupabaseClient} from '@supabase/supabase-js';
import {defaultSettings,payloadSchemas,SETTINGS_ID,type Settings,type RecordEnvelope} from './domain.ts';
import type {PushSubscriptionData} from './brief-push.ts';
export type BriefDevice={id:string;owner_id:string;kind:'web'|'android';subscription:PushSubscriptionData|null;token_hash:string|null;preview:boolean;enabled:boolean;last_day:string|null;next_attempt_at:string;expires_at:string};
export class BriefStore {
 constructor(readonly client:SupabaseClient){}
 async market(owner:string){
  const {data,error}=await this.client.from('market_history').select('id,unread').eq('owner_id',owner).not('observed->events->0','is',null).order('created_at',{ascending:false}).limit(1).maybeSingle();
  return error||!data?.unread?undefined:data.id as string|undefined;
 }
 async settings(owner:string):Promise<Settings>{const {data,error}=await this.client.from('records').select('payload').eq('owner_id',owner).eq('id',SETTINGS_ID).eq('deleted',false).maybeSingle();if(error)throw new Error('无法读取简报设置');return data?payloadSchemas.settings.parse(data.payload):defaultSettings;}
 async health(){const {data,error}=await this.client.from('brief_runtime').select('last_seen').eq('id',1).maybeSingle();if(error)throw new Error('简报后台尚未启用');return data?.last_seen as string|undefined;}
 async device(id:string){const {data,error}=await this.client.from('brief_devices').select('*').eq('id',id).maybeSingle();if(error)throw new Error('通知服务尚未启用');return data as BriefDevice|null;}
 async token(hash:string){const {data,error}=await this.client.from('brief_devices').select('*').eq('token_hash',hash).eq('kind','android').eq('enabled',true).gt('expires_at',new Date().toISOString()).maybeSingle();if(error)throw new Error('通知服务暂时不可用');return data as BriefDevice|null;}
 async save(device:BriefDevice){const {error}=await this.client.rpc('register_brief_device',{p_device:device});if(error)throw new Error('无法保存通知设备，请关闭不再使用的设备通知后重试');}
 async patch(id:string,owner:string,value:Partial<BriefDevice>){const {error}=await this.client.from('brief_devices').update(value).eq('id',id).eq('owner_id',owner);if(error)throw new Error('无法更新通知设备');}
 async latest(owner:string,day:string){const {data,error}=await this.client.from('records').select('*').eq('owner_id',owner).eq('kind','brief').eq('deleted',false).eq('payload->>day',day).order('updated_at',{ascending:false}).limit(1);if(error)throw new Error('无法读取每日简报');const row=data?.[0];if(!row)return null;return {id:row.id,kind:'brief',payload:payloadSchemas.brief.parse(row.payload),version:row.version,createdAt:row.created_at,updatedAt:row.updated_at,deleted:false} as RecordEnvelope<'brief'>;}
}
