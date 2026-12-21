import 'fake-indexeddb/auto';
import { expect,test } from 'vitest';
import { LocalDB,saveRecord } from '../src/data/database';
import { exportBackup,restoreBackup } from '../src/data/backup';
const idea={title:'原有想法',body:'不重置已有数据',tags:[],category:'测试',status:'new' as const,watch:false};
test('legacy XY records remain readable and XYZ survives save and backup restore',async()=>{
 const a=new LocalDB(crypto.randomUUID()),b=new LocalDB(crypto.randomUUID());
 try{
  const old=await saveRecord(a,'idea',{...idea,position:{x:260,y:170}});
  expect(old.payload.position).toEqual({x:260,y:170});
  const moved=await saveRecord(a,'idea',{...idea,position:{x:320,y:190,z:140}},old.id,false,1);
  expect(moved.payload.position).toEqual({x:320,y:190,z:140});
  await restoreBackup(b,JSON.stringify(await exportBackup(a)));
  expect((await b.records.get(old.id))?.payload).toMatchObject({position:{x:320,y:190,z:140}});
 }finally{await a.delete();await b.delete();}
});
