package dev.cezar.wallet;

import java.util.*;
import java.util.regex.*;

/**
 * Pure Java (no Android classes) so it can be unit tested on any computer.
 * The category patterns, the transfer rule and merchantKey() must match app/src/main/assets/www/core.js.
 * tests/sync.test.js fails the build if they drift apart.
 */
final class BudgetMath {
 static final String[] CATEGORIES={"Groceries","Dining & takeaway","Transport","Fuel","Shopping","Bills & utilities","Housing","Health","Kids & family","Entertainment","Subscriptions","Travel","Insurance","Education","Gifts & donations","Other","CHECK"};
 static final String[] PATTERNS={
  "woolworths|coles\\b|aldi\\b|iga\\b|costco|harris farm|foodworks",
  "uber\\s?eats|doordash|menulog|mcdonald|kfc\\b|hungry jack|restaurant|cafe|pizza|sushi|takeaway|domino|subway\\b|guzman|oporto|nando|boost juice|gelato|bakery|coffee",
  "uber\\b|translink|toll|linkt|parking|train|taxi|opal|go card|didi\\b|\\bola\\b",
  "ampol|caltex|7-eleven|shell service|shell coles express|bp\\b|united petroleum|puma energy|liberty oil",
  "amazon|kmart|target\\b|big w|bunnings|ebay|temu|jb hi-fi|officeworks|ikea|myer\\b|david jones|the iconic|cotton on|uniqlo|anaconda|rebel sport",
  "telstra|optus|vodafone|energex|origin energy|agl\\b|water rates|internet|tpg\\b|aussie broadband|belong|amaysim|red energy|alinta",
  "rent\\b|mortgage|real estate|strata|council rates|home loan|body corporate",
  "chemist|pharmacy|medical|dental|hospital|doctor|physio|optometrist|pathology|priceline|terry white|medicare",
  "childcare|child care|kindergarten|daycare|kindy|baby bunting|toys r us|school|uniform",
  "cinema|event cinemas|playstation|steam games|ticketek|ticketmaster|hoyts|bowling|timezone",
  "netflix|spotify|disney\\+|youtube premium|openai|chatgpt|apple\\.com/bill|microsoft 365|google one|icloud|amazon prime|stan\\.com|binge|paramount|audible|anthropic",
  "qantas|jetstar|virgin australia|airbnb|hotel|booking\\.com|expedia|flight centre|motel|resort",
  "insurance|allianz|racq\\b|bupa\\b|nib\\b|medibank|aami|suncorp|youi|budget direct",
  "tafe|university|tuition|udemy|coursera|textbook|college",
  "red cross|unicef|donation|charity|gofundme|salvation army|oxfam|world vision",
  "(?!)"
 };
 static final Pattern[] PATTERN_RE=new Pattern[PATTERNS.length];
 static final Pattern TRANSFER=Pattern.compile("credit card repayment|payment received|payment[ -]+thank|card payment|internal transfer|transfer to (own|savings)|transfer from (own|savings)|credit card payment|bpay.*credit card");
 static final Set<String> NOISE=new HashSet<>(Arrays.asList("sq","sp","pty","ltd","au","aus","aud","qld","nsw","vic","wa","sa","tas","act","nt","visa","debit","card","purchase","eftpos","pos","payment","the","australia","mastercard","paypal","apple","pay","google"));
 static final Map<String,String> BANK_CATEGORIES=new HashMap<>();
 static{BANK_CATEGORIES.put("Eating Out","Dining & takeaway");BANK_CATEGORIES.put("Transport","Transport");BANK_CATEGORIES.put("Groceries","Groceries");BANK_CATEGORIES.put("Shopping","Shopping");BANK_CATEGORIES.put("Entertainment","Entertainment");BANK_CATEGORIES.put("Bills & Utilities","Bills & utilities");BANK_CATEGORIES.put("Health","Health");BANK_CATEGORIES.put("Travel","Travel");BANK_CATEGORIES.put("Education","Education");BANK_CATEGORIES.put("Insurance","Insurance");BANK_CATEGORIES.put("Home","Housing"); for(int i=0;i<PATTERNS.length;i++)PATTERN_RE[i]=Pattern.compile(PATTERNS[i]);}
 static final long WINDOW_MS=5*60*1000L;

 static class Record {
  String id="",merchant="",bank="",card="",date="",category="",source="";long timestamp=0,amount=0;
  Record(String id,String merchant,String bank,String card,String date,String category,String source,long timestamp,long amount){this.id=id;this.merchant=merchant;this.bank=bank;this.card=card;this.date=date;this.category=category;this.source=source;this.timestamp=timestamp;this.amount=amount;}
 }
 static class Budget{String id,category,scope;long limit,baseline;int warning;Budget(String id,String c,String scope,long limit,int w,long baseline){this.id=id;category=c;this.scope=scope;this.limit=limit;warning=w;this.baseline=baseline;}}
 static class Alert{String id,category,scope;long spent,limit;int level;Alert(String i,String c,String s,long x,long l,int v){id=i;category=c;scope=s;spent=x;limit=l;level=v;}}

 static String normalize(String s){return s==null?"":s.trim().toLowerCase(Locale.ROOT).replaceAll("\\s+"," ");}
 static List<String> tokens(String s){
  List<String> out=new ArrayList<>();String v=s==null?"":s.toLowerCase(Locale.ROOT).replaceAll("[^a-z0-9]+"," ").trim();
  if(v.isEmpty())return out;
  for(String t:v.split(" "))if(t.length()>=2&&!t.matches(".*\\d.*")&&!NOISE.contains(t))out.add(t);
  return out;
 }
 /** Same as W.merchantKey in core.js. */
 static String merchantKey(String s){List<String> t=tokens(s);return String.join(" ",t.subList(0,Math.min(2,t.size())));}
 static boolean merchantsMatch(String a,String b){
  List<String> A=new ArrayList<>(),B=new ArrayList<>();
  for(String t:tokens(a))if(t.length()>=3)A.add(t);for(String t:tokens(b))if(t.length()>=3)B.add(t);
  if(A.isEmpty()||B.isEmpty())return false;
  if(A.get(0).equals(B.get(0))&&A.get(0).length()>=4)return true;
  return B.containsAll(A)||A.containsAll(B);
 }
 /** Same as W.bankKey in core.js, in the "bank:..." form used by budget scopes. */
 static String bank(String s){String v=normalize(s);if(Pattern.compile("\\bnab\\b|national australia").matcher(v).find())return "bank:nab";if(Pattern.compile("commbank|commonwealth|\\bcba\\b|netbank").matcher(v).find())return "bank:cba";return "bank:other";}
 static boolean banksCompatible(String a,String b){String x=bank(a),y=bank(b);return x.equals(y)||x.equals("bank:other")||y.equals("bank:other");}
 static boolean cardMatches(String a,String b){return a.isEmpty()||b.isEmpty()||a.equals(b);}
 /** Same purchase seen twice: same amount, compatible account and card, close in time, and either another source or the same shop. */
 static boolean duplicate(Record a,Record b){
  if(a.amount!=b.amount||!banksCompatible(a.bank,b.bank)||!cardMatches(a.card,b.card))return false;
  if(b.timestamp==0||a.timestamp==0)return a.date.equals(b.date)&&merchantsMatch(a.merchant,b.merchant);
  if(Math.abs(a.timestamp-b.timestamp)>WINDOW_MS)return false;
  return !a.source.equals(b.source)||merchantsMatch(a.merchant,b.merchant);
 }
 /** Returns "" when the payment is a transfer, otherwise a category. Order: learned rule, transfer, pattern, bank category, CHECK. */
 static String classify(Record e,Map<String,String[]> rules){
  String[] r=rules.get(merchantKey(e.merchant));
  if(r!=null){if(!"Expense".equals(r[0]))return "";return r[1];}
  String d=normalize(e.merchant);
  if(TRANSFER.matcher(d).find())return "";
  for(int i=0;i<PATTERN_RE.length;i++)if(PATTERN_RE[i].matcher(d).find())return CATEGORIES[i];
  if(BANK_CATEGORIES.containsKey(e.category))return BANK_CATEGORIES.get(e.category);
  return "CHECK";
 }
 static List<Alert> calculate(String month,String snapshotMonth,List<Budget> budgets,List<Record> known,Set<String> seen,List<Record> events,Map<String,String[]> rules,Set<String> notified){
  List<Record> fresh=new ArrayList<>();List<Record> sorted=new ArrayList<>(events);sorted.sort(Comparator.comparingLong(e->e.timestamp));
  for(Record e:sorted){
   if(!e.date.startsWith(month)||seen.contains(e.id)||e.amount<=0)continue;
   boolean matched=false;
   for(Record k:known)if(duplicate(e,k)){matched=true;break;}
   if(!matched)for(Record k:fresh)if(duplicate(e,k)){matched=true;break;}
   if(matched)continue;
   String cat=classify(e,rules);if(cat.isEmpty())continue;
   fresh.add(new Record(e.id,e.merchant,e.bank,e.card,e.date,cat,e.source,e.timestamp,e.amount));
  }
  List<Alert> out=new ArrayList<>();
  for(Budget b:budgets){
   if(b.limit<=0||b.warning<1||b.warning>99)continue;
   long spent=month.equals(snapshotMonth)?b.baseline:0;
   for(Record e:fresh)if(b.category.equals(e.category)&&("all".equals(b.scope)||b.scope.equals(bank(e.bank))))spent+=e.amount;
   for(int level:new int[]{b.warning,100}){
    long threshold=(b.limit*level+99)/100;String id=b.id+":"+month+":"+b.limit+":"+b.warning+":"+level;
    if(spent>=threshold&&!notified.contains(id))out.add(new Alert(id,b.category,b.scope,spent,b.limit,level));
   }
  }
  return out;
 }
}
