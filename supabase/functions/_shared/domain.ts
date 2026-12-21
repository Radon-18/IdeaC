import {profileSchema} from './market-contract.ts';
import { z } from 'zod';

export const statuses = {new:'新想法',research:'项目跟进',validating:'验证中',paused:'暂时搁置',abandoned:'已抛弃'} as const;
export const relationTypes = {similar:'相似',complement:'互补',extend:'延伸',conflict:'冲突',combine:'组合'} as const;
const text=z.string().max(60000);
const color=z.string().regex(/^#[0-9a-fA-F]{6}$/);
export const noteBlockSchema=z.discriminatedUnion('type',[
 z.object({id:z.uuid(),type:z.literal('text'),text,style:z.enum(['body','heading','quote']),size:z.union([z.literal(14),z.literal(16),z.literal(18),z.literal(22),z.literal(28)]),color}),
 z.object({id:z.uuid(),type:z.literal('image'),src:z.string().max(250000).regex(/^data:image\/(jpeg|png|webp);base64,[A-Za-z0-9+/]+={0,2}$/),caption:z.string().max(500)})
]);
const notesSchema=z.array(z.object({id:z.uuid(),title:z.string().max(120),blocks:z.array(noteBlockSchema).max(80)})).max(30);
export type NoteBlock=z.infer<typeof noteBlockSchema>;
const sourceSchema=z.object({id:z.string(),title:text,url:z.url().refine(v=>/^https?:\/\//.test(v)),snippet:text,provider:z.enum(['github','web']),queriedAt:z.iso.datetime({offset:true}),confidence:z.enum(['source','unverified'])});
export const reportSections=['想法摘要','现实问题与价值','目标用户群体','竞品对比','主要差异化','技术实现方案','开发难度','预计时间','工具、材料与资源','成本估算及依据','市场需求假设','商业模式可能性','主要风险','反对意见','最小可行产品建议','第一项可执行任务'] as const;
export const payloadSchemas={
 idea:z.object({title:z.string().trim().min(1).max(160),body:text,tags:z.array(z.string().max(40)).max(30),category:z.string().max(80),status:z.enum(['new','research','validating','paused','abandoned']),position:z.object({x:z.number().finite(),y:z.number().finite(),z:z.number().finite().optional()}),watch:z.boolean(),notes:notesSchema.optional(),appearance:z.object({shape:z.enum(['star','circle','diamond','heart']),color}).optional()}).refine(v=>new TextEncoder().encode(JSON.stringify(v)).length<=1600000,{message:'这条想法的图片和文字已超过保存容量，请减少图片或分成多个想法'}),
 relation:z.object({source:z.uuid(),target:z.uuid(),type:z.enum(['similar','complement','extend','conflict','combine']),reason:text,state:z.enum(['suggested','confirmed','rejected']),origin:z.enum(['manual','ai'])}),
 settings:z.object({theme:z.enum(['mist','forest','apricot','lavender','midnight','rose','custom']).optional(),customTheme:z.object({color,background:color}).optional(),saveAnalysis:z.boolean().optional(),active:z.boolean(),chat:z.boolean(),frequencyHours:z.number().int().min(1).max(168),dailyCalls:z.number().int().min(0).max(100),profile:text,model:z.string().max(200),reducedMotion:z.boolean(),dailyBrief:z.boolean(),briefTime:z.string().regex(/^([01]\d|2[0-3]):[0-5]\d$/).optional(),researchConsent:z.boolean(),creativeAutoResearch:z.boolean().optional()}),
 message:z.object({sources:z.array(sourceSchema).max(8).optional(),profile:profileSchema.optional(),role:z.enum(['user','assistant']),content:text,ideaId:z.uuid().nullable(),citations:z.array(z.uuid()),threadId:z.uuid()}),
 report:z.object({ideaId:z.uuid(),title:text,sections:z.array(z.object({heading:text,content:text,sourceIds:z.array(z.string())})),sources:z.array(sourceSchema),queries:z.array(text),limitations:z.array(text),generatedAt:z.iso.datetime({offset:true})}),
 brief:z.object({day:z.string(),content:text,ideaIds:z.array(z.uuid()),sources:z.array(sourceSchema),fingerprint:z.string()}),
 monitor:z.object({ideaId:z.uuid(),previous:text,conclusion:text,significant:z.boolean(),sources:z.array(sourceSchema),checkedAt:z.iso.datetime({offset:true}),fingerprint:z.string()}),
 notice:z.object({title:text,body:text,ideaId:z.uuid().nullable(),read:z.boolean(),sources:z.array(sourceSchema)})
};
export type Kind=keyof typeof payloadSchemas;
export type Payloads={[K in Kind]:z.infer<(typeof payloadSchemas)[K]>};
export type Idea=Payloads['idea'];
export type Source=z.infer<typeof sourceSchema>;
export type Settings=Payloads['settings'];
export const defaultSettings:Settings={active:false,chat:true,frequencyHours:24,dailyCalls:10,profile:'',model:'',reducedMotion:false,dailyBrief:false,researchConsent:false};
export const SETTINGS_ID='00000000-0000-4000-8000-000000000010';
export interface RecordEnvelope<K extends Kind=Kind>{id:string;kind:K;payload:Payloads[K];version:number;createdAt:string;updatedAt:string;deleted:boolean}
export interface Operation {opId:string;id:string;kind:Kind;payload:Payloads[Kind];baseVersion:number;deleted:boolean;createdAt:string;attempts:number;nextAttemptAt:number;error?:string}
export interface Conflict {id:string;remote:RecordEnvelope;detectedAt:string}
export type PushResult={status:'applied'|'conflict';record:RecordEnvelope};
export interface SyncTransport {push(op:Operation):Promise<PushResult>;pull():Promise<RecordEnvelope[]>}
export function ofKind<K extends Kind>(records:RecordEnvelope[],kind:K):RecordEnvelope<K>[] {return records.filter(r=>r.kind===kind) as RecordEnvelope<K>[];}
export const envelopeSchema=z.object({id:z.uuid(),kind:z.enum(['idea','relation','settings','message','report','brief','monitor','notice']),payload:z.unknown(),version:z.number().int().nonnegative(),createdAt:z.iso.datetime({offset:true}),updatedAt:z.iso.datetime({offset:true}),deleted:z.boolean()}).superRefine((r,ctx)=>{const result=payloadSchemas[r.kind].safeParse(r.payload);if(!result.success)ctx.addIssue({code:'custom',message:'记录内容不符合类型 '+r.kind});});
export function parseRecord(input:unknown):RecordEnvelope{const r=envelopeSchema.parse(input) as RecordEnvelope;return {...r,createdAt:new Date(r.createdAt).toISOString(),updatedAt:new Date(r.updatedAt).toISOString()};}
export function errorMessage(error:unknown):string{return error instanceof Error?error.message:'操作失败，请重试';}
