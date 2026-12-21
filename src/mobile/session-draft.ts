import {payloadSchemas,type Idea,type RecordEnvelope} from '../domain';
export function readEditDraft(key:string,current?:RecordEnvelope<'idea'>):{payload:Idea;version:number}|null{
 const candidates: {payload:Idea;version:number;editedAt:number}[]=[];
 for(const read of [()=>localStorage.getItem(key),()=>sessionStorage.getItem(key)])try{
  const raw=JSON.parse(read()??'null');if(!raw||!Number.isInteger(raw.version)||raw.version<0)continue;
  const parsed=payloadSchemas.idea.safeParse(raw.payload);if(parsed.success)candidates.push({payload:parsed.data,version:raw.version,editedAt:typeof raw.editedAt==='number'?raw.editedAt:0});
 }catch{/* Try the other store after an interrupted or failed write. */}
 const latest=candidates.sort((a,b)=>b.editedAt-a.editedAt)[0];if(!latest)return null;
 return {payload:latest.payload,version:current&&JSON.stringify(latest.payload)===JSON.stringify(current.payload)?current.version:latest.version};
}
/** Synchronous recovery copy before the asynchronous IndexedDB autosave debounce. */
export function storeEditDraft(key:string,value:string|null){
 const stamped=value===null?null:JSON.stringify({...JSON.parse(value),editedAt:Date.now()});
 const fallback=storeDraft(key,stamped);
 try{if(stamped===null)localStorage.removeItem(key);else localStorage.setItem(key,stamped);return true;}catch{return value===null?fallback:false;}
}
export function readTextDraft(key:string,max:number){
 try{const value=localStorage.getItem(`${key}:recovery`);if(value!==null)return value.slice(0,max);}catch{/* Fall back to this tab. */}
 try{return (sessionStorage.getItem(key)??'').slice(0,max);}catch{return '';}
}
export function storeTextDraft(key:string,value:string|null){
 storeDraft(key,value);
 try{if(value===null)localStorage.removeItem(`${key}:recovery`);else localStorage.setItem(`${key}:recovery`,value);return true;}
 catch{try{localStorage.removeItem(`${key}:recovery`);}catch{/* Session fallback remains. */}return false;}
}
export function storeDraft(key:string,value:string|null){try{if(value===null)sessionStorage.removeItem(key);else sessionStorage.setItem(key,value);return true;}catch{return false;}}
