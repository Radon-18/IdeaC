import {test,expect,vi} from 'vitest';
import {requestCloudApi} from '../src/cloud-api-request';
test('creative research uses its own authenticated function and never falls through to chat',async()=>{
 const request=vi.fn<typeof fetch>(async()=>Response.json({jobs:[]}));
 await requestCloudApi({url:'https://example.supabase.co',key:'public',session:{access_token:'user-token',user:{id:'owner'}},refresh:async()=>null},'creative-status',{ideaId:'idea'},request);
 expect(String(request.mock.calls[0][0])).toBe('https://example.supabase.co/functions/v1/creative-research');
});
