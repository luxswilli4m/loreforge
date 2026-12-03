// The 🔭 Science panel for planets, moons and stars in the Cosmos.
// Enter what you know; the engine works out the rest. Science / Guided / Free per world, with the world's default.
import * as E from './engine.js';
import { W, save, yearLength, uid } from '../store.js';
import { drawOrbit } from '../views/orbitView.js';
import { esc, openModal, closeModal, toast, confirmDialog, tipHTML, bindTips } from '../util.js';

export const WORLDISH = ['planet', 'gasgiant', 'dwarf', 'moon'];
export const hasScience = b => !!b && (WORLDISH.includes(b.kind) || b.kind === 'star');
const cz = () => W().cosmos;
const body = id => cz().bodies.find(b => b.id === id);
export const orbitParent = b => { const l = cz().links.find(l => l.kind === 'orbit' && l.b === b.id); return l ? body(l.a) : null; };
export const orbitChildren = b => cz().links.filter(l => l.kind === 'orbit' && l.a === b.id).map(l => body(l.b)).filter(Boolean);
const systemOf = b => (cz().systems || []).find(s => s.id === b.systemId);
const isStarLike = b => b && (b.kind === 'star' || b.kind === 'blackhole');
export const isMoonBody = b => { const p = orbitParent(b); return !!p && !isStarLike(p) && WORLDISH.includes(p.kind); };
export const calendarFor = b => { const w = W(); if (!b.entryId) return null; return [w.calendar, ...(w.calendars || [])].find(c => c.planetId === b.entryId) || null; };
const modeName = m => ({ science: '🔬 Science', guided: '🧭 Guided', free: '✨ Free' })[m];
const effMode = b => E.modeOf(b, W());

// ---------- reading a body's numbers ----------
export function starStats(s) {
  if (!s) return { mass: 1, lum: 1, radius: 1, temp: E.SUN.T, none: true };
  if (s.kind === 'blackhole') return { mass: +s.sci?.v?.massSun || 10, lum: 0, radius: 0, temp: 0 };
  ensureSci(s);
  if (effMode(s) !== 'free') E.solveStar(scoped(s));
  const v = s.sci.v;
  return { mass: +v.massSun || 1, lum: +v.lumSun || 0, radius: +v.radiusSun || 1, temp: +v.tempK || E.SUN.T };
}
// what a planet circles: one star, or both stars of a close pair together
export function centreOf(b) {
  const p = orbitParent(b), sy = systemOf(b), pair = sy?.pair;
  if (!isStarLike(p)) return { stars: [], mass: 1, lum: 1, none: true };
  const inPair = pair && [pair.a, pair.b].includes(p.id) && body(pair.a) && body(pair.b);
  const other = inPair ? body(pair.a === p.id ? pair.b : pair.a) : null;
  const sp = starStats(p);
  if (inPair && b.sci?.v?.around === 'pair') { const so = starStats(other); return { stars: [p, other], mass: sp.mass + so.mass, lum: sp.lum + so.lum, pair, both: true }; }
  return { stars: [p], mass: sp.mass, lum: sp.lum, pair: inPair ? pair : null, other, otherStats: other ? starStats(other) : null };
}
// in Guided mode, pinned values stay as typed; in Science mode nothing is pinned
const scoped = b => effMode(b) === 'guided' ? b.sci : { ...b.sci, over: {} };

export function ensureSci(b) {
  if (b.sci?.v) return b.sci;
  const v = {}, anchor = {};
  if (b.kind === 'star') { v.massSun = 1; anchor.star = 'massSun'; }
  else if (isMoonBody(b)) {
    const pr = orbitParent(b)?.sci?.v?.radiusKm || E.EARTH.r;
    Object.assign(v, { radiusKm: 1737.4, densityGcc: 3.34, distKm: Math.round(60.3 * pr), locked: true, tiltDeg: 6.7, ecc: 0.05 });
    Object.assign(anchor, { size: 'radiusKm', mass: 'densityGcc', orbit: 'distKm' });
  } else {
    const t = b.kind === 'gasgiant' ? E.TEMPLATES.giant : E.TEMPLATES.earth;
    Object.assign(v, t.v); if (b.kind === 'dwarf') Object.assign(v, { radiusKm: 1188, densityGcc: 1.85, dayHours: 153, tiltDeg: 120, ecc: 0.25 });
    Object.assign(anchor, { size: 'radiusKm', mass: 'densityGcc', orbit: 'aAU' });
    const cal = calendarFor(b);
    if (cal) { v.dayHours = +cal.hoursPerDay || 24; v.yearLocalDays = yearLength(cal); anchor.orbit = 'yearLocalDays'; }
    else { b.sci = { mode: '', v, anchor, over: {} }; const c = centreOf(b), hz = E.habitableZone(c.lum || 1); v.aAU = b.kind === 'gasgiant' ? 5.2 * Math.sqrt(c.lum || 1) : b.kind === 'dwarf' ? 39 * Math.sqrt(c.lum || 1) : hz.inner + 0.1 * (hz.outer - hz.inner); }
  }
  b.sci = { mode: '', v, anchor, over: {} };
  return b.sci;
}

// everything the panel shows for a world
export function worldFacts(b) {
  ensureSci(b);
  const mode = effMode(b), moon = isMoonBody(b), v = b.sci.v, parent = orbitParent(b);
  const out = { mode, moon, phys: {}, facts: [], warn: [], why: {} };
  if (mode === 'free') return out;
  if (moon) {
    const pv = parent ? ensureSci(parent).v : null;
    if (pv && effMode(parent) !== 'free') E.solveWorld(scoped(parent), { centralMassSun: centreOf(parent).mass }, false);
    out.phys = E.solveWorld(scoped(b), { planetMassEarth: +pv?.massEarth || 1 }, true);
  } else out.phys = E.solveWorld(scoped(b), { centralMassSun: centreOf(b).mass }, false);
  const r = +v.radiusKm, mE = +v.massEarth;
  // spin and shape
  if (!v.locked && +v.dayHours > 0) {
    const yearH = moon ? null : +v.yearEarthDays * 24;
    const sid = yearH ? E.siderealFromSolar(+v.dayHours, yearH) : +v.dayHours;
    out.sidereal = sid;
    const sp = E.spinShape(r, mE, sid);
    out.shape = sp;
    out.why.shape = `Spin against gravity: q = ω²R³ ÷ GM = ${E.fmt(sp.q, 4)}. A spinning world flattens by about that much (Earth: 0.0034).`;
    if (sp.q >= 1) out.warn.push(`At this size and mass, a ${E.fmt(sid)}-hour spin would fling the world apart.`);
    else if (sp.q > 0.3) out.warn.push('Spinning close to break-up: expect an extremely squashed, lens-shaped world.');
  }
  out.why.gravity = `Gravity = G × mass ÷ radius² → ${E.fmt(mE)} Earth masses on a ${E.fmt(r)} km radius = ${E.fmt(+v.gravityG)} g.`;
  out.escape = E.escapeVelocity(mE, r);
  if (!moon) {
    const c = centreOf(b), a = +v.aAU, e = +v.ecc || 0;
    out.centre = c;
    out.why.year = `Kepler's third law: year² = distance³ ÷ star mass → √(${E.fmt(a)}³ ÷ ${E.fmt(c.mass)}) = ${E.fmt(+v.yearEarthDays / E.YEAR_DAYS, 3)} Earth years = ${E.fmt(+v.yearEarthDays)} Earth days.`;
    if (c.none) out.warn.push('This world isn’t linked to a star by an orbit, so a Sun-like star is assumed. Connect it with an 🪐 Orbit to its star.');
    if (e > 0) out.swing = { peri: a * (1 - e), apo: a * (1 + e), ratio: ((1 + e) / (1 - e)) ** 2 };
    if (c.lum > 0) {
      out.hz = E.habitableZone(c.lum);
      out.temp = E.tempEstimate(c.lum, a);
      out.why.temp = `Starlight at ${E.fmt(a)} AU from a star ${E.fmt(c.lum)}× as bright as the Sun, 30% reflected: ${E.fmt(out.temp.bare, 0)} °C bare rock; an Earth-like atmosphere keeps about 33 °C more. Seasons and climate come in a later update.`;
    }
    if (c.both) { const min = E.circumbinaryMinAU(c.pair.sepAU || 0.2); if (a < min) out.warn.push(`Too close to circle both stars: orbits under about ${E.fmt(min)} AU (3× their ${E.fmt(c.pair.sepAU)} AU gap) are unstable.`); }
    else if (c.pair && c.other) {
      const max = E.sTypeMaxAU(c.pair.sepAU || 1);
      if (a > max) out.warn.push(`Too far from its star: with a companion ${E.fmt(c.pair.sepAU)} AU away, stable orbits end around ${E.fmt(max)} AU. Try circling both stars instead.`);
      const mine = c.lum / (a * a), theirs = (c.otherStats?.lum || 0) / Math.max(1e-6, (c.pair.sepAU || 1) ** 2);
      out.second = theirs / Math.max(mine, 1e-12);
    }
    if (v.locked) out.facts.push('Tidally locked: one side always faces its sun, the other is always night. No day–night cycle, and no ordinary seasons.');
    out.moons = orbitChildren(b).filter(x => WORLDISH.includes(x.kind)).map(mn => ({ b: mn, ...moonFacts(mn, b) }));
    out.hill = E.hillKm(a, e, mE, c.mass);
  } else { const { warn, ...rest } = moonFacts(b, parent); Object.assign(out, rest); out.warn.push(...warn); }
  return out;
}

export function moonFacts(mn, planet) {
  ensureSci(mn); ensureSci(planet);
  const v = mn.sci.v, pv = planet.sci.v, f = { warn: [] };
  if (effMode(mn) === 'free') return f;
  E.solveWorld(scoped(mn), { planetMassEarth: +pv.massEarth || 1 }, true);
  const yearDays = +pv.yearEarthDays || E.YEAR_DAYS, dayH = +pv.dayHours || 24;
  f.period = +v.periodDays;
  f.synodic = E.synodicDays(f.period, yearDays);
  f.synodicLocal = f.synodic * 24 / dayH;
  f.tide = E.tideVsMoon(+v.massEarth, +v.distKm);
  const c = centreOf(planet), st = c.stars?.[0] ? starStats(c.stars[0]) : { radius: 1 };
  f.moonDeg = E.angularDeg(+v.radiusKm, +v.distKm - (+pv.radiusKm || 0));
  f.sunDeg = E.angularDeg(st.radius * E.SUN.r, (+pv.aAU || 1) * E.AU / 1000);
  f.eclipse = f.moonDeg >= f.sunDeg ? 'total eclipses of the sun are possible' : f.moonDeg > f.sunDeg * 0.6 ? 'only ring-shaped (annular) eclipses — it’s a little too small to cover the sun' : 'it only nibbles the sun: no full eclipses';
  const roche = E.rocheKm(+pv.radiusKm || E.EARTH.r, +pv.densityGcc || 5.5, +v.densityGcc || 3);
  if (+v.distKm < roche) f.warn.push(`Inside ${planet.name}’s Roche limit (${E.fmt(roche)} km): tides would tear it into a ring.`);
  const hill = E.hillKm(+pv.aAU || 1, +pv.ecc || 0, +pv.massEarth || 1, c.mass || 1);
  if (+v.distKm > hill * 0.5) f.warn.push(`Too far out (${E.fmt(+v.distKm)} km): ${planet.name} can only hold moons within about ${E.fmt(hill * 0.5)} km; its sun would pull this one away.`);
  return f;
}

// ---------- the panel ----------
const WORLD_FIELDS = {
  radiusKm: ['Radius', 'km'], diameterKm: ['Diameter', 'km'], circumKm: ['Circumference', 'km'],
  massEarth: ['Mass', '× Earth'], densityGcc: ['Density', 'g/cm³'], gravityG: ['Surface gravity', 'g'],
  dayHours: ['Length of a day', 'hours'], tiltDeg: ['Axial tilt', '°'], ecc: ['Orbit shape (eccentricity)', '0 = circle'],
  aAU: ['Distance from its sun', 'AU'], yearEarthDays: ['Year', 'Earth days'], yearLocalDays: ['Year', 'its own days'],
  distKm: ['Distance from its planet', 'km'], periodDays: ['Orbit takes', 'Earth days'],
  thicknessKm: ['Thickness', 'km'], flattening: ['Flattening', '0–1'],
};
const STAR_FIELDS = { massSun: ['Mass', '× Sun'], lumSun: ['Brightness (luminosity)', '× Sun'], radiusSun: ['Radius', '× Sun'], tempK: ['Surface temperature', 'K'] };
const inVal = x => x == null || x === '' || !isFinite(+x) ? '' : String(+(+x).toPrecision(6));

let lastDone = null;
// back: { label, fn } — where the ← arrow returns to (e.g. from a moon back to its planet)
export function scienceDialog(b, onDone = lastDone, back = null) {
  lastDone = onDone;
  ensureSci(b);
  const self = () => scienceDialog(b, onDone, back), here = { label: `${b.name} · Science`, fn: self };
  const isStar = b.kind === 'star';
  openModal('<div id="sci-root"></div>', m => {
    m.classList.add('modal-wide', 'sci-modal');
    const root = m.querySelector('#sci-root');
    const rerender = () => {
      const a = document.activeElement, f = a?.dataset?.f, raw = a?.value, pos = a?.selectionStart;
      root.innerHTML = isStar ? starHTML(b) : worldHTML(b);
      bindTips(root);
      const oc = root.querySelector('#sci-orbit');
      if (oc) {
        const F = worldFacts(b), cen = F.centre || {}, par = orbitParent(b), cl = b.sci.climate || {};
        drawOrbit(oc, { stars: (cen.both ? cen.stars : cen.stars?.slice(0, 1) || []).map(x => ({ name: x.name, color: x.color })), pairAU: cen.pair?.sepAU, aAU: +b.sci.v.aAU || 1, ecc: +b.sci.v.ecc || 0,
          closest: cl.closest ?? 0, midsummer: cl.midsummer ?? 0.47, day: cl.midsummer ?? 0.47, hz: F.hz, planet: { name: b.name, color: b.color },
          others: par ? orbitChildren(par).filter(x => x !== b && WORLDISH.includes(x.kind) && x.sci?.v?.aAU).map(x => ({ name: x.name, aAU: +x.sci.v.aAU, ecc: +x.sci.v.ecc || 0 })) : [] });
      }
      if (f) { const n = root.querySelector(`input[data-f="${f}"]`); if (n) { n.focus(); n.value = raw; try { n.setSelectionRange(pos, pos); } catch { /* number inputs */ } } }
    };
    rerender();
    root.addEventListener('input', e => {
      const t = e.target, f = t.dataset.f; if (!f) return;
      if (t.value === '' || !isFinite(+t.value)) return;
      const groups = isStar ? E.STAR_GROUPS : isMoonBody(b) ? E.MOON_GROUPS : E.WORLD_GROUPS;
      b.sci.v[f] = +t.value;
      // a pinned value is your override: physics carries on from the others, and shows where it disagrees
      const pinned = effMode(b) === 'guided' && b.sci.over?.[f];
      const g = E.groupOf(groups, f); if (g && !pinned) b.sci.anchor[g] = f;
      save(); rerender();
    });
    root.addEventListener('change', e => {
      const t = e.target;
      if (t.dataset.flag) { b.sci.v[t.dataset.flag] = t.type === 'checkbox' ? t.checked : t.value; save(); rerender(); }
      if (t.id === 'sci-tpl' && t.value) applyTemplate(b, t.value, self);
      if (t.id === 'sci-partner') setPartner(b, t.value, rerender);
      if (t.id === 'sci-sep') { const sy = systemOf(b); if (sy?.pair) { sy.pair.sepAU = Math.max(0.001, +t.value || 0.2); save(); rerender(); } }
    });
    root.addEventListener('click', async e => {
      const t = e.target.closest('button'); if (!t) return;
      if (t.dataset.mode != null) { b.sci.mode = t.dataset.mode; save(); rerender(); }
      if (t.dataset.pin) { const o = b.sci.over = b.sci.over || {}; if (o[t.dataset.pin]) delete o[t.dataset.pin]; else o[t.dataset.pin] = true; save(); rerender(); }
      if (t.dataset.open) { const x = body(t.dataset.open); if (x) { closeModal(); scienceDialog(x, onDone, here); } }
      if (t.dataset.climate) { closeModal(); location.hash = `#/climate/${b.id}`; }
      if (t.dataset.tides) { closeModal(); location.hash = `#/tides/${b.id}`; }
      if (t.id === 'sci-colour') { b.color = E.starColor(+b.sci.v.tempK || E.SUN.T); save(); toast(`${b.name} now glows ${b.color}`); rerender(); }
      if (t.id === 'sci-companion') addCompanion(b, rerender);
      if (t.dataset.calver) { const cal = calendarFor(b); if (cal) { const { versionDialog } = await import('./versionDialog.js'); versionDialog(cal, self, null, here); } }
      if (t.id === 'sci-done') { closeModal(); onDone?.(); }
    });
  }, { back });
}

function modeBar(b) {
  const own = b.sci.mode, world = W().settings?.science || 'guided';
  return `<div class="sci-modes"><div class="seg small">
      <button data-mode="" class="${!own ? 'on' : ''}" title="Follow the world’s setting (World settings → Science)">Default (${modeName(world)})</button>
      ${Object.keys(E.MODES).map(k => `<button data-mode="${k}" class="${own === k ? 'on' : ''}">${modeName(k)}</button>`).join('')}</div>
    <button class="icon small" data-tip-show="science" title="How this works">?</button></div>`;
}
const TIP = tipHTML('science', 'Enter what you know, the rest is worked out',
  `<p>Change any number and the ones linked to it follow: give a radius, diameter <i>or</i> circumference; mass, density <i>or</i> gravity; distance <i>or</i> year length. In <b>Guided</b> mode, 📌 pin a number to keep it exactly as typed even if physics disagrees — the physics value shows beside it. <b>Science</b> mode keeps everything consistent; <b>Free</b> turns physics off for disc worlds and anything else impossible.</p>
   <p>Hover ⓘ to see how a number was worked out.</p>`);

function row(b, f, fields, phys, { mode, disabled = false, note = '' } = {}) {
  const [label, unit] = fields[f], v = b.sci.v[f], pinned = mode === 'guided' && b.sci.over?.[f];
  const off = pinned && E.disagrees(+v, phys?.[f]);
  return `<div class="sci-row ${pinned ? 'pinned' : ''}"><label>${label}</label>
    <input type="number" step="any" data-f="${f}" value="${inVal(v)}" ${disabled ? 'disabled' : ''}><span class="unit">${unit}</span>
    ${mode === 'guided' && phys && f in phys ? `<button class="icon small sci-pin ${pinned ? 'on' : ''}" data-pin="${f}" title="${pinned ? 'Pinned: kept exactly as typed. Click to let physics update it again.' : 'Pin this value so physics never changes it'}">📌</button>` : '<span></span>'}
    ${off ? `<div class="sci-phys">physics says ${E.fmt(phys[f], 3)}</div>` : note ? `<div class="sci-phys">${note}</div>` : ''}</div>`;
}
const fact = (label, value, why = '') => `<div class="sci-fact"><span>${label}</span><b>${value}${why ? ` <i class="sci-why" title="${esc(why)}">ⓘ</i>` : ''}</b></div>`;

function worldHTML(b) {
  const F = worldFacts(b), v = b.sci.v, mode = F.mode, moon = F.moon, free = mode === 'free';
  const R = (f, o = {}) => row(b, f, WORLD_FIELDS, F.phys, { mode, ...o });
  const parent = orbitParent(b), sy = systemOf(b), cal = !moon ? calendarFor(b) : null;
  const tpl = moon ? '' : `<select id="sci-tpl" title="Fill in a starting point"><option value="">Start from a template…</option>${Object.entries(E.TEMPLATES).map(([k, t]) => `<option value="${k}">${t.label}</option>`).join('')}</select>`;
  const shapeSel = free ? `<div class="sci-row"><label>Shape</label><select data-flag="shape">${[['sphere', 'Sphere'], ['bulge', 'Bulging sphere'], ['disc', 'Disc'], ['ring', 'Ring world'], ['other', 'Something else']].map(([k, l]) => `<option value="${k}" ${(v.shape || 'sphere') === k ? 'selected' : ''}>${l}</option>`).join('')}</select><span></span><span></span></div>` : '';
  const pairStar = !moon && F.centre?.pair && (F.centre.both || F.centre.other);
  return `
    <div class="sci-head"><div><div class="muted small">🔭 Science</div><h2>${esc(b.name)}</h2><div class="muted small">${moon ? `Moon of ${esc(parent?.name || '?')}` : parent ? `Orbits ${esc(parent.name)}${F.centre?.both ? ` and ${esc(F.centre.stars[1].name)}` : ''}` : 'Not orbiting anything yet'}${sy ? ` · ${esc(sy.name)}` : ''}</div></div>
      <div class="sci-head-tools">${tpl}${modeBar(b)}</div></div>
    ${TIP}
    ${free ? '<p class="sci-free-note">✨ <b>Free mode:</b> physics is off. Type any values and pick any shape: nothing is worked out or checked.</p>' : ''}
    <div class="sci-grid">
      <section class="sci-card"><h4>Size & shape</h4>
        ${shapeSel}${R('radiusKm')}${R('diameterKm')}${R('circumKm')}
        ${free && ['disc', 'ring'].includes(v.shape) ? R('thicknessKm') : ''}${free && v.shape === 'bulge' ? R('flattening') : ''}
        ${F.shape ? `${fact('Equator / pole radius', `${E.fmt(F.shape.eqRadius)} / ${E.fmt(F.shape.polarRadius)} km`, F.why.shape)}
          ${fact('Around the equator / over the poles', `${E.fmt(F.shape.eqCircum)} / ${E.fmt(F.shape.meridianCircum)} km`)}
          ${fact('Flattening', `${E.fmt(F.shape.flattening * 100, 2)}%`, F.why.shape)}` : ''}
      </section>
      <section class="sci-card"><h4>Mass & gravity</h4>
        ${R('massEarth')}${R('densityGcc')}${R('gravityG')}
        ${!free ? `${fact('A 70 kg person would weigh like', `${E.fmt(70 * +v.gravityG, 1)} kg on Earth`, F.why.gravity)}${fact('Escape velocity', `${E.fmt(F.escape, 2)} km/s`)}` : ''}
        ${!free ? `<p class="muted small sci-hint">Rock: 3–5.5 g/cm³ · iron-rich: 6–8 · ice: 1–2 · gas giant: 0.7–1.6</p>` : ''}
      </section>
      <section class="sci-card"><h4>Spin & day</h4>
        <div class="sci-row sci-check"><label>Tidally locked</label><input type="checkbox" data-flag="locked" ${v.locked ? 'checked' : ''}><span class="unit">one face always to its ${moon ? 'planet' : 'sun'}</span></div>
        ${v.locked ? '' : R('dayHours')}${R('tiltDeg')}
        ${F.sidereal && !free ? fact('Turn against the stars (sidereal day)', `${E.fmt(F.sidereal, 3)} h`, 'A world must turn slightly more than once for its sun to return to the same spot, because it has moved along its orbit. The stars come round a little sooner — which is why the night sky drifts through the year.') : ''}
        ${+v.tiltDeg > 90 && !free ? '<p class="muted small sci-hint">Over 90°: it spins backwards, like Venus or Uranus.</p>' : ''}
        ${!moon ? `<button class="small" data-climate="1" style="margin-top:8px">🌡 Climate, seasons & weather…</button>` : ''}
      </section>
      <section class="sci-card"><h4>${moon ? 'Orbit around its planet' : 'Orbit'}</h4>
        ${pairStar ? `<div class="sci-row"><label>Circles</label><select data-flag="around"><option value="one" ${v.around !== 'pair' ? 'selected' : ''}>${esc(parent.name)} only</option><option value="pair" ${v.around === 'pair' ? 'selected' : ''}>both stars together</option></select><span></span><span></span></div>` : ''}
        ${moon ? `${R('distKm')}${R('periodDays')}` : `${R('aAU')}${R('yearEarthDays')}${v.locked ? '' : R('yearLocalDays')}`}${R('ecc')}
        ${!free && !moon ? `<canvas class="sci-orbit" id="sci-orbit" title="The orbit from above: the green ring is the habitable zone"></canvas>${orbitFacts(F, v)}` : ''}
        ${!free && moon ? moonFactsHTML(F, b) : ''}
      </section>
      ${!moon ? `<section class="sci-card"><h4>Moons</h4>${F.moons?.length ? F.moons.map(x => `<div class="sci-moon"><button class="small" data-open="${x.b.id}">🌙 ${esc(x.b.name)}</button>
          <span class="muted small">${x.period ? `${E.fmt(x.synodicLocal, 1)}-day month · tides ${E.fmt(x.tide, 2)}× our Moon’s` : 'Free mode'}</span>${x.warn?.length ? `<div class="sci-warn small">⚠ ${esc(x.warn[0])}</div>` : ''}</div>`).join('')
        : '<p class="muted small" style="margin:0">No moons yet. Right-click this world in the Cosmos → 🌙 Add a moon. It can have as many as you like.</p>'}
        <button class="small" data-tides="1" style="margin-top:8px">🌊 Tides, phases & eclipses…</button></section>
      <section class="sci-card"><h4>Calendar</h4>${calendarHTML(b, F, cal)}</section>` : ''}
    </div>
    ${F.warn.length ? `<div class="sci-warns">${F.warn.map(x => `<div class="sci-warn">⚠ ${esc(x)}</div>`).join('')}</div>` : ''}
    ${F.facts.map(x => `<p class="muted small">${esc(x)}</p>`).join('')}
    <div class="modal-actions"><span class="muted small" style="margin-right:auto">${mode === 'guided' ? '📌 pins keep a value exactly as typed' : mode === 'science' ? 'Everything follows physics' : 'Physics is off'}</span><button class="primary" id="sci-done">Done</button></div>`;
}

function orbitFacts(F, v) {
  const out = [];
  if (F.swing) out.push(fact('Closest / furthest from its sun', `${E.fmt(F.swing.peri, 3)} / ${E.fmt(F.swing.apo, 3)} AU`), fact('Sunlight, closest vs furthest', `${E.fmt((F.swing.ratio - 1) * 100, 0)}% stronger`, 'An oval orbit adds a second, planet-wide heating cycle on top of the tilt seasons. Both hemispheres feel it at once, so one hemisphere’s seasons get sharper and the other’s gentler.'));
  if (F.hz) {
    const a = +v.aAU, where = a < F.hz.inner ? 'inside it — too hot for open water' : a > F.hz.outer ? 'beyond it — too cold for open water' : 'inside it — liquid water is possible';
    out.push(fact('Habitable zone', `${E.fmt(F.hz.inner, 2)}–${E.fmt(F.hz.outer, 2)} AU, ${where}`));
  }
  if (F.temp) out.push(fact('Rough average temperature', `${E.fmt(F.temp.withAir, 0)} °C with Earth-like air (${E.fmt(F.temp.bare, 0)} °C without)`, F.why.temp));
  if (F.centre?.stars?.length) out.push(`<div class="sci-links">${F.centre.stars.map(s => `<button class="small" data-open="${s.id}">☀️ ${esc(s.name)}</button>`).join('')}${F.centre.other && !F.centre.both ? `<button class="small" data-open="${F.centre.other.id}">☀️ ${esc(F.centre.other.name)}</button>` : ''}</div>`);
  if (F.centre?.both) out.push(fact('Its suns', `${F.centre.stars.map(s => esc(s.name)).join(' & ')} together · ${E.fmt(F.centre.lum, 3)}× the Sun’s light`, `The two stars circle each other every ${E.fmt(E.binaryPeriodDays(F.centre.pair.sepAU || 0.2, F.centre.mass), 1)} Earth days, so their light flickers and shifts on that rhythm.`));
  if (F.second != null) out.push(fact('Second sun', `${esc(F.centre.other.name)}, ${F.second >= 0.01 ? `${E.fmt(F.second * 100, 1)}% as bright as the main sun` : `${E.fmt(F.second * 100, 3)}% as bright: a brilliant star rather than a sun`}`));
  out.push(fact('Year', `${E.fmt(+v.yearEarthDays, 2)} Earth days${+v.yearLocalDays ? ` = ${E.fmt(+v.yearLocalDays, 2)} of its own days` : ''}`, F.why.year));
  return out.join('');
}
function moonFactsHTML(F, b) {
  const p = orbitParent(b);
  if (!F.period) return p ? `<div class="sci-links"><button class="small" data-open="${p.id}">🪐 ${esc(p.name)}</button></div>` : '';
  return `${p ? `<div class="sci-links"><button class="small" data-open="${p.id}">🪐 ${esc(p.name)}</button></div>` : ''}${fact('Month (full moon to full moon)', `${E.fmt(F.synodicLocal, 2)} of the planet’s days`, 'The moon must go a little further than one orbit to line up with the sun again, so a month of phases is longer than one trip round.')}
    ${fact('Size in the sky', `${E.fmt(F.moonDeg, 2)}° (the sun looks ${E.fmt(F.sunDeg, 2)}°)`, 'Our Moon and Sun both look about half a degree wide — that coincidence is why Earth gets total eclipses.')}
    ${fact('Eclipses', F.eclipse)}${fact('Tides', `${E.fmt(F.tide, 2)}× as strong as our Moon’s`)}`;
}

function calendarHTML(b, F, cal) {
  const v = b.sci.v;
  if (v.locked) return '<p class="muted small" style="margin:0">Tidally locked: there’s no sunrise to count days by. Calendars here would count by the stars, the moons or by decree.</p>';
  if (!cal) return `<p class="muted small" style="margin:0">${esc(b.name)} has no calendar of its own yet. Add one from ✎ Edit → world details, or in Timeline → 🗓 Calendar settings.</p>`;
  if (F.mode === 'free') return `<p class="muted small" style="margin:0">Uses <b>${esc(cal.name || 'the main calendar')}</b>. Physics is off, so the calendar is simply yours.</p>`;
  const yl = yearLength(cal) + (cal.leap && +cal.leap.n > 0 ? (+cal.leap.k || 0) / +cal.leap.n : 0), hpd = +cal.hoursPerDay || 24, real = +v.yearLocalDays, dayDiff = Math.abs(hpd - (+v.dayHours || 24));
  const drift = real - yl, seasons = (cal.seasons || []).length || 4;
  const L = E.leapRules(real);
  const ver = { yours: 'your own months', merged: 'the Merged version', science: 'the Scientific version' }[cal.version || 'yours'];
  return `${fact(`${esc(cal.name || 'Its calendar')}`, `${E.fmt(yl, 4)} days of ${E.fmt(hpd, 2)} h · ${ver}`)}
    ${fact('The orbit', `${E.fmt(real, 3)} days of ${E.fmt(+v.dayHours, 2)} h`)}
    ${dayDiff > 0.01 ? `<div class="sci-warn small">⚠ The calendar’s day is ${E.fmt(hpd, 2)} h but the world turns in ${E.fmt(+v.dayHours, 2)} h.</div>` : ''}
    ${Math.abs(drift) < 0.01 ? '<p class="small" style="margin:6px 0 0">✓ Your calendar matches the orbit.</p>'
      : `<p class="small" style="margin:6px 0 4px">Your calendar ${drift > 0 ? 'runs short' : 'runs long'} by <b>${E.fmt(Math.abs(drift), 3)} days a year</b>, so festivals slide through the seasons: one season’s worth every <b>${E.fmt(real / seasons / Math.abs(drift), 0)} years</b>.</p>
        ${L.rules.length ? `<p class="muted small" style="margin:0 0 2px">Leap rules that would keep it in step:</p><ul class="sci-leaps">${L.rules.map(r => `<li>${esc(r.text)} <span class="muted">(off by ${E.fmt(r.drift, 2)} days a century)</span></li>`).join('')}</ul>` : ''}
`}
    <div style="margin-top:8px"><button class="small" data-calver="${cal.id}">🗓 Calendar versions: Yours · Merged · Scientific…</button></div>`;
}

// ---------- stars ----------
function starHTML(b) {
  const mode = effMode(b), free = mode === 'free', sy = systemOf(b);
  const phys = free ? {} : E.solveStar(scoped(b));
  const v = b.sci.v, R = f => row(b, f, STAR_FIELDS, phys, { mode });
  const T = +v.tempK || E.SUN.T, cls = E.spectralClass(T), col = E.starColor(T), hz = E.habitableZone(+v.lumSun || 1);
  const others = cz().bodies.filter(x => x.kind === 'star' && x.id !== b.id && x.systemId === b.systemId);
  const pair = sy?.pair && [sy.pair.a, sy.pair.b].includes(b.id) ? sy.pair : null, partner = pair ? body(pair.a === b.id ? pair.b : pair.a) : null;
  return `
    <div class="sci-head"><div><div class="muted small">🔭 Science</div><h2>${esc(b.name)}</h2><div class="muted small">Star${sy ? ` · ${esc(sy.name)}` : ''}</div></div>
      <div class="sci-head-tools">${modeBar(b)}</div></div>
    ${TIP}
    <div class="sci-grid">
      <section class="sci-card"><h4>The star</h4>${R('massSun')}${R('lumSun')}${R('radiusSun')}${R('tempK')}
        ${!free ? `<p class="muted small sci-hint">Mass decides almost everything about a star: type a mass, or the brightness, size or temperature you want and the mass is worked out.</p>` : ''}</section>
      <section class="sci-card"><h4>What it’s like</h4>
        ${fact('Type', `${cls}-type, ${E.CLASS_NAMES[cls]}`)}
        ${fact('Colour', `<span class="sci-swatch" style="background:${col}"></span> ${col}`)}
        ${b.color?.toLowerCase() !== col ? `<button class="small" id="sci-colour">Use this colour in the Cosmos</button>` : ''}
        ${!free ? fact('Lifetime', `about ${E.fmt(E.lifetimeYears(+v.massSun, +v.lumSun) / 1e9, 2)} billion years`) : ''}
        ${fact('Habitable zone', `${E.fmt(hz.inner, 2)}–${E.fmt(hz.outer, 2)} AU`, 'Where a world could keep liquid water on its surface.')}
      </section>
      <section class="sci-card"><h4>Companion star</h4>
        ${others.length ? `<div class="sci-row"><label>Paired with</label><select id="sci-partner"><option value="">No companion</option>${others.map(o => `<option value="${o.id}" ${partner?.id === o.id ? 'selected' : ''}>${esc(o.name)}</option>`).join('')}</select><span></span><span></span></div>` : ''}
        ${pair ? `<div class="sci-row"><label>Gap between them</label><input type="number" step="any" id="sci-sep" value="${inVal(pair.sepAU)}"><span class="unit">AU</span><span></span></div>
          ${fact('They circle each other every', `${E.fmt(E.binaryPeriodDays(pair.sepAU, starStats(b).mass + starStats(partner).mass), 2)} Earth days`)}
          <p class="muted small sci-hint">Worlds further out than ${E.fmt(E.circumbinaryMinAU(pair.sepAU), 2)} AU can circle both stars (Tatooine-style); worlds closer than ${E.fmt(E.sTypeMaxAU(pair.sepAU), 2)} AU can circle just one, with the other as a second sun. Choose in each world’s Orbit section.</p>`
          : `<p class="muted small" style="margin:0 0 8px">A pair of stars at the heart of the system: worlds can circle both, or one with the other as a second sun.</p><button class="small" id="sci-companion">＋ Add a companion star</button>`}
      </section>
    </div>
    <div class="modal-actions"><span class="muted small" style="margin-right:auto">${mode === 'guided' ? '📌 pins keep a value exactly as typed' : mode === 'science' ? 'Everything follows physics' : 'Physics is off'}</span><button class="primary" id="sci-done">Done</button></div>`;
}

function setPartner(b, id, again) {
  const sy = systemOf(b); if (!sy) return;
  if (!id) { if (sy.pair && [sy.pair.a, sy.pair.b].includes(b.id)) delete sy.pair; }
  else sy.pair = { a: b.id, b: id, sepAU: sy.pair?.sepAU || 0.2 };
  save(); again();
  if (id) pairWorldsDialog(sy, () => scienceDialog(b));
}
// where a world sits around a pair of stars: far enough out to circle both, close enough to stay with one, or in between (unstable)
export function pairZone(w, sy) {
  const pr = sy?.pair; if (!pr || !w?.sci?.v) return null;
  const a = +w.sci.v.aAU, gap = +pr.sepAU || 0.2; if (!(a > 0)) return null;
  const both = a >= E.circumbinaryMinAU(gap), one = a <= E.sTypeMaxAU(gap);
  return { a, gap, both, one, around: w.sci.v.around === 'pair' ? 'pair' : 'one', unstable: w.sci.v.around === 'pair' ? !both : !one };
}
// after pairing two stars: choose, world by world, whether each circles both stars or stays with one
export function pairWorldsDialog(sy, onDone) {
  const pr = sy.pair; if (!pr) return;
  const A = cz().bodies.find(x => x.id === pr.a), B = cz().bodies.find(x => x.id === pr.b); if (!A || !B) return;
  const worlds = [...orbitChildren(A), ...orbitChildren(B)].filter(w => WORLDISH.includes(w.kind) && !isMoonBody(w));
  if (!worlds.length) return;
  worlds.forEach(ensureSci);
  const gap = +pr.sepAU || 0.2, lo = E.sTypeMaxAU(gap), hi = E.circumbinaryMinAU(gap);
  openModal(`<h2>☀️☀️ ${esc(A.name)} and ${esc(B.name)} are a pair</h2>
    <p class="muted small" style="margin-top:0">They sit ${E.fmt(gap)} AU apart. Worlds further out than <b>${E.fmt(hi)} AU</b> can circle both stars; worlds closer than <b>${E.fmt(lo)} AU</b> can keep circling one, with the other as a bright second sun. In between, the two stars’ pull would fling a world away over time.</p>
    <div class="pw-list">${worlds.map(w => { const a = +w.sci.v.aAU || 0, host = orbitParent(w), zone = a >= hi ? 'both' : a <= lo ? 'one' : 'mid';
      return `<div class="pw-row"><div style="flex:1"><b>${esc(w.name)}</b> <span class="muted small">${E.fmt(a)} AU from ${esc(host?.name || '?')}</span>
        <div class="small ${zone === 'mid' ? 'pw-bad' : 'muted'}">${zone === 'both' ? 'Far enough out to circle both.' : zone === 'one' ? `Close enough to stay with ${esc(host?.name || 'its star')}.` : `⚠ In the unstable zone. Move it beyond ${E.fmt(hi)} AU or inside ${E.fmt(lo)} AU, or change the gap between the stars.`}</div></div>
        <select data-pw="${w.id}" style="width:auto"><option value="pair" ${(w.sci.v.around === 'pair' || (zone === 'both' && w.sci.v.around !== 'one')) ? 'selected' : ''}>Circles both</option><option value="one" ${!(w.sci.v.around === 'pair' || (zone === 'both' && w.sci.v.around !== 'one')) ? 'selected' : ''}>Circles ${esc(host?.name || 'one')} only</option></select></div>`; }).join('')}</div>
    <div class="modal-actions"><button data-a="no">Leave them as they are</button><button class="primary" data-a="yes">Apply</button></div>`, m => {
    m.querySelector('[data-a=no]').onclick = () => { closeModal(); onDone?.(); };
    m.querySelector('[data-a=yes]').onclick = () => { m.querySelectorAll('[data-pw]').forEach(sel => { const w = cz().bodies.find(x => x.id === sel.dataset.pw); if (w) w.sci.v.around = sel.value; }); save(); closeModal(); onDone?.(); };
  });
}
function addCompanion(b, again) {
  const sy = systemOf(b); if (!sy) return;
  const nb = { id: uid(), name: `${b.name} B`, kind: 'star', typeName: '', color: '#ffb26f', size: Math.max(3, (b.size || 6) - 2), rings: false, mapIds: [], entryId: '', desc: '', systemId: b.systemId,
    x: (b.x || 0) + 30 + (b.size || 6) * 5, y: b.y || 0, z: (b.z || 0) + 12, sci: { mode: '', v: { massSun: 0.5 }, anchor: { star: 'massSun' }, over: {} } };
  cz().bodies.push(nb);
  sy.pair = { a: b.id, b: nb.id, sepAU: 0.2 };
  save(); toast(`${nb.name} added beside ${b.name}`); again();
  pairWorldsDialog(sy, () => scienceDialog(b));
}
async function applyTemplate(b, key, again) {
  const t = E.TEMPLATES[key]; if (!t) return;
  if (!(await confirmDialog(`Replace ${b.name}’s size, spin and orbit with the “${t.label}” template? Its name, maps and lore stay as they are.`, 'Use template'))) { again(); return; }
  const v = { ...b.sci.v, ...t.v };
  const c = centreOf(b), hz = E.habitableZone(c.lum || 1);
  if (t.au) v.aAU = t.au * Math.sqrt(c.lum || 1);
  else if (t.hz != null) v.aAU = hz.inner + t.hz * (hz.outer - hz.inner);
  if (t.v.locked) delete v.dayHours;
  b.sci.v = v; b.sci.anchor = { size: 'radiusKm', mass: 'densityGcc', orbit: 'aAU' }; b.sci.over = {};
  if (t.mode) b.sci.mode = t.mode;
  save(); toast(`${b.name}: ${t.label}`);
  // re-open on top of the confirm dialog
  again();
}

// a one-line summary for the Cosmos side panel
export function quickFacts(b) {
  if (!b.sci?.v) return '';
  try {
    const v = b.sci.v, mode = effMode(b);
    if (b.kind === 'star') { if (mode !== 'free') E.solveStar(scoped(b)); return `${E.spectralClass(+v.tempK)}-type · ${E.fmt(+v.massSun, 2)} solar masses · ${E.fmt(+v.lumSun, 3)}× the Sun’s light`; }
    if (mode !== 'free') worldFacts(b);
    const moon = isMoonBody(b);
    return [v.radiusKm ? `${E.fmt(+v.radiusKm)} km radius` : '', v.gravityG ? `${E.fmt(+v.gravityG, 2)} g` : '', moon ? (v.periodDays ? `orbits in ${E.fmt(+v.periodDays, 1)} days` : '') : (v.yearEarthDays ? `${E.fmt(+v.yearEarthDays, 1)}-day year` : ''), !moon && v.locked ? 'tidally locked' : v.dayHours ? `${E.fmt(+v.dayHours, 2)} h day` : ''].filter(Boolean).join(' · ');
  } catch { return ''; }
}
