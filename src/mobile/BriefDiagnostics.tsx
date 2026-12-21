import {useState} from 'react';
import {NativeBriefs,type BriefNativeStatus} from './brief-notifications';
import {briefDiagnosticText} from './brief-diagnostics';
export function BriefDiagnostics({owner,busy,perform,onStatus}:{owner:string;busy:boolean;perform:(work:()=>Promise<void>)=>Promise<void>;onStatus:(s:BriefNativeStatus)=>void}){
 const [text,setText]=useState(''),[copied,setCopied]=useState(false);
 return <div className="brief-diagnostics"><button type="button" className="text-button" disabled={busy} onClick={()=>void perform(async()=>{const result=await NativeBriefs.status();if(result.owner!==owner)throw Error('账号已切换，请重新打开每日简报。');onStatus(result);const report=briefDiagnosticText(result);setText(report);setCopied(false);try{await navigator.clipboard.writeText(report);setCopied(true);}catch{/* Show selectable report if clipboard permission is unavailable. */}})}>复制通知检查记录</button>{text&&<><small role="status">{copied?'检查记录已复制，可粘贴发送。':'可长按下方文字复制。'}不调用 AI。</small><textarea aria-label="通知检查记录" readOnly rows={5} value={text}/></>}</div>;
}
