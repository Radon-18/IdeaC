import {test,expect,vi} from 'vitest';
import {createBriefApi} from '../supabase/functions/_shared/brief-api';
import {BriefStore,type BriefDevice} from '../supabase/functions/_shared/brief-store';
import {defaultSettings} from '../src/domain';
import {deviceDigest,newDeviceToken} from '../supabase/functions/_shared/brief-push';
const origin='https://demo.example.test',id='10000000-0000-4000-8000-000000000001';
test('expired device registration is not presented as enabled',async()=>{
 const store={device:async()=>({owner_id:'owner',enabled:true,expires_at:'2000-01-01'}),health:async()=>new Date().toISOString()} as unknown as BriefStore;
 const response=await createBriefApi({ALLOWED_ORIGIN:origin},async()=> 'owner',store)(new Request(origin,{method:'POST',headers:{Authorization:'Bearer fixture'},body:JSON.stringify({action:'brief-status',deviceId:id})}));
 expect(await response.json()).toMatchObject({enabled:false,scheduler:true});
});
test('notification registration and management cannot cross account boundaries',async()=>{
 const device={id,owner_id:'owner-a',kind:'android',token_hash:'a'.repeat(64),enabled:true} as BriefDevice;
 const store={device:vi.fn(async()=>device),save:vi.fn(),patch:vi.fn()} as unknown as BriefStore;
 const handler=createBriefApi({ALLOWED_ORIGIN:origin},async()=> 'owner-b',store);
 const request=(action:string)=>new Request(origin,{method:'POST',headers:{Origin:origin,Authorization:'Bearer fixture'},body:JSON.stringify({action,deviceId:id,kind:'android'})});
 for(const action of ['brief-register','brief-disable','brief-test','brief-status'])expect((await handler(request(action))).status).toBe(403);
 expect(store.save).not.toHaveBeenCalled();expect(store.patch).not.toHaveBeenCalled();
});
test('device tokens can fetch only a due brief and cannot change settings or register another device',async()=>{
 const token=newDeviceToken(),device={id,owner_id:'owner-a',kind:'android',preview:false,enabled:true,token_hash:await deviceDigest(token)} as BriefDevice;
 let enabled=false;const latest=vi.fn(async()=>({id,payload:{content:'私人想法内容'}}));
 const store={token:vi.fn(async digest=>digest===device.token_hash?device:null),settings:async()=>({...defaultSettings,dailyBrief:enabled,briefTime:'00:00'}),latest,patch:vi.fn()} as unknown as BriefStore;
 const auth=vi.fn(async()=>null),handler=createBriefApi({ALLOWED_ORIGIN:origin},auth,store);
 const request=(action:string)=>new Request(origin,{method:'POST',headers:{Authorization:`Bearer ${token}`},body:JSON.stringify({action,deviceId:id,kind:'android'})});
 expect((await handler(request('brief-register'))).status).toBe(403);expect(auth).not.toHaveBeenCalled();
 expect(await (await handler(request('brief-poll'))).json()).toMatchObject({ready:false,enabled:false});expect(latest).not.toHaveBeenCalled();
 enabled=true;const result=await (await handler(request('brief-poll'))).json();expect(result.ready).toBe(true);expect(result.body).not.toContain('私人');expect(result).not.toHaveProperty('content');
 expect((await handler(request('brief-revoke'))).status).toBe(200);expect(store.patch).toHaveBeenCalledWith(id,'owner-a',{enabled:false});
});
test('only returns an opaque market signal for the enrolled Android device, never accepts owner from input',async()=>{
 const token=newDeviceToken(),market=vi.fn().mockResolvedValue(id);
 const store={token:async()=>({owner_id:'bound',enabled:true}),settings:async()=>({...defaultSettings,dailyBrief:false}),market} as unknown as BriefStore;
 const r=await createBriefApi({MARKET_ENABLED:'true'},async()=>null,store)(new Request(origin,{method:'POST',headers:{Authorization:'Bearer '+token},body:JSON.stringify({action:'brief-poll',owner_id:'not-bound'})}));
 expect(market).toHaveBeenCalledWith('bound');expect(await r.json()).toMatchObject({marketKey:id});
});
