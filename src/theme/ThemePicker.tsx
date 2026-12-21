import {useEffect,useRef,useState,type CSSProperties} from 'react';
import {Check,Palette,SlidersHorizontal} from 'lucide-react';
import {useStore} from '../state';
import {errorMessage} from '../domain';
import {themes,themeFor,defaultCustom,type CustomTheme,type ThemeId} from './presets';
import {validColor} from './colors';
export function ThemePicker(){
 const {settings,updateSettings,user}=useStore();
 const [busy,setBusy]=useState(false),[error,setError]=useState(''),[saved,setSaved]=useState('');
 const [draft,setDraft]=useState<CustomTheme>(settings.customTheme??defaultCustom),[dirty,setDirty]=useState(false);
 const base=useRef(settings.customTheme);
 useEffect(()=>{if(!dirty){setDraft(settings.customTheme??defaultCustom);base.current=settings.customTheme;}},[settings.customTheme,dirty]);
 const preview=themeFor('custom',validColor(draft.color)&&validColor(draft.background)?draft:defaultCustom);
 const changedElsewhere=dirty&&JSON.stringify(base.current)!==JSON.stringify(settings.customTheme);
 function edit(key:keyof CustomTheme,value:string){setDraft(d=>({...d,[key]:value}));setDirty(true);setError('');setSaved('');}
 async function select(id:ThemeId){if(busy)return;setBusy(true);setError('');setSaved('');try{await updateSettings({theme:id});setSaved(`已应用${themeFor(id).name}主题`);}catch(e){setError(errorMessage(e));}finally{setBusy(false);}}
 async function saveCustom(){
  if(busy)return;
  if(!validColor(draft.color)||!validColor(draft.background)){setError('请输入完整的六位色号，例如 #4D83D1。');return;}
  setBusy(true);setError('');setSaved('');
  try{const value={color:draft.color.toLowerCase(),background:draft.background.toLowerCase()};await updateSettings({theme:'custom',customTheme:value},{customTheme:base.current});base.current=value;setDraft(value);setDirty(false);setSaved('自定义配色已应用，星图也会一起改变。');}catch(e){setError(errorMessage(e));}finally{setBusy(false);}
 }
 return <section className="panel settings-card full theme-card">
  <div className="theme-heading"><div><h2><Palette size={21}/>外观主题</h2><p>沉稳、明亮或温柔，选一种属于你的颜色。</p></div><small>{user?'随账号同步':'保存在此设备'}</small></div>
  <div className="theme-options" role="group" aria-label="选择外观主题">{(Object.keys(themes) as (keyof typeof themes)[]).map(id=>{
   const t=themes[id],active=(settings.theme??'mist')===id;
   return <button key={id} type="button" aria-pressed={active} aria-label={`${t.name}主题`} disabled={busy} style={{'--swatch-bg':t.bg,'--swatch-ink':t.ink,'--swatch-accent':t.accent,'--swatch-glow':t.glow,'--swatch-glow2':t.glow2} as CSSProperties} className="theme-option" onClick={()=>void select(id)}>
    <span className="theme-swatch" aria-hidden="true"><i/><i/><i/><span>✦</span><span>✧</span><b>{t.mode==='dark'?'深色':'浅色'}</b></span><span className="theme-option-title">{t.name}{active&&<Check size={17}/>}</span><small>{t.note}</small>
   </button>;
  })}</div>
  <form className="custom-theme" noValidate onSubmit={e=>{e.preventDefault();void saveCustom();}}>
   <div className="custom-theme-heading"><h3><SlidersHorizontal size={18}/>自定义配色</h3>{settings.theme==='custom'&&<span><Check size={14}/>使用中</span>}</div>
   <div className="custom-theme-grid"><div className="custom-theme-controls">
    {([['color','主色'],['background','背景色']] as const).map(([key,label])=><div key={key} className="custom-color-row"><label htmlFor={`theme-${key}`}>{label}</label><div><input type="color" id={`theme-${key}`} aria-label={`选择${label}`} value={validColor(draft[key])?draft[key]:defaultCustom[key]} disabled={busy} onChange={e=>edit(key,e.target.value)}/><input type="text" aria-label={`${label}色号`} value={draft[key]} maxLength={7} autoComplete="off" spellCheck={false} disabled={busy} onChange={e=>edit(key,e.target.value)} placeholder="#4D83D1"/></div></div>)}
    <div className="custom-background-shortcuts"><span>快速选底色</span><button type="button" disabled={busy} onClick={()=>edit('background','#f6f8fc')}>浅色</button><button type="button" disabled={busy} onClick={()=>edit('background','#101b2e')}>深色</button></div>
   </div><div className="custom-theme-preview" aria-label="自定义颜色预览" style={{background:preview.bg,color:preview.ink,borderColor:preview.line,'--preview-accent':preview.accent} as CSSProperties}><div className="preview-stars" aria-hidden="true">✦ <span>✧</span></div><b>你的想法，自有引力。</b><span className="preview-note" style={{color:preview.muted}}>界面与星图，一起换色</span><span className="preview-action" style={{background:preview.accent,color:preview.onAccent}}>记录灵感</span></div></div>
   {changedElsewhere&&<p className="info-banner">另一处已更新自定义配色，当前草稿已保留。<button type="button" className="text-button" onClick={()=>{setDraft(settings.customTheme??defaultCustom);base.current=settings.customTheme;setDirty(false);setError('');}}>使用最新配色</button></p>}
   <div className="custom-theme-footer"><small>文字会自动适配深浅，单独设置的星星颜色会保留。</small><button className="primary" disabled={busy}>{busy?'正在保存…':'应用自定义配色'}</button></div>
  </form>
  {saved&&<p role="status" className="theme-save-status">{saved}</p>}{error&&<p role="alert" className="error-text">{error}</p>}
 </section>;
}
