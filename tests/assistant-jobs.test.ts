import {test,expect} from 'vitest';
import {startAnalysis} from '../src/mobile/assistant-jobs';
test('unavailable worker surfaces a reason without queuing work',async()=>{
 const actions:string[]=[];const api=async(action:string)=>{actions.push(action);return {ai:true,workerLastSeen:null};};
 await expect(startAnalysis(api,'research','id')).rejects.toThrow('尚未开通');expect(actions).toEqual(['status']);
});
test('manual AI relations bypass the absent scheduler when advertised by the API',async()=>{
 const actions:string[]=[];await startAnalysis(async action=>{actions.push(action);return {ai:true,directRelations:true};},'relations','id');expect(actions).toEqual(['status','relations']);
});
