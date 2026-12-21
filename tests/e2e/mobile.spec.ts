import {test,expect} from '@playwright/test';
import AxeBuilder from '@axe-core/playwright';

// These scenarios use the star map's selection menu. New installs start in the minimal list.
test.beforeEach(async({page})=>{
 await page.addInitScript(()=>localStorage.setItem('ideac:view-mode','classic'));
});

test('unsaved edit survives closing the sheet and reopening it',async({page})=>{
 await page.goto('/');await page.getByLabel('快速记录').fill('不会丢失的草稿');await page.getByRole('button',{name:'收下这个想法'}).click();await expect(page.getByRole('dialog',{name:'想法详情'})).toBeVisible();await page.getByRole('button',{name:'关闭详情',exact:true}).click();await expect(page.getByRole('dialog')).toHaveCount(0);await page.getByRole('button',{name:'不会丢失的草稿',exact:true}).click();
 await page.getByRole('button',{name:'查看与编辑'}).click();await page.getByLabel('想法正文').fill('还在思考，暂时没有点保存');
 await page.evaluate(()=>window.dispatchEvent(new Event('ideac:native-back')));await expect(page.getByRole('dialog')).toHaveCount(0);
 await page.getByRole('button',{name:'不会丢失的草稿',exact:true}).click();await page.getByRole('button',{name:'查看与编辑'}).click();await expect(page.getByLabel('想法正文')).toHaveValue('还在思考，暂时没有点保存');
 await page.getByRole('button',{name:'保存修改'}).click();await page.reload();await page.getByRole('button',{name:'不会丢失的草稿',exact:true}).click();await page.getByRole('button',{name:'查看与编辑'}).click();await expect(page.getByLabel('想法正文')).toHaveValue('还在思考，暂时没有点保存');
});

test('second touch cancels a node move and pinches the camera without saving a partial position',async({page,context})=>{
 await page.goto('/');await page.getByLabel('快速记录').fill('双指保护的想法');await page.getByRole('button',{name:'收下这个想法'}).click();await expect(page.getByRole('dialog',{name:'想法详情'})).toBeVisible();await page.getByRole('button',{name:'关闭详情',exact:true}).click();await expect(page.getByRole('dialog')).toHaveCount(0);await page.getByRole('button',{name:'双指保护的想法',exact:true}).click();await page.getByRole('button',{name:'取消选择'}).click();
 await page.getByRole('button',{name:'暂停空间动效'}).click();
 const saved=()=>page.evaluate(async()=>{const r=indexedDB.open('idealab-v1-local');const db=await new Promise<IDBDatabase>(resolve=>r.onsuccess=()=>resolve(r.result));return new Promise(resolve=>{const q=db.transaction('records').objectStore('records').getAll();q.onsuccess=()=>{resolve(q.result.find(v=>v.kind==='idea').payload.position);db.close();};});});
 const before=await saved(),label=page.getByRole('button',{name:'双指保护的想法',exact:true}),box=(await label.boundingBox())!,cdp=await context.newCDPSession(page);
 const a={id:1,x:box.x+box.width/2,y:box.y+box.height/2},b={id:2,x:22,y:250};
 await cdp.send('Input.dispatchTouchEvent',{type:'touchStart',touchPoints:[a]});
 a.x+=15;await cdp.send('Input.dispatchTouchEvent',{type:'touchMove',touchPoints:[a]});
 await cdp.send('Input.dispatchTouchEvent',{type:'touchStart',touchPoints:[a,b]});
 for(let i=0;i<5;i++){a.x+=4;b.y-=4;await cdp.send('Input.dispatchTouchEvent',{type:'touchMove',touchPoints:[a,b]});}
 await cdp.send('Input.dispatchTouchEvent',{type:'touchEnd',touchPoints:[]});await page.waitForTimeout(400);expect(await saved()).toEqual(before);await cdp.detach();
});

test('Android back dismisses the sheet without retaining a hidden node menu',async({page})=>{
 await page.goto('/');await page.getByLabel('快速记录').fill('返回操作');await page.getByRole('button',{name:'收下这个想法'}).click();await expect(page.getByRole('dialog',{name:'想法详情'})).toBeVisible();await page.getByRole('button',{name:'关闭详情',exact:true}).click();await expect(page.getByRole('dialog')).toHaveCount(0);await page.getByRole('button',{name:'返回操作',exact:true}).click();
 await page.getByRole('button',{name:'AI 分析',exact:true}).click();await expect(page.getByRole('dialog',{name:'想法助手'})).toBeVisible();
 await page.evaluate(()=>window.dispatchEvent(new Event('ideac:native-back')));await expect(page.getByRole('dialog')).toHaveCount(0);
 await expect(page.getByRole('complementary',{name:'已选想法'})).toHaveCount(0);
 await page.getByRole('button',{name:'更多功能'}).click();await page.getByRole('button',{name:'设置',exact:true}).click();
 await page.evaluate(()=>window.dispatchEvent(new Event('ideac:native-back')));await expect(page.getByLabel('快速记录')).toBeVisible();
});

test('home search locates ideas and archive can be undone without leaving the universe',async({page})=>{
 await page.goto('/');await page.getByLabel('快速记录').fill('雨水花园计划');await page.getByRole('button',{name:'收下这个想法'}).click();await expect(page.getByRole('dialog',{name:'想法详情'})).toBeVisible();await page.getByRole('button',{name:'关闭详情',exact:true}).click();await expect(page.getByRole('dialog')).toHaveCount(0);await page.getByRole('button',{name:'雨水花园计划',exact:true}).click();
 await page.getByRole('button',{name:'取消选择'}).click();
 await page.getByLabel('搜索想法',{exact:true}).fill('雨水');await page.getByRole('button',{name:'定位想法：雨水花园计划'}).click();
 await expect(page.getByRole('complementary',{name:'已选想法'})).toBeVisible();
 await page.getByRole('button',{name:'归档想法',exact:true}).click();await expect(page.locator('[data-node-id]')).toHaveCount(0);
 await page.getByRole('button',{name:'撤销归档'}).click();await expect(page.getByRole('button',{name:'雨水花园计划',exact:true})).toBeVisible();
 await page.reload();await expect(page.getByRole('button',{name:'雨水花园计划',exact:true})).toBeVisible();
});

test('long press opens actions and a blank tap closes them',async({page,context})=>{
 await page.goto('/');await page.getByLabel('快速记录').fill('长按操作的想法');await page.getByRole('button',{name:'收下这个想法'}).click();await expect(page.getByRole('dialog',{name:'想法详情'})).toBeVisible();await page.getByRole('button',{name:'关闭详情',exact:true}).click();await expect(page.getByRole('dialog')).toHaveCount(0);await page.getByRole('button',{name:'长按操作的想法',exact:true}).click();await page.getByRole('button',{name:'取消选择'}).click();
 const label=page.getByRole('button',{name:'长按操作的想法',exact:true});await expect(label).toBeVisible();
 await label.click({trial:true});const box=(await label.boundingBox())!,cdp=await context.newCDPSession(page),p={x:box.x+box.width/2,y:box.y+box.height/2};
 await cdp.send('Input.dispatchTouchEvent',{type:'touchStart',touchPoints:[p]});
 const actions=page.getByRole('complementary',{name:'已选想法'});
 await expect(actions.getByRole('button',{name:'查看与编辑'})).toBeVisible();
 await cdp.send('Input.dispatchTouchEvent',{type:'touchEnd',touchPoints:[]});
 await expect(actions).toBeVisible();
 await page.locator('.space-webgl').click({position:{x:page.viewportSize()!.width-18,y:200}});await expect(page.getByRole('complementary',{name:'已选想法'})).toHaveCount(0);await cdp.detach();
});

test('AI and editing open above the same universe and Escape closes the top panel',async({page})=>{
 await page.goto('/');await page.getByLabel('快速记录').fill('可以讨论的想法');await page.getByRole('button',{name:'收下这个想法'}).click();await expect(page.getByRole('dialog',{name:'想法详情'})).toBeVisible();await page.getByRole('button',{name:'关闭详情',exact:true}).click();await expect(page.getByRole('dialog')).toHaveCount(0);await page.getByRole('button',{name:'可以讨论的想法',exact:true}).click();
 await page.getByRole('button',{name:'AI 分析',exact:true}).click();await expect(page.getByRole('dialog',{name:'想法助手'})).toBeVisible();
 await expect(page.getByLabel('3D 灵感空间')).toHaveCount(1);await expect(page.getByText('AI 服务尚未连接',{exact:true})).toBeVisible();
 await page.getByRole('dialog').evaluate(async el=>{await Promise.all(el.getAnimations({subtree:true}).filter(a=>a.effect?.getTiming().iterations!==Infinity).map(a=>a.finished.catch(()=>undefined)));});
 const audit=await new AxeBuilder({page}).withTags(['wcag2a','wcag2aa','wcag21aa']).analyze();expect(audit.violations.map(v=>v.id)).toEqual([]);
 await page.keyboard.press('Escape');await expect(page.getByRole('dialog')).toHaveCount(0);
 await page.getByRole('button',{name:'可以讨论的想法',exact:true}).click();await page.getByRole('button',{name:'查看与编辑'}).click();await page.getByLabel('想法正文').fill('在空间中直接编辑');await page.getByRole('button',{name:'保存修改'}).click();
 await page.keyboard.press('Escape');await expect(page.getByRole('dialog')).toHaveCount(0);await expect(page.getByLabel('3D 灵感空间')).toBeVisible();
});
