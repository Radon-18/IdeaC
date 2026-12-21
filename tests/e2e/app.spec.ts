import { test, expect } from '@playwright/test';
test.beforeEach(async({page})=>{
 await page.route('https://**/*',route=>route.abort());
 await page.goto('/');
 await page.getByRole('button',{name:'更多功能',exact:true}).click();
 await page.getByRole('button',{name:'切换到星图',exact:true}).click();
 await expect(page.getByRole('heading',{name:'灵感星图'})).toBeVisible();
});
test('record survives reload, edits, recycle bin and JSON export on touch layouts',async({page})=>{
 const errors:string[]=[];page.on('pageerror',e=>errors.push(e.message));
 await page.getByPlaceholder('此刻，你想到了什么？').fill('为社区做一个共享工具柜');
 await page.getByRole('button',{name:'收下这个想法'}).click();await expect(page.getByRole('dialog',{name:'想法详情'})).toBeVisible();await page.getByRole('button',{name:'关闭详情',exact:true}).click();await expect(page.getByRole('dialog')).toHaveCount(0);
 await expect(page.getByRole('button',{name:'为社区做一个共享工具柜',exact:true})).toBeVisible();await page.reload();
 await page.getByRole('button',{name:'为社区做一个共享工具柜',exact:true}).click();
 await page.getByRole('button',{name:'查看与编辑'}).click();
 await page.getByLabel('想法正文').fill('邻居可以借电钻，也可以共享维修经验');await page.getByRole('button',{name:'保存修改'}).click();
 await expect(page.getByLabel('想法正文')).toHaveValue('邻居可以借电钻，也可以共享维修经验');
 await page.getByRole('button',{name:'移入回收站',exact:true}).click();await page.getByRole('button',{name:'确认移入回收站'}).click();
 await page.getByRole('button',{name:'想法库',exact:true}).first().click();await page.getByRole('button',{name:'回收站',exact:true}).click();
 await page.getByRole('button',{name:'为社区做一个共享工具柜 未开始',exact:true}).click();await page.getByRole('button',{name:'恢复想法'}).click();
 await page.getByRole('button',{name:'关闭详情'}).click();await page.getByRole('button',{name:'更多功能'}).click();await page.getByRole('button',{name:'设置',exact:true}).click();
 await page.getByLabel('数据与备份',{exact:true}).click();const downloadPromise=page.waitForEvent('download');await page.getByRole('button',{name:'导出 JSON 备份'}).click();const download=await downloadPromise;expect(download.suggestedFilename()).toMatch(/^ideac-.*\.json$/);
 expect(await page.evaluate(()=>document.documentElement.scrollWidth<=window.innerWidth)).toBe(true);expect(errors).toEqual([]);
});
test('offline saves work and unconfigured AI shows honest status',async({page,context})=>{
 await context.setOffline(true);
 await page.getByPlaceholder('此刻，你想到了什么？').fill('离线的灵感');await page.getByRole('button',{name:'收下这个想法'}).click();await expect(page.getByRole('dialog',{name:'想法详情'})).toBeVisible();await page.getByRole('button',{name:'关闭详情',exact:true}).click();await expect(page.getByRole('dialog')).toHaveCount(0);
 await expect(page.getByRole('button',{name:'离线的灵感',exact:true})).toBeVisible();await context.setOffline(false);await page.getByRole('button',{name:'离线的灵感',exact:true}).click();
 await page.getByRole('button',{name:'AI 分析',exact:true}).first().click();await expect(page.getByText('AI 服务尚未连接')).toBeVisible();await page.getByRole('button',{name:'关闭详情'}).click();await expect(page.getByRole('dialog')).toHaveCount(0);
 await page.getByRole('button',{name:'星图',exact:true}).first().click();await expect(page.getByText('离线的灵感').first()).toBeVisible();
});
