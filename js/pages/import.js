import * as db from '../db.js';
import { L, T, h, money, num, today, toast, go, busy, tileDatalist, findTile } from '../ui.js';
import { rateFor } from '../calc.js';
import { parseLines, sheetToLines, readSheet, ocrImage } from '../importer.js';
import { saveParchi } from './parchi.js';
import { addTileBtn, quickAddTile, quickAddDealer } from '../quick.js';

const EXAMPLE = `Sharma Tiles #211
GV601 10
FL-401 - 6 box

Gupta 06/12
MT1201 8`;

const FLAG = {
  check: ['Code guessed, please check', 'कोड अंदाज़े से, जाँचें'],
  unknown: ['Code not in tile list', 'कोड लिस्ट में नहीं'],
  qty: ['Boxes missing', 'डिब्बे नहीं लिखे'],
};

export async function importPage({ el }) {
  const { tiles, counters, counter_rates: rates, parchis, areas } = await db.load('tiles', 'counters', 'counter_rates', 'parchis', 'areas');
  const wholesale = counters.filter(c => !c.is_own_shop).sort((a, b) => a.name.localeCompare(b.name));

  el.innerHTML = `
    <h2>${L('Import sales', 'बिक्री इम्पोर्ट')}</h2>
    <p><small>${L('Write the dealer name as a heading, then its tiles and boxes under it.', 'ऊपर डीलर का नाम, नीचे टाइल कोड और डिब्बे।')}</small></p>
    ${tileDatalist(tiles)}
    <div class="card">
      <div class="import-src">
        <label class="btn">🖼 ${L('Screenshot / photo', 'स्क्रीनशॉट / फोटो')}<input type="file" id="img" accept="image/*" hidden></label>
        <label class="btn">📊 ${L('Excel / CSV', 'एक्सेल')}<input type="file" id="xls" accept=".xlsx,.xls,.csv,.txt" hidden></label>
      </div>
      <div class="progress-bar hidden" id="pb"><div></div><span></span></div>
      <label class="form-label">${L('Or paste the text from Notes / WhatsApp', 'या नोट्स / व्हाट्सऐप से टेक्स्ट पेस्ट करें')}
        <textarea id="txt" rows="8" placeholder="${h(EXAMPLE)}"></textarea></label>
      <button class="btn primary big" id="read">${L('Read', 'पढ़ें')} →</button>
      <p class="hint"><small>${L('Tip: for typed notes, copy and paste the text. It is always exact. Photos of handwriting are read roughly; check them below.', 'टाइप किए नोट्स को कॉपी-पेस्ट करें, यह सबसे सही है। हाथ की लिखावट की फोटो में गलती हो सकती है, नीचे जाँच लें।')}</small></p>
    </div>
    <div id="rev"></div>`;

  const txt = el.querySelector('#txt'), rev = el.querySelector('#rev'), pb = el.querySelector('#pb');
  const progress = (p, label) => {
    pb.classList.remove('hidden');
    pb.querySelector('div').style.width = Math.round(p * 100) + '%';
    pb.querySelector('span').textContent = label;
  };

  el.querySelector('#img').onchange = async e => {
    const file = e.target.files[0]; e.target.value = '';
    if (!file) return;
    try {
      const text = await ocrImage(file, (p, stage) => progress(p, stage === 'reading' ? T('Reading picture…', 'फोटो पढ़ रहे हैं…') + ' ' + Math.round(p * 100) + '%' : T('Preparing… (first time takes longer)', 'तैयारी… (पहली बार ज़्यादा समय)')));
      txt.value = text.trim();
      pb.classList.add('hidden');
      toast(T('Picture read. Check the text, then tap Read.', 'फोटो पढ़ ली, टेक्स्ट जाँचें फिर "पढ़ें" दबाएँ'));
      read();
    } catch (err) {
      pb.classList.add('hidden');
      toast(T('Could not read the picture: ', 'फोटो नहीं पढ़ी: ') + (err.message || err), true);
    }
  };

  el.querySelector('#xls').onchange = async e => {
    const file = e.target.files[0]; e.target.value = '';
    if (!file) return;
    try {
      txt.value = sheetToLines(await readSheet(file)).join('\n');
      read();
    } catch (err) { toast(T('Could not open the file: ', 'फ़ाइल नहीं खुली: ') + (err.message || err), true); }
  };

  el.querySelector('#read').onclick = () => read();

  function read() {
    const lines = txt.value.split(/\r?\n/);
    if (!txt.value.trim()) return toast(T('Nothing to read', 'पढ़ने को कुछ नहीं'), true);
    const { groups, unread } = parseLines(lines, tiles, counters);
    renderReview(groups, unread);
    rev.scrollIntoView({ behavior: 'smooth', block: 'start' });
  }

  function counterOptions(sel) {
    return `<option value="">— ${T('choose dealer', 'डीलर चुनें')} —</option>` +
      wholesale.map(c => `<option value="${c.id}" ${c.id === sel ? 'selected' : ''}>${h(c.name)}${c.area ? ' (' + h(c.area) + ')' : ''}</option>`).join('') +
      `<option value="__new">＋ ${T('New dealer…', 'नया डीलर…')}</option>`;
  }

  function itemRow(it = {}) {
    return `<div class="item-row imp-row ${it.flag ? 'flag' : ''}">
      <div class="own"><input class="code" list="tiles-dl" placeholder="${T('Tile code', 'टाइल कोड')}" value="${h(it.code || '')}">
        <small class="info"></small>
        ${it.raw ? `<small class="raw">“${h(it.raw)}”${it.flag ? ` · <b>${L(...FLAG[it.flag])}</b>` : ''}</small>` : ''}</div>
      <div class="nums">
        <label class="mini">${L('Boxes', 'डिब्बे')}<input class="qty" type="number" inputmode="numeric" min="0" value="${h(it.qty ?? '')}"></label>
        <label class="mini">${L('Rate', 'रेट')}<input class="rate" type="number" inputmode="decimal" min="0"></label>
        <span class="amt">₹0</span>
        <button type="button" class="x" data-del-row title="remove">✕</button>
      </div></div>`;
  }

  function renderReview(groups, unread) {
    if (!groups.length && !unread.length) { rev.innerHTML = ''; return; }
    rev.innerHTML = `
      <h3>${L('Check and save', 'जाँचें और सेव करें')}</h3>
      ${groups.map(g => `
        <div class="card imp-group" data-heading="${h((g.counterText || '').replace(/#\s*\d+|\b\d{1,2}[-/.]\d{1,2}(?:[-/.]\d{2,4})?\b/g, '').trim())}">
          <div class="row-head">
            <select class="counter ${g.counter_id ? '' : 'missing'}">${counterOptions(g.counter_id)}</select>
            <button type="button" class="x" data-del-group title="remove">✕</button>
          </div>
          ${g.counterText ? `<small class="raw">${L('Heading read as', 'शीर्षक')}: “${h(g.counterText)}”</small>` : ''}
          <div class="grid2">
            <label class="mini">${L('Sale no.', 'बिक्री नं.')}<input class="pno" value="${h(g.parchi_no)}"></label>
            <label class="mini">${L('Date', 'तारीख')}<input class="date" type="date" value="${g.date}"></label>
          </div>
          <small class="dup bad-text"></small>
          <div class="rows">${g.items.map(itemRow).join('')}</div>
          <button type="button" class="btn" data-add-row>＋ ${L('Add tile', 'टाइल जोड़ें')}</button>
          <div class="total">${L('Total', 'कुल')}: <b class="gtotal">₹0</b></div>
        </div>`).join('')}
      ${unread.length ? `<div class="card unread">
        <b>${L("Couldn't read these lines", 'ये लाइनें समझ नहीं आईं')}</b>
        <small>${L('Add them by hand above if needed.', 'ज़रूरत हो तो ऊपर खुद जोड़ें।')}</small>
        <ul>${unread.map(u => `<li>${h(u)}</li>`).join('')}</ul></div>` : ''}
      <button class="btn primary big" id="saveAll"></button>`;
    rev.querySelectorAll('.imp-group').forEach(refreshGroup);
    updateSaveLabel();
  }

  function refreshRow(row, cid) {
    const t = findTile(tiles, row.querySelector('.code').value);
    const info = row.querySelector('.info');
    const code = row.querySelector('.code').value.trim();
    info.innerHTML = t ? h(`${t.size} ${t.name}`) : code ? `<span class="bad-text">${T('Unknown code', 'कोड नहीं मिला')}</span> ${addTileBtn(code)}` : '';
    if (t && !row.dataset.manual) row.querySelector('.rate').value = cid ? (rateFor(cid, t, rates) || '') : (num(t.default_rate) || '');
    row.querySelector('.amt').textContent = money(num(row.querySelector('.qty').value) * num(row.querySelector('.rate').value));
  }

  function refreshGroup(g) {
    const sel = g.querySelector('.counter');
    sel.classList.toggle('missing', !sel.value);
    g.querySelectorAll('.imp-row').forEach(r => refreshRow(r, sel.value));
    const tot = [...g.querySelectorAll('.imp-row')].reduce((s, r) => s + num(r.querySelector('.qty').value) * num(r.querySelector('.rate').value), 0);
    g.querySelector('.gtotal').textContent = money(tot);
    const pno = g.querySelector('.pno').value.trim(), date = g.querySelector('.date').value;
    const dup = pno && parchis.some(p => p.counter_id === sel.value && p.parchi_no === pno && p.date === date);
    g.querySelector('.dup').textContent = dup ? T('A sale with this number and date is already saved. Is this a duplicate?', 'यह बिक्री पहले से सेव है, दोबारा तो नहीं?') : '';
  }

  function updateSaveLabel() {
    const n = rev.querySelectorAll('.imp-group').length;
    const btn = rev.querySelector('#saveAll');
    if (btn) { btn.textContent = `${T('Save all', 'सब सेव करें')} (${n} ${T('sales', 'बिक्री')})`; btn.disabled = !n; }
  }

  rev.addEventListener('input', e => {
    const g = e.target.closest('.imp-group');
    if (e.target.classList.contains('rate')) e.target.closest('.imp-row').dataset.manual = '1';
    if (g) refreshGroup(g);
  });
  rev.addEventListener('change', async e => {
    const g = e.target.closest('.imp-group');
    if (e.target.classList.contains('counter')) {
      if (e.target.value === '__new') {
        const c = await quickAddDealer(g.dataset.heading, counters, areas);
        if (c) {
          wholesale.push(c);
          // offer the new dealer in every group's list; pick it here
          rev.querySelectorAll('select.counter').forEach(s => { const v = s === e.target ? c.id : s.value; s.innerHTML = counterOptions(v); });
        } else e.target.value = '';
      }
      g.querySelectorAll('.imp-row').forEach(r => delete r.dataset.manual);
    }
    if (g) refreshGroup(g);
  });
  rev.addEventListener('click', async e => {
    const q = e.target.closest('[data-quick-tile]');
    if (q) {
      const row = q.closest('.imp-row');
      const t = await quickAddTile(q.dataset.quickTile, tiles, el);
      if (t) { row.querySelector('.code').value = t.code; row.classList.remove('flag'); refreshGroup(row.closest('.imp-group')); }
      return;
    }
    const g = e.target.closest('.imp-group');
    if (e.target.closest('[data-del-row]')) { e.target.closest('.imp-row').remove(); refreshGroup(g); }
    else if (e.target.closest('[data-del-group]')) { g.remove(); updateSaveLabel(); }
    else if (e.target.closest('[data-add-row]')) {
      g.querySelector('.rows').insertAdjacentHTML('beforeend', itemRow());
      g.querySelector('.rows').lastElementChild.querySelector('.code').focus();
    } else if (e.target.id === 'saveAll') saveAll(e.target);
  });

  function saveAll(btn) {
    busy(btn, async () => {
      const batch = [];
      for (const g of rev.querySelectorAll('.imp-group')) {
        const cid = g.querySelector('.counter').value;
        if (!cid) { g.scrollIntoView({ block: 'center' }); return toast(T('Choose the dealer for every sale', 'हर बिक्री का डीलर चुनें'), true); }
        const items = [];
        for (const r of g.querySelectorAll('.imp-row')) {
          const code = r.querySelector('.code').value.trim(), qty = num(r.querySelector('.qty').value), rate = num(r.querySelector('.rate').value);
          if (!code && !qty) continue;
          const t = findTile(tiles, code);
          if (!t) { r.scrollIntoView({ block: 'center' }); return toast(T(`Unknown tile code "${code}". Fix it or add the tile first.`, 'टाइल कोड नहीं मिला'), true); }
          if (qty <= 0) { r.scrollIntoView({ block: 'center' }); return toast(T('Enter boxes for every row', 'हर लाइन में डिब्बे भरें'), true); }
          items.push({ tile_id: t.id, qty, rate, amount: qty * rate });
        }
        if (!items.length) { g.scrollIntoView({ block: 'center' }); return toast(T('A sale has no tiles. Remove it or add tiles.', 'एक बिक्री खाली है'), true); }
        batch.push({ fields: { counter_id: cid, parchi_no: g.querySelector('.pno').value.trim(), date: g.querySelector('.date').value || today(), note: T('imported', 'इम्पोर्ट') }, items });
      }
      for (const b of batch) await saveParchi(b.fields, b.items);
      toast(`${batch.length} ${T('sales saved', 'बिक्री सेव हुईं')} ✓`);
      go('check?date=' + batch[0].fields.date);
    });
  }
}
