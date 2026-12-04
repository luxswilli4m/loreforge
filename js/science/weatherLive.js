// Live weather: one weather field for the whole planet, so every place has its own weather and fronts travel.
//
// For each 5° band of latitude there's a slowly wandering random signal (persistence follows the season's spell
// length). A place reads its band's signal shifted in time by its longitude — weather systems drift east in the
// westerlies and west in the trade winds and polar easterlies — plus a fixed local wobble so neighbours differ.
// A day is wet when the signal drops below the place's rain odds (the season's odds × the place's rain factor from
// the map's rain shadows), so wet days come at the right rate and in spells. The same field paints the globe and
// fills the forecast calendar for whichever place you pick, so they always agree.
import * as C from './climate.js';
import { climateOf, curves, seasonsOf, seasonShift, yearInfo, paramsFor, modeFor } from './climateData.js';
import { forBody, allFor, kindOf, where, reach, forcing, pathPoint, elapsed } from './phenomena.js';
import { climateAt } from './consequences.js';

// the weather events happening on a world at a moment, with where each is
export function eventsAt(b, year, t, N) {
  const out = [], R = +b.sci?.v?.radiusKm || 6371;
  for (const p of allFor(b, year)) { const at = where(p, year, t, N); if (at) out.push({ p, k: kindOf(p), at, R }); }
  return out;
}

const BANDS = 36, PAD = 45; // bands of 5°, days of run-up either side of the year
const fields = new Map();
const mulberry = a => () => { a |= 0; a = a + 0x6D2B79F5 | 0; let t = Math.imul(a ^ a >>> 15, 1 | a); t = t + Math.imul(t ^ t >>> 7, 61 | t) ^ t; return ((t ^ t >>> 14) >>> 0) / 4294967296; };
const gauss = r => { const u = Math.max(1e-9, r()), v = r(); return Math.sqrt(-2 * Math.log(u)) * Math.cos(2 * Math.PI * v); };
// the inverse of the normal curve (Acklam), for turning rain odds into a threshold on the signal
function qnorm(p) {
  p = Math.min(0.999, Math.max(0.001, p));
  const a = [-39.6968302866538, 220.946098424521, -275.928510446969, 138.357751867269, -30.6647980661472, 2.50662827745924], b = [-54.4760987982241, 161.585836858041, -155.698979859887, 66.8013118877197, -13.2806815528857], c = [-0.00778489400243029, -0.322396458041136, -2.40075827716184, -2.54973253934373, 4.37466414146497, 2.93816398269878], d = [0.00778469570904146, 0.32246712907004, 2.445134137143, 3.75440866190742];
  const lo = 0.02425, hi = 1 - lo;
  if (p < lo) { const q = Math.sqrt(-2 * Math.log(p)); return (((((c[0] * q + c[1]) * q + c[2]) * q + c[3]) * q + c[4]) * q + c[5]) / ((((d[0] * q + d[1]) * q + d[2]) * q + d[3]) * q + 1); }
  if (p > hi) { const q = Math.sqrt(-2 * Math.log(1 - p)); return -(((((c[0] * q + c[1]) * q + c[2]) * q + c[3]) * q + c[4]) * q + c[5]) / ((((d[0] * q + d[1]) * q + d[2]) * q + d[3]) * q + 1); }
  const q = p - 0.5, r = q * q; return (((((a[0] * r + a[1]) * r + a[2]) * r + a[3]) * r + a[4]) * r + a[5]) * q / (((((b[0] * r + b[1]) * r + b[2]) * r + b[3]) * r + b[4]) * r + 1);
}
// how weather drifts at a latitude: direction (+1 east) and days to go once round the planet
export const drift = lat => { const a = Math.abs(lat); return a < 30 ? { dir: -1, lap: 28 } : a < 62 ? { dir: 1, lap: 11 } : { dir: -1, lap: 30 }; };
const bandLat = i => -87.5 + i * 5;

// everything that doesn't depend on longitude, for one planet and year
export function fieldOf(b, year) {
  const c = climateOf(b), yi = yearInfo(b), N = yi.len(year);
  const key = JSON.stringify([b.id, year, N, c.weather?.seed, paramsFor(b), c.handles, c.seasons, c.freeBase, c.freeSwing, modeFor(b)]);
  const hit = fields.get(b.id); if (hit?.key === key) return hit;
  const seasons = seasonsOf(b), L = N + 2 * PAD, z = [], an = [], p = [], hi = [], lo = [], ss = [];
  for (let i = 0; i < BANDS; i++) {
    const lat = bandLat(i), cu = curves(b, lat), sh = seasonShift(b, lat), r = mulberry(C.hashSeed(`${b.id}:${year}:${c.weather?.seed}:band${i}`));
    const zi = new Float32Array(L), ai = new Float32Array(L), pi = new Float32Array(N), hiI = new Float32Array(N), loI = new Float32Array(N), si = new Array(N);
    for (let d = 0; d < N; d++) {
      const t = (d + 0.5) / N, k = Math.min(359, Math.floor(t * 360)), s = C.seasonAt(seasons, ((t - sh) % 1 + 1) % 1) || {};
      pi[d] = (s.rain ?? 30) / 100; hiI[d] = cu.hi[k]; loI[d] = cu.lo[k]; si[d] = s;
    }
    let zz = gauss(r), aa = 0;
    for (let t = 0; t < L; t++) {
      const s = si[Math.min(N - 1, Math.max(0, t - PAD))], rho = Math.exp(-1 / Math.max(1, s.spell ?? 2));
      zz = rho * zz + Math.sqrt(1 - rho * rho) * gauss(r); zi[t] = zz;
      aa = 0.75 * aa + 0.66 * (r() * 2 - 1) * (s.vary ?? 3); ai[t] = aa;
    }
    z.push(zi); an.push(ai); p.push(pi); hi.push(hiI); lo.push(loI); ss.push(si);
  }
  const f = { key, N, z, an, p, hi, lo, ss, foggy: (c.ocean ?? 0.7) > 0.45 };
  fields.set(b.id, f);
  return f;
}
const lerp = (a, b, t) => a + (b - a) * t;
const sampleAt = (arr, t) => { const i = Math.max(0, Math.min(arr.length - 2, Math.floor(t))), f = Math.min(1, Math.max(0, t - i)); return lerp(arr[i], arr[i + 1], f); };
// a fixed wobble across the map so neighbouring places don't share every shower
const wobble = (lat, lon) => { const s = Math.sin(lat * 0.21 + lon * 0.13) * 0.5 + Math.sin(lat * 0.47 - lon * 0.31 + 1.7) * 0.35 + Math.sin(lon * 0.73 + lat * 0.11 + 4.1) * 0.2; return s * 0.55; };

// the weather at a place and moment. t = day of the year (0…N, fractional for hours)
// opt: { dT (cooler with height), rainK (wetter or drier than its latitude) }
export function weatherAt(f, lat, lon, t, opt = {}) {
  const fb = Math.min(BANDS - 1.0001, Math.max(0, (lat + 87.5) / 5)), i0 = Math.floor(fb), w1 = fb - i0, i1 = Math.min(BANDS - 1, i0 + 1);
  const dr = drift(lat), shift = -dr.dir * ((lon + 180) / 360) * dr.lap; // further downwind = later
  const tt = t + PAD + shift;
  const z = lerp(sampleAt(f.z[i0], tt), sampleAt(f.z[i1], tt), w1) + wobble(lat, lon);
  const di = Math.min(f.N - 1, Math.max(0, Math.floor(t)));
  const cc = opt.cons ? opt.cons(lat, lon) : null;
  const p = Math.min(0.95, lerp(f.p[i0][di], f.p[i1][di], w1) * (opt.rainK ?? 1) * (cc?.rain ?? 1));
  const q = qnorm(p) * 1.07; // the wobble widens the spread a little; this keeps the rate right
  const anom = lerp(sampleAt(f.an[i0], tt), sampleAt(f.an[i1], tt), w1);
  const dT = (opt.dT || 0) - (cc?.dT || 0); let hi = lerp(f.hi[i0][di], f.hi[i1][di], w1) + anom - dT, lo = lerp(f.lo[i0][di], f.lo[i1][di], w1) + anom - dT, zz = z, tint = null, tintK = 0, ev = null;
  // weather events in reach push the weather their way
  for (const e of opt.events || []) {
    const s = reach(e.p, e.at, lat, lon, e.R); if (s <= 0) continue;
    const fo = forcing(e.p, e.k, s); ev = ev || e;
    if (fo.storm) zz = Math.min(zz, q - 1.4 * fo.storm);
    if (fo.wet) zz = Math.min(zz, q - 0.4 * fo.wet);
    if (fo.dry) zz = Math.max(zz, q + 1.3 * fo.dry);
    if (fo.dT) { hi += fo.dT; lo += fo.dT; }
    if (fo.tempSet != null && !isNaN(fo.tempSet)) { const k2 = Math.min(1, s); hi = lerp(hi, fo.tempSet + 4, k2); lo = lerp(lo, fo.tempSet - 4, k2); }
    if (fo.chaos) { const h = Math.sin(Math.floor(t) * 12.9898 + lat * 78.233 + lon * 3.17) * 43758.5453, n = (h - Math.floor(h)) * 2 - 1; hi += n * 25 * fo.chaos; lo += n * 25 * fo.chaos; zz += n * 2 * fo.chaos; }
    if (fo.tint && fo.tintK > tintK) { tint = fo.tint; tintK = fo.tintK; }
  }
  return { wet: zz < q, inten: q - zz, cloud: Math.max(0, Math.min(1, (q + 1.1 - zz) / 1.6)), hi, lo, season: f.ss[i0][di], tint, tintK, ev };
}
// a whole year at one place, in the same shape the forecast always had: [{ type, hi, lo, wet, season }]
export function yearAt(b, year, lat, lon, opt = {}) {
  const f = fieldOf(b, year), r = mulberry(C.hashSeed(`${b.id}:${year}:${Math.round(lat * 2)}:${Math.round(lon * 2)}`));
  return Array.from({ length: f.N }, (_, d) => {
    const w = weatherAt(f, lat, lon, d + 0.5, { ...opt, events: eventsAt(b, year, d + 0.5, f.N), cons: consFn(b, year, d + 0.5, f.N) }), wet = w.wet;
    const hi = w.hi - (wet ? 1.5 : 0), lo = w.lo + (wet ? 1 : 0);
    let type;
    if (wet) type = hi < 1 ? 'snow' : lo < 0.5 && hi < 4 ? 'sleet' : hi > 22 && w.inten > 0.9 ? 'storm' : 'rain';
    else { const x = r(); type = x < 0.08 && f.foggy && /spring|autumn|fall|mist|thaw/i.test(w.season?.name || '') ? 'fog' : x < 0.12 ? 'wind' : w.cloud > 0.42 ? (w.cloud > 0.6 ? 'overcast' : 'cloudy') : 'clear'; }
    if (w.ev) { const ic = w.ev.k.icon; if (w.ev.k.weather?.storm && wet) type = hi < 1 ? 'snow' : 'storm'; return { type, hi: Math.round(hi * 10) / 10, lo: Math.round(Math.min(lo, hi - 0.5) * 10) / 10, wet, season: w.season, event: { id: w.ev.p.id, icon: ic, name: w.ev.p.name || w.ev.k.name } }; }
    return { type, hi: Math.round(hi * 10) / 10, lo: Math.round(Math.min(lo, hi - 0.5) * 10) / 10, wet, season: w.season };
  });
}

// what lasting consequences do to the climate at a moment (null when nothing has any)
export function consFn(b, year, t, N) {
  const evs = forBody(b).filter(p => p.cons?.on && (p.cons.effects || []).some(e => e.dT || (e.rain ?? 1) !== 1));
  if (!evs.length) return null;
  return (lat, lon) => climateAt(b, evs, year, t, lat, lon, { yearLen: N, pathPoint, elapsed });
}
