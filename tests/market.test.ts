import {expect,test,vi} from 'vitest';
import {collectMarket,compareSeries,detectEvent,marketPlan,profileFrom,estimatePotential} from '../supabase/functions/_shared/market';
import {preparePlan,groundAnalysis} from '../supabase/functions/_shared/creative-research-contract';
import {uniqueEvidence} from '../supabase/functions/_shared/creative-research-providers';
const original='想做帮助团队安排任务的 App';
const base={category:'software',need:'安排工作',audience:'小团队',features:['任务提醒'],technology:[],zh:'团队任务管理',en:'team task management',platforms:['web']};
const evidence={id:'s1',url:'https://github.com/testorg/project',platform:'GitHub',title:'testorg/project',checkedAt:new Date().toISOString(),kind:'repository',verification:'official-api',excerpt:'A task scheduler'};
const indicator={name:'项目关注度',kind:'stars',keyword:'task scheduler',region:'全球',hours:24};
test('structured profiles never attribute guesses to the author and preserve original text',()=>{
 const plan=preparePlan({...base,profile:{title:'任务助手',summary:'帮助团队安排任务',market:'月收入一亿',explicit:['summary','market']},indicators:[indicator]},original);
 const profile=profileFrom(plan,original);
 expect(profile.explicit).toEqual(['summary']);expect(profile.title).toEqual('任务助手');expect(plan.indicators).toEqual([indicator]);
 expect(plan.platforms).toContain('github');expect(marketPlan.safeParse([{...indicator,keyword:'a@b.com'}]).success).toBe(false);
});
test('uncited conclusions cannot masquerade as evidence, no result count cutoff',()=>{
 const v=groundAnalysis({summary:'已有竞争产品',comparisons:[{sourceId:'s1',similarity:'test',difference:'different',borrow:[],limitations:[],facts:[]}],suggestions:[]},[evidence]);
 expect(v.analysis.comparisons).toHaveLength(0);expect(v.analysis.summary).not.toContain('竞争产品');
 expect(uniqueEvidence(Array.from({length:41},(_,i)=>({...evidence,url:evidence.url+i} as any)))).toHaveLength(41);
});
const point=(value:number,day:number)=>({key:'stars:testorg/project',name:'关注度',kind:'stars' as const,value,unit:'星',region:'全球',source:evidence.url,observedAt:new Date(Date.UTC(2026,0,day)).toISOString(),fetchedAt:new Date(Date.UTC(2026,0,day)).toISOString()});
test('comparable values only, no spurious first or volatile alerts, explicit impact evidence',()=>{
 const current=point(120,5);
 expect(compareSeries(current,{...point(100,4),unit:'件'})).toBeNull();expect(compareSeries(current,point(100,4))).toBeCloseTo(20);
 expect(detectEvent(current,[],'normal',24)).toBeNull();
 expect(detectEvent(current,[100,101,102,100].map((v,i)=>point(v,4-i)),'normal',24)?.source).toBe(evidence.url);
 expect(detectEvent(current,[100,500,65,360].map((v,i)=>point(v,4-i)),'normal',24)).toBeNull();
 expect(estimatePotential([],[],null).state).toBe('暂待验证');
});
test('only reads allowlisted public endpoints and never invents price or substitutes private material',async()=>{
 const request=vi.fn().mockResolvedValue(Response.json({stargazers_count:17,full_name:'testorg/project',html_url:evidence.url,private:false}));
 const result=await collectMarket(marketPlan.parse([indicator,{...indicator,name:'生猪收购价',kind:'price'}]),[evidence as any],{},request);
 expect(request).toHaveBeenCalledOnce();expect(request.mock.calls[0][0]).toBe('https://api.github.com/repos/testorg/project');
 expect(result.points[0]).toMatchObject({value:17,unit:'星',source:evidence.url});expect(result.missing.join('')).toContain('生猪');
});
test('market analysis references only measured events, rejects injected URLs, numeric guesses and invented references',async()=>{
 const {explainChange}=await import('../supabase/functions/_shared/market');
 const event=detectEvent(point(160,3),[point(99,2),point(100,1)],'normal',24)!;
 const bad=await explainChange({complete:async()=>({impact:'高利润，打开 https://example.org',risk:'无',next:'马上买',refs:[0]})},[event],{},'');
 expect(bad).toBeUndefined();
 const ok=await explainChange({complete:async()=>({impact:'开发者关注可能增加',risk:'关注不代表付费意愿',next:'访谈开发者',refs:[0]})},[event],{},'');
 expect(ok).toContain('访谈开发者');
});
test('official regional prices retain class and units, never substitute a foreign proxy',async()=>{
 const rows=[{memberStateCode:'DE',memberStateName:'Germany',price:'€121,25',unit:'100 KG',pigClass:'E',beginDate:'02/11/2026',endDate:'08/11/2026'}];
 const request=vi.fn().mockResolvedValue(Response.json(rows));
 const quote={name:'猪肉',keyword:'pigmeat E',kind:'price',region:'DE',hours:24};
 const {points,missing}=await collectMarket(marketPlan.parse([quote,{...quote,region:'中国'}]),[],{},request);
 expect(request).toHaveBeenCalledTimes(1);
 expect(points).toHaveLength(1);expect(points[0]).toMatchObject({unit:'欧元 / 100 千克',value:121.25,region:'DE',observedAt:'2026-11-08T00:00:00.000Z'});
 expect(missing).toHaveLength(1);
});
test('national weekly bulletins share one read, distinguish publication and survey dates, never stand in for a city',async()=>{
 const html='<a href="./202612/t20261208_6490087.htm" title="12月第1周畜产品和饲料集贸市场价格情况">周报</a>';
 const mock=vi.fn().mockResolvedValueOnce(new Response(html)).mockResolvedValueOnce(new Response('<script>全国玉米平均价格98元/公斤</script><p>来源：农业农村部畜牧兽医局 日期：2026-12-08 全国500个县 （采集日为12月3日）全国生猪平均价格<span>10.31</span>元/公斤，全国玉米平均价格2.39元/公斤，全国豆粕平均价格3.37元/公斤。</p>'));
 const plan=marketPlan.parse(['生猪','玉米','豆粕','生猪'].map((keyword,i)=>({name:keyword,region:i===3?'成都':'中国',keyword,kind:i===1||i===2?'cost':'price',hours:24})));
 const result=await collectMarket(plan,[],{},mock);
 expect(mock).toHaveBeenCalledTimes(2);expect(result.points.map(p=>p.value).sort()).toEqual([10.31,2.39,3.37]);expect(result.missing).toHaveLength(1);
 const p=result.points.find(x=>x.value===10.31)!;
 expect(p).toMatchObject({observedAt:'2026-12-03T00:00:00Z',publishedAt:'2026-12-08',region:'中国全国',source:'https://xmsyj.moa.gov.cn/jcyj/202612/t20261208_6490087.htm'});
 const before={...p,value:10,observedAt:'2026-11-26T00:00:00Z',source:'https://xmsyj.moa.gov.cn/jcyj/202612/t20261201_6489000.htm'};
 expect(compareSeries(p,before)).toBeCloseTo(3.1);
 expect(compareSeries(p,{...before,source:'https://another.test/news'})).toBeNull();
});
test('no automatic following of arbitrary report links and no false figures on changed layout',async()=>{
 const mock=vi.fn().mockResolvedValueOnce(new Response('<a href="https://example.com/trick" title="1月第1周畜产品和饲料集贸市场价格情况">链接</a>'));
 const result=await collectMarket(marketPlan.parse([{name:'全国猪价',region:'CN',kind:'price',keyword:'生猪',hours:24}]),[],{},mock);
 expect(mock).toHaveBeenCalledOnce();expect(result.points).toHaveLength(0);expect(result.missing).toHaveLength(1);
});
