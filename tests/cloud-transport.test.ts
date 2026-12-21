import {createClient,type Session} from '@supabase/supabase-js';
import {expect,test,vi} from 'vitest';
import {cloudTransport} from '../src/cloud';
import type {Operation} from '../src/domain';
const id='00000000-0000-4000-8000-000000000001';
const payload={title:'云同步',body:'正文',tags:[],category:'工具',status:'new',position:{x:1,y:2},watch:false};
const op={opId:crypto.randomUUID(),id:crypto.randomUUID(),kind:'idea',payload,baseVersion:0,deleted:false,createdAt:new Date().toISOString(),attempts:0,nextAttemptAt:0} as Operation;
function client(fetcher:typeof fetch){const c=createClient('https://example.test','sb_publishable_test',{global:{fetch:fetcher},auth:{persistSession:false,autoRefreshToken:false,detectSessionInUrl:false}});vi.spyOn(c.auth,'getSession').mockResolvedValue({data:{session:{user:{id},access_token:'fixture-token'} as Session},error:null});return c;}
test('never uploads an old account queue with a switched account session',async()=>{
 const fetcher=vi.fn<typeof fetch>(),c=client(fetcher);vi.mocked(c.auth.getSession).mockResolvedValue({data:{session:{user:{id:'other'},access_token:'other-token'} as Session},error:null});
 await expect(cloudTransport(c,id).push(op)).rejects.toThrow('账号');expect(fetcher).not.toHaveBeenCalled();
});
test('pins the verified JWT even if the SDK session changes before the actual HTTP request',async()=>{
 const fetcher=vi.fn<typeof fetch>().mockImplementation(async(_url,init)=>{expect(new Headers(init?.headers).get('Authorization')).toBe('Bearer fixture-token');return Response.json({status:'applied',record:{...op,version:1,updatedAt:op.createdAt}});});
 const c=client(fetcher);vi.mocked(c.auth.getSession).mockResolvedValueOnce({data:{session:{user:{id},access_token:'fixture-token'} as Session},error:null}).mockResolvedValue({data:{session:{user:{id:'other'},access_token:'other-token'} as Session},error:null});
 expect((await cloudTransport(c,id).push(op)).status).toBe('applied');
});
test('pull paginates beyond 500 records with owner filter and preserves tombstones',async()=>{
 let pages=0;const fetcher=vi.fn<typeof fetch>().mockImplementation(async(url,init)=>{
  const u=new URL(String(url));expect(u.searchParams.get('owner_id')).toBe(`eq.${id}`);expect(new Headers(init?.headers).get('Authorization')).toBe('Bearer fixture-token');
  const n=pages++===0?500:1,start=(pages-1)*500;return Response.json(Array.from({length:n},(_,i)=>({id:`00000000-0000-4000-8000-${String(start+i).padStart(12,'0')}`,kind:'idea',payload,version:1,deleted:start+i===500,created_at:op.createdAt,updated_at:op.createdAt})));
 });const records=await cloudTransport(client(fetcher),id).pull();expect(records).toHaveLength(501);expect(records[500].deleted).toBe(true);expect(pages).toBe(2);
});
test('a failed database request includes HTTP status and stage for retry diagnosis',async()=>{
 const c=client(async()=>Response.json({message:'JWT expired',code:'PGRST303'},{status:401}));
 await expect(cloudTransport(c,id).pull()).rejects.toThrow('401');
});
