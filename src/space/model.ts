import type {ThemeId,CustomTheme} from '../theme/presets';
import { ofKind,type Idea,type RecordEnvelope } from '../domain';
export type Point3={x:number;y:number;z:number};
// Semantic colors stay consistent across themes, the map and its legend.
export const relationColors={similar:'#2785d8',complement:'#159b85',extend:'#9461d5',conflict:'#df637b',combine:'#cd921f'};
export const palettes=['#9cbeed','#93d8c5','#c3b1ec','#efb5bc','#e8ca92'];
export function seed(id:string){let value=0;for(const c of id)value=(value*31+c.charCodeAt(0))>>>0;return value;}
export function toWorld(position:Idea['position'],id:string):Point3{return {x:position.x/140,y:-position.y/140,z:(position.z??((seed(id)%7)-3)*45)/140};}
export function fromWorld(p:Point3):Idea['position']{return {x:Math.round(p.x*140),y:Math.round(-p.y*140),z:Math.round(p.z*140)};}
export function nextPosition(index:number):Idea['position']{
 const angle=index*2.39996323,radius=index===0?0:2+Math.sqrt(index)*.7;
 return fromWorld({x:Math.cos(angle)*radius,y:Math.sin(angle)*radius*.64,z:((index%5)-2)*.55});
}
export function spaceData(records:RecordEnvelope[],focusId?:string|null){
 const all=ofKind(records,'idea').filter(r=>!r.deleted&&r.payload.status!=='abandoned').sort((a,b)=>b.updatedAt.localeCompare(a.updatedAt));
 const focus=all.find(r=>r.id===focusId);const ideas=focus?[focus,...all.filter(r=>r.id!==focusId).slice(0,79)]:all.slice(0,80),ids=new Set(ideas.map(r=>r.id));
 const allRelations=ofKind(records,'relation');
 const pair=(a:string,b:string)=>[a,b].sort().join(':');
 const existing=new Set(allRelations.map(r=>pair(r.payload.source,r.payload.target)));
 const relations=allRelations.filter(r=>!r.deleted&&r.payload.state!=='rejected'&&ids.has(r.payload.source)&&ids.has(r.payload.target));
 // Derived hints use real tags, not AI output or invented database rows. User decisions
 // are persisted by Home through the existing relation schema and suppress this hint.
 const sorted=[...ideas].sort((a,b)=>a.id.localeCompare(b.id));
 for(let i=0;i<sorted.length&&relations.length<160;i++)for(let j=i+1;j<sorted.length&&relations.length<160;j++){
  const a=sorted[i],b=sorted[j],key=pair(a.id,b.id);if(existing.has(key))continue;
  const tags=a.payload.tags.map(t=>t.trim()).filter(t=>t&&b.payload.tags.some(x=>x.trim().toLocaleLowerCase()===t.toLocaleLowerCase()));if(!tags.length)continue;
  relations.push({id:`tag:${key}`,kind:'relation',version:0,deleted:false,createdAt:a.createdAt,updatedAt:a.updatedAt,payload:{source:a.id,target:b.id,type:'similar',state:'suggested',origin:'manual',reason:`共同标签：${[...new Set(tags)].join('、')}。这是本机标签线索，尚未经 AI 判断；你可以修改或取消。`}});
 }
 return {ideas,relations:relations.slice(0,160),relationTotal:relations.length,total:all.length};
}
export type SpaceData=ReturnType<typeof spaceData>&{signals?:Record<string,string>};
export type SpaceOptions={theme?:ThemeId;customTheme?:CustomTheme;reduced:boolean;light:boolean;paused:boolean;drag:boolean};
