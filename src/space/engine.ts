import {themeFor} from '../theme/presets';
import {ideaMarker,markerVisual} from '../data/idea-marker';
import * as T from 'three';
import {touchTransform,type TouchPoint} from './touch-camera';
import { OrbitControls } from 'three/addons/controls/OrbitControls.js';
import { RoomEnvironment } from 'three/addons/environments/RoomEnvironment.js';
import { toWorld,seed,type SpaceData,type SpaceOptions,type Point3 } from './model';

type Callbacks={select:(id:string)=>void;context:(id:string)=>void;background:()=>void;relation:(id:string)=>void;move:(id:string,p:Point3,version:number)=>Promise<void>;lost:()=>void};
type Body={group:T.Group;mesh:T.Mesh<T.BufferGeometry,T.MeshPhysicalMaterial>;halo:T.Mesh;target:T.Vector3;born:number;gone:number|null;phase:number;version:number;radius:number;shape:string};
type Link={curve:T.QuadraticBezierCurve3;screen:T.QuadraticBezierCurve;source:string;target:string;visible:boolean};
type Burst={points:T.Points<T.BufferGeometry,T.PointsMaterial>;directions:Float32Array;at:number;gather:boolean;center:T.Vector3};
const vec=(p:Point3)=>new T.Vector3(p.x,p.y,p.z);

export class SpaceEngine {
 readonly renderer:T.WebGLRenderer;
 private scene=new T.Scene();
 private camera=new T.PerspectiveCamera(42,1,.1,100);
 private controls:OrbitControls;
 private bodies=new Map<string,Body>();
 private links=new Map<string,Link>();
 private bursts:Burst[]=[];
 private environment:T.WebGLRenderTarget;
 private dust:T.Points;
 private skyMaterial:T.ShaderMaterial;
 private observer:ResizeObserver;
 private frame=0;
 private lastInteraction=performance.now();
 private labelDirty=true;
 private dialogOpen=false;
 private mutations:MutationObserver;
 private layoutObserver:ResizeObserver;
 private nodeLabels=new Map<string,HTMLElement>();
 private edgeLabels=new Map<string,HTMLElement>();
 private connectionPaths=new Map<string,SVGPathElement>();
 private labelMasks=new Map<string,SVGRectElement>();
 private textBounds=new Map<HTMLElement,{x:number;y:number;w:number;h:number}>();
 private inactive=false;
 private eco=false;
 private slowFrames=0;
 private started=performance.now();
 private last=0;
 private clock=0;
 private selected:string|null=null;
 private pointer=new T.Vector2();
 private ray=new T.Raycaster();
 private dragState:{id:string;version:number;plane:T.Plane;offset:T.Vector3;original:T.Vector3;start:T.Vector2;pointerId:number;moved:boolean}|null=null;
 private focusTarget:T.Vector3|null=null;
 private pendingFocus:string|null=null;
 private holdTimer:ReturnType<typeof setTimeout>|undefined;
 private press:{id?:string;edge?:string;x:number;y:number;pointerId:number;moved:boolean;held?:boolean}|null=null;
 private forwarding=false;
 private suppressClickUntil=0;
 private needsRender=true;
 private disposed=false;
 private hasFitted=false;
 private options:SpaceOptions;
 private width=1;
 private height=1;
 private labelRects:{x:number;y:number;w:number;h:number}[]=[];
 private labels:HTMLElement;
 private touches=new Map<number,TouchPoint>();
 private multiTouch=false;
 private touchHost:HTMLElement;
 private labelSizes=new Map<HTMLElement,{w:number;h:number}>();
 private canvas:HTMLCanvasElement;
 private callbacks:Callbacks;

 constructor(canvas:HTMLCanvasElement,labels:HTMLElement,options:SpaceOptions,callbacks:Callbacks){
  this.canvas=canvas;this.labels=labels;this.touchHost=canvas.parentElement!;this.options=options;this.callbacks=callbacks;
  this.renderer=new T.WebGLRenderer({canvas,alpha:true,antialias:true,powerPreference:'low-power'});
  this.renderer.setPixelRatio(Math.min(devicePixelRatio,options.light?1:1.5));
  this.renderer.outputColorSpace=T.SRGBColorSpace;this.renderer.toneMapping=T.ACESFilmicToneMapping;this.renderer.toneMappingExposure=1.12;
  this.renderer.shadowMap.enabled=false;this.renderer.shadowMap.type=T.VSMShadowMap;
  this.scene.fog=new T.Fog('#f5f8fc',20,46);
  const room=new RoomEnvironment(),pmrem=new T.PMREMGenerator(this.renderer);
  this.environment=pmrem.fromScene(room,.04);this.scene.environment=this.environment.texture;this.scene.environmentIntensity=.85;room.dispose();pmrem.dispose();
  this.skyMaterial=new T.ShaderMaterial({toneMapped:false,uniforms:{base:{value:new T.Color()},glow:{value:new T.Color()},glow2:{value:new T.Color()}},side:T.BackSide,depthWrite:false,vertexShader:'varying vec3 p; void main(){p=position;gl_Position=projectionMatrix*modelViewMatrix*vec4(position,1.);}',fragmentShader:'varying vec3 p;uniform vec3 base;uniform vec3 glow;uniform vec3 glow2;void main(){float a=exp(-length(p.xy-vec2(18.,12.))*.065);float b=exp(-length(p.xy-vec2(-18.,-6.))*.08);vec3 c=mix(base,glow,a*.75);c=mix(c,glow2,b*.65);gl_FragColor=vec4(c,1.);\n#include <tonemapping_fragment>\n#include <colorspace_fragment>\n}'});
  const sky=new T.Mesh(new T.SphereGeometry(45,24,16),this.skyMaterial);
  this.scene.add(sky,new T.HemisphereLight('#ffffff','#c9d5eb',1.2));
  const key=new T.DirectionalLight('#fff5e9',1.8);key.position.set(-4,8,6);key.castShadow=false;key.shadow.mapSize.set(1024,1024);key.shadow.radius=5;key.shadow.blurSamples=8;key.shadow.camera.left=-12;key.shadow.camera.right=12;key.shadow.camera.top=10;key.shadow.camera.bottom=-10;key.shadow.normalBias=.03;this.scene.add(key);
  const fill=new T.DirectionalLight('#bddeff',1);fill.position.set(5,2,-5);this.scene.add(fill);
  this.dust=this.makeDust();this.scene.add(this.dust);
  this.camera.position.set(0,1,options.reduced?13:19);
  this.controls=new OrbitControls(this.camera,canvas);this.controls.enableDamping=!options.reduced;this.controls.dampingFactor=.065;this.controls.minDistance=3;this.controls.maxDistance=36;this.controls.maxPolarAngle=Math.PI*.74;this.controls.minPolarAngle=Math.PI*.25;this.controls.enablePan=true;
  this.controls.touches.ONE=T.TOUCH.PAN;this.controls.touches.TWO=T.TOUCH.DOLLY_PAN;
  this.controls.mouseButtons.LEFT=T.MOUSE.PAN;this.controls.mouseButtons.RIGHT=T.MOUSE.ROTATE;
  this.controls.addEventListener('change',this.changed);this.controls.addEventListener('start',this.controlStart);
  canvas.addEventListener('pointerdown',this.down,true);canvas.addEventListener('pointermove',this.move);canvas.addEventListener('pointerup',this.up);canvas.addEventListener('pointercancel',this.cancel);
  this.touchHost.addEventListener('pointerdown',this.touchDown,true);
  this.touchHost.addEventListener('pointermove',this.touchMove,true);
  this.touchHost.addEventListener('pointerup',this.touchUp,true);
  this.touchHost.addEventListener('pointercancel',this.touchUp,true);
  document.addEventListener('pointerdown',this.outsideTouch,true);
  labels.addEventListener('pointerdown',this.labelDown,true);labels.addEventListener('click',this.click,true);canvas.addEventListener('click',this.click,true);
  canvas.addEventListener('webglcontextlost',this.contextLost);document.addEventListener('visibilitychange',this.visibility);window.addEventListener('ideac:activity',this.activity);
  this.observer=new ResizeObserver(this.resize);this.observer.observe(canvas.parentElement!);
  this.layoutObserver=new ResizeObserver(()=>this.invalidate());
  for(const element of document.querySelectorAll('.space-bottom,.space-search,.space-intro'))this.layoutObserver.observe(element);
  this.mutations=new MutationObserver(()=>{const wasOpen=this.dialogOpen;this.dialogOpen=!!document.querySelector('dialog[open]');this.labelDirty=true;if(wasOpen&&!this.dialogOpen)this.wake();else this.invalidate();});
  this.mutations.observe(document.body,{childList:true,subtree:true,attributes:true,attributeFilter:['open']});
  this.touchHost.addEventListener('pointerdown',this.wake,true);this.touchHost.addEventListener('wheel',this.wake,{passive:true});window.addEventListener('focus',this.visibility);window.addEventListener('ideac:control-moved',this.changed);
  this.resize();this.requestFrame();
 }
 private material(index:number){
  const type=index%5;
  return new T.MeshPhysicalMaterial({color:themeFor(this.options.theme,this.options.customTheme).nodes[type],metalness:.12,roughness:.4,clearcoat:this.options.light?0:.35,clearcoatRoughness:.3,iridescence:this.options.light?0:.2,iridescenceIOR:1.35,iridescenceThicknessRange:[120,300],envMapIntensity:.8});
 }
 private starGeometry(radius:number){
  const shape=new T.Shape();
  for(let i=0;i<10;i++){const angle=Math.PI/2+i*Math.PI/5,r=i%2?radius*.48:radius,x=Math.cos(angle)*r,y=Math.sin(angle)*r;if(i===0)shape.moveTo(x,y);else shape.lineTo(x,y);}
  shape.closePath();
  const geometry=new T.ExtrudeGeometry(shape,{depth:radius*.38,bevelEnabled:true,bevelSegments:3,steps:1,bevelSize:radius*.065,bevelThickness:radius*.065,curveSegments:1});geometry.center();return geometry;
 }
 private nodeGeometry(shape:string,radius:number):T.BufferGeometry{
  if(shape==='circle')return new T.SphereGeometry(radius,24,16);
  if(shape==='diamond')return new T.OctahedronGeometry(radius);
  if(shape==='heart'){const s=new T.Shape();s.moveTo(0,-.9);s.bezierCurveTo(-1.4,-.05,-1.1,1.1,0,.5);s.bezierCurveTo(1.1,1.1,1.4,-.05,0,-.9);const g=new T.ExtrudeGeometry(s,{depth:.26,bevelEnabled:true,bevelSize:.08,bevelThickness:.08,bevelSegments:3,steps:1,curveSegments:16});g.center();g.scale(radius,radius,radius);return g;}
  return this.starGeometry(radius);
 }
 private starGlow(color:string){
  return new T.Mesh(new T.PlaneGeometry(.95,.95),new T.ShaderMaterial({uniforms:{tint:{value:new T.Color(color)},strength:{value:0}},transparent:true,depthWrite:false,vertexShader:'varying vec2 uvp;void main(){uvp=uv;gl_Position=projectionMatrix*modelViewMatrix*vec4(position,1.);}',fragmentShader:'varying vec2 uvp;uniform vec3 tint;uniform float strength;void main(){float r=length((uvp-.5)*2.);float alpha=exp(-r*r*6.)*.2*strength*(1.-smoothstep(.6,1.,r));gl_FragColor=vec4(tint,alpha);}'}));
 }
 private makeDust(){
  const count=150,positions=new Float32Array(count*3),colors=new Float32Array(count*3);
  for(let i=0;i<count;i++){const r=3+(i*19%101)/16,a=i*2.399;positions.set([Math.cos(a)*r,Math.sin(a)*r*.6,(i*11%53)/5-7],i*3);const c=new T.Color(themeFor(this.options.theme,this.options.customTheme).nodes[i%5]);colors.set([c.r,c.g,c.b],i*3);}
  const geometry=new T.BufferGeometry();geometry.setAttribute('position',new T.BufferAttribute(positions,3));geometry.setAttribute('color',new T.BufferAttribute(colors,3));
  const material=new T.ShaderMaterial({uniforms:{time:{value:0},ratio:{value:this.renderer.getPixelRatio()}},vertexColors:true,transparent:true,depthWrite:false,vertexShader:'uniform float time;uniform float ratio;varying vec3 v;void main(){v=color;vec3 p=position;p.y+=sin(time*.35+position.x)*.13;vec4 mv=modelViewMatrix*vec4(p,1.);gl_Position=projectionMatrix*mv;gl_PointSize=clamp(46./-mv.z,1.,5.)*ratio;}',fragmentShader:'varying vec3 v;void main(){float d=length(gl_PointCoord-.5);if(d>.5)discard;gl_FragColor=vec4(v,(1.-smoothstep(.12,.5,d))*.65);}'});
  return new T.Points(geometry,material);
 }
 update(data:SpaceData,selected:string|null,options:SpaceOptions){
  this.wake();
  if(this.options.theme!==options.theme||this.options.customTheme?.color!==options.customTheme?.color||this.options.customTheme?.background!==options.customTheme?.background||!this.canvas.dataset.theme){
   const theme=themeFor(options.theme,options.customTheme);this.canvas.dataset.theme=options.theme??'mist';this.canvas.dataset.palette=`${theme.accent}:${theme.bg}`;
   this.skyMaterial.uniforms.base.value.set(theme.bg);this.skyMaterial.uniforms.glow.value.set(theme.glow);this.skyMaterial.uniforms.glow2.value.set(theme.glow2);
   (this.scene.fog as T.Fog).color.set(theme.bg);
   const colors=this.dust.geometry.getAttribute('color');for(let i=0;i<colors.count;i++){const c=new T.Color(theme.nodes[i%5]);colors.setXYZ(i,c.r,c.g,c.b);}colors.needsUpdate=true;
  }
  if(this.options.light!==options.light){this.eco=false;this.slowFrames=0;this.canvas.dataset.quality=options.light?'light':'full';this.renderer.setPixelRatio(Math.min(devicePixelRatio,options.light?1:1.5));this.resize();}
  this.dust.geometry.setDrawRange(0,options.light?70:150);
  for(const b of this.bodies.values()){const m=b.mesh.material;if(this.options.light!==options.light){m.clearcoat=options.light?0:.35;m.iridescence=options.light?0:.2;m.needsUpdate=true;}}
  this.options=options;this.selected=selected;this.controls.enableDamping=!options.reduced;this.invalidate();
  const now=performance.now(),ids=new Set(data.ideas.map(r=>r.id)),added=data.ideas.some(r=>!this.bodies.has(r.id));
  for(const [id,body] of this.bodies)if(!ids.has(id)&&body.gone===null){body.gone=now;if(!options.reduced)this.burst(body.group.position,false);}
  for(const [index,record] of data.ideas.entries()){
   const p=vec(toWorld(record.payload.position,record.id));let body=this.bodies.get(record.id);
   if(!body){
    const variant=seed(record.id)%5,radius=.29+(seed(record.id)%4)*.02,geometry=this.nodeGeometry(record.payload.appearance?.shape??'star',radius);
    const mesh=new T.Mesh(geometry,this.material(variant));mesh.castShadow=true;mesh.userData.ideaId=record.id;
    const group=new T.Group();group.position.copy(p);group.add(mesh);
    const halo=this.starGlow(themeFor(this.options.theme,this.options.customTheme).nodes[variant]);group.add(halo);this.scene.add(group);
    body={group,mesh,halo,target:p.clone(),born:now+Math.min(index*55,450),gone:null,phase:seed(record.id)%60,version:record.version,radius,shape:record.payload.appearance?.shape??'star'};this.bodies.set(record.id,body);
    if(!options.reduced)this.burst(p,true);
   }else{body.gone=null;body.version=record.version;if(this.dragState?.id!==record.id)body.target.copy(p);}
   const shape=record.payload.appearance?.shape??'star',color=record.payload.appearance?.color??themeFor(this.options.theme,this.options.customTheme).nodes[seed(record.id)%5];
   const signal=data.signals?.[record.id];
   const visual=markerVisual(ideaMarker(record.payload),color);
   if(body.shape!==shape){body.mesh.geometry.dispose();body.mesh.geometry=this.nodeGeometry(shape,body.radius);body.shape=shape;}body.mesh.material.color.set(visual.color);(body.halo.material as T.ShaderMaterial).uniforms.tint.value.set(signal?(signal==='风险上升'?'#d65b50':'#26af99'):color);
   (body.halo.material as T.ShaderMaterial).uniforms.strength.value=record.id===selected?1:signal ? .88 : visual.halo;body.mesh.material.emissive.set(visual.color);body.mesh.material.emissiveIntensity=visual.glow+(record.id===selected?.04:0);
  }
  const edgeIds=new Set(data.relations.map(r=>r.id));for(const id of this.links.keys())if(!edgeIds.has(id))this.links.delete(id);
  for(const relation of data.relations){
   const existing=this.links.get(relation.id);if(existing){existing.source=relation.payload.source;existing.target=relation.payload.target;continue;}
   this.links.set(relation.id,{curve:new T.QuadraticBezierCurve3(),screen:new T.QuadraticBezierCurve(),source:relation.payload.source,target:relation.payload.target,visible:false});
  }
  if(ids.size&&(!this.hasFitted||added)){this.hasFitted=true;this.fit();}
  if(this.pendingFocus&&this.bodies.has(this.pendingFocus)){const id=this.pendingFocus;this.pendingFocus=null;this.focus(id);}
 }
 private burst(center:T.Vector3,gather:boolean){
  if(this.bursts.length>12)return;const count=this.options.light?25:52,positions=new Float32Array(count*3),directions=new Float32Array(count*3);
  for(let i=0;i<count;i++){const a=i*2.399,h=1-2*(i+.5)/count,r=Math.sqrt(1-h*h);directions.set([Math.cos(a)*r,h,Math.sin(a)*r],i*3);}
  const geometry=new T.BufferGeometry();geometry.setAttribute('position',new T.BufferAttribute(positions,3));const points=new T.Points(geometry,new T.PointsMaterial({color:gather?'#b4a0e8':'#9ebdd7',size:.055,transparent:true,opacity:.9,depthWrite:false}));points.position.copy(center);this.scene.add(points);this.bursts.push({points,directions,at:performance.now(),gather,center});
 }
 setSelection(id:string|null){this.selected=id;for(const [key,b] of this.bodies)(b.halo.material as T.ShaderMaterial).uniforms.strength.value=key===id?1:0;this.invalidate();}
 focus(id:string){this.wake();const body=this.bodies.get(id);if(body){this.focusTarget=body.target.clone().add(new T.Vector3(0,this.width<700&&this.selected===id?-2.1:0,0));this.invalidate();}else this.pendingFocus=id;}
 fit(){
  this.focusTarget=null;this.pendingFocus=null;
  const visible=[...this.bodies.values()].filter(b=>b.gone===null),box=new T.Box3();for(const b of visible)box.expandByPoint(b.target);
  const center=visible.length?box.getCenter(new T.Vector3()):new T.Vector3(),size=visible.length?box.getSize(new T.Vector3()):new T.Vector3(7,4,3);
  const distance=T.MathUtils.clamp(Math.max(size.y+4,(size.x+5)/this.camera.aspect)*1.45+size.z*.4,9,34);
  this.controls.target.copy(center);this.camera.position.copy(center).add(new T.Vector3(0,.8,distance));this.controls.update();this.invalidate();
 }
 zoom(amount:number){this.wake();this.camera.position.sub(this.controls.target).multiplyScalar(amount).add(this.controls.target);this.controls.update();this.invalidate();}
 private requestFrame(){if(!this.frame&&!this.disposed&&!document.hidden&&!this.inactive&&!this.dialogOpen)this.frame=requestAnimationFrame(this.tick);}
 private invalidate(){this.needsRender=true;this.labelDirty=true;this.requestFrame();}
 private wake=()=>{this.lastInteraction=performance.now();this.needsRender=true;this.requestFrame();};
 private changed=()=>{this.invalidate();};
 private controlStart=()=>{this.focusTarget=null;this.wake();};
 private resize=()=>{const parent=this.canvas.parentElement!;this.width=parent.clientWidth;this.height=parent.clientHeight;if(!this.width||!this.height)return;this.camera.aspect=this.width/this.height;this.camera.updateProjectionMatrix();this.renderer.setSize(this.width,this.height,false);this.invalidate();};
 private intersect(event:PointerEvent){const rect=this.canvas.getBoundingClientRect();this.ray.setFromCamera(new T.Vector2((event.clientX-rect.left)/rect.width*2-1,-(event.clientY-rect.top)/rect.height*2+1),this.camera);}
 private hitRelation(event:PointerEvent){
  const rect=this.canvas.getBoundingClientRect(),x=event.clientX-rect.left,y=event.clientY-rect.top;
  let closest=(event.pointerType==='touch'?14:8)**2,result:string|undefined;
  // Hit the same screen-space curve that is drawn, with a generous invisible target.
  for(const [id,link] of this.links){
   if(!link.visible)continue;let a=link.screen.getPoint(0);
   for(let i=1;i<=32;i++){
    const b=link.screen.getPoint(i/32);
    const dx=b.x-a.x,dy=b.y-a.y,length=dx*dx+dy*dy,t=length?T.MathUtils.clamp(((x-a.x)*dx+(y-a.y)*dy)/length,0,1):0,d=(x-a.x-t*dx)**2+(y-a.y-t*dy)**2;if(d<closest){closest=d;result=id;}
    a=b;
   }
  }return result;
 }
 private panTouch(dx:number,dy:number){
  const distance=this.camera.position.distanceTo(this.controls.target),unit=2*distance*Math.tan(T.MathUtils.degToRad(this.camera.fov/2))/this.height;
  const offset=new T.Vector3().setFromMatrixColumn(this.camera.matrix,0).multiplyScalar(-dx*unit).add(new T.Vector3().setFromMatrixColumn(this.camera.matrix,1).multiplyScalar(dy*unit));
  this.camera.position.add(offset);this.controls.target.add(offset);this.focusTarget=null;this.invalidate();
 }
 private touchDown=(event:PointerEvent)=>{
  if(event.pointerType!=='touch'||(event.target!==this.canvas&&!this.labels.contains(event.target as Node)))return;
  event.preventDefault();event.stopImmediatePropagation();this.touches.set(event.pointerId,{x:event.clientX,y:event.clientY});this.touchHost.classList.add('is-navigating');
  if(this.touches.size>1){this.cancel();this.multiTouch=true;this.suppressClickUntil=performance.now()+1000;}
  else if(!this.multiTouch){const id=(event.target as Element).closest<HTMLElement>('[data-node-id]')?.dataset.nodeId;if(id)this.beginDrag(id,event);else this.down(event);}
  for(const id of this.touches.keys())this.canvas.setPointerCapture(id);this.focusTarget=null;
 };
 private touchMove=(event:PointerEvent)=>{
  if(!this.touches.has(event.pointerId))return;
  event.preventDefault();event.stopImmediatePropagation();const previous=[...this.touches.values()],old=this.touches.get(event.pointerId)!;
  this.touches.set(event.pointerId,{x:event.clientX,y:event.clientY});
  if(this.multiTouch){
   if(this.touches.size>=2){const delta=touchTransform(previous,[...this.touches.values()]);this.panTouch(delta.x,delta.y);const distance=this.camera.position.distanceTo(this.controls.target);const next=T.MathUtils.clamp(distance*delta.scale,this.controls.minDistance,this.controls.maxDistance);this.camera.position.sub(this.controls.target).multiplyScalar(next/distance).add(this.controls.target);this.invalidate();}
  }else{this.move(event);if(!this.dragState)this.panTouch(event.clientX-old.x,event.clientY-old.y);}
  this.controls.update();
 };
 private touchUp=(event:PointerEvent)=>{
  if(!this.touches.has(event.pointerId))return;
  event.preventDefault();event.stopImmediatePropagation();this.touches.delete(event.pointerId);
  if(event.type==='pointercancel'||this.multiTouch)this.cancel();else this.up(event);
  // Continue the same navigation gesture after lifting one finger; never turn it into a tap/drag.
  if(this.multiTouch&&this.touches.size===1){const [id,p]=[...this.touches][0];this.multiTouch=false;this.press={x:p.x,y:p.y,pointerId:id,moved:true};}
  if(this.canvas.hasPointerCapture(event.pointerId))this.canvas.releasePointerCapture(event.pointerId);
  this.suppressClickUntil=performance.now()+500;if(!this.touches.size){this.multiTouch=false;this.touchHost.classList.remove('is-navigating');}
 };
 private down=(event:PointerEvent)=>{
  if(this.forwarding)return;
  if(event.pointerType==='touch'&&this.dragState&&event.pointerId!==this.dragState.pointerId){
   const first=this.press;this.cancel();
   if(first){this.forwarding=true;this.canvas.dispatchEvent(new PointerEvent('pointerdown',{pointerId:first.pointerId,pointerType:'touch',isPrimary:true,clientX:first.x,clientY:first.y,button:0,buttons:1,bubbles:true}));this.forwarding=false;}
   return;
  }
  if(event.button!==0||!event.isPrimary)return;this.intersect(event);const hit=this.ray.intersectObjects([...this.bodies.values()].filter(b=>b.gone===null).map(b=>b.mesh))[0];
  if(hit)this.beginDrag(hit.object.userData.ideaId as string,event);
  else{this.press={x:event.clientX,y:event.clientY,pointerId:event.pointerId,moved:false,edge:this.hitRelation(event)};}
 };
 private click=(event:MouseEvent)=>{if(performance.now()<this.suppressClickUntil){event.preventDefault();event.stopImmediatePropagation();}};
 private outsideTouch=(event:PointerEvent)=>{if(event.pointerType==='touch'&&!event.isPrimary&&this.dragState&&event.target!==this.canvas&&!this.labels.contains(event.target as Node))this.cancel();};
 private labelDown=(event:PointerEvent)=>{if(event.pointerType==='touch'&&!event.isPrimary){this.down(event);this.forwarding=true;this.canvas.dispatchEvent(new PointerEvent('pointerdown',event));this.forwarding=false;return;}const id=(event.target as Element).closest<HTMLElement>('[data-node-id]')?.dataset.nodeId;if(id&&event.button===0&&event.isPrimary){this.beginDrag(id,event);if(!this.options.drag&&event.pointerType!=='touch'){event.preventDefault();this.forwarding=true;this.canvas.dispatchEvent(new PointerEvent('pointerdown',event));this.forwarding=false;}}};
 private beginDrag(id:string,event:PointerEvent){
  this.clearHold();this.press={id,x:event.clientX,y:event.clientY,pointerId:event.pointerId,moved:false};
  this.holdTimer=setTimeout(()=>{if(this.press?.id===id&&!this.press.moved){this.press.held=true;this.suppressClickUntil=performance.now()+900;this.callbacks.context(id);this.clearHold();}},480);
  if(!this.options.drag)return;
  const body=this.bodies.get(id);if(!body)return;this.intersect(event);
  const plane=new T.Plane().setFromNormalAndCoplanarPoint(this.camera.getWorldDirection(new T.Vector3()),body.target),point=this.ray.ray.intersectPlane(plane,new T.Vector3());if(!point)return;
  event.stopImmediatePropagation();this.controls.enabled=false;this.focusTarget=null;
  this.dragState={id,version:body.version,plane,offset:body.target.clone().sub(point),original:body.target.clone(),start:new T.Vector2(event.clientX,event.clientY),pointerId:event.pointerId,moved:false};this.canvas.setPointerCapture(event.pointerId);
 }
 private move=(event:PointerEvent)=>{
  const rect=this.canvas.getBoundingClientRect();this.pointer.set((event.clientX-rect.left)/rect.width-.5,(event.clientY-rect.top)/rect.height-.5);
  if(this.press&&event.pointerId===this.press.pointerId&&Math.hypot(event.clientX-this.press.x,event.clientY-this.press.y)>6){this.press.moved=true;this.clearHold();}
  if(!this.dragState||event.pointerId!==this.dragState.pointerId)return;const drag=this.dragState;this.intersect(event);const point=this.ray.ray.intersectPlane(drag.plane,new T.Vector3());
  if(point&&new T.Vector2(event.clientX,event.clientY).distanceTo(drag.start)>5){drag.moved=true;const body=this.bodies.get(drag.id);if(body){body.target.copy(point.add(drag.offset));body.group.position.copy(body.target);this.invalidate();}}
 };
 private clearHold(){if(this.holdTimer)clearTimeout(this.holdTimer);this.holdTimer=undefined;}
 private up=(event:PointerEvent)=>{if(this.press&&event.pointerId!==this.press.pointerId)return;this.clearHold();const press=this.press;if(press?.moved)this.suppressClickUntil=performance.now()+500;this.press=null;const drag=this.dragState;this.dragState=null;this.controls.enabled=true;if(drag){if(this.canvas.hasPointerCapture(drag.pointerId))this.canvas.releasePointerCapture(drag.pointerId);if(drag.moved){this.suppressClickUntil=performance.now()+300;const body=this.bodies.get(drag.id);if(body)void this.callbacks.move(drag.id,body.target.clone(),drag.version);}else if(!press?.held)this.callbacks.select(drag.id);}else if(press&&!press.moved&&press.id&&!press.held){this.callbacks.select(press.id);}else if(press&&!press.moved&&!press.id){if(press.edge)this.callbacks.relation(press.edge);else this.callbacks.background();}this.invalidate();};
 private cancel=()=>{this.clearHold();this.press=null;const drag=this.dragState;if(drag){const body=this.bodies.get(drag.id);body?.target.copy(drag.original);body?.group.position.copy(drag.original);if(this.canvas.hasPointerCapture(drag.pointerId))this.canvas.releasePointerCapture(drag.pointerId);}this.dragState=null;this.controls.enabled=true;this.invalidate();};
 private contextLost=(event:Event)=>{event.preventDefault();this.callbacks.lost();};
 private activity=(event:Event)=>{this.inactive=(event as CustomEvent<boolean>).detail===false;this.visibility();};
 private visibility=()=>{this.last=performance.now();if(document.hidden||this.inactive){cancelAnimationFrame(this.frame);this.frame=0;}else{this.labelDirty=true;this.wake();}};
 private resetLabelLayout(){
  this.labelMasks.clear();this.textBounds.clear();
  for(const mask of this.touchHost.querySelectorAll<SVGRectElement>('[data-label-mask-id]')){this.labelMasks.set(mask.dataset.labelMaskId!,mask);mask.setAttribute('width','0');}
  for(const label of this.labels.querySelectorAll<HTMLElement>('[data-node-id]')){const text=label.querySelector('b');if(text){const a=label.getBoundingClientRect(),b=text.getBoundingClientRect();this.textBounds.set(label,{x:b.x-a.x-3,y:b.y-a.y-2,w:b.width+6,h:b.height+4});}}
  this.connectionPaths.clear();for(const path of this.touchHost.querySelectorAll<SVGPathElement>('[data-connection-id]'))this.connectionPaths.set(path.dataset.connectionId!,path);
  this.labelSizes.clear();this.nodeLabels.clear();this.edgeLabels.clear();for(const e of this.labels.querySelectorAll<HTMLElement>('[data-node-id],[data-edge-id]')){this.labelSizes.set(e,{w:e.offsetWidth,h:e.offsetHeight});if(e.dataset.nodeId)this.nodeLabels.set(e.dataset.nodeId,e);if(e.dataset.edgeId)this.edgeLabels.set(e.dataset.edgeId,e);}
  this.labelRects=[];const origin=this.canvas.getBoundingClientRect();
  for(const element of document.querySelectorAll<HTMLElement>('.space-intro,.space-search,.space-selection,.space-side-tools,.space-top-tools,.space-bottom,.assistant-orb,.orb-hint')){
   if(getComputedStyle(element).visibility==='hidden'||element.hidden)continue;const box=element.getBoundingClientRect();this.labelRects.push({x:box.left-origin.left-8,y:box.top-origin.top-8,w:box.width+16,h:box.height+16});
  }
 }
 private project(point:T.Vector3,element:HTMLElement|undefined,exact=false){
  if(!element)return;const v=point.clone().project(this.camera);element.style.visibility='hidden';if(v.z<=-1||v.z>=1||Math.abs(v.x)>1.1||Math.abs(v.y)>1.1)return;
  const rawX=(v.x*.5+.5)*this.width,rawY=(-v.y*.5+.5)*this.height,w=this.labelSizes.get(element)?.w??100,h=this.labelSizes.get(element)?.h??32;
  if(exact){element.style.visibility='visible';element.style.transform=`translate3d(${rawX}px,${rawY}px,0) translate(-50%,-50%)`;return;}
  for(const dx of [0,-w-12,w+12])for(const n of [0,-1,1,-2,2,-3,3,-4,4,-5,5]){
   const x=T.MathUtils.clamp(rawX+dx,w/2+12,this.width-w/2-12),y=rawY+n*(h+12),box={x:x-w/2,y,w,h};
   if(y<12||y+h>this.height-12||this.labelRects.some(r=>box.x<r.x+r.w+5&&box.x+w+5>r.x&&y<r.y+r.h+5&&y+h+5>r.y))continue;
   this.labelRects.push(box);element.style.visibility='visible';element.style.transform=`translate3d(${x}px,${y}px,0) translate(-50%,0)`;
   const mask=this.labelMasks.get(element.dataset.nodeId??''),text=this.textBounds.get(element);
   if(mask&&text){mask.setAttribute('x',String(box.x+text.x));mask.setAttribute('y',String(y+text.y));mask.setAttribute('width',String(text.w));mask.setAttribute('height',String(text.h));}
   return;
  }
 }
 private tick=()=>{
  this.frame=0;if(this.disposed||document.hidden||this.inactive||this.dialogOpen)return;const now=performance.now();
  const animate=!this.touches.size&&!this.options.reduced&&!this.options.paused&&now-this.lastInteraction<20000,step=this.touches.size||this.press?.moved?1000/60:this.eco?50:1000/30;
  if(now-this.last<step){this.requestFrame();return;}
  if(animate&&!this.eco&&now-this.started>3500){this.slowFrames=now-this.last>Math.max(step*1.8,55)?this.slowFrames+1:Math.max(0,this.slowFrames-1);if(this.slowFrames>45){this.eco=true;this.canvas.dataset.quality='eco';this.renderer.setPixelRatio(Math.min(devicePixelRatio,1));this.renderer.shadowMap.enabled=false;this.dust.geometry.setDrawRange(0,35);this.scene.traverse(o=>{if(o instanceof T.Mesh&&o.material instanceof T.MeshPhysicalMaterial){o.material.transmission=0;o.material.needsUpdate=true;}});this.resize();}}
  const dt=Math.min((now-this.last)/1000,.05)||.016;this.last=now;if(animate)this.clock+=dt;
  if(!animate&&!this.needsRender&&!this.focusTarget)return;this.needsRender=false;const t=this.clock;
  if(this.focusTarget){const delta=this.focusTarget.clone().sub(this.controls.target).multiplyScalar(this.options.reduced?1:.09);this.controls.target.add(delta);this.camera.position.add(delta);if(delta.length()<.001)this.focusTarget=null;}
  if(!this.hasFitted&&!this.options.reduced&&now-this.started<2500){this.camera.position.z=T.MathUtils.lerp(this.camera.position.z,this.width<650?15:12,.045);}
  (this.dust.material as T.ShaderMaterial).uniforms.time.value=t;
  this.controls.update();this.camera.updateMatrixWorld();const layout=this.labelDirty;this.labelDirty=false;if(layout)this.resetLabelLayout();
  for(const [id,b] of [...this.bodies].sort((a,b)=>a[0]===this.selected?-1:b[0]===this.selected?1:0)){
   const age=Math.max(0,(now-b.born)/1000),appear=!animate?1:Math.min(1,age*1.7),dy=animate?Math.sin(t*.7+b.phase)*.09:0;
   if(this.dragState?.id!==id)b.group.position.lerp(b.target.clone().add(new T.Vector3(0,dy,0)),!animate?1:.18);
   const selected=id===this.selected;let scale=appear*(selected?1.18:1);
   if(b.gone!==null){scale*=!animate?0:Math.max(0,1-(now-b.gone)/650);if(scale<.001){this.disposeObject(b.group);this.bodies.delete(id);continue;}}
   b.group.scale.setScalar(scale);b.mesh.rotation.set(.15+(animate?Math.sin(t*.4+b.phase)*.12:0),animate?Math.sin(t*.3+b.phase)*.22+this.pointer.x*.2:0,animate?Math.sin(t*.2+b.phase)*.08:0);b.halo.quaternion.copy(this.camera.quaternion);
   if(layout)this.project(b.target.clone().add(new T.Vector3(0,-.38,0)),this.nodeLabels.get(id));
  }
  for(const [id,link] of this.links){
   const a=this.bodies.get(link.source),b=this.bodies.get(link.target);if(!a||!b)continue;
   const path=this.connectionPaths.get(id);if(!path)continue;
   const from=a.group.position,to=b.group.position,distance=from.distanceTo(to);
   link.curve.v0.copy(from);link.curve.v2.copy(to);
   const dx=to.x-from.x,dy=to.y-from.y;
   link.curve.v1.copy(from).lerp(to,.5).add(new T.Vector3(-dy*.025,dx*.025,0));
   // Stop before the stars, leaving a small breathing space at each end.
   link.curve.v0.add(link.curve.v1.clone().sub(from).normalize().multiplyScalar(Math.min(a.radius+.06,distance*.24)));
   link.curve.v2.add(link.curve.v1.clone().sub(to).normalize().multiplyScalar(Math.min(b.radius+.06,distance*.24)));
   const points=[link.curve.v0,link.curve.v1,link.curve.v2].map(p=>p.clone().project(this.camera));
   link.visible=distance>.01&&points.every(p=>p.z>-1&&p.z<1);
   path.style.visibility=link.visible?'visible':'hidden';
   if(link.visible){
    const screen=[link.screen.v0,link.screen.v1,link.screen.v2];points.forEach((p,i)=>screen[i].set((p.x*.5+.5)*this.width,(-p.y*.5+.5)*this.height));
    const [p,q,r]=screen;path.setAttribute('d','M '+p.x.toFixed(2)+' '+p.y.toFixed(2)+' Q '+q.x.toFixed(2)+' '+q.y.toFixed(2)+' '+r.x.toFixed(2)+' '+r.y.toFixed(2));
   }
   if(layout)this.project(link.curve.getPoint(.5),this.edgeLabels.get(id),true);
  }
  this.bursts=this.bursts.filter(b=>{const progress=(now-b.at)/1200;if(progress>=1||!animate){this.disposeObject(b.points);return false;}const radius=b.gather?2.4*(1-progress)**2:progress*2.8;const p=b.points.geometry.getAttribute('position') as T.BufferAttribute;for(let i=0;i<p.count;i++)p.setXYZ(i,b.directions[i*3]*radius,b.directions[i*3+1]*radius,b.directions[i*3+2]*radius);p.needsUpdate=true;b.points.material.opacity=(1-progress)*.9;return true;});
  this.renderer.render(this.scene,this.camera);
  if(animate||this.needsRender||this.focusTarget)this.requestFrame();
 };
 private disposeObject(object:T.Object3D){object.removeFromParent();object.traverse(child=>{if(child instanceof T.DirectionalLight)child.shadow.dispose();const mesh=child as T.Mesh;if(mesh.geometry)mesh.geometry.dispose();if(mesh.material){for(const m of Array.isArray(mesh.material)?mesh.material:[mesh.material])m.dispose();}});}
 dispose(){this.mutations.disconnect();this.layoutObserver.disconnect();this.touchHost.removeEventListener('pointerdown',this.wake,true);this.touchHost.removeEventListener('wheel',this.wake);window.removeEventListener('focus',this.visibility);window.removeEventListener('ideac:control-moved',this.changed);this.nodeLabels.clear();this.edgeLabels.clear();this.connectionPaths.clear();this.labelMasks.clear();this.textBounds.clear();this.labelSizes.clear();this.touchHost.removeEventListener('pointerdown',this.touchDown,true);this.touchHost.removeEventListener('pointermove',this.touchMove,true);this.touchHost.removeEventListener('pointerup',this.touchUp,true);this.touchHost.removeEventListener('pointercancel',this.touchUp,true);this.clearHold();this.disposed=true;cancelAnimationFrame(this.frame);this.observer.disconnect();this.controls.dispose();document.removeEventListener('pointerdown',this.outsideTouch,true);this.labels.removeEventListener('pointerdown',this.labelDown,true);this.labels.removeEventListener('click',this.click,true);this.canvas.removeEventListener('click',this.click,true);this.canvas.removeEventListener('pointerdown',this.down,true);this.canvas.removeEventListener('pointermove',this.move);this.canvas.removeEventListener('pointerup',this.up);this.canvas.removeEventListener('pointercancel',this.cancel);this.canvas.removeEventListener('webglcontextlost',this.contextLost);document.removeEventListener('visibilitychange',this.visibility);window.removeEventListener('ideac:activity',this.activity);this.disposeObject(this.scene);this.environment.dispose();this.renderer.dispose();this.renderer.forceContextLoss();}
}

