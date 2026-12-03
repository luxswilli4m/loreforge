// One tree of places, from the whole cosmos down to a single room:
//   The Cosmos (universe) → planes and dimensions (the Material Plane, the Feywild…) → star systems
//   → stars, planets, moons → continents and realms → regions → cities → districts…
// Everything in it is a Location; its Kind says what sort of place it is.
// These helpers work on a world object directly (no app state), so the store can use them while loading.
const uid = () => Math.random().toString(36).slice(2, 9) + Date.now().toString(36).slice(-4);

// kinds of place, roughly biggest first; used for suggestions and for spotting celestial places
export const PLACE_KINDS = [
  ['Universe', '🌌'], ['Plane', '🌀'], ['Demiplane', '✨'], ['Star system', '☀️'], ['Solar system', '☀️'], ['Star', '⭐'], ['Black hole', '⚫'], ['Nebula', '🌫️'],
  ['Planet', '🪐'], ['World', '🪐'], ['Gas giant', '🟠'], ['Dwarf planet', '🌑'], ['Moon', '🌙'], ['Asteroid belt', '☄️'], ['Comet', '☄️'], ['Space station', '🛰️'],
  ['Continent', '🗺️'], ['Ocean', '🌊'], ['Realm', '👑'], ['Kingdom', '👑'], ['Duchy', '🏰'], ['Free city', '🏙️'], ['Region', '⛰️'], ['Province', '🗾'],
  ['City', '🏙️'], ['Town', '🏘️'], ['Village', '🏡'], ['District', '🧱'], ['Landmark', '📍'], ['Building', '🏛️'], ['Dungeon', '🕳️'], ['Wilderness', '🌲'], ['Room', '🚪'],
];
export const CELESTIAL = /\b(universe|cosmos|plane|demiplane|dimension|star system|solar system|system|star|sun|black hole|nebula|galaxy|planet|world|gas giant|dwarf planet|moon|asteroid|comet|station)\b/i;
export const PLANE_KIND = /\b(plane|demiplane|dimension)\b/i;
export const PLANET_KIND = /\b(planet|world|gas giant|dwarf planet)\b/i;
export const kindOf = e => (e?.fields || []).find(f => /^kind$/i.test(f.k))?.v || '';
export const isCelestial = e => !!e && CELESTIAL.test(kindOf(e)) && !/realm|kingdom|city|town/i.test(kindOf(e));
export function kindIcon(e) { const k = kindOf(e).toLowerCase(); const hit = PLACE_KINDS.find(([n]) => k === n.toLowerCase()) || PLACE_KINDS.find(([n]) => k.includes(n.toLowerCase())); return hit ? hit[1] : '📍'; }

const LOC_FIELDS = ['Kind', 'Population', 'Ruler', 'Climate'];
export function makePlace(w, name, kind, parentId = '', extra = {}) {
  const now = Date.now();
  const e = { id: uid(), type: 'location', name, summary: '', body: '', secret: '', tags: [], image: '', fields: LOC_FIELDS.map(k => ({ k, v: k === 'Kind' ? kind : '' })), created: now, updated: now, ...(parentId ? { parentId } : {}), ...extra };
  w.entries.push(e);
  return e;
}

// The Cosmos and the Material Plane: the top of the place tree, made the first time a world needs them
export function ensureCosmosRoots(w) {
  const cz = w.cosmos = w.cosmos || { bodies: [], links: [], systems: [] };
  const byId = id => id && w.entries.find(e => e.id === id);
  let root = byId(cz.rootId), mat = byId(cz.materialId);
  if (!root) { root = w.entries.find(e => e.type === 'location' && /^universe$/i.test(kindOf(e))) || makePlace(w, cz.name || 'The Cosmos', 'Universe'); root.summary = root.summary || 'Everything there is: every plane, every star and every world.'; cz.rootId = root.id; }
  if (!mat) { mat = w.entries.find(e => e.type === 'location' && /material plane/i.test(e.name)) || makePlace(w, 'The Material Plane', 'Plane', root.id); mat.summary = mat.summary || 'The physical universe of stars and worlds.'; cz.materialId = mat.id; }
  if (!mat.parentId) mat.parentId = root.id;
  root.parentId = '';
  return { root, material: mat };
}

// A plane drawn inside a star system is moved out to a realm of its own in the star chart, centred on itself.
// A plane that already has its own realm stays put (anything else can sit inside it, as in a system).
export function separatePlanes(cz) {
  for (const s of cz.systems) s.kind = s.kind || 'system';
  let n = cz.systems.length;
  for (const b of cz.bodies) {
    if (b.kind !== 'plane' && b.kind !== 'demiplane') continue;
    const home = cz.systems.find(s => s.id === b.systemId);
    if (home && home.kind === 'plane') continue;
    const a = n++ * 2.4, R = 900 + n * 60;
    const ps = { id: uid(), name: b.name, color: b.color || '#c77dff', kind: 'plane', x: Math.cos(a) * R, y: -260 - (n % 3) * 80, z: Math.sin(a) * R, entryId: b.entryId || '' };
    cz.systems.push(ps); b.systemId = ps.id; b.x = 0; b.y = 0; b.z = 0;
    // anything orbiting the plane goes with it
    for (const l of cz.links) if (l.kind === 'orbit' && l.a === b.id) { const o = cz.bodies.find(x => x.id === l.b); if (o) o.systemId = ps.id; }
  }
}

// One-time upgrade: Cosmos entries become Locations, planes get their own place in the star chart,
// and the tree is filled in from the top (cosmos → planes → systems → planets → realms).
export function migrateCosmos(w) {
  const cz = w.cosmos = w.cosmos || { bodies: [], links: [], systems: [] };
  cz.bodies = cz.bodies || []; cz.systems = cz.systems || []; cz.links = cz.links || [];
  const byId = id => id && w.entries.find(e => e.id === id);
  // 1. the Cosmos category folds into Locations
  for (const e of w.entries) {
    if (e.type !== 'cosmos') continue;
    e.type = 'location';
    const old = e.fields || [];
    const get = k => old.find(f => f.k.toLowerCase() === k.toLowerCase())?.v || '';
    e.fields = [...LOC_FIELDS.map(k => ({ k, v: get(k) || (k === 'Kind' ? 'Planet' : '') })), ...old.filter(f => !LOC_FIELDS.some(k => k.toLowerCase() === f.k.toLowerCase()))];
  }
  if (Array.isArray(w.categories)) w.categories = w.categories.filter(c => c.key !== 'cosmos');
  // 2. each plane or demiplane in the star chart becomes a realm of its own there, like a solar system
  separatePlanes(cz);
  // 3. the top of the tree, for any world that charts the heavens at all
  const celestial = w.entries.filter(e => e.type === 'location' && isCelestial(e));
  if (!celestial.length && !cz.bodies.length) return;
  const { root, material } = ensureCosmosRoots(w);
  const inChart = new Set([...cz.bodies.map(b => b.entryId), ...cz.systems.map(s => s.entryId)].filter(Boolean));
  for (const e of celestial) {
    if (e === root || e === material || e.parentId || inChart.has(e.id)) continue;
    const k = kindOf(e);
    if (PLANE_KIND.test(k)) e.parentId = root.id;
    else if (/system|galaxy|nebula|black hole/i.test(k)) e.parentId = material.id;
    else if (PLANET_KIND.test(k) || /star|sun/i.test(k)) e.parentId = material.id;
  }
  tidyPlaces(w);
}

// Put places that aren't inside anything where they most likely belong:
// every star system and plane in the chart gets a Encyclopaedia entry (so its worlds sit inside it),
// and realms, cities and the like that float at the top go onto the world they're drawn on
// (the only planet, or the one planet with maps).
// every star system and plane in the star chart gets a Encyclopaedia entry, so the worlds drawn in it sit inside it
export function ensureSystemEntries(w) {
  const cz = w.cosmos || {}, systems = cz.systems || [];
  if (!systems.length && !(cz.bodies || []).length) return 0;
  const byId = id => id && w.entries.find(e => e.id === id);
  const { root, material } = ensureCosmosRoots(w);
  let made = 0;
  for (const sy of systems) {
    if (byId(sy.entryId)) continue;
    const kind = sy.kind === 'plane' ? 'Plane' : 'Star system';
    const e = w.entries.find(x => x.type === 'location' && x.name.toLowerCase() === (sy.name || '').toLowerCase()) || (made++, makePlace(w, sy.name || 'Star system', kind));
    sy.entryId = e.id;
    if (!e.parentId) e.parentId = sy.kind === 'plane' ? root.id : material.id;
  }
  return made;
}
// Every body in the star chart (stars, planets, moons, comets…) has its own Encyclopaedia entry:
// stars and planets sit inside their system, moons inside the world they orbit.
const BODY_KINDS = { star: 'Star', planet: 'Planet', gasgiant: 'Gas giant', dwarf: 'Dwarf planet', moon: 'Moon', asteroids: 'Asteroid belt', comet: 'Comet', nebula: 'Nebula', blackhole: 'Black hole', station: 'Space station', plane: 'Plane', demiplane: 'Demiplane', other: 'Other' };
export const bodyKindName = b => b.typeName || BODY_KINDS[b.kind] || 'Other';
export function ensureBodyEntries(w) {
  const cz = w.cosmos || {}, bodies = cz.bodies || [], systems = cz.systems || [];
  if (!bodies.length) return 0;
  ensureSystemEntries(w);
  const byId = id => id && w.entries.find(e => e.id === id);
  const taken = new Set([...bodies.map(b => b.entryId), ...systems.map(x => x.entryId)].filter(id => byId(id)));
  const orbitOf = b => { const l = (cz.links || []).find(x => x.kind === 'orbit' && x.b === b.id); return l && bodies.find(x => x.id === l.a); };
  let made = 0;
  // stars first, then worlds, then what orbits them, so each one's parent already has its entry
  const rank = b => b.kind === 'star' || b.kind === 'blackhole' ? 0 : b.kind === 'moon' || b.kind === 'station' ? 2 : 1;
  for (const b of [...bodies].sort((x, y) => rank(x) - rank(y))) {
    if (byId(b.entryId)) continue;
    const sy = systems.find(x => x.id === b.systemId);
    // a plane's body is the plane's own realm: they share one entry
    if ((b.kind === 'plane' || b.kind === 'demiplane') && byId(sy?.entryId)) { b.entryId = sy.entryId; continue; }
    const host = orbitOf(b), hostEnt = host && host.kind !== 'star' && host.kind !== 'blackhole' ? byId(host.entryId) : null;
    const parentId = hostEnt?.id || (byId(sy?.entryId) ? sy.entryId : '');
    // an unlinked place of the same name (and a sky kind) is reused rather than doubled
    const same = w.entries.find(e => e.type === 'location' && !taken.has(e.id) && e.name.toLowerCase() === (b.name || '').toLowerCase() && (isCelestial(e) || !kindOf(e)));
    const e = same || (made++, makePlace(w, b.name || bodyKindName(b), bodyKindName(b), parentId));
    if (same && !kindOf(same)) { const kf = same.fields.find(f => /^kind$/i.test(f.k)); if (kf) kf.v = bodyKindName(b); }
    if (same && !same.parentId && parentId && parentId !== same.id) same.parentId = parentId;
    if (!e.summary && b.desc) e.summary = b.desc.split('\n')[0].slice(0, 200);
    b.entryId = e.id; taken.add(e.id);
  }
  return made;
}
export function tidyPlaces(w) {
  const cz = w.cosmos || {}, systems = cz.systems || [], bodies = cz.bodies || [];
  const byId = id => id && w.entries.find(e => e.id === id);
  let moved = 0;
  const made = ensureSystemEntries(w);
  const planets = w.entries.filter(e => e.type === 'location' && PLANET_KIND.test(kindOf(e)));
  const hasMaps = e => w.maps.some(m => m.placeId === e.id) || bodies.some(b => b.entryId === e.id && (b.mapIds || []).length);
  const main = planets.length === 1 ? planets[0] : planets.filter(hasMaps).length === 1 ? planets.find(hasMaps) : null;
  if (main) {
    const mapPlace = id => { const m = w.maps.find(x => x.id === id); if (!m) return ''; if (m.placeId && byId(m.placeId)) return m.placeId; for (const mm of w.maps) for (const p of mm.pins || []) if (p.submapId === id && byId(p.entryId)) return p.entryId; for (const b of bodies) if ((b.mapIds || []).includes(id) && byId(b.entryId)) return b.entryId; return ''; };
    const inChart = new Set([...bodies.map(b => b.entryId), ...systems.map(x => x.entryId)].filter(Boolean));
    for (const e of w.entries) {
      if (e.type !== 'location' || e === main || isCelestial(e) || inChart.has(e.id)) continue;
      if (e.parentId === '__top' || (e.parentId && byId(e.parentId))) continue;
      const mp = e.mapId ? mapPlace(e.mapId) : '';
      if (mp && mp !== e.id) continue;
      e.parentId = main.id; moved++;
    }
  }
  return { moved, made, planet: main?.name || '' };
}

// A map made for a place (a planet's world map) shows up on that place's body in the Cosmos view.
// Maps keep the place in map.placeId; bodies keep their own mapIds list — this keeps the two in step.
export function linkBodyMaps(w) {
  let changed = false;
  for (const b of w.cosmos?.bodies || []) {
    if (!b.entryId) continue;
    b.mapIds = (b.mapIds || []).filter(id => w.maps.some(m => m.id === id));
    for (const m of w.maps) if (m.placeId === b.entryId && !b.mapIds.includes(m.id)) { b.mapIds.push(m.id); changed = true; }
  }
  return changed;
}
