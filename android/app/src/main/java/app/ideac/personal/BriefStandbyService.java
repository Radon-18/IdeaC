package app.ideac.personal;

import android.app.*;
import android.content.*;
import android.content.pm.ServiceInfo;
import android.os.*;
import androidx.core.app.NotificationCompat;
import androidx.core.content.ContextCompat;

/** Explicitly opted-in, visible local reminder watch. No network, WebView or wake lock. */
public class BriefStandbyService extends Service {
 static final String CHANNEL="brief_standby", STOP="app.ideac.personal.STOP_BRIEF_STANDBY";
 private static final int NOTIFICATION=41044;
 private static volatile boolean running=false;
 private final Handler handler=new Handler(Looper.getMainLooper());
 private String displayedTime="";
 static boolean running(){return running;}
 static boolean chosen(Context c){return BriefNotifications.prefs(c).getBoolean("standbyEnabled",false);}
 static boolean channelAllowed(Context c){
  if(Build.VERSION.SDK_INT<26)return true;
  NotificationChannel channel=c.getSystemService(NotificationManager.class).getNotificationChannel(CHANNEL);
  return channel==null||channel.getImportance()!=NotificationManager.IMPORTANCE_NONE;
 }
 static boolean eligible(Context c){
  var p=BriefNotifications.prefs(c);
  return BriefStandbyPolicy.active(chosen(c),BriefNotifications.enabled(c),p.getBoolean("daily_enabled",false),BriefNotifications.allowed(c)&&channelAllowed(c),p.getLong("expiresAt",0),System.currentTimeMillis());
 }
 static void start(Context c){
  if(!eligible(c))throw new IllegalStateException("请先开启每日简报和此设备通知，并允许后台持续提醒通知");
  BriefNotifications.prefs(c).edit().putString("standbyResult","starting").commit();
  try{ContextCompat.startForegroundService(c,new Intent(c,BriefStandbyService.class));}
  catch(RuntimeException error){BriefNotifications.prefs(c).edit().putString("standbyResult","failed").commit();throw error;}
 }
 static void disable(Context c){
  BriefNotifications.prefs(c).edit().putBoolean("standbyEnabled",false).putString("standbyResult","stopped").commit();
  c.stopService(new Intent(c,BriefStandbyService.class));
 }
 // Called only from OS boot/update broadcasts, not from status reads or background timers.
 static void restore(Context c){if(eligible(c))try{start(c);}catch(RuntimeException ignored){/* A visible retry is available in settings. */}}
 private Notification notification(){
  if(Build.VERSION.SDK_INT>=26){NotificationChannel channel=new NotificationChannel(CHANNEL,"后台持续提醒",NotificationManager.IMPORTANCE_LOW);channel.setDescription("你主动开启的提醒运行提示，可随时停止");getSystemService(NotificationManager.class).createNotificationChannel(channel);}
  Intent open=new Intent(this,MainActivity.class).putExtra(BriefNotifications.OPEN,true).addFlags(Intent.FLAG_ACTIVITY_CLEAR_TOP|Intent.FLAG_ACTIVITY_SINGLE_TOP);
  PendingIntent view=PendingIntent.getActivity(this,NOTIFICATION,open,PendingIntent.FLAG_UPDATE_CURRENT|PendingIntent.FLAG_IMMUTABLE);
  PendingIntent stop=PendingIntent.getService(this,NOTIFICATION,new Intent(this,BriefStandbyService.class).setAction(STOP),PendingIntent.FLAG_UPDATE_CURRENT|PendingIntent.FLAG_IMMUTABLE);
  displayedTime=BriefNotifications.prefs(this).getString("time","");
  return new NotificationCompat.Builder(this,CHANNEL).setSmallIcon(R.drawable.ic_brief_notification)
   .setContentTitle("IdeaC 后台持续提醒").setContentText("每天 "+displayedTime+" 提醒查看简报 · 北京时间")
   .setContentIntent(view).setOngoing(true).setSilent(true).setOnlyAlertOnce(true).setPriority(NotificationCompat.PRIORITY_LOW)
   .setCategory(NotificationCompat.CATEGORY_SERVICE).setVisibility(NotificationCompat.VISIBILITY_PUBLIC)
   .addAction(0,"停止持续运行",stop).build();
 }
 private void finish(){running=false;handler.removeCallbacks(tick);stopForeground(STOP_FOREGROUND_REMOVE);stopSelf();}
 private final Runnable tick=new Runnable(){public void run(){
  synchronized(BriefNotifications.class){
   if(!eligible(BriefStandbyService.this)){disable(BriefStandbyService.this);finish();return;}
   var p=BriefNotifications.prefs(BriefStandbyService.this);long now=System.currentTimeMillis();
   long previous=p.getLong("standbyTickAt",0),gap=BriefStandbyPolicy.gap(previous,now);
   // Preserve the longest recent pause, even when returning to the app resumes ticks.
   if(gap>0&&(gap>=p.getLong("standbyGapMs",0)||now-p.getLong("standbyGapAt",0)>86400000))p.edit().putLong("standbyGapBefore",previous).putLong("standbyGapAt",now).putLong("standbyGapMs",gap).commit();
   try{
    // Use the same receiver logic and persisted daily dedupe as the OS alarm.
    long at=p.getLong("reminderAt",0);
    if(BriefStandbyPolicy.due(at,now))BriefAlarm.receive(BriefStandbyService.this,new Intent().putExtra("at",at).putExtra("source","standby").putExtra("owner",p.getString("owner","")));
    BriefAlarm.refresh(BriefStandbyService.this,false);
    p.edit().putLong("standbyTickAt",now).putString("standbyResult","running").apply();
    if(!displayedTime.equals(p.getString("time","")))getSystemService(NotificationManager.class).notify(NOTIFICATION,notification());
   }catch(RuntimeException error){p.edit().putString("standbyResult","failed").apply();}
  }
  handler.postDelayed(this,60000);
 }};
 @Override public int onStartCommand(Intent intent,int flags,int startId){
  synchronized(BriefNotifications.class){
   if(intent!=null&&STOP.equals(intent.getAction())){disable(this);finish();return START_NOT_STICKY;}
   if(!eligible(this)){finish();return START_NOT_STICKY;}
   try{
    Notification notification=notification();
    if(Build.VERSION.SDK_INT>=34)startForeground(NOTIFICATION,notification,ServiceInfo.FOREGROUND_SERVICE_TYPE_SPECIAL_USE);else startForeground(NOTIFICATION,notification);
    running=true;handler.removeCallbacks(tick);handler.post(tick);return START_STICKY;
   }catch(RuntimeException error){BriefNotifications.prefs(this).edit().putString("standbyResult","failed").apply();finish();return START_NOT_STICKY;}
  }
 }
 @Override public IBinder onBind(Intent intent){return null;}
 @Override public void onDestroy(){running=false;handler.removeCallbacks(tick);super.onDestroy();}
}
