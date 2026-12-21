export function newPasswordError(password:string,confirm:string){
 if(password!==confirm)return '两次输入的密码不一致。';
 if(password.length<6)return '密码至少需要 6 位。';
 if(!/[A-Za-z]/.test(password)||!/[0-9]/.test(password))return '密码需要同时包含字母和数字。';
 return '';
}
// Do not reflect private input from an authentication server error.
export function loginError(error:unknown):string{
 const code=(error as {code?:string}|null)?.code;
 if(code==='signup_disabled'||code==='email_provider_disabled')return '注册尚未开放，请稍后再试。';
 if(code==='email_not_confirmed')return '请先在邮箱中确认注册。';
 if(code==='invalid_credentials')return '邮箱或密码不正确。若尚未设置密码，请先用登录邮件进入账号，再到设置中设置密码。';
 if(code==='weak_password')return '密码不符合账号安全要求，请使用更长、更难猜的密码。';
 if(code==='same_password')return '新密码与当前密码相同，请使用其他密码。';
 if(code==='otp_expired')return '登录链接或验证码已过期或已使用，请获取新的登录邮件。';
 if(code==='reauthentication_needed'||code==='session_not_found'||code==='refresh_token_not_found')return '请先通过一封新的登录邮件重新验证账号，再设置密码。';
 if(code==='over_request_rate_limit'||code==='over_email_send_rate_limit')return '请求过于频繁，请稍后重试。';
 return '登录服务暂未完成操作，请检查网络后重试；也可以使用新的登录邮件。';
}
