import * as db from '../db.js';
import { L, T, h, num, today, addDays, toast, go, busy, ask, emptyState, allSizes, normSize, groupBySize, sizeTitle } from '../ui.js';
import { locationNames, handlerNames } from '../quick.js';

// ---------- More menu ----------
export async function morePage({ el }) {
  el.innerHTML = `
    <h2>${L('More', 'और')}</h2>
    <div class="menu">
      <a href="#/import">📥 ${L('Import sales (notes / photo / Excel)', 'बिक्री इम्पोर्ट')}</a>
      <a href="#/godown">▦ ${L('Warehouse: to deliver', 'गोदाम: भेजना बाकी')}</a>
      <a href="#/stock/inward">🚚 ${L('Factory Inward', 'फैक्ट्री माल आया')}</a>
      <a href="#/stock/inward?read=1">📷 ${L('Stock from photo / notes', 'फोटो / नोट्स से स्टॉक')}</a>
      <a href="#/stock/samples">🧱 ${L('Give / return samples', 'सैंपल दें / वापस')}</a>
      <a href="#/retail/new">🏪 ${L('Shop Sale (retail)', 'दुकान बिक्री')}</a>
      <a href="#/suppliers">🤝 ${L('Suppliers (nearby wholesalers)', 'सप्लायर')}</a>
      <a href="#/check">✅ ${L('Day Check', 'दिन की जाँच')}</a>
      <a href="#/parchis">📄 ${L('Sales by date', 'तारीख से बिक्री')}</a>
      <a href="#/tiles">🔤 ${L('Tiles & default rates', 'टाइल और रेट')}</a>
      <a href="#/counters">🏬 ${L('Dealers', 'डीलर')}</a>
    </div>
    <div class="card">
      ${db.isDemo ? `
        <p>${L('Demo mode: data stays only in this browser. Follow README.md to connect all 3 phones.', 'डेमो: डेटा सिर्फ इसी ब्राउज़र में।')}</p>
        <div class="actions">
          <button class="btn" id="seed">${L('Load sample data', 'नमूना डेटा')}</button>
          <button class="btn danger" id="clear">${L('Clear all data', 'सारा डेटा मिटाएँ')}</button>
        </div>`
      : `<p>${L('Logged in as', 'लॉगिन')}: <b>${h(db.who())}</b></p>
        <button class="btn" id="logout">${L('Logout', 'लॉगआउट')}</button>`}
    </div>`;
  el.querySelector('#logout')?.addEventListener('click', async () => { await db.signOut(); location.reload(); });
  el.querySelector('#clear')?.addEventListener('click', async () => {
    if (await ask(T('Delete ALL demo data?', 'सारा डेटा मिटाएँ?'))) { db.demoClear(); toast(T('Cleared', 'मिटा दिया')); }
  });
  el.querySelector('#seed')?.addEventListener('click', async () => {
    if (await ask(T('Replace demo data with sample data?', 'नमूना डेटा डालें?'))) { db.demoReplace(sampleData()); toast(T('Sample data loaded', 'नमूना डेटा आ गया')); go('home'); }
  });
}

// ---------- Tiles ----------
export async function tilesPage({ el, query }) {
  const tiles = await db.all('tiles');
  el.innerHTML = `
    <div class="row-head"><h2>${L('Tiles', 'टाइल')} (${tiles.length})</h2>
      <a class="btn primary" href="#/tile/new">＋ ${L('Add', 'जोड़ें')}</a></div>
    ${groupBySize(tiles).map(([s, list]) => `
      <h3 class="size-title">${h(sizeTitle(s))} <small>${list.length} ${T('tiles', 'टाइल')}</small></h3>
      <div class="list">${list.map(t => `<a class="row" href="#/tile/${t.id}/edit">
        <span><b>${h(t.code)}</b> <small>${h(t.name)}</small></span><span>${num(t.default_rate) ? '₹' + num(t.default_rate) : `<small>${T('no rate', 'रेट नहीं')}</small>`}</span></a>`).join('')}</div>`).join('')
      || emptyState('No tiles yet', 'अभी कोई टाइल नहीं')}
    <details class="card" ${query.bulk ? 'open' : ''}>
      <summary>${L('Add many tiles at once', 'एक साथ कई टाइल जोड़ें')}</summary>
      <p><small>${L('One tile per line: code, size, name, default rate', 'हर लाइन: कोड, साइज़, नाम, रेट')}<br>
        e.g. <code>GV-601, 24x24, Glossy White, 520</code></small></p>
      <label class="form-label">${L('Size for lines without a size', 'जिन लाइनों में साइज़ नहीं, उनका साइज़')}
        <select id="bulkSize"><option value="">—</option>${allSizes(tiles).map(s => `<option>${h(s)}</option>`).join('')}</select></label>
      <textarea id="bulk" rows="6" placeholder="${T('e.g. pick 2x2 above, then one code per line', 'जैसे ऊपर 2x2 चुनें, फिर हर लाइन में एक कोड')}">${h(query.bulk || '')}</textarea>
      <button class="btn primary" id="bulkSave">${L('Add all', 'सब जोड़ें')}</button>
    </details>`;
  el.querySelector('#bulkSave').onclick = e => busy(e.currentTarget, async () => {
    const existing = new Set(tiles.map(t => t.code.toLowerCase()));
    const rows = [], skipped = [];
    for (const line of el.querySelector('#bulk').value.split('\n')) {
      const [code, size = '', name = '', rate = ''] = line.split(/[,\t]/).map(s => s.trim());
      if (!code) continue;
      if (existing.has(code.toLowerCase())) { skipped.push(code); continue; }
      existing.add(code.toLowerCase());
      rows.push({ code, size: normSize(size) || el.querySelector('#bulkSize').value, name, default_rate: num(rate) });
    }
    await db.insert('tiles', rows);
    toast(`${rows.length} ${T('added', 'जोड़े')}${skipped.length ? ` · ${skipped.length} ${T('already existed', 'पहले से थे')}` : ''}`);
  });
}

export async function tileFormPage({ el, id }) {
  const tiles = await db.all('tiles');
  const t = id ? tiles.find(x => x.id === id) : {};
  if (!t) { el.innerHTML = emptyState('Tile not found', 'टाइल नहीं मिली'); return; }
  el.innerHTML = `
    <h2>${id ? L('Edit tile', 'टाइल बदलें') : L('New tile', 'नई टाइल')}</h2>
    <form class="card form" id="f" autocomplete="off">
      <label>${L('Tile code', 'टाइल कोड')}<input name="code" required value="${h(t.code || '')}"></label>
      <div class="grid2">
        <label>${L('Size', 'साइज़')}<select name="sizePick">
          <option value="">—</option>
          ${allSizes(tiles).map(s => `<option ${s === t.size ? 'selected' : ''}>${h(s)}</option>`).join('')}
          <option value="__other">${T('Other…', 'दूसरा…')}</option>
        </select>
        <input name="size" class="hidden" placeholder="e.g. 16x16" value="${h(t.size || '')}"></label>
        <label>${L('Name / finish', 'नाम')}<input name="name" value="${h(t.name || '')}"></label>
        <label>${L('Default rate / box ₹', 'सामान्य रेट ₹')}<input name="default_rate" type="number" inputmode="decimal" min="0" value="${t.default_rate ?? ''}"></label>
        <label>${L('Warn below (boxes)', 'कम स्टॉक चेतावनी')}<input name="low_stock" type="number" inputmode="numeric" min="0" value="${t.low_stock ?? ''}"></label>
      </div>
      <button class="btn primary big">${L('Save', 'सेव करें')}</button>
    </form>`;
  const f = el.querySelector('#f');
  f.sizePick.onchange = () => {
    const other = f.sizePick.value === '__other';
    f.size.classList.toggle('hidden', !other);
    if (other) { f.size.value = ''; f.size.focus(); } else f.size.value = f.sizePick.value;
  };
  f.onsubmit = e => {
    e.preventDefault();
    busy(f.querySelector('button'), async () => {
      const row = { code: f.code.value.trim(), size: normSize(f.size.value), name: f.name.value.trim(), default_rate: num(f.default_rate.value), low_stock: num(f.low_stock.value) };
      if (tiles.some(x => x.code.toLowerCase() === row.code.toLowerCase() && x.id !== id)) return toast(T('This code already exists', 'यह कोड पहले से है'), true);
      if (id) await db.update('tiles', id, row); else await db.insert('tiles', row);
      toast(T('Saved', 'सेव हो गया') + ' ✓');
      history.back();
    });
  };
}

// ---------- Counters ----------
export async function counterFormPage({ el, id }) {
  const { counters, areas } = await db.load('counters', 'areas');
  const c = id ? counters.find(x => x.id === id) : {};
  if (!c) { el.innerHTML = emptyState('Dealer not found', 'डीलर नहीं मिला'); return; }
  el.innerHTML = `
    <h2>${id ? L('Edit dealer', 'डीलर बदलें') : L('New dealer', 'नया डीलर')}</h2>
    <form class="card form" id="f" autocomplete="off">
      <label>${L('Dealer / shop name', 'डीलर का नाम')}<input name="name" required value="${h(c.name || '')}"></label>
      <label>${L('Phone (WhatsApp)', 'फ़ोन')}<input name="phone" type="tel" inputmode="tel" value="${h(c.phone || '')}"></label>
      <label>${L('Location', 'लोकेशन')}<input name="area" list="loc-dl" value="${h(c.area || '')}"></label>
      <datalist id="loc-dl">${locationNames(counters, areas).map(l => `<option value="${h(l)}">`).join('')}</datalist>
      ${c.is_own_shop ? '' : `<label>${L('Handled by (leave empty = our staff)', 'कौन संभालता है (खाली = अपना स्टाफ)')}<input name="handled_by" list="ppl-dl" value="${h(c.handled_by || '')}"></label>
      <datalist id="ppl-dl">${handlerNames(counters).map(p => `<option value="${h(p)}">`).join('')}</datalist>`}
      <button class="btn primary big">${L('Save', 'सेव करें')}</button>
    </form>`;
  const f = el.querySelector('#f');
  f.onsubmit = e => {
    e.preventDefault();
    busy(f.querySelector('button'), async () => {
      const row = { name: f.name.value.trim(), phone: f.phone.value.trim(), area: f.area.value.trim() };
      const by = f.handled_by ? f.handled_by.value.trim() : '';
      if (by || c.handled_by) row.handled_by = by; // only touch the column when it is used
      let cid = id;
      if (id) await db.update('counters', id, row); else [{ id: cid }] = await db.insert('counters', row);
      toast(T('Saved', 'सेव हो गया') + ' ✓');
      go('counter/' + cid);
    });
  };
}

// ---------- Suppliers ----------
export async function supplierFormPage({ el, id }) {
  const s = id ? (await db.all('suppliers')).find(x => x.id === id) : {};
  if (!s) { el.innerHTML = emptyState('Supplier not found', 'सप्लायर नहीं मिला'); return; }
  el.innerHTML = `
    <h2>${id ? L('Edit supplier', 'सप्लायर बदलें') : L('New supplier', 'नया सप्लायर')}</h2>
    <form class="card form" id="f">
      <label>${L('Name', 'नाम')}<input name="name" required value="${h(s.name || '')}"></label>
      <label>${L('Phone', 'फ़ोन')}<input name="phone" type="tel" value="${h(s.phone || '')}"></label>
      <button class="btn primary big">${L('Save', 'सेव करें')}</button>
    </form>`;
  const f = el.querySelector('#f');
  f.onsubmit = e => {
    e.preventDefault();
    busy(f.querySelector('button'), async () => {
      const row = { name: f.name.value.trim(), phone: f.phone.value.trim() };
      let sid = id;
      if (id) await db.update('suppliers', id, row); else [{ id: sid }] = await db.insert('suppliers', row);
      go('supplier/' + sid);
    });
  };
}

// ---------- Demo sample data ----------
export function sampleData() {
  let n = 0;
  const id = p => `${p}-${++n}`;
  const now = new Date().toISOString();
  const d0 = today();
  const tiles = [
    ['GV-601', '24x24', 'Glossy White', 520, 20], ['GV-602', '24x24', 'Ivory Marble', 540, 20],
    ['MT-1201', '2x4', 'Matt Grey', 980, 10], ['WL-301', '12x18', 'Wall Blue', 380, 15],
    ['FL-401', '2x2', 'Floor Brown', 300, 25], ['PT-801', '2x2', 'Satvario', 1150, 8],
  ].map(([code, size, name, default_rate, low_stock]) => ({ id: id('t'), code, size, name, default_rate, low_stock, created_at: now }));
  const counters = [
    ['Sharma Tiles', 'Sadar Bazar', '9800000001'], ['Gupta Sanitary', 'Station Road', '9800000002'], ['New Balaji Traders', 'Ring Road', '9800000003'],
  ].map(([name, area, phone]) => ({ id: id('c'), name, area, phone, is_own_shop: false, created_at: now }));
  const shop = { id: id('c'), name: 'R.K. Shop (Retail)', area: '', phone: '', is_own_shop: true, created_at: now };
  const counter_rates = [
    { id: id('r'), counter_id: counters[0].id, tile_id: tiles[0].id, rate: 500 },
    { id: id('r'), counter_id: counters[1].id, tile_id: tiles[0].id, rate: 510 },
    { id: id('r'), counter_id: counters[1].id, tile_id: tiles[2].id, rate: 950 },
  ];
  const suppliers = [{ id: id('s'), name: 'Jain Tiles Wholesale', phone: '9800000009', created_at: now }];
  const stock_moves = tiles.map((t, i) => ({ id: id('m'), tile_id: t.id, qty: [80, 60, 30, 50, 100, 12][i], type: 'factory_in', counter_id: null, parchi_id: null, date: addDays(d0, -10), note: 'Bill 1101', created_by: 'demo', created_at: now }));
  counters.forEach(c => stock_moves.push({ id: id('m'), tile_id: tiles[0].id, qty: -1, type: 'sample_out', counter_id: c.id, parchi_id: null, date: addDays(d0, -9), note: '', created_by: 'demo', created_at: now }));
  const parchis = [], parchi_items = [];
  const mk = (c, daysAgo, no, lines, status = 'dispatched', checked = true) => {
    const p = { id: id('p'), counter_id: c.id, parchi_no: String(no), date: addDays(d0, -daysAgo), status, checked, statement_id: null, total: 0, customer: '', note: '', created_by: 'demo', dispatched_by: status === 'dispatched' ? 'demo' : '', created_at: now };
    for (const [ti, qty] of lines) {
      const t = tiles[ti];
      const r = counter_rates.find(x => x.counter_id === c.id && x.tile_id === t.id);
      const rate = r ? r.rate : t.default_rate;
      parchi_items.push({ id: id('i'), parchi_id: p.id, tile_id: t.id, item_desc: '', supplier_id: null, cost_rate: 0, qty, rate, amount: qty * rate });
      p.total += qty * rate;
      if (status === 'dispatched') stock_moves.push({ id: id('m'), tile_id: t.id, qty: -qty, type: 'parchi_out', counter_id: c.id, parchi_id: p.id, date: p.date, note: '', created_by: 'demo', created_at: now });
    }
    parchis.push(p);
  };
  mk(counters[0], 6, 211, [[0, 10], [3, 6]]);
  mk(counters[1], 5, 87, [[2, 8]]);
  mk(counters[0], 3, 214, [[1, 12]]);
  mk(counters[2], 2, 45, [[4, 20], [5, 4]]);
  mk(counters[1], 1, 90, [[0, 15]]);
  mk(counters[0], 0, 219, [[0, 5], [4, 10]], 'dispatched', false);
  mk(counters[2], 0, 48, [[2, 6]], 'entered', false);
  mk(counters[1], 0, 93, [[5, 6]], 'entered', false);
  const payments = [{ id: id('y'), counter_id: counters[1].id, date: addDays(d0, -2), amount: 5000, mode: 'cash', note: '', created_by: 'demo', created_at: now }];
  return { tiles, counters: [...counters, shop], counter_rates, suppliers, stock_moves, parchis, parchi_items, payments, statements: [], supplier_entries: [] };
}
