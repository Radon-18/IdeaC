import {describe,it,expect} from 'vitest';
import {ideaMarker,markIdea,markerVisual} from '../src/data/idea-marker';
import {readProject,setProjectField,setProjectTask} from '../src/data/project-progress';
import type {Idea} from '../src/domain';
import {exportIdeas} from '../src/data/idea-export';
const base:Idea={title:'计划',body:'内容',tags:['生活'],category:'未分类',status:'new',position:{x:0,y:0},watch:false};
describe('idea markers',()=>{
 it('maps legacy records without changing them',()=>{expect(ideaMarker(base)).toBe('idle');expect(ideaMarker({...base,status:'validating'})).toBe('tracking');expect(ideaMarker({...base,status:'abandoned'})).toBe('paused');expect(base.notes).toBeUndefined();});
 it('persists ordinary independently of legacy status and keeps all project notes',()=>{
  const notes=setProjectTask(setProjectField([],'goal','保留目标'),'12345678-1234-4234-9234-123456789abc','完成初稿',true);
  const marked=markIdea({...base,notes},'ordinary');expect(ideaMarker(JSON.parse(JSON.stringify(marked)))).toBe('ordinary');expect(readProject(marked.notes)).toMatchObject({goal:'保留目标',tasks:[{text:'完成初稿',done:true}]});
  const next=markIdea(marked,'tracking');expect(ideaMarker(next)).toBe('tracking');expect(next.status).toBe('research');expect(readProject(next.notes).goal).toBe('保留目标');expect(next.notes?.[0].blocks.length).toBe(3);
 });
 it('gives tracking brighter stars and shelving a dark star in every theme',()=>{expect(markerVisual('tracking','#abcdef').glow).toBeGreaterThan(markerVisual('idle','#abcdef').glow);expect(markerVisual('paused','#abcdef').color).toBe('#30343b');expect(markerVisual('ordinary','#abcdef').color).toBe('#abcdef');});
 it('uses the same ordinary status in exported reading files',()=>{const r={id:'example',kind:'idea' as const,deleted:false,version:1,createdAt:'2026-11-30T00:00:00Z',updatedAt:'2026-11-30T00:00:00Z',payload:markIdea(base,'ordinary')};const result=exportIdeas([r],[r.id]);expect(result.markdown).toContain('普通 · 未分类');expect(result.html).not.toContain('新想法');});
});
