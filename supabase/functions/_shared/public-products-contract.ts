import {z} from 'zod';
export function isPublicSource(value:string){
 try{const url=new URL(value),host=url.hostname.toLowerCase().replace(/\.$/,'');return ['https:','http:'].includes(url.protocol)&&!url.username&&!url.password&&host.includes('.')&&!/^[\d.]+$/.test(host)&&!host.includes(':')&&!/(^|\.)(localhost|local|internal|test|invalid)$/.test(host);}catch{return false;}
}
export const publicProductsInput=z.object({action:z.literal('public-products'),ideaId:z.uuid(),query:z.string().trim().min(2).max(300),consent:z.literal(true)});
export const publicProductsResult=z.object({
 query:z.string().max(300),checkedAt:z.iso.datetime({offset:true}),notice:z.string().max(1000),
 items:z.array(z.object({title:z.string().min(1).max(300),url:z.string().max(2000).refine(isPublicSource),excerpt:z.string().min(1).max(500),similarity:z.string().min(1).max(700)})).max(3)
});
export type PublicProductsResult=z.infer<typeof publicProductsResult>;
