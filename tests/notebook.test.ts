import 'fake-indexeddb/auto';
import {test,expect,vi} from 'vitest';
import {readEditDraft} from '../src/mobile/session-draft';
import {LocalDB,saveRecord} from '../src/data/database';
import {exportBackup,restoreBackup} from '../src/data/backup';
import {payloadSchemas,type Idea} from '../src/domain';
const basic={title:'旅行计划',body:'原正文',tags:[],category:'生活',status:'new' as const,position:{x:10,y:20},watch:false};
const notebook={...basic,appearance:{shape:'circle',color:'#83bddd'},notes:[{id:crypto.randomUUID(),title:'行程',blocks:[{id:crypto.randomUUID(),type:'text',text:'第一天',style:'heading',size:22,color:'#335577'},{id:crypto.randomUUID(),type:'image',src:'data:image/jpeg;base64,/9j/2Q==',caption:'照片'}]}]} as unknown as Idea;
test('pages, paragraph style, photo and node appearance survive offline save, update and backup',async()=>{
 const a=new LocalDB(crypto.randomUUID()),b=new LocalDB(crypto.randomUUID());try{
 const saved=await saveRecord(a,'idea',notebook);expect(saved.payload).toEqual(notebook);
 await saveRecord(a,'idea',{...saved.payload,position:{x:30,y:40}},saved.id,false,saved.version);
 await restoreBackup(b,JSON.stringify(await exportBackup(a)));
 expect((await b.records.get(saved.id))?.payload).toEqual({...notebook,position:{x:30,y:40}});
 }finally{await a.delete();await b.delete();}
});
test('legacy ideas are not rewritten when parsed',()=>expect(payloadSchemas.idea.parse(basic)).toEqual(basic));
test('a saved draft surviving an immediate reload does not create a false version conflict',()=>{
 vi.stubGlobal('sessionStorage',{getItem:()=>JSON.stringify({payload:basic,version:1})});
 try{const current={id:crypto.randomUUID(),kind:'idea' as const,payload:basic,version:2,createdAt:new Date().toISOString(),updatedAt:new Date().toISOString(),deleted:false};expect(readEditDraft('draft',current)?.version).toBe(2);}finally{vi.unstubAllGlobals();}
});
test('unsafe image content and arbitrary CSS are rejected',()=>{
 for(const patch of [{appearance:{shape:'circle',color:'url(https://unsafe.test)'}},{notes:[{id:crypto.randomUUID(),title:'x',blocks:[{id:crypto.randomUUID(),type:'image',src:'data:image/svg+xml;base64,PHN2Zz4=',caption:''}]}]}])expect(payloadSchemas.idea.safeParse({...basic,...patch}).success).toBe(false);
});
test('oversized image payload is rejected before entering the sync queue',()=>{
 expect(payloadSchemas.idea.safeParse({...basic,notes:[{id:crypto.randomUUID(),title:'x',blocks:[{id:crypto.randomUUID(),type:'image',src:'data:image/jpeg;base64,'+'A'.repeat(300001),caption:''}]}]}).success).toBe(false);
});
