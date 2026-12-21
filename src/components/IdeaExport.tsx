import {useState} from 'react';
import {Download,Share2,Check} from 'lucide-react';
import {ofKind,errorMessage} from '../domain';
import {useStore} from '../state';
import {exportIdeas} from '../data/idea-export';
import {exportIdeasDocx} from '../data/idea-docx';
import {defaultExportName} from '../data/export-name';
import {deliverIdeaFile} from '../mobile/idea-file';
import {Modal} from './Common';
export function IdeaExport({initialIds=[],onClose}:{initialIds?:string[];onClose:()=>void}){
 const {records,notify}=useStore(),ideas=ofKind(records,'idea').filter(r=>!r.deleted);
 const [chosen,setChosen]=useState(()=>new Set(initialIds)),[format,setFormat]=useState<'zip'|'html'|'docx'>('zip'),[busy,setBusy]=useState(false),[error,setError]=useState('');
 const [customName,setCustomName]=useState<string|null>(null),defaultName=defaultExportName(ideas.filter(r=>chosen.has(r.id)).map(r=>r.payload.title));
 async function deliver(share:boolean){
  if(busy)return;setBusy(true);setError('');
  try{let bytes:Uint8Array<ArrayBuffer>;if(format==='docx')bytes=await exportIdeasDocx(records,[...chosen]);else{const pack=exportIdeas(records,[...chosen]);bytes=format==='zip'?pack.zip:new TextEncoder().encode(pack.html);}notify(await deliverIdeaFile(bytes,format,share,customName?.trim()||defaultName));}
  catch(e){setError(errorMessage(e));}finally{setBusy(false);}
 }
 return <Modal title="打包分享" compact onClose={onClose}><div className="idea-export">
  <p>选择想法，文字和图片一起带走。</p>
  <label className="export-filename">文件名称<input aria-label="导出文件名称" value={customName??defaultName} maxLength={100} disabled={busy} onChange={e=>setCustomName(e.target.value)} placeholder={defaultName}/><small>默认使用想法标题，可自行修改；后缀会自动添加。</small></label>
  <div className="export-select-all"><span>已选 {chosen.size} 个想法</span><button className="text-button" onClick={()=>setChosen(chosen.size===ideas.length?new Set():new Set(ideas.map(r=>r.id)))}>{chosen.size===ideas.length?'取消全选':'全选'}</button></div>
  <div className="export-ideas" role="group" aria-label="选择要打包的想法">{ideas.map(r=><label key={r.id}><input type="checkbox" checked={chosen.has(r.id)} onChange={e=>setChosen(current=>{const next=new Set(current);if(e.target.checked)next.add(r.id);else next.delete(r.id);return next;})}/><span>{r.payload.title}</span></label>)}</div>
  <fieldset className="export-formats"><legend>文件格式</legend>{([{id:'zip',title:'资料包 ZIP',hint:'文字与图片分开，方便交给 AI'},{id:'docx',title:'Word 文档',hint:'图文排好版，方便自己阅读和编辑'},{id:'html',title:'阅读文件 HTML',hint:'文字和图片合在一份文件，直接浏览'}] as const).map(f=><label key={f.id} className={format===f.id?'selected':''}><input type="radio" disabled={busy} name="export-format" value={f.id} checked={format===f.id} onChange={()=>setFormat(f.id)}/><span><b>{f.title}</b><small>{f.hint}</small></span>{format===f.id&&<Check size={18}/>}</label>)}</fieldset>
  <p className="subtle">仅包含所选想法及它们之间的关联。分享前可以先打开检查。</p>
  {error&&<p role="alert" className="error-banner">{error}</p>}
  <div className="button-row"><button className="primary" disabled={!chosen.size||busy} onClick={()=>void deliver(true)}><Share2 size={17}/>{busy?'正在准备…':'分享文件'}</button><button className="secondary" disabled={!chosen.size||busy} onClick={()=>void deliver(false)}><Download size={17}/>保存文件</button></div>
 </div></Modal>;
}
