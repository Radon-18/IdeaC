import {RegistrationPassword} from './mobile/RegistrationPassword';
import {CreditNotice,CreditDetail} from './mobile/CreditNotice';
import {SaveToast} from './mobile/SaveToast';
import { lazy,Suspense,useEffect,useState,useRef } from 'react';
import { useLiveQuery } from 'dexie-react-hooks';
import { useRegisterSW } from 'virtual:pwa-register/react';
import { MessageCircle,ListChecks,Lightbulb,Orbit,FlaskConical,Sun,Settings as SettingsIcon,MoreHorizontal,Plus,Wallet,CloudOff,Cloud as CloudCheck,RefreshCw,Check,AlertTriangle } from 'lucide-react';
import { useAuth,Workspace,useStore } from './state';
import {cloud} from './cloud';
import {MinimalHome} from './components/MinimalHome';
import { Library } from './components/Library';
import { IdeaDetail } from './components/IdeaDetail';
import { Settings } from './components/Settings';
import { Briefs } from './components/Briefs';
import { Flower,Modal,formatDate } from './components/Common';
import { resolveConflict } from './data/database';
import { ofKind,SETTINGS_ID,type RecordEnvelope } from './domain';
import {useNativeShell} from './mobile/platform';
import {AssistantOrb} from './mobile/AssistantOrb';
import {InstallHelp} from './mobile/InstallHelp';
import {Capacitor} from '@capacitor/core';
import {androidBriefs,NativeBriefs,reconcileBriefOwner,checkNativeBrief,syncNativeBriefSchedule} from './mobile/brief-notifications';
import {iosBriefs,onIOSBriefOpen,syncIOSReminder} from './mobile/ios-briefs';
import {checkWebRegistration,activateWebUpdate} from './mobile/web-update';
import {QuickCapture} from './mobile/QuickCapture';
import type {AssistantTab} from './mobile/IdeaAssistant';
const Home=lazy(()=>import('./components/Home').then(m=>({default:m.Home})));
const IdeaAssistant=lazy(()=>import('./mobile/IdeaAssistant').then(m=>({default:m.IdeaAssistant})));
const Lab=lazy(()=>import('./components/Lab').then(m=>({default:m.Lab})));
const classicNavigation=[{id:'home',label:'星图',icon:Orbit},{id:'library',label:'想法库',icon:Lightbulb}];
function SyncPanel({onClose}:{onClose:()=>void}){
 const {db,records,sync,pending,conflicts,syncError,user,online,lastSync,realtime,run}=useStore();const conflictRecords=useLiveQuery(()=>db.conflicts.toArray(),[db],[]);const ops=useLiveQuery(()=>db.outbox.toArray(),[db],[]);
 return <Modal title="数据与同步状态" onClose={onClose} wide><p className="info-banner">{!user?(cloud.client?'本机已保存。云端已配置，请在设置中登录同一个邮箱后同步。':'本机模式：数据保存在当前浏览器，尚未连接云端。'):!online?'离线：修改已进入持久化队列，联网后自动重试。':`${pending} 条待同步 · ${conflicts} 个待处理冲突 · 实时订阅${realtime?'已连接':'重连中'}`}</p><p className="muted">本机保存与云端确认分开记录。实时订阅已连接不代表另一台设备已收到；另一台设备的接收结果需在那台设备核对。</p>{lastSync&&<p>最近云端核对完成：{formatDate(lastSync,{month:'short',day:'numeric',hour:'2-digit',minute:'2-digit',second:'2-digit'})}</p>}{syncError&&<p role="alert" className="error-text">{syncError}</p>}<button className="secondary" disabled={!user||!online} onClick={()=>void sync(true)}><RefreshCw size={17}/>重新同步并核对云端</button>{conflictRecords.map(c=><section className="conflict-card" key={c.id}><h3><AlertTriangle size={19}/>同一记录有两个版本</h3><p>选择后会保留本地历史。若选择本机版本覆盖云端删除标记，将明确恢复该记录。</p><div className="conflict-versions"><div><b>本机内容</b><pre>{JSON.stringify(records.find(r=>r.id===c.id)?.payload,null,2)}</pre></div><div><b>云端内容 · 版本 {c.remote.version}{c.remote.deleted?' · 已删除':''}</b><pre>{JSON.stringify(c.remote.payload,null,2)}</pre></div></div><div className="button-row"><button className="primary" onClick={()=>void run(async()=>{await resolveConflict(db,c.id,'local');await sync(true);})}>确认使用本机内容</button><button className="secondary" onClick={()=>void run(()=>resolveConflict(db,c.id,'remote'))}>确认使用云端内容</button></div></section>)}{ops.filter(o=>o.error).map(o=><p key={o.opId} className="error-text">重试 {o.attempts} 次 · {o.error}</p>)}</Modal>;
}
function FirstUseGuide(){
 const {user,run}=useStore();
 const [hidden,setHidden]=useState(false);
 if(!user||hidden||user.user_metadata?.ideac_intro!==true)return null;
 const dismiss=()=>{
  setHidden(true);
  void run(async()=>{
   const auth=cloud.client!.auth;
   if((await auth.getSession()).data.session?.user.id!==user.id)throw new Error('账号已切换');
   const {error}=await auth.updateUser({data:{ideac_intro:false}});
   if(error)throw new Error('引导状态尚未同步，联网后可重试。');
  });
 };
 return <Modal title="欢迎来到 IdeaC" onClose={dismiss}>
  <p>在首页写下第一条想法，点开条目就能补充细节、记录进展。</p>
  <p>用同一个邮箱登录手机和 iPad，等同步完成就能接着写。</p>
  <p className="muted">自动建议会将相关内容发给 AI，可在设置中关闭。公开搜索和市场追踪由你单独开启。</p>
  <button className="primary" type="button" onClick={dismiss}>知道了</button>
 </Modal>;
}
function Shell({page,setPage}:{page:string;setPage:(page:string)=>void}){
 const [showAccount,setShowAccount]=useState(false);
 const [creditOpen,setCreditOpen]=useState(false);
 const [detailProject,setDetailProject]=useState(false);
 const [captureOpen,setCaptureOpen]=useState(false),[installOpen,setInstallOpen]=useState(false),[updating,setUpdating]=useState(false),[updateError,setUpdateError]=useState('');
 const {marketInbox,db,user,records,pending,conflicts,online,syncing,syncError,lastSync,toast,settings,notify,credit,changeCredit,viewMode,setViewMode}=useStore();const [detail,setDetail]=useState<string|null>(null),[syncOpen,setSyncOpen]=useState(false),[more,setMore]=useState(false),[created,setCreated]=useState<RecordEnvelope<'idea'>|null>(null),[assistant,setAssistant]=useState<{id:string|null;tab:AssistantTab}|null>(null);
 const minimal=viewMode==='minimal',navigation=minimal?[{id:'home',label:'想法库',icon:Lightbulb},{id:'progress',label:'项目进度',icon:ListChecks}]:classicNavigation;
 useEffect(()=>{if(!minimal&&page==='progress')setPage('home');},[minimal,page]);
 const [checkingUpdate,setCheckingUpdate]=useState(false),[updateMessage,setUpdateMessage]=useState('');const updateBusy=useRef(false),resumeAt=useRef(0);
 const {needRefresh:[needRefresh,setNeedRefresh]}=useRegisterSW({onNeedReload:()=>{ /* Explicit update button owns the reload. */ }});
 async function checkUpdate(manual=false){
  if(Capacitor.isNativePlatform()||updateBusy.current)return;
  updateBusy.current=true;if(manual){setCheckingUpdate(true);setUpdateMessage('');}
  try{const registration=await navigator.serviceWorker?.getRegistration();
   if(!registration){if(manual)setUpdateMessage('此页面尚未启用离线更新，请保存内容后重新打开。');return;}
   const result=await checkWebRegistration(registration);
   if(result==='ready')setNeedRefresh(true);
   if(manual)setUpdateMessage(result==='ready'?'':'已检查，当前没有待安装的网页更新。');
  }catch{if(manual)setUpdateMessage('未能检查更新，请确认网络后重试。');}finally{updateBusy.current=false;setCheckingUpdate(false);}
 }
 useEffect(()=>{
  const resume=(event?:Event)=>{
   if(document.hidden||(event as CustomEvent)?.detail===false||Date.now()-resumeAt.current<60000)return;
   resumeAt.current=Date.now();
   if(androidBriefs()&&user)void checkNativeBrief(user.id,true).then(()=>window.dispatchEvent(new Event('ideac:brief-checked'))).catch(()=>{});
   else if(!Capacitor.isNativePlatform())void checkUpdate();
  };
  resume();window.addEventListener('ideac:activity',resume);window.addEventListener('online',resume);window.addEventListener('focus',resume);document.addEventListener('visibilitychange',resume);
  return()=>{window.removeEventListener('ideac:activity',resume);window.removeEventListener('online',resume);window.removeEventListener('focus',resume);document.removeEventListener('visibilitychange',resume);};
 },[user?.id]);
 const reminderSettingsPending=useLiveQuery(()=>db.outbox.where('id').equals(SETTINGS_ID).count(),[db]);
 const reminderSettingsLoaded=records.some(r=>r.id===SETTINGS_ID&&r.kind==='settings'&&!r.deleted);
 useEffect(()=>{
  if(!iosBriefs()||!user||!reminderSettingsLoaded)return;
  const sync=()=>void syncIOSReminder(user.id,settings.briefTime??'21:00',settings.dailyBrief)
   .catch(()=>notify('请在每日简报中检查本机提醒。'));
  sync();
  window.addEventListener('focus',sync);
  return ()=>window.removeEventListener('focus',sync);
 },[user?.id,reminderSettingsLoaded,settings.briefTime,settings.dailyBrief]);
 useEffect(()=>{if(!androidBriefs()||!user||!reminderSettingsLoaded||reminderSettingsPending===undefined)return;void syncNativeBriefSchedule(user.id,settings.briefTime??'21:00',settings.dailyBrief,reminderSettingsPending>0).then(()=>window.dispatchEvent(new Event('ideac:brief-checked'))).catch(()=>notify('定时提醒未能保存，请到每日简报重新检查。'));},[user?.id,reminderSettingsLoaded,reminderSettingsPending,settings.briefTime,settings.dailyBrief]);
 useEffect(()=>{
  const open=()=>{setAssistant(null);setDetail(null);setMore(false);setPage('briefs');};
  if(iosBriefs()){
   const subscription=onIOSBriefOpen(open);
   return ()=>{void subscription.then(listener=>listener.remove());};
  }
  const message=(e:MessageEvent)=>{if(e.data?.type==='ideac:open-briefs')open();};
  const resume=()=>{if(androidBriefs())void NativeBriefs.pendingOpen().then(v=>{if(v.open)open();}).catch(()=>{});};
  navigator.serviceWorker?.addEventListener('message',message);window.addEventListener('ideac:activity',resume);resume();
  return()=>{navigator.serviceWorker?.removeEventListener('message',message);window.removeEventListener('ideac:activity',resume);};
 },[setPage]);
 useNativeShell(()=>{if(page!=='home'){navigate('home');return true;}return false;},()=>{if(installOpen){setInstallOpen(false);return true;}if(assistant){setAssistant(null);return true;}if(more){setMore(false);return true;}return false;});
 const unread=marketInbox.length+ofKind(records,'notice').filter(r=>!r.deleted&&!r.payload.read).length;
 useEffect(()=>{const key=(e:KeyboardEvent)=>{if(e.key==='Escape')setMore(false);};window.addEventListener('keydown',key);return()=>window.removeEventListener('keydown',key);},[]);
 function openCredit(){changeCredit('read');setMore(false);setCreditOpen(true);}
 function handleCreated(idea:RecordEnvelope<'idea'>){setCreated(idea);setCaptureOpen(false);openDetail(idea.id);}
 function openDetail(id:string,project=false){setDetailProject(project);setAssistant(null);setDetail(id);window.dispatchEvent(new Event('ideac:dismiss',{cancelable:true}));}
 function openAssistant(id:string|null,tab:AssistantTab){setDetail(null);setAssistant({id,tab});window.dispatchEvent(new Event('ideac:dismiss',{cancelable:true}));}
 function navigate(p:string,account=false){setShowAccount(account);setMore(false);if(p==='lab'){setAssistant({id:null,tab:'discuss'});return;}setPage(p);window.scrollTo({top:0,behavior:'instant'});}
 const syncLabel=!online?'离线 · 本机已保存':conflicts?`${conflicts} 个同步冲突`:syncError?'同步失败 · 查看详情':syncing?'正在同步…':!user?(cloud.client?'未登录 · 本机已保存':'本机空间'):pending?`${pending} 条待同步`:lastSync?'云端已确认':'等待云端核对';
 return <div className={`ideac-shell ${page==='home'&&!minimal?'at-home':'at-page'} ${minimal?'minimal-mode':''} ${settings.reducedMotion?'reduce-motion':''}`}>
  <a href="#main" className="skip-link">跳到主要内容</a>
  <header className="ideac-header"><button className="ideac-brand" onClick={()=>navigate('home')} aria-label="IdeaC 首页"><Flower size={35}/><span>IdeaC</span></button>
   <nav className="ideac-navigation" aria-label="主导航">{navigation.map(({id,label,icon:Icon})=><button key={id} className={page===id?'active':''} onClick={()=>navigate(id)}><Icon size={16}/>{label}</button>)}</nav>
   <div className="ideac-header-actions">{minimal&&<button className="minimal-ai" aria-label="AI 助手" onClick={()=>openAssistant(null,'discuss')}><MessageCircle size={19}/><span>AI</span></button>}<button className={`sync-chip ${conflicts||syncError?'has-error':''}`} aria-label={`同步状态：${syncLabel}`} onClick={()=>setSyncOpen(true)}>{syncing?<RefreshCw className="spin" size={16}/>:user&&online?<CloudCheck size={17}/>:<CloudOff size={17}/>}<span>{syncLabel}</span></button><button className="more-trigger" aria-label="更多功能" aria-expanded={more} aria-controls={more?'app-more':undefined} onClick={()=>setMore(!more)}><MoreHorizontal size={23}/>{(unread>0||credit.unread)&&<i aria-label={credit.unread?'AI 余额有未读提醒':'有未读消息'}/>}</button></div>
   {more&&<><button className="more-dismiss" aria-label="关闭更多功能" onClick={()=>setMore(false)}/><div className="more-menu" id="app-more" role="group" aria-label="更多功能"><button onClick={()=>{setViewMode(minimal?'classic':'minimal');navigate('home');}}>{minimal?<Orbit size={18}/>:<ListChecks size={18}/ >}{minimal?'切换到星图':'切换到极简'}</button>{minimal&&<><button onClick={()=>navigate('library')}><Lightbulb size={18}/>筛选与整理</button><button onClick={()=>setSyncOpen(true)}><CloudCheck size={18}/>同步状态</button></>}<button onClick={()=>navigate('briefs')}><Sun size={18}/>每日简报{unread>0&&<small>{unread}</small>}</button><button onClick={()=>{setMore(false);setPage('lab');}}><FlaskConical size={18}/>研究任务</button>{!Capacitor.isNativePlatform()&&<button onClick={()=>{setMore(false);setInstallOpen(true);}}><Plus size={18}/>安装到主屏幕</button>}<button onClick={openCredit}><Wallet size={18}/>AI 余额{credit.unread&&<span className="credit-dot" aria-label="余额未读提醒"/>}</button><button onClick={()=>navigate('settings')}><SettingsIcon size={18}/>设置</button>{!Capacitor.isNativePlatform()&&<button disabled={checkingUpdate} onClick={()=>{setMore(false);void checkUpdate(true);}}><RefreshCw size={18}/>{checkingUpdate?'正在检查更新…':'检查网页更新'}</button>}</div></>}

  </header>
  <FirstUseGuide/>
  <main id="main" className={page==='home'&&!minimal?'space-main':'page-main'}>
   {needRefresh&&<div className="update-banner" role="status"><span>{updateError||"新版本已准备好"}</span><button className="text-button" disabled={updating} onClick={()=>{setUpdating(true);setUpdateError('');void activateWebUpdate(navigator.serviceWorker,()=>location.reload()).catch(()=>{setUpdating(false);setUpdateError('更新未完成，请重试');});}}>{updating?'更新中…':'重新加载更新'}</button><button className="text-button" disabled={updating} onClick={()=>setNeedRefresh(false)}>稍后</button></div>}
   {!needRefresh&&updateMessage&&<div className="update-banner" role="status"><span>{updateMessage}</span><button className="text-button" onClick={()=>setUpdateMessage('')}>知道了</button></div>}
   <div key={page} className="page-transition">{minimal&&(page==='home'||page==='progress')?<MinimalHome progress={page==='progress'} onOpen={openDetail} onProject={id=>openDetail(id,true)} onCreated={handleCreated} onManage={()=>navigate('library')}/>:page==='home'?<Suspense fallback={<p role="status">正在打开星图…</p>}><Home onProject={id=>openDetail(id,true)} onOpen={openDetail} onCreated={handleCreated} onAssistant={openAssistant}/></Suspense>:page==='library'?<Library initialQuery={''} onOpen={openDetail}/>:page==='lab'?<Suspense fallback={<p role="status">正在打开研究室…</p>}><Lab onOpen={openDetail} onSignIn={()=>navigate('settings',true)}/></Suspense>:page==='briefs'?<Briefs onOpen={openDetail} onSettings={()=>navigate('settings',true)}/>:<Settings showAccount={showAccount} key={user?.id??'local'}/>}</div>

  </main>
  {!minimal&&<AssistantOrb entryKey={page} created={created} hidden={!!assistant||!!detail||syncOpen||more||captureOpen||installOpen||creditOpen} onAssistant={openAssistant} onOpen={openDetail} onSettings={()=>navigate('settings')}/>}

  {page!=='home'&&<button className="floating-capture" aria-label="记下想法" onClick={()=>setCaptureOpen(true)}><Plus size={24}/></button>}
  {installOpen&&<InstallHelp onClose={()=>setInstallOpen(false)}/>}
  {captureOpen&&<QuickCapture onClose={()=>setCaptureOpen(false)} onCreated={handleCreated}/>}
  {assistant&&<Suspense fallback={<p role="status">正在展开想法助手…</p>}><IdeaAssistant key={`${assistant.id}-${assistant.tab}`} ideaId={assistant.id} initialTab={assistant.tab} onFullLab={()=>{setAssistant(null);setPage('lab');}} onClose={()=>setAssistant(null)} onOpen={openDetail}/></Suspense>} {detail&&<IdeaDetail key={detail} initialProject={detailProject} id={detail} onClose={()=>setDetail(null)} onAssistant={openAssistant}/>} {syncOpen&&<SyncPanel onClose={()=>setSyncOpen(false)}/>} <SaveToast/><CreditNotice onOpen={openCredit}/>{creditOpen&&<CreditDetail onClose={()=>setCreditOpen(false)}/>}{toast&&<div className="toast" role="status"><Check size={18}/>{toast}</div>}
 </div>;
}
export default function App(){const {user,ready,error}=useAuth();const [page,setPage]=useState(()=>(['briefs','settings'].includes(new URLSearchParams(location.search).get('view')??'')?new URLSearchParams(location.search).get('view')!:'home'));useEffect(()=>{if(ready)void reconcileBriefOwner(user?.id??null).catch(()=>{});},[ready,user?.id]);if(!ready)return <div className="boot"><Flower size={72}/><p>Idea创造奇迹</p></div>;if(user?.user_metadata?.ideac_needs_password===true)return <RegistrationPassword key={user.id} userId={user.id}/>;return <Workspace key={user?.id??'local'} user={user}>{error&&<div role="alert" className="error-banner">{error}</div>}<Shell page={page} setPage={setPage}/></Workspace>;}

