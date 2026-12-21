import { test,expect } from '@playwright/test';
test('installed application shell reloads offline and serves uncached lazy routes',async({page,context})=>{
 await page.goto('/');await page.evaluate(async()=>{await navigator.serviceWorker.ready;if(!navigator.serviceWorker.controller)await new Promise<void>(resolve=>navigator.serviceWorker.addEventListener('controllerchange',()=>resolve(),{once:true}));});
 await page.getByPlaceholder('此刻，你想到了什么？').fill('PWA 离线记录');await page.getByRole('button',{name:'收下这个想法'}).click();await expect(page.getByRole('dialog',{name:'想法详情'})).toBeVisible();await page.getByRole('button',{name:'关闭详情',exact:true}).click();await expect(page.getByRole('dialog')).toHaveCount(0);await expect(page.getByRole('button',{name:'PWA 离线记录',exact:true})).toBeVisible();await context.setOffline(true);await page.reload();
 await expect(page.getByRole('button',{name:'PWA 离线记录',exact:true})).toBeVisible();await expect(page.getByRole('region',{name:'灵感提示'})).toBeVisible();await page.getByRole('button',{name:'继续讨论'}).click();await expect(page.getByRole('dialog',{name:'想法助手'})).toBeVisible();await expect(page.getByText('AI 服务尚未连接',{exact:true})).toBeVisible();
});
