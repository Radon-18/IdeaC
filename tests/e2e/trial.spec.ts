import {test,expect,type Page} from '@playwright/test';
async function create(page:Page){await page.goto('/');await page.getByLabel('快速记录').fill('周末计划\n带上雨伞和相机');await page.getByRole('button',{name:'收下这个想法'}).click();await expect(page.getByRole('dialog',{name:'想法详情'})).toBeVisible();await page.getByRole('button',{name:'关闭详情',exact:true}).click();await expect(page.getByRole('dialog')).toHaveCount(0);if(await page.getByRole('button',{name:'收起灵感提示'}).isVisible())await page.getByRole('button',{name:'收起灵感提示'}).click();}
test('canceling a photo picker keeps the current page and text; Escape still closes the editor',async({page})=>{
 await create(page);await page.getByRole('button',{name:'周末计划',exact:true}).click();await page.getByRole('button',{name:'查看与编辑'}).click();await page.getByRole('button',{name:'新增一页'}).click();await page.getByLabel('页面标题').fill('周日');await page.getByLabel('段落内容').fill('原有草稿');
 await page.getByLabel('插入图片',{exact:true}).dispatchEvent('cancel',{bubbles:true});
 await page.waitForTimeout(250); // The old dialog closes after its 180 ms exit animation.
 await expect(page.getByRole('dialog',{name:'想法详情'})).toBeVisible();await expect(page.getByLabel('页面标题')).toHaveValue('周日');await expect(page.getByLabel('段落内容')).toHaveValue('原有草稿');await expect(page.getByAltText('想法图片')).toHaveCount(0);
 await page.getByLabel('拍照记录',{exact:true}).dispatchEvent('cancel',{bubbles:true});await page.getByLabel('段落内容').focus();await page.keyboard.press('Escape');await expect(page.getByRole('dialog')).toHaveCount(0);
});
test('compact library shows only titles while body search and editing still work',async({page})=>{
 await create(page);await page.getByRole('button',{name:'想法库',exact:true}).click();const row=page.getByRole('article').filter({has:page.getByRole('button',{name:'周末计划',exact:true})});await expect(row).toBeVisible();expect((await row.boundingBox())!.height).toBeLessThan(85);await expect(row).toHaveText('周末计划');await page.getByLabel('搜索想法',{exact:true}).fill('雨伞');await expect(row).toBeVisible();await row.getByRole('button').click();await expect(page.getByLabel('想法正文')).toHaveValue('周末计划\n带上雨伞和相机');
});
async function balanceAccount(page:Page,options:{enabled?:boolean;failure?:boolean}={}){
 const id='00000000-0000-4000-8000-000000000001',user={id,email:'balance@example.test',aud:'authenticated',role:'authenticated',email_confirmed_at:new Date().toISOString(),app_metadata:{provider:'email'},user_metadata:{},created_at:new Date().toISOString()};
 const token=[{alg:'HS256',typ:'JWT'},{sub:id,role:'authenticated',exp:Math.floor(Date.now()/1000)+3600},'fixture'].map(v=>Buffer.from(typeof v==='string'?v:JSON.stringify(v)).toString('base64url')).join('.');
 await page.addInitScript(session=>localStorage.setItem('sb-demo-auth-token',JSON.stringify(session)),{access_token:token,refresh_token:'fixture-only',expires_at:Math.floor(Date.now()/1000)+3600,expires_in:3600,token_type:'bearer',user});
 let reads=0,fail=!!options.failure;await page.routeWebSocket(/wss:\/\/.*/,socket=>socket.close());
 await page.route('https://demo.supabase.invalid/**',async route=>{
  const path=new URL(route.request().url()).pathname;
  if(path.endsWith('/user'))return route.fulfill({json:user});
  if(path==='/rest/v1/records')return route.fulfill({json:[]});
  if(path.endsWith('/api')){const body=route.request().postDataJSON();expect(Object.keys(body)).toEqual(['action']);
   if(body.action==='status')return route.fulfill({json:{ai:true,provider:'deepseek',model:'fixture-model',balance:options.enabled!==false}});
   if(body.action==='balance'){reads++;if(fail)return route.fulfill({status:502,json:{error:'余额查询失败，请稍后重试。'}});return route.fulfill({json:{provider:'deepseek',model:'fixture-model',available:true,checkedAt:'2026-10-25T12:00:00.000Z',balances:[{currency:'CNY',total:'12.345',granted:'2.345',toppedUp:'10.00'}]}});}
  }return route.fulfill({status:400,json:{error:'Unexpected request'}});
 });return {reads:()=>reads,fail:()=>{fail=true;}};
}
async function openSettings(page:Page){await page.goto('/');await page.getByRole('button',{name:'更多功能'}).click();await page.getByRole('button',{name:'设置',exact:true}).click();}
test('balance is queried only on demand; failed refresh removes the old amount',async({page})=>{
 const remote=await balanceAccount(page);await openSettings(page);expect(remote.reads()).toBe(0);await page.getByRole('button',{name:'查看 API 余额',exact:true}).click();const panel=page.getByRole('region',{name:'API 余额'});await expect(panel).toContainText('12.345');await expect(panel).toContainText('CNY');await expect(panel).toContainText('2.345');await expect(panel).toContainText('查询时间');expect(remote.reads()).toBe(1);remote.fail();await panel.getByRole('button',{name:'刷新余额'}).click();await expect(panel.getByRole('alert')).toContainText('余额查询失败');await expect(panel).not.toContainText('12.345');expect(remote.reads()).toBe(2);
});
test('an older server explains unavailability without trying an unsupported balance action',async({page})=>{
 const remote=await balanceAccount(page,{enabled:false});await openSettings(page);await page.getByRole('button',{name:'查看 API 余额',exact:true}).click();await expect(page.getByRole('region',{name:'API 余额'})).toContainText('尚未开通');expect(remote.reads()).toBe(0);
});
