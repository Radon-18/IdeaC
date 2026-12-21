// Check/download only. Activating a new worker stays behind the user's reload button.
// Use the browser event directly: library "external update" heuristics can miss
// the reload after a recently installed worker takes control.
export function activateWebUpdate(container:ServiceWorkerContainer,reload:()=>void):Promise<void>{
 return new Promise((resolve,reject)=>{
  const previous=container.controller;let settled=false,installing:ServiceWorker|null=null;
  const cleanup=()=>{settled=true;clearTimeout(timer);container.removeEventListener('controllerchange',changed);installing?.removeEventListener('statechange',installed);};
  const fail=(error:unknown)=>{if(settled)return;cleanup();reject(error);};
  const finish=()=>{if(settled)return;cleanup();resolve();reload();};
  const changed=()=>{if(container.controller&&container.controller!==previous)finish();};
  const activate=(worker:ServiceWorker)=>{try{worker.postMessage({type:'SKIP_WAITING'});}catch(error){fail(error);}};
  const installed=()=>{if(installing?.state==='installed')activate(installing);else if(installing?.state==='redundant')fail(new Error('更新下载未完成，请重新检查'));};
  const timer=setTimeout(()=>fail(new Error('更新超时，请重新检查后重试')),20000);
  container.addEventListener('controllerchange',changed);
  void container.getRegistration().then(registration=>{
   if(settled)return;
   if(!registration){fail(new Error('此页面尚未启用更新，请保存内容后重新打开'));return;}
   if(registration.waiting){activate(registration.waiting);return;}
   installing=registration.installing;
   if(installing){installing.addEventListener('statechange',installed);installed();return;}
   if(registration.active?.state==='activated')finish();
   else fail(new Error('更新暂未准备好，请重新检查'));
  }).catch(fail);
 });
}

export function checkWebRegistration(registration:ServiceWorkerRegistration):Promise<'ready'|'current'>{
 return new Promise((resolve,reject)=>{
  let worker:ServiceWorker|null=null,settled=false;
  const cleanup=()=>{settled=true;clearTimeout(timer);worker?.removeEventListener('statechange',changed);};
  const finish=(value:'ready'|'current')=>{cleanup();resolve(value);};
  const changed=()=>{if(worker?.state==='installed')finish('ready');else if(worker?.state==='redundant'){cleanup();reject(new Error('更新下载未完成，请重试'));}};
  const timer=setTimeout(()=>{cleanup();reject(new Error('检查更新超时，请联网后重试'));},20000);
  void registration.update().then(()=>{
   if(settled)return;
   if(registration.waiting){finish('ready');return;}
   worker=registration.installing;
   if(!worker){finish('current');return;}
   worker.addEventListener('statechange',changed);changed();
  }).catch(error=>{cleanup();reject(error);});
 });
}
