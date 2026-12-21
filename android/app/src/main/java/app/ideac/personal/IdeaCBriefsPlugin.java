package app.ideac.personal;
import android.Manifest;
import android.content.Intent;
import android.os.Build;
import android.provider.Settings;
import com.getcapacitor.*;
import com.getcapacitor.annotation.*;

@CapacitorPlugin(name="IdeaCBriefs",permissions={@Permission(alias="notifications",strings={Manifest.permission.POST_NOTIFICATIONS})})
public class IdeaCBriefsPlugin extends Plugin {
 private String version(){try{return getContext().getPackageManager().getPackageInfo(getContext().getPackageName(),0).versionName;}catch(android.content.pm.PackageManager.NameNotFoundException missing){return "";}}
 private String permission(){if(BriefNotifications.allowed(getContext()))return "granted";return Build.VERSION.SDK_INT>=33&&getPermissionState("notifications")==PermissionState.PROMPT?"prompt":"denied";}
 private JSObject snapshot(){JSObject v=new JSObject();v.put("appVersion",version());v.put("permission",permission());v.put("enabled",BriefNotifications.enabled(getContext()));v.put("bannerReady",BriefNotifications.bannerReady(getContext()));v.put("jobScheduled",BriefNotifications.scheduled(getContext()));v.put("backgroundRestricted",Build.VERSION.SDK_INT>=28&&getContext().getSystemService(android.app.ActivityManager.class).isBackgroundRestricted());for(String k:new String[]{"owner","deviceId","time","lastResult","lastSource","last_day","backgroundResult"})v.put(k,BriefNotifications.prefs(getContext()).getString(k,""));v.put("lastCheckAt",BriefNotifications.prefs(getContext()).getLong("lastCheckAt",0));v.put("backgroundCheckAt",BriefNotifications.prefs(getContext()).getLong("backgroundCheckAt",0));return v;}
 private JSObject reminderSnapshot(){
  JSObject value=snapshot();
  var prefs=BriefNotifications.prefs(getContext());
  for(String key:new String[]{"clockRegistered","reminderLocked","probeLocked"}){
   if(prefs.contains(key))value.put(key,prefs.getBoolean(key,false));
  }
  value.put("standbyEnabled",BriefStandbyService.chosen(getContext()));value.put("standbyRunning",BriefStandbyService.running());value.put("standbyResult",BriefNotifications.prefs(getContext()).getString("standbyResult",""));value.put("standbyTickAt",BriefNotifications.prefs(getContext()).getLong("standbyTickAt",0));value.put("batteryUnrestricted",getContext().getSystemService(android.os.PowerManager.class).isIgnoringBatteryOptimizations(getContext().getPackageName()));value.put("exactReminderAllowed",BriefAlarm.exactAllowed(getContext()));value.put("reminderScheduled",BriefAlarm.scheduled(getContext()));value.put("reminderAt",BriefNotifications.prefs(getContext()).getLong("reminderAt",0));value.put("reminderExact",BriefNotifications.prefs(getContext()).getBoolean("reminderExact",false));value.put("reminderError",BriefNotifications.prefs(getContext()).getString("reminderError",""));value.put("reminderFiredAt",BriefNotifications.prefs(getContext()).getLong("reminderFiredAt",0));value.put("reminderAttemptAt",BriefNotifications.prefs(getContext()).getLong("reminderAttemptAt",0));value.put("reminderAttemptResult",BriefNotifications.prefs(getContext()).getString("reminderAttemptResult",""));value.put("reminderSource",BriefNotifications.prefs(getContext()).getString("reminderSource",""));for(String key:new String[]{"standbyGapBefore","standbyGapAt","standbyGapMs","reminderExpectedAt","probeAt","probeHandledAt"})value.put(key,BriefNotifications.prefs(getContext()).getLong(key,0));value.put("probeResult",BriefNotifications.prefs(getContext()).getString("probeResult",""));return value;}
 @PluginMethod public void status(PluginCall call){try{BriefAlarm.refresh(getContext(),false);call.resolve(reminderSnapshot());}catch(Exception error){call.reject("定时提醒未能恢复，请重新检查。");}}
 @PluginMethod public void checkNow(PluginCall call){String owner=call.getString("owner","");new Thread(()->{try{BriefNotifications.poll(getContext(),Boolean.TRUE.equals(call.getBoolean("automatic",false))?"foreground":"manual",owner);call.resolve(reminderSnapshot());}catch(Exception e){call.reject("后台检查未能恢复，请重试或检查系统后台运行设置。");}},"brief-check").start();}
 @PluginMethod public void requestPermission(PluginCall call){BriefNotifications.channel(getContext());if(Build.VERSION.SDK_INT>=33&&getPermissionState("notifications")!=PermissionState.GRANTED)requestPermissionForAlias("notifications",call,"permissionResult");else permissionResult(call);}
 @PermissionCallback private void permissionResult(PluginCall call){JSObject v=new JSObject();v.put("permission",permission());call.resolve(v);}
 @PluginMethod public void configure(PluginCall call){String owner=call.getString("owner",""),id=call.getString("deviceId",""),token=call.getString("token",""),time=call.getString("time","");try{java.util.UUID.fromString(owner);java.util.UUID.fromString(id);long expires=call.getLong("expiresAt",0L);if(!token.matches("ideac_brief_[A-Za-z0-9_-]{43}")||!time.matches("([01]\\d|2[0-3]):[0-5]\\d")||expires<=System.currentTimeMillis())throw new Exception();BriefNotifications.configure(getContext(),owner,id,token,time,Boolean.TRUE.equals(call.getBoolean("enabled",false)),expires);call.resolve();}catch(Exception e){call.reject("通知设置未能完成，请检查系统后台运行权限后重试。");}}
 @PluginMethod public void updateTime(PluginCall call){String time=call.getString("time",""),owner=call.getString("owner","");if(!time.matches("([01]\\d|2[0-3]):[0-5]\\d")||call.getBoolean("enabled")==null){call.reject("无效提醒设置");return;}try{synchronized(BriefNotifications.class){if(BriefNotifications.enabled(getContext())&&!owner.isEmpty()&&owner.equals(BriefNotifications.prefs(getContext()).getString("owner",""))){var prefs=BriefNotifications.prefs(getContext());boolean pending=Boolean.TRUE.equals(call.getBoolean("cloudPending",false));if(pending!=prefs.getBoolean("schedulePending",false))prefs.edit().putBoolean("schedulePending",pending).putLong("scheduleRevision",prefs.getLong("scheduleRevision",0)+1).commit();BriefNotifications.updateSchedule(getContext(),time,Boolean.TRUE.equals(call.getBoolean("enabled")));}}call.resolve();}catch(Exception error){call.reject("定时提醒未能保存，请重新检查。");}}
 @PluginMethod public void openReminderSettings(PluginCall call){
  if(Build.VERSION.SDK_INT<31||BriefAlarm.exactAllowed(getContext())){status(call);return;}
  Intent settings=new Intent(Settings.ACTION_REQUEST_SCHEDULE_EXACT_ALARM,
      android.net.Uri.parse("package:"+getContext().getPackageName()));
  try{startActivityForResult(call,settings,"reminderSettingsReturned");}
  catch(android.content.ActivityNotFoundException|SecurityException unavailable){
   try{startActivityForResult(call,new Intent(Settings.ACTION_REQUEST_SCHEDULE_EXACT_ALARM),"reminderSettingsReturned");}
   catch(android.content.ActivityNotFoundException|SecurityException missing){
    call.reject("请在系统设置搜索「闹钟和提醒」，选择 IdeaC 并允许，然后返回每日简报。");
   }
  }
 }
 @ActivityCallback private void reminderSettingsReturned(PluginCall call,androidx.activity.result.ActivityResult result){
  // Settings screens can return RESULT_CANCELED even after a successful grant.
  // Re-read the OS permission and refresh the daily registration before reporting it.
  if(call!=null)status(call);
 }
 @PluginMethod public void setStandby(PluginCall call){
  try{synchronized(BriefNotifications.class){
   String owner=call.getString("owner","");if(owner.isEmpty()||!owner.equals(BriefNotifications.prefs(getContext()).getString("owner","")))throw new IllegalStateException("请先登录并开启此设备通知");
   if(Boolean.TRUE.equals(call.getBoolean("enabled",false))){
    if(!BriefNotifications.prefs(getContext()).edit().putBoolean("standbyEnabled",true).commit())throw new IllegalStateException("设置未能保存");
    try{BriefStandbyService.start(getContext());}catch(RuntimeException error){BriefStandbyService.disable(getContext());throw error;}
   }else BriefStandbyService.disable(getContext());
  }
  new android.os.Handler(android.os.Looper.getMainLooper()).postDelayed(()->call.resolve(reminderSnapshot()),500);
  }catch(Exception error){call.reject("持续提醒未能启动，请允许通知，并在系统中允许 IdeaC 后台运行后重试。");}
 }
 @PluginMethod public void openBatterySettings(PluginCall call){try{getActivity().startActivity(new Intent(Settings.ACTION_IGNORE_BATTERY_OPTIMIZATION_SETTINGS));call.resolve();}catch(Exception error){openBackgroundSettings(call);}}
 @PluginMethod public void testLater(PluginCall call){try{BriefProbe.schedule(getContext());call.resolve(reminderSnapshot());}catch(Exception error){call.reject(error.getMessage());}}
 @PluginMethod public void cancelTest(PluginCall call){synchronized(BriefNotifications.class){BriefProbe.cancel(getContext());}call.resolve(reminderSnapshot());}
 @PluginMethod public void openBackgroundSettings(PluginCall call){try{getActivity().startActivity(new Intent(Settings.ACTION_APPLICATION_DETAILS_SETTINGS,android.net.Uri.parse("package:"+getContext().getPackageName())));call.resolve();}catch(Exception error){call.reject("请在系统应用设置中打开 IdeaC，查看电池和后台运行限制。");}}
 @PluginMethod public void disable(PluginCall call){String old=BriefNotifications.disable(getContext());call.resolve();if(!old.isEmpty())new Thread(()->{try{BriefNotifications.request(old,"brief-revoke");}catch(Exception ignored){}},"brief-revoke").start();}
 @PluginMethod public void test(PluginCall call){if(!BriefNotifications.allowed(getContext())){call.reject("请先允许系统通知");return;}BriefNotifications.show(getContext(),"今日每日简报已生成（测试）","这是通知样式测试，不生成简报、不调用 AI。点开可进入每日简报。");call.resolve();}
 @PluginMethod public void openSettings(PluginCall call){BriefNotifications.channel(getContext());Intent i;if(Build.VERSION.SDK_INT>=26){boolean appAllowed=androidx.core.app.NotificationManagerCompat.from(getContext()).areNotificationsEnabled();i=new Intent(appAllowed?Settings.ACTION_CHANNEL_NOTIFICATION_SETTINGS:Settings.ACTION_APP_NOTIFICATION_SETTINGS).putExtra(Settings.EXTRA_APP_PACKAGE,getContext().getPackageName());if(appAllowed)i.putExtra(Settings.EXTRA_CHANNEL_ID,BriefNotifications.CHANNEL);}else i=new Intent(Settings.ACTION_APPLICATION_DETAILS_SETTINGS,android.net.Uri.parse("package:"+getContext().getPackageName()));getActivity().startActivity(i);call.resolve();}
 @PluginMethod public void pendingOpen(PluginCall call){Intent i=getActivity().getIntent();boolean open=i!=null&&i.getBooleanExtra(BriefNotifications.OPEN,false);if(i!=null)i.removeExtra(BriefNotifications.OPEN);JSObject v=new JSObject();v.put("open",open);call.resolve(v);}
}

