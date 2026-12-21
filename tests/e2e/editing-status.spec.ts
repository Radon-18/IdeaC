import {test,expect,type Page} from '@playwright/test';
test.beforeEach(async({page})=>{await page.route('https://demo.supabase.invalid/**',r=>r.fulfill({status:400,json:{error:'fixture only'}}));});
async function create(page:Page,title='本轮测试想法'){await page.goto('/');await page.getByLabel('快速记录').fill(title);await page.getByRole('button',{name:'收下这个想法',exact:true}).click();await expect(page.getByLabel('想法正文',{exact:true})).toBeVisible();}
async function classic(page:Page){await page.getByRole('button',{name:'更多功能',exact:true}).click();await page.getByRole('button',{name:'切换到星图',exact:true}).click();await expect(page.locator('.space-viewport')).toBeVisible();}
test('minimal capture supports multiple tags, collapses them, and the editor keeps tags accessible',async({page})=>{
 await page.goto('/');await page.getByRole('button',{name:'添加标签（选填）',exact:true}).click();await page.getByLabel('想法标签',{exact:true}).fill('生活');await page.getByLabel('想法标签',{exact:true}).press('Enter');await page.getByLabel('想法标签',{exact:true}).fill('工作');await page.getByLabel('想法标签',{exact:true}).press('Enter');
 await page.getByLabel('快速记录').fill('带两个标签的想法');await expect(page.getByRole('button',{name:'2 个标签',exact:true})).toBeVisible();await expect(page.locator('.tag-suggestions')).toHaveCount(0);
 await page.getByRole('button',{name:'收下这个想法',exact:true}).click();const dialog=page.getByRole('dialog',{name:'想法详情',exact:true});await expect(dialog.getByLabel('移除标签：生活',{exact:true})).toBeVisible();await expect(dialog.getByLabel('移除标签：工作',{exact:true})).toBeVisible();
 await dialog.getByLabel('想法标签',{exact:true}).fill('健康');await dialog.getByLabel('想法标签',{exact:true}).press('Enter');await dialog.getByLabel('关闭详情',{exact:true}).click();await page.reload();await page.getByRole('button',{name:'带两个标签的想法',exact:true}).click();await expect(dialog.getByLabel('移除标签：健康',{exact:true})).toBeVisible();
});
test('body typing and IME keep the same input and position across autosave',async({page})=>{
 await create(page);const body=page.getByLabel('想法正文',{exact:true}),dialog=page.getByRole('dialog',{name:'想法详情',exact:true});await body.focus();await page.waitForTimeout(350);
 await body.evaluate(el=>{(window as any).editingBody=el;});const top=(await body.boundingBox())!.y;
 await body.dispatchEvent('compositionstart');await body.fill('中文输入期间屏幕应该稳定');await page.waitForTimeout(1400);await expect(body).toBeFocused();expect(Math.abs((await body.boundingBox())!.y-top)).toBeLessThan(2);
 await body.dispatchEvent('compositionend');await expect(page.getByLabel('想法保存状态')).toContainText('已自动保存');expect(await body.evaluate(el=>el===(window as any).editingBody)).toBe(true);expect(Math.abs((await body.boundingBox())!.y-top)).toBeLessThan(2);
 await expect(page.getByLabel('自动保存提示')).toHaveCount(0);await body.press('End');await body.pressSequentially('，继续写最后一句');await expect(body).toBeFocused();await dialog.getByLabel('关闭详情',{exact:true}).click();await expect(page.getByLabel('自动保存提示')).toContainText('已自动保存');
 await page.reload();await page.getByRole('button',{name:'本轮测试想法',exact:true}).click();await expect(body).toHaveValue('中文输入期间屏幕应该稳定，继续写最后一句');
});
test('status colours persist in minimal and classic while detailed project data survives',async({page},info)=>{
 await create(page,'保留跟进记录');const dialog=page.getByRole('dialog',{name:'想法详情',exact:true});await expect(dialog.locator('.project-progress')).not.toHaveAttribute('open');
 await dialog.getByLabel('展开项目跟进',{exact:true}).click();await dialog.getByLabel('项目目标',{exact:true}).fill('先完成一个小样');await dialog.getByRole('button',{name:'添加待办',exact:true}).click();await dialog.getByLabel('待办内容',{exact:true}).fill('画草稿');
 await dialog.getByRole('button',{name:'普通',exact:true}).click();await expect(dialog.getByRole('button',{name:'普通',exact:true})).toHaveAttribute('aria-pressed','true');await dialog.getByLabel('关闭详情',{exact:true}).click();await expect(page.locator('.minimal-idea-row .marker-badge')).toHaveText('普通');
 await page.getByRole('button',{name:'项目进度',exact:true}).click();await expect(page.locator('.minimal-project')).toHaveCount(0);await page.getByRole('button',{name:'想法库',exact:true}).click();await page.getByRole('button',{name:'保留跟进记录',exact:true}).click();await expect(dialog.locator('.project-progress')).not.toHaveAttribute('open');await dialog.getByLabel('展开项目跟进',{exact:true}).click();await expect(dialog.getByLabel('项目目标',{exact:true})).toHaveValue('先完成一个小样');await expect(dialog.getByLabel('待办内容',{exact:true})).toHaveValue('画草稿');
 await dialog.getByRole('button',{name:'已搁置',exact:true}).click();await dialog.getByLabel('关闭详情',{exact:true}).click();await classic(page);await expect(page.locator('.space-node-label')).toHaveAttribute('data-marker','paused');await expect(page.locator('.node-marker')).toHaveText('已搁置');await page.screenshot({path:`.cache/editing-status/map-${info.project.name}.png`});await page.reload();await expect(page.locator('.space-node-label')).toHaveAttribute('data-marker','paused');
});
test('classic capture collapses suggestions when finished without losing its text or tags',async({page})=>{
 await page.goto('/');await classic(page);await page.getByRole('button',{name:'添加标签（选填）',exact:true}).click();await page.getByLabel('想法标签',{exact:true}).fill('创作');await page.getByLabel('想法标签',{exact:true}).press('Enter');await page.getByLabel('快速记录').fill('仍然保留的草稿');await page.getByLabel('搜索想法',{exact:true}).focus();await expect(page.getByRole('button',{name:'1 个标签',exact:true})).toBeVisible();await expect(page.getByLabel('快速记录')).toHaveValue('仍然保留的草稿');await expect(page.locator('.tag-suggestions')).toHaveCount(0);await page.reload();await expect(page.getByRole('button',{name:'1 个标签',exact:true})).toBeVisible();
});
test('floating AI and map controls can move without opening and survive reload',async({page})=>{
 await page.goto('/');await classic(page);
 for(const label of ['AI 灵感助手','视角工具']){
  const control=page.getByLabel(label,{exact:true});const box=(await control.boundingBox())!;await page.mouse.move(box.x+box.width/2,box.y+box.height/2);await page.mouse.down();await page.mouse.move(box.x+box.width/2+(label==='视角工具'?-110:100),box.y+box.height/2+70,{steps:10});await page.mouse.up();await expect(page.getByRole('dialog')).toHaveCount(0);await expect(page.locator('.space-side-tools')).not.toHaveAttribute('open');
 }
 const positions=await page.evaluate(()=>['assistant','map-tools'].map(key=>localStorage.getItem(`ideac:control-position:${key}`)));expect(positions.every(Boolean)).toBe(true);const before=(await page.getByLabel('视角工具',{exact:true}).boundingBox())!;await page.reload();await expect.poll(async()=>Math.abs((await page.getByLabel('视角工具',{exact:true}).boundingBox())!.x-before.x)).toBeLessThan(3);
 await page.getByLabel('视角工具',{exact:true}).click();await expect(page.getByRole('button',{name:'放大空间',exact:true})).toBeVisible();await page.setViewportSize({width:320,height:640});const box=(await page.getByLabel('视角工具',{exact:true}).boundingBox())!;expect(box.x).toBeGreaterThanOrEqual(0);expect(box.x+box.width).toBeLessThanOrEqual(320);
});
test('library keeps remaining filters on one row and avoids a square touch highlight',async({page},info)=>{
 await create(page,'看看新的列表');await page.getByLabel('关闭详情',{exact:true}).click();await page.getByLabel('筛选与整理想法',{exact:true}).click();const filters=page.locator('.filter-row');await expect(filters.getByRole('button',{name:'项目跟进',exact:true})).toHaveCount(0);await expect(filters.getByRole('button',{name:'已抛弃',exact:true})).toHaveCount(0);
 const ys=await filters.getByRole('button').evaluateAll(els=>els.map(e=>e.getBoundingClientRect().y));expect(Math.max(...ys)-Math.min(...ys)).toBeLessThan(2);await expect(page.getByRole('button',{name:'历史归档',exact:true})).toBeVisible();await expect(page.locator('.idea-title-row .marker-badge')).toHaveText('未开始');
 await page.locator('.idea-title-row>button').focus();expect(await page.locator('.idea-title-row').evaluate(el=>getComputedStyle(el).backgroundColor)).toBe('rgba(0, 0, 0, 0)');await page.screenshot({path:`.cache/editing-status/library-${info.project.name}.png`});
});

