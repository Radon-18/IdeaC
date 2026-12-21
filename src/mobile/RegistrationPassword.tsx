import {useState} from 'react';
import {cloud} from '../cloud';
import {PasswordField} from './PasswordField';
import {loginError,newPasswordError} from './password-auth';

// This flag only resumes the form after verification or reload. It grants no access.
export function RegistrationPassword({userId}:{userId:string}){
 const [password,setPassword]=useState(''),[confirm,setConfirm]=useState('');
 const [busy,setBusy]=useState(false),[error,setError]=useState('');
 async function finish(cancel=false){
  const auth=cloud.client?.auth;
  if(!auth||busy)return;
  const problem=cancel?'':newPasswordError(password,confirm);
  if(problem){setError(problem);return;}
  setError('');setBusy(true);
  try{
   const {data:{session},error:sessionError}=await auth.getSession();
   if(sessionError||session?.user.id!==userId||session.user.user_metadata?.ideac_needs_password!==true){
    setError('登录状态已改变，请重新打开 IdeaC 并验证邮箱。');return;
   }
   const {error}=cancel?await auth.signOut({scope:'local'}):
    await auth.updateUser({password,data:{ideac_needs_password:false}});
   if(error)throw error;
  }catch(e){setError(loginError(e));}finally{setBusy(false);}
 }
 return <main className="registration-finish">
  <form className="panel auth-form" onSubmit={e=>{e.preventDefault();void finish();}}>
   <h1>设置登录密码</h1>
   <p>邮箱已验证。设置密码后就可以登录 IdeaC。</p>
   <PasswordField label="设置密码" autoComplete="new-password" minLength={8} required placeholder="至少 8 位，包含字母和数字" value={password} disabled={busy} onChange={e=>setPassword(e.target.value)}/>
   <PasswordField label="确认密码" autoComplete="new-password" required placeholder="再次输入密码" value={confirm} disabled={busy} onChange={e=>setConfirm(e.target.value)}/>
   {error&&<p className="error-text" role="alert">{error}</p>}
   <button type="submit" className="primary" disabled={busy}>{busy?'正在处理…':'完成注册'}</button>
   <button type="button" className="text-button" disabled={busy} onClick={()=>void finish(true)}>返回登录</button>
  </form>
 </main>;
}
