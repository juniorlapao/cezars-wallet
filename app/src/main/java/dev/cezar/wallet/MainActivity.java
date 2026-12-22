package dev.cezar.wallet;

import android.app.Activity;
import android.app.KeyguardManager;
import android.content.ComponentName;
import android.content.Intent;
import android.content.SharedPreferences;
import android.content.res.Configuration;
import android.graphics.Bitmap;
import android.graphics.Color;
import android.net.Uri;
import android.os.Build;
import android.os.Bundle;
import android.provider.Settings;
import android.service.notification.NotificationListenerService;
import android.util.Base64;
import android.view.View;
import android.view.WindowInsets;
import android.view.WindowManager;
import android.webkit.JavascriptInterface;
import android.webkit.ValueCallback;
import android.webkit.WebChromeClient;
import android.webkit.WebResourceRequest;
import android.webkit.WebResourceResponse;
import android.webkit.WebSettings;
import android.webkit.WebView;
import android.webkit.WebViewClient;
import android.widget.FrameLayout;
import org.json.JSONArray;
import org.json.JSONObject;
import java.io.ByteArrayInputStream;
import java.io.InputStream;
import java.io.OutputStream;
import java.util.HashMap;
import java.util.HashSet;
import java.util.Map;
import java.util.Set;

/**
 * The only screen of the app. It shows the wallet (web files stored inside the app) in a WebView and
 * offers a small, fixed set of functions to it. The web files cannot reach the internet: the app has no
 * internet permission and the page's content policy only allows its own files.
 */
public class MainActivity extends Activity {
 private static final String HOST = "wallet.app.local";
 private static final int REQ_FILE = 11, REQ_SAVE = 12, REQ_UNLOCK = 13, REQ_NOTIF = 14;
 private static final long RELOCK_MS = 30000;

 private FrameLayout root;
 private WebView web;
 private ValueCallback<Uri[]> chooser;
 private byte[] pendingSave;
 private boolean unlocked = false, unlocking = false;
 private long pausedAt = 0;
 private boolean dark = false;

 private SharedPreferences prefs() { return getSharedPreferences("wallet_settings", 0); }
 private boolean lockOn() { return prefs().getBoolean("lock", false); }
 private boolean secureOn() { return prefs().getBoolean("secure", true); }

 @Override protected void onCreate(Bundle b) {
  super.onCreate(b);
  applySecureFlag();
  dark = isNight();
  root = new FrameLayout(this);
  root.setBackgroundColor(dark ? 0xFF0B1220 : 0xFFF4F6F9);
  root.setOnApplyWindowInsetsListener((v, in) -> {
   int l, t, r, bt;
   if (Build.VERSION.SDK_INT >= 30) {
    android.graphics.Insets i = in.getInsets(WindowInsets.Type.systemBars() | WindowInsets.Type.ime());
    l = i.left; t = i.top; r = i.right; bt = i.bottom;
   } else {
    l = in.getSystemWindowInsetLeft(); t = in.getSystemWindowInsetTop(); r = in.getSystemWindowInsetRight(); bt = in.getSystemWindowInsetBottom();
   }
   v.setPadding(l, t, r, bt);
   return in;
  });
  web = new WebView(this);
  root.addView(web, new FrameLayout.LayoutParams(-1, -1));
  setContentView(root);
  setBars(dark);

  WebSettings s = web.getSettings();
  s.setJavaScriptEnabled(true);
  s.setDomStorageEnabled(true);
  s.setAllowFileAccess(false);
  s.setAllowContentAccess(false);
  s.setSupportZoom(false);
  s.setBuiltInZoomControls(false);
  s.setMixedContentMode(WebSettings.MIXED_CONTENT_NEVER_ALLOW);
  s.setGeolocationEnabled(false);
  web.setBackgroundColor(0x00000000);
  web.setOverScrollMode(View.OVER_SCROLL_NEVER);
  web.setWebViewClient(new Client());
  web.setWebChromeClient(new Chrome());
  web.addJavascriptInterface(new Bridge(), "Android");
  web.loadUrl("https://" + HOST + "/index.html");

  try { NotificationListenerService.requestRebind(new ComponentName(this, CaptureService.class)); } catch (Exception ignored) {}
 }

 /* ---------- the wallet files, served from inside the app ---------- */
 private final class Client extends WebViewClient {
  @Override public WebResourceResponse shouldInterceptRequest(WebView v, WebResourceRequest req) {
   Uri u = req.getUrl();
   if (!HOST.equals(u.getHost())) return refuse(403);
   String path = u.getPath();
   if (path == null || path.equals("/") || path.isEmpty()) path = "/index.html";
   if (path.contains("..")) return refuse(403);
   try {
    InputStream in = getAssets().open("www" + path);
    Map<String, String> h = new HashMap<>();
    h.put("Cache-Control", "no-store");
    return new WebResourceResponse(mime(path), "utf-8", 200, "OK", h, in);
   } catch (Exception e) { return refuse(404); }
  }
  private WebResourceResponse refuse(int code) {
   return new WebResourceResponse("text/plain", "utf-8", code, code == 404 ? "Not found" : "Blocked", new HashMap<String, String>(), new ByteArrayInputStream(new byte[0]));
  }
  @Override public boolean shouldOverrideUrlLoading(WebView v, WebResourceRequest req) { return !HOST.equals(req.getUrl().getHost()); }
  @Override public void onPageStarted(WebView v, String url, Bitmap icon) { super.onPageStarted(v, url, icon); }
 }
 private static String mime(String p) {
  String x = p.toLowerCase();
  if (x.endsWith(".html")) return "text/html";
  if (x.endsWith(".js") || x.endsWith(".mjs")) return "text/javascript";
  if (x.endsWith(".css")) return "text/css";
  if (x.endsWith(".woff")) return "font/woff";
  if (x.endsWith(".woff2")) return "font/woff2";
  if (x.endsWith(".json")) return "application/json";
  if (x.endsWith(".svg")) return "image/svg+xml";
  if (x.endsWith(".png")) return "image/png";
  return "application/octet-stream";
 }

 private final class Chrome extends WebChromeClient {
  @Override public boolean onShowFileChooser(WebView v, ValueCallback<Uri[]> cb, FileChooserParams params) {
   if (chooser != null) chooser.onReceiveValue(null);
   chooser = cb;
   try { startActivityForResult(params.createIntent(), REQ_FILE); }
   catch (Exception e) { chooser = null; return false; }
   return true;
  }
 }

 /* ---------- what the web page may ask the phone to do ---------- */
 private final class Bridge {
  @JavascriptInterface public String loadVault() { return Store.loadVault(MainActivity.this); }
  @JavascriptInterface public boolean saveVault(String json) {
   try { Store.saveVault(MainActivity.this, json); return true; } catch (Exception e) { return false; }
  }
  @JavascriptInterface public String drainEvents() { return Store.events(MainActivity.this).toString(); }
  @JavascriptInterface public void ackEvents(String idsJson) {
   try {
    JSONArray a = new JSONArray(idsJson);
    Set<String> ids = new HashSet<>();
    for (int i = 0; i < a.length(); i++) ids.add(a.optString(i));
    Store.removeEvents(MainActivity.this, ids);
   } catch (Exception ignored) {}
  }
  @JavascriptInterface public void setBudgetSnapshot(String json) { try { Store.saveSnapshot(MainActivity.this, json); } catch (Exception ignored) {} }
  @JavascriptInterface public void checkBudgets() { BudgetNotifier.checkAsync(MainActivity.this); }
  @JavascriptInterface public String captureStatus() {
   try {
    String enabled = Settings.Secure.getString(getContentResolver(), "enabled_notification_listeners");
    boolean listener = enabled != null && enabled.contains(getPackageName() + "/");
    return new JSONObject().put("listener", listener).put("alerts", BudgetNotifier.enabled(MainActivity.this))
      .put("captured", Store.captured(MainActivity.this)).put("last", Store.lastCaptured(MainActivity.this)).toString();
   } catch (Exception e) { return "{}"; }
  }
  @JavascriptInterface public void openListenerSettings() {
   runOnUiThread(() -> {
    try {
     if (Build.VERSION.SDK_INT >= 30) {
      Intent i = new Intent(Settings.ACTION_NOTIFICATION_LISTENER_DETAIL_SETTINGS);
      i.putExtra(Settings.EXTRA_NOTIFICATION_LISTENER_COMPONENT_NAME, new ComponentName(MainActivity.this, CaptureService.class).flattenToString());
      startActivity(i);
     } else startActivity(new Intent(Settings.ACTION_NOTIFICATION_LISTENER_SETTINGS));
    } catch (Exception e) {
     try { startActivity(new Intent(Settings.ACTION_NOTIFICATION_LISTENER_SETTINGS)); } catch (Exception ignored) {}
    }
   });
  }
  @JavascriptInterface public void openAppSettings() {
   runOnUiThread(() -> {
    try { startActivity(new Intent(Settings.ACTION_APPLICATION_DETAILS_SETTINGS, Uri.parse("package:" + getPackageName()))); } catch (Exception ignored) {}
   });
  }
  @JavascriptInterface public void requestNotificationPermission() {
   runOnUiThread(() -> {
    if (Build.VERSION.SDK_INT >= 33) requestPermissions(new String[]{"android.permission.POST_NOTIFICATIONS"}, REQ_NOTIF);
    else try { startActivity(new Intent(Settings.ACTION_APP_NOTIFICATION_SETTINGS).putExtra(Settings.EXTRA_APP_PACKAGE, getPackageName())); } catch (Exception ignored) {}
   });
  }
  @JavascriptInterface public String securityState() {
   try { return new JSONObject().put("lock", lockOn()).put("secure", secureOn()).toString(); } catch (Exception e) { return "{}"; }
  }
  @JavascriptInterface public void setLock(boolean on) {
   prefs().edit().putBoolean("lock", on).apply();
   unlocked = true;
  }
  @JavascriptInterface public void setSecure(boolean on) {
   prefs().edit().putBoolean("secure", on).apply();
   runOnUiThread(MainActivity.this::applySecureFlag);
  }
  @JavascriptInterface public boolean saveFile(String name, String mime, String base64) {
   try {
    pendingSave = Base64.decode(base64, Base64.DEFAULT);
    final String n = name.replaceAll("[^A-Za-z0-9._-]", "_");
    runOnUiThread(() -> {
     Intent i = new Intent(Intent.ACTION_CREATE_DOCUMENT);
     i.addCategory(Intent.CATEGORY_OPENABLE);
     i.setType(mime == null || mime.isEmpty() ? "application/octet-stream" : mime);
     i.putExtra(Intent.EXTRA_TITLE, n);
     try { startActivityForResult(i, REQ_SAVE); } catch (Exception e) { js("window.__fileSaved&&window.__fileSaved(false)"); }
    });
    return true;
   } catch (Exception e) { return false; }
  }
  @JavascriptInterface public String listBackups() { return Store.listBackups(MainActivity.this).toString(); }
  @JavascriptInterface public String restoreBackup(String name) {
   try { return Store.readBackup(MainActivity.this, name); } catch (Exception e) { return null; }
  }
  @JavascriptInterface public boolean isDark() { return isNight(); }
  @JavascriptInterface public void setBars(boolean d) { runOnUiThread(() -> MainActivity.this.setBars(d)); }
  @JavascriptInterface public String appVersion() {
   try { return getPackageManager().getPackageInfo(getPackageName(), 0).versionName; } catch (Exception e) { return ""; }
  }
 }

 /* ---------- look and feel of the phone's bars ---------- */
 private boolean isNight() { return (getResources().getConfiguration().uiMode & Configuration.UI_MODE_NIGHT_MASK) == Configuration.UI_MODE_NIGHT_YES; }
 private void setBars(boolean d) {
  dark = d;
  int bg = d ? 0xFF0B1220 : 0xFFF4F6F9;
  root.setBackgroundColor(bg);
  getWindow().setStatusBarColor(bg);
  getWindow().setNavigationBarColor(d ? 0xFF111A2B : 0xFFFFFFFF);
  View decor = getWindow().getDecorView();
  int f = decor.getSystemUiVisibility();
  if (d) f &= ~(View.SYSTEM_UI_FLAG_LIGHT_STATUS_BAR | View.SYSTEM_UI_FLAG_LIGHT_NAVIGATION_BAR);
  else f |= View.SYSTEM_UI_FLAG_LIGHT_STATUS_BAR | View.SYSTEM_UI_FLAG_LIGHT_NAVIGATION_BAR;
  decor.setSystemUiVisibility(f);
 }
 private void applySecureFlag() {
  if (secureOn()) getWindow().setFlags(WindowManager.LayoutParams.FLAG_SECURE, WindowManager.LayoutParams.FLAG_SECURE);
  else getWindow().clearFlags(WindowManager.LayoutParams.FLAG_SECURE);
 }
 private void js(final String code) { runOnUiThread(() -> { if (web != null) web.evaluateJavascript(code, null); }); }

 /* ---------- phone unlock ---------- */
 private void requireUnlock() {
  if (!lockOn()) { unlocked = true; web.setVisibility(View.VISIBLE); return; }
  KeyguardManager km = (KeyguardManager) getSystemService(KEYGUARD_SERVICE);
  if (km == null || !km.isDeviceSecure()) { unlocked = true; web.setVisibility(View.VISIBLE); return; }
  if (unlocked && System.currentTimeMillis() - pausedAt < RELOCK_MS) { web.setVisibility(View.VISIBLE); return; }
  if (unlocking) return;
  web.setVisibility(View.INVISIBLE);
  Intent i = km.createConfirmDeviceCredentialIntent("Cezar's Wallet", "Unlock to see your money");
  if (i == null) { unlocked = true; web.setVisibility(View.VISIBLE); return; }
  unlocking = true;
  startActivityForResult(i, REQ_UNLOCK);
 }

 @Override protected void onResume() {
  super.onResume();
  requireUnlock();
  js("window.__onResume&&window.__onResume()");
 }
 @Override protected void onPause() {
  super.onPause();
  pausedAt = System.currentTimeMillis();
  js("window.__walletDebug&&window.__walletDebug.flush()");
 }
 @Override public void onConfigurationChanged(Configuration c) {
  super.onConfigurationChanged(c);
  js("window.__setDark&&window.__setDark()");
 }
 @Override protected void onActivityResult(int req, int res, Intent data) {
  super.onActivityResult(req, res, data);
  if (req == REQ_FILE) {
   if (chooser != null) { chooser.onReceiveValue(WebChromeClient.FileChooserParams.parseResult(res, data)); chooser = null; }
  } else if (req == REQ_SAVE) {
   boolean ok = false;
   if (res == RESULT_OK && data != null && data.getData() != null && pendingSave != null) {
    try (OutputStream o = getContentResolver().openOutputStream(data.getData())) { o.write(pendingSave); ok = true; } catch (Exception ignored) {}
   }
   pendingSave = null;
   js("window.__fileSaved&&window.__fileSaved(" + ok + ")");
  } else if (req == REQ_UNLOCK) {
   unlocking = false;
   if (res == RESULT_OK) { unlocked = true; web.setVisibility(View.VISIBLE); }
   else finish();
  }
 }
 @Override public void onBackPressed() {
  web.evaluateJavascript("(window.__onBack&&window.__onBack())?'1':'0'", v -> {
   if (v == null || !v.contains("1")) { MainActivity.super.onBackPressed(); }
  });
 }
 @Override protected void onDestroy() {
  if (web != null) { root.removeView(web); web.destroy(); web = null; }
  super.onDestroy();
 }
}
