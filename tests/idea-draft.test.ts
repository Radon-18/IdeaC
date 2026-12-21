import {describe,it,expect} from 'vitest';
import {IdeaDraft} from '../src/data/idea-draft';
import type {Idea,RecordEnvelope} from '../src/domain';
const record=(version=1,title='最初的标题'):RecordEnvelope<'idea'>=>({id:'00000000-0000-4000-8000-000000000001',kind:'idea',version,deleted:false,createdAt:'2026-11-24T00:00:00Z',updatedAt:'2026-11-24T00:00:00Z',payload:{title,body:'',tags:[],category:'未分类',status:'new',watch:false,position:{x:0,y:0}}});
describe('idea autosave session',()=>{
 it('announces only a completed changed save, never a clean open or a failed write',async()=>{
  let announcements=0,fail=true;
  const draft=new IdeaDraft(record(),undefined,async(p,v)=>{if(fail)throw Error('失败');return {...record(v+1),payload:p};},()=>{},()=>announcements++);
  await draft.flush();expect(announcements).toBe(0);
  draft.setDraft({...draft.draft,body:'保存后才提示'});await draft.flush();expect(announcements).toBe(0);
  fail=false;await draft.flush();expect(announcements).toBe(1);await draft.flush();expect(announcements).toBe(1);
 });
 it('serializes a newer edit while saving and includes unfinished tags exactly once',async()=>{
  let release!:()=>void;const wait=new Promise<void>(r=>release=r),calls:{p:Idea;v:number}[]=[];
  const draft=new IdeaDraft(record(),undefined,async(p,v)=>{calls.push({p,v});if(calls.length===1)await wait;return {...record(v+1),payload:p};},()=>{});
  draft.setDraft({...draft.draft,body:'第一次'});draft.setTagText('生活，工作');const first=draft.flush();
  draft.setDraft({...draft.draft,body:'保存中又补了一句'});draft.setTagText('旅行');release();expect(await first).toBe(true);
  expect(calls.map(c=>c.v)).toEqual([1,2]);expect(calls[1].p.body).toBe('保存中又补了一句');expect(draft.draft.tags).toEqual(['生活','工作','旅行']);expect(draft.tagText).toBe('');expect(draft.dirty).toBe(false);
 });
 it('retains a failed draft without retry loops and retries only when requested',async()=>{
  let calls=0;const draft=new IdeaDraft(record(),undefined,async(p,v)=>{if(++calls===1)throw new Error('存储失败');return {...record(v+1),payload:p};},()=>{});
  draft.setDraft({...draft.draft,body:'保留这句'});expect(await draft.flush()).toBe(false);expect(draft.error).toBe('存储失败');expect(draft.dirty).toBe(true);expect(calls).toBe(1);
  expect(await draft.flush()).toBe(true);expect(draft.draft.body).toBe('保留这句');expect(draft.error).toBe('');
 });
 it('adopts a remote clean version but never silently rebases a dirty draft',async()=>{
  const draft=new IdeaDraft(record(),undefined,async(p,v)=>{if(v!==3)throw new Error('新版本冲突');return {...record(v+1),payload:p};},()=>{});
  draft.receive(record(2,'另一台设备的标题'));expect(draft.baseVersion).toBe(2);expect(draft.draft.title).toBe('另一台设备的标题');
  draft.setDraft({...draft.draft,body:'本机修改'});draft.receive(record(3,'远端又改了'));expect(draft.baseVersion).toBe(2);expect(await draft.flush()).toBe(false);expect(draft.draft.body).toBe('本机修改');
  draft.acceptVersion(3);expect(await draft.flush()).toBe(true);
 });
 it('does not save an empty title or an unchanged idea',async()=>{
  let calls=0;const draft=new IdeaDraft(record(),undefined,async(p,v)=>{calls++;return {...record(v+1),payload:p};},()=>{});
  expect(await draft.flush()).toBe(true);draft.setDraft({...draft.draft,title:' '});expect(await draft.flush()).toBe(false);expect(calls).toBe(0);
 });
});
