import {PasswordField} from './PasswordField';
import {useState} from 'react';
import {Mail,LockKeyhole} from 'lucide-react';
import {cloud} from '../cloud';
import {sendLoginCode,verifyLoginCode,registerEmail,verifyRegistration} from './email-auth';
import {LoginPersistence} from './LoginPersistence';
import {loginError} from './password-auth';

type Mode='email'|'password'|'signup';
export function AccountAccess(){
 const [email,setEmail]=useState(''),[token,setToken]=useState(''),[password,setPassword]=useState('');
 const [mode,setMode]=useState<Mode>('email'),[sent,setSent]=useState(false),[busy,setBusy]=useState(false),[error,setError]=useState('');
 const signup=mode==='signup',open=import.meta.env.VITE_ENABLE_SIGNUP==='true';
 const action=mode==='password'?'登录':signup?(sent?'验证邮箱':'获取验证码'):(sent?'验证并登录':'发送登录邮件');
 async function submit(){
  if(!cloud.client||busy||(signup&&!open))return;
  setBusy(true);setError('');
  const auth=cloud.client.auth;
  try{
   if(mode==='password'){
    const {error}=await auth.signInWithPassword({email:email.trim(),password});
    if(error)throw error;
    setPassword('');
   }else if(sent){
    await (signup?verifyRegistration:verifyLoginCode)(auth,email,token);
   }else{
    if(signup)await registerEmail(auth,email,open);
    else await sendLoginCode(auth,email);
    setSent(true);
   }
  }catch(e){setError(loginError(e));}finally{setBusy(false);}
 }
 function choose(next:Mode){setMode(next);setError('');setPassword('');setToken('');setSent(false);}
 return <div className="account-access">
  <div className="auth-tabs" role="group" aria-label="登录方式">
   <button type="button" className="secondary" aria-pressed={mode==='email'} disabled={busy} onClick={()=>choose('email')}>邮件登录</button>
   <button type="button" className="secondary" aria-pressed={mode==='password'} disabled={busy} onClick={()=>choose('password')}>密码登录</button>
   <button type="button" className="secondary" aria-pressed={signup} disabled={busy} onClick={()=>choose('signup')}>注册账号</button>
  </div>
  {signup&&!open?<p role="status">注册暂未开放。已有账号可继续登录。</p>:
   <form className="auth-form" onSubmit={e=>{e.preventDefault();void submit();}}>
    <label>邮箱<input type="email" autoComplete="username" required readOnly={sent||busy} value={email} onChange={e=>setEmail(e.target.value)} placeholder="你的私人邮箱"/></label>
    {mode==='password'&&<PasswordField label="密码" placeholder="输入你的登录密码" autoComplete="current-password" required disabled={busy} value={password} onChange={e=>setPassword(e.target.value)}/>}
    {sent&&<>
     <p role="status">{signup?'验证邮件已发送。':'登录邮件已请求。'}请输入最新验证码。</p>
     <label>邮箱验证码<input inputMode="numeric" autoComplete="one-time-code" pattern="[0-9]{6,8}" minLength={6} maxLength={8} required value={token} onChange={e=>setToken(e.target.value.replace(/\D/g,''))}/></label>
     <details className="login-help"><summary>邮件里没有验证码？</summary><p>可以点击邮件中的链接完成验证。如果在其他浏览器打开，请回到当前设备重新登录。</p></details>
    </>}
    <button className="primary" disabled={busy}>{mode==='password'?<LockKeyhole size={17}/>:<Mail size={17}/>} {busy?'正在处理…':action}</button>
    {sent&&<button type="button" className="text-button" disabled={busy} onClick={()=>choose(mode)}>更换邮箱或重新发送</button>}
    {mode==='password'&&<button type="button" className="text-button" disabled={busy} onClick={()=>choose('email')}>忘记密码？用邮箱找回</button>}
    {error&&<p role="alert" className="error-text">{error}</p>}
   </form>}
  <details className="login-help"><summary>关于登录与同步</summary><LoginPersistence/></details>
 </div>;
}
