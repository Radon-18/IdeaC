import {expect,test,vi} from 'vitest';
import {canSaveLogin} from '../src/mobile/login-storage';
test('warns when browser storage throws or silently discards writes without touching existing keys',()=>{
 const values=new Map([['existing','keep']]);
 const storage={setItem:(k:string,v:string)=>{values.set(k,v);},getItem:(k:string)=>values.get(k)??null,removeItem:(k:string)=>{values.delete(k);}};
 expect(canSaveLogin(storage)).toBe(true);expect([...values]).toEqual([['existing','keep']]);
 expect(canSaveLogin({...storage,setItem:vi.fn()})).toBe(false);
 expect(canSaveLogin({...storage,setItem:()=>{throw new Error('blocked');}})).toBe(false);
});
