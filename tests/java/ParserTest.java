package dev.cezar.wallet;
public class ParserTest {
 static void check(boolean x,String m){if(!x)throw new AssertionError(m);}
 public static void main(String[] args){
  Parser.Event g=Parser.parse(Parser.GOOGLE,"Example Airport Cafe","$23.90 with NAB Credit Card ••1234");
  check(g!=null&&g.cents==2390&&g.card.equals("1234")&&g.bank.equals("NAB"),"Wallet payment");
  Parser.Event n=Parser.parse(Parser.NAB,"Payment Successful","A payment was made of $13.90\nFrom: VISA card ending 1234\nDescription: Example Airport Cafe Sydney");
  check(n!=null&&n.cents==1390&&n.card.equals("1234"),"NAB payment");
  Parser.Event c=Parser.parse(Parser.CBA,"CommBank","$46.16 spent at Uber. So far this month you've spent $143.83 on Transport.");
  check(c!=null&&c.cents==4616&&c.merchant.equals("Uber")&&c.category.equals("Transport"),"CommBank purchase not monthly total");
  check(Parser.parse(Parser.GOOGLE,"Estimated arrival 10:16 am","SYD to OOL boarding pass")==null,"Ignore boarding passes");
  check(Parser.parse(Parser.NAB,"Security code","Your verification code is 123456")==null,"Ignore security codes");
  check(Parser.parse("unrelated","Payment Successful","A payment was made of $23.90")==null,"Ignore unrelated sources");
  System.out.println("PASS: three source parsers, monthly total exclusion, boarding passes, verification codes and unrelated notifications.");
 }
}
