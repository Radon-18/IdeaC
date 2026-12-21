package app.ideac.personal;
import android.app.AlarmManager;
import android.content.BroadcastReceiver;
import android.content.Context;
import android.content.Intent;

public class BriefAlarmReceiver extends BroadcastReceiver {
 @Override public void onReceive(Context context,Intent intent){
  if(intent==null)return;
  try{
   if(BriefAlarm.ACTION.equals(intent.getAction()))BriefAlarm.receive(context,intent);
   else if(BriefProbe.ACTION.equals(intent.getAction()))BriefProbe.receive(context,intent);
   else if(Intent.ACTION_BOOT_COMPLETED.equals(intent.getAction())||Intent.ACTION_MY_PACKAGE_REPLACED.equals(intent.getAction())){BriefAlarm.refresh(context,true);BriefStandbyService.restore(context);}
   else if(Intent.ACTION_TIME_CHANGED.equals(intent.getAction())||Intent.ACTION_TIMEZONE_CHANGED.equals(intent.getAction())||AlarmManager.ACTION_SCHEDULE_EXACT_ALARM_PERMISSION_STATE_CHANGED.equals(intent.getAction()))BriefAlarm.refresh(context,true);
  }catch(RuntimeException error){BriefNotifications.prefs(context).edit().putString("reminderError","定时提醒未能登记，请打开应用重新检查。").apply();}
 }
}
