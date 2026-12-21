import 'fake-indexeddb/auto';
import {afterEach,beforeEach,expect,test} from 'vitest';
import {LocalDB,saveRecord} from '../src/data/database';
import {patchSettings} from '../src/data/settings';
import {defaultSettings,SETTINGS_ID} from '../src/domain';
let db:LocalDB;
beforeEach(()=>{db=new LocalDB(crypto.randomUUID());});
afterEach(()=>db.delete());
test('saving a profile draft preserves a more recent brief schedule and theme',async()=>{
 await saveRecord(db,'settings',{...defaultSettings,dailyBrief:true,briefTime:'19:30',theme:'forest'},SETTINGS_ID);
 const saved=await patchSettings(db,{profile:'每周两小时'},{profile:''});
 expect(saved.payload).toMatchObject({profile:'每周两小时',dailyBrief:true,briefTime:'19:30',theme:'forest'});
});
test('same-field conflict preserves both the remote value and the unsaved draft',async()=>{
 await saveRecord(db,'settings',{...defaultSettings,briefTime:'20:00'},SETTINGS_ID);
 await expect(patchSettings(db,{briefTime:'22:00'},{briefTime:'21:00'})).rejects.toThrow('另一处');
 expect((await db.records.get(SETTINGS_ID))?.payload).toMatchObject({briefTime:'20:00'});
});
test('concurrent local patches serialize without losing unrelated fields',async()=>{
 await Promise.all([patchSettings(db,{dailyBrief:true}),patchSettings(db,{theme:'apricot'})]);
 expect((await db.records.get(SETTINGS_ID))?.payload).toMatchObject({dailyBrief:true,theme:'apricot'});
});
test('an explicit default from the server equals the legacy omitted default',async()=>{
 await saveRecord(db,'settings',{...defaultSettings,briefTime:'21:00'},SETTINGS_ID);
 expect((await patchSettings(db,{briefTime:'20:00'},{briefTime:undefined})).payload.briefTime).toBe('20:00');
});
test('custom color edits compare saved values rather than object identity',async()=>{
 const customTheme={color:'#34aacc',background:'#142233'};
 await saveRecord(db,'settings',{...defaultSettings,theme:'custom',customTheme},SETTINGS_ID);
 const saved=await patchSettings(db,{customTheme:{...customTheme,color:'#cc3355'}},{customTheme:{...customTheme}});
 expect(saved.payload.customTheme?.color).toBe('#cc3355');
 await expect(patchSettings(db,{customTheme},{customTheme})).rejects.toThrow('另一处');
});
