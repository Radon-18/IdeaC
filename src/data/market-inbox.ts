import {useEffect,useRef,useState} from 'react';
import {z} from 'zod';
import {assessmentSchema,eventSchema} from '../../supabase/functions/_shared/market-contract';
const alerts=z.array(z.object({id:z.uuid(),ideaId:z.uuid(),at:z.string(),potential:assessmentSchema,events:z.array(eventSchema)}));
export type MarketAlert=z.infer<typeof alerts>[number];
export function useMarketInbox(owner:string|undefined,online:boolean,api:(action:string,data?:Record<string,unknown>)=>Promise<Record<string,unknown>>){
 const [items,set]=useState<MarketAlert[]>([]);
 const apiRef=useRef(api);apiRef.current=api;
 useEffect(()=>{
  if(!owner||!online)return;
  let active=true,loading=false;
  const refresh=async()=>{
   if(!active||document.hidden||loading)return;
   loading=true;
   try{const data=alerts.parse((await apiRef.current('creative-inbox')).alerts);if(active)set(data);}
   catch{/* Old servers do not have market messages. Never clear unread state on network failure. */}
   finally{loading=false;}
  };
  const timer=window.setInterval(refresh,90000);
  void refresh();
  document.addEventListener('visibilitychange',refresh);
  window.addEventListener('ideac:market',refresh);
  return ()=>{active=false;clearInterval(timer);document.removeEventListener('visibilitychange',refresh);window.removeEventListener('ideac:market',refresh);};
 },[owner,online]);
 return items;
}
