import * as db from '../db.js';
import { L, T, h, money, num, today, fmtDate, toast, busy, emptyState } from '../ui.js';
import { supplierDue } from '../calc.js';

// Nearby wholesalers whose tiles we sell in our shop: what we owe them.
export async function suppliersPage({ el }) {
  const { suppliers, supplier_entries } = await db.load('suppliers', 'supplier_entries');
  const list = suppliers.map(s => ({ s, due: supplierDue(s.id, supplier_entries) })).sort((a, b) => b.due - a.due);
  el.innerHTML = `
    <div class="row-head"><h2>${L('Suppliers (nearby wholesalers)', 'सप्लायर')}</h2>
      <a class="btn primary" href="#/supplier/new">＋ ${L('Add', 'जोड़ें')}</a></div>
    <div class="card stat-line">${L('We owe in total', 'हमें कुल देना है')}: <b class="due">${money(list.reduce((a, x) => a + x.due, 0))}</b></div>
    <div class="list">${list.map(({ s, due }) => `<a class="row" href="#/supplier/${s.id}">
      <span><b>${h(s.name)}</b><br><small>${h(s.phone)}</small></span><b class="${due > 0 ? 'due' : ''}">${money(due)}</b></a>`).join('')
      || emptyState('No suppliers yet', 'अभी कोई सप्लायर नहीं')}</div>`;
}

export async function supplierPage({ el, id }) {
  const { suppliers, supplier_entries } = await db.load('suppliers', 'supplier_entries');
  const s = suppliers.find(x => x.id === id);
  if (!s) { el.innerHTML = emptyState('Supplier not found', 'सप्लायर नहीं मिला'); return; }
  const entries = supplier_entries.filter(e => e.supplier_id === id).sort((a, b) => b.date.localeCompare(a.date) || b.created_at.localeCompare(a.created_at));
  const due = supplierDue(id, supplier_entries);
  el.innerHTML = `
    <div class="card">
      <div class="row-head"><h2>${h(s.name)}</h2><a href="#/supplier/${id}/edit">${L('Edit', 'बदलें')}</a></div>
      ${s.phone ? `<p><a href="tel:${h(s.phone)}">${h(s.phone)}</a></p>` : ''}
      <div class="stat"><b class="${due > 0 ? 'due' : ''}">${money(due)}</b>${L('We owe', 'हमें देना है')}</div>
    </div>
    <form class="card form" id="f">
      <h3>${L('Add entry', 'एंट्री जोड़ें')}</h3>
      <div class="grid2">
        <label>${L('Amount ₹', 'रकम ₹')}<input name="amount" type="number" inputmode="decimal" min="1" required></label>
        <label>${L('Date', 'तारीख')}<input name="date" type="date" value="${today()}" required></label>
      </div>
      <label>${L('Note', 'नोट')}<input name="note"></label>
      <div class="grid2">
        <button class="btn primary" value="payment">${L('We paid', 'हमने दिया')}</button>
        <button class="btn" value="bill">${L('Goods taken', 'माल लिया')}</button>
      </div>
    </form>
    <h3>${L('History', 'हिसाब')}</h3>
    <div class="list">${entries.map(e => `<${e.parchi_id ? `a href="#/parchi/${e.parchi_id}"` : 'div'} class="row">
      <span>${e.kind === 'bill' ? L('Goods taken', 'माल लिया') : L('We paid', 'हमने दिया')}<br>
        <small>${fmtDate(e.date)} ${h(e.note)}</small></span>
      <b class="${e.kind === 'bill' ? 'due' : 'good-text'}">${e.kind === 'bill' ? '+' : '−'}${money(e.amount)}</b>
    </${e.parchi_id ? 'a' : 'div'}>`).join('') || emptyState('No entries', 'कोई एंट्री नहीं')}</div>`;
  const f = el.querySelector('#f');
  f.onsubmit = e => {
    e.preventDefault();
    const kind = e.submitter?.value || 'payment';
    busy(e.submitter, async () => {
      await db.insert('supplier_entries', { supplier_id: id, kind, amount: num(f.amount.value), date: f.date.value, note: f.note.value.trim(), created_by: db.who() });
      toast(T('Saved', 'सेव हो गया') + ' ✓');
    });
  };
}
