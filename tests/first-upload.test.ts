import 'fake-indexeddb/auto';
import Dexie from 'dexie';
import {expect,test} from 'vitest';
import {LocalDB,saveRecord} from '../src/data/database';
import {exportBackup,previewBackup} from '../src/data/backup';
const payload={title:'原草稿',body:'原文',tags:[],category:'工具',status:'new' as const,position:{x:0,y:0,z:1},watch:false};
test('first upload preview detects new, identical and conflicting stable IDs without changing either database',async()=>{
 const local=new LocalDB(crypto.randomUUID()),account=new LocalDB(crypto.randomUUID());
 try{
  const first=await saveRecord(local,'idea',payload),second=await saveRecord(local,'idea',{...payload,title:'重复'}),third=await saveRecord(local,'idea',{...payload,title:'冲突'}),deleted=await saveRecord(local,'idea',{...payload,title:'旧删除'},undefined,true);
  await account.records.put({...second,version:30,payload:{...second.payload,position:{z:1,y:0,x:0}}});await saveRecord(account,'idea',{...payload,title:'云端修改'},third.id);
  const before=await exportBackup(account),backup=await exportBackup(local),queue=await account.outbox.toArray();
  expect(backup).toHaveProperty('outbox',await local.outbox.toArray());
  expect(await previewBackup(account,JSON.stringify(backup))).toEqual({total:4,newRecords:2,identical:1,different:1,deleted:1,history:4});
  expect((await exportBackup(account)).records).toEqual(before.records);expect(await account.outbox.toArray()).toEqual(queue);
  expect((await local.records.get(first.id))?.createdAt).toBe(first.createdAt);expect((await local.records.get(deleted.id))?.deleted).toBe(true);
 }finally{await local.delete();await account.delete();}
});
test('version 2 database upgrades without removing records or unsynced operations',async()=>{
 const name=crypto.randomUUID(),old=new Dexie(`idealab-v1-${name}`);
 old.version(1).stores({records:'id,kind,updatedAt',outbox:'opId,id,createdAt,nextAttemptAt',conflicts:'id',history:'key,record.id,at'});old.version(2).stores({requests:'id,state,createdAt'});
 await old.table('records').put({id:'old-record',body:'preserved'});await old.table('outbox').put({opId:'old-operation',id:'old-record'});old.close();
 const updated=new LocalDB(name);try{expect(await updated.records.get('old-record')).toMatchObject({body:'preserved'});expect(await updated.outbox.get('old-operation')).toMatchObject({id:'old-record'});expect(await updated.syncMeta.count()).toBe(0);}finally{await updated.delete();}
});
