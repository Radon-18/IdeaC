import type {Fetcher} from './providers.ts';

// Fixed public statistical bulletins. Only read numeric observations. Never render page markup.
const origin='https://xmsyj.moa.gov.cn/jcyj/';
const subjects=new Map([
 ['生猪','全国生猪平均价格'],['猪肉','全国猪肉平均价格'],['仔猪','全国仔猪平均价格'],
 ['生猪收购价','生猪定点屠宰企业生猪平均收购价格为'],['白条肉','白条肉平均出厂价格为'],
 ['玉米','全国玉米平均价格'],['豆粕','全国豆粕平均价格'],['育肥猪配合饲料','育肥猪配合饲料平均价格']
]);
export function nationalSeries(kind:string,region:string,keyword:string){
 if(!['CN','全国','中国','中国全国'].includes(region))return;
 const key=keyword.replace(/^全国/,'').replace(/(?:平均)?价格$/,'').replace(/^生猪收购$/,'生猪收购价');
 const cost=['玉米','豆粕','育肥猪配合饲料'].includes(key);
 if(!subjects.has(key)||kind!==(cost?'cost':'price'))return;
 return key;
}
async function read(path:string,request:Fetcher){
 if(path!=='index.htm'&&!/^\d{6}\/t\d{8}_\d{6,10}\.htm$/.test(path))throw new Error('Invalid report path');
 const r=await request(origin+path,{redirect:'error',signal:AbortSignal.timeout(11000),headers:{Accept:'text/html','User-Agent':'IdeaC-market'}});
 if(!r.ok)throw new Error('HTTP '+r.status);
 if(!r.body||Number(r.headers.get('content-length'))>550000)throw new Error('Invalid report size');
 const reader=r.body.getReader(),decoder=new TextDecoder('utf-8',{fatal:true});
 let size=0,html='';
 try{
  for(;;){const chunk=await reader.read();if(chunk.done)break;
   if((size+=chunk.value.byteLength)>550000)throw new Error('Oversize report');
   html+=decoder.decode(chunk.value,{stream:true});
  }
  return (html+decoder.decode()).replace(/<!--[\s\S]*?-->|<(script|style)\b[^>]*>[\s\S]*?<\/\1\s*>/gi,'');
 }finally{await reader.cancel().catch(()=>{});}
}
export function agricultureReader(request:Fetcher){
 const cache=new Map<string,Promise<string>>();
 const load=(path:string)=>{if(!cache.has(path))cache.set(path,read(path,request));return cache.get(path)!;};
 return async(key:string)=>{
  const purchase=key==='生猪收购价'||key==='白条肉';
  const title=purchase?'生猪定点屠宰企业生猪收购和白条肉出厂价格情况':'畜产品和饲料集贸市场价格情况';
  const index=await load('index.htm');
  const links=[...index.matchAll(/<a\b[^>]{1,600}>/gi)].flatMap(([a])=>{
   const m=/\bhref=["']\.\/(\d{6}\/t(\d{8})_\d{6,10}\.htm)["']/i.exec(a);
   return m&&a.includes(title)&&m[1].startsWith(m[2].slice(0,6))?[m[1]]:[];
  }).sort();
  const path=links.at(-1);
  if(!path)throw new Error('No weekly data');
  const text=(await load(path)).replace(/<[^>]*>/g,'').replace(/&nbsp;|&#160;|\s/g,'');
  const publishedAt=/日期[：:](\d{4}-\d{2}-\d{2})/.exec(text)?.[1];
  if(!publishedAt||!path.includes('/t'+publishedAt.replaceAll('-','')+'_')||!text.includes('农业农村部畜牧兽医局'))throw new Error('Invalid publication');
  const date=purchase?/据农业农村部监测[，,]\d{4}年\d{1,2}月\d{1,2}日[—至\-–]+(?:\d{4}年)?(\d{1,2})月(\d{1,2})日/.exec(text):/采集日为(\d{1,2})月(\d{1,2})日/.exec(text);
  const field=subjects.get(key);
  if(!date||!field||text.split(field).length!==2)throw new Error('Missing field');
  const match=/^(\d{1,5}(?:\.\d{1,4})?)元\/公斤/.exec(text.split(field)[1]);
  if(!match||Number(match[1])<=0)throw new Error('Invalid unit or price');
  const published=Date.parse(publishedAt+'T00:00:00Z');
  const year=Number(publishedAt.slice(0,4))-(Number(date[1])>Number(publishedAt.slice(5,7))?1:0);
  const observedAt=year+'-'+date[1].padStart(2,'0')+'-'+date[2].padStart(2,'0')+'T00:00:00Z';
  const age=published-Date.parse(observedAt);
  if(!Number.isFinite(age)||age<0||age>21*86400000||published>Date.now()||new Date(observedAt).toISOString().slice(0,10)!==observedAt.slice(0,10))throw new Error('Invalid survey date');
  return {name:field.replace(/^全国/,'').replace(/为$/,''),source:origin+path,observedAt,publishedAt,value:Number(match[1])};
 };
}
