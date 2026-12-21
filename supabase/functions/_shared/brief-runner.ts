import type {RecordEnvelope,Settings} from './domain.ts';
import type {BriefDevice} from './brief-store.ts';
import {briefDue,briefPreview} from './brief.ts';
type Brief=RecordEnvelope<'brief'>;
export type BriefRunIO={
 settings():Promise<Settings>;latest():Promise<Brief|null>;claim():Promise<string|null>;
 generate():Promise<unknown>;finish(lease:string,error:string|null):Promise<void>;
 devices():Promise<BriefDevice[]>;claimDelivery(id:string):Promise<BriefDevice|null>;
 deliver(device:BriefDevice,body:string):Promise<void>;delivered(device:BriefDevice):Promise<void>;
 disable(device:BriefDevice):Promise<void>;
};
export async function runBriefOwner(io:BriefRunIO,now:Date,canGenerate:boolean){
 const result={generated:0,sent:0,failed:0};if(!briefDue(await io.settings(),now))return result;
 let brief=await io.latest();
 if(!brief&&canGenerate){const lease=await io.claim();if(lease){let failure:string|null=null;try{result.generated++;await io.generate();}catch{failure='本次简报生成失败，将在预算内重试';result.failed++;}await io.finish(lease,failure);brief=await io.latest();}}
 if(!brief||!briefDue(await io.settings(),now))return result;
 for(const candidate of await io.devices()){
  if(!briefDue(await io.settings(),now))break;
  const device=await io.claimDelivery(candidate.id);if(!device?.subscription)continue;
  try{await io.deliver(device,device.preview?briefPreview(brief.payload.content,brief.payload.ideaIds):'今天的想法简报已准备好，点开看看下一步。');await io.delivered(device);result.sent++;}
  catch(e){result.failed++;if(e&&typeof e==='object'&&'statusCode' in e&&[404,410].includes(Number(e.statusCode)))await io.disable(device);}
 }
 return result;
}
