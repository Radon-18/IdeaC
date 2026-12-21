package app.ideac.personal;

import android.app.job.*;
import android.content.ComponentName;
import android.content.Context;
import android.os.Handler;
import android.os.Looper;
import android.os.PersistableBundle;
import java.util.HashMap;
import java.util.Map;
import java.util.concurrent.*;

public class BriefJobService extends JobService {
 private static final int READY_CHECK=41045;
 private final ExecutorService executor=Executors.newSingleThreadExecutor();
 private final Handler main=new Handler(Looper.getMainLooper());
 private final Map<Integer,JobParameters> active=new HashMap<>();
 private final Map<Integer,Future<?>> tasks=new HashMap<>();

 static void scheduleReadyCheck(Context c,long scheduled){
  PersistableBundle args=new PersistableBundle();
  args.putLong("scheduled",scheduled);
  args.putString("owner",BriefNotifications.prefs(c).getString("owner",""));
  JobInfo job=new JobInfo.Builder(READY_CHECK,new ComponentName(c,BriefJobService.class))
      .setExtras(args).setPersisted(true).setRequiredNetworkType(JobInfo.NETWORK_TYPE_ANY)
      .setMinimumLatency(30_000).setBackoffCriteria(5*60_000,JobInfo.BACKOFF_POLICY_LINEAR).build();
  c.getSystemService(JobScheduler.class).schedule(job);
 }
 static void cancelReadyCheck(Context c){c.getSystemService(JobScheduler.class).cancel(READY_CHECK);}

 @Override public boolean onStartJob(JobParameters params){
  int id=params.getJobId();
  active.put(id,params);
  tasks.put(id,executor.submit(()->{
   long scheduled=params.getExtras().getLong("scheduled",0);
   String outcome;
   try{outcome=BriefNotifications.poll(this,"background",params.getExtras().getString("owner"),scheduled);}
   catch(Exception failed){outcome="connection_failed";}
   boolean retry=id==READY_CHECK&&("waiting".equals(outcome)||"connection_failed".equals(outcome))
       &&BriefReminder.canCheckReady(BriefAlarm.state(this),System.currentTimeMillis(),scheduled);
   main.post(()->{
    if(active.get(id)!=params)return;
    active.remove(id);tasks.remove(id);jobFinished(params,retry);
   });
  }));
  return true;
 }
 @Override public boolean onStopJob(JobParameters params){
  int id=params.getJobId();
  active.remove(id);
  Future<?> task=tasks.remove(id);
  if(task!=null)task.cancel(true);
  if(id==READY_CHECK)return BriefReminder.canCheckReady(BriefAlarm.state(this),System.currentTimeMillis(),params.getExtras().getLong("scheduled"));
  return BriefNotifications.enabled(this);
 }
 @Override public void onDestroy(){active.clear();tasks.clear();executor.shutdownNow();super.onDestroy();}
}
