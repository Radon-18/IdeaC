package app.ideac.personal;
import java.util.Calendar;
import java.util.Date;
import java.util.Locale;
import java.util.TimeZone;
import java.text.SimpleDateFormat;

/** Pure scheduling decisions shared by the alarm receiver and restoration. */
final class BriefReminder {
 record State(boolean enabled,boolean allowed,String time,String reminderDay,String briefDay,long expiresAt) {}
 record Outcome(boolean notifyUser,long nextAt,String day,String result) {}
 // A probe is one explicit, short-lived test. It never alters daily deduplication.
 static String probe(long expected,long scheduled,long now,boolean active,boolean allowed){
  if(!active||expected<=0||expected!=scheduled||now<expected)return "stale";
  if(now-expected>15*60000L)return "expired";
  return allowed?"send":"blocked";
 }
 static boolean keepPending(State s,long now,long at){return active(s,now)&&at==today(s.time(),now).getTimeInMillis()&&!day(now).equals(s.reminderDay())&&!day(now).equals(s.briefDay());}
 static String day(long now){SimpleDateFormat f=new SimpleDateFormat("yyyy-MM-dd",Locale.ROOT);f.setTimeZone(TimeZone.getTimeZone("Asia/Shanghai"));return f.format(new Date(now));}
 private static boolean active(State s,long now){return s.enabled()&&s.allowed()&&s.expiresAt()>now&&s.time()!=null&&s.time().matches("([01]\\d|2[0-3]):[0-5]\\d");}
 private static Calendar today(String time,long now){Calendar c=Calendar.getInstance(TimeZone.getTimeZone("Asia/Shanghai"),Locale.ROOT);c.setTimeInMillis(now);c.set(Calendar.HOUR_OF_DAY,Integer.parseInt(time.substring(0,2)));c.set(Calendar.MINUTE,Integer.parseInt(time.substring(3)));c.set(Calendar.SECOND,0);c.set(Calendar.MILLISECOND,0);return c;}
 static long next(State s,long now){
  if(!active(s,now))return 0;Calendar target=today(s.time(),now);String day=day(now);
  if(target.getTimeInMillis()<=now||day.equals(s.reminderDay())||day.equals(s.briefDay()))target.add(Calendar.DATE,1);
  long at=target.getTimeInMillis();return at<s.expiresAt()?at:0;
 }
 // Recover only an alarm that this device had actually armed for this account and time.
 static long next(State s,long now,long pending){
  return keepPending(s,now,pending)?pending:next(s,now);
 }
 static boolean canCheckReady(State s,long now,long scheduled){
  return active(s,now)&&scheduled==today(s.time(),now).getTimeInMillis()
      &&now>=scheduled&&now-scheduled<60*60*1000L&&!day(now).equals(s.briefDay());
 }
 static Outcome fire(State s,long now,long expectedAt){
  String day=day(now);long next=next(s,now);
  if(!active(s,now))return new Outcome(false,0,day,"disabled");
  if(expectedAt>now||expectedAt!=today(s.time(),now).getTimeInMillis())return new Outcome(false,next,day,"stale_alarm");
  if(day.equals(s.reminderDay())||day.equals(s.briefDay()))return new Outcome(false,next,day,"already_notified");
  return new Outcome(true,next,day,"reminded");
 }
}
