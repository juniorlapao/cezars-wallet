package dev.cezar.wallet;
import java.util.*;
public class BudgetMathTest {
 static void ok(boolean x,String m){if(!x)throw new AssertionError(m);}
 static BudgetMath.Record e(String id,String merchant,String bank,String source,long amount,long ts){return new BudgetMath.Record(id,merchant,bank,"1234","2026-12-19","",source,ts,amount);}
 static List<BudgetMath.Alert> run(BudgetMath.Budget b,List<BudgetMath.Record> known,List<BudgetMath.Record> ev,Map<String,String[]> rules,Set<String> notified){
  return BudgetMath.calculate("2026-12","2026-12",Arrays.asList(b),known,new HashSet<>(),ev,rules,notified);
 }
 public static void main(String[] args){
  BudgetMath.Budget b=new BudgetMath.Budget("dining","Dining & takeaway","all",25000,80,15000);
  // Wallet + NAB for the same cafe purchase count once (different source, same amount, within 5 minutes).
  List<BudgetMath.Record> ev=new ArrayList<>(Arrays.asList(e("a","Example Cafe","NAB","Google Wallet",5000,1000000),e("b","Example Cafe Sydney","NAB","NAB",5000,1001000)));
  List<BudgetMath.Alert> r=run(b,new ArrayList<>(),ev,new HashMap<>(),new HashSet<>());
  ok(r.size()==1&&r.get(0).level==80&&r.get(0).spent==20000,"80% and cross-source duplicate");
  // Even when the two notifications use unrelated shop names.
  ev=new ArrayList<>(Arrays.asList(e("a","Example Cafe","NAB","Google Wallet",5000,1000000),e("b","VISA purchase 123","NAB","NAB",5000,1002000)));
  r=run(b,new ArrayList<>(),ev,new HashMap<>(),new HashSet<>());
  ok(r.size()==1&&r.get(0).spent==20000,"different names, same source pair still one payment");
  // Same amount, different banks, at the same time: two payments.
  Set<String> notified=new HashSet<>();notified.add(r.get(0).id);
  ev=new ArrayList<>(Arrays.asList(e("a","Example Cafe","NAB","Google Wallet",5000,1000000),e("c","Example Cafe","CommBank","CommBank",5000,1001000),e("d","Example Cafe","CommBank","CommBank",5000,2000000)));
  r=run(b,new ArrayList<>(),ev,new HashMap<>(),notified);
  ok(r.size()==1&&r.get(0).level==100&&r.get(0).spent==30000,"limit, separate bank, later repeat: got "+(r.isEmpty()?"none":r.get(0).spent));
  // Already in the app (known) and already seen are not counted twice.
  List<BudgetMath.Record> known=new ArrayList<>(Arrays.asList(e("k","Example Cafe","NAB","Google Wallet",5000,1000000)));
  ev=new ArrayList<>(Arrays.asList(e("a","Example Cafe","NAB","NAB",5000,1001000)));
  r=run(b,known,ev,new HashMap<>(),new HashSet<>());
  ok(r.isEmpty(),"event matching a known payment adds nothing");
  // Learned rules move a shop to another category, and transfers are skipped.
  Map<String,String[]> rules=new HashMap<>();rules.put("example cafe",new String[]{"Expense","Groceries"});
  ok(BudgetMath.classify(e("z","Example Cafe","NAB","NAB",1,1),rules).equals("Groceries"),"learned rule");
  ok(BudgetMath.classify(e("z","Credit Card Repayment Thank You","NAB","NAB",1,1),new HashMap<>()).isEmpty(),"transfer");
  ok(BudgetMath.classify(e("z","Netflix.com","NAB","NAB",1,1),new HashMap<>()).equals("Subscriptions"),"pattern");
  ok(BudgetMath.classify(e("z","Zzz Unknown","NAB","NAB",1,1),new HashMap<>()).equals("CHECK"),"unknown");
  // merchantKey vectors, identical to tests/logic.test.js.
  ok(BudgetMath.merchantKey("Netflix.com").equals("netflix com"),"key netflix");
  ok(BudgetMath.merchantKey("SQ *The Bread Cafe 1234").equals("bread cafe"),"key noise");
  ok(BudgetMath.merchantKey("VISA PURCHASE 12345 Woolworths Metro QLD").equals("woolworths metro"),"key visa");
  System.out.println("PASS: budget math, duplicates across sources, rules, merchant keys.");
 }
}
