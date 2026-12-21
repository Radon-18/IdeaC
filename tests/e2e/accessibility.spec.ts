import { test,expect } from '@playwright/test';
import AxeBuilder from '@axe-core/playwright';
for(const name of ['星图','想法库','设置'])test(`accessible ${name} has named controls and readable text`,async({page})=>{
 await page.goto('/');if(name==='设置')await page.getByRole('button',{name:'更多功能'}).click();if(name!=='星图')await page.getByRole('button',{name,exact:true}).first().click();
 // Measure the final view, after finite entrance animations finish.
 await page.locator('main').evaluate(async el=>{await Promise.all(el.getAnimations({subtree:true}).filter(a=>a.effect?.getTiming().iterations!==Infinity).map(a=>a.finished.catch(()=>undefined)));});
 const results=await new AxeBuilder({page}).withTags(['wcag2a','wcag2aa','wcag21aa']).analyze();
 expect(results.violations.map(v=>({id:v.id,impact:v.impact,nodes:v.nodes.map(n=>({target:n.target,summary:n.failureSummary}))}))).toEqual([]);
});
