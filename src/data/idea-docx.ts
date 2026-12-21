import {ofKind,relationTypes,type RecordEnvelope} from '../domain';
import {ideaMarker,markers} from './idea-marker';
import {selectExportIdeas,zipFiles,type ExportFile} from './idea-export';

export type WordImage={data:Uint8Array<ArrayBuffer>;extension:'png'|'jpg';width:number;height:number};
type ImageReader=(src:string)=>Promise<WordImage>;
const encode=new TextEncoder();
const xml=(text:string)=>text.replace(/[\u0000-\u0008\u000B\u000C\u000E-\u001F\uFFFE\uFFFF]/g,'').replace(/[&<>"']/g,c=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&apos;'}[c]!));
const declaration='<?xml version="1.0" encoding="UTF-8" standalone="yes"?>';
const relNS='http://schemas.openxmlformats.org/package/2006/relationships';
const officeNS='http://schemas.openxmlformats.org/officeDocument/2006/relationships';
const imagePattern=/^data:image\/(png|jpeg|webp);base64,([A-Za-z0-9+/]+={0,2})$/;
const paragraph=(text:string,style='Normal',newPage=false)=>`<w:p><w:pPr><w:pStyle w:val="${style}"/>${newPage?'<w:pageBreakBefore/>':''}</w:pPr><w:r>${xml(text).split(/\r\n|\r|\n/).map(t=>`<w:t xml:space="preserve">${t}</w:t>`).join('<w:br/>')}</w:r></w:p>`;

/** Decode local images only. Convert WebP and oversized pictures for Word compatibility. */
async function readWordImage(src:string):Promise<WordImage>{
 const match=imagePattern.exec(src);if(!match)throw new Error('图片格式无法导出，请重新插入这张图片');
 const img=new Image();
 await new Promise<void>((resolve,reject)=>{
  const finish=(error?:Error)=>{clearTimeout(timer);img.onload=null;img.onerror=null;error?reject(error):resolve();};
  const timer=setTimeout(()=>finish(new Error('图片读取超时，请重试')),10000);
  img.onload=()=>finish();img.onerror=()=>finish(new Error('图片无法读取，请重新插入后导出'));img.src=src;
 });
 const width=img.naturalWidth,height=img.naturalHeight;if(!width||!height)throw new Error('图片尺寸无法读取');
 if(match[1]!=='webp'&&Math.max(width,height)<=1800)return {data:Uint8Array.from(atob(match[2]),c=>c.charCodeAt(0)),extension:match[1]==='png'?'png':'jpg',width,height};
 const canvas=document.createElement('canvas'),scale=Math.min(1,1800/Math.max(width,height));canvas.width=Math.max(1,Math.round(width*scale));canvas.height=Math.max(1,Math.round(height*scale));
 const context=canvas.getContext('2d');if(!context)throw new Error('无法准备 Word 图片');context.fillStyle='#fff';context.fillRect(0,0,canvas.width,canvas.height);context.drawImage(img,0,0,canvas.width,canvas.height);
 const data=Uint8Array.from(atob(canvas.toDataURL('image/jpeg',0.9).split(',')[1]),c=>c.charCodeAt(0));
 return {data,extension:'jpg',width:canvas.width,height:canvas.height};
}

/** Genuine, self-contained DOCX. The injected reader permits deterministic image tests. */
export async function exportIdeasDocx(records:RecordEnvelope[],ids:string[],readImage:ImageReader=readWordImage){
 const ideas=selectExportIdeas(records,ids),selection=new Set(ids),pictures:ExportFile[]=[],relationships:string[]=[];
 const paragraphs=[paragraph('我的想法','Title'),paragraph(`本文件收录所选的 ${ideas.length} 个想法、配图与它们之间的关联，可直接阅读和编辑。`,'Subtitle')];
 let imageBytes=0;
 for(const [index,{payload:p}] of ideas.entries()){
  paragraphs.push(paragraph(p.title,'Heading1',index>0),paragraph([markers[ideaMarker(p)].label,p.category,...p.tags.map(t=>'#'+t)].filter(Boolean).join(' · '),'Subtitle'));
  if(p.body)paragraphs.push(paragraph(p.body));
  for(const page of p.notes??[]){
   if(page.title)paragraphs.push(paragraph(page.title,'Heading2'));
   for(const block of page.blocks){
    if(block.type==='text'){paragraphs.push(paragraph(block.text,block.style==='heading'?'Heading2':block.style==='quote'?'Quote':'Normal'));continue;}
    if(!imagePattern.test(block.src))throw new Error('图片格式无法导出，请重新插入这张图片');
    const image=await readImage(block.src);imageBytes+=image.data.length;
    if(imageBytes>18_000_000)throw new Error('Word 图片较大，请减少选择后分批导出');
    if(!Number.isFinite(image.width)||!Number.isFinite(image.height)||image.width<=0||image.height<=0)throw new Error('图片尺寸无法读取');
    const n=pictures.length+1,name=`media/image${n}.${image.extension}`,rid=`image${n}`;
    pictures.push({name:'word/'+name,data:image.data});relationships.push(`<Relationship Id="${rid}" Type="${officeNS}/image" Target="${name}"/>`);
    const scale=Math.min(1,624/image.width,660/image.height),cx=Math.round(image.width*scale*9525),cy=Math.round(image.height*scale*9525);
    paragraphs.push(`<w:p><w:pPr><w:spacing w:before="160" w:after="100"/>${block.caption?'<w:keepNext/>':''}</w:pPr><w:r><w:drawing><wp:inline distT="0" distB="0" distL="0" distR="0"><wp:extent cx="${cx}" cy="${cy}"/><wp:docPr id="${n}" name="配图 ${n}" descr="${xml(block.caption||'想法配图')}"/><wp:cNvGraphicFramePr><a:graphicFrameLocks noChangeAspect="1"/></wp:cNvGraphicFramePr><a:graphic><a:graphicData uri="http://schemas.openxmlformats.org/drawingml/2006/picture"><pic:pic><pic:nvPicPr><pic:cNvPr id="${n}" name="配图 ${n}"/><pic:cNvPicPr/></pic:nvPicPr><pic:blipFill><a:blip r:embed="${rid}"/><a:stretch><a:fillRect/></a:stretch></pic:blipFill><pic:spPr><a:xfrm><a:off x="0" y="0"/><a:ext cx="${cx}" cy="${cy}"/></a:xfrm><a:prstGeom prst="rect"><a:avLst/></a:prstGeom></pic:spPr></pic:pic></a:graphicData></a:graphic></wp:inline></w:drawing></w:r></w:p>`);
    if(block.caption)paragraphs.push(paragraph(block.caption,'Caption'));
   }
  }
 }
 const links=ofKind(records,'relation').filter(r=>!r.deleted&&r.payload.state!=='rejected'&&selection.has(r.payload.source)&&selection.has(r.payload.target));
 if(links.length){paragraphs.push(paragraph('所选想法之间的关联','Heading1',true));for(const {payload:r} of links){const a=ideas.find(i=>i.id===r.source)!,b=ideas.find(i=>i.id===r.target)!;paragraphs.push(paragraph(`${a.payload.title} 与 ${b.payload.title}`,'Heading2'),paragraph(`${relationTypes[r.type]}：${r.reason}`));}}
 const styles=declaration+`<w:styles xmlns:w="http://schemas.openxmlformats.org/wordprocessingml/2006/main"><w:docDefaults><w:rPrDefault><w:rPr><w:rFonts w:ascii="Calibri" w:hAnsi="Calibri" w:eastAsia="Microsoft YaHei"/><w:sz w:val="24"/><w:color w:val="000000"/><w:lang w:val="zh-CN" w:eastAsia="zh-CN"/></w:rPr></w:rPrDefault><w:pPrDefault><w:pPr><w:spacing w:after="160" w:line="360" w:lineRule="auto"/><w:widowControl/></w:pPr></w:pPrDefault></w:docDefaults><w:style w:type="paragraph" w:default="1" w:styleId="Normal"><w:name w:val="Normal"/></w:style>${[['Title','36'],['Heading1','32'],['Heading2','26'],['Subtitle','21'],['Caption','20'],['Quote','24']].map(([name,size])=>`<w:style w:type="paragraph" w:styleId="${name}"><w:name w:val="${name}"/><w:basedOn w:val="Normal"/><w:pPr>${name==='Title'||name.startsWith('Heading')?'<w:keepNext/><w:spacing w:before="240" w:after="160"/>':''}${name==='Quote'?'<w:ind w:left="360"/>':''}</w:pPr><w:rPr><w:sz w:val="${size}"/><w:color w:val="${name==='Subtitle'||name==='Caption'?'595959':'000000'}"/>${name==='Title'||name.startsWith('Heading')?'<w:b/>':''}</w:rPr></w:style>`).join('')}</w:styles>`;
 const document=declaration+`<w:document xmlns:w="http://schemas.openxmlformats.org/wordprocessingml/2006/main" xmlns:r="${officeNS}" xmlns:wp="http://schemas.openxmlformats.org/drawingml/2006/wordprocessingDrawing" xmlns:a="http://schemas.openxmlformats.org/drawingml/2006/main" xmlns:pic="http://schemas.openxmlformats.org/drawingml/2006/picture"><w:body>${paragraphs.join('')}<w:sectPr><w:pgSz w:w="12240" w:h="15840"/><w:pgMar w:top="1440" w:right="1440" w:bottom="1440" w:left="1440" w:header="720" w:footer="720" w:gutter="0"/></w:sectPr></w:body></w:document>`;
 const parts:Record<string,string>={
  '[Content_Types].xml':declaration+`<Types xmlns="http://schemas.openxmlformats.org/package/2006/content-types"><Default Extension="rels" ContentType="application/vnd.openxmlformats-package.relationships+xml"/><Default Extension="xml" ContentType="application/xml"/><Default Extension="png" ContentType="image/png"/><Default Extension="jpg" ContentType="image/jpeg"/><Override PartName="/word/document.xml" ContentType="application/vnd.openxmlformats-officedocument.wordprocessingml.document.main+xml"/><Override PartName="/word/styles.xml" ContentType="application/vnd.openxmlformats-officedocument.wordprocessingml.styles+xml"/></Types>`,
  '_rels/.rels':declaration+`<Relationships xmlns="${relNS}"><Relationship Id="document" Type="${officeNS}/officeDocument" Target="word/document.xml"/></Relationships>`,
  'word/document.xml':document,'word/styles.xml':styles,
  'word/_rels/document.xml.rels':declaration+`<Relationships xmlns="${relNS}"><Relationship Id="styles" Type="${officeNS}/styles" Target="styles.xml"/>${relationships.join('')}</Relationships>`
 };
 return zipFiles([...Object.entries(parts).map(([name,text])=>({name,data:encode.encode(text)})),...pictures]);
}
