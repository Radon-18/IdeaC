import {test,expect,vi} from 'vitest';
import {readFileSync} from 'node:fs';
import {runInNewContext} from 'node:vm';
test('push notifications bound untrusted text and navigate only to the brief view',async()=>{
 const handlers:Record<string,(e:unknown)=>void>={},showNotification=vi.fn(),openWindow=vi.fn();let task:Promise<unknown>|undefined;
 runInNewContext(readFileSync('public/brief-push-sw.js','utf8'),{self:{location:{origin:'https://demo.example.test'},addEventListener:(name:string,fn:(e:unknown)=>void)=>handlers[name]=fn,registration:{showNotification},clients:{matchAll:async()=>[],openWindow}},URL});
 handlers.push({data:{json:()=>({title:'t'.repeat(200),body:'b'.repeat(500),day:'https://attacker.invalid'})},waitUntil:(p:Promise<unknown>)=>task=p});await task;
 expect(showNotification).toHaveBeenCalledOnce();const [title,options]=showNotification.mock.calls[0];expect(title.length).toBeLessThanOrEqual(80);expect(options.body.length).toBeLessThanOrEqual(240);
 handlers.notificationclick({notification:{data:{url:'https://attacker.invalid'},close:vi.fn()},waitUntil:(p:Promise<unknown>)=>task=p});await task;expect(openWindow).toHaveBeenCalledWith('https://demo.example.test/?view=briefs');
});
test('market and preview pushes require the active device, stale or unbound data cannot leak on logout',async()=>{
 const handlers:Record<string,(e:unknown)=>void>={},showNotification=vi.fn();let task:Promise<unknown>|undefined;
 let active:string|null='new';
 const caches={open:async()=>({match:async()=>active?new Response(active):undefined})};
 runInNewContext(readFileSync('public/brief-push-sw.js','utf8'),{self:{caches,addEventListener:(name:string,fn:(e:unknown)=>void)=>handlers[name]=fn,registration:{showNotification}},URL});
 const push=async(kind:string,deviceId?:string)=>{handlers.push({data:{json:()=>({kind,deviceId,day:'2026-12-15',body:'private'})},waitUntil:(p:Promise<unknown>)=>task=p});await task;};
 await push('market','previous');await push('market');await push('brief','previous');expect(showNotification).not.toHaveBeenCalled();
 await push('market','new');expect(showNotification).toHaveBeenCalledWith('IdeaC · 市场变化',expect.objectContaining({tag:'ideac-market',body:expect.not.stringContaining('private')}));
 active=null;await push('market','new');await push('brief','new');expect(showNotification).toHaveBeenCalledOnce();
 await push('brief');expect(showNotification.mock.calls[1]?.[1].body).not.toContain('private');
});
