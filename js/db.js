// Data layer. One small API used by every page:
//   all(table) -> rows (cached), insert(table, rowOrRows) -> rows,
//   update(table, id, patch), remove(table, id), removeWhere(table, col, val),
//   onChange(fn), auth helpers.
// Two backends: Supabase (shared by all phones) or a demo kept in localStorage.
import { CONFIG } from './config.js';

export const TABLES = ['tiles', 'counters', 'counter_rates', 'suppliers', 'statements', 'parchis',
  'parchi_items', 'stock_moves', 'payments', 'supplier_entries', 'areas'];

// Tables not yet created in Supabase (setup SQL not run): read as empty instead of breaking pages.
export const missing = new Set();

export const isDemo = !CONFIG.SUPABASE_URL || !CONFIG.SUPABASE_ANON_KEY;

const cache = new Map();          // table -> rows
const listeners = new Set();
let sb = null;                    // supabase client
let userName = isDemo ? 'demo' : '';

export function onChange(fn) { listeners.add(fn); }
let emitTimer = null;
function emit() {
  clearTimeout(emitTimer);
  emitTimer = setTimeout(() => listeners.forEach(fn => fn()), 150);
}
function invalidate(table) { cache.delete(table); emit(); }

export function who() { return userName; }

// ---------------- Demo backend (localStorage) ----------------
const DEMO_KEY = 'rk-demo-db-v1';
let memoryCopy = null; // used when the browser blocks localStorage
function demoLoad() {
  try { return JSON.parse(localStorage.getItem(DEMO_KEY)) || {}; }
  catch { return memoryCopy ? JSON.parse(memoryCopy) : {}; }
}
function demoSave(data) {
  memoryCopy = JSON.stringify(data);
  try { localStorage.setItem(DEMO_KEY, memoryCopy); } catch { /* keep in memory only */ }
}
export const demoIsEmpty = () => !(demoLoad().tiles || []).length;
function uid() {
  return (crypto.randomUUID && crypto.randomUUID()) ||
    'id-' + Date.now().toString(36) + Math.random().toString(36).slice(2);
}
const DEFAULTS = {
  tiles: { size: '', name: '', default_rate: 0, low_stock: 0 },
  counters: { phone: '', area: '', is_own_shop: false, handled_by: '' },
  areas: { collection_day: null },
  suppliers: { phone: '' },
  statements: { total: 0, prev_balance: 0, created_by: '' },
  parchis: { parchi_no: '', status: 'entered', checked: false, statement_id: null, total: 0, customer: '', note: '', created_by: '', dispatched_by: '' },
  parchi_items: { tile_id: null, item_desc: '', supplier_id: null, cost_rate: 0 },
  stock_moves: { counter_id: null, parchi_id: null, note: '', created_by: '' },
  payments: { mode: 'cash', note: '', created_by: '' },
  supplier_entries: { parchi_id: null, note: '', created_by: '' },
};
// cascade deletes, mirroring the SQL schema
const CASCADE = {
  parchis: [['parchi_items', 'parchi_id'], ['stock_moves', 'parchi_id'], ['supplier_entries', 'parchi_id']],
  statements: [],
};

const demo = {
  async all(t) { return (demoLoad()[t] || []).slice(); },
  async insert(t, rows) {
    const data = demoLoad();
    data[t] = data[t] || [];
    const out = rows.map(r => ({ ...DEFAULTS[t], id: uid(), created_at: new Date().toISOString(), ...r }));
    data[t].push(...out);
    demoSave(data);
    return out;
  },
  async update(t, id, patch) {
    const data = demoLoad();
    const row = (data[t] || []).find(r => r.id === id);
    if (row) Object.assign(row, patch);
    demoSave(data);
  },
  async removeWhere(t, col, val) {
    const data = demoLoad();
    const gone = (data[t] || []).filter(r => r[col] === val);
    data[t] = (data[t] || []).filter(r => r[col] !== val);
    for (const g of gone) {
      for (const [ct, ccol] of CASCADE[t] || []) data[ct] = (data[ct] || []).filter(r => r[ccol] !== g.id);
      if (t === 'statements') (data.parchis || []).forEach(p => { if (p.statement_id === g.id) p.statement_id = null; });
    }
    demoSave(data);
  },
};

// ---------------- Supabase backend ----------------
const remote = {
  async all(t) {
    const out = [];
    const page = 1000;
    for (let from = 0; ; from += page) {
      const { data, error } = await sb.from(t).select('*').range(from, from + page - 1);
      if (error && (error.code === '42P01' || error.code === 'PGRST205' || /does not exist|could not find the table/i.test(error.message))) {
        missing.add(t);
        return [];
      }
      if (error) throw error;
      out.push(...data);
      if (data.length < page) break;
    }
    return out;
  },
  async insert(t, rows) {
    // defaultToNull:false -> fields a row leaves out get the column default, not null
    const { data, error } = await sb.from(t).insert(rows, { defaultToNull: false }).select();
    if (error) throw explain(error);
    return data;
  },
  async update(t, id, patch) {
    const { error } = await sb.from(t).update(patch).eq('id', id);
    if (error) throw explain(error);
  },
  async removeWhere(t, col, val) {
    const { error } = await sb.from(t).delete().eq(col, val);
    if (error) throw error;
  },
};

// Missing table/column = the dealers & locations setup SQL has not been run yet.
function explain(error) {
  if (/could not find the .*(column|table)|does not exist/i.test(error.message || '')) {
    return new Error('Database needs the new setup. Run setup-dealers-tiles.sql in Supabase → SQL Editor. / Supabase में नया सेटअप SQL चलाएँ।');
  }
  return error;
}

const backend = () => (isDemo ? demo : remote);

// ---------------- Public API ----------------
export async function all(table) {
  if (!cache.has(table)) cache.set(table, backend().all(table));
  try { return await cache.get(table); } catch (e) { cache.delete(table); throw e; }
}
export async function load(...tables) {
  const res = await Promise.all(tables.map(all));
  return Object.fromEntries(tables.map((t, i) => [t, res[i]]));
}
export async function insert(table, rowOrRows) {
  const rows = Array.isArray(rowOrRows) ? rowOrRows : [rowOrRows];
  if (!rows.length) return [];
  const out = await backend().insert(table, rows);
  invalidate(table);
  return out;
}
export async function update(table, id, patch) {
  await backend().update(table, id, patch);
  invalidate(table);
}
export async function removeWhere(table, col, val) {
  await backend().removeWhere(table, col, val);
  TABLES.forEach(t => cache.delete(t)); // cascades may touch other tables
  emit();
}
export const remove = (table, id) => removeWhere(table, 'id', id);

// ---------------- Auth ----------------
export async function init() {
  if (isDemo) return;
  const { createClient } = await import('https://cdn.jsdelivr.net/npm/@supabase/supabase-js@2/+esm');
  sb = createClient(CONFIG.SUPABASE_URL, CONFIG.SUPABASE_ANON_KEY);
  sb.auth.onAuthStateChange((_e, session) => { userName = nameOf(session); });
  sb.channel('all-changes')
    .on('postgres_changes', { event: '*', schema: 'public' }, payload => invalidate(payload.table))
    .subscribe();
}
function nameOf(session) {
  const email = session?.user?.email || '';
  return email.split('@')[0];
}
export async function currentUser() {
  if (isDemo) return { name: 'demo' };
  const { data } = await sb.auth.getSession();
  userName = nameOf(data.session);
  return data.session ? { name: userName } : null;
}
export async function signIn(email, password) {
  const { error } = await sb.auth.signInWithPassword({ email, password });
  if (error) throw error;
  TABLES.forEach(t => cache.delete(t));
}
export async function signOut() {
  if (!isDemo) await sb.auth.signOut();
  TABLES.forEach(t => cache.delete(t));
}

// ---------------- Demo helpers ----------------
export function demoClear() { memoryCopy = null; try { localStorage.removeItem(DEMO_KEY); } catch { /* blocked */ } TABLES.forEach(t => cache.delete(t)); emit(); }
export function demoReplace(data) { demoSave(data); TABLES.forEach(t => cache.delete(t)); emit(); }
