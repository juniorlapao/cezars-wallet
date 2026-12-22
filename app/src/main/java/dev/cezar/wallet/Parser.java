package dev.cezar.wallet;
import java.util.regex.*;
import java.time.*;
import java.math.*;
import java.util.Locale;
final class Parser {
 static final String NAB="au.com.nab.mobile", CBA="com.commbank.netbank", GOOGLE="com.google.android.apps.walletnfcrel";
 static final String MONEY="([0-9][0-9,]*\\.[0-9]{2})";
 static final Pattern WALLET=Pattern.compile("^\\$"+MONEY+"\\s+with\\s+(.+?)\\s*[•·*]+\\s*([0-9]{4})\\s*$",Pattern.CASE_INSENSITIVE);
 static final Pattern BANK=Pattern.compile("A payment was made of\\s*\\$"+MONEY+"\\s+From:\\s*(.+?)\\s+ending\\s+([0-9]{4})\\s+Description:\\s*(.+)$",Pattern.CASE_INSENSITIVE);
 static final Pattern COMMBANK=Pattern.compile("^\\$"+MONEY+"\\s+spent at\\s+(.+?)(?:\\.\\s+So far this month.*?|$)",Pattern.CASE_INSENSITIVE);
 static final Pattern CATEGORY=Pattern.compile("you've spent\\s+\\$"+MONEY+"\\s+on\\s+(.+?)\\.?$",Pattern.CASE_INSENSITIVE);
 static String clean(String s){return s==null?"":s.replaceAll("\\s+"," ").trim();}
 static int cents(String s){return new BigDecimal(s.replace(",","")).movePointRight(2).intValueExact();}
 static boolean allowed(String p){return NAB.equals(p)||CBA.equals(p)||GOOGLE.equals(p);}
 static final class Event {
  String source,bank,card,merchant,category; int cents;
  Event(String s,String b,String c,String m,String a,int n){source=s;bank=b;card=c;merchant=m;category=a;cents=n;}
 }
 static Event parse(String pkg,String title,String body){
  title=clean(title);body=clean(body);
  try{
   if(GOOGLE.equals(pkg)){Matcher m=WALLET.matcher(body);if(m.matches()&&!title.isEmpty()){String label=m.group(2);String lower=label.toLowerCase(Locale.ROOT);String bank=lower.contains("nab")?"NAB":lower.contains("commbank")||lower.contains("commonwealth")?"CommBank":label;return new Event("Google Wallet",bank,m.group(3),title,"",cents(m.group(1)));}}
   if(NAB.equals(pkg)&&title.equalsIgnoreCase("Payment Successful")){Matcher m=BANK.matcher(body);if(m.find())return new Event("NAB","NAB",m.group(3),clean(m.group(4)),"",cents(m.group(1)));}
   if(CBA.equals(pkg)){Matcher m=COMMBANK.matcher(body);if(m.find()){Matcher c=CATEGORY.matcher(body);String category=c.find()?c.group(2).replaceAll("\\.$",""):"";return new Event("CommBank","CommBank","",clean(m.group(2)),category,cents(m.group(1)));}}
  }catch(Exception ignored){}
  return null;
 }
}
