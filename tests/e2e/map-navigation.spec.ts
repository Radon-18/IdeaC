import {test,expect,type Page} from '@playwright/test';
import AxeBuilder from '@axe-core/playwright';

async function seedMap(page:Page,count=6){
 await page.goto('/');await expect(page.locator('[data-renderer="webgl"]')).toBeVisible();
 await page.evaluate(async count=>{
  const open=indexedDB.open('idealab-v1-local');const db=await new Promise<IDBDatabase>(resolve=>open.onsuccess=()=>resolve(open.result));
  const tx=db.transaction('records','readwrite'),store=tx.objectStore('records'),now=new Date().toISOString();
  const ids=Array.from({length:count},(_,i)=>`00000000-0000-4000-8000-${String(i+1).padStart(12,'0')}`);
  const points=count===2?[[-140,0],[140,0]]:[[0,0],[-240,-150],[240,-150],[-270,130],[270,130],[0,230]];
  for(let i=0;i<count;i++)store.put({id:ids[i],kind:'idea',version:1,deleted:false,createdAt:now,updatedAt:now,payload:{title:['灵感花园','共享工具','邻里课堂','旧物改造','周末市集','声音日记'][i],body:'',tags:[],category:'生活',status:'new',watch:false,position:{x:points[i][0],y:points[i][1],z:0}}});
  for(let i=1;i<count;i++)store.put({id:`10000000-0000-4000-8000-${String(i).padStart(12,'0')}`,kind:'relation',version:1,deleted:false,createdAt:now,updatedAt:now,payload:{source:ids[0],target:ids[i],type:['similar','complement','extend','conflict','combine'][i-1],state:'confirmed',origin:'manual',reason:`测试关联理由 ${i}`}});
  await new Promise<void>((resolve,reject)=>{tx.oncomplete=()=>resolve();tx.onerror=()=>reject(tx.error);});db.close();
 },count);
 await page.reload();await expect(page.locator('[data-node-id]')).toHaveCount(count);
 if(await page.getByRole('button',{name:'收起灵感提示'}).isVisible())await page.getByRole('button',{name:'收起灵感提示'}).click();
 await page.getByRole('button',{name:'暂停空间动效'}).click();await page.waitForTimeout(250);
}
async function records(page:Page){return page.evaluate(async()=>{
 const open=indexedDB.open('idealab-v1-local');const db=await new Promise<IDBDatabase>(resolve=>open.onsuccess=()=>resolve(open.result));
 try{return await new Promise<unknown[]>((resolve,reject)=>{const q=db.transaction('records').objectStore('records').getAll();q.onsuccess=()=>resolve(q.result.filter(r=>r.kind==='idea'||r.kind==='relation'));q.onerror=()=>reject(q.error);});}finally{db.close();}
});}

test('map controls start folded and hiding lines survives reload without deleting relations',async({page})=>{
 await seedMap(page);const before=await records(page);
 await expect(page.getByRole('group',{name:'关联类型图例'})).toBeHidden();
 await expect(page.getByRole('button',{name:'放大空间'})).toBeHidden();
 await page.getByLabel('关联显示设置',{exact:true}).click();
 await page.getByLabel('显示关联线',{exact:true}).uncheck();
 await expect(page.locator('[data-connection-id]')).toHaveCount(0);
 await expect(page.locator('[data-node-id]')).toHaveCount(6);
 await page.reload();await expect(page.locator('[data-node-id]')).toHaveCount(6);
 await expect(page.locator('[data-connection-id]')).toHaveCount(0);
 expect(await records(page)).toEqual(before);
 await page.getByLabel('关联显示设置',{exact:true}).click();
 await page.getByLabel('显示关联线',{exact:true}).check();
 await expect(page.locator('[data-connection-id]')).toHaveCount(5);
 await page.getByLabel('关联显示设置',{exact:true}).click();await page.screenshot({path:'.cache/simple-share/folded-'+test.info().project.name+'.png'});
 await page.getByLabel('视角工具',{exact:true}).click();await expect(page.getByRole('button',{name:'放大空间'})).toBeVisible();
});

test('named color filters match visible curves and open the real relation without changing records',async({page})=>{
 await seedMap(page);const before=await records(page),legend=page.getByRole('group',{name:'关联类型图例'});
 await page.getByLabel('关联显示设置',{exact:true}).click();await expect(legend).toBeVisible();await expect(legend.getByRole('button')).toHaveCount(5);
 await expect(page.locator('[data-connection-id]')).toHaveCount(5);
 for(const label of ['相似','互补','延伸','冲突','组合']){
  const button=legend.getByRole('button',{name:`只看${label}关联`});await button.click();await expect(button).toHaveAttribute('aria-pressed','true');
  const curve=page.locator('[data-connection-id]');await expect(curve).toHaveCount(1);await expect(page.locator('[data-node-id]')).toHaveCount(6);
  expect(await curve.evaluate(el=>getComputedStyle(el).stroke)).toBe(await button.locator('svg line').evaluate(el=>getComputedStyle(el).stroke));
 }
 await page.getByRole('button',{name:'显示全部关联',exact:true}).click();await expect(page.locator('[data-connection-id]')).toHaveCount(5);
 await legend.getByRole('button',{name:'只看相似关联'}).click();
 const curve=page.locator('[data-connection-id]');const p=await curve.evaluate(el=>{const path=el as SVGPathElement,p=path.getPointAtLength(path.getTotalLength()*.5),r=path.ownerSVGElement!.getBoundingClientRect();return {x:p.x+r.x,y:p.y+r.y};});
 await page.mouse.click(p.x,p.y);await expect(page.getByLabel('修改关联理由')).toHaveValue('测试关联理由 1');
 await page.getByRole('button',{name:'关闭详情',exact:true}).click();await page.getByRole('button',{name:'显示全部关联',exact:true}).click();
 expect(await records(page)).toEqual(before);
 expect(await page.evaluate(()=>document.documentElement.scrollWidth<=innerWidth)).toBe(true);
 await expect(page.locator('.toast')).toHaveCount(0);
 await page.screenshot({path:`.cache/map-20261123/overview-${test.info().project.name}.png`});
});

test('swiping from a title explores the map by default without saving or selecting the star',async({page,context,isMobile})=>{
 await seedMap(page,2);const before=await records(page),label=page.getByRole('button',{name:'灵感花园',exact:true}),other=page.getByRole('button',{name:'共享工具',exact:true});
 const a=(await label.boundingBox())!,b=(await other.boundingBox())!,x=a.x+a.width/2,y=a.y+a.height/2;
 if(isMobile){const cdp=await context.newCDPSession(page);await cdp.send('Input.dispatchTouchEvent',{type:'touchStart',touchPoints:[{id:1,x,y}]});for(let i=1;i<=8;i++)await cdp.send('Input.dispatchTouchEvent',{type:'touchMove',touchPoints:[{id:1,x:x+5*i,y:y-4*i}]});await cdp.send('Input.dispatchTouchEvent',{type:'touchEnd',touchPoints:[]});await cdp.detach();}
 else{await page.mouse.move(x,y);await page.mouse.down();await page.mouse.move(x+40,y-32,{steps:8});await page.mouse.up();}
 await expect.poll(async()=>{const r=(await other.boundingBox())!;return Math.hypot(r.x-b.x,r.y-b.y);}).toBeGreaterThan(20);
 expect(await records(page)).toEqual(before);await expect(page.getByRole('complementary',{name:'已选想法'})).toHaveCount(0);
 await page.getByLabel('视角工具',{exact:true}).click();await expect(page.getByRole('button',{name:'切换节点拖动模式'})).toBeVisible();
});

test('after a pinch the remaining finger keeps panning without a jump or accidental edit',async({page,context})=>{
 await seedMap(page,2);const before=await records(page),label=page.getByRole('button',{name:'灵感花园',exact:true});
 const box=(await label.boundingBox())!,cdp=await context.newCDPSession(page);
 const a={id:1,x:box.x+box.width/2,y:box.y+box.height/2},b={id:2,x:a.x+65,y:a.y-70};
 await cdp.send('Input.dispatchTouchEvent',{type:'touchStart',touchPoints:[a,b]});
 for(let i=0;i<4;i++){a.y+=4;b.y-=4;await cdp.send('Input.dispatchTouchEvent',{type:'touchMove',touchPoints:[a,b]});}
 const midpoint=()=>page.locator('[data-connection-id]').evaluate(el=>{const path=el as SVGPathElement;return path.getPointAtLength(path.getTotalLength()/2).x;});
 await cdp.send('Input.dispatchTouchEvent',{type:'touchEnd',touchPoints:[b]});await page.waitForTimeout(150);const p=await midpoint();
 for(let i=0;i<6;i++){a.x+=5;await cdp.send('Input.dispatchTouchEvent',{type:'touchMove',touchPoints:[a]});}
 await cdp.send('Input.dispatchTouchEvent',{type:'touchEnd',touchPoints:[]});await cdp.detach();
 // Follow the visible curve: labels can be intentionally clamped near screen edges.
 await expect.poll(async()=>await midpoint()-p).toBeGreaterThan(20);
 expect(await records(page)).toEqual(before);await expect(page.getByRole('dialog')).toHaveCount(0);await expect(page.getByRole('complementary',{name:'已选想法'})).toHaveCount(0);
});

test('dark theme preserves the color key and keyboard access to filtered relations',async({page})=>{
 await seedMap(page);await page.getByRole('button',{name:'更多功能'}).click();await page.getByRole('button',{name:'设置',exact:true}).click();
 await page.getByLabel('外观与动画',{exact:true}).click();await page.getByRole('button',{name:'深海主题'}).click();await page.getByRole('button',{name:'星图',exact:true}).click();
 await expect(page.locator('html')).toHaveAttribute('data-theme-mode','dark');
 await page.getByLabel('关联显示设置',{exact:true}).click();await page.getByRole('button',{name:'只看冲突关联'}).click();await expect(page.locator('[data-connection-id]')).toHaveCount(1);
 const edge=page.getByRole('button',{name:/查看关联：/});await edge.focus();await edge.press('Enter');await expect(page.getByLabel('修改关联理由')).toHaveValue('测试关联理由 4');
 await page.getByRole('button',{name:'关闭详情',exact:true}).click();await page.getByRole('button',{name:'显示全部关联',exact:true}).click();
 await expect(page.locator('.toast')).toHaveCount(0);await page.screenshot({path:`.cache/map-20261123/dark-${test.info().project.name}.png`});
 const audit=await new AxeBuilder({page}).withTags(['wcag2a','wcag2aa','wcag21aa']).analyze();expect(audit.violations.map(v=>({id:v.id,nodes:v.nodes.map(n=>n.failureSummary)}))).toEqual([]);
});
