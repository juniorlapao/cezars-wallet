/* Cezar's Wallet - the screens. Everything here runs inside the Android app's WebView; nothing leaves the phone. */
(function () {
'use strict';
const W = window.W, U = W.ui, esc = U.esc, icon = U.icon;
const $ = id => document.getElementById(id);
const A = window.Android || null;
const nat = (name, ...args) => { try { return A && A[name] !== undefined ? A[name].apply(A, args) : null; } catch (e) { return null; } };
const VAULT_KEY = 'cezars-wallet-vault-v1';

let state = W.newState();
U.holders = state.cardHolders;
const ui = { view: 'overview', sub: null, month: W.ym(W.today()), acct: 'all', tx: { q: '', cat: '', acct: '', month: '', ids: null, limit: 80 }, insTab: 'week', ask: null, imp: null, animate: true, confirm: null, status: null };

/* ---------- saving and loading ---------- */
function loadState() {
  let raw = null;
  try { raw = A ? A.loadVault() : localStorage.getItem(VAULT_KEY); } catch (e) { raw = null; }
  if (!raw) return;
  try { adopt(JSON.parse(raw)); } catch (e) { U.toast('Your saved data could not be read. Check Backup & restore.'); }
}
function adopt(s) {
  const base = W.newState();
  U.holders = null;
  state = Object.assign(base, s, { prefs: Object.assign(base.prefs, s.prefs || {}) });
  const all = Object.keys(CARDS);
  state.prefs.cards = state.prefs.cards.filter(k => all.includes(k)).concat(all.filter(k => !state.prefs.cards.includes(k)));
  U.holders = state.cardHolders;
}
let saveTimer = null;
function save(now) { clearTimeout(saveTimer); if (now) return flush(); saveTimer = setTimeout(flush, 350); }
function flush() {
  clearTimeout(saveTimer);
  const json = JSON.stringify(state);
  try { if (A) A.saveVault(json); else localStorage.setItem(VAULT_KEY, json); } catch (e) { U.toast('Could not save. Is the phone storage full?'); return false; }
  if (A) { nat('setBudgetSnapshot', JSON.stringify(W.buildSnapshot(state, W.today()))); nat('checkBudgets'); }
  return true;
}
window.addEventListener('pagehide', () => flush());

/* ---------- payments arriving from the phone ---------- */
function pullEvents() {
  if (!A) return;
  let list = [];
  try { list = JSON.parse(A.drainEvents() || '[]'); } catch (e) { return; }
  if (!list.length) return;
  const r = W.mergeEvents(state, list);
  if (!flush()) return;
  nat('ackEvents', JSON.stringify(list.map(e => e.id)));
  if (r.added) U.toast(r.added === 1 ? '1 new payment added' : r.added + ' new payments added');
  if (!U.sheetOpen()) render();
}
document.addEventListener('visibilitychange', () => { if (!document.hidden) { pullEvents(); refreshStatus(); } });
window.__onResume = () => { pullEvents(); refreshStatus(); };
setInterval(() => { if (!document.hidden) pullEvents(); }, 4000);

/* ---------- look ---------- */
function applyTheme() {
  const t = state.prefs.theme;
  let dark = t === 'dark';
  if (t === 'auto') { const n = nat('isDark'); dark = n === null ? !!(window.matchMedia && matchMedia('(prefers-color-scheme: dark)').matches) : !!n; }
  document.documentElement.dataset.theme = dark ? 'dark' : 'light';
  if (applyTheme.last !== dark) { applyTheme.last = dark; nat('setBars', dark); }
}
window.__setDark = () => { if (state.prefs.theme === 'auto') render(); };

/* ---------- small helpers ---------- */
const today = () => W.today();
const accountOptions = (sel, any) => (any ? '<option value="">' + any + '</option>' : '') + ['nab', 'cba', 'other'].map(a => '<option value="' + a + '"' + (a === sel ? ' selected' : '') + '>' + W.ACCOUNTS[a].name + '</option>').join('');
const catOptions = (sel, any) => (any ? '<option value="">' + any + '</option>' : '') + W.CATEGORIES.map(c => '<option' + (c === sel ? ' selected' : '') + '>' + esc(c) + '</option>').join('');
const monthOptions = (sel, allLabel) => {
  const set = new Set(state.tx.map(t => t.date.slice(0, 7))); set.add(W.ym(today())); set.add(ui.month);
  return (allLabel ? '<option value=""' + (sel === '' ? ' selected' : '') + '>' + allLabel + '</option>' : '') + [...set].sort().reverse().map(m => '<option value="' + m + '"' + (m === sel ? ' selected' : '') + '>' + W.monthLabel(m) + '</option>').join('');
};
const sumSpendOn = (list) => list.reduce((a, t) => a + W.spend(t), 0);
function appbar(title, sub, right, back) {
  return '<header class="appbar">' + (back ? '<button class="iconbtn plain" data-act="back" aria-label="Back">' + icon('chevL') + '</button>' : '') + '<h1>' + title + (sub ? '<span class="sub">' + sub + '</span>' : '') + '</h1>' + (right || '') + '</header>';
}
const card = (title, body, right, cls) => '<section class="card ' + (cls || '') + '">' + (title ? '<div class="card-h"><h2>' + title + '</h2>' + (right || '') + '</div>' : '') + body + '</section>';
const notice = (kind, title, body) => '<div class="notice ' + kind + '">' + icon(kind === 'good' ? 'check' : kind === 'bad' || kind === 'warn' ? 'warn' : 'info', 20) + '<div>' + (title ? '<b>' + title + '</b>' : '') + body + '</div></div>';
const monthNav = () => '<div class="btn-row" style="flex-wrap:nowrap;gap:6px;align-items:center"><button class="iconbtn" data-act="mprev" aria-label="Previous month">' + icon('chevL') + '</button><button class="iconbtn" data-act="mnext" aria-label="Next month"' + (ui.month >= W.ym(today()) ? ' disabled' : '') + '>' + icon('chevR') + '</button></div>';

/* ---------- Overview ---------- */
const CARDS = {
  hero: { label: 'Spending summary' }, accounts: { label: 'NAB and CommBank' }, review: { label: 'Needs a category' }, budgets: { label: 'Budgets' },
  categories: { label: 'Spending by category' }, trend: { label: 'Month by month' }, upcoming: { label: 'Upcoming bills' }, recent: { label: 'Recent payments' }
};
function cardHero() {
  const ym = ui.month, cur = ym === W.ym(today()), st = W.monthStats(state, ym, ui.acct), day = +today().slice(8, 10);
  const prevYm = W.addMonths(ym, -1), prev = W.monthStats(state, prevYm, ui.acct);
  const prevCmp = cur ? sumSpendOn(prev.txs.filter(t => +t.date.slice(8, 10) <= day)) : prev.spent;
  let delta = 'No earlier month to compare';
  if (prevCmp > 0) { const p = (st.spent - prevCmp) / prevCmp * 100; delta = (Math.abs(p) < 1 ? 'About the same as ' : (p > 0 ? '\u2191 ' : '\u2193 ') + Math.abs(Math.round(p)) + '% vs ') + (cur ? 'this time in ' : '') + W.monthName(prevYm); }
  const f = cur ? W.forecast(state, today(), ui.acct) : null, bt = W.budgetTotals(state, ym, today());
  const m3 = cur
    ? (bt.rows.length ? ['Daily allowance', bt.remaining > 0 ? W.fmt0(bt.perDay) : '$0'] : ['Average a day', W.fmt0(Math.round(st.spent / Math.max(1, day)))])
    : ['Payments', String(st.txs.filter(W.isSpend).length)];
  const seg = [['all', 'All'], ['nab', 'NAB'], ['cba', 'CommBank']].map(a => '<button data-act="acct" data-acct="' + a[0] + '" aria-pressed="' + (ui.acct === a[0]) + '">' + a[1] + '</button>').join('');
  return '<section class="card hero"><div class="seg" role="group" aria-label="Account">' + seg + '</div><div class="lbl">Spent in ' + W.monthName(ym) + (ym.slice(0, 4) !== today().slice(0, 4) ? ' ' + ym.slice(0, 4) : '') + '</div><div class="big num" id="heroAmt" data-from="' + (ui.heroFrom || 0) + '">' + W.fmt0(st.spent) + '</div><div class="delta">' + delta + '</div>' +
    '<div class="mini"><div><b class="num">' + (f ? W.fmt0(f.predicted) : W.fmt0(st.spent)) + '</b><span>' + (cur ? 'Expected by month end' : 'Month total') + '</span></div><div><b class="num">' + m3[1] + '</b><span>' + m3[0] + '</span></div><div><b class="num">' + W.fmt0(st.income) + '</b><span>Money in</span></div></div></section>';
}
function cardAccounts() {
  const ym = ui.month, tiles = W.accountStats(state, ym).filter(a => a.account !== 'other' || a.count);
  return '<section style="display:grid;grid-template-columns:1fr 1fr;gap:12px">' + tiles.map(a => {
    const acc = W.ACCOUNTS[a.account], on = ui.acct === a.account;
    return '<button class="card" data-act="acct" data-acct="' + (on ? 'all' : a.account) + '" style="text-align:left;' + (on ? 'border-color:var(--accent);' : '') + '"><div style="display:flex;align-items:center;gap:8px;margin-bottom:8px"><span class="dot" style="background:' + acc.color + '"></span><span class="small muted">' + acc.name + '</span></div><div class="num" style="font:600 22px var(--fd);letter-spacing:-.02em">' + W.fmt0(a.spent) + '</div><div class="small muted">' + (acc.kind === 'credit' ? 'spent on card' : 'spent') + (a.income ? ' \u00b7 ' + W.fmt0(a.income) + ' in' : '') + '</div></button>';
  }).join('') + '</section>';
}
function cardReview() {
  const list = W.needsReview(state);
  if (!list.length) return '';
  return card(icon('tag', 18).replace('<svg', '<svg style="vertical-align:-3px;margin-right:6px;color:var(--warn)"') + list.length + ' need' + (list.length === 1 ? 's' : '') + ' a category',
    '<div class="list">' + list.slice(0, 2).map(t => '<div class="row" style="flex-wrap:wrap"><span class="mid"><div class="t">' + esc(t.merchant) + '</div><div class="s">' + W.dayLabel(t.date) + ' \u00b7 ' + W.fmt(t.amount) + '</div></span><select class="chip" data-chg="quickcat" data-id="' + esc(t.id) + '" aria-label="Category for ' + esc(t.merchant) + '"><option value="">Choose\u2026</option>' + catOptions('') + '</select></div>').join('') + '</div>' +
    '<p class="small muted" style="margin-top:6px">Pick once and the app remembers the shop.</p>');
}
function budgetRow(r, withBtn) {
  const b = r.budget, cls = r.status === 'over' ? 'over' : r.status === 'warn' ? 'warn' : '';
  const note = r.status === 'over' ? '<span class="bad">' + W.fmt0(-r.remaining) + ' over</span>' : W.fmt0(r.remaining) + ' left' + (r.perDay ? ' \u00b7 ' + W.fmt0(r.perDay) + ' a day' : '');
  return '<button class="bud" data-act="' + (withBtn ? 'edit-budget' : 'goto-budgets') + '" data-id="' + esc(b.id) + '"><div class="top"><span class="nm"><span class="dot" style="background:' + W.catColor(b.category) + '"></span>' + esc(b.category) + (b.scope !== 'all' ? ' <span class="pill">' + W.ACCOUNTS[b.scope].short + '</span>' : '') + '</span><span class="num small"><b>' + W.fmt0(r.spent) + '</b> <span class="muted">of ' + W.fmt0(r.limit) + '</span></span></div><div class="bar ' + cls + '"><i style="width:' + Math.min(100, r.pct).toFixed(1) + '%"></i></div><div class="small muted" style="margin-top:6px;display:flex;justify-content:space-between"><span>' + note + '</span><span>' + Math.round(r.pct) + '%</span></div></button>';
}
function cardBudgets() {
  const rows = W.budgetProgress(state, ui.month, today());
  if (!rows.length) return card('Budgets', '<div class="empty" style="padding:8px 0"><b>Set a limit for a category</b>You will get a phone alert at 80% and 100%.<div style="margin-top:12px"><button class="btn primary" data-act="add-budget">' + icon('plus', 18) + 'Add a budget</button></div></div>');
  return card('Budgets', rows.slice(0, 3).map(r => budgetRow(r)).join(''), '<button class="link" data-act="goto-budgets">See all</button>');
}
function cardCategories() {
  const st = W.monthStats(state, ui.month, ui.acct), rows = W.categoryRows(st);
  if (!rows.length) return card('Spending by category', '<div class="empty" style="padding:8px 0">No spending in ' + W.monthName(ui.month) + ' yet.</div>');
  const top = rows.slice(0, 6), rest = rows.slice(6), restAmt = rest.reduce((a, r) => a + r.amount, 0);
  const segs = top.map(r => ({ key: r.cat, label: W.catLabel(r.cat), amount: r.amount, color: W.catColor(r.cat === W.REVIEW ? '' : r.cat) })); if (restAmt) segs.push({ key: '__more', label: 'Other categories', amount: restAmt, color: 'var(--cx)' });
  return card('Spending by category', '<div class="donut">' + U.donut(segs, st.spent, ui.hot, 'Total', W.fmt0(st.spent)) + '<div class="legend">' + segs.map(s => '<button class="row" data-act="cat" data-cat="' + esc(s.key) + '"><span class="dot" style="background:' + s.color + '"></span><span class="mid"><span class="t">' + esc(s.label) + '</span></span><span class="num small"><b>' + W.fmt0(s.amount) + '</b> <span class="muted">' + Math.round(s.amount / st.spent * 100) + '%</span></span></button>').join('') + '</div></div>', '<span class="small muted">Tap to see payments</span>');
}
function cardTrend() { return card('Month by month', U.trend(W.trend(state, W.ym(today()), 6, ui.acct), ui.month), '<span class="small muted">Tap a month</span>'); }
function dueText(r) { return r.daysUntil < 0 ? 'was due ' + (-r.daysUntil) + ' day' + (r.daysUntil === -1 ? '' : 's') + ' ago' : r.daysUntil === 0 ? 'due today' : r.daysUntil === 1 ? 'due tomorrow' : 'due in ' + r.daysUntil + ' days'; }
function recRow(r) {
  return '<button class="row" data-act="rec" data-key="' + esc(r.key) + '"><span class="av" style="background:' + W.catColor(r.category) + '">' + esc(U.initials(r.merchant)) + '</span><span class="mid"><div class="t">' + esc(r.merchant) + '</div><div class="s">' + r.cadence + ' \u00b7 ' + dueText(r) + ' (' + W.dayLabel(r.next) + ')</div></span><span style="text-align:right"><div class="amt num">' + W.fmt(r.amount) + '</div>' + (r.change ? '<span class="pill warn">\u2191 ' + r.change.pct.toFixed(0) + '%</span>' : '') + '</span></button>';
}
function cardUpcoming() {
  const list = W.upcoming(state, today(), 21);
  return card('Upcoming bills', list.length ? '<div class="list">' + list.slice(0, 4).map(recRow).join('') + '</div>' : '<div class="empty" style="padding:8px 0">Bills and subscriptions show here once the app has seen them repeat three times.</div>', '<button class="link" data-act="sub" data-sub="recurring">See all</button>');
}
function cardRecent() {
  const list = state.tx.slice().sort(W.sortTx).filter(t => ui.acct === 'all' || t.account === ui.acct).slice(0, 6);
  return card('Recent payments', list.length ? '<div class="list">' + list.map(t => U.txRow(t, { date: true })).join('') + '</div>' : '<div class="empty">Nothing yet.</div>', '<button class="link" data-act="nav" data-view="transactions">See all</button>');
}
function welcome() {
  const st = captureStatus();
  return card('Welcome to Cezar\u2019s Wallet', '<p class="muted">Every time you pay with Google Wallet, NAB or CommBank, this app notes it down, sorts it into a category and updates your budgets. No typing.</p><ol class="steps"><li><div><b>Turn on payment capture</b><div class="small muted">So the app can read the payment alerts from Google Wallet, NAB and CommBank. Nothing else is read.</div></div></li><li><div><b>Add past months (optional)</b><div class="small muted">Import a bank statement as CSV, Excel, PDF or JSON.</div></div></li><li><div><b>Set a few budgets</b><div class="small muted">You will get a phone alert at 80% and 100%.</div></div></li></ol>' +
    '<div class="btn-row" style="margin-top:16px">' + (A ? '<button class="btn primary" data-act="sub" data-sub="capture">' + icon('phone', 18) + 'Turn on capture</button>' : '') + '<button class="btn" data-act="pick-file">' + icon('upload', 18) + 'Import a statement</button></div><div style="margin-top:10px"><button class="link" data-act="load-sample">Look around with sample data first</button></div>');
}
function viewOverview() {
  const cur = ui.month === W.ym(today());
  const right = monthNav();
  let body;
  if (!state.tx.length) body = welcome();
  else body = state.prefs.cards.filter(k => !state.prefs.hidden.includes(k)).map(k => ({ hero: cardHero, accounts: cardAccounts, review: cardReview, budgets: cardBudgets, categories: cardCategories, trend: cardTrend, upcoming: cardUpcoming, recent: cardRecent }[k] || (() => ''))()).join('');
  return appbar('Overview', W.monthLabel(ui.month), right) + '<main>' + body + '</main>';
}

/* ---------- Payments ---------- */
function txFiltered() {
  const f = ui.tx; let list = state.tx.slice();
  if (f.ids) list = list.filter(t => f.ids.includes(t.id));
  if (f.month) list = list.filter(t => t.date.startsWith(f.month));
  if (f.acct) list = list.filter(t => t.account === f.acct);
  if (f.holder) list = list.filter(t => state.cardHolders && state.cardHolders[t.card] === f.holder);
  if (f.cat === '__income') list = list.filter(t => t.type === 'income');
  else if (f.cat === '__more') { const top = W.categoryRows(W.monthStats(state, f.month || ui.month, f.acct || ui.acct)).slice(0, 6).map(r => r.cat); list = list.filter(t => W.isSpend(t) && !top.includes(t.category)); }
  else if (f.cat) list = list.filter(t => W.isSpend(t) && t.category === f.cat);
  if (f.q) { const q = f.q.toLowerCase(); list = list.filter(t => (t.merchant + ' ' + (t.desc || '') + ' ' + (t.note || '') + ' ' + W.catLabel(t.category) + ' ' + (t.amount / 100).toFixed(2)).toLowerCase().includes(q)); }
  return list.sort(W.sortTx);
}
function txListHtml() {
  const list = txFiltered(), shown = list.slice(0, ui.tx.limit);
  const total = sumSpendOn(list);
  let html = '<p class="small muted" style="padding:0 4px">' + list.length + ' payment' + (list.length === 1 ? '' : 's') + ' \u00b7 ' + W.fmt(total) + ' spent</p>';
  if (!list.length) return html + '<div class="empty"><b>Nothing found</b>Try a different month or clear the filters.</div>';
  let day = '', buf = [];
  const flushDay = () => { if (!buf.length) return; html += '<div class="day"><span>' + W.dowLabel(day) + ' ' + W.dayLabel(day) + '</span><span class="num">' + W.fmt0(sumSpendOn(buf)) + '</span></div><div class="card" style="padding:4px 14px"><div class="list">' + buf.map(t => U.txRow(t)).join('') + '</div></div>'; buf = []; };
  for (const t of shown) { if (t.date !== day) { flushDay(); day = t.date; } buf.push(t); }
  flushDay();
  if (list.length > shown.length) html += '<button class="btn wide" data-act="more-tx" style="margin-top:12px">Show more (' + (list.length - shown.length) + ' left)</button>';
  return html;
}
function viewTransactions() {
  const f = ui.tx, chips = [];
  if (f.cat) chips.push('<span class="chip" aria-pressed="true">' + esc(f.cat.startsWith('__') ? (f.cat === '__income' ? 'Money in' : 'Other categories') : W.catLabel(f.cat)) + ' <button class="link" data-act="clear-cat" aria-label="Remove filter" style="padding:0 2px">' + icon('close', 14) + '</button></span>');
  if (f.ids) chips.push('<span class="chip" aria-pressed="true">Answer from your question <button class="link" data-act="clear-ids" aria-label="Remove filter" style="padding:0 2px">' + icon('close', 14) + '</button></span>');
  return appbar('Payments', '', '') + '<main><div class="search">' + icon('search', 18) + '<input id="txq" type="search" placeholder="Search shops, notes, amounts" value="' + esc(f.q) + '" aria-label="Search payments" autocomplete="off"></div>' +
    '<div class="field-row" style="gap:8px"><label class="field" style="margin:0"><span class="sr">Month</span><select data-chg="txf" data-k="month" aria-label="Month">' + monthOptions(f.month, 'All time') + '</select></label><label class="field" style="margin:0"><span class="sr">Account</span><select data-chg="txf" data-k="acct" aria-label="Account">' + accountOptions(f.acct, 'All accounts') + '</select></label></div>' +
    '<label class="field" style="margin:0"><span class="sr">Whose card</span><select data-chg="txf" data-k="holder" aria-label="Whose card"><option value="">Everyone\u2019s cards</option>' + Object.values(state.cardHolders || {}).filter((v, i, a) => a.indexOf(v) === i).map(h => '<option' + (f.holder === h ? ' selected' : '') + '>' + esc(h) + '</option>').join('') + '</select></label>' +
    '<label class="field" style="margin:0"><span class="sr">Category</span><select data-chg="txf" data-k="cat" aria-label="Category">' + catOptions(f.cat, 'All categories') + '<option value="__income"' + (f.cat === '__income' ? ' selected' : '') + '>Money in</option></select></label>' + (chips.length ? '<div class="chips">' + chips.join('') + '</div>' : '') + '<div id="txlist">' + txListHtml() + '</div></main>';
}

/* ---------- Budgets ---------- */
function viewBudgets() {
  const bt = W.budgetTotals(state, ui.month, today()), cur = ui.month === W.ym(today()), f = cur ? W.forecast(state, today(), 'all') : null;
  let head = '';
  if (bt.rows.length) {
    const left = bt.remaining, pct = bt.limit ? bt.spent / bt.limit * 100 : 0;
    const tracked = bt.rows.map(r => r.budget.category), willSpend = f ? f.predicted : bt.spent;
    head = '<section class="card hero"><div class="lbl">Left to spend across your budgets</div><div class="big num">' + (left >= 0 ? W.fmt0(left) : '-' + W.fmt0(-left)) + '</div><div class="delta">' + W.fmt0(bt.spent) + ' of ' + W.fmt0(bt.limit) + ' used (' + Math.round(pct) + '%)</div><div class="mini"><div><b class="num">' + (cur ? W.fmt0(bt.perDay) : '\u2014') + '</b><span>Daily allowance</span></div><div><b class="num">' + (bt.daysLeft || '\u2014') + '</b><span>Days left</span></div><div><b class="num">' + (f ? W.fmt0(f.predicted) : '\u2014') + '</b><span>Expected total</span></div></div></section>';
    const over = bt.rows.filter(r => r.status === 'over').length, warn = bt.rows.filter(r => r.status === 'warn').length;
    if (over || warn) head += notice(over ? 'bad' : 'warn', over ? over + ' budget' + (over === 1 ? ' is' : 's are') + ' over the limit' : warn + ' budget' + (warn === 1 ? ' is' : 's are') + ' nearly used', 'Open the red or amber ones below to adjust the limit or review the payments.');
  }
  const notif = A ? JSON.parse(A.captureStatus() || '{}') : null;
  const alertNote = A ? (notif && notif.alerts ? '<p class="small muted"><span class="dot" style="background:var(--good)"></span> Phone alerts are on. You get one at 80% and one at 100% of each limit.</p>' : '<div class="notice warn">' + icon('bell', 20) + '<div><b>Phone alerts are off</b>Allow notifications so the app can warn you at 80% and 100%.<div style="margin-top:8px"><button class="btn" data-act="allow-alerts">Allow alerts</button></div></div></div>') : '<p class="small muted">Phone alerts at 80% and 100% work in the Android app.</p>';
  return appbar('Budgets', W.monthLabel(ui.month), monthNav()) + '<main>' + head + (bt.rows.length ? card('Categories', bt.rows.map(r => budgetRow(r, true)).join('')) : card('', '<div class="empty"><b>No budgets yet</b>Pick a category, set a monthly limit and the app watches it for you.</div>')) +
    '<button class="btn primary wide" data-act="add-budget">' + icon('plus', 18) + 'Add a budget</button>' + alertNote + '</main>';
}

/* ---------- Insights ---------- */
function viewInsights() {
  const sm = W.summary(state, ui.insTab, today()), tips = W.insights(state, today()), rec = W.detectRecurring(state, today()), sv = W.savings(state, today());
  const seg = '<div class="seg" role="group" aria-label="Period"><button data-act="instab" data-tab="week" aria-pressed="' + (ui.insTab === 'week') + '">Last 7 days</button><button data-act="instab" data-tab="month" aria-pressed="' + (ui.insTab === 'month') + '">This month</button></div>';
  const summary = card(sm.title, seg + '<p style="margin-top:12px">' + esc(sm.text) + '</p>' + (sm.top.length ? '<div class="list" style="margin-top:8px">' + sm.top.map(t => '<div class="row" style="min-height:44px"><span class="dot" style="background:' + W.catColor(t.cat) + '"></span><span class="mid t">' + esc(W.catLabel(t.cat)) + '</span><span class="num amt">' + W.fmt0(t.amount) + '</span></div>').join('') + '</div>' : ''));
  const ask = card('Ask your wallet', '<form data-act="ask-form" class="search" style="margin-bottom:10px">' + icon('sparkle', 18) + '<input id="askq" type="text" placeholder="Ask about your spending" aria-label="Ask a question about your spending" value="' + esc(ui.ask ? ui.ask.q : '') + '" autocomplete="off"></form><div class="chips">' + ['How much on takeaway this month?', 'Biggest groceries payment last month?', 'How much on subscriptions this year?'].map(q => '<button class="chip" data-act="ask-ex" data-q="' + esc(q) + '">' + esc(q) + '</button>').join('') + '</div>' +
    (ui.ask && ui.ask.res ? '<div class="notice ' + (ui.ask.res.ok ? 'good' : 'warn') + '" style="margin-top:12px">' + icon('sparkle', 20) + '<div>' + esc(ui.ask.res.answer) + (ui.ask.res.rows && ui.ask.res.rows.length ? '<div style="margin-top:8px"><button class="btn" data-act="ask-show">Show the payments</button></div>' : '') + '</div></div>' : ''));
  const tipHtml = tips.length ? card('For your attention', '<div class="list">' + tips.slice(0, 12).map(t => '<button class="row" data-act="tip" data-id="' + esc(t.id) + '" style="align-items:flex-start"><span class="av" style="background:' + (t.level === 'alert' ? 'var(--bad)' : t.level === 'warn' ? '#D98A00' : 'var(--accent)') + '">' + icon(t.level === 'info' ? 'info' : 'warn', 18) + '</span><span class="mid"><div class="t" style="white-space:normal">' + esc(t.title) + '</div><div class="s" style="white-space:normal">' + esc(t.body) + '</div></span></button>').join('') + '</div>') : '';
  const subs = rec.filter(r => r.kind === 'subscription'), bills = rec.filter(r => r.kind === 'bill');
  const subTotal = subs.reduce((a, r) => a + r.perMonth, 0);
  const recHtml = card('Subscriptions', subs.length ? '<p class="muted small" style="margin-bottom:6px">About ' + W.fmt0(subTotal) + ' a month, ' + W.fmt0(subTotal * 12) + ' a year.</p><div class="list">' + subs.map(recRow).join('') + '</div>' : '<div class="empty" style="padding:8px 0">No repeating subscriptions found yet. They appear after three payments.</div>') +
    card('Regular bills', bills.length ? '<div class="list">' + bills.map(recRow).join('') + '</div>' : '<div class="empty" style="padding:8px 0">Rent, utilities and insurance show here once they repeat.</div>');
  const save = sv.ideas.length ? card('Ways to save', '<div class="notice good">' + icon('check', 20) + '<div><b>About ' + W.fmt0(sv.annual) + ' a year</b>if you do the small changes below.</div></div><div class="list" style="margin-top:8px">' + sv.ideas.map(i => '<div class="row" style="align-items:flex-start"><span class="mid"><div class="t" style="white-space:normal">' + esc(i.title) + '</div><div class="s" style="white-space:normal">' + esc(i.body) + '</div></span><span class="pill good">' + W.fmt0(i.annual) + '/yr</span></div>').join('') + '</div>') : '';
  const none = !state.tx.length ? card('', '<div class="empty"><b>Nothing to analyse yet</b>Tips, bills and savings ideas appear after a few payments.</div>') : '';
  return appbar('Insights', '', '') + '<main>' + none + (state.tx.length ? summary + tipHtml + ask + save + recHtml : ask) + '</main>';
}

/* ---------- More ---------- */
function captureStatus() { if (!A) return null; try { return JSON.parse(A.captureStatus() || 'null'); } catch (e) { return null; } }
function refreshStatus() { if (ui.sub === 'capture' || ui.view === 'more' || ui.view === 'budgets') render(); }
function moreRow(ic, title, sub, act, extra) { return '<button class="row" data-act="' + act + '"' + (extra || '') + '><span class="av" style="background:var(--accent-soft);color:var(--accent)">' + icon(ic, 20) + '</span><span class="mid"><div class="t">' + title + '</div><div class="s">' + sub + '</div></span>' + icon('chevR', 18) + '</button>'; }
function viewMore() {
  const st = captureStatus(), ok = st && st.listener;
  const cap = !A ? '<div class="notice">' + icon('phone', 20) + '<div><b>Payment capture is part of the Android app</b>This browser view can import files and edit payments, but cannot read phone notifications.</div></div>'
    : ok ? '<button class="notice good" data-act="sub" data-sub="capture" style="width:100%;text-align:left;border:0">' + icon('check', 20) + '<div><b>Listening for payments</b>' + (st.captured ? st.captured + ' captured' + (st.last ? ', last ' + ago(st.last) : '') : 'Waiting for your next payment') + '</div></button>'
    : '<button class="notice warn" data-act="sub" data-sub="capture" style="width:100%;text-align:left;border:0">' + icon('warn', 20) + '<div><b>Payment capture is off</b>Tap to turn it on. This is how new payments appear by themselves.</div></button>';
  const sample = state.tx.some(t => t.sample);
  return appbar('More', '', '') + '<main>' + cap + card('', '<div class="list">' +
    moreRow('repeat', 'Recurring payments', 'Subscriptions, Zip, Afterpay, phone, power and more', 'sub', ' data-sub="recurring"') + moreRow('upload', 'Import a statement', 'CSV, Excel, PDF or JSON', 'pick-file') + moreRow('save', 'Backup and restore', 'Save a copy, or bring one back', 'sub', ' data-sub="backup"') + moreRow('tag', 'Category rules', Object.keys(state.rules).length + ' shops remembered', 'sub', ' data-sub="rules"') + moreRow('layout', 'Customise overview', 'Choose and reorder the cards', 'customise') + '</div>') +
    card('Appearance and security', '<div class="field"><span>Theme</span><div class="seg" role="group" aria-label="Theme">' + [['auto', 'Phone setting'], ['light', 'Light'], ['dark', 'Dark']].map(a => '<button data-act="theme" data-t="' + a[0] + '" aria-pressed="' + (state.prefs.theme === a[0]) + '">' + a[1] + '</button>').join('') + '</div></div>' + securityRows()) +
    card('', '<div class="list">' + moreRow('info', 'Privacy and how it works', 'Your data stays on this phone', 'sub', ' data-sub="about"') + (sample ? moreRow('trash', 'Remove sample data', 'Clears the example payments and budgets', 'remove-sample') : (state.tx.length ? '' : moreRow('sparkle', 'Look around with sample data', 'Example payments you can remove in one tap', 'load-sample'))) + '</div>') + '</main>';
}
function ago(ms) { const m = Math.round((Date.now() - ms) / 60000); return m < 1 ? 'just now' : m < 60 ? m + ' min ago' : m < 1440 ? Math.round(m / 60) + ' h ago' : Math.round(m / 1440) + ' days ago'; }
function securityRows() {
  if (!A) return '<p class="small muted">Phone lock and screenshot protection work in the Android app.</p>';
  let s = {}; try { s = JSON.parse(A.securityState() || '{}'); } catch (e) { s = {}; }
  const sw = (id, title, sub, on) => '<label class="row" style="cursor:pointer"><span class="mid"><div class="t">' + title + '</div><div class="s" style="white-space:normal">' + sub + '</div></span><span class="switch"><input type="checkbox" data-chg="sec" data-k="' + id + '"' + (on ? ' checked' : '') + '><i></i></span></label>';
  return '<div class="list">' + sw('lock', 'Ask for my phone unlock', 'Fingerprint, face or PIN when you open the app', s.lock) + sw('secure', 'Hide in app switcher and block screenshots', 'Keeps your balances private', s.secure !== false) + '</div>';
}
function subView() {
  const s = ui.sub;
  if (s === 'capture') return viewCapture();
  if (s === 'backup') return viewBackup();
  if (s === 'recurring') return viewRecurring();
  if (s === 'rules') return viewRules();
  return viewAbout();
}
function viewCapture() {
  const st = captureStatus() || {};
  const step = (done, t, b, btn) => '<div class="row" style="align-items:flex-start"><span class="av" style="background:' + (done ? 'var(--good)' : 'var(--accent)') + '">' + icon(done ? 'check' : 'phone', 18) + '</span><span class="mid"><div class="t" style="white-space:normal">' + t + '</div><div class="s" style="white-space:normal">' + b + '</div>' + (btn ? '<div style="margin-top:8px">' + btn + '</div>' : '') + '</span></div>';
  return appbar('Payment capture', '', '', true) + '<main>' +
    card('Turn it on in three steps', '<div class="list">' +
      step(st.listener, '1. Allow notification access', 'In the next screen, find <b>Cezar\u2019s Wallet</b> and switch it on. The app only keeps alerts from Google Wallet, NAB and CommBank, and only the ones that look like a payment.', !st.listener ? '<button class="btn primary" data-act="open-listener">Open notification access</button>' : '') +
      step(false, 'If Android says "Restricted setting"', 'This happens for apps installed outside Google Play. Open App info, tap the three dots at the top right, choose <b>Allow restricted settings</b>, then repeat step 1.', '<button class="btn" data-act="open-appinfo">Open App info</button>') +
      step(st.alerts, '2. Allow budget alerts', 'So the app can tell you at 80% and 100% of a budget, even when it is closed.', !st.alerts ? '<button class="btn" data-act="allow-alerts">Allow alerts</button>' : '') +
      step(false, '3. Stop Samsung from putting the app to sleep', 'Open App info, then Battery, and choose <b>Unrestricted</b>. Also make sure the app is not in the list of sleeping apps.', '<button class="btn" data-act="open-appinfo">Open App info</button>') + '</div>') +
    card('Status', '<div class="kv"><span>Notification access</span><b class="' + (st.listener ? 'good' : 'bad') + '">' + (st.listener ? 'On' : 'Off') + '</b></div><div class="kv"><span>Budget alerts</span><b class="' + (st.alerts ? 'good' : 'bad') + '">' + (st.alerts ? 'On' : 'Off') + '</b></div><div class="kv"><span>Payments captured</span><b>' + (st.captured || 0) + '</b></div><div class="kv"><span>Last payment seen</span><b>' + (st.last ? ago(st.last) : 'None yet') + '</b></div>') +
    card('What it reads', '<p class="muted">Only notifications from <b>Google Wallet</b>, <b>NAB</b> and <b>CommBank</b> that say you paid someone. Boarding passes, security codes and everything else are ignored. If the same purchase shows up in two of them, it is added once.</p>') + '</main>';
}
function viewRecurring() {
  const R = W.recurringGroups(state, today());
  const head = R.count ? '<div class="hero-sub" style="margin:4px 0 12px"><div class="muted small">Regular payments cost about</div><div class="num" style="font-size:30px;font-weight:700">' + W.fmt0(R.perMonth) + ' <span class="muted" style="font-size:15px;font-weight:500">a month</span></div><div class="muted small">' + W.fmt0(R.perMonth * 12) + ' a year across ' + R.count + ' payments' + (R.soon.length ? ' \u00b7 ' + R.soon.length + ' due in the next 7 days' : '') + '</div></div>' : '';
  const groups = R.groups.map(g => card(g.name, '<div class="list">' + g.items.map(recRow).join('') + '</div>', '<span class="small muted num">' + W.fmt0(g.perMonth) + ' / month</span>')).join('');
  return appbar('Recurring payments', '', '', true) + '<main>' + (R.count ? head + groups + '<p class="small muted" style="margin:6px 4px 0">The app finds these by itself when a payment repeats at least three times. Tap one to see its price history, or to say it does not repeat.</p>' : '<div class="empty"><b>Nothing repeating yet</b>Bills and subscriptions appear here once the app has seen them at least three times.</div>') + '</main>';
}
function viewRules() {
  const keys = Object.keys(state.rules).sort();
  return appbar('Category rules', '', '', true) + '<main>' + card('', keys.length ? '<div class="list">' + keys.map(k => '<div class="row"><span class="dot" style="background:' + W.catColor(state.rules[k].category) + '"></span><span class="mid"><div class="t">' + esc(k) + '</div><div class="s">' + esc(state.rules[k].category) + '</div></span><button class="iconbtn plain" data-act="del-rule" data-key="' + esc(k) + '" aria-label="Forget ' + esc(k) + '">' + icon('trash', 18) + '</button></div>').join('') + '</div>' : '<div class="empty"><b>Nothing learned yet</b>When you change a payment\u2019s category, the app remembers that shop here.</div>') + '</main>';
}
function viewAbout() {
  return appbar('Privacy', '', '', true) + '<main>' + card('Your data stays on this phone', '<p class="muted">Cezar\u2019s Wallet is one app. It keeps everything in an encrypted store on your phone. The app has no internet permission, so it cannot send your payments anywhere, even by accident.</p><p class="muted" style="margin-top:10px">It never asks for bank passwords. It reads only the payment alerts that your banking apps and Google Wallet already show on your phone.</p>') +
    card('Backups', '<p class="muted">The app keeps a copy of your data each day for the last week. You can also save a backup file, with an optional password, to Google Drive or your computer.</p>') + card('Version', '<p class="muted">Version ' + (nat('appVersion') || 'web preview') + '</p>') + '</main>';
}
function viewBackup() {
  let list = []; try { list = JSON.parse(nat('listBackups') || '[]'); } catch (e) { list = []; }
  return appbar('Backup and restore', '', '', true) + '<main>' +
    card('Save a backup file', '<p class="muted" style="margin-bottom:12px">Choose where to keep it. A password is optional, and is needed to open the file again.</p><form data-act="export-form"><label class="field"><span>Password (optional)</span><input id="bkpass" type="password" autocomplete="new-password" placeholder="Leave empty for no password"></label><button class="btn primary wide" type="submit">' + icon('save', 18) + 'Save backup file</button></form>') +
    card('Bring a backup back', '<p class="muted" style="margin-bottom:12px">Choose a backup file you saved earlier.</p><button class="btn wide" data-act="pick-file">' + icon('upload', 18) + 'Choose a file</button>') +
    (A ? card('Automatic daily copies', list.length ? '<div class="list">' + list.map(b => '<div class="row"><span class="mid"><div class="t">' + esc(b.date) + '</div><div class="s">' + Math.round(b.size / 1024) + ' KB</div></span><button class="btn" data-act="restore-auto" data-name="' + esc(b.name) + '">Restore</button></div>').join('') + '</div>' : '<p class="muted">Copies appear here after the first day of use.</p>') : '') + '</main>';
}

/* ---------- sheets ---------- */
function sheetTx(id) {
  const t = id ? state.tx.find(x => x.id === id) : null;
  const o = t || { id: '', date: today(), merchant: '', amount: 0, type: 'expense', category: 'Other', account: ui.acct !== 'all' ? ui.acct : 'cba', note: '', sources: [] };
  const sim = t ? W.similarCount(state, t.id) : 0;
  U.openSheet('<h2>' + (t ? 'Payment' : 'Add a payment') + '</h2><form data-act="save-tx" data-id="' + esc(o.id) + '" novalidate>' +
    '<div class="field-row"><label class="field"><span>Amount</span><input name="amount" inputmode="decimal" value="' + (o.amount ? (o.amount / 100).toFixed(2) : '') + '" placeholder="0.00" autocomplete="off"></label><label class="field"><span>Type</span><select name="type">' + [['expense', 'Spending'], ['income', 'Money in'], ['refund', 'Refund'], ['transfer', 'Transfer']].map(a => '<option value="' + a[0] + '"' + (o.type === a[0] ? ' selected' : '') + '>' + a[1] + '</option>').join('') + '</select></label></div>' +
    '<label class="field"><span>Shop or description</span><input name="merchant" value="' + esc(o.merchant) + '" autocomplete="off"></label>' +
    '<label class="field"><span>Category</span><select name="category"' + '>' + (o.category === W.REVIEW ? '<option value="' + W.REVIEW + '" selected>Needs review</option>' : '') + catOptions(o.category) + '</select></label>' +
    '<div class="field-row"><label class="field"><span>Date</span><input name="date" type="date" value="' + esc(o.date) + '"></label><label class="field"><span>Account</span><select name="account">' + accountOptions(o.account) + '</select></label></div>' +
    '<label class="field"><span>Note</span><input name="note" value="' + esc(o.note || '') + '" autocomplete="off"></label>' +
    (t && sim ? '<label class="row" style="min-height:44px"><input type="checkbox" name="similar" checked style="width:20px;height:20px"><span class="mid">Use this category for ' + sim + ' other payment' + (sim === 1 ? '' : 's') + ' at the same shop</span></label>' : '') +
    (t && t.sources && t.sources.length ? '<p class="small muted" style="margin:6px 0 12px">Seen by: ' + esc(t.sources.join(', ')) + (t.sources.length > 1 ? '. Counted once.' : '') + '</p>' : '') +
    '<p class="small bad" id="formerr" role="alert" hidden></p><div class="btn-row"><button class="btn primary" type="submit">Save</button>' + (t ? '<button class="btn danger" type="button" data-act="del-tx" data-id="' + esc(t.id) + '">Delete</button>' : '<button class="btn" type="button" data-act="close-sheet">Cancel</button>') + '</div></form>');
}
function sheetBudget(id) {
  const b = id ? state.budgets.find(x => x.id === id) : null;
  const used = state.budgets.map(x => x.category + '|' + x.scope);
  const o = b || { id: '', category: W.CATEGORIES.find(c => !used.includes(c + '|all')) || 'Groceries', scope: 'all', limit: 0, warn: state.prefs.warn || 80 };
  U.openSheet('<h2>' + (b ? 'Edit budget' : 'New budget') + '</h2><form data-act="save-budget" data-id="' + esc(o.id) + '" novalidate>' +
    '<label class="field"><span>Category</span><select name="category">' + catOptions(o.category) + '</select></label>' +
    '<div class="field-row"><label class="field"><span>Monthly limit</span><input name="limit" inputmode="decimal" value="' + (o.limit ? (o.limit / 100).toFixed(0) : '') + '" placeholder="e.g. 400" autocomplete="off"></label><label class="field"><span>Counts payments from</span><select name="scope">' + [['all', 'All accounts'], ['nab', 'NAB credit card'], ['cba', 'CommBank debit']].map(a => '<option value="' + a[0] + '"' + (o.scope === a[0] ? ' selected' : '') + '>' + a[1] + '</option>').join('') + '</select></label></div>' +
    '<label class="field"><span>Warn me at</span><select name="warn">' + [50, 60, 70, 80, 90].map(n => '<option value="' + n + '"' + (o.warn === n ? ' selected' : '') + '>' + n + '%</option>').join('') + '</select></label><p class="small muted" style="margin:-4px 0 12px">You also get an alert at 100%.</p>' +
    '<p class="small bad" id="formerr" role="alert" hidden></p><div class="btn-row"><button class="btn primary" type="submit">Save</button>' + (b ? '<button class="btn danger" type="button" data-act="del-budget" data-id="' + esc(b.id) + '">Delete</button>' : '<button class="btn" type="button" data-act="close-sheet">Cancel</button>') + '</div></form>');
}
function sheetCustomise() {
  const all = state.prefs.cards;
  U.openSheet('<h2>Customise overview</h2><p class="muted small" style="margin-bottom:8px">Switch cards off, or move them up and down.</p>' + all.map((k, i) => '<div class="cust"><span class="nm">' + CARDS[k].label + '</span><button class="iconbtn plain" data-act="cust-up" data-k="' + k + '" aria-label="Move ' + CARDS[k].label + ' up"' + (i === 0 ? ' disabled' : '') + '>' + icon('up', 18) + '</button><button class="iconbtn plain" data-act="cust-down" data-k="' + k + '" aria-label="Move ' + CARDS[k].label + ' down"' + (i === all.length - 1 ? ' disabled' : '') + '>' + icon('down', 18) + '</button><label class="switch"><input type="checkbox" data-chg="cust" data-k="' + k + '"' + (state.prefs.hidden.includes(k) ? '' : ' checked') + ' aria-label="Show ' + CARDS[k].label + '"><i></i></label></div>').join('') + '<div style="margin-top:14px"><button class="btn primary wide" data-act="close-sheet">Done</button></div>');
}
function sheetRec(key) {
  const r = W.detectRecurring(state, today()).find(x => x.key === key); if (!r) return;
  U.openSheet('<h2>' + esc(r.merchant) + '</h2><div class="kv"><span>Repeats</span><b>' + r.cadence + '</b></div><div class="kv"><span>Usual amount</span><b>' + W.fmt(r.amount) + '</b></div><div class="kv"><span>About a year</span><b>' + W.fmt0(r.annual) + '</b></div><div class="kv"><span>Next payment</span><b>' + W.dayLabel(r.next) + ' (' + dueText(r) + ')</b></div><div class="kv"><span>Seen</span><b>' + r.count + ' times</b></div>' + (r.change ? '<div style="margin-top:12px">' + notice('warn', 'Price went up', 'From ' + W.fmt(r.change.from) + ' to ' + W.fmt(r.change.to) + '.') + '</div>' : '') +
    '<div class="btn-row" style="margin-top:16px"><button class="btn" data-act="rec-no" data-key="' + esc(r.key) + '">This does not repeat</button><button class="btn primary" data-act="close-sheet">Close</button></div>');
}

/* ---------- importing ---------- */
function guessAccount(name, table) {
  const text = (name || '') + ' ' + (table || []).slice(0, 8).map(r => r.join(' ')).join(' ');
  const k = W.bankKey(text); return k === 'other' ? '' : k;
}
function impCompute() {
  const m = ui.imp; if (!m) return;
  if (m.kind === 'pdf') m.table = (m.needsYear && !/^20\d\d$/.test(m.year)) ? null : W.pdfTable(m.lines, m.year);
  if (m.kind === 'table' || m.kind === 'pdf') {
    if (!m.table) { m.res = { ok: false, rows: [], message: 'Enter the four-digit year of this statement.' }; m.plan = null; return; }
    m.res = W.rowsToTransactions(m.table, { sign: m.sign });
    m.plan = m.res.ok && m.account ? W.planImport(state, m.res.rows, m.account, (m.acctNo || '').replace(/\D/g, '').slice(-4)) : null;
  } else if (m.kind === 'groups') {
    m.plans = m.groups.map(g => ({ account: g.account, rows: g.rows, plan: W.planImport(state, g.rows, g.account) }));
  }
}
function sheetImport() {
  const m = ui.imp; if (!m) return;
  let body = '', can = false, label = 'Import';
  const head = '<p class="small muted" style="margin-bottom:12px">' + esc(m.fileName) + ' \u00b7 ' + m.fileKind + '</p>';
  if (m.kind === 'backup' || m.kind === 'encrypted') {
    if (m.kind === 'encrypted') body = '<p class="muted" style="margin-bottom:10px">This backup is locked with a password.</p><label class="field"><span>Password</span><input id="bkpw" type="password" autocomplete="off"></label><p class="small bad" id="formerr" role="alert" hidden></p><div class="btn-row"><button class="btn primary" data-act="unlock-backup">Open backup</button><button class="btn" data-act="close-sheet">Cancel</button></div>';
    else { const s = m.data.state || {}, n = (s.tx || []).length; body = '<p>This backup has <b>' + n + ' payments</b> and ' + ((s.budgets || []).length) + ' budgets' + (m.data.exportedAt ? ', saved ' + esc(String(m.data.exportedAt).slice(0, 10)) : '') + '.</p><div class="btn-row" style="margin-top:14px"><button class="btn" data-act="restore-merge">Add missing payments</button><button class="btn danger" data-act="restore-replace">' + (ui.confirm === 'replace' ? 'Tap again to replace' : 'Replace everything') + '</button></div><button class="link" data-act="close-sheet" style="margin-top:8px">Cancel</button>'; }
    return U.openSheet('<h2>Restore a backup</h2>' + head + body);
  }
  if (m.kind === 'groups') {
    const add = m.plans.reduce((a, p) => a + p.plan.add.length, 0), mer = m.plans.reduce((a, p) => a + p.plan.merge.length, 0), dup = m.plans.reduce((a, p) => a + p.plan.dup, 0);
    body = '<p>' + m.plans.map(p => '<b>' + W.ACCOUNTS[p.account].name + '</b>: ' + p.rows.length + ' payments').join('<br>') + '</p><p class="small muted" style="margin-top:8px">' + add + ' new \u00b7 ' + mer + ' already seen on your phone \u00b7 ' + dup + ' already imported</p>';
    can = add + mer > 0; label = 'Import ' + (add + mer) + ' payments';
  } else {
    const r = m.res || {};
    if (!r.ok) body = notice('warn', 'Could not read this file', esc(r.message || 'No transactions found.'));
    else {
      const p = m.plan, rows = r.rows;
      body = '<div class="field-row"><label class="field"><span>Which account is this?</span><select data-chg="imp" data-k="account">' + (m.account ? '' : '<option value="">Choose\u2026</option>') + accountOptions(m.account) + '</select></label>' +
        (m.account === 'cba' ? '<label class="field"><span>Last 4 digits of the account</span><input data-chg="imp" data-k="acctNo" inputmode="numeric" maxlength="4" value="' + esc(m.acctNo || '') + '" placeholder="e.g. 6871"></label>' : '') + (m.kind === 'table' || m.kind === 'pdf' ? '<label class="field"><span>Spending shows as</span><select data-chg="imp" data-k="sign">' + [['auto', 'Detect for me'], ['neg', 'Negative numbers'], ['pos', 'Positive numbers']].map(a => '<option value="' + a[0] + '"' + (m.sign === a[0] ? ' selected' : '') + '>' + a[1] + '</option>').join('') + '</select></label>' : '') + '</div>' +
        '<div class="scroll-x" style="overflow-x:auto"><div class="list">' + rows.slice(0, 5).map(x => { const c = W.classify(x.merchant, x.bankCategory, state.rules); return '<div class="row" style="min-height:48px"><span class="mid"><div class="t">' + esc(x.merchant) + '</div><div class="s">' + W.dayLabel(x.date) + ' \u00b7 ' + (x.type === 'transfer' ? 'Transfer, not counted' : x.type === 'income' ? 'Money in' : W.catLabel(c.category)) + '</div></span><span class="amt num ' + (x.type === 'income' ? 'in' : '') + '">' + (x.type === 'income' ? '+' : '') + W.fmt(x.amount) + '</span></div>'; }).join('') + '</div></div>' +
        '<p class="small muted" style="margin:8px 0 12px">' + rows.length + ' payments found' + (r.skipped ? ', ' + r.skipped + ' rows skipped' : '') + '. Check that money out and money in look right.</p>' +
        (p ? '<div class="notice good">' + icon('check', 20) + '<div><b>' + p.add.length + ' new</b>' + p.merge.length + ' match payments already caught on your phone, ' + p.dup + ' were imported before.</div></div>' : (m.account ? '' : '<p class="small muted">Choose the account to see what will change.</p>'));
      can = !!p && p.add.length + p.merge.length > 0; label = p ? 'Import ' + (p.add.length + p.merge.length) + ' payments' : 'Import';
    }
    if (m.kind === 'pdf' && m.needsYear) body = '<label class="field"><span>Statement year</span><input data-chg="imp" data-k="year" inputmode="numeric" maxlength="4" value="' + esc(m.year) + '" placeholder="e.g. 2026"></label><p class="small muted" style="margin:-6px 0 12px">The dates in this PDF do not include the year.</p>' + body;
  }
  U.openSheet('<h2>Import payments</h2>' + head + body + '<div class="btn-row" style="margin-top:14px"><button class="btn primary" data-act="do-import"' + (can ? '' : ' disabled') + '>' + label + '</button><button class="btn" data-act="close-sheet">Cancel</button></div>');
}
async function handleFile(file) {
  if (!file) return;
  try {
    const r = await W.readImportFile(file);
    ui.imp = Object.assign({ fileName: file.name, sign: 'auto', account: '', year: String(new Date().getFullYear()) }, r);
    if (r.kind === 'table') ui.imp.account = guessAccount(file.name, r.table);
    if (r.kind === 'pdf') ui.imp.account = guessAccount(file.name, r.lines.slice(0, 20).map(l => [l]));
    if (r.kind === 'groups') ui.imp.groups = r.groups;
    impCompute(); sheetImport();
  } catch (e) { U.toast(e.message || 'Could not read that file.'); }
}
function doImport() {
  const m = ui.imp; if (!m) return;
  let added = 0, merged = 0, dup = 0, newest = '';
  const plans = m.kind === 'groups' ? m.plans.map(p => [p.account, p.plan, p.rows]) : [[m.account, m.plan, m.res.rows]];
  for (const [acc, plan, rows] of plans) { const r = W.applyImport(state, plan, acc, m.fileName, (m.acctNo || '').replace(/\D/g, '').slice(-4)); added += r.added; merged += r.merged; dup += r.dup; rows.forEach(x => { if (x.date > newest) newest = x.date; }); }
  const n = state.tx.length; flush(); U.closeSheet(); ui.imp = null;
  if (newest) ui.month = newest.slice(0, 7) > W.ym(today()) ? W.ym(today()) : newest.slice(0, 7);
  ui.view = 'overview'; ui.sub = null; ui.animate = true; render();
  U.toast('Added ' + added + ', matched ' + merged + ' with phone payments' + (dup ? ', skipped ' + dup + ' repeats' : ''));
}
async function restoreBackup(data, mode) {
  const s = data.state || {};
  if (mode === 'replace') { adopt(s); }
  else {
    /* Example payments go first. A statement payment that matches one the phone already caught is joined to it instead of being added twice. */
    state.tx = state.tx.filter(t => !t.sample); state.budgets = state.budgets.filter(b => !b.sample);
    const have = new Set(state.tx.map(t => t.id)), used = new Set(); let n = 0, joined = 0;
    (s.tx || []).forEach(t => {
      if (have.has(t.id)) return;
      if (t.statement && (t.type === 'expense' || t.type === 'refund')) {
        const near = state.tx.filter(x => !x.statement && !used.has(x.id) && x.type === t.type && x.amount === t.amount && W.accountsCompatible(x.account, t.account) && Math.abs(W.daysBetween(x.date, t.date)) <= 3);
        const hit = near.find(x => W.merchantsMatch(x.merchant, t.merchant)) || (near.length === 1 && Math.abs(W.daysBetween(near[0].date, t.date)) <= 2 ? near[0] : null);
        if (hit) { used.add(hit.id); hit.statement = true; hit.refs = (hit.refs || []).concat(t.refs || []); hit.postedDate = t.date; hit.desc = t.desc; hit.card = hit.card || t.card; if (t.acct) hit.acct = t.acct; hit.account = hit.account === 'other' ? t.account : hit.account; if (!hit.sources.includes('Statement')) hit.sources.push('Statement'); if (!hit.catLocked) hit.category = t.category; joined++; return; }
      }
      if (t.statement) {                                      // the same statement line imported earlier under the wrong account: correct it instead of adding it twice
        const dupe = state.tx.find(x => x.statement && !used.has(x.id) && x.account !== t.account && x.date === t.date && x.amount === t.amount && x.type === t.type && W.merchantKey(x.merchant) === W.merchantKey(t.merchant));
        if (dupe) { used.add(dupe.id); dupe.account = t.account; dupe.acct = t.acct; dupe.card = t.card || dupe.card; dupe.refs = (t.refs || []).concat(dupe.refs || []); if (!dupe.catLocked) dupe.category = t.category; joined++; return; }
      }
      state.tx.push(t); n++;
    }); Object.assign(state.rules, s.rules || {}); state.cardHolders = Object.assign({}, s.cardHolders || {}, state.cardHolders || {}); U.holders = state.cardHolders; (s.tx || []).forEach(t => { const x = state.tx.find(y => y.id === t.id); if (x && !x.card && t.card) x.card = t.card; }); (s.budgets || []).forEach(b => { if (!state.budgets.some(x => x.id === b.id)) state.budgets.push(b); }); U.toast(n + ' payments added' + (joined ? ', ' + joined + ' matched with payments already on your phone' : '')); }
  flush(); U.closeSheet(); ui.imp = null; ui.confirm = null; ui.sub = null; render();
}

/* ---------- sample data ---------- */
function rng(a) { return () => { a |= 0; a = a + 0x6D2B79F5 | 0; let t = Math.imul(a ^ a >>> 15, 1 | a); t = t + Math.imul(t ^ t >>> 7, 61 | t) ^ t; return ((t ^ t >>> 14) >>> 0) / 4294967296; }; }
function loadSample() {
  const td = today(), cur = W.ym(td), dnum = +td.slice(8, 10), r = rng(11), out = [];
  const money = (lo, hi) => Math.round((lo + r() * (hi - lo)) * 100);
  for (let k = 3; k >= 0; k--) {
    const ym = W.addMonths(cur, -k), last = k === 0 ? dnum : W.daysInMonth(ym);
    const add = (d, merchant, amount, o) => { if (d > last || d < 1) return; out.push(W.makeTx(Object.assign({ id: 'x:' + out.length, date: ym + '-' + W.pad(d), merchant, amount, account: 'cba', source: 'Sample', sources: ['Sample'], sample: true }, o), {})); };
    add(1, 'Real Estate Rent', 185000); add(8, 'Origin Energy', 19800 + k * 1300); add(12, 'Telstra', 8500); add(15, 'RACQ Insurance', 14200);
    add(5, 'Netflix.com', k === 0 ? 2299 : 1699, { account: 'nab' }); add(9, 'Spotify', 1399, { account: 'nab' });
    add(5, 'Salary Acme Pty Ltd', 340000, { type: 'income' }); add(19, 'Salary Acme Pty Ltd', 340000, { type: 'income' });
    [3, 7, 12, 17, 22, 27].forEach(d => add(d, d % 2 ? 'Woolworths' : 'Coles', money(55, 150), { account: d % 2 ? 'nab' : 'cba' }));
    [4, 11, 18, 25].forEach(d => add(d, 'Uber Eats', money(24, 58), { account: 'nab' }));
    [2, 6, 10, 14, 21, 26].forEach(d => add(d, 'The Bread Cafe', money(6, 19), { account: 'cba' }));
    [6, 20].forEach(d => add(d, 'Translink Go Card', 4000)); [10, 24].forEach(d => add(d, 'BP Service Station', money(68, 96), { account: 'nab' }));
    add(13, 'Kmart', money(25, 85), { account: 'nab' }); add(21, 'Amazon AU Marketplace', money(18, 120), { account: 'nab' }); add(16, 'TerryWhite Chemist', money(12, 44)); add(23, 'Event Cinemas', money(24, 46), { account: 'nab' });
    if (k > 0) add(28, 'Credit Card Repayment Thank You', 90000, { type: 'transfer' });
  }
  const back = n => W.addDays(td, -n);
  out.push(W.makeTx({ id: 'x:big', date: back(3), merchant: 'Bunnings', amount: 42000, account: 'nab', source: 'Sample', sources: ['Sample'], sample: true }, {}));
  out.push(W.makeTx({ id: 'x:review', date: back(1), merchant: 'SQ *Market Stall', amount: 1850, account: 'nab', source: 'Google Wallet', sources: ['Google Wallet', 'NAB'], sample: true }, {}));
  state.tx.push.apply(state.tx, out);
  [['Groceries', 90000, 'all'], ['Dining & takeaway', 28000, 'all'], ['Shopping', 30000, 'nab'], ['Entertainment', 8000, 'all'], ['Fuel', 25000, 'all']].forEach((b, i) => state.budgets.push({ id: 'xb' + i, category: b[0], limit: b[1], scope: b[2], warn: 80, sample: true }));
  flush(); ui.view = 'overview'; ui.animate = true; render(); U.toast('Sample data added. Remove it any time in More.');
}
function removeSample() { state.tx = state.tx.filter(t => !t.sample); state.budgets = state.budgets.filter(b => !b.sample); flush(); render(); U.toast('Sample data removed'); }

/* ---------- back, navigation and render ---------- */
window.__onBack = function () {
  if (U.sheetOpen()) { U.closeSheet(); ui.confirm = null; return true; }
  if (ui.sub) { ui.sub = null; render(); return true; }
  if (ui.view !== 'overview') { ui.view = 'overview'; ui.animate = true; render(); return true; }
  return false;
};
function navHtml() {
  const rev = W.needsReview(state).length;
  const items = [['overview', 'home', 'Overview'], ['transactions', 'list', 'Payments'], ['budgets', 'target', 'Budgets'], ['insights', 'bulb', 'Insights'], ['more', 'more', 'More']];
  return '<nav class="nav" aria-label="Main"><div class="nav-in">' + items.map(i => '<button data-act="nav" data-view="' + i[0] + '"' + (ui.view === i[0] && !ui.sub ? ' aria-current="page"' : '') + '>' + icon(i[1], 24) + i[2] + (i[0] === 'transactions' && rev ? '<span class="badge">' + rev + '</span>' : '') + '</button>').join('') + '</div></nav>';
}
function render() {
  applyTheme();
  const view = ui.sub ? subView() : { overview: viewOverview, transactions: viewTransactions, budgets: viewBudgets, insights: viewInsights, more: viewMore }[ui.view]();
  const fab = !ui.sub && (ui.view === 'overview' || ui.view === 'transactions') ? '<button class="fab" data-act="add-tx" aria-label="Add a payment">' + icon('plus', 26) + '</button>' : '';
  $('app').innerHTML = '<div class="' + (ui.animate ? 'view-enter' : '') + '" style="display:flex;flex-direction:column;flex:1">' + view + '</div>' + navHtml() + fab;
  ui.animate = false;
  const h = $('heroAmt'); if (h) { const to = W.monthStats(state, ui.month, ui.acct).spent; U.countUp(h, to, 650); ui.heroFrom = to; }
}
function go(view, sub) { ui.view = view; ui.sub = sub || null; ui.animate = true; U.closeSheet(); render(); window.scrollTo(0, 0); }

/* ---------- events ---------- */
function formErr(msg) { const e = $('formerr'); if (e) { e.textContent = msg; e.hidden = false; } }
document.addEventListener('click', ev => {
  const el = ev.target.closest('[data-act]'); if (!el || el.tagName === 'FORM') return;
  const a = el.dataset.act, d = el.dataset;
  switch (a) {
    case 'nav': if (d.view === 'transactions' && ui.view !== 'transactions') { ui.tx = { q: '', cat: '', acct: '', month: '', ids: null, limit: 80 }; } go(d.view); break;
    case 'back': ui.sub = null; render(); break;
    case 'sub': go(ui.view, d.sub); break;
    case 'mprev': ui.month = W.addMonths(ui.month, -1); render(); break;
    case 'mnext': if (ui.month < W.ym(today())) { ui.month = W.addMonths(ui.month, 1); render(); } break;
    case 'month': ui.month = d.ym; render(); break;
    case 'acct': ui.acct = d.acct; render(); break;
    case 'cat': ui.tx = { q: '', cat: d.cat, acct: ui.acct === 'all' ? '' : ui.acct, month: ui.month, ids: null, limit: 80 }; go('transactions'); break;
    case 'clear-cat': ui.tx.cat = ''; render(); break;
    case 'clear-ids': ui.tx.ids = null; render(); break;
    case 'more-tx': ui.tx.limit += 120; $('txlist').innerHTML = txListHtml(); break;
    case 'tx': sheetTx(d.id); break;
    case 'add-tx': sheetTx(null); break;
    case 'del-tx': if (el.dataset.sure) { state.tx = state.tx.filter(t => t.id !== d.id); flush(); U.closeSheet(); render(); U.toast('Payment deleted'); } else { el.dataset.sure = '1'; el.textContent = 'Tap again to delete'; } break;
    case 'close-sheet': U.closeSheet(); ui.confirm = null; break;
    case 'goto-budgets': go('budgets'); break;
    case 'add-budget': sheetBudget(null); break;
    case 'edit-budget': sheetBudget(d.id); break;
    case 'del-budget': if (el.dataset.sure) { state.budgets = state.budgets.filter(b => b.id !== d.id); flush(); U.closeSheet(); render(); U.toast('Budget deleted'); } else { el.dataset.sure = '1'; el.textContent = 'Tap again to delete'; } break;
    case 'instab': ui.insTab = d.tab; render(); break;
    case 'ask-ex': ui.ask = { q: d.q, res: W.ask(state, d.q, today()) }; render(); break;
    case 'ask-show': ui.tx = { q: '', cat: '', acct: '', month: '', ids: ui.ask.res.rows.map(t => t.id), limit: 80 }; go('transactions'); break;
    case 'tip': { const t = W.insights(state, today()).find(x => x.id === d.id); if (!t) break; if (t.txId) sheetTx(t.txId); else if (t.recurring) sheetRec(t.recurring); else if (t.cat) { ui.tx = { q: '', cat: t.cat, acct: '', month: W.ym(today()), ids: null, limit: 80 }; go('transactions'); } else if (d.id === 'review') { ui.tx = { q: '', cat: W.REVIEW, acct: '', month: '', ids: null, limit: 80 }; go('transactions'); } break; }
    case 'rec': sheetRec(d.key); break;
    case 'rec-no': state.dismissed.push(d.key); flush(); U.closeSheet(); render(); U.toast('Okay, it will not be listed as repeating'); break;
    case 'theme': state.prefs.theme = d.t; flush(); render(); break;
    case 'customise': sheetCustomise(); break;
    case 'cust-up': case 'cust-down': { const c = state.prefs.cards, i = c.indexOf(d.k), j = a === 'cust-up' ? i - 1 : i + 1; if (j >= 0 && j < c.length) { [c[i], c[j]] = [c[j], c[i]]; flush(); sheetCustomise(); render(); } break; }
    case 'pick-file': $('file').click(); break;
    case 'do-import': doImport(); break;
    case 'restore-merge': restoreBackup(ui.imp.data, 'merge'); break;
    case 'restore-replace': if (ui.confirm === 'replace') restoreBackup(ui.imp.data, 'replace'); else { ui.confirm = 'replace'; el.textContent = 'Tap again to replace'; } break;
    case 'unlock-backup': (async () => { try { const data = await W.decryptBackup(ui.imp.data, $('bkpw').value); ui.imp = Object.assign(ui.imp, { kind: 'backup', data }); sheetImport(); } catch (e) { formErr(e.message); } })(); break;
    case 'restore-auto': { const raw = nat('restoreBackup', d.name); if (raw) { try { adopt(JSON.parse(raw)); flush(); ui.sub = null; render(); U.toast('Backup restored'); } catch (e) { U.toast('That copy could not be read'); } } break; }
    case 'del-rule': delete state.rules[d.key]; flush(); render(); break;
    case 'load-sample': loadSample(); break;
    case 'remove-sample': removeSample(); break;
    case 'open-listener': nat('openListenerSettings'); break;
    case 'open-appinfo': nat('openAppSettings'); break;
    case 'allow-alerts': nat('requestNotificationPermission'); setTimeout(refreshStatus, 1500); break;
  }
});
document.addEventListener('change', ev => {
  const el = ev.target, k = el.dataset && el.dataset.chg; if (!k) return;
  if (k === 'quickcat' && el.value) { W.learnCategory(state, el.dataset.id, el.value, true); flush(); render(); U.toast('Saved. I will remember this shop.'); }
  else if (k === 'txf') { ui.tx[el.dataset.k] = el.value; ui.tx.limit = 80; render(); }
  else if (k === 'imp') { ui.imp[el.dataset.k] = el.value; impCompute(); sheetImport(); }
  else if (k === 'cust') { const h = state.prefs.hidden, key = el.dataset.k, i = h.indexOf(key); if (el.checked && i >= 0) h.splice(i, 1); else if (!el.checked && i < 0) h.push(key); flush(); render(); }
  else if (k === 'sec') { nat(el.dataset.k === 'lock' ? 'setLock' : 'setSecure', el.checked); }
});
document.addEventListener('input', ev => { if (ev.target.id === 'txq') { ui.tx.q = ev.target.value; ui.tx.limit = 80; $('txlist').innerHTML = txListHtml(); } });
document.addEventListener('submit', ev => {
  ev.preventDefault(); const f = ev.target, a = f.dataset.act;
  if (a === 'save-tx') {
    const e = f.elements, cents = W.parseMoney(e.amount.value), date = W.parseDate(e.date.value), merchant = e.merchant.value.trim();
    if (!cents || cents <= 0) return formErr('Enter an amount, like 12.50');
    if (!date) return formErr('Choose a date.'); if (!merchant) return formErr('Enter the shop or a description.');
    const id = f.dataset.id, t = id ? state.tx.find(x => x.id === id) : null, type = e.type.value;
    if (t) {
      const catChanged = e.category.value !== t.category;
      Object.assign(t, { amount: Math.abs(cents), date, merchant, type, account: e.account.value, note: e.note.value.trim() });
      if (catChanged) W.learnCategory(state, t.id, e.category.value, !!(e.similar && e.similar.checked));
    } else {
      const nt = W.makeTx({ date, merchant, amount: cents, type, category: type === 'expense' || type === 'refund' ? e.category.value : 'Other', account: e.account.value, note: e.note.value.trim(), source: 'Manual', sources: ['Manual'] }, state.rules);
      nt.category = e.category.value || nt.category; state.tx.push(nt);
      if (date.slice(0, 7) <= W.ym(today())) ui.month = date.slice(0, 7);
    }
    flush(); U.closeSheet(); render(); U.toast('Saved');
  } else if (a === 'save-budget') {
    const e = f.elements, limit = W.parseMoney(e.limit.value);
    if (!limit || limit <= 0) return formErr('Enter a monthly limit, like 400');
    const category = e.category.value, scope = e.scope.value, warn = +e.warn.value, id = f.dataset.id;
    if (state.budgets.some(b => b.id !== id && b.category === category && b.scope === scope)) return formErr('You already have a budget for this category and account.');
    if (id) Object.assign(state.budgets.find(b => b.id === id), { category, scope, limit: Math.abs(limit), warn, sample: false });
    else state.budgets.push({ id: 'b' + W.uid(), category, scope, limit: Math.abs(limit), warn });
    state.prefs.warn = warn; flush(); U.closeSheet(); render(); U.toast('Budget saved');
  } else if (a === 'ask-form') { const q = $('askq').value; ui.ask = { q, res: W.ask(state, q, today()) }; render(); }
  else if (a === 'export-form') exportBackup($('bkpass').value);
});
async function exportBackup(pass) {
  try {
    let json = JSON.stringify({ format: W.BACKUP_FORMAT, exportedAt: new Date().toISOString(), state });
    if (pass) json = await W.encryptBackup(json, pass);
    const name = 'cezars-wallet-backup-' + today() + (pass ? '-locked' : '') + '.json';
    if (A) { const ok = A.saveFile(name, 'application/json', btoa(unescape(encodeURIComponent(json)))); if (ok === false) U.toast('Could not start saving'); }
    else if (window.claude && window.claude.use) {            // the hosted web copy saves through the page's download permission
      const dl = await window.claude.use('downloads');
      if (!dl) { U.toast('Saving files is not available in this view'); return; }
      try { await dl.save({ filename: name, data: json }); U.toast('Backup saved'); } catch (e) { if (!e || e.code !== 'declined') U.toast('Backup was not saved'); }
    }
    else { const a = document.createElement('a'); a.href = URL.createObjectURL(new Blob([json], { type: 'application/json' })); a.download = name; a.click(); }
  } catch (e) { U.toast('Backup failed: ' + e.message); }
}
window.__fileSaved = ok => U.toast(ok ? 'Backup saved' : 'Backup was not saved');
$('file').addEventListener('change', e => { const f = e.target.files[0]; e.target.value = ''; handleFile(f); });

/* ---------- start ---------- */
window.__walletDebug = { state: () => state, ui, render, loadSample, flush, adopt, restoreBackup };
loadState(); render(); pullEvents();
})();
