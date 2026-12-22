package dev.cezar.wallet;

import android.app.Notification;
import android.app.NotificationChannel;
import android.app.NotificationManager;
import android.app.PendingIntent;
import android.content.Context;
import android.content.Intent;
import android.content.pm.PackageManager;
import android.os.Build;
import org.json.JSONArray;
import org.json.JSONObject;
import java.time.YearMonth;
import java.time.ZoneId;
import java.util.ArrayList;
import java.util.Arrays;
import java.util.HashMap;
import java.util.HashSet;
import java.util.Iterator;
import java.util.List;
import java.util.Locale;
import java.util.Map;
import java.util.Set;

/** Sends the 80% and 100% budget alerts. Works from data on the phone only, so it also works when the screens are closed. */
final class BudgetNotifier {
 static final String CHANNEL = "wallet_budget_limits";
 private static final Object LOCK = new Object();

 private BudgetNotifier() {}

 static boolean enabled(Context c) {
  boolean granted = Build.VERSION.SDK_INT < 33 || c.checkSelfPermission("android.permission.POST_NOTIFICATIONS") == PackageManager.PERMISSION_GRANTED;
  return granted && c.getSystemService(NotificationManager.class).areNotificationsEnabled();
 }
 static void checkAsync(Context c) {
  final Context app = c.getApplicationContext();
  new Thread(() -> { try { check(app); } catch (Exception ignored) {} }, "wallet-budget-check").start();
 }
 private static BudgetMath.Record record(JSONObject o, boolean known) {
  return new BudgetMath.Record(o.optString("id"), o.optString("merchant"), o.optString("bank"), o.optString("card"), o.optString("date"),
    o.optString("category"), o.optString("source"), o.optLong("timestamp"), o.optLong(known ? "amount" : "cents"));
 }
 private static Set<String> strings(JSONArray a) {
  Set<String> set = new HashSet<>();
  if (a != null) for (int i = 0; i < a.length(); i++) set.add(a.optString(i));
  return set;
 }

 static void check(Context c) throws Exception {
  synchronized (LOCK) {
   if (!enabled(c)) return;
   JSONObject snap = Store.snapshot(c);
   if (snap == null) return;
   List<BudgetMath.Budget> budgets = new ArrayList<>();
   JSONArray raw = snap.getJSONArray("budgets");
   for (int i = 0; i < raw.length(); i++) {
    JSONObject b = raw.getJSONObject(i);
    long limit = b.optLong("limit");
    int warn = b.optInt("warn");
    if (limit <= 0 || limit > 10000000000L || warn < 1 || warn > 99 || !Arrays.asList(BudgetMath.CATEGORIES).contains(b.optString("category"))) continue;
    budgets.add(new BudgetMath.Budget(b.getString("id"), b.getString("category"), b.optString("scope", "all"), limit, warn, b.optLong("baseline")));
   }
   if (budgets.isEmpty()) return;
   List<BudgetMath.Record> known = new ArrayList<>(), events = new ArrayList<>();
   JSONArray a = snap.getJSONArray("known");
   for (int i = 0; i < a.length(); i++) known.add(record(a.getJSONObject(i), true));
   a = Store.events(c);
   for (int i = 0; i < a.length(); i++) events.add(record(a.getJSONObject(i), false));
   Map<String, String[]> rules = new HashMap<>();
   JSONObject r = snap.optJSONObject("rules");
   if (r != null) {
    Iterator<String> it = r.keys();
    while (it.hasNext()) { String k = it.next(); JSONArray v = r.optJSONArray(k); if (v != null && v.length() == 2) rules.put(k, new String[]{v.optString(0), v.optString(1)}); }
   }
   String month = YearMonth.now(ZoneId.systemDefault()).toString();
   List<BudgetMath.Alert> alerts = BudgetMath.calculate(month, snap.getString("month"), budgets, known, strings(snap.optJSONArray("seen")), events, rules, Store.alertIds(c));
   if (alerts.isEmpty()) return;
   NotificationManager nm = c.getSystemService(NotificationManager.class);
   nm.createNotificationChannel(new NotificationChannel(CHANNEL, "Budget alerts", NotificationManager.IMPORTANCE_HIGH));
   PendingIntent open = PendingIntent.getActivity(c, 0, new Intent(c, MainActivity.class), PendingIntent.FLAG_IMMUTABLE | PendingIntent.FLAG_UPDATE_CURRENT);
   Set<String> delivered = new HashSet<>();
   for (BudgetMath.Alert alert : alerts) {
    // A purchase that crosses both limits sends only the higher alert.
    boolean superseded = false;
    String base = alert.id.substring(0, alert.id.lastIndexOf(':'));
    for (BudgetMath.Alert other : alerts) if (alert.level < other.level && other.id.substring(0, other.id.lastIndexOf(':')).equals(base)) superseded = true;
    if (superseded) { delivered.add(alert.id); continue; }
    String title = alert.level == 100 ? "Budget limit reached" : "Budget warning";
    String detail = String.format(Locale.forLanguageTag("en-AU"), "%s: $%,.2f of $%,.2f spent", alert.category, alert.spent / 100.0, alert.limit / 100.0);
    Notification publicVersion = new Notification.Builder(c, CHANNEL).setSmallIcon(R.drawable.ic_stat).setContentTitle("Wallet budget alert").setContentText("Unlock your phone to read it.").build();
    Notification n = new Notification.Builder(c, CHANNEL).setSmallIcon(R.drawable.ic_stat).setContentTitle(title).setContentText(detail)
      .setStyle(new Notification.BigTextStyle().bigText(detail)).setContentIntent(open).setAutoCancel(true)
      .setVisibility(Notification.VISIBILITY_PRIVATE).setPublicVersion(publicVersion).build();
    nm.notify(alert.id.hashCode(), n);
    delivered.add(alert.id);
   }
   Store.addAlertIds(c, delivered);
  }
 }
}
