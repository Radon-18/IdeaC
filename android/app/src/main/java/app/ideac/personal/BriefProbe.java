package app.ideac.personal;

import android.app.AlarmManager;
import android.app.PendingIntent;
import android.content.Context;
import android.content.Intent;

/** Explicit two-minute standby test, independent of the real daily reminder. */
final class BriefProbe {
 static final String ACTION="app.ideac.personal.BRIEF_STANDBY_TEST";
 private static final int REQUEST=41042,NOTIFICATION=41043;
 private static Intent intent(Context c){return new Intent(c,BriefAlarmReceiver.class).setAction(ACTION);}
 static void cancel(Context c){
  PendingIntent pending=PendingIntent.getBroadcast(c,REQUEST,intent(c),PendingIntent.FLAG_NO_CREATE|PendingIntent.FLAG_IMMUTABLE);
  if(pending!=null){c.getSystemService(AlarmManager.class).cancel(pending);pending.cancel();}
  BriefNotifications.prefs(c).edit().remove("probeAt").remove("probeHandledAt").remove("probeResult").remove("probeLocked").commit();
  androidx.core.app.NotificationManagerCompat.from(c).cancel(NOTIFICATION);
 }
 static void schedule(Context c){
  synchronized(BriefNotifications.class){
   if(!BriefNotifications.enabled(c)||!BriefNotifications.allowed(c))throw new IllegalStateException("请先开启此设备的系统通知");
   if(!BriefAlarm.exactAllowed(c))throw new IllegalStateException("请先允许准时提醒");
   cancel(c);long at=System.currentTimeMillis()+120000;
   var prefs=BriefNotifications.prefs(c);
   PendingIntent pending=PendingIntent.getBroadcast(c,REQUEST,intent(c).putExtra("at",at).putExtra("owner",prefs.getString("owner","")),PendingIntent.FLAG_UPDATE_CURRENT|PendingIntent.FLAG_IMMUTABLE);
   try{
    if(!BriefAlarm.arm(c,at,pending))throw new IllegalStateException("准时提醒权限已变化，请重新允许");
    if(!prefs.edit().putLong("probeAt",at).putString("probeResult","pending").commit())throw new IllegalStateException("测试安排未能保存，请重试");
   }catch(RuntimeException error){cancel(c);throw error;}
  }
 }
 static void receive(Context c,Intent intent){
  synchronized(BriefNotifications.class){
   var p=BriefNotifications.prefs(c);long now=System.currentTimeMillis(),expected=intent.getLongExtra("at",0);
   if(!"pending".equals(p.getString("probeResult",""))||!p.getString("owner","").equals(intent.getStringExtra("owner")))return;
   String result=BriefReminder.probe(expected,p.getLong("probeAt",0),now,BriefNotifications.enabled(c),BriefNotifications.allowed(c));
   if("stale".equals(result))return;
   p.edit().putLong("probeHandledAt",now).putString("probeResult",result)
       .putBoolean("probeLocked",c.getSystemService(android.app.KeyguardManager.class).isKeyguardLocked()).commit();
   if("send".equals(result)){
    try{result=BriefNotifications.show(c,"IdeaC 待机提醒测试","这是一条定时测试。如果锁屏时看到了它，说明本次系统定时通知已送达。",false,NOTIFICATION)?"posted":"blocked";}
    catch(RuntimeException error){result="failed";}
    p.edit().putString("probeResult",result).commit();
   }
  }
 }
}
