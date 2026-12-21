import {errorMessage,type Idea,type RecordEnvelope} from '../domain';
import {mergeTags} from '../mobile/capture-text';
type Edit={payload:Idea;version:number};
export class IdeaDraft {
 draft:Idea;tagText='';baseVersion:number;revision=0;saving=false;error='';savedOnce=false;
 private saved:string;private pending?:Promise<boolean>;
 constructor(record:RecordEnvelope<'idea'>,cached:Edit|undefined,private save:(payload:Idea,version:number)=>Promise<RecordEnvelope<'idea'>>,private changed:()=>void,private onSaved:()=>void=()=>{}){
  this.draft=cached?.payload??record.payload;this.baseVersion=cached?.version??record.version;this.saved=JSON.stringify(record.payload);
 }
 get payload():Idea{return {...this.draft,tags:mergeTags(this.draft.tags,this.tagText)};}
 get dirty(){return JSON.stringify(this.payload)!==this.saved;}
 setDraft(value:Idea|((current:Idea)=>Idea)){this.draft=typeof value==='function'?value(this.draft):value;this.error='';this.revision++;this.changed();}
 setTagText(value:string){this.tagText=value;this.error='';this.revision++;this.changed();}
 acceptVersion(version:number){this.baseVersion=version;this.error='';this.revision++;this.changed();}
 receive(record:RecordEnvelope<'idea'>){if(!this.dirty&&!this.saving&&record.version>this.baseVersion){this.draft=record.payload;this.baseVersion=record.version;this.saved=JSON.stringify(record.payload);this.changed();}}
 flush():Promise<boolean>{
  if(this.pending)return this.pending;
  this.pending=this.commit().finally(()=>{this.pending=undefined;this.saving=false;this.changed();});return this.pending;
 }
 private async commit(){
  this.error='';this.saving=true;this.changed();let wrote=false;
  try{
   while(this.dirty){
    if(!this.draft.title.trim()){this.error='请补充想法标题，其他内容已保留在草稿中';return false;}
    // Materialize pending tags before awaiting storage so later chip edits stay authoritative.
    const snapshot=this.payload;this.draft=snapshot;this.tagText='';this.changed();
    const saved=await this.save(snapshot,this.baseVersion);this.baseVersion=saved.version;this.saved=JSON.stringify(saved.payload);this.savedOnce=true;wrote=true;
    if(this.draft===snapshot)this.draft=saved.payload;
    this.changed();
   }
   if(wrote)this.onSaved();return true;
  }catch(error){this.error=errorMessage(error);return false;}
 }
}
