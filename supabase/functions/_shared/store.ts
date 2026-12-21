import {creativeSnapshot} from './creative-research-store.ts';
import {observationSchema} from './market-contract.ts';
import type {ResearchHistory} from './agent-tools.ts';
import type { SupabaseClient } from '@supabase/supabase-js';
import { parseRecord,payloadSchemas,SETTINGS_ID,type Kind,type Payloads,type RecordEnvelope } from './domain.ts';
import type { ResearchStore } from './service.ts';
import { dayInShanghai } from './jobs.ts';
export class SupabaseStore implements ResearchStore{
 constructor(private client:SupabaseClient,readonly owner:string,private scope?:string,private revision?:string){}
 async list(){const result:RecordEnvelope[]=[];let last='';for(;;){let query=this.client.from('records').select('*').eq('owner_id',this.owner).order('id').limit(500);if(last)query=query.gt('id',last);const {data,error}=await query;if(error)throw new Error('读取云端记录失败');for(const r of data)result.push(parseRecord({id:r.id,kind:r.kind,payload:r.payload,version:r.version,deleted:r.deleted,createdAt:r.created_at,updatedAt:r.updated_at}));if(data.length<500)break;last=data[data.length-1].id;}return result;}
 async settingsForSearch(){
  const {data,error}=await this.client.from('records').select('payload').eq('owner_id',this.owner)
   .eq('kind','settings').eq('id',SETTINGS_ID).eq('deleted',false).maybeSingle();
  if(error||!data)return undefined;
  return payloadSchemas.settings.safeParse(data.payload).data;
 }
 async history(ideaId:string):Promise<ResearchHistory>{
  // Only completed snapshots for the authenticated owner and one active idea.
  const [research,market]=await Promise.all([
   this.client.from('creative_research_jobs').select('*').eq('owner_id',this.owner).eq('idea_id',ideaId).eq('status','done').order('updated_at',{ascending:false}).limit(1).maybeSingle(),
   this.client.from('market_history').select('created_at,observed').eq('owner_id',this.owner).eq('idea_id',ideaId).order('created_at',{ascending:false}).limit(1).maybeSingle()
  ]);
  const history:ResearchHistory={incomplete:!!research.error||!!market.error};
  if(research.data){
   try{history.job=creativeSnapshot(research.data);}catch{history.incomplete=true;}
  }
  if(market.data){
   const observed=observationSchema.safeParse(market.data.observed);
   if(observed.success)history.market={at:market.data.created_at,observed:observed.data};
   else history.incomplete=true;
  }
  return history;
 }
 async put<K extends Kind>(kind:K,payload:Payloads[K],id:string){
  const clean=payloadSchemas[kind].parse(payload);
  const {data,error}=await this.client.rpc('mutate_record',{p_owner:this.owner,p_operation:{opId:id,id,kind,payload:clean,baseVersion:0,deleted:false}});
  if(error){
   // A retry may regenerate different wording for a completed deterministic output. Keep the first committed output.
   const {data:old}=await this.client.from('records').select('*').eq('owner_id',this.owner).eq('id',id).maybeSingle();
   if(old)return parseRecord({id:old.id,kind:old.kind,payload:old.payload,version:old.version,deleted:old.deleted,createdAt:old.created_at,updatedAt:old.updated_at});
   throw new Error('保存研究结果失败，请重试');
  }
  return parseRecord(data.record);
 }
 async researchSlot(legacyLimit:number){
  if(this.scope==='personal'){
   const {data,error}=await this.client.rpc('reserve_chat_key',{p_owner:this.owner,p_revision:this.revision});
   if(error)throw new Error('个人 AI 用量检查失败，请稍后重试。');
   if(!data)throw new Error('个人 AI 密钥已变更或今日 10 次已用完，北京时间 00:00 恢复。');
   return;
  }
  if(this.scope==='community'){
   if(!await this.reserve(Math.min(legacyLimit,10)))throw new Error('今日公共 AI 次数已用完，北京时间 00:00 恢复。');
   return;
  }
  const {data,error}=await this.client.rpc('research_slot',{p_owner:this.owner});
  // An older project has reserve_call but no research_slot. Permission errors,
  // temporary failures and real throttles must never take this compatibility path.
  if(error?.code==='PGRST202'&&/\bresearch_slot\b/.test(error.message)){
   if(!await this.reserve(legacyLimit))throw new Error('已达到今日 AI 调用上限，明天或调整预算后再试');
   return;
  }
  if(error)throw new Error('研究限流服务暂未就绪，请稍后重试');
  if(!data)throw new Error('短时间内请求较多，请稍后再试');
 }
 async reserve(limit:number){const {data,error}=await this.client.rpc('reserve_call',{p_owner:this.owner,p_limit:limit});if(error)throw new Error('调用预算检查失败');return data===true;}
 async available(limit:number){const {data,error}=await this.client.from('call_usage').select('calls').eq('owner_id',this.owner).eq('day',dayInShanghai()).maybeSingle();if(error)throw new Error('调用预算检查失败');return (data?.calls??0)<limit;}
}
