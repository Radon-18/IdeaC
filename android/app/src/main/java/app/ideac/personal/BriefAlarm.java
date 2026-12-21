package app.ideac.personal;

import android.app.AlarmManager;
import android.app.PendingIntent;
import android.content.Context;
import android.content.Intent;
import android.content.SharedPreferences;
import android.os.Build;

/** One daily OS alarm. It never performs network I/O or claims a brief exists. */
final class BriefAlarm {
 static final String ACTION="app.ideac.personal.DAILY_BRIEF_REMINDER";
 private static final int REQUEST=41041;
 static boolean exactAllowed(Context c){return Build.VERSION.SDK_INT<31||c.getSystemService(AlarmManager.class).canScheduleExactAlarms();}
 private static Intent intent(Context c){return new Intent(c,BriefAlarmReceiver.class).setAction(ACTION);}
 static boolean arm(Context c,long at,PendingIntent pending){
  AlarmManager manager=c.getSystemService(AlarmManager.class);
  if(exactAllowed(c)){
   Intent open=new Intent(c,MainActivity.class).putExtra(BriefNotifications.OPEN,true)
       .addFlags(Intent.FLAG_ACTIVITY_CLEAR_TOP|Intent.FLAG_ACTIVITY_SINGLE_TOP);
   PendingIntent view=PendingIntent.getActivity(c,REQUEST,open,PendingIntent.FLAG_IMMUTABLE|PendingIntent.FLAG_UPDATE_CURRENT);
   try{
    manager.setAlarmClock(new AlarmManager.AlarmClockInfo(at,view),pending);
    return true;
   }catch(SecurityException revoked){/* The user may revoke exact alarms between check and registration. */}
  }
  manager.setAndAllowWhileIdle(AlarmManager.RTC_WAKEUP,at,pending);
  return false;
 }
 static boolean scheduled(Context c){return BriefNotifications.prefs(c).getLong("reminderAt",0)>0&&PendingIntent.getBroadcast(c,REQUEST,intent(c),PendingIntent.FLAG_NO_CREATE|PendingIntent.FLAG_IMMUTABLE)!=null;}
 static BriefReminder.State state(Context c){SharedPreferences p=BriefNotifications.prefs(c);return new BriefReminder.State(BriefNotifications.enabled(c)&&p.getBoolean("daily_enabled",false),BriefNotifications.allowed(c),p.getString("time",""),p.getString("reminder_day",""),p.getString("last_day",""),p.getLong("expiresAt",Long.MAX_VALUE));}
 static void cancel(Context c){
  PendingIntent pending=PendingIntent.getBroadcast(c,REQUEST,intent(c),PendingIntent.FLAG_NO_CREATE|PendingIntent.FLAG_IMMUTABLE);
  if(pending!=null){c.getSystemService(AlarmManager.class).cancel(pending);pending.cancel();}
  BriefNotifications.prefs(c).edit().remove("reminderAt").remove("reminderExact").remove("clockRegistered").apply();
 }
 static void refresh(Context c,boolean force){
  synchronized(BriefNotifications.class){
   SharedPreferences p=BriefNotifications.prefs(c);
   long now=System.currentTimeMillis(),previous=p.getLong("reminderAt",0);
   long pendingAt=previous!=p.getLong("reminderExpectedAt",0)?previous:0;
   long at=BriefReminder.next(state(c),now,pendingAt);
   boolean exact=exactAllowed(c);
   if(at==0){cancel(c);return;}
   if(!force&&at==previous&&p.contains("clockRegistered")&&exact==p.getBoolean("clockRegistered",false)&&scheduled(c))return;
   PendingIntent pending=PendingIntent.getBroadcast(c,REQUEST,intent(c).putExtra("at",at).putExtra("owner",p.getString("owner","")),PendingIntent.FLAG_UPDATE_CURRENT|PendingIntent.FLAG_IMMUTABLE);
   exact=arm(c,Math.max(at,now+1000),pending);
   p.edit().putLong("reminderAt",at).putBoolean("reminderExact",exact).putBoolean("clockRegistered",exact).remove("reminderError").apply();
  }
 }
 static void receive(Context c,Intent intent){
  synchronized(BriefNotifications.class){
   SharedPreferences p=BriefNotifications.prefs(c);long expected=intent.getLongExtra("at",0);
   if(expected==0||expected!=p.getLong("reminderAt",0)||!p.getString("owner","").equals(intent.getStringExtra("owner")))return;
   long now=System.currentTimeMillis();BriefReminder.Outcome result=BriefReminder.fire(state(c),now,expected);
   p.edit().putLong("reminderExpectedAt",expected).putString("reminderSource","standby".equals(intent.getStringExtra("source"))?"standby":"system_alarm").putLong("reminderAttemptAt",now).putString("reminderAttemptResult",result.result()).commit();
   p.edit().putBoolean("reminderLocked",c.getSystemService(android.app.KeyguardManager.class).isKeyguardLocked()).apply();
   try{if(result.notifyUser()){
    boolean posted=BriefNotifications.show(c,"每日简报提醒","到了查看每日简报的时间，点开回顾你的想法和今天的下一步。");
    var edit=p.edit().putString("reminderAttemptResult",posted?"posted":"blocked");
    if(posted)edit.putString("reminder_day",result.day()).putLong("reminderFiredAt",now);edit.commit();
    if(posted&&BriefReminder.canCheckReady(state(c),now,expected)){
     try{BriefJobService.scheduleReadyCheck(c,expected);}catch(RuntimeException unavailable){/* Periodic polling remains scheduled. */}
    }
   }}catch(RuntimeException error){p.edit().putString("reminderAttemptResult","failed").commit();throw error;}
   // Re-arm even if posting failed, permission changed or today was already shown.
   finally{refresh(c,true);}
  }
 }
}
