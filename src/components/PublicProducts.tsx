import {useEffect,useRef,useState} from 'react';
import {ArrowLeft,ArrowUpRight,Globe,Search,RefreshCw} from 'lucide-react';
import {useStore} from '../state';
import {errorMessage,type RecordEnvelope} from '../domain';
import {Modal,formatDate} from './Common';
import {publicProductsResult,type PublicProductsResult} from '../../supabase/functions/_shared/public-products-contract';
import './public-products.css';

export function PublicProducts({idea,open,onClose}:{idea:RecordEnvelope<'idea'>;open:boolean;onClose:()=>void}){
 const {api,user,localAI,online}=useStore();
 const [query,setQuery]=useState(`${idea.payload.title} 类似产品`.slice(0,128));
 const [result,setResult]=useState<PublicProductsResult|null>(null),[resultVersion,setResultVersion]=useState(0);
 const [busy,setBusy]=useState(false),[checking,setChecking]=useState(false),[available,setAvailable]=useState(false),[error,setError]=useState(''),[connection,setConnection]=useState(''),[engine,setEngine]=useState('网页搜索');
 const working=useRef(false),generation=useRef(0),mounted=useRef(false);const connected=!!user||localAI;
 useEffect(()=>{mounted.current=true;return()=>{mounted.current=false;generation.current++;};},[]);
 async function check(){
  const current=++generation.current;setChecking(true);setAvailable(false);setConnection('');
  try{const status=await api('status');if(current!==generation.current||!mounted.current)return;
   const searchReady=status.publicProductsSearch??status.search;setEngine(status.searchProvider==='deepseek'?'DeepSeek 搜索':status.searchProvider==='tavily'?'Tavily 搜索':'网页搜索');
   setConnection(!status.publicProducts?'公开产品查找尚未在此服务上线。':!searchReady?'公开网页搜索尚未连接。':!status.ai?'AI 服务尚未连接，暂时无法比较相似点。':'');
   setAvailable(!!status.publicProducts&&!!searchReady&&!!status.ai);
  }catch(e){if(current===generation.current&&mounted.current)setConnection(errorMessage(e));}
  finally{if(current===generation.current&&mounted.current)setChecking(false);}
 }
 useEffect(()=>{if(open&&connected&&online)void check();else{generation.current++;setChecking(false);setAvailable(false);}return()=>{generation.current++;};},[open,connected,online]);
 async function search(){
  if(working.current||!available||query.trim().length<2)return;working.current=true;setBusy(true);setError('');
  const version=idea.version;
  try{const answer=await api('public-products',{ideaId:idea.id,query:query.trim(),consent:true});const parsed=publicProductsResult.safeParse(answer.products);if(!parsed.success)throw new Error('搜索结果格式异常，请重试。');if(mounted.current){setResult(parsed.data);setResultVersion(version);}}
  catch(e){if(mounted.current)setError(errorMessage(e));}
  finally{working.current=false;if(mounted.current)setBusy(false);}
 }
 if(!open)return null;
 return <Modal title="公开的相似产品" onClose={onClose} sheet wide><div className="public-products">
  <button className="text-button products-back" onClick={onClose}><ArrowLeft size={16}/>返回想法</button>
  <div className="products-intro"><span><Globe size={22}/></span><div><h3>{idea.payload.title}</h3><p>看看已经有人做了什么，寻找能借鉴的地方。</p></div></div>
  <form onSubmit={e=>{e.preventDefault();void search();}} className="products-search">
   <label htmlFor="public-product-query">用于公开搜索的关键词</label>
   <div className="products-query"><Search size={18}/><input id="public-product-query" value={query} maxLength={128} disabled={busy} onChange={e=>setQuery(e.target.value)}/></div>
   <p className="products-disclosure">{engine} · 点击后公开查询这些关键词，AI 结合当前想法比较。每次使用一次每日额度，产生搜索与 AI 用量。</p>
   <button className="primary" disabled={!available||checking||busy||query.trim().length<2||!online} aria-busy={busy} type="submit">{busy?<RefreshCw size={17} className="spin"/>:<Search size={17}/ >}{busy?'正在查找相似产品…':'开始查找'}</button>
  </form>
  {!connected?<p className="info-banner">请先在设置中登录，连接公开搜索服务。</p>:!online?<p className="info-banner">当前离线，联网后即可查找。</p>:checking?<p role="status" className="muted">正在连接搜索服务…</p>:connection&&<div className="info-banner"><p role="status">{connection}</p><button className="text-button" onClick={()=>void check()}>重新检查连接</button></div>}
  {error&&<p className="error-text" role="alert">{error}{result?' 下方仍为上一次的结果。':''}</p>}
  {result&&<section aria-label="公开产品结果" aria-live="polite" className="products-results">
   <header><h3>{result.items.length?`${result.items.length} 条相似来源`:'暂未找到相似产品'}</h3><small>{formatDate(result.checkedAt,{month:'short',day:'numeric',hour:'2-digit',minute:'2-digit'})}</small></header>
   <p className="products-result-query">搜索：{result.query}{resultVersion!==idea.version?' · 想法已修改，可重新查找':''}</p>
   {result.items.map((item,i)=><article className="product-source" key={item.url}>
    <span className="product-index">{String(i+1).padStart(2,'0')}</span><div>
     <a href={item.url} target="_blank" rel="noopener noreferrer"><h4>{item.title}</h4><ArrowUpRight size={17}/></a>
     <small className="product-domain">{new URL(item.url).hostname}</small>
     <p className="product-similarity"><b>相似之处</b>{item.similarity}</p>
     <details className="product-evidence"><summary>查看搜索依据</summary><blockquote>{item.excerpt}</blockquote></details>
    </div>
   </article>)}
   <p className="products-notice">{result.notice}</p>
  </section>}
 </div></Modal>;
}
