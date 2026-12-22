package dev.cezar.wallet;

import android.content.Context;
import android.content.SharedPreferences;
import android.security.keystore.KeyGenParameterSpec;
import android.security.keystore.KeyProperties;
import android.util.Base64;
import org.json.JSONArray;
import org.json.JSONObject;
import java.io.File;
import java.io.FileOutputStream;
import java.nio.charset.StandardCharsets;
import java.security.KeyStore;
import java.security.MessageDigest;
import java.time.LocalDate;
import java.util.ArrayList;
import java.util.Arrays;
import java.util.Collections;
import java.util.LinkedHashSet;
import java.util.List;
import java.util.Set;
import javax.crypto.Cipher;
import javax.crypto.KeyGenerator;
import javax.crypto.SecretKey;
import javax.crypto.spec.GCMParameterSpec;

/**
 * Everything the app keeps on the phone is encrypted with a key that lives in the Android Keystore
 * (it never leaves the secure hardware and is not in any backup).
 * Files: vault (the wallet), events (payments captured but not yet picked up by the screens),
 * snapshot (budget data for alerts while the screens are closed), alerts (alerts already sent), backups/ (daily copies).
 */
final class Store {
 private static final String KEY = "cezar_wallet_store_v2";
 private static final String PREFS = "wallet_plain";
 private static final int KEEP_BACKUPS = 7;

 private Store() {}

 private static SecretKey key() throws Exception {
  KeyStore ks = KeyStore.getInstance("AndroidKeyStore");
  ks.load(null);
  if (ks.containsAlias(KEY)) return (SecretKey) ks.getKey(KEY, null);
  KeyGenerator kg = KeyGenerator.getInstance(KeyProperties.KEY_ALGORITHM_AES, "AndroidKeyStore");
  kg.init(new KeyGenParameterSpec.Builder(KEY, KeyProperties.PURPOSE_ENCRYPT | KeyProperties.PURPOSE_DECRYPT)
    .setBlockModes(KeyProperties.BLOCK_MODE_GCM).setEncryptionPaddings(KeyProperties.ENCRYPTION_PADDING_NONE).setKeySize(256).build());
  return kg.generateKey();
 }
 private static String b64(byte[] b) { return Base64.encodeToString(b, Base64.URL_SAFE | Base64.NO_WRAP | Base64.NO_PADDING); }
 private static byte[] unb64(String s) { return Base64.decode(s, Base64.URL_SAFE | Base64.NO_WRAP | Base64.NO_PADDING); }
 private static String seal(String text) throws Exception {
  Cipher c = Cipher.getInstance("AES/GCM/NoPadding");
  c.init(Cipher.ENCRYPT_MODE, key());
  return b64(c.getIV()) + "." + b64(c.doFinal(text.getBytes(StandardCharsets.UTF_8)));
 }
 private static String open(String s) throws Exception {
  String[] a = s.trim().split("\\.", 2);
  Cipher c = Cipher.getInstance("AES/GCM/NoPadding");
  c.init(Cipher.DECRYPT_MODE, key(), new GCMParameterSpec(128, unb64(a[0])));
  return new String(c.doFinal(unb64(a[1])), StandardCharsets.UTF_8);
 }
 private static File dir(Context c) { File d = new File(c.getFilesDir(), "wallet"); if (!d.exists()) d.mkdirs(); return d; }

 /** Writes to a temporary file first, so a crash never leaves a half written file. */
 private static void writeFile(File f, String text) throws Exception {
  File tmp = new File(f.getPath() + ".tmp");
  try (FileOutputStream o = new FileOutputStream(tmp)) {
   o.write(seal(text).getBytes(StandardCharsets.UTF_8));
   o.getFD().sync();
  }
  if (!tmp.renameTo(f)) { f.delete(); if (!tmp.renameTo(f)) throw new java.io.IOException("Could not save " + f.getName()); }
 }
 private static String readFile(File f) throws Exception {
  if (!f.exists()) return null;
  byte[] bytes = java.nio.file.Files.readAllBytes(f.toPath());
  return open(new String(bytes, StandardCharsets.UTF_8));
 }

 /* ---------- the wallet ---------- */
 static synchronized String loadVault(Context c) {
  File f = new File(dir(c), "vault.bin");
  try { return readFile(f); }
  catch (Exception e) {
   // Unreadable (for example the Keystore key was lost). Keep the file for inspection and start clean instead of overwriting it.
   File bad = new File(dir(c), "vault-unreadable-" + System.currentTimeMillis() + ".bin");
   f.renameTo(bad);
   return null;
  }
 }
 static synchronized void saveVault(Context c, String json) throws Exception {
  writeFile(new File(dir(c), "vault.bin"), json);
  dailyBackup(c);
 }

 /* ---------- payments waiting for the screens ---------- */
 static synchronized JSONArray events(Context c) {
  try { String t = readFile(new File(dir(c), "events.bin")); return t == null ? new JSONArray() : new JSONArray(t); }
  catch (Exception e) { return new JSONArray(); }
 }
 static synchronized void addEvent(Context c, JSONObject event) throws Exception {
  JSONArray a = events(c);
  for (int i = 0; i < a.length(); i++) if (event.getString("id").equals(a.getJSONObject(i).optString("id"))) return;
  a.put(event);
  writeFile(new File(dir(c), "events.bin"), a.toString());
  SharedPreferences p = c.getSharedPreferences(PREFS, 0);
  p.edit().putInt("captured", p.getInt("captured", 0) + 1).putLong("last", System.currentTimeMillis()).apply();
 }
 static synchronized void removeEvents(Context c, Set<String> ids) throws Exception {
  JSONArray a = events(c), keep = new JSONArray();
  for (int i = 0; i < a.length(); i++) if (!ids.contains(a.getJSONObject(i).optString("id"))) keep.put(a.getJSONObject(i));
  writeFile(new File(dir(c), "events.bin"), keep.toString());
 }
 static int captured(Context c) { return c.getSharedPreferences(PREFS, 0).getInt("captured", 0); }
 static long lastCaptured(Context c) { return c.getSharedPreferences(PREFS, 0).getLong("last", 0); }

 /* ---------- budget alerts while the screens are closed ---------- */
 static synchronized JSONObject snapshot(Context c) {
  try { String t = readFile(new File(dir(c), "snapshot.bin")); return t == null ? null : new JSONObject(t); }
  catch (Exception e) { return null; }
 }
 static synchronized void saveSnapshot(Context c, String json) throws Exception {
  JSONObject s = new JSONObject(json);
  if (!"cezar-wallet-budget-v1".equals(s.optString("format")) || s.optJSONArray("budgets") == null || s.optJSONArray("known") == null)
   throw new IllegalArgumentException("Wrong snapshot");
  writeFile(new File(dir(c), "snapshot.bin"), json);
 }
 static synchronized Set<String> alertIds(Context c) {
  Set<String> out = new LinkedHashSet<>();
  try { String t = readFile(new File(dir(c), "alerts.bin")); if (t != null) { JSONArray a = new JSONArray(t); for (int i = 0; i < a.length(); i++) out.add(a.getString(i)); } }
  catch (Exception ignored) {}
  return out;
 }
 static synchronized void addAlertIds(Context c, Set<String> ids) throws Exception {
  List<String> all = new ArrayList<>(alertIds(c));
  for (String id : ids) if (!all.contains(id)) all.add(id);
  if (all.size() > 600) all = all.subList(all.size() - 600, all.size());
  writeFile(new File(dir(c), "alerts.bin"), new JSONArray(all).toString());
 }

 /* ---------- daily backups (the last 7 days) ---------- */
 private static File backups(Context c) { File d = new File(dir(c), "backups"); if (!d.exists()) d.mkdirs(); return d; }
 private static void dailyBackup(Context c) {
  try {
   File vault = new File(dir(c), "vault.bin");
   File today = new File(backups(c), "wallet-" + LocalDate.now() + ".bin");
   if (!today.exists() && vault.exists()) java.nio.file.Files.copy(vault.toPath(), today.toPath());
   File[] all = backups(c).listFiles((d, n) -> n.startsWith("wallet-") && n.endsWith(".bin"));
   if (all != null && all.length > KEEP_BACKUPS) {
    Arrays.sort(all);
    for (int i = 0; i < all.length - KEEP_BACKUPS; i++) all[i].delete();
   }
  } catch (Exception ignored) {}
 }
 static JSONArray listBackups(Context c) {
  JSONArray out = new JSONArray();
  File[] all = backups(c).listFiles((d, n) -> n.startsWith("wallet-") && n.endsWith(".bin"));
  if (all == null) return out;
  Arrays.sort(all, Collections.reverseOrder());
  try { for (File f : all) out.put(new JSONObject().put("name", f.getName()).put("date", f.getName().substring(7, 17)).put("size", f.length())); }
  catch (Exception ignored) {}
  return out;
 }
 static String readBackup(Context c, String name) throws Exception {
  if (!name.matches("wallet-\\d{4}-\\d{2}-\\d{2}\\.bin")) throw new IllegalArgumentException("Bad name");
  return readFile(new File(backups(c), name));
 }

 static String hash(String s) throws Exception { return b64(MessageDigest.getInstance("SHA-256").digest(s.getBytes(StandardCharsets.UTF_8))); }
}
