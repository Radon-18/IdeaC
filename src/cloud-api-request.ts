type Session={access_token:string;user:{id:string}};
type Config={url:string;key:string;session:Session;refresh:()=>Promise<Session|null>};
export async function requestCloudApi(config:Config,action:string,payload:Record<string,unknown>,request:typeof fetch=fetch){
 const requestBody=JSON.stringify({...payload,action,...(action==='chat'&&!payload.requestId?{requestId:crypto.randomUUID()}:{})});
 const brief=action.startsWith('brief-'),creative=action.startsWith('creative-');
 async function send(session:Session){
  try{return await request(`${config.url}/functions/v1/${brief?'briefs':creative?'creative-research':'api'}`,{method:'POST',headers:{Authorization:`Bearer ${session.access_token}`,'Content-Type':'application/json',apikey:config.key},body:requestBody,redirect:'error',cache:'no-store',signal:AbortSignal.timeout(action==='brief-status'||creative?15000:120000)});}
  catch(error){if(error instanceof Error&&['TimeoutError','AbortError'].includes(error.name))throw new Error(brief?'通知连接检查超时，请检查网络后重试。':'AI 响应超时，请稍后重试。图片和文字仍保留在本机。');throw new Error(brief?'暂时无法连接通知服务，请检查网络后重试。':'暂时无法连接 AI 服务，请检查网络后重试。图片和文字仍保留在本机。');}
 }
 let response=await send(config.session);
 // Only an authentication rejection is safe to retry automatically.
 if(response.status===401){const fresh=await config.refresh();if(!fresh||fresh.user.id!==config.session.user.id)throw new Error('登录已过期或账号已变化，请重新登录后重试。');response=await send(fresh);}
 if(response.status===401)throw new Error('登录已过期，请重新登录后重试。');
 if(response.status===404)throw new Error(creative?'AI 创意研究尚未部署或想法尚未同步，原文已保存。':brief?'简报通知服务尚未发布，当前可先设置时间。':'云端 AI 服务尚未部署（HTTP 404）。已保存的想法仍可同步。');
 const body=await response.json().catch(()=>({})) as Record<string,unknown>;
 if(!response.ok)throw new Error(String(body.error??`服务暂时不可用（HTTP ${response.status}），请稍后重试。`));return body;
}
