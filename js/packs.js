// 📦 Official packs: expansion packs published from Loreforge Studio to packs/ on the site.
// packs/index.json lists them ({ packs: [{ id, file }] }); each file is a pack like the core one (js/names/core.js):
// { id, name, version, note, themes[], species{}, cultures{}, titles{}, tables[{ id, name, rows[{ w, text }] }] }.
// They're fetched fresh each visit (kept for offline), so publishing a pack isn't an app update. Players can switch
// any of them off in World settings → Names. A copy is kept in this browser so they still work offline.
const KEY = 'lf-packs', DIR = 'packs/';
let official = (() => { try { return JSON.parse(localStorage.getItem(KEY) || '[]'); } catch { return []; } })();

export const officialPacks = () => official;
// a pack is usable if it has an id and name and its themes and tables are whole
export function cleanPack(p) {
  if (!p || typeof p !== 'object' || !p.id || !p.name) return null;
  const themes = (Array.isArray(p.themes) ? p.themes : []).filter(t => t?.key && t.name && t.given?.start?.length);
  const tables = (Array.isArray(p.tables) ? p.tables : []).filter(t => t?.id && t.name && Array.isArray(t.rows) && t.rows.length)
    .map(t => ({ ...t, rows: t.rows.map(r => typeof r === 'string' ? { w: 1, text: r } : { w: +r.w || 1, text: String(r.text || '') }).filter(r => r.text) }));
  return { ...p, themes, tables, official: true, builtIn: false };
}
export async function loadOfficialPacks() {
  try {
    const idx = await (await fetch(DIR + 'index.json', { cache: 'no-cache' })).json();
    const list = await Promise.all((idx.packs || []).map(e => fetch(DIR + (e.file || e.id + '.json'), { cache: 'no-cache' }).then(r => r.ok ? r.json() : null).catch(() => null)));
    official = list.map(cleanPack).filter(Boolean);
    try { localStorage.setItem(KEY, JSON.stringify(official)); } catch { /* too big: keep in memory */ }
    window.dispatchEvent(new Event('lf-packs'));
  } catch { /* offline or no packs yet: keep the saved copy */ }
  return official;
}
