import {test,expect,type Page} from '@playwright/test';
const file={name:'photo.png',mimeType:'image/png',buffer:Buffer.from('iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAQAAAC1HAwCAAAAC0lEQVR42mP8/x8AAwMCAO+j5ioAAAAASUVORK5CYII=','base64')};
async function create(page:Page,title='图片备忘'){await page.getByLabel('快速记录').fill(title);await page.getByRole('button',{name:'收下这个想法'}).click();await expect(page.getByRole('dialog',{name:'想法详情'})).toBeVisible();}
async function close(page:Page){await page.getByRole('dialog').getByRole('button',{name:'关闭详情',exact:true}).click();await expect(page.getByRole('dialog')).toHaveCount(0);}
async function mockVision(page:Page,enabled=true){
 const user={id:'00000000-0000-4000-8000-000000000099',aud:'authenticated',role:'authenticated',email:'photos@example.test',app_metadata:{},user_metadata:{},created_at:new Date().toISOString()};
 const token=[{alg:'HS256',typ:'JWT'},{sub:user.id,role:'authenticated',exp:Math.floor(Date.now()/1000)+3600},'fixture'].map(v=>Buffer.from(typeof v==='string'?v:JSON.stringify(v)).toString('base64url')).join('.');
 await page.addInitScript(session=>localStorage.setItem('sb-demo-auth-token',JSON.stringify(session)),{access_token:token,refresh_token:'fixture',expires_at:Math.floor(Date.now()/1000)+3600,token_type:'bearer',user});
 await page.routeWebSocket(/wss:\/\/.*/,socket=>socket.close());
 let calls=0,release:()=>void=()=>{};let pending=false;
 await page.route('https://demo.supabase.invalid/**',async route=>{
  const path=new URL(route.request().url()).pathname;
  if(path.endsWith('/user'))return route.fulfill({json:user});
  if(path.endsWith('/api')){const data=route.request().postDataJSON();if(data.action==='status')return route.fulfill({json:{ai:true,vision:enabled}});if(data.action==='vision'){calls++;expect(data.src).toMatch(/^data:image\/jpeg;base64,/);pending=true;await new Promise<void>(resolve=>release=resolve);pending=false;return route.fulfill({json:{analysis:'图片里有一个明亮的小图案。'}});}return route.fulfill({status:400,json:{error:'unexpected action'}});}
  if(path.includes('/rpc/')){const op=route.request().postDataJSON().p_operation;return route.fulfill({json:{status:'applied',record:{id:op.id,kind:op.kind,payload:op.payload,deleted:op.deleted,version:op.baseVersion+1,createdAt:op.createdAt,updatedAt:op.createdAt}}});}
  return route.fulfill({json:[]});
 });return {calls:()=>calls,pending:()=>pending,release:()=>release()};
}
test('recording opens the saved idea editor and cancelling a body photo keeps the draft',async({page})=>{
 await page.goto('/');await page.getByLabel('快速记录').fill('明天去吃清汤火锅');await page.getByRole('button',{name:'收下这个想法'}).click();
 await expect(page.getByRole('dialog',{name:'想法详情'})).toBeVisible();await expect(page.getByLabel('想法正文',{exact:true})).toHaveValue('明天去吃清汤火锅');
 await page.getByLabel('想法正文',{exact:true}).fill('新写的正文');await page.getByLabel('正文插入图片').dispatchEvent('cancel');
 await expect(page.getByLabel('想法正文',{exact:true})).toHaveValue('新写的正文');
});
test('body photo survives save and reload, then deletion can be undone',async({page})=>{
 await page.goto('/');await create(page);await page.getByLabel('正文插入图片').setInputFiles(file);await expect(page.getByRole('region',{name:'正文图片'}).locator('figure img')).toHaveCount(1);await expect(page.getByText('图片已插入；登录后可识别图片。')).toBeVisible();await page.getByLabel('图片说明').fill('我的照片');await page.getByRole('button',{name:'保存修改'}).click();await expect(page.getByRole('button',{name:'已保存',exact:true})).toBeVisible();await page.reload();await page.getByRole('button',{name:'图片备忘',exact:true}).click();await page.getByRole('button',{name:'查看与编辑'}).click();await expect(page.getByLabel('图片说明')).toHaveValue('我的照片');await page.getByRole('button',{name:'删除这张图片'}).click();await expect(page.getByRole('region',{name:'正文图片'}).locator('figure img')).toHaveCount(0);await page.getByRole('button',{name:'撤销删除'}).click();await expect(page.getByLabel('图片说明')).toHaveValue('我的照片');
});
test('new photos are analyzed once and captions feed the saved idea',async({page})=>{
 const remote=await mockVision(page);await page.goto('/');await create(page);await page.getByLabel('正文插入图片').setInputFiles(file);await expect.poll(remote.pending).toBe(true);await expect(page.getByText('正在识别图片… 完成后请保存')).toBeVisible();remote.release();await expect(page.getByLabel('图片说明')).toHaveValue('AI：图片里有一个明亮的小图案。');expect(remote.calls()).toBe(1);await page.getByRole('button',{name:'保存修改'}).click();await expect(page.getByRole('button',{name:'已保存',exact:true})).toBeVisible();await close(page);await page.getByRole('button',{name:'图片备忘',exact:true}).click();await page.getByRole('button',{name:'查看与编辑'}).click();expect(remote.calls()).toBe(1);
});
test('recognition preserves a newer caption and deleted photos stay deleted',async({page})=>{
 const remote=await mockVision(page);await page.goto('/');await create(page);await page.getByLabel('正文插入图片').setInputFiles(file);await expect.poll(remote.pending).toBe(true);await page.getByLabel('图片说明').fill('我刚修改的说明');remote.release();await expect(page.getByText(/已保留你编辑的说明/)).toBeVisible();await expect(page.getByLabel('图片说明')).toHaveValue('我刚修改的说明');
 await page.getByRole('button',{name:'识别图片',exact:true}).click();await expect.poll(remote.pending).toBe(true);await page.getByRole('button',{name:'删除这张图片'}).click();remote.release();await expect.poll(remote.pending).toBe(false);await expect(page.getByLabel('图片说明')).toHaveCount(0);
});
test('old cloud API preserves images and explains recognition is not enabled',async({page})=>{
 const remote=await mockVision(page,false);await page.goto('/');await create(page);await page.getByLabel('正文插入图片').setInputFiles(file);await expect(page.getByText('图片已插入；当前服务尚未启用图片识别。')).toBeVisible();expect(remote.calls()).toBe(0);await expect(page.getByRole('region',{name:'正文图片'}).locator('figure img')).toHaveCount(1);
});
test('two fingers starting on a title zoom and pan without moving the saved star',async({page,context})=>{
 await page.goto('/');await create(page,'手势一');await close(page);await create(page,'手势二');await close(page);await page.getByRole('button',{name:'暂停空间动效'}).click();await expect(page.locator('.space-viewport')).toHaveAttribute('data-renderer','webgl');
 const label=page.getByRole('button',{name:'手势一',exact:true}),other=page.getByRole('button',{name:'手势二',exact:true});await expect(label).toBeVisible();await expect(other).toBeVisible();await page.waitForTimeout(200);
 const positions=()=>page.evaluate(async()=>{const r=indexedDB.open('idealab-v1-local');const db=await new Promise<IDBDatabase>(resolve=>r.onsuccess=()=>resolve(r.result));return new Promise(resolve=>{const q=db.transaction('records').objectStore('records').getAll();q.onsuccess=()=>{resolve(q.result.filter(v=>v.kind==='idea').map(v=>({id:v.id,p:v.payload.position,version:v.version})));db.close();};});});
 const before=await positions(),box=(await label.boundingBox())!,second=(await other.boundingBox())!,cdp=await context.newCDPSession(page);
 const a={id:1,x:box.x+box.width/2,y:box.y+box.height/2},b={id:2,x:a.x+90,y:a.y-100};if(b.x>page.viewportSize()!.width-15)b.x=a.x-90;
 await cdp.send('Input.dispatchTouchEvent',{type:'touchStart',touchPoints:[a]});a.x+=12;await cdp.send('Input.dispatchTouchEvent',{type:'touchMove',touchPoints:[a]});await cdp.send('Input.dispatchTouchEvent',{type:'touchStart',touchPoints:[a,b]});
 for(let i=0;i<6;i++){a.y+=8;b.y-=8;await cdp.send('Input.dispatchTouchEvent',{type:'touchMove',touchPoints:[a,b]});}
 await cdp.send('Input.dispatchTouchEvent',{type:'touchEnd',touchPoints:[]});await page.waitForTimeout(250);expect(await positions()).toEqual(before);await expect(page.getByRole('dialog')).toHaveCount(0);await expect(page.getByRole('complementary',{name:'已选想法'})).toHaveCount(0);
 const moved=(await other.boundingBox())!;expect(Math.hypot(moved.x-second.x,moved.y-second.y)).toBeGreaterThan(5);expect(await label.evaluate(el=>getComputedStyle(el,'::before').content)).toBe('none');await cdp.detach();await page.screenshot({path:'.cache/ipad-photos-20261028/ipad-gesture.png'});
});
