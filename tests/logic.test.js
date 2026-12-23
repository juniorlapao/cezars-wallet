'use strict';
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('fs');
const path = require('path');
const www = path.join(__dirname, '..', 'app', 'src', 'main', 'assets', 'www');
require(path.join(www, 'core.js')); require(path.join(www, 'parse.js')); require(path.join(www, 'analytics.js'));
const W = globalThis.W;
const TODAY = '2026-12-19';
W.clock = () => new Date(2026, 11, 19, 12, 0, 0);

/* a few helpers to build phone events like the Android app sends them */
let n = 0;
const ev = (source, bank, merchant, cents, ts, extra) => Object.assign({ id: 'e' + (++n), source, bank, card: '1234', merchant, category: '', cents, timestamp: ts, date: W.ymd(new Date(ts)) }, extra || {});
const T0 = new Date(2026, 11, 18, 13, 12, 0).getTime();

test('dates: Australian order, ISO, words, Excel numbers', () => {
  assert.equal(W.parseDate('05/03/2026'), '2026-03-05');
  assert.equal(W.parseDate('25/12/26'), '2026-12-25');
  assert.equal(W.parseDate('12/25/2026'), '2026-12-25');
  assert.equal(W.parseDate('2026-12-19'), '2026-12-19');
  assert.equal(W.parseDate('3 Mar 2026'), '2026-03-03');
  assert.equal(W.parseDate('March 3, 2026'), '2026-03-03');
  assert.equal(W.parseDate(46000), '2025-12-09');
  assert.equal(W.parseDate('31/02/2026'), null);
  assert.equal(W.parseDate('hello'), null);
});
test('money: signs, brackets, CR/DR and thousands', () => {
  assert.equal(W.parseMoney('$1,234.50'), 123450);
  assert.equal(W.parseMoney('-12.30'), -1230);
  assert.equal(W.parseMoney('(45.00)'), -4500);
  assert.equal(W.parseMoney('45.00 DR'), -4500);
  assert.equal(W.parseMoney('45.00 CR'), 4500);
  assert.equal(W.parseMoney('12,50'), 1250);
  assert.equal(W.parseMoney(19.99), 1999);
  assert.equal(W.parseMoney('abc'), null);
  assert.equal(W.fmt(123450), '$1,234.50');
});
test('categories: patterns, transfers, learned rules win', () => {
  assert.equal(W.classify('WOOLWORTHS 3412 BRISBANE').category, 'Groceries');
  assert.equal(W.classify('Uber Eats Sydney').category, 'Dining & takeaway');
  assert.equal(W.classify('UBER *TRIP').category, 'Transport');
  assert.equal(W.classify('Netflix.com').category, 'Subscriptions');
  assert.equal(W.classify('Random Shop', 'Eating Out').category, 'Dining & takeaway');
  assert.equal(W.classify('Random Shop').category, W.REVIEW);
  assert.equal(W.classify('Credit card repayment thank you').type, 'transfer');
  assert.equal(W.classify('Woolworths', '', { woolworths: { category: 'Gifts & donations', type: 'expense' } }).category, 'Gifts & donations');
});
test('merchant key is stable', () => {
  assert.equal(W.merchantKey('WOOLWORTHS 3412 BRISBANE QLD AU'), 'woolworths brisbane');
  assert.equal(W.merchantKey('SQ *MARKET STALL'), 'market stall');
  assert.equal(W.merchantKey('Uber Eats'), 'uber eats');
  assert.ok(W.merchantsMatch('Woolworths', 'WOOLWORTHS 3412 BRISBANE'));
  assert.ok(!W.merchantsMatch('Woolworths', 'Coles'));
});

test('phone events: same purchase from Wallet and bank app becomes ONE transaction', () => {
  const s = W.newState();
  const a = ev('Google Wallet', 'NAB', 'Example Airport Cafe', 2390, T0);
  const b = ev('NAB', 'NAB', 'Example Airport Cafe Sydney', 2390, T0 + 20000);
  const r = W.mergeEvents(s, [a, b]);
  assert.deepEqual([r.added, r.merged], [1, 1]);
  assert.equal(s.tx.length, 1);
  assert.deepEqual(s.tx[0].sources.sort(), ['Google Wallet', 'NAB']);
  assert.equal(s.tx[0].account, 'nab');
  assert.equal(s.tx[0].category, 'Dining & takeaway');
  assert.equal(s.tx[0].merchant, 'Example Airport Cafe Sydney');
});
test('phone events: the same event twice, and a later different purchase, are handled', () => {
  const s = W.newState();
  const a = ev('CommBank', 'CommBank', 'Uber', 4616, T0, { category: 'Transport', card: '' });
  W.mergeEvents(s, [a]); const again = W.mergeEvents(s, [a]);
  assert.equal(s.tx.length, 1); assert.equal(again.skipped, 1);
  const later = ev('CommBank', 'CommBank', 'Uber', 4616, T0 + 3600000, { card: '' });
  W.mergeEvents(s, [later]);
  assert.equal(s.tx.length, 2, 'an hour later is a new payment');
  assert.equal(s.tx[0].account, 'cba');
});
test('phone events: same amount at different banks is not merged', () => {
  const s = W.newState();
  W.mergeEvents(s, [ev('NAB', 'NAB', 'Cafe One', 1500, T0), ev('CommBank', 'CommBank', 'Cafe Two', 1500, T0 + 60000, { card: '' })]);
  assert.equal(s.tx.length, 2);
});
test('phone events: bad events are skipped, not crash', () => {
  const s = W.newState();
  const r = W.mergeEvents(s, [{ id: 'x', cents: 0, date: '2026-12-01' }, { id: 'y', cents: 100, date: 'nope' }, null]);
  assert.equal(r.skipped, 3); assert.equal(s.tx.length, 0);
});

test('learning: fixing one category teaches the rule and fixes similar ones', () => {
  const s = W.newState();
  W.mergeEvents(s, [ev('NAB', 'NAB', 'Market Stall', 1850, T0), ev('NAB', 'NAB', 'Market Stall', 900, T0 + 7200000)]);
  assert.equal(s.tx[0].category, W.REVIEW);
  assert.equal(W.similarCount(s, s.tx[0].id), 1);
  const fixed = W.learnCategory(s, s.tx[0].id, 'Groceries', true);
  assert.equal(fixed, 1); assert.equal(s.tx[1].category, 'Groceries');
  W.mergeEvents(s, [ev('NAB', 'NAB', 'Market Stall', 700, T0 + 20000000)]);
  assert.equal(s.tx[2].category, 'Groceries', 'new payments use the learned rule');
});

/* ---------- files ---------- */
test('CSV: quotes, commas inside fields, semicolons', () => {
  const r = W.parseCSV('Date,Description,Amount\n03/12/2026,"SMITH, JOHN ""JJ""",-12.50\r\n04/12/2026,Cafe,-3');
  assert.deepEqual(r[1], ['03/12/2026', 'SMITH, JOHN "JJ"', '-12.50']); assert.equal(r.length, 3);
  assert.equal(W.parseCSV('a;b;c\n1;2;3')[1][2], '3');
});
test('CommBank style file with no header row', () => {
  const table = W.parseCSV('19/12/2026,"-46.16","UBER *TRIP HELP.UBER.COM","+1204.50"\n18/12/2026,"+3400.00","Salary ACME PTY LTD","+1250.66"\n17/12/2026,"-86.40","WOOLWORTHS 3412 BRISBANE","-2149.34"');
  const r = W.rowsToTransactions(table);
  assert.ok(r.ok); assert.equal(r.sign, 'neg'); assert.equal(r.rows.length, 3);
  assert.deepEqual(r.rows.map(x => x.type), ['expense', 'income', 'expense']);
  assert.equal(r.rows[0].amount, 4616); assert.equal(r.rows[0].date, '2026-12-19');
});
test('NAB style file with header, merchant name and category columns', () => {
  const table = W.parseCSV('Date,Amount,Account Number,,Transaction Type,Transaction Details,Balance,Category,Merchant Name\n18 Dec 26,-13.90,123,,PURCHASE,VISA PURCHASE EXAMPLE CAFE,,Eating Out,Example Cafe\n17 Dec 26,500.00,123,,CREDIT,Payment received thank you,,,');
  const r = W.rowsToTransactions(table);
  assert.ok(r.ok); assert.equal(r.rows[0].merchant, 'Example Cafe'); assert.equal(r.rows[0].bankCategory, 'Eating Out');
  assert.equal(r.rows[1].type, 'transfer');
});
test('separate debit and credit columns, and sign override', () => {
  const t = [['Date', 'Description', 'Debit', 'Credit'], ['01/12/2026', 'Shop A', '10.00', ''], ['02/12/2026', 'Wages', '', '2,000.00']];
  const r = W.rowsToTransactions(t);
  assert.deepEqual(r.rows.map(x => [x.type, x.amount]), [['expense', 1000], ['income', 200000]]);
  const t2 = [['Date', 'Description', 'Amount'], ['01/12/2026', 'A', '10.00'], ['02/12/2026', 'B', '20.00']];
  assert.equal(W.rowsToTransactions(t2).rows[0].type, 'expense');
  assert.equal(W.rowsToTransactions(t2, { sign: 'neg' }).rows[0].type, 'refund');   // money back from a shop, not income
});
test('unreadable table gives a clear message', () => {
  const r = W.rowsToTransactions([['foo', 'bar'], ['x', 'y']]);
  assert.equal(r.ok, false); assert.ok(r.message);
});
test('PDF lines become rows (with and without a year)', () => {
  const lines = ['Date Transaction Description Debit Credit Balance', '03 Dec WOOLWORTHS 3412 BRISBANE 86.40 1,913.60', '05 Dec NETFLIX.COM 16.99 1,896.61', 'Some footer text 1234'];
  assert.equal(W.pdfNeedsYear(lines), true);
  const t = W.pdfTable(lines, '2026');
  assert.equal(t.length, 3); assert.equal(t[1][0], '2026-12-03'); assert.equal(t[1][2], '86.40');
  const r = W.rowsToTransactions(t);
  assert.ok(r.ok); assert.equal(r.rows.length, 2); assert.equal(r.rows[0].amount, 8640);
});
test('PDF credit rows marked CR are money in', () => {
  const t = W.pdfTable(['05/12/2026 PAYMENT THANK YOU 500.00 CR', '06/12/2026 SHOP 20.00'], '');
  const r = W.rowsToTransactions(t);
  assert.equal(r.rows[0].type, 'transfer'); assert.equal(r.rows[1].type, 'expense');
});
test('Excel file is read without any library', async () => {
  const buf = fs.readFileSync(path.join(__dirname, 'fixture-statement.xlsx'));
  const table = await W.readXLSX(buf);
  const r = W.rowsToTransactions(table);
  assert.ok(r.ok, JSON.stringify(r.map)); assert.equal(r.rows.length, 3);
  assert.equal(r.rows[0].merchant, 'WOOLWORTHS 3412 BRISBANE QLD AU'); assert.equal(r.rows[0].amount, 8640);
  assert.equal(r.rows[0].date, '2026-12-03'); assert.equal(r.rows[1].type, 'income'); assert.equal(r.rows[1].merchant, 'Salary ACME & Sons Pty Ltd');
});
test('JSON: old ChatGPT statement file, plain list, backup', () => {
  const old = { format: 'cezar-wallet-statement-import-v1', transactions: [{ date: '2026-12-01', description: 'Cafe', cents: -1200, type: 'Expense', bank: 'NAB', category: 'Dining & takeaway' }, { date: '2026-12-02', description: 'Pay', cents: 5000, type: 'Income', bank: 'CommBank', category: 'CHECK' }] };
  const r = W.parseJsonImport(JSON.stringify(old));
  assert.equal(r.kind, 'groups'); assert.deepEqual(r.groups.map(g => g.account).sort(), ['cba', 'nab']);
  assert.equal(r.groups.find(g => g.account === 'nab').rows[0].category, 'Dining & takeaway');
  const list = W.parseJsonImport('[{"date":"2026-12-01","description":"A","amount":-5},{"date":"2026-12-02","description":"B","amount":-6}]');
  assert.equal(list.kind, 'table'); assert.equal(W.rowsToTransactions(list.table).rows.length, 2);
  assert.equal(W.parseJsonImport(JSON.stringify({ format: W.BACKUP_FORMAT, state: {} })).kind, 'backup');
  assert.throws(() => W.parseJsonImport('{"hello":1}'));
});
test('backups can be locked with a password', async () => {
  const env = JSON.parse(await W.encryptBackup('{"a":1}', 'secret one'));
  assert.deepEqual(await W.decryptBackup(env, 'secret one'), { a: 1 });
  await assert.rejects(() => W.decryptBackup(env, 'wrong'));
});

/* ---------- importing without double counting ---------- */
test('statement import joins phone payments and is safe to run twice', () => {
  const s = W.newState();
  W.mergeEvents(s, [ev('Google Wallet', 'NAB', 'Woolworths', 8640, new Date(2026, 11, 17, 18, 0).getTime())]);
  const rows = W.rowsToTransactions([['Date', 'Description', 'Debit', 'Credit'], ['18/12/2026', 'WOOLWORTHS 3412 BRISBANE QLD AU', '86.40', ''], ['18/12/2026', 'NETFLIX.COM', '16.99', ''], ['18/12/2026', 'Salary', '', '3400.00']]).rows;
  let plan = W.planImport(s, rows, 'nab');
  assert.equal(plan.merge.length, 1); assert.equal(plan.add.length, 2);
  const res = W.applyImport(s, plan, 'nab', 'x.csv');
  assert.deepEqual([res.added, res.merged], [2, 1]); assert.equal(s.tx.length, 3);
  assert.ok(s.tx.find(t => t.merchant === 'Woolworths').sources.includes('Statement'));
  plan = W.planImport(s, rows, 'nab');
  assert.equal(plan.dup, 3); assert.equal(plan.add.length + plan.merge.length, 0, 'second run adds nothing');
});
test('two identical purchases on one day both import', () => {
  const s = W.newState();
  const rows = W.rowsToTransactions([['Date', 'Description', 'Amount'], ['01/12/2026', 'COFFEE SHOP', '-4.50'], ['01/12/2026', 'COFFEE SHOP', '-4.50']]).rows;
  W.applyImport(s, W.planImport(s, rows, 'cba'), 'cba', 'f');
  assert.equal(s.tx.length, 2);
  const again = W.planImport(s, rows, 'cba'); assert.equal(again.dup, 2);
});

/* ---------- numbers ---------- */
function stateWithHistory() {
  const s = W.newState(); let id = 0;
  const add = (date, merchant, amount, o) => s.tx.push(W.makeTx(Object.assign({ id: 'h' + (++id), date, merchant, amount, account: 'nab' }, o || {}), s.rules));
  // Netflix monthly with a price rise, rent monthly, groceries often, a salary
  ['2026-08-05', '2026-09-05', '2026-10-05', '2026-11-05'].forEach(d => add(d, 'Netflix.com', 1699));
  add('2026-12-05', 'Netflix.com', 2299);
  ['2026-09-01', '2026-10-01', '2026-11-01', '2026-12-01'].forEach(d => add(d, 'Real Estate Rent', 185000, { account: 'cba' }));
  for (let i = 0; i < 12; i++) add(W.addDays('2026-09-02', i * 7), 'Woolworths', 8000 + (i % 5) * 1500);
  add('2026-12-17', 'Woolworths', 8640);
  for (let i = 0; i < 6; i++) add(W.addDays('2026-10-03', i * 9), 'Uber Eats', 3200 + i * 100);
  add('2026-12-02', 'Uber Eats', 3500); add('2026-12-09', 'Uber Eats', 4100);
  add('2026-12-15', 'Event Cinemas', 9000);
  add('2026-12-05', 'Salary Acme', 340000, { type: 'income', account: 'cba' });
  add('2026-12-10', 'Kmart', 5000, { type: 'refund' });
  return s;
}
test('month totals count refunds against spending and ignore transfers', () => {
  const s = stateWithHistory();
  s.tx.push(W.makeTx({ id: 'tr', date: '2026-12-08', merchant: 'Credit card repayment', amount: 100000 }, s.rules));
  const st = W.monthStats(s, '2026-12');
  assert.ok(s.tx.find(t => t.id === 'tr').type === 'transfer');
  assert.equal(st.income, 340000);
  const expected = 2299 + 185000 + 8640 + 3500 + 4100 + 9000 - 5000;
  assert.equal(st.spent, expected);
});
test('budgets: progress, status and daily allowance', () => {
  const s = stateWithHistory();
  s.budgets = [{ id: 'b1', category: 'Dining & takeaway', scope: 'all', limit: 10000, warn: 80 }, { id: 'b2', category: 'Groceries', scope: 'all', limit: 100000, warn: 80 }, { id: 'b3', category: 'Entertainment', scope: 'cba', limit: 5000, warn: 80 }];
  const rows = W.budgetProgress(s, '2026-12', TODAY);
  const by = Object.fromEntries(rows.map(r => [r.budget.id, r]));
  assert.equal(by.b1.spent, 7600); assert.equal(by.b1.status, 'ok');
  assert.equal(by.b2.status, 'ok'); assert.equal(by.b3.spent, 0, 'scope: only CommBank counted');
  assert.equal(by.b1.perDay, Math.floor((10000 - 7600) / 13));
  s.budgets[0].limit = 9000; assert.equal(W.budgetProgress(s, '2026-12', TODAY).find(r => r.budget.id === 'b1').status, 'warn');
  s.budgets[0].limit = 7000; assert.equal(W.budgetProgress(s, '2026-12', TODAY).find(r => r.budget.id === 'b1').status, 'over');
});
test('repeating payments: found, with next date and price rise; groceries are not flagged', () => {
  const s = stateWithHistory();
  const rec = W.detectRecurring(s, TODAY), by = Object.fromEntries(rec.map(r => [r.key, r]));
  assert.ok(by['netflix com'], 'netflix found'); assert.equal(by['netflix com'].cadence, 'Monthly'); assert.equal(by['netflix com'].next, '2027-01-05');
  assert.equal(by['netflix com'].kind, 'subscription'); assert.ok(by['netflix com'].change); assert.equal(by['netflix com'].change.from, 1699);
  assert.ok(by['real estate'], 'rent found'); assert.equal(by['real estate'].kind, 'bill');
  assert.ok(!by['woolworths'], 'weekly groceries with changing amounts are not a bill');
  assert.ok(!by['uber eats']);
});
test('upcoming bills and forecast', () => {
  const s = stateWithHistory();
  const up = W.upcoming(s, TODAY, 30).map(r => r.key);
  assert.ok(up.includes('netflix com') && up.includes('real estate'));
  const f = W.forecast(s, TODAY);
  assert.ok(f.predicted > f.spent); assert.equal(f.daysLeft, 12);
  assert.ok(f.recurringLeft === 0, 'December bills are already paid');
});
test('tips: price rise, subscription total, savings ideas, unusual spending', () => {
  const s = stateWithHistory();
  add2(s);
  const ins = W.insights(s, TODAY);
  assert.ok(ins.some(i => i.id === 'price-netflix com'));
  assert.ok(ins.some(i => i.id === 'top'));
  assert.ok(ins.some(i => i.id.startsWith('unusual-')), 'unusual: ' + JSON.stringify(ins.map(i => i.id)));
  const sv = W.savings(s, TODAY);
  assert.ok(sv.annual > 0); assert.ok(sv.ideas.every(i => i.annual > 0));
});
function add2(s) { for (let i = 0; i < 6; i++) s.tx.push(W.makeTx({ id: 'u' + i, date: W.addDays('2026-11-01', i * 3), merchant: 'Bunnings', amount: 4000 }, s.rules)); s.tx.push(W.makeTx({ id: 'ubig', date: '2026-12-16', merchant: 'Bunnings', amount: 42000 }, s.rules)); }
test('summaries read in plain English', () => {
  const s = stateWithHistory();
  const w = W.summary(s, 'week', TODAY), m = W.summary(s, 'month', TODAY);
  assert.ok(w.text.startsWith('You spent')); assert.ok(m.spent > 0); assert.ok(m.top.length > 0);
});
test('ask: natural questions', () => {
  const s = stateWithHistory();
  assert.match(W.ask(s, 'How much have I spent on takeaway this month?', TODAY).answer, /\$76\.00 on dining & takeaway this month \(2 payments\)/);
  assert.match(W.ask(s, 'how much did I spend at Woolworths in November', TODAY).answer, /Woolworths|woolworths/);
  assert.match(W.ask(s, 'how many times did I buy takeaway this month', TODAY).answer, /^2 payments/);
  assert.match(W.ask(s, 'what is my biggest groceries payment this month?', TODAY).answer, /\$86\.40/);
  assert.equal(W.ask(s, 'tell me a joke', TODAY).ok, false);
});
test('phone snapshot for budget alerts has the shape the Android code expects', () => {
  const s = stateWithHistory(); s.budgets = [{ id: 'b1', category: 'Dining & takeaway', scope: 'nab', limit: 10000, warn: 80 }];
  const snap = W.buildSnapshot(s, TODAY);
  assert.equal(snap.format, 'cezar-wallet-budget-v1'); assert.equal(snap.month, '2026-12');
  assert.equal(snap.budgets[0].scope, 'bank:nab'); assert.equal(snap.budgets[0].baseline, 7600);
  assert.ok(snap.known.every(k => k.id && k.date.startsWith('2026-12') && Number.isInteger(k.amount)));
});

test('real-world categories: Zip, Afterpay, NAB labels, own-account transfers', () => {
  const c = (d, b) => W.classify(d, b || '', {});
  assert.equal(c('Zip Pay').category, 'Debt & tax');
  assert.equal(c('Afterpay').category, 'Debt & tax');
  assert.equal(c('GoCardless').category, 'Bills & utilities');
  assert.equal(c('Transfer to Suncorp Home Loan CommBank app Mortgage').category, 'Housing');
  assert.equal(c('Sunkids childcare', 'Education').category, 'Kids & family');
  assert.equal(c('Bunnings (Robina)', 'Home improvements').category, 'Home & garden');
  assert.equal(c('Transfer to xx6871 CommBank app').type, 'transfer');
  assert.equal(c('Transfer to Cezar NAB CommBank app Cc').type, 'transfer');
  assert.equal(c('Transfer from xx7361 CommBank app Moyara').type, 'expense');   // the wife's account is real money in, not an own-account move
  assert.equal(c('Uber Eats').category, 'Dining & takeaway');
  assert.equal(c('Uber').category, 'Transport');
});
test('NAB file: card column, refunds and repayments', () => {
  const t = [['Date', 'Amount', 'Account Number', '', 'Transaction Type', 'Transaction Details', 'Category', 'Merchant Name'],
    ['23 Dec 26', '-18.27', 'Card ending 7362', '', 'CREDIT CARD PURCHASE', 'EVENT CINEMAS ROBINA', 'Attractions & events', 'Event Cinemas (Robina)'],
    ['22 Dec 26', '40.00', 'Card ending 3781', '', 'CREDIT CARD REFUND', 'BUNNINGS ROBINA', 'Home improvements', 'Bunnings (Robina)'],
    ['21 Dec 26', '500.00', 'Card ending 3781', '', 'CREDIT CARD PAYMENT', 'INTERNET PAYMENT CC', 'Internal transfers', 'INTERNET PAYMENT CC']];
  const r = W.rowsToTransactions(t, { sign: 'auto' });
  assert.deepEqual(r.rows.map(x => [x.type, x.card]), [['expense', '7362'], ['refund', '3781'], ['transfer', '3781']]);
});
test('recurring payments are grouped, and the mortgage wordings count as one', () => {
  const s = W.newState();
  const mk = (d, m, a, cat) => s.tx.push(W.makeTx({ date: d, merchant: m, amount: a, type: 'expense', category: cat, account: 'cba' }, {}));
  ['2026-08-14', '2026-09-14', '2026-10-14', '2026-11-14'].forEach((d, i) => mk(d, ['Transfer to Suncorp Account CommBank app Mortgage', 'Transfer to Suncorp Home Loan CommBank app Mortgage'][i % 2], 345000, 'Housing'));
  ['2026-09-01', '2026-10-01', '2026-11-01', '2026-12-01'].forEach(d => mk(d, 'Zip Pay', 8000, 'Debt & tax'));
  const g = W.recurringGroups(s, '2026-12-10');
  assert.deepEqual(g.groups.map(x => x.name), ['Zip, Afterpay and tax', 'Mortgage and home']);
  assert.equal(g.count, 2);
});
test('smart alerts: a shop summary and a climbing category', () => {
  const s = W.newState();
  const mk = (d, m, a, cat) => s.tx.push(W.makeTx({ date: d, merchant: m, amount: a, type: 'expense', category: cat, account: 'nab' }, {}));
  mk('2026-10-05', 'Cafe A', 10000, 'Dining & takeaway'); mk('2026-11-05', 'Cafe A', 20000, 'Dining & takeaway'); mk('2026-12-05', 'Cafe A', 15000, 'Dining & takeaway');
  mk('2026-12-02', 'Amazon', 6000, 'Shopping'); mk('2026-12-09', 'Amazon', 7000, 'Shopping');
  const tips = W.insights(s, '2026-12-23');
  assert.ok(tips.some(t => /spent \$130 on Amazon this month/.test(t.title)), 'amazon summary');
  assert.ok(tips.some(t => t.id === 'trend-Dining & takeaway'), 'trend');
});
