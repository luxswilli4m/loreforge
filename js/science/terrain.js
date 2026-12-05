// Weather events that reshape the land itself, on maps made by the Map generator.
// The map's saved terrain (its edit file: heights, ridges, land-type paint) is copied, the events' lasting effects are
// applied to the copy as they stand on a day (an earthquake drops a coast under the sea, an eruption raises a cone or
// blows out a crater, lava makes new land, drought paints desert), and the world is generated again from it. So the
// coastline, heights, rivers and land types really change, for the map, its globe and its climate. The saved map is
// never altered: today is worked out fresh, and any other day can be looked at the same way.
import { generateWorld, completeEdit, cloneEdit, editFromBlob, WORLD_DEFAULTS, BIOMES as B } from '../gen/world.js';
import * as A from '../assets.js';
import { forBody, pathPoint, elapsed } from './phenomena.js';
import { strength, centres, coastKm, mapGeo } from './consequences.js';
import { yearInfo } from './climateData.js';

// effects that change the ground (the rest stay as coloured layers over the map)
export const SHAPES = new Set(['sink', 'crater', 'volcano', 'lava', 'cracks', 'slide', 'desert', 'dead', 'burn', 'blowdown', 'ice', 'growth']);
export const shapes = (e, cons) => SHAPES.has(e.kind) || (cons.mode === 'permanent' && (e.kind === 'flood' || e.kind === 'surge'));

const baseCache = new Map();
async function base(m) {
  const key = m.id + ':' + m.gen.edit, hit = baseCache.get(key); if (hit) return hit;
  const blob = await A.getBlob(m.gen.edit); if (!blob) return null;
  const st = await editFromBlob(blob), o = { ...WORLD_DEFAULTS, ...st.o };
  const data0 = generateWorld(o, st.edit), ed = completeEdit(st.edit, data0);
  const out = { o, ed, data0 }; if (baseCache.size > 3) baseCache.clear(); baseCache.set(key, out); return out;
}
// the terrain effects in force on a day, and a short signature of them (so unchanged days reuse the last world)
export function changesOn(b, year, day) {
  const N = yearInfo(b).len(year), out = [];
  for (const p of forBody(b)) {
    const c = p.cons; if (!c?.on) continue;
    const t = elapsed(p, year, day, N); if (t < 0) continue;
    for (const e of c.effects || []) { if (!shapes(e, c)) continue; const s = strength(e, c, t); if (s > 0.02) out.push({ p, e, s: Math.round(s * 20) / 20, cs: centres(p, pathPoint) }); }
  }
  return { list: out, sig: out.map(x => `${x.p.id}:${x.e.id}:${x.s}:${x.e.radius}:${x.e.kind}:${x.e.inland ?? ''}`).join('|') };
}
const D = Math.PI / 180;
const havKm = (la1, lo1, la2, lo2, R) => { const a = Math.sin((la2 - la1) * D / 2) ** 2 + Math.cos(la1 * D) * Math.cos(la2 * D) * Math.sin((lo2 - lo1) * D / 2) ** 2; return 2 * Math.asin(Math.min(1, Math.sqrt(a))) * R; };
const FOREST = new Set([B.FOREST, B.TAIGA, B.JUNGLE, B.SWAMP]);

const worldCache = new Map();
// the generated world as it stands on a day, or null when no event has reshaped it
export async function worldOn(m, b, year, day) {
  if (!m?.gen?.edit || m.gen.kind === 'city' || !b) return null;
  const ch = changesOn(b, year, day); if (!ch.list.length) return null;
  const key = `${m.id}:${m.gen.edit}:${ch.sig}`, hit = worldCache.get(key); if (hit) return hit;
  const bs = await base(m); if (!bs) return null;
  const { o, ed: ed0, data0 } = bs, whole = m.gen.whole ?? (o.size === 'world' || (o.mapW && o.mapW / Math.max(1, o.mapH) > 1.85));
  const geo = mapGeo(m, whole); if (!geo) return null;
  const ed = cloneEdit(ed0), { GW, GH, h, ridge, biome } = ed, sea = ed.sea, span = Math.max(0.05, ed.hmax - sea);
  const R = +b.sci?.v?.radiusKm || 6371, coast = coastKm({ data: data0 }, R, geo);
  // a cell of the map's grid is often tens of km across: anything smaller still marks the cells it touches
  const cellKm = Math.abs(geo.lonE - geo.lonW) * D * R * Math.cos(((geo.latN + geo.latS) / 2) * D) / GW || 50;
  for (let y = 0; y < GH; y++) {
    const lat = geo.latN + (geo.latS - geo.latN) * (y + 0.5) / GH;
    for (let x = 0; x < GW; x++) {
      const lon = geo.lonW + (geo.lonE - geo.lonW) * (x + 0.5) / GW, i = y * GW + x;
      for (const c of ch.list) {
        const r = Math.max(cellKm * 0.75, +c.e.radius || 1);
        if (Math.abs(c.cs[0][0] - lat) * D * R > r * 1.3 && c.cs.length === 1) continue;
        let d = Infinity; for (const q of c.cs) { const dk = havKm(q[0], q[1], lat, lon, R); if (dk < d) d = dk; }
        if (d > r * 1.2) continue;
        const f = d <= r * 0.7 ? 1 : 1 - (d - r * 0.7) / (r * 0.5), k = c.s * Math.max(0, f), near = Math.max(0, 1 - d / r), land = h[i] > sea;
        switch (c.e.kind) {
          case 'sink': case 'flood': case 'surge': {
            const inl = c.e.inland; if (coast && inl != null && coast[i] > Math.max(inl, cellKm * 1.1)) break;
            if (land) h[i] += (sea - span * 0.04 - h[i]) * Math.min(1, k); ridge[i] *= 1 - 0.6 * k; break; }
          case 'crater': h[i] -= span * 0.35 * k * near; ridge[i] *= 1 - 0.8 * k; break;
          case 'volcano': { const target = sea + span * (0.2 + 0.6 * near); if (h[i] < target) h[i] += (target - h[i]) * k; ridge[i] = Math.max(ridge[i], Math.min(1.3, 1.1 * near * k)); break; }
          case 'lava': if (h[i] < sea + span * 0.03) h[i] += (sea + span * 0.03 - h[i]) * Math.min(1, k); break;
          case 'cracks': { const side = Math.sign(Math.sin((lon - c.cs[0][1]) * D * 3 + (lat - c.cs[0][0]) * D * 2) || 1); h[i] += span * 0.03 * k * side * near; break; }
          case 'slide': h[i] -= span * 0.03 * k * near; ridge[i] *= 1 - 0.4 * k; break;
          case 'desert': if (land && k > 0.45) biome[i] = B.DESERT; break;
          case 'dead': if (land && k > 0.5) biome[i] = B.TUNDRA; break;
          case 'burn': case 'blowdown': if (land && k > 0.4 && FOREST.has(data0.biome[i])) biome[i] = data0.biome[i] === B.JUNGLE ? B.SAVANNA : B.GRASS; break;
          case 'ice': if (land && k > 0.4) biome[i] = B.SNOW; break;
          case 'growth': if (land && k > 0.4) biome[i] = data0.biome[i] === B.DESERT || data0.biome[i] === B.SAVANNA ? B.GRASS : B.FOREST; break;
        }
      }
    }
  }
  const data = generateWorld(o, ed);
  const out = { data, o, edit: ed, whole, changed: true, sig: ch.sig };
  if (worldCache.size > 4) worldCache.clear(); worldCache.set(key, out);
  return out;
}
