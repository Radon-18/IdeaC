import type {Idea,NoteBlock} from '../domain';
type Pages=NonNullable<Idea['notes']>;
import {PROJECT_PAGE_ID,fields,type ProjectField} from '../../supabase/functions/_shared/project-read';
export {PROJECT_PAGE_ID,readProject,type ProjectField} from '../../supabase/functions/_shared/project-read';
const textBlock=(id:string,text:string):NoteBlock=>({id,type:'text',text,style:'body',size:16,color:'#344965'});
function update(notes:Pages,id:string,block:NoteBlock|null):Pages{
 const page=notes.find(p=>p.id===PROJECT_PAGE_ID);
 if(!page&&notes.length>=30)throw Error('想法已有 30 个页面，请先整理页面再添加项目跟进。');
 if(!page&&!block)return notes;
 const blocks=page?.blocks??[],exists=blocks.some(b=>b.id===id);
 if(!exists&&block&&blocks.length>=80)throw Error('项目记录已满，请整理待办或进展后继续。');
 const next=block?(exists?blocks.map(b=>b.id===id?block:b):[...blocks,block]):blocks.filter(b=>b.id!==id);
 const updated={id:PROJECT_PAGE_ID,title:page?.title??'项目跟进',blocks:next};
 return page?notes.map(p=>p.id===PROJECT_PAGE_ID?updated:p):[...notes,updated];
}
export function setProjectField(notes:Pages,field:ProjectField,value:string){const [id,label]=fields[field];return update(notes,id,textBlock(id,`${label}：\n${value.slice(0,59000)}`));}
export function setProjectTask(notes:Pages,id:string,text:string|null,done:boolean){return update(notes,id,text!==null?textBlock(id,`${done?'☑':'☐'} ${text.slice(0,1000)}`):null);}
export function setProjectMarker(notes:Pages,id:string,text:string){return update(notes,id,textBlock(id,text));}
