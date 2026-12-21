import {test,expect} from '@playwright/test';
import AxeBuilder from '@axe-core/playwright';

test('one star map and a save-triggered assistant, without automatic paid calls by default',async({page})=>{
 const paid:string[]=[];page.on('request',r=>{if(r.method()==='POST'&&/\/api\/|\/functions\//.test(r.url()))paid.push(r.url());});
 await page.goto('/');
 await page.getByRole('button',{name:'更多功能',exact:true}).click();
 await page.getByRole('button',{name:'切换到星图',exact:true}).click();
 const nav=page.getByRole('navigation',{name:'主导航',exact:true});
 await expect(nav.getByRole('button')).toHaveCount(2);
 await expect(page.getByRole('button',{name:'AI 灵感助手',exact:true})).toBeVisible();
 await expect(page.locator('[data-node-id]')).toHaveCount(0);
 await page.getByLabel('快速记录').fill('雨水花园与社区种植');await page.getByRole('button',{name:'收下这个想法'}).click();await expect(page.getByRole('dialog',{name:'想法详情'})).toBeVisible();await page.getByRole('button',{name:'关闭详情',exact:true}).click();await expect(page.getByRole('dialog')).toHaveCount(0);
 await expect(page.getByRole('region',{name:'灵感提示'})).toHaveCount(0);
 await expect(page.getByRole('button',{name:'雨水花园与社区种植',exact:true})).toBeVisible();
 await expect(page.getByRole('complementary',{name:'已选想法'})).toHaveCount(0);
 if(await page.getByRole('button',{name:'收起灵感提示'}).isVisible())await page.getByRole('button',{name:'收起灵感提示'}).click();
 await page.getByLabel('快速记录').fill('社区种植的共享工具');await page.getByRole('button',{name:'收下这个想法'}).click();await expect(page.getByRole('dialog',{name:'想法详情'})).toBeVisible();await page.getByRole('button',{name:'关闭详情',exact:true}).click();await expect(page.getByRole('dialog')).toHaveCount(0);
 await expect(page.getByRole('region',{name:'灵感提示'})).toContainText('相关想法');
 await expect(page.getByRole('region',{name:'灵感提示'})).toContainText('雨水花园与社区种植');
 await expect(page.locator('[data-edge-id]')).toHaveCount(0);
 expect(paid).toEqual([]);
 await page.evaluate(async()=>{await Promise.all(document.getAnimations().filter(a=>a.effect?.getTiming().iterations!==Infinity).map(a=>a.finished.catch(()=>undefined)));});
 const audit=await new AxeBuilder({page}).withTags(['wcag2a','wcag2aa','wcag21aa']).analyze();expect(audit.violations.map(v=>({id:v.id,nodes:v.nodes.map(n=>n.failureSummary)}))).toEqual([]);
 await page.getByRole('button',{name:'继续讨论'}).click();await expect(page.getByRole('dialog',{name:'想法助手'})).toBeVisible();
});

test('compact layout fits the viewport without overlapping search, title and capture',async({page})=>{
 await page.goto('/');await expect(page.locator('[data-renderer="webgl"]')).toBeVisible();
 const geometry=await page.evaluate(()=>{const rect=(selector:string)=>{const r=document.querySelector(selector)!.getBoundingClientRect();return {left:r.left,right:r.right,top:r.top,bottom:r.bottom};};return {width:innerWidth,height:innerHeight,scroll:document.documentElement.scrollWidth,intro:rect('.space-intro'),search:rect('.space-search'),capture:rect('.space-composer'),orb:rect('.assistant-orb')};});
 expect(geometry.scroll).toBeLessThanOrEqual(geometry.width);
 for(const r of [geometry.intro,geometry.search,geometry.capture,geometry.orb]){expect(r.left).toBeGreaterThanOrEqual(0);expect(r.right).toBeLessThanOrEqual(geometry.width);expect(r.bottom).toBeLessThanOrEqual(geometry.height);}
 const a=geometry.intro,b=geometry.search;expect(a.right<=b.left||b.right<=a.left||a.bottom<=b.top||b.bottom<=a.top).toBe(true);
 await page.getByRole('button',{name:'更多功能'}).click();await page.getByRole('button',{name:'设置',exact:true}).click();
 await expect(page.getByLabel('账号与同步',{exact:true})).toBeVisible();
});

test('shared-tag connections can be corrected and dismissed permanently; the assistant greets on re-entry',async({page})=>{
 await page.goto('/');
 for(const title of ['周一吃烧烤','周五吃火锅']){
  await page.getByLabel('快速记录').fill(title);await page.getByLabel('想法标签',{exact:true}).fill('食物');
  await page.getByRole('button',{name:'收下这个想法'}).click();await expect(page.getByRole('dialog',{name:'想法详情'})).toBeVisible();await page.getByRole('button',{name:'关闭详情',exact:true}).click();await expect(page.getByRole('dialog')).toHaveCount(0);await expect(page.getByRole('region',{name:'灵感提示'})).toBeVisible();
  if(await page.getByRole('button',{name:'收起灵感提示'}).isVisible())await page.getByRole('button',{name:'收起灵感提示'}).click();
 }
 const edge=page.getByRole('button',{name:/查看关联：.*与/});await expect(edge).toHaveCount(1);
 await edge.focus();await edge.press('Enter');await expect(page.getByLabel('修改关联理由')).toHaveValue(/共同标签：食物/);
 await page.getByLabel('修改关联理由').fill('本周两次聚餐，共用采购计划');await page.getByRole('button',{name:'确认关联',exact:true}).click();await expect(page.getByRole('dialog')).toHaveCount(0);
 await page.reload();await expect(page.getByRole('region',{name:'灵感提示'})).toContainText('相同标签');
 if(await page.getByRole('button',{name:'收起灵感提示'}).isVisible())await page.getByRole('button',{name:'收起灵感提示'}).click();await edge.focus();await edge.press('Enter');await expect(page.getByLabel('修改关联理由')).toHaveValue('本周两次聚餐，共用采购计划');
 await page.getByRole('button',{name:'拒绝关联',exact:true}).click();await expect(page.getByRole('dialog')).toHaveCount(0);await page.reload();await expect(edge).toHaveCount(0);
 await page.getByRole('navigation',{name:'主导航'}).getByRole('button',{name:'想法库',exact:true}).click();
 await expect(page.getByRole('region',{name:'灵感提示'})).toBeVisible();
 if(await page.getByRole('button',{name:'收起灵感提示'}).isVisible())await page.getByRole('button',{name:'收起灵感提示'}).click();
 const centered=await page.locator('.floating-capture').evaluate(button=>{const b=button.getBoundingClientRect(),s=button.querySelector('svg')!.getBoundingClientRect();return Math.abs(b.x+b.width/2-s.x-s.width/2)<1&&Math.abs(b.y+b.height/2-s.y-s.height/2)<1;});expect(centered).toBe(true);
 await page.getByRole('button',{name:'AI 灵感助手',exact:true}).click();
 await expect(page.getByLabel('向 AI 提问')).toBeVisible();
 expect(await page.locator('.chat-composer').evaluate(form=>{const f=form.getBoundingClientRect(),b=form.querySelector('button')!.getBoundingClientRect(),t=form.querySelector('textarea')!.getBoundingClientRect();return b.right<=f.right&&t.right<=b.left&&getComputedStyle(form.querySelector('textarea')!).resize==='none';})).toBe(true);
});
