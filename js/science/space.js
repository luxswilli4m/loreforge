// Space between the stars: true positions of star systems in light-years, solved from the distances you give,
// how bright one system's stars look from another, and travel times.
import { starStats } from './panel.js';

export const AU_PER_LY = 63241.1, KM_PER_LY = 9.4607e12, KM_PER_AU = 1.495978707e8, C_KMS = 299792.458;
export const isPlane = sy => sy?.kind === 'plane';
// systems you haven't measured sit where they are on the artistic map, at this many light-years per map unit
export const lyPerUnit = cz => +cz.lyPerUnit > 0 ? +cz.lyPerUnit : 0.04;
export const truePos = (cz, sy) => Array.isArray(sy.ly) ? sy.ly : [(sy.x || 0) * lyPerUnit(cz), (sy.y || 0) * lyPerUnit(cz), (sy.z || 0) * lyPerUnit(cz)];
export const lyBetween = (cz, a, b) => { const p = truePos(cz, a), q = truePos(cz, b); return Math.hypot(p[0] - q[0], p[1] - q[1], p[2] - q[2]); };

// Fit positions to the distances given (as closely as space allows) and report any that can't all be true.
export function solveDistances(cz) {
  const sys = (cz.systems || []).filter(s => !isPlane(s)), by = Object.fromEntries(sys.map(s => [s.id, s]));
  const pairs = (cz.distances || []).filter(d => by[d.a] && by[d.b] && d.a !== d.b && +d.ly > 0);
  const P = Object.fromEntries(sys.map(s => [s.id, [...truePos(cz, s)]]));
  // pairs given exactly can't be bettered by moving others: nudge each pair towards its length, many times over
  for (let it = 0; it < 4000; it++) {
    const lr = 0.5 * (1 - it / 4400);
    for (const d of pairs) {
      const p = P[d.a], q = P[d.b], dx = q[0] - p[0], dy = q[1] - p[1], dz = q[2] - p[2], L = Math.hypot(dx, dy, dz) || 1e-6;
      const f = lr * (L - d.ly) / L / 2;
      p[0] += dx * f; p[1] += dy * f; p[2] += dz * f; q[0] -= dx * f; q[1] -= dy * f; q[2] -= dz * f;
    }
  }
  const touched = new Set(pairs.flatMap(d => [d.a, d.b]));
  for (const id of touched) by[id].ly = P[id].map(v => Math.round(v * 1000) / 1000);
  // what doesn't fit
  const warn = [];
  const given = (a, b) => pairs.find(d => (d.a === a && d.b === b) || (d.a === b && d.b === a))?.ly;
  for (let i = 0; i < sys.length; i++) for (let j = i + 1; j < sys.length; j++) for (let k = 0; k < sys.length; k++) {
    if (k === i || k === j) continue;
    const ab = given(sys[i].id, sys[j].id), ak = given(sys[i].id, sys[k].id), kb = given(sys[k].id, sys[j].id);
    if (ab && ak && kb && ab > ak + kb + 1e-6) warn.push(`${sys[i].name} ↔ ${sys[j].name} is set to ${ab} ly, but going via ${sys[k].name} is only ${+(ak + kb).toFixed(2)} ly — no straight line can be longer than a detour.`);
  }
  for (const d of pairs) { const got = Math.hypot(...[0, 1, 2].map(n => P[d.a][n] - P[d.b][n])); if (Math.abs(got - d.ly) / d.ly > 0.05) warn.push(`${by[d.a].name} ↔ ${by[d.b].name}: wanted ${d.ly} ly, the closest fit is ${got.toFixed(2)} ly.`); }
  return { warn: [...new Set(warn)].slice(0, 8), fitted: touched.size };
}

// ---------- brightness ----------
// how bright a star looks: magnitude (smaller = brighter; the naked eye sees down to about 6)
export const absMag = L => 4.83 - 2.5 * Math.log10(Math.max(1e-9, L));
export const appMag = (L, ly) => absMag(L) + 5 * Math.log10(Math.max(1e-6, ly / 3.2616)) - 5;
export const lyForMag = (L, m) => 3.2616 * 10 ** ((m - absMag(L) + 5) / 5);
export const magWords = m => m < -3 ? 'outshines everything but the moons' : m < 0 ? 'one of the very brightest stars in the sky' : m < 2 ? 'a bright star' : m < 4 ? 'an easy star to spot' : m < 6 ? 'faint, but visible on a dark night' : 'too faint to see without a telescope';
// a system's brightest star
export function brightestStar(cz, sy) {
  const stars = (cz.bodies || []).filter(b => b.systemId === sy.id && b.kind === 'star');
  let best = null; for (const s of stars) { const st = starStats(s); if (!best || st.lum > best.lum) best = { b: s, lum: st.lum, temp: st.temp }; }
  return best;
}
// every other system as seen from one: distance, brightness, how long its light took
export function seenFrom(cz, sy) {
  return (cz.systems || []).filter(o => o !== sy && !isPlane(o)).map(o => {
    const ly = lyBetween(cz, sy, o), st = brightestStar(cz, o);
    const m = st ? appMag(st.lum, ly) : null;
    return { sy: o, ly, star: st, mag: m, visible: m != null && m <= 6 };
  }).sort((a, b) => (a.mag ?? 99) - (b.mag ?? 99));
}

// ---------- travel ----------
export const SPEEDS = [['light', 'Light itself', 1], ['warp', 'A fast starship (10× light)', 10], ['sail', 'A light-sail (⅒ light)', 0.1], ['probe', 'A rocket probe (17 km/s)', 17 / C_KMS]];
export function travelTime(km, fracC) {
  const s = km / (C_KMS * fracC), d = s / 86400, y = d / 365.25;
  return y >= 1 ? `${y >= 100 ? Math.round(y).toLocaleString() : y.toFixed(1)} years` : d >= 1 ? `${d.toFixed(1)} days` : s >= 3600 ? `${(s / 3600).toFixed(1)} hours` : s >= 60 ? `${(s / 60).toFixed(1)} minutes` : `${s.toFixed(1)} seconds`;
}
