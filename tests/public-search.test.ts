import {test,expect,vi} from 'vitest';
import {publicSearchProvider,searchPublicWeb,validateSearchQuery} from '../supabase/functions/_shared/public-search';
const env={AI_PROVIDER:'deepseek',DEEPSEEK_API_KEY:'private-fixture-key',DEEPSEEK_MODEL:'deepseek-flash'};
test('uses the configured official DeepSeek credential without needing a second search key',async()=>{
 expect(publicSearchProvider(env)).toBe('deepseek');
 const request=vi.fn<typeof fetch>(async()=>Response.json({results:[{title:'手绘海报',url:'https://cards.example/product',snippet:'手绘海报',summary:'发送可互动的节日贺卡',content:'可用照片和音乐制作节日贺卡。'}]}));
 const result=await searchPublicWeb('手绘海报 产品 官网',env,request);
 expect(request.mock.calls[0][0]).toBe('https://api.deepseek.com/v1/tools/search');expect(JSON.parse(String(request.mock.calls[0][1]?.body))).toEqual({query:'手绘海报 产品 官网',count:8,need_content:true});
 expect(new Headers(request.mock.calls[0][1]?.headers).get('Authorization')).toBe('Bearer private-fixture-key');expect(result[0]).toMatchObject({title:'手绘海报',snippet:'可用照片和音乐制作节日贺卡。',provider:'web'});expect(JSON.stringify(result)).not.toContain('private-fixture-key');
});
test('preserves source summaries, deduplicates, and filters private URLs',async()=>{
 const request=vi.fn<typeof fetch>(async()=>Response.json({results:[{title:'贺卡',url:'https://cards.example/product',snippet:'短描述',summary:'较完整的搜索摘要',content:''},{title:'重复',url:'https://cards.example/product?utm_source=x',snippet:'重复'},{title:'内网',url:'http://127.0.0.1/secret',snippet:'不可用'}]}));
 const result=await searchPublicWeb('贺卡',env,request);expect(result).toHaveLength(1);expect(result[0].snippet).toBe('较完整的搜索摘要');
});
test('rejects overly long queries before a request; no alternate provider call on failure',async()=>{
 expect(()=>validateSearchQuery('字'.repeat(129),env)).toThrow('128');
 const request=vi.fn<typeof fetch>(async()=>new Response('secret provider body',{status:402}));
 await expect(searchPublicWeb('手绘海报',env,request)).rejects.toThrow('余额不足');expect(request).toHaveBeenCalledOnce();
});
test('does not send an existing credential to custom origins and keeps existing Tavily support',()=>{
 expect(publicSearchProvider({...env,AI_BASE_URL:'https://proxy.example'})).toBeNull();expect(publicSearchProvider({...env,AI_BASE_URL:'https://u:p@api.deepseek.com'})).toBeNull();
 expect(publicSearchProvider({TAVILY_API_KEY:'fixture'})).toBe('tavily');
});
