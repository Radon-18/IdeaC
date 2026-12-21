package app.ideac.personal;
import org.junit.Test;
import static org.junit.Assert.*;

public class BriefPollerTest {
 static class Fake implements BriefPoller.Port {
  boolean enabled=true,allowed=true,revoked=false,ready=true,fail=false,switchAccount=false,blockDuringFetch=false,interruptDuringFetch=false,scheduleChanged=false;String token="device-a",last="",time="";int fetches=0,posts=0;
  public Object lock(){return this;}
  String reminder="";boolean silent=false,background=true;long minutesSinceReminder=0;
  public BriefPoller.State state(){return new BriefPoller.State(enabled,allowed,token,last,reminder,minutesSinceReminder*60000,background);}
  public BriefPoller.Reply fetch(String credential)throws Exception{fetches++;if(fail)throw new Exception("offline");if(switchAccount)token="device-b";if(blockDuringFetch)allowed=false;if(interruptDuringFetch)Thread.currentThread().interrupt();return new BriefPoller.Reply(revoked,true,ready,"2026-11-07","07:15","今日简报");}
  public void revoke(){enabled=false;}
  public void updateTime(String value){time=value;}
  public boolean updateSchedule(String value,boolean active){if(scheduleChanged)return false;time=value;return true;}
  public boolean show(String body){posts++;return allowed;}
  public boolean show(String body,boolean quiet){silent=quiet;posts++;return allowed;}
  public void remember(String day){last=day;}
 }
 @Test public void readyBriefNotifiesOnceAndNextDayCanNotify()throws Exception{Fake io=new Fake();assertEquals("notified",BriefPoller.run(io));assertEquals("already_notified",BriefPoller.run(io));assertEquals(1,io.posts);assertEquals("07:15",io.time);io.last="2026-11-06";assertEquals("notified",BriefPoller.run(io));assertEquals(2,io.posts);}
 @Test public void disabledOrBlockedDoesNotContactCloud()throws Exception{Fake io=new Fake();io.enabled=false;assertEquals("disabled",BriefPoller.run(io));io.enabled=true;io.allowed=false;assertEquals("permission_blocked",BriefPoller.run(io));assertEquals(0,io.fetches);}
 @Test public void aSavedScheduleChangeDuringFetchCannotBeOverwrittenOrNotify()throws Exception{Fake io=new Fake();io.scheduleChanged=true;assertEquals("schedule_changed",BriefPoller.run(io));assertEquals(0,io.posts);assertEquals("",io.time);assertEquals("",io.last);}
 @Test public void confirmedBriefOnlyUpdatesSilentlyAfterTodaysLocalReminder()throws Exception{Fake io=new Fake();io.reminder="2026-11-07";assertEquals("notified",BriefPoller.run(io));assertTrue(io.silent);io=new Fake();io.reminder="2026-11-06";assertEquals("notified",BriefPoller.run(io));assertFalse(io.silent);}
 @Test public void lateReadyBriefCanAlertInBackgroundEvenAfterAnEarlierClockReminder()throws Exception{
  Fake io=new Fake();io.reminder="2026-11-07";io.minutesSinceReminder=20;
  assertEquals("notified",BriefPoller.run(io));assertFalse(io.silent);
  assertEquals("already_notified",BriefPoller.run(io));assertEquals(1,io.posts);
 }
 @Test public void openingTheAppAfterTheMorningReminderOnlyRefreshesItsContent()throws Exception{
  Fake io=new Fake();io.reminder="2026-11-07";io.minutesSinceReminder=20;io.background=false;
  assertEquals("notified",BriefPoller.run(io));assertTrue(io.silent);
 }
 @Test public void accountChangeDuringRequestCannotShowOrMarkNewAccount()throws Exception{Fake io=new Fake();io.switchAccount=true;assertEquals("account_changed",BriefPoller.run(io));assertEquals(0,io.posts);assertEquals("",io.last);assertEquals("",io.time);}
 @Test public void revokedTokenStopsAndWaitingBriefDoesNotMarkDay()throws Exception{Fake io=new Fake();io.revoked=true;assertEquals("expired",BriefPoller.run(io));assertFalse(io.enabled);assertEquals(0,io.posts);io=new Fake();io.ready=false;assertEquals("waiting",BriefPoller.run(io));assertEquals("",io.last);}
 @Test public void connectionFailureDoesNotPreventNextSuccessfulAttempt()throws Exception{Fake io=new Fake();io.fail=true;try{BriefPoller.run(io);fail("Expected network failure");}catch(Exception expected){}assertEquals("",io.last);assertTrue(io.enabled);io.fail=false;assertEquals("notified",BriefPoller.run(io));}
 @Test public void permissionRemovedDuringFetchNeverPostsOrMarksTheDay()throws Exception{Fake io=new Fake();io.blockDuringFetch=true;assertEquals("permission_blocked",BriefPoller.run(io));assertEquals(0,io.posts);assertEquals("",io.last);}
 @Test public void cancelledJobReportsInterruptionWithoutPosting()throws Exception{Fake io=new Fake();io.interruptDuringFetch=true;try{assertEquals("interrupted",BriefPoller.run(io));assertEquals(0,io.posts);assertEquals("",io.last);}finally{Thread.interrupted();}}
}
