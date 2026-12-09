// Small UI helpers shared by all pages.

// Bilingual label: English with Hindi underneath/next to it.
export const L = (en, hi) => `<span class="en">${en}</span>${hi ? `<span class="hi">${hi}</span>` : ''}`;
// Plain-text bilingual (for placeholders, alerts, WhatsApp)
export const T = (en, hi) => (hi ? `${en} / ${hi}` : en);

export function h(v) {
  return String(v ?? '').replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
}

export const num = v => { const n = Number(v); return Number.isFinite(n) ? n : 0; };
export function money(v) {
  const n = Math.round(num(v));
  return (n < 0 ? '-₹' : '₹') + Math.abs(n).toLocaleString('en-IN');
}

export const today = () => new Date().toLocaleDateString('en-CA'); // YYYY-MM-DD local
export function addDays(iso, d) {
  const dt = new Date(iso + 'T00:00:00');
  dt.setDate(dt.getDate() + d);
  return dt.toLocaleDateString('en-CA');
}
export function fmtDate(iso) {
  if (!iso) return '';
  const dt = new Date(String(iso).slice(0, 10) + 'T00:00:00');
  return dt.toLocaleDateString('en-IN', { day: '2-digit', month: 'short', year: '2-digit' });
}

export function toast(msg, isError = false) {
  const el = document.createElement('div');
  el.className = 'toast' + (isError ? ' error' : '');
  el.textContent = msg;
  document.body.appendChild(el);
  setTimeout(() => el.remove(), isError ? 5000 : 2500);
}

// In-page yes/no dialog (browser confirm() is blocked in some viewers).
export function ask(message) {
  return new Promise(resolve => {
    const wrap = document.createElement('div');
    wrap.className = 'dialog-wrap';
    wrap.innerHTML = `<div class="dialog" role="dialog" aria-modal="true">
      <p></p>
      <div class="grid2">
        <button class="btn" data-a="0">${L('Cancel', 'रद्द')}</button>
        <button class="btn primary" data-a="1">${L('Yes', 'हाँ')}</button>
      </div></div>`;
    wrap.querySelector('p').textContent = message;
    const done = v => { wrap.remove(); resolve(v); };
    wrap.addEventListener('click', e => {
      const b = e.target.closest('[data-a]');
      if (b) done(b.dataset.a === '1'); else if (e.target === wrap) done(false);
    });
    document.body.appendChild(wrap);
    wrap.querySelector('[data-a="1"]').focus();
  });
}

// In-page form dialog. Resolves with the form's fields as an object, or null on cancel.
export function dialogForm(title, fieldsHtml, okLabel = L('Save', 'सेव करें')) {
  return new Promise(resolve => {
    const wrap = document.createElement('div');
    wrap.className = 'dialog-wrap';
    wrap.innerHTML = `<form class="dialog form" autocomplete="off">
      <h3>${title}</h3>${fieldsHtml}
      <div class="grid2">
        <button type="button" class="btn" data-cancel>${L('Cancel', 'रद्द')}</button>
        <button class="btn primary">${okLabel}</button>
      </div></form>`;
    const f = wrap.querySelector('form');
    const done = v => { wrap.remove(); resolve(v); };
    f.onsubmit = e => { e.preventDefault(); done(Object.fromEntries(new FormData(f))); };
    wrap.addEventListener('click', e => { if (e.target.closest('[data-cancel]') || e.target === wrap) done(null); });
    document.body.appendChild(wrap);
    f.querySelector('input:not([type=hidden]), select')?.focus();
  });
}

export const go = path => { location.hash = '#/' + path; };

// Run an async action from a button: disables it while running, shows errors.
export async function busy(btn, fn) {
  if (btn) btn.disabled = true;
  try { await fn(); }
  catch (e) { console.error(e); toast('Error: ' + (e.message || e), true); }
  finally { if (btn) btn.disabled = false; }
}

export const byId = (rows) => Object.fromEntries(rows.map(r => [r.id, r]));
export const sum = (rows, f) => rows.reduce((s, r) => s + num(typeof f === 'function' ? f(r) : r[f]), 0);

export function emptyState(en, hi) {
  return `<div class="empty">${L(en, hi)}</div>`;
}

// Tile sizes offered in the size picker (others can still be typed).
export const SIZES = ['24x24', '2x4', '12x18', '2x2', '12x24', '16x16'];

// Collection days: index = JS getDay() (0 = Sunday)
export const DAYS = [['Sunday', 'रविवार'], ['Monday', 'सोमवार'], ['Tuesday', 'मंगलवार'], ['Wednesday', 'बुधवार'],
  ['Thursday', 'गुरुवार'], ['Friday', 'शुक्रवार'], ['Saturday', 'शनिवार']];
export const dayName = d => (d === null || d === undefined || d === '' ? '' : T(...DAYS[d]));
// "Handled by": empty = our own staff
export const handlerName = s => s || T('Our staff', 'अपना स्टाफ');
export const normSize = s => String(s || '').trim().replace(/\s*[xX×*]\s*/g, 'x');
export function allSizes(tiles) {
  const seen = new Set(SIZES);
  return [...SIZES, ...[...new Set(tiles.map(t => t.size).filter(s => s && !seen.has(s)))].sort()];
}

// [[size, tiles sorted by code], ...] in size order; tiles without a size come last as ''
export function groupBySize(tiles) {
  const sorted = tiles.slice().sort((a, b) => a.code.localeCompare(b.code, undefined, { numeric: true }));
  const groups = allSizes(tiles).map(s => [s, sorted.filter(t => t.size === s)]).filter(([, list]) => list.length);
  const none = sorted.filter(t => !t.size);
  if (none.length) groups.push(['', none]);
  return groups;
}
export const sizeTitle = s => s || T('No size', 'बिना साइज़');

export function tileLabel(t) {
  if (!t) return '?';
  return `${t.code}${t.size ? ' · ' + t.size : ''}`;
}

// <datalist> of tiles for the code pickers
export function tileDatalist(tiles, id = 'tiles-dl') {
  return `<datalist id="${id}">${tiles.slice().sort((a, b) => a.code.localeCompare(b.code))
    .map(t => `<option value="${h(t.code)}">${h(t.size)} ${h(t.name)}</option>`).join('')}</datalist>`;
}
export function findTile(tiles, code) {
  const c = String(code || '').trim().toLowerCase();
  return tiles.find(t => t.code.toLowerCase() === c);
}

export function waLink(phone, text) {
  let p = String(phone || '').replace(/\D/g, '');
  if (p.length === 10) p = '91' + p;
  return `https://wa.me/${p}?text=${encodeURIComponent(text)}`;
}
