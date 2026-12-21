import {useRef,useState} from 'react';
import {Wallet,RefreshCw,ExternalLink} from 'lucide-react';
import {z} from 'zod';
import {useStore} from '../state';
import {errorMessage} from '../domain';

const amount=z.string().max(40).regex(/^-?\d+(?:\.\d+)?$/);
const resultSchema=z.object({available:z.boolean(),checkedAt:z.iso.datetime(),balances:z.array(z.object({currency:z.enum(['CNY','USD']),total:amount,granted:amount,toppedUp:amount})).min(1).max(5)});
export function AIBalance({service,onService}:{service:Record<string,unknown>|null;onService:(value:Record<string,unknown>)=>void}){
 const {user,localEnabled,api,changeCredit}=useStore();const [result,setResult]=useState<z.infer<typeof resultSchema>|null>(null),[busy,setBusy]=useState(false),[error,setError]=useState('');const inFlight=useRef(false);
 async function query(){
  if(inFlight.current)return;changeCredit('read');inFlight.current=true;setBusy(true);setError('');setResult(null);
  try{
   const status=await api('status');onService(status);
   if(status.provider!=='deepseek'||!status.ai)throw new Error('当前服务未连接 DeepSeek，请先检查服务配置。');
   if(status.balance!==true)throw new Error('当前账号的余额查询尚未开通。云端启用后可直接查询，也可先打开官方后台。');
   const parsed=resultSchema.safeParse(await api('balance'));if(!parsed.success)throw new Error('余额响应格式异常，请稍后重试。');setResult(parsed.data);changeCredit('read');
  }catch(e){setError(errorMessage(e));}finally{inFlight.current=false;setBusy(false);}
 }
 if(service?.community===true)return <section className="panel settings-card full api-balance" aria-label="公共 AI 服务">
  <div className="section-heading"><h2><Wallet size={20}/>公共 AI 服务</h2><span>{service.ai?'GPT-OSS-20B':'暂未配置'}</span></div>
  <p className="muted">启用 AI 后，相关想法与偏好会交给 Cloudflare Workers AI 处理。文字服务共用免费额度，额度耗尽后请稍后重试。图片仍可保存，暂不支持自动识别。</p>
  <button type="button" className="text-button" onClick={()=>void api('status').then(onService).catch(()=>setError('服务暂时无法连接'))}>重新检查服务</button>{error&&<p role="alert">{error}</p>}
 </section>;
 return <section className="panel settings-card full api-balance" aria-label="API 余额"><div className="section-heading"><h2><Wallet size={20}/>AI 服务与余额</h2><span className="balance-provider">{service?.ai?`${String(service.provider)} · ${String(service.model??'默认模型')}`:'连接待检查'}</span></div>
  <p className="muted">余额由同一 DeepSeek 账户的所有密钥共享。</p>
  {result&&<div className="balance-result" role="status">{result.balances.map((b,i)=><div className="balance-currency" key={`${b.currency}-${i}`}><span>可用余额 · {b.currency}</span><strong>{b.currency==='CNY'?'¥':'$'}{b.total}</strong><div><span>充值余额 <b>{b.toppedUp}</b></span><span>赠送余额 <b>{b.granted}</b></span></div></div>)}<p>{result.available?'当前余额可用于 API 调用':'当前余额不足以进行 API 调用'}</p><small>查询时间：{new Date(result.checkedAt).toLocaleString('zh-CN',{timeZone:'Asia/Shanghai',hour12:false})}（北京时间）</small></div>}
  {error&&<p className="error-text" role="alert">{error}</p>}
  {!user&&!localEnabled&&<p className="muted">登录你的 IdeaC 账号后可查询。</p>}
  <div className="button-row"><button className="primary" disabled={busy||(!user&&!localEnabled)} aria-busy={busy} onClick={()=>void query()}><RefreshCw size={17} className={busy?'spin':''}/>{busy?'正在查询…':result?'刷新余额':'查看 API 余额'}</button><a className="text-button" href="https://platform.deepseek.com/" target="_blank" rel="noopener noreferrer"><ExternalLink size={16}/>DeepSeek 官方后台</a></div>
  <small className="balance-caption">自动检查与手动刷新均不调用聊天模型。</small>
 </section>;
}
