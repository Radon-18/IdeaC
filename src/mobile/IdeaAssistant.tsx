import {AgentSources} from '../components/AgentSources';
import {presentAIText} from '../../supabase/functions/_shared/ai-presentation';
import {startAnalysis} from './assistant-jobs';
import {readTextDraft,storeDraft} from './session-draft';
import {useEffect,useRef,useState} from 'react';
import {Sparkles,Send,Link2,FlaskConical,ChevronDown,ArrowLeft,ArrowUpRight,Plus,History,Lightbulb} from 'lucide-react';
import {useStore} from '../state';
import {ofKind,SETTINGS_ID,errorMessage,relationTypes} from '../domain';
import {Modal,Sources,formatDate} from '../components/Common';
import './idea-assistant.css';

export type AssistantTab='discuss'|'research'|'relations';
export function IdeaAssistant({ideaId,initialTab='discuss',onClose,onOpen,onFullLab}:{ideaId:string|null;initialTab?:AssistantTab;onClose:()=>void;onOpen:(id:string)=>void;onFullLab:()=>void}){
 const {records,settings,user,localAI,api,save,db}=useStore();
 const questionKey=`ideac:question:${db.name}:${ideaId??"all"}`;
 const [tab,setTab]=useState(initialTab),[question,setQuestion]=useState(()=>readTextDraft(questionKey,6000)),[busy,setBusy]=useState(false),[error,setError]=useState(''),[status,setStatus]=useState('');
 const [pending,setPending]=useState<{value:string;before:string[]}|null>(null);const working=useRef(false);
 useEffect(()=>{storeDraft(questionKey,question||pending?.value||null);},[questionKey,question,pending]);
 const ideas=ofKind(records,'idea').filter(r=>!r.deleted),idea=ideas.find(r=>r.id===ideaId);
 const scopedMessages=ofKind(records,'message').filter(r=>!r.deleted&&r.payload.ideaId===ideaId);
 const threads=[...new Set(scopedMessages.slice().sort((a,b)=>b.createdAt.localeCompare(a.createdAt)).map(r=>r.payload.threadId))];
 const [threadId,setThreadId]=useState(()=>threads[0]??crypto.randomUUID());
 const messages=scopedMessages.filter(r=>r.payload.threadId===threadId).sort((a,b)=>a.createdAt.localeCompare(b.createdAt));
 const reports=ofKind(records,'report').filter(r=>!r.deleted&&(!ideaId||r.payload.ideaId===ideaId)).sort((a,b)=>b.createdAt.localeCompare(a.createdAt));
 const relations=ofKind(records,'relation').filter(r=>!r.deleted&&r.payload.state!=='rejected'&&(!ideaId||r.payload.source===ideaId||r.payload.target===ideaId));
 const connected=!!user||localAI;
 const tools=useRef<HTMLDetailsElement>(null),shell=useRef<HTMLDivElement>(null),conversation=useRef<HTMLDivElement>(null);
 useEffect(()=>{if(tab==='discuss'&&conversation.current)conversation.current.scrollTop=conversation.current.scrollHeight;},[messages.length,busy,tab,threadId]);
 useEffect(()=>{
  const viewport=window.visualViewport,dialog=shell.current?.closest('dialog');if(!viewport||!dialog)return;
  const resize=()=>{dialog.style.setProperty('--assistant-view-height',`${viewport.height}px`);dialog.style.setProperty('--assistant-view-top',`${viewport.offsetTop}px`);};
  resize();viewport.addEventListener('resize',resize);viewport.addEventListener('scroll',resize);
  return()=>{viewport.removeEventListener('resize',resize);viewport.removeEventListener('scroll',resize);dialog.style.removeProperty('--assistant-view-height');dialog.style.removeProperty('--assistant-view-top');};
 },[]);
 useEffect(()=>{const outside=(e:PointerEvent)=>{if(tools.current&&!tools.current.contains(e.target as Node))tools.current.open=false;};document.addEventListener('pointerdown',outside,true);return()=>document.removeEventListener('pointerdown',outside,true);},[]);
 function chooseTab(next:AssistantTab){setTab(next);if(tools.current)tools.current.open=false;}
 const consent=connected&&<label className="agent-consent">
  <input type="checkbox" disabled={busy} checked={settings.researchConsent} onChange={e=>{
   const researchConsent=e.currentTarget.checked;
   void perform(async()=>{await save('settings',{...settings,researchConsent},SETTINGS_ID);});
  }}/>
  <span>允许 AI 按需联网<small>对话和研究仅向搜索平台发送关键词，可能消耗额度</small></span>
 </label>;
 const subject=idea?`关于「${idea.payload.title}」`:'结合我最近记录的想法';
 const starters=[
  {label:'给我一个下一步',icon:ArrowUpRight,question:`${subject}，今天先做哪一件事？怎样判断它是否值得继续？`},
  {label:'哪些想法可以结合？',icon:Link2,question:`${subject}，能和哪个历史想法结合？具体怎么做？没有合适的就直说。`},
  {label:'帮我找一个盲点',icon:Lightbulb,question:`${subject}，我可能忽略了什么？给我一个简单的验证办法。`}
 ];
 async function perform(work:()=>Promise<void>){if(working.current)return;working.current=true;setBusy(true);setError('');setStatus('');try{await work();}catch(e){setError(errorMessage(e));}finally{working.current=false;setBusy(false);}}
 async function ask(value=question){if(!value.trim()||!connected||!settings.chat||working.current)return;setPending({value,before:messages.map(m=>m.id)});setQuestion(current=>current===value?'':current);await perform(async()=>{try{await api('chat',{question:value,ideaId,threadId});}catch(e){setQuestion(current=>current||value);throw e;}finally{setPending(null);}});}
 async function enqueue(kind:'research'|'relations'){await perform(async()=>{const result=await startAnalysis(api,kind,ideaId??undefined);setStatus(String(result.message??'任务已提交，结果完成后自动出现在这里。'));});}
 return <Modal title="想法助手" onClose={onClose} sheet wide>
  <div className="idea-assistant" ref={shell}>
  <div className="assistant-toolbar">
   <div className="assistant-context"><Sparkles size={17}/><span>{idea?.payload.title??'全部想法'}</span></div>
   <details className="assistant-tools" ref={tools}><summary>更多<ChevronDown size={16}/></summary><div className="assistant-tools-panel">
    <button disabled={busy} onClick={()=>{setThreadId(crypto.randomUUID());chooseTab('discuss');}}><Plus size={17}/>新对话</button>
    {threads.length>0&&<label className="assistant-thread-picker"><span><History size={16}/>历史对话</span><select aria-label="当前对话" value={threadId} onChange={e=>{setThreadId(e.target.value);chooseTab('discuss');}}>{!threads.includes(threadId)&&<option value={threadId}>新对话</option>}{threads.map(t=><option key={t} value={t}>{scopedMessages.find(m=>m.payload.threadId===t&&m.payload.role==='user')?.payload.content.slice(0,28)??'历史对话'}</option>)}</select></label>}
    <button onClick={()=>chooseTab('relations')}><Link2 size={17}/>历史关联</button>
    <button onClick={()=>chooseTab('research')}><FlaskConical size={17}/>深入研究</button>
    {starters.map(({label,icon:Icon,question:prompt})=><button key={label} disabled={!connected||busy||!settings.chat} onClick={()=>{chooseTab('discuss');void ask(prompt);}}><Icon size={17}/>{label}</button>)}
    <button onClick={onFullLab}><History size={17}/>任务与研究记录</button>
    {consent}
    <p>{localAI?'当前使用本机 AI。':''}{settings.saveAnalysis!==false?'保存后自动给出建议。':'发送问题才调用 AI。'}多步回答可能调用多次 AI。</p>
   </div></details>
  </div>
  {tab!=='discuss'&&<div className="assistant-section-heading"><button onClick={()=>chooseTab('discuss')}><ArrowLeft size={16}/>返回对话</button><strong>{tab==='relations'?'历史关联':'深入研究'}</strong></div>}
  {!connected&&<p className="assistant-connection"><strong>AI 服务尚未连接</strong><span>登录云端账号后即可提问。</span></p>}
  {error&&<p role="alert" className="error-text">{error}</p>}{status&&<p role="status" className="info-banner">{status}</p>}
  <section id={`assistant-${tab}`} className={`assistant-section ${tab==='discuss'?'is-conversation':''}`} aria-label={{discuss:'讨论与分析',relations:'历史关联',research:'深入研究'}[tab]}>
   {tab==='discuss'&&<>
    <div className="assistant-conversation" ref={conversation}>
     {!messages.length&&!pending&&<div className="assistant-welcome"><h3>想聊什么？</h3><p>比如，我这周最值得推进哪件事？</p>{!settings.researchConsent&&consent}</div>}
     <div className="assistant-messages" aria-live="polite">{messages.map(m=><article className={`message ${m.payload.role}`} key={m.id}><div><small>{m.payload.role==='user'?'我':'IdeaC AI'}</small><p className="preserve-text">{m.payload.role==='assistant'?presentAIText(m.payload.content,ideas.map(r=>({id:r.id,title:r.payload.title}))):m.payload.content}</p>{m.payload.citations.map(id=><button className="citation" key={id} onClick={()=>onOpen(id)}>↗ {ideas.find(i=>i.id===id)?.payload.title??'历史想法'}</button>)}{m.payload.role==='assistant'&&<AgentSources sources={m.payload.sources}/>}</div></article>)}{pending&&!messages.some(m=>m.payload.role==='user'&&m.payload.content===pending.value&&!pending.before.includes(m.id))&&<article className="message user"><div><small>我 · 正在发送</small><p className="preserve-text">{pending.value}</p></div></article>}</div>
     {busy&&<p role="status" className="assistant-thinking"><Sparkles size={16}/>正在回复…</p>}
    </div>
    <div className="assistant-input-area"><form className="chat-composer" onSubmit={e=>{e.preventDefault();void ask();}}><textarea aria-label="向 AI 提问" rows={1} placeholder="想聊什么？直接问我…" value={question} maxLength={6000} onChange={e=>{setQuestion(e.target.value);e.currentTarget.style.height='44px';e.currentTarget.style.height=`${Math.min(110,e.currentTarget.scrollHeight)}px`;}} onKeyDown={e=>{if((e.ctrlKey||e.metaKey)&&e.key==='Enter'){e.preventDefault();void ask();}}}/><button className="primary" aria-label="发送问题" disabled={!question.trim()||busy||!connected||!settings.chat}><Send size={18}/><span>发送</span></button></form><small>{settings.chat?'回答仅供参考 · 重要信息请核实':'对话已在设置中关闭'}</small></div>
   </>}

   {tab==='relations'&&<>
    <p>相关想法已经连在星图上，你可以修改或取消。</p><button className="primary" disabled={!connected||busy} onClick={()=>void enqueue('relations')}>发现历史关联</button>
    {relations.length?relations.map(r=><article className="assistant-relation" key={r.id}><div><b>{relationTypes[r.payload.type]}</b><span>{r.payload.origin==='ai'?'AI 建议':'手动关联'}</span></div><p>{r.payload.reason}</p><div className="button-row">{[r.payload.source,r.payload.target].map(id=><button key={id} className="citation" onClick={()=>onOpen(id)}>{ideas.find(i=>i.id===id)?.payload.title??'历史想法'}</button>)}</div>{r.payload.state==='suggested'&&<div className="button-row"><button className="secondary" disabled={busy} onClick={()=>void perform(async()=>{await save('relation',{...r.payload,state:'confirmed'},r.id,false,r.version);})}>确认关联</button><button className="text-button" disabled={busy} onClick={()=>void perform(async()=>{await save('relation',{...r.payload,state:'rejected'},r.id,false,r.version);})}>拒绝关联</button></div>}</article>):<p className="muted">暂时没有合适的关联。</p>}
   </>}
   {tab==='research'&&<>
    <div className="assistant-research-start"><p>查看竞品、实现办法与成本，结论附真实来源。</p>
    {!settings.researchConsent&&consent}
    <button className="primary" disabled={!connected||!ideaId||busy||!settings.researchConsent} onClick={()=>void enqueue('research')}>{reports.length?'重新研究与评估':'开始深入研究'}</button>
    {!ideaId&&<p className="muted">先选中一个想法，再发起研究。</p>}</div>
    {reports.map((r,index)=><details className="assistant-report" key={r.id} open={index===0}><summary>{r.payload.title} · {formatDate(r.createdAt)}</summary>{r.payload.limitations.map((l,i)=><p className="info-banner" key={i}>{l}</p>)}{r.payload.sections.map(s=><section key={s.heading}><h3>{s.heading}</h3><p className="preserve-text">{s.content}</p><small>{s.sourceIds.length?`来源编号：${s.sourceIds.join('、')}`:'推断 / 待验证'}</small></section>)}<Sources sources={r.payload.sources}/></details>)}
   </>}
  </section>
  {busy&&tab!=='discuss'&&<p role="status" className="thinking">正在处理…</p>}
  </div>
 </Modal>;
}
