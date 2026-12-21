import {useRef,useState,type ChangeEvent} from 'react';
import {Plus,ImagePlus,Camera,FileText,Trash2,Undo2,ChevronDown} from 'lucide-react';
import {errorMessage,type Idea,type NoteBlock} from '../domain';
import './note-editor.css';
import {BODY_PHOTOS_ID} from './photo-analysis';
import {usePhotoAnalysis} from './usePhotoAnalysis';
import {AutoTextarea} from './AutoTextarea';
type Pages=NonNullable<Idea['notes']>;
type Deleted={kind:'page';page:Pages[number];index:number}|{kind:'block';pageId:string;block:NoteBlock;index:number};
const paragraph=():NoteBlock=>({id:crypto.randomUUID(),type:'text',text:'',style:'body',size:16,color:'#344965'});
async function preparePhoto(file:File){
 if(file.size>20000000)throw new Error('请选择小于 20 MB 的图片');
 const url=URL.createObjectURL(file);try{
  const img=new Image();img.src=url;await img.decode();
  const canvas=document.createElement('canvas'),scale=Math.min(1,1280/Math.max(img.width,img.height));canvas.width=Math.max(1,Math.round(img.width*scale));canvas.height=Math.max(1,Math.round(img.height*scale));
  const ctx=canvas.getContext('2d');if(!ctx)throw new Error('当前设备暂时无法处理图片');ctx.fillStyle='#fff';ctx.fillRect(0,0,canvas.width,canvas.height);ctx.drawImage(img,0,0,canvas.width,canvas.height);
  let data='';for(const quality of [.82,.65,.48,.3]){data=canvas.toDataURL('image/jpeg',quality);if(data.length<=250000)return data;}
  throw new Error('这张图片细节较多，请裁剪后再插入');
 }finally{URL.revokeObjectURL(url);}
}
export function NoteEditor({pages,onChange,inline=false,context='',maxPages=30,reservedBytes=0}:{pages:Pages;onChange:(pages:Pages)=>void;inline?:boolean;context?:string;maxPages?:number;reservedBytes?:number}){
 const {states,recognize,mayAnalyze}=usePhotoAnalysis(pages,onChange,context);
 const [active,setActive]=useState(pages[0]?.id),[error,setError]=useState(''),[loading,setLoading]=useState(false),[deleted,setDeleted]=useState<Deleted[]>([]);
 const latest=useRef({pages,onChange});latest.current={pages,onChange};const page=pages.find(p=>p.id===active)??pages[0];
 function remember(item:Deleted){setDeleted(items=>[...items.slice(-9),item]);}
 function deletePage(){if(!page)return;const index=pages.findIndex(p=>p.id===page.id);remember({kind:'page',page,index});const next=pages.filter(p=>p.id!==page.id);onChange(next);setActive(next[Math.min(index,next.length-1)]?.id);}
 function deleteBlock(block:NoteBlock){if(!page)return;remember({kind:'block',pageId:page.id,block,index:page.blocks.findIndex(b=>b.id===block.id)});update(page.blocks.filter(b=>b.id!==block.id));}
 function undo(){
  const item=deleted.at(-1);if(!item)return;const current=latest.current.pages;
  if(item.kind==='page'){
   if(current.length>=maxPages){setError('页面已满，请先删掉一页再撤销。');return;}
   if(!current.some(p=>p.id===item.page.id)){const next=[...current];next.splice(item.index,0,item.page);latest.current.onChange(next);}setActive(item.page.id);
  }else{
   const target=current.find(p=>p.id===item.pageId);if(!target){setError('请先恢复这段内容所在的页面。');return;}
   if(target.blocks.length>=80){setError('当前页已满，请先删掉一个内容块再撤销。');return;}
   if(!target.blocks.some(b=>b.id===item.block.id)){const blocks=[...target.blocks];blocks.splice(item.index,0,item.block);latest.current.onChange(current.map(p=>p.id===target.id?{...p,blocks}:p));}setActive(target.id);
  }setDeleted(items=>items.slice(0,-1));setError('');
 }
 function update(blocks:NoteBlock[]){if(page)onChange(pages.map(p=>p.id===page.id?{...p,blocks}:p));}
 function addPage(){const next={id:crypto.randomUUID(),title:`第 ${pages.length+1} 页`,blocks:[paragraph()]};onChange([...pages,next]);setActive(next.id);}
 async function photo(e:ChangeEvent<HTMLInputElement>){const file=e.target.files?.[0];e.target.value='';if(!file||(!page&&!inline)||loading)return;const pageId=page?.id??BODY_PHOTOS_ID;setLoading(true);setError('');try{const src=await preparePhoto(file);let current=latest.current.pages;if(inline&&!page&&!current.length)current=[{id:BODY_PHOTOS_ID,title:'正文图片',blocks:[]}];const target=current.find(p=>p.id===pageId);if(!target)throw new Error('原页面已删除，图片未插入。');if(target.blocks.length>=80)throw new Error('当前页已满，请新增一页。');const image={id:crypto.randomUUID(),type:'image' as const,src,caption:''};const next=current.map(p=>p.id===pageId?{...p,blocks:[...p.blocks,image]}:p);if(new TextEncoder().encode(JSON.stringify(next)).length+reservedBytes>1200000)throw new Error('这条想法的图片容量已满，请另建一个想法继续记录');latest.current.onChange(next);void recognize(pageId,image);}catch(e){setError(errorMessage(e));}finally{setLoading(false);}}
 return <section className={`note-editor${inline?' body-photos':''}`} aria-label={inline?'正文图片':'想法细节'}>
  {!inline&&<div className="note-heading"><h3><FileText size={18}/>想法细节</h3><button type="button" className="text-button" disabled={pages.length>=maxPages||loading} onClick={addPage}><Plus size={16}/>新增一页</button></div>}
  {!inline&&pages.length>1&&<nav className="note-pages" aria-label="笔记页面">{pages.map((p,i)=><button type="button" key={p.id} aria-pressed={page?.id===p.id} onClick={()=>setActive(p.id)}>{p.title||`第 ${i+1} 页`}</button>)}</nav>}
  {!!deleted.length&&<div className="note-undo" role="status"><span>已删除{deleted.at(-1)?.kind==='page'?'页面':'内容'} · 保存后同步</span><button type="button" onClick={undo}><Undo2 size={16}/>撤销删除</button></div>}
  {page&&<div className="note-page">{!inline&&<div className="note-page-heading"><input className="note-page-title" aria-label="页面标题" maxLength={120} value={page.title} onChange={e=>onChange(pages.map(p=>p.id===page.id?{...p,title:e.target.value}:p))}/><button type="button" className="note-delete" aria-label="删除当前页" title="删除当前页，可撤销" onClick={deletePage}><Trash2 size={17}/></button></div>}
   {page.blocks.map(block=><div className="note-block" key={block.id}>{block.type==='text'?<>
    <div className="note-block-tools"><details className="note-format-menu"><summary aria-label="文字格式工具"><span>Aa</span><ChevronDown size={13}/></summary><div className="note-format"><select aria-label="段落格式" value={block.style} onChange={e=>update(page.blocks.map(b=>b.id===block.id?{...block,style:e.target.value as 'body'|'heading'|'quote'}:b))}><option value="body">正文</option><option value="heading">标题</option><option value="quote">引用</option></select><select aria-label="文字大小" value={block.size} onChange={e=>update(page.blocks.map(b=>b.id===block.id?{...block,size:Number(e.target.value) as 16}:b))}>{[14,16,18,22,28].map(size=><option key={size} value={size}>{size} px</option>)}</select><input type="color" aria-label="文字颜色" value={block.color} onChange={e=>update(page.blocks.map(b=>b.id===block.id?{...block,color:e.target.value}:b))}/></div></details><button type="button" className="note-delete" aria-label="删除这段文字" title="删除文字，可撤销" onClick={()=>deleteBlock(block)}><Trash2 size={16}/></button></div>
    <AutoTextarea aria-label="段落内容" placeholder="写下细节…" maxLength={60000} className={`note-text ${block.style}`} style={{fontSize:block.size,color:block.color==='#344965'?'var(--ink)':block.color}} value={block.text} onChange={e=>update(page.blocks.map(b=>b.id===block.id?{...block,text:e.target.value}:b))}/>
   </>:<figure><div className="note-photo-heading"><span>图片</span><button type="button" className="note-delete" aria-label="删除这张图片" title="删除图片，可撤销" onClick={()=>deleteBlock(block)}><Trash2 size={16}/></button></div><img src={block.src} alt={block.caption||'想法图片'}/><AutoTextarea className="photo-caption" aria-label="图片说明" maxLength={500} placeholder="添加图片说明…" value={block.caption} onChange={e=>update(page.blocks.map(b=>b.id===block.id?{...block,caption:e.target.value}:b))}/><div className="photo-analysis">{states[block.id]?.busy?<span role="status">正在识别图片…</span>:<button type="button" className="text-button" onClick={()=>void recognize(page.id,block)}>{states[block.id]?.error?'重试识别':block.caption.startsWith('AI：')?'重新识别':'识别图片'}</button>}{states[block.id]?.error&&<small role="status">{states[block.id].error}</small>}{states[block.id]?.result&&<p>AI：{states[block.id].result}（已保留你编辑的说明）</p>}</div></figure>}</div>)}
  </div>}{(page||inline)&&<><div className="note-insert">{!inline&&<button type="button" disabled={loading||(page?.blocks.length??0)>=80||(!page&&maxPages===0)} onClick={()=>page&&update([...page.blocks,paragraph()])}><Plus size={16}/>文字</button>}<label><ImagePlus size={16}/>图片<input type="file" aria-label={inline?'正文插入图片':'插入图片'} accept="image/*" disabled={loading||(page?.blocks.length??0)>=80||(!page&&maxPages===0)} onChange={e=>void photo(e)}/></label><label><Camera size={16}/>拍照<input type="file" aria-label={inline?'正文拍照记录':'拍照记录'} accept="image/*" capture="environment" disabled={loading||(page?.blocks.length??0)>=80||(!page&&maxPages===0)} onChange={e=>void photo(e)}/></label>{mayAnalyze&&<small className="photo-privacy">插图会尝试发送给 AI 识别</small>}</div>
   {loading&&<p role="status">正在压缩图片…</p>}
  </>}{error&&<p role="alert" className="error-text">{error}</p>}
 </section>;
}
