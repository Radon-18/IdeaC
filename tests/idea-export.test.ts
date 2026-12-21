import {describe,it,expect} from 'vitest';
import {exportIdeas} from '../src/data/idea-export';
import type {RecordEnvelope} from '../src/domain';
const photo='data:image/png;base64,iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAQAAAC1HAwCAAAAC0lEQVR42mP8/x8AAwMCAO+j5ioAAAAASUVORK5CYII=';
const idea=(id:string,title:string,deleted=false):RecordEnvelope<'idea'>=>({id,kind:'idea',version:1,deleted,createdAt:'2026-11-24T00:00:00Z',updatedAt:'2026-11-24T00:00:00Z',payload:{title,body:'正文',tags:['生活'],category:'生活',status:'new',watch:false,position:{x:0,y:0}}});
describe('shareable idea export',()=>{
 it('includes only selected live ideas with escaped text and self-contained pictures',()=>{
  const selected=idea('private-id','<img src=x onerror=alert(1)>');selected.payload.notes=[{id:'page-private',title:'照片',blocks:[{id:'image-private',type:'image',src:photo,caption:'<script>坏代码</script>'}]}];
  const result=exportIdeas([selected,idea('other','不可导出的秘密'),idea('deleted','已删除的秘密',true)],['private-id']);
  expect(result.html).toContain('&lt;img');expect(result.html).toContain(photo);expect(result.html).not.toContain('<script>');
  for(const value of ['private-id','page-private','image-private','不可导出的秘密','已删除的秘密'])expect(result.html+result.markdown).not.toContain(value);
  expect(result.markdown).toContain('images/1.png');expect(result.files.map(f=>f.name)).toEqual(['README.md','ideas.md','index.html','images/1.png']);
  const zip=new DataView(result.zip.buffer);expect(zip.getUint32(0,true)).toBe(0x04034b50);expect(zip.getUint32(result.zip.length-22,true)).toBe(0x06054b50);expect(zip.getUint16(result.zip.length-12,true)).toBe(4);
 });
 it('does not leak names or reasons from links to an unselected idea',()=>{
  const a=idea('a','想法甲'),b=idea('b','想法乙'),r:RecordEnvelope<'relation'>={...a,id:'r',kind:'relation',payload:{source:'a',target:'b',type:'complement',state:'confirmed',origin:'ai',reason:'只有都选中才出现'}};
  expect(exportIdeas([a,b,r],['a']).markdown).not.toContain('只有都选中才出现');
  expect(exportIdeas([a,b,r],['a','b']).markdown).toContain('只有都选中才出现');
 });
 it('rejects empty selection, deleted ideas and unsafe image sources rather than exporting substitutes',()=>{
  expect(()=>exportIdeas([],[])).toThrow();expect(()=>exportIdeas([idea('a','删除',true)],['a'])).toThrow();
  const a=idea('a','图片');a.payload.notes=[{id:'p',title:'',blocks:[{id:'i',type:'image',src:'https://private.example/image',caption:''}]}];
  expect(()=>exportIdeas([a],['a'])).toThrow('图片');
 });
});
