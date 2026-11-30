// Tides and moons: tide heights from a planet's moons and sun, moon phases, eclipses and alignments.
// Time is measured in the planet's own days (t = 0 at the start of its calendar's year 1).
// Each body raises two bulges, so a coast sees two high tides as the planet turns under each one. The pull of a
// body falls with the cube of its distance (mass ÷ distance³), which is why the Moon beats the much bigger Sun on Earth.
import * as E from './engine.js';
import { orbitAt } from './climate.js';
import { worldFacts, orbitChildren, moonFacts, centreOf, ensureSci, WORLDISH, calendarFor } from './panel.js';
import { bodyForCalendar, seasonsOf, seasonShift } from './climateData.js';
import { W, dayIndex, yearDays, convertDate } from '../store.js';

const TAU = Math.PI * 2, DEG = Math.PI / 180;
// Earth's Moon gives an open-sea equilibrium tide of about ±0.27 m; real coasts amplify it. With the default coast
// factor an Earth-like world gets springs of roughly 2.5 m and neaps of about 1 m.
const UNIT_M = 0.85;

export const PHASES = [['🌑', 'New moon'], ['🌒', 'Waxing crescent'], ['🌓', 'First quarter'], ['🌔', 'Waxing gibbous'], ['🌕', 'Full moon'], ['🌖', 'Waning gibbous'], ['🌗', 'Last quarter'], ['🌘', 'Waning crescent']];

export function tideSettings(b) {
  ensureSci(b);
  const t = b.sci.tides = b.sci.tides || {};
  if (t.coast == null) t.coast = 1;
  if (t.mean == null) t.mean = 0;
  if (!t.free) t.free = { perDay: 2, range: 2.5, cycle: 14.8 };
  return t;
}

// everything the sums need, in planet days
export function tideModel(b) {
  const F = worldFacts(b), v = b.sci.v, set = tideSettings(b);
  const dayH = v.locked ? 24 : (+v.dayHours || 24);
  const Y = (+v.yearEarthDays || E.YEAR_DAYS) * 24 / dayH; // year in its own days
  const cen = F.centre || centreOf(b);
  const mPlanet = +v.massEarth || 1, rPlanet = +v.radiusKm || E.EARTH.r;
  // forcing of our Moon on Earth, for scale
  const moonRef = (E.MOON.m / E.EARTH.m) / (E.MOON.d ** 3);
  const sunMassE = (cen.mass || 1) * E.SUN.m / E.EARTH.m, aKm = (+v.aAU || 1) * E.AU / 1000;
  const moons = orbitChildren(b).filter(x => WORLDISH.includes(x.kind)).map(mn => {
    ensureSci(mn); const mf = moonFacts(mn, b), mv = mn.sci.v;
    const P = (+mv.periodDays || 27.32) * 24 / dayH; // sidereal month in its own days
    const syn = 1 / (1 / P - 1 / Y);
    return { b: mn, name: mn.name, P, syn, d: +mv.distKm || E.MOON.d, e: Math.min(0.5, +mv.ecc || 0.05), incl: mv.incl ?? 5, full0: +mv.fullDay || 0,
      force: ((+mv.massEarth || 0.0123) / (+mv.distKm || E.MOON.d) ** 3) / moonRef, deg: mf.moonDeg || 0.5, sunDeg: mf.sunDeg || 0.5,
      parallax: Math.asin(Math.min(1, rPlanet / (+mv.distKm || E.MOON.d))) / DEG };
  });
  const sunForce = v.locked ? 0 : (sunMassE / aKm ** 3) / moonRef * mPlanet ** 0; // a locked world's sun bulge never moves
  return { b, dayH, Y, e: +v.ecc || 0, closest: b.sci.climate?.closest ?? 0, moons, sunForce, locked: !!v.locked, set, mode: E.modeOf(b, W()) };
}

// where the sun and each moon sit (longitude, radians) at time t
const sunLon = (M, t) => TAU * t / M.Y;
function moonLon(M, m, t) {
  // a full moon (opposite the sun) at t = full0
  const l0 = sunLon(M, m.full0) + Math.PI - TAU * m.full0 / m.P;
  return l0 + TAU * t / m.P;
}
// phase 0 = new, 0.5 = full
export function moonPhase(M, m, t) {
  const ph = (((moonLon(M, m, t) - sunLon(M, t)) / TAU) % 1 + 1) % 1;
  return { ph, lit: (1 - Math.cos(ph * TAU)) / 2, icon: PHASES[Math.round(ph * 8) % 8][0], name: PHASES[Math.round(ph * 8) % 8][1] };
}

// tide height (metres, relative to mean sea level) at time t (planet days; the fraction is the time of day)
export function tideAt(M, t) {
  const S = M.set, k = UNIT_M * (S.coast ?? 1);
  if (M.mode === 'free') {
    const f = S.free; return S.mean + (f.range / 2) * (0.7 + 0.3 * Math.cos(TAU * t / Math.max(0.5, f.cycle))) * Math.cos(TAU * t * f.perDay);
  }
  const rot = TAU * t * (1 + 1 / M.Y); // the planet's turn against the stars
  let h = 0;
  if (M.sunForce) {
    const { r } = orbitAt((t / M.Y) % 1, M.e, M.closest);
    h += k * M.sunForce / r ** 3 * Math.cos(2 * (rot - sunLon(M, t)));
  }
  for (const m of M.moons) {
    const dist = 1 - m.e * Math.cos(TAU * t / m.P); // closer moons pull harder
    h += k * m.force / dist ** 3 * Math.cos(2 * (rot - moonLon(M, m, t)));
  }
  return S.mean + h;
}

// the highs and lows during one planet day starting at t0
export function dayTides(M, t0) {
  const n = 144, out = [];
  let a = tideAt(M, t0 - 1 / n), b = tideAt(M, t0);
  for (let i = 1; i <= n; i++) {
    const t = t0 + i / n, c = tideAt(M, t);
    if (b > a && b >= c) out.push({ t: t - 1 / n, h: b, high: true });
    if (b < a && b <= c) out.push({ t: t - 1 / n, h: b, high: false });
    a = b; b = c;
  }
  return out;
}
export const timeOfDay = (M, t) => { const h = ((t % 1) + 1) % 1 * M.dayH; return `${String(Math.floor(h)).padStart(2, '0')}:${String(Math.floor((h % 1) * 60)).padStart(2, '0')}`; };

// the biggest and smallest tide ranges over a stretch of days
export function rangeOver(M, t0, days) {
  let hi = -1e9, lo = 1e9;
  for (let t = t0; t < t0 + days; t += 1 / 48) { const h = tideAt(M, t); if (h > hi) hi = h; if (h < lo) lo = h; }
  return { hi, lo };
}

// sky events between t0 and t1: new and full moons, eclipses, moons lining up, king tides
export function skyEvents(M, t0, t1, { phases = true } = {}) {
  const out = [];
  for (const m of M.moons) {
    const step = Math.min(0.25, m.syn / 40);
    let prev = moonPhase(M, m, t0).ph;
    for (let t = t0 + step; t <= t1; t += step) {
      const p = moonPhase(M, m, t).ph;
      const crossed = x => (prev < x && p >= x) || (x === 0 && p < prev);
      for (const [x, kind] of [[0, 'new'], [0.5, 'full']]) {
        if (!crossed(x)) continue;
        // refine
        let a = t - step, b = t; for (let i = 0; i < 20; i++) { const mid = (a + b) / 2, pm = moonPhase(M, m, mid).ph; const before = x === 0 ? pm > 0.5 : pm < 0.5; if (before) a = mid; else b = mid; }
        const te = (a + b) / 2;
        if (phases) out.push({ t: te, kind, moon: m, icon: kind === 'full' ? '🌕' : '🌑', title: `${kind === 'full' ? 'Full' : 'New'} moon · ${m.name}` });
        // eclipses: the moon must also be near the planet's orbital plane (its "node")
        const beta = Math.abs(Math.asin(Math.sin(m.incl * DEG) * Math.sin(moonLon(M, m, te) - (m.b.sci.v.nodeDeg || 0) * DEG)) / DEG);
        const reach = m.parallax + m.deg / 2 + (kind === 'new' ? m.sunDeg / 2 : -m.sunDeg / 2 + m.parallax * 0.4);
        if (!M.locked && beta < reach) {
          const total = kind === 'new' ? (m.deg >= m.sunDeg ? 'total' : 'annular') : (beta < reach * 0.45 ? 'total' : 'partial');
          out.push({ t: te, kind: kind === 'new' ? 'solar' : 'lunar', moon: m, icon: kind === 'new' ? '🌘' : '🔴', notable: true,
            title: kind === 'new' ? `${total === 'total' ? 'Total' : 'Annular'} eclipse of the sun by ${m.name}` : `${total === 'total' ? 'Total' : 'Partial'} eclipse of ${m.name}`,
            note: kind === 'new' ? 'Seen along a narrow track on the planet' : 'Seen from the whole night side' });
        }
      }
      prev = p;
    }
  }
  // all moons full within a day of each other
  if (M.moons.length > 1) {
    const fulls = out.filter(e => e.kind === 'full');
    for (const f of fulls.filter(e => e.moon === M.moons[0])) {
      if (M.moons.slice(1).every(m => fulls.some(g => g.moon === m && Math.abs(g.t - f.t) < 1)))
        out.push({ t: f.t, kind: 'conjunction', icon: '✨', notable: true, title: `Great conjunction: ${M.moons.length === 2 ? 'both' : 'all ' + M.moons.length} moons full together`, note: 'And the year’s highest tides around it' });
    }
  }
  return out.sort((a, b) => a.t - b.t);
}

// ---------- for the Timeline, day window and GM Screen ----------
const modelCache = new Map();
function modelFor(cal) {
  const b = bodyForCalendar(cal); if (!b?.sci?.v) return null;
  const key = JSON.stringify([b.id, b.sci, (W().cosmos?.bodies || []).filter(x => x.kind === 'moon').map(x => x.sci?.v)]);
  if (!modelCache.has(key)) { if (modelCache.size > 10) modelCache.clear(); const M = tideModel(b); modelCache.set(key, M); }
  const M = modelCache.get(key);
  return M.moons.length || M.sunForce ? { b, M, own: calendarFor(b) || cal } : null;
}
// the planet's own day number for a date shown in some calendar
const tOf = (x, cal, d) => { const od = x.own === cal ? d : convertDate(d, cal, x.own); return dayIndex(od, x.own); };
// moons, tides and sky events on one day
export function skyOn(cal, d) {
  const x = modelFor(cal); if (!x) return null;
  const t = tOf(x, cal, d), M = x.M;
  return { body: x.b, moons: M.moons.map(m => { const p = moonPhase(M, m, t + 0.5); return { moon: m.name, phase: p.name, icon: p.icon, lit: p.lit }; }), tides: dayTides(M, t), events: skyEvents(M, t, t + 1), M };
}
// which days of a month have new/full moons or eclipses (for the month grid): { dayNumber: icon }
export function monthMarks(cal, year, month, len) {
  const x = modelFor(cal); if (!x?.M.moons.length) return {};
  const t0 = tOf(x, cal, { year, month, day: 1 }), out = {};
  for (const e of skyEvents(x.M, t0, t0 + len)) {
    if (e.kind !== 'full' && e.kind !== 'new' && !e.notable) continue;
    if (!e.notable && e.moon !== x.M.moons[0]) continue;
    const day = Math.floor(e.t - t0) + 1; if (!out[day] || e.notable) out[day] = e.icon;
  }
  return out;
}
// a festival that moves with the moon: { moonId, phase: 'full'|'new', n (1st, 2nd…), after: { season } | { month, day } }
// returns the day (1-based) and month of the festival in `year` of calendar `cal`, or null
export function moonFestival(cal, year, rule) {
  const x = modelFor(cal); if (!x) return null;
  const M = x.M, m = M.moons.find(q => q.b.id === rule.moonId) || M.moons[0]; if (!m) return null;
  let start = tOf(x, cal, { year, month: 0, day: 1 });
  if (rule.after?.season != null) {
    const s = seasonsOf(x.b).find(q => q.name === rule.after.season);
    if (s) start += ((s.start + seasonShift(x.b, x.b.sci.climate?.lat ?? 45)) % 1) * yearDays(x.own, year);
  } else if (rule.after?.month != null) start = tOf(x, cal, { year, month: +rule.after.month, day: +rule.after.day || 1 });
  const evs = skyEvents(M, start, start + m.syn * ((+rule.n || 1) + 1)).filter(e => e.moon === m && e.kind === (rule.phase || 'full'));
  const e = evs[(+rule.n || 1) - 1]; if (!e) return null;
  return Math.floor(e.t);
}

export function isMoonFestivalDay(cal, d, rule) {
  const x = modelFor(cal); if (!x) return false;
  const t = moonFestival(cal, +d.year, rule);
  return t != null && t === tOf(x, cal, d);
}
export const moonsOfCalendar = cal => modelFor(cal)?.M.moons.map(m => ({ id: m.b.id, name: m.name })) || [];
