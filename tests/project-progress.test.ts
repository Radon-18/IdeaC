import {test,expect} from 'vitest';
import {PROJECT_PAGE_ID,readProject,setProjectField,setProjectTask} from '../src/data/project-progress';
import {payloadSchemas,type Idea} from '../src/domain';
const base:Idea={title:'小项目',body:'原文',tags:[],category:'',status:'new',watch:false,position:{x:0,y:0}};
test('project goals, improvements and completed tasks survive the existing cloud schema',()=>{
 let notes=setProjectField([], 'goal','做一个能演示的版本');
 notes=setProjectField(notes,'improvements','简化首页');
 const id=crypto.randomUUID();notes=setProjectTask(notes,id,'画出首页',false);notes=setProjectTask(notes,id,'画出首页',true);
 const parsed=payloadSchemas.idea.parse({...base,notes});const project=readProject(parsed.notes);
 expect(project.goal).toBe('做一个能演示的版本');expect(project.improvements).toBe('简化首页');expect(project.tasks).toEqual([{id,text:'画出首页',done:true}]);
 expect(JSON.stringify(parsed.notes)).toContain('☑ 画出首页');expect(JSON.stringify(parsed.notes)).toContain('目标：');
});
test('editing project progress retains other pages and unrecognized blocks from older clients',()=>{
 const extra={id:crypto.randomUUID(),type:'text' as const,text:'旧客户端补充',style:'body' as const,size:16 as const,color:'#344965'};
 const other={id:crypto.randomUUID(),title:'旅行',blocks:[extra]};
 let notes=[other,...setProjectField([],'goal','目标')];notes=notes.map(p=>p.id===PROJECT_PAGE_ID?{...p,blocks:[...p.blocks,extra]}:p);
 const changed=setProjectField(notes,'next','约一次用户访谈');expect(changed[0]).toEqual(other);expect(changed.find(p=>p.id===PROJECT_PAGE_ID)?.blocks).toContainEqual(extra);
 expect(()=>setProjectField(Array.from({length:30},()=>({...other,id:crypto.randomUUID()})),'goal','超额')).toThrow('页面');
});
