import {describe,it,expect} from 'vitest';
import {exportIdeasDocx,type WordImage} from '../src/data/idea-docx';
import type {RecordEnvelope} from '../src/domain';
const photo='data:image/png;base64,iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAQAAAC1HAwCAAAAC0lEQVR42mP8/x8AAwMCAO+j5ioAAAAASUVORK5CYII=';
const idea=(id:string,title:string):RecordEnvelope<'idea'>=>({id,kind:'idea',version:1,deleted:false,createdAt:'2026-11-25',updatedAt:'2026-11-25',payload:{title,body:'第一段 & <文字>\n第二段\u0001',tags:['生活'],category:'随想',status:'new',watch:false,position:{x:0,y:0}}});
const image:WordImage={data:Uint8Array.from(atob(photo.split(',')[1]),c=>c.charCodeAt(0)),extension:'png',width:600,height:1200};
function unzip(bytes:Uint8Array){const view=new DataView(bytes.buffer,bytes.byteOffset,bytes.byteLength),files=new Map<string,Uint8Array>();let pos=0;while(view.getUint32(pos,true)===0x04034b50){const size=view.getUint32(pos+18,true),n=view.getUint16(pos+26,true),extra=view.getUint16(pos+28,true),start=pos+30+n+extra;files.set(new TextDecoder().decode(bytes.slice(pos+30,pos+30+n)),bytes.slice(start,start+size));pos=start+size;}return files;}
describe('Word idea export',()=>{
 it('writes readable paragraphs and embedded images, without private IDs or other ideas',async()=>{
  const a=idea('secret-id','花园 <夏天>');a.payload.notes=[{id:'secret-page',title:'照片',blocks:[{id:'secret-image',type:'image',src:photo,caption:'阳台 & 花朵'}]}];
  const files=unzip(await exportIdeasDocx([a,idea('other','不应导出')],['secret-id'],async()=>image));
  const xml=new TextDecoder().decode(files.get('word/document.xml'));
  expect(files.has('[Content_Types].xml')).toBe(true);expect(files.get('word/media/image1.png')).toEqual(image.data);
  expect(xml).toContain('花园 &lt;夏天&gt;');expect(xml).toContain('阳台 &amp; 花朵');expect(xml).toContain('<w:br/>');expect(xml).toContain('r:embed="image1"');
  for(const text of ['secret-id','secret-page','secret-image','不应导出','\u0001'])expect(xml).not.toContain(text);
  const rels=new TextDecoder().decode(files.get('word/_rels/document.xml.rels'));expect(rels).toContain('media/image1.png');expect(rels).not.toContain('TargetMode="External"');
  const size=/<wp:extent cx="(\d+)" cy="(\d+)"/.exec(xml)!;expect(Number(size[2])/Number(size[1])).toBe(2);expect(Number(size[2])).toBeLessThanOrEqual(6300000);
 });
 it('exports a relation only when both ends are selected',async()=>{
  const a=idea('a','甲'),b=idea('b','乙'),r:RecordEnvelope<'relation'>={...a,id:'r',kind:'relation',payload:{source:'a',target:'b',type:'complement',state:'confirmed',origin:'ai',reason:'两个想法的关联理由'}};
  for(const ids of [['a'],['a','b']]){const xml=new TextDecoder().decode(unzip(await exportIdeasDocx([a,b,r],ids)).get('word/document.xml'));expect(xml.includes('两个想法的关联理由')).toBe(ids.length===2);}
 });
 it('rejects an unsafe or undecodable image without producing a partial Word file',async()=>{
  const a=idea('a','图');a.payload.notes=[{id:'p',title:'',blocks:[{id:'i',type:'image',src:'https://private/image.png',caption:''}]}];
  await expect(exportIdeasDocx([a],['a'],async()=>image)).rejects.toThrow('图片');
  a.payload.notes[0].blocks[0]={id:'i',type:'image',src:photo,caption:''};
  await expect(exportIdeasDocx([a],['a'],async()=>{throw Error('图片无法读取');})).rejects.toThrow('图片无法读取');
  await expect(exportIdeasDocx([a],[])).rejects.toThrow('请选择');
 });
});
