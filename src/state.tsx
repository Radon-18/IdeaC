import {useMarketInbox,type MarketAlert} from './data/market-inbox';
import {useViewMode} from './mobile/useViewMode';
import type {ViewMode} from './data/view-mode';
import {patchSettings} from './data/settings';
import {creditEvent,type CreditState,type CreditEvent} from './data/credit-alert';
import {useCreditAlert} from './mobile/useCreditAlert';
import {queueInsight} from './data/auto-insight';
import {useAutoInsights} from './mobile/useAutoInsights';
import {applyTheme} from './theme/presets';
import { createContext, useContext, useEffect, useMemo, useRef, useState, type ReactNode } from 'react';
import type { User } from '@supabase/supabase-js';
import { useLiveQuery } from 'dexie-react-hooks';
import { cloud,cloudTransport,callApi } from './cloud';
import { localStatus,localRequest,recoverLocalRequests } from './local-api';
import { LocalDB,saveRecord } from './data/database';
import { SyncEngine } from './data/sync';
import { defaultSettings,SETTINGS_ID,errorMessage,ofKind,type Kind,type Payloads,type RecordEnvelope,type Settings } from './domain';
import {callbackError,readAuthSession} from './mobile/auth-session';

export function useAuth(){
 const [user,setUser]=useState<User|null>(null),[ready,setReady]=useState(!cloud.client),[error,setError]=useState<string|null>(cloud.error);
 useEffect(()=>{const client=cloud.client;if(!client)return;let alive=true,changed=false;const redirectError=callbackError(new URL(location.href));void readAuthSession(client.auth).then(({user,error})=>{if(alive&&!changed){setUser(user);setReady(true);setError(user?null:redirectError??error);}});const {data}=client.auth.onAuthStateChange((_e,session)=>{if(alive){changed=true;setUser(session?.user??null);setReady(true);if(session)setError(null);else if(redirectError)setError(redirectError);}});return()=>{alive=false;data.subscription.unsubscribe();};},[]);
 return {user,ready,error};
}
type State={marketInbox:MarketAlert[];viewMode:ViewMode;setViewMode:(mode:ViewMode)=>boolean;credit:CreditState;changeCredit:(event:CreditEvent)=>void;localAI:boolean;localEnabled:boolean;db:LocalDB;user:User|null;records:RecordEnvelope[];settings:Settings;updateSettings:(patch:Partial<Settings>,base?:Partial<Settings>)=>Promise<void>;pending:number;conflicts:number;online:boolean;syncing:boolean;syncError:string|null;lastSync:string|null;realtime:boolean;toast:string|null;notify:(message:string)=>void;run:(work:()=>Promise<unknown>)=>Promise<void>;sync:(force?:boolean)=>Promise<void>;save:<K extends Kind>(kind:K,payload:Payloads[K],id?:string,deleted?:boolean,expectedVersion?:number,options?:{insightDelayMs?:number})=>Promise<RecordEnvelope<K>>;api:(action:string,data?:Record<string,unknown>)=>Promise<Record<string,unknown>>};
const Context=createContext<State|null>(null);
export function useStore(){const s=useContext(Context);if(!s)throw new Error('Workspace missing');return s;}
export function Workspace({user,children}:{user:User|null;children:ReactNode}){
 const db=useMemo(()=>new LocalDB(user?.id??'local'),[user?.id]);
 const {credit,changeCredit}=useCreditAlert(db.name);
 const {viewMode,setViewMode}=useViewMode();
 const records=useLiveQuery(()=>db.records.toArray(),[db],[]),pending=useLiveQuery(()=>db.outbox.count(),[db],0),conflicts=useLiveQuery(()=>db.conflicts.count(),[db],0);
 const snapshot=useLiveQuery(()=>db.syncMeta.get('state'),[db]);
 const [online,setOnline]=useState(navigator.onLine),[syncing,setSyncing]=useState(false),[runtimeError,setRuntimeError]=useState<string|null>(null),[realtime,setRealtime]=useState(false),[toast,setToast]=useState<string|null>(null);
 const syncError=runtimeError??snapshot?.error??null,lastSync=snapshot?.lastSuccessAt??null;
 const engine=useMemo(()=>cloud.client&&user?new SyncEngine(db,cloudTransport(cloud.client,user.id)):null,[db,user?.id]);
 const localEnabled=__LOCAL_API__&&!user&&!cloud.client;const [localAI,setLocalAI]=useState(false);
 useEffect(()=>{if(!localEnabled)return;let alive=true;const check=async()=>{try{const status=await localStatus();if(alive)setLocalAI(status.ai===true);await recoverLocalRequests(db);}catch{if(alive)setLocalAI(false);}};void check();const timer=setInterval(()=>void check(),15000);return()=>{alive=false;clearInterval(timer);};},[db,localEnabled]);
 const settings=ofKind(records,'settings').find(r=>r.id===SETTINGS_ID&&!r.deleted)?.payload??defaultSettings;
 useEffect(()=>{applyTheme(settings.theme,settings.customTheme);},[settings.theme,settings.customTheme]);
 const notify=(message:string)=>setToast(message);
 async function updateSettings(patch:Partial<Settings>,base?:Partial<Settings>){if(engine&&navigator.onLine)await sync(true);await patchSettings(db,patch,base);if(engine&&navigator.onLine)await sync(true);}
 async function sync(force=false){if(!engine||!navigator.onLine)return;setSyncing(true);setRuntimeError(null);try{await engine.sync(force);}catch(error){setRuntimeError(errorMessage(error));}finally{setSyncing(false);}}
 useEffect(()=>{if(!toast)return;const id=setTimeout(()=>setToast(null),5500);return()=>clearTimeout(id);},[toast]);
 useEffect(()=>{
  let active=true;
  const refresh=()=>{if(active&&!document.hidden)void sync();};const connectivity=()=>{setOnline(navigator.onLine);refresh();};const visibility=()=>{if(!document.hidden)refresh();};
  window.addEventListener('focus',visibility);window.addEventListener('online',connectivity);window.addEventListener('offline',connectivity);document.addEventListener('visibilitychange',visibility);
  const timer=setInterval(refresh,30000);refresh();
  const subscription=cloud.client&&user?cloud.client.channel(`records-${user.id}`).on('postgres_changes',{event:'*',schema:'public',table:'records',filter:`owner_id=eq.${user.id}`},refresh).subscribe(status=>{if(active){setRealtime(status==='SUBSCRIBED');if(status==='SUBSCRIBED')refresh();}}):null;
  return()=>{active=false;clearInterval(timer);window.removeEventListener('focus',visibility);window.removeEventListener('online',connectivity);window.removeEventListener('offline',connectivity);document.removeEventListener('visibilitychange',visibility);if(subscription)void cloud.client?.removeChannel(subscription);};
 // Engine binds one isolated account for this component lifetime.
 // eslint-disable-next-line react-hooks/exhaustive-deps
 },[engine]);
 useEffect(()=>{if(pending&&online){const t=setTimeout(()=>void sync(),400);return()=>clearTimeout(t);}},[pending,online,engine]);
 async function save<K extends Kind>(kind:K,payload:Payloads[K],id?:string,deleted=false,expectedVersion?:number,options?:{insightDelayMs?:number}){const before=id?await db.records.get(id):undefined;const result=await saveRecord(db,kind,payload,id,deleted,expectedVersion??records.find(r=>r.id===id)?.version);if(kind==='idea'&&(settings.saveAnalysis!==false||deleted))try{await queueInsight(db,before as RecordEnvelope<'idea'>|undefined,result as RecordEnvelope<'idea'>,Date.now()+(options?.insightDelayMs??0));}catch{notify('想法已保存，自动建议暂未开始。');}return result;}
 async function run(work:()=>Promise<unknown>){try{await work();}catch(error){notify(errorMessage(error));}}
 async function rawApi(action:string,data:Record<string,unknown>={}){if(!localEnabled&&!user)throw new Error('请先登录账号');if(action==='ai-key'||action==='ai-key-remove'){
   if(!user||localEnabled)throw new Error('请先登录云端账号');
   return callApi(action,data,user.id);
  }
  if(action.startsWith('brief-'))return callApi(action,data,user?.id);if(action.startsWith('creative-')){if(action==='creative-start'){await sync(true);if(await db.outbox.count())throw new Error('请先同步想法，再开始研究。');}return callApi(action,data,user?.id);}if(localEnabled){const result=await localRequest(db,action,action==='vision'?{...data,dailyCalls:settings.dailyCalls,chat:settings.chat}:data);if(action==='status')setLocalAI(result.ai===true);return result;}if(action==='status'||action==='balance'||action==='vision')return callApi(action,data,user?.id);await sync(true);if(await db.outbox.count())throw new Error('请先完成同步并处理冲突，再开始 AI 研究。');try{return await callApi(action,data,user?.id);}finally{await sync();}}
 async function api(action:string,data:Record<string,unknown>={}){
  try{const result=await rawApi(action,data);const event=creditEvent(action,result);if(event)changeCredit(event);return result;}
  catch(error){const event=creditEvent(action,undefined,error);if(event)changeCredit(event);throw error;}
 }
 const [hasInbox,setHasInbox]=useState(false);
 const apiRef=useRef(api);apiRef.current=api;
 useEffect(()=>{
  if(!user&&!localEnabled)return;let active=true,checking=false,last=0;
  const check=async()=>{
   if(!active||document.hidden||!navigator.onLine||checking||Date.now()-last<900000)return;
   checking=true;last=Date.now();
   try{const status=await apiRef.current('status');if(active)setHasInbox(status.marketEnabled===true);if(active&&status.provider==='deepseek'&&status.balance===true)await apiRef.current('balance');}catch{/* Network/auth failures are not low-credit warnings. */}finally{checking=false;}
  };
  const resume=(e:Event)=>{if((e as CustomEvent).detail!==false)void check();};void check();
  window.addEventListener('focus',resume);window.addEventListener('online',resume);window.addEventListener('ideac:activity',resume);document.addEventListener('visibilitychange',resume);
  return()=>{active=false;window.removeEventListener('focus',resume);window.removeEventListener('online',resume);window.removeEventListener('ideac:activity',resume);document.removeEventListener('visibilitychange',resume);};
 },[user?.id,localEnabled]);
 useAutoInsights({db,enabled:settings.saveAnalysis!==false,connected:!!user||localAI,online,api});
 const marketInbox=useMarketInbox(hasInbox?user?.id:undefined,online,api);
 return <Context.Provider value={{marketInbox,viewMode,setViewMode,credit,changeCredit,localAI,localEnabled,db,user,records,settings,updateSettings,pending,conflicts,online,syncing,syncError,lastSync,realtime,toast,notify,run,sync,save,api}}>{children}</Context.Provider>;
}
