import {useState} from 'react';
import {useStore} from '../state';
import {LocalDB} from '../data/database';
import {exportBackup,previewBackup} from '../data/backup';
import {downloadBackup} from './backup-file';
export type BackupSummary=Awaited<ReturnType<typeof previewBackup>>;
export function BackupPreview({summary}:{summary:BackupSummary}){
 return <div role="status" className="info-banner"><p>已检查 {summary.total} 条记录：{summary.newRecords} 条新记录，{summary.identical} 条内容相同，{summary.different} 条需要比较。</p><p>包含 {summary.deleted} 条删除标记、{summary.history} 条历史版本。请确认备份文件已保存。</p><p>尚未上传或覆盖任何资料。首次导入还需完成原始时间与历史版本的云端保留流程，再由你确认上传。</p></div>;
}
export function FirstUpload(){
 const {db,run}=useStore();const [summary,setSummary]=useState<BackupSummary|null>(null),[busy,setBusy]=useState(false);
 async function preview(){if(busy)return;setBusy(true);const local=new LocalDB('local');try{const backup=JSON.stringify(await exportBackup(local),null,2);if(!await downloadBackup(backup))return;setSummary(await previewBackup(db,backup));}finally{local.close();setBusy(false);}}
 return <><button className="text-button" disabled={busy} onClick={()=>void run(preview)}>{busy?'正在检查…':'备份并检查本机草稿'}</button><p className="muted">登录不会自动上传未登录时的草稿。先导出备份，再比较差异。</p>{summary&&<BackupPreview summary={summary}/>}</>;
}
