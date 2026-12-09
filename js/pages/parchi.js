import * as db from '../db.js';
import { L, T, h, money, num, today, fmtDate, toast, go, busy, ask, byId, sum, emptyState, tileLabel, tileDatalist, findTile } from '../ui.js';
import { stockByTile, godownOf, rateFor } from '../calc.js';
import { addTileBtn, quickAddTile, quickAddDealer } from '../quick.js';

// ---------- shared ----------
export function itemLine(it, tiles, suppliers) {
  const name = it.tile_id
    ? `<b>${h(tileLabel(tiles[it.tile_id]))}</b>`
    : `<b>${h(it.item_desc || '?')}</b> <small class="tag">${h(suppliers[it.supplier_id]?.name || T('Supplier', 'सप्लायर'))}</small>`;
  return `<span>${name}</span><span>${it.qty} × ${money(it.rate)} = <b>${money(it.amount)}</b></span>`;
}

export async function ensureOwnShop() {
  const counters = await db.all('counters');
  let shop = counters.find(c => c.is_own_shop);
  if (!shop) [shop] = await db.insert('counters', { name: 'R.K. Shop (Retail)', is_own_shop: true });
  return shop;
}

export async function dispatchParchi(parchi) {
  const items = (await db.all('parchi_items')).filter(i => i.parchi_id === parchi.id && i.tile_id);
  await db.insert('stock_moves', items.map(i => ({
    tile_id: i.tile_id, qty: -num(i.qty), type: 'parchi_out', counter_id: parchi.counter_id,
    parchi_id: parchi.id, date: today(), created_by: db.who(),
  })));
  await db.update('parchis', parchi.id, { status: 'dispatched', dispatched_by: db.who() });
}

// Create (or replace, when existingId is given) a parchi with its items.
// fields: { counter_id, parchi_no, date, customer?, note? }
// items:  [{ tile_id, qty, rate, amount, item_desc?, supplier_id?, cost_rate? }]
export async function saveParchi(fields, items, existingId = null) {
  const row = { customer: '', note: '', ...fields, total: sum(items, 'amount') };
  const status = items.some(i => i.tile_id) ? 'entered' : 'dispatched';
  let pid = existingId;
  if (pid) {
    await db.update('parchis', pid, { ...row, status });
    await db.removeWhere('parchi_items', 'parchi_id', pid);
    await db.removeWhere('supplier_entries', 'parchi_id', pid);
  } else {
    [{ id: pid }] = await db.insert('parchis', { ...row, status, created_by: db.who() });
  }
  await db.insert('parchi_items', items.map(i => ({ ...i, parchi_id: pid })));
  await db.insert('supplier_entries', items.filter(i => i.supplier_id).map(i => ({
    supplier_id: i.supplier_id, date: row.date, kind: 'bill', amount: i.qty * num(i.cost_rate),
    parchi_id: pid, note: `${i.item_desc} × ${i.qty}`, created_by: db.who(),
  })));
  return pid;
}

async function undoDispatch(parchi) {
  await db.removeWhere('stock_moves', 'parchi_id', parchi.id);
  await db.update('parchis', parchi.id, { status: 'entered', dispatched_by: '' });
}

// ---------- New / edit parchi (also own-shop retail sale) ----------
export async function parchiFormPage({ el, id, query }, mode) {
  const data = await db.load('tiles', 'counters', 'counter_rates', 'suppliers', 'parchis', 'parchi_items', 'stock_moves');
  const { tiles, counter_rates: rates, suppliers } = data;
  const stock = stockByTile(data.stock_moves);
  let parchi = null, items = [];

  if (mode === 'edit') {
    parchi = data.parchis.find(p => p.id === id);
    if (!parchi) { el.innerHTML = emptyState('Sale not found', 'बिक्री नहीं मिली'); return; }
    if (parchi.status !== 'entered' || parchi.statement_id) {
      el.innerHTML = `<div class="card">${L('Only sales not yet delivered (and not on a statement) can be edited.', 'सिर्फ बिना भेजी बिक्री बदल सकते हैं।')}
        <br><a class="btn" href="#/parchi/${id}">${L('Back', 'वापस')}</a></div>`;
      return;
    }
    items = data.parchi_items.filter(i => i.parchi_id === id);
  }
  const counters = (await db.all('counters'));
  const isRetail = mode === 'retail' || (parchi && counters.find(c => c.id === parchi.counter_id)?.is_own_shop);
  const shop = isRetail ? (parchi ? counters.find(c => c.id === parchi.counter_id) : await ensureOwnShop()) : null;
  const wholesale = counters.filter(c => !c.is_own_shop).sort((a, b) => a.name.localeCompare(b.name));
  const preCounter = parchi?.counter_id || query.counter || '';
  const tilesById = byId(tiles);

  if (!isRetail && !wholesale.length) {
    el.innerHTML = `<div class="card">${L('First add your retail dealers.', 'पहले डीलर जोड़ें।')}<br>
      <a class="btn primary" href="#/counter/new">${L('Add dealer', 'डीलर जोड़ें')}</a></div>`;
    return;
  }

  const title = parchi ? L('Edit Sale', 'बिक्री बदलें') : isRetail ? L('Shop Sale', 'दुकान बिक्री') : L('Record Sale', 'नई बिक्री');
  el.innerHTML = `
    <div class="row-head"><h2>${title}</h2>
      ${mode === 'counter' ? `<a class="btn" href="#/import">📥 ${L('Import', 'इम्पोर्ट')}</a>` : ''}</div>
    ${tileDatalist(tiles)}
    <form id="pf" class="card form" autocomplete="off">
      ${isRetail
        ? `<label>${L('Customer name', 'ग्राहक का नाम')}<input name="customer" value="${h(parchi?.customer || '')}"></label>`
        : `<label>${L('Dealer', 'डीलर')}<select name="counter" required>
            <option value="">— ${T('choose', 'चुनें')} —</option>
            ${wholesale.map(c => `<option value="${c.id}" ${c.id === preCounter ? 'selected' : ''}>${h(c.name)}${c.area ? ' (' + h(c.area) + ')' : ''}</option>`).join('')}
            <option value="__new">＋ ${T('New dealer…', 'नया डीलर…')}</option>
          </select></label>`}
      <div class="grid2">
        <label>${L('Sale no.', 'बिक्री नं.')}<input name="parchi_no" inputmode="numeric" value="${h(parchi?.parchi_no || '')}"></label>
        <label>${L('Date', 'तारीख')}<input name="date" type="date" required value="${parchi?.date || today()}"></label>
      </div>
      <h3>${L('Items', 'माल')}</h3>
      <div id="rows"></div>
      <button type="button" class="btn" id="addRow">＋ ${L('Add tile', 'टाइल जोड़ें')}</button>
      <div class="total">${L('Total', 'कुल')}: <b id="total">₹0</b></div>
      ${isRetail && !parchi ? `<label>${L('Cash received now', 'अभी मिला पैसा')}
          <div class="inline"><input name="paid" type="number" inputmode="decimal" min="0">
          <button type="button" class="btn" id="fullPaid">${L('Full', 'पूरा')}</button></div></label>` : ''}
      <label>${L('Note', 'नोट')}<input name="note" value="${h(parchi?.note || '')}"></label>
      <button class="btn primary big" type="submit">${L('Save', 'सेव करें')}</button>
    </form>`;

  const form = el.querySelector('#pf');
  const rowsEl = el.querySelector('#rows');
  const counterId = () => (isRetail ? shop.id : form.counter.value);

  function addRow(it = {}) {
    const row = document.createElement('div');
    row.className = 'item-row';
    const src = it.supplier_id || (it.id && !it.tile_id ? '' : 'own');
    row.innerHTML = `
      ${isRetail ? `<select class="src">
          <option value="own">${T('Our stock', 'अपना माल')}</option>
          ${suppliers.map(s => `<option value="${s.id}" ${s.id === it.supplier_id ? 'selected' : ''}>${h(s.name)}</option>`).join('')}
        </select>` : ''}
      <div class="own">
        <input class="code" list="tiles-dl" placeholder="${T('Tile code', 'टाइल कोड')}" value="${h(tilesById[it.tile_id]?.code || '')}">
        <small class="info"></small>
      </div>
      <div class="sup hidden">
        <input class="desc" placeholder="${T('Tile code / size', 'टाइल कोड / साइज़')}" value="${h(it.item_desc || '')}">
        <label class="mini">${L('Our cost / box', 'हमारी लागत')}<input class="cost" type="number" inputmode="decimal" min="0" value="${it.cost_rate || ''}"></label>
      </div>
      <div class="nums">
        <label class="mini">${L('Boxes', 'डिब्बे')}<input class="qty" type="number" inputmode="numeric" min="0" value="${it.qty || ''}"></label>
        <label class="mini">${L('Rate', 'रेट')}<input class="rate" type="number" inputmode="decimal" min="0" value="${it.rate ?? ''}"></label>
        <span class="amt">₹0</span>
        <button type="button" class="x" title="remove">✕</button>
      </div>`;
    if (it.id) row.dataset.manual = '1';
    rowsEl.appendChild(row);
    const srcSel = row.querySelector('.src');
    if (srcSel && src !== 'own') srcSel.value = src || 'own';
    refreshRow(row);
  }

  function refreshRow(row) {
    const srcSel = row.querySelector('.src');
    const own = !srcSel || srcSel.value === 'own';
    row.querySelector('.own').classList.toggle('hidden', !own);
    row.querySelector('.sup').classList.toggle('hidden', own);
    const info = row.querySelector('.info');
    if (own) {
      const t = findTile(tiles, row.querySelector('.code').value);
      if (t) {
        const g = godownOf(stock, t.id);
        info.innerHTML = `${h(t.size)} ${h(t.name)} · ${L('Warehouse', 'गोदाम')}: <b class="${g <= 0 ? 'bad-text' : ''}">${g}</b>`;
        if (!row.dataset.manual && counterId()) row.querySelector('.rate').value = rateFor(counterId(), t, rates) || '';
      } else {
        const code = row.querySelector('.code').value.trim();
        info.innerHTML = code ? `<span class="bad-text">${T('Unknown code', 'कोड नहीं मिला')}</span> ${addTileBtn(code)}` : '';
      }
    }
    const amt = num(row.querySelector('.qty').value) * num(row.querySelector('.rate').value);
    row.querySelector('.amt').textContent = money(amt);
    el.querySelector('#total').textContent = money(total());
  }
  const total = () => [...rowsEl.children].reduce((s, r) => s + num(r.querySelector('.qty').value) * num(r.querySelector('.rate').value), 0);

  rowsEl.addEventListener('input', e => {
    const row = e.target.closest('.item-row');
    if (e.target.classList.contains('rate')) row.dataset.manual = '1';
    refreshRow(row);
  });
  rowsEl.addEventListener('change', e => refreshRow(e.target.closest('.item-row')));
  rowsEl.addEventListener('click', async e => {
    if (e.target.classList.contains('x')) { e.target.closest('.item-row').remove(); el.querySelector('#total').textContent = money(total()); }
    const q = e.target.closest('[data-quick-tile]');
    if (q) {
      const row = q.closest('.item-row');
      const t = await quickAddTile(q.dataset.quickTile, tiles, el);
      if (t) { row.querySelector('.code').value = t.code; refreshRow(row); }
    }
  });
  form.counter?.addEventListener('change', async () => {
    if (form.counter.value !== '__new') return;
    const c = await quickAddDealer('', counters, await db.all('areas'));
    const opt = form.counter.querySelector('[value="__new"]');
    if (c) {
      opt.insertAdjacentHTML('beforebegin', `<option value="${c.id}">${h(c.name)}${c.area ? ' (' + h(c.area) + ')' : ''}</option>`);
      form.counter.value = c.id;
    } else form.counter.value = '';
    [...rowsEl.children].forEach(r => { delete r.dataset.manual; refreshRow(r); });
  });
  el.querySelector('#addRow').onclick = () => { addRow(); rowsEl.lastElementChild.querySelector('.code').focus(); };
  form.counter?.addEventListener('change', () => [...rowsEl.children].forEach(r => { delete r.dataset.manual; refreshRow(r); }));
  el.querySelector('#fullPaid')?.addEventListener('click', () => { form.paid.value = Math.round(total()); });

  if (items.length) items.forEach(addRow); else addRow();

  form.onsubmit = e => {
    e.preventDefault();
    busy(form.querySelector('[type=submit]'), async () => {
      const cid = counterId();
      if (!cid) return toast(T('Choose a dealer', 'डीलर चुनें'), true);
      const newItems = [];
      for (const row of rowsEl.children) {
        const qty = num(row.querySelector('.qty').value);
        const rate = num(row.querySelector('.rate').value);
        const srcSel = row.querySelector('.src');
        const own = !srcSel || srcSel.value === 'own';
        const code = row.querySelector('.code').value.trim();
        const desc = row.querySelector('.desc').value.trim();
        if (!qty && !code && !desc) continue;
        if (qty <= 0) return toast(T('Enter boxes for every row', 'हर लाइन में डिब्बे भरें'), true);
        if (own) {
          const t = findTile(tiles, code);
          if (!t) return toast(T(`Unknown tile code "${code}". Tap "Add this tile" under it.`, 'टाइल कोड नहीं मिला, नीचे "यह टाइल जोड़ें" दबाएँ'), true);
          newItems.push({ tile_id: t.id, qty, rate, amount: qty * rate });
        } else {
          if (!desc) return toast(T('Describe the supplier item', 'सप्लायर का माल लिखें'), true);
          newItems.push({ tile_id: null, item_desc: desc, supplier_id: srcSel.value, cost_rate: num(row.querySelector('.cost').value), qty, rate, amount: qty * rate });
        }
      }
      if (!newItems.length) return toast(T('Add at least one tile', 'कम से कम एक टाइल जोड़ें'), true);
      const fields = {
        counter_id: cid, parchi_no: form.parchi_no.value.trim(), date: form.date.value,
        customer: form.customer?.value.trim() || '', note: form.note.value.trim(),
      };
      const pid = await saveParchi(fields, newItems, parchi?.id);
      const paid = num(form.paid?.value);
      if (paid > 0) {
        await db.insert('payments', { counter_id: cid, date: fields.date, amount: paid, mode: 'cash',
          note: `${T('Shop sale', 'दुकान बिक्री')} ${fields.customer} #${fields.parchi_no}`.trim(), created_by: db.who() });
      }
      toast(T('Saved', 'सेव हो गया') + ' ✓');
      go('parchi/' + pid);
    });
  };
}

// ---------- One parchi ----------
export async function parchiViewPage({ el, id }) {
  const { parchis, parchi_items, tiles, counters, suppliers, statements } = await db.load('parchis', 'parchi_items', 'tiles', 'counters', 'suppliers', 'statements');
  const p = parchis.find(x => x.id === id);
  if (!p) { el.innerHTML = emptyState('Sale not found', 'बिक्री नहीं मिली'); return; }
  const c = counters.find(x => x.id === p.counter_id);
  const items = parchi_items.filter(i => i.parchi_id === id);
  const st = statements.find(s => s.id === p.statement_id);
  const T_ = byId(tiles), S_ = byId(suppliers);

  el.innerHTML = `
    <div class="card">
      <div class="row-head">
        <h2>${L('Sale', 'बिक्री')} ${p.parchi_no ? '#' + h(p.parchi_no) : ''}</h2>
        <span class="pill ${p.status}">${p.status === 'dispatched' ? L('Delivered', 'भेज दिया') : L('Pending', 'बाकी')}</span>
      </div>
      <p><a href="#/counter/${c?.id}"><b>${h(c?.name || '?')}</b></a>${p.customer ? ' · ' + h(p.customer) : ''}<br>
        <small>${fmtDate(p.date)} · ${L('by', 'द्वारा')} ${h(p.created_by)}${p.dispatched_by ? ' · ' + T('delivered by', 'भेजा') + ' ' + h(p.dispatched_by) : ''}</small></p>
      <div class="list">${items.map(i => `<div class="row">${itemLine(i, T_, S_)}</div>`).join('')}</div>
      <div class="total">${L('Total', 'कुल')}: <b>${money(p.total)}</b></div>
      ${p.note ? `<p><small>${h(p.note)}</small></p>` : ''}
      ${st ? `<p><a href="#/statement/${st.id}">${L('On statement up to', 'स्टेटमेंट में')} ${fmtDate(st.to_date)} →</a></p>` : ''}
      <label class="check"><input type="checkbox" id="chk" ${p.checked ? 'checked' : ''}> ${L('Checked with paper copy', 'कागज़ से मिलान किया')}</label>
    </div>
    <div class="actions">
      ${p.status === 'entered' ? `<button class="btn primary big" id="dispatch">✓ ${L('Mark Delivered', 'भेज दिया')}</button>` : ''}
      ${p.status === 'entered' && !st ? `<a class="btn" href="#/parchi/${id}/edit">${L('Edit', 'बदलें')}</a>
        <button class="btn danger" id="del">${L('Delete', 'हटाएँ')}</button>` : ''}
      ${p.status === 'dispatched' && !st && items.some(i => i.tile_id) ? `<button class="btn" id="undo">${L('Undo delivery', 'भेजना रद्द')}</button>` : ''}
    </div>`;

  el.querySelector('#chk').onchange = e => busy(null, () => db.update('parchis', id, { checked: e.target.checked }));
  el.querySelector('#dispatch')?.addEventListener('click', e => busy(e.currentTarget, async () => { await dispatchParchi(p); toast(T('Delivered', 'भेज दिया') + ' ✓'); }));
  el.querySelector('#undo')?.addEventListener('click', e => busy(e.currentTarget, () => undoDispatch(p)));
  el.querySelector('#del')?.addEventListener('click', async e => {
    const btn = e.currentTarget;
    if (!(await ask(T('Delete this sale?', 'यह बिक्री हटाएँ?')))) return;
    busy(btn, async () => { await db.remove('parchis', id); toast(T('Deleted', 'हटा दिया')); go('home'); });
  });
}

// ---------- Parchi list (by date / counter) ----------
export async function parchiListPage({ el, query }) {
  const { parchis, counters } = await db.load('parchis', 'counters');
  const date = query.date || today();
  const C = byId(counters);
  const list = parchis.filter(p => p.date === date).sort((a, b) => (C[a.counter_id]?.name || '').localeCompare(C[b.counter_id]?.name || ''));
  el.innerHTML = `
    <div class="row-head"><h2>${L('Sales', 'बिक्री')}</h2>
      <a class="btn primary" href="#/parchi/new">＋ ${L('New', 'नई')}</a></div>
    <input type="date" id="d" value="${date}">
    <div class="list">${list.map(p => parchiRow(p, C)).join('') || emptyState('No sales on this day', 'इस दिन कोई बिक्री नहीं')}</div>
    <div class="total">${L('Total', 'कुल')}: <b>${money(sum(list, 'total'))}</b></div>`;
  el.querySelector('#d').onchange = e => go('parchis?date=' + e.target.value);
}

export function parchiRow(p, C) {
  return `<a class="row" href="#/parchi/${p.id}">
    <span><b>${h(C[p.counter_id]?.name || '?')}</b>${p.customer ? ' · ' + h(p.customer) : ''}<br>
      <small>${fmtDate(p.date)} ${p.parchi_no ? '#' + h(p.parchi_no) : ''}</small></span>
    <span class="right">${money(p.total)}<br><small class="pill ${p.status}">${p.status === 'dispatched' ? T('sent', 'भेजा') : T('pending', 'बाकी')}</small></span></a>`;
}

// ---------- Godown worker view ----------
export async function godownPage({ el }) {
  const { parchis, parchi_items, tiles, counters, stock_moves } = await db.load('parchis', 'parchi_items', 'tiles', 'counters', 'stock_moves');
  const T_ = byId(tiles), C = byId(counters);
  const stock = stockByTile(stock_moves);
  const pending = parchis.filter(p => p.status === 'entered').sort((a, b) => (a.date + a.created_at).localeCompare(b.date + b.created_at));
  const doneToday = parchis.filter(p => p.status === 'dispatched' && p.date === today());
  const card = p => {
    const its = parchi_items.filter(i => i.parchi_id === p.id && i.tile_id);
    return `<div class="card godown-card">
      <div class="row-head"><a href="#/parchi/${p.id}"><b>${h(C[p.counter_id]?.name || '?')}</b> ${p.parchi_no ? '#' + h(p.parchi_no) : ''}</a>
        <small>${fmtDate(p.date)}</small></div>
      ${its.map(i => {
        const g = godownOf(stock, i.tile_id);
        return `<div class="big-line"><span>${h(tileLabel(T_[i.tile_id]))}</span><b>${i.qty} ${L('box', 'डिब्बे')}</b>
          ${g < i.qty ? `<small class="bad-text">${T('only', 'सिर्फ')} ${g} ${T('in warehouse', 'गोदाम में')}</small>` : ''}</div>`;
      }).join('')}
      <button class="btn primary big" data-dispatch="${p.id}">✓ ${L('Delivered', 'भेज दिया')}</button>
    </div>`;
  };
  el.innerHTML = `
    <h2>${L('Warehouse: to deliver', 'गोदाम: भेजना है')} (${pending.length})</h2>
    ${pending.map(card).join('') || emptyState('Nothing pending 👍', 'कुछ बाकी नहीं')}
    ${doneToday.length ? `<h3>${L('Delivered today', 'आज भेजा')}</h3>
      <div class="list">${doneToday.map(p => parchiRow(p, C)).join('')}</div>` : ''}`;
  el.querySelectorAll('[data-dispatch]').forEach(b => b.onclick = () => busy(b, async () => {
    await dispatchParchi(parchis.find(p => p.id === b.dataset.dispatch));
    toast(T('Delivered', 'भेज दिया') + ' ✓');
  }));
}

// ---------- Day Check ----------
export async function dayCheckPage({ el, query }) {
  const { parchis, counters } = await db.load('parchis', 'counters');
  const date = query.date || today();
  const C = byId(counters);
  const list = parchis.filter(p => p.date === date);
  const groups = {};
  list.forEach(p => (groups[p.counter_id] = groups[p.counter_id] || []).push(p));
  const done = list.filter(p => p.checked).length;
  el.innerHTML = `
    <h2>${L('Day Check', 'दिन की जाँच')}</h2>
    <p><small>${L('Tick each sale after matching it with the paper duplicate.', 'हर बिक्री को कागज़ की कॉपी से मिलाकर टिक करें।')}</small></p>
    <input type="date" id="d" value="${date}">
    <div class="progress"><b>${done} / ${list.length}</b> ${L('checked', 'जाँच हुई')}</div>
    ${Object.entries(groups).sort((a, b) => (C[a[0]]?.name || '').localeCompare(C[b[0]]?.name || '')).map(([cid, ps]) => `
      <h3>${h(C[cid]?.name || '?')} <small>${money(sum(ps, 'total'))}</small></h3>
      <div class="list">${ps.map(p => `
        <label class="row check ${p.checked ? '' : 'unchecked'}">
          <span><input type="checkbox" data-id="${p.id}" ${p.checked ? 'checked' : ''}>
            ${p.parchi_no ? '#' + h(p.parchi_no) : T('(no number)', '(नं. नहीं)')}</span>
          <span>${money(p.total)} <a href="#/parchi/${p.id}">›</a></span>
        </label>`).join('')}</div>`).join('') || emptyState('No sales on this day', 'इस दिन कोई बिक्री नहीं')}`;
  el.querySelector('#d').onchange = e => go('check?date=' + e.target.value);
  el.querySelectorAll('[data-id]').forEach(cb => cb.onchange = () => {
    cb.closest('.row').classList.toggle('unchecked', !cb.checked);
    cb.blur();
    busy(null, () => db.update('parchis', cb.dataset.id, { checked: cb.checked }));
  });
}
