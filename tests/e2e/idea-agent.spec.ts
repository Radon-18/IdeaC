import {test,expect} from '@playwright/test';
import {defaultSettings,SETTINGS_ID,type RecordEnvelope,parseRecord} from '../../src/domain';
import {ResearchService,type ResearchStore} from '../../supabase/functions/_shared/service';
import {AIProvider} from '../../supabase/functions/_shared/providers';
import {setProjectTask} from '../../src/data/project-progress';

// Drive the actual service and tool loop behind an isolated in-memory Supabase fixture.
// Only model and search HTTP responses are scripted, no secrets or real accounts.
test('one question combines project work and a public source, then survives reload',async({page},info)=>{
 const owner=crypto.randomUUID(),ideaId=crypto.randomUUID(),now=new Date().toISOString();
 const user={id:owner,email:'agent@example.test',aud:'authenticated',role:'authenticated',app_metadata:{provider:'email'},user_metadata:{},created_at:now};
 const token=[{alg:'HS256',typ:'JWT'},{sub:owner,role:'authenticated',exp:Math.floor(Date.now()/1000)+3600},'fixture'].map(v=>Buffer.from(typeof v==='string'?v:JSON.stringify(v)).toString('base64url')).join('.');
 await page.addInitScript(session=>localStorage.setItem('sb-demo-auth-token',JSON.stringify(session)),{access_token:token,refresh_token:'fixture',expires_at:Math.floor(Date.now()/1000)+3600,expires_in:3600,token_type:'bearer',user});
 const base={version:1,deleted:false,createdAt:now,updatedAt:now};
 const records:RecordEnvelope[]=[
  {...base,id:SETTINGS_ID,kind:'settings',payload:{...defaultSettings,saveAnalysis:false,researchConsent:true}},
  {...base,id:ideaId,kind:'idea',payload:{title:'随身书架',body:'读书时记录摘抄',status:'research',notes:setProjectTask([],crypto.randomUUID(),'验证页码检索',false),position:{x:0,y:0},tags:[],category:'',watch:false}}
 ];
 const store:ResearchStore={
  async list(){return [...records]},async reserve(){return true},async available(){return true},
  async put(kind,payload,id){const row=parseRecord({...base,createdAt:new Date().toISOString(),kind,payload,id});records.push(row);return row;}
 };
 const env={AI_PROVIDER:'compatible',AI_MODEL:'fixture',AI_API_KEY:'fixture',AI_BASE_URL:'https://model.invalid/v1',TAVILY_API_KEY:'fixture'};
 let models=0,searches=0,chats=0;
 const request:typeof fetch=async(url,init)=>{
  if(String(url).includes('model.invalid')){
   const input=JSON.parse(JSON.parse(String(init!.body)).messages[1].content);
   models++;
   if(models===2){
    expect(JSON.stringify(input.toolResults)).toContain('验证页码检索');
    expect(input.searchPerformed).toBe(true);
   }
   const output=models===1?{calls:[{tool:'projects'},{tool:'web',query:'读书工具'}]}:
    {answer:'先验证页码检索，再试试按摘抄返回原文。',citations:[ideaId],sourceIds:['s1']};
   return Response.json({choices:[{message:{content:JSON.stringify(output)}}]});
  }
  expect(String(url)).toContain('tavily');
  searches++;
  return Response.json({results:[{url:'https://example.org/book',title:'读书工具 · 测试资料',content:'按摘抄返回原文'}]});
 };
 const service=new ResearchService(store,new AIProvider(env,request),env,request);
 await page.routeWebSocket(/wss:\/\/.*/,ws=>ws.close());
 await page.route('https://**/*',async route=>{
  const path=new URL(route.request().url()).pathname;
  if(path.endsWith('/user'))return route.fulfill({json:user});
  if(path==='/rest/v1/records')return route.fulfill({json:records.map(r=>({...r,created_at:r.createdAt,updated_at:r.updatedAt}))});
  if(path==='/rest/v1/jobs')return route.fulfill({json:[]});
  if(path.endsWith('/api')){
   const r=route.request().postDataJSON();
   if(r.action==='status')return route.fulfill({json:{ai:true,provider:'compatible'}});
   if(r.action==='chat'){
    chats++;
    await service.chat(r.question,r.ideaId,r.threadId,r.requestId||crypto.randomUUID());
    return route.fulfill({json:{ok:true}});
   }
  }
  return route.fulfill({status:400,json:{error:'fixture only'}});
 });
 await page.goto('/');
 const open=async()=>page.getByRole('button',{name:'AI 助手',exact:true}).click();
 await open();
 await page.getByLabel('向 AI 提问').fill('参考同类产品，我的书架接下来做什么？');
 await page.getByRole('button',{name:'发送问题',exact:true}).click();
 const answer=page.getByText('先验证页码检索，再试试按摘抄返回原文。',{exact:true});
 await expect(answer).toBeVisible();
 await expect(page.locator('.assistant-messages')).not.toContainText('toolResults');
 await expect(page.locator('.assistant-messages .citation')).toContainText('随身书架');
 const checkLink=async()=>{
  await page.locator('.agent-sources summary').click();
  const source=page.getByRole('link',{name:/读书工具/});
  await expect(source).toHaveAttribute('href','https://example.org/book');
  await expect(source).toHaveAttribute('rel','noopener noreferrer');
  expect(await source.evaluate(el=>el.scrollWidth<=el.clientWidth+1)).toBe(true);
 };
 await checkLink();
 await page.screenshot({path:'test-results/agent-'+info.project.name+'.png'});
 await page.reload();await open();await expect(answer).toBeVisible();await checkLink();
 expect({models,searches,chats}).toEqual({models:2,searches:1,chats:1});
});
