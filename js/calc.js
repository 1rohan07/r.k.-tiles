// Derived numbers: stock, balances, rates. Computed from raw records so they are
// always consistent, whichever phone wrote the data.
import { num, sum } from './ui.js';

// tile_id -> { godown, samplesOut }
export function stockByTile(moves) {
  const m = new Map();
  for (const mv of moves) {
    const s = m.get(mv.tile_id) || { godown: 0, samplesOut: 0 };
    s.godown += num(mv.qty);
    if (mv.type === 'sample_out' || mv.type === 'sample_back') s.samplesOut -= num(mv.qty);
    m.set(mv.tile_id, s);
  }
  return m;
}
export const godownOf = (stock, tileId) => (stock.get(tileId) || { godown: 0 }).godown;

// Sample boxes at one counter: tile_id -> qty
export function samplesAtCounter(moves, counterId) {
  const m = new Map();
  for (const mv of moves) {
    if (mv.counter_id !== counterId) continue;
    if (mv.type !== 'sample_out' && mv.type !== 'sample_back') continue;
    m.set(mv.tile_id, (m.get(mv.tile_id) || 0) - num(mv.qty));
  }
  for (const [k, v] of m) if (!v) m.delete(k);
  return m;
}

export function counterMoney(counterId, parchis, payments) {
  const ps = parchis.filter(p => p.counter_id === counterId);
  const pays = payments.filter(p => p.counter_id === counterId);
  const sales = sum(ps, 'total');
  const paid = sum(pays, 'amount');
  const unbilled = sum(ps.filter(p => !p.statement_id), 'total');
  const billed = sales - unbilled;
  return { sales, paid, due: sales - paid, unbilled, billedDue: billed - paid };
}

export function supplierDue(supplierId, entries) {
  return entries.filter(e => e.supplier_id === supplierId)
    .reduce((s, e) => s + (e.kind === 'bill' ? num(e.amount) : -num(e.amount)), 0);
}

export function rateFor(counterId, tile, rates) {
  if (!tile) return 0;
  const r = rates.find(x => x.counter_id === counterId && x.tile_id === tile.id);
  return r ? num(r.rate) : num(tile.default_rate);
}

export const MOVE_LABEL = {
  factory_in: ['Factory inward', 'फैक्ट्री से आया'],
  parchi_out: ['Parchi dispatch', 'पर्ची से गया'],
  sample_out: ['Sample given', 'सैंपल दिया'],
  sample_back: ['Sample returned', 'सैंपल वापस'],
  adjust: ['Stock correction', 'स्टॉक सुधार'],
};
