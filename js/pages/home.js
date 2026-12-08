import * as db from '../db.js';
import { L, h, money, today, fmtDate, sum } from '../ui.js';
import { stockByTile, counterMoney } from '../calc.js';

export async function homePage({ el }) {
  const { parchis, payments, counters, tiles, stock_moves } = await db.load('parchis', 'payments', 'counters', 'tiles', 'stock_moves');
  const d = today();
  const todays = parchis.filter(p => p.date === d);
  const pending = parchis.filter(p => p.status === 'entered');
  const unchecked = todays.filter(p => !p.checked);
  const wholesale = counters.filter(c => !c.is_own_shop);
  const totalDue = sum(wholesale, c => counterMoney(c.id, parchis, payments).due);
  const cashToday = sum(payments.filter(p => p.date === d), 'amount');
  const stock = stockByTile(stock_moves);
  const low = tiles.filter(t => (stock.get(t.id)?.godown || 0) < (t.low_stock || 0) || (stock.get(t.id)?.godown || 0) < 0);

  el.innerHTML = `
    ${db.isDemo ? `<div class="card notice">${L('Demo mode: data is saved only in this browser.', 'डेमो: डेटा सिर्फ इसी फ़ोन में है।')}
      <a href="#/more">${L('Load sample data', 'नमूना डेटा')}</a></div>` : ''}
    <h2>${fmtDate(d)}</h2>
    <div class="grid2">
      <a class="stat" href="#/parchis?date=${d}"><b>${todays.length}</b>${L('Parchis today', 'आज की पर्ची')}</a>
      <a class="stat ${pending.length ? 'warn' : ''}" href="#/godown"><b>${pending.length}</b>${L('To dispatch', 'भेजना बाकी')}</a>
      <a class="stat ${unchecked.length ? 'warn' : ''}" href="#/check"><b>${unchecked.length}</b>${L('Not checked today', 'आज जाँच बाकी')}</a>
      <a class="stat" href="#/counters"><b>${money(totalDue)}</b>${L('Due from counters', 'काउंटर से लेना')}</a>
      <div class="stat"><b>${money(cashToday)}</b>${L('Received today', 'आज मिला')}</div>
      <a class="stat ${low.length ? 'bad' : ''}" href="#/stock?low=1"><b>${low.length}</b>${L('Low stock tiles', 'कम स्टॉक')}</a>
    </div>

    <div class="actions">
      <a class="btn primary big" href="#/parchi/new">＋ ${L('New Parchi', 'नई पर्ची')}</a>
      <a class="btn big" href="#/import">📥 ${L('Import from notes / photo / Excel', 'नोट्स / फोटो / एक्सेल से पर्ची')}</a>
      <a class="btn big" href="#/retail/new">${L('Shop Sale', 'दुकान बिक्री')}</a>
      <a class="btn big" href="#/stock/inward">${L('Factory Inward', 'फैक्ट्री माल आया')}</a>
    </div>

    ${low.length ? `<h3>${L('Low stock', 'कम स्टॉक')}</h3>
      <div class="list">${low.map(t => `<a class="row" href="#/tile/${t.id}">
        <span><b>${h(t.code)}</b> <small>${h(t.size)}</small></span>
        <span class="bad-text">${stock.get(t.id)?.godown || 0} ${L('boxes', 'डिब्बे')}</span></a>`).join('')}</div>` : ''}
  `;
}
