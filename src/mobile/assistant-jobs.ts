export async function startAnalysis(api:(action:string,data?:Record<string,unknown>)=>Promise<Record<string,unknown>>,kind:'research'|'relations',ideaId?:string){
 const status=await api('status');
 if(!status.ai)throw new Error('AI 服务暂未就绪，请稍后重试。');
 if(kind==='relations'&&status.directRelations===true)return api('relations',{ideaId});
 if(status.local!==true){
  const last=typeof status.workerLastSeen==='string'?Date.parse(status.workerLastSeen):NaN;
  if(!Number.isFinite(last)||Date.now()-last>10*60*1000)throw new Error(kind==='research'?'深入研究尚未开通：云端研究任务服务未就绪。你仍可在对话中分析想法；不会将本次操作显示为已完成。':'云端关联分析尚未更新。可以先在对话中询问联系，已有连线仍可手动修改。');
 }
 return api('enqueue',{kind,ideaId});
}
