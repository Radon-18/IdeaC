import {NativeBriefs,type BriefNativeStatus} from './brief-notifications';

export function BriefStandby({device,busy,perform,onStatus}:{device:BriefNativeStatus;busy:boolean;perform:(work:()=>Promise<void>)=>Promise<void>;onStatus:(value:BriefNativeStatus)=>void}){
 async function toggle(value:boolean){onStatus(await NativeBriefs.setStandby({enabled:value,owner:device.owner??''}));}
 return <div className="brief-standby" aria-label="后台持续提醒设置">
  <div className="brief-device-row"><div><b>后台持续提醒</b><p>{device.standbyRunning?'正在持续运行':device.standbyEnabled?'尚未持续运行，请重试开启':'关闭'}</p></div><label className="brief-switch"><input type="checkbox" role="switch" aria-label="后台持续提醒" checked={device.standbyEnabled??false} disabled={busy} onChange={e=>void perform(()=>toggle(e.target.checked))}/><span>{device.standbyEnabled?'已开启':'未开启'}</span></label></div>
  <small>适合只有打开 App 才提醒的情况。开启后通知栏保留运行提示，可随时停止；会增加一些耗电。</small>
  {device.standbyEnabled&&!device.standbyRunning&&<button className="text-button" disabled={busy} onClick={()=>void perform(()=>toggle(true))}>重试开启持续提醒</button>}
  {device.standbyEnabled&&<><small>系统强行停止或限制后台时仍可能中断。开启后请回桌面锁屏测试，不要先打开 IdeaC。</small><button className="text-button" disabled={busy} onClick={()=>void perform(()=>NativeBriefs.openBatterySettings())}>{device.batteryUnrestricted?'查看系统电池设置':'设置电池不限制'}</button></>}
  {device.standbyResult==='failed'&&<p role="alert">持续运行未能正常启动，请检查系统通知与后台权限。</p>}
 </div>;
}
