import {useCallback,useEffect,useRef,useState} from 'react';
import {Check,KeyRound,RefreshCw,Wallet} from 'lucide-react';
import {z} from 'zod';
import {useStore} from '../state';
import './community-ai.css';

const count=z.number().int().nonnegative();
const schema=z.object({remaining:count,used:count,limit:count,poolEmpty:z.boolean(),resetAt:z.iso.datetime(),
 poolResetAt:z.iso.datetime(),personalProvider:z.enum(['openai','deepseek']).nullable(),personalUsed:count,personalLimit:count});
const names={deepseek:'DeepSeek · deepseek-flash',openai:'OpenAI · gpt-4.1-mini'};

export function CommunityAI({service,onService}:{service:Record<string,unknown>;onService:(s:Record<string,unknown>)=>void}){
 const {api}=useStore();
 const [busy,setBusy]=useState(false),[error,setError]=useState(''),[note,setNote]=useState('');
 const [provider,setProvider]=useState<'deepseek'|'openai'>('deepseek'),[token,setToken]=useState('');
 const [consent,setConsent]=useState(false),[removing,setRemoving]=useState(false),[editing,setEditing]=useState(false);
 const counter=useRef(0),latest=useRef(api);latest.current=api;
 const parsed=schema.safeParse(service.quota);
 const quota=parsed.success?parsed.data:null,linked=quota?.personalProvider;
 const resetAt=quota?.resetAt,poolResetAt=quota?.poolResetAt;
 const refresh=useCallback(async()=>{
  const id=++counter.current;
  try{
   const result=await latest.current('status');
   if(id===counter.current){onService(result);setError('');}
  }catch{if(id===counter.current)setError('次数刷新失败，请重新检查网络。');}
 },[onService]);
 useEffect(()=>{
  const resume=()=>{if(!document.hidden)void refresh();};
  document.addEventListener('visibilitychange',resume);
  const due=resetAt&&poolResetAt?Math.min(Date.parse(resetAt),Date.parse(poolResetAt)):null;
  const timer=due?window.setTimeout(resume,Math.max(60000,due-Date.now()+1200)):undefined;
  return ()=>{counter.current++;document.removeEventListener('visibilitychange',resume);window.clearTimeout(timer);};
 },[resetAt,poolResetAt,refresh]);
 function clear(){setConsent(false);setToken('');setEditing(false);setRemoving(false);}
 async function change(remove:boolean){
  if(busy||(!remove&&(!consent||!token.trim())))return;
  counter.current++;setBusy(true);setError('');setNote('');
  try{
   const response=remove?await api('ai-key-remove'):await api('ai-key',{key:token.trim(),provider,consent:true});
   if(response.ok!==true)throw new Error();
   clear();setNote(remove?'已移除个人密钥，后续对话使用公共 AI。':'已启用个人密钥。仅主动对话会使用它。');
   await refresh();
  }catch{
   setError(remove?'未确认移除成功，请刷新检查。':'未确认启用成功，请检查密钥、模型列表权限和网络，再刷新状态。');
  }finally{setToken('');setBusy(false);}
 }
 return <section className="panel settings-card full api-balance community-ai" aria-label="公共 AI 服务">
  <div className="section-heading"><h2><Wallet size={18}/>公共 AI 服务</h2>
   <button className="text-button" type="button" onClick={()=>void refresh()} disabled={busy}><RefreshCw size={15}/>刷新次数</button>
  </div>
  {quota?<div className="ai-meter" aria-live="polite">
   <div><span>今日剩余</span><strong>{quota.remaining} / {quota.limit}</strong><span>次</span></div>
   <progress value={quota.remaining} max={quota.limit||1} aria-label="今日剩余次数"/>
   <p>{quota.limit===0?'此账号的每日预算设为 0。':quota.remaining?'个人次数每天 00:00 重置。':'个人次数已用完，明天 00:00 恢复。'}</p>
   <p className={quota.poolEmpty?'ai-paused':''}>{quota.poolEmpty?'共享额度已用完，下一个 08:00 恢复。':'Cloudflare 共享额度每天 08:00 重置。'}</p>
   <small>均为北京时间。多步回答、自动分析和简报可能使用多次，发起调用后即计次。</small>
  </div>:<p className="muted">暂时无法读取次数，请刷新。</p>}
  <p className="muted">{service.ai?'公共文字服务使用 Cloudflare GPT-OSS-20B，所有普通账号共享算力。':'公共 AI 暂未配置。'}额度用完仍可记录、保存和同步想法。</p>
  {linked&&quota&&<div className="ai-personal">
   <b><Check size={16}/>个人对话已启用</b><span>{names[linked]}</span>
   <span>今日还可调用 {Math.max(0,quota.personalLimit-quota.personalUsed)} 次，00:00 重置</span>
   {removing?<div className="button-row"><button type="button" className="text-button" disabled={busy} onClick={()=>void change(true)}>确认移除</button><button className="text-button" type="button" disabled={busy} onClick={()=>setRemoving(false)}>取消</button></div>:
    <button className="text-button" type="button" disabled={busy} onClick={()=>{clear();setRemoving(true);}}>移除密钥</button>}
  </div>}
  <button type="button" className="text-button ai-key-toggle" disabled={busy||!quota} aria-expanded={editing} onClick={()=>{clear();setEditing(!editing);setError('');setNote('');}}>
   <KeyRound size={16}/>{editing?'收起密钥设置':linked?'更换个人密钥':'使用自己的 AI 密钥'}
  </button>
  {editing&&<form className="auth-form ai-key" autoComplete="off" onSubmit={e=>{e.preventDefault();void change(false);}}>
   <label>服务商<select value={provider} disabled={busy} onChange={e=>{setProvider(e.target.value as typeof provider);setToken('');setConsent(false);}}>
    <option value="deepseek">{names.deepseek}</option><option value="openai">{names.openai}</option>
   </select></label>
   <label>API 密钥<input type="password" autoComplete="off" placeholder="sk-…" value={token} disabled={busy} required maxLength={503} onChange={e=>setToken(e.target.value)}/></label>
   <p>验证只查询模型列表。密钥保存在服务端加密库中，同一账号的设备共用。主动对话会将问题和相关想法交给所选服务商，后台任务继续使用公共 AI。</p>
   <label className="ai-consent"><input type="checkbox" checked={consent} disabled={busy} onChange={e=>setConsent(e.target.checked)}/><span>同意用自己的密钥对话，每天最多 10 次模型调用，费用由所选服务商收取。</span></label>
   <button type="submit" className="primary" disabled={busy||!consent||!token.trim()}>{busy?'验证中…':'验证并启用'}</button>
  </form>}
  {note&&<p role="status">{note}</p>}{error&&<p role="alert" className="error-text">{error}</p>}
 </section>;
}
