import {z} from 'zod';
import type {ResearchEvidence} from './creative-research-contract.ts';
import type {Fetcher} from './providers.ts';
import {isPublicSource} from './public-products-contract.ts';

// No HTML or model-supplied URL is ever fetched. The community index is a narrow fallback.
export async function readPublic(url:string,request:Fetcher){
 const r=await request(url,{headers:{Accept:'application/json','User-Agent':'IdeaC-research'},redirect:'error',signal:AbortSignal.timeout(12000)});
 if(!r.ok)throw new Error('HTTP '+r.status);
 if(Number(r.headers.get('content-length'))>2000000)throw new Error('Response too large');
 return await r.json() as unknown;
}
export async function discussionIndex(query:string,request:Fetcher,latest=false){
 const url='https://hn.algolia.com/api/v1/'+(latest?'search_by_date':'search')+'?tags=story&query='+encodeURIComponent(query)+'&hitsPerPage=20';
 const payload=z.object({hits:z.array(z.unknown())}).parse(await readPublic(url,request));
 return payload.hits.flatMap(row=>{
  const result=z.object({objectID:z.string().regex(/^\d+$/),title:z.string().trim().min(1).max(300),created_at:z.iso.datetime({offset:true}),story_text:z.string().nullish()}).safeParse(row);
  if(!result.success)return [];
  const hit=result.data,source='https://news.ycombinator.com/item?id='+hit.objectID;
  const item:ResearchEvidence={id:hit.objectID,title:hit.title,url:source,kind:'discussion',platform:'Hacker News',excerpt:(hit.title+' '+(hit.story_text??'').replace(/<[^>]+>/g,' ')).slice(0,900),verification:'search-index',checkedAt:new Date().toISOString()};
  return [{item,published:hit.created_at}];
 });
}
export async function newsIndex(keyword:string,request:Fetcher){
 const data=z.object({articles:z.array(z.unknown())}).parse(await readPublic('https://api.gdeltproject.org/api/v2/doc/doc?mode=ArtList&format=json&sort=DateDesc&timespan=7d&query='+encodeURIComponent(keyword),request));
 return data.articles.flatMap(a=>{
  const result=z.object({url:z.string().max(2000).refine(isPublicSource),title:z.string().max(400),seendate:z.string().regex(/^\d{8}T\d{6}Z$/)}).safeParse(a);
  if(!result.success)return [];
  const {url,title,seendate}=result.data;
  const seen=seendate.replace(/^(\d{4})(\d\d)(\d\d)T(\d\d)(\d\d)(\d\d)Z$/,'$1-$2-$3T$4:$5:$6Z');
  return Number.isFinite(Date.parse(seen))?[{url,title,seen}]:[];
 });
}
