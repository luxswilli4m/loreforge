import { dbAll, dbGet, dbPut, dbDel, assetGet, assetPut } from './db.js';
import { migrateRealms } from './realms.js';
import { migrateCosmos, tidyPlaces, ensureBodyEntries } from './places.js';

// The built-in categories (the Web's master nodes). Each world can rename, recolour, reorder and add to them (world.categories).
export const DEFAULT_TYPES = {
  character: { label: 'Character', plural: 'Characters', icon: '🧙', color: 'var(--c-character)', hex: '#e07a5f',
    fields: ['Race', 'Role', 'Age', 'Alignment', 'Status'] },
  location: { label: 'Location', plural: 'Locations', icon: '🏰', color: 'var(--c-location)', hex: '#5fa8d3',
    fields: ['Kind', 'Population', 'Ruler', 'Climate'] },
  faction: { label: 'Faction', plural: 'Factions', icon: '⚜️', color: 'var(--c-faction)', hex: '#c77dff',
    fields: ['Leader', 'Headquarters', 'Goals', 'Size'] },
  item: { label: 'Item', plural: 'Items', icon: '🗡️', color: 'var(--c-item)', hex: '#e9c46a',
    fields: ['Rarity', 'Owner', 'Properties'] },
  creature: { label: 'Creature', plural: 'Creatures', icon: '🐉', color: 'var(--c-creature)', hex: '#81b29a',
    fields: ['Habitat', 'Danger', 'Size'] },
  lore: { label: 'Lore', plural: 'Lore', icon: '📖', color: 'var(--c-lore)', hex: '#a5a5c7',
    fields: ['Category', 'Origin'] },
  culture: { label: 'Culture', plural: 'Cultures', icon: '🎭', color: '#d68c45', hex: '#d68c45',
    fields: ['Language', 'Homeland', 'Population'] },
  cosmos: { label: 'Cosmos', plural: 'Cosmos', icon: '🪐', color: 'var(--c-cosmos)', hex: '#6f8cf0',
    fields: ['Kind', 'Inhabitants', 'Ruler', 'Reached by'] },
};
// categories features depend on: they can be renamed and restyled, but not removed
export const CORE_TYPES = ['character', 'location'];
// planets, stars and planes used to be their own category; they are Locations now (see places.js)
const RETIRED = ['cosmos'];
// TYPES always reflects the open world's categories. A removed built-in still answers when asked for by name
// (so anything that refers to it keeps working), but no longer appears in lists.
const _types = {};
export const TYPES = new Proxy(_types, { get: (t, k) => k in t ? t[k] : (typeof k === 'string' && DEFAULT_TYPES[k] ? { ...DEFAULT_TYPES[k], removed: true } : undefined) });
export const defaultCategories = () => Object.entries(DEFAULT_TYPES).filter(([key]) => !RETIRED.includes(key)).map(([key, t]) => ({ key, label: t.label, plural: t.plural, icon: t.icon, hex: t.hex, fields: [...t.fields] }));
export function applyCategories(w = state.world) {
  for (const k of Object.keys(_types)) delete _types[k];
  for (const c of (w && Array.isArray(w.categories) && w.categories.length ? w.categories : defaultCategories()).filter(c => !RETIRED.includes(c.key))) {
    const d = DEFAULT_TYPES[c.key];
    const icon = c.icon || d?.icon || '🏷️';
    // ih: the icon as HTML — your own picture if you gave the category one, otherwise its emoji (icon stays the emoji, for plain text)
    _types[c.key] = { label: c.label || d?.label || c.key, plural: c.plural || c.label || d?.plural || c.key, icon, img: c.img || '',
      ih: c.img ? `<img class="ic-img" src="${c.img}" alt="">` : icon,
      color: d && (!c.hex || c.hex === d.hex) ? d.color : (c.hex || '#9aa0b4'), hex: c.hex || d?.hex || '#9aa0b4', fields: Array.isArray(c.fields) ? c.fields : (d?.fields || []), custom: !d };
  }
}
applyCategories(null);

// the Encyclopaedia also lists your other records; their names, icons and colours can be changed too (not removed)
export const DEFAULT_RECORDS = {
  journal: { label: 'Journal', plural: 'Journals', icon: '✒️', hex: '#9a9488', href: '#/journals' },
  quest: { label: 'Quest', plural: 'Quests', icon: '🧭', hex: '#d4a24c', href: '#/quests' },
  session: { label: 'Session', plural: 'Sessions', icon: '🎲', hex: '#d4a24c', href: '#/campaign' },
  map: { label: 'Map', plural: 'Maps', icon: '🗺️', hex: '#9a9488', href: '#/maps' },
  event: { label: 'Timeline event', plural: 'Timeline events', icon: '⏳', hex: '#9a9488', href: '#/timeline' },
  doc: { label: 'Library document', plural: 'Library', icon: '🏛️', hex: '#9a9488', href: '#/library' },
};
export function recordKinds(w = state.world) {
  const o = w?.recordKinds || {};
  return Object.fromEntries(Object.entries(DEFAULT_RECORDS).map(([k, d]) => {
    const c = { ...d, ...(o[k] || {}) };
    return [k, { ...c, color: c.hex, ih: c.img ? `<img class="ic-img" src="${c.img}" alt="">` : c.icon }];
  }));
}

export const state = { world: null, worlds: [] };
// other modules (cloud sync) can listen for saves and deletions
export const hooks = { afterSave: [], afterDelete: [], external: [] };

export const uid = () => Math.random().toString(36).slice(2, 9) + Date.now().toString(36).slice(-4);

let saveTimer;
export function save(opts) {
  if (!state.world) return;
  if (!opts?.keepTime) state.world.updated = Date.now(); // keepTime: bookkeeping that isn't a change to the world (e.g. noting a backup)
  clearTimeout(saveTimer);
  saveTimer = setTimeout(() => { saveTimer = null; const w = state.world; dbPut(w).then(() => { hooks.afterSave.forEach(f => f(w)); tellOtherWindows(w); }).catch(e => console.error('Save failed', e)); }, 250);
}

// ---------- more than one window of Loreforge open (e.g. a page opened in its own window on a second screen) ----------
// After each save, the other windows are told; one showing the same world reloads it from storage and redraws.
const WIN = Math.random().toString(36).slice(2), winChan = typeof BroadcastChannel !== 'undefined' ? new BroadcastChannel('loreforge-world') : null;
function tellOtherWindows(w) { try { winChan?.postMessage({ from: WIN, id: w.id, updated: w.updated }); } catch { /* nothing to tell */ } }
winChan?.addEventListener('message', async ({ data }) => {
  const w = state.world; if (!data || data.from === WIN || !w || data.id !== w.id || !(data.updated > (w.updated || 0))) return;
  if (saveTimer) return; // this window has a change of its own about to be saved; the other window will catch up from it
  const fresh = await dbGet(data.id).catch(() => null); if (!fresh || !(fresh.updated > (w.updated || 0))) return;
  const nw = normalizeWorld(fresh);
  for (const k of Object.keys(w)) delete w[k];
  Object.assign(w, nw); // same object, so everything holding the world sees the new version
  applyCategories(w);
  hooks.external.forEach(f => { try { f(w); } catch (e) { console.error(e); } });
});

// ---------- automatic snapshots (kept in this browser, newest first) ----------
let lastSnapCheck = Date.now();
const SNAP_EVERY = 30 * 60e3, SNAP_KEEP = 6;
export async function snapshot(force = false) {
  const w = state.world; if (!w) return;
  const key = 'snap:' + w.id;
  const list = (await assetGet(key)) || [];
  if (!force && list[0] && Date.now() - list[0].t < SNAP_EVERY) return;
  list.unshift({ t: Date.now(), json: JSON.stringify(w), counts: { entries: w.entries.length, maps: w.maps.length, sessions: w.sessions.length, quests: (w.quests || []).length } });
  while (list.length > SNAP_KEEP) list.pop();
  await assetPut(key, list);
}
export const listSnapshots = async id => (await assetGet('snap:' + id)) || [];
export async function restoreSnapshot(t) {
  const w = state.world;
  const s = (await listSnapshots(w.id)).find(x => x.t === t);
  if (!s) return false;
  await snapshot(true); // keep the current state too, in case
  const data = normalizeWorld(JSON.parse(s.json));
  data.id = w.id;
  for (const k of Object.keys(w)) delete w[k];
  Object.assign(w, data);
  await saveNow();
  return true;
}
export function saveNow() {
  clearTimeout(saveTimer);
  return state.world ? dbPut(state.world).then(() => tellOtherWindows(state.world)) : Promise.resolve();
}

export async function loadWorlds() {
  state.worlds = (await dbAll()) || [];
  state.worlds.sort((a, b) => (b.updated || 0) - (a.updated || 0));
  return state.worlds;
}

export function normalizeWorld(w) {
  const base = blankWorld(w.name || 'Untitled world');
  const out = Object.assign(base, w);
  for (const k of ['entries', 'maps', 'relations', 'events', 'arcs', 'sessions', 'journals', 'quests', 'tables', 'library', 'party', 'assets']) {
    if (!Array.isArray(out[k])) out[k] = [];
  }
  if (!out.dayNotes || typeof out.dayNotes !== 'object' || Array.isArray(out.dayNotes)) out.dayNotes = {};
  // Cultures arrived as a built-in category: add it once to worlds that keep their own category list
  out.flags = out.flags || {};
  if (!out.flags.cultureCat) { if (Array.isArray(out.categories) && out.categories.length && !out.categories.some(c => c.key === 'culture')) out.categories.push({ key: 'culture', label: 'Culture', plural: 'Cultures', icon: '🎭', hex: '#d68c45', fields: ['Language', 'Homeland', 'Population'] }); out.flags.cultureCat = true; }
  if (!Array.isArray(out.yearly)) out.yearly = [];
  out.calendar = Object.assign(blankWorld('').calendar, w.calendar || {});
  if (!out.calendar.id) out.calendar.id = 'main';
  if (!Array.isArray(out.calendars)) out.calendars = [];
  for (const c of out.calendars) { c.id = c.id || uid(); c.months = c.months?.length ? c.months : [{ name: 'Month', days: 30 }]; c.weekdays = c.weekdays?.length ? c.weekdays : ['Day']; c.eras = c.eras || []; }
  // eras are their own layer: each one starts at a moment (a year of one calendar) and covers every calendar, or the ones it lists.
  // Older worlds kept them inside each calendar; they move across unchanged, each covering just its own calendar.
  if (!Array.isArray(out.eras)) {
    out.eras = [];
    for (const c of [out.calendar, ...out.calendars]) for (const e of c.eras || []) out.eras.push({ id: uid(), name: e.name || 'Era', abbr: e.abbr || '', color: ERA_COLORS[out.eras.length % ERA_COLORS.length], notes: '', start: +e.start || 0, startCal: c.id || 'main', scope: 'cals', cals: [c.id || 'main'] });
  }
  for (const c of [out.calendar, ...out.calendars]) c.eras = [];
  out.settings = Object.assign(blankWorld('').settings, w.settings || {});
  out.combat = Object.assign({ round: 1, turn: 0, list: [] }, w.combat || {});
  out.cosmos = { bodies: [], links: [], ...(w.cosmos || {}) };
  if (!Array.isArray(out.cosmos.bodies)) out.cosmos.bodies = [];
  if (!Array.isArray(out.cosmos.links)) out.cosmos.links = [];
  if (!Array.isArray(out.cosmos.systems)) out.cosmos.systems = [];
  // every body belongs to a solar system; older worlds get one "Home system" holding everything
  if (out.cosmos.bodies.length && !out.cosmos.systems.length) out.cosmos.systems.push({ id: uid(), name: 'Home system', color: '#f4b740', x: 0, y: 0, z: 0, entryId: '' });
  ensureDimensions(out);
  for (const b of out.cosmos.bodies) if (!out.cosmos.systems.some(s => s.id === b.systemId)) b.systemId = out.cosmos.systems[0].id;
  if (!out.hierV) { migrateHierarchy(out); out.hierV = 1; }
  // realms and cities filed as factions become places, each ruled by its own faction
  if (out.hierV < 2) { migrateRealms(out); out.hierV = 2; }
  // planets, stars and planes become Locations, in one tree: the cosmos → planes → systems → planets → realms…
  if (out.hierV < 3) { migrateCosmos(out); out.hierV = 3; }
  // a second pass: star systems get entries so their worlds sit inside them, and stray realms go onto their world
  if (out.hierV < 4) { tidyPlaces(out); out.hierV = 4; }
  // every star, planet and moon in the star chart gets its own entry
  if (out.hierV < 5) { ensureBodyEntries(out); out.hierV = 5; }
  try { if (out.calendar?.current && out.calendar.months?.length) out.calendar.current = healDate(out.calendar.current, out.calendar); } catch { /* leave the date as it is */ }
  return out;
}

// One-time upgrade: places linked by "part of" / "located in" become real sub-places (entry.parentId),
// and every place remembers the map it sits on (entry.mapId), so the Web can nest them.
function migrateHierarchy(w) {
  const byId = Object.fromEntries(w.entries.map(e => [e.id, e]));
  const PART = new Set(['part of', 'located in', 'lies in', 'inside', 'within', 'district of', 'province of', 'town in', 'city in', 'region of']);
  for (const r of w.relations) {
    const a = byId[r.from], b = byId[r.to], lab = (r.label || '').trim().toLowerCase();
    if (!a || !b || a === b) continue;
    if (PART.has(lab) && !a.parentId && a.type !== 'character') a.parentId = b.id;
    if (lab === 'rules from' && !b.parentId && b.type === 'location') b.parentId = a.id;
  }
  for (const m of w.maps) for (const p of m.pins || []) { const e = byId[p.entryId]; if (e && !e.mapId) e.mapId = m.id; }
  for (const e of w.entries) {
    const mm = /^A realm of (.+)\.$/.exec(e.summary || '');
    if (mm && !e.mapId) { const m = w.maps.find(x => x.name === mm[1]); if (m) e.mapId = m.id; }
  }
}

export function blankWorld(name) {
  return {
    id: uid(), name, description: '', created: Date.now(), updated: Date.now(),
    entries: [], maps: [], relations: [], events: [], arcs: [], sessions: [], journals: [], quests: [], tables: [], library: [], party: [], assets: [],
    combat: { round: 1, turn: 0, list: [] },
    // notes on single days (keyed by the day's number in the main calendar) and days marked every year
    dayNotes: {}, yearly: [],
    calendar: {
      months: [
        { name: 'Frostwane', days: 30 }, { name: 'Thawmoon', days: 30 }, { name: 'Seedtide', days: 30 },
        { name: 'Bloomrise', days: 30 }, { name: 'Highsun', days: 30 }, { name: 'Emberfall', days: 30 },
        { name: 'Goldleaf', days: 30 }, { name: 'Harvestend', days: 30 }, { name: 'Mistveil', days: 30 },
        { name: 'Duskmarch', days: 30 }, { name: 'Longnight', days: 30 }, { name: 'Deepwinter', days: 30 },
      ],
      weekdays: ['Sunday', 'Moonday', 'Tideday', 'Windsday', 'Thunderday', 'Fireday', 'Starday'],
      eras: [{ name: 'Age of Embers', abbr: 'AE', start: 1 }],
      current: { year: 1, month: 0, day: 1 },
    },
    settings: { speeds: { foot: 24, horse: 40, wagon: 16, ship: 72 }, units: 'metric' },
  };
}

export async function createWorld(name, data) {
  const w = data ? normalizeWorld({ ...data, id: uid(), name: name || data.name }) : blankWorld(name);
  await dbPut(w);
  state.worlds.unshift(w);
  hooks.afterSave.forEach(f => f(w));
  return w;
}

// replace or add a whole world record (used by cloud sync), keeping the open world object in place
export async function putWorldRecord(data) {
  const w = normalizeWorld(data);
  const i = state.worlds.findIndex(x => x.id === w.id);
  if (i >= 0) {
    const target = state.worlds[i];
    for (const k of Object.keys(target)) delete target[k];
    Object.assign(target, w);
    await dbPut(target);
    return target;
  }
  await dbPut(w);
  state.worlds.push(w);
  return w;
}

export async function deleteWorld(id) {
  await dbDel(id);
  state.worlds = state.worlds.filter(w => w.id !== id);
  hooks.afterDelete.forEach(f => f(id));
  if (state.world && state.world.id === id) state.world = null;
}

export function openWorld(id) {
  const i = state.worlds.findIndex(w => w.id === id);
  if (i >= 0) {
    state.world = state.worlds[i] = normalizeWorld(state.worlds[i]);
    applyCategories(state.world);
    localStorage.setItem('loreforge:last', id);
  }
  return state.world;
}

// ---------- Entry helpers ----------
export const W = () => state.world;
export const getEntry = id => W()?.entries.find(e => e.id === id);
export const getMap = id => W()?.maps.find(m => m.id === id);
export const getSession = id => W()?.sessions.find(s => s.id === id);
export const getJournal = id => W()?.journals.find(j => j.id === id);
export const getArc = id => W()?.arcs.find(a => a.id === id);
export const getQuest = id => W()?.quests.find(q => q.id === id);
// maps you made (a traced picture's filled-in layer is part of its picture, not a map of its own)
export const realMaps = (w = W()) => (w?.maps || []).filter(m => !m.layerOf);
export const getDoc = id => W()?.library.find(d => d.id === id);

export function newEntry(type = 'character', name = 'New entry') {
  const e = { id: uid(), type, name, summary: '', body: '', secret: '', tags: [], image: '', fields: [], created: Date.now(), updated: Date.now() };
  e.fields = (TYPES[type]?.fields || []).map(k => ({ k, v: '' }));
  W().entries.push(e);
  save();
  return e;
}

export function deleteEntry(id) {
  const w = W(), before = w.entries.length, removed = w.entries.find(e => e.id === id);
  w.entries = w.entries.filter(e => e.id !== id);
  w.relations = w.relations.filter(r => r.from !== id && r.to !== id);
  // its pins go too (a pin with its own label stays, as a plain marker); places inside it move up a level
  const gone = w.entries.length < before ? removed : null;
  for (const m of w.maps) m.pins = (m.pins || []).filter(p => p.entryId !== id || (p.label && (p.entryId = '', true)));
  if (gone) for (const e of w.entries) if (e.parentId === id) e.parentId = gone.parentId || '';
  for (const b of w.cosmos?.bodies || []) if (b.entryId === id) b.entryId = '';
  for (const s of w.cosmos?.systems || []) if (s.entryId === id) s.entryId = '';
  save();
}

export const MENTION_RE = /@\[([^\]]+)\]\(([a-z0-9]+)\)/g;

export function mentionsIn(text) {
  const ids = new Set();
  if (!text) return ids;
  for (const m of text.matchAll(MENTION_RE)) ids.add(m[2]);
  return ids;
}

// Everything that mentions entry `id`: entries, sessions, journals, events
export function backlinks(id) {
  const w = W();
  const out = [];
  for (const e of w.entries) if (e.id !== id && mentionsIn(e.body + ' ' + e.summary + ' ' + e.secret).has(id)) out.push({ kind: 'entry', item: e });
  for (const s of w.sessions) if (mentionsIn(s.notes + ' ' + s.beats.map(b => b.text).join(' ')).has(id)) out.push({ kind: 'session', item: s });
  for (const j of w.journals) if (mentionsIn(j.body).has(id)) out.push({ kind: 'journal', item: j });
  for (const q of w.quests) if (mentionsIn([q.giver, q.summary, q.desc, ...q.objectives.map(o => o.text)].join(' ')).has(id)) out.push({ kind: 'quest', item: q });
  for (const ev of w.events) if (mentionsIn(ev.desc).has(id) || (ev.entryIds || []).includes(id)) out.push({ kind: 'event', item: ev });
  for (const m of w.maps) for (const sh of m.shots || []) if (mentionsIn((sh.caption || '') + ' ' + sh.name).has(id)) out.push({ kind: 'shot', item: { ...sh, mapId: m.id, mapName: m.name } });
  return out;
}

// ---------- Calendar helpers ----------
export function dateKey(d) {
  if (!d) return 0;
  return (+d.year || 0) * 100000 + (+d.month || 0) * 1000 + (+d.day || 0);
}
// A world can keep several calendars: the main one, plus one for any planet whose days, months and years differ.
// Dates are stored in the main calendar; a planet's calendar knows how long its day is (in hours) and which main-calendar
// day its year 1 began on, so any date can be shown in any calendar.
export const allCalendars = () => [W().calendar, ...(W().calendars || [])];
export const calOf = c => !c ? W().calendar : typeof c === 'string' ? (allCalendars().find(x => x.id === c) || W().calendar) : c;
export const ERA_COLORS = ['#d4a24c', '#5fa8d3', '#c77dff', '#81b29a', '#e07a5f', '#e9c46a', '#6d9dc5', '#b5838d'];
// does an era cover this calendar?
export const eraCovers = (e, cal) => e.scope === 'all' || (e.cals || []).includes(calOf(cal).id);
// the year an era starts in, counted in any calendar (it starts at one moment: year `start` of its own calendar)
export function eraStartIn(e, cal) {
  cal = calOf(cal);
  const own = allCalendars().find(c => c.id === e.startCal) || W().calendar;
  if (own === cal) return +e.start || 0;
  return +convertDate({ year: +e.start || 0, month: 0, day: 1 }, own, cal).year;
}
// every era covering a calendar, oldest first, each with `start` counted in that calendar's years
export function erasFor(cal) {
  cal = calOf(cal);
  return (W().eras || []).filter(e => eraCovers(e, cal)).map(e => ({ ...e, start: eraStartIn(e, cal), era: e })).sort((a, b) => a.start - b.start);
}
// the era a year falls in, in that calendar: the latest one to have started (a later era takes over the year labels)
export function eraFor(year, cal) {
  let era = null;
  for (const e of erasFor(cal)) if (year >= e.start) era = e;
  return era;
}
export function formatDate(d, withWeekday = false, cal) {
  if (!d || d.year === '' || d.year == null) return '';
  cal = calOf(cal);
  const era = eraFor(+d.year, cal);
  const yr = era ? `${+d.year - era.start + 1} ${era.abbr || era.name}` : `Year ${d.year}`;
  const month = cal.months[+d.month]?.name || `(missing month ${+d.month + 1})`;
  let s = `${d.day || ''} ${month}, ${yr}`.trim();
  if (withWeekday && cal.weekdays.length) { const n = cal.weekdays.length; s = `${cal.weekdays[((dayIndex(d, cal) % n) + n) % n]}, ${s}`; }
  return s;
}
// ---------- calendar maths ----------
// A calendar may have leap days: cal.leap = { k, n, month, off } adds k days every n years (spread evenly),
// to month `month`, with `off` shifting which year of the cycle they land in. Months marked { inter: true } are named days
// that sit between the months (festival days); { leapOnly: true } ones only exist in leap years.
// a normal year's length (no leap days)
export function yearLength(cal) {
  return calOf(cal).months.reduce((a, m) => a + (+m.days || 0), 0) || 1;
}
// leap days counted up to year y (dropped days count down), spread evenly through the cycle
const leapF = (L, y) => Math.sign(L.k) * Math.floor((y + (+L.off || 0)) * Math.abs(L.k) / L.n);
export function leapDaysIn(cal, year) {
  const L = calOf(cal).leap; if (!L || !(+L.n > 0) || !+L.k) return 0;
  return leapF(L, +year) - leapF(L, +year - 1);
}
export const isLeapYear = (cal, year) => leapDaysIn(cal, year) !== 0;
export function monthDays(cal, year, i) {
  cal = calOf(cal);
  return Math.max(0, (+cal.months[i]?.days || 0) + (cal.leap && +cal.leap.month === +i ? leapDaysIn(cal, year) : 0));
}
export const yearDays = (cal, year) => yearLength(cal) + leapDaysIn(cal, year);
// days before the start of a year (year 1 starts at day 0)
export function daysBeforeYear(cal, year) {
  cal = calOf(cal); const L = cal.leap;
  return (+year - 1) * yearLength(cal) + (L && +L.n > 0 && +L.k ? leapF(L, +year - 1) - leapF(L, 0) : 0);
}
// days since the start of year 1 (negative before it)
export function dayIndex(d, cal) {
  cal = calOf(cal);
  let n = daysBeforeYear(cal, +d.year);
  for (let i = 0; i < +d.month; i++) n += monthDays(cal, +d.year, i);
  return n + (+d.day || 1) - 1;
}
// a date whose month or day no longer exists (the months were rebuilt): pull it back onto the calendar
export function healDate(d, cal) {
  cal = calOf(cal); if (!d || !cal.months?.length) return d;
  const n = cal.months.length; let m = Math.floor(+d.month); if (!(m >= 0)) m = 0; if (m >= n) m = n - 1;
  const len = Math.max(1, monthDays(cal, +d.year || 1, m) || +cal.months[m].days || 1), day = Math.max(1, Math.min(len, Math.floor(+d.day) || 1));
  return m === +d.month && day === +d.day ? d : { ...d, month: m, day };
}
export function fromDayIndex(n, cal) {
  cal = calOf(cal);
  const L = cal.leap, avg = yearLength(cal) + (L && +L.n > 0 ? (+L.k || 0) / +L.n : 0);
  let year = Math.floor(n / avg) + 1;
  while (daysBeforeYear(cal, year) > n) year--;
  while (daysBeforeYear(cal, year + 1) <= n) year++;
  let r = n - daysBeforeYear(cal, year), month = 0;
  while (month < cal.months.length - 1 && r >= monthDays(cal, year, month)) { r -= monthDays(cal, year, month); month++; }
  return { year, month, day: r + 1 };
}
const hoursOf = cal => +cal.hoursPerDay > 0 ? +cal.hoursPerDay : 24;
// a date in one calendar, as the same moment in another
// ---------- dimensions: each its own universe, with a standard clock and a time flow against the Material Plane ----------
export const TIME_UNITS = [['second', 'seconds'], ['minute', 'minutes'], ['hour', 'hours'], ['day', 'days'], ['week', 'weeks'], ['month', 'months'], ['year', 'years'], ['decade', 'decades'], ['century', 'centuries']];
export const DEFAULT_CLOCK = { sm: 60, mh: 60, hd: 24, dw: 7, dm: 30, my: 12, dy: 365 };
export const clockOf = d => ({ ...DEFAULT_CLOCK, ...(d?.clock || {}) });
// seconds in one of a unit, by a clock
export function unitSec(clock, unit) {
  const c = { ...DEFAULT_CLOCK, ...clock }, m = c.sm, h = m * c.mh, day = h * c.hd, yr = day * c.dy;
  return { second: 1, minute: m, hour: h, day, week: day * c.dw, month: day * c.dm, year: yr, decade: yr * 10, century: yr * 100 }[unit] || 1;
}
// every world has the Material Plane as its first dimension; each plane is a dimension of its own
export function ensureDimensions(w) {
  const cz = w.cosmos; if (!cz) return;
  if (!Array.isArray(cz.dimensions)) cz.dimensions = [];
  let mat = cz.dimensions.find(d => d.material);
  if (!mat) { mat = { id: 'material', material: true, name: 'The Material Plane', color: '#5fa8d3', opacity: 0.5, notes: '', clock: { ...DEFAULT_CLOCK } }; cz.dimensions.unshift(mat); }
  for (const sy of cz.systems || []) {
    if (sy.dimId && cz.dimensions.some(d => d.id === sy.dimId)) continue;
    if (sy.kind === 'plane') { const d = { id: uid(), name: sy.name, color: sy.color || '#c77dff', opacity: 0.5, notes: '', clock: { ...DEFAULT_CLOCK }, flow: { n1: 1, u1: 'day', n2: 1, u2: 'day' } }; cz.dimensions.push(d); sy.dimId = d.id; }
    else sy.dimId = mat.id;
  }
  cz.dimensions.forEach((d, i) => { if (d.order == null) d.order = i; if (d.opacity == null) d.opacity = 0.5; });
}
export const dimsOf = (w = W()) => (w.cosmos?.dimensions || []);
export const materialDim = (w = W()) => dimsOf(w).find(d => d.material) || null;
// Material Plane seconds that pass for every second in this dimension
export function dimRatio(dim, w = W()) {
  if (!dim || dim.material || !dim.flow) return 1;
  const f = dim.flow, mat = clockOf(materialDim(w));
  const here = (+f.n1 || 1) * unitSec(clockOf(dim), f.u1 || 'day'), there = (+f.n2 || 1) * unitSec(mat, f.u2 || 'day');
  return there / here || 1;
}
// which dimension a calendar's world sits in
export function dimOfCalendar(cal, w = W()) {
  cal = calOf(cal); const cz = w.cosmos || {};
  const b = cal?.planetId && (cz.bodies || []).find(x => x.entryId === cal.planetId);
  const sy = b && (cz.systems || []).find(x => x.id === b.systemId);
  return (sy?.dimId && dimsOf(w).find(d => d.id === sy.dimId)) || null;
}
// Material Plane hours per hour of this calendar (its hours are its dimension's standard hours)
export function flowOf(cal, w = W()) {
  const dim = dimOfCalendar(cal, w); if (!dim || dim.material) return 1;
  return dimRatio(dim, w) * unitSec(clockOf(dim), 'hour') / unitSec(clockOf(materialDim(w)), 'hour');
}
export function convertDate(d, from, to) {
  from = calOf(from); to = calOf(to);
  if (!d || from === to) return d;
  // every calendar's hours are turned into Material Plane hours (time runs differently in other dimensions)
  const hours = dayIndex(d, from) * hoursOf(from) * flowOf(from) + (+from.epoch || 0);
  // a hair of slack so 199.99999… days (floating point) still lands on day 200
  return fromDayIndex(Math.floor((hours - (+to.epoch || 0)) / (hoursOf(to) * flowOf(to)) + 1e-9), to);
}
// The day-count spine: every date is really "day N since the start of year 1". When the main calendar's months change,
// relabel stored dates so each thing stays on the same day (unless you choose to keep dates as written).
export function relabelDates(oldCal, newCal) {
  const w = W(); let n = 0;
  const move = d => { if (!d || d.year === '' || d.year == null) return d; n++; return fromDayIndex(dayIndex(d, oldCal), newCal); };
  for (const ev of w.events) if (ev.date) ev.date = move(ev.date);
  for (const s of w.sessions) if (s.date) s.date = move(s.date);
  // days marked every year keep their month; a day past the month's new end moves to its last day
  for (const y of w.yearly || []) if ((y.cal || 'main') === 'main') { if (+y.month >= newCal.months.length) y.month = newCal.months.length - 1; y.day = Math.min(+y.day, +newCal.months[+y.month]?.days || 1); }
  return n; // day notes are kept by day number already, so they never move
}
// change a calendar's months safely: every date in it stays on the same moment (events, sessions, today, yearly days).
// apply() makes the change; returns how many dates were moved
export function changeMonths(cal, apply) {
  const w = W(), isMain = cal === w.calendar || cal.id === 'main';
  const before = JSON.parse(JSON.stringify({ months: cal.months, leap: cal.leap || null, eras: cal.eras || [], weekdays: cal.weekdays, hoursPerDay: cal.hoursPerDay, current: cal.current, id: cal.id }));
  apply();
  if (!calendarShapeChanged(before, cal)) return 0;
  let n = 0;
  if (isMain) {
    const names = (w.yearly || []).map(y => (y.cal || 'main') === 'main' ? before.months[+y.month]?.name : null);
    n = relabelDates(before, cal);
    if (before.current) cal.current = fromDayIndex(dayIndex(before.current, before), cal);
    // yearly days follow their month by name where it still exists
    (w.yearly || []).forEach((y, i) => { if (!names[i]) return; const j = cal.months.findIndex(m => m.name === names[i]); if (j >= 0) y.month = j; y.month = Math.min(+y.month, cal.months.length - 1); y.day = Math.max(1, Math.min(+y.day, +cal.months[y.month]?.days || 1)); });
  }
  return n;
}
// dates that point at a month or day the calendar no longer has
export function brokenDates(w = W()) {
  const cal = w.calendar, out = [];
  const bad = d => d && d.year !== '' && d.year != null && (!(+d.month >= 0 && +d.month < cal.months.length) || !(+d.day >= 1 && +d.day <= Math.max(1, monthDays(cal, +d.year, +d.month) || +cal.months[+d.month]?.days || 0)));
  if (bad(cal.current)) out.push({ kind: 'today', label: 'Today in-world', get: () => cal.current, set: d => { cal.current = d; } });
  for (const ev of w.events || []) if (bad(ev.date)) out.push({ kind: 'event', id: ev.id, label: ev.title || 'Untitled event', get: () => ev.date, set: d => { ev.date = d; } });
  for (const s of w.sessions || []) if (bad(s.date)) out.push({ kind: 'session', id: s.id, label: s.title || s.name || 'Session', get: () => s.date, set: d => { s.date = d; } });
  for (const y of w.yearly || []) if ((y.cal || 'main') === 'main' && bad({ year: 1, month: y.month, day: y.day })) out.push({ kind: 'yearly', id: y.id, label: y.name || y.title || 'Yearly day', yearly: true, get: () => ({ year: 1, month: y.month, day: y.day }), set: d => { y.month = d.month; y.day = d.day; } });
  return out;
}
// where a broken date most likely belongs: counting on through the months as they are now (so day 13 of a missing
// 14th month becomes a day early the next year), or the nearest real day if that fails
export function suggestDate(d, cal = W().calendar) {
  if (+d.month >= cal.months.length) {
    const yl = cal.months.reduce((a, m, i) => a + (monthDays(cal, +d.year, i) || +m.days || 0), 0), over = (+d.month - cal.months.length) * Math.max(1, Math.round(yl / cal.months.length)) + (+d.day || 1);
    return fromDayIndex(daysBeforeYear(cal, +d.year) + yl + over - 1, cal);
  }
  return healDate(d, cal);
}
const sameShape = (a, b) => a.months.length === b.months.length && a.months.every((m, i) => +m.days === +b.months[i].days);
export const calendarShapeChanged = (oldCal, newCal) => !sameShape(oldCal, newCal);
// the hours offset that makes year 1, day 1 of a calendar fall on a given main-calendar date
export const epochFor = mainDate => dayIndex(mainDate, W().calendar) * hoursOf(W().calendar) * flowOf(W().calendar);

// ---------- Import / export ----------
export function exportWorld() {
  return JSON.stringify({ app: 'loreforge', version: 1, world: W() }, null, 1);
}
const blobToDataURL = b => new Promise((res, rej) => { const r = new FileReader(); r.onload = () => res(r.result); r.onerror = rej; r.readAsDataURL(b); });
// full backup including Library files (PDFs, images) as embedded data
export async function exportBackup() {
  const w = W();
  const libraryFiles = {}, imageFiles = {};
  for (const d of w.library || []) { const b = await assetGet('lib:' + d.id); if (b) libraryFiles[d.id] = await blobToDataURL(b); }
  for (const ref of [...w.entries.map(e => e.image), ...w.maps.map(m => m.image), ...w.journals.flatMap(j => (j.media || []).map(m => m.ref))]) {
    if (typeof ref !== 'string' || !ref.startsWith('asset:') || imageFiles[ref.slice(6)]) continue;
    const b = await assetGet('img:' + ref.slice(6)); if (b) imageFiles[ref.slice(6)] = await blobToDataURL(b);
  }
  w.lastExport = Date.now();
  save({ keepTime: true });
  return JSON.stringify({ app: 'loreforge', version: 3, world: w, libraryFiles, imageFiles });
}
// put a backup file's pictures and Library files into this browser
export async function importFiles(data) {
  for (const [id, url] of Object.entries(data.libraryFiles || {})) {
    try { await assetPut('lib:' + id, await (await fetch(url)).blob()); } catch (e) { console.error('Library file import failed', e); }
  }
  for (const [id, url] of Object.entries(data.imageFiles || {})) {
    try { await assetPut('img:' + id, await (await fetch(url)).blob()); } catch (e) { console.error('Picture import failed', e); }
  }
}
export async function importWorld(json) {
  const data = JSON.parse(json);
  const world = data.world || data;
  if (!world || !Array.isArray(world.entries)) throw new Error('This file does not look like a Loreforge world.');
  for (const [id, url] of Object.entries(data.libraryFiles || {})) {
    try { await assetPut('lib:' + id, await (await fetch(url)).blob()); } catch (e) { console.error('Library file import failed', e); }
  }
  for (const [id, url] of Object.entries(data.imageFiles || {})) {
    try { await assetPut('img:' + id, await (await fetch(url)).blob()); } catch (e) { console.error('Picture import failed', e); }
  }
  return createWorld(world.name + (state.worlds.some(w => w.name === world.name) ? ' (imported)' : ''), world);
}
