import {expect,test} from 'vitest';
import {nativeAuthStorage} from '../src/mobile/native-auth-storage';
test('native session survives adapter recreation, migrates legacy storage and signout cannot revive it',async()=>{
 const disk=new Map<string,string>(),legacy=new Map([['session','existing-session']]);
 const prefs={get:async({key}:{key:string})=>({value:disk.get(key)??null}),set:async({key,value}:{key:string;value:string})=>{disk.set(key,value);},remove:async({key}:{key:string})=>{disk.delete(key);}};
 const old={getItem:(key:string)=>legacy.get(key)??null,removeItem:(key:string)=>{legacy.delete(key);}};
 const first=nativeAuthStorage(prefs,old);expect(await first.getItem('session')).toBe('existing-session');
 await first.setItem('session','refreshed-session');
 const reopened=nativeAuthStorage(prefs,old);expect(await reopened.getItem('session')).toBe('refreshed-session');
 await reopened.removeItem('session');expect(await nativeAuthStorage(prefs,old).getItem('session')).toBeNull();
});
