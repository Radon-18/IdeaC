import {useId,useState} from 'react';
import {Plus,Tags,X} from 'lucide-react';
import {mergeTags} from './capture-text';

export function TagPicker({tags,text,onText,onChange,suggestions=[],compact=false,autoFocus=false}:{tags:string[];text:string;onText:(s:string)=>void;onChange:(tags:string[])=>void;suggestions?:string[];compact?:boolean;autoFocus?:boolean}){
 const id=useId(),[focused,setFocused]=useState(false);
 const choices=mergeTags(suggestions).filter(t=>!tags.includes(t)&&(!text.trim()||t.includes(text.trim()))).slice(0,6);
 function add(value=text){onChange(mergeTags(tags,value));onText('');}
 return <div className={`tag-picker ${compact?'tag-picker-compact':''}`} role="group" aria-label="多选标签" onFocus={()=>setFocused(true)} onBlur={e=>{if(!e.currentTarget.contains(e.relatedTarget))setFocused(false);}}>
  <div className="tag-entry">
   {!compact&&<label className="tag-entry-icon" htmlFor={id} title="标签"><Tags size={16} aria-hidden="true"/></label>}
   {tags.map(tag=><span className="tag-chip" key={tag}>{tag}<button type="button" aria-label={`移除标签：${tag}`} onClick={()=>onChange(tags.filter(t=>t!==tag))}><X size={13}/></button></span>)}
   <input id={id} autoFocus={autoFocus} aria-label="想法标签" value={text} maxLength={3000} placeholder={tags.length?'继续添加…':'添加标签…'} onChange={e=>onText(e.target.value)} onKeyDown={e=>{if(e.nativeEvent.isComposing||e.keyCode===229)return;if(e.key==='Enter'||e.key===','||e.key==='，'){e.preventDefault();add();}}}/>
   {text.trim()&&<button className="tag-add" type="button" aria-label="添加标签" onClick={()=>add()}><Plus size={16}/></button>}
  </div>
  {focused&&choices.length>0&&<div className="tag-suggestions" aria-label="已有标签">{choices.map(tag=><button type="button" key={tag} onMouseDown={event=>event.preventDefault()} onClick={()=>add(tag)}><Plus size={12}/>{tag}</button>)}</div>}
 </div>;
}
