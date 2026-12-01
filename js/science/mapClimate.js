// Climate on a map: temperatures for every spot (from the planet's climate, its latitude and how high it is),
// the height a temperature needs, and recolouring a generated map's land to match its climate.
import { W, getEntry } from '../store.js';
import { curves } from './climateData.js';
import { WORLDISH } from './panel.js';
import { BIOMES as B } from '../gen/world.js';

export const LAPSE = 6.5; // °C cooler for every 1,000 m up

// the planet a map belongs to: the map's place, or the place it sits inside, that is a world in the Cosmos
export function planetForMap(m) {
  const bodies = W().cosmos?.bodies || [];
  let id = m.placeId;
  for (let i = 0; i < 30 && id; i++) {
    const b = bodies.find(x => x.entryId === id && WORLDISH.includes(x.kind));
    if (b) return b;
    id = getEntry(id)?.parentId;
  }
  return null;
}
export function mapClimate(m, world) {
  const b = planetForMap(m), mc = m.climate || {};
  const whole = !!world?.whole;
  return { b, whole, latN: whole ? 90 : (mc.latN ?? 60), latS: whole ? -90 : (mc.latS ?? 30), peakM: mc.peakM ?? b?.sci?.climate?.peakM ?? 6000 };
}

// heights in metres for every cell of a generated world
const elevCache = new WeakMap();
export function elevations(world, peakM) {
  const d = world.data, key = peakM;
  const hit = elevCache.get(d); if (hit && hit.key === key) return hit.e;
  // the generator's own elevation (0 at the shore, 1 at the highest peak), which keeps most land low and mountains steep
  const e = new Float32Array(d.h.length);
  if (d.e) { for (let i = 0; i < d.e.length; i++) e[i] = d.isOcean[i] || d.lake?.[i] ? 0 : Math.max(0, d.e[i]) * peakM; }
  else { let mx = 0; for (let i = 0; i < d.h.length; i++) if (!d.isOcean[i] && d.h[i] > mx) mx = d.h[i]; const span = Math.max(1e-6, mx - d.sea); for (let i = 0; i < d.h.length; i++) e[i] = d.isOcean[i] || d.lake?.[i] ? 0 : Math.max(0, (d.h[i] - d.sea) / span * peakM); }
  elevCache.set(d, { key, e });
  return e;
}

// sea-level temperatures for each row of the map: yearly average, warmest and coldest month (30-day means), and a chosen day
export function rowClimate(info, GH, day) {
  const rows = [], k = day == null ? null : Math.min(359, Math.floor(day * 360)), cache = {};
  for (let y = 0; y < GH; y++) {
    const lat = Math.round((info.latN - (y + 0.5) / GH * (info.latN - info.latS)) * 2) / 2;
    if (!cache[lat]) {
      const c = curves(info.b, lat), mean = c.mean, avg = mean.reduce((a, x) => a + x, 0) / 360;
      let warm = -1e9, cold = 1e9;
      for (let i = 0; i < 360; i += 6) { let s = 0; for (let j = 0; j < 30; j++) s += mean[(i + j) % 360]; s /= 30; if (s > warm) warm = s; if (s < cold) cold = s; }
      cache[lat] = { lat, avg, warm, cold, hi: Math.max(...c.hi), lo: Math.min(...c.lo), day: k == null ? avg : mean[k] };
    }
    rows.push(cache[lat]);
  }
  return rows;
}

const RAMP = [[-40, [70, 90, 200]], [-15, [120, 170, 240]], [0, [235, 245, 255]], [12, [120, 200, 120]], [24, [240, 200, 80]], [36, [230, 110, 50]], [50, [170, 30, 40]]];
export function ramp(T) {
  if (T <= RAMP[0][0]) return RAMP[0][1];
  for (let i = 1; i < RAMP.length; i++) if (T <= RAMP[i][0]) { const f = (T - RAMP[i - 1][0]) / (RAMP[i][0] - RAMP[i - 1][0]); return RAMP[i - 1][1].map((x, j) => x + (RAMP[i][1][j] - x) * f); }
  return RAMP[RAMP.length - 1][1];
}
export const RAMP_STOPS = RAMP;

// which: 'avg' | 'warm' | 'cold' | 'day'
export function tempAt(info, world, rows, which, gx, gy) {
  const d = world.data, i = gy * d.GW + gx, r = rows[gy];
  const base = which === 'warm' ? r.warm : which === 'cold' ? r.cold : which === 'day' ? r.day : r.avg;
  return base - LAPSE * elevations(world, info.peakM)[i] / 1000;
}
// a picture of the temperatures, one pixel per cell
export function overlay(info, world, which, day) {
  const d = world.data, rows = rowClimate(info, d.GH, day), c = document.createElement('canvas');
  c.width = d.GW; c.height = d.GH;
  const g = c.getContext('2d'), img = g.createImageData(d.GW, d.GH);
  for (let y = 0; y < d.GH; y++) for (let x = 0; x < d.GW; x++) {
    const i = y * d.GW + x, T = tempAt(info, world, rows, which, x, y), [r, gg, bb] = ramp(T);
    img.data[i * 4] = r; img.data[i * 4 + 1] = gg; img.data[i * 4 + 2] = bb; img.data[i * 4 + 3] = d.isOcean[i] ? 120 : 215;
  }
  g.putImageData(img, 0, 0);
  return { canvas: c, rows };
}

// how high you must climb for a temperature: (sea-level temperature − target) ÷ 6.5 per km
export function heightFor(info, lat, target, which = 'avg') {
  const r = rowClimate({ ...info, latN: lat, latS: lat }, 1, null)[0];
  const base = which === 'warm' ? r.warm : which === 'cold' ? r.cold : r.avg;
  return { base, m: (base - target) / LAPSE * 1000 };
}
// the snowline (where even the warmest month stays below freezing) and treeline (warmest month under ~10 °C)
export function lines(info, lat) {
  const r = rowClimate({ ...info, latN: lat, latS: lat }, 1, null)[0];
  return { snow: r.warm / LAPSE * 1000, tree: (r.warm - 10) / LAPSE * 1000 };
}

// ---------- recolouring the land by climate ----------
// how wet each kind of land is, so the new biome keeps the map's wet and dry places
const WET = { [B.DESERT]: 0.08, [B.SAVANNA]: 0.42, [B.GRASS]: 0.3, [B.TUNDRA]: 0.35, [B.FOREST]: 0.65, [B.TAIGA]: 0.6, [B.JUNGLE]: 0.75, [B.SWAMP]: 0.92, [B.SNOW]: 0.5 };
function biomeFor(avg, warm, wet, low) {
  if (warm < 0 || avg < -18) return B.SNOW;
  if (warm < 10) return B.TUNDRA;
  if (avg < 4) return wet >= 0.45 ? B.TAIGA : wet < 0.2 ? B.TUNDRA : B.GRASS;
  if (avg < 20) return wet < 0.15 ? B.DESERT : wet < 0.45 ? B.GRASS : wet > 0.86 && low ? B.SWAMP : B.FOREST;
  return wet < 0.22 ? B.DESERT : wet < 0.55 ? B.SAVANNA : wet > 0.86 && low ? B.SWAMP : B.JUNGLE;
}
// returns a new biome layer for the edit state, and what changes
export function recolourBiomes(info, world, wetArr) {
  const d = world.data, rows = rowClimate(info, d.GH, null), e = elevations(world, info.peakM), N = d.GW * d.GH;
  const out = new Uint8Array(N).fill(255), changed = {}; let land = 0, moved = 0;
  for (let y = 0; y < d.GH; y++) for (let x = 0; x < d.GW; x++) {
    const i = y * d.GW + x; if (d.isOcean[i] || d.lake?.[i]) continue;
    land++;
    const dT = LAPSE * e[i] / 1000, avg = rows[y].avg - dT, warm = rows[y].warm - dT;
    const nb = biomeFor(avg, warm, wetArr ? wetArr(i, avg) : (WET[d.biome[i]] ?? 0.4), e[i] < 250);
    out[i] = nb;
    if (nb !== d.biome[i]) { moved++; changed[nb] = (changed[nb] || 0) + 1; }
  }
  return { biome: out, land, moved, changed };
}
