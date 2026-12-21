package app.ideac.personal;

import android.app.*;
import android.app.job.*;
import android.content.*;
import android.os.Build;
import android.security.keystore.*;
import android.util.Base64;
import androidx.core.app.NotificationCompat;
import androidx.core.app.NotificationManagerCompat;
import org.json.JSONObject;
import java.net.*;
import java.nio.charset.StandardCharsets;
import java.security.KeyStore;
import javax.crypto.*;
import javax.crypto.spec.GCMParameterSpec;

/** Separate, revocable read-only credential. Never accesses the account session. */
final class BriefNotifications {
 static final String CHANNEL="daily_briefs", OPEN="ideac_open_briefs", ALIAS="ideac_brief_device_v1";
 static final int JOB=41039, NOTIFICATION=41040;
 private static final Object POLL_LOCK=new Object();
 static boolean scheduled(Context c){return c.getSystemService(JobScheduler.class).getPendingJob(JOB)!=null;}
 static synchronized void restore(Context c)throws Exception{BriefAlarm.refresh(c,false);if(enabled(c)&&!scheduled(c))schedule(c);}
 static SharedPreferences prefs(Context c){return c.getSharedPreferences("brief_device",Context.MODE_PRIVATE);}
 static boolean enabled(Context c){return prefs(c).getBoolean("enabled",false);}
 // The existing channel ID preserves the person's OS choices. Existing installs
 // must enable banners in channel settings; Android does not raise their importance here.
 static void channel(Context c){if(Build.VERSION.SDK_INT>=26){NotificationChannel ch=new NotificationChannel(CHANNEL,"每日 AI 简报",NotificationManager.IMPORTANCE_HIGH);ch.setDescription("简报生成后提醒，点开查看今天的想法与下一步建议");c.getSystemService(NotificationManager.class).createNotificationChannel(ch);}}
 static boolean allowed(Context c){channel(c);if(!NotificationManagerCompat.from(c).areNotificationsEnabled())return false;return Build.VERSION.SDK_INT<26||c.getSystemService(NotificationManager.class).getNotificationChannel(CHANNEL).getImportance()!=NotificationManager.IMPORTANCE_NONE;}
 static boolean bannerReady(Context c){return allowed(c)&&(Build.VERSION.SDK_INT<26||c.getSystemService(NotificationManager.class).getNotificationChannel(CHANNEL).getImportance()>=NotificationManager.IMPORTANCE_HIGH);}
 static javax.crypto.SecretKey key()throws Exception {KeyStore ks=KeyStore.getInstance("AndroidKeyStore");ks.load(null);if(!ks.containsAlias(ALIAS)){KeyGenerator g=KeyGenerator.getInstance("AES","AndroidKeyStore");g.init(new KeyGenParameterSpec.Builder(ALIAS,KeyProperties.PURPOSE_ENCRYPT|KeyProperties.PURPOSE_DECRYPT).setBlockModes(KeyProperties.BLOCK_MODE_GCM).setEncryptionPaddings(KeyProperties.ENCRYPTION_PADDING_NONE).build());g.generateKey();}return (javax.crypto.SecretKey)ks.getKey(ALIAS,null);}
 static String encrypt(String token)throws Exception {Cipher c=Cipher.getInstance("AES/GCM/NoPadding");c.init(Cipher.ENCRYPT_MODE,key());return Base64.encodeToString(c.getIV(),Base64.NO_WRAP)+":"+Base64.encodeToString(c.doFinal(token.getBytes(StandardCharsets.UTF_8)),Base64.NO_WRAP);}
 static String token(Context context)throws Exception {String v=prefs(context).getString("credential","");if(v.isEmpty())return "";String[] parts=v.split(":",2);Cipher c=Cipher.getInstance("AES/GCM/NoPadding");c.init(Cipher.DECRYPT_MODE,key(),new GCMParameterSpec(128,Base64.decode(parts[0],Base64.NO_WRAP)));return new String(c.doFinal(Base64.decode(parts[1],Base64.NO_WRAP)),StandardCharsets.UTF_8);}
 static synchronized void configure(Context c,String owner,String id,String token,String time,boolean dailyEnabled,long expiresAt)throws Exception {
  boolean same=owner.equals(prefs(c).getString("owner",""));String last=same?prefs(c).getString("last_day",""):"",reminded=same?prefs(c).getString("reminder_day",""):"";
  boolean standby=same&&dailyEnabled&&BriefStandbyService.chosen(c);BriefStandbyService.disable(c);
  BriefAlarm.cancel(c);BriefProbe.cancel(c);BriefJobService.cancelReadyCheck(c);
  if(!prefs(c).edit().clear().putBoolean("enabled",true).putBoolean("standbyEnabled",standby).putBoolean("daily_enabled",dailyEnabled).putString("owner",owner).putString("deviceId",id).putString("credential",encrypt(token)).putString("time",time).putString("last_day",last).putString("reminder_day",reminded).putLong("expiresAt",expiresAt).commit())throw new Exception("通知设置未能保存");
  try{restore(c);}catch(Exception e){disable(c);throw e;}
  if(standby)BriefStandbyService.restore(c);
 }
 static synchronized void updateSchedule(Context c,String time,boolean active){
  SharedPreferences p=prefs(c);boolean changed=!time.equals(p.getString("time",""))||active!=p.getBoolean("daily_enabled",false);
  if(changed)p.edit().putString("time",time).putBoolean("daily_enabled",active).putLong("scheduleRevision",p.getLong("scheduleRevision",0)+1).commit();
  if(changed)BriefJobService.cancelReadyCheck(c);
  if(!active){BriefProbe.cancel(c);BriefStandbyService.disable(c);}
  BriefAlarm.refresh(c,changed);
 }
 static void schedule(Context c)throws Exception {JobInfo job=new JobInfo.Builder(JOB,new ComponentName(c,BriefJobService.class)).setRequiredNetworkType(JobInfo.NETWORK_TYPE_ANY).setPersisted(true).setPeriodic(15*60*1000L).build();if(c.getSystemService(JobScheduler.class).schedule(job)!=JobScheduler.RESULT_SUCCESS)throw new Exception("系统未允许后台通知任务，请检查后台运行设置");}
 static synchronized String disable(Context c){BriefStandbyService.disable(c);String old="";try{old=token(c);}catch(Exception ignored){}BriefAlarm.cancel(c);BriefProbe.cancel(c);BriefJobService.cancelReadyCheck(c);prefs(c).edit().clear().commit();c.getSystemService(JobScheduler.class).cancel(JOB);NotificationManagerCompat.from(c).cancel(NOTIFICATION);NotificationManagerCompat.from(c).cancel(NOTIFICATION+71);return old;}
 static JSONObject request(String token,String action)throws Exception {
  // Destination is fixed: a caller cannot redirect this credential to another host.
  if(BuildConfig.BRIEF_ORIGIN.isEmpty())throw new IllegalStateException("通知服务未配置");
  HttpURLConnection connection=(HttpURLConnection)new URL(BuildConfig.BRIEF_ORIGIN+"/functions/v1/briefs").openConnection();
  connection.setInstanceFollowRedirects(false);connection.setConnectTimeout(15000);connection.setReadTimeout(15000);connection.setRequestMethod("POST");connection.setDoOutput(true);connection.setRequestProperty("Content-Type","application/json");connection.setRequestProperty("Authorization","Bearer "+token);
  try {byte[] body=new JSONObject().put("action",action).toString().getBytes(StandardCharsets.UTF_8);connection.setFixedLengthStreamingMode(body.length);try(var out=connection.getOutputStream()){out.write(body);}int status=connection.getResponseCode();if(status==401)return new JSONObject().put("revoked",true);if(status!=200)throw new Exception("通知服务暂时不可用");try(var in=connection.getInputStream()){java.io.ByteArrayOutputStream bytes=new java.io.ByteArrayOutputStream();byte[] buffer=new byte[1024];int n;while((n=in.read(buffer))!=-1){bytes.write(buffer,0,n);if(bytes.size()>16000)throw new Exception("通知响应过大");}return new JSONObject(bytes.toString("UTF-8"));}}finally{connection.disconnect();}
 }
 static boolean show(Context c,String title,String body){
  return show(c,title,body,false);
 }
 static boolean show(Context c,String title,String body,boolean silent){
  return show(c,title,body,silent,NOTIFICATION);
 }
 static boolean show(Context c,String title,String body,boolean silent,int notificationId){
  if(!allowed(c))return false;Intent intent=new Intent(c,MainActivity.class).putExtra(OPEN,true).addFlags(Intent.FLAG_ACTIVITY_CLEAR_TOP|Intent.FLAG_ACTIVITY_SINGLE_TOP);
  PendingIntent pending=PendingIntent.getActivity(c,NOTIFICATION,intent,PendingIntent.FLAG_UPDATE_CURRENT|PendingIntent.FLAG_IMMUTABLE);
  // poll() deduplicates by last_day. A new day must alert even if yesterday's
  // notification still occupies the same ID; setOnlyAlertOnce(true) suppressed it.
  NotificationCompat.Builder b=new NotificationCompat.Builder(c,CHANNEL).setSmallIcon(R.drawable.ic_brief_notification).setContentTitle(title).setContentText(body).setStyle(new NotificationCompat.BigTextStyle().bigText(body)).setContentIntent(pending).setAutoCancel(true).setOnlyAlertOnce(false).setPriority(NotificationCompat.PRIORITY_HIGH).setDefaults(NotificationCompat.DEFAULT_SOUND).setVisibility(NotificationCompat.VISIBILITY_PRIVATE).setCategory(NotificationCompat.CATEGORY_REMINDER);
  if(silent)b.setSilent(true).setOnlyAlertOnce(true);
  NotificationManagerCompat.from(c).notify(notificationId,b.build());
  return true;
 }
 static void poll(Context c)throws Exception {
  poll(c,"background");
 }
 static void poll(Context c,String source)throws Exception {
  poll(c,source,null);
 }
 static void poll(Context c,String source,String owner)throws Exception {
  poll(c,source,owner,0);
 }
 static String poll(Context c,String source,String owner,long readyCheckAt)throws Exception {
  synchronized(POLL_LOCK){
   if(Thread.currentThread().isInterrupted())return "interrupted";
   final String identity;final long scheduleRevision;
   synchronized(BriefNotifications.class){
    if(!enabled(c)||(owner!=null&&!owner.equals(prefs(c).getString("owner",""))))return "disabled";
    if(readyCheckAt!=0&&!BriefReminder.canCheckReady(BriefAlarm.state(c),System.currentTimeMillis(),readyCheckAt))return "outside_window";
    restore(c);
    if(source.equals("foreground")&&System.currentTimeMillis()-prefs(c).getLong("lastCheckAt",0)<60000)return "recent";
    identity=prefs(c).getString("credential","");
    scheduleRevision=prefs(c).getLong("scheduleRevision",0);
    prefs(c).edit().putLong("lastCheckAt",System.currentTimeMillis()).putString("lastSource",source).putString("lastResult","checking").apply();
    if(source.equals("background"))prefs(c).edit().putLong("backgroundCheckAt",System.currentTimeMillis()).putString("backgroundResult","checking").apply();
   }
   String outcome;
   try{
    outcome=BriefPoller.run(new BriefPoller.Port(){
     public Object lock(){return BriefNotifications.class;}
     public BriefPoller.State state()throws Exception{
      SharedPreferences p=prefs(c);
      boolean same=identity.equals(p.getString("credential",""));
      long now=System.currentTimeMillis();
      return new BriefPoller.State(same&&enabled(c),allowed(c),same?token(c):"",p.getString("last_day",""),
          p.getString("reminder_day",""),now-p.getLong("reminderFiredAt",now),"background".equals(source));
     }
     public BriefPoller.Reply fetch(String credential)throws Exception{JSONObject r=request(credential,"brief-poll");
      synchronized(BriefNotifications.class){
       String market=r.optString("marketKey","");
       if(market.matches("[a-f0-9-]{36}") && !r.optBoolean("revoked") && identity.equals(prefs(c).getString("credential",""))
           && enabled(c) && allowed(c) && !market.equals(prefs(c).getString("last_market",""))){
        try{
         if(BriefNotifications.show(c,"IdeaC · 市场变化","你关注的指标有更新，打开消息中心查看。",false,NOTIFICATION+71))
          prefs(c).edit().putString("last_market",market).apply();
        }catch(RuntimeException ignored){/* The daily reminder remains independent. */}
       }
      }
      return new BriefPoller.Reply(r.optBoolean("revoked"),r.optBoolean("enabled",true),r.optBoolean("ready"),r.optString("day"),r.optString("time"),r.optString("body","点开查看今天的想法和下一步建议。"));}
     public void revoke(){disable(c);prefs(c).edit().putLong("lastCheckAt",System.currentTimeMillis()).putString("lastSource",source).putString("lastResult","expired").apply();}
     public boolean updateSchedule(String value,boolean active){if(prefs(c).getBoolean("schedulePending",false)||scheduleRevision!=prefs(c).getLong("scheduleRevision",0))return false;BriefNotifications.updateSchedule(c,value,active);return true;}
     public boolean show(String body,boolean silent){return BriefNotifications.show(c,"今日每日简报已生成",body,silent);}
     public void remember(String day){prefs(c).edit().putString("last_day",day).commit();BriefAlarm.refresh(c,false);}
    });
   }catch(Exception error){outcome=Thread.currentThread().isInterrupted()?"interrupted":"connection_failed";}
   synchronized(BriefNotifications.class){
    // A response from a previous account must never change this account's diagnostic state.
    if(identity.equals(prefs(c).getString("credential",""))&&!outcome.equals("account_changed")){
     prefs(c).edit().putString("lastResult",outcome).apply();
     if(source.equals("background"))prefs(c).edit().putString("backgroundResult",outcome).apply();
    }
   }
   return outcome;
  }
 }
}
