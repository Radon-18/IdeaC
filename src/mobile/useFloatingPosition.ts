import {useEffect,useRef,useState,type CSSProperties,type PointerEvent,type MouseEvent,type KeyboardEvent} from 'react';
type Position={x:number;y:number};
const clamp=(n:number,max:number)=>Math.max(0,Math.min(max,n));
export function useFloatingPosition<T extends HTMLElement=HTMLElement>(name:string,container?:string){
 const key=`ideac:control-position:${name}`,ref=useRef<T>(null),[position,setPosition]=useState<Position|null>(()=>{try{const p=JSON.parse(localStorage.getItem(key)??'null');return p&&Number.isFinite(p.x)&&Number.isFinite(p.y)?{x:clamp(p.x,1),y:clamp(p.y,1)}:null;}catch{return null;}}),[bounds,setBounds]=useState({x:8,y:8,w:0,h:0});
 const start=useRef<{id:number;x:number;y:number;left:number;top:number;moved:boolean}|undefined>(undefined),ignoreClick=useRef(0),latest=useRef(position);latest.current=position;
 function measure(){
  const el=ref.current;if(!el)return bounds;const parent=container?el.closest(container):null,r=parent?.getBoundingClientRect(),v=window.visualViewport;
  const x=8,y=8+(r?Math.max(0,-r.top):v?.offsetTop??0),w=Math.max(0,(r?.width??v?.width??innerWidth)-el.offsetWidth-16),h=Math.max(0,Math.min(r?.height??Infinity,(v?.height??innerHeight)-(r?Math.max(0,r.top):0))-el.offsetHeight-16);
  const next={x,y,w,h};setBounds(old=>old.x===x&&old.y===y&&old.w===w&&old.h===h?old:next);return next;
 }
 useEffect(()=>{measure();const listener=()=>measure(),observer=new ResizeObserver(listener);if(ref.current){observer.observe(ref.current);const parent=container?ref.current.closest(container):null;if(parent)observer.observe(parent);}window.addEventListener('resize',listener);window.addEventListener('scroll',listener,{passive:true});return()=>{observer.disconnect();window.removeEventListener('resize',listener);window.removeEventListener('scroll',listener);};},[container]);
 function place(left:number,top:number){const b=measure(),p={x:b.w?clamp(left-b.x,b.w)/b.w:0,y:b.h?clamp(top-b.y,b.h)/b.h:0};latest.current=p;setPosition(p);}
 function persist(){try{localStorage.setItem(key,JSON.stringify(latest.current));}catch{/* Device position is optional. */}window.dispatchEvent(new Event('ideac:control-moved'));}
 const handle={
  onPointerDown(e:PointerEvent<HTMLElement>){if(e.button!==0)return;ignoreClick.current=0;const r=ref.current!.getBoundingClientRect(),parent=container?ref.current!.closest(container)?.getBoundingClientRect():null;start.current={id:e.pointerId,x:e.clientX,y:e.clientY,left:r.left-(parent?.left??0),top:r.top-(parent?.top??0),moved:false};e.currentTarget.setPointerCapture(e.pointerId);},
  onPointerMove(e:PointerEvent<HTMLElement>){const s=start.current;if(!s||s.id!==e.pointerId)return;const dx=e.clientX-s.x,dy=e.clientY-s.y;if(!s.moved&&Math.hypot(dx,dy)<8)return;s.moved=true;e.preventDefault();place(s.left+dx,s.top+dy);},
  onPointerUp(e:PointerEvent<HTMLElement>){const s=start.current;if(s?.id!==e.pointerId)return;if(s.moved){ignoreClick.current=performance.now()+500;persist();}start.current=undefined;if(e.currentTarget.hasPointerCapture(e.pointerId))e.currentTarget.releasePointerCapture(e.pointerId);},
  onPointerCancel(){if(start.current?.moved){ignoreClick.current=performance.now()+500;persist();}start.current=undefined;},
  onClickCapture(e:MouseEvent<HTMLElement>){if(performance.now()<ignoreClick.current){e.preventDefault();e.stopPropagation();}},
  onKeyDown(e:KeyboardEvent<HTMLElement>){if(!e.altKey||!e.key.startsWith('Arrow'))return;e.preventDefault();const b=measure(),p=latest.current??{x:0,y:0};place(b.x+p.x*b.w+(e.key==='ArrowRight'?16:e.key==='ArrowLeft'?-16:0),b.y+p.y*b.h+(e.key==='ArrowDown'?16:e.key==='ArrowUp'?-16:0));persist();}
 };
 const style:CSSProperties|undefined=position?{left:bounds.x+position.x*bounds.w,top:bounds.y+position.y*bounds.h,right:'auto',bottom:'auto',transform:'none'}:undefined;
 return {ref,style,handle};
}
