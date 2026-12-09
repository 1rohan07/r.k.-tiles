import * as db from '../db.js';
import { CONFIG } from '../config.js';
import { L, T, h, money, num, today, fmtDate, toast, go, busy, ask, byId, sum, emptyState, tileLabel, waLink, allSizes, DAYS, dayName, handlerName } from '../ui.js';
import { locationNames, handlerNames } from '../quick.js';
import { counterMoney, samplesAtCounter } from '../calc.js';
import { parchiRow, itemLine } from './parchi.js';

// ---------- All counters ----------
// location name -> its areas row (case-insensitive)
const areaOf = (areas, name) => areas.find(a => a.name.trim().toLowerCase() === String(name || '').trim().toLowerCase());
const setupNotice = () => db.missing.has('areas') ? `<div class="card notice">${L(
  'Collection days need a one-time database update: run setup-dealers-tiles.sql in Supabase → SQL Editor.',
  'कलेक्शन दिन के लिए Supabase → SQL Editor में setup-dealers-tiles.sql एक बार चलाएँ।')}</div>` : '';

function dealerRow({ c, m }) {
  return `<a class="row" href="#/counter/${c.id}">
    <span><b>${h(c.name)}</b>${c.handled_by ? ` <small class="tag">${h(c.handled_by)}</small>` : ''}</span>
    <span class="right"><b class="${m.due > 0 ? 'due' : ''}">${money(m.due)}</b>
      ${m.unbilled ? `<br><small>${T('unbilled', 'बिल बाकी')} ${money(m.unbilled)}</small>` : ''}</span>
  </a>`;
}

// Dealers grouped by location: [[location, areaRow, [{c, m}]]]
function byLocation(list, areas) {
  const groups = new Map();
  for (const x of list) {
    const k = x.c.area.trim().toLowerCase();
    if (!groups.has(k)) groups.set(k, [x.c.area.trim(), areaOf(areas, x.c.area), []]);
    groups.get(k)[2].push(x);
  }
  return [...groups.values()].sort((a, b) => (!a[0]) - (!b[0]) || a[0].localeCompare(b[0]));
}

export async function countersPage({ el, query }) {
  const { counters, parchis, payments, areas } = await db.load('counters', 'parchis', 'payments', 'areas');
  const all = counters.map(c => ({ c, m: counterMoney(c.id, parchis, payments) }));
  const shop = all.filter(x => x.c.is_own_shop);
  const dealers = all.filter(x => !x.c.is_own_shop).sort((a, b) => a.c.name.localeCompare(b.c.name));
  const people = handlerNames(counters);
  const who = query.by ?? '*';
  const shown = dealers.filter(x => who === '*' || (x.c.handled_by || '') === who);
  const total = sum(shown, x => x.m.due);
  el.innerHTML = `
    <div class="row-head"><h2>${L('Dealers', 'डीलर')} (${dealers.length})</h2>
      <a class="btn primary" href="#/counter/new">＋ ${L('Add', 'जोड़ें')}</a></div>
    ${setupNotice()}
    <div class="actions">
      <a class="btn primary" href="#/collect">🗓 ${L('Collection', 'कलेक्शन')}</a>
      <a class="btn" href="#/areas">${L('Locations & days', 'लोकेशन और दिन')}</a>
    </div>
    ${people.length ? `<div class="chips">
      ${[['*', T('All', 'सब')], ['', handlerName('')], ...people.map(p => [p, p])].map(([v, label]) =>
        `<a class="chip ${v === who ? 'on' : ''}" href="#/counters${v === '*' ? '' : '?by=' + encodeURIComponent(v)}">${h(label)}</a>`).join('')}
    </div>` : ''}
    <div class="card stat-line">${L('Total due', 'कुल बकाया')}: <b>${money(total)}</b></div>
    ${byLocation(shown, areas).map(([loc, a, list]) => `
      <h3 class="size-title">${loc ? h(loc) : T('No location', 'बिना लोकेशन')}
        <small>${a && a.collection_day !== null ? '🗓 ' + h(dayName(a.collection_day)) + ' · ' : ''}${money(sum(list, x => x.m.due))}</small></h3>
      <div class="list">${list.map(dealerRow).join('')}</div>`).join('') || emptyState('No dealers yet', 'अभी कोई डीलर नहीं')}
    ${shop.length && who === '*' ? `<h3>${L('Own shop', 'अपनी दुकान')}</h3><div class="list">${shop.map(dealerRow).join('')}</div>` : ''}`;
}

// ---------- Collection: which locations to visit on a day ----------
export async function collectPage({ el, query }) {
  const { counters, parchis, payments, areas } = await db.load('counters', 'parchis', 'payments', 'areas');
  const day = query.day !== undefined ? +query.day : new Date().getDay();
  const dealers = counters.filter(c => !c.is_own_shop).map(c => ({ c, m: counterMoney(c.id, parchis, payments) }))
    .sort((a, b) => b.m.due - a.m.due);
  const groups = byLocation(dealers, areas);
  const todays = groups.filter(([, a]) => a && a.collection_day === day);
  const noDay = groups.filter(([loc, a]) => loc && (!a || a.collection_day === null));
  const total = sum(todays.flatMap(g => g[2]), x => x.m.due);
  el.innerHTML = `
    <h2>${L('Collection', 'कलेक्शन')}</h2>
    ${setupNotice()}
    <div class="chips">${DAYS.map((d, i) => `<a class="chip ${i === day ? 'on' : ''}" href="#/collect?day=${i}">${T(d[0].slice(0, 3), d[1])}</a>`).join('')}</div>
    <div class="hero">
      <div class="date">${h(dayName(day))}${day === new Date().getDay() ? ' · ' + T('today', 'आज') : ''}</div>
      <div class="big">${money(total)}</div>
      <div>${L('To collect', 'लेना है')} · ${todays.map(g => h(g[0])).join(', ') || T('no location set for this day', 'इस दिन कोई लोकेशन नहीं')}</div>
    </div>
    ${todays.length ? `<div class="actions"><a class="btn primary" href="#/slip?day=${day}">🖨 ${L('Print slips for this day', 'इस दिन की पर्चियाँ प्रिंट')}</a></div>` : ''}
    ${todays.map(([loc, , list]) => `
      <h3 class="size-title">${h(loc)} <small>${money(sum(list, x => x.m.due))}</small></h3>
      <div class="list">${list.map(({ c, m }) => `
        <div class="row">
          <a href="#/counter/${c.id}"><b>${h(c.name)}</b>${c.handled_by ? ` <small class="tag">${h(c.handled_by)}</small>` : ''}<br>
            <small class="${m.due > 0 ? 'due' : ''}">${T('Due', 'बकाया')} ${money(m.due)}</small></a>
          <a class="btn mini-btn" href="#/counter/${c.id}/pay">₹ ${L('Collect', 'लिया')}</a>
        </div>`).join('')}</div>`).join('')}
    ${noDay.length ? `<div class="card notice">${L('These locations have no collection day yet', 'इन लोकेशन का दिन तय नहीं')}: ${noDay.map(g => h(g[0])).join(', ')}
      <br><a href="#/areas">${L('Set days', 'दिन तय करें')} →</a></div>` : ''}`;
}

// ---------- Collection slip: detailed transactions to hand to the collecting employee ----------
// One dealer's ledger from `from` to `to`: opening balance, every item sold (date, item, qty, rate),
// payments received, and the balance due. If no `from` is given it starts at the last payment.
function slipData(c, d, from, to) {
  const ps = d.parchis.filter(p => p.counter_id === c.id && p.date <= to);
  const pays = d.payments.filter(p => p.counter_id === c.id && p.date <= to);
  if (!from) {
    const last = pays.map(p => p.date).sort().pop();
    from = last || ps.map(p => p.date).sort()[0] || to;
  }
  const opening = sum(ps.filter(p => p.date < from), 'total') - sum(pays.filter(p => p.date < from), 'amount');
  const T_ = byId(d.tiles), S_ = byId(d.suppliers);
  const rows = [];
  for (const p of ps.filter(p => p.date >= from).sort((a, b) => a.date.localeCompare(b.date) || a.created_at.localeCompare(b.created_at))) {
    const items = d.parchi_items.filter(i => i.parchi_id === p.id);
    if (!items.length) rows.push({ date: p.date, item: `${T('Sale', 'बिक्री')} ${p.parchi_no ? '#' + p.parchi_no : ''}`, qty: '', rate: '', amt: num(p.total) });
    for (const i of items) rows.push({
      date: p.date, qty: i.qty, rate: i.rate, amt: num(i.amount),
      item: i.tile_id ? tileLabel(T_[i.tile_id]) : `${i.item_desc || '?'}${S_[i.supplier_id] ? ' (' + S_[i.supplier_id].name + ')' : ''}`,
    });
  }
  const got = pays.filter(p => p.date >= from).sort((a, b) => a.date.localeCompare(b.date));
  const sales = sum(rows, 'amt'), paid = sum(got, 'amount');
  return { from, to, opening, rows, got, sales, paid, due: opening + sales - paid };
}

function slipHtml(c, s) {
  const boxes = sum(s.rows, x => num(x.qty));
  return `<div class="card statement slip">
    <div class="row-head"><h2>${h(CONFIG.BUSINESS_NAME)}</h2><small>${L('Collection slip', 'कलेक्शन पर्ची')}</small></div>
    <p><b>${h(c.name)}</b>${c.area ? ' · ' + h(c.area) : ''}${c.phone ? ' · ' + h(c.phone) : ''}<br>
      <small>${fmtDate(s.from)} → ${fmtDate(s.to)}</small></p>
    <table>
      <thead><tr><th>${L('Date', 'तारीख')}</th><th>${L('Item', 'माल')}</th><th class="r">${L('Qty', 'डिब्बे')}</th><th class="r">${L('Rate', 'रेट')}</th><th class="r">${L('Amount', 'रकम')}</th></tr></thead>
      <tbody>
        <tr class="sub"><td colspan="4">${L('Previous balance', 'पिछला बकाया')}</td><td class="r">${money(s.opening)}</td></tr>
        ${s.rows.map(r => `<tr><td>${fmtDate(r.date)}</td><td>${h(r.item)}</td><td class="r">${r.qty}</td><td class="r">${r.rate === '' ? '' : money(r.rate)}</td><td class="r">${money(r.amt)}</td></tr>`).join('')
          || `<tr><td colspan="5"><small>${T('No sales in these dates', 'इन तारीखों में कोई बिक्री नहीं')}</small></td></tr>`}
        ${s.got.map(p => `<tr class="paid"><td>${fmtDate(p.date)}</td><td colspan="3">${L('Payment received', 'पैसा मिला')} (${h(p.mode)})</td><td class="r">-${money(p.amount)}</td></tr>`).join('')}
      </tbody>
      <tfoot>
        <tr><td colspan="2">${L('Sales total', 'बिक्री कुल')}</td><td class="r">${boxes || ''}</td><td></td><td class="r">${money(s.sales)}</td></tr>
        ${s.paid ? `<tr><td colspan="4">${L('Received', 'मिला')}</td><td class="r">-${money(s.paid)}</td></tr>` : ''}
        <tr class="grand"><td colspan="4">${L('Balance due', 'कुल बकाया')}</td><td class="r">${money(s.due)}</td></tr>
      </tfoot>
    </table>
    <div class="sign"><span>${L('Received ₹', 'प्राप्त ₹')} ____________</span><span>${L('Sign', 'हस्ताक्षर')} ____________</span></div>
  </div>`;
}

export async function slipPage({ el, query }) {
  const d = await db.load('counters', 'parchis', 'parchi_items', 'tiles', 'suppliers', 'payments', 'areas');
  const to = query.to || today(), from = query.from || '';
  let list, title;
  if (query.counter) {
    list = d.counters.filter(c => c.id === query.counter);
    title = list[0]?.name || '';
  } else {
    const day = query.day !== undefined && query.day !== '' ? +query.day : new Date().getDay();
    const locs = d.areas.filter(a => a.collection_day === day).map(a => a.name.trim().toLowerCase());
    list = d.counters.filter(c => !c.is_own_shop && locs.includes(c.area.trim().toLowerCase()))
      .sort((a, b) => a.area.localeCompare(b.area) || a.name.localeCompare(b.name));
    title = `${dayName(day)}: ${d.areas.filter(a => a.collection_day === day).map(a => a.name).join(', ')}`;
  }
  const slips = list.map(c => [c, slipData(c, d, from, to)])
    .filter(([, s]) => query.counter || s.due > 0 || s.rows.length || s.got.length);
  el.innerHTML = `
    <div class="no-print">
      <h2>${L('Collection slip', 'कलेक्शन पर्ची')}</h2>
      <p><small>${h(title)} · ${slips.length} ${T('dealers', 'डीलर')}</small></p>
      <form class="card form" id="f">
        <div class="grid2">
          <label>${L('From', 'से')}<input type="date" name="from" value="${h(from)}"></label>
          <label>${L('To', 'तक')}<input type="date" name="to" value="${h(to)}"></label>
        </div>
        <small>${L('Leave "From" empty to start at each dealer\'s last payment.', '"से" खाली = हर डीलर के आखिरी भुगतान से।')}</small>
        <div class="actions">
          <button class="btn">${L('Show', 'दिखाएँ')}</button>
          <button type="button" class="btn primary" id="print">🖨 ${L('Print', 'प्रिंट')}</button>
        </div>
      </form>
    </div>
    ${slips.map(([c, s]) => slipHtml(c, s)).join('') || emptyState('Nothing to collect', 'कुछ लेना नहीं')}`;
  const f = el.querySelector('#f');
  f.onsubmit = e => {
    e.preventDefault();
    const q = new URLSearchParams();
    for (const k of ['counter', 'day']) if (query[k] !== undefined) q.set(k, query[k]);
    if (f.from.value) q.set('from', f.from.value);
    if (f.to.value) q.set('to', f.to.value);
    go('slip?' + q);
  };
  el.querySelector('#print').onclick = () => { try { window.print(); } catch { toast(T('Printing is not available here', 'यहाँ प्रिंट नहीं हो सकता'), true); } };
}

// ---------- Locations: set the collection day of each ----------
export async function areasPage({ el }) {
  const { counters, areas } = await db.load('counters', 'areas');
  const locs = locationNames(counters.filter(c => !c.is_own_shop), areas);
  const count = loc => counters.filter(c => c.area.trim().toLowerCase() === loc.toLowerCase()).length;
  el.innerHTML = `
    <h2>${L('Locations & collection days', 'लोकेशन और कलेक्शन दिन')}</h2>
    ${setupNotice()}
    <p><small>${L('Pick the day each location is collected. Several locations can share a day (e.g. Burari and Kirari).',
      'हर लोकेशन का कलेक्शन दिन चुनें। एक दिन में कई लोकेशन हो सकती हैं (जैसे बुराड़ी और किराड़ी)।')}</small></p>
    <div class="list">${locs.map(loc => {
      const a = areaOf(areas, loc);
      return `<label class="row"><span><b>${h(loc)}</b><br><small>${count(loc)} ${T('dealers', 'डीलर')}</small></span>
        <select class="day-pick" data-loc="${h(loc)}" style="width:9.5rem;margin:0">
          <option value="">—</option>
          ${DAYS.map((d, i) => `<option value="${i}" ${a && a.collection_day === i ? 'selected' : ''}>${T(d[0], d[1])}</option>`).join('')}
        </select></label>`;
    }).join('') || emptyState('Add dealers with a location first', 'पहले लोकेशन के साथ डीलर जोड़ें')}</div>`;
  el.querySelectorAll('.day-pick').forEach(s => s.onchange = () => busy(s, async () => {
    const day = s.value === '' ? null : +s.value;
    const a = areaOf(await db.all('areas'), s.dataset.loc);
    if (a) await db.update('areas', a.id, { collection_day: day });
    else await db.insert('areas', { name: s.dataset.loc, collection_day: day });
    toast(`${s.dataset.loc}: ${day === null ? '—' : dayName(day)} ✓`);
  }));
}

// ---------- One counter ----------
export async function counterPage({ el, id }) {
  const d = await db.load('counters', 'parchis', 'payments', 'statements', 'stock_moves', 'tiles');
  const c = d.counters.find(x => x.id === id);
  if (!c) { el.innerHTML = emptyState('Dealer not found', 'डीलर नहीं मिला'); return; }
  const m = counterMoney(id, d.parchis, d.payments);
  const C = byId(d.counters), T_ = byId(d.tiles);
  const unbilled = d.parchis.filter(p => p.counter_id === id && !p.statement_id).sort((a, b) => b.date.localeCompare(a.date));
  const stmts = d.statements.filter(s => s.counter_id === id).sort((a, b) => b.created_at.localeCompare(a.created_at));
  const pays = d.payments.filter(p => p.counter_id === id).sort((a, b) => b.date.localeCompare(a.date) || b.created_at.localeCompare(a.created_at));
  const samples = samplesAtCounter(d.stock_moves, id);

  el.innerHTML = `
    <div class="card">
      <div class="row-head"><h2>${h(c.name)}</h2><a href="#/counter/${id}/edit">${L('Edit', 'बदलें')}</a></div>
      <p>${c.area ? '📍 ' + h(c.area) : ''} ${c.handled_by ? `<small class="tag">${h(c.handled_by)}</small>` : ''} ${c.phone ? `· <a href="tel:${h(c.phone)}">${h(c.phone)}</a>` : ''}</p>
      <div class="grid2">
        <div class="stat"><b class="${m.due > 0 ? 'due' : ''}">${money(m.due)}</b>${L('Total due', 'कुल बकाया')}</div>
        <div class="stat"><b>${money(m.unbilled)}</b>${L('Not yet on statement', 'स्टेटमेंट बाकी')}</div>
      </div>
    </div>
    <div class="actions">
      <a class="btn primary" href="#/${c.is_own_shop ? 'retail/new' : 'parchi/new?counter=' + id}">＋ ${L('Sale', 'बिक्री')}</a>
      <a class="btn" href="#/counter/${id}/pay">₹ ${L('Payment received', 'पैसा मिला')}</a>
      <a class="btn" href="#/counter/${id}/rates">${L('Rates', 'रेट')}</a>
      ${!c.is_own_shop ? `<a class="btn" href="#/slip?counter=${id}">🖨 ${L('Collection slip', 'कलेक्शन पर्ची')}</a>` : ''}
    </div>

    ${!c.is_own_shop ? `<div class="card">
      <h3>${L('Make weekly statement', 'हफ्ते का स्टेटमेंट बनाएँ')}</h3>
      <div class="inline"><label class="mini">${L('Sales up to', 'इस तारीख तक')}<input type="date" id="to" value="${today()}"></label>
      <button class="btn primary" id="mk">${L('Make', 'बनाएँ')}</button></div>
    </div>` : ''}

    <h3>${L('Unbilled sales', 'बिना स्टेटमेंट की बिक्री')} (${unbilled.length})</h3>
    <div class="list">${unbilled.map(p => parchiRow(p, C)).join('') || emptyState('None', 'कोई नहीं')}</div>

    ${samples.size ? `<h3>${L('Sample boxes at this dealer', 'यहाँ रखे सैंपल')}</h3>
      <div class="list">${[...samples].map(([tid, q]) => `<div class="row"><span>${h(tileLabel(T_[tid]))}</span><b>${q}</b></div>`).join('')}</div>` : ''}
    ${!c.is_own_shop ? `<a class="btn" href="#/stock/samples?counter=${id}">${L('Give / return samples', 'सैंपल दें / वापस')}</a>` : ''}

    ${stmts.length ? `<h3>${L('Statements', 'स्टेटमेंट')}</h3>
      <div class="list">${stmts.map(s => `<a class="row" href="#/statement/${s.id}">
        <span>${L('Up to', 'तक')} ${fmtDate(s.to_date)}</span><span>${money(s.total)}</span></a>`).join('')}</div>` : ''}

    <h3>${L('Payments received', 'मिले पैसे')}</h3>
    <div class="list">${pays.slice(0, 30).map(p => `<div class="row">
        <span>${fmtDate(p.date)} <small class="tag">${h(p.mode)}</small><br><small>${h(p.note)} · ${h(p.created_by)}</small></span>
        <span><b>${money(p.amount)}</b> <button class="x" data-delpay="${p.id}" title="delete">✕</button></span></div>`).join('') || emptyState('None yet', 'अभी नहीं')}</div>`;

  el.querySelector('#mk')?.addEventListener('click', e => busy(e.currentTarget, async () => {
    const to = el.querySelector('#to').value;
    const ps = unbilled.filter(p => p.date <= to);
    if (!ps.length) return toast(T('No unbilled sales up to this date', 'इस तारीख तक कोई बिक्री नहीं'), true);
    const [st] = await db.insert('statements', {
      counter_id: id, to_date: to, total: sum(ps, 'total'), prev_balance: m.billedDue, created_by: db.who(),
    });
    for (const p of ps) await db.update('parchis', p.id, { statement_id: st.id });
    go('statement/' + st.id);
  }));
  el.querySelectorAll('[data-delpay]').forEach(b => b.onclick = async () => {
    if (!(await ask(T('Delete this payment entry?', 'यह एंट्री हटाएँ?')))) return;
    busy(b, () => db.remove('payments', b.dataset.delpay));
  });
}

// ---------- Weekly statement (printable / WhatsApp) ----------
export async function statementPage({ el, id }) {
  const d = await db.load('statements', 'counters', 'parchis', 'parchi_items', 'tiles', 'suppliers', 'payments');
  const s = d.statements.find(x => x.id === id);
  if (!s) { el.innerHTML = emptyState('Statement not found', 'स्टेटमेंट नहीं मिला'); return; }
  const c = d.counters.find(x => x.id === s.counter_id);
  const T_ = byId(d.tiles), S_ = byId(d.suppliers);
  const ps = d.parchis.filter(p => p.statement_id === id).sort((a, b) => a.date.localeCompare(b.date));
  const dueOnStatement = num(s.prev_balance) + num(s.total);
  const paidSince = sum(d.payments.filter(p => p.counter_id === s.counter_id && p.created_at > s.created_at), 'amount');

  const text = [
    `*${CONFIG.BUSINESS_NAME}: ${T('Statement', 'स्टेटमेंट')}*`,
    `${c.name}`,
    `${T('Up to', 'तक')} ${fmtDate(s.to_date)}`,
    '',
    ...ps.map(p => `${fmtDate(p.date)} ${p.parchi_no ? '#' + p.parchi_no : ''}  ${money(p.total)}`),
    '',
    `${T('This statement', 'यह स्टेटमेंट')}: ${money(s.total)}`,
    `${T('Previous balance', 'पिछला बकाया')}: ${money(s.prev_balance)}`,
    `*${T('Total due', 'कुल बकाया')}: ${money(dueOnStatement)}*`,
  ].join('\n');

  el.innerHTML = `
    <div class="card statement">
      <div class="row-head"><h2>${h(CONFIG.BUSINESS_NAME)}</h2><small>${fmtDate(s.created_at)}</small></div>
      <p><b>${h(c.name)}</b> ${h(c.area)}<br>${L('Statement up to', 'स्टेटमेंट तक')} <b>${fmtDate(s.to_date)}</b></p>
      <table>
        <thead><tr><th>${L('Date', 'तारीख')}</th><th>${L('Sale', 'बिक्री')}</th><th>${L('Items', 'माल')}</th><th class="r">${L('Amount', 'रकम')}</th></tr></thead>
        <tbody>${ps.map(p => `<tr>
          <td>${fmtDate(p.date)}</td><td>${h(p.parchi_no)}</td>
          <td>${d.parchi_items.filter(i => i.parchi_id === p.id).map(i => `<div class="st-item">${itemLine(i, T_, S_)}</div>`).join('')}</td>
          <td class="r">${money(p.total)}</td></tr>`).join('')}</tbody>
        <tfoot>
          <tr><td colspan="3">${L('This statement', 'यह स्टेटमेंट')} (${ps.length} ${T('sales', 'बिक्री')})</td><td class="r">${money(s.total)}</td></tr>
          <tr><td colspan="3">${L('Previous balance', 'पिछला बकाया')}</td><td class="r">${money(s.prev_balance)}</td></tr>
          <tr class="grand"><td colspan="3">${L('Total due', 'कुल बकाया')}</td><td class="r">${money(dueOnStatement)}</td></tr>
        </tfoot>
      </table>
      ${paidSince ? `<p class="no-print">${L('Received since this statement', 'इसके बाद मिला')}: <b>${money(paidSince)}</b></p>` : ''}
    </div>
    <div class="actions no-print">
      <a class="btn primary" target="_blank" rel="noopener" href="${waLink(c.phone, text)}">${L('Share on WhatsApp', 'व्हाट्सऐप भेजें')}</a>
      <button class="btn" id="print">${L('Print', 'प्रिंट')}</button>
      <a class="btn" href="#/counter/${c.id}/pay">₹ ${L('Payment received', 'पैसा मिला')}</a>
      <button class="btn danger" id="del">${L('Undo statement', 'स्टेटमेंट रद्द')}</button>
    </div>`;
  el.querySelector('#print').onclick = () => { try { window.print(); } catch { toast(T('Printing is not available here', 'यहाँ प्रिंट नहीं हो सकता'), true); } };
  el.querySelector('#del').onclick = async e => {
    const btn = e.currentTarget;
    if (!(await ask(T('Remove this statement? Its sales go back to unbilled.', 'स्टेटमेंट हटाएँ? बिक्री वापस बिल-बाकी में जाएँगी।')))) return;
    busy(btn, async () => {
      for (const p of ps) await db.update('parchis', p.id, { statement_id: null });
      await db.remove('statements', id);
      go('counter/' + c.id);
    });
  };
}

// ---------- Record payment ----------
export async function paymentPage({ el, id }) {
  const { counters, parchis, payments } = await db.load('counters', 'parchis', 'payments');
  const c = counters.find(x => x.id === id);
  if (!c) { el.innerHTML = emptyState('Dealer not found', 'डीलर नहीं मिला'); return; }
  const m = counterMoney(id, parchis, payments);
  el.innerHTML = `
    <h2>${L('Payment received', 'पैसा मिला')}</h2>
    <form class="card form" id="f">
      <p><b>${h(c.name)}</b><br>${L('Total due', 'कुल बकाया')}: <b>${money(m.due)}</b> · ${L('On statements', 'स्टेटमेंट पर')}: ${money(m.billedDue)}</p>
      <label>${L('Amount ₹', 'रकम ₹')}<input name="amount" type="number" inputmode="decimal" min="1" required autofocus></label>
      <div class="grid2">
        <label>${L('Date', 'तारीख')}<input name="date" type="date" value="${today()}" required></label>
        <label>${L('Mode', 'तरीका')}<select name="mode"><option value="cash">Cash / नकद</option><option value="upi">UPI</option><option value="cheque">Cheque / चेक</option></select></label>
      </div>
      <label>${L('Note', 'नोट')}<input name="note"></label>
      <button class="btn primary big">${L('Save', 'सेव करें')}</button>
    </form>`;
  const f = el.querySelector('#f');
  f.onsubmit = e => {
    e.preventDefault();
    busy(f.querySelector('button'), async () => {
      await db.insert('payments', { counter_id: id, amount: num(f.amount.value), date: f.date.value, mode: f.mode.value, note: f.note.value.trim(), created_by: db.who() });
      toast(T('Saved', 'सेव हो गया') + ' ✓');
      go('counter/' + id);
    });
  };
}

// ---------- Rates for one counter ----------
export async function ratesPage({ el, id }) {
  const { counters, tiles, counter_rates } = await db.load('counters', 'tiles', 'counter_rates');
  const c = counters.find(x => x.id === id);
  if (!c) { el.innerHTML = emptyState('Dealer not found', 'डीलर नहीं मिला'); return; }
  const mine = Object.fromEntries(counter_rates.filter(r => r.counter_id === id).map(r => [r.tile_id, r]));
  const sorted = tiles.slice().sort((a, b) => a.code.localeCompare(b.code));
  const sizes = allSizes(tiles).filter(s => tiles.some(t => t.size === s));
  if (tiles.some(t => !t.size)) sizes.push('');
  const tileRow = t => `
        <label class="row" data-code="${h(t.code.toLowerCase())} ${h(t.size.toLowerCase())}">
          <span><b>${h(t.code)}</b> <small>${h(t.name)}</small></span>
          <input class="rate-in" type="number" inputmode="decimal" min="0" data-tile="${t.id}"
            value="${mine[t.id] ? mine[t.id].rate : ''}" placeholder="${num(t.default_rate) || ''}">
        </label>`;
  el.innerHTML = `
    <h2>${L('Rates', 'रेट')}: ${h(c.name)}</h2>
    <p><small>${L('Rate per box for this dealer, tile by tile. Leave empty to use the default rate (shown in grey). To give every tile of one size the same rate, type it in that size\'s yellow box.',
      'इस डीलर का हर टाइल का प्रति डिब्बा रेट। खाली = सामान्य रेट। एक साइज़ की सब टाइलों का एक रेट: पीले डिब्बे में लिखें।')}</small></p>
    <input type="search" id="q" placeholder="${T('Search code', 'कोड खोजें')}">
    <form id="f">
      ${sizes.map(s => `
      <div class="list size-group" data-size="${h(s)}">
        <div class="row size-head">
          <span><b>${s ? h(s) : T('No size', 'बिना साइज़')}</b></span>
          <input class="size-fill" type="number" inputmode="decimal" min="0" placeholder="${T('All', 'सब')}">
        </div>
        ${sorted.filter(t => t.size === s).map(tileRow).join('')}
      </div>`).join('') || emptyState('Add tiles first', 'पहले टाइल जोड़ें')}
      <button class="btn primary big sticky-save">${L('Save rates', 'रेट सेव करें')}</button>
    </form>`;
  el.querySelector('#q').oninput = e => {
    const q = e.target.value.toLowerCase();
    el.querySelectorAll('.size-group').forEach(g => {
      let any = false;
      g.querySelectorAll('label.row').forEach(r => { const hit = r.dataset.code.includes(q); r.classList.toggle('hidden', !hit); any ||= hit; });
      g.classList.toggle('hidden', !any);
    });
  };
  el.querySelectorAll('.size-fill').forEach(inp => inp.oninput = () => {
    inp.closest('.size-group').querySelectorAll('.rate-in').forEach(r => { r.value = inp.value; });
  });
  const f = el.querySelector('#f');
  f.onsubmit = e => {
    e.preventDefault();
    busy(f.querySelector('button'), async () => {
      const adds = [];
      for (const inp of f.querySelectorAll('.rate-in')) {
        const tid = inp.dataset.tile, cur = mine[tid], v = inp.value.trim();
        if (!v && cur) await db.remove('counter_rates', cur.id);
        else if (v && cur && num(v) !== num(cur.rate)) await db.update('counter_rates', cur.id, { rate: num(v) });
        else if (v && !cur) adds.push({ counter_id: id, tile_id: tid, rate: num(v) });
      }
      await db.insert('counter_rates', adds);
      toast(T('Rates saved', 'रेट सेव हो गए') + ' ✓');
      go('counter/' + id);
    });
  };
}
