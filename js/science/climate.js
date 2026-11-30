// Climate: a small seasonal energy-balance model, the kind climate scientists use for teaching.
// The planet is split into latitude bands; each day, every band gains sunlight (from tilt and distance), loses heat
// to space (more when warmer), and trades heat with the rest of the planet. Oceans slow the swings down.
// Tuned so an Earth-like world gives Earth-like temperatures. Pure maths, no DOM.
import { SUN, YEAR_DAYS } from './engine.js';

const DEG = Math.PI / 180;
const S_EARTH = 1361; // W/m² of sunlight at Earth
// outgoing heat = A + B·T (°C): Earth's values; more greenhouse lowers A
const B = 2.09, A_EARTH = 203.3, D = 3.8;
const BANDS = Array.from({ length: 18 }, (_, i) => -85 + i * 10);
const STEPS = 360;

// how far round the orbit the planet is at a point in the year (0–1 from the calendar's first day)
export function orbitAt(t, e, periT) {
  const M = 2 * Math.PI * (t - periT);
  let E = M; for (let i = 0; i < 6; i++) E = E - (E - e * Math.sin(E) - M) / (1 - e * Math.cos(E));
  const nu = 2 * Math.atan2(Math.sqrt(1 + e) * Math.sin(E / 2), Math.sqrt(1 - e) * Math.cos(E / 2));
  return { nu, r: 1 - e * Math.cos(E) }; // r in units of the orbit's size
}
// average sunlight over a whole day at a latitude, for a sun at declination dec (W/m²)
function dailySun(S, lat, dec) {
  const p = lat * DEG, x = -Math.tan(p) * Math.tan(dec);
  const h0 = x >= 1 ? 0 : x <= -1 ? Math.PI : Math.acos(x); // polar night / midnight sun
  return S / Math.PI * (h0 * Math.sin(p) * Math.sin(dec) + Math.cos(p) * Math.cos(dec) * Math.sin(h0));
}

// p: { lum (× Sun), aAU, ecc, tiltDeg, ocean 0–1, greenhouseK (33 = Earth), albedo, midsummer (0–1 of the year:
//   northern midsummer), closest (0–1: closest to the sun), second: extra steady light as a fraction of the main sun,
//   effects: { tilt, orbit, second, ocean, air } (false switches one off), locked }
// returns { lats, days: STEPS, T[band][day] (°C daily mean), global[day] }
export function runClimate(p) {
  const fx = p.effects || {};
  const tilt = fx.tilt === false ? 0 : (+p.tiltDeg || 0) * DEG;
  const e = fx.orbit === false ? 0 : Math.min(0.9, Math.max(0, +p.ecc || 0));
  const ocean = fx.ocean === false ? 0 : Math.min(1, Math.max(0, p.ocean ?? 0.7));
  const gh = fx.air === false ? 0 : (p.greenhouseK ?? 33);
  const alb = Math.min(0.95, Math.max(0, p.albedo ?? 0.3));
  const S0 = S_EARTH * (p.lum ?? 1) / Math.max(0.01, p.aAU || 1) ** 2;
  const S2 = fx.second === false ? 0 : S0 * (p.second || 0);
  const A = A_EARTH - (gh - 33) * B;
  // heat capacity: a deep ocean world swings slowly, bare rock quickly (J/m²/K); scaled to this planet's year
  const yearS = (p.yearEarthDays || YEAR_DAYS) * 86400;
  const C = (0.3 + 4.5 * ocean ** 1.5) * 1e7;
  const dt = yearS / STEPS;
  const w = BANDS.map(l => Math.cos(l * DEG)), wsum = w.reduce((a, b) => a + b, 0);
  const T = BANDS.map(() => new Array(STEPS).fill(0));
  let cur = BANDS.map(l => 25 - 40 * Math.sin(Math.abs(l) * DEG) ** 2);
  // the sun's longitude so that northern midsummer falls on p.midsummer
  const ms = p.midsummer ?? 0.47, peri = p.closest ?? 0.0;
  const nuMid = orbitAt(ms, e, peri).nu;
  const sunAt = t => { const o = orbitAt(t, e, peri), lon = Math.PI / 2 + (o.nu - nuMid); return { dec: Math.asin(Math.sin(tilt) * Math.sin(lon)), f: 1 / (o.r * o.r) }; };
  const steps = Math.max(1, Math.ceil(dt / 86400 / 2)); // sub-steps keep thin-crust worlds stable
  // bands frozen all year keep ice and snow through summer, which holds them near melting point
  let icy = BANDS.map(() => false);
  for (let yr = 0; yr < 6; yr++) {
    const sums = BANDS.map(() => 0);
    for (let d = 0; d < STEPS; d++) {
      const s = sunAt(d / STEPS);
      for (let k = 0; k < steps; k++) {
        const gm = cur.reduce((a, x, i) => a + x * w[i], 0) / wsum;
        cur = cur.map((x, i) => {
          const lat = BANDS[i];
          const q = p.locked ? 0 : (dailySun(S0 * s.f, lat, s.dec) + dailySun(S2, lat, s.dec));
          // snow and ice reflect more sunlight; floating sea ice also caps how warm a polar summer gets
          const ice = Math.max(0, Math.min(1, (1 - x) / 14)) * (Math.abs(lat) > 55 ? 1 : 0.5);
          const absorbed = q * (1 - alb - (0.55 - alb) * Math.max(0, ice) * 0.7);
          const dT = (absorbed - (A + B * x) + D * (gm - x)) / C * (dt / steps);
          const y = x + dT;
          return Math.max(-120, Math.min(icy[i] && ocean > 0.1 ? 4 : 150, y));
        });
      }
      cur.forEach((x, i) => { sums[i] += x; });
      if (yr === 5) cur.forEach((x, i) => { T[i][d] = x; });
    }
    icy = sums.map(x => x / STEPS < -2);
  }
  return { lats: BANDS, days: STEPS, T, global: Array.from({ length: STEPS }, (_, d) => T.reduce((a, row, i) => a + row[d] * w[i], 0) / wsum) };
}

// the daily mean at any latitude (interpolating bands), sampled over the year
export function curveAt(run, lat) {
  const L = run.lats, i = Math.max(0, Math.min(L.length - 2, Math.floor((lat - L[0]) / 10))), f = Math.max(0, Math.min(1, (lat - L[i]) / 10));
  return run.T[i].map((x, d) => x * (1 - f) + run.T[i + 1][d] * f);
}
// how far a day's high and low sit from the daily mean: dry, thin-aired, slow-spinning worlds swing more
export function dayNightSwing(p) {
  const ocean = p.effects?.ocean === false ? 0 : (p.ocean ?? 0.7), air = p.effects?.air === false ? 0 : (p.greenhouseK ?? 33);
  const day = Math.min(4, Math.max(0.25, (p.dayHours || 24) / 24));
  return Math.min(60, 12 * (1.25 - 0.8 * ocean) * Math.sqrt(day) * (air < 10 ? 2.2 : 1));
}

// ---------- your own changes to the curve ----------
// handles: [{ t (0–1), dHi (°C added to the high), dLo }]; smooth periodic interpolation between them
export function offsetAt(handles, t, key) {
  if (!handles?.length) return 0;
  const hs = [...handles].sort((a, b) => a.t - b.t);
  if (hs.length === 1) return +hs[0][key] || 0;
  // periodic smooth blend (cosine-weighted between neighbours)
  let i = hs.findIndex(h => h.t > t); if (i < 0) i = 0;
  const b = hs[i], a = hs[(i - 1 + hs.length) % hs.length];
  let span = b.t - a.t; if (span <= 0) span += 1;
  let x = t - a.t; if (x < 0) x += 1;
  const u = (1 - Math.cos(Math.PI * x / span)) / 2;
  return (+a[key] || 0) * (1 - u) + (+b[key] || 0) * u;
}

// ---------- seasons ----------
// evenly spaced seasons, lined up so the coldest falls in the middle of the first one
export function suggestSeasons(mean, names) {
  const n = names.length, cold = mean.indexOf(Math.min(...mean)) / mean.length;
  const start = ((cold - 0.5 / n) % 1 + 1) % 1;
  return names.map((name, i) => ({ name, start: +(((start + i / n) % 1).toFixed(4)) }));
}
export const seasonAt = (seasons, t) => {
  if (!seasons?.length) return null;
  const s = [...seasons].sort((a, b) => a.start - b.start);
  return s.filter(x => x.start <= t).pop() || s[s.length - 1];
};

// ---------- weather ----------
// a seeded random generator, so a year's weather is the same every time you look
function mulberry(seed) { let a = seed >>> 0; return () => { a |= 0; a = a + 0x6D2B79F5 | 0; let t = Math.imul(a ^ a >>> 15, 1 | a); t = t + Math.imul(t ^ t >>> 7, 61 | t) ^ t; return ((t ^ t >>> 14) >>> 0) / 4294967296; }; }
export const hashSeed = s => { let h = 2166136261; for (const c of String(s)) { h ^= c.charCodeAt(0); h = Math.imul(h, 16777619); } return h >>> 0; };
// rain comes in runs: from the chance of a wet day and the average length of a wet spell, work out
// the chance of rain after a dry day and after a wet one
export function rainChain(chance, spell) {
  const p = Math.min(0.99, Math.max(0.01, chance)), ww = Math.min(0.97, Math.max(0, 1 - 1 / Math.max(1, spell)));
  const dw = Math.min(1, p * (1 - ww) / (1 - p));
  return { ww, dw };
}
export const WEATHER = {
  clear: ['☀️', 'Clear'], cloudy: ['⛅', 'Cloudy'], overcast: ['☁️', 'Overcast'], fog: ['🌫️', 'Fog'], rain: ['🌧️', 'Rain'],
  storm: ['⛈️', 'Storm'], snow: ['❄️', 'Snow'], sleet: ['🌨️', 'Sleet'], wind: ['💨', 'Windy'],
};
// days: [{ hi, lo, season: {rain, spell, vary} }] for each day of the year → [{ type, hi, lo, wet }]
export function forecast(days, seed) {
  const rnd = mulberry(seed);
  let wet = false, anom = 0;
  return days.map(d => {
    const s = d.season || {}, ch = rainChain((s.rain ?? 30) / 100, s.spell ?? 2);
    wet = rnd() < (wet ? ch.ww : ch.dw);
    anom = 0.75 * anom + 0.66 * (rnd() * 2 - 1) * (s.vary ?? 3); // weather comes in spells of warm and cold too
    const hi = d.hi + anom - (wet ? 1.5 : 0), lo = d.lo + anom + (wet ? 1 : 0);
    let type;
    if (wet) type = hi < 1 ? 'snow' : lo < 0.5 && hi < 4 ? 'sleet' : hi > 22 && rnd() < 0.25 ? 'storm' : 'rain';
    else { const r = rnd(); type = r < 0.08 && d.foggy ? 'fog' : r < 0.12 ? 'wind' : r < 0.42 ? 'cloudy' : r < 0.52 ? 'overcast' : 'clear'; }
    return { type, hi: Math.round(hi * 10) / 10, lo: Math.round(Math.min(lo, hi - 0.5) * 10) / 10, wet };
  });
}
