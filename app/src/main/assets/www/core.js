/* Cezar's Wallet - core logic: dates, money, categories, duplicates, reconciling.
   Plain JavaScript with no dependencies, so it runs in the phone app and in the Node tests. */
(function (root) {
'use strict';
const W = root.W = root.W || {};

/* ---------- time ---------- */
W.clock = () => new Date();                       // tests can replace this
const pad = n => (n < 10 ? '0' : '') + n;
W.pad = pad;
W.ymd = d => d.getFullYear() + '-' + pad(d.getMonth() + 1) + '-' + pad(d.getDate());
W.today = () => W.ymd(W.clock());
W.ym = s => String(s).slice(0, 7);
W.parseYMD = s => { const p = s.split('-').map(Number); return new Date(p[0], p[1] - 1, p[2]); };
W.addDays = (s, n) => { const d = W.parseYMD(s); d.setDate(d.getDate() + n); return W.ymd(d); };
W.daysBetween = (a, b) => {
  const x = a.split('-').map(Number), y = b.split('-').map(Number);
  return Math.round((Date.UTC(y[0], y[1] - 1, y[2]) - Date.UTC(x[0], x[1] - 1, x[2])) / 864e5);
};
W.addMonths = (ym, n) => {
  const p = ym.split('-').map(Number), d = new Date(p[0], p[1] - 1 + n, 1);
  return d.getFullYear() + '-' + pad(d.getMonth() + 1);
};
W.daysInMonth = ym => { const p = ym.split('-').map(Number); return new Date(p[0], p[1], 0).getDate(); };
const MON = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec'];
const MONTHS = ['January', 'February', 'March', 'April', 'May', 'June', 'July', 'August', 'September', 'October', 'November', 'December'];
const DOW = ['Sun', 'Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat'];
W.MON = MON;
W.monthLabel = (ym, short) => { const p = ym.split('-').map(Number); return short ? MON[p[1] - 1] : MONTHS[p[1] - 1] + ' ' + p[0]; };
W.monthName = ym => MONTHS[+ym.slice(5, 7) - 1];
W.dayLabel = s => { const p = s.split('-').map(Number); return p[2] + ' ' + MON[p[1] - 1]; };
W.dowLabel = s => DOW[W.parseYMD(s).getDay()];
W.weekStart = s => { const d = W.parseYMD(s), k = (d.getDay() + 6) % 7; return W.addDays(s, -k); };   // Monday

function validYMD(y, m, d) {
  if (m < 1 || m > 12 || d < 1 || y < 1990 || y > 2100) return false;
  return d <= new Date(y, m, 0).getDate();
}
const MONTH_IDX = {}; MONTHS.forEach((n, i) => { MONTH_IDX[n.slice(0, 3).toLowerCase()] = i + 1; });
/* Accepts ISO, day/month/year (Australian order), "5 Mar 2026", "Mar 5, 2026", Date objects and Excel serial numbers. */
W.parseDate = function (v) {
  if (v == null || v === '') return null;
  if (v instanceof Date) return isNaN(v) ? null : W.ymd(v);
  if (typeof v === 'number') {
    if (v > 20000 && v < 80000) { const d = new Date(Math.round((v - 25569) * 864e5)); return d.getUTCFullYear() + '-' + pad(d.getUTCMonth() + 1) + '-' + pad(d.getUTCDate()); }
    return null;
  }
  const s = String(v).trim();
  let m;
  if ((m = s.match(/^(\d{4})[-\/.](\d{1,2})[-\/.](\d{1,2})(?:$|[T\s])/))) return validYMD(+m[1], +m[2], +m[3]) ? m[1] + '-' + pad(+m[2]) + '-' + pad(+m[3]) : null;
  if ((m = s.match(/^(\d{1,2})[-\/.](\d{1,2})[-\/.](\d{2,4})(?:$|[T\s])/))) {
    let a = +m[1], b = +m[2], y = +m[3];
    if (y < 100) y += 2000;
    if (b > 12 && a <= 12) { const t = a; a = b; b = t; }
    return validYMD(y, b, a) ? y + '-' + pad(b) + '-' + pad(a) : null;
  }
  if ((m = s.match(/^(\d{1,2})(?:st|nd|rd|th)?[\s-]+([A-Za-z]{3,9})\.?,?[\s-]+(\d{2,4})(?:$|\s)/))) {
    const mo = MONTH_IDX[m[2].slice(0, 3).toLowerCase()]; let y = +m[3]; if (y < 100) y += 2000;
    return mo && validYMD(y, mo, +m[1]) ? y + '-' + pad(mo) + '-' + pad(+m[1]) : null;
  }
  if ((m = s.match(/^([A-Za-z]{3,9})\.?\s+(\d{1,2})(?:st|nd|rd|th)?,?\s+(\d{4})$/))) {
    const mo = MONTH_IDX[m[1].slice(0, 3).toLowerCase()];
    return mo && validYMD(+m[3], mo, +m[2]) ? m[3] + '-' + pad(mo) + '-' + pad(+m[2]) : null;
  }
  return null;
};

/* ---------- money (always whole cents) ---------- */
/* Returns signed cents, or null. Negative for "-12.00", "(12.00)", "12.00-", "12.00 DR". */
W.parseMoney = function (v) {
  if (v == null || v === '') return null;
  if (typeof v === 'number') return isFinite(v) ? Math.round(v * 100) : null;
  let s = String(v).trim();
  if (!s) return null;
  let neg = false;
  if (/^\(.*\)$/.test(s)) neg = true;
  if (/^[-\u2212]/.test(s) || /[-\u2212]\s*$/.test(s)) neg = true;
  if (/\bDR\b/i.test(s)) neg = true;
  s = s.replace(/\b(CR|DR)\b/ig, '').replace(/[^\d.,]/g, '');
  if (!/\d/.test(s)) return null;
  if (/,\d{1,2}$/.test(s) && !/\./.test(s)) s = s.replace(/\./g, '').replace(',', '.');
  else s = s.replace(/,/g, '');
  const n = parseFloat(s);
  if (isNaN(n)) return null;
  const c = Math.round(n * 100);
  return neg ? -c : c;
};
const money = new Intl.NumberFormat('en-AU', { style: 'currency', currency: 'AUD', minimumFractionDigits: 2, maximumFractionDigits: 2 });
const money0 = new Intl.NumberFormat('en-AU', { style: 'currency', currency: 'AUD', minimumFractionDigits: 0, maximumFractionDigits: 0 });
W.fmt = c => money.format(c / 100);
W.fmt0 = c => money0.format(Math.round(c / 100));
W.fmtK = c => { const d = Math.abs(c) / 100; return d >= 10000 ? '$' + Math.round(d / 1000) + 'k' : d >= 1000 ? '$' + (d / 1000).toFixed(1).replace('.0', '') + 'k' : '$' + Math.round(d); };

/* ---------- ids ---------- */
W.hash = s => { let h = 5381, g = 52711; for (let i = 0; i < s.length; i++) { const c = s.charCodeAt(i); h = ((h << 5) + h + c) | 0; g = ((g * 33) ^ c) | 0; } return (h >>> 0).toString(36) + (g >>> 0).toString(36); };
W.uid = () => Date.now().toString(36) + Math.random().toString(36).slice(2, 8);

/* ---------- accounts ---------- */
W.ACCOUNTS = {
  nab: { key: 'nab', name: 'NAB credit card', short: 'NAB', kind: 'credit', color: 'var(--nab)' },
  cba: { key: 'cba', name: 'CommBank debit', short: 'CommBank', kind: 'debit', color: 'var(--cba)' },
  other: { key: 'other', name: 'Other account', short: 'Other', kind: 'other', color: 'var(--other)' }
};
W.bankKey = s => {
  const v = String(s || '').toLowerCase();
  if (/\bnab\b|national australia/.test(v)) return 'nab';
  if (/commbank|commonwealth|\bcba\b|netbank/.test(v)) return 'cba';
  return 'other';
};
W.accountsCompatible = (a, b) => a === b || a === 'other' || b === 'other';

/* ---------- categories ---------- */
W.CATEGORIES = ['Groceries', 'Dining & takeaway', 'Transport', 'Fuel', 'Shopping', 'Bills & utilities', 'Housing', 'Health', 'Kids & family', 'Entertainment', 'Subscriptions', 'Travel', 'Insurance', 'Education', 'Gifts & donations', 'Other', 'Home & garden', 'Personal care', 'Pets', 'Fees & interest', 'Debt & tax'];
W.REVIEW = 'CHECK';
W.catLabel = c => (c === W.REVIEW || !c) ? 'Needs review' : c;
/* Rules are checked from the top and the first match wins, so specific rules come before general ones.
   Each rule is [category, regular expression]. tests/sync.test.js checks these against BudgetMath.java so phone alerts and the app agree. */
W.RULES = [
  ['Other', 'atm withdrawal|cash withdrawal'],
  ['Fees & interest', 'international (transaction|purchase) fee|intnl tran|interest (charged|on purchase)|annual fee|late fee|insuf(ficient)? funds|account fee|monthly (account )?fee|overseas transaction|rfnd o.seas'],
  ['Debt & tax', 'afterpay|zip ?(pay|money|co)\\b|humm\\b|latitude fin|openpay|klarna|laybuy|australian taxation|\\bato\\b|easy tax|tax (return|agent|accountant)'],
  ['Housing', 'mortgage|home loan|suncorp (account|home|mortgage)|council.{0,12}rates|\\(rates\\)|deft payments|body corporate|strata|real estate|\\brent\\b|key fob'],
  ['Insurance', 'health insurance|insurance|allianz|racq|bupa\\b|nib\\b|medibank|aami|youi|budget direct|protectme|qbe\\b|gio\\b|ahm\\b'],
  ['Bills & utilities', 'gocardless|telstra|optus|vodafone|aldi mobile|more telecom|more au\\b|telecommunications payment|boost mobile|lebara|amaysim|belong|tpg\\b|iinet|aussie broadband|\\bnbn\\b|energy australia|origin energy|\\bagl\\b|energex|red energy|alinta|(city council|council).{0,12}water|gccc - water|\\(water\\)|waste (&|and) recycling|electricity|gas bill|unitywater|seqwater'],
  ['Subscriptions', 'netflix|spotify|disney|youtube|openai|chatgpt|claude\\.ai|anthropic|google (australia|one|play|storage|workspace)|google\\*|apple\\.com/bill|itunes|icloud|microsoft (365|365)|stan\\.com|\\bbinge\\b|paramount|audible|kindle|amazon prime|amznprime|bitwarden|surfshark|nord ?vpn|nolagvpn|vpn|exitlag|geforce now|card bot|dropbox|adobe|canva|github|1password|patreon|twitch|crunchyroll|xbox game pass|playstation (plus|network)|ps plus|nintendo online'],
  ['Entertainment', 'thrill company|folias entertainme|event cinemas|cinema|hoyts|village cinemas|bowling|timezone|ticketek|ticketmaster|megatix|eventbrite|dreamworld|sea world|movie world|wet.?n.?wild|chipmunks|playland|snooker|trampoline|bungy|bounce (inc|gold)|arcade|game over|good games|playstation|steam\\b|battle\\.net|us-pgpmnt|gamers outlet|forgeiq|ea games|epic games|zone bowling|tatts|lotto|oz lotto|keno|tab\\.com|sportsbet|home of the arts|hota|miami marketta|artvo|convention|entertainment|brewing|brewery|\\bpub\\b|tavern|hotel cbd|play bar|nightclub|golf|mini ?golf|laser|escape room|aquarium|zoo\\b|museum|concert|festival|festa junina'],
  ['Fuel', 'ampol|caltex|7-eleven|7 eleven|shell\\b|\\bbp\\b|\\bbp express|united (petroleum|fuel)|puma energy|liberty oil|metro petroleum|petrol|fuel|combustiveis|posto '],
  ['Transport', 'uber(?! ?\\*?eats)|\\buber\\b(?! eats)|uberrides|translink|go card|transport ?for ?nsw|transport nsw|tfnsw|opal|linkt|toll|parking|taxi|taxipay|didi\\b|\\bola\\b|13cabs|department of transport|transportmainrds|main roads|\\brego\\b|registration|car wash|tyres?\\b|mechanic|\\bmotors\\b|mycar|supercheap|repco|autobarn|auto group|vonbibra|subi motors|guarucoop'],
  ['Pets', 'petbarn|pet (stop|circle|city)|petstock|vet(call)?\\b|veterinar|dog wash|animal|\\bpets?\\b'],
  ['Personal care', 'barber|hair|salon|massage|beauty|beaut\\b|nails?\\b|wax|lush\\b|just cuts|haircut|cuts\\b|spa\\b|skincare|sephora|mecca|bellabox'],
  ['Health', 'chemist|pharmacy|pharm\\b|farmacia|drogasil|drogaria|amcal|chempro|priceline|terry white|soul pattinson|medical|\\bdr\\b|doctor|dental|dentist|denticare|physio|chiro|optometr|specsavers|pathology|radiolog|anaesthet|clinic|hospital|medicare|sliqpay|simple online doctor|consultnow|health|gym\\b|fitness|climbing|aquatic|swim|anytime|jetts|plus fitness|emf\\b|crossfit|yoga|pilates|little big sport|surf life|sports? performance|spc action'],
  ['Kids & family', 'school dresses|kids clothes|sunkids|debitsuccess|child ?care|kindergarten|kindy|daycare|baby bunting|toys? ?r us|toymate|toyworld|mr toys|corte kids|kids'],
  ['Education', 'flexischools|department of education|varsity college|school|tafe|universit|tuition|udemy|coursera|textbook|college|testing exam|vue\\*|scholastic|haikai papelaria|papelaria'],
  ['Gifts & donations', 'red cross|unicef|donation|charity|gofundme|salvation army|oxfam|world vision|beneficent|australia the gift|gift shop|giftbox|flowers|florist'],
  ['Travel', 'abyanvidia|loyola internacional|inspiration nature|qantas|jetstar|virgin australia|rex airlines|latam|airline|avolta|hmshost|duty free|airbnb|booking\\.com|expedia|flight centre|hotel|motel|resort|hilton|marriott|rydges|meriton|holiday park|discovery parks|g.day|carnival|cruise|\\bqt gold coast|the star (entertainment|gold)|cruise to|accommodation|hostel|\\bgite\\b|tours?\\b|hertz|avis\\b|budget car|europcar|camper'],
  ['Home & garden', 'office chair|floor missing|bunnings|ikea|tk maxx|spotlight|freedom furniture|nick scali|fantastic furniture|adairs|bed bath|b\\.?c\\.?c\\.?\\b|reece|plumb|electrical|flooring|floor\\b|tile|paint|nursery|garden|furniture|mydeal|bravesons|jaycar|lighting|pool|air ?con|daito|\\bac installation|clean(ing)? services|cleaning'],
  ['Dining & takeaway', 'blackboard|pronto il forno|tabuleiro sabor|petits choux|lodetti|pirulito|crocante express|estacao mix|granato e kooij|mirante do lago|azougue|fuente chilena|\\botto \\(|uber ?\\*?eats|ubereats|doordash|menulog|mcdonald|kfc\\b|hungry jack|restaurant|restaurante|churrasc|caf.|coffee|espresso|pizza|pizzaria|sushi|takeaway|domino|subway\\b|guzman|oporto|nando|boost juice|gelato|sorvet|gelad|acai|oakberry|bakery|boulangerie|croissant|panific|padaria|patisserie|bar &|kebab|noodle|ramen|thai\\b|taco|burger|grill|bbq|diner|bistro|eatery|kitchen|deli\\b|pho\\b|wok|donut|bagel|salgad|lanche|lanchonete|snack|fogao|comida|bistr|tavola|gnocchi|teppanyaki|flavours on charcoal|hero sushi|haigh|salumerie|braza|leible|nook espresso|quickfix|costa taco|little spoon|cocoflufferia|baked by|sticks hand|mana delivery|oasis fresh|focus food|1919 master|dumpling|pasta|steak|seafood|chicken|juice|smoothie|milkshake|ice ?cream|chocolate|candy|sweets'],
  ['Groceries', 'woolworths|coles\\b|aldi\\b|\\biga\\b|costco|harris farm|foodworks|gc fresh|supermarket|asian grocer|fruit|butcher|liquor|bottle ?shop|dan murphy|bws\\b|cellarbrations|first choice|1st choice|l/land|liquorland|bragirls groceries|emporio|mercado'],
  ['Shopping', 'australia post|auspost|cea spe|vem da bahia|planeta bahia|malila|xui services|kylie maree|reef\\b|nas partnership|via maria candeias|paygo|amazon|kmart|target\\b|big w|ebay|temu|aliexpress|jb hi-?fi|officeworks|myer\\b|david jones|the iconic|cotton on|uniqlo|anaconda|rebel\\b|rebel sport|nike|best (&|and) less|shoe|samsung|umart|mwave|pc case gear|choice discount|silly solly|pop mart|qbd|newsxpress|wh ?smith|billabong|bonds\\b|h&m|lovisa|superdry|surf\\b|dell\\b|lg electronics|apple store|harvey norman|the good guys|lorna jane|glue store|jd sports|sportsgirl|supré|supre\\b|costume|party|reject shop|daiso|mp \\*|mercadopago|paypal|square|sq \\*|lojas|loja\\b|store\\b|shopping|comercio|variety'],
  ['Other', '^transfer to ']
];
const RULE_RE = W.RULES.map(r => new RegExp(r[1]));
/* Bank labels that are too broad to trust on their own: rules run first for these. */
W.WEAK_BANK = ['Uncategorised', 'Services', 'Government', 'Other shopping', 'Media', 'Hobbies', 'Fees', 'Education', 'Home'];
/* Corrections to the bank's label where the bank is known to be wrong for this family. */
const OVERRIDE_RE = [[/sunkids|debitsuccess/, 'Kids & family'], [/avolta|hmshost|duty free/, 'Travel']];
W.BANK_CATEGORIES = {
  'Eating Out': 'Dining & takeaway', 'Transport': 'Transport', 'Groceries': 'Groceries', 'Shopping': 'Shopping', 'Entertainment': 'Entertainment',
  'Bills & Utilities': 'Bills & utilities', 'Health': 'Health', 'Travel': 'Travel', 'Education': 'Education', 'Insurance': 'Insurance', 'Home': 'Housing',
  'Attractions & events': 'Entertainment', 'Restaurants & takeaway': 'Dining & takeaway', 'Cafe & coffee': 'Dining & takeaway', 'Fuel': 'Fuel',
  'Parking & tolls': 'Transport', 'Public transport': 'Transport', 'Taxis & ride shares': 'Transport', 'Vehicle expenses': 'Transport',
  'Home improvements': 'Home & garden', 'Homeware': 'Home & garden', 'Other shopping': 'Shopping', 'Clothing & accessories': 'Shopping', 'Electronics & technology': 'Shopping',
  'Travel expenses': 'Travel', 'Flights': 'Travel', 'Accommodation': 'Travel', 'Medical': 'Health', 'Gym & fitness': 'Health', 'Personal care': 'Personal care',
  'Alcohol': 'Groceries', 'Pets': 'Pets', 'Hobbies': 'Entertainment', 'Media': 'Shopping', 'Fees': 'Fees & interest', 'Gifts': 'Gifts & donations',
  'Utilities': 'Bills & utilities', 'Uncategorised': 'Travel', 'Services': 'Shopping', 'Government': 'Housing', 'Rates & body corporate': 'Housing', 'Mortgage & rent': 'Housing', 'Phone & internet': 'Bills & utilities', 'Subscriptions': 'Subscriptions'
};
/* Own accounts, card repayments and money moved between accounts are not spending or income. */
W.TRANSFER_RE = /credit card repayment|payment received|payment[ -]+thank|card payment|internal transfer|transfer to (own|savings)|transfer from (own|savings)|credit card payment|bpay.*credit card|(fast )?transfer (to|from) xx\d{4}\b(?<!xx7361)|transfer to cezar nab|national australia bank \(credit cards\)|internet payment|linked acc trns|direct debit payment|nab credit|ret d\/debit insuf|transfer (to|from) xx\d{4} .{0,24}credit card|transfer to xx7361/;
W.CAT_COLORS = W.CATEGORIES.map((c, i) => '--c' + (i + 1));
W.catColor = c => { const i = W.CATEGORIES.indexOf(c); return 'var(' + (i < 0 ? '--cx' : W.CAT_COLORS[i]) + ')'; };

/* ---------- merchants ---------- */
const NOISE = new Set(['sq', 'sp', 'pty', 'ltd', 'au', 'aus', 'aud', 'qld', 'nsw', 'vic', 'wa', 'sa', 'tas', 'act', 'nt', 'visa', 'debit', 'card', 'purchase', 'eftpos', 'pos', 'payment', 'the', 'australia', 'mastercard', 'paypal', 'apple', 'pay', 'google']);
W.NOISE = NOISE;
function tokens(s) {
  return String(s || '').toLowerCase().replace(/[^a-z0-9]+/g, ' ').trim().split(' ')
    .filter(t => t.length >= 2 && !/\d/.test(t) && !NOISE.has(t));
}
/* A short, stable name used for learned rules and for recognising the same shop again. Java has the same function. */
W.merchantKey = s => tokens(s).slice(0, 2).join(' ');
W.merchantsMatch = (a, b) => {
  const A = tokens(a).filter(t => t.length >= 3), B = tokens(b).filter(t => t.length >= 3);
  if (!A.length || !B.length) return false;
  if (A[0] === B[0] && A[0].length >= 4) return true;
  const sub = (x, y) => x.every(t => y.includes(t));
  return sub(A, B) || sub(B, A);
};
W.displayMerchant = s => {
  let t = String(s || '').replace(/\s+/g, ' ').trim();
  t = t.replace(/^(sq|sp|paypal|eftpos|visa purchase|visa debit purchase|purchase)\s*\*?\s*/i, '').replace(/\s+(au|aus|australia)$/i, '').trim();
  if (t && !/[a-z]/.test(t)) t = t.toLowerCase().replace(/(^|[\s*\/-])([a-z])/g, (m, p, c) => p + c.toUpperCase());
  return t || 'Unknown';
};

/* Learned rules: { merchantKey: {category, type} } */
W.classify = function (desc, bankCategory, rules) {
  const key = W.merchantKey(desc);
  const r = rules && key && rules[key];
  if (r) return { type: r.type || 'expense', category: r.category };
  const d = String(desc || '').trim().toLowerCase().replace(/\s+/g, ' ');
  if (W.TRANSFER_RE.test(d)) return { type: 'transfer', category: 'Other' };
  const bank = bankCategory && W.BANK_CATEGORIES[bankCategory];
  if (bank && !W.WEAK_BANK.includes(bankCategory)) {                       // the bank's own label is trusted, except where my rules know better
    for (let i = 0; i < OVERRIDE_RE.length; i++) if (OVERRIDE_RE[i][0].test(d)) return { type: 'expense', category: OVERRIDE_RE[i][1] };
    return { type: 'expense', category: bank };
  }
  for (let i = 0; i < RULE_RE.length; i++) if (RULE_RE[i].test(d)) return { type: 'expense', category: W.RULES[i][0] };
  if (bank) return { type: 'expense', category: bank };
  return { type: 'expense', category: W.REVIEW };
};

/* ---------- state ---------- */
W.newState = () => ({
  v: 1, tx: [], rules: {}, budgets: [], seenEvents: [], imports: [], dismissed: [],
  cardHolders: { '3781': 'You', '7362': 'Wife' },
  prefs: { theme: 'auto', warn: 80, cards: ['hero', 'accounts', 'review', 'budgets', 'categories', 'trend', 'upcoming', 'recent'], hidden: [] },
  createdAt: Date.now()
});
W.spend = t => t.type === 'expense' ? t.amount : t.type === 'refund' ? -t.amount : 0;
W.moneyIn = t => t.type === 'income' ? t.amount : 0;
W.isSpend = t => t.type === 'expense' || t.type === 'refund';

W.makeTx = function (o, rules) {
  const c = o.category ? { type: o.type || 'expense', category: o.category } : W.classify(o.merchant, o.bankCategory, rules);
  const t = {
    id: o.id || ('t:' + W.uid()), date: o.date, ts: o.ts || 0, merchant: o.merchant || 'Unknown', amount: Math.abs(o.amount),
    type: o.type || c.type, account: o.account || 'other', card: o.card || '', category: c.category,
    source: o.source || 'Manual', sources: o.sources || [o.source || 'Manual'], note: o.note || ''
  };
  if (o.eventIds) t.eventIds = o.eventIds;
  if (o.refs) t.refs = o.refs;
  if (o.desc) t.desc = o.desc;
  if (o.sample) t.sample = true;
  return t;
};

/* ---------- phone notifications -> transactions ---------- */
const FIVE_MIN = 5 * 60 * 1000;
W.eventToTx = (ev, rules) => W.makeTx({
  id: 'n:' + ev.id, date: ev.date, ts: ev.timestamp, merchant: W.displayMerchant(ev.merchant), amount: ev.cents,
  account: W.bankKey(ev.bank), card: ev.card || '', bankCategory: ev.category, source: ev.source, sources: [ev.source], eventIds: [ev.id]
}, rules);

W.findLiveDuplicate = function (state, t) {
  for (let i = state.tx.length - 1; i >= 0; i--) {
    const x = state.tx[i];
    if (!x.ts || x.type !== 'expense') continue;
    if (Math.abs(x.ts - t.ts) > FIVE_MIN) { if (x.ts < t.ts - 3 * 864e5) break; continue; }
    if (x.amount !== t.amount || !W.accountsCompatible(x.account, t.account)) continue;
    if (x.card && t.card && x.card !== t.card) continue;
    const differentSource = !x.sources.includes(t.source);
    if (differentSource || W.merchantsMatch(x.merchant, t.merchant)) return x;
  }
  return null;
};

/* Adds new phone events to the state. Safe to call again with the same events. */
W.mergeEvents = function (state, events) {
  const seen = new Set(state.seenEvents);
  let added = 0, merged = 0, skipped = 0;
  const list = events.filter(e => e && typeof e === 'object').sort((a, b) => (a.timestamp || 0) - (b.timestamp || 0));
  skipped += events.length - list.length;
  for (const ev of list) {
    if (!ev || !ev.id || !(ev.cents > 0) || !W.parseDate(ev.date)) { skipped++; continue; }
    if (seen.has(ev.id)) { skipped++; continue; }
    seen.add(ev.id); state.seenEvents.push(ev.id);
    const t = W.eventToTx(ev, state.rules);
    const dup = W.findLiveDuplicate(state, t);
    if (dup) {
      if (!dup.sources.includes(t.source)) dup.sources.push(t.source);
      dup.eventIds = (dup.eventIds || []).concat(t.eventIds);
      if (dup.account === 'other') dup.account = t.account;
      if (!dup.card) dup.card = t.card;
      if (dup.category === W.REVIEW && t.category !== W.REVIEW && !dup.catLocked) dup.category = t.category;
      if (t.merchant.length > dup.merchant.length && W.merchantsMatch(dup.merchant, t.merchant)) dup.merchant = t.merchant;
      merged++;
    } else { state.tx.push(t); added++; }
  }
  if (state.seenEvents.length > 3000) state.seenEvents = state.seenEvents.slice(-2000);
  return { added, merged, skipped };
};

/* ---------- statement rows -> transactions, without doubling up ---------- */
/* rows: [{date, merchant, amount(cents, positive), type, bankCategory?}] */
W.planImport = function (state, rows, account, acctNo) {
  const counts = {}, used = new Set(), plan = { add: [], merge: [], dup: 0 };
  const known = new Set(); state.tx.forEach(t => (t.refs || []).forEach(r => known.add(r)));
  for (const row of rows) {
    const base = [row.date, row.amount, row.type, W.merchantKey(row.merchant)].join('|');
    counts[base] = (counts[base] || 0) + 1;
    const ref = account + (acctNo ? ':' + acctNo : '') + '|' + base + '#' + counts[base];
    if (known.has(ref)) { plan.dup++; continue; }
    let best = null, candidates = [];
    if (row.type === 'expense' || row.type === 'refund') {
      for (const t of state.tx) {
        if (t.statement || used.has(t.id) || t.type !== row.type || t.amount !== row.amount) continue;
        if (!W.accountsCompatible(t.account, account)) continue;
        const gap = Math.abs(W.daysBetween(t.date, row.date));
        if (gap > 3) continue;
        candidates.push({ t, gap, same: W.merchantsMatch(t.merchant, row.merchant) });
      }
      const same = candidates.filter(c => c.same).sort((a, b) => a.gap - b.gap);
      if (same.length) best = same[0].t;
      else { const near = candidates.filter(c => c.gap <= 2); if (near.length === 1) best = near[0].t; }
    }
    if (best) { used.add(best.id); plan.merge.push({ id: best.id, ref, row }); }
    else plan.add.push({ ref, row });
  }
  return plan;
};
W.applyImport = function (state, plan, account, fileName, acctNo) {
  for (const m of plan.merge) {
    const t = state.tx.find(x => x.id === m.id);
    if (!t) continue;
    t.statement = true; t.refs = (t.refs || []).concat(m.ref); t.postedDate = m.row.date; t.desc = m.row.merchant;
    if (!t.sources.includes('Statement')) t.sources.push('Statement');
    if (t.account === 'other') t.account = account;
  }
  for (const a of plan.add) {
    const r = a.row, c = W.classify(r.merchant, r.bankCategory, state.rules);
    const type = r.type === 'expense' ? c.type : r.type;
    const category = type === 'transfer' ? 'Other' : (type === 'income' ? 'Other' : r.category || c.category);
    state.tx.push(W.makeTx({ id: 's:' + W.hash(a.ref), date: r.date, ts: 0, merchant: W.displayMerchant(r.merchant), desc: r.merchant, amount: r.amount, type, category, account, card: r.card || '', source: 'Statement', sources: ['Statement'], refs: [a.ref] }, state.rules));
    const nt = state.tx[state.tx.length - 1]; nt.statement = true; if (acctNo) nt.acct = acctNo;
  }
  state.imports.push({ name: fileName || 'Import', at: Date.now(), added: plan.add.length, merged: plan.merge.length });
  return { added: plan.add.length, merged: plan.merge.length, dup: plan.dup };
};

/* ---------- learning from corrections ---------- */
/* Changes one transaction's category, remembers it for that merchant and (optionally) fixes the same merchant elsewhere. */
W.learnCategory = function (state, id, category, applyToSimilar) {
  const t = state.tx.find(x => x.id === id);
  if (!t) return 0;
  t.category = category; t.catLocked = true;
  const key = W.merchantKey(t.desc && t.source === 'Statement' ? t.desc : t.merchant) || W.merchantKey(t.merchant);
  let n = 0;
  if (key) {
    state.rules[key] = { category, type: t.type };
    if (applyToSimilar) for (const x of state.tx) if (x !== t && !x.catLocked && x.type === t.type && W.merchantKey(x.merchant) === key && x.category !== category) { x.category = category; n++; }
  }
  return n;
};
W.similarCount = function (state, id) {
  const t = state.tx.find(x => x.id === id); if (!t) return 0;
  const key = W.merchantKey(t.merchant);
  return key ? state.tx.filter(x => x !== t && !x.catLocked && x.type === t.type && W.merchantKey(x.merchant) === key).length : 0;
};

if (typeof module !== 'undefined' && module.exports) module.exports = W;
})(typeof window !== 'undefined' ? window : globalThis);
