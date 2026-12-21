import {test,expect,vi} from 'vitest';
import {advanceResearch,type CreativeJob,type CreativeLedger} from '../supabase/functions/_shared/creative-research-engine';
const job:CreativeJob={id:crypto.randomUUID(),owner_id:crypto.randomUUID(),idea_id:crypto.randomUUID(),lease_token:crypto.randomUUID(),material:'AI App 帮团队自动安排任务',depth:'light',plan:null,sources:[],analysis:null,limitations:[],steps:[]};
test('unknown outcome of a paid step fails safely without calling the model again',async()=>{
 const ledger:CreativeLedger={begin:async()=>({run:false,uncertain:true}),commit:vi.fn(),fail:vi.fn()};
 const ai={complete:vi.fn()};await advanceResearch(job,ledger,ai,{});
 expect(ai.complete).not.toHaveBeenCalled();expect(ledger.fail).toHaveBeenCalledWith(expect.stringContaining('重复'));
});
test('plans one checkpoint at a time, checks the ledger before network and forces GitHub',async()=>{
 const ledger:CreativeLedger={begin:vi.fn(async()=>({run:true})),commit:vi.fn(),fail:vi.fn()};
 const ai={complete:vi.fn(async()=>({category:'software',need:'安排任务',audience:'团队',features:['提醒'],technology:['AI'],zh:'团队任务管理',en:'team tasks',platforms:['reddit']}))};
 await advanceResearch(job,ledger,ai,{});
 expect(ledger.begin).toHaveBeenCalledWith('plan','ai');expect(ledger.commit).toHaveBeenCalledWith('plan',expect.anything(),expect.objectContaining({plan:expect.objectContaining({platforms:expect.arrayContaining(['github'])})}));
});
test('rate rejection requeues explicitly, never retries a failure with uncertain billing',async()=>{
 const ledger={begin:async()=>({run:true}),commit:vi.fn(),fail:vi.fn(),defer:vi.fn()};
 await advanceResearch(job,ledger,{complete:async()=>{throw new Error('AI 请求失败（HTTP 429）');}},{});
 expect(ledger.defer).toHaveBeenCalledOnce();expect(ledger.fail).not.toHaveBeenCalled();
});
test('new manual job reuses matching fresh search evidence without external request',async()=>{
 const result={sources:[],limitations:['缓存查询没有可比较的项目']};
 const ledger={begin:async()=>({run:true}),commit:vi.fn(),fail:vi.fn(),cached:vi.fn().mockResolvedValue(result)};
 const request=vi.fn();
 await advanceResearch({...job,plan:{category:'software',zh:'保存',en:'save',need:'save',audience:'user',features:[],technology:[],platforms:['github']}},ledger,{complete:vi.fn()},{},request);
 expect(ledger.cached).toHaveBeenCalledWith('github','save');expect(request).not.toHaveBeenCalled();
});
