import {beforeEach,expect,it,vi} from 'vitest';
const native=vi.hoisted(()=>({saveIdea:vi.fn(),shareIdea:vi.fn()}));
vi.mock('@capacitor/core',()=>({Capacitor:{getPlatform:()=> 'android'},registerPlugin:()=>native}));
import {deliverIdeaFile} from '../src/mobile/idea-file';
beforeEach(()=>{vi.clearAllMocks();native.saveIdea.mockResolvedValue({saved:true});native.shareIdea.mockResolvedValue({opened:true});});
it('delivers Word with its selected filename, exact DOCX MIME and unmodified bytes',async()=>{
 const bytes=new Uint8Array([80,75,3,4,255]);
 await deliverIdeaFile(bytes,'docx',true,'我的计划.docx');
 expect(native.shareIdea).toHaveBeenCalledWith({name:'我的计划.docx',mime:'application/vnd.openxmlformats-officedocument.wordprocessingml.document',base64:btoa(String.fromCharCode(...bytes))});
 expect(native.saveIdea).not.toHaveBeenCalled();
});
it('preserves HTML and ZIP save types and reports a cancelled save accurately',async()=>{
 native.saveIdea.mockResolvedValue({saved:false});expect(await deliverIdeaFile(new Uint8Array([1]),'html',false,'花园')).toBe('已取消保存');
 expect(native.saveIdea).toHaveBeenLastCalledWith(expect.objectContaining({name:'花园.html',mime:'text/html'}));
 await deliverIdeaFile(new Uint8Array([1]),'zip',false,'花园');expect(native.saveIdea).toHaveBeenLastCalledWith(expect.objectContaining({name:'花园.zip',mime:'application/zip'}));
});
