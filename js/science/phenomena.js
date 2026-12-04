// Weather events and disasters on a world: natural ones on their real scales, fantasy ones, and your own kinds.
// Each lives in w.phenomena, anchored to its world's surface (latitude and longitude), so it turns with the planet.
// It can stay put, drift round the world with the winds, or travel along a path you draw.
// Times are in the world's own year (the climate page's year and day), so the globe, the forecast and the
// Timeline all agree.
import { W, uid, save, getEntry, newEntry, convertDate, fromDayIndex, dayIndex, daysBeforeYear, formatDate } from '../store.js';
import { calendarFor } from './panel.js';
import { yearInfo } from './climateData.js';

const lvl = (labels, unit = '') => labels.map((l, i) => ({ v: i, l }));
// severity scales. num: a number with a range; steps: named levels
export const KINDS = {
  // ---- natural ----
  cyclone: { group: 'natural', name: 'Tropical cyclone', icon: '🌀', color: '#7fb2e5', radius: 300, move: 'path', scale: { label: 'Category', steps: ['Category 1 (gales 90–125 km/h)', 'Category 2 (125–164 km/h)', 'Category 3 (165–224 km/h, severe)', 'Category 4 (225–279 km/h)', 'Category 5 (280 km/h and over)'] }, weather: { storm: true }, hint: 'Also called a hurricane or typhoon. Forms over warm sea in late summer and curves away from the equator.' },
  tornado: { group: 'natural', name: 'Tornado', icon: '🌪️', color: '#9aa6b8', radius: 2, move: 'path', scale: { label: 'Enhanced Fujita', steps: ['EF0 (105–137 km/h)', 'EF1 (138–177)', 'EF2 (178–217)', 'EF3 (218–266)', 'EF4 (267–322)', 'EF5 (over 322 km/h)'] }, weather: { storm: true } },
  thunder: { group: 'natural', name: 'Severe thunderstorm', icon: '⛈️', color: '#5b6b8a', radius: 40, move: 'circulate', scale: { label: 'Severity', steps: ['Strong', 'Severe', 'Very dangerous'] }, weather: { storm: true } },
  tsunami: { group: 'natural', name: 'Tsunami', icon: '🌊', color: '#3f7fbf', radius: 150, move: 'still', scale: { label: 'Wave height', num: { min: 0.5, max: 300, step: 0.5, unit: 'm', def: 8 } }, hint: 'Usually from an undersea earthquake, landslide or eruption.' },
  quake: { group: 'natural', name: 'Earthquake', icon: '🫨', color: '#b08a5a', radius: 200, move: 'still', scale: { label: 'Magnitude', num: { min: 3, max: 10.5, step: 0.1, unit: 'Mw', def: 7 } }, hint: 'Shaking is felt far beyond the fault; big offshore ones can raise a tsunami.' },
  volcano: { group: 'natural', name: 'Volcanic eruption', icon: '🌋', color: '#c0503a', radius: 60, move: 'still', scale: { label: 'Volcanic Explosivity Index', steps: ['VEI 0 (lava flows, no blast)', 'VEI 1 (gentle)', 'VEI 2 (explosive)', 'VEI 3 (severe)', 'VEI 4 (cataclysmic)', 'VEI 5 (paroxysmal)', 'VEI 6 (colossal: cools the world for a year or two)', 'VEI 7 (super-colossal)', 'VEI 8 (supervolcano)'] } },
  heatwave: { group: 'natural', name: 'Heatwave', icon: '🥵', color: '#e0703a', radius: 600, move: 'still', scale: { label: 'Hotter than normal', num: { min: 2, max: 25, step: 0.5, unit: '°C', def: 8 } }, weather: { dT: +1, dry: true } },
  coldsnap: { group: 'natural', name: 'Cold snap', icon: '🥶', color: '#7fc8ff', radius: 600, move: 'still', scale: { label: 'Colder than normal', num: { min: 2, max: 30, step: 0.5, unit: '°C', def: 10 } }, weather: { dT: -1 } },
  drought: { group: 'natural', name: 'Drought', icon: '🏜️', color: '#c9a36b', radius: 800, move: 'still', scale: { label: 'Drought level', steps: ['D0 Abnormally dry', 'D1 Moderate', 'D2 Severe', 'D3 Extreme', 'D4 Exceptional'] }, weather: { dry: true } },
  flood: { group: 'natural', name: 'Flood', icon: '💧', color: '#4b8fd0', radius: 80, move: 'still', scale: { label: 'Water depth', num: { min: 0.2, max: 30, step: 0.1, unit: 'm', def: 2 } }, weather: { wet: true } },
  landslide: { group: 'natural', name: 'Landslide or mudslide', icon: '🪨', color: '#8a6f55', radius: 5, move: 'still', scale: { label: 'Size', steps: ['Small (a road blocked)', 'Medium (a hillside)', 'Large (a village buried)', 'Huge (a valley dammed)'] } },
  wildfire: { group: 'natural', name: 'Wildfire', icon: '🔥', color: '#e2552d', radius: 50, move: 'circulate', scale: { label: 'Fire danger', steps: ['Moderate', 'High', 'Extreme', 'Catastrophic'] }, weather: { dTfix: +3, dry: true } },
  blizzard: { group: 'natural', name: 'Blizzard', icon: '❄️', color: '#e8f1ff', radius: 400, move: 'circulate', scale: { label: 'Snow', num: { min: 10, max: 300, step: 5, unit: 'cm', def: 60 } }, weather: { storm: true, dTfix: -8 } },
  icestorm: { group: 'natural', name: 'Ice storm', icon: '🧊', color: '#bfe3f5', radius: 250, move: 'circulate', scale: { label: 'Ice accumulation index', steps: ['0', '1', '2 (trees and lines damaged)', '3', '4 (widespread outages)', '5 (catastrophic)'] }, weather: { storm: true } },
  dust: { group: 'natural', name: 'Dust or sand storm', icon: '🌫️', color: '#c8a66a', radius: 300, move: 'circulate', scale: { label: 'Visibility', num: { min: 1, max: 1000, step: 1, unit: 'm', def: 50 } }, weather: { dry: true } },
  hail: { group: 'natural', name: 'Hailstorm', icon: '🌨️', color: '#cfd8e3', radius: 20, move: 'circulate', scale: { label: 'Hailstones', num: { min: 0.5, max: 20, step: 0.5, unit: 'cm', def: 4 } }, weather: { storm: true } },
  // ---- fantasy ----
  manastorm: { group: 'fantasy', name: 'Mana storm', icon: '🌌', color: '#b06bff', radius: 120, move: 'circulate', scale: { label: 'Intensity', steps: ['Flickering', 'Surging', 'Raging', 'Cataclysmic'] }, weather: { storm: true, tint: [176, 107, 255] }, hint: 'Wild magic made weather. Its own temperature, odd rain, surges when spells are cast.' },
  deadmagic: { group: 'fantasy', name: 'Dead-magic zone', icon: '⭕', color: '#7d7d86', radius: 40, move: 'still', scale: { label: 'Strength', steps: ['Spells weaken', 'Spells fail', 'Magic items sleep too'] }, weather: { dry: true, tint: [130, 130, 140] } },
  rift: { group: 'fantasy', name: 'Planar breach', icon: '🕳️', color: '#ff6b9a', radius: 60, move: 'still', scale: { label: 'Size', steps: ['A crack', 'A tear', 'A gate', 'A wound in the world'] }, weather: { tint: [255, 107, 154] }, hint: 'The weather of the plane on the other side leaks through.' },
  blight: { group: 'fantasy', name: 'Blight', icon: '☠️', color: '#7a8a4a', radius: 100, move: 'still', scale: { label: 'Severity', steps: ['Wilting', 'Withering', 'Dead land', 'Spreading rot'] }, weather: { dTfix: -2, tint: [110, 120, 70] } },
  feybloom: { group: 'fantasy', name: 'Fey bloom', icon: '🌸', color: '#ff9ad5', radius: 80, move: 'still', scale: { label: 'Strength', steps: ['A touch of spring', 'Endless spring', 'Wild growth overnight'] }, weather: { tint: [255, 154, 213] } },
  eternalwinter: { group: 'fantasy', name: 'Eternal winter', icon: '🏔️', color: '#dff3ff', radius: 300, move: 'still', scale: { label: 'Cold', num: { min: 5, max: 60, step: 1, unit: '°C colder', def: 25 } }, weather: { dT: -1 } },
  endlesssummer: { group: 'fantasy', name: 'Endless summer', icon: '☀️', color: '#ffd27a', radius: 300, move: 'still', scale: { label: 'Heat', num: { min: 5, max: 40, step: 1, unit: '°C hotter', def: 12 } }, weather: { dT: +1, dry: true } },
  elemental: { group: 'fantasy', name: 'Elemental surge', icon: '⚡', color: '#ffe066', radius: 100, move: 'circulate', scale: { label: 'Intensity', steps: ['Crackling', 'Raging', 'Unbound'] }, weather: { storm: true, tint: [255, 224, 102] } },
  omen: { group: 'fantasy', name: 'Celestial omen', icon: '🌠', color: '#9ad0ff', radius: 2000, move: 'still', scale: { label: 'Strength', steps: ['A sign', 'A wonder', 'The sky itself changes'] }, weather: { tint: [154, 208, 255] } },
};
export const SPELLS = ['Control Weather', 'Storm of Vengeance', 'Earthquake', 'Ice Storm', 'Sleet Storm', 'Call Lightning', 'Fire Storm', 'Meteor Swarm', 'Control Water', 'Move Earth', 'Incendiary Cloud', 'Wall of Fire', 'Wind Wall', 'Fog Cloud', 'Gust of Wind'];
export const ENDS = { vanish: 'Disappear at the end', reverse: 'Go back along the path, and forth again', repeat: 'Start again from the beginning', loop: 'Join the end to the start (a loop)' };

export const list = (w = W()) => (w.phenomena ||= []);
export const kindsAll = (w = W()) => ({ ...KINDS, ...Object.fromEntries((w.phenomenonKinds || []).map(k => [k.id, { group: 'custom', move: 'still', radius: 100, ...k, scale: k.scale || { label: 'Strength', steps: ['Mild', 'Strong', 'Extreme'] } }])) });
export const kindOf = (p, w = W()) => kindsAll(w)[p.kind] || { name: 'Event', icon: '⚡', color: '#ccc', scale: { label: 'Strength', steps: ['—'] } };
export const severityText = (p, w = W()) => { const s = kindOf(p, w).scale; if (s.num) return `${p.severity ?? s.num.def} ${s.num.unit}`; return s.steps?.[Math.min(s.steps.length - 1, +p.severity || 0)] || ''; };
export const forBody = (b, w = W()) => list(w).filter(p => p.bodyId === b.id);

// ---------- where is it at a moment ----------
const D = Math.PI / 180;
const hav = (a, b) => { const dLat = (b[0] - a[0]) * D, dLon = (b[1] - a[1]) * D, s = Math.sin(dLat / 2) ** 2 + Math.cos(a[0] * D) * Math.cos(b[0] * D) * Math.sin(dLon / 2) ** 2; return 2 * Math.asin(Math.min(1, Math.sqrt(s))); }; // radians
// a point part-way along a great circle
function slerp(a, b, f) {
  const p = [a[0] * D, a[1] * D], q = [b[0] * D, b[1] * D], d = hav(a, b); if (d < 1e-9) return a;
  const A = Math.sin((1 - f) * d) / Math.sin(d), B = Math.sin(f * d) / Math.sin(d);
  const x = A * Math.cos(p[0]) * Math.cos(p[1]) + B * Math.cos(q[0]) * Math.cos(q[1]), y = A * Math.cos(p[0]) * Math.sin(p[1]) + B * Math.cos(q[0]) * Math.sin(q[1]), z = A * Math.sin(p[0]) + B * Math.sin(q[0]);
  return [Math.atan2(z, Math.hypot(x, y)) / D, Math.atan2(y, x) / D];
}
export function pathPoint(path, f) {
  if (path.length < 2) return path[0];
  const seg = path.slice(1).map((pt, i) => hav(path[i], pt)), total = seg.reduce((a, x) => a + x, 0) || 1;
  let goal = Math.max(0, Math.min(1, f)) * total;
  for (let i = 0; i < seg.length; i++) { if (goal <= seg[i] || i === seg.length - 1) return slerp(path[i], path[i + 1], seg[i] ? Math.min(1, goal / seg[i]) : 0); goal -= seg[i]; }
  return path.at(-1);
}
// days since it started, in the world's own days (yearLen: that world's days per year)
export const elapsed = (p, year, day, yearLen) => (year - p.start.year) * yearLen + (day - p.start.day);
export const lastsDays = p => p.permanent ? Infinity : Math.max(0.01, +p.days || 1);
// position at a moment, or null when it isn't happening
export function where(p, year, day, yearLen) {
  const t = elapsed(p, year, day, yearLen);
  if (t < 0 || t > lastsDays(p)) return null;
  const m = p.motion || { mode: 'still' };
  if (m.mode === 'circulate') { const lap = Math.max(0.1, +m.days || 10), dir = m.dir === 'west' ? -1 : 1; let lon = p.lon + dir * 360 * (t / lap); lon = ((lon + 180) % 360 + 360) % 360 - 180; return { lat: p.lat, lon, t }; }
  if (m.mode === 'path' && m.path?.length > 1) {
    const path = m.end === 'loop' ? [...m.path, m.path[0]] : m.path, trip = Math.max(0.05, +m.days || 3);
    let f = t / trip;
    if (f > 1) { if (m.end === 'vanish') return null; if (m.end === 'reverse') { const k = f % 2; f = k > 1 ? 2 - k : k; } else f = f % 1; }
    const [lat, lon] = pathPoint(path, f); return { lat, lon, t };
  }
  return { lat: p.lat, lon: p.lon, t };
}
// how strongly it's felt at a place (0…1): full inside its radius, fading over the next half radius
export function reach(p, at, lat, lon, radiusKmWorld) {
  const dKm = hav([at.lat, at.lon], [lat, lon]) * radiusKmWorld, r = Math.max(1, +p.radius || 50);
  return dKm <= r ? 1 : dKm >= r * 1.5 ? 0 : 1 - (dKm - r) / (r * 0.5);
}
// what it does to the weather at a place (used by the live weather and the forecast)
export function forcing(p, k, s) {
  const wx = k.weather || {}, sev = k.scale.num ? (p.severity ?? k.scale.num.def) : (+p.severity || 0) / Math.max(1, (k.scale.steps?.length || 2) - 1);
  const out = {};
  if (wx.storm) out.storm = 0.6 + 0.4 * Math.min(1, k.scale.num ? 1 : sev);
  if (wx.wet) out.wet = 1;
  if (wx.dry) out.dry = 1;
  if (wx.dT) out.dT = wx.dT * (k.scale.num ? sev : 3 + 10 * sev);
  if (wx.dTfix) out.dT = wx.dTfix;
  if (p.custom?.tempSet != null && p.custom.tempSet !== '') out.tempSet = +p.custom.tempSet;
  if (p.custom?.dT) out.dT = (out.dT || 0) + +p.custom.dT;
  if (wx.tint || p.custom?.tint) out.tint = p.custom?.tint || wx.tint;
  if (p.custom?.chaos) out.chaos = +p.custom.chaos / 100;
  for (const kk of Object.keys(out)) if (typeof out[kk] === 'number') out[kk] *= s;
  if (out.tint) out.tintK = 0.45 * s;
  return out;
}

// ---------- dates ----------
// a day of the world's own year → a date in its calendar (or "Day n")
export function dateText(b, year, day) {
  const cal = calendarFor(b); const n = Math.floor(day);
  if (!cal) return `Day ${n + 1}, year ${year}`;
  return formatDate(fromDayIndex(daysBeforeYear(cal, year) + n, cal), false, cal);
}
export function toMainDate(b, year, day) {
  const cal = calendarFor(b); if (!cal) return null;
  const d = fromDayIndex(daysBeforeYear(cal, year) + Math.floor(day), cal);
  return cal.id === 'main' || cal === W().calendar ? d : convertDate(d, cal, 'main');
}
// today in-world as a day of this world's year
export function todayOn(b) {
  const w = W(), cal = calendarFor(b), yi = yearInfo(b);
  if (!cal) return { year: 1, day: 0 };
  const cur = cal === w.calendar ? w.calendar.current : convertDate(w.calendar.current, 'main', cal);
  return { year: +cur.year, day: Math.max(0, Math.min(yi.len(+cur.year) - 1, dayIndex(cur, cal) - daysBeforeYear(cal, +cur.year))) };
}
// a date in any calendar → that world's year and day
export function dayOfDate(b, d, fromCal) {
  const own = calendarFor(b); if (!own || !d) return null;
  const od = (fromCal && fromCal !== own) ? convertDate(d, fromCal, own) : d;
  return { year: +od.year, day: dayIndex(od, own) - daysBeforeYear(own, +od.year) };
}
// events happening on a world on a day (for the day window and the GM Screen)
export function activeOn(b, year, day) {
  const N = yearInfo(b).len(year);
  return forBody(b).filter(p => where(p, year, day + 0.5, N));
}

// ---------- the Encyclopaedia and the Timeline ----------
export function syncEntry(p, b) {
  const w = W(), k = kindOf(p);
  let e = p.entryId && getEntry(p.entryId);
  if (!p.inCodex) { return; }
  if (!e) { e = newEntry('lore', p.name || k.name); p.entryId = e.id; }
  e.name = p.name || k.name;
  e.summary = `${k.icon} ${k.name}${severityText(p) ? `, ${severityText(p)}` : ''} on ${b.name}, from ${dateText(b, p.start.year, p.start.day)}${p.permanent ? ' (permanent)' : ` for ${+p.days || 1} day${+p.days === 1 ? '' : 's'}`}.`;
  e.body = p.notes || '';
  const fields = (e.fields || []).filter(f => !['Event', 'Severity', 'World', 'Began', 'Cause'].includes(f.k));
  e.fields = [{ k: 'Event', v: k.name }, { k: 'Severity', v: severityText(p) }, { k: 'World', v: b.name }, { k: 'Began', v: dateText(b, p.start.year, p.start.day) },
    ...(p.cause?.kind && p.cause.kind !== 'nature' ? [{ k: 'Cause', v: [p.cause.spell, p.cause.by && getEntry(p.cause.by) ? `@[${getEntry(p.cause.by).name}](${p.cause.by})` : ''].filter(Boolean).join(', cast by ') || p.cause.kind }] : []), ...fields];
  e.phenomenonId = p.id;
  if (b.entryId && !e.parentId) e.parentId = b.entryId;
  e.updated = Date.now();
}
export function syncTimeline(p, b) {
  const w = W(); p.eventIds = p.eventIds || [];
  w.events = w.events.filter(ev => !p.eventIds.includes(ev.id)); p.eventIds = [];
  if (!p.onTimeline) return;
  const k = kindOf(p), d0 = toMainDate(b, p.start.year, p.start.day); if (!d0) return;
  const link = p.entryId && getEntry(p.entryId) ? ` @[${getEntry(p.entryId).name}](${p.entryId})` : '';
  const a = { id: uid(), title: `${k.icon} ${p.name || k.name} begins`, date: d0, desc: `${severityText(p)} on ${b.name}.${link}`, entryIds: p.entryId ? [p.entryId] : [] };
  w.events.push(a); p.eventIds.push(a.id);
  if (!p.permanent) {
    const N = yearInfo(b).len(p.start.year), endDay = p.start.day + (+p.days || 1); const y = p.start.year + Math.floor(endDay / N), d1 = toMainDate(b, y, endDay % N);
    if (d1) { const z = { id: uid(), title: `${k.icon} ${p.name || k.name} ends`, date: d1, desc: `On ${b.name}.${link}`, entryIds: p.entryId ? [p.entryId] : [] }; w.events.push(z); p.eventIds.push(z.id); }
  }
}
export function saveEvent(p, b) { const L = list(); if (!L.includes(p)) L.push(p); syncEntry(p, b); syncTimeline(p, b); save(); }
export function removeEvent(p, { entry = false } = {}) {
  const w = W(); w.phenomena = list(w).filter(x => x !== p);
  w.events = w.events.filter(ev => !(p.eventIds || []).includes(ev.id));
  if (entry && p.entryId) { import('../store.js').then(S => S.deleteEntry(p.entryId)); }
  save();
}
export const blank = (b, kind, at) => { const k = KINDS[kind] || KINDS.cyclone; return { id: uid(), kind, name: '', bodyId: b.id, lat: at?.lat ?? 20, lon: at?.lon ?? 0, radius: k.radius, severity: k.scale.num ? k.scale.num.def : Math.min(2, (k.scale.steps?.length || 1) - 1), start: { year: at?.year ?? 1, day: at?.day ?? 0 }, days: 5, permanent: false, motion: { mode: k.move || 'still', days: k.move === 'circulate' ? 12 : 4, dir: 'east', path: [], end: 'vanish' }, cause: { kind: 'nature', spell: '', by: '' }, notes: '', inCodex: true, onTimeline: true, custom: {} }; };
