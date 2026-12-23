package dev.cezar.wallet;

import java.util.*;
import java.util.regex.*;

/**
 * Pure Java (no Android classes) so it can be unit tested on any computer.
 * The category patterns, the transfer rule and merchantKey() must match app/src/main/assets/www/core.js.
 * tests/sync.test.js fails the build if they drift apart.
 */
final class BudgetMath {
 static final String[] CATEGORIES={"Groceries","Dining & takeaway","Transport","Fuel","Shopping","Bills & utilities","Housing","Health","Kids & family","Entertainment","Subscriptions","Travel","Insurance","Education","Gifts & donations","Other","Home & garden","Personal care","Pets","Fees & interest","Debt & tax","CHECK"};
 static final String[] RULE_CATS={"Other","Fees & interest","Debt & tax","Housing","Insurance","Bills & utilities","Subscriptions","Entertainment","Fuel","Transport","Pets","Personal care","Health","Kids & family","Education","Gifts & donations","Travel","Home & garden","Dining & takeaway","Groceries","Shopping","Other"};
 static final String[] RULE_PATS={
  "atm withdrawal|cash withdrawal",
  "international (transaction|purchase) fee|intnl tran|interest (charged|on purchase)|annual fee|late fee|insuf(ficient)? funds|account fee|monthly (account )?fee|overseas transaction|rfnd o.seas",
  "afterpay|zip ?(pay|money|co)\\b|humm\\b|latitude fin|openpay|klarna|laybuy|australian taxation|\\bato\\b|easy tax|tax (return|agent|accountant)",
  "mortgage|home loan|suncorp (account|home|mortgage)|council.{0,12}rates|\\(rates\\)|deft payments|body corporate|strata|real estate|\\brent\\b|key fob",
  "health insurance|insurance|allianz|racq|bupa\\b|nib\\b|medibank|aami|youi|budget direct|protectme|qbe\\b|gio\\b|ahm\\b",
  "gocardless|telstra|optus|vodafone|aldi mobile|more telecom|more au\\b|telecommunications payment|boost mobile|lebara|amaysim|belong|tpg\\b|iinet|aussie broadband|\\bnbn\\b|energy australia|origin energy|\\bagl\\b|energex|red energy|alinta|(city council|council).{0,12}water|gccc - water|\\(water\\)|waste (&|and) recycling|electricity|gas bill|unitywater|seqwater",
  "netflix|spotify|disney|youtube|openai|chatgpt|claude\\.ai|anthropic|google (australia|one|play|storage|workspace)|google\\*|apple\\.com/bill|itunes|icloud|microsoft (365|365)|stan\\.com|\\bbinge\\b|paramount|audible|kindle|amazon prime|amznprime|bitwarden|surfshark|nord ?vpn|nolagvpn|vpn|exitlag|geforce now|card bot|dropbox|adobe|canva|github|1password|patreon|twitch|crunchyroll|xbox game pass|playstation (plus|network)|ps plus|nintendo online",
  "thrill company|folias entertainme|event cinemas|cinema|hoyts|village cinemas|bowling|timezone|ticketek|ticketmaster|megatix|eventbrite|dreamworld|sea world|movie world|wet.?n.?wild|chipmunks|playland|snooker|trampoline|bungy|bounce (inc|gold)|arcade|game over|good games|playstation|steam\\b|battle\\.net|us-pgpmnt|gamers outlet|forgeiq|ea games|epic games|zone bowling|tatts|lotto|oz lotto|keno|tab\\.com|sportsbet|home of the arts|hota|miami marketta|artvo|convention|entertainment|brewing|brewery|\\bpub\\b|tavern|hotel cbd|play bar|nightclub|golf|mini ?golf|laser|escape room|aquarium|zoo\\b|museum|concert|festival|festa junina",
  "ampol|caltex|7-eleven|7 eleven|shell\\b|\\bbp\\b|\\bbp express|united (petroleum|fuel)|puma energy|liberty oil|metro petroleum|petrol|fuel|combustiveis|posto ",
  "uber(?! ?\\*?eats)|\\buber\\b(?! eats)|uberrides|translink|go card|transport ?for ?nsw|transport nsw|tfnsw|opal|linkt|toll|parking|taxi|taxipay|didi\\b|\\bola\\b|13cabs|department of transport|transportmainrds|main roads|\\brego\\b|registration|car wash|tyres?\\b|mechanic|\\bmotors\\b|mycar|supercheap|repco|autobarn|auto group|vonbibra|subi motors|guarucoop",
  "petbarn|pet (stop|circle|city)|petstock|vet(call)?\\b|veterinar|dog wash|animal|\\bpets?\\b",
  "barber|hair|salon|massage|beauty|beaut\\b|nails?\\b|wax|lush\\b|just cuts|haircut|cuts\\b|spa\\b|skincare|sephora|mecca|bellabox",
  "chemist|pharmacy|pharm\\b|farmacia|drogasil|drogaria|amcal|chempro|priceline|terry white|soul pattinson|medical|\\bdr\\b|doctor|dental|dentist|denticare|physio|chiro|optometr|specsavers|pathology|radiolog|anaesthet|clinic|hospital|medicare|sliqpay|simple online doctor|consultnow|health|gym\\b|fitness|climbing|aquatic|swim|anytime|jetts|plus fitness|emf\\b|crossfit|yoga|pilates|little big sport|surf life|sports? performance|spc action",
  "school dresses|kids clothes|sunkids|debitsuccess|child ?care|kindergarten|kindy|daycare|baby bunting|toys? ?r us|toymate|toyworld|mr toys|corte kids|kids",
  "flexischools|department of education|varsity college|school|tafe|universit|tuition|udemy|coursera|textbook|college|testing exam|vue\\*|scholastic|haikai papelaria|papelaria",
  "red cross|unicef|donation|charity|gofundme|salvation army|oxfam|world vision|beneficent|australia the gift|gift shop|giftbox|flowers|florist",
  "abyanvidia|loyola internacional|inspiration nature|qantas|jetstar|virgin australia|rex airlines|latam|airline|avolta|hmshost|duty free|airbnb|booking\\.com|expedia|flight centre|hotel|motel|resort|hilton|marriott|rydges|meriton|holiday park|discovery parks|g.day|carnival|cruise|\\bqt gold coast|the star (entertainment|gold)|cruise to|accommodation|hostel|\\bgite\\b|tours?\\b|hertz|avis\\b|budget car|europcar|camper",
  "office chair|floor missing|bunnings|ikea|tk maxx|spotlight|freedom furniture|nick scali|fantastic furniture|adairs|bed bath|b\\.?c\\.?c\\.?\\b|reece|plumb|electrical|flooring|floor\\b|tile|paint|nursery|garden|furniture|mydeal|bravesons|jaycar|lighting|pool|air ?con|daito|\\bac installation|clean(ing)? services|cleaning",
  "blackboard|pronto il forno|tabuleiro sabor|petits choux|lodetti|pirulito|crocante express|estacao mix|granato e kooij|mirante do lago|azougue|fuente chilena|\\botto \\(|uber ?\\*?eats|ubereats|doordash|menulog|mcdonald|kfc\\b|hungry jack|restaurant|restaurante|churrasc|caf.|coffee|espresso|pizza|pizzaria|sushi|takeaway|domino|subway\\b|guzman|oporto|nando|boost juice|gelato|sorvet|gelad|acai|oakberry|bakery|boulangerie|croissant|panific|padaria|patisserie|bar &|kebab|noodle|ramen|thai\\b|taco|burger|grill|bbq|diner|bistro|eatery|kitchen|deli\\b|pho\\b|wok|donut|bagel|salgad|lanche|lanchonete|snack|fogao|comida|bistr|tavola|gnocchi|teppanyaki|flavours on charcoal|hero sushi|haigh|salumerie|braza|leible|nook espresso|quickfix|costa taco|little spoon|cocoflufferia|baked by|sticks hand|mana delivery|oasis fresh|focus food|1919 master|dumpling|pasta|steak|seafood|chicken|juice|smoothie|milkshake|ice ?cream|chocolate|candy|sweets",
  "woolworths|coles\\b|aldi\\b|\\biga\\b|costco|harris farm|foodworks|gc fresh|supermarket|asian grocer|fruit|butcher|liquor|bottle ?shop|dan murphy|bws\\b|cellarbrations|first choice|1st choice|l/land|liquorland|bragirls groceries|emporio|mercado",
  "australia post|auspost|cea spe|vem da bahia|planeta bahia|malila|xui services|kylie maree|reef\\b|nas partnership|via maria candeias|paygo|amazon|kmart|target\\b|big w|ebay|temu|aliexpress|jb hi-?fi|officeworks|myer\\b|david jones|the iconic|cotton on|uniqlo|anaconda|rebel\\b|rebel sport|nike|best (&|and) less|shoe|samsung|umart|mwave|pc case gear|choice discount|silly solly|pop mart|qbd|newsxpress|wh ?smith|billabong|bonds\\b|h&m|lovisa|superdry|surf\\b|dell\\b|lg electronics|apple store|harvey norman|the good guys|lorna jane|glue store|jd sports|sportsgirl|supr\u00e9|supre\\b|costume|party|reject shop|daiso|mp \\*|mercadopago|paypal|square|sq \\*|lojas|loja\\b|store\\b|shopping|comercio|variety",
  "^transfer to "
 };
 static final Pattern[] RULE_RE=new Pattern[RULE_PATS.length];
 static final Pattern TRANSFER=Pattern.compile("credit card repayment|payment received|payment[ -]+thank|card payment|internal transfer|transfer to (own|savings)|transfer from (own|savings)|credit card payment|bpay.*credit card|(fast )?transfer (to|from) xx\\d{4}\\b(?<!xx7361)|transfer to cezar nab|national australia bank \\(credit cards\\)|internet payment|linked acc trns|direct debit payment|nab credit|ret d\\/debit insuf|transfer (to|from) xx\\d{4} .{0,24}credit card|transfer to xx7361");
 static final Set<String> NOISE=new HashSet<>(Arrays.asList("sq","sp","pty","ltd","au","aus","aud","qld","nsw","vic","wa","sa","tas","act","nt","visa","debit","card","purchase","eftpos","pos","payment","the","australia","mastercard","paypal","apple","pay","google"));
 static final Map<String,String> BANK_CATEGORIES=new HashMap<>();
 static{BANK_CATEGORIES.put("Eating Out","Dining & takeaway");BANK_CATEGORIES.put("Transport","Transport");BANK_CATEGORIES.put("Groceries","Groceries");BANK_CATEGORIES.put("Shopping","Shopping");BANK_CATEGORIES.put("Entertainment","Entertainment");BANK_CATEGORIES.put("Bills & Utilities","Bills & utilities");BANK_CATEGORIES.put("Health","Health");BANK_CATEGORIES.put("Travel","Travel");BANK_CATEGORIES.put("Education","Education");BANK_CATEGORIES.put("Insurance","Insurance");BANK_CATEGORIES.put("Home","Housing");BANK_CATEGORIES.put("Attractions & events","Entertainment");BANK_CATEGORIES.put("Restaurants & takeaway","Dining & takeaway");BANK_CATEGORIES.put("Cafe & coffee","Dining & takeaway");BANK_CATEGORIES.put("Fuel","Fuel");BANK_CATEGORIES.put("Parking & tolls","Transport");BANK_CATEGORIES.put("Public transport","Transport");BANK_CATEGORIES.put("Taxis & ride shares","Transport");BANK_CATEGORIES.put("Vehicle expenses","Transport");BANK_CATEGORIES.put("Home improvements","Home & garden");BANK_CATEGORIES.put("Homeware","Home & garden");BANK_CATEGORIES.put("Other shopping","Shopping");BANK_CATEGORIES.put("Clothing & accessories","Shopping");BANK_CATEGORIES.put("Electronics & technology","Shopping");BANK_CATEGORIES.put("Travel expenses","Travel");BANK_CATEGORIES.put("Flights","Travel");BANK_CATEGORIES.put("Accommodation","Travel");BANK_CATEGORIES.put("Medical","Health");BANK_CATEGORIES.put("Gym & fitness","Health");BANK_CATEGORIES.put("Personal care","Personal care");BANK_CATEGORIES.put("Alcohol","Groceries");BANK_CATEGORIES.put("Pets","Pets");BANK_CATEGORIES.put("Hobbies","Entertainment");BANK_CATEGORIES.put("Media","Shopping");BANK_CATEGORIES.put("Fees","Fees & interest");BANK_CATEGORIES.put("Gifts","Gifts & donations");BANK_CATEGORIES.put("Utilities","Bills & utilities");BANK_CATEGORIES.put("Uncategorised","Travel");BANK_CATEGORIES.put("Services","Shopping");BANK_CATEGORIES.put("Government","Housing");BANK_CATEGORIES.put("Rates & body corporate","Housing");BANK_CATEGORIES.put("Mortgage & rent","Housing");BANK_CATEGORIES.put("Phone & internet","Bills & utilities");BANK_CATEGORIES.put("Subscriptions","Subscriptions"); for(int i=0;i<RULE_PATS.length;i++)RULE_RE[i]=Pattern.compile(RULE_PATS[i]);}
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
  for(int i=0;i<RULE_RE.length;i++)if(RULE_RE[i].matcher(d).find())return RULE_CATS[i];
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
