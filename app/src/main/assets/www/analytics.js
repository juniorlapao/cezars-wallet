/* Cezar's Wallet - numbers behind the screens: month totals, budgets, bills, forecast, tips, questions. */
(function (root) {
'use strict';
const W = root.W = root.W || {};

const sum = a => a.reduce((x, y) => x + y, 0);
const median = a => { if (!a.length) return 0; const s = a.slice().sort((x, y) => x - y), m = s.length >> 1; return s.length % 2 ? s[m] : Math.round((s[m - 1] + s[m]) / 2); };
W.median = median;
W.sortTx = (a, b) => (a.date < b.date ? 1 : a.date > b.date ? -1 : (b.ts || 0) - (a.ts || 0) || (a.id < b.id ? 1 : -1));
const inAcct = (t, acct) => !acct || acct === 'all' || t.account === acct;

W.monthTx = (state, ym, acct) => state.tx.filter(t => t.date.slice(0, 7) === ym && inAcct(t, acct));
W.monthStats = function (state, ym, acct) {
  const txs = W.monthTx(state, ym, acct), byCat = {}, byDay = {};
  let spent = 0, income = 0;
  for (const t of txs) {
    const s = W.spend(t);
    if (s) { spent += s; byCat[t.category] = (byCat[t.category] || 0) + s; byDay[t.date] = (byDay[t.date] || 0) + s; }
    income += W.moneyIn(t);
  }
  for (const k of Object.keys(byCat)) if (byCat[k] <= 0) delete byCat[k];
  return { ym, spent, income, byCat, byDay, count: txs.length, txs };
};
W.categoryRows = (stats) => Object.keys(stats.byCat).map(c => ({ cat: c, amount: stats.byCat[c], pct: stats.spent > 0 ? stats.byCat[c] / stats.spent : 0 })).sort((a, b) => b.amount - a.amount);
W.trend = (state, endYm, n, acct) => { const out = []; for (let i = n - 1; i >= 0; i--) { const ym = W.addMonths(endYm, -i); out.push({ ym, spent: W.monthStats(state, ym, acct).spent }); } return out; };
W.accountStats = (state, ym) => ['nab', 'cba', 'other'].map(a => { const s = W.monthStats(state, ym, a); return { account: a, spent: s.spent, income: s.income, count: s.count }; });
W.needsReview = state => state.tx.filter(t => t.category === W.REVIEW && (t.type === 'expense' || t.type === 'refund')).sort(W.sortTx);

/* ---------- budgets ---------- */
const scopeOk = (b, t) => b.scope === 'all' || b.scope === t.account;
W.budgetProgress = function (state, ym, today) {
  const month = W.ym(today), cur = ym === month;
  const dayNum = +today.slice(8, 10), daysLeft = cur ? W.daysInMonth(ym) - dayNum + 1 : 0;
  const txs = W.monthTx(state, ym);
  return state.budgets.map(b => {
    const spent = Math.max(0, sum(txs.filter(t => t.category === b.category && scopeOk(b, t)).map(W.spend)));
    const pct = b.limit > 0 ? spent / b.limit * 100 : 0, remaining = b.limit - spent, warn = b.warn || 80;
    return { budget: b, spent, limit: b.limit, pct, remaining, status: pct >= 100 ? 'over' : pct >= warn ? 'warn' : 'ok', perDay: cur && remaining > 0 && daysLeft ? Math.floor(remaining / daysLeft) : 0, daysLeft };
  }).sort((a, b) => b.pct - a.pct);
};
W.budgetTotals = function (state, ym, today) {
  const rows = W.budgetProgress(state, ym, today);
  const limit = sum(rows.map(r => r.limit)), spent = sum(rows.map(r => r.spent)), remaining = limit - spent;
  const daysLeft = rows.length ? rows[0].daysLeft : 0;
  return { rows, limit, spent, remaining, perDay: daysLeft && remaining > 0 ? Math.floor(remaining / daysLeft) : 0, daysLeft };
};

/* ---------- repeating payments ---------- */
const CADENCES = [
  { name: 'Weekly', days: 7, tol: 2 }, { name: 'Fortnightly', days: 14, tol: 3 }, { name: 'Monthly', days: 30.4, tol: 5 },
  { name: 'Quarterly', days: 91, tol: 9 }, { name: 'Yearly', days: 365, tol: 14 }
];
const LOOSE = ['Bills & utilities', 'Debt & tax', 'Housing', 'Insurance', 'Education'];   // amounts that change a little each time
const VARIABLE = ['Groceries', 'Dining & takeaway', 'Fuel', 'Transport', 'Shopping'];
const addCadence = (date, c) => c.name === 'Monthly' ? W.addMonthsDay(date, 1) : c.name === 'Quarterly' ? W.addMonthsDay(date, 3) : c.name === 'Yearly' ? W.addMonthsDay(date, 12) : W.addDays(date, c.days);
W.addMonthsDay = (date, n) => {
  const ym = W.addMonths(date.slice(0, 7), n), day = Math.min(+date.slice(8, 10), W.daysInMonth(ym));
  return ym + '-' + W.pad(day);
};
/* Same as merchantKey, but all the mortgage transfer wordings count as one payment. */
W.recKey = m => /suncorp/i.test(m) ? 'suncorp mortgage' : W.merchantKey(m);
W.detectRecurring = function (state, today) {
  const groups = {};
  for (const t of state.tx) { if (t.type !== 'expense') continue; const k = W.recKey(t.merchant); if (k) (groups[k] = groups[k] || []).push(t); }
  const out = [];
  for (const k of Object.keys(groups)) {
    if ((state.dismissed || []).includes(k)) continue;
    if (groups[k].every(t => t.category === 'Fees & interest' && !/annual fee/i.test(t.merchant))) continue;
    const list = groups[k].sort((a, b) => (a.date < b.date ? -1 : 1)), dates = [...new Set(list.map(t => t.date))].slice(-8);
    if (dates.length < 3) continue;
    const gaps = []; for (let i = 1; i < dates.length; i++) gaps.push(W.daysBetween(dates[i - 1], dates[i]));
    let best = null, bestFrac = 0;
    for (const c of CADENCES) {
      const ok = gaps.filter(g => Math.abs(g - c.days) <= c.tol).length, frac = ok / gaps.length;
      if (ok >= 2 && frac > bestFrac) { best = c; bestFrac = frac; }
    }
    if (!best || bestFrac < 0.6) continue;
    const last = list[list.length - 1], amounts = list.slice(-4).map(t => t.amount);
    const med = median(amounts), spread = med ? (Math.max(...amounts) - Math.min(...amounts)) / med : 1;
    const earlier = list.slice(0, -1).slice(-4).map(t => t.amount), prev = median(earlier);
    const earlierSpread = earlier.length ? (Math.max(...earlier) - Math.min(...earlier)) / (prev || 1) : 1;
    const priceStep = earlier.length >= 2 && earlierSpread <= 0.03 && last.amount > prev * 1.03 && last.amount <= prev * 2;   // a steady price that went up once
    const cat = last.category, variable = VARIABLE.includes(cat);
    const steady = list.length >= 3 && Math.abs(list[list.length - 1].amount - list[list.length - 2].amount) <= list[list.length - 1].amount * 0.03;   // the price settled at a new amount
    if (!priceStep && !steady && cat !== 'Debt & tax' && (variable ? spread > 0.02 : spread > (LOOSE.includes(cat) ? 0.9 : 0.35))) continue;
    let next = addCadence(last.date, best);
    while (W.daysBetween(next, today) > best.tol + 2 && W.daysBetween(next, today) < best.days * 1.5) next = addCadence(next, best);
    const overdue = W.daysBetween(next, today);
    if (overdue > best.days * 1.5) continue;                                       // stopped paying: not active any more
    const change = priceStep ? { from: prev, to: last.amount, pct: (last.amount - prev) / prev * 100 } : null;
    const perMonth = Math.round(best.name === 'Weekly' ? last.amount * 52 / 12 : best.name === 'Fortnightly' ? last.amount * 26 / 12 : best.name === 'Monthly' ? last.amount : best.name === 'Quarterly' ? last.amount / 3 : last.amount / 12);
    const subscription = cat === 'Subscriptions' || ((best.name === 'Monthly' || best.name === 'Yearly') && last.amount <= 10000 && !['Bills & utilities', 'Housing', 'Insurance', 'Kids & family'].includes(cat) && last.amount < 5000);
    out.push({ key: k, merchant: last.merchant, category: cat, cadence: best.name, days: best.days, amount: last.amount, lastDate: last.date, next, count: list.length, change, perMonth, annual: perMonth * 12, kind: subscription ? 'subscription' : 'bill', daysUntil: W.daysBetween(today, next), account: last.account });
  }
  return out.sort((a, b) => a.daysUntil - b.daysUntil);
};
/* Groups for the Recurring payments screen. First match wins. */
W.REC_GROUPS = [
  { id: 'instal', name: 'Zip, Afterpay and tax', test: r => r.category === 'Debt & tax' },
  { id: 'phone', name: 'Phone and internet', test: r => /vodafone|aldi mobile|telecom|telstra|optus|\bnbn\b|internet|more au/i.test(r.merchant) },
  { id: 'home', name: 'Electricity, water and rates', test: r => /energy|water|council|electric|agl|origin|gas|waste/i.test(r.merchant) },
  { id: 'mortgage', name: 'Mortgage and home', test: r => r.category === 'Housing' },
  { id: 'insure', name: 'Insurance', test: r => r.category === 'Insurance' },
  { id: 'subs', name: 'Subscriptions', test: r => r.kind === 'subscription' || r.category === 'Subscriptions' },
  { id: 'kids', name: 'Kids and school', test: r => r.category === 'Education' || r.category === 'Kids & family' },
  { id: 'other', name: 'Other regular bills', test: () => true }
];
W.recurringGroups = function (state, today) {
  const all = W.detectRecurring(state, today).sort((a, b) => b.perMonth - a.perMonth), out = [];
  for (const g of W.REC_GROUPS) out.push({ id: g.id, name: g.name, items: [] });
  for (const r of all) { const i = W.REC_GROUPS.findIndex(g => g.test(r)); out[i].items.push(r); }
  const groups = out.filter(g => g.items.length).map(g => Object.assign(g, { perMonth: g.items.reduce((s, r) => s + r.perMonth, 0) }));
  return { groups, perMonth: groups.reduce((s, g) => s + g.perMonth, 0), count: all.length, soon: all.filter(r => r.daysUntil >= 0 && r.daysUntil <= 7) };
};
W.upcoming = (state, today, withinDays) => W.detectRecurring(state, today).filter(r => r.daysUntil >= -3 && r.daysUntil <= withinDays);

/* ---------- forecast ---------- */
W.forecast = function (state, today, acct) {
  const ym = W.ym(today), stats = W.monthStats(state, ym, acct), day = +today.slice(8, 10), dim = W.daysInMonth(ym), left = dim - day;
  const rec = W.detectRecurring(state, today), recKeys = new Set(rec.map(r => r.key));
  const variable = sum(stats.txs.filter(t => !recKeys.has(W.recKey(t.merchant))).map(W.spend));
  const end = ym + '-' + W.pad(dim);
  const due = rec.filter(r => inAcct(r, acct) && r.next > today && r.next <= end && r.lastDate.slice(0, 7) !== ym);
  const recurringLeft = sum(due.map(r => r.amount)), runRate = Math.max(0, variable) / Math.max(1, day);
  return { spent: stats.spent, predicted: Math.round(stats.spent + recurringLeft + runRate * left), recurringLeft, runRate: Math.round(runRate), daysLeft: left, due };
};

/* ---------- unusual spending ---------- */
W.unusual = function (state, today, withinDays) {
  const out = [], from = W.addDays(today, -(withinDays || 21));
  const exp = state.tx.filter(t => t.type === 'expense');
  for (const t of exp) {
    if (t.date < from || t.amount < 2000) continue;
    const key = W.merchantKey(t.merchant);
    const hist = exp.filter(x => x !== t && x.date < t.date && W.merchantKey(x.merchant) === key).map(x => x.amount);
    if (hist.length >= 4) {
      const mean = sum(hist) / hist.length, sd = Math.sqrt(sum(hist.map(h => (h - mean) ** 2)) / hist.length);
      if (t.amount > mean + 2.5 * sd && t.amount > mean * 1.5) { out.push({ tx: t, reason: 'much more than your usual ' + W.fmt0(Math.round(mean)) + ' here', typical: Math.round(mean) }); continue; }
    }
    const catHist = exp.filter(x => x !== t && x.date < t.date && x.category === t.category).map(x => x.amount);
    if (!hist.length && catHist.length >= 8 && t.amount >= 10000 && t.amount > 3 * median(catHist)) out.push({ tx: t, reason: 'a first purchase here, and about ' + Math.round(t.amount / median(catHist)) + 'x a typical ' + t.category.toLowerCase() + ' payment', typical: median(catHist) });
  }
  return out.sort((a, b) => b.tx.amount - a.tx.amount);
};

/* ---------- tips and savings ---------- */
const TRIM = { 'Dining & takeaway': 0.15, 'Entertainment': 0.10, 'Shopping': 0.10 };
W.avgMonthly = function (state, today, months) {
  const cur = W.ym(today), res = {}; let used = 0;
  for (let i = 1; i <= months; i++) {
    const ym = W.addMonths(cur, -i), s = W.monthStats(state, ym);
    if (!s.count) continue; used++;
    for (const c of Object.keys(s.byCat)) res[c] = (res[c] || 0) + s.byCat[c];
  }
  for (const c of Object.keys(res)) res[c] = Math.round(res[c] / Math.max(1, used));
  return { avg: res, months: used };
};
W.savings = function (state, today) {
  const { avg, months } = W.avgMonthly(state, today, 3), ideas = [];
  if (months >= 1) for (const c of Object.keys(TRIM)) {
    const monthly = avg[c] || 0, cut = Math.round(monthly * TRIM[c]);
    if (monthly >= 5000 && cut >= 500) ideas.push({ id: 'trim-' + c, title: 'Trim ' + c.toLowerCase() + ' by ' + Math.round(TRIM[c] * 100) + '%', body: 'You spend about ' + W.fmt0(monthly) + ' a month on ' + c.toLowerCase() + '. A ' + Math.round(TRIM[c] * 100) + '% cut is a realistic small change.', annual: cut * 12, cat: c });
  }
  const subs = W.detectRecurring(state, today).filter(r => r.kind === 'subscription');
  if (subs.length >= 3) {
    const sorted = subs.slice().sort((a, b) => a.perMonth - b.perMonth), pick = sorted[Math.floor(sorted.length / 2)];
    ideas.push({ id: 'subs', title: 'Review your ' + subs.length + ' subscriptions', body: 'They cost about ' + W.fmt0(sum(subs.map(s => s.perMonth))) + ' a month. Cancelling just one you rarely use, like a typical one at ' + W.fmt0(pick.perMonth) + ' a month, adds up.', annual: pick.perMonth * 12 });
  }
  ideas.sort((a, b) => b.annual - a.annual);
  return { ideas: ideas.slice(0, 4), annual: sum(ideas.slice(0, 4).map(i => i.annual)) };
};

W.insights = function (state, today) {
  const ym = W.ym(today), prev = W.addMonths(ym, -1), cur = W.monthStats(state, ym), list = [];
  if (!state.tx.length) return list;
  for (const r of W.budgetProgress(state, ym, today)) {
    if (r.status === 'over') list.push({ id: 'over-' + r.budget.id, level: 'alert', title: W.catLabel(r.budget.category) + ' is over budget', body: 'You have spent ' + W.fmt0(r.spent) + ' of ' + W.fmt0(r.limit) + '.', cat: r.budget.category });
    else if (r.status === 'warn') list.push({ id: 'warn-' + r.budget.id, level: 'warn', title: W.catLabel(r.budget.category) + ' is at ' + Math.round(r.pct) + '%', body: W.fmt0(Math.max(0, r.remaining)) + ' left' + (r.perDay ? ', about ' + W.fmt0(r.perDay) + ' a day.' : '.'), cat: r.budget.category });
  }
  const rows = W.categoryRows(cur);
  if (rows.length && cur.spent > 0) list.push({ id: 'top', level: 'info', title: 'Most of your money goes to ' + W.catLabel(rows[0].cat).toLowerCase(), body: W.fmt0(rows[0].amount) + ' so far this month, ' + Math.round(rows[0].pct * 100) + '% of your spending.', cat: rows[0].cat });
  const { avg, months } = W.avgMonthly(state, today, 3);
  if (months >= 2) {
    const dayNum = +today.slice(8, 10), dim = W.daysInMonth(ym), frac = dayNum / dim;
    for (const c of rows) {
      const base = avg[c.cat] || 0;
      if (base >= 5000 && dayNum >= 7 && c.amount > base * Math.max(frac, 0.3) * 1.35 && c.amount - base * frac > 3000) list.push({ id: 'pace-' + c.cat, level: 'warn', title: W.catLabel(c.cat) + ' is running high', body: W.fmt0(c.amount) + ' so far, compared with about ' + W.fmt0(base) + ' in a normal full month.', cat: c.cat });
    }
  }
  /* a category that keeps climbing: higher than the month before, which was higher than the one before that */
  const m1 = W.addMonths(ym, -1), m2 = W.addMonths(ym, -2), s1 = W.monthStats(state, m1), s2 = W.monthStats(state, m2);
  for (const c of Object.keys(s1.byCat)) {
    const a1 = s1.byCat[c] || 0, a2 = s2.byCat[c] || 0;
    if (c === 'Other' || c === W.REVIEW || a2 < 5000 || a1 < a2 * 1.2 || a1 - a2 < 3000) continue;
    const now = cur.byCat[c] || 0, frac = Math.max(0.3, (+today.slice(8, 10)) / W.daysInMonth(ym));
    if (now >= a1 * frac * 0.9) list.push({ id: 'trend-' + c, level: 'warn', title: W.catLabel(c) + ' keeps going up', body: W.fmt0(a2) + ' in ' + W.monthLabel(m2, true) + ', ' + W.fmt0(a1) + ' in ' + W.monthLabel(m1, true) + ', and ' + W.fmt0(now) + ' so far this month.', cat: c });
  }
  /* plain-words summaries for the shops you use most this month */
  const byShop = {};
  for (const t of cur.txs) if (t.type === 'expense' && t.category !== 'Housing' && t.category !== 'Debt & tax') { const k = W.recKey(t.merchant), e = byShop[k] || (byShop[k] = { name: t.merchant.replace(/\s*\(.*$/, ''), total: 0, n: 0, k }); e.total += t.amount; e.n++; }
  const lastShop = {}; for (const t of s1.txs) if (t.type === 'expense') lastShop[W.recKey(t.merchant)] = (lastShop[W.recKey(t.merchant)] || 0) + t.amount;
  Object.values(byShop).filter(e => e.n >= 2 && e.total >= 5000).sort((a, b) => b.total - a.total).slice(0, 3).forEach(e => {
    const was = lastShop[e.k] || 0, cmp = was ? (e.total > was * 1.1 ? ', more than the ' + W.fmt0(was) + ' last month' : e.total < was * 0.9 ? ', less than the ' + W.fmt0(was) + ' last month' : ', about the same as last month') : '';
    list.push({ id: 'shop-' + e.k, level: 'info', title: 'You have spent ' + W.fmt0(e.total) + ' on ' + e.name + ' this month', body: e.n + ' payments so far' + cmp + '.' });
  });
  for (const u of W.unusual(state, today, 14).slice(0, 3)) list.push({ id: 'unusual-' + u.tx.id, level: 'warn', title: 'Unusual: ' + u.tx.merchant + ' ' + W.fmt(u.tx.amount), body: 'That is ' + u.reason + '.', txId: u.tx.id });
  for (const r of W.detectRecurring(state, today)) if (r.change) list.push({ id: 'price-' + r.key, level: 'warn', title: r.merchant + ' went up', body: 'It was ' + W.fmt(r.change.from) + ' and is now ' + W.fmt(r.change.to) + ' (+' + r.change.pct.toFixed(0) + '%). That is about ' + W.fmt0((r.change.to - r.change.from) * (r.perMonth / r.amount) * 12) + ' more a year.', recurring: r.key });
  const review = W.needsReview(state).length;
  if (review) list.push({ id: 'review', level: 'info', title: review + ' payment' + (review === 1 ? '' : 's') + ' need a category', body: 'Pick one once and the app remembers it for next time.' });
  const order = { alert: 0, warn: 1, info: 2, tip: 3 };
  return list.sort((a, b) => order[a.level] - order[b.level]);
};

/* ---------- weekly and monthly summary ---------- */
W.summary = function (state, kind, today) {
  let from, to, pFrom, pTo, title;
  if (kind === 'week') { to = today; from = W.addDays(today, -6); pTo = W.addDays(from, -1); pFrom = W.addDays(pTo, -6); title = 'Last 7 days'; }
  else { const ym = W.ym(today); from = ym + '-01'; to = today; const pym = W.addMonths(ym, -1); pFrom = pym + '-01'; pTo = pym + '-' + W.pad(Math.min(+today.slice(8, 10), W.daysInMonth(pym))); title = W.monthLabel(ym) + ' so far'; }
  const pick = (a, b) => state.tx.filter(t => t.date >= a && t.date <= b && W.isSpend(t));
  const cur = pick(from, to), prev = pick(pFrom, pTo), spent = sum(cur.map(W.spend)), prevSpent = sum(prev.map(W.spend));
  const byCat = {}; cur.forEach(t => { byCat[t.category] = (byCat[t.category] || 0) + W.spend(t); });
  const top = Object.keys(byCat).map(c => ({ cat: c, amount: byCat[c] })).filter(x => x.amount > 0).sort((a, b) => b.amount - a.amount).slice(0, 3);
  const biggest = cur.filter(t => t.type === 'expense').sort((a, b) => b.amount - a.amount)[0] || null;
  const days = W.daysBetween(from, to) + 1, delta = prevSpent ? (spent - prevSpent) / prevSpent * 100 : null;
  let text = 'You spent ' + W.fmt0(spent) + ' over ' + days + ' days';
  if (delta !== null) text += ', ' + (Math.abs(delta) < 1 ? 'about the same as' : Math.abs(Math.round(delta)) + '% ' + (delta > 0 ? 'more than' : 'less than')) + ' the period before (' + W.fmt0(prevSpent) + ')';
  text += '.';
  if (top.length) text += ' Most went on ' + top.map(t => W.catLabel(t.cat).toLowerCase()).slice(0, 2).join(' and ') + '.';
  if (biggest) text += ' Your biggest payment was ' + biggest.merchant + ' at ' + W.fmt(biggest.amount) + '.';
  return { title, from, to, spent, prevSpent, delta, top, biggest, count: cur.length, perDay: Math.round(spent / days), text };
};

/* ---------- ask a question ---------- */
const ALIASES = [
  [/take ?away|dining|eating out|restaurants?|food delivery|cafes?|coffee/, 'Dining & takeaway'], [/grocer|supermarket/, 'Groceries'], [/fuel|petrol|gas\b/, 'Fuel'],
  [/subscriptions?/, 'Subscriptions'], [/bills?|utilit/, 'Bills & utilities'], [/shopping/, 'Shopping'], [/health|medical|pharmacy/, 'Health'], [/entertainment/, 'Entertainment'],
  [/insurance/, 'Insurance'], [/kids?|childcare|children/, 'Kids & family'], [/education|school fees|tuition/, 'Education'], [/gifts?|donations?|charity/, 'Gifts & donations'],
  [/housing|rent|mortgage/, 'Housing'], [/transport|public transport/, 'Transport'], [/travel|holiday/, 'Travel']
];
W.askPeriod = function (q, today) {
  const ym = W.ym(today);
  if (/\btoday\b/.test(q)) return { from: today, to: today, label: 'today' };
  if (/yesterday/.test(q)) { const d = W.addDays(today, -1); return { from: d, to: d, label: 'yesterday' }; }
  if (/last week/.test(q)) { const s = W.weekStart(today), f = W.addDays(s, -7); return { from: f, to: W.addDays(s, -1), label: 'last week' }; }
  if (/this week/.test(q)) return { from: W.weekStart(today), to: today, label: 'this week' };
  if (/last 7 days|past week/.test(q)) return { from: W.addDays(today, -6), to: today, label: 'in the last 7 days' };
  if (/last 30 days|past month/.test(q)) return { from: W.addDays(today, -29), to: today, label: 'in the last 30 days' };
  if (/last month/.test(q)) { const p = W.addMonths(ym, -1); return { from: p + '-01', to: p + '-' + W.pad(W.daysInMonth(p)), label: 'last month' }; }
  if (/last year/.test(q)) { const y = +today.slice(0, 4) - 1; return { from: y + '-01-01', to: y + '-12-31', label: 'last year' }; }
  if (/this year|so far this year/.test(q)) return { from: today.slice(0, 4) + '-01-01', to: today, label: 'this year' };
  const m = /\b(?:in|during|for)\s+(jan|feb|mar|apr|may|jun|jul|aug|sep|oct|nov|dec)[a-z]*(?:\s+(\d{4}))?/.exec(q);
  if (m) { const mi = W.MON.findIndex(x => x.toLowerCase() === m[1]) + 1; const y = m[2] || (mi > +today.slice(5, 7) ? +today.slice(0, 4) - 1 : today.slice(0, 4)); const p = y + '-' + W.pad(mi); return { from: p + '-01', to: p + '-' + W.pad(W.daysInMonth(p)), label: 'in ' + W.monthLabel(p) }; }
  return { from: ym + '-01', to: today, label: 'this month' };
};
W.ask = function (state, question, today) {
  const q = String(question || '').toLowerCase().trim();
  if (!q) return { ok: false, answer: '' };
  const per = W.askPeriod(q, today);
  const inRange = state.tx.filter(t => t.date >= per.from && t.date <= per.to);
  let cat = null; for (const [re, c] of ALIASES) if (re.test(q)) { cat = c; break; }
  let term = null;
  if (!cat) { const m = /\b(?:on|at|with|to|from)\s+([a-z0-9&'.\- ]{2,30}?)(?:\s+(?:this|last|in|today|yesterday|so far|during)\b|\?|$)/.exec(q); if (m) term = m[1].trim().replace(/^(the|my)\s+/, ''); }
  if (/\b(income|earn|earned|salary|money in|paid me)\b/.test(q)) {
    const rows = inRange.filter(t => t.type === 'income'), total = sum(rows.map(t => t.amount));
    return { ok: true, answer: 'Money in ' + per.label + ': ' + W.fmt(total) + ' from ' + rows.length + ' payment' + (rows.length === 1 ? '' : 's') + '.', rows };
  }
  if (/top categor|spend (the )?most|biggest categor|where (does|did) my money/.test(q)) {
    const byCat = {}; inRange.forEach(t => { const s = W.spend(t); if (s) byCat[t.category] = (byCat[t.category] || 0) + s; });
    const top = Object.keys(byCat).map(c => ({ c, a: byCat[c] })).sort((a, b) => b.a - a.a).slice(0, 3);
    return top.length ? { ok: true, answer: 'Top spending ' + per.label + ': ' + top.map(t => W.catLabel(t.c) + ' ' + W.fmt0(t.a)).join(', ') + '.', rows: inRange.filter(W.isSpend) } : { ok: true, answer: 'No spending found ' + per.label + '.', rows: [] };
  }
  let rows = inRange.filter(t => t.type === 'expense' || t.type === 'refund'), subject = 'everything';
  if (cat) { rows = rows.filter(t => t.category === cat); subject = W.catLabel(cat).toLowerCase(); }
  else if (term) { const tk = term.replace(/[^a-z0-9 ]/g, ''); rows = rows.filter(t => (t.merchant + ' ' + (t.desc || '')).toLowerCase().includes(tk)); subject = term; if (!rows.length) return { ok: true, answer: 'I found no payments to "' + term + '" ' + per.label + '.', rows: [] }; }
  else if (!/\b(spent|spend|how much|total|cost)\b/.test(q)) return { ok: false, answer: 'I did not understand that. Try "How much have I spent on takeaway this month?"' };
  const total = sum(rows.map(W.spend)), n = rows.filter(t => t.type === 'expense').length;
  if (/how many|number of|how often/.test(q)) return { ok: true, answer: n + ' payment' + (n === 1 ? '' : 's') + ' on ' + subject + ' ' + per.label + ', ' + W.fmt(total) + ' in total.', rows };
  if (/biggest|largest|most expensive|highest/.test(q)) { const b = rows.filter(t => t.type === 'expense').sort((x, y) => y.amount - x.amount)[0]; return b ? { ok: true, answer: 'Your biggest ' + subject + ' payment ' + per.label + ' was ' + W.fmt(b.amount) + ' at ' + b.merchant + ' on ' + W.dayLabel(b.date) + '.', rows: [b] } : { ok: true, answer: 'No ' + subject + ' payments ' + per.label + '.', rows: [] }; }
  if (/average/.test(q)) return { ok: true, answer: n ? 'On average ' + W.fmt(Math.round(total / n)) + ' per ' + subject + ' payment ' + per.label + '.' : 'No ' + subject + ' payments ' + per.label + '.', rows };
  return { ok: true, answer: 'You spent ' + W.fmt(total) + ' on ' + subject + ' ' + per.label + ' (' + n + ' payment' + (n === 1 ? '' : 's') + ').', rows };
};

/* ---------- budget alerts need a snapshot for the part of the app that runs when the screen is off ---------- */
W.buildSnapshot = function (state, today) {
  const ym = W.ym(today), bankName = a => (a === 'nab' ? 'NAB' : a === 'cba' ? 'CommBank' : '');
  const known = state.tx.filter(t => t.type === 'expense' && t.date.slice(0, 7) === ym).map(t => ({ id: t.id, merchant: t.merchant, bank: bankName(t.account), card: t.card || '', date: t.date, category: t.category, source: t.source, timestamp: t.ts || 0, amount: t.amount }));
  const budgets = state.budgets.filter(b => b.limit > 0).map(b => ({
    id: b.id, category: b.category, scope: b.scope === 'all' ? 'all' : 'bank:' + b.scope, limit: b.limit, warn: Math.min(99, Math.max(1, b.warn || 80)),
    baseline: sum(known.filter(k => k.category === b.category && (b.scope === 'all' || W.bankKey(k.bank) === b.scope)).map(k => k.amount))
  }));
  const rules = {}; Object.keys(state.rules).forEach(k => { rules[k] = [state.rules[k].type === 'expense' ? 'Expense' : 'Other', state.rules[k].category]; });
  return { format: 'cezar-wallet-budget-v1', revision: Date.now(), month: ym, budgets, known, seen: state.seenEvents.slice(-500), rules };
};

if (typeof module !== 'undefined' && module.exports) module.exports = W;
})(typeof window !== 'undefined' ? window : globalThis);
