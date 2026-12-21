import {runIdeaAgent} from './agent.ts';
import type {ReadHistory} from './agent-tools.ts';
import {briefPrompt} from './brief.ts';
import {analyseSavedIdea} from './insight.ts';
import {presentAIText} from './ai-presentation.ts';
import { z } from 'zod';
import { defaultSettings,ofKind,payloadSchemas,SETTINGS_ID,type Kind,type Payloads,type RecordEnvelope,type Settings } from './domain.ts';
import { AIProvider,searchSources,type Env,type Fetcher } from './providers.ts';
import { candidates,ideaContext,researchPrompt,validateAnswer,validateQueries,validateRelations,validateResearch } from './research.ts';
import { dayInShanghai,monitorFingerprint,shouldAlert,stableId } from './jobs.ts';
import {chatPrompt,prepareChatContext} from './chat.ts';

export interface ResearchStore{
 readonly owner?:string;
 list():Promise<RecordEnvelope[]>;
 history?:ReadHistory;
 settingsForSearch?():Promise<Pick<Settings,'chat'|'researchConsent'|'dailyCalls'>|undefined>;
 put<K extends Kind>(kind:K,payload:Payloads[K],id:string):Promise<RecordEnvelope>;
 researchSlot?(legacyLimit:number):Promise<void>;
 reserve(limit:number):Promise<boolean>;
 available(limit:number):Promise<boolean>;
}
// Edge instances may receive two copies of one request. Only coalesce within an
// authenticated owner, and drop settled promises. Durable dedupe uses the record id.
const liveChats=new Map<string,Promise<void>>();
export class ResearchService {
 private localChats=new Map<string,Promise<void>>();
 constructor(private store:ResearchStore,private ai:AIProvider,private env:Env,private request:Fetcher=fetch){}
 insight(ideaId:string,fingerprint:string){return analyseSavedIdea(this.store,(settings,prompt,input)=>this.complete(settings,prompt,input),ideaId,fingerprint);}
 private async context(){const records=await this.store.list();const settings=ofKind(records,'settings').find(r=>r.id===SETTINGS_ID&&!r.deleted)?.payload??defaultSettings;const ideas=ofKind(records,'idea').filter(r=>!r.deleted&&r.payload.status!=='abandoned');return {records,settings,ideas};}
 private async complete(settings:Settings,prompt:string,input:unknown,interactive=false){
  const limit=Math.min(settings.dailyCalls,Number(this.env.HARD_DAILY_CALLS)||100);
  if((interactive||this.env.AI_SCOPE==='community')&&this.store.researchSlot)await this.store.researchSlot(limit);
  else if(!await this.store.reserve(limit))throw new Error('已达到今日 AI 调用上限，明天或调整预算后再试');
  return this.ai.complete(prompt,JSON.stringify(input),settings.model||undefined);
 }
 async image(src:string,context:string){
  const {settings}=await this.context();if(!settings.chat)throw new Error('对话模式已关闭，请开启后识别图片');
  if(!await this.store.reserve(Math.min(settings.dailyCalls,Number(this.env.HARD_DAILY_CALLS)||100)))throw new Error('已达到今日 AI 调用上限，明天或调整预算后再试');
  return this.ai.describeImage(src,context);
 }
 chat(question:string,ideaId:string|null,threadId:string,requestId:string){
  const inflight=this.store.owner?liveChats:this.localChats;
  const key=(this.store.owner??'local')+':'+requestId;
  const current=inflight.get(key);
  if(current)return current;
  const pending=this.runChat(question,ideaId,threadId,requestId).finally(()=>inflight.delete(key));
  inflight.set(key,pending);
  return pending;
 }
 private async runChat(question:string,ideaId:string|null,threadId:string,requestId:string){
  const {records,settings,ideas}=await this.context();if(!settings.chat)throw new Error('对话模式已关闭');
  const answerId=await stableId(`chat-answer:${requestId}`);if(records.some(r=>r.id===answerId))return;
  const focused=ideaId?ideas.find(i=>i.id===ideaId):null;if(ideaId&&!focused)throw new Error('想法不存在或已归档');
  const context=prepareChatContext({ideas,records,question,focusId:ideaId,threadId,profile:settings.profile});
  await this.store.put('message',{role:'user',content:question,ideaId,citations:[],threadId},await stableId(`chat-question:${requestId}`));
  const result=await runIdeaAgent({
   mode:'chat',store:this.store,settings,records,ideas,selected:context.ideas,focusId:ideaId,question,threadId,
   primaryIds:context.input.selection.primaryIdeaIds,prompt:chatPrompt,input:context.input,
   env:this.env,request:this.request,complete:(prompt,input)=>this.complete(settings,prompt,input,true)
  });
  const answer=validateAnswer(result.output,result.ideas);
  const text=presentAIText(answer.answer,result.ideas.map(i=>({id:i.id,title:i.payload.title})));
  if(!text)throw new Error('AI 暂未给出建议，请重试');
  const content=[text,...result.notices.filter(n=>!text.includes(n))].join('\n\n');
  await this.store.put('message',{role:'assistant',content,ideaId,citations:answer.citations,threadId,
    ...(result.sources.length?{sources:result.sources}:{})},answerId);
 }
 async relations(prefix:string,ideaId?:string|null,automatic=false){
  const {records,settings,ideas}=await this.context();if(automatic&&!settings.active)return;const focus=ideaId?ideas.find(r=>r.id===ideaId):null;if(ideaId&&!focus)throw new Error('想法不存在或已归档');if(ideas.length<2)return;
  const pool=focus?candidates(ideas,`${focus.payload.title} ${focus.payload.body}`):ideas.slice().sort((a,b)=>b.updatedAt.localeCompare(a.updatedAt)).slice(0,80);if(focus&&!pool.some(r=>r.id===focus.id))pool.unshift(focus);
  const known=ofKind(records,'relation').filter(r=>!r.deleted);const output=await this.complete(settings,'语义比较真实想法，寻找相似、互补、延伸、冲突或组合。返回 {relations:[{source:ID,target:ID,type:similar|complement|extend|conflict|combine,reason:中文依据和具体组合方案}]}，至多 8 条；不要重复或重新提出已拒绝的关联。没有有价值的联系时返回空数组。',{ideas:ideaContext(pool),profile:settings.profile,feedback:known.map(r=>r.payload),focus:ideaId,run:prefix});
  for(const r of validateRelations(output,pool)){
   const duplicate=known.some(k=>k.payload.type===r.type&&((k.payload.source===r.source&&k.payload.target===r.target)||(k.payload.source===r.target&&k.payload.target===r.source)));if(duplicate)continue;
   await this.store.put('relation',{...r,state:'suggested',origin:'ai'},await stableId(`relation:${[r.source,r.target].sort().join(':')}:${r.type}`));
  }
 }
 private async search(idea:RecordEnvelope<'idea'>,settings:Settings,interactive=false){
  if(!settings.researchConsent)throw new Error('尚未授权将研究关键词发送给 GitHub 与网页搜索服务，请在设置中开启。');
  const queries=validateQueries(await this.complete(settings,'为个人创意研究生成检索关键词。返回 {zh:中文搜索词,en:英文搜索词}，概括产品类型、功能和用户，不包含私人身份信息。',{idea:ideaContext([idea])},interactive));
  const result=await searchSources([queries.zh,queries.en],this.env,this.request);if(!result.sources.length)throw new Error(`没有获得可用搜索来源。${result.limitations.join(' ')}`);return result;
 }
 async research(ideaId:string,prefix:string){
  const {records,settings,ideas}=await this.context();const outputId=await stableId(`report:${prefix}`);if(records.some(r=>r.id===outputId))return;
  const idea=ideas.find(r=>r.id===ideaId);if(!idea)throw new Error('想法不存在或已归档');
  const result=await this.search(idea,settings,true);const generatedAt=new Date().toISOString();
  const output=await this.complete(settings,researchPrompt,{idea:ideaContext([idea]),profile:settings.profile,sources:result.sources,limitations:result.limitations,date:dayInShanghai()},true);
  const sections=validateResearch(output,result.sources);
  await this.store.put('report',{ideaId,title:`${idea.payload.title} · 研究报告`,sections,sources:result.sources,queries:result.queries,limitations:result.limitations,generatedAt},outputId);
 }
 async monitor(ideaId:string,prefix:string){
  const {records,settings,ideas}=await this.context();if(!settings.active)return;const monitorId=await stableId(`monitor:${prefix}`);const existing=ofKind(records,'monitor').find(r=>r.id===monitorId);
  if(existing){if(existing.payload.significant)await this.store.put('notice',{title:'一个想法出现了值得关注的变化',body:existing.payload.conclusion,ideaId,read:false,sources:existing.payload.sources},await stableId(`notice:${prefix}`));return;}
  const idea=ideas.find(r=>r.id===ideaId);if(!idea||!(idea.payload.watch||['research','paused'].includes(idea.payload.status)))return;
  const previous=ofKind(records,'monitor').filter(r=>r.payload.ideaId===ideaId&&!r.deleted).sort((a,b)=>b.createdAt.localeCompare(a.createdAt))[0];
  const result=await this.search(idea,settings),fingerprint=await monitorFingerprint(result.sources);
  const output=z.object({conclusion:z.string().min(1).max(10000),significant:z.boolean(),evidenceIds:z.array(z.string())}).parse(await this.complete(settings,'比较旧结论与当前证据，关注技术、成本、竞品、需求、政策和门槛。返回 {conclusion:中文新结论,significant:boolean,evidenceIds:来源ID[]}。只有可指出实际证据的重要变化才 significant=true；首次检索建立基线，普通措辞或星标数变化不是机会。注明截至日期、来源、旧新差别和反对依据。',{idea:ideaContext([idea]),previous:previous?.payload??null,sources:result.sources,limitations:result.limitations,date:dayInShanghai()}));
  if(output.evidenceIds.some(id=>!result.sources.some(s=>s.id===id)))throw new Error('监测引用无效');
  const changed=result.sources.filter(s=>!previous?.payload.sources.some(old=>old.url===s.url&&old.snippet===s.snippet)).map(s=>s.id);
  const significant=shouldAlert(output.significant,output.evidenceIds.filter(id=>changed.includes(id)),previous?.payload.fingerprint??'',fingerprint);
  await this.store.put('monitor',{ideaId,previous:previous?.payload.conclusion??'',conclusion:output.conclusion,significant,sources:result.sources,checkedAt:new Date().toISOString(),fingerprint},monitorId);
  if(significant)await this.store.put('notice',{title:`重新看看「${idea.payload.title}」`,body:output.conclusion,ideaId,read:false,sources:result.sources.filter(s=>output.evidenceIds.includes(s.id))},await stableId(`notice:${prefix}`));
 }
 async brief(day:string){
  const {records,settings,ideas}=await this.context();if(!settings.dailyBrief||!ideas.length)return;
  if(!/^\d{4}-\d{2}-\d{2}$/.test(day))throw new Error('简报日期无效');
  const outputId=await stableId(`brief:${day}`),existing=ofKind(records,'brief').find(r=>r.id===outputId);if(existing)return existing;
  if(this.env.AI_SCOPE!=='community'&&!await this.store.available(Math.min(settings.dailyCalls,Number(this.env.HARD_DAILY_CALLS)||100)))throw new Error('已达到今日 AI 调用上限');
  const chosen=ideas.slice().sort((a,b)=>b.updatedAt.localeCompare(a.updatedAt)).slice(0,12);
  const last=ofKind(records,'brief').filter(r=>!r.deleted).sort((a,b)=>b.createdAt.localeCompare(a.createdAt))[0];
  const input={day,profile:settings.profile.slice(0,2500),ideas:ideaContext(chosen).map(i=>({...i,body:i.body.slice(0,1500)})),previousBrief:last?.payload.content.slice(0,3000)??null};
  const result=await runIdeaAgent({
   mode:'brief',store:this.store,settings,records,ideas,selected:chosen,focusId:null,
   primaryIds:chosen.map(r=>r.id),prompt:briefPrompt,input,
   complete:(prompt,data)=>this.complete(settings,prompt,data)
  });
  const output=z.object({content:z.string().trim().min(1).max(6000),ideaIds:z.array(z.uuid()).max(12)}).parse(result.output);
  if(output.ideaIds.some(id=>!result.ideas.some(i=>i.id===id)))throw new Error('简报引用无效');
  // Closing the switch while the model is responding must suppress this day's delivery.
  const latest=await this.context();if(!latest.settings.dailyBrief)return;
  return this.store.put('brief',payloadSchemas.brief.parse({day,content:presentAIText(output.content,result.ideas.map(i=>({id:i.id,title:i.payload.title}))),ideaIds:output.ideaIds,sources:result.sources,fingerprint:await stableId(JSON.stringify(chosen.map(i=>[i.id,i.version])))}),outputId) as Promise<RecordEnvelope<'brief'>>;
 }
}
