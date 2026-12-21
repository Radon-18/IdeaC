import type {User} from '@supabase/supabase-js';
type SessionReader={getSession:()=>Promise<{data:{session:{user:User}|null};error:{message:string}|null}>};
export function callbackError(url:URL):string|null{
 const hash=new URLSearchParams(url.hash.slice(1)),code=hash.get('error_code')??url.searchParams.get('error_code');
 if(code==='otp_expired')return '邀请或登录链接已过期或已使用。请在设置中使用同一个邮箱重新获取登录邮件。';
 if(code||hash.has('error')||url.searchParams.has('error'))return '登录链接验证失败。请在设置中使用同一个邮箱重新获取登录邮件。';
 return null;
}
export async function readAuthSession(auth:SessionReader){
 try{const {data,error}=await auth.getSession();return {user:data.session?.user??null,error:error?'无法恢复登录，请在设置中重新验证邮箱。':null};}
 catch{return {user:null,error:'网络或登录状态读取失败。本机数据仍保留，请检查网络后重新登录。'};}
}
