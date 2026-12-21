import type {SupabaseClient} from '@supabase/supabase-js';
type Auth=SupabaseClient['auth'];
export async function sendLoginCode(auth:Pick<Auth,'signInWithOtp'>,email:string){
 const {error}=await auth.signInWithOtp({email:email.trim(),options:{shouldCreateUser:false}});if(error)throw error;
}
export async function verifyLoginCode(auth:Pick<Auth,'verifyOtp'>,email:string,token:string){
 if(!/^\d{6,8}$/.test(token.trim()))throw new Error('请输入邮件中的完整数字验证码');
 const {error}=await auth.verifyOtp({email:email.trim(),token:token.trim(),type:'email'});if(error)throw error;
}
export async function registerEmail(auth:Pick<Auth,'signInWithOtp'>,email:string,enabled:boolean){
 if(!enabled)throw new Error('注册尚未开放');
 const {error}=await auth.signInWithOtp({
  email:email.trim(),options:{shouldCreateUser:true,data:{ideac_intro:true,ideac_needs_password:true}}
 });
 if(error)throw error;
}
export const verifyRegistration=verifyLoginCode;
