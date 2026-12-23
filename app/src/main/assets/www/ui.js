/* Cezar's Wallet - small drawing helpers: icons, charts, sheets, messages. */
(function (root) {
'use strict';
const W = root.W = root.W || {};
const U = W.ui = {};

U.esc = s => String(s == null ? '' : s).replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
const P = {
  home: '<path d="M3 11l9-8 9 8v9a1 1 0 0 1-1 1h-5v-6h-6v6H4a1 1 0 0 1-1-1z"/>',
  list: '<path d="M8 6h13M8 12h13M8 18h13M3 6h.01M3 12h.01M3 18h.01"/>',
  target: '<circle cx="12" cy="12" r="9"/><circle cx="12" cy="12" r="5"/><circle cx="12" cy="12" r="1"/>',
  bulb: '<path d="M9 18h6M10 22h4M12 2a7 7 0 0 0-4 12.7c.6.5 1 1.2 1 2V17h6v-.3c0-.8.4-1.5 1-2A7 7 0 0 0 12 2z"/>',
  more: '<circle cx="5" cy="12" r="1.6"/><circle cx="12" cy="12" r="1.6"/><circle cx="19" cy="12" r="1.6"/>',
  plus: '<path d="M12 5v14M5 12h14"/>', chevL: '<path d="M15 6l-6 6 6 6"/>', chevR: '<path d="M9 6l6 6-6 6"/>',
  search: '<circle cx="11" cy="11" r="7"/><path d="M21 21l-4.3-4.3"/>', close: '<path d="M6 6l12 12M18 6L6 18"/>',
  upload: '<path d="M12 16V4M7 9l5-5 5 5M4 16v3a1 1 0 0 0 1 1h14a1 1 0 0 0 1-1v-3"/>',
  save: '<path d="M12 4v12M7 11l5 5 5-5M4 20h16"/>',
  shield: '<path d="M12 3l8 3v6c0 5-3.5 8-8 9-4.5-1-8-4-8-9V6z"/><path d="M9 12l2 2 4-4"/>',
  bell: '<path d="M6 8a6 6 0 0 1 12 0c0 7 3 8 3 8H3s3-1 3-8M10 21h4"/>',
  trash: '<path d="M4 7h16M10 11v6M14 11v6M6 7l1 13h10l1-13M9 7V4h6v3"/>',
  check: '<path d="M5 12l5 5 9-10"/>', warn: '<path d="M12 3l10 18H2zM12 10v5M12 18h.01"/>',
  repeat: '<path d="M17 2l4 4-4 4M3 11V9a3 3 0 0 1 3-3h15M7 22l-4-4 4-4M21 13v2a3 3 0 0 1-3 3H3"/>',
  phone: '<rect x="7" y="2" width="10" height="20" rx="2"/><path d="M11 18h2"/>',
  contrast: '<circle cx="12" cy="12" r="9"/><path d="M12 3a9 9 0 0 1 0 18z" fill="currentColor"/>',
  lock: '<rect x="5" y="11" width="14" height="10" rx="2"/><path d="M8 11V8a4 4 0 0 1 8 0v3"/>',
  layout: '<rect x="3" y="3" width="7" height="9" rx="1"/><rect x="14" y="3" width="7" height="5" rx="1"/><rect x="14" y="12" width="7" height="9" rx="1"/><rect x="3" y="16" width="7" height="5" rx="1"/>',
  tag: '<path d="M3 12V4h8l10 10-8 8z"/><circle cx="7.5" cy="8.5" r="1"/>',
  info: '<circle cx="12" cy="12" r="9"/><path d="M12 8h.01M11 12h1v5h1"/>',
  sparkle: '<path d="M12 3l2.2 5.8L20 11l-5.8 2.2L12 19l-2.2-5.8L4 11l5.8-2.2z"/>',
  calendar: '<rect x="3" y="5" width="18" height="16" rx="2"/><path d="M3 10h18M8 3v4M16 3v4"/>',
  up: '<path d="M12 19V5M6 11l6-6 6 6"/>', down: '<path d="M12 5v14M6 13l6 6 6-6"/>',
  file: '<path d="M14 3H7a2 2 0 0 0-2 2v14a2 2 0 0 0 2 2h10a2 2 0 0 0 2-2V8z"/><path d="M14 3v5h5"/>'
};
U.icon = (n, s) => '<svg width="' + (s || 22) + '" height="' + (s || 22) + '" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.9" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">' + (P[n] || '') + '</svg>';

U.initials = s => { const w = String(s || '?').replace(/[^A-Za-z0-9 ]/g, ' ').trim().split(/\s+/); return ((w[0] || '?')[0] + (w[1] ? w[1][0] : (w[0] || '')[1] || '')).toUpperCase(); };

/* Doughnut chart. rows: [{key, label, amount, color}] */
U.donut = function (rows, total, activeKey, centerTop, centerBottom) {
  const R = 54, C = 2 * Math.PI * R, GAP = rows.length > 1 ? 2.5 : 0;
  let off = 0, segs = '';
  for (const r of rows) {
    const len = Math.max(0, r.amount / total * C - GAP);
    const sel = r.key === activeKey;
    segs += '<circle class="seg-c" data-act="cat" data-cat="' + U.esc(r.key) + '" cx="80" cy="80" r="' + R + '" fill="none" stroke="' + r.color + '" stroke-width="' + (sel ? 24 : 18) + '" stroke-dasharray="' + len.toFixed(2) + ' ' + (C - len).toFixed(2) + '" stroke-dashoffset="' + (-off).toFixed(2) + '" transform="rotate(-90 80 80)"><title>' + U.esc(r.label) + '</title></circle>';
    off += r.amount / total * C;
  }
  return '<svg viewBox="0 0 160 160" role="img" aria-label="Spending by category">' + (rows.length ? segs : '<circle cx="80" cy="80" r="' + R + '" fill="none" stroke="var(--surface2)" stroke-width="18"/>') +
    '<text x="80" y="76" text-anchor="middle" style="fill:var(--muted);font:11px var(--f)">' + U.esc(centerTop) + '</text>' +
    '<text x="80" y="96" text-anchor="middle" style="fill:var(--ink);font:600 17px var(--fd)">' + U.esc(centerBottom) + '</text></svg>';
};

/* Month bars. data: [{ym, spent}] */
U.trend = function (data, selected) {
  const W_ = 320, H = 150, L = 6, B = 24, T = 20, n = data.length, slot = (W_ - L * 2) / n, bw = Math.min(34, slot * 0.62);
  const max = Math.max(1, ...data.map(d => d.spent)), ih = H - B - T;
  let s = '<svg class="trend" viewBox="0 0 ' + W_ + ' ' + H + '" role="img" aria-label="Spending in each of the last ' + n + ' months">';
  s += '<line x1="' + L + '" x2="' + (W_ - L) + '" y1="' + (H - B) + '" y2="' + (H - B) + '" stroke="var(--line)" stroke-width="1.5"/>';
  data.forEach((d, i) => {
    const cx = L + slot * i + slot / 2, h = d.spent ? Math.max(4, d.spent / max * ih) : 0, sel = d.ym === selected, y = H - B - h;
    s += '<g class="bar-b" data-act="month" data-ym="' + d.ym + '"><title>' + W.monthLabel(d.ym) + ': ' + W.fmt0(d.spent) + '</title><rect x="' + (cx - slot / 2) + '" y="0" width="' + slot + '" height="' + H + '" fill="transparent"/>';
    if (h) s += '<path d="M' + (cx - bw / 2) + ',' + (H - B) + ' v' + (-(h - 5)) + ' a5,5 0 0 1 5,-5 h' + (bw - 10) + ' a5,5 0 0 1 5,5 v' + (h - 5) + ' z" fill="var(--c1)" opacity="' + (sel ? 1 : 0.38) + '"/>';
    if (sel && d.spent) s += '<text x="' + cx + '" y="' + (y - 6) + '" text-anchor="middle" style="fill:var(--ink);font:600 11.5px var(--f)">' + W.fmtK(d.spent) + '</text>';
    s += '<text x="' + cx + '" y="' + (H - 7) + '" text-anchor="middle"' + (sel ? ' style="fill:var(--ink);font-weight:600"' : '') + '>' + W.monthLabel(d.ym, true) + '</text></g>';
  });
  return s + '</svg>';
};

/* One transaction row (button, so it can be tapped and focused) */
U.txRow = function (t, opts) {
  opts = opts || {};
  const acct = W.ACCOUNTS[t.account] || W.ACCOUNTS.other, inn = t.type === 'income' || t.type === 'refund';
  const cat = t.type === 'transfer' ? 'Transfer' : t.type === 'income' ? 'Money in' : W.catLabel(t.category);
  const holder = t.card && U.holders ? U.holders[t.card] : '';
  const multi = t.sources && t.sources.length > 1 ? ' \u00b7 ' + t.sources.length + ' sources' : '';
  const bg = t.type === 'transfer' || t.type === 'income' ? 'var(--cx)' : W.catColor(t.category === W.REVIEW ? '' : t.category);
  return '<button class="row" data-act="tx" data-id="' + U.esc(t.id) + '"><span class="av" style="background:' + bg + '">' + U.esc(U.initials(t.merchant)) + '</span><span class="mid"><div class="t">' + U.esc(t.merchant) + '</div><div class="s">' +
    (t.category === W.REVIEW && t.type === 'expense' ? '<span style="color:var(--warn);font-weight:600">Needs a category</span>' : U.esc(cat)) + ' \u00b7 ' + U.esc(acct.short + (t.acct ? ' ' + t.acct : '')) + (holder ? ' \u00b7 ' + U.esc(holder) : '') + (opts.date ? ' \u00b7 ' + W.dayLabel(t.date) : '') + multi + '</div></span>' +
    '<span class="amt num' + (inn ? ' in' : '') + '">' + (inn ? '+' : '') + W.fmt(t.amount) + '</span></button>';
};

/* Sheets and messages */
U.openSheet = function (html) {
  U.closeSheet(true);
  const wrap = document.createElement('div'); wrap.id = 'sheet-wrap';
  wrap.innerHTML = '<div class="backdrop" data-act="close-sheet"></div><div class="sheet" role="dialog" aria-modal="true"><div class="grab"></div>' + html + '</div>';
  document.body.appendChild(wrap);
  const first = wrap.querySelector('input:not([type=checkbox]),select'); if (first && !/Android/i.test(navigator.userAgent)) first.focus();
};
U.closeSheet = function (quiet) { const w = document.getElementById('sheet-wrap'); if (w) w.remove(); return !!w; };
U.sheetOpen = () => !!document.getElementById('sheet-wrap');
let tt;
U.toast = function (m) { const t = document.getElementById('toast'); if (!t) return; t.textContent = m; t.classList.add('on'); clearTimeout(tt); tt = setTimeout(() => t.classList.remove('on'), 3200); };
U.reduced = () => !!(root.matchMedia && root.matchMedia('(prefers-reduced-motion: reduce)').matches);
U.countUp = function (el, to, ms) {
  if (!el) return;
  const from = Number(el.getAttribute('data-from') || 0);
  if (U.reduced() || from === to) { el.textContent = W.fmt0(to); el.setAttribute('data-from', to); return; }
  const t0 = performance.now();
  (function step(now) { const p = Math.min(1, (now - t0) / (ms || 600)), e = 1 - Math.pow(1 - p, 3); el.textContent = W.fmt0(Math.round(from + (to - from) * e)); if (p < 1) requestAnimationFrame(step); else el.setAttribute('data-from', to); })(t0);
};

if (typeof module !== 'undefined' && module.exports) module.exports = U;
})(typeof window !== 'undefined' ? window : globalThis);
