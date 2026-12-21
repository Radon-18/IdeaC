import {test,expect,type Page} from '@playwright/test';
import {defaultSettings,SETTINGS_ID,type RecordEnvelope,type Operation} from '../../src/domain';
const owner='00000000-0000-4000-8000-000000000099';
async function settings(page:Page){await page.getByRole('button',{name:'更多功能'}).click();await page.getByRole('button',{name:'设置',exact:true}).click();}
async function group(page:Page,name:string){const heading=page.getByLabel(name,{exact:true});if(!await heading.evaluate(el=>(el.parentElement as HTMLDetailsElement).open))await heading.click();}
async function briefs(page:Page){await page.getByRole('button',{name:'更多功能'}).click();await page.getByRole('button',{name:'每日简报',exact:true}).click();}
function server(){
 let record:RecordEnvelope<'settings'>={id:SETTINGS_ID,kind:'settings',payload:{...defaultSettings,dailyBrief:false,briefTime:'21:00'},version:1,deleted:false,createdAt:new Date().toISOString(),updatedAt:new Date().toISOString()};let fail=false;
 async function connect(page:Page){
  const user={id:owner,email:'theme-fixture@example.test',aud:'authenticated',role:'authenticated',app_metadata:{provider:'email'},user_metadata:{},created_at:new Date().toISOString()};
  const token=[{alg:'HS256',typ:'JWT'},{sub:owner,role:'authenticated',exp:Math.floor(Date.now()/1000)+3600},'fixture'].map(v=>Buffer.from(typeof v==='string'?v:JSON.stringify(v)).toString('base64url')).join('.');
  await page.addInitScript(session=>localStorage.setItem('sb-demo-auth-token',JSON.stringify(session)),{access_token:token,refresh_token:'fixture',expires_at:Math.floor(Date.now()/1000)+3600,expires_in:3600,token_type:'bearer',user});
  await page.routeWebSocket(/wss:\/\/.*/,socket=>socket.close());
  await page.route('https://demo.supabase.invalid/**',async route=>{
   const path=new URL(route.request().url()).pathname;
   if(path.endsWith('/user'))return route.fulfill({json:user});
   if(path==='/rest/v1/records')return fail?route.fulfill({status:400,json:{message:'fixture failure'}}):route.fulfill({json:[{...record,created_at:record.createdAt,updated_at:record.updatedAt}]});
   if(path.endsWith('/mutate_record')){
    if(fail)return route.fulfill({status:400,json:{message:'fixture failure'}});
    const op=route.request().postDataJSON().p_operation as Operation;
    if(op.baseVersion!==record.version)return route.fulfill({json:{status:'conflict',record}});
    record={...record,payload:op.payload as typeof record.payload,version:record.version+1,updatedAt:new Date().toISOString()};return route.fulfill({json:{status:'applied',record}});
   }
   if(path.endsWith('/briefs'))return route.fulfill({json:{enabled:false,preview:false,webPush:true,scheduler:true,publicKey:'B'.repeat(87)}});
   return route.fulfill({status:400,json:{error:'No real cloud calls allowed'}});
  });
 }
 return {connect,read:()=>record,fail:(v:boolean)=>{fail=v;}};
}
test('two devices refresh brief settings and stale preference forms preserve the new time',async({page,browser},info)=>{
 const remote=server();await remote.connect(page);await page.goto('/');await settings(page);await group(page,'AI 与偏好');
 const profile=page.getByLabel('你擅长什么、愿意投入多少时间和预算？');await expect(profile).toBeVisible();await profile.fill('每周两小时');
 const otherContext=await browser.newContext({baseURL:String(info.project.use.baseURL),serviceWorkers:'block'});const other=await otherContext.newPage();
 try{
  await remote.connect(other);await other.goto('/?view=briefs');await expect(other.getByLabel('每日简报时间')).toHaveValue('21:00');await other.getByRole('switch').check();await expect.poll(()=>remote.read().payload.dailyBrief).toBe(true);
  await other.getByLabel('每日简报时间').fill('19:35');await other.getByRole('button',{name:'保存时间'}).click();await expect.poll(()=>remote.read().payload.briefTime).toBe('19:35');
  await page.evaluate(()=>window.dispatchEvent(new Event('focus')));await expect(page.getByLabel('每日个人简报')).toBeChecked();await expect(page.getByText(/北京时间 19:35/)).toBeVisible();await expect(profile).toHaveValue('每周两小时');
  await page.getByRole('button',{name:'保存设置',exact:true}).click();await expect.poll(()=>remote.read().payload.profile).toBe('每周两小时');expect(remote.read().payload.briefTime).toBe('19:35');expect(remote.read().payload.dailyBrief).toBe(true);
  await briefs(page);await expect(page.getByLabel('每日简报时间')).toHaveValue('19:35');await page.getByLabel('每日简报时间').fill('18:20');await page.getByRole('button',{name:'保存时间'}).click();await expect.poll(()=>remote.read().payload.briefTime).toBe('18:20');
  await other.evaluate(()=>window.dispatchEvent(new Event('focus')));await expect(other.getByLabel('每日简报时间')).toHaveValue('18:20');await expect(other.getByRole('button',{name:'开启此设备通知',exact:true})).toBeVisible();
  await settings(page);await group(page,'外观与动画');await page.getByRole('button',{name:'暮紫主题'}).click();await expect.poll(()=>remote.read().payload.theme).toBe('lavender');
  await other.evaluate(()=>window.dispatchEvent(new Event('focus')));await expect(other.locator('html')).toHaveAttribute('data-theme','lavender');await expect(other.getByLabel('每日简报时间')).toHaveValue('18:20');
 }finally{await otherContext.close();}
});
test('an edited time is preserved when the other device changes it, and can adopt the latest value',async({page,browser},info)=>{
 const remote=server();await remote.connect(page);await page.goto('/?view=briefs');await expect(page.getByLabel('每日简报时间')).toHaveValue('21:00');await page.getByLabel('每日简报时间').fill('18:00');
 const context=await browser.newContext({baseURL:String(info.project.use.baseURL),serviceWorkers:'block'});
 try{const other=await context.newPage();await remote.connect(other);await other.goto('/?view=briefs');await other.getByLabel('每日简报时间').fill('20:00');await other.getByRole('button',{name:'保存时间'}).click();await expect.poll(()=>remote.read().payload.briefTime).toBe('20:00');
  await page.evaluate(()=>window.dispatchEvent(new Event('focus')));await expect(page.getByRole('button',{name:'使用最新时间'})).toBeVisible();await expect(page.getByLabel('每日简报时间')).toHaveValue('18:00');
  await page.getByRole('button',{name:'保存时间'}).click();await expect(page.getByRole('alert')).toContainText('另一处');expect(remote.read().payload.briefTime).toBe('20:00');
  await page.getByRole('button',{name:'使用最新时间'}).click();await expect(page.getByLabel('每日简报时间')).toHaveValue('20:00');
 }finally{await context.close();}
});
test('failed sync stays visible and a retry saves the selected schedule',async({page})=>{
 const remote=server();await remote.connect(page);await page.goto('/?view=briefs');await expect(page.locator('.brief-sync-status')).toContainText('与云端核对');remote.fail(true);
 await page.getByLabel('每日简报时间').fill('20:15');await page.getByRole('button',{name:'保存时间'}).click();await expect(page.locator('.brief-sync-status')).toContainText('同步未完成');expect(remote.read().payload.briefTime).toBe('21:00');
 remote.fail(false);await page.getByText('通知帮助',{exact:true}).click();await page.getByRole('button',{name:'检查状态',exact:true}).click();await expect(page.locator('.brief-sync-status')).toContainText('与云端核对');expect(remote.read().payload.briefTime).toBe('20:15');
});
async function openMap(page:Page){
 await page.getByRole('button',{name:'更多功能',exact:true}).click();
 await page.getByRole('button',{name:'切换到星图',exact:true}).click();
 await expect(page.locator('.space-viewport')).toBeVisible();
}
test('theme selection persists and updates an already mounted WebGL scene',async({page},info)=>{
 await page.route('https://demo.supabase.invalid/**',r=>r.fulfill({status:400,json:{error:'fixture only'}}));
 const errors:string[]=[];page.on('console',m=>{if(m.type()==='error')errors.push(m.text());});
 await page.goto('/');await page.getByLabel('快速记录').fill('我的星星');await page.getByRole('button',{name:'收下这个想法'}).click();await page.getByLabel('星图外观',{exact:true}).click();await page.getByLabel('节点颜色',{exact:true}).fill('#eb73aa');await page.getByLabel('节点形状',{exact:true}).selectOption('heart');await page.getByRole('button',{name:'保存修改',exact:true}).click();await expect(page.getByRole('button',{name:'已保存',exact:true})).toBeVisible();await page.getByRole('button',{name:'关闭详情',exact:true}).click();
 await openMap(page);
 await expect(page.locator('.space-viewport')).toHaveAttribute('data-renderer','webgl');
 const editor=await page.context().newPage();await editor.goto('/');await settings(editor);await group(editor,'外观与动画');
 for(const [name,id] of [['深海','midnight'],['玫瑰','rose'],['林间','forest'],['暖杏','apricot'],['暮紫','lavender'],['青雾','mist']]){
  await editor.getByRole('button',{name:`${name}主题`,exact:true}).click();await expect(page.locator('html')).toHaveAttribute('data-theme',id);await expect(page.locator('canvas.space-webgl')).toHaveAttribute('data-theme',id);await expect(page.getByRole('button',{name:'我的星星',exact:true})).toHaveCSS('--node-color','#eb73aa');
 }
 await editor.getByRole('button',{name:'林间主题'}).click();await page.reload();await expect(page.locator('html')).toHaveAttribute('data-theme','forest');await expect(page.locator('canvas.space-webgl')).toHaveAttribute('data-theme','forest');
 await page.waitForTimeout(1800);await page.screenshot({path:`.cache/themes-sync-20261031/forest-star-${info.project.name}.png`});
 await editor.screenshot({path:`.cache/themes-sync-20261031/themes-${info.project.name}.png`,fullPage:true});await editor.close();
 expect(errors.filter(e=>/Shader|WebGL|THREE/.test(e))).toEqual([]);expect(await page.evaluate(()=>document.documentElement.scrollWidth<=innerWidth)).toBe(true);
});
test('custom color and background persist, sync, and update twice without leaving custom mode',async({page,browser},info)=>{
 const remote=server();await remote.connect(page);await page.goto('/auth/update?view=settings');await group(page,'外观与动画');
 const context=await browser.newContext({baseURL:String(info.project.use.baseURL),serviceWorkers:'block'});
 try{
  const other=await context.newPage();await remote.connect(other);await other.goto('/');await openMap(other);
  await page.getByLabel('主色色号',{exact:true}).fill('#ef528e');await page.getByLabel('背景色色号',{exact:true}).fill('#101b2e');await page.getByRole('button',{name:'应用自定义配色'}).click();
  await expect.poll(()=>remote.read().payload.customTheme).toEqual({color:'#ef528e',background:'#101b2e'});
  await other.evaluate(()=>window.dispatchEvent(new Event('focus')));await expect(other.locator('canvas.space-webgl')).toHaveAttribute('data-palette','#ef528e:#101b2e');
  await page.getByLabel('主色色号',{exact:true}).fill('#ffff00');await page.getByLabel('背景色色号',{exact:true}).fill('#fff8ef');await page.getByRole('button',{name:'应用自定义配色'}).click();await expect.poll(()=>remote.read().payload.customTheme?.color).toBe('#ffff00');
  await other.evaluate(()=>window.dispatchEvent(new Event('focus')));await expect(other.locator('canvas.space-webgl')).toHaveAttribute('data-palette','#ffff00:#fff8ef');
  await page.reload();await group(page,'外观与动画');await expect(page.getByLabel('主色色号',{exact:true})).toHaveValue('#ffff00');await expect(page.locator('html')).toHaveAttribute('data-theme','custom');
  await page.getByRole('button',{name:'深海主题'}).click();await expect(page.locator('html')).toHaveAttribute('data-theme-mode','dark');await expect(page.getByLabel('主色色号',{exact:true})).toHaveValue('#ffff00');
  const version=remote.read().version;await page.getByLabel('主色色号',{exact:true}).fill('#nope');await page.getByRole('button',{name:'应用自定义配色'}).click();await expect(page.getByRole('alert')).toContainText('六位色号');expect(remote.read().version).toBe(version);await expect(page.locator('html')).toHaveAttribute('data-theme','midnight');
  expect(await page.evaluate(()=>document.documentElement.scrollWidth<=innerWidth)).toBe(true);
 }finally{await context.close();}
});
test('dark themes also cover assistant and detail dialogs',async({page},info)=>{
 await page.route('https://demo.supabase.invalid/**',r=>r.fulfill({status:400,json:{error:'fixture only'}}));
 await page.goto('/auth/update?view=settings');await group(page,'外观与动画');await page.getByRole('button',{name:'深海主题'}).click();await openMap(page);
 await page.getByRole('button',{name:'AI 灵感助手',exact:true}).click();const dialog=page.getByRole('dialog');await expect(dialog).toBeVisible();
 const surface=await page.evaluate(()=>getComputedStyle(document.documentElement).getPropertyValue('--theme-surface').trim());
 const rgb=surface.match(/\w\w/g)!.map(v=>parseInt(v,16)).join(', ');
 await expect(dialog).toHaveCSS('background-color',`rgb(${rgb})`);await expect(dialog.locator('.assistant-input-area')).toHaveCSS('background-color',`rgb(${rgb})`);
 await expect(dialog).toHaveCSS('opacity','1');await page.screenshot({path:`.cache/custom-themes-20261031/assistant-${info.project.name}.png`});
 await page.keyboard.press('Escape');await expect(page.getByRole('dialog')).toHaveCount(0);await page.getByLabel('快速记录').fill('深色下编辑');await page.getByRole('button',{name:'收下这个想法'}).click();await expect(page.getByRole('dialog')).toHaveCSS('background-color',`rgb(${rgb})`);await expect(page.getByLabel('想法正文')).toBeVisible();
});
