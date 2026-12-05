// Real world consequences of weather events: what they leave on the land, for how long, and how it shows.
// Each event can carry effects (flooded coast, burnt forest, ash, lava, desert spreading, blight…). An effect grows
// in over some days, holds (for a while, or for good) and then recovers. Maps and globes draw them "as of" a date
// (today by default), so the present map is always what you see first and earlier states are there to look back on.
import { W, getEntry } from '../store.js';
import { WORLDISH } from './panel.js';
import { planetForMap } from './mapClimate.js';

export const FX = {
  flood: { name: 'Flooded land', icon: '💧', rgb: [62, 112, 176], a: 0.7, coast: true },
  sink: { name: 'Land sunk under the sea', icon: '🌊', rgb: [38, 80, 140], a: 0.9, coast: true },
  surge: { name: 'Storm surge', icon: '🌊', rgb: [70, 120, 185], a: 0.65, coast: true },
  blowdown: { name: 'Forest flattened', icon: '🌲', rgb: [128, 108, 66], a: 0.5 },
  burn: { name: 'Burnt land', icon: '🔥', rgb: [52, 36, 30], a: 0.7 },
  ash: { name: 'Ash fall', icon: '🌫️', rgb: [150, 146, 140], a: 0.6 },
  lava: { name: 'Lava field (new land)', icon: '🌋', rgb: [60, 30, 26], a: 0.85, glow: true },
  crater: { name: 'Crater or collapsed peak', icon: '⚫', rgb: [35, 30, 30], a: 0.85 },
  volcano: { name: 'Active volcano', icon: '🌋', rgb: [190, 60, 30], a: 0.8, glow: true },
  slide: { name: 'Landslide scar', icon: '🪨', rgb: [120, 92, 68], a: 0.7 },
  dry: { name: 'Parched land', icon: '🌾', rgb: [196, 164, 104], a: 0.45 },
  desert: { name: 'Desert spreading', icon: '🏜️', rgb: [222, 196, 140], a: 0.75 },
  dead: { name: 'Dead land', icon: '☠️', rgb: [96, 92, 70], a: 0.65 },
  snow: { name: 'Snow cover', icon: '❄️', rgb: [246, 249, 255], a: 0.8 },
  ice: { name: 'Ice sheet', icon: '🧊', rgb: [215, 236, 248], a: 0.85 },
  growth: { name: 'Wild growth', icon: '🌿', rgb: [64, 150, 70], a: 0.55 },
  mana: { name: 'Mana-touched land', icon: '🌌', rgb: [170, 100, 240], a: 0.45 },
  rift: { name: 'Planar scar', icon: '🕳️', rgb: [230, 90, 150], a: 0.5 },
  cracks: { name: 'Ground cracked and shifted', icon: '🫨', rgb: [110, 90, 70], a: 0.35 },
};

// ---------- auto fill: effects from the kind and its severity ----------
// rules of thumb, not a simulation; every number can be changed afterwards
const fx = (kind, o) => ({ id: Math.random().toString(36).slice(2, 8), kind, radius: 50, along: false, start: 0, ramp: 1, hold: 7, recover: 30, dT: 0, rain: 1, global: false, ...o });
export function autoFill(p, k) {
  const sv = k.scale?.num ? +(p.severity ?? k.scale.num.def) : +p.severity || 0, n = k.scale?.steps?.length || 1, f = n > 1 ? sv / (n - 1) : 0, R = +p.radius || 50, path = p.motion?.mode === 'path';
  const days = +p.days || 3;
  switch (p.kind) {
    case 'cyclone': { const cat = sv + 1; return [fx('blowdown', { radius: R * (0.15 + 0.07 * cat), along: path, ramp: 0.2, hold: 30, recover: 365 * (1 + cat) }), fx('surge', { radius: R * 0.5, along: path, ramp: 0.2, hold: 1 + cat, recover: 7, inland: 0.6 * cat }), fx('flood', { radius: R * 0.6, along: path, ramp: 1, hold: 3 + cat * 2, recover: 14, inland: 8 + cat * 6 })]; }
    case 'tornado': return [fx('blowdown', { radius: Math.max(0.5, R), along: path, ramp: 0.05, hold: 60, recover: 365 * (2 + sv) })];
    case 'thunder': case 'hail': return [fx('flood', { radius: R * 0.5, ramp: 0.3, hold: 1, recover: 4, inland: 3 })];
    case 'tsunami': return [fx('flood', { radius: R, ramp: 0.05, hold: Math.max(2, Math.round(sv / 2)), recover: 10 + sv * 2, inland: Math.max(0.3, sv * 0.4) }), fx('dead', { radius: R, ramp: 3, hold: 60, recover: 365 * 2, inland: Math.max(0.3, sv * 0.4) })];
    case 'quake': { const r = 10 * Math.pow(2.2, sv - 6); return [fx('cracks', { radius: Math.max(5, r), ramp: 0.01, hold: 365 * 5, recover: 365 * 10 }), fx('slide', { radius: Math.max(3, r * 0.5), ramp: 0.01, hold: 365, recover: 365 * 15 }), ...(sv >= 7.5 ? [fx('sink', { radius: Math.max(5, r * 0.3), ramp: 0.01, hold: 365 * 50, recover: 365 * 50, inland: 0.5 + (sv - 7.5) })] : [])]; }
    case 'volcano': { const v = sv; const ash = 3 * Math.pow(2.8, v); return [fx('volcano', { radius: Math.max(2, 2 + v), ramp: 0.1, hold: days, recover: 30 }), fx('lava', { radius: Math.max(1, 2 + v * 2.5), ramp: 2, hold: 365 * 100, recover: 365 * 100 }), fx('ash', { radius: ash, ramp: 1, hold: 30 + v * 20, recover: 120 + v * 60 }),
      ...(v >= 4 ? [fx('crater', { radius: 1 + v * 1.5, ramp: 0.1, hold: 365 * 1000, recover: 1 })] : []), ...(v >= 6 ? [fx('ash', { radius: 20000, global: true, ramp: 30, hold: 365 * (v - 5), recover: 365, dT: -0.5 * (v - 5), a: 0 })] : [])]; }
    case 'heatwave': return [fx('dry', { radius: R, ramp: Math.max(1, days / 2), hold: days, recover: 45 })];
    case 'coldsnap': return [fx('snow', { radius: R * 0.8, ramp: 1, hold: days, recover: 10 })];
    case 'drought': return [fx('dry', { radius: R, ramp: 30, hold: Math.max(30, days), recover: 180 }), ...(sv >= 3 ? [fx('desert', { radius: R * 0.6, ramp: 120, hold: Math.max(60, days), recover: 365 * 3, rain: 0.6 })] : [])];
    case 'flood': return [fx('flood', { radius: R, ramp: 0.5, hold: Math.max(2, sv * 4), recover: 7 + sv * 3 })];
    case 'landslide': return [fx('slide', { radius: Math.max(0.3, R), ramp: 0.02, hold: 365, recover: 365 * 10 })];
    case 'wildfire': return [fx('burn', { radius: R * (0.5 + 0.2 * sv), along: path, ramp: Math.max(0.5, days / 2), hold: 90, recover: 365 * (3 + sv * 2) })];
    case 'blizzard': case 'icestorm': return [fx('snow', { radius: R, along: path, ramp: 0.5, hold: Math.max(3, days), recover: 14 })];
    case 'dust': return [fx('dry', { radius: R * 0.7, along: path, ramp: 0.3, hold: 3, recover: 10 })];
    case 'manastorm': return [fx('mana', { radius: R, along: path, ramp: 2, hold: Math.max(7, days), recover: 60 })];
    case 'deadmagic': return [fx('dead', { radius: R, ramp: 7, hold: Math.max(30, days), recover: 365 })];
    case 'rift': return [fx('rift', { radius: R * 0.6, ramp: 1, hold: Math.max(7, days), recover: 120 })];
    case 'blight': return [fx('dead', { radius: R, ramp: 21, hold: Math.max(30, days), recover: 365 * 5 })];
    case 'feybloom': return [fx('growth', { radius: R, ramp: 2, hold: Math.max(30, days), recover: 120 })];
    case 'eternalwinter': return [fx('ice', { radius: R, ramp: 30, hold: Math.max(60, days), recover: 365 })];
    case 'endlesssummer': return [fx('desert', { radius: R * 0.7, ramp: 120, hold: Math.max(60, days), recover: 365 * 2, rain: 0.6 }), fx('dry', { radius: R, ramp: 14, hold: Math.max(30, days), recover: 120 })];
    case 'elemental': return [fx('burn', { radius: R * 0.4, along: path, ramp: 0.5, hold: 30, recover: 365 })];
    default: return (k.fx || []).map(kind => fx(kind, { radius: R }));
  }
}
// how strong an effect is, days after its event began (0…1). Permanent consequences never recover.
export function strength(e, cons, t) {
  const x = t - (+e.start || 0); if (x < 0) return 0;
  const up = Math.min(1, x / Math.max(0.01, +e.ramp || 0.01)); if (cons.mode === 'permanent') return up;
  const hold = cons.lastsDays > 0 && !e.ownHold ? +cons.lastsDays : +e.hold || 0, rec = Math.max(0.01, +e.recover || 0.01);
  const after = x - (+e.ramp || 0) - hold; return after <= 0 ? up : Math.max(0, 1 - after / rec);
}

// ---------- geometry ----------
const D = Math.PI / 180;
const havKm = (la1, lo1, la2, lo2, R) => { const a = Math.sin((la2 - la1) * D / 2) ** 2 + Math.cos(la1 * D) * Math.cos(la2 * D) * Math.sin((lo2 - lo1) * D / 2) ** 2; return 2 * Math.asin(Math.min(1, Math.sqrt(a))) * R; };
// the points an effect is measured from: its event's centre, or samples along its path
export function centres(p, pathPoint) {
  const m = p.motion;
  if (m?.mode === 'path' && m.path?.length > 1) { const full = m.end === 'loop' ? [...m.path, m.path[0]] : m.path, out = []; for (let i = 0; i <= 48; i++) out.push(pathPoint(full, i / 48)); return out; }
  return [[p.lat, p.lon]];
}
// the land the effects touch at a moment, painted into a grid of lat/lon cells.
// geo: { latN, latS, lonW, lonE }, W × H cells. world: generated world data (for coast-aware floods), or null
export function paint(b, events, year, day, geo, Wd, H, { world = null, yearLen, pathPoint, elapsed, skip = null } = {}) {
  const R = +b.sci?.v?.radiusKm || 6371, out = new Uint8ClampedArray(Wd * H * 4), coast = world ? coastKm(world, R, geo) : null;
  let any = false;
  for (const p of events) {
    const cons = p.cons; if (!cons?.on || !cons.effects?.length) continue;
    const t = elapsed(p, year, day, yearLen); if (t < 0) continue;
    const cs = centres(p, pathPoint);
    for (const e of cons.effects) {
      const s = strength(e, cons, t); if (s <= 0.003) continue;
      const F = FX[e.kind]; if (!F || e.a === 0 || skip?.(e, cons)) continue;
      const r = Math.max(0.1, +e.radius || 1), alpha = F.a * s, inland = e.inland;
      for (let y = 0; y < H; y++) {
        const lat = geo.latN + (geo.latS - geo.latN) * (y + 0.5) / H;
        // quick reject on latitude
        if (!e.global && cs.every(c => Math.abs(c[0] - lat) * D * R > r * 1.25)) continue;
        for (let x = 0; x < Wd; x++) {
          const lon = geo.lonW + (geo.lonE - geo.lonW) * (x + 0.5) / Wd;
          let dmin = Infinity; if (e.global) dmin = 0; else for (const c of cs) { const dk = havKm(c[0], c[1], lat, lon, R); if (dk < dmin) dmin = dk; }
          if (dmin > r * 1.25) continue;
          let k = dmin <= r ? 1 : 1 - (dmin - r) / (r * 0.25);
          if (F.coast && coast) { const ci = cellOf(world, lat, lon, geo); const dc = coast[ci]; if (dc < 0) { if (e.kind !== 'sink') continue; } else if (inland != null && dc > Math.max(inland, cellKmOf(world, R, geo) * 1.1)) continue; }
          if (F.glow && dmin < r * 0.35) k = Math.min(1, k * 1.3);
          const i = (y * Wd + x) * 4, a = alpha * k, prev = out[i + 3] / 255, na = a + prev * (1 - a);
          if (na <= 0) continue;
          for (let ch = 0; ch < 3; ch++) out[i + ch] = (F.rgb[ch] * a + out[i + ch] * prev * (1 - a)) / na;
          out[i + 3] = na * 255; any = true;
        }
      }
    }
  }
  return any ? out : null;
}
// for a generated world: km from each land cell to the sea (sea cells get -1)
const coastCache = new WeakMap();
const WHOLE = { latN: 90, latS: -90, lonW: -180, lonE: 180, whole: true };
export function coastKm(world, R, geo = WHOLE) {
  const d = world.data, hit = coastCache.get(d); if (hit) return hit;
  const { GW, GH } = d, dist = new Float32Array(GW * GH), INF = 1e9, wrap = !!geo.whole || Math.abs(geo.lonE - geo.lonW) >= 359;
  const dy = Math.abs(geo.latN - geo.latS) / GH * D * R;
  for (let i = 0; i < GW * GH; i++) dist[i] = d.isOcean[i] ? 0 : INF;
  const dxOf = y => Math.max(0.05, Math.cos((geo.latN + (geo.latS - geo.latN) * (y + 0.5) / GH) * D)) * Math.abs(geo.lonE - geo.lonW) / GW * D * R;
  const nb = (x, dxs) => { const n = x + dxs; return wrap ? (n + GW) % GW : n; };
  for (let pass = 0; pass < 2; pass++) {
    for (let yy = 0; yy < GH; yy++) { const y = pass ? GH - 1 - yy : yy, dx = dxOf(y), dg = Math.hypot(dx, dy), ny = pass ? y + 1 : y - 1;
      for (let xx = 0; xx < GW; xx++) { const x = pass ? GW - 1 - xx : xx, i = y * GW + x; let v = dist[i];
        const xp = nb(x, pass ? 1 : -1); if (xp >= 0 && xp < GW) v = Math.min(v, dist[y * GW + xp] + dx);
        if (ny >= 0 && ny < GH) { v = Math.min(v, dist[ny * GW + x] + dy); for (const s2 of [1, -1]) { const xn = nb(x, s2); if (xn >= 0 && xn < GW) v = Math.min(v, dist[ny * GW + xn] + dg); } }
        dist[i] = v; } }
  }
  const out = new Float32Array(GW * GH); for (let i = 0; i < out.length; i++) out[i] = d.isOcean[i] ? -1 : dist[i];
  coastCache.set(d, out); return out;
}
const cellKmOf = (world, R, geo = WHOLE) => Math.abs(geo.lonE - geo.lonW) / world.data.GW * D * R * Math.max(0.2, Math.cos(((geo.latN + geo.latS) / 2) * D));
const cellOf = (world, lat, lon, geo = WHOLE) => { const d = world.data, gy = Math.min(d.GH - 1, Math.max(0, Math.floor((geo.latN - lat) / (geo.latN - geo.latS) * d.GH))); let fx = (lon - geo.lonW) / (geo.lonE - geo.lonW); if (geo.whole) fx = ((fx % 1) + 1) % 1; const gx = Math.min(d.GW - 1, Math.max(0, Math.floor(fx * d.GW))); return gy * d.GW + gx; };

// where a map sits on its world: a whole world is pole to pole; part of a world keeps its edges in m.geo
export function mapGeo(m, whole) {
  if (whole) return { latN: 90, latS: -90, lonW: -180, lonE: 180, whole: true };
  const g = m.geo || {}, mc = m.climate || {}, ls = m.latSpan || {};
  const latN = g.latN ?? mc.latN ?? ls.top ?? null, latS = g.latS ?? mc.latS ?? ls.bottom ?? null;
  if (latN == null || latS == null) return null;
  let lonW = g.lonW ?? ls.left, lonE = g.lonE ?? ls.right;
  if (lonW == null || lonE == null) { const mid = (latN + latS) / 2, span = Math.abs(latN - latS) * (m.w / m.h) / Math.max(0.2, Math.cos(mid * D)); lonW = -span / 2; lonE = span / 2; }
  return { latN, latS, lonW, lonE, whole: false, guessed: g.lonW == null && ls.left == null };
}
// the world a map shows
export function bodyOfMap(m) {
  const w = W(), bs = w.cosmos?.bodies || [];
  return bs.find(b => (b.mapIds || []).includes(m.id) && WORLDISH.includes(b.kind)) || planetForMap(m) || null;
}
// the climate changes consequences make at a place and moment (for the live weather and forecast)
export function climateAt(b, events, year, t, lat, lon, { yearLen, pathPoint, elapsed }) {
  const R = +b.sci?.v?.radiusKm || 6371; let dT = 0, rain = 1;
  for (const p of events) { const cons = p.cons; if (!cons?.on) continue; const tt = elapsed(p, year, t, yearLen); if (tt < 0) continue;
    for (const e of cons.effects || []) { if (!e.dT && (e.rain ?? 1) === 1) continue; const s = strength(e, cons, tt); if (s <= 0) continue;
      let k = 1; if (!e.global) { const cs = centres(p, pathPoint); let dmin = Infinity; for (const c of cs) dmin = Math.min(dmin, havKm(c[0], c[1], lat, lon, R)); k = dmin <= e.radius ? 1 : dmin > e.radius * 1.25 ? 0 : 1 - (dmin - e.radius) / (e.radius * 0.25); }
      dT += (+e.dT || 0) * s * k; rain *= 1 + ((e.rain ?? 1) - 1) * s * k; } }
  return { dT, rain };
}
export const entryName = id => getEntry(id)?.name || '';
