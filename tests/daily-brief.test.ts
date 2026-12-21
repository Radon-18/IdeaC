import {test,expect,vi} from 'vitest';
import {briefDue,briefPreview} from '../supabase/functions/_shared/brief';
import {ResearchService,type ResearchStore} from '../supabase/functions/_shared/service';
import {AIProvider} from '../supabase/functions/_shared/providers';
import {defaultSettings,SETTINGS_ID,type RecordEnvelope} from '../src/domain';
test('brief schedule follows the chosen Beijing time including midnight and disabled state',()=>{
 const settings={...defaultSettings,dailyBrief:true,briefTime:'21:30'};
 expect(briefDue(settings,new Date('2026-10-29T13:29:59Z'))).toBe(false);
 expect(briefDue(settings,new Date('2026-10-29T13:30:00Z'))).toBe(true);
 expect(briefDue({...settings,dailyBrief:false},new Date('2026-10-29T14:00:00Z'))).toBe(false);
 expect(briefDue({...settings,briefTime:'00:00'},new Date('2026-10-29T16:00:00Z'))).toBe(true);
});
test('brief content uses personal records without requiring external searches and generates once',async()=>{
 const ideaId=crypto.randomUUID(),now=new Date().toISOString();
 const records:RecordEnvelope[]=[{id:ideaId,kind:'idea',payload:{title:'明天吃火锅',body:'清汤，约朋友一起',status:'new',tags:[],category:'生活',position:{x:0,y:0},watch:false},version:1,createdAt:now,updatedAt:now,deleted:false},{id:SETTINGS_ID,kind:'settings',payload:{...defaultSettings,dailyBrief:true,researchConsent:false},version:1,createdAt:now,updatedAt:now,deleted:false}];
 const store:ResearchStore={list:async()=>records,available:async()=>true,reserve:vi.fn(async()=>true),put:async(kind,payload,id)=>{const r={id,kind,payload,version:1,createdAt:now,updatedAt:now,deleted:false} as RecordEnvelope;records.push(r);return r;}};
 const ai=new AIProvider({AI_API_KEY:'test-only',AI_MODEL:'test'}),search=vi.fn();
 const complete=vi.spyOn(ai,'complete').mockResolvedValue({content:'先问朋友明天是否有空，再决定吃饭地点。你更在意方便还是安静？',ideaIds:[ideaId]});
 const service=new ResearchService(store,ai,{},search);await service.brief('2026-10-29');await service.brief('2026-10-29');
 expect(search).not.toHaveBeenCalled();expect(complete).toHaveBeenCalledOnce();expect(String(complete.mock.calls[0][1])).toContain('清汤');expect(records.filter(r=>r.kind==='brief')).toHaveLength(1);expect(records[0].payload).toMatchObject({body:'清汤，约朋友一起'});
});
test('notification preview is bounded and removes markdown layout',()=>{expect(briefPreview('## 今天\n\n**先行动**：写一个小计划。')).toBe('今天 先行动：写一个小计划。');expect([...briefPreview('想'.repeat(250))]).toHaveLength(120);});
