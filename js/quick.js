// Add a tile or dealer on the spot, when a sale / import / inward meets one the app doesn't know yet.
import * as db from './db.js';
import { L, T, h, toast, dialogForm, allSizes, normSize, tileDatalist, findTile } from './ui.js';

// Unique location names from the areas table and the dealers' own area field.
export function locationNames(counters, areas = []) {
  const seen = new Map();
  for (const n of [...areas.map(a => a.name), ...counters.map(c => c.area)]) {
    const k = String(n || '').trim();
    if (k && !seen.has(k.toLowerCase())) seen.set(k.toLowerCase(), k);
  }
  return [...seen.values()].sort((a, b) => a.localeCompare(b));
}
export const handlerNames = counters => [...new Set(counters.map(c => c.handled_by).filter(Boolean))].sort();

// Small button shown next to "Unknown code"
export const addTileBtn = code => `<button type="button" class="btn mini-btn" data-quick-tile="${h(code)}">＋ ${L('Add this tile', 'यह टाइल जोड़ें')}</button>`;

// Ask size/name, save the tile, add it to `tiles` (mutated) and refresh the page's tile picker.
export async function quickAddTile(code, tiles, root = document) {
  const v = await dialogForm(L('New tile', 'नई टाइल'), `
    <label>${L('Tile code', 'टाइल कोड')}<input name="code" required value="${h(code)}"></label>
    <label>${L('Size', 'साइज़')}<select name="size" required><option value="">—</option>
      ${allSizes(tiles).map(s => `<option>${h(s)}</option>`).join('')}</select></label>
    <label>${L('Or a new size', 'या नया साइज़')}<input name="newSize" placeholder="e.g. 32x32"></label>
    <label>${L('Name (optional)', 'नाम (ज़रूरी नहीं)')}<input name="name"></label>`);
  if (!v) return null;
  const c = v.code.trim();
  if (!c) return null;
  const exists = findTile(tiles, c);
  if (exists) { toast(T('This code already exists', 'यह कोड पहले से है')); return exists; }
  const [t] = await db.insert('tiles', { code: c, size: normSize(v.newSize) || v.size, name: v.name.trim() });
  tiles.push(t);
  const dl = root.querySelector('#tiles-dl');
  if (dl) dl.outerHTML = tileDatalist(tiles);
  toast(T('Tile added', 'टाइल जुड़ गई') + ' ✓');
  return t;
}

// Ask location / handled-by, save the dealer, add to `counters` (mutated).
export async function quickAddDealer(name, counters, areas = []) {
  const locs = locationNames(counters, areas), people = handlerNames(counters);
  const v = await dialogForm(L('New dealer', 'नया डीलर'), `
    <label>${L('Dealer / shop name', 'डीलर का नाम')}<input name="name" required value="${h(name || '')}"></label>
    <label>${L('Location', 'लोकेशन')}<input name="area" list="loc-dl"></label>
    <datalist id="loc-dl">${locs.map(l => `<option value="${h(l)}">`).join('')}</datalist>
    <label>${L('Handled by (empty = our staff)', 'कौन संभालता है (खाली = अपना स्टाफ)')}<input name="handled_by" list="ppl-dl"></label>
    <datalist id="ppl-dl">${people.map(p => `<option value="${h(p)}">`).join('')}</datalist>`);
  if (!v || !v.name.trim()) return null;
  const row = { name: v.name.trim(), area: v.area.trim() };
  if (v.handled_by.trim()) row.handled_by = v.handled_by.trim();
  const [c] = await db.insert('counters', row);
  counters.push(c);
  toast(T('Dealer added', 'डीलर जुड़ गया') + ' ✓');
  return c;
}
