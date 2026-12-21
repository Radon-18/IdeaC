import {test,expect,vi,afterEach} from 'vitest';
import {readViewMode,writeViewMode} from '../src/data/view-mode';
afterEach(()=>vi.unstubAllGlobals());
test('defaults to minimal, remembers classic, and rejects unknown saved values',()=>{
 const data=new Map<string,string>();vi.stubGlobal('localStorage',{getItem:(k:string)=>data.get(k)??null,setItem:(k:string,v:string)=>data.set(k,v)});
 expect(readViewMode()).toBe('minimal');expect(writeViewMode('classic')).toBe(true);expect(readViewMode()).toBe('classic');writeViewMode('minimal');expect(readViewMode()).toBe('minimal');data.set('ideac:view-mode','unexpected');expect(readViewMode()).toBe('minimal');
});
test('a blocked preference store does not prevent opening the simple workspace',()=>{
 vi.stubGlobal('localStorage',{getItem:()=>{throw Error('blocked');},setItem:()=>{throw Error('blocked');}});expect(readViewMode()).toBe('minimal');expect(writeViewMode('classic')).toBe(false);
});
