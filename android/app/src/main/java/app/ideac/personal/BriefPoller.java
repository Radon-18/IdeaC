package app.ideac.personal;

/** The same account/permission/deduplication flow is used by background and manual checks. */
final class BriefPoller {
 interface Port {
  Object lock();
  State state() throws Exception;
  Reply fetch(String credential) throws Exception;
  void revoke();
  boolean updateSchedule(String value,boolean enabled);
  boolean show(String body,boolean silent);
  void remember(String day);
 }
 record State(boolean enabled,boolean allowed,String credential,String lastDay,String reminderDay,
              long sinceReminderMs,boolean background) {}
 record Reply(boolean revoked, boolean enabled, boolean ready, String day, String time, String body) {}
 static String run(Port port) throws Exception {
  State before;
  synchronized(port.lock()) {
   before=port.state();
   if(!before.enabled())return "disabled";
   if(!before.allowed())return "permission_blocked";
   if(before.credential().isEmpty())return "expired";
  }
  Reply reply=port.fetch(before.credential());
  synchronized(port.lock()) {
   State current=port.state();
   if(!current.enabled()||!before.credential().equals(current.credential()))return "account_changed";
   if(Thread.currentThread().isInterrupted())return "interrupted";
   if(reply.revoked()){port.revoke();return "expired";}
   if(!reply.time().matches("([01]\\d|2[0-3]):[0-5]\\d"))return "invalid_response";
   if(!port.updateSchedule(reply.time(),reply.enabled()))return "schedule_changed";
   if(!reply.enabled())return "brief_disabled";
   if(!reply.ready())return "waiting";
   if(!reply.day().matches("\\d{4}-\\d{2}-\\d{2}"))return "invalid_response";
   if(reply.day().equals(current.lastDay()))return "already_notified";
   boolean alreadyReminded=reply.day().equals(current.reminderDay());
   boolean quiet=alreadyReminded&&(!current.background()||current.sinceReminderMs()<5*60_000);
   if(!current.allowed()||!port.show(reply.body(),quiet))return "permission_blocked";
   port.remember(reply.day());
   return "notified";
  }
 }
}
