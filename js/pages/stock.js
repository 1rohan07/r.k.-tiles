import * as db from '../db.js';
import { L, T, h, num, today, fmtDate, toast, go, busy, byId, emptyState, tileLabel, tileDatalist, findTile, groupBySize, sizeTitle } from '../ui.js';
import { stockByTile, godownOf, samplesAtCounter, MOVE_LABEL } from '../calc.js';
import { parseLines, sheetToLines, readSheet, ocrImage } from '../importer.js';
import { addTileBtn, quickAddTile } from '../quick.js';

const STOCK_FLAG = {
  check: ['Code guessed, please check', 'कोड अंदाज़े से, जाँचें'],
  unknown: ['Code not in tile list', 'कोड लिस्ट में नहीं'],
  qty: ['Boxes missing', 'डिब्बे नहीं लिखे'],
};

// ---------- Stock list ----------
export async function stockPage({ el, query }) {
  const { tiles, stock_moves } = await db.load('tiles', 'stock_moves');
  const stock = stockByTile(stock_moves);
  const info = t => {
    const s = stock.get(t.id) || { godown: 0, samplesOut: 0 };
    return { t, ...s, low: s.godown < (t.low_stock || 0) || s.godown < 0 };
  };
  const groups = groupBySize(tiles).map(([size, list]) => [size, list.map(info)]);
  const totalBoxes = groups.reduce((a, [, rows]) => a + rows.reduce((b, r) => b + r.godown, 0), 0);
  const pick = query.size ?? '';
  el.innerHTML = `
    <div class="row-head"><h2>${L('Stock List', 'स्टॉक लिस्ट')}</h2>
      <a class="btn" href="#/tile/new">＋ ${L('Tile', 'टाइल')}</a></div>
    <div class="actions">
      <a class="btn primary" href="#/stock/inward">${L('Factory Inward', 'फैक्ट्री माल आया')}</a>
      <a class="btn" href="#/stock/samples">${L('Samples', 'सैंपल')}</a>
      <a class="btn" href="#/stock/adjust">${L('Correction', 'सुधार')}</a>
      <a class="btn" href="#/tiles">${L('Tiles & rates', 'टाइल और रेट')}</a>
      <a class="btn" href="#/godown">🚚 ${L('To deliver', 'भेजना बाकी')}</a>
    </div>
    <div class="chips" id="chips">
      <button type="button" class="chip" data-size="*">${T('All sizes', 'सभी साइज़')}</button>
      ${groups.map(([s, rows]) => `<button type="button" class="chip" data-size="${h(s)}">${h(sizeTitle(s))} <span>${rows.length}</span></button>`).join('')}
    </div>
    <div class="filters">
      <input type="search" id="q" placeholder="${T('Search code / name', 'कोड / नाम खोजें')}">
      <label class="check"><input type="checkbox" id="low" ${query.low ? 'checked' : ''}> ${L('Low only', 'सिर्फ कम')}</label>
    </div>
    ${groups.map(([s, rows]) => `
    <div class="size-sec" data-size="${h(s)}">
      <h3 class="size-title">${h(sizeTitle(s))} <small>${rows.length} ${T('tiles', 'टाइल')} · ${rows.reduce((a, r) => a + r.godown, 0)} ${T('boxes', 'डिब्बे')}</small></h3>
      <div class="list stock-list">
        <div class="row head"><span>${L('Tile', 'टाइल')}</span><span class="nums3"><span>${L('Warehouse', 'गोदाम')}</span><span>${L('Samples out', 'सैंपल बाहर')}</span></span></div>
        ${rows.map(r => `<a class="row ${r.low ? 'low' : ''}" href="#/tile/${r.t.id}" data-q="${h((r.t.code + ' ' + r.t.name).toLowerCase())}" data-low="${r.low ? 1 : ''}">
          <span><b>${h(r.t.code)}</b> <small>${h(r.t.name)}</small></span>
          <span class="nums3"><b>${r.godown}</b><span>${r.samplesOut || ''}</span></span></a>`).join('')}
      </div>
    </div>`).join('') || emptyState('No tiles yet. Add your tile codes first.', 'अभी कोई टाइल नहीं')}
    <div class="total">${L('Total boxes in warehouse', 'गोदाम में कुल डिब्बे')}: <b>${totalBoxes}</b></div>`;
  let size = groups.some(([s]) => s === pick) ? pick : '*';
  const apply = () => {
    const q = el.querySelector('#q').value.toLowerCase(), lowOnly = el.querySelector('#low').checked;
    el.querySelectorAll('.chip').forEach(c => c.classList.toggle('on', c.dataset.size === size));
    el.querySelectorAll('.size-sec').forEach(sec => {
      let any = false;
      sec.querySelectorAll('a.row').forEach(r => {
        const show = r.dataset.q.includes(q) && (!lowOnly || r.dataset.low);
        r.classList.toggle('hidden', !show); any ||= show;
      });
      sec.classList.toggle('hidden', !any || (size !== '*' && sec.dataset.size !== size));
    });
  };
  el.querySelector('#chips').onclick = e => { const c = e.target.closest('.chip'); if (c) {
    size = c.dataset.size; apply();
    history.replaceState(null, '', '#/stock' + (size === '*' ? '' : '?size=' + encodeURIComponent(size))); // keep choice on refresh
  } };
  el.querySelectorAll('#q,#low').forEach(i => i.addEventListener('input', apply));
  apply();
}

// ---------- One tile: summary + history ----------
export async function tilePage({ el, id }) {
  const { tiles, stock_moves, counters, parchis } = await db.load('tiles', 'stock_moves', 'counters', 'parchis');
  const t = tiles.find(x => x.id === id);
  if (!t) { el.innerHTML = emptyState('Tile not found', 'टाइल नहीं मिली'); return; }
  const C = byId(counters), P = byId(parchis);
  const moves = stock_moves.filter(m => m.tile_id === id).sort((a, b) => b.date.localeCompare(a.date) || b.created_at.localeCompare(a.created_at));
  const s = stockByTile(moves).get(id) || { godown: 0, samplesOut: 0 };
  const atCounters = counters.map(c => [c, samplesAtCounter(moves, c.id).get(id) || 0]).filter(([, q]) => q);
  el.innerHTML = `
    <div class="card">
      <div class="row-head"><h2>${h(t.code)}</h2><a href="#/tile/${id}/edit">${L('Edit', 'बदलें')}</a></div>
      <p>${h(t.size)} ${h(t.name)} · ${L('Default rate', 'सामान्य रेट')} ₹${num(t.default_rate)}</p>
      <div class="grid2">
        <div class="stat ${s.godown < (t.low_stock || 0) ? 'bad' : ''}"><b>${s.godown}</b>${L('Boxes in warehouse', 'गोदाम में डिब्बे')}</div>
        <div class="stat"><b>${s.samplesOut}</b>${L('Sample boxes out', 'सैंपल बाहर')}</div>
      </div>
    </div>
    <div class="actions">
      <a class="btn primary" href="#/stock/inward?tile=${encodeURIComponent(t.code)}">${L('Factory Inward', 'फैक्ट्री माल आया')}</a>
      <a class="btn" href="#/stock/adjust?tile=${encodeURIComponent(t.code)}">${L('Correction', 'सुधार')}</a>
    </div>
    ${atCounters.length ? `<h3>${L('Samples at dealers', 'डीलर पर सैंपल')}</h3><div class="list">${atCounters.map(([c, q]) =>
      `<a class="row" href="#/counter/${c.id}"><span>${h(c.name)}</span><b>${q}</b></a>`).join('')}</div>` : ''}
    <h3>${L('History', 'हिसाब')}</h3>
    <div class="list">${moves.map(m => `
      <${m.parchi_id ? `a href="#/parchi/${m.parchi_id}"` : 'div'} class="row">
        <span>${L(...MOVE_LABEL[m.type])}<br><small>${fmtDate(m.date)}
          ${m.counter_id ? '· ' + h(C[m.counter_id]?.name || '') : ''}
          ${m.parchi_id && P[m.parchi_id]?.parchi_no ? '#' + h(P[m.parchi_id].parchi_no) : ''}
          ${m.note ? '· ' + h(m.note) : ''}</small></span>
        <b class="${m.qty < 0 ? 'bad-text' : 'good-text'}">${m.qty > 0 ? '+' : ''}${m.qty}</b>
      </${m.parchi_id ? 'a' : 'div'}>`).join('') || emptyState('No movement yet', 'अभी कोई हिसाब नहीं')}</div>`;
}

// ---------- Factory inward (many tiles at once) ----------
export async function inwardPage({ el, query }) {
  const tiles = await db.all('tiles');
  el.innerHTML = `
    <h2>${L('Factory Inward', 'फैक्ट्री से माल आया')}</h2>
    ${tileDatalist(tiles)}
    <details class="card reader" ${query.read ? 'open' : ''}>
      <summary>📷 ${L('Fill from photo / notes / Excel', 'फोटो / नोट्स / एक्सेल से भरें')}</summary>
      <p><small>${L('One tile per line: tile code and boxes, e.g. "GV601 24x24 40". Photo of the factory bill or a handwritten list, typed notes, or Excel.',
        'हर लाइन में टाइल कोड और डिब्बे, जैसे "GV601 24x24 40"। फैक्ट्री बिल की फोटो, हाथ की लिस्ट, नोट्स या एक्सेल।')}</small></p>
      <div class="import-src">
        <label class="btn">🖼 ${L('Photo / screenshot', 'फोटो / स्क्रीनशॉट')}<input type="file" id="img" accept="image/*" hidden></label>
        <label class="btn">📊 ${L('Excel / CSV', 'एक्सेल')}<input type="file" id="xls" accept=".xlsx,.xls,.csv,.txt" hidden></label>
      </div>
      <div class="progress-bar hidden" id="pb"><div></div><span></span></div>
      <label class="form-label">${L('Or paste the text', 'या टेक्स्ट पेस्ट करें')}
        <textarea id="txt" rows="6" placeholder="GV601 40&#10;FL-401 2x2 - 25 box&#10;MT1201 12"></textarea></label>
      <button type="button" class="btn primary big" id="read">${L('Read into the list below', 'नीचे लिस्ट में भरें')} ↓</button>
      <div id="unread"></div>
    </details>
    <form class="card form" id="f" autocomplete="off">
      <div class="grid2">
        <label>${L('Date', 'तारीख')}<input name="date" type="date" value="${today()}" required></label>
        <label>${L('Bill / truck no.', 'बिल / गाड़ी नं.')}<input name="note"></label>
      </div>
      <div id="rows"></div>
      <button type="button" class="btn" id="add">＋ ${L('Add tile', 'टाइल जोड़ें')}</button>
      <button class="btn primary big">${L('Add to warehouse', 'गोदाम में जोड़ें')}</button>
    </form>`;
  const rowsEl = el.querySelector('#rows');
  const refreshRow = r => {
    const code = r.querySelector('.code').value, t = findTile(tiles, code), info = r.querySelector('.info');
    info.innerHTML = t ? h(`${t.size} ${t.name}`) : code ? `<span class="bad-text">${T('Unknown code', 'कोड नहीं मिला')}</span> ${addTileBtn(code.trim())}` : '';
  };
  rowsEl.addEventListener('click', async e => {
    const q = e.target.closest('[data-quick-tile]');
    if (!q) return;
    const r = q.closest('.item-row');
    const t = await quickAddTile(q.dataset.quickTile, tiles, el);
    if (t) { r.querySelector('.code').value = t.code; r.classList.remove('flag'); refreshRow(r); }
  });
  const addRow = (code = '', qty = '', flag = '', raw = '') => {
    const r = document.createElement('div');
    r.className = 'item-row simple' + (flag ? ' flag' : '');
    r.innerHTML = `<input class="code" list="tiles-dl" placeholder="${T('Tile code', 'टाइल कोड')}" value="${h(code)}">
      <input class="qty" type="number" inputmode="numeric" min="1" placeholder="${T('Boxes', 'डिब्बे')}" value="${h(qty)}">
      <small class="info"></small>
      ${raw ? `<small class="raw">“${h(raw)}”${flag ? ` · <b>${L(...STOCK_FLAG[flag])}</b>` : ''}</small>` : ''}`;
    rowsEl.appendChild(r);
    refreshRow(r);
  };
  rowsEl.addEventListener('input', e => refreshRow(e.target.closest('.item-row')));
  addRow(query.tile || ''); addRow(); addRow();
  el.querySelector('#add').onclick = () => addRow();
  const f = el.querySelector('#f');

  // ----- fill the rows from a photo / notes / Excel -----
  const txt = el.querySelector('#txt'), pb = el.querySelector('#pb');
  const progress = (p, label) => {
    pb.classList.remove('hidden');
    pb.querySelector('div').style.width = Math.round(p * 100) + '%';
    pb.querySelector('span').textContent = label;
  };
  const read = () => {
    if (!txt.value.trim()) return toast(T('Nothing to read', 'पढ़ने को कुछ नहीं'), true);
    const { groups, unread } = parseLines(txt.value.split(/\r?\n/), tiles, []);
    const items = groups.flatMap(g => g.items);
    // keep rows the user already filled, drop the empty ones
    [...rowsEl.children].forEach(r => { if (!r.querySelector('.code').value.trim() && !r.querySelector('.qty').value) r.remove(); });
    items.forEach(it => addRow(it.code, it.qty, it.flag, it.raw));
    const head = groups.find(g => g.counterText);
    if (head && !f.note.value) f.note.value = head.counterText;
    const dated = groups.find(g => g.date && g.date !== today());
    if (dated) f.date.value = dated.date;
    el.querySelector('#unread').innerHTML = unread.length ? `<div class="card unread">
      <b>${L("Couldn't read these lines", 'ये लाइनें समझ नहीं आईं')}</b>
      <ul>${unread.map(u => `<li>${h(u)}</li>`).join('')}</ul></div>` : '';
    if (!items.length) return toast(T('No tile codes found', 'कोई टाइल कोड नहीं मिला'), true);
    toast(`${items.length} ${T('lines filled. Check them, then tap Add to warehouse.', 'लाइनें भरीं, जाँचकर "गोदाम में जोड़ें" दबाएँ')}`);
    f.scrollIntoView({ behavior: 'smooth', block: 'start' });
  };
  el.querySelector('#read').onclick = read;
  el.querySelector('#img').onchange = async e => {
    const file = e.target.files[0]; e.target.value = '';
    if (!file) return;
    try {
      txt.value = (await ocrImage(file, (p, stage) => progress(p, stage === 'reading'
        ? T('Reading picture…', 'फोटो पढ़ रहे हैं…') + ' ' + Math.round(p * 100) + '%'
        : T('Preparing… (first time takes longer)', 'तैयारी… (पहली बार ज़्यादा समय)')))).trim();
      pb.classList.add('hidden');
      read();
    } catch (err) {
      pb.classList.add('hidden');
      toast(T('Could not read the picture: ', 'फोटो नहीं पढ़ी: ') + (err.message || err), true);
    }
  };
  el.querySelector('#xls').onchange = async e => {
    const file = e.target.files[0]; e.target.value = '';
    if (!file) return;
    try { txt.value = sheetToLines(await readSheet(file)).join('\n'); read(); }
    catch (err) { toast(T('Could not open the file: ', 'फ़ाइल नहीं खुली: ') + (err.message || err), true); }
  };
  f.onsubmit = e => {
    e.preventDefault();
    busy(f.querySelector('.primary'), async () => {
      const moves = [];
      for (const r of rowsEl.children) {
        const code = r.querySelector('.code').value.trim(), qty = num(r.querySelector('.qty').value);
        if (!code && !qty) continue;
        const t = findTile(tiles, code);
        if (!t) return toast(T(`Unknown tile code "${code}"`, 'टाइल कोड नहीं मिला'), true);
        if (qty <= 0) return toast(T('Enter boxes', 'डिब्बे भरें'), true);
        moves.push({ tile_id: t.id, qty, type: 'factory_in', date: f.date.value, note: f.note.value.trim(), created_by: db.who() });
      }
      if (!moves.length) return toast(T('Add at least one tile', 'कम से कम एक टाइल जोड़ें'), true);
      await db.insert('stock_moves', moves);
      toast(T('Added to warehouse', 'गोदाम में जुड़ गया') + ' ✓');
      go('stock');
    });
  };
}

// ---------- Give / return sample boxes ----------
export async function samplesPage({ el, query }) {
  const { tiles, counters, stock_moves } = await db.load('tiles', 'counters', 'stock_moves');
  const list = counters.filter(c => !c.is_own_shop).sort((a, b) => a.name.localeCompare(b.name));
  el.innerHTML = `
    <h2>${L('Sample boxes', 'सैंपल डिब्बे')}</h2>
    ${tileDatalist(tiles)}
    <form class="card form" id="f" autocomplete="off">
      <label>${L('Dealer', 'डीलर')}<select name="counter" required><option value="">—</option>
        ${list.map(c => `<option value="${c.id}" ${c.id === query.counter ? 'selected' : ''}>${h(c.name)}</option>`).join('')}</select></label>
      <div class="grid2">
        <label>${L('Tile code', 'टाइल कोड')}<input name="code" list="tiles-dl" required></label>
        <label>${L('Boxes', 'डिब्बे')}<input name="qty" type="number" inputmode="numeric" min="1" value="1" required></label>
      </div>
      <p id="info"><small></small></p>
      <div class="grid2">
        <button class="btn primary big" value="sample_out">${L('Give', 'दिए')} →</button>
        <button class="btn big" value="sample_back">← ${L('Returned', 'वापस आए')}</button>
      </div>
    </form>`;
  const f = el.querySelector('#f');
  const info = () => {
    const t = findTile(tiles, f.code.value);
    const at = f.counter.value && t ? (samplesAtCounter(stock_moves, f.counter.value).get(t.id) || 0) : null;
    el.querySelector('#info small').innerHTML = t
      ? `${h(t.size)} · ${T('Warehouse', 'गोदाम')}: ${godownOf(stockByTile(stock_moves), t.id)}${at !== null ? ` · ${T('At this dealer', 'इस डीलर पर')}: ${at}` : ''}`
      : '';
  };
  f.addEventListener('input', info);
  f.onsubmit = e => {
    e.preventDefault();
    const type = e.submitter?.value || 'sample_out';
    busy(e.submitter, async () => {
      const t = findTile(tiles, f.code.value);
      if (!t) return toast(T('Unknown tile code', 'टाइल कोड नहीं मिला'), true);
      const q = num(f.qty.value);
      await db.insert('stock_moves', { tile_id: t.id, qty: type === 'sample_out' ? -q : q, type, counter_id: f.counter.value, date: today(), created_by: db.who() });
      toast(T('Saved', 'सेव हो गया') + ' ✓');
      go('counter/' + f.counter.value);
    });
  };
}

// ---------- Stock correction after physical count ----------
export async function adjustPage({ el, query }) {
  const { tiles, stock_moves } = await db.load('tiles', 'stock_moves');
  const stock = stockByTile(stock_moves);
  el.innerHTML = `
    <h2>${L('Stock correction', 'स्टॉक सुधार')}</h2>
    <p><small>${L('Count the boxes in the warehouse and enter the real number. The app records the difference.', 'गोदाम में गिनकर असली संख्या भरें।')}</small></p>
    ${tileDatalist(tiles)}
    <form class="card form" id="f" autocomplete="off">
      <label>${L('Tile code', 'टाइल कोड')}<input name="code" list="tiles-dl" required value="${h(query.tile || '')}"></label>
      <p id="cur"></p>
      <label>${L('Actual boxes counted', 'गिने हुए डिब्बे')}<input name="count" type="number" inputmode="numeric" min="0" required></label>
      <label>${L('Reason', 'कारण')}<input name="note" placeholder="${T('e.g. broken, counting', 'जैसे टूटा, गिनती')}" required></label>
      <button class="btn primary big">${L('Save', 'सेव करें')}</button>
    </form>`;
  const f = el.querySelector('#f');
  const cur = () => {
    const t = findTile(tiles, f.code.value);
    el.querySelector('#cur').innerHTML = t ? `${L('App shows', 'ऐप में')}: <b>${godownOf(stock, t.id)}</b> ${T('boxes', 'डिब्बे')}` : '';
  };
  f.code.addEventListener('input', cur); cur();
  f.onsubmit = e => {
    e.preventDefault();
    busy(f.querySelector('button'), async () => {
      const t = findTile(tiles, f.code.value);
      if (!t) return toast(T('Unknown tile code', 'टाइल कोड नहीं मिला'), true);
      const diff = num(f.count.value) - godownOf(stock, t.id);
      if (!diff) { toast(T('Already correct', 'पहले से सही है')); return go('tile/' + t.id); }
      await db.insert('stock_moves', { tile_id: t.id, qty: diff, type: 'adjust', date: today(), note: f.note.value.trim(), created_by: db.who() });
      toast(T('Corrected', 'सुधार हो गया') + ` (${diff > 0 ? '+' : ''}${diff})`);
      go('tile/' + t.id);
    });
  };
}
