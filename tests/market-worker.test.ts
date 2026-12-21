import {test,expect,vi,afterEach} from 'vitest';
import {runMarket} from '../supabase/functions/_shared/market-worker';
const send=vi.hoisted(()=>vi.fn());
vi.mock('../supabase/functions/_shared/brief-push.ts',()=>({sendBriefPush:send}));
afterEach(()=>{vi.unstubAllGlobals();send.mockReset();});
const idea=crypto.randomUUID(),owner=crypto.randomUUID(),job=crypto.randomUUID(),lease=crypto.randomUUID();
const repo='https://github.com/testorg/project',at='2026-01-10T00:00:00Z';
function backend(){
 const point={key:'stars:testorg/project:全球',name:'testorg/project 关注度',kind:'stars',value:25,unit:'星',region:'全球',source:repo,observedAt:at,fetchedAt:at};
 const data:Record<string,unknown>={
 creative_research_jobs:{id:job,owner_id:owner,idea_id:idea,status:'done',depth:'light',stage:'完成',created_at:at,updated_at:at,error:null,fingerprint:'hash',analysis:null,limitations:[],
 plan:{category:'software',need:'待办',audience:'团队',features:[],technology:[],zh:'任务',en:'task',platforms:['github'],indicators:[{name:'关注度',kind:'stars',keyword:'task',hours:24,region:'全球'}]},
 sources:[{id:'s1',title:'testorg/project',url:repo,platform:'GitHub',kind:'repository',excerpt:'tasks',checkedAt:at,verification:'official-api'}]},
 market_history:[{observed:{points:[point],events:[],missing:[],potential:{state:'暂待验证',reason:'baseline',sources:[]}}}],
 records:{payload:{profile:'fixture'}},brief_devices:[{id:'bound',subscription:{endpoint:'not-sent'}}]
 };
 const filters:Record<string,string>={};
 const rpc=vi.fn(async(name:string,_args?:unknown)=>name==='claim_market'?{data:[{idea_id:idea,owner_id:owner,lease_token:lease,requested:true,sensitivity:'normal'}]}:{error:null});
 const from=(table:string)=>{
  const q={data:data[table],select:()=>q,eq:(key:string,value:string)=>{filters[table+'.'+key]=value;return q;},gt:()=>q,order:()=>q,limit:()=>q,maybeSingle:()=>q};
  return q;
 };
 const request=vi.fn(async(url:string)=>{if(url==='https://api.github.com/repos/testorg/project')return Response.json({private:false,full_name:'testorg/project',html_url:repo,stargazers_count:70});throw new Error('Unexpected request');});
 vi.stubGlobal('fetch',request);return {admin:{rpc,from},filters,request};
}
test('a leased market alert only reads and pushes to its owner and never borrows the private account',async()=>{
 const {admin,filters,request}=backend();
 expect(await runMarket(admin as never,{MARKET_WEB_PUSH:'true',PRIVATE_AI_OWNER_ID:'somebody-else',DEEPSEEK_API_KEY:'private'})).toMatchObject({alert:true});
 for(const table of ['creative_research_jobs','records','market_history','brief_devices'])expect(filters[table+'.owner_id']).toBe(owner);
 expect(request).toHaveBeenCalledOnce();
 expect(admin.rpc).toHaveBeenCalledWith('finish_market',expect.objectContaining({p_owner:owner,p_idea:idea,p_lease:lease,p_result:expect.objectContaining({potential:expect.objectContaining({state:'值得关注',sources:[repo]})})}));
 expect(send).toHaveBeenCalledOnce();expect(send.mock.calls[0][1]).toEqual({title:'IdeaC',body:'市场变化',kind:'market',day:'market',deviceId:'bound'});
});
test('enabling background market reads alone does not enable an additional paid inference for the owner',async()=>{
 const {admin,request}=backend();
 await runMarket(admin as never,{PRIVATE_AI_OWNER_ID:owner,DEEPSEEK_API_KEY:'private'});
 expect(request).toHaveBeenCalledOnce();expect(send).not.toHaveBeenCalled();
});
