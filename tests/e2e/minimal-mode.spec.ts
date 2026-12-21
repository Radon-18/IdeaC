import {test,expect} from '@playwright/test';
test.beforeEach(async({page})=>{await page.route('https://demo.supabase.invalid/**',r=>r.fulfill({status:400,json:{error:'fixture only'}}));});
test('starts with ideas and progress, creates an idea, and tracks tasks without a star map',async({page},info)=>{
 const chunks:string[]=[];page.on('request',r=>chunks.push(r.url()));await page.goto('/');
 await expect(page.getByRole('heading',{name:'我的想法',exact:true})).toBeVisible();await expect(page.locator('.space-viewport')).toHaveCount(0);expect(chunks.some(url=>/\/Home-[^/]+\.js/.test(url))).toBe(false);
 await page.getByLabel('快速记录').fill('手绘海报项目');await page.getByRole('button',{name:'收下这个想法',exact:true}).click();
 await page.getByLabel('展开项目跟进',{exact:true}).click();await page.getByLabel('项目目标',{exact:true}).fill('做一张可以发给朋友的贺卡');await page.getByRole('button',{name:'添加待办',exact:true}).click();await page.getByLabel('待办内容',{exact:true}).fill('画出第一张贺卡');
 await page.getByRole('button',{name:'关闭详情',exact:true}).click();await page.getByRole('button',{name:'项目进度',exact:true}).click();await expect(page.getByRole('heading',{name:'项目进度',exact:true})).toBeVisible();
 await page.getByRole('checkbox',{name:'画出第一张贺卡',exact:true}).check();await expect(page.locator('.minimal-project>header>small').filter({hasText:'1 / 1 项已完成'})).toBeVisible();await expect(page.getByText('进度已保存',{exact:true})).toBeVisible();
 await page.screenshot({path:`.cache/minimal-search/progress-${info.project.name}.png`});await page.reload();await page.getByRole('button',{name:'项目进度',exact:true}).click();await expect(page.getByRole('checkbox',{name:'画出第一张贺卡',exact:true})).toBeChecked();
 await page.getByRole('button',{name:'想法库',exact:true}).click();await expect(page.getByRole('button',{name:'手绘海报项目',exact:true})).toBeVisible();await page.screenshot({path:`.cache/minimal-search/ideas-${info.project.name}.png`});
 await page.getByRole('button',{name:'AI 助手',exact:true}).click();await expect(page.getByRole('dialog',{name:'想法助手'})).toBeVisible();
});
test('mode is remembered and the classic map is mounted only on request',async({page})=>{
 await page.goto('/');await page.getByLabel('快速记录').fill('不丢掉这句草稿');await page.getByRole('button',{name:'更多功能',exact:true}).click();await page.getByRole('button',{name:'切换到星图',exact:true}).click();await expect(page.locator('.space-viewport')).toBeVisible();await expect(page.getByLabel('快速记录')).toHaveValue('不丢掉这句草稿');
 await page.reload();await expect(page.locator('.space-viewport')).toBeVisible();await page.getByRole('button',{name:'更多功能',exact:true}).click();await page.getByRole('button',{name:'切换到极简',exact:true}).click();await expect(page.locator('.space-viewport')).toHaveCount(0);await expect(page.getByLabel('快速记录')).toHaveValue('不丢掉这句草稿');
 await page.reload();await expect(page.getByRole('heading',{name:'我的想法',exact:true})).toBeVisible();await expect(page.locator('.space-viewport')).toHaveCount(0);
});
test('detail entry rows are compact with full touch targets',async({page},info)=>{
 await page.goto('/');await page.getByLabel('快速记录').fill('整理界面');await page.getByRole('button',{name:'收下这个想法',exact:true}).click();
 for(const label of ['展开项目跟进','星图外观','分类与更多设置']){const row=page.getByLabel(label,{exact:true});await expect.poll(()=>row.evaluate(el=>(el as HTMLElement).offsetHeight)).toBeGreaterThanOrEqual(44);await expect.poll(()=>row.evaluate(el=>(el as HTMLElement).offsetHeight)).toBeLessThanOrEqual(58);}
 const products=page.getByRole('region',{name:'AI 创意研究'});await expect(products).toBeVisible();await expect.poll(()=>products.evaluate(el=>(el as HTMLElement).offsetHeight)).toBeLessThanOrEqual(58);await page.getByLabel('展开项目跟进',{exact:true}).scrollIntoViewIfNeeded();await page.screenshot({path:`.cache/minimal-search/compact-${info.project.name}.png`});
});

test('minimal navigation fits a small screen and follows the selected theme',async({page},info)=>{
 await page.setViewportSize({width:360,height:740});await page.goto('/');
 const checkWidth=async()=>{expect(await page.evaluate(()=>document.documentElement.scrollWidth)).toBeLessThanOrEqual(360);expect((await page.getByRole('button',{name:'更多功能',exact:true}).boundingBox())!.x).toBeGreaterThan(280);};
 await checkWidth();await page.getByRole('button',{name:'更多功能',exact:true}).click();await page.getByRole('button',{name:'设置',exact:true}).click();await page.getByLabel('外观与动画',{exact:true}).click();
 await expect(page.getByRole('button',{name:'极简',exact:true})).toHaveAttribute('aria-pressed','true');await page.getByRole('button',{name:'深海主题',exact:true}).click();await page.getByRole('button',{name:'想法库',exact:true}).click();
 await expect(page.locator('html')).toHaveAttribute('data-theme','midnight');await expect(page.locator('.space-viewport')).toHaveCount(0);await checkWidth();await page.screenshot({path:`.cache/minimal-search/minimal-dark-${info.project.name}.png`});
});

