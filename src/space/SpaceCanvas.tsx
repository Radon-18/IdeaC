import {ideaMarker,markers,markerVisual} from '../data/idea-marker';
import {themeFor} from '../theme/presets';
import { forwardRef,useEffect,useImperativeHandle,useRef,useState } from 'react';
import { relationTypes } from '../domain';
import { relationColors,seed,type Point3,type SpaceData,type SpaceOptions } from './model';
import type { SpaceEngine } from './engine';
export type SpaceHandle={fit:()=>void;zoom:(amount:number)=>void;focus:(id:string)=>void};
type Props={data:SpaceData;selected:string|null;options:SpaceOptions;onSelect:(id:string)=>void;onContext:(id:string)=>void;onBackground:()=>void;onRelation:(id:string)=>void;onMove:(id:string,p:Point3,version:number)=>Promise<void>;onMode:(mode:'3d'|'fallback')=>void;onKeyboardMove:(id:string,key:string)=>void};
export const SpaceCanvas=forwardRef<SpaceHandle,Props>(function SpaceCanvas(props,ref){
 const canvas=useRef<HTMLCanvasElement>(null),labels=useRef<HTMLDivElement>(null),engine=useRef<SpaceEngine|null>(null),latest=useRef(props);latest.current=props;
 const [fallback,setFallback]=useState(false),[ready,setReady]=useState(false);
 useImperativeHandle(ref,()=>({fit:()=>engine.current?.fit(),zoom:amount=>engine.current?.zoom(amount),focus:id=>engine.current?.focus(id)}),[]);
 useEffect(()=>{
  if(!canvas.current||!labels.current)return;let active=true,instance:SpaceEngine|undefined;setReady(false);
  const fail=()=>{if(active){instance?.dispose();instance=undefined;engine.current=null;setFallback(true);latest.current.onMode('fallback');}};
  void import('./engine').then(({SpaceEngine:Engine})=>{
   if(!active)return;
   try{instance=new Engine(canvas.current!,labels.current!,latest.current.options,{select:id=>latest.current.onSelect(id),context:id=>latest.current.onContext(id),background:()=>latest.current.onBackground(),relation:id=>latest.current.onRelation(id),move:(id,p,v)=>latest.current.onMove(id,p,v),lost:fail});engine.current=instance;instance.update(latest.current.data,latest.current.selected,latest.current.options);setReady(true);latest.current.onMode('3d');}catch{fail();}
  }).catch(fail);
  return()=>{active=false;instance?.dispose();engine.current=null;};
 },[]);
 useEffect(()=>{engine.current?.update(props.data,props.selected,props.options);},[props.data,props.selected,props.options]);
 return <div className={`space-viewport ${fallback?'is-fallback':''} ${props.options.drag?'node-drag-mode':''}`} onClick={e=>{if(fallback&&e.target===e.currentTarget)props.onBackground();}} data-renderer={fallback?'fallback':ready?'webgl':'loading'}>
  {!fallback&&<canvas ref={canvas} className="space-webgl" role="img" aria-label="3D 灵感空间" aria-describedby="space-instructions"/>}
  {!fallback&&<svg className="space-connections" aria-hidden="true"><defs><mask id="space-label-cutouts" maskUnits="userSpaceOnUse" x="0" y="0" width="100%" height="100%"><rect width="100%" height="100%" fill="white"/>{props.data.ideas.map(idea=><rect key={idea.id} data-label-mask-id={idea.id} width="0" height="0" rx="3" fill="black"/>)}</mask></defs><g mask="url(#space-label-cutouts)">{props.data.relations.map(edge=><path key={edge.id} data-connection-id={edge.id} stroke={relationColors[edge.payload.type]} className={props.selected&&(edge.payload.source!==props.selected&&edge.payload.target!==props.selected)?'is-muted':''}/>)}</g></svg>}
  <div ref={labels} onContextMenu={e=>{const id=(e.target as HTMLElement).closest<HTMLElement>('[data-node-id]')?.dataset.nodeId;if(id){e.preventDefault();props.onContext(id);}}} role="group" className={`space-labels ${fallback?'fallback-labels':''}`} aria-label={fallback?'兼容灵感空间':'空间中的想法'}>
   {props.data.ideas.map((idea,index)=><button key={idea.id} data-node-id={idea.id} data-marker={ideaMarker(idea.payload)} className={`space-node-label ${props.selected===idea.id?'is-selected':''}`} aria-label={idea.payload.title} aria-pressed={props.selected===idea.id} style={{'--marker-color':markers[ideaMarker(idea.payload)].color,'--node-color':markerVisual(ideaMarker(idea.payload),idea.payload.appearance?.color??themeFor(props.options.theme,props.options.customTheme).nodes[seed(idea.id)%5]).color,...(fallback?{'--fallback-index':index}: {})} as React.CSSProperties} onClick={()=>props.onSelect(idea.id)} onKeyDown={event=>{if(['ArrowUp','ArrowDown','ArrowLeft','ArrowRight'].includes(event.key)){event.preventDefault();props.onKeyboardMove(idea.id,event.key);}}}><span className="node-label-dot"/><span><b>{idea.payload.title}</b><small className="node-marker"><i/>{markers[ideaMarker(idea.payload)].label}</small></span></button>)}
   {props.data.relations.map(edge=><button key={edge.id} data-edge-id={edge.id} className="space-edge-label" style={{'--edge-color':relationColors[edge.payload.type]} as React.CSSProperties} aria-label={`查看关联：${props.data.ideas.find(i=>i.id===edge.payload.source)?.payload.title}与${props.data.ideas.find(i=>i.id===edge.payload.target)?.payload.title}`} onClick={()=>props.onRelation(edge.id)}><span>{relationTypes[edge.payload.type]}</span></button>)}
  </div>
  {!ready&&!fallback&&<span className="scene-loading" role="status">正在展开你的灵感空间…</span>}
  {fallback&&<span className="fallback-note" role="status">兼容视图 · 当前设备无法使用 WebGL，记录与编辑仍可用</span>}
 </div>;
});
