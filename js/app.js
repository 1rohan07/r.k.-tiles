import * as db from './db.js';
import { L, h, toast } from './ui.js';
import { CONFIG } from './config.js';
import { homePage } from './pages/home.js';
import { parchiFormPage, parchiViewPage, godownPage, dayCheckPage, parchiListPage } from './pages/parchi.js';
import { countersPage, collectPage, areasPage, slipPage, counterPage, statementPage, paymentPage, ratesPage } from './pages/counters.js';
import { stockPage, tilePage, inwardPage, samplesPage, adjustPage } from './pages/stock.js';
import { suppliersPage, supplierPage } from './pages/suppliers.js';
import { importPage } from './pages/import.js';
import { sampleData, morePage, tilesPage, tileFormPage, counterFormPage, supplierFormPage } from './pages/masters.js';

// path pattern -> [page function, nav tab, live (re-render when data changes)]
const ROUTES = [
  ['home', homePage, 'home', true],
  ['parchi/new', p => parchiFormPage(p, 'counter'), 'parchi', false],
  ['import', importPage, 'parchi', false],
  ['retail/new', p => parchiFormPage(p, 'retail'), 'more', false],
  ['parchi/:id/edit', p => parchiFormPage(p, 'edit'), 'parchi', false],
  ['parchi/:id', parchiViewPage, 'parchi', true],
  ['parchis', parchiListPage, 'parchi', true],
  ['godown', godownPage, 'stock', true],
  ['check', dayCheckPage, 'home', true],
  ['counters', countersPage, 'counters', true],
  ['collect', collectPage, 'counters', true],
  ['areas', areasPage, 'counters', false],
  ['slip', slipPage, 'counters', false],
  ['counter/new', counterFormPage, 'counters', false],
  ['counter/:id/edit', counterFormPage, 'counters', false],
  ['counter/:id/rates', ratesPage, 'counters', false],
  ['counter/:id/pay', paymentPage, 'counters', false],
  ['counter/:id', counterPage, 'counters', true],
  ['statement/:id', statementPage, 'counters', true],
  ['stock', stockPage, 'stock', true],
  ['stock/inward', inwardPage, 'stock', false],
  ['stock/samples', samplesPage, 'stock', false],
  ['stock/adjust', adjustPage, 'stock', false],
  ['tile/new', tileFormPage, 'stock', false],
  ['tile/:id/edit', tileFormPage, 'stock', false],
  ['tile/:id', tilePage, 'stock', true],
  ['tiles', tilesPage, 'stock', true],
  ['suppliers', suppliersPage, 'more', true],
  ['supplier/new', supplierFormPage, 'more', false],
  ['supplier/:id/edit', supplierFormPage, 'more', false],
  ['supplier/:id', supplierPage, 'more', true],
  ['more', morePage, 'more', true],
];

function match(path) {
  const parts = path.split('/').filter(Boolean);
  for (const [pat, fn, tab, live] of ROUTES) {
    const pp = pat.split('/');
    if (pp.length !== parts.length) continue;
    const params = {};
    if (pp.every((seg, i) => (seg.startsWith(':') ? (params[seg.slice(1)] = decodeURIComponent(parts[i]), true) : seg === parts[i]))) {
      return { fn, tab, live, params };
    }
  }
  return null;
}

const main = () => document.getElementById('main');
let current = null;
let renderSeq = 0;

function query() {
  const q = location.hash.split('?')[1] || '';
  return Object.fromEntries(new URLSearchParams(q));
}

async function render() {
  const path = (location.hash.replace(/^#\/?/, '').split('?')[0]) || 'home';
  const m = match(path);
  if (!m) { location.hash = '#/home'; return; }
  current = m;
  const seq = ++renderSeq;
  document.querySelectorAll('.nav a').forEach(a => a.classList.toggle('active', a.dataset.tab === m.tab));
  const el = document.createElement('div');
  try {
    await m.fn({ ...m.params, query: query(), el });
  } catch (e) {
    console.error(e);
    const msg = String(e.message || e);
    const hint = /permission denied/i.test(msg)
      ? `<p>${L('Database permissions are missing. In Supabase → SQL Editor, run the 3 "grant" lines from README.md → Troubleshooting, then refresh.',
          'डेटाबेस की अनुमति नहीं है। Supabase → SQL Editor में README की 3 "grant" लाइनें चलाएँ, फिर रिफ्रेश करें।')}</p>`
      : /failed to fetch|network/i.test(msg)
        ? `<p>${L('No internet connection. Check the network and refresh.', 'इंटरनेट नहीं है। नेटवर्क देखकर रिफ्रेश करें।')}</p>`
        : '';
    el.innerHTML = `<div class="card error">${L('Could not load', 'लोड नहीं हुआ')}<br><small>${h(msg)}</small>${hint}</div>`;
  }
  if (seq !== renderSeq) return; // a newer render started meanwhile
  main().replaceChildren(el);
  window.scrollTo(0, 0);
}

// Live pages refresh when another phone (or this one) changes data,
// but never while the user is typing.
db.onChange(() => {
  if (!current?.live) return;
  const a = document.activeElement;
  if (a && main().contains(a) && /INPUT|SELECT|TEXTAREA/.test(a.tagName)) return;
  rerender();
});
export async function rerender() {
  const y = window.scrollY;
  await render();
  window.scrollTo(0, y);
}

function shell() {
  document.getElementById('app').innerHTML = `
    <header class="top">
      <a href="#/home" class="brand">${h(CONFIG.BUSINESS_NAME)}</a>
      ${db.isDemo ? `<span class="demo-tag">DEMO</span>` : ''}
    </header>
    <main id="main"></main>
    <nav class="nav">
      <a href="#/home" data-tab="home"><b>⌂</b>${L('Home', 'होम')}</a>
      <a href="#/parchi/new" data-tab="parchi"><b>＋</b>${L('Sale', 'बिक्री')}</a>
      <a href="#/stock" data-tab="stock"><b>▦</b>${L('Stock', 'स्टॉक')}</a>
      <a href="#/counters" data-tab="counters"><b>₹</b>${L('Dealers', 'डीलर')}</a>
      <a href="#/more" data-tab="more"><b>☰</b>${L('More', 'और')}</a>
    </nav>`;
}

function loginScreen() {
  document.getElementById('app').innerHTML = `
    <div class="login">
      <h1>${h(CONFIG.BUSINESS_NAME)}</h1>
      <form id="login" class="card">
        <label>${L('Email', 'ईमेल')}<input name="email" type="email" required autocomplete="username"></label>
        <label>${L('Password', 'पासवर्ड')}<input name="password" type="password" required autocomplete="current-password"></label>
        <button class="btn primary big">${L('Login', 'लॉगिन')}</button>
      </form>
    </div>`;
  document.getElementById('login').onsubmit = async e => {
    e.preventDefault();
    const f = new FormData(e.target);
    try {
      await db.signIn(f.get('email'), f.get('password'));
      start();
    } catch (err) { toast(err.message || 'Login failed', true); }
  };
}

async function start() {
  const user = await db.currentUser();
  if (!user) return loginScreen();
  if (db.isDemo && CONFIG.DEMO_START_WITH_SAMPLE && db.demoIsEmpty()) db.demoReplace(sampleData());
  shell();
  render();
}

window.addEventListener('hashchange', render);
(async () => {
  try {
    await db.init();
    await start();
  } catch (e) {
    console.error(e);
    document.getElementById('app').innerHTML = `<div class="card error">Startup error: ${h(e.message || e)}</div>`;
  }
  try {
    if ('serviceWorker' in navigator && location.protocol === 'https:') navigator.serviceWorker.register('sw.js').catch(() => {});
  } catch { /* not allowed in this viewer */ }
})();
