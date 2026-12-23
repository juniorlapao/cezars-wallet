// Fails if the Java phone-alert rules drift away from the app's rules in core.js.
const test = require('node:test'), assert = require('node:assert'), fs = require('fs');
require('../app/src/main/assets/www/core.js');
const W = globalThis.W;
const java = fs.readFileSync(__dirname + '/../app/src/main/java/dev/cezar/wallet/BudgetMath.java', 'utf8');
const unJava = s => s.replace(/\\u([0-9a-f]{4})/g, (m, h) => String.fromCharCode(parseInt(h, 16))).replace(/\\\\/g, '\\').replace(/\\"/g, '"');
function strings(block) { return [...block.matchAll(/"((?:[^"\\]|\\.)*)"/g)].map(m => unJava(m[1])); }
test('categories match', () => {
  const m = java.match(/CATEGORIES=\{([^}]*)\}/)[1];
  assert.deepStrictEqual(strings(m), [...W.CATEGORIES, 'CHECK']);
});
test('rules match', () => {
  const cats = strings(java.match(/RULE_CATS=\{([^}]*)\}/)[1]);
  const pats = strings(java.match(/RULE_PATS=\{([\s\S]*?)\n \};/)[1]);
  assert.deepStrictEqual(cats.map((c, i) => [c, pats[i]]), W.RULES);
});
test('noise words and transfer rule match', () => {
  const m = java.match(/NOISE=new HashSet<>\(Arrays.asList\(([^)]*)\)\)/)[1];
  assert.deepStrictEqual(strings(m).sort(), [...W.NOISE].sort());
  assert.strictEqual(unJava(java.match(/TRANSFER=Pattern.compile\("((?:[^"\\]|\\.)*)"\)/)[1]), W.TRANSFER_RE.source);
});
test('bank categories match', () => {
  const found = {}; for (const m of java.matchAll(/BANK_CATEGORIES.put\("([^"]*)","([^"]*)"\)/g)) found[m[1]] = m[2];
  assert.deepStrictEqual(found, W.BANK_CATEGORIES);
});
test('merchant key vectors (same as BudgetMathTest.java)', () => {
  assert.strictEqual(W.merchantKey('Netflix.com'), 'netflix com');
  assert.strictEqual(W.merchantKey('SQ *The Bread Cafe 1234'), 'bread cafe');
  assert.strictEqual(W.merchantKey('VISA PURCHASE 12345 Woolworths Metro QLD'), 'woolworths metro');
});
