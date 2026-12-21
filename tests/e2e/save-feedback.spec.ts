import {test,expect} from '@playwright/test';
const file={name:'photo.png',mimeType:'image/png',buffer:Buffer.from('iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAQAAAC1HAwCAAAAC0lEQVR42mP8/x8AAwMCAO+j5ioAAAAASUVORK5CYII=','base64')};
test.beforeEach(async({page})=>{
 await page.route('https://demo.supabase.invalid/**',r=>r.fulfill({status:400,json:{error:'fixture only'}}));
 await page.goto('/');await page.getByLabel('快速记录').fill('周末的照片');await page.getByRole('button',{name:'收下这个想法'}).click();
 await expect(page.getByRole('dialog',{name:'想法详情'})).toBeVisible();
});
test('the compact unsaved status saves the draft and reopening keeps it',async({page})=>{
 await expect(page.getByRole('button',{name:'立即保存',exact:true})).toHaveCount(0);
 await page.getByLabel('想法正文',{exact:true}).fill('在这里补充文字');
 const status=page.getByLabel('想法保存状态');await expect(status).toContainText('自动保存');
 await status.getByRole('button',{name:'立即保存',exact:true}).click();
 await expect(status).toContainText('已自动保存');await expect(status.getByRole('button')).toHaveCount(0);
 await page.getByRole('button',{name:'关闭详情',exact:true}).click();await page.getByRole('button',{name:'想法库',exact:true}).click();
 await page.getByRole('button',{name:'周末的照片',exact:true}).click();
 await expect(page.getByLabel('想法正文',{exact:true})).toHaveValue('在这里补充文字');await expect(page.getByRole('button',{name:'立即保存',exact:true})).toHaveCount(0);
});
test('photo captions start small, grow and shrink without a heavy focus frame',async({page},info)=>{
 await page.getByLabel('正文插入图片').setInputFiles(file);const caption=page.getByLabel('图片说明',{exact:true});
 await expect(caption).toBeVisible();const initial=(await caption.boundingBox())!.height;expect(initial).toBeLessThan(60);
 await caption.fill('一段很长的图片说明。'.repeat(40));await expect.poll(async()=>(await caption.boundingBox())!.height).toBeGreaterThan(initial+40);
 await caption.fill('');await expect.poll(async()=>(await caption.boundingBox())!.height).toBeLessThan(60);
 await caption.focus();expect(await caption.evaluate(el=>getComputedStyle(el).outlineWidth)).toBe('0px');
 await caption.scrollIntoViewIfNeeded();await page.getByRole('region',{name:'正文图片'}).screenshot({path:`.cache/save-reminder-20261123/caption-${info.project.name}.png`});
 await page.getByRole('button',{name:'新增一页',exact:true}).click();await page.getByLabel('插入图片',{exact:true}).setInputFiles(file);
 const pageCaption=page.getByRole('region',{name:'想法细节',exact:true}).getByLabel('图片说明');
 await expect(pageCaption).toBeVisible();expect((await pageCaption.boundingBox())!.height).toBeLessThan(60);
 await pageCaption.fill('分页的说明');await page.getByRole('button',{name:'立即保存',exact:true}).click();await expect(page.getByLabel('想法保存状态')).toContainText('已自动保存');
});
