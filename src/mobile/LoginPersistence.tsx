import {Capacitor} from '@capacitor/core';
import {useState} from 'react';
import {canSaveLogin} from './login-storage';
export function LoginPersistence(){
 const native=Capacitor.isNativePlatform();const [available]=useState(()=>native||canSaveLogin());
 if(native)return <p className="muted">登录会话保存在此 App 的原生存储中，关闭 App 不会主动退出账号。卸载或清除应用数据会移除登录。</p>;
 return <>{!available&&<p role="alert" className="error-text">当前浏览器无法保存登录，关闭后可能需要重登。请允许站点存储，并在普通浏览器标签页中使用 IdeaC；不要清除已有站点数据。</p>}<p className="muted">登录保存在当前浏览器或 App 中。请固定使用同一个入口；邮件内置浏览器、其他浏览器和桌面 App 可能不共享登录。无痕模式或自动清理站点数据也会使登录丢失。</p></>;
}
