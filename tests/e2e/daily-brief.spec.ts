import {test,expect} from '@playwright/test';
import {fixture} from './brief-fixture';
import {defaultSettings,SETTINGS_ID} from '../../src/domain';
const owner='00000000-0000-4000-8000-000000000001';
test('standby diagnostics work without cloud access and refresh from system settings',async({page},info)=>{
 const f=await fixture(page,'granted',true),now=new Date().toISOString();
 f.rows().push({id:SETTINGS_ID,kind:'settings',payload:{...defaultSettings,dailyBrief:true,briefTime:'07:00'},version:1,deleted:false,created_at:now,updated_at:now});
 await page.route('**/functions/v1/briefs',r=>r.fulfill({status:503,json:{error:'offline fixture'}}));
 await page.addInitScript(({owner})=>{
  const device={permission:'granted',enabled:true,owner,bannerReady:true,backgroundRestricted:true,exactReminderAllowed:true,reminderScheduled:true,reminderAt:Date.now()+86400000,probeAt:0,probeHandledAt:0,probeResult:'',appVersion:'0.3.20',standbyEnabled:false,standbyRunning:false,standbyResult:'',batteryUnrestricted:false};
  const calls:string[]=[],values=new Map<string,string>(),win=window as unknown as Record<string,unknown>;win.androidBridge={};win.standbyDevice=device;win.standbyCalls=calls;
  win.Capacitor={PluginHeaders:[{name:'IdeaCBriefs',methods:['status','pendingOpen','updateTime','checkNow','testLater','cancelTest','openBackgroundSettings','setStandby','openBatterySettings'].map(name=>({name,rtype:'promise'}))},{name:'Preferences',methods:['get','set','remove'].map(name=>({name,rtype:'promise'}))},{name:'App',methods:[{name:'addListener',rtype:'callback'},{name:'removeListener',rtype:'promise'}]}],nativeCallback:()=> 'fixture-listener',nativePromise:async(plugin:string,method:string,options:Record<string,unknown>={})=>{
   if(plugin==='Preferences'){if(method==='get')return {value:values.get(String(options.key))??null};if(method==='set')values.set(String(options.key),String(options.value));if(method==='remove')values.delete(String(options.key));return {};}
   if(plugin==='App')return {};calls.push(method);
   if(method==='testLater'){device.probeAt=Date.now()+120000;device.probeResult='pending';}
   if(method==='setStandby'){device.standbyEnabled=options.enabled===true;device.standbyRunning=device.standbyEnabled;return {...device};}
   if(method==='cancelTest'){device.probeAt=0;device.probeResult='';}
   if(['status','checkNow','testLater','cancelTest'].includes(method))return {...device};if(method==='pendingOpen')return {open:false};return {};
  }};
 },{owner});
 await page.goto('/?view=briefs');await expect(page.getByText('通知连接未完成，请重试。',{exact:true})).toBeVisible();
 await expect(page.getByText(/系统限制了 IdeaC 后台运行，可能只有打开应用后才能提醒/)).toBeVisible();
 await page.getByText('通知帮助',{exact:true}).click();const probe=page.getByLabel('待机提醒测试');
 const standby=page.getByRole('switch',{name:'后台持续提醒',exact:true});await expect(standby).not.toBeChecked();
 expect(await page.evaluate(()=>(window as unknown as {standbyCalls:string[]}).standbyCalls.includes('setStandby'))).toBe(false);
 await standby.check();await expect(page.getByLabel('后台持续提醒设置')).toContainText('正在持续运行');
 await page.getByRole('button',{name:'设置电池不限制'}).click();await standby.uncheck();await expect(standby).not.toBeChecked();
 await probe.getByRole('button',{name:'两分钟后测试提醒'}).click();await expect(probe).toContainText('现在返回桌面并锁屏');
 await probe.getByRole('button',{name:'取消待机测试'}).click();await expect(probe.getByRole('button',{name:'两分钟后测试提醒'})).toBeEnabled();
 await probe.getByRole('button',{name:'两分钟后测试提醒'}).click();
 await page.evaluate(()=>{const d=(window as unknown as {standbyDevice:{probeAt:number;probeResult:string;backgroundRestricted:boolean}}).standbyDevice;d.probeAt=Date.now()-60000;d.backgroundRestricted=false;window.dispatchEvent(new Event('ideac:activity'));});
 await expect(probe).toContainText('尚未记录到系统执行');await expect(page.getByRole('button',{name:'查看后台限制'})).toHaveCount(0);
 await probe.getByRole('button',{name:'系统后台设置'}).click();
 await page.evaluate(()=>{const d=(window as unknown as {standbyDevice:{probeHandledAt:number;probeResult:string}}).standbyDevice;d.probeResult='posted';d.probeHandledAt=Date.now();window.dispatchEvent(new Event('focus'));});
 await expect(probe).toContainText('系统已在');await expect(probe).toContainText('IdeaC 0.3.20');
 await expect(probe).not.toContainText('当时手机处于锁屏状态');
 await page.evaluate(()=>{(window as unknown as {standbyDevice:{probeLocked?:boolean}}).standbyDevice.probeLocked=true;window.dispatchEvent(new Event('focus'));});
 await expect(probe).toContainText('当时手机处于锁屏状态');
 const calls=await page.evaluate(()=>(window as unknown as {standbyCalls:string[]}).standbyCalls);expect(calls.filter(x=>x==='testLater')).toHaveLength(2);expect(calls).toContain('openBackgroundSettings');
 await probe.screenshot({path:`.cache/save-reminder-20261123/standby-${info.project.name}.png`});
});
test('home-screen visitor without a session can navigate to account login from notification controls',async({page})=>{
 await page.addInitScript(()=>Object.defineProperty(navigator,'standalone',{value:true,configurable:true}));
 await page.goto('/?view=briefs');
 const login=page.getByRole('button',{name:'登录后开启通知',exact:true});await expect(login).toBeEnabled();await login.click();
 await expect(page.getByText('账号与同步',{exact:true})).toBeVisible();
});

test('failed notification status has a retry action, then a separate permission click',async({page})=>{
 const f=await fixture(page);let failures=1;
 await page.route('**/functions/v1/briefs',async route=>{
  if(route.request().postDataJSON().action==='brief-status'&&failures-->0)return route.fulfill({status:503,json:{error:'通知服务暂时不可用'}});
  return route.fallback();
 });
 await page.goto('/?view=briefs');
 await expect(page.getByText('通知连接未完成，请重试。',{exact:true})).toBeVisible();
 await page.getByRole('button',{name:'重新检查通知',exact:true}).click();
 const enable=page.getByRole('button',{name:'开启此设备通知',exact:true});await expect(enable).toBeEnabled();
 expect(f.actions.every(a=>a==='brief-status')).toBe(true);
 expect(await page.evaluate(()=>(window as unknown as {briefPermissionChecks:boolean[]}).briefPermissionChecks)).toEqual([]);
 await enable.click();await expect(page.getByRole('button',{name:'关闭此设备通知',exact:true})).toBeVisible();
 expect(await page.evaluate(()=>(window as unknown as {briefPermissionChecks:boolean[]}).briefPermissionChecks)).toEqual([true]);
});

test('unsupported notification environment displays its requirement next to the unavailable action',async({page})=>{
 const f=await fixture(page);await page.addInitScript(()=>{delete (window as unknown as {PushManager?:unknown}).PushManager;});
 await page.goto('/?view=briefs');await expect(page.locator('#brief-device-help')).toContainText('当前浏览器不支持系统通知');
 await expect(page.getByRole('button',{name:'开启此设备通知',exact:true})).toBeDisabled();expect(f.actions.every(a=>a==='brief-status')).toBe(true);
});

test('an unconfigured notification service offers recheck without claiming permission is ready',async({page})=>{
 await fixture(page);await page.route('**/functions/v1/briefs',route=>route.fulfill({json:{enabled:false,webPush:false,publicKey:null,scheduler:true}}));
 await page.goto('/?view=briefs');await expect(page.getByText('通知服务尚未就绪，可重新检查。',{exact:true})).toBeVisible();
 const retry=page.getByRole('button',{name:'重新检查通知',exact:true});await expect(retry).toBeEnabled();await retry.click();
 await expect(page.getByText('通知服务尚未就绪，可重新检查。',{exact:true})).toBeVisible();
 expect(await page.evaluate(()=>(window as unknown as {briefPermissionChecks:boolean[]}).briefPermissionChecks)).toEqual([]);
});
test('brief switch and chosen time synchronize and survive reopening',async({page})=>{
 const f=await fixture(page);await page.goto('/?view=briefs');await expect(page.getByRole('switch',{name:'开启每日 AI 简报'})).toBeEnabled();await page.getByRole('switch',{name:'开启每日 AI 简报'}).check();await page.getByLabel('每日简报时间').fill('19:45');await page.getByRole('button',{name:'保存时间'}).click();
 await expect.poll(()=>f.rows().some(r=>(r.payload as {briefTime?:string})?.briefTime==='19:45')).toBe(true);await page.reload();await expect(page.getByLabel('每日简报时间')).toHaveValue('19:45');await expect(page.getByRole('switch',{name:'开启每日 AI 简报'})).toBeChecked();
 expect(f.actions.every(a=>a==='brief-status')).toBe(true);expect(await page.evaluate(()=>document.documentElement.scrollWidth<=innerWidth)).toBe(true);
 await page.screenshot({path:`.cache/daily-brief-20261029/brief-${test.info().project.name}.png`,fullPage:true});
});
test('device permission, test and disabling notifications are explicit and never call AI',async({page})=>{
 const f=await fixture(page);await page.goto('/?view=briefs');await page.getByRole('button',{name:'开启此设备通知',exact:true}).click();await expect(page.getByRole('button',{name:'关闭此设备通知'})).toBeVisible();await page.getByText('通知帮助',{exact:true}).click();await page.getByRole('button',{name:'发送测试通知'}).click();await expect(page.getByRole('status').filter({hasText:'不消耗 AI'})).toBeVisible();await page.getByRole('button',{name:'关闭此设备通知'}).click();await expect(page.getByRole('button',{name:'开启此设备通知',exact:true})).toBeVisible();expect(f.actions.filter(a=>a!=='brief-status')).toEqual(['brief-register','brief-test','brief-disable']);
});
test('denied notification permission never registers the device',async({page})=>{
 const f=await fixture(page,'denied');await page.goto('/?view=briefs');await page.getByRole('button',{name:'开启此设备通知',exact:true}).click();await expect(page.getByRole('alert')).toContainText('未获允许');expect(f.actions.every(a=>a==='brief-status')).toBe(true);
});
test('clicking a system notification opens briefs and closes a foreground editor',async({page})=>{
 await page.goto('/');await page.getByLabel('快速记录').fill('通知跳转');await page.getByRole('button',{name:'收下这个想法'}).click();await expect(page.getByRole('dialog')).toBeVisible();await page.evaluate(()=>navigator.serviceWorker.dispatchEvent(new MessageEvent('message',{data:{type:'ideac:open-briefs'}})));await expect(page.getByRole('dialog')).toHaveCount(0);await expect(page.getByRole('heading',{name:'每日简报',exact:true}).first()).toBeVisible();
});

test('an existing Android channel below banner importance offers settings and refreshes on return',async({page})=>{
 const f=await fixture(page,'granted',true);
 await page.addInitScript(({owner})=>{
  const device={permission:'granted',enabled:true,owner,bannerReady:false};const calls:string[]=[];const values=new Map<string,string>();
  const win=window as unknown as Record<string,unknown>;win.androidBridge={};win.briefDeviceFixture=device;win.briefNativeCalls=calls;
  win.Capacitor={PluginHeaders:[
   {name:'IdeaCBriefs',methods:['status','pendingOpen','updateTime','openSettings','test','checkNow'].map(name=>({name,rtype:'promise'}))},
   {name:'Preferences',methods:['get','set','remove'].map(name=>({name,rtype:'promise'}))},
   {name:'App',methods:[{name:'addListener',rtype:'callback'},{name:'removeListener',rtype:'promise'}]}
  ],nativeCallback:()=> 'fixture-listener',nativePromise:async(plugin:string,method:string,options:Record<string,string>={})=>{
   if(plugin==='Preferences'){if(method==='get')return {value:values.get(options.key)??null};if(method==='set')values.set(options.key,options.value);if(method==='remove')values.delete(options.key);return {};}
   if(plugin==='App')return {};
   calls.push(method);if(method==='status')return {...device};if(method==='pendingOpen')return {open:false};return {};
  }};
 },{owner});
 await page.goto('/?view=briefs');
 await expect(page.getByText('当前通知级别不支持横幅')).toBeVisible();
 await page.getByRole('button',{name:'开启横幅提醒',exact:true}).click();
 await expect.poll(()=>page.evaluate(()=> (window as unknown as {briefNativeCalls:string[]}).briefNativeCalls.includes('openSettings'))).toBe(true);
 // Model the OS setting changed by the person, then the application returning to the foreground.
 await page.waitForTimeout(550);
 await page.evaluate(()=>{(window as unknown as {briefDeviceFixture:{bannerReady:boolean}}).briefDeviceFixture.bannerReady=true;window.dispatchEvent(new Event('focus'));});
 await expect(page.getByText('当前通知级别不支持横幅')).toHaveCount(0);
 await page.getByText('通知帮助',{exact:true}).click();await page.getByRole('button',{name:'发送测试通知'}).click();
 await expect.poll(()=>page.evaluate(()=> (window as unknown as {briefNativeCalls:string[]}).briefNativeCalls.includes('test'))).toBe(true);
 expect(f.actions.every(a=>a==='brief-status')).toBe(true);
});

test('Android checks the real brief separately from a local popup and shows failed retrieval',async({page})=>{
 await fixture(page,'granted',true);
 await page.addInitScript(({owner})=>{
  const device={permission:'granted',enabled:true,owner,bannerReady:true,jobScheduled:true,lastResult:'connection_failed',lastCheckAt:Date.now(),lastSource:'background'};
  const calls:string[]=[],values=new Map<string,string>();const win=window as unknown as Record<string,unknown>;win.androidBridge={};win.briefDeviceFixture=device;win.briefNativeCalls=calls;
  win.Capacitor={PluginHeaders:[{name:'IdeaCBriefs',methods:['status','pendingOpen','updateTime','checkNow','test'].map(name=>({name,rtype:'promise'}))},{name:'Preferences',methods:['get','set','remove'].map(name=>({name,rtype:'promise'}))},{name:'App',methods:[{name:'addListener',rtype:'callback'},{name:'removeListener',rtype:'promise'}]}],nativeCallback:()=> 'fixture-listener',nativePromise:async(plugin:string,method:string,options:Record<string,string>={})=>{
   if(plugin==='Preferences'){if(method==='get')return {value:values.get(options.key)??null};if(method==='set')values.set(options.key,options.value);if(method==='remove')values.delete(options.key);return {};}
   if(plugin==='App')return {};calls.push(method);
   if(method==='status'||method==='checkNow')return {...device};if(method==='pendingOpen')return {open:false};return {};
  }};
 },{owner});
 await page.goto('/?view=briefs');await page.getByText('通知帮助',{exact:true}).click();await expect(page.getByText('连接未完成，下次会重试；可点“检查今日简报”立即重试。',{exact:true})).toBeVisible();
 await expect.poll(()=>page.evaluate(()=>(window as unknown as {briefNativeCalls:string[]}).briefNativeCalls.filter(x=>x==='checkNow').length)).toBe(1);
 await page.evaluate(()=>{(window as unknown as {briefDeviceFixture:{lastResult:string}}).briefDeviceFixture.lastResult='notified';});
 await page.getByRole('button',{name:'检查今日简报',exact:true}).click();
 await expect(page.getByText('今日简报提醒已交给系统；是否弹窗还取决于系统通知设置。',{exact:true})).toBeVisible();
 expect(await page.evaluate(()=>(window as unknown as {briefNativeCalls:string[]}).briefNativeCalls.filter(x=>x==='checkNow').length)).toBe(2);
 expect(await page.evaluate(()=>(window as unknown as {briefNativeCalls:string[]}).briefNativeCalls.includes('test'))).toBe(false);
});

test('manual website update discovers a waiting version without reloading an unsaved draft',async({page})=>{
 await page.addInitScript(()=>{
  const state={ready:false,calls:0};(window as unknown as {updateFixture:typeof state}).updateFixture=state;
  Object.defineProperty(navigator.serviceWorker,'getRegistration',{value:async()=>({update:async()=>{state.calls++;},get waiting(){return state.ready?{}:null;}})});
 });
 await page.goto('/');await page.getByLabel('快速记录').fill('保留这段尚未提交的文字');
 await page.evaluate(()=>(window as unknown as {updateFixture:{ready:boolean}}).updateFixture.ready=true);
 await page.getByRole('button',{name:'更多功能',exact:true}).click();await page.getByRole('button',{name:'检查网页更新',exact:true}).click();
 await expect(page.getByRole('button',{name:'重新加载更新',exact:true})).toBeVisible();
 await expect(page.getByLabel('快速记录')).toHaveValue('保留这段尚未提交的文字');
 await page.getByRole('button',{name:'稍后',exact:true}).click();await expect(page.getByLabel('快速记录')).toHaveValue('保留这段尚未提交的文字');
});

test('Android offers scheduled reminder access and applies the saved schedule without default overwrite',async({page})=>{
 const f=await fixture(page,'granted',true),now=new Date().toISOString();
 f.rows().push({id:SETTINGS_ID,kind:'settings',payload:{...defaultSettings,dailyBrief:true,briefTime:'07:00'},version:1,deleted:false,created_at:now,updated_at:now});
 await page.addInitScript(({owner})=>{
  const tomorrow=new Date(Date.now()+86400000+8*3600000).toISOString().slice(0,10);
  const device={permission:'granted',enabled:true,owner,bannerReady:true,exactReminderAllowed:false,clockRegistered:false,reminderScheduled:true,reminderExact:false,reminderAt:Date.parse(`${tomorrow}T07:00:00+08:00`),time:'07:00'};
  const calls:{method:string;options:Record<string,unknown>}[]=[],values=new Map<string,string>(),win=window as unknown as Record<string,unknown>;win.androidBridge={};win.reminderDevice=device;win.reminderCalls=calls;
  win.Capacitor={PluginHeaders:[{name:'IdeaCBriefs',methods:['status','pendingOpen','updateTime','checkNow','openReminderSettings'].map(name=>({name,rtype:'promise'}))},{name:'Preferences',methods:['get','set','remove'].map(name=>({name,rtype:'promise'}))},{name:'App',methods:[{name:'addListener',rtype:'callback'},{name:'removeListener',rtype:'promise'}]}],nativeCallback:()=> 'fixture-listener',nativePromise:async(plugin:string,method:string,options:Record<string,unknown>={})=>{
   if(plugin==='Preferences'){if(method==='get')return {value:values.get(String(options.key))??null};if(method==='set')values.set(String(options.key),String(options.value));if(method==='remove')values.delete(String(options.key));return {};}
   if(plugin==='App')return {};calls.push({method,options});
   if(method==='updateTime'){device.time=String(options.time);device.reminderScheduled=options.enabled===true;return {};}
   if(method==='openReminderSettings'){
    device.exactReminderAllowed=win.grantAlarmAccess===true;
    device.clockRegistered=device.reminderExact=device.exactReminderAllowed;
    return {...device};
   }
   if(method==='status'||method==='checkNow')return {...device};if(method==='pendingOpen')return {open:false};return {};
  }};
 },{owner});
 await page.goto('/?view=briefs');const grant=page.getByRole('button',{name:'允许准时提醒',exact:true});await expect(grant).toBeVisible();
 await expect(page.getByLabel('本机定时提醒')).toContainText('普通提醒，锁屏时可能延后');
 await expect(page.getByLabel('本机定时提醒')).toContainText('07:00');
 await page.getByLabel('本机定时提醒').screenshot({path:`.cache/morning-reminder-20261122/permission-${test.info().project.name}.png`});
 await grant.click();
 expect(await page.evaluate(()=>(window as unknown as {reminderCalls:{method:string}[]}).reminderCalls.some(c=>c.method==='openReminderSettings'))).toBe(true);
 await expect(grant).toBeEnabled();
 await expect(page.getByLabel('本机定时提醒')).toContainText('普通提醒，锁屏时可能延后');
 await page.evaluate(()=>{(window as unknown as {grantAlarmAccess:boolean}).grantAlarmAccess=true;});
 await grant.click();
 await expect(grant).toHaveCount(0);await expect(page.getByLabel('本机定时提醒')).toContainText('已登记系统准时闹钟');
 await expect(page.getByLabel('本机定时提醒')).toContainText('07:00');
 const scheduled=await page.evaluate(()=>(window as unknown as {reminderCalls:{method:string;options:Record<string,unknown>}[]}).reminderCalls.filter(c=>c.method==='updateTime'));
 expect(scheduled.length).toBeGreaterThan(0);expect(scheduled.every(c=>c.options.owner===owner&&c.options.time==='07:00'&&c.options.enabled===true)).toBe(true);
 await page.screenshot({path:`.cache/morning-reminder-20261122/reminder-${test.info().project.name}.png`,fullPage:true});
 let releaseSave!:()=>void;const saving=new Promise<void>(resolve=>releaseSave=resolve);
 await page.route('**/rest/v1/rpc/mutate_record',async route=>{await saving;await route.fallback();});
 await page.getByRole('switch',{name:'开启每日 AI 简报'}).uncheck();
 await expect.poll(()=>page.evaluate(()=>(window as unknown as {reminderCalls:{method:string;options:Record<string,unknown>}[]}).reminderCalls.some(c=>c.method==='updateTime'&&c.options.enabled===false))).toBe(true);
 try{await expect.poll(()=>page.evaluate(()=>(window as unknown as {reminderCalls:{method:string;options:Record<string,unknown>}[]}).reminderCalls.some(c=>c.method==='updateTime'&&c.options.enabled===false&&c.options.cloudPending===true))).toBe(true);}finally{releaseSave();}
 await expect(page.getByLabel('本机定时提醒')).toHaveCount(0);
 expect(f.actions.every(a=>a==='brief-status')).toBe(true);
});
