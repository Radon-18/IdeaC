import {useState} from 'react';
import {Check,LockKeyhole} from 'lucide-react';
import {cloud} from '../cloud';
import {loginError,newPasswordError} from './password-auth';
import {PasswordField} from './PasswordField';
export function PasswordSettings(){
 const [password,setPassword]=useState(''),[confirm,setConfirm]=useState(''),[busy,setBusy]=useState(false),[error,setError]=useState(''),[saved,setSaved]=useState(false);
 async function submit(){
  if(!cloud.client||busy)return;setError('');setSaved(false);
  const invalid=newPasswordError(password,confirm);if(invalid){setError(invalid);return;}
  setBusy(true);
  try{const {error}=await cloud.client.auth.updateUser({password});if(error)throw error;setPassword('');setConfirm('');setSaved(true);}
  catch(e){setError(loginError(e));}finally{setBusy(false);}
 }
 return <details className="password-settings"><summary>设置或修改登录密码</summary><form className="auth-form" noValidate onSubmit={e=>{e.preventDefault();void submit();}}><p className="auth-description">用同一邮箱和密码，登录手机与 iPad。</p><PasswordField label="新密码" autoComplete="new-password" required minLength={6} placeholder="至少 6 位，包含字母和数字" aria-describedby="new-password-hint" disabled={busy} value={password} onChange={e=>{setPassword(e.target.value);setSaved(false);setError('');}}/><small id="new-password-hint">至少 6 位，包含字母和数字，无需特殊符号。</small><PasswordField label="再次输入新密码" autoComplete="new-password" required minLength={6} placeholder="再输入一次新密码" disabled={busy} value={confirm} onChange={e=>{setConfirm(e.target.value);setSaved(false);setError('');}}/><button className="primary" disabled={busy}><LockKeyhole size={17}/>{busy?'正在保存…':'保存登录密码'}</button>{error&&<p role="alert" className="error-text">{error}</p>}{saved&&<p role="status" className="auth-success"><Check size={17}/>密码已保存。手机与 iPad 可用同一邮箱登录。</p>}</form></details>;
}
