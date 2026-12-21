import {resolve} from 'node:path';
import {pathToFileURL} from 'node:url';
import {test,expect,type Page} from '@playwright/test';
import {readFile} from 'node:fs/promises';
async function ideas(page:Page){return page.evaluate(async()=>{const request=indexedDB.open('idealab-v1-local');const db=await new Promise<IDBDatabase>(r=>request.onsuccess=()=>r(request.result));try{return await new Promise<any[]>((r,j)=>{const q=db.transaction('records').objectStore('records').getAll();q.onsuccess=()=>r(q.result.filter(v=>v.kind==='idea'));q.onerror=()=>j(q.error);});}finally{db.close();}});}
test.beforeEach(async({page})=>{
 await page.route('https://demo.supabase.invalid/**',r=>r.fulfill({status:400,json:{error:'fixture only'}}));
 await page.goto('/');await page.getByLabel('快速记录').fill('分享我的小花园');await page.getByRole('button',{name:'收下这个想法'}).click();await expect(page.getByLabel('想法正文',{exact:true})).toHaveValue('');
});
test('typing is saved locally, including tags, and closing flushes the final edit offline',async({page,context})=>{
 await context.setOffline(true);const body=page.getByLabel('想法正文',{exact:true});await body.fill('周末在阳台种花');
 await expect(page.getByLabel('想法保存状态')).toContainText('已自动保存');
 await expect(page.getByLabel('自动保存提示')).toHaveCount(0);
 expect((await ideas(page))[0].payload.body).toBe('周末在阳台种花');
 await page.getByLabel('分类与更多设置',{exact:true}).click();await page.getByRole('dialog',{name:'想法详情'}).getByLabel('想法标签',{exact:true}).fill('生活，花园');
 await expect.poll(async()=>(await ideas(page))[0].payload.tags).toEqual(['生活','花园']);
 await body.fill('关闭前的最后一句');await page.getByRole('button',{name:'关闭详情',exact:true}).click();await expect(page.getByRole('dialog')).toHaveCount(0);
 await expect(page.getByLabel('自动保存提示')).toContainText('已自动保存');
 expect(await page.getByLabel('自动保存提示').evaluate(el=>el.matches(':popover-open'))).toBe(true);
 await page.getByLabel('自动保存提示').screenshot({path:'.cache/simple-share/save-toast.png'});
 expect((await ideas(page))[0].payload.body).toBe('关闭前的最后一句');
 await context.setOffline(false);await page.reload();await page.getByRole('button',{name:'想法库',exact:true}).click();await page.getByRole('button',{name:'分享我的小花园',exact:true}).click();await expect(body).toHaveValue('关闭前的最后一句');
});
test('IME composition waits and a missing title does not pretend a save succeeded',async({page})=>{
 const title=page.getByLabel('想法标题',{exact:true}),body=page.getByLabel('想法正文',{exact:true});
 await body.dispatchEvent('compositionstart');await body.fill('正在组织一句中文');await page.waitForTimeout(1550);expect((await ideas(page))[0].payload.body).toBe('');
 await body.dispatchEvent('compositionend');await expect.poll(async()=>(await ideas(page))[0].payload.body).toBe('正在组织一句中文');
 await title.fill('');await page.getByRole('button',{name:'关闭详情',exact:true}).click();await expect(page.getByRole('dialog',{name:'想法详情'})).toBeVisible();await expect(page.getByLabel('想法保存状态')).toContainText('请补充想法标题');
 await title.fill('完成的小花园');await expect.poll(async()=>(await ideas(page))[0].payload.title).toBe('完成的小花园');
});
test('sharing flushes edits and exports a portable image file plus a valid zip package',async({page},info)=>{
 await page.getByLabel('想法正文',{exact:true}).fill('给朋友看的图文');
 await page.getByLabel('正文插入图片').setInputFiles({name:'photo.png',mimeType:'image/png',buffer:Buffer.from('iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAQAAAC1HAwCAAAAC0lEQVR42mP8/x8AAwMCAO+j5ioAAAAASUVORK5CYII=','base64')});
 await page.getByLabel('图片说明',{exact:true}).fill('阳台的花');
 await page.getByRole('button',{name:'打包分享这个想法',exact:true}).click();const dialog=page.getByRole('dialog',{name:'打包分享',exact:true});await expect(dialog).toBeVisible();
 await dialog.getByRole('radio',{name:/阅读文件/}).check();let wait=page.waitForEvent('download');await dialog.getByRole('button',{name:'保存文件',exact:true}).click();let download=await wait;
 const htmlPath=`.cache/simple-share/reading-${info.project.name}.html`;await download.saveAs(htmlPath);const content=await readFile(htmlPath,'utf8');expect(content).toContain('给朋友看的图文');expect(content).toContain('阳台的花');expect(content).toContain('data:image/');
 expect(content).not.toContain((await ideas(page))[0].id);
 const reader=await page.context().newPage();await reader.goto(pathToFileURL(resolve(htmlPath)).href);await expect(reader.getByRole('heading',{name:'分享我的小花园',exact:true})).toBeVisible();expect(await reader.locator('img').evaluate((img:HTMLImageElement)=>img.complete&&img.naturalWidth>0)).toBe(true);await reader.close();
 await dialog.getByRole('radio',{name:/资料包/}).check();wait=page.waitForEvent('download');await dialog.getByRole('button',{name:'保存文件',exact:true}).click();download=await wait;await download.saveAs(`.cache/simple-share/package-${info.project.name}.zip`);
 await dialog.screenshot({path:`.cache/simple-share/export-${info.project.name}.png`});
 await expect(dialog.getByLabel('导出文件名称')).toHaveValue('分享我的小花园');
 await dialog.getByRole('radio',{name:/Word 文档/}).check();
 await dialog.getByLabel('导出文件名称').fill('我的阳台计划');wait=page.waitForEvent('download');await dialog.getByRole('button',{name:'保存文件',exact:true}).click();download=await wait;
 expect(download.suggestedFilename()).toBe('我的阳台计划.docx');const wordPath=`.cache/simple-share/reading-${info.project.name}.docx`;await download.saveAs(wordPath);const word=await readFile(wordPath);expect(word.readUInt32LE()).toBe(0x04034b50);expect(word.toString('utf8')).toContain('word/document.xml');expect(word.toString('utf8')).toContain('阳台的花');
 await dialog.screenshot({path:`.cache/simple-share/word-${info.project.name}.png`});
 await dialog.getByRole('button',{name:'关闭详情',exact:true}).click();await page.getByRole('dialog',{name:'想法详情'}).getByRole('button',{name:'关闭详情',exact:true}).click();
 await page.getByRole('button',{name:'想法库',exact:true}).click();await page.getByRole('button',{name:'筛选与整理想法',exact:true}).click();await page.getByRole('button',{name:'打包分享',exact:true}).click();await expect(page.getByRole('button',{name:'保存文件',exact:true})).toBeDisabled();
 await page.getByRole('checkbox',{name:'分享我的小花园',exact:true}).check();await expect(page.getByRole('button',{name:'保存文件',exact:true})).toBeEnabled();
});
