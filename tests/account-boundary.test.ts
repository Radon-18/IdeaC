import {test,expect,vi} from 'vitest';
import {registerEmail,verifyRegistration} from '../src/mobile/email-auth';
import {aiEnvironment,AIProvider,aiConfiguration} from '../supabase/functions/_shared/providers';
import {publicSearchProvider} from '../supabase/functions/_shared/public-search';
import {CreativeStore} from '../supabase/functions/_shared/creative-research-store';
import type {CreativeJob} from '../supabase/functions/_shared/creative-research-engine';
test('a rate-limited job on the existing cloud schema ends with a retryable message if defer is absent',async()=>{
 const rpc=vi.fn().mockResolvedValueOnce({error:{code:'PGRST202',message:'public.defer_creative missing'}}).mockResolvedValueOnce({error:null});
 const ledger=new CreativeStore({rpc} as never).ledger({id:'job',lease_token:'lease'} as CreativeJob);
 await ledger.defer!();
 expect(rpc).toHaveBeenLastCalledWith('fail_creative_research',{p_job:'job',p_lease:'lease',p_error:expect.stringContaining('限流')});
 rpc.mockResolvedValueOnce({error:{code:'42501',message:'permission denied'}});
 await expect(ledger.defer!()).rejects.toThrow('permission denied');
 expect(rpc).toHaveBeenCalledTimes(3);
});
test('registration first sends an email code without submitting a password, and enforces the closed gate',async()=>{
 const auth={signInWithOtp:vi.fn().mockResolvedValue({error:null}),verifyOtp:vi.fn().mockResolvedValue({error:null})};
 await expect(registerEmail(auth,'a@test.com',false)).rejects.toThrow('开放');
 expect(auth.signInWithOtp).not.toHaveBeenCalled();
 await registerEmail(auth,' a@test.com ',true);
 expect(auth.signInWithOtp).toHaveBeenCalledWith({email:'a@test.com',options:{shouldCreateUser:true,data:{ideac_intro:true,ideac_needs_password:true}}});
 await verifyRegistration(auth,'a@test.com','12345678');
 expect(auth.verifyOtp).toHaveBeenCalledWith({email:'a@test.com',token:'12345678',type:'email'});
});
const config={PRIVATE_AI_OWNER_ID:'owner',DEEPSEEK_API_KEY:'private',GITHUB_TOKEN:'secret',TAVILY_API_KEY:'search',AI_BASE_URL:'https://api.deepseek.com',BALANCE_VIEWER_ID:'other'};
test('unconfigured or duplicated public keys never fall back to owner or search credentials',()=>{
 expect(aiConfiguration(aiEnvironment(config,'owner')).key).toBe('private');
 for(const id of ['','other','guest']) {
 const env=aiEnvironment({...config,PUBLIC_AI_TOKEN:'private',PUBLIC_AI_ACCOUNT:'a'.repeat(32)},id);
 expect(aiConfiguration(env).configured).toBe(false);
 expect(env.GITHUB_TOKEN).toBeUndefined();expect(publicSearchProvider(env)).toBeFalsy();expect(env.BALANCE_VIEWER_ID).toBeUndefined();
 }
 expect(aiConfiguration(aiEnvironment({DEEPSEEK_API_KEY:'private'},'owner')).configured).toBe(false);
});
test('public provider pins model and endpoint even on rate limit, never retries with owner billing',async()=>{
 const request=vi.fn().mockResolvedValue(new Response('',{status:429}));
 const client=new AIProvider(aiEnvironment({...config,PUBLIC_AI_TOKEN:'community',PUBLIC_AI_ACCOUNT:'b'.repeat(32)},'guest'),request);
 await expect(client.complete('test','input','untrusted-model')).rejects.toThrow('429');
 expect(request).toHaveBeenCalledTimes(1);
 const [url,init]=request.mock.calls[0];expect(url).toContain('https://api.cloudflare.com/client/v4/accounts/');expect(init.headers.Authorization).toBe('Bearer community');
 expect(JSON.parse(init.body).model).not.toBe('untrusted-model');
});
test('public model is current, cannot consume paid-only account features or owner key without opt in',()=>{
 const client=aiConfiguration(aiEnvironment({...config,PUBLIC_AI_TOKEN:'community',PUBLIC_AI_ACCOUNT:'a'.repeat(32)},'new'));
 expect(client.model).toBe('@cf/openai/gpt-oss-20b');expect(client.key).toBe('community');
});
test('balance permissions alone do not grant access to private inference',()=>{
 expect(aiConfiguration(aiEnvironment({BALANCE_VIEWER_ID:'viewer',DEEPSEEK_API_KEY:'personal'},'viewer')).configured).toBe(false);
});
