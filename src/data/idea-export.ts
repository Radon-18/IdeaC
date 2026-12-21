import {ofKind,relationTypes,type RecordEnvelope} from '../domain';
import {ideaMarker,markers} from './idea-marker';

export type ExportFile={name:string;data:Uint8Array<ArrayBuffer>};
const encoder=new TextEncoder();
const html=(text:string)=>text.replace(/[&<>"']/g,c=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]!));
const md=(text:string)=>html(text).replace(/[\\`*_[\]#]/g,'\\$&');
const crcTable=Uint32Array.from({length:256},(_,n)=>{for(let i=0;i<8;i++)n=n&1?0xedb88320^(n>>>1):n>>>1;return n>>>0;});
function crc32(bytes:Uint8Array){let c=0xffffffff;for(const byte of bytes)c=crcTable[(c^byte)&255]^(c>>>8);return (c^0xffffffff)>>>0;}

/** Store-mode ZIP: no compression dependencies, UTF-8 names, bounded export size. */
export function zipFiles(files:ExportFile[]){
 const locals:Uint8Array[]=[],central:Uint8Array[]=[];let offset=0;
 for(const file of files){
  const name=encoder.encode(file.name),crc=crc32(file.data),local=new Uint8Array(30+name.length),lv=new DataView(local.buffer);
  lv.setUint32(0,0x04034b50,true);lv.setUint16(4,20,true);lv.setUint16(6,0x800,true);lv.setUint16(12,33,true);
  lv.setUint32(14,crc,true);lv.setUint32(18,file.data.length,true);lv.setUint32(22,file.data.length,true);lv.setUint16(26,name.length,true);local.set(name,30);
  const entry=new Uint8Array(46+name.length),cv=new DataView(entry.buffer);
  cv.setUint32(0,0x02014b50,true);cv.setUint16(4,20,true);cv.setUint16(6,20,true);cv.setUint16(8,0x800,true);cv.setUint16(14,33,true);
  cv.setUint32(16,crc,true);cv.setUint32(20,file.data.length,true);cv.setUint32(24,file.data.length,true);cv.setUint16(28,name.length,true);cv.setUint32(42,offset,true);entry.set(name,46);
  locals.push(local,file.data);central.push(entry);offset+=local.length+file.data.length;
 }
 const size=central.reduce((sum,c)=>sum+c.length,0),end=new Uint8Array(22),ev=new DataView(end.buffer);
 ev.setUint32(0,0x06054b50,true);ev.setUint16(8,files.length,true);ev.setUint16(10,files.length,true);ev.setUint32(12,size,true);ev.setUint32(16,offset,true);
 const output=new Uint8Array(offset+size+22);let cursor=0;for(const part of [...locals,...central,end]){output.set(part,cursor);cursor+=part.length;}return output;
}
const documentHtml=(body:string)=>`<!doctype html><html lang="zh-CN"><head><meta charset="UTF-8"><meta name="viewport" content="width=device-width,initial-scale=1"><meta http-equiv="Content-Security-Policy" content="default-src 'none'; img-src 'self' data:; style-src 'unsafe-inline'; base-uri 'none'; form-action 'none'"><title>IdeaC · 想法分享</title><style>body{margin:0;background:#f6f7fa;color:#263344;font:17px/1.8 system-ui,sans-serif}main{max-width:760px;margin:auto;padding:32px 22px}article{background:white;padding:24px;margin:22px 0;border-radius:20px}h1{font-size:28px}h2{font-size:23px;overflow-wrap:anywhere}h3{font-size:18px}p,li,figcaption{white-space:pre-wrap;overflow-wrap:anywhere}small,figcaption{color:#627085}figure{margin:24px 0}img{max-width:100%;height:auto;border-radius:12px}blockquote{border-left:3px solid #b6c3d5;padding-left:16px;margin-left:0}a{color:#4565a0}</style></head><body><main><h1>想法分享</h1>${body}<small>由 IdeaC 整理 · 这是导出时的内容副本</small></main></body></html>`;

export function selectExportIdeas(records:RecordEnvelope[],ids:string[]){
 const selection=new Set(ids),ideas=ofKind(records,'idea').filter(r=>selection.has(r.id)&&!r.deleted);
 if(!ideas.length||ideas.length!==selection.size)throw new Error('请选择仍在想法库中的内容');
 if(ideas.length>50)throw new Error('一次最多打包 50 个想法，请分批选择');
 // Bound source size before expanding images or constructing ZIP/HTML copies.
 if(encoder.encode(JSON.stringify(ideas.map(r=>r.payload))).length>12_000_000)throw new Error('这批内容较大，请减少选择后分批打包');
 return ideas;
}
export function exportIdeas(records:RecordEnvelope[],ids:string[]){
 const ideas=selectExportIdeas(records,ids),selection=new Set(ids);
 const pictures:ExportFile[]=[],markdown:string[]=['# 想法分享',''],pages:string[]=[],portable:string[]=[];
 for(const idea of ideas){
  const p=idea.payload,meta=[markers[ideaMarker(p)].label,p.category,...p.tags.map(t=>'#'+t)].filter(Boolean).join(' · ');
  markdown.push('## '+md(p.title),'',md(meta),'',md(p.body),'');
  let body=`<h2>${html(p.title)}</h2><small>${html(meta)}</small><p>${html(p.body)}</p>`,standalone=body;
  for(const page of p.notes??[]){
   const heading=`<h3>${html(page.title||'补充内容')}</h3>`;body+=heading;standalone+=heading;markdown.push('### '+md(page.title||'补充内容'),'');
   for(const block of page.blocks){
    if(block.type==='text'){
     const tag=block.style==='heading'?'h3':block.style==='quote'?'blockquote':'p',text=`<${tag}>${html(block.text)}</${tag}>`;
     body+=text;standalone+=text;markdown.push(md(block.text),'');
    }else{
     const match=/^data:image\/(jpeg|png|webp);base64,([A-Za-z0-9+/]+={0,2})$/.exec(block.src);
     if(!match)throw new Error('图片格式无法打包，请重新插入这张图片');
     const data=Uint8Array.from(atob(match[2]),c=>c.charCodeAt(0)),name=`images/${pictures.length+1}.${match[1]==='jpeg'?'jpg':match[1]}`;pictures.push({name,data});
     const figure=(src:string)=>`<figure><img src="${src}" alt="${html(block.caption||'想法配图')}"><figcaption>${html(block.caption)}</figcaption></figure>`;
     body+=figure(name);standalone+=figure(block.src);markdown.push(`![${md(block.caption||'想法配图')}](${name})`,'');
    }
   }
  }
  pages.push(`<article>${body}</article>`);portable.push(`<article>${standalone}</article>`);
 }
 const links=ofKind(records,'relation').filter(r=>!r.deleted&&r.payload.state!=='rejected'&&selection.has(r.payload.source)&&selection.has(r.payload.target));
 if(links.length){
  markdown.push('## 所选想法之间的关联','');let section='<article><h2>所选想法之间的关联</h2><ul>';
  for(const {payload:r} of links){const a=ideas.find(i=>i.id===r.source)!,b=ideas.find(i=>i.id===r.target)!;const text=`${a.payload.title} ↔ ${b.payload.title}（${relationTypes[r.type]}）：${r.reason}`;markdown.push('- '+md(text));section+=`<li>${html(text)}</li>`;}
  section+='</ul></article>';pages.push(section);portable.push(section);
 }
 const text=markdown.join('\n'),files:ExportFile[]=[
  {name:'README.md',data:encoder.encode('# IdeaC 想法资料包\n\n解压后打开 index.html 浏览图文；将 ideas.md 与 images 文件夹一起提供给 AI 或他人。\n仅包含你选择的想法及它们之间的关联；不包含账号、对话、密钥或内部编号。\n')},
  {name:'ideas.md',data:encoder.encode(text)},
  {name:'index.html',data:encoder.encode(documentHtml(pages.join('')))},...pictures
 ];
 return {html:documentHtml(portable.join('')),markdown:text,files,zip:zipFiles(files)};
}
