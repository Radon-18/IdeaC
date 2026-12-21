package app.ideac.personal;
import org.junit.Test;
import java.time.Instant;
import java.util.TimeZone;
import static org.junit.Assert.*;

public class BriefReminderTest {
 @Test public void restoringTwoMinutesAfterSevenKeepsTodaysUnservedAlarm(){
  long scheduled=at("2026-12-04T23:00:00Z");
  assertEquals(scheduled,BriefReminder.next(state("07:00","",""),scheduled+120000,scheduled));
  assertEquals(scheduled+86400000,BriefReminder.next(state("07:00","",""),scheduled+120000,0));
  assertEquals(scheduled+86400000,BriefReminder.next(state("07:00","2026-12-05",""),scheduled+120000,scheduled));
 }
 @Test public void backgroundChecksContinueAfterTheClockReminderUntilReadyOrExpired(){
  long scheduled=at("2026-12-04T23:00:00Z"),late=scheduled+21*60000L;
  assertTrue(BriefReminder.canCheckReady(state("07:00","2026-12-05",""),late,scheduled));
  assertFalse(BriefReminder.canCheckReady(state("07:00","","2026-12-05"),late,scheduled));
  assertFalse(BriefReminder.canCheckReady(state("07:00","",""),scheduled+3600000,scheduled));
  assertFalse(BriefReminder.canCheckReady(state("08:00","",""),late,scheduled));
  assertFalse(BriefReminder.canCheckReady(state("07:00","",""),scheduled-1,scheduled));
 }
 @Test public void probeRequiresTheCurrentEnabledAlarmAndPermission(){
  long now=1000000L;
  assertEquals("send",BriefReminder.probe(now,now,now,true,true));
  assertEquals("stale",BriefReminder.probe(now,now+1,now,true,true));
  assertEquals("stale",BriefReminder.probe(now,0,now,true,true));
  assertEquals("stale",BriefReminder.probe(now,now,now,false,true));
  assertEquals("blocked",BriefReminder.probe(now,now,now,true,false));
 }
 @Test public void probeDoesNotRingEarlyOrMuchLaterWhenTheAppIsOpened(){
  long at=1000000L;
  assertEquals("stale",BriefReminder.probe(at,at,at-1,true,true));
  assertEquals("send",BriefReminder.probe(at,at,at+60000,true,true));
  assertEquals("expired",BriefReminder.probe(at,at,at+15*60000+1,true,true));
 }
 static long at(String value){return Instant.parse(value).toEpochMilli();}
 static BriefReminder.State state(String time,String reminder,String brief){return new BriefReminder.State(true,true,time,reminder,brief,at("2027-04-01T00:00:00Z"));}
 @Test public void sevenAmUsesBeijingEvenOnADifferentDeviceTimezone(){TimeZone old=TimeZone.getDefault();try{TimeZone.setDefault(TimeZone.getTimeZone("America/New_York"));assertEquals(at("2026-11-22T23:00:00Z"),BriefReminder.next(state("07:00","",""),at("2026-11-22T14:00:00Z")));}finally{TimeZone.setDefault(old);}}
 @Test public void tomorrowRemainsArmedAfterTodayWasDelivered(){assertEquals(at("2026-11-23T23:00:00Z"),BriefReminder.next(state("07:00","2026-11-23",""),at("2026-11-22T23:00:01Z")));}
 @Test public void sameDayTimeEditDoesNotRepeatAnAlreadyPresentedReminder(){assertEquals(at("2026-11-23T01:00:00Z"),BriefReminder.next(state("09:00","2026-11-22",""),at("2026-11-22T00:00:00Z")));}
 @Test public void midnightAndLeapDayRollOverCorrectly(){assertEquals(at("2028-02-28T16:00:00Z"),BriefReminder.next(new BriefReminder.State(true,true,"00:00","","",Long.MAX_VALUE),at("2028-02-28T15:59:00Z")));assertEquals("2028-02-29",BriefReminder.day(at("2028-02-28T16:00:00Z")));}
 @Test public void alarmPresentsWithoutNetworkAndArmsNextDay(){long now=at("2026-11-22T23:00:00Z");var result=BriefReminder.fire(state("07:00","2026-11-22",""),now,now);assertTrue(result.notifyUser());assertEquals("2026-11-23",result.day());assertEquals(at("2026-11-23T23:00:00Z"),result.nextAt());}
 @Test public void aDelayedAlarmCanRemindTodayButNeverYesterday(){long alarm=at("2026-11-22T23:00:00Z");assertTrue(BriefReminder.fire(state("07:00","",""),alarm+1800000,alarm).notifyUser());assertFalse(BriefReminder.fire(state("07:00","",""),alarm+86400000,alarm).notifyUser());}
 @Test public void cancelledAndStaleTimeAlarmsCannotPost(){long alarm=at("2026-11-22T23:00:00Z");assertFalse(BriefReminder.fire(state("08:00","",""),alarm,alarm).notifyUser());assertFalse(BriefReminder.fire(new BriefReminder.State(false,true,"07:00","","",Long.MAX_VALUE),alarm,alarm).notifyUser());assertFalse(BriefReminder.fire(state("07:00","",""),alarm-1,alarm).notifyUser());}
 @Test public void eitherReminderOrActualBriefAlreadyShownSuppressesDuplicate(){long now=at("2026-11-22T23:00:00Z");assertFalse(BriefReminder.fire(state("07:00","2026-11-23",""),now,now).notifyUser());assertFalse(BriefReminder.fire(state("07:00","","2026-11-23"),now,now).notifyUser());}
 @Test public void disabledDeniedExpiredOrInvalidSchedulesAreNotArmed(){long now=at("2026-11-22T14:00:00Z");for(var s:new BriefReminder.State[]{new BriefReminder.State(false,true,"07:00","","",Long.MAX_VALUE),new BriefReminder.State(true,false,"07:00","","",Long.MAX_VALUE),new BriefReminder.State(true,true,"07:00","","",now),state("25:99","","")}){assertEquals(0,BriefReminder.next(s,now));assertFalse(BriefReminder.fire(s,now,now).notifyUser());}}
 @Test public void credentialExpiringBeforeNextReminderIsNotArmed(){long now=at("2026-11-22T14:00:00Z");assertEquals(0,BriefReminder.next(new BriefReminder.State(true,true,"07:00","","",now+60000),now));}
 @Test public void restoringWhileTodaysAlarmIsWaitingMustNotCancelIt(){long alarm=at("2026-11-22T23:00:00Z");assertTrue(BriefReminder.keepPending(state("07:00","",""),alarm+60000,alarm));assertFalse(BriefReminder.keepPending(state("08:00","",""),alarm+60000,alarm));assertFalse(BriefReminder.keepPending(state("07:00","2026-11-23",""),alarm+60000,alarm));assertFalse(BriefReminder.keepPending(state("07:00","",""),alarm+86400000,alarm));}
}
