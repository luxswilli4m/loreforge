// The built-in random tables (js/names/coreTables.js, part of the core pack), as packs change them.
// A pack table with the same id as a core table adds its rows (mode 'add') or replaces the table (mode 'replace',
// the default); later packs build on earlier ones. Switched-off packs are skipped.
import { CORE_TABLES } from './coreTables.js';
import { activePacks } from './engine.js';

const CORE = new Map(CORE_TABLES.map(t => [t.id, t]));
export const coreTable = id => CORE.get(id) || null;
export const isCoreTable = id => CORE.has(id);
// rows as plain text, a weighted row repeated (up to 10 times)
const texts = t => (t?.rows || []).flatMap(r => typeof r === 'string' ? [r] : Array(Math.min(10, Math.max(1, Math.round(+r.w || 1)))).fill(r.text)).filter(Boolean);
export function listOf(id) {
  let rows = texts(CORE.get(id));
  try { for (const p of activePacks()) { if (p.builtIn) continue; for (const t of p.tables || []) if (t.id === id && t.rows?.length) rows = t.mode === 'add' ? rows.concat(texts(t)) : texts(t); } } catch { /* no world open: the core table */ }
  return rows.length ? rows : texts(CORE.get(id)).length ? texts(CORE.get(id)) : ['—'];
}
