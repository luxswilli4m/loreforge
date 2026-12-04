// Deleting things everywhere at once: a map with its pins, a celestial body with what's on it.
// Everything lives in one world object (entries, maps, cosmos, relations); these keep all of it in step,
// so nothing deleted here lingers in the Encyclopaedia, the Web or the Cosmos.
import { W, save, deleteEntry, getEntry } from './store.js';
import { linkBodyMaps } from './places.js';

// every entry inside this one (towns in realms in continents…)
export function descendants(id) {
  const w = W(), out = [], seen = new Set([id]);
  for (let i = 0, frontier = [id]; frontier.length && i < 50; i++) {
    const next = [];
    for (const e of w.entries) if (frontier.includes(e.parentId) && !seen.has(e.id)) { seen.add(e.id); out.push(e); next.push(e.id); }
    frontier = next.map(x => x);
  }
  return out;
}
// entries pinned on this map, and nowhere else
export function pinEntries(mapId) {
  const w = W(), m = w.maps.find(x => x.id === mapId); if (!m) return [];
  const elsewhere = id => w.maps.some(o => o.id !== mapId && o.layerOf !== mapId && (o.pins || []).some(p => p.entryId === id)) || (w.cosmos?.bodies || []).some(b => b.entryId === id) || (w.cosmos?.systems || []).some(s => s.entryId === id);
  return [...new Set((m.pins || []).map(p => p.entryId).filter(Boolean))].map(getEntry).filter(e => e && !elsewhere(e.id));
}
// pins: 'keep' (entries stay, unpinned) · 'move' (onto toMapId, same spot relative to the picture) · 'delete' (their entries go everywhere)
export function deleteMap(mapId, { pins = 'keep', toMapId = '' } = {}) {
  const w = W(), m = w.maps.find(x => x.id === mapId); if (!m) return { n: 0 };
  let n = 0;
  if (pins === 'move') {
    const to = w.maps.find(x => x.id === toMapId);
    if (to) {
      to.pins = to.pins || [];
      for (const p of m.pins || []) { to.pins.push({ ...p, x: p.x / (m.w || 1) * (to.w || 1), y: p.y / (m.h || 1) * (to.h || 1) }); n++;
        // places that sat in the old map's place now sit in the new one's
        const e = getEntry(p.entryId); if (e && to.placeId && (!e.parentId || e.parentId === m.placeId)) e.parentId = to.placeId; }
    }
  }
  if (pins === 'delete') for (const e of pinEntries(mapId)) { for (const k of w.entries) if (k.parentId === e.id) k.parentId = e.parentId || ''; deleteEntry(e.id); n++; }
  // the map, its traced layers, and every reference to it
  w.maps = w.maps.filter(x => x.id !== mapId && x.layerOf !== mapId);
  for (const x of w.maps) { if (x.parentId === mapId) x.parentId = ''; for (const pp of x.pins || []) if (pp.submapId === mapId) pp.submapId = ''; }
  for (const b of w.cosmos?.bodies || []) if (b.mapIds) b.mapIds = b.mapIds.filter(id => id !== mapId);
  for (const j of w.journals || []) if (j.media) j.media = j.media.filter(x => x.mapId !== mapId);
  try { linkBodyMaps(w); } catch { /* keep going */ }
  save();
  return { n };
}
// a celestial body: what goes with it is up to you
// opts: { entry, places, maps, mapPins ('keep'|'delete'), moons }
export function deleteBody(bodyId, opts = {}) {
  const w = W(), cz = w.cosmos, b = cz.bodies.find(x => x.id === bodyId); if (!b) return;
  const moons = opts.moons ? cz.links.filter(l => l.kind === 'orbit' && l.a === b.id).map(l => cz.bodies.find(x => x.id === l.b)).filter(Boolean) : [];
  for (const mn of moons) deleteBody(mn.id, opts);
  const ent = getEntry(b.entryId), shared = ent && (cz.systems.some(s => s.entryId === ent.id) || cz.bodies.some(o => o !== b && o.entryId === ent.id));
  if (opts.maps) for (const id of [...(b.mapIds || [])]) deleteMap(id, { pins: opts.mapPins || 'keep' });
  if (ent && !shared && opts.places) for (const e of descendants(ent.id).reverse()) deleteEntry(e.id);
  cz.bodies = cz.bodies.filter(x => x !== b); cz.links = cz.links.filter(l => l.a !== b.id && l.b !== b.id);
  if (cz.systems) for (const s of cz.systems) if (s.pair && (s.pair.a === b.id || s.pair.b === b.id)) delete s.pair;
  for (const c of w.calendars || []) if (ent && c.planetId === ent.id && opts.entry) c.planetId = '';
  if (ent && !shared && opts.entry) { for (const k of w.entries) if (k.parentId === ent.id) k.parentId = ent.parentId || ''; for (const m of w.maps) if (m.placeId === ent.id) m.placeId = ''; deleteEntry(ent.id); }
  save();
}
