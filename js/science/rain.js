// Rainfall: how much falls at each latitude through the year (the wet tropical belt that follows the sun, the dry
// subtropics, the stormy mid-latitudes, the dry poles), scaled by how much ocean there is and how warm the air is;
// then rain shadows on a map, from the prevailing winds climbing over mountains.
import { curves, climateOf, modeFor } from './climateData.js';
import { elevations, rowClimate } from './mapClimate.js';

const TAU = Math.PI * 2;
const g = (x, w) => Math.exp(-((x / w) ** 2));
// where the trade winds give way to the westerlies: wider on slowly-turning worlds
export function hadleyEdge(b) { const v = b.sci?.v || {}; const dayH = v.locked ? 2000 : (+v.dayHours || 24); return Math.max(18, Math.min(60, 30 * (dayH / 24) ** 0.25)); }

const profCache = new Map();
// mm of rain per day for each of 360 steps through the year, at one latitude
export function rainProfile(b, lat) {
  const c = climateOf(b), v = b.sci.v, key = JSON.stringify([b.id, lat, v.tiltDeg, v.dayHours, v.locked, c.ocean, c.midsummer, c.freeSwing, c.freeBase, c.handles, c.shiftC, c.greenhouseK, v.aAU, modeFor(b), c.rainK]);
  if (profCache.has(key)) return profCache.get(key);
  if (profCache.size > 400) profCache.clear();
  const free = modeFor(b) === 'free', tilt = free ? 23 : Math.min(90, +v.tiltDeg || 0), ms = c.midsummer ?? 0.47;
  const H = hadleyEdge(b), cur = curves(b, lat), ocean = Math.max(0.02, c.ocean ?? 0.7), wetK = Math.max(0.05, Math.min(1.6, (ocean / 0.7) ** 0.8)) * (+c.rainK || 1);
  const L = Math.abs(lat), out = new Float32Array(360);
  for (let i = 0; i < 360; i++) {
    const f = i / 360, sunLat = v.locked && !free ? 0 : tilt * Math.cos(TAU * (f - ms - 0.04));
    const itcz = 0.7 * sunLat;
    const winter = -Math.cos(TAU * (f - ms)) * Math.sign(lat || 1);
    const tropics = 7 * g(lat - itcz, 9 + 0.15 * tilt);
    const storms = (2.6 + 0.8 * winter) * g(L - (H + 20 - 5 * winter), 14);
    const dry = 1 - 0.82 * g(L - H, 8);
    const T = cur.mean[i], moist = Math.max(0.1, Math.min(1.4, 1.07 ** (T - 15)));
    out[i] = Math.max(0, (tropics + storms + 0.6) * dry * moist * wetK);
  }
  const res = { day: out, year: out.reduce((a, x) => a + x, 0) / 360 };
  profCache.set(key, res);
  return res;
}
// mm in a year (in the planet's own days)
export const yearlyMm = (b, lat, N) => rainProfile(b, lat).year * N;
export function rainWords(mm) {
  return mm < 150 ? 'desert-dry' : mm < 400 ? 'dry' : mm < 800 ? 'moderate' : mm < 1500 ? 'wet' : mm < 2500 ? 'very wet' : 'drenched';
}
// a season's rain → the weather engine's odds: chance of a wet day, and how long wet spells last
export function oddsFor(mmPerDay) {
  const p = Math.max(0.03, Math.min(0.9, 1 - Math.exp(-mmPerDay / 3)));
  let spell = Math.max(1.2, Math.min(9, 1.5 + 4 * p * p));
  spell = Math.max(spell, p / (1 - p) + 0.2);
  return { rain: Math.round(p * 100), spell: Math.round(spell * 10) / 10 };
}

// ---------- on a map: rain shadows ----------
// prevailing wind at a latitude: +1 blows towards the east (westerlies), −1 towards the west (trade and polar easterlies)
export const windAt = (b, lat) => { const L = Math.abs(lat), H = hadleyEdge(b); return L < H || L > H + 32 ? -1 : 1; };
const mapCache = new WeakMap();
// yearly rain (mm, in Earth-year units: per 365 days) for every cell of a generated map
export function mapRain(info, world) {
  const d = world.data, key = JSON.stringify([info.latN, info.latS, info.peakM, info.whole, info.b.id, info.b.sci.v, info.b.sci.climate?.ocean, info.b.sci.climate?.rainK]);
  const hit = mapCache.get(d); if (hit?.key === key) return hit.r;
  const e = elevations(world, info.peakM), { GW, GH } = d, r = new Float32Array(GW * GH);
  // how many degrees of longitude one cell spans: air loses about 0.8% of its water per degree (plants and lakes hand much of it back) it travels over land
  const degPerCell = info.whole ? 360 / GW : Math.max(0.01, Math.abs(info.latN - info.latS) / GH), dry = 0.008 * degPerCell, refill = Math.min(1, 0.2 * degPerCell);
  for (let y = 0; y < GH; y++) {
    const lat = info.latN - (y + 0.5) / GH * (info.latN - info.latS), base = rainProfile(info.b, lat).year * 365, dir = windAt(info.b, lat);
    // walk the row the way the wind blows; on a whole world the wind wraps round, so walk it twice and keep the second lap
    const laps = info.whole ? 2 : 1;
    let m = 1, prev = -1;
    for (let lap = 0; lap < laps; lap++) for (let k = 0; k < GW; k++) {
      const x = dir > 0 ? k : GW - 1 - k, i = y * GW + x;
      if (d.isOcean[i] || d.lake?.[i]) { m = Math.min(1, m + refill); r[i] = base * (0.75 + 0.25 * m); prev = i; continue; }
      const rise = prev >= 0 ? Math.max(0, e[i] - e[prev]) / 1000 : 0;
      const lift = Math.min(1.5, rise * 2.2);
      const fall = m * (1 + lift * 2.4);
      r[i] = base * fall;
      m = Math.max(0.1, m - m * (dry + lift * 0.3));
      prev = i;
    }
  }
  // soften the blockiness: a light blur along each row and down each column
  const s = new Float32Array(r);
  for (let y = 0; y < GH; y++) for (let x = 1; x < GW - 1; x++) { const i = y * GW + x; s[i] = (r[i - 1] + 2 * r[i] + r[i + 1]) / 4; }
  for (let y = 1; y < GH - 1; y++) for (let x = 0; x < GW; x++) { const i = y * GW + x; r[i] = (s[i - GW] + 2 * s[i] + s[i + GW]) / 4; }
  mapCache.set(d, { key, r });
  return r;
}
export const RAIN_STOPS = [[0, [176, 120, 70]], [250, [222, 190, 110]], [600, [200, 214, 120]], [1200, [90, 170, 100]], [2200, [50, 140, 160]], [3500, [40, 70, 170]]];
export function rainRamp(mm) {
  const S = RAIN_STOPS; if (mm <= 0) return S[0][1];
  for (let i = 1; i < S.length; i++) if (mm <= S[i][0]) { const f = (mm - S[i - 1][0]) / (S[i][0] - S[i - 1][0]); return S[i - 1][1].map((x, j) => x + (S[i][1][j] - x) * f); }
  return S[S.length - 1][1];
}
export function rainOverlay(info, world) {
  const d = world.data, r = mapRain(info, world), c = document.createElement('canvas');
  c.width = d.GW; c.height = d.GH;
  const gx = c.getContext('2d'), img = gx.createImageData(d.GW, d.GH);
  for (let i = 0; i < d.GW * d.GH; i++) { const [R, G, B] = rainRamp(r[i]); img.data[i * 4] = R; img.data[i * 4 + 1] = G; img.data[i * 4 + 2] = B; img.data[i * 4 + 3] = d.isOcean[i] ? 70 : 215; }
  gx.putImageData(img, 0, 0);
  return { canvas: c };
}
// how wet land is (0–1) for choosing its biome: rain against how much warmth dries it out
export const wetness = (mm, avgT) => mm / (mm + 40 * Math.max(4, avgT + 12));
export { rowClimate };
