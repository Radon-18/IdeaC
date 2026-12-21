import type {Idea} from './domain.ts';
export const PROJECT_PAGE_ID='a582a341-17ab-49b3-9f70-000000000001';
export const fields={goal:['a582a341-17ab-49b3-9f70-000000000002','目标'],next:['a582a341-17ab-49b3-9f70-000000000003','下一步'],improvements:['a582a341-17ab-49b3-9f70-000000000004','改进点'],progress:['a582a341-17ab-49b3-9f70-000000000005','进展记录']} as const;
export type ProjectField=keyof typeof fields;
export function readProject(notes:Idea['notes']){
 const blocks=notes?.find(p=>p.id===PROJECT_PAGE_ID)?.blocks??[];
 const value=(field:ProjectField)=>{const [id,label]=fields[field],block=blocks.find(b=>b.id===id);if(block?.type!=='text')return '';return block.text.startsWith(`${label}：\n`)?block.text.slice(label.length+2):block.text;};
 return {goal:value('goal'),next:value('next'),improvements:value('improvements'),progress:value('progress'),tasks:blocks.flatMap(b=>b.type==='text'&&/^[☐☑] /.test(b.text)?[{id:b.id,text:b.text.slice(2),done:b.text.startsWith('☑')}]:[])};
}
export const markers={tracking:{label:'跟进中',color:'#d54552'},idle:{label:'未开始',color:'#269764'},ordinary:{label:'普通',color:'#c18b12'},paused:{label:'已搁置',color:'#30343b'}} as const;
export type IdeaMarker=keyof typeof markers;
export const MARKER_ID='a582a341-17ab-49b3-9f70-000000000006';
export function ideaMarker(idea:Idea):IdeaMarker{
 const block=idea.notes?.find(p=>p.id===PROJECT_PAGE_ID)?.blocks.find(b=>b.id===MARKER_ID);
 if(block?.type==='text'){const found=(Object.keys(markers) as IdeaMarker[]).find(k=>block.text===`项目状态：${markers[k].label}`);if(found)return found;}
 return idea.status==='research'||idea.status==='validating'?'tracking':idea.status==='paused'||idea.status==='abandoned'?'paused':'idle';
}
