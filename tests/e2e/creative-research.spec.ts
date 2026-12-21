import {test,expect,type Page} from '@playwright/test';
import {defaultSettings,SETTINGS_ID,type RecordEnvelope} from '../../src/domain';
const owner='00000000-0000-4000-8000-000000000001',ideaId='00000000-0000-4000-8000-000000000002';
async function setup(page:Page,mode:'done'|'running'|'unavailable'='done',shared?:{summary:string;revision:number;unread:boolean}){
 const now=new Date().toISOString(),user={id:owner,email:'research@example.test',aud:'authenticated',role:'authenticated',app_metadata:{provider:'email'},user_metadata:{},created_at:now};
 const token=[{alg:'HS256',typ:'JWT'},{sub:owner,role:'authenticated',exp:Math.floor(Date.now()/1000)+3600},'fixture'].map(v=>Buffer.from(typeof v==='string'?v:JSON.stringify(v)).toString('base64url')).join('.');
 await page.addInitScript(session=>localStorage.setItem('sb-demo-auth-token',JSON.stringify(session)),{access_token:token,refresh_token:'fixture',expires_at:Math.floor(Date.now()/1000)+3600,expires_in:3600,token_type:'bearer',user});
 const records=new Map<string,RecordEnvelope>();const make=(id:string,kind:string,payload:unknown)=>({id,kind,payload,version:1,deleted:false,createdAt:now,updatedAt:now}) as RecordEnvelope;
 records.set(ideaId,make(ideaId,'idea',{title:'本地文档问答',body:'检索 PDF 并用原文页码回答问题',tags:['AI'],category:'软件',status:'new',position:{x:0,y:0},watch:false}));records.set(SETTINGS_ID,make(SETTINGS_ID,'settings',{...defaultSettings,saveAnalysis:false,researchConsent:true,creativeAutoResearch:true}));
 const sources=[1,2,3,4].map(i=>({id:'s'+i,title:'测试来源 '+i,url:'https://example.com/source/'+i,platform:i===1?'GitHub':'产品官网',kind:i===1?'repository':'product',excerpt:'Source describes page citations.',checkedAt:now,verification:i===1?'official-api':'search-index'}));
 const fixture={id:crypto.randomUUID(),ideaId,status:mode==='running'?'running':'done',depth:'light',stage:mode==='running'?'正在搜索 GitHub':'研究完成',createdAt:now,updatedAt:now,error:null,fingerprint:'test',plan:{category:'software',need:'文档问答',audience:'个人',features:['页码'],technology:['RAG'],zh:'文档问答',en:'document QA',platforms:['github','web']},sources,analysis:mode==='running'?null:{summary:'测试结果，只验证界面行为。',comparisons:[{sourceId:'s1',similarity:'同样使用页码引用',difference:'离线能力待核实',borrow:['显示原文页码'],limitations:['尚未验证性能'],facts:[{text:'来源描述页码引用',quote:'page citations'}]}],suggestions:[{id:'suggestion-1',kind:'improvement',text:'为答案增加跳转原文页码的入口',sourceIds:['s1']},{id:'direction-1',kind:'direction',text:'先验证离线使用场景',sourceIds:['s1']},{id:'question-1',kind:'question',text:'用户是否愿意整理文档？',sourceIds:[]}]},limitations:['界面自动化使用测试数据，不代表线上联网搜索。']};

 let favorites:{url:string;source:unknown}[]=[];const actions:Record<string,unknown>[]=[];
 await page.routeWebSocket(/wss:\/\/.*/,s=>s.close());
 await page.route('https://demo.supabase.invalid/**',async route=>{
  const path=new URL(route.request().url()).pathname;
  if(path.endsWith('/user'))return route.fulfill({json:user});
  if(path==='/rest/v1/records')return route.fulfill({json:[...records.values()].map(r=>({...r,created_at:r.createdAt,updated_at:r.updatedAt}))});
  if(path.endsWith('/mutate_record')){const op=route.request().postDataJSON().p_operation,old=records.get(op.id),r={...op,createdAt:old?.createdAt??now,updatedAt:now,version:op.baseVersion+1};records.set(r.id,r);return route.fulfill({json:{status:'applied',record:r}});}
  if(path.endsWith('/creative-research')){
   const input=route.request().postDataJSON();actions.push(input);
   if(mode==='unavailable')return route.fulfill({status:404,json:{error:'not deployed'}});
   if(shared){
    const id='00000000-0000-4000-8000-000000000088';
    const events=[{key:'release:test',reason:'测试版发布',source:'https://github.com/org/tool',observedAt:now,risk:false,change:null}];
    const potential={state:'建议深入研究',reason:'请核查版本',sources:[events[0].source]};
    if(input.action==='creative-inbox')return route.fulfill({json:{alerts:shared.unread?[{id,ideaId,events,potential,at:now}]:[]}});
    if(input.action==='creative-read'&&input.id===id){shared.unread=false;return route.fulfill({json:{ok:true}});}
    if(input.action==='creative-market')return route.fulfill({json:{available:true,watch:{mode:'active',sensitivity:'normal',edits:{summary:shared.summary},revision:shared.revision,due_at:now,last_checked:now,error:null,requested:false},history:[{id,created_at:now,unread:shared.unread,observed:{points:[],events,missing:[],potential}}]}});
    if(input.action==='creative-watch'){if(input.revision!==shared.revision)return route.fulfill({status:409,json:{error:'其他设备已更新'}});shared.summary=input.edits.summary;shared.revision++;return route.fulfill({json:{ok:true}});}
   }
   if(input.action==='creative-inbox')return route.fulfill({json:{alerts:[]}});
   if(input.action==='creative-market')return route.fulfill({json:{available:true,watch:null,history:[]}});
   if(input.action==='creative-watch'||input.action==='creative-refresh')return route.fulfill({json:{ok:true}});
   if(input.action==='creative-status')return route.fulfill({json:{available:true,marketEnabled:true,reason:'',jobs:[fixture],favorites}});
   if(input.action==='creative-cancel'){fixture.status='cancelled';fixture.stage='已取消';return route.fulfill({json:{ok:true}});}
   if(input.action==='creative-favorite'){favorites=input.save?[{url:sources[0].url,source:sources[0]}]:[];return route.fulfill({json:{ok:true}});}
   if(input.action==='creative-start')return route.fulfill({json:{jobId:fixture.id}});
  }
  if(path.endsWith('/api'))return route.fulfill({json:{marketEnabled:!!shared,ai:true,saveInsights:false,balance:false}});
  if(path.endsWith('/briefs'))return route.fulfill({json:{enabled:false}});
  return route.fulfill({status:400,json:{error:'Unexpected fixture request'}});
 });
 await page.goto('/');await page.getByRole('button',{name:'本地文档问答',exact:true}).click();return {records,actions};
}
test('inline results follow original text, fold extra sources, favorite and adopt without rewriting original',async({page})=>{
 const f=await setup(page),module=page.getByRole('region',{name:'AI 创意研究'});await expect(module.getByText('研究完成',{exact:true})).toBeVisible();
 const order=await page.evaluate(()=>{const body=document.querySelector('[aria-label="想法正文"]')!,research=document.querySelector('.creative-research')!;return !!(body.compareDocumentPosition(research)&Node.DOCUMENT_POSITION_FOLLOWING);});expect(order).toBe(true);
 await expect(module.locator('.creative-source:visible')).toHaveCount(3);await module.getByText('展开其他 1 条来源',{exact:true}).click();await expect(module.locator('.creative-source:visible')).toHaveCount(4);
 const source=module.locator('.creative-source').first();
 await expect(source.getByText('同样使用页码引用',{exact:true})).toBeVisible();
 await source.getByText('对比详情',{exact:true}).click();
 await expect(module.getByText('离线能力待核实',{exact:false})).toHaveCount(1);
 await expect(source.getByText('离线能力待核实',{exact:false})).toBeVisible();
 await expect(source.getByText('page citations',{exact:true})).toBeVisible();
 await expect(source.getByText('显示原文页码',{exact:false})).toBeVisible();
 await module.getByLabel('收藏 测试来源 1',{exact:true}).click();await expect(module.getByLabel('取消收藏 测试来源 1',{exact:true})).toBeVisible();
 await module.getByRole('button',{name:'采纳并关联',exact:true}).first().click();await expect.poll(()=>[...f.records.values()].filter(r=>r.kind==='relation').length).toBe(1);
 expect(f.records.get(ideaId)?.payload).toMatchObject({title:'本地文档问答',body:'检索 PDF 并用原文页码回答问题'});expect(f.actions.some(a=>a.action==='public-products'||a.action==='chat')).toBe(false);
});
test('running tasks can be cancelled and unavailable deployment cannot start a paid request',async({page})=>{
 const f=await setup(page,'running');const module=page.getByRole('region',{name:'AI 创意研究'});await module.getByRole('button',{name:'取消任务'}).click();await expect(module.getByText('已取消',{exact:true})).toBeVisible();expect(f.actions.filter(a=>a.action==='creative-cancel')).toHaveLength(1);
});
test('unpublished service is disclosed, no fake sources appear',async({page})=>{
 const f=await setup(page,'unavailable');const module=page.getByRole('region',{name:'AI 创意研究'});await expect(module.getByText(/尚未部署/)).toBeVisible();await expect(module.getByRole('button',{name:'开始研究'})).toBeDisabled();await expect(module.locator('.creative-source')).toHaveCount(0);expect(f.actions.every(a=>a.action==='creative-status')).toBe(true);
});

test('editable profile stays separate from original and tracking remains opt in',async({page})=>{
 const f=await setup(page);
 await expect(page.getByText('创意档案',{exact:true})).toBeVisible({timeout:4000});
 await page.getByRole('button',{name:'编辑档案'}).click();
 await page.getByLabel('核心创意',{exact:true}).fill('只更新档案');
 await page.getByRole('button',{name:'保存档案'}).click();
 await expect.poll(()=>f.actions.find(a=>a.action==='creative-watch')?.edits).toMatchObject({summary:'只更新档案'});
 await expect(page.getByLabel('想法正文')).toHaveValue('检索 PDF 并用原文页码回答问题');
 await page.getByRole('button',{name:'开启追踪'}).click();
 await expect.poll(()=>f.actions.some(a=>a.action==='creative-watch'&&a.mode==='active')).toBe(true);
});
test('shared fixture relays profile and unread state between two isolated phone and tablet sessions',async({browser,baseURL})=>{
 const shared={summary:'初始档案',revision:1,unread:true};
 const phone=await browser.newPage({baseURL,viewport:{width:390,height:844}});
 const tablet=await browser.newPage({baseURL,viewport:{width:820,height:1180}});
 try{
  await setup(phone,'done',shared);
  await phone.getByRole('button',{name:'编辑档案'}).click();
  await phone.getByLabel('核心创意',{exact:true}).fill('档案同步检查');
  await phone.getByRole('button',{name:'保存档案'}).click();
  await expect.poll(()=>shared.revision).toBe(2);
  await setup(tablet,'done',shared);
  await expect(tablet.getByText('档案同步检查',{exact:true}).first()).toBeVisible();
  await tablet.locator('.market-alert').getByRole('button',{name:'标记已读'}).click();
  await expect.poll(()=>shared.unread).toBe(false);
  await phone.evaluate(()=>window.dispatchEvent(new Event('ideac:market')));
  await expect(phone.locator('.market-alert')).toHaveCount(0);
  await expect(phone.getByLabel('想法正文')).toHaveValue('检索 PDF 并用原文页码回答问题');
 }finally{await tablet.close();await phone.close();}
});
