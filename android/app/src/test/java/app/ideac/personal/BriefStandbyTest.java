package app.ideac.personal;
import org.junit.Test;
import static org.junit.Assert.*;

public class BriefStandbyTest {
 @Test public void recordsLongPausesWithoutConfusingFreshStartOrClockChange(){
  assertEquals(0,BriefStandbyPolicy.gap(0,500000));
  assertEquals(0,BriefStandbyPolicy.gap(100000,160000));
  assertEquals(0,BriefStandbyPolicy.gap(200000,100000));
  assertEquals(300000,BriefStandbyPolicy.gap(100000,400000));
 }
 @Test public void requiresExplicitChoiceAndActiveCurrentDevice(){
  assertTrue(BriefStandbyPolicy.active(true,true,true,true,200,100));
  assertFalse(BriefStandbyPolicy.active(false,true,true,true,200,100));
  assertFalse(BriefStandbyPolicy.active(true,false,true,true,200,100));
  assertFalse(BriefStandbyPolicy.active(true,true,false,true,200,100));
  assertFalse(BriefStandbyPolicy.active(true,true,true,false,200,100));
  assertFalse(BriefStandbyPolicy.active(true,true,true,true,100,100));
 }
 @Test public void dueDeliveryOnlyHandlesAnArmedAlarmAtOrAfterItsTime(){
  assertFalse(BriefStandbyPolicy.due(0,100));
  assertFalse(BriefStandbyPolicy.due(200,100));
  assertTrue(BriefStandbyPolicy.due(100,100));
  assertTrue(BriefStandbyPolicy.due(100,200));
 }
}
