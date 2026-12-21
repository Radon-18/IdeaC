import {z} from 'zod';
import type {ResearchPlan} from './creative-research-contract.ts';
import {isPublicSource} from './public-products-contract.ts';
export const fields={title:'提炼标题',summary:'核心创意',problem:'待解决的问题',audience:'目标用户',features:'功能与模式',requirements:'实现条件',market:'可能的需求',unknowns:'尚待确认',next:'下一步验证'} as const;
export type Field=keyof typeof fields;
const keys=Object.keys(fields) as [Field,...Field[]];
export const profileSchema=z.object({...Object.fromEntries(keys.map(k=>[k,z.string().max(900).optional()])) as Record<Field,z.ZodOptional<z.ZodString>>,explicit:z.array(z.enum(keys)).optional()});
export const editsSchema=z.partialRecord(z.enum(keys),z.string().max(900));
export function profileFrom(plan:ResearchPlan,text:string){
 const p=plan.profile;
 const info={title:p?.title??plan.need,summary:p?.summary??plan.need,problem:p?.problem??plan.need,audience:p?.audience??plan.audience,features:p?.features??plan.features.join('、'),requirements:p?.requirements??plan.technology.join('、'),market:p?.market??'',unknowns:p?.unknowns??'',next:p?.next??''};
 return {...info,explicit:(p?.explicit??[]).filter(k=>info[k]&&text.includes(info[k]))};
}
export const marketPlan=z.array(z.object({
 name:z.string().trim().min(1).max(48),kind:z.enum(['stars','issues','release','news','price','cost','policy','demand','worldbank']),
 keyword:z.string().trim().min(2).max(60).regex(/^[\p{L}\d .+_-]+$/u).refine(q=>!/(?:\d[ .-]?){7}|sk-|bearer|已省略/i.test(q)),
 region:z.string().max(36),hours:z.number().int().min(1).max(8760)
})).max(12);
export const pointSchema=z.object({key:z.string(),name:z.string(),kind:z.string(),value:z.union([z.number(),z.string()]),unit:z.string(),region:z.string(),source:z.string().refine(isPublicSource),observedAt:z.iso.datetime({offset:true}),publishedAt:z.iso.date().optional(),fetchedAt:z.iso.datetime({offset:true})});
export type Point=z.infer<typeof pointSchema>;
export type Sensitivity='low'|'normal'|'high';
export const eventSchema=z.object({key:z.string(),reason:z.string(),source:z.string().refine(isPublicSource),observedAt:z.string(),risk:z.boolean(),change:z.number().nullable()});
export type MarketEvent=z.infer<typeof eventSchema>;
export const assessmentSchema=z.object({state:z.enum(['暂待验证','值得关注','出现新机会','建议深入研究','实施条件改善','风险上升']),reason:z.string().max(600),sources:z.array(z.string().refine(isPublicSource))});
export const observationSchema=z.object({points:z.array(pointSchema),events:z.array(eventSchema),missing:z.array(z.string()),potential:assessmentSchema,interpretation:z.string().optional()});
export type Observation=z.infer<typeof observationSchema>;
export function comparableSource(a:Point,b:Point){
 const bulletin=/^https:\/\/xmsyj\.moa\.gov\.cn\/jcyj\/\d{6}\/t\d{8}_\d{6,10}\.htm$/;
 return a.name===b.name&&a.key===b.key&&a.kind===b.kind&&a.unit===b.unit&&a.region===b.region&&
  (a.source===b.source||(a.region==='中国全国'&&bulletin.test(a.source)&&bulletin.test(b.source)));
}
export function compareSeries(a:Point,b:Point){
 if(!comparableSource(a,b)||Date.parse(a.observedAt)<=Date.parse(b.observedAt)||typeof a.value!=='number'||typeof b.value!=='number'||!b.value)return null;
 return 100*(a.value-b.value)/Math.abs(b.value);
}
export const planningExtension='另输出 profile 对象，包含 title,summary,problem,audience,features,requirements,market,unknowns,next 各一个简短中文字符串，不明处留空。explicit 数组只列逐字出现在原文的字段名。输出 indicators 数组，按具体需要推荐追踪指标，每项为 {name,kind,keyword,region,hours}。kind 可选 stars,issues,release,news,price,cost,policy,demand,worldbank。GitHub 类适用于软件，新闻、供需、政策、成本与价格按场景组合，避免单看售价判断机会。keyword 只能使用通用主题词，无地址、姓名、企业隐私、整句、特殊符号，worldbank 用两位国家代码加空格及官方指标代码。中国全国行情可使用 region=CN，price 用生猪、生猪收购价、猪肉、白条肉或仔猪，cost 用玉米、豆粕或育肥猪配合饲料。指定地区应保留当地指标，不得冒充当地报价。仅用户明确指定欧盟国家时，猪胴体报价 price 的 keyword 使用 pigmeat E，谷物原料 cost 使用官方英文品名如 Maize，region 使用国家两位大写代码。不得将国外价格作为本地替代。外汇成本 cost 可使用 USD CNY 这类币对。hours 为更新间隔整数小时，1 到 8760。最多 12 个，简单创意可为空。';
