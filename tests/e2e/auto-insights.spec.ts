import {test,expect,type Page} from '@playwright/test';
import {defaultSettings,SETTINGS_ID,type RecordEnvelope} from '../../src/domain';
import {insightIds} from '../../supabase/functions/_shared/insight';
const owner='00000000-0000-4000-8000-000000000001',other='aabb1234-0000-4000-8000-000000000002';
async function fixture(page:Page,enabled=true,legacyBrief=false,onInsight?:(input:Record<string,string>)=>Promise<void>){
 const now=new Date().toISOString(),user={id:owner,email:'auto@example.test',aud:'authenticated',role:'authenticated',app_metadata:{provider:'email'},user_metadata:{},created_at:now};
 const token=[{alg:'HS256',typ:'JWT'},{sub:owner,role:'authenticated',exp:Math.floor(Date.now()/1000)+3600},'fixture'].map(v=>Buffer.from(typeof v==='string'?v:JSON.stringify(v)).toString('base64url')).join('.');
 await page.addInitScript(session=>localStorage.setItem('sb-demo-auth-token',JSON.stringify(session)),{access_token:token,refresh_token:'fixture-only',expires_at:Math.floor(Date.now()/1000)+3600,expires_in:3600,token_type:'bearer',user});
 const envelope=(id:string,kind:string,payload:unknown)=>({id,kind,payload,version:1,deleted:false,createdAt:now,updatedAt:now}) as RecordEnvelope;
 const records=new Map<string,RecordEnvelope>([[other,envelope(other,'idea',{title:'声音合成',body:'通过声音与节奏提供互动',status:'new',tags:[],category:'生活',position:{x:100,y:100},watch:false})],[SETTINGS_ID,envelope(SETTINGS_ID,'settings',{...defaultSettings,saveAnalysis:enabled})]]);
 if(legacyBrief)records.set('00000000-0000-4000-8000-000000000099',envelope('00000000-0000-4000-8000-000000000099','brief',{day:'2026-11-08',content:'声音合成（aabb1234）可以先做一个场景，花 10 分钟试试。',ideaIds:[other],sources:[],fingerprint:'fixture'}));
 const actions:string[]=[];
 await page.routeWebSocket(/wss:\/\/.*/,socket=>socket.close());
 await page.route('https://demo.supabase.invalid/**',async route=>{
  const path=new URL(route.request().url()).pathname;
  if(path.endsWith('/user'))return route.fulfill({json:user});
  if(path==='/rest/v1/records')return route.fulfill({json:[...records.values()].map(r=>({...r,created_at:r.createdAt,updated_at:r.updatedAt}))});
  if(path.endsWith('/mutate_record')){const op=route.request().postDataJSON().p_operation,r={...op,version:op.baseVersion+1,updatedAt:new Date().toISOString()};records.set(r.id,r);return route.fulfill({json:{status:'applied',record:r}});}
  if(path.endsWith('/api')){
   const data=route.request().postDataJSON();actions.push(data.action);
   if(data.action==='status')return route.fulfill({json:{ai:true,saveInsights:true,directRelations:true}});
   if(data.action==='insight'){
    const savedBody=(records.get(data.ideaId)?.payload as {body?:string})?.body??'';
    await onInsight?.(data);
    const ids=await insightIds(data.ideaId,data.fingerprint);
    records.set(ids.messageId,envelope(ids.messageId,'message',{role:'assistant',content:'先让宠物随着音乐做一个动作，试试陪伴的感觉。'+savedBody,ideaId:data.ideaId,citations:[other],threadId:ids.threadId}));
    records.set('00000000-0000-4000-8000-000000000088',envelope('00000000-0000-4000-8000-000000000088','relation',{source:data.ideaId,target:other,type:'combine',reason:'声音驱动宠物互动，先做一个动作。',state:'suggested',origin:'ai'}));
    return route.fulfill({json:{status:'done',...ids}});
   }
  }
  if(path.endsWith('/briefs'))return route.fulfill({json:{enabled:false,webPush:false,scheduler:true}});
  return route.fulfill({status:400,json:{error:'Unexpected fixture request'}});
 });return {actions,records};
}
test('advice is visible before the editor, including while the response is pending',async({page})=>{
 let release!:()=>void;const pending=new Promise<void>(r=>release=r);
 await fixture(page,true,false,()=>pending);await page.goto('/');await page.getByLabel('快速记录').fill('刚写好的想法');await page.getByRole('button',{name:'收下这个想法'}).click();
 const advice=page.getByLabel('想法建议',{exact:true});
 try{await expect(advice).toBeInViewport();await expect(advice).toContainText('正在');
  expect(await advice.evaluate(el=>Boolean(el.compareDocumentPosition(document.querySelector('[aria-label="想法标题"]')!)&Node.DOCUMENT_POSITION_FOLLOWING))).toBe(true);
 }finally{release();}
 await expect(advice).toContainText('先让宠物随着音乐做一个动作');
});

test('saving from the bottom returns to the top advice without a manual AI question',async({page})=>{
 const requests:string[]=[];let release!:()=>void;const pending=new Promise<void>(r=>release=r);
 await fixture(page,true,false,async input=>{requests.push(input.fingerprint);await pending;});
 await page.goto('/');await page.getByRole('button',{name:'想法库',exact:true}).click();await page.getByRole('button',{name:'声音合成',exact:true}).click();
 await page.getByLabel('想法正文',{exact:true}).fill('在写完以后立即给我一个可以尝试的建议');await page.getByRole('button',{name:'保存修改',exact:true}).click();
 try{await expect.poll(()=>requests.length,{timeout:3000}).toBe(1);await expect(page.getByLabel('想法建议',{exact:true})).toBeInViewport();}finally{release();}
 await expect(page.getByLabel('想法建议')).toContainText('先让宠物随着音乐做一个动作');
 const adviceTitle=page.getByRole('heading',{name:'给你一个建议',exact:true});await expect(adviceTitle).toBeInViewport({ratio:1});
 const headingBottom=await page.locator('.modal-heading').evaluate(el=>el.getBoundingClientRect().bottom);expect((await adviceTitle.boundingBox())!.y).toBeGreaterThanOrEqual(headingBottom);
 await page.screenshot({animations:'disabled',path:`.cache/suggestion-first-20261118/advice-${test.info().project.name}.png`});
 await page.getByRole('button',{name:'已保存',exact:true}).click();await page.waitForTimeout(1000);expect(requests).toHaveLength(1);
});

test('saving writing automatically gets advice and a visible connection without a chat question',async({page})=>{
 const f=await fixture(page);await page.goto('/');await page.getByLabel('快速记录').fill('会互动的宠物');await page.getByRole('button',{name:'收下这个想法'}).click();await expect(page.getByLabel('想法建议')).toContainText('先让宠物随着音乐做一个动作');
 await page.getByLabel('想法正文',{exact:true}).fill('希望它能跟着音乐一起动起来');await page.getByRole('button',{name:'保存修改',exact:true}).click();
 await expect(page.getByLabel('想法建议')).toContainText('希望它能跟着音乐一起动起来',{timeout:15000});
 await page.getByLabel('想法建议').scrollIntoViewIfNeeded();await page.screenshot({path:`.cache/proactive-20261108/insight-${test.info().project.name}.png`});
 expect(f.actions.filter(a=>a==='insight')).toHaveLength(2);expect(f.actions).not.toContain('chat');
 await page.getByRole('button',{name:'已保存',exact:true}).click();await page.getByRole('button',{name:'关闭详情',exact:true}).click();
 await expect(page.getByRole('button',{name:/查看关联：/})).toHaveCount(1);await page.reload();await page.waitForTimeout(5500);expect(f.actions.filter(a=>a==='insight')).toHaveLength(2);
});

test('a new save during an earlier response promptly gets its own advice and replaces the older result',async({page})=>{
 let release!:()=>void;const pending=new Promise<void>(r=>release=r),requests:string[]=[];
 await fixture(page,true,false,async input=>{requests.push(input.fingerprint);if(requests.length===1)await pending;});
 await page.goto('/');await page.getByLabel('快速记录').fill('第一版想法');await page.getByRole('button',{name:'收下这个想法'}).click();
 await expect.poll(()=>requests.length,{timeout:3000}).toBe(1);
 await page.getByLabel('想法正文',{exact:true}).fill('新版本要跟随节奏做动作');await page.getByRole('button',{name:'保存修改',exact:true}).click();release();
 await expect.poll(()=>requests.length,{timeout:3000}).toBe(2);expect(requests[0]).not.toBe(requests[1]);
 await expect(page.getByLabel('想法建议')).toContainText('新版本要跟随节奏做动作');await expect(page.getByLabel('想法建议')).toBeInViewport();
 await page.getByRole('button',{name:'已保存',exact:true}).click();await page.waitForTimeout(1000);expect(requests).toHaveLength(2);
});
test('disabled automatic advice does not call a model after saving',async({page})=>{
 const f=await fixture(page,false);await page.goto('/');await page.getByLabel('快速记录').fill('暂时只记录');await page.getByRole('button',{name:'收下这个想法'}).click();await page.getByLabel('想法正文',{exact:true}).fill('以后再整理');await page.getByRole('button',{name:'保存修改',exact:true}).click();await page.waitForTimeout(5500);expect(f.actions).not.toContain('insight');expect(f.actions).not.toContain('chat');
});
test('old brief IDs and diagnostic explanations stay out of the normal reading view',async({page})=>{
 const f=await fixture(page,true,true);await page.goto('/?view=briefs');const brief=page.locator('.brief-card').first();await expect(brief).toContainText('声音合成可以先做一个场景');await expect(brief).not.toContainText('aabb1234');
 await expect(page.getByRole('button',{name:'发送测试通知',exact:true})).not.toBeVisible();await expect(page.getByText(/安卓每约 15 分钟/)).not.toBeVisible();
 await page.screenshot({path:`.cache/proactive-20261108/brief-${test.info().project.name}.png`,fullPage:true});
 expect(JSON.stringify([...f.records.values()].find(r=>r.kind==='brief')?.payload)).toContain('aabb1234');
 await page.getByText('通知帮助',{exact:true}).click();await expect(page.getByRole('button',{name:'发送测试通知',exact:true})).toBeVisible();
});
test('an offline save waits and automatically resumes when connectivity returns',async({page,context})=>{
 const f=await fixture(page);await page.goto('/');await expect(page.getByRole('button',{name:'声音合成',exact:true})).toBeVisible();
 await context.setOffline(true);await page.getByLabel('快速记录').fill('离线的音乐想法');await page.getByRole('button',{name:'收下这个想法'}).click();
 await page.getByLabel('想法正文',{exact:true}).fill('随音乐变化的互动');await page.getByRole('button',{name:'保存修改',exact:true}).click();await page.waitForTimeout(5500);expect(f.actions).not.toContain('insight');
 await context.setOffline(false);await expect(page.getByLabel('想法建议')).toContainText('先让宠物随着音乐做一个动作',{timeout:20000});expect(f.actions.filter(a=>a==='insight')).toHaveLength(1);
});
