import {TagPicker} from './TagPicker';
import {captureText,mergeTags} from './capture-text';
import {useEffect,useState} from 'react';
import {Modal} from '../components/Common';
import {useStore} from '../state';
import {ofKind,type RecordEnvelope} from '../domain';
import {nextPosition} from '../space/model';
import {readTextDraft,storeTextDraft as storeDraft} from './session-draft';

export function QuickCapture({onClose,onCreated}:{onClose:()=>void;onCreated:(idea:RecordEnvelope<'idea'>)=>void}){
 const {db,records,save,run}=useStore(),key=`ideac:quick-sheet:${db.name}`;
 const [text,setText]=useState(()=>readTextDraft(key,60000)),[tags,setTags]=useState(()=>mergeTags([],readTextDraft(`${key}:tags`,3000))),[tagText,setTagText]=useState(''),[busy,setBusy]=useState(false);
 useEffect(()=>{storeDraft(key,text||null);storeDraft(`${key}:tags`,[...tags,tagText].filter(Boolean).join(',')||null);},[key,text,tags,tagText]);
 async function submit(){if(busy||!text.trim())return;setBusy(true);await run(async()=>{
  const content=captureText(text),idea=await save('idea',{...content,tags:mergeTags(tags,tagText),category:'未分类',status:'new',position:nextPosition(ofKind(records,'idea').filter(r=>!r.deleted).length),watch:false});
  storeDraft(key,null);storeDraft(`${key}:tags`,null);onClose();onCreated(idea);
 });setBusy(false);}
 return <Modal title="记下想法" onClose={onClose}><form className="form-stack" onSubmit={e=>{e.preventDefault();void submit();}}><label>此刻的想法<textarea aria-label="快速记录" rows={5} maxLength={60000} autoFocus value={text} onChange={e=>setText(e.target.value)} placeholder="一个念头，一个问题…"/></label><TagPicker tags={tags} text={tagText} onText={setTagText} onChange={setTags} suggestions={ofKind(records,'idea').filter(r=>!r.deleted).flatMap(r=>r.payload.tags)}/><button className="primary" disabled={busy||!text.trim()}>{busy?'正在保存…':'保存想法'}</button></form></Modal>;
}
