import {briefCheckLabel,type BriefNativeStatus} from './brief-notifications';
const when=(value?:number)=>value?new Date(value).toLocaleString('zh-CN',{timeZone:'Asia/Shanghai',hourCycle:'h23'}):'暂无记录';
const yes=(value?:boolean)=>value===undefined?'未知':value?'是':'否';
export function reminderModeLabel(s:BriefNativeStatus){
 if(s.reminderScheduled===false)return '尚未登记提醒';
 if(!s.reminderScheduled)return '提醒方式待确认';
 if(s.exactReminderAllowed===false||s.clockRegistered===false)return '普通提醒，锁屏时可能延后';
 if(s.exactReminderAllowed&&s.clockRegistered)return '已登记系统准时闹钟';
 return '已登记提醒，方式待确认';
}
/** Explicit allowlist: never copy the account/device IDs, token, or private brief. */
export function briefDiagnosticText(s:BriefNativeStatus,now=Date.now()){
 return [`IdeaC 通知检查 · ${s.appVersion??'旧版'}`,`检查时间：${when(now)}（北京时间）`,`此设备已开启：${yes(s.enabled)}；通知权限：${s.permission==='granted'?'允许':'未允许'}；横幅级别：${yes(s.bannerReady)}`,
 `设定时间：${s.time??'未知'}；准时提醒权限：${yes(s.exactReminderAllowed)}`,`下次安排：${when(s.reminderAt)}；${reminderModeLabel(s)}`,
 `最近定时原定时间：${when(s.reminderExpectedAt)}`,`最近定时实际执行：${when(s.reminderAttemptAt)}`,`触发来源：${s.reminderSource==='standby'?'持续运行补检':s.reminderSource==='system_alarm'?'系统定时广播':'未知'}`,
 `定时执行时已锁屏：${yes(s.reminderLocked)}`,`待机测试执行时间：${when(s.probeHandledAt)}；当时已锁屏：${yes(s.probeLocked)}`,
 `定时结果：${({posted:'已提交通知，不代表系统横幅已显示',blocked:'系统通知未允许',failed:'提交失败',already_notified:'当天已提交过提醒',disabled:'已关闭或登记失效',stale_alarm:'旧安排'} as Record<string,string>)[s.reminderAttemptResult??'']??'暂无记录'}`,
 `持续运行：${yes(s.standbyEnabled)}；当前服务：${yes(s.standbyRunning)}；最近执行：${when(s.standbyTickAt)}`,
 `最近较长中断：${s.standbyGapMs?`${when(s.standbyGapBefore)} 至 ${when(s.standbyGapAt)}，${Math.round(s.standbyGapMs/60000)} 分钟`:'暂无记录（本版开始记录）'}`,
 `系统限制后台：${yes(s.backgroundRestricted)}；电池不限制：${yes(s.batteryUnrestricted)}`,
 `最近后台检查：${when(s.backgroundCheckAt)} · ${briefCheckLabel(s.backgroundResult)}`,
 `最近其他检查：${when(s.lastCheckAt)} · ${s.lastSource==='foreground'?'打开应用':s.lastSource==='manual'?'手动':s.lastSource==='background'?'后台':'未知'} · ${briefCheckLabel(s.lastResult)}`,
 '常驻通知存在不代表定时回调一直执行；此报告不包含账号、密钥或想法内容。'].join('\n');
}
