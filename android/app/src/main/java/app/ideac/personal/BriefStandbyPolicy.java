package app.ideac.personal;

/** Eligibility shared by explicit starts, OS restarts and periodic local checks. */
final class BriefStandbyPolicy {
 static boolean active(boolean chosen,boolean device,boolean daily,boolean permission,long expires,long now){
  return chosen&&device&&daily&&permission&&expires>now;
 }
 static boolean due(long at,long now){return at>0&&now>=at;}
 // Wall-clock evidence only: a gap does not identify the OS reason for suspension.
 static long gap(long previous,long now){return previous>0&&now-previous>=180000?now-previous:0;}
}
