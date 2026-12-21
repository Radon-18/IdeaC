export type CreditState={empty:boolean;unread:boolean;popup:boolean};
export type CreditEvent='empty'|'funded'|'read'|'dismiss';
export const emptyCredit:CreditState={empty:false,unread:false,popup:false};
export function creditEvent(action:string,result?:Record<string,unknown>,error?:unknown):CreditEvent|null{
 if(action==='balance'&&typeof result?.available==='boolean')return result.available?'funded':'empty';
 // The existing API preserves the upstream HTTP status in this specific error message.
 // Do not infer insufficient funds from a generic mention of balance, quota, or rate limits.
 if(error instanceof Error&&(/^AI 请求失败（HTTP 402）/.test(error.message)||/^AI (?:服务)?余额不足/.test(error.message)))return 'empty';
 return null;
}
export function creditTransition(state:CreditState,event:CreditEvent):CreditState{
 if(event==='funded')return {...emptyCredit};
 if(event==='read')return {...state,unread:false,popup:false};
 if(event==='dismiss')return {...state,popup:false};
 return state.empty?state:{empty:true,unread:true,popup:true};
}
export function readCredit(owner:string):CreditState{
 try{const value=JSON.parse(localStorage.getItem(`ideac:credit:${owner}`)??'null');return value?.empty===true?{empty:true,unread:value.unread===true,popup:false}:{...emptyCredit};}catch{return {...emptyCredit};}
}
export function storeCredit(owner:string,state:CreditState){try{localStorage.setItem(`ideac:credit:${owner}`,JSON.stringify({...state,popup:false}));}catch{/* In-memory warning remains available if storage is full. */}}
