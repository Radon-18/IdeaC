import {describe,it,expect} from 'vitest';
import {captureText,mergeTags} from '../src/mobile/capture-text';

describe('quick capture preserves independent title and body',()=>{
 it('leaves a single thought out of the body',()=>{expect(captureText('  关于书签 UI 设计  ')).toEqual({title:'关于书签 UI 设计',body:''});});
 it('keeps subsequent paragraphs without repeating the title',()=>{expect(captureText('周末计划\r\n去公园\r\n\r\n带上相机')).toEqual({title:'周末计划',body:'去公园\n\n带上相机'});});
 it('preserves text beyond the title limit',()=>{const first='想'.repeat(170);const result=captureText(first+'\n后续');expect(result.title).toHaveLength(160);expect(result.body).toBe('想'.repeat(10)+'\n后续');});
});
describe('multiple tags',()=>{
 it('merges Chinese separators, removes duplicate and empty tags',()=>{expect(mergeTags(['生活'],'生活，工作 #旅行\n读书')).toEqual(['生活','工作','旅行','读书']);});
 it('enforces the existing limits',()=>{expect(mergeTags([], '长'.repeat(41))[0]).toHaveLength(40);expect(mergeTags(Array.from({length:30},(_,i)=>String(i)),'更多')).toHaveLength(30);});
});
