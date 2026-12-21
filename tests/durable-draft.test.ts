import {test,expect,vi,afterEach} from 'vitest';
import {readEditDraft,storeEditDraft,readTextDraft,storeTextDraft} from '../src/mobile/session-draft';
const storage=()=>{const data=new Map<string,string>();return {getItem:(k:string)=>data.get(k)??null,setItem:(k:string,v:string)=>data.set(k,v),removeItem:(k:string)=>data.delete(k),clear:()=>data.clear()};};
const edit=JSON.stringify({version:1,payload:{title:'未完成的标题',body:'刚写的内容',tags:['生活'],category:'',status:'new',watch:false,position:{x:0,y:0}}});
afterEach(()=>vi.unstubAllGlobals());
test('a quick-capture thought survives an App session ending before submission',()=>{
 const session=storage();vi.stubGlobal('sessionStorage',session);vi.stubGlobal('localStorage',storage());
 storeTextDraft('capture:account-a','还没点提交的想法');session.clear();expect(readTextDraft('capture:account-a',100)).toBe('还没点提交的想法');expect(readTextDraft('capture:account-b',100)).toBe('');
 storeTextDraft('capture:account-a',null);expect(readTextDraft('capture:account-a',100)).toBe('');
});
test('last edit survives loss of session storage and is removed only after successful commit',()=>{
 const session=storage(),local=storage();vi.stubGlobal('sessionStorage',session);vi.stubGlobal('localStorage',local);
 expect(storeEditDraft('account-a:idea',edit)).toBe(true);session.clear();expect(readEditDraft('account-a:idea')?.payload.body).toBe('刚写的内容');expect(readEditDraft('account-b:idea')).toBeNull();
 storeEditDraft('account-a:idea',null);expect(readEditDraft('account-a:idea')).toBeNull();
});
test('reports a failed durable write while retaining a session fallback',()=>{
 vi.stubGlobal('sessionStorage',storage());vi.stubGlobal('localStorage',{getItem:()=>null,setItem:()=>{throw Error('quota');},removeItem:()=>{}});
 expect(storeEditDraft('draft',edit)).toBe(false);expect(readEditDraft('draft')?.payload.title).toBe('未完成的标题');
});
