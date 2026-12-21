import { z } from 'zod';
import {publicProductsResult} from '../supabase/functions/_shared/public-products-contract';
import { parseRecord } from './domain';
import { saveRecord,type LocalDB } from './data/database';
const resultSchema=z.object({state:z.enum(['running','done','failed']),records:z.array(z.unknown()),error:z.string().optional(),message:z.string().optional(),products:publicProductsResult.optional()});
export async function localStatus(action='status',data:Record<string,unknown>={}){const response=await fetch('/api/local',{method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify({action,...data}),signal:AbortSignal.timeout(action==='vision'?60000:action==='balance'?15000:3000)});const body=await response.json().catch(()=>({})) as Record<string,unknown>;if(!response.ok)throw new Error(String(body.error??'本机 AI 服务未启动，请运行 pnpm start'));return body;}
async function accept(db:LocalDB,id:string,raw:unknown){const result=resultSchema.parse(raw);const records=result.records.map(parseRecord);if(records.some(r=>['idea','settings'].includes(r.kind)))throw new Error('服务返回了不允许由 AI 修改的记录');
 await db.transaction('rw',db.records,db.outbox,db.history,db.conflicts,db.requests,async()=>{for(const record of records)if(!await db.records.get(record.id))await saveRecord(db,record.kind,record.payload,record.id,record.deleted);await db.requests.update(id,{state:result.state,error:result.error});});return result;
}
export async function localRequest(db:LocalDB,action:string,data:Record<string,unknown>){
 if(action==='status'||action==='balance'||action==='vision')return localStatus(action,data);const requestId=crypto.randomUUID();await db.requests.put({id:requestId,action,data,state:'running',createdAt:new Date().toISOString()});
 let response:Response;try{response=await fetch('/api/local',{method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify({action,...data,requestId,records:await db.records.toArray()}),signal:AbortSignal.timeout(140000)});}catch{throw new Error('请求连接中断，已保留请求编号；页面会自动尝试取回服务端结果。');}
 const raw=await response.json() as Record<string,unknown>;
 if(!raw.state){await db.requests.update(requestId,{state:'failed',error:String(raw.error??'请求失败')});throw new Error(String(raw.error??'请求失败'));}
 const result=await accept(db,requestId,raw);if(result.error)throw new Error(result.error);return result as unknown as Record<string,unknown>;
}
export async function recoverLocalRequests(db:LocalDB){for(const item of await db.requests.where('state').equals('running').toArray()){try{const response=await fetch('/api/local',{method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify({action:'result',requestId:item.id}),signal:AbortSignal.timeout(3000)});if(response.status===404){if(Date.now()-Date.parse(item.createdAt)<60000)continue;await db.requests.update(item.id,{state:'failed',error:'请求未到达服务端，可手动重新发起。'});continue;}const result:unknown=await response.json();if(resultSchema.safeParse(result).success)await accept(db,item.id,result);}catch{/* Keep pending until the local server is available again. */}}}
