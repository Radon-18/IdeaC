export type TouchPoint={x:number;y:number};
export function touchTransform(before:TouchPoint[],after:TouchPoint[]){
 const center=(p:TouchPoint[])=>({x:(p[0].x+p[1].x)/2,y:(p[0].y+p[1].y)/2});
 const a=center(before),b=center(after),span=(p:TouchPoint[])=>Math.hypot(p[1].x-p[0].x,p[1].y-p[0].y);
 return {x:b.x-a.x,y:b.y-a.y,scale:span(before)/Math.max(1,span(after))};
}
