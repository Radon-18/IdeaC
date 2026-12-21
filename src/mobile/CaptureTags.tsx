import {useState} from 'react';
import {Tags} from 'lucide-react';
import {TagPicker} from './TagPicker';
import {mergeTags} from './capture-text';
/** Keep selected tags in the draft while the capture area is not being edited. */
export function CaptureTags(props:React.ComponentProps<typeof TagPicker>){
 const [expanded,setExpanded]=useState(false),count=mergeTags(props.tags,props.text).length;
 return <div className={`capture-tags ${expanded?'is-expanded':''}`} onBlur={e=>{if(!e.currentTarget.contains(e.relatedTarget))setExpanded(false);}}>
  {expanded?<TagPicker {...props} compact autoFocus/>:<button type="button" className="capture-tags-summary" aria-label={count?`${count} 个标签`:'添加标签（选填）'} title="添加标签" onClick={()=>setExpanded(true)}><Tags size={17}/>{count>0&&<span>{count}</span>}</button>}
 </div>;
}
