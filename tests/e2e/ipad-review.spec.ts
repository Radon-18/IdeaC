import {test,expect,type Page} from '@playwright/test';
async function capture(page:Page,title='周末备忘',tag=''){await page.getByLabel('快速记录').fill(title);await page.getByLabel('想法标签',{exact:true}).fill(tag);await page.getByRole('button',{name:'收下这个想法'}).click();await expect(page.getByRole('dialog',{name:'想法详情'})).toBeVisible();await page.getByRole('button',{name:'关闭详情',exact:true}).click();await expect(page.getByRole('dialog')).toHaveCount(0);if(await page.getByRole('button',{name:'收起灵感提示'}).isVisible())await page.getByRole('button',{name:'收起灵感提示'}).click();}
async function edit(page:Page){await page.getByRole('button',{name:'周末备忘',exact:true}).click();await page.getByRole('button',{name:'查看与编辑'}).click();}
test('notebook deletion and undo preserve later edits and persist only when saved',async({page})=>{
 await page.goto('/');await capture(page);await edit(page);await page.getByRole('button',{name:'新增一页'}).click();await page.getByLabel('页面标题').fill('行程');await page.getByLabel('段落内容').fill('保留的文字');
 await page.getByRole('button',{name:'文字',exact:true}).click();await page.getByLabel('段落内容').nth(1).fill('误加文字');
 await page.getByLabel('插入图片',{exact:true}).setInputFiles({name:'photo.png',mimeType:'image/png',buffer:Buffer.from('iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAQAAAC1HAwCAAAAC0lEQVR42mP8/x8AAwMCAO+j5ioAAAAASUVORK5CYII=','base64')});await expect(page.getByAltText('想法图片')).toBeVisible();
 await page.getByRole('button',{name:'删除这张图片'}).click();await expect(page.getByAltText('想法图片')).toHaveCount(0);await page.getByLabel('段落内容').first().fill('删除后继续修改');await page.getByRole('button',{name:'撤销删除'}).click();await expect(page.getByAltText('想法图片')).toBeVisible();await expect(page.getByLabel('段落内容').first()).toHaveValue('删除后继续修改');
 await page.getByRole('button',{name:'删除这段文字'}).nth(1).click();await expect(page.getByLabel('段落内容')).toHaveCount(1);await page.getByRole('button',{name:'新增一页'}).click();await page.getByLabel('页面标题').fill('多余页面');await page.getByRole('button',{name:'删除当前页'}).click();await expect(page.getByLabel('页面标题')).toHaveValue('行程');
 await page.getByRole('button',{name:'保存修改'}).click();await expect(page.getByRole('button',{name:'已保存',exact:true})).toBeVisible();await page.reload();await edit(page);await expect(page.getByLabel('段落内容')).toHaveCount(1);await expect(page.getByLabel('段落内容')).toHaveValue('删除后继续修改');await expect(page.getByAltText('想法图片')).toBeVisible();
 await page.getByRole('button',{name:'删除当前页'}).click();await expect(page.getByLabel('页面标题')).toHaveCount(0);await page.getByRole('button',{name:'撤销删除'}).click();await expect(page.getByLabel('页面标题')).toHaveValue('行程');
});
test('relationship editor is compact and reason grows and shrinks with its text',async({page})=>{
 await page.goto('/');await capture(page,'周一吃饭','生活');await capture(page,'周五聚餐','生活');
 const edge=page.getByRole('button',{name:/查看关联：/});await expect(edge).toHaveCount(1);
 expect(await edge.evaluate(el=>getComputedStyle(el).backgroundColor)).toBe('rgba(0, 0, 0, 0)');
 await page.getByRole('button',{name:'暂停空间动效'}).click();
 const point=(await edge.boundingBox())!;await page.touchscreen.tap(point.x+point.width/2,point.y+point.height/2+6);
 const dialog=page.getByRole('dialog'),reason=page.getByLabel('修改关联理由');await reason.fill('一起安排');const short=(await reason.boundingBox())!.height;expect(short).toBeLessThan(95);expect((await dialog.boundingBox())!.height).toBeLessThan(540);
 await reason.fill(Array(14).fill('一天一个小计划，慢慢整理').join('\n'));expect((await reason.boundingBox())!.height).toBeGreaterThan(short+60);await reason.fill('短句');expect((await reason.boundingBox())!.height).toBeLessThan(95);await page.getByRole('button',{name:'确认关联',exact:true}).click();await expect(dialog).toHaveCount(0);
});
test('quality and motion controls explain their state immediately',async({page})=>{
 await page.goto('/');await capture(page);const quality=page.getByRole('button',{name:'切换轻盈渲染'});await quality.click();await expect(page.getByRole('status').filter({hasText:/已切换.*(精致|轻盈)/})).toBeVisible();
 await page.getByRole('button',{name:'暂停空间动效'}).click();await expect(page.getByRole('button',{name:'播放空间动效'})).toBeVisible();await expect(page.getByRole('status').filter({hasText:'空间动效已暂停'})).toBeVisible();
 await page.getByRole('button',{name:'播放空间动效'}).click();await expect(page.getByRole('status').filter({hasText:'空间动效已恢复'})).toBeVisible();
});
test('iPad home-screen instructions are reachable and do not pretend to install automatically',async({page})=>{
 await page.goto('/');await page.getByRole('button',{name:'更多功能'}).click();await page.getByRole('button',{name:'安装到主屏幕'}).click();const dialog=page.getByRole('dialog',{name:'安装 IdeaC'});await expect(dialog).toContainText('Safari');await expect(dialog).toContainText('添加到主屏幕');await expect(dialog.getByRole('link',{name:'打开正式网站'})).toHaveAttribute('href','https://demo.example.test/');await expect(dialog).toContainText('同一个邮箱');
});
test('photo processing preserves newer typing and never resurrects a deleted page',async({page})=>{
 await page.goto('/');await capture(page);await edit(page);await page.getByRole('button',{name:'新增一页'}).click();
 await page.evaluate(()=>{const decode=HTMLImageElement.prototype.decode;HTMLImageElement.prototype.decode=async function(){await decode.call(this);await new Promise<void>(resolve=>{(window as unknown as {finishPhoto:()=>void}).finishPhoto=resolve;});};});
 const file={name:'photo.png',mimeType:'image/png',buffer:Buffer.from('iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAQAAAC1HAwCAAAAC0lEQVR42mP8/x8AAwMCAO+j5ioAAAAASUVORK5CYII=','base64')};
 const finish=async()=>{await page.waitForFunction(()=>typeof (window as unknown as {finishPhoto:unknown}).finishPhoto==='function');await page.evaluate(()=>{const w=window as unknown as {finishPhoto?:()=>void};w.finishPhoto?.();delete w.finishPhoto;});};
 await page.getByLabel('插入图片',{exact:true}).setInputFiles(file);await expect(page.getByText('正在压缩图片…')).toBeVisible();await page.getByLabel('段落内容').fill('图片处理期间写下的新文字');await finish();await expect(page.getByAltText('想法图片')).toBeVisible();await expect(page.getByLabel('段落内容')).toHaveValue('图片处理期间写下的新文字');
 await page.getByLabel('插入图片',{exact:true}).setInputFiles(file);await page.getByRole('button',{name:'删除当前页'}).click();await finish();await expect(page.getByRole('alert')).toHaveText('原页面已删除，图片未插入。');await expect(page.getByLabel('页面标题')).toHaveCount(0);
 await page.getByRole('button',{name:'撤销删除'}).click();await expect(page.getByAltText('想法图片')).toHaveCount(1);await expect(page.getByLabel('段落内容')).toHaveValue('图片处理期间写下的新文字');
});
test('reduced motion and an installed iPad entry explain the actual state',async({page})=>{
 await page.emulateMedia({reducedMotion:'reduce'});await page.addInitScript(()=>Object.defineProperty(navigator,'standalone',{value:true}));await page.goto('/');
 await page.getByRole('button',{name:'播放空间动效'}).click();await expect(page.getByRole('status').filter({hasText:'减少动画已开启，已保持静止'})).toBeVisible();
 await page.getByRole('button',{name:'更多功能'}).click();await page.getByRole('button',{name:'安装到主屏幕'}).click();await expect(page.getByRole('dialog')).toContainText('你已经从主屏幕打开 IdeaC');await expect(page.getByRole('link',{name:'打开正式网站'})).toHaveCount(0);
});
