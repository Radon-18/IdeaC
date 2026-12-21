import {test,expect,chromium,type Page} from '@playwright/test';
import {loadEnv} from 'vite';
const account='00000000-0000-4000-8000-000000000001';
const user={id:account,aud:'authenticated',role:'authenticated',email:'fixture@example.test',email_confirmed_at:new Date().toISOString(),app_metadata:{provider:'email'},user_metadata:{},identities:[],created_at:new Date().toISOString()};
const token=[{alg:'HS256',typ:'JWT'},{sub:account,role:'authenticated',exp:Math.floor(Date.now()/1000)+3600},'fixture'].map(v=>Buffer.from(typeof v==='string'?v:JSON.stringify(v)).toString('base64url')).join('.');
const session={access_token:token,refresh_token:'fixture-refresh-token',expires_in:3600,token_type:'bearer',user};
async function mockCloud(page:Page){
 let writes=0;
 await page.routeWebSocket(/wss:\/\/.*/,socket=>socket.close());
 await page.route('https://demo.supabase.invalid/**',async route=>{
  const path=new URL(route.request().url()).pathname;
  if(path.endsWith('/otp'))return route.fulfill({json:{}});
  if(path.endsWith('/verify')||path.endsWith('/token'))return route.fulfill({json:session});
  if(path.endsWith('/user'))return route.fulfill({json:user});
  if(path.includes('/rpc/')){writes++;return route.fulfill({status:403,json:{message:'Unexpected write in login-only test',code:'TEST_WRITE'}});}
  if(path==='/rest/v1/records')return route.fulfill({json:[]});
  return route.fulfill({status:404,json:{message:'not deployed'}});
 });return ()=>writes;
}
async function settings(page:Page){await page.getByRole('button',{name:'更多功能'}).click();await page.getByRole('button',{name:'设置',exact:true}).click();const section=page.getByLabel('账号与同步',{exact:true});if(!await section.evaluate(el=>(el.parentElement as HTMLDetailsElement).open))await section.click();}
test('community quota, pool exhaustion and opt-in chat key stay separate',async({page})=>{
 await mockCloud(page);
 let linked=false,empty=false;
 const credential='sk-'+'x'.repeat(42),changes:string[]=[];
 await page.route('**/functions/v1/api',route=>{
  const body=route.request().postDataJSON();
  if(body.action==='ai-key'){
   expect(body).toEqual({action:'ai-key',key:credential,provider:'deepseek',consent:true});
   changes.push('set');linked=true;
  }
  if(body.action==='ai-key-remove'){changes.push('remove');linked=false;}
  return route.fulfill({json:body.action!=='status'?{ok:true}:{community:true,ai:true,quota:{
   remaining:empty?0:7,limit:10,used:empty?10:3,poolEmpty:empty,personalProvider:linked?'deepseek':null,personalUsed:0,personalLimit:10,
   resetAt:new Date(Date.now()+3600000).toISOString(),poolResetAt:new Date(Date.now()+7200000).toISOString()
  }}});
 });
 await page.goto('/');await settings(page);
 await page.getByRole('button',{name:'密码登录',exact:true}).click();
 await page.getByLabel('邮箱',{exact:true}).fill(user.email);
 await page.getByLabel('密码',{exact:true}).fill('fixture-only-long-password');
 await page.getByRole('button',{name:'登录',exact:true}).click();
 await expect(page.getByRole('button',{name:'同步状态：云端已确认'})).toBeVisible();
 await settings(page);
 const group=page.getByLabel('AI 与偏好',{exact:true});
 if(!await group.evaluate(el=>(el.parentElement as HTMLDetailsElement).open))await group.click();
 const panel=page.getByRole('region',{name:'公共 AI 服务'});
 await expect(panel).toContainText('7 / 10');
 empty=true;await panel.getByRole('button',{name:'刷新次数'}).click();
 await expect(panel).toContainText('00:00');await expect(panel).toContainText('08:00');
 await expect(panel).toContainText('共享额度已用完');
 await panel.getByText('使用自己的 AI 密钥',{exact:true}).click();
 await panel.getByLabel('API 密钥',{exact:true}).fill(credential);
 const save=panel.getByRole('button',{name:'验证并启用'});
 await expect(save).toBeDisabled();
 await panel.getByRole('checkbox').check();await save.click();
 await expect(panel).toContainText('个人对话已启用');
 expect(await page.evaluate(()=>JSON.stringify([localStorage,sessionStorage]))).not.toContain(credential);
 expect(await page.evaluate(()=>document.documentElement.scrollWidth<=innerWidth)).toBe(true);
 await panel.getByRole('button',{name:'移除密钥',exact:true}).click();
 await panel.getByRole('button',{name:'确认移除',exact:true}).click();
 await expect(panel).not.toContainText('个人对话已启用');
 expect(changes).toEqual(['set','remove']);
});
test('OTP login cannot export or upload a previous guest workspace from a signed-in account',async({page})=>{
 const writes=await mockCloud(page);await page.goto('/');
 await page.getByLabel('快速记录').fill('留在本机的草稿');await page.getByRole('button',{name:'收下这个想法'}).click();await expect(page.getByRole('dialog',{name:'想法详情'})).toBeVisible();await page.getByRole('button',{name:'关闭详情',exact:true}).click();await expect(page.getByRole('dialog')).toHaveCount(0);
 await settings(page);await page.getByLabel('邮箱',{exact:true}).fill('fixture@example.test');await page.getByRole('button',{name:'发送登录邮件',exact:true}).click();
 await expect(page.getByLabel('邮箱验证码')).toBeVisible();await page.getByLabel('邮箱验证码').fill('123456');await page.getByRole('button',{name:'验证并登录'}).click();
 await expect(page.getByRole('button',{name:'同步状态：云端已确认'})).toBeVisible();await page.getByLabel('账号与同步',{exact:true}).click();
 await expect(page.locator('.account-card').getByText('fixture@example.test',{exact:true})).toBeVisible();
 await expect(page.getByRole('button',{name:'备份并检查本机草稿'})).toHaveCount(0);
 await expect(page.getByText('留在本机的草稿')).toHaveCount(0);expect(writes()).toBe(0);
 expect(await page.evaluate(async()=>{const db=await new Promise<IDBDatabase>((resolve,reject)=>{const r=indexedDB.open('idealab-v1-local');r.onsuccess=()=>resolve(r.result);r.onerror=()=>reject(r.error);});try{return await new Promise<number>(resolve=>{const r=db.transaction('records').objectStore('records').count();r.onsuccess=()=>resolve(r.result);});}finally{db.close();}})).toBe(1);
 expect(await page.evaluate(()=>document.documentElement.scrollWidth<=innerWidth)).toBe(true);
});
test('expired callback shows a safe recovery message; no private URL text is rendered',async({page})=>{
 await mockCloud(page);await page.goto('/auth/callback#error=access_denied&error_code=otp_expired&error_description=DO_NOT_RENDER');
 await expect(page.getByRole('alert').filter({hasText:'过期'})).toBeVisible();await expect(page.getByText('DO_NOT_RENDER')).toHaveCount(0);
 await settings(page);await expect(page.getByRole('button',{name:'发送登录邮件',exact:true})).toBeVisible();
});
test('SDK accepts an invite callback into the same account without creating a second user',async({page})=>{
 const writes=await mockCloud(page);await page.goto(`/auth/callback#access_token=${token}&refresh_token=fixture-refresh-token&expires_in=3600&token_type=bearer&type=invite`);
 await expect(page.getByRole('button',{name:'同步状态：云端已确认'})).toBeVisible();await settings(page);await expect(page.locator('.account-card').getByText('fixture@example.test',{exact:true})).toBeVisible();expect(writes()).toBe(0);
 await expect.poll(()=>page.url()).not.toContain('access_token');
 await page.reload();await expect(page.getByRole('button',{name:'同步状态：云端已确认'})).toBeVisible();await settings(page);await expect(page.locator('.account-card').getByText('fixture@example.test',{exact:true})).toBeVisible();
});

test('closing the browser process preserves the session and refreshes an expired access token on restart',async({},testInfo)=>{
 const profile=testInfo.outputPath('isolated-profile');
 const launch=()=>chromium.launchPersistentContext(profile,{headless:true,executablePath:process.env.PLAYWRIGHT_CHROMIUM_EXECUTABLE,serviceWorkers:'block',...(process.env.IDEAC_TEST_PROXY?{proxy:{server:process.env.IDEAC_TEST_PROXY}}:{})});
 const origin=String(testInfo.project.use.baseURL);
 let context=await launch();
 try{
  let page=context.pages()[0];await mockCloud(page);
  await page.goto(`${origin}/auth/callback#access_token=${token}&refresh_token=fixture-refresh-token&expires_in=3600&token_type=bearer&type=magiclink`);
  await expect(page.getByRole('button',{name:'同步状态：云端已确认'})).toBeVisible();
  await context.close();context=await launch();page=context.pages()[0];await mockCloud(page);
  await page.goto(origin);await settings(page);await expect(page.locator('.account-card').getByText(user.email,{exact:true})).toBeVisible();
  // Keep the existing refresh token but age the access token, just as time passing would.
  await page.evaluate(()=>{const key='sb-demo-auth-token';const saved=JSON.parse(localStorage.getItem(key)!);saved.expires_at=Math.floor(Date.now()/1000)-60;localStorage.setItem(key,JSON.stringify(saved));});
  await context.close();context=await launch();page=context.pages()[0];await mockCloud(page);
  const refresh=page.waitForRequest(r=>r.url().includes('/token?grant_type=refresh_token'));
  await page.goto(origin);await refresh;await settings(page);await expect(page.locator('.account-card').getByText(user.email,{exact:true})).toBeVisible();
 }finally{await context.close();}
});

test('a password signs into the current browser and a separate browser has no borrowed session',async({page,browser})=>{
 await mockCloud(page);await page.goto('/');await settings(page);
 await page.getByRole('button',{name:'密码登录',exact:true}).click();
 await page.getByLabel('邮箱',{exact:true}).fill(user.email);
 await page.route('**/auth/v1/token?grant_type=password',route=>route.request().postDataJSON().password==='wrong-password'?route.fulfill({status:400,headers:{'x-supabase-api-version':'2024-01-01','access-control-expose-headers':'x-supabase-api-version'},json:{code:'invalid_credentials',message:'DO_NOT_RENDER_PRIVATE_INPUT'}}):route.fallback());
 await page.getByLabel('密码',{exact:true}).fill('wrong-password');await page.getByRole('button',{name:'登录',exact:true}).click();
 await expect(page.getByRole('alert')).toContainText('邮箱或密码不正确');await expect(page.getByText('DO_NOT_RENDER_PRIVATE_INPUT')).toHaveCount(0);
 await page.getByLabel('密码',{exact:true}).fill('fixture-only-long-password');
 const request=page.waitForRequest(r=>r.url().includes('/token?grant_type=password'));
 await page.getByRole('button',{name:'登录',exact:true}).click();
 expect((await request).postDataJSON()).toMatchObject({email:user.email,password:'fixture-only-long-password'});
 await settings(page);await expect(page.locator('.account-card').getByText(user.email,{exact:true})).toBeVisible();
 await page.reload();await settings(page);await expect(page.locator('.account-card').getByText(user.email,{exact:true})).toBeVisible();
 const independent=await browser.newContext();
 try{const other=await independent.newPage();await mockCloud(other);await other.goto(new URL('/',page.url()).href);await settings(other);await expect(other.getByLabel('邮箱',{exact:true})).toBeVisible();await expect(other.getByText(user.email,{exact:true})).toHaveCount(0);}finally{await independent.close();}
});

test('password setup requires matching confirmation, updates only the signed-in account and clears password inputs',async({page})=>{
 const writes=await mockCloud(page);await page.goto(`/auth/callback#access_token=${token}&refresh_token=fixture-refresh-token&expires_in=3600&token_type=bearer&type=magiclink`);
 await expect(page.getByRole('button',{name:'同步状态：云端已确认'})).toBeVisible();await settings(page);
 await page.getByText('设置或修改登录密码',{exact:true}).click();
 await page.getByLabel('新密码',{exact:true}).fill('abc123');await page.getByLabel('再次输入新密码',{exact:true}).fill('different-password');
 await page.getByRole('button',{name:'保存登录密码',exact:true}).click();await expect(page.getByRole('alert')).toContainText('不一致');
 await page.getByLabel('再次输入新密码',{exact:true}).fill('abc123');
 const request=page.waitForRequest(r=>r.url().endsWith('/auth/v1/user')&&r.method()==='PUT');
 await page.getByRole('button',{name:'保存登录密码',exact:true}).click();expect((await request).postDataJSON()).toEqual({password:'abc123',code_challenge:null,code_challenge_method:null});
 await expect(page.getByRole('status').filter({hasText:'密码已保存'})).toBeVisible();await expect(page.getByLabel('新密码',{exact:true})).toHaveValue('');expect(writes()).toBe(0);
 const leaked=await page.evaluate(()=>[...Object.values(localStorage),...Object.values(sessionStorage)].some(x=>String(x).includes('abc123')));expect(leaked).toBe(false);
});

test('blocked login storage shows a warning rather than promising a remembered account',async({page})=>{
 await page.addInitScript(()=>Object.defineProperty(window,'localStorage',{get(){throw new DOMException('Blocked','SecurityError');}}));
 await mockCloud(page);await page.goto('/');await settings(page);
 await page.getByText('关于登录与同步',{exact:true}).click();await expect(page.getByRole('alert')).toContainText('无法保存登录');
 await expect(page.getByRole('button',{name:'发送登录邮件',exact:true})).toBeVisible();
});
const signupEnabled=loadEnv('production',process.cwd(),'VITE_ENABLE_SIGNUP').VITE_ENABLE_SIGNUP==='true';
if(!signupEnabled)test('closed signup has no editable fields and cannot submit with Enter',async({page})=>{
 await mockCloud(page);await page.goto('/');await settings(page);
 await page.getByRole('button',{name:'注册账号'}).click();
 await expect(page.getByText(/注册暂未开放/)).toBeVisible();
 await expect(page.locator('.account-access input')).toHaveCount(0);
 await expect(page.getByRole('button',{name:'获取验证码'})).toHaveCount(0);
});
if(signupEnabled)for (const isNew of [true,false])test('email verification before setting a password, new user '+isNew,async({page})=>{
 const records:string[]=[];
 let visitor:typeof user & {user_metadata:{ideac_intro?:boolean;ideac_needs_password?:boolean}}={...user,user_metadata:isNew?{ideac_intro:true,ideac_needs_password:true}:{}};
 await page.routeWebSocket(/wss:\/\/.*/,s=>s.close());
 await page.route('https://**/*',route=>{
  const url=new URL(route.request().url());
  if(!['signup-fixture.invalid','demo.supabase.invalid'].includes(url.hostname))return route.abort();
  const path=url.pathname;
  if(path.endsWith('/otp')){
   const body=route.request().postDataJSON();
   expect(body.email).toBe(user.email);expect(body.data.ideac_needs_password).toBe(true);
   expect(body.create_user).toBe(true);expect(body.password).toBeUndefined();records.push('otp');
   return route.fulfill({json:{}});
  }
  if(path.endsWith('/verify')){
   const body=route.request().postDataJSON();
   if(body.token==='00000000')return route.fulfill({status:403,json:{code:'otp_expired',message:'Token expired'},headers:{'x-supabase-api-version':'2024-01-01','access-control-expose-headers':'x-supabase-api-version'}});
   expect(body).toMatchObject({email:user.email,type:'email',token:'11122233'});records.push('verified');
   return route.fulfill({json:{...session,user:visitor}});
  }
  if(path.endsWith('/user')){
   if(route.request().method()==='PUT'){
    const body=route.request().postDataJSON();
    expect(body.password).toBe('MockFormOnly12');expect(body.data.ideac_needs_password).toBe(false);
    records.push('password');visitor={...visitor,user_metadata:{...visitor.user_metadata,ideac_needs_password:false}};
   }
   return route.fulfill({json:visitor});
  }
  if(path==='/rest/v1/records')return route.fulfill({json:[]});
  return route.fulfill({status:404,json:{}});
 });
 await page.goto('/');await settings(page);await page.getByRole('button',{name:'注册账号'}).click();
 await expect(page.locator('input[type=password]')).toHaveCount(0);
 await page.getByPlaceholder('你的私人邮箱').fill(user.email);
 await page.getByPlaceholder('你的私人邮箱').press('Enter');
 await page.getByLabel('邮箱验证码').fill('00000000');
 await page.getByRole('button',{name:'验证邮箱'}).click();
 await expect(page.getByRole('alert')).toContainText('验证码');
 await expect(page.locator('input[type=password]')).toHaveCount(0);
 await page.getByLabel('邮箱验证码').fill('11122233');await page.getByRole('button',{name:'验证邮箱'}).click();
 if(!isNew){
  await expect(page.getByRole('button',{name:'同步状态：云端已确认'})).toBeVisible();
  await expect(page.getByRole('button',{name:'完成注册'})).toHaveCount(0);
  expect(records).toEqual(['otp','verified']);return;
 }
 await expect(page.getByRole('button',{name:'完成注册'})).toBeVisible();
 await page.reload();
 await page.getByLabel('设置密码',{exact:true}).fill('MockFormOnly12');
 await page.getByLabel('确认密码',{exact:true}).fill('MockFormOnly13');
 await page.getByRole('button',{name:'完成注册'}).click();
 await expect(page.getByRole('alert')).toContainText('不一致');
 await page.getByLabel('确认密码',{exact:true}).fill('MockFormOnly12');
 await page.getByRole('button',{name:'完成注册'}).click();
 await expect(page.getByText('欢迎来到 IdeaC')).toBeVisible();
 expect(records).toEqual(['otp','verified','password']);
});
