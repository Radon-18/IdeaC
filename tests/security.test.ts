import { afterEach,expect,test,vi } from 'vitest';
import { resolveConfig } from 'vite';
afterEach(()=>vi.unstubAllEnvs());
test('frontend builds reject provider secrets accidentally given a VITE prefix',async()=>{
 vi.stubEnv('VITE_DEEPSEEK_API_KEY','private-test-value');
 await expect(resolveConfig({},'build').then(()=>undefined)).rejects.toThrow('VITE_DEEPSEEK_API_KEY');
});
test('frontend builds reject Supabase service credentials in the public key slot',async()=>{
 for(const key of ['sb_secret_test-only',`test.${Buffer.from(JSON.stringify({role:'service_role'})).toString('base64url')}.test`]){
  vi.stubEnv('VITE_SUPABASE_ANON_KEY',key);
  await expect(resolveConfig({},'build').then(()=>undefined)).rejects.toThrow('VITE_SUPABASE_ANON_KEY');
 }
});
test('signup is the only new public flag and accepts only an explicit boolean',async()=>{
 vi.stubEnv('VITE_ENABLE_SIGNUP','true');
 await expect(resolveConfig({},'build').then(c=>c.env.VITE_ENABLE_SIGNUP)).resolves.toBe('true');
 vi.stubEnv('VITE_ENABLE_SIGNUP','private-key-placeholder');
 await expect(resolveConfig({},'build').then(()=>undefined)).rejects.toThrow('VITE_ENABLE_SIGNUP');
});
