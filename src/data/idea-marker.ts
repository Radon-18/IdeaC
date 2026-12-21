import type {Idea} from '../domain';
import {setProjectMarker} from './project-progress';
import {MARKER_ID,markers,type IdeaMarker} from '../../supabase/functions/_shared/project-read';
export {ideaMarker,markers,type IdeaMarker} from '../../supabase/functions/_shared/project-read';
export function markIdea(idea:Idea,marker:IdeaMarker):Idea{
 return {...idea,status:marker==='tracking'?'research':marker==='paused'?'paused':'new',notes:setProjectMarker(idea.notes??[],MARKER_ID,`项目状态：${markers[marker].label}`)};
}
export function markerVisual(marker:IdeaMarker,color:string){return {color:marker==='paused'?'#30343b':color,glow:marker==='tracking'?.24:0,halo:marker==='tracking'?.65:0};}
