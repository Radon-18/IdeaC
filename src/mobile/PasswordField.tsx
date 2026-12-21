import {useId,useState,type InputHTMLAttributes} from 'react';
import {Eye,EyeOff} from 'lucide-react';
export function PasswordField({label,...props}:InputHTMLAttributes<HTMLInputElement>&{label:string}){
 const id=useId(),[visible,setVisible]=useState(false);
 return <div className="auth-field"><label htmlFor={id}>{label}</label><div className="password-input"><input {...props} id={id} type={visible?'text':'password'}/><button type="button" aria-label={`${visible?'隐藏':'显示'}${label}`} aria-pressed={visible} disabled={props.disabled} onClick={()=>setVisible(v=>!v)}>{visible?<EyeOff size={18}/>:<Eye size={18}/>}</button></div></div>;
}
