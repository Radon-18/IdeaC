// End-to-end product flow with real API/service/storage code; only suppliers are fixtures.
// Never loads .env.server.local or sends any requests to a model/search provider.
import {createServer} from 'vite';
import {chromium,devices,expect} from '@playwright/test';
import {mkdir,writeFile} from 'node:fs/promises';
import {createLocalHandler,type LocalResult} from '../server/local-api';
const origin='http://127.0.0.1:5175',results=new Map<string,LocalResult>();let mode='chat',calls=0;let ids:string[]=[];
const headings=['想法摘要','现实问题与价值','目标用户群体','竞品对比','主要差异化','技术实现方案','开发难度','预计时间','工具、材料与资源','成本估算及依据','市场需求假设','商业模式可能性','主要风险','反对意见','最小可行产品建议','第一项可执行任务'];
const handler=createLocalHandler({AI_PROVIDER:'deepseek',DEEPSEEK_API_KEY:'isolated-test-key',DEEPSEEK_MODEL:'fixture',ALLOWED_ORIGIN:origin},{async get(id){return results.get(id);},async put(id,r){results.set(id,r);},async available(){return true;},async reserve(){return true;}},async(url,init)=>{
 if(String(url).startsWith('https://api.github.com/'))return Response.json({items:[{full_name:'fixture/shared-tools',html_url:'https://github.com/fixture/shared-tools',description:'Isolated test source',stargazers_count:2,updated_at:new Date().toISOString()}]});
 if(!String(url).startsWith('https://api.deepseek.com/'))throw new Error('Unexpected supplier');
 calls++;if(mode==='failure')return new Response('limited',{status:429});
 const prompt=JSON.parse(String(init?.body)).messages[0].content;
 const output=mode==='chat'?{answer:'隔离验收：共享工具与维修教学可以组合，市场规模待验证。',citations:ids}:mode==='relations'?{relations:[{source:ids[0],target:ids[1],type:'combine',reason:'隔离验收：共享工具为维修教学提供材料。'}]}:prompt.includes('检索关键词')?{zh:'共享工具',en:'shared tools'}:{sections:headings.map(heading=>({heading,content:'隔离验收：依据检索记录形成可验证的下一步，成本和市场规模未知。',sourceIds:['s1']}))};
 return Response.json({choices:[{finish_reason:'stop',message:{content:JSON.stringify(output)}}]});
});
const vite=await createServer({cacheDir:'.cache/vite-ai-test',define:{__LOCAL_API__:'true'},server:{host:'127.0.0.1',port:5175,strictPort:true}});await vite.listen();
const browser=await chromium.launch({executablePath:process.env.PLAYWRIGHT_CHROMIUM_EXECUTABLE});
try{
 const context=await browser.newContext({...devices['Pixel 7']});const page=await context.newPage();
 await page.route('**/api/local',async route=>{const body=route.request().postDataJSON();if(body.records)ids=body.records.filter((r:{kind:string})=>r.kind==='idea').map((r:{id:string})=>r.id);const response=await handler(new Request(origin+'/api/local',{method:'POST',headers:{Origin:origin,'Content-Type':'application/json'},body:JSON.stringify(body)}));await route.fulfill({status:response.status,contentType:'application/json',body:await response.text()});});
 await page.goto(origin);for(const title of ['共享工具','维修教学']){await page.getByLabel('快速记录').fill(title);await page.getByRole('button',{name:'收下这个想法'}).click();await expect(page.getByRole('button',{name:title,exact:true})).toBeVisible();}
 await page.getByRole('button',{name:'维修教学',exact:true}).click();await page.getByRole('button',{name:'AI 分析',exact:true}).click();await page.getByLabel('向 AI 提问').fill('两个想法怎么组合？');await page.getByRole('button',{name:'发送问题'}).click();
 await expect(page.getByText('隔离验收：共享工具与维修教学可以组合，市场规模待验证。',{exact:true})).toBeVisible();await expect(page.locator('.assistant-messages .citation')).toHaveCount(2);
 mode='relations';await page.locator('.assistant-tools > summary').click();await page.getByRole('dialog').getByRole('button',{name:'历史关联',exact:true}).click();await page.getByRole('button',{name:'发现历史关联',exact:true}).click();await expect(page.getByText('隔离验收：共享工具为维修教学提供材料。',{exact:true})).toBeVisible();await page.getByRole('button',{name:'确认关联'}).click();
 mode='research';await page.locator('.assistant-tools > summary').click();await page.getByRole('dialog').getByRole('button',{name:'深入研究',exact:true}).click();await page.getByRole('checkbox',{name:/允许将研究关键词/}).check();await page.getByRole('button',{name:'开始深入研究'}).click();await expect(page.locator('.assistant-report h3')).toHaveCount(16);await expect(page.locator('.assistant-report .sources a')).toHaveAttribute('href','https://github.com/fixture/shared-tools');
 mode='failure';await page.getByRole('button',{name:'返回对话',exact:true}).click();await page.getByLabel('向 AI 提问').fill('失败后保留的问题');await page.getByRole('button',{name:'发送问题'}).click();await expect(page.getByRole('alert')).toContainText('429');await expect(page.getByLabel('向 AI 提问')).toHaveValue('失败后保留的问题');
 await page.getByRole('button',{name:'关闭详情'}).click();await expect(page.getByRole('dialog')).toHaveCount(0);await expect(page.locator('[data-edge-id]')).toHaveCount(1);await page.reload();await expect(page.locator('[data-node-id]')).toHaveCount(2);await expect(page.locator('[data-edge-id]')).toHaveCount(1);

 mode='chat';await page.getByRole('button',{name:'更多功能'}).click();await page.getByRole('button',{name:'设置',exact:true}).click();await page.getByRole('checkbox',{name:/主动分析与市场监测/}).check();await page.getByRole('button',{name:'保存设置'}).click();await expect(page.getByText('偏好已保存',{exact:true})).toBeVisible();await page.getByRole('button',{name:'星图',exact:true}).click();
 const beforeAuto=calls;await page.getByLabel('快速记录').fill('自动分析的新想法');await page.getByRole('button',{name:'收下这个想法'}).click();await expect(page.getByRole('region',{name:'灵感提示'})).toContainText('隔离验收：共享工具与维修教学可以组合，市场规模待验证。');expect(calls).toBe(beforeAuto+1);
 await page.reload();await expect(page.locator('[data-node-id]')).toHaveCount(3);await page.waitForTimeout(600);expect(calls).toBe(beforeAuto+1);
 mode='failure';await page.getByLabel('快速记录').fill('AI 失败也不会丢的想法');await page.getByRole('button',{name:'收下这个想法'}).click();await expect(page.getByRole('region',{name:'灵感提示'}).getByRole('alert')).toContainText('429');await page.reload();await expect(page.locator('[data-node-id]')).toHaveCount(4);
 const evidence={checkedAt:new Date().toISOString(),status:'passed',supplierMode:'isolated-fixtures',externalAiCalls:0,fixtureAiCalls:calls,checks:['chat with real idea citations','AI relation confirmation and 3D edge','16-section report with fixture source link','429 error preserves question','reload preserves real records','opt-in save triggers exactly one server analysis','reload does not repeat automatic analysis','automatic AI failure preserves saved idea']};await mkdir('docs/verification',{recursive:true});await writeFile(process.env.IDEAC_AI_TEST_REPORT??'docs/verification/ai-drawer.json',JSON.stringify(evidence,null,2));console.log(JSON.stringify(evidence));
}finally{await browser.close();await vite.close();}
