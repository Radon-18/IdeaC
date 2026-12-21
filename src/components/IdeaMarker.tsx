import {ideaMarker,markers,type IdeaMarker as Marker} from '../data/idea-marker';
import type {Idea} from '../domain';
export function MarkerBadge({idea}:{idea:Idea}){const status=ideaMarker(idea);return <span className="marker-badge" data-marker={status} style={{'--marker-color':markers[status].color} as React.CSSProperties}><i aria-hidden="true"/>{markers[status].label}</span>;}
export function MarkerPicker({idea,onChange}:{idea:Idea;onChange:(marker:Marker)=>void}){
 return <fieldset className="marker-picker"><legend>项目状态</legend><div>{(Object.keys(markers) as Marker[]).map(key=><button key={key} type="button" aria-pressed={ideaMarker(idea)===key} style={{'--marker-color':markers[key].color} as React.CSSProperties} onClick={()=>onChange(key)}><i aria-hidden="true"/>{markers[key].label}</button>)}</div></fieldset>;
}
