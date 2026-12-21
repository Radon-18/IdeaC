import {test,expect,vi} from 'vitest';
import {AIProvider} from '../supabase/functions/_shared/providers';
import {ResearchService,type ResearchStore} from '../supabase/functions/_shared/service';
import {defaultSettings,SETTINGS_ID} from '../src/domain';
const src='data:image/jpeg;base64,/9j/2Q==';
const env={DEEPSEEK_API_KEY:'private-test-only',DEEPSEEK_MODEL:'deepseek-flash'};
test('image analysis sends actual pixels in a user message and validates concise output',async()=>{
 const request=vi.fn(async(_url:unknown,init?:RequestInit)=>{const body=JSON.parse(String(init?.body));expect(body.model).toBe('deepseek-flash');expect(body.messages[1].content).toEqual([{type:'text',text:expect.stringContaining('火锅')},{type:'image_url',image_url:{url:src}}]);return Response.json({choices:[{message:{content:JSON.stringify({analysis:'图片中有一锅清汤，具体食材看不清。'})}}]});});
 const ai=new AIProvider(env,request);expect(await ai.describeImage(src,'火锅')).toEqual({analysis:'图片中有一锅清汤，具体食材看不清。'});
 await expect(ai.describeImage('https://private.invalid/photo','')).rejects.toThrow();expect(request).toHaveBeenCalledTimes(1);
});
test('unsupported models and malformed image answers never pretend recognition succeeded',async()=>{
 const request=vi.fn(async()=>Response.json({choices:[{message:{content:'{"analysis":""}'}}]}));
 await expect(new AIProvider({...env,DEEPSEEK_MODEL:'text-only'},request).describeImage(src,'')).rejects.toThrow();expect(request).not.toHaveBeenCalled();
 await expect(new AIProvider(env,request).describeImage(src,'')).rejects.toThrow();
});
test('vision respects disabled AI and daily quota without writing the user idea',async()=>{
 const ai=new AIProvider(env);const describe=vi.spyOn(ai,'describeImage').mockResolvedValue({analysis:'一张照片'});
 const put=vi.fn(),reserve=vi.fn(async()=>false);
 const store:ResearchStore={list:async()=>[],put,reserve,available:async()=>true};
 const service=new ResearchService(store,ai,env);
 await expect(service.image(src,'')).rejects.toThrow('上限');expect(describe).not.toHaveBeenCalled();
 reserve.mockResolvedValue(true);expect(await service.image(src,'')).toEqual({analysis:'一张照片'});expect(put).not.toHaveBeenCalled();
 store.list=async()=>[{id:SETTINGS_ID,kind:'settings',payload:{...defaultSettings,chat:false},version:1,deleted:false,createdAt:new Date().toISOString(),updatedAt:new Date().toISOString()}];
 await expect(service.image(src,'')).rejects.toThrow('关闭');expect(describe).toHaveBeenCalledTimes(1);
});
