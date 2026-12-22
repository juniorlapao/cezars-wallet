package dev.cezar.wallet;

import android.app.Notification;
import android.os.Bundle;
import android.service.notification.NotificationListenerService;
import android.service.notification.StatusBarNotification;
import org.json.JSONObject;
import java.time.Instant;
import java.time.ZoneId;

/** Reads payment notifications from Google Wallet, NAB and CommBank. Everything else is ignored before it is looked at. */
public class CaptureService extends NotificationListenerService {
 private static String str(Bundle b, String key) { CharSequence x = b.getCharSequence(key); return x == null ? "" : x.toString(); }

 @Override public void onListenerConnected() {
  super.onListenerConnected();
  try {
   StatusBarNotification[] a = getActiveNotifications();
   if (a != null) for (StatusBarNotification n : a) capture(n);
  } catch (Exception ignored) {}
 }
 @Override public void onNotificationPosted(StatusBarNotification n) { capture(n); }

 private void capture(StatusBarNotification n) {
  if (n == null || !Parser.allowed(n.getPackageName())) return;
  Notification no = n.getNotification();
  if (no == null || (no.flags & Notification.FLAG_GROUP_SUMMARY) != 0) return;
  Bundle b = no.extras;
  if (b == null) return;
  String title = str(b, Notification.EXTRA_TITLE), body = str(b, Notification.EXTRA_BIG_TEXT);
  if (body.isEmpty()) body = str(b, Notification.EXTRA_TEXT);
  Parser.Event e = Parser.parse(n.getPackageName(), title, body);
  if (e == null || e.cents <= 0) return;
  try {
   long ts = n.getPostTime();
   String id = Store.hash(n.getPackageName() + "|" + n.getKey() + "|" + ts + "|" + e.cents + "|" + e.merchant + "|" + e.card);
   JSONObject o = new JSONObject().put("id", id).put("source", e.source).put("bank", e.bank).put("card", e.card)
     .put("merchant", e.merchant).put("category", e.category).put("cents", e.cents).put("timestamp", ts)
     .put("date", Instant.ofEpochMilli(ts).atZone(ZoneId.systemDefault()).toLocalDate().toString());
   Store.addEvent(this, o);
   BudgetNotifier.checkAsync(this);
  } catch (Exception ex) {
   android.util.Log.e("WalletCapture", "Could not save a captured payment", ex);
  }
 }
}
