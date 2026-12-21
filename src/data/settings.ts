import {defaultSettings,SETTINGS_ID,type Settings} from '../domain';
import {LocalDB,saveRecord} from './database';

// Read/compare/patch in the same transaction, including edits from another tab.
export async function patchSettings(db:LocalDB,patch:Partial<Settings>,base:Partial<Settings>={}){
 return db.transaction('rw',db.records,db.outbox,db.history,db.conflicts,async()=>{
  const record=await db.records.get(SETTINGS_ID);
  const latest={...defaultSettings,...(record&&!record.deleted?record.payload as Settings:{})};
  for(const key of Object.keys(patch) as (keyof Settings)[]){
   const fallback=key==='briefTime'?'21:00':key==='theme'?'mist':undefined;
   if(key in base&&JSON.stringify(latest[key]??fallback)!==JSON.stringify(base[key]??fallback)&&JSON.stringify(latest[key])!==JSON.stringify(patch[key]))throw new Error('这一项已在另一处修改。你的草稿仍保留，请先使用最新设置或核对后再保存。');
  }
  return saveRecord(db,'settings',{...latest,...patch},SETTINGS_ID,false,record?.version??0);
 });
}
