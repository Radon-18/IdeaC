import {expect,test} from 'vitest';
import {ResearchService,type ResearchStore} from '../supabase/functions/_shared/service';
import {AIProvider} from '../supabase/functions/_shared/providers';
import {defaultSettings,SETTINGS_ID,ofKind,type Kind,type Payloads,type RecordEnvelope} from '../supabase/functions/_shared/domain';

const id=(n:number)=>`10000000-0000-4000-8000-${String(n).padStart(12,'0')}`;
const thread=id(900),otherThread=id(901);
function idea(n:number,title:string,createdAt='2026-10-01T00:00:00.000Z'):RecordEnvelope<'idea'>{
 return {id:id(n),kind:'idea',version:1,deleted:false,createdAt,updatedAt:createdAt,
  payload:{title,body:title,tags:[],category:'生活',status:'new',position:{x:0,y:0},watch:false}};
}
function message(n:number,role:'user'|'assistant',content:string,citations:string[]=[],threadId=thread):RecordEnvelope<'message'>{
 return {...idea(n,''),kind:'message',payload:{role,content,citations,threadId,ideaId:null}};
}
function relation(n:number,source:string,target:string,deleted=false):RecordEnvelope<'relation'>{
 return {...idea(n,''),kind:'relation',deleted,payload:{source,target,type:'combine',reason:'用户不想合并',state:'rejected',origin:'ai'}};
}
class Store implements ResearchStore{
 constructor(public records:RecordEnvelope[]){}
 calls=0;
 async list(){return [...this.records];}
 async available(limit:number){return this.calls<limit;}
 async reserve(limit:number){if(this.calls>=limit)return false;this.calls++;return true;}
 async put<K extends Kind>(kind:K,payload:Payloads[K],key:string){
  const record={...idea(999,''),id:key,kind,payload} as RecordEnvelope;
  this.records.push(record);return record;
 }
}
interface SentContext{
 question:string;
 ideas:{id:string;title:string;body:string;createdAt?:string;updatedAt?:string;bodyTruncated?:boolean}[];
 history:{role:string;content:string;citations?:string[]}[];
 feedback:{source:string;target:string;reason:string}[];
 selection?:{mode:string;primaryIdeaIds:string[];scopeLimited:boolean};
}
test('AI reads notebook text while photo bytes stay out of model input',async()=>{
 const r=idea(70,'周末出行');r.payload.notes=[{id:crypto.randomUUID(),title:'预算',blocks:[{id:crypto.randomUUID(),type:'text',text:'住宿最多300元',style:'body',size:16,color:'#344965'},{id:crypto.randomUUID(),type:'image',src:'data:image/jpeg;base64,/9j/2Q==',caption:'车票'}]}];
 const result=await ask([r],'住宿预算是多少？',r.id);expect(result.serialized).toContain('住宿最多300元');expect(result.serialized).not.toContain('base64');
});
// Only the paid network boundary is substituted. Assertions inspect the real service's outgoing payload.
async function ask(records:RecordEnvelope[],question:string,focus:string|null=null,answer:unknown={answer:'先确认可用时间，再决定安排。',citations:[]}){
 let sent:SentContext|undefined,serialized='';
 const store=new Store(records);
 const provider=new AIProvider({AI_PROVIDER:'deepseek',DEEPSEEK_API_KEY:'fixture-only',DEEPSEEK_MODEL:'fixture'},async(_url,init)=>{
  const body=JSON.parse(String(init?.body));serialized=body.messages[1].content;sent=JSON.parse(serialized);
  return Response.json({choices:[{finish_reason:'stop',message:{content:JSON.stringify(answer)}}]});
 });
 await new ResearchService(store,provider,{}).chat(question,focus,thread,id(990));
 return {input:sent!,serialized,store};
}

test('recent two means creation order, not a dragged old idea or keyword noise',async()=>{
 const old=idea(1,'最近两个想法的总结工具');old.updatedAt='2026-10-24T10:00:00.000Z';
 const lunch=idea(2,'星期一吃烧烤','2026-10-22T08:00:00.000Z');
 const dinner=idea(3,'星期五吃火锅','2026-10-23T08:00:00.000Z');
 const {input,store}=await ask([old,lunch,dinner],'请概括我最近的两个想法，并说明是否有联系');
 expect(input.ideas.map(i=>i.id)).toEqual([id(3),id(2)]);
 expect(input.ideas[0]).toMatchObject({createdAt:'2026-10-23T08:00:00.000Z',updatedAt:'2026-10-23T08:00:00.000Z'});
 expect(input.selection?.primaryIdeaIds).toEqual([id(3),id(2)]);
 expect(store.calls).toBe(1);
});

test('explicit recent updates use modification time and retain the real creation date',async()=>{
 const old=idea(1,'旧计划');old.updatedAt='2026-10-24T12:00:00.000Z';
 const {input}=await ask([idea(2,'刚记的计划','2026-10-23T00:00:00.000Z'),old,idea(3,'另一个旧计划')],'最近更新的两条想法是什么？');
 expect(input.ideas.map(i=>i.id)).toEqual([id(1),id(2)]);
 expect(input.ideas[0].createdAt).toBe('2026-10-01T00:00:00.000Z');
});

test('follow-up retrieves prior cited ideas even when they are older than recent candidates',async()=>{
 const target=idea(1,'周末社区工具借用');
 const newer=Array.from({length:70},(_,i)=>idea(i+2,`新的日常记录${i}`,'2026-10-23T00:00:00.000Z'));
 const prior=message(800,'assistant','可以先试一次借用。',[target.id]);
 const stranger=message(801,'assistant','另一个话题的内容。',[id(70)],otherThread);
 const {input}=await ask([target,...newer,prior,stranger],'那具体怎么开始？');
 expect(input.ideas.map(i=>i.id)).toContain(target.id);
 expect(input.history).toEqual([{role:'assistant',content:'可以先试一次借用。',citations:[target.id]}]);
 expect(input.ideas.length).toBeLessThanOrEqual(12);
});

test('new topic does not pin unrelated old citations, but keeps its named focus',async()=>{
 const old=idea(1,'旧的烹饪安排');
 const fresh=Array.from({length:70},(_,i)=>idea(i+2,`公交出行计划${i}`,'2026-10-23T00:00:00.000Z'));
 const named=idea(90,'宠物饮水提醒');
 const {input}=await ask([old,...fresh,named,message(800,'assistant','旧烹饪讨论',[old.id])],'换个话题，帮我分析宠物饮水提醒');
 expect(input.ideas.map(i=>i.id)).toContain(named.id);
 expect(input.ideas.map(i=>i.id)).not.toContain(old.id);
});

test('deleted ideas and obsolete feedback cannot re-enter the model context',async()=>{
 const active=idea(1,'共享工具'),peer=idea(2,'维修教学');
 const removed={...idea(3,'已删除想法'),deleted:true};
 const records=[active,peer,removed,relation(800,active.id,peer.id),relation(801,active.id,peer.id,true),relation(802,active.id,removed.id),message(850,'assistant','旧回答',[removed.id,active.id])];
 const {input}=await ask(records,'继续看看这两个想法');
 expect(input.feedback).toHaveLength(1);
 expect(input.feedback[0]).toMatchObject({source:active.id,target:peer.id});
 expect(input.history[0].citations).toEqual([active.id]);
 expect(input.ideas.map(i=>i.id)).not.toContain(removed.id);
});

test('long idea context keeps matching middle constraints and the closing restriction without changing the record',async()=>{
 const selected=idea(1,'共享工具');
 selected.payload.body='开头：从邻居开始。'+'背景说明。'.repeat(700)+'预算限制：最多花300元。'+'普通背景。'.repeat(700)+'结尾限制：只在周六上午有空。';
 const original=JSON.stringify(selected);
 const {input,store}=await ask([selected],'预算应该怎么控制？',selected.id);
 expect(input.ideas[0].body).toContain('预算限制：最多花300元');
 expect(input.ideas[0].body).toContain('只在周六上午有空');
 expect(input.ideas[0].bodyTruncated).toBe(true);
 expect(JSON.stringify(store.records[0])).toBe(original);
});

test('large libraries and long history stay bounded and declare partial retrieval',async()=>{
 const records:RecordEnvelope[]=Array.from({length:100},(_,i)=>{
  const r=idea(i+1,'想法'+i+'长'.repeat(150));r.payload.body='限制与背景。'.repeat(9000);r.payload.tags=Array(30).fill('标签'.repeat(20));return r;
 });
 for(let i=0;i<15;i++)records.push(message(i+800,i%2?'assistant':'user','旧消息'.repeat(5000),[id(1)]));
 records.push({...idea(999,''),id:SETTINGS_ID,kind:'settings',payload:{...defaultSettings,profile:'用户填写的偏好'.repeat(5000)}});
 for(let i=0;i<30;i++){const r=relation(i+600,id(1),id(2));r.payload.reason='此前反馈'.repeat(12000);records.push(r);}
 const {input,serialized}=await ask(records,'下一步如何改善这些想法？');
 expect(input.ideas.length).toBeLessThanOrEqual(12);
 expect(serialized.length).toBeLessThan(48000);
 expect(input.selection?.scopeLimited).toBe(true);
});

test('empty library sends no invented ideas, recent request only includes what exists',async()=>{
 const empty=await ask([],'最近两个想法是什么');expect(empty.input.ideas).toEqual([]);
 const one=await ask([idea(1,'仅有的一条')],'最近两个想法是什么');
 expect(one.input.ideas.map(i=>i.id)).toEqual([id(1)]);
});

test('whitespace-only answer is rejected without saving a false assistant success',async()=>{
 await expect(ask([idea(1,'测试')],'怎么开始？',null,{answer:'  \n ',citations:[]})).rejects.toThrow();
});

test('valid citations are stored once even if the provider repeats an idea ID',async()=>{
 const {store}=await ask([idea(1,'共享工具')],'怎么开始？',null,{answer:'先确认能借出的工具。',citations:[id(1),id(1)]});
 expect(ofKind(store.records,'message').find(m=>m.payload.role==='assistant')?.payload.citations).toEqual([id(1)]);
});

test('recent ideas can still retrieve an older related idea when the user asks to compare history',async()=>{
 const old=idea(1,'社区工具维修教学');
 const first=idea(2,'社区共享电钻','2026-10-23T00:00:00.000Z');
 const second=idea(3,'借用工具登记','2026-10-24T00:00:00.000Z');
 const {input}=await ask([old,first,second],'我最近的两个想法能和以前的想法组合吗？');
 expect(input.selection?.primaryIdeaIds).toEqual([id(3),id(2)]);
 expect(input.ideas.map(r=>r.id)).toContain(old.id);
});

test('follow-up after changing subjects keeps the last answer references instead of reviving the previous subject',async()=>{
 const stale=idea(1,'烹饪安排'),current=idea(2,'宠物饮水提醒');
 const fresh=Array.from({length:65},(_,i)=>idea(i+3,`旅行日记${i}`,'2026-10-23T00:00:00.000Z'));
 const {input}=await ask([stale,current,...fresh,
  message(800,'assistant','先准备烹饪食材',[stale.id]),
  message(801,'user','换个话题，想做宠物饮水提醒'),
  message(802,'assistant','可以先记录宠物喝水时间',[current.id])],'那具体怎么开始？');
 expect(input.ideas.map(r=>r.id)).toContain(current.id);
 expect(input.ideas.map(r=>r.id)).not.toContain(stale.id);
});
