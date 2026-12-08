// Turns notes text / Excel rows / screenshots into parchi groups for review.
// Expected shape (any spacing, any order of code and qty):
//   Sharma Tiles #211
//   GV601 10
//   FL-401 - 6 box
//   Gupta 06/12
//   10 box MT1201
import { today } from './ui.js';

// ---------- code matching ----------
// Uppercase, drop separators, and fold common OCR mix-ups (O->0, I/L->1)
export const normCode = s => String(s || '').toUpperCase().replace(/[\s\-./_'"`]/g, '');
const fold = s => normCode(s).replace(/O/g, '0').replace(/[IL|]/g, '1');

function lev(a, b) {
  if (Math.abs(a.length - b.length) > 1) return 9;
  const d = Array.from({ length: a.length + 1 }, (_, i) => [i]);
  for (let j = 1; j <= b.length; j++) d[0][j] = j;
  for (let i = 1; i <= a.length; i++)
    for (let j = 1; j <= b.length; j++)
      d[i][j] = Math.min(d[i - 1][j] + 1, d[i][j - 1] + 1, d[i - 1][j - 1] + (a[i - 1] === b[j - 1] ? 0 : 1));
  return d[a.length][b.length];
}

const GENERIC = new Set(['tiles', 'tile', 'traders', 'trader', 'sanitary', 'and', 'the', 'shop', 'store', 'stores', 'new', 'sons', 'co', 'enterprises', 'ceramics', 'marble', 'house', 'centre', 'center', 'agency', 'agencies']);
const words = s => String(s || '').toLowerCase().replace(/[^a-zऀ-ॿ0-9 ]/g, ' ').split(/\s+/).filter(Boolean);

function matchCounter(text, counters) {
  const lineWords = new Set(words(text));
  let best = null, bestScore = 0;
  for (const c of counters) {
    const cw = words(c.name);
    const strong = cw.filter(w => w.length >= 3 && !GENERIC.has(w));
    let score = strong.filter(w => lineWords.has(w)).length * 2 + cw.filter(w => GENERIC.has(w) && lineWords.has(w)).length * 0.5;
    // prefix match for short forms: "Sharma" vs "Sharma's", "Balaji" vs "Balajee" not handled
    if (!score) score = strong.some(w => [...lineWords].some(lw => lw.length >= 4 && (w.startsWith(lw) || lw.startsWith(w)))) ? 1 : 0;
    if (score > bestScore) { best = c; bestScore = score; }
  }
  return bestScore >= 1 ? best : null;
}

// dd/mm/yy, dd-mm-yyyy, dd.mm  -> YYYY-MM-DD
function takeDate(s) {
  const m = s.match(/\b(\d{1,2})[-/.](\d{1,2})(?:[-/.](\d{2,4}))?\b/);
  if (!m) return { rest: s, date: null };
  const d = +m[1], mo = +m[2];
  if (d < 1 || d > 31 || mo < 1 || mo > 12) return { rest: s, date: null };
  let y = m[3] ? +m[3] : +today().slice(0, 4);
  if (y < 100) y += 2000;
  const date = `${y}-${String(mo).padStart(2, '0')}-${String(d).padStart(2, '0')}`;
  return { rest: s.replace(m[0], ' '), date };
}

function cleanLine(raw) {
  return String(raw || '')
    .replace(/^\s*(?:[-*•·>]+|\d{1,2}[.)])\s+/, '')          // bullets / "1." numbering
    .replace(/\b\d{3,4}\s*[xX×*]\s*\d{3,4}\b/g, ' ')          // sizes like 600x600
    .replace(/(^|\s)(?:24\s*[xX×*]\s*24|12\s*[xX×*]\s*18|2\s*[xX×*]\s*[24])(?=\s|$)/g, ' ') // 24x24, 12x18, 2x4, 2x2
    .replace(/[×*]/g, ' ')                                     // GV601×10
    .replace(/(\d)[xX](\d)/g, '$1 $2')                          // 601x10
    .replace(/[=,;:@]+/g, ' ')
    .trim();
}

const codeLike = t => /[a-z]/i.test(t) && /\d/.test(t) && t.length >= 3 || /^\d{3,}$/.test(t);
const qtyOf = t => { const m = String(t).match(/^(\d{1,4})(?:box(?:es)?|bx|b|pc|pcs|nos?|ctn)?$/i); return m ? +m[1] : null; };

// Look for a tile code inside the tokens (1–3 joined tokens, longest first).
function findCode(tokens, index, tiles) {
  for (let len = 3; len >= 1; len--) {
    for (let i = 0; i + len <= tokens.length; i++) {
      const joined = tokens.slice(i, i + len).join('');
      const f = fold(joined);
      if (f.length < 2) continue;
      const t = index.get(f);
      // a lone number only counts as a code if the whole code is that number
      if (t && !(len === 1 && /^\d+$/.test(joined) && !/^\d+$/.test(t.code))) return { tile: t, start: i, len, exact: true };
    }
  }
  // near miss: one character off
  for (let i = 0; i < tokens.length; i++) {
    if (!codeLike(tokens[i])) continue;
    const f = fold(tokens[i]);
    const hits = tiles.filter(t => lev(f, fold(t.code)) === 1);
    if (hits.length === 1) return { tile: hits[0], start: i, len: 1, exact: false };
  }
  return null;
}

/**
 * lines -> { groups: [{ counter_id, counterText, parchi_no, date, items: [{raw, code, tile_id, qty, flag}] }], unread: [] }
 * flag: '' ok, 'check' near-miss code, 'unknown' code not in tile list, 'qty' quantity missing
 */
export function parseLines(lines, tiles, counters) {
  const index = new Map(tiles.map(t => [fold(t.code), t]));
  const groups = [], unread = [];
  let cur = null;
  const newGroup = (counter, text, parchi_no, date) => {
    cur = { counter_id: counter?.id || null, counterText: text, parchi_no: parchi_no || '', date: date || today(), items: [] };
    groups.push(cur);
  };

  for (const raw of lines) {
    const original = String(raw || '').trim();
    if (!original) continue;
    const line = cleanLine(original);
    const tokens = line.split(/\s+/).filter(Boolean);
    if (!tokens.length) continue;

    const hit = findCode(tokens, index, tiles);
    if (hit) {
      const rest = tokens.filter((_, i) => i < hit.start || i >= hit.start + hit.len);
      const qty = rest.map(qtyOf).find(q => q !== null) ?? null;
      if (!cur) newGroup(null, '', '', null);
      cur.items.push({ raw: original, code: hit.tile.code, tile_id: hit.tile.id, qty: qty || '', flag: !hit.exact ? 'check' : qty ? '' : 'qty' });
      continue;
    }

    const counter = matchCounter(line, counters);
    const looksLikeItem = tokens.some(codeLike) && tokens.filter(t => qtyOf(t) !== null).length >= 1 && tokens.length <= 5;
    const { rest, date } = takeDate(original);
    const noMatch = rest.match(/(?:#|\bno\.?|\bparchi|\bp\.?no\.?)\s*(\d+)/i);
    const bare = noMatch ? rest.replace(noMatch[0], ' ') : rest;   // heading text without date / parchi no
    const headingShape = /:\s*$/.test(original) || (!/\d{2,}/.test(bare) && bare.trim().split(/\s+/).length <= 5);
    if (counter || (!looksLikeItem && headingShape)) {
      newGroup(counter, original.replace(/:\s*$/, ''), noMatch ? noMatch[1] : '', date);
      continue;
    }

    if (looksLikeItem) {
      const code = tokens.find(codeLike);
      const qty = tokens.filter(t => t !== code).map(qtyOf).find(q => q !== null) ?? '';
      if (!cur) newGroup(null, '', '', null);
      cur.items.push({ raw: original, code, tile_id: null, qty, flag: 'unknown' });
      continue;
    }
    unread.push(original);
  }
  return { groups: groups.filter(g => g.items.length || g.counter_id), unread };
}

// ---------- Excel / CSV ----------
const HEAD = {
  counter: /counter|party|shop|customer|dealer|name|काउंटर|पार्टी/i,
  code: /code|tile|design|item|product|कोड|टाइल/i,
  qty: /qty|quantity|box|boxes|pcs|डिब्बे|मात्रा/i,
  date: /date|तारीख/i,
  parchi: /parchi|slip|bill|no\.?$|पर्ची/i,
};
const cellText = v => (v instanceof Date ? `${v.getDate()}/${v.getMonth() + 1}/${v.getFullYear()}` : String(v ?? '').trim());

// Table rows -> text lines (headings + items) that parseLines understands.
export function sheetToLines(rows) {
  rows = rows.filter(r => r && r.some(c => cellText(c)));
  for (let h = 0; h < Math.min(5, rows.length); h++) {
    const head = rows[h].map(cellText);
    const col = {};
    for (const [k, re] of Object.entries(HEAD)) col[k] = head.findIndex((c, i) => re.test(c) && !Object.values(col).includes(i));
    if (col.code < 0 || col.qty < 0) continue;
    const lines = [];
    let lastKey = null;
    for (const r of rows.slice(h + 1)) {
      const counter = col.counter >= 0 ? cellText(r[col.counter]) : '';
      const date = col.date >= 0 ? cellText(r[col.date]) : '';
      const no = col.parchi >= 0 ? cellText(r[col.parchi]) : '';
      const key = [counter, date, no].join('|');
      if (key !== lastKey && (counter || date || no)) {
        lines.push(`${counter || '?'}${no ? ' #' + no : ''}${date ? ' ' + date : ''}:`);
        lastKey = key;
      }
      const code = cellText(r[col.code]), qty = cellText(r[col.qty]);
      if (code || qty) lines.push(`${code} ${qty}`);
    }
    return lines;
  }
  return rows.map(r => r.map(cellText).filter(Boolean).join(' '));
}

// ---------- library loading ----------
const loaded = {};
function loadScript(src) {
  if (!loaded[src]) loaded[src] = new Promise((res, rej) => {
    const s = document.createElement('script');
    s.src = src; s.onload = res; s.onerror = () => rej(new Error('Could not load ' + src + ' (check internet)'));
    document.head.appendChild(s);
  });
  return loaded[src];
}

export async function readSheet(file) {
  const name = file.name.toLowerCase();
  if (name.endsWith('.csv') || name.endsWith('.txt')) {
    const text = await file.text();
    return text.split(/\r?\n/).map(l => l.split(/,|\t/));
  }
  await loadScript('https://cdnjs.cloudflare.com/ajax/libs/xlsx/0.18.5/xlsx.full.min.js');
  const wb = window.XLSX.read(await file.arrayBuffer(), { cellDates: true });
  const ws = wb.Sheets[wb.SheetNames[0]];
  return window.XLSX.utils.sheet_to_json(ws, { header: 1, raw: true, defval: '' });
}

// ---------- screenshot / photo -> text (free, on the phone) ----------
async function prepareImage(file) {
  const url = URL.createObjectURL(file);
  try {
    const img = await new Promise((res, rej) => { const i = new Image(); i.onload = () => res(i); i.onerror = rej; i.src = url; });
    const scale = Math.min(3, Math.max(1, 1800 / img.width));
    const c = document.createElement('canvas');
    c.width = Math.round(img.width * scale); c.height = Math.round(img.height * scale);
    const g = c.getContext('2d');
    g.filter = 'grayscale(1) contrast(1.4)';
    g.drawImage(img, 0, 0, c.width, c.height);
    return c;
  } finally { URL.revokeObjectURL(url); }
}

export async function ocrImage(file, onProgress = () => {}) {
  onProgress(0, 'loading');
  await loadScript('https://cdn.jsdelivr.net/npm/tesseract.js@5.1.1/dist/tesseract.min.js');
  const canvas = await prepareImage(file);
  const worker = await window.Tesseract.createWorker('eng', 1, {
    logger: m => { if (m.status === 'recognizing text') onProgress(m.progress, 'reading'); else onProgress(0, 'loading'); },
  });
  try {
    const { data } = await worker.recognize(canvas);
    return data.text;
  } finally { await worker.terminate(); }
}
