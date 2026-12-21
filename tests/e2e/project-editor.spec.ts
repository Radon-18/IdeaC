import {test,expect} from '@playwright/test';
test.beforeEach(async({page})=>{
 await page.route('https://demo.supabase.invalid/**',r=>r.fulfill({status:400,json:{error:'fixture only'}}));
 await page.goto('/');await page.getByLabel('快速记录').fill('我的新项目');await page.getByRole('button',{name:'收下这个想法'}).click();
});
test('notes use a compact title and a collapsed formatting tool',async({page},info)=>{
 await page.getByRole('button',{name:'新增一页',exact:true}).click();
 await expect(page.getByLabel('段落格式')).not.toBeVisible();
 expect((await page.getByLabel('页面标题').boundingBox())!.height).toBeLessThanOrEqual(44);
 await page.getByLabel('文字格式工具').click();await expect(page.getByLabel('段落格式')).toBeVisible();await page.getByLabel('文字大小').selectOption('18');
 await page.getByLabel('文字格式工具').click();await page.getByLabel('段落内容').fill('轻松补充细节');
 await page.getByRole('region',{name:'想法细节',exact:true}).screenshot({path:`.cache/project-editor/notes-${info.project.name}.png`});
});
test('project follow-up saves checked tasks and improvements without opening AI',async({page},info)=>{
 await page.getByRole('dialog',{name:'想法详情'}).getByRole('button',{name:'项目跟进',exact:true}).click();
 await page.getByLabel('项目目标',{exact:true}).fill('做出可演示的版本');await page.getByLabel('下一步行动',{exact:true}).fill('先画首页');
 await page.getByRole('button',{name:'添加待办',exact:true}).click();await page.getByLabel('待办内容',{exact:true}).fill('完成首页草图');
 await page.getByRole('checkbox',{name:'完成首页草图',exact:true}).check();await page.getByLabel('改进点',{exact:true}).fill('减少入口');
 await page.getByLabel('进展记录',{exact:true}).fill('今天完成了首页草图');
 await page.getByLabel('项目跟进内容').screenshot({path:`.cache/project-editor/project-${info.project.name}.png`});
 await page.getByRole('button',{name:'关闭详情',exact:true}).click();await expect(page.getByLabel('自动保存提示')).toBeVisible();
 await page.getByRole('button',{name:'想法库',exact:true}).click();await page.getByRole('button',{name:'我的新项目',exact:true}).click();await page.getByRole('dialog',{name:'想法详情'}).getByRole('button',{name:'项目跟进',exact:true}).click();
 await expect(page.getByLabel('项目目标',{exact:true})).toHaveValue('做出可演示的版本');await expect(page.getByRole('checkbox',{name:'完成首页草图',exact:true})).toBeChecked();await expect(page.getByLabel('改进点',{exact:true})).toHaveValue('减少入口');
 await expect(page.getByRole('dialog',{name:'想法助手'})).toHaveCount(0);
});
test('an interrupted composition is recovered in a new tab without relying on page-exit events',async({page,context})=>{
 const body=page.getByLabel('想法正文',{exact:true});await body.dispatchEvent('compositionstart');await body.fill('尚未完成输入也要保留');
 await page.evaluate(()=>sessionStorage.clear());
 const next=await context.newPage();await next.route('https://demo.supabase.invalid/**',r=>r.fulfill({status:400,json:{error:'fixture only'}}));await next.goto('/');
 await next.getByRole('button',{name:'想法库',exact:true}).click();await next.getByRole('button',{name:'我的新项目',exact:true}).click();
 await expect(next.getByLabel('想法正文',{exact:true})).toHaveValue('尚未完成输入也要保留');await next.close();
});
test('a quick capture draft survives a new tab before it is submitted',async({page,context})=>{
 await page.getByRole('button',{name:'关闭详情',exact:true}).click();await expect(page.getByRole('dialog')).toHaveCount(0);await page.getByLabel('快速记录').fill('还没来得及提交');
 await expect.poll(()=>page.evaluate(()=>localStorage.getItem('ideac:capture:idealab-v1-local:recovery'))).toBe('还没来得及提交');await page.evaluate(()=>sessionStorage.clear());
 const next=await context.newPage();await next.route('https://demo.supabase.invalid/**',r=>r.fulfill({status:400,json:{error:'fixture only'}}));await next.goto('/');await expect(next.getByLabel('快速记录')).toHaveValue('还没来得及提交');await next.close();
});
test('the compact editor stays readable in rose and midnight themes',async({page},info)=>{
 for(const [name,id] of [['玫瑰','rose'],['深海','midnight']]){
  await page.getByRole('dialog',{name:'想法详情'}).getByRole('button',{name:'关闭详情',exact:true}).click();await page.getByRole('button',{name:'更多功能',exact:true}).click();await page.getByRole('button',{name:'设置',exact:true}).click();await page.getByLabel('外观与动画',{exact:true}).click();await page.getByRole('button',{name:`${name}主题`,exact:true}).click();
  await expect(page.locator('html')).toHaveAttribute('data-theme',id);await page.getByRole('button',{name:'想法库',exact:true}).click();await page.getByRole('button',{name:'我的新项目',exact:true}).click();
  if(id==='rose')await page.getByRole('button',{name:'新增一页',exact:true}).click();await page.getByLabel('段落内容').fill('把想法慢慢补充完整');
  await expect(page.getByLabel('段落格式')).not.toBeVisible();expect(await page.getByLabel('段落内容').evaluate(el=>getComputedStyle(el).color)).toBe(await page.getByLabel('想法标题',{exact:true}).evaluate(el=>getComputedStyle(el).color));
  await page.getByRole('region',{name:'想法细节',exact:true}).screenshot({path:`.cache/project-editor/notes-${id}-${info.project.name}.png`});
 }
});
