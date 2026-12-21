import {test,expect} from 'vitest';
import {applyPhotoAnalysis,BODY_PHOTOS_ID,type Pages,type Photo} from '../src/mobile/photo-analysis';
import {payloadSchemas} from '../src/domain';
const photo:Photo={id:crypto.randomUUID(),type:'image',src:'data:image/jpeg;base64,/9j/2Q==',caption:''};
const pages:Pages=[{id:BODY_PHOTOS_ID,title:'正文图片',blocks:[photo]}];
test('recognition preserves edits and never restores a deleted image or page',()=>{
 expect(applyPhotoAnalysis(pages,BODY_PHOTOS_ID,photo,'汤锅')[0].blocks[0]).toMatchObject({caption:'AI：汤锅'});
 expect(applyPhotoAnalysis([],BODY_PHOTOS_ID,photo,'汤锅')).toEqual([]);
 expect(applyPhotoAnalysis([{...pages[0],blocks:[]}],BODY_PHOTOS_ID,photo,'汤锅')[0].blocks).toEqual([]);
 const edited=[{...pages[0],title:'新标题',blocks:[{...photo,caption:'我的说明'}]}];expect(applyPhotoAnalysis(edited,BODY_PHOTOS_ID,photo,'汤锅')).toEqual(edited);
});
test('body photos retain compatibility with existing idea records',()=>{
 const result=payloadSchemas.idea.parse({title:'吃饭',body:'明天',notes:pages,status:'new',tags:[],category:'',position:{x:0,y:0},watch:false});expect(result.notes).toEqual(pages);
});
