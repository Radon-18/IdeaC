import {useEffect,useLayoutEffect,useRef,useState} from 'react';
import {createPortal} from 'react-dom';
import {Check} from 'lucide-react';

/** A brief acknowledgement after storage succeeds; never describes cloud delivery. */
export function SaveToast(){
 const [visible,setVisible]=useState(false);
 const ref=useRef<HTMLDivElement>(null),[host,setHost]=useState<Element>(document.body);
 const supportsPopover='showPopover' in HTMLElement.prototype;
 useLayoutEffect(()=>{if(visible&&supportsPopover)ref.current?.showPopover();},[visible,supportsPopover]);
 useEffect(()=>{let timer:ReturnType<typeof setTimeout>|undefined;
  const show=()=>{clearTimeout(timer);setHost(supportsPopover?document.body:[...document.querySelectorAll('dialog[open]')].at(-1)??document.body);setVisible(true);timer=setTimeout(()=>setVisible(false),1800);};
  const hide=()=>{if(document.hidden){clearTimeout(timer);setVisible(false);}};
  window.addEventListener('ideac:idea-saved',show);document.addEventListener('visibilitychange',hide);
  return()=>{clearTimeout(timer);window.removeEventListener('ideac:idea-saved',show);document.removeEventListener('visibilitychange',hide);};
 },[]);
 return visible?createPortal(<div ref={ref} popover={supportsPopover?'manual':undefined} className="save-toast" role="status" aria-label="自动保存提示"><span><Check size={19}/></span><b>已自动保存</b><small>本机</small></div>,host):null;
}
