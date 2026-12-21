import {test,expect,vi} from 'vitest';
import {requestCloudApi} from '../src/cloud-api-request';
const config={url:'https://example.invalid',key:'public-key',session:{access_token:'old',user:{id:'owner'}}};
test('notification requests use their separate endpoint and report an unpublished service clearly',async()=>{
 const request=vi.fn(async(_url:unknown)=>new Response('',{status:404}));
 await expect(requestCloudApi({...config,refresh:async()=>null},'brief-status',{},request)).rejects.toThrow('简报通知服务尚未发布');
 expect(request.mock.calls[0][0]).toBe('https://example.invalid/functions/v1/briefs');
});
test('notification status checks time out promptly with a notification-specific retry message',async()=>{
 const timeout=vi.spyOn(AbortSignal,'timeout');
 try{
  await expect(requestCloudApi({...config,refresh:async()=>null},'brief-status',{},async()=>{throw new DOMException('slow','TimeoutError');})).rejects.toThrow('通知连接检查超时');
  expect(timeout).toHaveBeenCalledWith(15000);
 }finally{timeout.mockRestore();}
});
test('a rejected expired session refreshes once for the same account',async()=>{
 const request=vi.fn(async(_url:unknown,init?:RequestInit)=>new Headers(init?.headers).get('Authorization')==='Bearer old'?Response.json({error:'expired'},{status:401}):Response.json({ai:true}));
 const refresh=vi.fn(async()=>({...config.session,access_token:'fresh'}));
 expect(await requestCloudApi({...config,refresh},'status',{},request)).toEqual({ai:true});expect(request).toHaveBeenCalledTimes(2);expect(refresh).toHaveBeenCalledOnce();
});
test('network failures and provider failures are not retried as paid operations',async()=>{
 const refresh=vi.fn(async()=>null),request=vi.fn(async()=>{throw new TypeError('Failed to fetch')});
 await expect(requestCloudApi({...config,refresh},'chat',{},request)).rejects.toThrow('网络');expect(request).toHaveBeenCalledOnce();expect(refresh).not.toHaveBeenCalled();
});
test('refresh cannot submit a request under a different logged-in account',async()=>{
 const request=vi.fn(async()=>Response.json({error:'expired'},{status:401}));
 await expect(requestCloudApi({...config,refresh:async()=>({access_token:'other',user:{id:'different'}})},'vision',{},request)).rejects.toThrow('登录');expect(request).toHaveBeenCalledOnce();
});
