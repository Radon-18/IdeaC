import {useCallback,useEffect,useRef,useState} from 'react';
import {creditTransition,readCredit,storeCredit,type CreditEvent} from '../data/credit-alert';
export function useCreditAlert(owner:string){
 const [credit,setCredit]=useState(()=>readCredit(owner)),current=useRef(credit);
 const changeCredit=useCallback((event:CreditEvent)=>{
  const next=creditTransition(current.current,event);if(next===current.current)return;
  current.current=next;storeCredit(owner,next);setCredit(next);
 },[owner]);
 useEffect(()=>{if(!credit.popup)return;const timer=setTimeout(()=>changeCredit('dismiss'),6000);return()=>clearTimeout(timer);},[credit.popup,changeCredit]);
 useEffect(()=>{const refresh=(event:StorageEvent)=>{if(event.key!==`ideac:credit:${owner}`)return;const next=readCredit(owner);current.current=next;setCredit(next);};window.addEventListener('storage',refresh);return()=>window.removeEventListener('storage',refresh);},[owner]);
 return {credit,changeCredit};
}
