import {expect,test,vi} from 'vitest';
import {deliverIdeaFile} from '../src/mobile/idea-file';
import {downloadBackup} from '../src/mobile/backup-file';

const file=vi.hoisted(()=>({
 writeFile:vi.fn(async({path}:{path:string})=>({uri:'file:///cache/'+path})),
 rmdir:vi.fn(async()=>{}),share:vi.fn()
}));
vi.mock('@capacitor/core',()=>({Capacitor:{getPlatform:()=> 'ios'},registerPlugin:()=>({})}));
vi.mock('@capacitor/filesystem',()=>({Filesystem:file,Directory:{Cache:'CACHE'}}));
vi.mock('@capacitor/share',()=>({Share:file}));

test('iOS shares the named document, then removes the temporary directory',async()=>{
 const result=await deliverIdeaFile(new Uint8Array([1,2,3]),'docx',true,'计划.docx');
 expect(result).toContain('已分享');
 const {path}=file.writeFile.mock.calls[0][0];
 expect(path.endsWith('/计划.docx')).toBe(true);
 expect(file.writeFile).toHaveBeenCalledWith(expect.objectContaining({data:'AQID',directory:'CACHE'}));
 expect(file.share).toHaveBeenCalledWith(expect.objectContaining({files:['file:///cache/'+path]}));
 expect(file.rmdir).toHaveBeenCalledWith({path:path.split('/')[0],directory:'CACHE',recursive:true});
});

test('cancelling a backup does not claim it was saved',async()=>{
 file.share.mockRejectedValueOnce(new Error('Share canceled'));
 const before=file.rmdir.mock.calls.length;
 expect(await downloadBackup('{"想法":1}')).toBe(false);
 expect(file.rmdir).toHaveBeenCalledTimes(before+1);
});
