import {expect,test} from 'vitest';
import {touchTransform} from '../src/space/touch-camera';
test('pinch zoom and two-finger pan are independent and finite for overlapping fingers',()=>{
 const start=[{x:100,y:100},{x:200,y:100}];
 expect(touchTransform(start,[{x:50,y:100},{x:250,y:100}])).toEqual({x:0,y:0,scale:.5});
 expect(touchTransform(start,[{x:120,y:130},{x:220,y:130}])).toEqual({x:20,y:30,scale:1});
 expect(Number.isFinite(touchTransform(start,[start[0],start[0]]).scale)).toBe(true);
});
