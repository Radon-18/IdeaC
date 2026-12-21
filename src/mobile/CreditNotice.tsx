import {useLayoutEffect,useRef,useState} from 'react';
import {createPortal} from 'react-dom';
import {Wallet,X} from 'lucide-react';
import {useStore} from '../state';
import {Modal} from '../components/Common';
import {AIBalance} from './AIBalance';
import './credit-notice.css';
export function CreditNotice({onOpen}:{onOpen:()=>void}){
 const {credit,changeCredit}=useStore(),ref=useRef<HTMLDivElement>(null),[host,setHost]=useState<Element>(document.body);
 const supported='showPopover' in HTMLElement.prototype;
 // A body-level popover can look visible yet remain inert behind a modal.
 // Keep interactive content inside the active dialog as well as in the top layer.
 useLayoutEffect(()=>{
  if(!credit.popup)return;
  const update=()=>setHost([...document.querySelectorAll('dialog[open]')].at(-1)??document.body);update();
  const observer=new MutationObserver(update);observer.observe(document.body,{childList:true,subtree:true,attributes:true,attributeFilter:['open']});return()=>observer.disconnect();
 },[credit.popup]);
 useLayoutEffect(()=>{if(credit.popup&&supported)ref.current?.showPopover();},[credit.popup,supported,host]);
 if(!credit.popup)return null;
 return createPortal(<div ref={ref} popover={supported?'manual':undefined} className="credit-notice" role="status" aria-label="AI 余额提醒"><Wallet size={18}/><span><b>AI 余额不足</b><small>想法仍会照常保存</small></span><button onClick={onOpen}>查看</button><button aria-label="稍后查看余额" onClick={()=>changeCredit('dismiss')}><X size={16}/></button></div>,host);
}
export function CreditDetail({onClose}:{onClose:()=>void}){
 const {credit}=useStore(),[service,setService]=useState<Record<string,unknown>|null>(null);
 return <Modal title="AI 余额" onClose={onClose} compact><div className="credit-detail">{credit.empty&&<p className="info-banner">最近一次检查发现余额不足。充值后点“查看 API 余额”重新检查。</p>}<AIBalance service={service} onService={setService}/></div></Modal>;
}
