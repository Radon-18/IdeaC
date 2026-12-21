import { expect, test } from '@playwright/test';
import { defaultSettings, SETTINGS_ID } from '../../src/domain';
import { fixture } from './brief-fixture';

test.use({ timezoneId: 'Asia/Shanghai' });

test('iOS uses device reminders without registering a Safari subscription', async ({page})=>{
 const account=await fixture(page);
 const now=new Date().toISOString();
 account.rows().push({id:SETTINGS_ID,kind:'settings',payload:{...defaultSettings,dailyBrief:true,briefTime:'07:00'},version:1,deleted:false,created_at:now,updated_at:now});
 await page.addInitScript(()=>{
  const win=window as unknown as Record<string,unknown>;
  const values=new Map<string,string>();
  let pending:{id:number}[]=[];
  win.webkit={messageHandlers:{bridge:{}}};
  const plugins={App:['addListener','removeListener'],Preferences:['set','get','remove'],LocalNotifications:['addListener','removeListener','getPending','schedule','cancel','checkPermissions','requestPermissions']};
  win.Capacitor={
   PluginHeaders:Object.entries(plugins).map(([name,methods])=>({name,methods:methods.map(name=>({name,rtype:name==='addListener'?'callback':'promise'}))})),
   nativeCallback:()=> 'listener',
   nativePromise:async(plugin:string,method:string,options:{key:string;value:string;notifications:{id:number}[]})=>{
    if(plugin==='Preferences'){
     if(method==='get')return {value:values.get(options.key)??null};
     if(method==='set')values.set(options.key,options.value);
     if(method==='remove')values.delete(options.key);
    }
    if(plugin==='LocalNotifications'){
     if(method.endsWith('Permissions'))return {display:'granted'};
     if(method==='schedule')pending=options.notifications;
     if(method==='cancel')pending=[];
     win.iosPending=pending;
     return {notifications:pending};
    }
    return {};
   }
  };
 });
 await page.goto('/?view=briefs');
 await expect(page.getByLabel('每日简报时间')).toHaveValue('07:00');
 const toggle=page.getByRole('button',{name:'开启本机提醒'});
 await expect(toggle).toBeEnabled({timeout:5000});
 await toggle.click();
 await expect(page.getByText('每天 07:00 提醒 · 北京时间')).toBeVisible();
 const requests=()=>page.evaluate(()=>(window as unknown as {iosPending:unknown[]}).iosPending);
 expect(await requests()).toMatchObject([{title:'每日简报提醒',schedule:{on:{hour:7,minute:0}}}]);
 await page.getByRole('button',{name:'关闭本机提醒'}).click();
 await expect.poll(requests).toEqual([]);
 expect(account.actions).not.toContain('brief-register');
});
