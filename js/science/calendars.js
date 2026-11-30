// Calendar versions: Yours, Merged (yours, kept in step with the orbit) and Scientific (built from the orbit and moons).
// A calendar keeps your own design in cal.yours; switching version rebuilds cal.months / cal.leap from it.
// Every date is really a day number, so switching only relabels dates; nothing moves in time.
import * as E from './engine.js';
import { W, save, dayIndex, fromDayIndex, relabelDates, monthDays } from '../store.js';
import { worldFacts, moonFacts, orbitChildren, WORLDISH } from './panel.js';

export const VERSIONS = { yours: 'Yours', merged: 'Merged', science: 'Scientific' };
export const versionOf = cal => cal.version || 'yours';
const yoursOf = cal => cal.yours || { months: cal.months, leap: cal.leap || null };
const clone = x => JSON.parse(JSON.stringify(x));
const ORD = ['First', 'Second', 'Third', 'Fourth', 'Fifth', 'Sixth', 'Seventh', 'Eighth', 'Ninth', 'Tenth', 'Eleventh', 'Twelfth', 'Thirteenth', 'Fourteenth', 'Fifteenth', 'Sixteenth'];

// the planet a calendar belongs to, and what its orbit says
export function orbitFor(cal) {
  const w = W(), id = cal.planetId; if (!id) return { why: 'This calendar isn’t tied to a planet. Pick its planet above.' };
  const b = (w.cosmos?.bodies || []).find(x => x.entryId === id && WORLDISH.includes(x.kind));
  if (!b) return { why: 'Its planet isn’t in the Cosmos star chart yet, so there’s no orbit to work from.' };
  if (!b.sci?.v) return { body: b, why: `Open ${b.name}’s 🔭 Science panel in the Cosmos once to set up its orbit.` };
  const F = worldFacts(b);
  if (F.mode === 'free') return { body: b, why: `${b.name} is in Free mode (physics off), so there’s no orbit to follow.` };
  if (b.sci.v.locked) return { body: b, why: `${b.name} is tidally locked: it has no days to count a year in.` };
  const year = +b.sci.v.yearLocalDays;
  if (!(year > 1)) return { body: b, why: 'Its year is too short to build a calendar from.' };
  const moons = orbitChildren(b).filter(x => WORLDISH.includes(x.kind)).map(mn => ({ b: mn, month: moonFacts(mn, b).synodicLocal })).filter(x => x.month > 1 && x.month < year);
  return { body: b, year, moons, dayHours: +b.sci.v.dayHours || 24 };
}

// leap rules for an orbit, and the one chosen (or the simplest good one)
export const leapOptions = year => E.leapRules(year).rules;
export function leapRuleFor(year, cfg = {}) {
  const opts = leapOptions(year); if (!opts.length) return null;
  return opts.find(o => o.k === +cfg.k && o.n === +cfg.n) || opts[0];
}
const shortText = r => r.text.replace(/^\d+ days, with /, '');
// Merged: your months and names, with extra days and leap days so festivals stay in their seasons
export function buildMerged(cal, orbit, cfg = {}) {
  const y = yoursOf(cal), months = clone(y.months).filter(m => !m.leapOnly);
  const real = months.filter(m => !m.inter);
  const rule0 = leapRuleFor(orbit.year, cfg.leap || {});
  const base = months.reduce((a, m) => a + (+m.days || 0), 0), W0 = rule0 ? rule0.base : Math.round(orbit.year), extra = W0 - base;
  const at = Math.min(real.length - 1, Math.max(0, +cfg.month || 0)), idxOf = i => months.indexOf(real[i]);
  const notes = [];
  if (extra > 0) {
    if (cfg.where === 'spread') { for (let i = 0; i < extra; i++) real[i % real.length].days = +real[i % real.length].days + 1; notes.push(`${extra} extra day${extra === 1 ? '' : 's'} spread one per month from ${real[0].name}`); }
    else if (cfg.where === 'inter') { months.splice(idxOf(at) + 1, 0, { name: cfg.name || 'The Turning Days', days: extra, inter: true }); notes.push(`${extra} named day${extra === 1 ? '' : 's'}, “${cfg.name || 'The Turning Days'}”, after ${real[at].name}`); }
    else { real[at].days = +real[at].days + extra; notes.push(`${extra} extra day${extra === 1 ? '' : 's'} added to the end of ${real[at].name}`); }
  } else if (extra < 0) {
    let left = -extra;
    if (cfg.where === 'spread') { for (let i = 0; left > 0 && i < 10000; i++) { const m = real[i % real.length]; if (+m.days > 1) { m.days--; left--; } } notes.push(`${-extra} day${extra === -1 ? '' : 's'} taken out, one per month`); }
    else { for (let i = 0; left > 0 && i < real.length; i++) { const m = real[(at + i) % real.length], take = Math.min(left, +m.days - 1); m.days -= take; left -= take; } notes.push(`${-extra} day${extra === -1 ? '' : 's'} taken out of ${real[at].name}`); }
  }
  const leap = addLeap(months, orbit.year, cfg, real, idxOf, notes);
  return { months, leap, notes };
}
function addLeap(months, year, cfg, real, idxOf, notes) {
  const rule = leapRuleFor(year, cfg.leap || {}); if (!rule) return null;
  const lm = Math.min(real.length - 1, Math.max(0, cfg.leapMonth ?? real.length - 1));
  let mi;
  // a dropped day comes out of a month; an added one can be its own named day
  if (cfg.leapWhere === 'inter' && rule.k > 0) { months.splice(idxOf(lm) + 1, 0, { name: cfg.leapName || 'Leap Day', days: 0, inter: true, leapOnly: true }); mi = idxOf(lm) + 1; notes.push(`leap day${rule.k > 1 ? 's' : ''} as “${cfg.leapName || 'Leap Day'}” after ${real[lm].name}`); }
  else { mi = idxOf(lm); notes.push(rule.k > 0 ? `leap day${rule.k > 1 ? 's' : ''} at the end of ${real[lm].name}` : `the dropped day comes out of ${real[lm].name}`); }
  notes.push(shortText(rule));
  return { k: rule.k, n: rule.n, month: mi, off: +cfg.leapYear || 0 };
}

// Scientific: months follow the chosen moon (or split the year evenly), with leftover days at the year's end
export function buildScience(cal, orbit, cfg = {}) {
  const y = yoursOf(cal), names = y.months.filter(m => !m.inter).map(m => m.name);
  const rule0 = leapRuleFor(orbit.year, cfg.leap || {}), W0 = rule0 ? rule0.base : Math.round(orbit.year), notes = [];
  const moon = cfg.moon === 'none' ? null : (orbit.moons.find(m => m.b.id === cfg.moon) || orbit.moons[0]);
  let lens;
  if (moon) {
    const nm = Math.max(1, Math.floor(W0 / moon.month));
    lens = Array.from({ length: nm }, (_, i) => Math.round((i + 1) * moon.month) - Math.round(i * moon.month));
    notes.push(`${nm} months of ${E.fmt(moon.month, 2)} days, following ${moon.b.name}’s phases`);
  } else {
    const nm = names.length || 12;
    lens = Array.from({ length: nm }, (_, i) => Math.round((i + 1) * W0 / nm) - Math.round(i * W0 / nm));
    notes.push(`${nm} months sharing the ${W0}-day year evenly`);
  }
  const months = lens.map((d, i) => ({ name: names[i] || `${ORD[i] || `Month ${i + 1}`} ${moon ? 'Moon' : 'Month'}`, days: d }));
  const rest = W0 - lens.reduce((a, b) => a + b, 0);
  if (rest > 0) { months.push({ name: cfg.restName || 'Year’s End', days: rest, inter: true }); notes.push(`${rest} day${rest === 1 ? '' : 's'} of “${cfg.restName || 'Year’s End'}” after the last month`); }
  const real = months.filter(m => !m.inter), idxOf = i => months.indexOf(real[i]);
  const leap = addLeap(months, orbit.year, { leap: cfg.leap, leapWhere: 'inter', leapName: cfg.leapName || 'Leap Day', leapMonth: real.length - 1, leapYear: cfg.leapYear }, real, idxOf, notes);
  return { months, leap, notes };
}

export function buildVersion(cal, version, orbit) {
  if (version === 'yours') { const y = yoursOf(cal); return { months: clone(y.months), leap: y.leap ? clone(y.leap) : null, notes: [] }; }
  return version === 'merged' ? buildMerged(cal, orbit, cal.mergeCfg || {}) : buildScience(cal, orbit, cal.sciCfg || {});
}

// Switch a calendar to a version: rebuild its months, then relabel dates so everything stays on the same day.
// Returns how many dates were relabelled.
export function applyVersion(cal, version) {
  const orbit = version === 'yours' ? null : orbitFor(cal);
  if (version !== 'yours' && orbit.why) return { error: orbit.why };
  const w = W(), isMain = cal === w.calendar || cal.id === 'main';
  if (!cal.yours) cal.yours = { months: clone(cal.months), leap: cal.leap ? clone(cal.leap) : null };
  const before = clone({ months: cal.months, leap: cal.leap || null, eras: cal.eras, weekdays: cal.weekdays, hoursPerDay: cal.hoursPerDay, current: cal.current, id: cal.id });
  const built = buildVersion(cal, version, orbit);
  cal.months = built.months; cal.leap = built.leap; cal.version = version;
  cal.versionYear = orbit?.year || null;
  let n = 0;
  if (isMain) {
    const ys = clone(w.yearly || []); // yearly days follow their month by name instead (below)
    n = relabelDates(before, cal);
    w.yearly = ys;
    if (cal.current) cal.current = fromDayIndex(dayIndex(before.current, before), cal);
  }
  remapYearly(before, cal);
  if (version === 'yours') delete cal.yours;
  save();
  return { n, notes: built.notes };
}
// days marked every year follow their month by name, since months can be added or removed between versions
function remapYearly(before, after) {
  for (const y of W().yearly || []) {
    if ((y.cal || 'main') !== (after.id || 'main')) continue;
    const name = before.months[+y.month]?.name, i = after.months.findIndex(m => m.name === name);
    if (i >= 0) y.month = i; else y.month = Math.min(+y.month, after.months.length - 1);
    y.day = Math.max(1, Math.min(+y.day, Math.max(1, +after.months[y.month]?.days || 1)));
  }
}

// has the orbit changed since this version was built?
export const outOfDate = cal => versionOf(cal) !== 'yours' && cal.versionYear && (() => { const o = orbitFor(cal); return !o.why && Math.abs(o.year - cal.versionYear) > 1e-6; })();

// the next few years, for previews: length and whether a leap day falls in it
export function previewYears(def, from = 1, count = 8) {
  const c = { months: def.months, leap: def.leap };
  return Array.from({ length: count }, (_, i) => {
    const y = from + i, len = def.months.reduce((a, m, j) => a + monthDays(c, y, j), 0);
    return { year: y, len, leap: def.leap ? monthDays(c, y, def.leap.month) !== (+def.months[def.leap.month]?.days || 0) : false };
  });
}
