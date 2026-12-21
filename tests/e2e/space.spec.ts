import { test,expect,type Page } from '@playwright/test';
import AxeBuilder from '@axe-core/playwright';

async function capture(page:Page,title:string){await page.getByLabel('快速记录').fill(title);await page.getByRole('button',{name:'收下这个想法'}).click();await expect(page.getByRole('dialog',{name:'想法详情'})).toBeVisible();await page.getByRole('button',{name:'关闭详情',exact:true}).click();await expect(page.getByRole('dialog')).toHaveCount(0);await expect(page.getByRole('button',{name:title,exact:true})).toBeVisible();await page.getByRole('button',{name:title,exact:true}).click();}
async function position(page:Page,title:string){
 return page.evaluate(async title=>{
  const name=(await indexedDB.databases()).find(d=>d.name?.startsWith('idealab-v1-'))?.name;
  if(!name)throw new Error('Idea database missing');
  const db=await new Promise<IDBDatabase>((resolve,reject)=>{const r=indexedDB.open(name);r.onsuccess=()=>resolve(r.result);r.onerror=()=>reject(r.error);});
  try{return await new Promise<{x:number;y:number;z?:number}>((resolve,reject)=>{const r=db.transaction('records','readonly').objectStore('records').getAll();r.onsuccess=()=>resolve(r.result.find(v=>v.kind==='idea'&&v.payload.title===title).payload.position);r.onerror=()=>reject(r.error);});}finally{db.close();}
 },title);
}
test('real ideas appear in 3D, open for editing, and can be deleted then undone',async({page})=>{
 await page.goto('/');await expect(page).toHaveTitle(/IdeaC/);
 await expect(page.getByLabel('3D 灵感空间')).toBeVisible();
 await page.getByLabel('快速记录').fill('我的空间想法');await page.getByRole('button',{name:'收下这个想法'}).click();await expect(page.getByRole('dialog',{name:'想法详情'})).toBeVisible();await page.getByRole('button',{name:'关闭详情',exact:true}).click();await expect(page.getByRole('dialog')).toHaveCount(0);await page.getByRole('button',{name:'我的空间想法',exact:true}).click();
 await page.getByRole('button',{name:'取消选择'}).click();
 await page.getByRole('button',{name:'我的空间想法',exact:true}).click();
 await page.getByRole('button',{name:'查看与编辑'}).click();
 await expect(page.getByLabel('想法标题')).toHaveValue('我的空间想法');await expect(page.getByLabel('想法正文')).toHaveValue('');await page.getByRole('button',{name:'关闭详情'}).click();
 await page.getByRole('button',{name:'我的空间想法',exact:true}).click();await page.getByRole('button',{name:'从空间移入回收站'}).click();
 await expect(page.getByRole('button',{name:'我的空间想法',exact:true})).toHaveCount(0);
 await page.getByRole('button',{name:'撤销删除'}).click();
 await expect(page.getByRole('button',{name:'我的空间想法',exact:true})).toBeVisible();
 await page.reload();await expect(page.getByRole('button',{name:'我的空间想法',exact:true})).toBeVisible();
});

test('real links show reasons and pointer or touch dragging survives reload',async({page,context,isMobile})=>{
 await page.goto('/');await expect(page.locator('[data-renderer="webgl"]')).toBeVisible();
 await capture(page,'社区工具共享');await capture(page,'邻里维修课堂');
 await page.getByRole('button',{name:'连接',exact:true}).click();
 await page.getByLabel('目标想法').selectOption({label:'社区工具共享'});
 await page.getByLabel('关联理由',{exact:true}).fill('共享工具为维修课堂提供实践材料');
 await page.getByRole('button',{name:'保存关联'}).click();await page.getByRole('button',{name:'取消选择'}).click();
 const connection=page.getByRole('button',{name:'查看关联：邻里维修课堂与社区工具共享'});await connection.focus();await connection.press('Enter');
 await expect(page.getByText('共享工具为维修课堂提供实践材料',{exact:true})).toBeVisible();await page.getByRole('button',{name:'关闭详情'}).click();
 await page.getByLabel('视角工具',{exact:true}).click();const dragMode=page.getByRole('button',{name:'切换节点拖动模式'});if(await dragMode.isVisible())await dragMode.click();
 await page.getByRole('button',{name:'暂停空间动效'}).click();
 const before=await position(page,'社区工具共享'),label=page.getByRole('button',{name:'社区工具共享',exact:true}),box=await label.boundingBox();expect(box).not.toBeNull();
 const x=box!.x+box!.width/2,y=box!.y+box!.height/2;
 if(isMobile){
  const cdp=await context.newCDPSession(page);
  await cdp.send('Input.dispatchTouchEvent',{type:'touchStart',touchPoints:[{x,y}]});
  for(let i=1;i<=8;i++)await cdp.send('Input.dispatchTouchEvent',{type:'touchMove',touchPoints:[{x:x+6*i,y:y+4*i}]});
  await cdp.send('Input.dispatchTouchEvent',{type:'touchEnd',touchPoints:[]});await cdp.detach();
 }else{await page.mouse.move(x,y);await page.mouse.down();await page.mouse.move(x+48,y+32,{steps:8});await page.mouse.up();}
 await expect.poll(()=>position(page,'社区工具共享')).not.toEqual(before);
 const after=await position(page,'社区工具共享');expect(after.x).toBeGreaterThan(before.x);
 await page.reload();await expect(page.getByRole('button',{name:'社区工具共享',exact:true})).toBeVisible();expect(await position(page,'社区工具共享')).toEqual(after);
 await expect(page.getByRole('button',{name:'查看关联：邻里维修课堂与社区工具共享'})).toBeVisible();
});

test('WebGL unavailable still permits capture, editing and keyboard positioning',async({page})=>{
 await page.addInitScript(()=>{const original=HTMLCanvasElement.prototype.getContext;HTMLCanvasElement.prototype.getContext=function(this:HTMLCanvasElement,kind:string,...args:unknown[]){if(kind==='webgl2'||kind==='webgl'||kind==='experimental-webgl')return null;return Reflect.apply(original,this,[kind,...args]);} as typeof original;});
 await page.goto('/');await expect(page.locator('[data-renderer="fallback"]')).toBeVisible();
 await capture(page,'兼容模式的真实记录');await page.getByRole('button',{name:'取消选择'}).click();
 const before=await position(page,'兼容模式的真实记录'),label=page.getByRole('button',{name:'兼容模式的真实记录',exact:true});
 await label.focus();await label.press('ArrowRight');await expect.poll(()=>position(page,'兼容模式的真实记录')).not.toEqual(before);
 await label.click();await page.getByRole('button',{name:'查看与编辑'}).click();await expect(page.getByLabel('想法标题')).toHaveValue('兼容模式的真实记录');await expect(page.getByLabel('想法正文')).toHaveValue('');
 await page.getByRole('button',{name:'关闭详情'}).click();await page.reload();await expect(label).toBeVisible();
 await page.evaluate(async()=>{await Promise.all(document.getAnimations().filter(a=>a.effect?.getTiming().iterations!==Infinity).map(a=>a.finished.catch(()=>undefined)));});
 const results=await new AxeBuilder({page}).withTags(['wcag2a','wcag2aa','wcag21aa']).analyze();expect(results.violations.map(v=>({id:v.id,nodes:v.nodes.map(n=>n.failureSummary)}))).toEqual([]);
});

test('reduced motion keeps real nodes visible and keyboard navigation working',async({page})=>{
 await page.emulateMedia({reducedMotion:'reduce'});await page.goto('/');await expect(page.locator('[data-renderer="webgl"]')).toBeVisible();
 await page.getByRole('button',{name:'播放空间动效'}).click();await expect(page.getByRole('status').filter({hasText:'减少动画已开启，已保持静止'})).toBeVisible();
 await capture(page,'安静空间里的想法');await page.getByRole('button',{name:'取消选择'}).click();
 const label=page.getByRole('button',{name:'安静空间里的想法',exact:true}),before=await position(page,'安静空间里的想法');
 await label.focus();await label.press('ArrowUp');await expect.poll(()=>position(page,'安静空间里的想法')).not.toEqual(before);
 await label.press('Enter');await page.getByRole('button',{name:'查看与编辑'}).click();await expect(page.getByLabel('想法标题')).toHaveValue('安静空间里的想法');await expect(page.getByLabel('想法正文')).toHaveValue('');
});
