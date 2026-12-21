import {test,expect} from '@playwright/test';

test.beforeEach(async({page})=>{
 await page.route('https://demo.supabase.invalid/**',r=>r.fulfill({status:400,json:{error:'fixture only'}}));
});
test('quick title is independent and several tags survive saving and reopening',async({page})=>{
 await page.goto('/');await page.getByLabel('快速记录').fill('我的设计稿');await page.getByRole('button',{name:'收下这个想法'}).click();
 await expect(page.getByLabel('想法正文',{exact:true})).toHaveValue('');
 await page.getByLabel('想法标题',{exact:true}).fill('新的标题');await expect(page.getByLabel('想法正文',{exact:true})).toHaveValue('');
 await page.getByLabel('想法正文',{exact:true}).fill('独立写下细节');
 await page.getByLabel('分类与更多设置',{exact:true}).click();const input=page.getByRole('dialog').getByLabel('想法标签',{exact:true});
 await input.fill('生活');await input.press('Enter');await input.fill('工作，生活');await page.getByRole('button',{name:'添加标签',exact:true}).click();
 await expect(page.getByRole('button',{name:'移除标签：生活'})).toHaveCount(1);
 await input.fill('旅行');await page.getByRole('button',{name:'保存修改',exact:true}).click();await expect(page.getByRole('button',{name:'已保存',exact:true})).toBeVisible();
 await page.getByRole('button',{name:'关闭详情',exact:true}).click();await page.getByRole('button',{name:'想法库',exact:true}).click();await page.getByRole('button',{name:'新的标题',exact:true}).click();
 await page.getByLabel('分类与更多设置',{exact:true}).click();for(const tag of ['生活','工作','旅行'])await expect(page.getByRole('button',{name:`移除标签：${tag}`})).toBeVisible();
 await expect(page.getByLabel('想法正文',{exact:true})).toHaveValue('独立写下细节');
 await page.getByRole('button',{name:'移除标签：工作'}).click();await page.getByRole('button',{name:'保存修改',exact:true}).click();await page.reload();
 await page.getByRole('button',{name:'想法库',exact:true}).click();await page.getByRole('button',{name:'新的标题',exact:true}).click();await expect(page.getByRole('button',{name:'移除标签：工作'})).toHaveCount(0);
});
test('settings open as categories and keep drafts when folded',async({page},info)=>{
 await page.goto('/auth/update?view=settings');
 await expect(page.locator('.settings-group')).toHaveCount(5);await expect(page.locator('.settings-group[open]')).toHaveCount(0);
 await page.waitForTimeout(500);await page.screenshot({path:`.cache/comfort-20261105/settings-${info.project.name}.png`,fullPage:true});
 await page.getByLabel('AI 与偏好',{exact:true}).click();const profile=page.getByLabel('你擅长什么、愿意投入多少时间和预算？');await profile.fill('每周两小时');
 await page.getByLabel('AI 与偏好',{exact:true}).click();await expect(profile).not.toBeVisible();await page.getByLabel('AI 与偏好',{exact:true}).click();await expect(profile).toHaveValue('每周两小时');
 await page.getByLabel('外观与动画',{exact:true}).click();await page.getByRole('button',{name:'玫瑰主题'}).click();await page.getByLabel('外观与动画',{exact:true}).click();await page.getByLabel('AI 与偏好',{exact:true}).click();await expect(page.locator('.settings-group[open]')).toHaveCount(0);
 await page.waitForTimeout(500);await page.screenshot({path:`.cache/comfort-20261105/settings-rose-${info.project.name}.png`,fullPage:true});
 expect(await page.evaluate(()=>document.documentElement.scrollWidth<=innerWidth)).toBe(true);
});
test('ambient animation avoids repeated page layout and stops while a dialog is open',async({page})=>{
 await page.addInitScript(()=>{
  const stats={layout:0,frames:0};Object.assign(window,{comfortStats:stats});
  const rect=HTMLElement.prototype.getBoundingClientRect;
  HTMLElement.prototype.getBoundingClientRect=function(){if(this.classList.contains('space-bottom'))stats.layout++;return rect.call(this);};
  const frame=window.requestAnimationFrame;window.requestAnimationFrame=cb=>frame.call(window,time=>{stats.frames++;cb(time);});
 });
 await page.goto('/');await expect(page.locator('[data-renderer="webgl"]')).toBeVisible();await page.waitForTimeout(3000);
 const counts=()=>page.evaluate(()=>(window as unknown as {comfortStats:{layout:number;frames:number}}).comfortStats);
 let before=await counts();await page.waitForTimeout(600);let after=await counts();expect(after.layout-before.layout).toBeLessThan(3);
 await page.getByRole('button',{name:'AI 灵感助手',exact:true}).click();await expect(page.getByRole('dialog')).toBeVisible();await page.waitForTimeout(700);
 before=await counts();await page.waitForTimeout(600);after=await counts();expect(after.frames-before.frames).toBeLessThan(5);
 await page.getByRole('button',{name:'关闭详情',exact:true}).click();await expect(page.getByRole('dialog')).toHaveCount(0);
 before=await counts();await page.evaluate(()=>window.dispatchEvent(new Event('ideac:activity')));await page.getByLabel('视角工具',{exact:true}).click();await page.getByRole('button',{name:'放大空间',exact:true}).click();await page.waitForTimeout(300);after=await counts();expect(after.frames).toBeGreaterThan(before.frames);
});

test('an idle star map rests and wakes after repeated background transitions',async({page})=>{
 test.setTimeout(45000);
 await page.addInitScript(()=>{Object.assign(window,{frameCount:0});const request=window.requestAnimationFrame;window.requestAnimationFrame=cb=>request.call(window,t=>{(window as unknown as {frameCount:number}).frameCount++;cb(t);});});
 await page.goto('/');await expect(page.locator('[data-renderer="webgl"]')).toBeVisible();
 const frames=()=>page.evaluate(()=>(window as unknown as {frameCount:number}).frameCount);
 await page.waitForTimeout(22000);let before=await frames();await page.waitForTimeout(700);expect((await frames())-before).toBeLessThan(4);
 await page.getByRole('button',{name:'暂停空间动效',exact:true}).click();await page.getByRole('button',{name:'播放空间动效',exact:true}).click();before=await frames();await page.waitForTimeout(200);expect(await frames()).toBeGreaterThan(before);
 for(let i=0;i<3;i++){
  await page.evaluate(()=>window.dispatchEvent(new CustomEvent('ideac:activity',{detail:false})));await page.waitForTimeout(80);before=await frames();await page.waitForTimeout(150);expect((await frames())-before).toBeLessThan(3);
  await page.evaluate(()=>window.dispatchEvent(new CustomEvent('ideac:activity',{detail:true})));await page.waitForTimeout(200);expect(await frames()).toBeGreaterThan(before);
 }
 await page.getByLabel('快速记录').fill('恢复后的想法');await page.getByRole('button',{name:'收下这个想法'}).click();await expect(page.getByLabel('想法标题')).toHaveValue('恢复后的想法');
});

test('light and dark controls stay usable on phone and iPad',async({page},info)=>{
 await page.goto('/');await page.getByLabel('快速记录').fill('周末去公园');await page.getByRole('button',{name:'收下这个想法'}).click();
 const tags=page.getByRole('dialog').getByLabel('想法标签',{exact:true});
 await tags.fill('生活');await tags.dispatchEvent('keydown',{key:'Enter',code:'Enter',isComposing:true});await expect(tags).toHaveValue('生活');
 await tags.press('Enter');await tags.fill('旅行');await tags.press('Enter');await page.getByRole('button',{name:'保存修改',exact:true}).click();await page.waitForTimeout(500);
 await page.screenshot({path:`.cache/comfort-20261105/editor-${info.project.name}.png`});
 await page.getByRole('button',{name:'关闭详情',exact:true}).click();await page.getByRole('button',{name:'想法库',exact:true}).click();await page.getByLabel('搜索想法').fill('公园');await page.waitForTimeout(500);
 await page.screenshot({path:`.cache/comfort-20261105/search-${info.project.name}.png`});await expect(page.getByRole('button',{name:'周末去公园',exact:true})).toBeVisible();
 await page.goto('/auth/update?view=settings');await page.getByLabel('外观与动画',{exact:true}).click();await page.getByRole('button',{name:'深海主题'}).click();await page.getByLabel('外观与动画',{exact:true}).click();await page.waitForTimeout(500);
 await page.screenshot({path:`.cache/comfort-20261105/settings-dark-${info.project.name}.png`});expect(await page.evaluate(()=>document.documentElement.scrollWidth<=innerWidth)).toBe(true);
});
