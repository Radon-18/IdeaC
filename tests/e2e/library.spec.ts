import {test,expect} from '@playwright/test';
import AxeBuilder from '@axe-core/playwright';

test('library captures directly, preserves drafts and shows readable real ideas with filters',async({page,context})=>{
 await page.goto('/');await page.getByRole('button',{name:'想法库',exact:true}).click();
 await expect(page.getByRole('heading',{name:'还没有想法',exact:true})).toBeVisible();
 await expect(page.getByRole('button',{name:'回到快速记录',exact:true})).toHaveCount(0);
 await page.getByRole('button',{name:'记下想法',exact:true}).click();await page.getByLabel('快速记录').fill('给社区制作共享工具清单\n先整理电钻、扳手与借用规则。');
 await page.getByRole('button',{name:'关闭详情'}).click();await page.getByRole('button',{name:'星图',exact:true}).click();await page.getByRole('button',{name:'想法库',exact:true}).click();
 await page.getByRole('button',{name:'记下想法',exact:true}).click();await expect(page.getByLabel('快速记录')).toHaveValue('给社区制作共享工具清单\n先整理电钻、扳手与借用规则。');
 await context.setOffline(true);await page.getByRole('button',{name:'保存想法',exact:true}).click();
 const row=page.getByRole('article').filter({has:page.getByRole('button',{name:'给社区制作共享工具清单',exact:true})});await expect(row).toHaveText('给社区制作共享工具清单');
 await expect(page.getByRole('heading',{name:/我的想法库/})).toBeVisible();await expect(page.getByRole('dialog',{name:'记下想法'})).toHaveCount(0);
 await context.setOffline(false);await page.reload();await page.getByRole('button',{name:'想法库',exact:true}).click();await expect(row).toBeVisible();
 await page.getByLabel('搜索想法',{exact:true}).fill('不存在的内容');await expect(page.getByRole('heading',{name:'没有匹配的想法'})).toBeVisible();await page.getByRole('button',{name:'清除筛选'}).click();await expect(row).toBeVisible();
 await row.getByRole('button',{name:'给社区制作共享工具清单',exact:true}).click();await expect(page.getByLabel('想法正文')).toHaveValue('给社区制作共享工具清单\n先整理电钻、扳手与借用规则。');await page.getByRole('button',{name:'关闭详情'}).click();await expect(page.getByRole('dialog')).toHaveCount(0);
 await page.getByRole('button',{name:'已抛弃',exact:true}).click();await expect(page.getByRole('heading',{name:'没有匹配的想法'})).toBeVisible();await page.getByRole('button',{name:'清除筛选'}).click();await expect(row).toBeVisible();
 expect(await page.evaluate(()=>document.documentElement.scrollWidth<=innerWidth)).toBe(true);
 const audit=await new AxeBuilder({page}).withTags(['wcag2a','wcag2aa','wcag21aa']).analyze();expect(audit.violations.map(v=>({id:v.id,nodes:v.nodes.map(n=>n.failureSummary)}))).toEqual([]);
});

test('configured but signed-out cloud asks for the existing account and disables sync retries',async({page})=>{
 await page.goto('/');const sync=page.getByRole('button',{name:'同步状态：未登录 · 本机已保存'});await expect(sync).toBeVisible();await sync.click();
 const dialog=page.getByRole('dialog',{name:'数据与同步状态'});await expect(dialog).toContainText('登录同一个邮箱');await expect(dialog).toContainText('本机已保存');
 await expect(dialog.getByRole('button',{name:'重新同步并核对云端'})).toBeDisabled();
 await page.getByRole('button',{name:'关闭详情'}).click();await page.getByRole('button',{name:'更多功能'}).click();await page.getByRole('button',{name:'设置',exact:true}).click();
 await expect(page.getByLabel('邮箱',{exact:true})).toBeVisible();
});
