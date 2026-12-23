// Rewrites the generated block of BudgetMath.java (categories, rules, transfer rule, noise words, bank categories)
// from core.js, so the phone alerts and the app always agree. Run:  node tools/gen-budgetmath.js
const fs = require('fs'), path = require('path');
require('../app/src/main/assets/www/core.js');
const W = globalThis.W;
const file = path.join(__dirname, '../app/src/main/java/dev/cezar/wallet/BudgetMath.java');
let java = fs.readFileSync(file, 'utf8');
const j = s => '"' + String(s).replace(/\\/g, '\\\\').replace(/"/g, '\\"').replace(/[^\x20-\x7e]/g, c => '\\u' + c.charCodeAt(0).toString(16).padStart(4, '0')) + '"';
const lines = [];
lines.push(' static final String[] CATEGORIES={' + [...W.CATEGORIES, 'CHECK'].map(j).join(',') + '};');
lines.push(' static final String[] RULE_CATS={' + W.RULES.map(r => j(r[0])).join(',') + '};');
lines.push(' static final String[] RULE_PATS={');
lines.push(W.RULES.map(r => '  ' + j(r[1])).join(',\n'));
lines.push(' };');
lines.push(' static final Pattern[] RULE_RE=new Pattern[RULE_PATS.length];');
lines.push(' static final Pattern TRANSFER=Pattern.compile(' + j(W.TRANSFER_RE.source) + ');');
lines.push(' static final Set<String> NOISE=new HashSet<>(Arrays.asList(' + [...W.NOISE].map(j).join(',') + '));');
lines.push(' static final Map<String,String> BANK_CATEGORIES=new HashMap<>();');
lines.push(' static{' + Object.entries(W.BANK_CATEGORIES).map(([k, v]) => 'BANK_CATEGORIES.put(' + j(k) + ',' + j(v) + ');').join('') + ' for(int i=0;i<RULE_PATS.length;i++)RULE_RE[i]=Pattern.compile(RULE_PATS[i]);}');
const start = java.indexOf(' static final String[] CATEGORIES='), end = java.indexOf(' static final long WINDOW_MS');
if (start < 0 || end < 0) throw new Error('markers not found');
java = java.slice(0, start) + lines.join('\n') + '\n' + java.slice(end);
java = java.replace(/  for\(int i=0;i<PATTERN_RE\.length;i\+\+\)if\(PATTERN_RE\[i\]\.matcher\(d\)\.find\(\)\)return CATEGORIES\[i\];/, '  for(int i=0;i<RULE_RE.length;i++)if(RULE_RE[i].matcher(d).find())return RULE_CATS[i];');
fs.writeFileSync(file, java);
console.log('BudgetMath.java updated');
