import type {SupabaseClient} from '@supabase/supabase-js';
import {evidenceSchema,researchSnapshotSchema,type ResearchSnapshot} from './creative-research-contract.ts';
import {researchQueries,type CreativeJob,type CreativeLedger,type CreativePatch} from './creative-research-engine.ts';
export function creativeSnapshot(row:Record<string,unknown>):ResearchSnapshot{return researchSnapshotSchema.parse({id:row.id,ideaId:row.idea_id,status:row.status,depth:row.depth,stage:row.stage,createdAt:row.created_at,updatedAt:row.updated_at,error:row.error,plan:row.plan,sources:row.sources,analysis:row.analysis,limitations:row.limitations,fingerprint:row.fingerprint});}
export class CreativeStore{
 constructor(private client:SupabaseClient,private hardLimit=100){}
 async claim():Promise<CreativeJob|null>{
  const result=await this.client.rpc('claim_creative_research');if(result.error)throw new Error('Research queue unavailable');
  const row=result.data?.[0];if(!row)return null;
  const steps=await this.client.from('creative_research_steps').select('step_key').eq('owner_id',row.owner_id).eq('job_id',row.id).eq('state','done');if(steps.error)throw new Error('Research checkpoints unavailable');
  return {...row,steps:steps.data.map(s=>s.step_key)} as CreativeJob;
 }
 ledger(job:CreativeJob):CreativeLedger{
  const rpc=async(name:string,args:Record<string,unknown>)=>{const result=await this.client.rpc(name,{p_job:job.id,p_lease:job.lease_token,...args});if(result.error)throw new Error(result.error.message);return result.data;};
  const stage=(step:string)=>step==='plan'?'正在理解想法、规划关键词':step==='github'?'正在搜索 GitHub · 核对 README 和许可证':step==='analysis'?'正在比较来源，整理可借鉴的方案':`正在搜索 ${job.plan?researchQueries(job.plan,job.depth)[Number(step.split(':')[1])]?.match(/site:(\S+)/)?.[1]??'公开网页':'公开网页'}`;
  const cached=async(kind:string,query:string)=>{
   const recent=await this.client.from('creative_research_steps').select('result,created_at,creative_research_jobs!inner(depth,idea_id,owner_id)')
    .eq('owner_id',job.owner_id).eq('creative_research_jobs.owner_id',job.owner_id).eq('creative_research_jobs.idea_id',job.idea_id)
    .eq('creative_research_jobs.depth',job.depth).eq('state','done').eq('kind',kind==='index'?'web':kind)
    .eq('result->>query',query).gt('created_at',new Date(Date.now()-900000).toISOString()).order('created_at',{ascending:false}).limit(1).maybeSingle();
   const row=recent.data?.result;
   if(recent.error||!row||!row.sources?.length||(kind!=='github'&&row.provider!==kind))return null;
   const parsed=evidenceSchema.array().safeParse(row.sources);
   if(!parsed.success||parsed.data.some(s=>Date.parse(s.checkedAt)<Date.now()-900000))return null;
   return {sources:parsed.data,limitations:[...(row.limitations??[]),'相同查询沿用本账号本想法最近 15 分钟内的来源，时间保留原始记录。']};
  };
  const defer=async()=>{
   const {error}=await this.client.rpc('defer_creative',{p_job:job.id,p_lease:job.lease_token});
   if(!error)return;
   // Existing deployments without the optional deferred queue must release the lease.
   if(error.code==='PGRST202'&&/\bdefer_creative\b/.test(error.message)){
    await rpc('fail_creative_research',{p_error:'服务商限流或免费额度暂不可用，请稍后重试。'});
    return;
   }
   throw new Error(error.message);
  };
  return {cached,defer,begin:(step,kind)=>rpc('begin_creative_step',{p_step:step,p_kind:kind,p_hard_limit:this.hardLimit,p_stage:stage(step)}),commit:async(step,result,patch:CreativePatch)=>{await rpc('commit_creative_step',{p_step:step,p_result:result,p_patch:patch});},fail:async error=>{await rpc('fail_creative_research',{p_error:error});}};
 }
}
