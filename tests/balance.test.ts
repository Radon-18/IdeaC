import {expect,test} from 'vitest';
import * as providers from '../supabase/functions/_shared/providers';

const env={AI_PROVIDER:'deepseek',DEEPSEEK_API_KEY:'private-fixture-key',DEEPSEEK_MODEL:'fixture-model'};
const official={is_available:true,balance_infos:[{currency:'CNY',total_balance:'12.345',granted_balance:'2.345',topped_up_balance:'10.00'}]};
test('balance uses the official read-only endpoint and returns exact amounts without credentials',async()=>{
 expect(typeof providers.readDeepSeekBalance).toBe('function');
 const result=await providers.readDeepSeekBalance(env,async(url,init)=>{expect(String(url)).toBe('https://api.deepseek.com/user/balance');expect(init?.method).toBe('GET');expect(init?.body).toBeUndefined();expect(init?.redirect).toBe('error');expect(new Headers(init?.headers).get('Authorization')).toBe('Bearer private-fixture-key');return Response.json(official);});
 expect(result).toMatchObject({provider:'deepseek',model:'fixture-model',available:true,balances:[{currency:'CNY',total:'12.345',granted:'2.345',toppedUp:'10.00'}]});expect(Number.isNaN(Date.parse(result.checkedAt))).toBe(false);expect(JSON.stringify(result)).not.toContain('private-fixture-key');
});
test('zero balance and multiple currencies are shown independently, not added together',async()=>{
 expect(typeof providers.readDeepSeekBalance).toBe('function');
 const result=await providers.readDeepSeekBalance(env,async()=>Response.json({is_available:false,balance_infos:[{currency:'CNY',total_balance:'0.00',granted_balance:'0',topped_up_balance:'0'},{currency:'USD',total_balance:'0',granted_balance:'0',topped_up_balance:'0'}]}));expect(result.available).toBe(false);expect(result.balances.map(x=>[x.currency,x.total])).toEqual([['CNY','0.00'],['USD','0']]);
});
test('missing or incompatible configuration never sends a key to a foreign host',async()=>{
 expect(typeof providers.readDeepSeekBalance).toBe('function');let calls=0;const fetcher:typeof fetch=async()=>{calls++;return Response.json(official);};
 for(const config of [{},{...env,AI_PROVIDER:'openai'},{...env,AI_BASE_URL:'https://other.invalid/v1'},{...env,AI_BASE_URL:'http://api.deepseek.com'}])await expect(providers.readDeepSeekBalance(config,fetcher)).rejects.toThrow();expect(calls).toBe(0);
});
test('upstream errors and invalid amounts never leak response text or masquerade as zero balance',async()=>{
 expect(typeof providers.readDeepSeekBalance).toBe('function');
 for(const response of [new Response('private-fixture-key',{status:401}),Response.json({...official,balance_infos:[]}),Response.json({...official,balance_infos:[{...official.balance_infos[0],total_balance:'NaN'}]})]){
  await expect(providers.readDeepSeekBalance(env,async()=>response)).rejects.toThrow(/余额/);
 }
 await expect(providers.readDeepSeekBalance(env,async()=>{throw new Error('private-fixture-key');})).rejects.not.toThrow('private-fixture-key');
});
test('only the specifically configured authenticated account may view provider balance',()=>{
 expect(typeof providers.canReadBalance).toBe('function');
 const owner='00000000-0000-4000-8000-000000000001';expect(providers.canReadBalance({},owner)).toBe(false);expect(providers.canReadBalance({BALANCE_VIEWER_ID:owner},'')).toBe(false);expect(providers.canReadBalance({BALANCE_VIEWER_ID:owner},owner)).toBe(true);expect(providers.canReadBalance({BALANCE_VIEWER_ID:owner},'00000000-0000-4000-8000-000000000002')).toBe(false);
});
