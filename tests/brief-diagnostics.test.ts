import {test,expect} from 'vitest';
import {briefDiagnosticText} from '../src/mobile/brief-diagnostics';
test('a registered ordinary reminder cannot be reported as a punctual alarm',()=>{
 const base={permission:'granted' as const,enabled:true,reminderScheduled:true};
 const denied=briefDiagnosticText({...base,exactReminderAllowed:false,clockRegistered:false});
 expect(denied).toContain('普通提醒，锁屏时可能延后');
 expect(denied).not.toContain('已登记系统准时闹钟');
 expect(briefDiagnosticText({...base,exactReminderAllowed:true,clockRegistered:false})).not.toContain('已登记系统准时闹钟');
 expect(briefDiagnosticText({...base,exactReminderAllowed:true,clockRegistered:true})).toContain('已登记系统准时闹钟');
 expect(briefDiagnosticText({...base,exactReminderAllowed:false,clockRegistered:true})).not.toContain('已登记系统准时闹钟');
});
test('notification report preserves background evidence and excludes private identifiers',()=>{
 const text=briefDiagnosticText({permission:'granted',enabled:true,owner:'private-owner',deviceId:'private-device',lastSource:'foreground',lastCheckAt:1800000000000,backgroundCheckAt:1799990000000,backgroundResult:'waiting',standbyGapAt:1799999999999,standbyGapMs:3600000,reminderSource:'standby',reminderExpectedAt:1799999000000,reminderAttemptAt:1800000000000,reminderAttemptResult:'posted'},1800000000001);
 expect(text).not.toContain('private-owner');expect(text).not.toContain('private-device');expect(text).toContain('60 分钟');expect(text).toContain('持续运行补检');expect(text).toContain('最近后台检查');expect(text).toContain('不代表系统横幅已显示');
});
