import type { Plugin } from 'vite';
// Fail before any browser module is transformed, including local development.
export function publicEnvGuard():Plugin{return {
 name:'idealab-public-env-guard',
 configResolved(config){
  for(const name of Object.keys(config.env)){
   if(name==='VITE_ENABLE_SIGNUP'&&['true','false'].includes(config.env[name]))continue;
   if(name.startsWith('VITE_')&&!['VITE_SUPABASE_URL','VITE_SUPABASE_ANON_KEY'].includes(name))throw new Error(`${name} 不在前端配置白名单中。服务端密钥只能放在 .env.server.local 或 Secrets。`);
  }
  const key=config.env.VITE_SUPABASE_ANON_KEY;
  if(!key)return;
  let allowed=key.startsWith('sb_publishable_');
  if(key.split('.').length===3){try{allowed=JSON.parse(Buffer.from(key.split('.')[1],'base64url').toString('utf8')).role==='anon';}catch{allowed=false;}}
  if(!allowed)throw new Error('VITE_SUPABASE_ANON_KEY 只能填写 publishable 或 anon 公钥，禁止填写服务端密钥。');
 }
};}
