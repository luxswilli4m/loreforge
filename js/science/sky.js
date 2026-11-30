// The night sky from a planet: background stars on a chart shared by every system, the real star systems at their true
// directions and brightness, the sun, moons and planets; where each sits above the horizon at any latitude, day and hour;
// the pole star, rise and set times, the best season, the zodiac, and festivals tied to the sky.
import { W, dayIndex, daysBeforeYear, convertDate } from '../store.js';
import { truePos, appMag, brightestStar, isPlane, AU_PER_LY } from './space.js';
import { calendarFor, orbitChildren, orbitParent, WORLDISH, isMoonBody, ensureSci, starStats } from './panel.js';
import { climateOf, bodyForCalendar, yearInfo } from './climateData.js';
import { tideModel, moonPhase } from './tides.js';
import * as E from './engine.js';

const D = Math.PI / 180, TAU = Math.PI * 2;
const clamp1 = x => Math.max(-1, Math.min(1, x));
const wrap = a => ((a % TAU) + TAU) % TAU;

export function skyData() { const cz = W().cosmos; cz.skyStars = cz.skyStars || []; cz.constellations = cz.constellations || []; return cz; }
export const isFreeSky = b => E.modeOf(b, W()) === 'free' || b?.sci?.v?.shape === 'disc';
export function skySet(b) {
  ensureSci(b);
  if (!b.sci.sky) b.sci.sky = { lat: b.sci.climate?.lat ?? 45, equinoxLon: 0, poleAlt: 50, turnHours: 24, sunSwing: 23, still: false, culture: '' };
  return b.sci.sky;
}
export const systemOf = b => (W().cosmos.systems || []).find(s => s.id === b.systemId);

// star colour from its surface temperature
export function tempColor(T) {
  const t = Math.max(2000, Math.min(30000, +T || 5800));
  if (t < 3500) return '#ffb27a'; if (t < 5000) return '#ffd39a'; if (t < 6200) return '#fff1d6'; if (t < 8000) return '#f3f5ff'; if (t < 12000) return '#d4e2ff'; return '#aecbff';
}

// ---------- coordinates ----------
// ecliptic (lam, bet: radians, measured from this planet's spring equinox) → its equator (ra, dec)
export function eqOf(lam, bet, eps) {
  bet = Math.max(-1.5707, Math.min(1.5707, bet));
  const dec = Math.asin(clamp1(Math.sin(bet) * Math.cos(eps) + Math.cos(bet) * Math.sin(eps) * Math.sin(lam)));
  const ra = Math.atan2(Math.sin(lam) * Math.cos(eps) - Math.tan(bet) * Math.sin(eps), Math.cos(lam));
  return { ra: wrap(ra), dec };
}
export function eclOf(ra, dec, eps) {
  dec = Math.max(-1.5707, Math.min(1.5707, dec));
  const bet = Math.asin(clamp1(Math.sin(dec) * Math.cos(eps) - Math.cos(dec) * Math.sin(eps) * Math.sin(ra)));
  const lam = Math.atan2(Math.sin(ra) * Math.cos(eps) + Math.tan(dec) * Math.sin(eps), Math.cos(ra));
  return { lam: wrap(lam), bet };
}
// height above the horizon and compass bearing (from north, through east)
export function altAz(ra, dec, lst, lat) {
  const H = lst - ra;
  const alt = Math.asin(clamp1(Math.sin(lat) * Math.sin(dec) + Math.cos(lat) * Math.cos(dec) * Math.cos(H)));
  const az = Math.atan2(-Math.cos(dec) * Math.sin(H), Math.sin(dec) * Math.cos(lat) - Math.cos(dec) * Math.sin(lat) * Math.cos(H));
  return { alt, az: wrap(az) };
}
export function fromAltAz(alt, az, lst, lat) {
  const dec = Math.asin(clamp1(Math.sin(lat) * Math.sin(alt) + Math.cos(lat) * Math.cos(alt) * Math.cos(az)));
  const H = Math.atan2(-Math.sin(az) * Math.cos(alt), Math.sin(alt) * Math.cos(lat) - Math.cos(alt) * Math.sin(lat) * Math.cos(az));
  return { ra: wrap(lst - H), dec };
}
export const angBetween = (l1, b1, l2, b2) => Math.acos(clamp1(Math.sin(b1) * Math.sin(b2) + Math.cos(b1) * Math.cos(b2) * Math.cos(l1 - l2)));

// direction of every other star system from this one (cosmos longitude/latitude, radians) and how bright it looks
export function systemStars(sy) {
  const cz = W().cosmos; if (!sy || isPlane(sy)) return [];
  const p = truePos(cz, sy);
  return (cz.systems || []).filter(o => o !== sy && !isPlane(o)).map(o => {
    const q = truePos(cz, o), d = [q[0] - p[0], q[1] - p[1], q[2] - p[2]], ly = Math.hypot(...d) || 1e-6, st = brightestStar(cz, o);
    return { kind: 'system', id: 'sy:' + o.id, sy: o, name: o.name, names: o.skyNames || {}, lon: Math.atan2(d[2], d[0]), lat: Math.asin(clamp1(d[1] / ly)), ly,
      mag: st ? appMag(st.lum, ly) : 99, color: st ? tempColor(st.temp) : '#ffffff', star: st };
  });
}
// every fixed star in this system's sky: the background ones and the real systems
export function fixedStars(b) {
  const cz = skyData();
  return [...cz.skyStars.map(s => ({ kind: 'star', id: 'st:' + s.id, s, name: s.name, names: s.names || {}, lon: (+s.lon || 0) * D, lat: (+s.lat || 0) * D, mag: +s.mag, color: s.color || '#ffffff' })), ...systemStars(systemOf(b))];
}
export const starName = (o, cultureId) => (cultureId && o.names?.[cultureId]) || o.name;

// ---------- one moment ----------
// year: the planet's year; doy: day of its year (0 = first); hr: fraction of the day (0 = midnight, 0.5 = noon)
export function skyAt(b, { year = 1, doy = 0, hr = 0, lat } = {}) {
  const s = skySet(b), free = isFreeSky(b), c = climateOf(b), v = b.sci.v, yi = yearInfo(b), N = yi.len(year);
  const latR = (free ? +s.poleAlt : lat ?? s.lat) * D;
  const eps = (free ? +s.sunSwing : +v.tiltDeg || 0) * D, ms = c.midsummer ?? 0.47, lam0 = (+s.equinoxLon || 0) * D;
  const f = (doy + hr) / N;
  const sunLam = Math.PI / 2 + TAU * (f - ms);
  const sunEq = eqOf(sunLam, 0, eps);
  // the sky turns once a day relative to the sun (plus once a year against the stars)
  let lst = sunEq.ra + TAU * hr - Math.PI;
  if (free) {
    const cal = calendarFor(b), abs = (cal ? daysBeforeYear(cal, year) : (year - 1) * N) + doy + hr;
    lst = s.still ? 0 : TAU * abs * 24 / Math.max(0.1, +s.turnHours || 24);
  }
  const ctx = { b, year, doy, hr, N, f, lat: latR, eps, lam0, lst, free, sunLam, sunEq, locked: !!v.locked && !free };
  const place = (o, lam, bet) => { const eq = eqOf(lam, bet, eps), h = free && o.kind !== 'sun' && o.kind !== 'moon' ? altAz(eq.ra, eq.dec, lst, latR) : altAz(eq.ra, eq.dec, lst, latR); return Object.assign(o, { lam, bet, ...eq, ...h }); };
  const objs = fixedStars(b).map(o => place(o, o.lon - lam0, o.lat));
  // in a free sky the sun keeps its own daily path, whatever the stars do
  const sunAt = (lam) => { const eq = eqOf(lam, 0, eps); const lstSun = eq.ra + TAU * hr - Math.PI; return { eq, ...(free ? altAz(eq.ra, eq.dec, lstSun, latR) : altAz(eq.ra, eq.dec, lst, latR)) }; };
  // the sun
  const sy = systemOf(b), main = sy ? brightestStar(W().cosmos, sy) : null;
  const pl = isMoonBody(b) ? orbitParent(b) : b, aAU = +pl?.sci?.v?.aAU || 1;
  const sun = { kind: 'sun', id: 'sun', name: main?.b?.name || 'The sun', mag: main ? appMag(main.lum, aAU / AU_PER_LY) : -26.7, color: tempColor(main?.temp), lam: sunLam, bet: 0 };
  { const q = sunAt(sunLam); Object.assign(sun, q.eq, { alt: q.alt, az: q.az }); }
  objs.push(sun);
  // moons, from their phases
  let M = null; try { M = tideModel(pl); } catch { M = null; }
  const cal = calendarFor(b), tAbs = (cal ? daysBeforeYear(cal, year) : (year - 1) * N) + doy + hr;
  if (M) for (const m of M.moons) {
    if (m.b === b) continue;
    const ph = moonPhase(M, m, tAbs), lam = sunLam + ph.ph * TAU, bet = (m.incl || 0) * D * Math.sin(lam - sunLam + 1);
    const o = { kind: 'moon', id: 'mn:' + m.b.id, name: m.name, icon: ph.icon, phase: ph.name, lit: ph.lit, mag: -12.7 + 2.5 * Math.log10(1 / Math.max(0.02, ph.lit)) - 5 * Math.log10(Math.max(0.05, (m.deg || 0.5) / 0.52)), color: '#f4f1e6', deg: m.deg };
    const q = sunAt(lam); Object.assign(o, q.eq, { lam, bet, alt: q.alt, az: q.az }); objs.push(o);
  }
  // the other planets of this sun
  const star = orbitParent(pl);
  if (star && pl?.sci?.v) {
    const dayH = pl.sci.v.locked ? 24 : (+pl.sci.v.dayHours || 24), P0 = (+pl.sci.v.yearEarthDays || 365.25) * 24 / dayH;
    const L0 = sunLam + Math.PI, r0 = aAU;
    for (const o of orbitChildren(star)) {
      if (o === pl || !WORLDISH.includes(o.kind) || !o.sci?.v?.aAU) continue;
      const ri = +o.sci.v.aAU, Pi = (+o.sci.v.yearEarthDays || 365.25 * ri ** 1.5) * 24 / dayH;
      const seed = [...o.id].reduce((a, ch) => a + ch.charCodeAt(0), 0) % 360 * D;
      const Li = L0 + seed + TAU * (tAbs / Pi - tAbs / P0);
      const x = ri * Math.cos(Li) - r0 * Math.cos(L0), y = ri * Math.sin(Li) - r0 * Math.sin(L0), dist = Math.hypot(x, y) || 1e-3;
      const lam = Math.atan2(y, x), mag = -3.5 + 5 * Math.log10(ri * dist) - 2.5 * Math.log10(Math.max(0.05, ((+o.sci.v.radiusKm || 6371) / 6371) ** 2));
      objs.push(place({ kind: 'planet', id: 'pl:' + o.id, name: o.name, mag, color: o.color || '#ffd9a0' }, lam, 0));
    }
  }
  ctx.objs = objs;
  // how dark it is: the sun's height
  ctx.sunAlt = sun.alt;
  ctx.dark = sun.alt < -18 * D ? 1 : sun.alt > 0 ? 0 : -sun.alt / (18 * D);
  return ctx;
}

// the north (and south) pole of the sky, and the bright star nearest each
export function poleStars(b, ctx) {
  const stars = ctx.objs.filter(o => (o.kind === 'star' || o.kind === 'system') && o.mag < 4.5);
  const near = sgn => { let best = null; for (const o of stars) { const d = Math.PI / 2 - sgn * o.dec; if (!best || d < best.d) best = { o, d }; } return best; };
  return { north: near(1), south: near(-1) };
}

// rises and sets: whether it ever does at this latitude, and when (fraction of the day, ignoring the sun's slow drift)
export function riseSet(o, ctx) {
  const L = ctx.lat, dec = o.dec;
  if (ctx.free && (o.kind === 'star' || o.kind === 'system') && skySet(ctx.b).still) return { status: o.alt > 0 ? 'always' : 'never' };
  const x = -Math.tan(L) * Math.tan(dec);
  if (x <= -1) return { status: 'always' };
  if (x >= 1) return { status: 'never' };
  const H0 = Math.acos(x);
  // hour angle = lst - ra; lst = sunRA + 2π·hr − π (the sun's own day)
  const lstRate = ctx.free && (o.kind === 'star' || o.kind === 'system') ? 24 / Math.max(0.1, +skySet(ctx.b).turnHours || 24) : 1;
  const hrFor = H => { const lst = o.ra + H, base = ctx.free && (o.kind === 'star' || o.kind === 'system') ? lst - ctx.lst : lst - (ctx.sunEq.ra + TAU * ctx.hr - Math.PI); return ((ctx.hr + wrap(base) / TAU / lstRate) % 1 + 1) % 1; };
  return { status: 'rises', rise: hrFor(-H0), transit: hrFor(0), set: hrFor(H0), hours: 2 * H0 / TAU * 24 / lstRate };
}

// when in the year a fixed star stands highest at midnight
export function bestSeason(b, o, year) {
  const N = yearInfo(b).len(year); let best = null;
  for (let k = 0; k < 120; k++) {
    const doy = Math.floor(k / 120 * N), ctx = skyAt(b, { year, doy, hr: 0 }), q = ctx.objs.find(x => x.id === o.id);
    if (q && (!best || q.alt > best.alt)) best = { doy, alt: q.alt };
  }
  return best;
}

// the constellations the sun passes through over the year
export function zodiac(b, year = 1) {
  const cz = skyData(), s = skySet(b), N = yearInfo(b).len(year), c = climateOf(b), ms = c.midsummer ?? 0.47, lam0 = (+s.equinoxLon || 0) * D;
  const stars = Object.fromEntries(fixedStars(b).map(o => [o.id, o]));
  const cons = cz.constellations.map(k => ({ k, pts: [...new Set((k.lines || []).flat())].map(id => stars[id]).filter(Boolean) })).filter(x => x.pts.length);
  if (!cons.length) return [];
  const runs = [];
  for (let d = 0; d < N; d++) {
    const lon = lam0 + Math.PI / 2 + TAU * ((d + 0.5) / N - ms);
    let best = null; for (const x of cons) for (const p of x.pts) { const a = angBetween(lon, 0, p.lon, p.lat); if (a < 18 * D && (!best || a < best.a)) best = { a, k: x.k }; }
    const last = runs[runs.length - 1];
    if (best && last?.con === best.k && last.to === d - 1) last.to = d; else if (best) runs.push({ con: best.k, from: d, to: d });
  }
  // join a run that wraps over new year
  if (runs.length > 1 && runs[0].from === 0 && runs[runs.length - 1].to === N - 1 && runs[0].con === runs[runs.length - 1].con) { runs[runs.length - 1].to = N + runs[0].to; runs.shift(); }
  return runs.filter(r => r.to - r.from >= 2);
}

// ---------- festivals set by the sky ----------
export const SKY_RULES = { summer: ['Longest day (northern midsummer)', 0], autumn: ['Autumn equinox (north)', 0.25], winter: ['Shortest day (northern midwinter)', 0.5], spring: ['Spring equinox (north)', 0.75] };
export function skyFestivalDoy(b, year, rule) {
  const N = yearInfo(b).len(year), ms = climateOf(b).midsummer ?? 0.47;
  if (SKY_RULES[rule.sky]) return Math.floor((((ms + SKY_RULES[rule.sky][1]) % 1) + 1) % 1 * N);
  if (rule.sky === 'enter') { const r = zodiac(b, year).find(x => x.con.id === rule.conId); return r ? r.from % N : null; }
  return null;
}
export function isSkyFestivalDay(cal, d, rule) {
  const b = bodyForCalendar(cal); if (!b?.sci?.v) return false;
  const own = calendarFor(b) || cal, od = own === cal ? d : convertDate(d, cal, own);
  const doy = dayIndex(od, own) - daysBeforeYear(own, +od.year);
  return doy === skyFestivalDoy(b, +od.year, rule);
}
export const constellationsFor = cultureId => skyData().constellations.filter(k => !cultureId || k.cultureId === cultureId);
// a quick fact for star stats used elsewhere
export const lumOf = st => starStats(st).lum;
