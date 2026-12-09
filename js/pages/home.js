import * as db from '../db.js';
import { L, h, money, today, fmtDate, sum } from '../ui.js';
import { stockByTile, counterMoney } from '../calc.js';

export async function homePage({ el }) {
  const { parchis, payments, counters, tiles, stock_moves, areas } = await db.load('parchis', 'payments', 'counters', 'tiles', 'stock_moves', 'areas');
  const todayLocs = areas.filter(a => a.collection_day === new Date().getDay());
  const isToday = c => todayLocs.some(a => a.name.trim().toLowerCase() === c.area.trim().toLowerCase());
  const todayDue = sum(counters.filter(c => !c.is_own_shop && isToday(c)), c => counterMoney(c.id, parchis, payments).due);
  const d = today();
  const todays = parchis.filter(p => p.date === d);
  const pending = parchis.filter(p => p.status === 'entered');
  const unchecked = todays.filter(p => !p.checked);
  const wholesale = counters.filter(c => !c.is_own_shop);
  const totalDue = sum(wholesale, c => counterMoney(c.id, parchis, payments).due);
  const cashToday = sum(payments.filter(p => p.date === d), 'amount');
  const stock = stockByTile(stock_moves);
  const totalBoxes = [...stock.values()].reduce((a, s) => a + (s.godown || 0), 0);
  const low = tiles.filter(t => (stock.get(t.id)?.godown || 0) < (t.low_stock || 0) || (stock.get(t.id)?.godown || 0) < 0);

  el.innerHTML = `
    ${db.isDemo ? `<div class="card notice">${L('Demo mode: data is saved only in this browser.', 'डेमो: डेटा सिर्फ इसी फ़ोन में है।')}
      <a href="#/more">${L('Load sample data', 'नमूना डेटा')}</a></div>` : ''}
    <div class="hero">
      <div class="date">${fmtDate(d)}</div>
      <div class="big">${money(totalDue)}</div>
      <div>${L('Due from dealers', 'डीलर से लेना')}</div>
      <div class="hero-row">
        <a href="#/parchis?date=${d}"><b>${todays.length}</b>${L('Sales today', 'आज की बिक्री')}</a>
        <a href="#/counters"><b>${money(cashToday)}</b>${L('Received today', 'आज मिला')}</a>
      </div>
    </div>

    <div class="grid2">
      <a class="stat c2 ${pending.length ? 'warn' : ''}" href="#/godown"><span class="ico">🚚</span><b>${pending.length}</b>${L('To deliver', 'भेजना बाकी')}</a>
      <a class="stat c3 ${unchecked.length ? 'warn' : ''}" href="#/check"><span class="ico">✅</span><b>${unchecked.length}</b>${L('Not checked today', 'आज जाँच बाकी')}</a>
      <a class="stat c1" href="#/stock"><span class="ico">📦</span><b>${totalBoxes}</b>${L('Boxes in warehouse', 'गोदाम में डिब्बे')}</a>
      <a class="stat c6 ${low.length ? 'bad' : ''}" href="#/stock?low=1"><span class="ico">⚠️</span><b>${low.length}</b>${L('Low stock tiles', 'कम स्टॉक')}</a>
    </div>

    <div class="tiles-grid">
      <a class="main" href="#/parchi/new"><span class="em">＋</span><span>${L('Record Sale', 'नई बिक्री')}</span></a>
      <a class="wide" href="#/collect"><span class="em o">🗓</span><span>${L("Today's collection", 'आज का कलेक्शन')}<small>${todayLocs.length
        ? `${todayLocs.map(a => h(a.name)).join(', ')} · ${money(todayDue)}` : L('Set a day for each location', 'हर लोकेशन का दिन तय करें')}</small></span></a>
      <a class="wide" href="#/stock"><span class="em">📦</span><span>${L('Stock: see & manage', 'स्टॉक देखें और संभालें')}<small>${L(`${totalBoxes} boxes in warehouse`, `गोदाम में ${totalBoxes} डिब्बे`)}</small></span></a>
      <a href="#/import"><span class="em">📥</span>${L('Import sales', 'बिक्री इम्पोर्ट')}<small>${L('notes / photo / Excel', 'नोट्स / फोटो / एक्सेल')}</small></a>
      <a href="#/stock/inward?read=1"><span class="em o">📷</span>${L('Stock from photo', 'फोटो से स्टॉक')}<small>${L('factory bill / notes', 'फैक्ट्री बिल / नोट्स')}</small></a>
      <a href="#/stock/inward"><span class="em p">🚚</span>${L('Factory Inward', 'फैक्ट्री माल आया')}</a>
      <a href="#/retail/new"><span class="em g">🏪</span>${L('Shop Sale', 'दुकान बिक्री')}</a>
    </div>

    ${low.length ? `<h3>${L('Low stock', 'कम स्टॉक')}</h3>
      <div class="list">${low.map(t => `<a class="row" href="#/tile/${t.id}">
        <span><b>${h(t.code)}</b> <small>${h(t.size)}</small></span>
        <span class="bad-text">${stock.get(t.id)?.godown || 0} ${L('boxes', 'डिब्बे')}</span></a>`).join('')}</div>` : ''}
  `;
}
