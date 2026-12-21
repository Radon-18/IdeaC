import type {Idea,NoteBlock} from '../domain';
export const BODY_PHOTOS_ID='00000000-0000-4000-8000-000000000011';
export type Pages=NonNullable<Idea['notes']>;
export type Photo=Extract<NoteBlock,{type:'image'}>;
// Apply only to the unchanged image. An asynchronous reply must not restore deleted content.
export function applyPhotoAnalysis(pages:Pages,pageId:string,original:Photo,analysis:string):Pages{
 return pages.map(p=>p.id!==pageId?p:{...p,blocks:p.blocks.map(b=>b.id===original.id&&b.type==='image'&&b.src===original.src&&b.caption===original.caption?{...b,caption:`AI：${analysis}`.slice(0,500)}:b)});
}
