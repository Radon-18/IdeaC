import {test,expect,type Page} from '@playwright/test';
import {defaultSettings,SETTINGS_ID,type RecordEnvelope} from '../../src/domain';
const owner='00000000-0000-4000-8000-000000000001',ideaId='00000000-0000-4000-8000-000000000002';
async function fixture(page:Page,mode:'normal'|'unconfigured'|'empty'|'failure'='normal'){
 const now=new Date().toISOString(),user={id:owner,email:'product@example.test',aud:'authenticated',role:'authenticated',app_metadata:{provider:'email'},user_metadata:{},created_at:now};
 const token=[{alg:'HS256',typ:'JWT'},{sub:owner,role:'authenticated',exp:Math.floor(Date.now()/1000)+3600},'fixture'].map(v=>Buffer.from(typeof v==='string'?v:JSON.stringify(v)).toString('base64url')).join('.');
 await page.addInitScript(session=>localStorage.setItem('sb-demo-auth-token',JSON.stringify(session)),{access_token:token,refresh_token:'fixture',expires_at:Math.floor(Date.now()/1000)+3600,expires_in:3600,token_type:'bearer',user});
 const record=(id:string,kind:string,payload:unknown)=>({id,kind,payload,version:1,deleted:false,createdAt:now,updatedAt:now}) as RecordEnvelope;
 const records=new Map<string,RecordEnvelope>([[ideaId,record(ideaId,'idea',{title:'音乐节拍',body:'让模拟乐器跟着音乐做动作',tags:['生活'],category:'娱乐',status:'new',position:{x:100,y:100},watch:false})],[SETTINGS_ID,record(SETTINGS_ID,'settings',{...defaultSettings,saveAnalysis:false})]]);
 const actions:Record<string,unknown>[]=[];
 await page.routeWebSocket(/wss:\/\/.*/,socket=>socket.close());
 await page.route('https://demo.supabase.invalid/**',async route=>{
  const path=new URL(route.request().url()).pathname;
  if(path.endsWith('/user'))return route.fulfill({json:user});
  if(path==='/rest/v1/records')return route.fulfill({json:[...records.values()].map(r=>({...r,created_at:r.createdAt,updated_at:r.updatedAt}))});
  if(path.endsWith('/mutate_record')){const op=route.request().postDataJSON().p_operation,r={...op,version:op.baseVersion+1,updatedAt:new Date().toISOString()};records.set(r.id,r);return route.fulfill({json:{status:'applied',record:r}});}
  if(path.endsWith('/api')){
   const input=route.request().postDataJSON();actions.push(input);
   if(input.action==='status')return route.fulfill({json:{ai:true,search:false,publicProductsSearch:mode!=='unconfigured',searchProvider:mode!=='unconfigured'?'deepseek':null,publicProducts:true,directRelations:true}});
   if(input.action==='public-products'){
    if(mode==='failure')return route.fulfill({status:502,json:{error:'公开网页搜索连接失败，请稍后重试。'}});
    return route.fulfill({json:{products:{query:input.query,checkedAt:now,items:mode==='empty'?[]:[1,2,3].map(i=>({title:`音乐互动产品 ${i} · 测试来源`,url:`https://product${i}.example/app`,excerpt:'音乐节奏触发模拟乐器的动作。',similarity:'和你的想法一样，都通过音乐节奏带动虚拟角色。可以参考它的动作反馈方式。'})),notice:mode==='empty'?'没有找到可用于比较的公开来源。':'以下为测试数据，仅用于界面检查。'}}});
   }
   if(input.action==='relations')return route.fulfill({json:{ok:true,message:'未发现新增历史关联'}});
  }
  if(path.endsWith('/creative-research'))return route.fulfill({status:404,json:{error:'Research not deployed in legacy fixture'}});
  if(path.endsWith('/briefs'))return route.fulfill({json:{enabled:false,webPush:false,scheduler:true}});
  return route.fulfill({status:400,json:{error:'Unexpected fixture request'}});
 });
 await page.goto('/');await page.getByRole('button',{name:'想法库',exact:true}).click();await page.getByRole('button',{name:'音乐节拍',exact:true}).click();return {actions,records};
}
test('upgraded inline research preserves folded appearance settings and separate private-note lookup',async({page})=>{
 const f=await fixture(page);await expect(page.getByLabel('节点形状')).not.toBeVisible();
 await page.getByLabel('星图外观',{exact:true}).click();await page.getByLabel('节点形状').selectOption('heart');await page.getByLabel('节点颜色').fill('#b1577e');await page.getByLabel('星图外观',{exact:true}).click();
 await page.getByLabel('想法标题',{exact:true}).fill('音乐节拍修改版');await page.getByRole('button',{name:'保存修改',exact:true}).click();await expect(page.getByRole('button',{name:'已保存',exact:true})).toBeVisible();
 await page.getByLabel('星图外观',{exact:true}).click();await expect(page.getByLabel('节点形状')).toHaveValue('heart');await expect(page.getByLabel('节点颜色')).toHaveValue('#b1577e');
 await expect(page.getByRole('region',{name:'AI 创意研究'})).toBeVisible();await expect(page.getByRole('button',{name:'查找公开的相似产品',exact:false})).toHaveCount(0);
 await page.getByRole('button',{name:'发现关联',exact:true}).click();await expect(page.getByRole('dialog',{name:'想法助手'})).toBeVisible();expect(f.actions.some(a=>a.action==='public-products')).toBe(false);
});
