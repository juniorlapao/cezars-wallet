/* Cezar's Wallet - reading files: CSV, Excel (.xlsx), JSON and text PDFs. Everything runs on the phone. */
(function (root) {
'use strict';
const W = root.W = root.W || {};

/* ---------- CSV ---------- */
W.parseCSV = function (text) {
  text = String(text).replace(/^\uFEFF/, '');
  const first = text.split(/\r?\n/, 1)[0] || '';
  const count = ch => (first.match(new RegExp('\\' + ch, 'g')) || []).length;
  let delim = ',';
  if (count('\t') > count(',') && count('\t') >= count(';')) delim = '\t';
  else if (count(';') > count(',')) delim = ';';
  const rows = []; let row = [], cell = '', q = false;
  for (let i = 0; i < text.length; i++) {
    const c = text[i];
    if (q) {
      if (c === '"') { if (text[i + 1] === '"') { cell += '"'; i++; } else q = false; }
      else cell += c;
    } else if (c === '"') q = true;
    else if (c === delim) { row.push(cell); cell = ''; }
    else if (c === '\n' || c === '\r') {
      if (c === '\r' && text[i + 1] === '\n') i++;
      row.push(cell); cell = '';
      if (row.some(x => x !== '')) rows.push(row);
      row = [];
    } else cell += c;
  }
  row.push(cell);
  if (row.some(x => x !== '')) rows.push(row);
  return rows;
};

/* ---------- Excel (.xlsx) without any library ---------- */
const u16 = (b, o) => b[o] | (b[o + 1] << 8);
const u32 = (b, o) => (b[o] | (b[o + 1] << 8) | (b[o + 2] << 16) | (b[o + 3] << 24)) >>> 0;
async function inflateRaw(bytes) {
  const stream = new Blob([bytes]).stream().pipeThrough(new DecompressionStream('deflate-raw'));
  return new Uint8Array(await new Response(stream).arrayBuffer());
}
async function unzip(buf) {
  const b = new Uint8Array(buf), files = {};
  let eocd = -1;
  for (let i = b.length - 22; i >= Math.max(0, b.length - 70000); i--) if (u32(b, i) === 0x06054b50) { eocd = i; break; }
  if (eocd < 0) throw new Error('This does not look like an Excel file.');
  const n = u16(b, eocd + 10); let p = u32(b, eocd + 16);
  for (let i = 0; i < n; i++) {
    if (u32(b, p) !== 0x02014b50) break;
    const method = u16(b, p + 10), csize = u32(b, p + 20), nlen = u16(b, p + 28), elen = u16(b, p + 30), clen = u16(b, p + 32), off = u32(b, p + 42);
    const name = new TextDecoder().decode(b.subarray(p + 46, p + 46 + nlen));
    files[name] = { method, csize, off };
    p += 46 + nlen + elen + clen;
  }
  const read = async name => {
    const f = files[name]; if (!f) return null;
    const o = f.off, start = o + 30 + u16(b, o + 26) + u16(b, o + 28);
    const data = b.subarray(start, start + f.csize);
    const out = f.method === 0 ? data : await inflateRaw(data);
    return new TextDecoder().decode(out);
  };
  return { names: Object.keys(files), read };
}
const unxml = s => s.replace(/&lt;/g, '<').replace(/&gt;/g, '>').replace(/&quot;/g, '"').replace(/&apos;/g, "'").replace(/&#(\d+);/g, (m, d) => String.fromCharCode(+d)).replace(/&#x([0-9a-f]+);/gi, (m, h) => String.fromCharCode(parseInt(h, 16))).replace(/&amp;/g, '&');
const colIndex = ref => { const m = /^([A-Z]+)/.exec(ref); let n = 0; for (const ch of m[1]) n = n * 26 + ch.charCodeAt(0) - 64; return n - 1; };
W.readXLSX = async function (buf) {
  const z = await unzip(buf);
  const shared = [];
  const ss = await z.read('xl/sharedStrings.xml');
  if (ss) for (const m of ss.matchAll(/<si\b[^>]*>([\s\S]*?)<\/si>/g)) shared.push(unxml([...m[1].matchAll(/<t\b[^>]*>([\s\S]*?)<\/t>/g)].map(x => x[1]).join('')));
  let sheetPath = null;
  const wb = await z.read('xl/workbook.xml'), rels = await z.read('xl/_rels/workbook.xml.rels');
  if (wb && rels) {
    const sh = /<sheet\b[^>]*r:id="([^"]+)"/.exec(wb);
    if (sh) {
      const re = new RegExp('<Relationship\\b[^>]*>', 'g');
      for (const m of rels.matchAll(re)) if (m[0].includes('Id="' + sh[1] + '"')) { const t = /Target="([^"]+)"/.exec(m[0]); if (t) sheetPath = t[1].replace(/^\//, '').replace(/^(?!xl\/)/, 'xl/'); }
    }
  }
  if (!sheetPath || !z.names.includes(sheetPath)) sheetPath = z.names.filter(n => /^xl\/worksheets\/sheet\d+\.xml$/.test(n)).sort()[0];
  if (!sheetPath) throw new Error('No sheet found in this Excel file.');
  const xml = await z.read(sheetPath), rows = [];
  for (const rm of xml.matchAll(/<row\b[^>]*?(?:\sr="(\d+)")?[^>]*>([\s\S]*?)<\/row>/g)) {
    const row = [];
    for (const cm of rm[2].matchAll(/<c\b([^>]*?)(?:\/>|>([\s\S]*?)<\/c>)/g)) {
      const attrs = cm[1], body = cm[2] || '';
      const ref = /\br="([A-Z]+\d+)"/.exec(attrs); if (!ref) continue;
      const t = (/\bt="([^"]+)"/.exec(attrs) || [])[1] || 'n';
      let val = null;
      const v = /<v>([\s\S]*?)<\/v>/.exec(body);
      if (t === 's' && v) val = shared[+v[1]];
      else if (t === 'inlineStr') val = unxml([...body.matchAll(/<t\b[^>]*>([\s\S]*?)<\/t>/g)].map(x => x[1]).join(''));
      else if (t === 'str' && v) val = unxml(v[1]);
      else if (t === 'b' && v) val = v[1] === '1';
      else if (v) { const n = parseFloat(v[1]); val = isNaN(n) ? unxml(v[1]) : n; }
      row[colIndex(ref[1])] = val;
    }
    for (let i = 0; i < row.length; i++) if (row[i] === undefined) row[i] = null;
    rows.push(row);
  }
  return rows.filter(r => r.some(x => x !== null && x !== ''));
};

/* ---------- PDF (text only) ---------- */
const DATE_LINE = /^(\d{1,2}[\/\-.]\d{1,2}(?:[\/\-.]\d{2,4})?|\d{1,2}\s+[A-Za-z]{3,9}(?:\s+\d{4})?)\s+(.+)$/;
const AMOUNT_RE = /(?<![\w.])(?:\(\s*)?[+-]?\$?\d[\d,]*\.\d{2}(?:\s*(?:CR|DR))?(?:\s*\))?/gi;
W.pdfNeedsYear = lines => lines.some(l => /^\s*\d{1,2}\s+[A-Za-z]{3,9}\s+(?!\d{4}\b)/.test(l) || /^\s*\d{1,2}[\/\-.]\d{1,2}\s+/.test(l));
W.pdfTable = function (lines, year) {
  const rows = [['Date', 'Description', 'Amount', 'Balance']];
  for (const line of lines) {
    const m = line.trim().match(DATE_LINE); if (!m) continue;
    let date = W.parseDate(m[1]);
    if (!date && year) {
      if (/^\d{1,2}[\/\-.]\d{1,2}$/.test(m[1])) date = W.parseDate(m[1] + '/' + year);
      else if (/^\d{1,2}\s+[A-Za-z]{3,9}$/.test(m[1])) date = W.parseDate(m[1] + ' ' + year);
    }
    if (!date) continue;
    const rest = m[2], amounts = [...rest.matchAll(AMOUNT_RE)];
    if (!amounts.length) continue;
    const last = amounts[amounts.length - 1];
    if (rest.slice(last.index + last[0].length).trim()) continue;       // text after the amounts: not a plain transaction row
    let first = last, second = '';
    if (amounts.length >= 2) { const a = amounts[amounts.length - 2]; if (!rest.slice(a.index + a[0].length, last.index).trim()) { first = a; second = last[0].trim(); } }
    const desc = rest.slice(0, first.index).trim();
    if (!desc) continue;
    rows.push([date, desc, first[0].trim(), second]);
  }
  return rows;
};
W.pdfLines = async function (buf) {
  const pdfjs = await import(new URL('./pdf/pdf.min.mjs', document.baseURI).href);
  pdfjs.GlobalWorkerOptions.workerSrc = new URL('./pdf/pdf.worker.min.mjs', document.baseURI).href;
  const doc = await pdfjs.getDocument({ data: new Uint8Array(buf), isEvalSupported: false, useSystemFonts: true, disableFontFace: true }).promise;
  const lines = [];
  try {
    if (doc.numPages > 150) throw new Error('This PDF has more than 150 pages. Use a smaller statement.');
    for (let n = 1; n <= doc.numPages; n++) {
      const page = await doc.getPage(n), text = await page.getTextContent(), grouped = [];
      for (const it of text.items) {
        if (!('str' in it) || !it.str.trim()) continue;
        const y = it.transform[5], x = it.transform[4];
        let g = grouped.find(r => Math.abs(r.y - y) < 2);
        if (!g) { g = { y, items: [] }; grouped.push(g); }
        g.items.push({ x, t: it.str });
      }
      grouped.sort((a, b) => b.y - a.y);
      for (const g of grouped) lines.push(g.items.sort((a, b) => a.x - b.x).map(i => i.t).join(' ').trim());
      page.cleanup();
    }
  } finally { await doc.destroy(); }
  return lines;
};

/* ---------- table -> transactions ---------- */
const HEAD_WORDS = /date|descr|detail|narrat|amount|debit|credit|merchant|memo|transaction|balance|payee|reference|type|category|particular|withdraw|deposit/i;
const text = v => (v == null ? '' : String(v).trim());
function dateCol(rows) {
  const width = Math.max(...rows.map(r => r.length), 0); let best = -1, bestN = 0;
  for (let c = 0; c < width; c++) { let n = 0; for (const r of rows) if (W.parseDate(r[c])) n++; if (n > bestN) { best = c; bestN = n; } }
  return bestN >= Math.max(1, rows.length * 0.5) ? best : -1;
}
W.mapTable = function (table) {
  const rows = table.filter(r => r && r.some(x => text(x) !== ''));
  let h = -1;
  for (let i = 0; i < Math.min(rows.length, 20); i++) {
    const cells = rows[i].map(text);
    const words = cells.filter(c => c && isNaN(Number(c.replace(/[$,]/g, ''))) && !W.parseDate(c) && HEAD_WORDS.test(c)).length;
    if (words >= 2) { h = i; break; }
  }
  const map = { header: h >= 0, card: -1, date: -1, desc: -1, desc2: -1, amount: -1, debit: -1, credit: -1, type: -1, category: -1 };
  let body;
  if (h >= 0) {
    const head = rows[h].map(c => text(c).toLowerCase()); body = rows.slice(h + 1);
    const find = re => head.findIndex(c => re.test(c));
    map.date = find(/^(transaction |trans\.? |posted |effective )?date|^when|posted/);
    const merch = find(/merchant name/);
    const hasMerch = merch >= 0 && body.some(r => text(r[merch]));
    const detailCol = find(/descr|details?$|narrat|memo|payee|particular|reference|transaction detail|name$/);
    map.desc = hasMerch ? merch : detailCol;
    map.desc2 = hasMerch ? detailCol : -1;
    map.amount = find(/^amount|^value|^transaction amount/);
    map.debit = find(/debit|withdraw|money out|paid out|spent|^dr\b/);
    map.credit = find(/credit|deposit|money in|paid in|^cr\b/);
    map.type = find(/transaction type|^type$|debit\/credit|dr\/cr|^cr\/dr/);
    map.card = find(/^(account number|card( number| no\.?)?)$/);
    map.category = find(/^category/);
    if (map.credit === map.debit) map.credit = -1;
    if (map.type >= 0 && (map.type === map.amount || map.type === map.debit || map.type === map.credit)) map.type = -1;
    if (map.debit >= 0 && map.credit >= 0) map.amount = -1;
    if (map.amount < 0 && map.debit >= 0 && map.credit < 0) { map.amount = map.debit; map.debit = -1; }
    if (map.date < 0) map.date = dateCol(body);
  } else {
    body = rows.filter(r => r.some(c => W.parseDate(c)));
    map.date = dateCol(body);
    const width = Math.max(...body.map(r => r.length), 0), numeric = [], texty = [];
    for (let c = 0; c < width; c++) {
      if (c === map.date) continue;
      let n = 0, t = 0, len = 0;
      for (const r of body) { const v = r[c]; if (W.parseMoney(v) !== null && /[\d]/.test(text(v)) && text(v).length < 18) n++; else if (text(v)) { t++; len += text(v).length; } }
      if (n >= body.length * 0.7) numeric.push(c); else if (t > 0) texty.push({ c, avg: len / t });
    }
    map.amount = numeric.length ? numeric[0] : -1;
    texty.sort((a, b) => b.avg - a.avg); map.desc = texty.length ? texty[0].c : -1;
  }
  return { map, body };
};
const INCOME_RE = /salary|wages|payroll|direct credit|transfer from|fast transfer|medicare|quorum|pay ?id|osko|cash deposit|deposit|dividend|interest|centrelink|bonus|reimburs|pmt-/;
const IN_WORDS = /^credit|\bcr\b|deposit|refund|received|interest paid/i;
W.rowsToTransactions = function (table, opts) {
  opts = opts || {};
  const { map, body } = W.mapTable(table);
  if (map.date < 0 || map.desc < 0 || (map.amount < 0 && map.debit < 0 && map.credit < 0)) {
    return { rows: [], skipped: body.length, sign: 'pos', ok: false, map, message: 'I could not find the date, description and amount columns.' };
  }
  const cell = (r, i) => (i >= 0 ? r[i] : null);
  const items = [];
  let skipped = 0;
  for (const r of body) {
    const date = W.parseDate(cell(r, map.date)), desc = text(cell(r, map.desc)) || text(cell(r, map.desc2));
    if (!date || !desc || /^(opening|closing|total|balance)\b/i.test(desc)) { skipped++; continue; }
    const catRaw = text(cell(r, map.category));
    let out = null, inn = null, signed = null, dir = null;
    if (map.debit >= 0 || map.credit >= 0) {
      const d = W.parseMoney(cell(r, map.debit)), c = W.parseMoney(cell(r, map.credit));
      if (d) out = Math.abs(d); else if (c) inn = Math.abs(c);
    } else {
      const raw = cell(r, map.amount), m = W.parseMoney(raw);
      if (m !== null) {
        signed = m; const s = text(raw);
        if (/\bCR\b/i.test(s)) dir = 'in'; else if (/\bDR\b/i.test(s)) dir = 'out';
        if (map.type >= 0 && signed > 0 && dir === null) dir = IN_WORDS.test(text(cell(r, map.type))) ? 'in' : 'out';
      }
    }
    if (out === null && inn === null && signed === null) { skipped++; continue; }
    const cm = map.card >= 0 ? /(\d{4})\D*$/.exec(text(cell(r, map.card))) : null;
    items.push({ date, desc, out, inn, signed, dir, catRaw, card: cm ? cm[1] : '' });
  }
  let sign = opts.sign || 'auto';
  if (sign === 'auto') {
    const s = items.filter(i => i.signed !== null && i.dir === null);
    const neg = s.filter(i => i.signed < 0).length, pos = s.length - neg;
    sign = neg > pos ? 'neg' : 'pos';
  }
  const rows = [];
  for (const it of items) {
    let spendAmt = 0, inAmt = 0;
    if (it.out !== null) spendAmt = it.out; else if (it.inn !== null) inAmt = it.inn;
    else if (it.dir === 'out') spendAmt = Math.abs(it.signed);
    else if (it.dir === 'in') inAmt = Math.abs(it.signed);
    else if (sign === 'neg') { if (it.signed < 0) spendAmt = -it.signed; else inAmt = it.signed; }
    else { if (it.signed > 0) spendAmt = it.signed; else inAmt = -it.signed; }
    const amount = spendAmt || inAmt;
    if (!amount) { skipped++; continue; }
    const lower = it.desc.toLowerCase();
    let type = spendAmt ? 'expense' : 'income';
    if (W.TRANSFER_RE.test(lower)) type = 'transfer';
    else if (inAmt && (/refund|reversal|chargeback|rfnd/.test(lower) || !INCOME_RE.test(lower))) type = 'refund';   // money back from a shop; real income (wages, payments from people) matches INCOME_RE
    rows.push({ date: it.date, merchant: it.desc, amount, type, bankCategory: it.catRaw, card: it.card });
  }
  return { rows, skipped, sign, ok: true, map };
};

/* ---------- JSON ---------- */
W.BACKUP_FORMAT = 'cezars-wallet-backup-v1';
const OLD_TYPES = { expense: 'expense', income: 'income', refund: 'refund', transfer: 'transfer' };
W.parseJsonImport = function (textIn) {
  let data;
  try { data = JSON.parse(String(textIn).replace(/^\uFEFF/, '')); } catch (e) { throw new Error('That file is not valid JSON.'); }
  if (data && data.format === W.BACKUP_FORMAT) return { kind: 'backup', data };
  if (data && data.format === W.BACKUP_FORMAT + '-encrypted') return { kind: 'encrypted', data };
  if (data && data.format === 'cezar-wallet-statement-import-v1' && Array.isArray(data.transactions)) {
    const groups = {};
    for (const t of data.transactions) {
      const date = W.parseDate(t.date), cents = Number(t.cents);
      if (!date || !isFinite(cents) || !cents) continue;
      const account = W.bankKey(t.bank || t.account);
      let type = OLD_TYPES[String(t.type || '').toLowerCase()] || (cents < 0 ? 'expense' : 'income');
      const row = { date, merchant: String(t.description || '').trim(), amount: Math.abs(cents), type, bankCategory: '' };
      if (W.CATEGORIES.includes(t.category)) row.category = t.category;
      (groups[account] = groups[account] || []).push(row);
    }
    return { kind: 'groups', groups: Object.keys(groups).map(a => ({ account: a, rows: groups[a] })) };
  }
  const list = Array.isArray(data) ? data : (data && Array.isArray(data.transactions) ? data.transactions : null);
  if (!list || !list.length || typeof list[0] !== 'object') throw new Error('I do not recognise this JSON file. Use a Cezar\u2019s Wallet backup or a list of transactions.');
  const keys = []; list.forEach(o => Object.keys(o || {}).forEach(k => { if (!keys.includes(k)) keys.push(k); }));
  const table = [keys].concat(list.map(o => keys.map(k => (o && o[k] != null ? o[k] : null))));
  return { kind: 'table', table };
};

/* ---------- files ---------- */
W.sniffFile = async function (file) {
  const head = (await file.slice(0, 600).text()).replace(/^\uFEFF/, '').trimStart();
  const name = file.name || '';
  if (head.startsWith('%PDF-') || /\.pdf$/i.test(name)) return 'pdf';
  const b = new Uint8Array(await file.slice(0, 4).arrayBuffer());
  if ((b[0] === 0x50 && b[1] === 0x4b) || /\.xlsx$/i.test(name)) return 'xlsx';
  if (head.startsWith('{') || head.startsWith('[') || /\.json$/i.test(name)) return 'json';
  if (/\.xls$/i.test(name)) return 'xls';
  return 'csv';
};
/* Returns { kind: 'table'|'groups'|'backup'|'encrypted'|'pdf', ... } */
W.readImportFile = async function (file) {
  if (file.size > 25 * 1024 * 1024) throw new Error('That file is over 25 MB.');
  const k = await W.sniffFile(file);
  if (k === 'xls') throw new Error('Old .xls files are not supported. In Excel choose Save As, then .xlsx or CSV.');
  if (k === 'xlsx') return { kind: 'table', table: await W.readXLSX(await file.arrayBuffer()), fileKind: 'Excel' };
  if (k === 'json') return Object.assign(W.parseJsonImport(await file.text()), { fileKind: 'JSON' });
  if (k === 'pdf') {
    const lines = await W.pdfLines(await file.arrayBuffer());
    if (!lines.length) throw new Error('This PDF has no readable text (it may be a scan). Export the statement as CSV or Excel instead.');
    return { kind: 'pdf', lines, needsYear: W.pdfNeedsYear(lines), fileKind: 'PDF' };
  }
  return { kind: 'table', table: W.parseCSV(await file.text()), fileKind: 'CSV' };
};

/* ---------- optional password for backups (WebCrypto) ---------- */
const b64 = u8 => { let s = ''; for (let i = 0; i < u8.length; i += 0x8000) s += String.fromCharCode.apply(null, u8.subarray(i, i + 0x8000)); return btoa(s); };
const unb64 = s => Uint8Array.from(atob(s), c => c.charCodeAt(0));
async function deriveKey(pass, salt) {
  const base = await crypto.subtle.importKey('raw', new TextEncoder().encode(pass), 'PBKDF2', false, ['deriveKey']);
  return crypto.subtle.deriveKey({ name: 'PBKDF2', salt, iterations: 250000, hash: 'SHA-256' }, base, { name: 'AES-GCM', length: 256 }, false, ['encrypt', 'decrypt']);
}
W.encryptBackup = async function (json, pass) {
  const salt = crypto.getRandomValues(new Uint8Array(16)), iv = crypto.getRandomValues(new Uint8Array(12));
  const ct = new Uint8Array(await crypto.subtle.encrypt({ name: 'AES-GCM', iv }, await deriveKey(pass, salt), new TextEncoder().encode(json)));
  return JSON.stringify({ format: W.BACKUP_FORMAT + '-encrypted', salt: b64(salt), iv: b64(iv), data: b64(ct) });
};
W.decryptBackup = async function (env, pass) {
  try {
    const pt = await crypto.subtle.decrypt({ name: 'AES-GCM', iv: unb64(env.iv) }, await deriveKey(pass, unb64(env.salt)), unb64(env.data));
    return JSON.parse(new TextDecoder().decode(pt));
  } catch (e) { throw new Error('Wrong password, or the file is damaged.'); }
};
W.b64 = b64; W.unb64 = unb64;

if (typeof module !== 'undefined' && module.exports) module.exports = W;
})(typeof window !== 'undefined' ? window : globalThis);
