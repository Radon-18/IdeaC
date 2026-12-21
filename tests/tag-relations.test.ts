import {expect,test} from 'vitest';
import {spaceData} from '../src/space/model';
import type {RecordEnvelope} from '../src/domain';
const make=(id:string,tags:string[]):RecordEnvelope<'idea'>=>({id,kind:'idea',version:1,deleted:false,createdAt:'2026-10-23T00:00:00Z',updatedAt:'2026-10-23T00:00:00Z',payload:{title:id,body:id,tags,category:'未分类',status:'new',position:{x:0,y:0},watch:false}});
test('shared tags derive a visible connection without writing synthetic records; rejected pairs stay rejected',()=>{
 const a=make('00000000-0000-4000-8000-000000000001',['食物']),b=make('00000000-0000-4000-8000-000000000002',['食物']);
 const input=[a,b];const first=spaceData(input);expect(first.relations).toHaveLength(1);expect(first.relations[0].payload.reason).toContain('食物');expect(input).toHaveLength(2);
 expect(spaceData([b,a]).relations[0].id).toBe(first.relations[0].id);
 const rejection={...first.relations[0],id:crypto.randomUUID(),payload:{...first.relations[0].payload,state:'rejected' as const}};
 expect(spaceData([...input,rejection]).relations).toHaveLength(0);
 expect(spaceData([a,{...b,deleted:true}]).relations).toHaveLength(0);
 expect(spaceData([a,make(b.id,['运动'])]).relations).toHaveLength(0);
});
