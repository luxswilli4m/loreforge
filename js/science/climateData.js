// A planet's climate settings, its temperature curve, seasons and weather, ready for the page, the day window and the GM Screen.
// Stored in body.sci.climate.
import * as E from './engine.js';
import * as C from './climate.js';
import { W, save, yearLength, yearDays, dayIndex, daysBeforeYear, convertDate } from '../store.js';
import { ensureSci, worldFacts, centreOf, calendarFor, WORLDISH, isMoonBody } from './panel.js';

export const SEASON_COLOURS = ['#6d9dc5', '#81b29a', '#e9c46a', '#e07a5f', '#c77dff', '#5fa8d3', '#f4a261', '#2a9d8f'];
const defaultNames = cal => (cal?.seasons || []).filter(Boolean).length ? cal.seasons.filter(Boolean) : ['Winter', 'Spring', 'Summer', 'Autumn'];

export const worldsWithClimate = () => (W().cosmos?.bodies || []).filter(b => WORLDISH.includes(b.kind) && !isMoonBody(b));
export const bodyForCalendar = cal => cal?.planetId ? (W().cosmos?.bodies || []).find(b => b.entryId === cal.planetId && WORLDISH.includes(b.kind)) : null;

export function climateOf(b) {
  ensureSci(b);
  if (!b.sci.climate) b.sci.climate = { ocean: 0.7, greenhouseK: 33, albedo: 0.3, midsummer: 0.47, closest: 0.01, effects: {}, lat: 45, handles: [], seasons: null, weather: { auto: true, seed: 1, locked: {} }, freeBase: 15, freeSwing: 20 };
  const c = b.sci.climate;
  c.effects = c.effects || {}; c.handles = c.handles || []; c.weather = c.weather || { auto: true, seed: 1, locked: {} }; c.weather.locked = c.weather.locked || {};
  return c;
}
export const modeFor = b => E.modeOf(b, W());

// the inputs the model needs, from the Science panel and the climate settings
export function paramsFor(b) {
  const F = worldFacts(b), v = b.sci.v, c = climateOf(b), cen = F.centre || centreOf(b);
  return { lum: cen.lum || 1, aAU: +v.aAU || 1, ecc: +v.ecc || 0, tiltDeg: +v.tiltDeg || 0, yearEarthDays: +v.yearEarthDays || E.YEAR_DAYS, dayHours: +v.dayHours || 24, locked: !!v.locked,
    second: F.second || 0, ocean: c.ocean, greenhouseK: c.greenhouseK, albedo: c.albedo, midsummer: c.midsummer, closest: c.closest, effects: c.effects };
}
const runCache = new Map();
export function run(b) {
  const p = paramsFor(b), key = JSON.stringify(p);
  if (!runCache.has(key)) { if (runCache.size > 30) runCache.clear(); runCache.set(key, C.runClimate(p)); }
  return { run: runCache.get(key), p };
}

// the year's daily high, low and mean at the chosen latitude (360 samples across the year)
export function curves(b, lat) {
  const c = climateOf(b), mode = modeFor(b), L = lat ?? c.lat ?? 45;
  let mean, swing;
  if (mode === 'free') {
    const ms = c.midsummer ?? 0.47, north = L >= 0 ? 1 : -1;
    mean = Array.from({ length: 360 }, (_, i) => c.freeBase + north * (c.freeSwing / 2) * Math.cos(2 * Math.PI * (i / 360 - ms - 0.04)));
    swing = 10;
  } else {
    const { run: r, p } = run(b);
    mean = C.curveAt(r, L); swing = C.dayNightSwing(p);
  }
  const hs = mode === 'science' ? [] : c.handles, shift = mode === 'science' ? 0 : (+c.shiftC || 0);
  const hi = mean.map((m, i) => m + swing / 2 + shift + C.offsetAt(hs, i / 360, 'dHi'));
  const lo = mean.map((m, i) => m - swing / 2 + shift + C.offsetAt(hs, i / 360, 'dLo'));
  return { mean: hi.map((h, i) => (h + lo[i]) / 2), hi, lo, swing, lat: L };
}

export function seasonsOf(b) {
  const c = climateOf(b);
  if (c.seasons?.length) return c.seasons;
  const names = defaultNames(calendarFor(b)), cur = curves(b, 45);
  return C.suggestSeasons(cur.mean, names).map((s, i) => ({ id: 's' + i, ...s, color: SEASON_COLOURS[i % SEASON_COLOURS.length], notes: '', rain: 35, spell: 2, vary: 3 }));
}
// Seasons are set for the northern hemisphere. South of the equator they arrive later in the year (half a year,
// for tilt seasons): the shift is how much later the coldest day comes there than at the same latitude in the north.
const shiftCache = new Map();
export function seasonShift(b, lat) {
  if (!(lat < -1)) return 0;
  const key = JSON.stringify([b.id, Math.round(lat), paramsFor(b), climateOf(b).handles, climateOf(b).freeBase, modeFor(b)]);
  if (!shiftCache.has(key)) {
    if (shiftCache.size > 60) shiftCache.clear();
    const n = curves(b, -lat).mean, so = curves(b, lat).mean;
    const cn = n.indexOf(Math.min(...n)), cs = so.indexOf(Math.min(...so));
    shiftCache.set(key, (((cs - cn) / 360) % 1 + 1) % 1);
  }
  return shiftCache.get(key);
}
// the season at a point in the year (0–1), for a latitude
export const seasonAtT = (b, t, lat = climateOf(b).lat ?? 45) => C.seasonAt(seasonsOf(b), ((t - seasonShift(b, lat)) % 1 + 1) % 1);

// the planet's year in its own calendar (or its orbit, if it has no calendar)
export function yearInfo(b) {
  const cal = calendarFor(b);
  return { cal, len: y => cal ? yearDays(cal, y) : Math.max(1, Math.round(+b.sci?.v?.yearLocalDays || 360)) };
}

// a whole year's weather: the same every time you look, unless rerolled; locked days always stay as they were
const wxCache = new Map();
// opt: { lat, dT } — a particular place: its latitude, and how much colder its height makes it (°C)
export function weatherYear(b, year, opt = {}) {
  const c = climateOf(b), yi = yearInfo(b), N = yi.len(year), lat = opt.lat ?? c.lat ?? 45, dT = opt.dT || 0;
  const key = JSON.stringify([b.id, year, N, c.weather.seed, paramsFor(b), c.handles, c.seasons, lat, dT, c.freeBase, c.freeSwing, modeFor(b)]);
  if (!wxCache.has(key)) {
    if (wxCache.size > 40) wxCache.clear();
    const cur = curves(b, lat), seasons = seasonsOf(b), foggy = (c.ocean ?? 0.7) > 0.45, sh = seasonShift(b, lat);
    const days = Array.from({ length: N }, (_, i) => {
      const t = (i + 0.5) / N, k = Math.min(359, Math.floor(t * 360)), s = C.seasonAt(seasons, ((t - sh) % 1 + 1) % 1);
      return { hi: cur.hi[k] - dT, lo: cur.lo[k] - dT, season: s, foggy: foggy && /spring|autumn|fall|mist|thaw/i.test(s?.name || '') };
    });
    wxCache.set(key, C.forecast(days, C.hashSeed(`${b.id}:${year}:${c.weather.seed}`)).map((d, i) => ({ ...d, season: days[i].season })));
  }
  const out = wxCache.get(key);
  if (opt.lat != null) return out; // a particular place: locked days belong to the main forecast
  return out.map((d, i) => { const L = c.weather.locked[`${year}:${i}`]; return L ? { ...d, ...L, locked: true } : d; });
}

// the weather on a date in any calendar, for the planet that calendar belongs to (or null)
export function weatherOn(cal, d) {
  const b = bodyForCalendar(cal); if (!b?.sci?.climate || b.sci.v?.locked) return null;
  const c = b.sci.climate; if (!c.weather?.auto) return null;
  const own = calendarFor(b) || cal, od = own === cal ? d : convertDate(d, cal, own);
  const i = dayIndex(od, own) - daysBeforeYear(own, +od.year);
  const yr = weatherYear(b, +od.year), day = yr[i]; if (!day) return null;
  return { body: b, ...day, icon: C.WEATHER[day.type]?.[0], label: C.WEATHER[day.type]?.[1], season: day.season };
}

export function lockDay(b, year, i, value) {
  const c = climateOf(b);
  if (value === null) delete c.weather.locked[`${year}:${i}`];
  else c.weather.locked[`${year}:${i}`] = { type: value.type, hi: value.hi, lo: value.lo };
  save();
}

// the planet's whole-world map, if it has one (for the globe)
export function worldMapOf(b) {
  const maps = (b.mapIds || []).map(id => (W().maps || []).find(m => m.id === id)).filter(m => m && !m.layerOf);
  return maps.find(m => m.gen?.kind === 'world') || maps.find(m => m.w && m.h && m.w / m.h > 1.7 && m.w / m.h < 2.3) || null;
}

// the planet-wide average temperature (°C) for a set of model inputs
export const averageOf = p => { const r = C.runClimate(p); return r.global.reduce((a, x) => a + x, 0) / r.global.length; };
// search a setting until the planet averages `target` °C. key: 'aAU' (warmer closer) or 'greenhouseK' (warmer higher)
export function solveFor(b, key, target) {
  const p0 = paramsFor(b), warmerUp = key !== 'aAU';
  let lo = key === 'aAU' ? p0.aAU * 0.15 : 0, hi = key === 'aAU' ? p0.aAU * 6 : 400;
  const at = x => averageOf({ ...p0, [key]: x });
  const tLo = at(lo), tHi = at(hi);
  const minT = Math.min(tLo, tHi), maxT = Math.max(tLo, tHi);
  if (target < minT - 0.5 || target > maxT + 0.5) return { ok: false, minT, maxT };
  for (let i = 0; i < 28; i++) {
    const mid = key === 'aAU' ? Math.sqrt(lo * hi) : (lo + hi) / 2, t = at(mid);
    if ((t < target) === warmerUp) lo = mid; else hi = mid;
  }
  const x = key === 'aAU' ? Math.sqrt(lo * hi) : (lo + hi) / 2;
  return { ok: true, value: x, avg: at(x) };
}
