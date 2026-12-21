import {test,expect,vi} from 'vitest';
import {analyseSavedIdea,ideaFingerprint,insightIds} from '../supabase/functions/_shared/insight';
import {defaultSettings,SETTINGS_ID,type RecordEnvelope} from '../src/domain';
import type {ResearchStore} from '../supabase/functions/_shared/service';
function fixture(){
 const now=new Date().toISOString(),a=crypto.randomUUID(),b=crypto.randomUUID();
 const idea=(id:string,title:string):RecordEnvelope<'idea'>=>({id,kind:'idea',payload:{title,body:'提供陪伴与互动',tags:[],category:'生活',status:'new',watch:false,position:{x:0,y:0}},version:1,deleted:false,createdAt:now,updatedAt:now});
 const records:RecordEnvelope[]=[idea(a,'模拟乐器'),idea(b,'音乐空间'),{id:SETTINGS_ID,kind:'settings',payload:{...defaultSettings,saveAnalysis:true},version:1,deleted:false,createdAt:now,updatedAt:now}];
 const complete=vi.fn(async()=>({advice:`先做一次声音互动（${a.slice(0,8)}），看看是否有陪伴感。`,relations:[{source:a,target:b,type:'combine',reason:'宠物的动作可以随音乐变化，先试一个场景。'}]}));
 const store:ResearchStore={list:async()=>records,reserve:vi.fn(async()=>true),available:async()=>true,put:async(kind,payload,id)=>{const old=records.find(r=>r.id===id);if(old)return old;const record={id,kind,payload,version:1,deleted:false,createdAt:now,updatedAt:now} as RecordEnvelope;records.push(record);return record;}};
 return {a,b,records,complete,store,focus:records[0] as RecordEnvelope<'idea'>};
}
test('one call gives visible editable relations and advice and repeated content reuses it',async()=>{
 const f=fixture(),fingerprint=await ideaFingerprint(f.focus.payload);
 await analyseSavedIdea(f.store,f.complete,f.a,fingerprint);await analyseSavedIdea(f.store,f.complete,f.a,fingerprint);
 expect(f.complete).toHaveBeenCalledOnce();expect(f.records.filter(r=>r.kind==='relation')).toHaveLength(1);
 expect(f.records.find(r=>r.kind==='relation')?.payload).toMatchObject({state:'suggested',origin:'ai'});
 const answer=f.records.find(r=>r.kind==='message');expect(answer?.payload).toMatchObject({ideaId:f.a,citations:[f.b]});expect((answer?.payload as {content:string}).content).not.toContain(f.a.slice(0,8));
 expect(answer?.id).toBe((await insightIds(f.a,fingerprint)).messageId);
});
test('position and visual edits do not change analysis identity, real writing does',async()=>{
 const f=fixture(),before=await ideaFingerprint(f.focus.payload);
 expect(await ideaFingerprint({...f.focus.payload,position:{x:100,y:100},appearance:{shape:'heart',color:'#ff0000'}})).toBe(before);
 expect(await ideaFingerprint({...f.focus.payload,body:'添加新的用途'})).not.toBe(before);
});
test('disabled or stale requests do not spend a model call',async()=>{
 const f=fixture(),fingerprint=await ideaFingerprint(f.focus.payload);f.focus.payload.body='改过了';
 expect(await analyseSavedIdea(f.store,f.complete,f.a,fingerprint)).toMatchObject({status:'stale'});
 (f.records[2].payload as typeof defaultSettings).saveAnalysis=false;
 expect(await analyseSavedIdea(f.store,f.complete,f.a,await ideaFingerprint(f.focus.payload))).toMatchObject({status:'disabled'});expect(f.complete).not.toHaveBeenCalled();
});
test('changed content while responding never stores obsolete advice or links',async()=>{
 const f=fixture(),fingerprint=await ideaFingerprint(f.focus.payload);const value=await f.complete();f.complete.mockClear();f.complete.mockImplementation(async()=>{f.focus.payload.body='新内容';return value;});
 expect(await analyseSavedIdea(f.store,f.complete,f.a,fingerprint)).toMatchObject({status:'stale'});expect(f.records.filter(r=>r.kind==='message'||r.kind==='relation')).toHaveLength(0);
});
test('manual or rejected pairs are never replaced by automatic links',async()=>{
 const f=fixture();f.records.push({...f.focus,id:crypto.randomUUID(),kind:'relation',payload:{source:f.a,target:f.b,type:'similar',reason:'不要关联',state:'rejected',origin:'manual'}});
 await analyseSavedIdea(f.store,f.complete,f.a,await ideaFingerprint(f.focus.payload));expect(f.records.filter(r=>r.kind==='relation')).toHaveLength(1);
 expect((f.records.find(r=>r.kind==='message')?.payload as {citations:string[]}).citations).toEqual([]);
});
test('turning automatic suggestions off during a response suppresses writes',async()=>{
 const f=fixture(),fingerprint=await ideaFingerprint(f.focus.payload),value=await f.complete();f.complete.mockImplementation(async()=>{(f.records[2].payload as typeof defaultSettings).saveAnalysis=false;return value;});
 expect(await analyseSavedIdea(f.store,f.complete,f.a,fingerprint)).toMatchObject({status:'disabled'});expect(f.records.filter(r=>['message','relation'].includes(r.kind))).toHaveLength(0);
});
test('unknown IDs and relations unrelated to the saved idea cannot create artifacts',async()=>{
 const f=fixture(),value=await f.complete();f.complete.mockResolvedValue({...value,relations:[{...value.relations[0],target:crypto.randomUUID()}]});
 await expect(analyseSavedIdea(f.store,f.complete,f.a,await ideaFingerprint(f.focus.payload))).rejects.toThrow();expect(f.records.filter(r=>r.kind==='relation'||r.kind==='message')).toHaveLength(0);
});
