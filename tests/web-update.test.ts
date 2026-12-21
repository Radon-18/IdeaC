import {describe,it,expect,vi,afterEach} from 'vitest';
import {checkWebRegistration,activateWebUpdate} from '../src/mobile/web-update';

describe('explicit web update activation',()=>{
 it('reloads on the native controller event even when a library marks the update external',async()=>{
  const events=new EventTarget(),before={},after={},reload=vi.fn();
  const waiting={postMessage:vi.fn(()=>{Object.assign(events,{controller:after});events.dispatchEvent(new Event('controllerchange'));})};
  Object.assign(events,{controller:before,getRegistration:async()=>({waiting})});
  await activateWebUpdate(events as unknown as ServiceWorkerContainer,reload);
  expect(waiting.postMessage).toHaveBeenCalledWith({type:'SKIP_WAITING'});expect(reload).toHaveBeenCalledOnce();
  events.dispatchEvent(new Event('controllerchange'));expect(reload).toHaveBeenCalledOnce();
 });
 it('reloads an explicitly requested update whose worker already activated',async()=>{
  const reload=vi.fn(),events=Object.assign(new EventTarget(),{controller:{},getRegistration:async()=>({active:{state:'activated'}})});
  await activateWebUpdate(events as unknown as ServiceWorkerContainer,reload);expect(reload).toHaveBeenCalledOnce();
 });
 it('times out without reloading or retaining its event listener',async()=>{
  vi.useFakeTimers();const reload=vi.fn(),events=Object.assign(new EventTarget(),{controller:{},getRegistration:async()=>({waiting:{postMessage:vi.fn()}})});
  const request=activateWebUpdate(events as unknown as ServiceWorkerContainer,reload),assertion=expect(request).rejects.toThrow('超时');
  await vi.advanceTimersByTimeAsync(20001);await assertion;Object.assign(events,{controller:{}});events.dispatchEvent(new Event('controllerchange'));expect(reload).not.toHaveBeenCalled();vi.useRealTimers();
 });
 it('fails visibly when no registration is available',async()=>{
  const reload=vi.fn(),events=Object.assign(new EventTarget(),{controller:null,getRegistration:async()=>undefined});
  await expect(activateWebUpdate(events as unknown as ServiceWorkerContainer,reload)).rejects.toThrow('重新打开');expect(reload).not.toHaveBeenCalled();
 });
});
afterEach(()=>vi.useRealTimers());
describe('web update check',()=>{
 it('checks the registration and reports an existing waiting update without activating it',async()=>{
  const postMessage=vi.fn(),update=vi.fn().mockResolvedValue(undefined);const reg={update,waiting:{postMessage}} as unknown as ServiceWorkerRegistration;
  expect(await checkWebRegistration(reg)).toBe('ready');expect(update).toHaveBeenCalledOnce();expect(postMessage).not.toHaveBeenCalled();
 });
 it('waits for a downloaded update before showing ready',async()=>{
  const worker=Object.assign(new EventTarget(),{state:'installing'});
  const reg={update:vi.fn().mockResolvedValue(undefined),installing:worker,waiting:null} as unknown as ServiceWorkerRegistration;
  const result=checkWebRegistration(reg);await Promise.resolve();
  worker.state='installed';worker.dispatchEvent(new Event('statechange'));
  expect(await result).toBe('ready');
 });
 it('reports no update and connection failure accurately',async()=>{
  expect(await checkWebRegistration({update:vi.fn().mockResolvedValue(undefined)} as unknown as ServiceWorkerRegistration)).toBe('current');
  await expect(checkWebRegistration({update:vi.fn().mockRejectedValue(new Error('offline'))} as unknown as ServiceWorkerRegistration)).rejects.toThrow('offline');
 });
 it('bounds a hung network check',async()=>{
  vi.useFakeTimers();const result=checkWebRegistration({update:()=>new Promise(()=>{})} as unknown as ServiceWorkerRegistration);
  const assertion=expect(result).rejects.toThrow('超时');await vi.advanceTimersByTimeAsync(20000);await assertion;
 });
});
