import {test,expect,type Page} from '@playwright/test';
// Keep the existing star-map entry regression while minimal mode has its own coverage.
test.beforeEach(async({context})=>{await context.addInitScript(()=>localStorage.setItem('ideac:view-mode','classic'));});
async function fixture(page:Page,initial=true){
 const owner='00000000-0000-4000-8000-000000000021',now=new Date().toISOString(),user={id:owner,email:'credit@example.test',aud:'authenticated',role:'authenticated',app_metadata:{provider:'email'},user_metadata:{},created_at:now};
 const token=[{alg:'HS256',typ:'JWT'},{sub:owner,role:'authenticated',exp:Math.floor(Date.now()/1000)+3600},'fixture'].map(v=>Buffer.from(typeof v==='string'?v:JSON.stringify(v)).toString('base64url')).join('.');
 await page.addInitScript(session=>localStorage.setItem('sb-demo-auth-token',JSON.stringify(session)),{access_token:token,refresh_token:'fixture-only',expires_at:Math.floor(Date.now()/1000)+3600,expires_in:3600,token_type:'bearer',user});
 let available=initial,error='AI 请求失败（HTTP 402），请检查服务配置、余额和限流。';const actions:string[]=[];
 await page.routeWebSocket(/wss:\/\/.*/,socket=>socket.close());
 await page.route('https://demo.supabase.invalid/**',async route=>{
  const path=new URL(route.request().url()).pathname;
  if(path.endsWith('/user'))return route.fulfill({json:user});
  if(path==='/rest/v1/records')return route.fulfill({json:[]});
  if(path.endsWith('/api')){const {action}=route.request().postDataJSON();actions.push(action);
   if(action==='status')return route.fulfill({json:{ai:true,provider:'deepseek',balance:true}});
   if(action==='balance')return route.fulfill({json:{available,checkedAt:now,balances:[{currency:'CNY',total:available?'12.00':'0.00',granted:'0',toppedUp:available?'12.00':'0.00'}]}});
   if(action==='chat')return route.fulfill({status:502,json:{error}});
  }
  return route.fulfill({status:400,json:{error:'fixture only'}});
 });return {actions,fund:()=>available=true,error:(value:string)=>error=value};
}
test('unviewed low balance becomes a persistent red dot and clears when viewed',async({page},info)=>{
 const f=await fixture(page,false);await page.goto('/');await expect(page.getByLabel('AI 余额提醒',{exact:true})).toBeVisible();
 await page.getByLabel('AI 余额提醒',{exact:true}).screenshot({path:`.cache/project-editor/credit-${info.project.name}.png`});
 await expect(page.getByLabel('AI 余额提醒',{exact:true})).toHaveCount(0,{timeout:8000});await expect(page.getByLabel('AI 余额有未读提醒')).toBeVisible();
 await page.reload();await expect(page.getByLabel('AI 余额有未读提醒')).toBeVisible();await expect(page.getByLabel('AI 余额提醒',{exact:true})).toHaveCount(0);
 await page.getByRole('button',{name:'更多功能',exact:true}).click();await page.getByRole('button',{name:/AI 余额/}).click();await expect(page.getByRole('dialog',{name:'AI 余额',exact:true})).toBeVisible();await expect(page.getByLabel('AI 余额有未读提醒')).toHaveCount(0);
 f.fund();await page.getByRole('button',{name:'查看 API 余额',exact:true}).click();await expect(page.getByRole('dialog',{name:'AI 余额',exact:true})).toContainText('¥12.00');
 expect(f.actions).not.toContain('chat');
});
test('an AI payment error is visible above the assistant, but a network or daily limit is not a credit alert',async({page})=>{
 const f=await fixture(page,true);await page.goto('/');await page.getByRole('button',{name:'AI 灵感助手',exact:true}).click();await expect(page.getByRole('dialog',{name:'想法助手'})).toBeVisible();
 f.error('每日调用额度已用完');await page.getByLabel('向 AI 提问').fill('帮我看看');await page.getByRole('button',{name:'发送问题',exact:true}).click();await expect(page.getByRole('alert')).toContainText('每日调用额度');await expect(page.getByLabel('AI 余额提醒',{exact:true})).toHaveCount(0);
 f.error('AI 请求失败（HTTP 402），请检查服务配置、余额和限流。');await page.getByRole('button',{name:'发送问题',exact:true}).click();
 const popup=page.getByLabel('AI 余额提醒',{exact:true});await expect(popup).toBeVisible();expect(await popup.evaluate(el=>el.matches(':popover-open'))).toBe(true);
 await popup.getByRole('button',{name:'查看',exact:true}).click();await expect(page.getByRole('dialog',{name:'AI 余额',exact:true})).toBeVisible();await expect(page.getByLabel('AI 余额有未读提醒')).toHaveCount(0);
});
