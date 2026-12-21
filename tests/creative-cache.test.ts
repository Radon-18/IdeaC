import 'fake-indexeddb/auto';
import Dexie from 'dexie';
import {test,expect} from 'vitest';
import {LocalDB} from '../src/data/database';
test('adding the research cache preserves existing version-four ideas, pending sync and history',async()=>{
 const owner=crypto.randomUUID(),old=new Dexie('idealab-v1-'+owner);
 old.version(4).stores({records:'id,kind,updatedAt',outbox:'opId,id,createdAt,nextAttemptAt',conflicts:'id',history:'key,record.id,at',requests:'id,state,createdAt',syncMeta:'key',insights:'ideaId,state,notBefore'});
 await old.table('records').put({id:'existing',kind:'idea',payload:{title:'原始想法',body:'不可覆盖'}});await old.table('outbox').put({opId:'pending',id:'existing'});await old.table('history').put({key:'v1',record:{id:'existing'}});old.close();
 const db=new LocalDB(owner);try{expect((await db.records.get('existing'))?.payload).toMatchObject({body:'不可覆盖'});expect(await db.outbox.count()).toBe(1);expect(await db.history.count()).toBe(1);expect(await db.research.count()).toBe(0);}finally{await db.delete();}
});
