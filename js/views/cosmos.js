// Cosmos: a spinnable 3D star chart of worlds, moons, stars and planes, with portals between them.
// Bodies can open their maps; everything lives in world.cosmos = { bodies: [], links: [] }.
import { W, uid, save, getMap, getEntry, newEntry, TYPES, ensureDimensions, dimsOf, materialDim, calOf, dayIndex, fromDayIndex, flowOf, formatDate, allCalendars, changeMonths } from '../store.js';
import { yearFromDistance } from '../science/engine.js';
import { clockDialog } from './dimensions.js';
import { esc, md, openModal, closeModal, confirmDialog, editorHTML, attachEditor, typeColor, toast, contextMenu, closeContextMenu, go, searchDropdown, matchWords } from '../util.js';
import * as A from '../assets.js';
import { ensureCosmosRoots, ensureSystemEntries, ensureBodyEntries, separatePlanes, makePlace, linkBodyMaps, kindOf as placeKind } from '../places.js';
import { deleteEntry } from '../store.js';
import { deleteBody, descendants } from '../cleanup.js';
import { parentOf } from '../hierarchy.js';
import { continentName, realmBase } from '../gen/names.js';
import { rng } from '../gen/core.js';
import { scienceDialog, hasScience, quickFacts } from '../science/panel.js';
import { openMapGlobe, globeable } from './globe.js';
import { truePos, lyBetween, solveDistances, seenFrom, magWords, lyForMag, brightestStar, SPEEDS, travelTime, KM_PER_LY, KM_PER_AU, isPlane } from '../science/space.js';
import { isMoonBody, orbitParent, starStats, pairZone } from '../science/panel.js';
import { worldMapOf } from '../science/climateData.js';
import { mapTexture } from './globe.js';

// what a celestial body can be (the label is also its Kind in the Encyclopaedia)
const KINDS = { star: ['☀️', 'Star'], planet: ['🪐', 'Planet'], gasgiant: ['🟠', 'Gas giant'], dwarf: ['🌑', 'Dwarf planet'], moon: ['🌙', 'Moon'], asteroids: ['☄️', 'Asteroid belt'], comet: ['💫', 'Comet'],
  nebula: ['🌫️', 'Nebula'], blackhole: ['⚫', 'Black hole'], station: ['🛰️', 'Space station'], plane: ['🌀', 'Plane'], demiplane: ['✨', 'Demiplane'], other: ['✦', 'Other'] };
const LINKS = { portal: ['🌀', 'Portal', '#c77dff'], route: ['🚀', 'Route', '#5fa8d3'], orbit: ['🪐', 'Orbit', '#9aa4b8'], bond: ['🔗', 'Bond', '#d4a24c'] };
const COLORS = ['#e9c46a', '#5fa8d3', '#81b29a', '#e07a5f', '#c77dff', '#9aa4b8', '#f4a261', '#2a9d8f', '#e76f51', '#a8dadc'];

const cam = { yaw: 0.6, pitch: 0.35, dist: 420, tx: 0, ty: 0, tz: 0, spin: true };
let selected = null; // { kind: 'body' | 'link', id }

const kindOf = b => { const k = KINDS[b.kind] || KINDS.other; return b.typeName ? ['✦', b.typeName] : k; };
const bodyR = b => b.kind === 'star' || b.kind === 'blackhole' ? 10 + b.size * 2.6 : b.kind === 'moon' || b.kind === 'station' || b.kind === 'comet' ? 3 + b.size * 1.1 : b.kind === 'gasgiant' || b.kind === 'nebula' || b.kind === 'asteroids' ? 6 + b.size * 2.6 : b.kind === 'dwarf' ? 3 + b.size * 1.4 : 4 + b.size * 2;
const isPlaneSys = sy => sy?.kind === 'plane';

export function render(main) {
  const w = W(), cz = w.cosmos;
  cz.systems = cz.systems || [];
  const ensureSystem = () => { if (!cz.systems.length) cz.systems.push({ id: uid(), name: 'Home system', color: '#f4b740', x: 0, y: 0, z: 0, entryId: '' }); return cz.systems[0]; };
  if (cz.bodies.length) ensureSystem();
  if (cz.bodies.some(b => !getEntry(b.entryId)) && ensureBodyEntries(w) >= 0) save();
  if (linkBodyMaps(w)) save();
  for (const b of cz.bodies) if (cz.systems.length && !cz.systems.some(x => x.id === b.systemId)) b.systemId = cz.systems[0].id;
  ensureDimensions(w);
  // arriving from the Dimension view: a world (or realm) to focus, and the way back
  let focusTarget = null, backTo = null;
  try { focusTarget = JSON.parse(sessionStorage.getItem('lf-cz-focus') || 'null'); sessionStorage.removeItem('lf-cz-focus'); backTo = sessionStorage.getItem('lf-cz-back'); } catch { /* ignore */ }
  if (focusTarget) cz.current = 'all';
  const dimOfSys = sy => dimsOf().find(d => d.id === sy?.dimId);
  // which solar system is on screen ('all' = the whole universe)
  let cur = cz.current === 'all' || cz.systems.some(x => x.id === cz.current) ? cz.current : (cz.systems[0]?.id || 'all');
  const sysOf = id => cz.systems.find(x => x.id === id);
  const inView = b => cur === 'all' || b.systemId === cur;
  const vis = () => cz.bodies.filter(inView);
  // where a body sits in the current view (systems are spread out across the universe view)
  const U = 0.42;
  // the whole-cosmos view: systems where you placed them (Artistic) or at their true distances (Science), shrunk to fit
  // Science layout keeps the star systems' true shape, centred and sized to where you drew them, so the planes stay around them
  const sciK = () => {
    const ss = cz.systems.filter(x => !isPlane(x)); if (!ss.length) return { k: 1, t: [0, 0, 0], a: [0, 0, 0] };
    const mean = f => [0, 1, 2].map(i => ss.reduce((s, x) => s + f(x)[i], 0) / ss.length);
    const t = mean(x => truePos(cz, x)), a = mean(x => [x.x || 0, x.y || 0, x.z || 0]);
    const tr = Math.max(1e-6, ...ss.map(x => Math.hypot(...truePos(cz, x).map((v, i) => v - t[i])))), ar = Math.max(260, 0.45 * Math.max(0, ...cz.systems.map(x => Math.hypot((x.x || 0) - a[0], (x.y || 0) - a[1], (x.z || 0) - a[2]))), ...ss.map(x => Math.hypot((x.x || 0) - a[0], (x.y || 0) - a[1], (x.z || 0) - a[2])));
    return { k: ar / tr, t, a };
  };
  let kNow = { k: 1, t: [0, 0, 0], a: [0, 0, 0] };
  const SY = sy => cz.layout === 'sci' && sy && !isPlane(sy) ? truePos(cz, sy).map((v, i) => kNow.a[i] + (v - kNow.t[i]) * kNow.k) : [sy?.x || 0, sy?.y || 0, sy?.z || 0];
  // ---------- a pair of stars: the lighter one circles the heavier at the pair's gap, scaled like the system's own orbits ----------
  let tNow = 0;
  const orbitHostOf = b => { const l = cz.links.find(x => x.kind === 'orbit' && x.b === b.id); return l && cz.bodies.find(x => x.id === l.a); };
  function unitsPerAU(sy) {
    const ks = cz.bodies.filter(o => o.systemId === sy.id && +o.sci?.v?.aAU > 0).map(o => { const h = orbitHostOf(o); return h ? Math.hypot(o.x - h.x, o.y - h.y, o.z - h.z) / +o.sci.v.aAU : 0; }).filter(k => k > 0).sort((a, b) => a - b);
    return ks.length ? ks[Math.floor(ks.length / 2)] : 60;
  }
  function pairInfo(sy) {
    const pr = sy?.pair; if (!pr) return null;
    const A = cz.bodies.find(x => x.id === pr.a), B = cz.bodies.find(x => x.id === pr.b); if (!A || !B) return null;
    const mA = starStats(A).mass || 1, mB = starStats(B).mass || 1, heavy = mA >= mB ? A : B, light = heavy === A ? B : A;
    return { heavy, light, mH: Math.max(mA, mB), mL: Math.min(mA, mB), gapU: Math.max(16, (+pr.sepAU || 0.2) * unitsPerAU(sy)) };
  }
  // ---------- time: everything orbits at its true period, on a viewing date that never changes the world's own date ----------
  // The viewing date is kept as Material Plane hours since year 1 (the same spine convertDate uses), so every calendar,
  // in any dimension, can be read off it. Where things are drawn in the editor is where they are "now" (the world's date).
  const hrsOf = cal => +cal?.hoursPerDay > 0 ? +cal.hoursPerDay : 24;
  const vhOf = (d, cal) => { cal = calOf(cal); return dayIndex(d, cal) * hrsOf(cal) * flowOf(cal) + (+cal.epoch || 0); };
  const nowVH = () => vhOf(w.calendar.current, w.calendar);
  const readAt = (vh, cal) => { cal = calOf(cal); const per = hrsOf(cal) * flowOf(cal), x = (vh - (+cal.epoch || 0)) / per + 1e-9, n = Math.floor(x); return { date: fromDayIndex(n, cal), hour: (x - n) * hrsOf(cal), hours: hrsOf(cal) }; };
  // how much time passes per real second (in hours); negative runs backwards. 1 hour a second is the default.
  const SPEEDS_T = [[1 / 3600, '1 second'], [10 / 3600, '10 seconds'], [1 / 60, '1 minute'], [10 / 60, '10 minutes'], [0.5, '30 minutes'], [1, '1 hour'], [6, '6 hours'], [12, '12 hours'], [24, '1 day'], [168, '1 week'], [336, '2 weeks'], [720, '1 month'], [8766, '1 year'], [87660, '10 years']];
  const BIG_T = [24, 168, 336, 720, 8766]; // ↑ jumps through these
  const near = (a, b) => Math.abs(a - b) < 1e-9 * Math.max(1, b);
  const stepOf = v => { const i = SPEEDS_T.findIndex(x => near(x[0], Math.abs(v))); return i < 0 ? 5 : i; };
  const TV = { vh: nowVH(), speed: (() => { const v = +localStorage.getItem('lf-cz-speed'); return v && SPEEDS_T.some(x => near(x[0], Math.abs(v))) ? v : 1; })(), playing: localStorage.getItem('lf-cz-play') !== '0' };
  const daysOn = () => (TV.vh - nowVH()) / 24; // Earth days from "now" to the viewing date
  const TAU = Math.PI * 2, hash = s => [...String(s)].reduce((a, ch) => a + ch.charCodeAt(0), 0);
  const upaCache = new Map(); const upa = sy => { if (!upaCache.has(sy?.id)) upaCache.set(sy?.id, sy ? unitsPerAU(sy) : 60); return upaCache.get(sy?.id); };
  // how long a body takes to go round what it orbits, in Earth days: the science values if set, else worked out from the drawing
  function periodOf(b, host) {
    const v = b.sci?.v || {}, d = Math.hypot(b.x - host.x, b.y - host.y, b.z - host.z);
    if (host.kind === 'star' || host.kind === 'blackhole') { if (+v.yearEarthDays > 0) return +v.yearEarthDays; return yearFromDistance(Math.max(0.01, d / upa(sysOf(b.systemId))), host.kind === 'star' ? starStats(host).mass || 1 : 5); }
    if (+v.periodDays > 0) return +v.periodDays;
    return 27.3 * Math.pow(Math.max(d, 4) / 30, 1.5);
  }
  const pairPeriod = pi => yearFromDistance(Math.max(0.005, +sysOf(pi.heavy.systemId)?.pair?.sepAU || 0.2), pi.mH + pi.mL);
  let live = new Map();
  // where a body is on the viewing date, in its own system's coordinates
  function liveOf(b, depth = 0) {
    if (live.has(b.id)) return live.get(b.id);
    let pos = [b.x, b.y, b.z];
    const pi = b.kind === 'star' ? pairInfo(sysOf(b.systemId)) : null, host = depth < 6 && !(pi && pi.light === b) ? orbitHostOf(b) : null;
    if (pi && pi.light === b) { const h = liveOf(pi.heavy, depth + 1), a = (hash(b.id) % 7) + TAU * daysOn() / pairPeriod(pi); pos = [h[0] + Math.cos(a) * pi.gapU, h[1], h[2] + Math.sin(a) * pi.gapU]; }
    else if (host && host.kind !== 'plane' && host.kind !== 'demiplane') {
      const h = liveOf(host, depth + 1), rx = b.x - host.x, rz = b.z - host.z, a = TAU * daysOn() / Math.max(0.01, periodOf(b, host)), ca = Math.cos(a), sa = Math.sin(a);
      pos = [h[0] + rx * ca - rz * sa, h[1] + (b.y - host.y), h[2] + rx * sa + rz * ca];
    }
    live.set(b.id, pos); return pos;
  }
  const P = b => { const p = liveOf(b); if (cur !== 'all') return p; const [sx, sy_, sz] = SY(sysOf(b.systemId)); return [sx + p[0] * U, sy_ + p[1] * U, sz + p[2] * U]; };
  const byName = () => [...cz.systems].sort((a, b) => a.name.localeCompare(b.name, undefined, { sensitivity: 'base' }));
  const sysBar = () => `<div class="cz-systems" id="sysbar">
      <button data-sys="all" class="${cur === 'all' ? 'on' : ''}" title="Every star system and plane at once">🌌 Whole cosmos</button>
      ${cz.systems.length ? `<div class="sys-pick"><button id="sysbtn" class="${cur !== 'all' ? 'on' : ''}" title="Choose a star system or plane">${cur !== 'all' && sysOf(cur) ? `<span class="cz-sys-dot" style="background:${esc(sysOf(cur).color || '#f4b740')};color:${esc(sysOf(cur).color || '#f4b740')}"></span>${isPlaneSys(sysOf(cur)) ? '🌀 ' : ''}${esc(sysOf(cur).name)}` : '☀️ Systems & planes'} ▾</button>
        <div class="sys-drop hidden" id="sysdrop"><input id="sysq" placeholder="🔍 Search ${cz.systems.length} star system${cz.systems.length === 1 ? '' : 's'} and planes…" autocomplete="off"><div class="sys-list" id="syslist"></div></div></div>` : ''}
      <button id="cz-addsys" title="A new star system, with its own star and worlds">＋ Star system</button><button id="cz-addplane" title="A plane or dimension of its own: the Feywild, the Shadowfell, a demiplane…">＋ Plane</button></div>`;
  main.innerHTML = `
    <div class="page-head">${backTo ? `<a class="btn" id="cz-back" href="${esc(backTo)}" title="Back to the Dimension view">← Dimensions</a>` : ''}<h1>Cosmos</h1>${sysBar()}<input id="cz-find" class="page-search" placeholder="🔍 Find a star, world, moon…"><span style="flex:1"></span>
      ${cur === 'all' ? `<div class="seg small shrink" style="width:auto" title="Where the star systems sit"><button data-lay="art" class="${cz.layout !== 'sci' ? 'on' : ''}" title="Where you placed them">🎨 Artistic</button><button data-lay="sci" class="${cz.layout === 'sci' ? 'on' : ''}" title="At their true distances in light-years">🔬 True distances</button></div>
        <label class="row shrink" style="margin:0;gap:4px;font-weight:400" title="Dashed lines with the light-years between nearby systems"><input type="checkbox" id="cz-ly" ${cz.showLy ? 'checked' : ''} style="width:auto"> ly</label><button id="cz-dist" title="Set the distances between star systems">📐 Distances</button>` : ''}
      <button id="cz-measure" title="Click two things to measure between them">📏 Measure</button><button id="cz-clock" title="Each dimension’s minutes, hours, days and years, and how fast time runs there">🕰 Standard clock</button>
      <a class="btn" href="#/dimensions" title="Every dimension as slices of a cylinder or a wheel">🛢 Dimensions</a><label class="row shrink" style="margin:0;gap:4px;font-weight:400" title="Name each dimension in the whole-cosmos view"><input type="checkbox" id="cz-dimnames" ${cz.showDimNames !== false ? 'checked' : ''} style="width:auto"> Dimension names</label>
      <button id="cz-spin">${cam.spin ? '⏸ Pause' : '▶ Spin'}</button><button id="cz-link">＋ Connection</button><button class="primary" id="cz-add" title="A star, planet, moon, comet, station… in the system on screen">＋ Celestial body</button></div>
    <div class="cosmos-shell">
      <div class="cosmos-stage" id="stage"><canvas></canvas><div class="cz-clock" id="czclock"></div><div class="tl-tip hidden" id="tip"></div>
        <div class="cz-hint-bar">Drag to turn · middle-drag to pan · scroll to zoom · right-click for options · Shift-drag a selected body to move it · double-click to focus</div>
        ${vis().length || cur === 'all' && cz.bodies.length ? '' : `<div class="cosmos-empty"><div class="big">🌌</div><p>Chart the worlds, moons, stars and planes of your setting, and the portals between them.</p>
          <div class="row" style="justify-content:center;gap:8px"><button class="primary" id="cz-example">✨ Start with an example cosmos</button><button id="cz-add2">＋ Add a world</button></div></div>`}
      </div>
      <div class="card side-box cosmos-side" id="side"></div>
    </div>`;
  const stage = main.querySelector('#stage'), cv = stage.querySelector('canvas'), tip = main.querySelector('#tip'), side = main.querySelector('#side');

  // background stars, fixed in space
  const stars = [];
  { let s = 7; const rnd = () => (s = (s * 16807) % 2147483647) / 2147483647;
    for (let i = 0; i < 900; i++) { const u = rnd() * 2 - 1, t = rnd() * Math.PI * 2, r = Math.sqrt(1 - u * u); stars.push([r * Math.cos(t) * 1500, u * 1500, r * Math.sin(t) * 1500, 0.3 + rnd() * 1.4, rnd()]); } }

  let proj = new Map(), linkProj = [], hover = null, drag = null, raf = 0, t0 = performance.now();
  const project = (x, y, z, Wd, Hd) => {
    x -= cam.tx; y -= cam.ty; z -= cam.tz;
    const cy = Math.cos(cam.yaw), sy = Math.sin(cam.yaw), cp = Math.cos(cam.pitch), sp = Math.sin(cam.pitch);
    const x1 = x * cy + z * sy, z1 = -x * sy + z * cy;
    const y1 = y * cp - z1 * sp, z2 = y * sp + z1 * cp;
    const f = Math.min(Wd, Hd) * 0.9, d = cam.dist - z2;
    if (d < 5) return null;
    const s = f / d;
    return { x: Wd / 2 + x1 * s, y: Hd / 2 - y1 * s, s, depth: z2 };
  };

  // deep space and nebula wisps don't move: painted once per size and reused every frame
  let bgCache = null;
  function spaceBg(Wd, Hd) {
    if (bgCache && bgCache.w === Wd && bgCache.h === Hd) return bgCache.c;
    const c2 = document.createElement('canvas'); c2.width = Wd; c2.height = Hd; const g2 = c2.getContext('2d');
    const bg = g2.createRadialGradient(Wd * 0.5, Hd * 0.45, 0, Wd * 0.5, Hd * 0.5, Math.max(Wd, Hd) * 0.75);
    bg.addColorStop(0, '#141a33'); bg.addColorStop(0.6, '#0a0c1a'); bg.addColorStop(1, '#04050b');
    g2.fillStyle = bg; g2.fillRect(0, 0, Wd, Hd);
    for (const [x, y, r, col] of [[0.25, 0.3, 0.35, 'rgba(120,60,180,.10)'], [0.75, 0.65, 0.4, 'rgba(40,110,170,.09)'], [0.6, 0.2, 0.25, 'rgba(200,90,120,.06)']]) {
      const g = g2.createRadialGradient(Wd * x, Hd * y, 0, Wd * x, Hd * y, Math.max(Wd, Hd) * r); g.addColorStop(0, col); g.addColorStop(1, 'rgba(0,0,0,0)'); g2.fillStyle = g; g2.fillRect(0, 0, Wd, Hd);
    }
    bgCache = { w: Wd, h: Hd, c: c2 }; return c2;
  }
  function draw(now) {
    const Wd = stage.clientWidth, Hd = stage.clientHeight, dpr = devicePixelRatio || 1;
    if (cv.width !== Math.round(Wd * dpr) || cv.height !== Math.round(Hd * dpr)) { cv.width = Math.round(Wd * dpr); cv.height = Math.round(Hd * dpr); cv.style.width = Wd + 'px'; cv.style.height = Hd + 'px'; }
    const c = cv.getContext('2d'); c.setTransform(dpr, 0, 0, dpr, 0, 0); c.lineJoin = 'round';
    const time = (now - t0) / 1000; tNow = time; live = new Map(); upaCache.clear();
    c.drawImage(spaceBg(Wd, Hd), 0, 0);
    for (const [x, y, z, sz, tw] of stars) {
      const p = project(x + cam.tx, y + cam.ty, z + cam.tz, Wd, Hd); if (!p) continue;
      c.globalAlpha = 0.35 + 0.65 * Math.abs(Math.sin(time * 0.8 + tw * 20)) * 0.6 + 0.2;
      c.fillStyle = '#dfe6ff'; c.fillRect(p.x, p.y, sz, sz);
    }
    c.globalAlpha = 1;

    kNow = sciK();
    proj = new Map();
    for (const b of vis()) { const [bx, by, bz] = P(b), p = project(bx, by, bz, Wd, Hd); if (p) proj.set(b.id, { ...p, r: Math.max(2, bodyR(b) * p.s * (cur === 'all' ? 1.6 : 1)), b }); }
    // in the universe view, every dimension other than the Material Plane is a bubble of its own beside the star sphere
    if (cur === 'all') for (const d of dimsOf()) {
      if (d.material) continue; const ss = cz.systems.filter(x => x.dimId === d.id); if (!ss.length) continue;
      const pts = ss.map(SY), m = [0, 1, 2].map(i => pts.reduce((a, p) => a + p[i], 0) / pts.length), spread = Math.max(0, ...pts.map(p => Math.hypot(p[0] - m[0], p[1] - m[1], p[2] - m[2])));
      const q = project(m[0], m[1], m[2], Wd, Hd); if (!q) continue;
      const R = (spread + 190) * q.s, col = d.color || '#c77dff', op = d.opacity ?? 0.5, ah = v => Math.round(Math.max(0, Math.min(1, v)) * 255).toString(16).padStart(2, '0');
      const g = c.createRadialGradient(q.x - R * 0.3, q.y - R * 0.3, R * 0.1, q.x, q.y, R); g.addColorStop(0, col + ah(op * 0.18)); g.addColorStop(0.85, col + ah(op * 0.1)); g.addColorStop(1, col + ah(op * 0.4));
      c.fillStyle = g; c.beginPath(); c.arc(q.x, q.y, R, 0, Math.PI * 2); c.fill(); c.strokeStyle = col; c.globalAlpha = 0.5; c.lineWidth = 1.4; c.stroke(); c.globalAlpha = 1;
      if (cz.showDimNames !== false) { c.font = '600 13px Inter, sans-serif'; c.textAlign = 'center'; c.fillStyle = col; c.strokeStyle = 'rgba(0,0,0,.7)'; c.lineWidth = 3; c.strokeText(d.name, q.x, q.y - R - 8); c.fillText(d.name, q.x, q.y - R - 8); }
    }
    if (cur === 'all' && cz.showDimNames !== false && materialDim() && cz.systems.some(x => x.dimId === materialDim().id)) {
      const ms = cz.systems.filter(x => x.dimId === materialDim().id).map(SY), top = ms.reduce((a, p) => p[1] < a[1] ? p : a, ms[0]), q = project(ms.reduce((a, p) => a + p[0], 0) / ms.length, top[1] - 160, ms.reduce((a, p) => a + p[2], 0) / ms.length, Wd, Hd);
      if (q) { c.font = '600 13px Inter, sans-serif'; c.textAlign = 'center'; c.fillStyle = materialDim().color || '#5fa8d3'; c.strokeStyle = 'rgba(0,0,0,.7)'; c.lineWidth = 3; c.strokeText(materialDim().name, q.x, q.y - 40); c.fillText(materialDim().name, q.x, q.y - 40); }
    }
    // in the universe view, name each solar system under its cluster
    if (cur === 'all') for (const sy of cz.systems) {
      const [SX, SYy, SZ] = SY(sy), p = project(SX, SYy - 70, SZ, Wd, Hd); if (!p) continue;
      if (isPlaneSys(sy)) {
        // a plane is a world apart: a glowing veil instead of a dotted orbit
        const q = project(SX, SYy, SZ, Wd, Hd);
        if (q) { const R = 120 * q.s, g = c.createRadialGradient(q.x, q.y, 0, q.x, q.y, R); g.addColorStop(0, (sy.color || '#c77dff') + '30'); g.addColorStop(0.7, (sy.color || '#c77dff') + '14'); g.addColorStop(1, (sy.color || '#c77dff') + '00'); c.fillStyle = g; c.beginPath(); c.arc(q.x, q.y, R, 0, Math.PI * 2); c.fill();
          c.strokeStyle = sy.color || '#c77dff'; c.globalAlpha = 0.35; c.lineWidth = 1.2; c.setLineDash([12, 6]); c.lineDashOffset = -time * 8; c.beginPath(); c.arc(q.x, q.y, R * 0.8, 0, Math.PI * 2); c.stroke(); c.setLineDash([]); }
      } else {
        const ring = []; for (let k = 0; k <= 60; k++) { const a = k / 60 * Math.PI * 2, q = project(SX + Math.cos(a) * 95, SYy, SZ + Math.sin(a) * 95, Wd, Hd); if (q) ring.push(q); }
        c.beginPath(); ring.forEach((q, k) => k ? c.lineTo(q.x, q.y) : c.moveTo(q.x, q.y)); c.strokeStyle = sy.color || '#f4b740'; c.globalAlpha = 0.25; c.lineWidth = 1; c.setLineDash([3, 6]); c.stroke(); c.setLineDash([]);
      }
      c.globalAlpha = 0.9; c.font = '700 14px "Cormorant Garamond", Georgia, serif'; c.textAlign = 'center'; c.fillStyle = '#e8ecff'; c.strokeStyle = 'rgba(0,0,0,.7)'; c.lineWidth = 3;
      const lab = (isPlaneSys(sy) ? '🌀 ' : '') + sy.name.toUpperCase(); c.strokeText(lab, p.x, p.y + 30); c.fillText(lab, p.x, p.y + 30); c.globalAlpha = 1;
    }
    // true distances between nearby systems
    if (cur === 'all' && cz.showLy) {
      const ss = cz.systems.filter(x => !isPlane(x)), done = new Set();
      c.font = '600 11px Inter, sans-serif'; c.textAlign = 'center';
      for (const a of ss) {
        const near = ss.filter(o => o !== a).map(o => ({ o, d: lyBetween(cz, a, o) })).sort((x, y) => x.d - y.d).slice(0, 2);
        for (const { o, d } of near) {
          const key = [a.id, o.id].sort().join(); if (done.has(key)) continue; done.add(key);
          const [ax, ay, az] = SY(a), [bx, by, bz] = SY(o), pa = project(ax, ay, az, Wd, Hd), pb = project(bx, by, bz, Wd, Hd); if (!pa || !pb) continue;
          c.strokeStyle = '#9fd0ff'; c.globalAlpha = 0.5; c.lineWidth = 1; c.setLineDash([5, 5]); c.beginPath(); c.moveTo(pa.x, pa.y); c.lineTo(pb.x, pb.y); c.stroke(); c.setLineDash([]);
          c.globalAlpha = 0.95; c.fillStyle = '#cfe6ff'; c.strokeStyle = 'rgba(0,0,0,.7)'; c.lineWidth = 3; const t = `${d < 10 ? d.toFixed(2) : d.toFixed(1)} ly`;
          c.strokeText(t, (pa.x + pb.x) / 2, (pa.y + pb.y) / 2 - 4); c.fillText(t, (pa.x + pb.x) / 2, (pa.y + pb.y) / 2 - 4); c.globalAlpha = 1;
        }
      }
    }
    // the measuring tape
    if (measure?.a && measure.b) { const A1 = proj.get(measure.a.id), B1 = proj.get(measure.b.id); if (A1 && B1) { c.strokeStyle = '#ffd27a'; c.lineWidth = 2; c.setLineDash([8, 4]); c.beginPath(); c.moveTo(A1.x, A1.y); c.lineTo(B1.x, B1.y); c.stroke(); c.setLineDash([]); } }
    // connections
    linkProj = []; unstable.clear();
    for (const l of cz.links) {
      const pa = proj.get(l.a), pb = proj.get(l.b);
      const A0 = cz.bodies.find(b => b.id === l.a), B0 = cz.bodies.find(b => b.id === l.b);
      if (!A0 || !B0 || !inView(A0) || !inView(B0)) continue;
      const [ax, ay, az] = P(A0), [bx2, by2, bz2] = P(B0), A_ = { x: ax, y: ay, z: az }, B_ = { x: bx2, y: by2, z: bz2 };
      const col = l.color || LINKS[l.kind]?.[2] || '#ccc';
      const isSel = selected?.kind === 'link' && selected.id === l.id, isHov = hover?.link === l;
      c.save();
      if (l.kind === 'orbit') {
        // a ring around the first body through the second; a world circling both stars of a pair rings their shared centre
        const syA = sysOf(A0.systemId), pr = syA?.pair, inPr = pr && [pr.a, pr.b].includes(A0.id);
        const mate = inPr && B0.sci?.v?.around === 'pair' ? cz.bodies.find(x => x.id === (pr.a === A0.id ? pr.b : pr.a)) : null;
        if (mate) { const pi = pairInfo(syA); if (pi) { const [hx, hy, hz] = P(pi.heavy), [lx, ly, lz] = P(pi.light), f = pi.mL / (pi.mH + pi.mL); A_.x = hx + (lx - hx) * f; A_.y = hy + (ly - hy) * f; A_.z = hz + (lz - hz) * f; } }
        const zone = inPr ? pairZone(B0, syA) : null; if (zone?.unstable) { unstable.add(B0.id); }
        const rad = Math.hypot(B_.x - A_.x, B_.y - A_.y, B_.z - A_.z), ring = [];
        for (let k = 0; k <= 72; k++) { const a = k / 72 * Math.PI * 2; const p = project(A_.x + Math.cos(a) * rad, A_.y + Math.sin(a) * rad * 0.08, A_.z + Math.sin(a) * rad, Wd, Hd); if (p) ring.push(p); }
        c.beginPath(); ring.forEach((p, k) => k ? c.lineTo(p.x, p.y) : c.moveTo(p.x, p.y));
        const bad = unstable.has(B0.id);
        c.strokeStyle = bad ? '#ff6b5b' : col; c.globalAlpha = isSel || isHov ? 0.85 : bad ? 0.7 : 0.32; c.lineWidth = isSel || isHov || bad ? 1.8 : 1; c.setLineDash(bad ? [6, 4] : [2, 5]); c.stroke();
        linkProj.push({ l, pts: ring });
      } else if (pa && pb) {
        const mx = (pa.x + pb.x) / 2, my = (pa.y + pb.y) / 2, dx = pb.x - pa.x, dy = pb.y - pa.y, L = Math.hypot(dx, dy) || 1;
        const bend = l.kind === 'portal' ? 0.18 : 0.06, cx2 = mx - dy / L * L * bend, cy2 = my + dx / L * L * bend;
        const pts = []; for (let k = 0; k <= 24; k++) { const t = k / 24; pts.push({ x: (1 - t) * (1 - t) * pa.x + 2 * (1 - t) * t * cx2 + t * t * pb.x, y: (1 - t) * (1 - t) * pa.y + 2 * (1 - t) * t * cy2 + t * t * pb.y }); }
        c.beginPath(); c.moveTo(pa.x, pa.y); c.quadraticCurveTo(cx2, cy2, pb.x, pb.y);
        if (l.kind === 'portal') {
          c.shadowColor = col; c.shadowBlur = 14; c.strokeStyle = col; c.globalAlpha = 0.35; c.lineWidth = isSel || isHov ? 7 : 5; c.stroke();
          c.shadowBlur = 0; c.globalAlpha = 0.95; c.lineWidth = isSel || isHov ? 2.4 : 1.6; c.setLineDash([10, 8]); c.lineDashOffset = -time * 30; c.stroke();
        } else {
          c.strokeStyle = col; c.globalAlpha = isSel || isHov ? 0.95 : 0.55; c.lineWidth = isSel || isHov ? 2.4 : 1.4;
          if (l.kind === 'bond') c.setLineDash([2, 4]);
          c.stroke();
        }
        linkProj.push({ l, pts });
      }
      c.restore();
    }
    // a pair of stars at a system's heart: a small ring through both, around their shared centre
    for (const sy of cz.systems) {
      const pi = pairInfo(sy); if (!pi || !inView(pi.heavy) || !inView(pi.light)) continue;
      const [ax, ay, az] = P(pi.heavy), [bx, by, bz] = P(pi.light), cx0 = cur === 'all' ? (ax + bx) / 2 : ax, cy0 = cur === 'all' ? (ay + by) / 2 : ay, cz0 = cur === 'all' ? (az + bz) / 2 : az, rr = Math.hypot(bx - cx0, by - cy0, bz - cz0), ring = [];
      for (let k = 0; k <= 48; k++) { const a = k / 48 * Math.PI * 2, q = project(cx0 + Math.cos(a) * rr, cy0, cz0 + Math.sin(a) * rr, Wd, Hd); if (q) ring.push(q); }
      c.beginPath(); ring.forEach((q, k) => k ? c.lineTo(q.x, q.y) : c.moveTo(q.x, q.y)); c.strokeStyle = '#ffd27a'; c.globalAlpha = 0.45; c.lineWidth = 1; c.setLineDash([4, 4]); c.stroke(); c.setLineDash([]); c.globalAlpha = 1;
    }
    // bodies, far to near. Star glows go down first, blended, so a star passing behind another fades smoothly
    const order = [...proj.values()].sort((a, b) => a.depth - b.depth);
    c.save(); c.globalCompositeOperation = 'lighter';
    for (const p of order) if (p.b.kind === 'star') { const col = p.b.color || '#9aa4b8', g = c.createRadialGradient(p.x, p.y, p.r * 0.2, p.x, p.y, p.r * 3.2); g.addColorStop(0, col + 'aa'); g.addColorStop(0.3, col + '55'); g.addColorStop(1, 'rgba(0,0,0,0)'); c.fillStyle = g; c.beginPath(); c.arc(p.x, p.y, p.r * 3.2, 0, Math.PI * 2); c.fill(); }
    c.restore();
    for (const p of order) drawBody(c, p, time);
    // labels for selected and hovered
    c.textAlign = 'center'; c.font = '600 13px Inter, sans-serif';
    for (const p of order) {
      const sel = selected?.kind === 'body' && selected.id === p.b.id;
      if (!sel && hover?.body !== p.b && (proj.size > 14 || (cur === 'all' && p.b.kind !== 'star'))) continue;
      c.globalAlpha = sel || hover?.body === p.b ? 1 : 0.6;
      c.fillStyle = '#e8ecff'; c.strokeStyle = 'rgba(0,0,0,.7)'; c.lineWidth = 3;
      c.strokeText(p.b.name, p.x, p.y + p.r + 16); c.fillText(p.b.name, p.x, p.y + p.r + 16);
    }
    c.globalAlpha = 1;
    // worlds in a pair's unstable zone
    for (const id of unstable) { const p = proj.get(id); if (!p) continue; c.font = '700 14px Inter, sans-serif'; c.fillStyle = '#ff8a7a'; c.strokeStyle = 'rgba(0,0,0,.7)'; c.lineWidth = 3; c.strokeText('⚠', p.x + p.r + 6, p.y - p.r); c.fillText('⚠', p.x + p.r + 6, p.y - p.r); }
  }
  const unstable = new Set();

  // ---------- globes for worlds with a whole-world map ----------
  const globeTex = new Map(); // mapId -> 'loading' | { w, h, px } | null
  const GLOBE_KINDS = ['planet', 'gasgiant', 'dwarf', 'moon'];
  function globeOf(b) {
    if (!GLOBE_KINDS.includes(b.kind) || !b.mapIds?.length) return null;
    const m = worldMapOf(b); if (!m) return null;
    const t = globeTex.get(m.id);
    if (t === undefined) {
      globeTex.set(m.id, 'loading');
      mapTexture(m).then(res => {
        const src = res?.tex?.canvas; if (!src) { globeTex.set(m.id, null); return; }
        const w = 256, h = 128, cc = document.createElement('canvas'); cc.width = w; cc.height = h; const g = cc.getContext('2d'); g.drawImage(src, 0, 0, w, h);
        globeTex.set(m.id, { w, h, px: new Uint32Array(g.getImageData(0, 0, w, h).data.buffer), id: m.id }); poke++;
      }).catch(() => globeTex.set(m.id, null));
      return null;
    }
    return t && t !== 'loading' ? t : null;
  }
  const orbitStarOf = b => { let h = orbitHostOf(b), n = 0; while (h && h.kind !== 'star' && n++ < 5) h = orbitHostOf(h); return h || cz.bodies.find(x => x.kind === 'star' && x.systemId === b.systemId); };
  const spriteCache = new Map();
  // render a lit, turning sphere of the map texture (cached by size, turn and light direction)
  function globeSprite(tex, R, rot, lx, ly) {
    const rs = Math.round(((rot % (Math.PI * 2)) + Math.PI * 2) % (Math.PI * 2) / (Math.PI * 2) * 180), la = Math.round(Math.atan2(ly, lx) * 18 / Math.PI);
    const key = `${tex.id}|${R}|${rs}|${la}`; let cv2 = spriteCache.get(key); if (cv2) return cv2;
    if (spriteCache.size > 400) spriteCache.clear();
    const D = R * 2; cv2 = document.createElement('canvas'); cv2.width = D; cv2.height = D;
    const g = cv2.getContext('2d'), img = g.createImageData(D, D), out = new Uint32Array(img.data.buffer);
    const rr = rs / 180 * Math.PI * 2, L = [Math.cos(la * Math.PI / 18) * 0.85, Math.sin(la * Math.PI / 18) * 0.85, 0.52], Ll = Math.hypot(...L);
    for (let py = 0; py < D; py++) for (let px = 0; px < D; px++) {
      const nx = (px + 0.5 - R) / R, ny = (py + 0.5 - R) / R, q = nx * nx + ny * ny; if (q > 1) continue;
      const nz = Math.sqrt(1 - q), lat = Math.asin(-ny), lon = Math.atan2(nx, nz) + rr;
      const u = ((lon / (Math.PI * 2) + 0.5) % 1 + 1) % 1, v = 0.5 - lat / Math.PI;
      const c0 = tex.px[Math.min(tex.h - 1, Math.floor(v * tex.h)) * tex.w + Math.min(tex.w - 1, Math.floor(u * tex.w))];
      const lit = Math.max(0, (nx * L[0] + ny * L[1] + nz * L[2]) / Ll), k = 0.14 + 0.86 * lit, edge = q > 0.94 ? 0.85 : 1;
      const r0 = (c0 & 255) * k * edge, g0 = ((c0 >> 8) & 255) * k * edge, b0 = ((c0 >> 16) & 255) * k * edge;
      out[py * D + px] = (255 << 24) | (Math.min(255, b0) << 16) | (Math.min(255, g0) << 8) | Math.min(255, r0);
    }
    g.putImageData(img, 0, 0);
    // a thin sky-blue rim
    g.strokeStyle = 'rgba(150,200,255,.45)'; g.lineWidth = Math.max(1, R * 0.06); g.beginPath(); g.arc(R, R, R - g.lineWidth / 2, 0, Math.PI * 2); g.stroke();
    spriteCache.set(key, cv2); return cv2;
  }
  function drawBody(c, p, time) {
    const { x, y, r, b } = p;
    const col = b.color || '#9aa4b8';
    const sel = selected?.kind === 'body' && selected.id === b.id, hov = hover?.body === b;
    c.save();
    if (b.kind === 'star') {
      // (its glow was drawn already, with every other star's)
      const g2 = c.createRadialGradient(x, y, 0, x, y, r); g2.addColorStop(0, '#fffbe8'); g2.addColorStop(0.6, col); g2.addColorStop(1, col + 'cc');
      c.fillStyle = g2; c.beginPath(); c.arc(x, y, r, 0, Math.PI * 2); c.fill();
    } else if (b.kind === 'plane' || b.kind === 'demiplane') {
      // ethereal swirl
      const g = c.createRadialGradient(x, y, 0, x, y, r * 2.2); g.addColorStop(0, col + 'aa'); g.addColorStop(0.5, col + '33'); g.addColorStop(1, 'rgba(0,0,0,0)');
      c.fillStyle = g; c.beginPath(); c.arc(x, y, r * 2.2, 0, Math.PI * 2); c.fill();
      c.translate(x, y); c.rotate(time * (b.kind === 'plane' ? 0.4 : -0.7));
      c.strokeStyle = col; c.lineWidth = Math.max(1, r * 0.08);
      for (let arm = 0; arm < 3; arm++) {
        c.beginPath();
        for (let k = 0; k <= 40; k++) { const t = k / 40, a = arm * Math.PI * 2 / 3 + t * 4.2, rr = t * r * 1.25; k ? c.lineTo(Math.cos(a) * rr, Math.sin(a) * rr) : c.moveTo(0, 0); }
        c.globalAlpha = 0.75; c.stroke();
      }
      c.globalAlpha = 1; c.fillStyle = '#fff'; c.beginPath(); c.arc(0, 0, Math.max(1.5, r * 0.18), 0, Math.PI * 2); c.fill();
    } else if (b.kind === 'blackhole') {
      c.translate(x, y); c.rotate(time * 0.6);
      for (let k = 0; k < 3; k++) { c.strokeStyle = k ? col + '66' : col; c.lineWidth = Math.max(1, r * (0.35 - k * 0.1)); c.beginPath(); c.ellipse(0, 0, r * (1.5 + k * 0.35), r * (0.45 + k * 0.1), 0.3, 0, Math.PI * 2); c.stroke(); }
      const gh = c.createRadialGradient(0, 0, r * 0.6, 0, 0, r * 1.3); gh.addColorStop(0, '#000'); gh.addColorStop(0.75, '#000'); gh.addColorStop(1, col + '00');
      c.fillStyle = gh; c.beginPath(); c.arc(0, 0, r * 1.3, 0, Math.PI * 2); c.fill();
    } else if (b.kind === 'nebula') {
      for (let k = 0; k < 6; k++) { const a = k * 1.05 + time * 0.05, rr = r * (0.5 + (k % 3) * 0.3), gx = x + Math.cos(a) * r * 0.5, gy = y + Math.sin(a * 1.3) * r * 0.35; const g = c.createRadialGradient(gx, gy, 0, gx, gy, rr * 1.4); g.addColorStop(0, col + '66'); g.addColorStop(1, col + '00'); c.fillStyle = g; c.beginPath(); c.arc(gx, gy, rr * 1.4, 0, Math.PI * 2); c.fill(); }
      c.fillStyle = '#fff'; for (let k = 0; k < 5; k++) { c.globalAlpha = 0.5 + 0.5 * Math.sin(time * 2 + k); c.fillRect(x + Math.cos(k * 2.4) * r * 0.6, y + Math.sin(k * 1.7) * r * 0.4, 1.6, 1.6); }
    } else if (b.kind === 'asteroids') {
      c.translate(x, y); c.rotate(time * 0.15); c.fillStyle = col;
      for (let k = 0; k < 46; k++) { const a = k * 0.137 * Math.PI * 2 + (k % 7) * 0.05, rr = r * (1.1 + ((k * 37) % 10) / 22); c.globalAlpha = 0.5 + ((k * 13) % 10) / 20; c.beginPath(); c.arc(Math.cos(a) * rr, Math.sin(a) * rr * 0.4, Math.max(0.8, r * 0.05 * (1 + (k % 3))), 0, Math.PI * 2); c.fill(); }
    } else if (b.kind === 'comet') {
      const tl = c.createLinearGradient(x, y, x + r * 7, y - r * 2); tl.addColorStop(0, col + 'cc'); tl.addColorStop(1, col + '00');
      c.fillStyle = tl; c.beginPath(); c.moveTo(x, y - r * 0.7); c.quadraticCurveTo(x + r * 4, y - r * 2.2, x + r * 7, y - r * 2.4); c.quadraticCurveTo(x + r * 4, y - r * 0.6, x, y + r * 0.7); c.fill();
      const g = c.createRadialGradient(x, y, 0, x, y, r * 1.3); g.addColorStop(0, '#ffffff'); g.addColorStop(0.5, col); g.addColorStop(1, col + '00'); c.fillStyle = g; c.beginPath(); c.arc(x, y, r * 1.3, 0, Math.PI * 2); c.fill();
    } else if (b.kind === 'station') {
      c.translate(x, y); c.rotate(time * 0.3);
      c.strokeStyle = '#c8d0e0'; c.lineWidth = Math.max(1, r * 0.25); c.beginPath(); c.arc(0, 0, r, 0, Math.PI * 2); c.stroke();
      c.fillStyle = col; c.fillRect(-r * 0.35, -r * 0.35, r * 0.7, r * 0.7);
      c.fillStyle = Math.sin(time * 4) > 0 ? '#ff6a6a' : '#6aff9a'; c.beginPath(); c.arc(r, 0, Math.max(1.2, r * 0.18), 0, Math.PI * 2); c.fill();
    } else if (cur !== 'all' && globeOf(b)) {
      // a world with a whole-world map: drawn as its globe, lit from its star, turning with its day
      const gl = globeOf(b), star = orbitStarOf(b), sp = star && proj.get(star.id);
      const lx = sp ? sp.x - x : -1, ly = sp ? sp.y - y : -1, ll = Math.hypot(lx, ly) || 1;
      const dayH = b.sci?.v?.locked ? 1e9 : (+b.sci?.v?.dayHours || 24), rot = time * 0.35 * 24 / Math.max(1, dayH);
      const g0 = c.createRadialGradient(x, y, r, x, y, r * 1.5); g0.addColorStop(0, col + '44'); g0.addColorStop(1, 'rgba(0,0,0,0)');
      c.fillStyle = g0; c.beginPath(); c.arc(x, y, r * 1.5, 0, Math.PI * 2); c.fill();
      const spr = globeSprite(gl, Math.min(80, Math.max(6, Math.round(r))), rot, lx / ll, ly / ll);
      c.drawImage(spr, x - r, y - r, r * 2, r * 2);
      if (b.rings) { c.strokeStyle = col; c.globalAlpha = 0.7; c.lineWidth = Math.max(1, r * 0.12); c.beginPath(); c.ellipse(x, y, r * 1.8, r * 0.45, -0.35, 0, Math.PI * 2); c.stroke(); }
    } else {
      const g0 = c.createRadialGradient(x, y, r, x, y, r * 1.6); g0.addColorStop(0, col + '55'); g0.addColorStop(1, 'rgba(0,0,0,0)');
      c.fillStyle = g0; c.beginPath(); c.arc(x, y, r * 1.6, 0, Math.PI * 2); c.fill();
      const g = c.createRadialGradient(x - r * 0.4, y - r * 0.4, r * 0.1, x, y, r * 1.05);
      g.addColorStop(0, '#ffffff'); g.addColorStop(0.18, col); g.addColorStop(0.75, shade(col, -0.45)); g.addColorStop(1, '#05060c');
      c.fillStyle = g; c.beginPath(); c.arc(x, y, r, 0, Math.PI * 2); c.fill();
      if (b.kind === 'gasgiant') { c.save(); c.beginPath(); c.arc(x, y, r, 0, Math.PI * 2); c.clip(); c.globalAlpha = 0.28; c.fillStyle = shade(col, -0.35); for (let k = -3; k <= 3; k++) { c.fillRect(x - r, y + k * r * 0.28 - r * 0.06, r * 2, r * 0.1 + Math.abs(k) * 0.4); } c.restore(); }
      if (b.rings) {
        c.strokeStyle = col; c.globalAlpha = 0.7; c.lineWidth = Math.max(1, r * 0.12);
        c.beginPath(); c.ellipse(x, y, r * 1.8, r * 0.45, -0.35, 0, Math.PI * 2); c.stroke();
        c.globalAlpha = 0.4; c.lineWidth = Math.max(1, r * 0.06); c.beginPath(); c.ellipse(x, y, r * 2.15, r * 0.56, -0.35, 0, Math.PI * 2); c.stroke();
      }
      if (b.mapIds?.length) { c.globalAlpha = 0.9; c.fillStyle = '#d4a24c'; c.beginPath(); c.arc(x + r * 0.75, y - r * 0.75, Math.max(2.5, r * 0.16), 0, Math.PI * 2); c.fill(); }
    }
    c.restore();
    if (sel || hov) {
      c.save(); c.strokeStyle = sel ? '#d4a24c' : '#fff'; c.lineWidth = 1.5; c.setLineDash([4, 4]); c.lineDashOffset = -time * 12;
      c.beginPath(); c.arc(x, y, r * (b.kind === 'star' ? 1.5 : 1.45) + 4, 0, Math.PI * 2); c.stroke(); c.restore();
    }
  }

  // Spinning: the cosmos (and its twinkling, turning bodies) animates at about 30 frames a second.
  // Paused: time stands still and it only redraws when you move the camera, hover or click.
  let animT = 0, lastNow = 0, lastDraw = 0, lastKey = '', poke = 0, measure = null, lastClock = 0;
  ['pointermove', 'pointerdown', 'pointerup', 'wheel', 'dblclick', 'contextmenu'].forEach(ev => stage.addEventListener(ev, () => { poke++; }, { passive: true }));
  window.addEventListener('keyup', () => { poke++; });
  function loop(now) {
    if (!document.body.contains(cv)) return;
    const dt = lastNow ? Math.min(100, now - lastNow) : 0; lastNow = now;
    if (cam.spin && !drag) { cam.yaw += 0.0015 * dt / 16.7; animT += dt; }
    if (TV.playing && !drag?.body) { TV.vh += TV.speed * dt / 1000; animT += dt; }
    if (now - lastClock > 250) { drawClock(); lastClock = now; }
    // ease the camera towards its focus point
    if (cam.focus) { const f = cam.focus; cam.tx += (f[0] - cam.tx) * 0.08; cam.ty += (f[1] - cam.ty) * 0.08; cam.tz += (f[2] - cam.tz) * 0.08; if (Math.hypot(f[0] - cam.tx, f[1] - cam.ty, f[2] - cam.tz) < 0.3) cam.focus = null; }
    const key = `${cam.yaw}|${cam.pitch}|${cam.dist}|${cam.tx}|${cam.ty}|${cam.tz}|${cur}|${stage.clientWidth}|${stage.clientHeight}|${poke}|${cz.bodies.length}`;
    if (cam.spin || TV.playing ? now - lastDraw >= 32 : key !== lastKey) { draw(animT + t0); lastDraw = now; lastKey = key; }
    raf = requestAnimationFrame(loop);
  }

  // ---------- the date reader: the viewing date in the universal calendar, or the selected world's, plus extra timers ----------
  const clockEl = main.querySelector('#czclock'), TK = 'lf-cz-timers-' + w.id;
  let timers = (() => { try { return JSON.parse(localStorage.getItem(TK) || '[]'); } catch { return []; } })(), clockHTML = '', clockOpen = localStorage.getItem('lf-cz-clock') !== 'min';
  const calName = cal => { const ent = cal.planetId && getEntry(cal.planetId); return ent ? `${ent.name}` : cal.name || 'Calendar'; };
  const clockOfCal = cal => { const r = readAt(TV.vh, cal), h = Math.floor(r.hour), m = Math.floor((r.hour - h) * 60); return `${esc(formatDate(r.date, false, cal))} <span class="muted">· ${h}:${String(m).padStart(2, '0')}</span>`; };
  const selCal = () => { const b = selected?.kind === 'body' && cz.bodies.find(x => x.id === selected.id); return b?.entryId ? worldCalendar(w, b.entryId) : null; };
  const speedLabel = () => `${TV.speed < 0 ? '⏪ backwards, ' : '⏩ '}${SPEEDS_T[stepOf(TV.speed)][1]} a second`;
  // one notch faster in a direction: ⏩ speeds up going forwards (or, while going backwards, eases off and turns round); ⏪ the same backwards
  function notch(dir) {
    const i = stepOf(TV.speed), sgn = TV.speed < 0 ? -1 : 1;
    if (sgn === dir) TV.speed = dir * SPEEDS_T[Math.min(SPEEDS_T.length - 1, i + 1)][0];
    else TV.speed = i > 5 ? sgn * SPEEDS_T[i - 1][0] : dir * 1; // ease back down to an hour a second, then turn round
  }
  // ↓: from anything faster, straight back to an hour a second; from there, down through minutes to seconds
  function smaller() { const sgn = TV.speed < 0 ? -1 : 1, i = stepOf(TV.speed); TV.speed = sgn * (i > 5 ? 1 : SPEEDS_T[Math.max(0, i - 1)][0]); }
  function bigger() { const a = Math.abs(TV.speed), sgn = TV.speed < 0 ? -1 : 1, nx = BIG_T.find(x => x > a + 1e-9); TV.speed = sgn * (nx ?? BIG_T[0]); }
  function keepSpeed() { try { localStorage.setItem('lf-cz-speed', TV.speed); localStorage.setItem('lf-cz-play', TV.playing ? '1' : '0'); } catch { /* storage unavailable */ } }
  function drawClock() {
    if (!clockEl) return;
    const cal = selCal() || w.calendar, selB = selected?.kind === 'body' && cz.bodies.find(x => x.id === selected.id), mainLabel = selCal() ? `🪐 ${esc(calName(cal))}` : `🌐 ${esc(w.calendar.name || 'Universal')}${selB ? ` <span class="muted small" title="Give it a calendar in the Timeline to read its own days">(${esc(selB.name)} has no calendar of its own)</span>` : ''}`, off = Math.abs(TV.vh - nowVH()) > 0.5;
    // the frame is only rebuilt when it changes; the ticking dates are written into it, so buttons stay clickable while it plays
    const html = !clockOpen ? `<button class="cz-ck-mini" data-ck="open" title="Show the date reader">🕰 <span data-ckd="main"></span></button>` : `<div class="cz-ck-top"><b>${mainLabel}</b><span style="flex:1"></span><button class="icon small" data-ck="min" title="Shrink">▾</button></div>
      <div class="cz-ck-date" data-ckd="main"></div>
      <div class="cz-ck-ctl"><button class="small" data-ck="now" title="Back to the world’s date"${off ? '' : ' disabled'}>⏮ Today</button><span class="cz-ck-trio"><button class="small" data-ck="back" title="Faster backwards (← key)">⏪</button><button class="small primary cz-ck-pp" data-ck="play" title="${TV.playing ? 'Pause' : 'Play'} (space)">${TV.playing ? '⏸' : '▶'}</button><button class="small" data-ck="fwd" title="Faster forwards (→ key)">⏩</button></span><button class="small cz-ck-speed" data-ck="reset" title="Back to 1 hour a second. Keys: space plays and pauses, ← → faster backwards or forwards, ↑ a day, a week, two weeks, a month, a year, ↓ back to an hour, then minutes and seconds.">${speedLabel()}</button><span style="flex:1"></span><button class="small" data-ck="goto" title="Jump to a date">📅</button></div>
      ${timers.map(id => { const c2 = allCalendars().find(x => x.id === id); return c2 ? `<div class="cz-ck-timer"><span>${c2.planetId ? '🪐' : '📅'} ${esc(calName(c2))}</span><span data-ckd="${esc(c2.id)}"></span><button class="icon small" data-rm="${esc(id)}" title="Remove">✕</button></div>` : ''; }).join('')}
      <div class="cz-ck-foot"><button class="small" data-ck="add">＋ Timer</button><span class="muted small">${off ? 'Viewing only: the world’s date stays ' + esc(formatDate(w.calendar.current)) : 'Today in your world'}</span></div>`;
    if (html !== clockHTML) { clockEl.innerHTML = html; clockHTML = html; clockEl.classList.toggle('min', !clockOpen); }
    clockEl.querySelectorAll('[data-ckd]').forEach(el => { const c2 = el.dataset.ckd === 'main' ? cal : allCalendars().find(x => x.id === el.dataset.ckd); if (!c2) return; const t = clockOfCal(c2); if (el.innerHTML !== t) el.innerHTML = t; });
  }
  clockEl.addEventListener('click', e => {
    const rm = e.target.closest('[data-rm]')?.dataset.rm; if (rm) { timers = timers.filter(x => x !== rm); localStorage.setItem(TK, JSON.stringify(timers)); drawClock(); return; }
    const a = e.target.closest('[data-ck]')?.dataset.ck; if (!a) return;
    const keepS = keepSpeed;
    if (a === 'play') TV.playing = !TV.playing;
    if (a === 'fwd') notch(1);
    if (a === 'back') notch(-1);
    if (a === 'reset') TV.speed = 1;
    if (a === 'now') { TV.vh = nowVH(); }
    if (a === 'min' || a === 'open') { clockOpen = a === 'open'; localStorage.setItem('lf-cz-clock', clockOpen ? 'open' : 'min'); }
    if (a === 'add') {
      const cals = allCalendars().filter(c2 => !timers.includes(c2.id));
      if (!cals.length) return toast('Every calendar already has a timer. Make more calendars in the Timeline, or on a world’s Calendar.');
      contextMenu(e.clientX, e.clientY, [{ header: 'Add a timer for…' }, ...cals.map(c2 => ({ label: calName(c2) + (c2.planetId ? '' : ` (${c2.name})`), icon: c2.planetId ? '🪐' : '📅', action: () => { timers.push(c2.id); localStorage.setItem(TK, JSON.stringify(timers)); drawClock(); } }))]);
      return;
    }
    if (a === 'goto') {
      const cal = selCal() || w.calendar, r = readAt(TV.vh, cal);
      openModal(`<h2>📅 Show the cosmos on…</h2><p class="muted small">In ${esc(calName(cal))}’s calendar. This only moves the view: your world’s date stays ${esc(formatDate(w.calendar.current))}.</p>
        <div class="row" style="gap:8px"><div><label>Day</label><input type="number" id="gd" min="1" value="${r.date.day}"></div><div style="flex:2"><label>Month</label><select id="gm">${cal.months.map((mo, k) => `<option value="${k}" ${k === +r.date.month ? 'selected' : ''}>${esc(mo.name)}</option>`).join('')}</select></div><div><label>Year</label><input type="number" id="gy" value="${r.date.year}"></div></div>
        <div class="modal-actions"><button data-a="no">Cancel</button><button class="primary" data-a="ok">Go</button></div>`, m => {
        m.querySelector('[data-a=no]').onclick = closeModal;
        m.querySelector('[data-a=ok]').onclick = () => { TV.vh = vhOf({ year: +m.querySelector('#gy').value, month: +m.querySelector('#gm').value, day: Math.max(1, +m.querySelector('#gd').value || 1) }, cal); TV.playing = false; closeModal(); drawClock(); poke++; };
      });
      return;
    }
    keepS(); drawClock(); poke++;
  });
  drawClock();
  // keyboard: space plays and pauses; ← and → speed it up backwards or forwards; ↑ jumps to a day, a week, two weeks, a month, a year; ↓ goes back to 1 hour a second, then down through minutes to seconds
  const onKey = e => {
    if (!clockEl.isConnected) { removeEventListener('keydown', onKey); return; }
    const t = e.target; if (t.closest?.('input, textarea, select, [contenteditable], .modal')) return;
    if (document.querySelector('#modal-root .modal') || e.ctrlKey || e.metaKey || e.altKey) return;
    const k = e.key;
    if (k === ' ') TV.playing = !TV.playing;
    else if (k === 'ArrowRight') notch(1);
    else if (k === 'ArrowLeft') notch(-1);
    else if (k === 'ArrowUp') bigger();
    else if (k === 'ArrowDown') smaller();
    else return;
    e.preventDefault(); keepSpeed(); drawClock(); poke++; // changing the speed never starts or stops it
  };
  addEventListener('keydown', onKey);

  // ---------- find a body ----------
  { const fi = main.querySelector('#cz-find'); if (fi) searchDropdown(fi, q => [
    ...cz.bodies.filter(b => matchWords(b.name, q)).map(b => ({ label: b.name, icon: b.kind === 'star' ? '⭐' : b.kind === 'blackhole' ? '🕳️' : isMoonBody(b) ? '🌙' : '🪐', sub: `${b.kind}${sysOf(b.systemId)?.name ? ' · ' + sysOf(b.systemId).name : ''}`,
      pick: () => { if (cur !== b.systemId) switchTo(b.systemId); selected = { kind: 'body', id: b.id }; cam.focus = [b.x, b.y, b.z]; cam.dist = Math.max(120, Math.min(cam.dist, 260)); drawSide(); poke++; } })),
    ...(cz.systems || []).filter(s => matchWords(s.name, q)).map(s => ({ label: s.name, icon: '✨', sub: 'star system', pick: () => switchTo(s.id) })),
  ]); }

  // ---------- picking ----------
  function pick(mx, my) {
    let best = null, bd = Infinity;
    for (const p of proj.values()) { const d = Math.hypot(p.x - mx, p.y - my); if (d < Math.max(p.r + 6, 12) && d < bd) { bd = d; best = { body: p.b }; } }
    if (best) return best;
    for (const lp of linkProj) for (let k = 1; k < lp.pts.length; k++) {
      const a = lp.pts[k - 1], b = lp.pts[k], vx = b.x - a.x, vy = b.y - a.y, L = vx * vx + vy * vy || 1;
      const t = Math.max(0, Math.min(1, ((mx - a.x) * vx + (my - a.y) * vy) / L));
      if (Math.hypot(mx - a.x - vx * t, my - a.y - vy * t) < 6) return { link: lp.l };
    }
    return null;
  }
  cv.addEventListener('pointerdown', e => {
    const r = cv.getBoundingClientRect(), mx = e.clientX - r.left, my = e.clientY - r.top;
    if (e.button === 2) return;
    closeContextMenu();
    cv.setPointerCapture(e.pointerId);
    // middle button: slide the view sideways instead of turning it
    if (e.button === 1) { e.preventDefault(); drag = { x: mx, y: my, pan: true, last: [mx, my], moved: true }; cam.focus = null; cv.style.cursor = 'grabbing'; return; }
    const h = pick(mx, my);
    const movable = cur !== 'all' && e.shiftKey && h?.body && selected?.kind === 'body' && selected.id === h.body.id;
    if (movable && Math.abs(TV.vh - nowVH()) > 1e-6) { TV.vh = nowVH(); TV.playing = false; drawClock(); toast('Back to today’s positions to move it (bodies are placed where they are on the world’s date)'); }
    drag = { x: mx, y: my, yaw: cam.yaw, pitch: cam.pitch, moved: false, body: movable ? h.body : null, last: [mx, my] };
  });
  cv.addEventListener('pointermove', e => {
    const r = cv.getBoundingClientRect(), mx = e.clientX - r.left, my = e.clientY - r.top;
    if (drag?.pan) {
      const k = cam.dist / (Math.min(stage.clientWidth, stage.clientHeight) * 0.9), dx = -(mx - drag.last[0]) * k, dy = (my - drag.last[1]) * k;
      const cy = Math.cos(cam.yaw), sy = Math.sin(cam.yaw), cp = Math.cos(cam.pitch), sp = Math.sin(cam.pitch);
      const y1 = dy * cp, z1 = -dy * sp, x0 = dx * cy - z1 * sy, z0 = dx * sy + z1 * cy;
      cam.tx += x0; cam.ty += y1; cam.tz += z0; drag.last = [mx, my];
      return;
    }
    if (drag) {
      if (Math.abs(mx - drag.x) + Math.abs(my - drag.y) > 3) drag.moved = true;
      if (drag.body) {
        // move in the plane facing the camera
        const p = proj.get(drag.body.id), s = p?.s || 1, dx = (mx - drag.last[0]) / s, dy = -(my - drag.last[1]) / s;
        const cy = Math.cos(cam.yaw), sy = Math.sin(cam.yaw), cp = Math.cos(cam.pitch), sp = Math.sin(cam.pitch);
        // inverse of the view rotation applied to (dx, dy, 0)
        const y1 = dy * cp, z1 = -dy * sp, x0 = dx * cy - z1 * sy, z0 = dx * sy + z1 * cy;
        drag.body.x += x0; drag.body.y += y1; drag.body.z += z0;
        drag.last = [mx, my];
      } else if (drag.moved) {
        cam.yaw = drag.yaw + (mx - drag.x) * 0.006;
        cam.pitch = Math.max(-1.45, Math.min(1.45, drag.pitch + (my - drag.y) * 0.006));
      }
      tip.classList.add('hidden');
      return;
    }
    hover = pick(mx, my);
    cv.style.cursor = hover ? 'pointer' : 'grab';
    if (hover) {
      tip.classList.remove('hidden');
      if (hover.body) { const b = hover.body, k = kindOf(b); tip.innerHTML = `<b>${k[0]} ${esc(b.name)}</b><br><span class="muted small">${k[1]}${b.mapIds?.length ? ` · ${b.mapIds.length} map${b.mapIds.length > 1 ? 's' : ''}` : ''}</span>`; }
      else { const l = hover.link, k = LINKS[l.kind] || LINKS.route, na = cz.bodies.find(b => b.id === l.a)?.name, nb = cz.bodies.find(b => b.id === l.b)?.name;
        tip.innerHTML = `<b>${k[0]} ${esc(l.label || k[1])}</b><br><span class="muted small">${esc(na || '?')} ↔ ${esc(nb || '?')}</span>`; }
      tip.style.left = Math.min(stage.clientWidth - 230, mx + 14) + 'px'; tip.style.top = (my + 14) + 'px';
    } else tip.classList.add('hidden');
  });
  cv.addEventListener('pointerup', e => {
    const d = drag; drag = null;
    if (d?.pan) { cv.style.cursor = 'grab'; return; }
    if (d?.body) { save(); drawSide(); return; }
    if (d?.moved) return;
    const r = cv.getBoundingClientRect(), h = pick(e.clientX - r.left, e.clientY - r.top);
    if (measure && h?.body) { if (!measure.a || measure.b) measure = { a: h.body, b: null }; else measure.b = h.body; poke++; drawMeasure(); return; }
    selected = h?.body ? { kind: 'body', id: h.body.id } : h?.link ? { kind: 'link', id: h.link.id } : null;
    drawSide();
  });
  cv.addEventListener('dblclick', e => {
    const r = cv.getBoundingClientRect(), h = pick(e.clientX - r.left, e.clientY - r.top);
    if (h?.body && cur === 'all') { const b = h.body; switchTo(b.systemId); selected = { kind: 'body', id: b.id }; cam.focus = [b.x, b.y, b.z]; drawSide(); return; }
    if (h?.body) { cam.focus = [h.body.x, h.body.y, h.body.z]; cam.dist = Math.max(120, Math.min(cam.dist, 260)); }
    else { cam.focus = [0, 0, 0]; }
  });
  cv.addEventListener('mousedown', e => { if (e.button === 1) e.preventDefault(); });
  // right-click: options for a world, a connection, or empty space
  cv.addEventListener('contextmenu', e => {
    e.preventDefault();
    const r = cv.getBoundingClientRect(), h = pick(e.clientX - r.left, e.clientY - r.top);
    if (h?.body) return bodyMenu(h.body, e.clientX, e.clientY);
    if (h?.link) {
      const l = h.link, k = LINKS[l.kind] || LINKS.route;
      selected = { kind: 'link', id: l.id }; drawSide();
      return contextMenu(e.clientX, e.clientY, [
        { header: `${k[0]} ${l.label || k[1]}` },
        { icon: '✎', label: 'Edit connection…', action: () => linkDialog(l) },
        { icon: '🗑', label: 'Delete connection', danger: true, action: () => { cz.links = cz.links.filter(x => x !== l); save(); selected = null; drawSide(); } },
      ]);
    }
    contextMenu(e.clientX, e.clientY, [
      { header: cur === 'all' ? 'The universe' : sysOf(cur)?.name || 'Cosmos' },
      { icon: '🪐', label: 'Add a world or plane…', action: () => bodyDialog(null) },
      { icon: '☀️', label: 'New solar system…', action: () => systemDialog(null) },
      ...(cur !== 'all' ? [{ icon: '🌌', label: 'Show the whole universe', action: () => switchTo('all') }] : []),
      { icon: '⤢', label: 'Re-centre the view', action: () => { cam.focus = [0, 0, 0]; } },
    ]);
  });
  function addSatellite(parent, kind) {
    const moon = kind === 'moon';
    const a = Math.random() * Math.PI * 2, rad = moon ? 24 + bodyR(parent) : 70 + Math.random() * 90;
    const nb = { id: uid(), name: moon ? `Moon of ${parent.name}` : 'New world', kind: moon ? 'moon' : 'planet', typeName: '', color: moon ? '#c8cdd8' : COLORS[cz.bodies.length % COLORS.length], size: moon ? 2 : 4, rings: false,
      mapIds: [], entryId: '', desc: '', systemId: parent.systemId, x: parent.x + Math.cos(a) * rad, y: parent.y + (Math.random() - 0.5) * 8, z: parent.z + Math.sin(a) * rad };
    cz.bodies.push(nb); cz.links.push({ id: uid(), a: parent.id, b: nb.id, kind: 'orbit', label: '', desc: '' });
    ensureBodyEntries(w); save(); selected = { kind: 'body', id: nb.id }; drawSide();
    bodyDialog(nb);
  }
  // removing a body asks what happens to its Encyclopaedia entry
  function removeBody(b) {
    const ent = getEntry(b.entryId), shared = ent && (cz.systems.some(s2 => s2.entryId === ent.id) || cz.bodies.some(o => o !== b && o.entryId === ent.id));
    const kids = ent && !shared ? descendants(ent.id) : [], maps = (b.mapIds || []).map(getMap).filter(Boolean), pinsN = maps.reduce((a, m) => a + (m.pins || []).length, 0);
    const moons = cz.links.filter(l => l.kind === 'orbit' && l.a === b.id).map(l => cz.bodies.find(x => x.id === l.b)).filter(Boolean);
    const box = (id, on, label, sub) => `<label class="dm-opt"><input type="checkbox" id="${id}" ${on ? 'checked' : ''}> <span><b>${label}</b>${sub ? `<br><span class="muted small">${sub}</span>` : ''}</span></label>`;
    openModal(`<h2>Remove ${esc(b.name)} from the cosmos?</h2>
      <p class="muted small">Everything that belongs to it goes too, unless you untick it. Anything unticked stays in the Encyclopaedia and the Web.</p>
      <label class="dm-opt dm-all"><input type="checkbox" id="rb-every" checked> <span><b>Delete all</b><br><span class="muted small">${esc(b.name)} and everything ticked below</span></span></label>
      ${ent && !shared ? box('rb-entry', true, `Its Encyclopaedia entry, ${esc(ent.name)}`, 'Places inside it move up a level unless you delete them too.') : ''}
      ${kids.length ? box('rb-places', true, `The ${kids.length} place${kids.length > 1 ? 's' : ''} inside it`, kids.slice(0, 8).map(e => esc(e.name)).join(', ') + (kids.length > 8 ? '…' : '')) : ''}
      ${maps.length ? box('rb-maps', true, `Its ${maps.length} map${maps.length > 1 ? 's' : ''}`, maps.map(m => esc(m.name)).join(', ') + (pinsN ? ` · ${pinsN} pins` : '')) : ''}
      ${maps.length && pinsN ? `<div style="margin-left:26px" class="small"><label class="row shrink" style="gap:6px;margin:0;font-weight:400"><input type="checkbox" id="rb-pins" checked style="width:auto"> and the places pinned on them</label></div>` : ''}
      ${moons.length ? box('rb-moons', true, `Its ${moons.length} moon${moons.length > 1 ? 's' : ''}`, moons.map(x => esc(x.name)).join(', ') + ' (with the same choices)') : ''}
      <div class="modal-actions"><button data-a="no">Cancel</button><button class="danger" data-a="yes">Remove</button></div>`, m => {
      const ck = id => !!m.querySelector('#' + id)?.checked;
      // “Delete all” ticks every box; unticking any box unticks it; ticking them all ticks it again
      const all = m.querySelector('#rb-every'), parts = [...m.querySelectorAll('input[type=checkbox]:not(#rb-every)')];
      all.onchange = () => parts.forEach(x => { x.checked = all.checked; });
      parts.forEach(x => x.addEventListener('change', () => { all.checked = parts.every(y => y.checked); }));
      m.querySelector('[data-a=no]').onclick = closeModal;
      m.querySelector('[data-a=yes]').onclick = () => {
        deleteBody(b.id, { entry: ck('rb-entry'), places: ck('rb-places'), maps: ck('rb-maps'), mapPins: ck('rb-pins') ? 'delete' : 'keep', moons: ck('rb-moons') });
        closeModal(); selected = null; drawSide(); poke++; toast(`${b.name} removed`);
      };
    });
  }
  function bodyMenu(b, x, y) {
    selected = { kind: 'body', id: b.id }; drawSide();
    const ent = getEntry(b.entryId), maps = (b.mapIds || []).map(getMap).filter(Boolean);
    const others = cz.systems.filter(s2 => s2.id !== b.systemId);
    contextMenu(x, y, [
      { header: b.name },
      { icon: '✎', label: 'Edit…', action: () => bodyDialog(b) },
      ...(hasScience(b) ? [{ icon: '🔭', label: 'Science…', hint: 'size, orbit, moons', action: () => scienceDialog(b, () => { drawSide(); poke++; }) }] : []),
      ...(['planet', 'gasgiant', 'dwarf'].includes(b.kind) ? [{ icon: '🌡', label: 'Climate & weather…', action: () => go(`#/climate/${b.id}`) }, { icon: '🌊', label: 'Tides & moons…', action: () => go(`#/tides/${b.id}`) }, { icon: '✨', label: 'Night sky…', action: () => go(`#/sky/${b.id}`) }] : []),
      { icon: '🌙', label: 'Add a moon', action: () => addSatellite(b, 'moon') },
      ...(b.kind === 'star' ? [{ icon: '🪐', label: 'Add a world orbiting it', action: () => addSatellite(b, 'planet') }] : []),
      { icon: '🔗', label: 'Connect to…', hint: 'portal, route, orbit', action: () => linkDialog(null, b.id) },
      { icon: '🎯', label: 'Focus', action: () => { if (cur === 'all') switchTo(b.systemId); cam.focus = [b.x, b.y, b.z]; cam.dist = Math.max(120, Math.min(cam.dist, 260)); } },
      '-',
      { icon: '📖', label: 'Open in Encyclopaedia', action: () => { let e2 = getEntry(b.entryId); if (!e2) { ensureBodyEntries(w); save(); e2 = getEntry(b.entryId); } if (e2) go(`#/entry/${e2.id}`); } },
      ...maps.slice(0, 3).map(m => ({ icon: '🗺️', label: `Open map: ${m.name}`, action: () => go(`#/map/${m.id}`) })),
      ...(others.length ? ['-', ...others.slice(0, 6).map(s2 => ({ icon: '☀️', label: `Move to ${isPlaneSys(s2) ? '🌀 ' : ''}${s2.name}`, action: () => { b.systemId = s2.id; save(); toast(`${b.name} moved to ${s2.name}`); render(main); } }))] : []),
      '-',
      { icon: '🗑', label: 'Remove from the cosmos', danger: true, action: () => removeBody(b) },
    ]);
  }
  cv.addEventListener('wheel', e => { e.preventDefault(); cam.dist = Math.max(60, Math.min(4000, cam.dist * Math.exp(e.deltaY * 0.0012))); }, { passive: false });

  // ---------- side panel ----------
  function drawSide() {
    const sel = selected?.kind === 'body' ? cz.bodies.find(b => b.id === selected.id) : null;
    const lnk = selected?.kind === 'link' ? cz.links.find(l => l.id === selected.id) : null;
    if (sel) {
      const k = kindOf(sel), ent = getEntry(sel.entryId);
      const maps = (sel.mapIds || []).map(getMap).filter(Boolean);
      const conns = cz.links.filter(l => l.a === sel.id || l.b === sel.id);
      side.innerHTML = `<h4>${k[0]} ${esc(k[1])}</h4>
        <h2 style="margin:0 0 6px;font-family:var(--display)"><span class="cz-dot" style="background:${esc(sel.color)}"></span>${esc(sel.name)}</h2>
        ${sel.desc ? `<div class="prose small">${md(sel.desc)}</div>` : ''}
        ${hasScience(sel) && quickFacts(sel) ? `<p class="small cz-sci-facts">🔭 ${esc(quickFacts(sel))}</p>` : ''}
        ${(() => { const h = orbitHostOf(sel), sy = sysOf(sel.systemId), z = h && sy?.pair && [sy.pair.a, sy.pair.b].includes(h.id) ? pairZone(sel, sy) : null; if (!z?.unstable) return '';
          return `<p class="small sci-warn">⚠ Unstable orbit: at ${z.a} AU it sits between the two stars’ zones. ${z.around === 'pair' ? `To circle both stars it needs to be beyond ${+(z.gap * 3).toFixed(3)} AU.` : `To stay with one star it needs to be inside ${+(z.gap / 3).toFixed(3)} AU.`} Move it in 🔭 Science, switch which star(s) it circles, or narrow the gap between the stars.</p>`; })()}
        ${ent ? `<p class="small">📖 <a class="mention" style="--tc:${typeColor(ent.type)}" href="#/entry/${ent.id}">${esc(ent.name)}</a></p>` : ''}
        <label>Maps${maps.some(globeable) ? ` <button class="small" id="b-globe" style="margin-left:6px" title="See ${esc(sel.name)} as a spinning globe">🌐 Globe view</button>` : ''}</label>
        ${maps.length ? `<div class="cz-maps">${maps.map(m => `<a class="cz-map" href="#/map/${m.id}"><img ${A.src(m.image)} alt=""><span>${esc(m.name)}</span></a>`).join('')}</div>` : '<p class="small muted" style="margin:0">No maps linked yet — use Edit to attach some.</p>'}
        <label>Connections</label>
        ${conns.length ? `<ul class="link-list">${conns.map(l => { const o = cz.bodies.find(b => b.id === (l.a === sel.id ? l.b : l.a)); const kk = LINKS[l.kind] || LINKS.route;
          return `<li><a href="#" data-sel-body="${o?.id || ''}">${kk[0]} ${esc(l.label || kk[1])} → ${esc(o?.name || '?')}</a></li>`; }).join('')}</ul>` : '<p class="small muted" style="margin:0">None yet.</p>'}
        <div class="row" style="margin-top:12px;gap:6px;flex-wrap:wrap"><button id="b-edit">✎ Edit</button>${hasScience(sel) ? '<button id="b-sci">🔭 Science</button>' : ''}<button id="b-link">＋ Connect</button><button id="b-focus">🎯 Focus</button><button class="danger" id="b-del">Delete</button></div>`;
      side.querySelector('#b-edit').onclick = () => bodyDialog(sel);
      side.querySelector('#b-globe')?.addEventListener('click', () => { const mp = maps.find(x => x.gen?.kind === 'world') || maps.find(globeable); if (mp) openMapGlobe(mp); });
      side.querySelector('#b-sci')?.addEventListener('click', () => scienceDialog(sel, () => { drawSide(); poke++; }));
      side.querySelector('#b-link').onclick = () => linkDialog(null, sel.id);
      side.querySelector('#b-focus').onclick = () => { if (cur === 'all') switchTo(sel.systemId); cam.focus = [sel.x, sel.y, sel.z]; cam.dist = Math.max(120, Math.min(cam.dist, 260)); };
      side.querySelector('#b-del').onclick = () => removeBody(sel);
    } else if (lnk) {
      const k = LINKS[lnk.kind] || LINKS.route, a = cz.bodies.find(b => b.id === lnk.a), b = cz.bodies.find(b => b.id === lnk.b);
      side.innerHTML = `<h4>${k[0]} ${esc(k[1])}</h4><h2 style="margin:0 0 6px;font-family:var(--display)">${esc(lnk.label || k[1])}</h2>
        <p><a href="#" data-sel-body="${a?.id}">${esc(a?.name || '?')}</a> ↔ <a href="#" data-sel-body="${b?.id}">${esc(b?.name || '?')}</a></p>
        ${lnk.desc ? `<div class="prose small">${md(lnk.desc)}</div>` : ''}
        <div class="row" style="margin-top:12px;gap:6px"><button id="l-edit">✎ Edit</button><button class="danger" id="l-del">Delete</button></div>`;
      side.querySelector('#l-edit').onclick = () => linkDialog(lnk);
      side.querySelector('#l-del').onclick = () => { cz.links = cz.links.filter(l => l !== lnk); save(); selected = null; drawSide(); };
    } else {
      const sy = cur === 'all' ? null : sysOf(cur);
      const list = vis();
      if (cur === 'all') {
        side.innerHTML = `<h4>🌌 The whole cosmos</h4>
          ${cz.systems.length ? `<ul class="link-list">${cz.systems.map(x => { const n = cz.bodies.filter(b => b.systemId === x.id).length; return `<li><a href="#" data-go-sys="${x.id}"><span class="cz-dot" style="background:${esc(x.color || '#f4b740')}"></span>${isPlaneSys(x) ? '🌀' : '☀️'} ${esc(x.name)}</a><span class="muted small">${n} bod${n === 1 ? 'y' : 'ies'}</span></li>`; }).join('')}</ul>` : '<p class="small muted">No solar systems yet.</p>'}
          <p class="small muted">Star systems sit inside the Material Plane; each plane or dimension is a realm of its own (🌀). Double-click anything to fly into it. Portals between them show as long lines.</p>
          <div class="row" style="gap:6px"><button id="cz-addsys2">＋ Star system</button><button id="cz-addplane2">＋ Plane</button></div>`;
      } else {
        const ent = getEntry(sy?.entryId);
        side.innerHTML = `<h4>${isPlaneSys(sy) ? '🌀 Plane' : '☀️ Star system'}</h4>
          <h2 style="margin:0 0 6px;font-family:var(--display)"><span class="cz-dot" style="background:${esc(sy?.color || '#f4b740')}"></span>${esc(sy?.name || 'This system')}</h2>
          ${ent ? `<p class="small">📖 <a class="mention" style="--tc:${typeColor(ent.type)}" href="#/entry/${ent.id}">${esc(ent.name)}</a></p>` : sy ? `<p class="small muted" style="margin:0 0 6px">Not in the Encyclopaedia yet. <button class="small" id="sys-entry">＋ Add it</button></p>` : ''}
          ${list.length ? `<ul class="link-list">${list.map(b => `<li><a href="#" data-sel-body="${b.id}"><span class="cz-dot" style="background:${esc(b.color)}"></span>${kindOf(b)[0]} ${esc(b.name)}</a>${b.mapIds?.length ? ` <span class="muted small">· ${b.mapIds.length} map${b.mapIds.length > 1 ? 's' : ''}</span>` : ''}</li>`).join('')}</ul>` : '<p class="small muted">Nothing charted in this system yet — use ＋ World or plane.</p>'}
          ${sy && !isPlaneSys(sy) && cz.systems.filter(x => !isPlaneSys(x)).length > 1 ? seenHTML(sy) : ''}
          ${sy ? `<div class="row" style="gap:6px;flex-wrap:wrap;margin-top:8px"><button class="small" id="sys-edit">✎ Rename / colour</button>${cz.systems.length > 1 ? '<button class="small danger" id="sys-del">Delete system</button>' : ''}</div>` : ''}
          <label>Key</label>
          <p class="small" style="margin:0">${Object.values(LINKS).map(([i, n, c]) => `<span style="color:${c}">━</span> ${i} ${n}`).join(' &nbsp; ')}</p>
          <p class="small muted">A gold dot on a world means it has maps attached. Click any world to see them.</p>`;
        side.querySelector('#sys-entry')?.addEventListener('click', () => { ensureCosmosRoots(w); const e = newEntry('location', sy.name); const kf = e.fields.find(f => f.k === 'Kind'); if (kf) kf.v = sy.kind === 'plane' ? 'Plane' : 'Star system'; sy.entryId = e.id; save(); drawSide(); toast(`Added ${sy.name} to the Encyclopaedia`); });
        side.querySelector('#sys-edit')?.addEventListener('click', () => systemDialog(sy));
        side.querySelector('#sys-del')?.addEventListener('click', async () => {
          const n = cz.bodies.filter(b => b.systemId === sy.id).length, other = cz.systems.find(x => x !== sy);
          if (!(await confirmDialog(`Delete the ${sy.name}?${n ? ` Its ${n} bod${n === 1 ? 'y moves' : 'ies move'} to ${other.name}.` : ''}`))) return;
          for (const b of cz.bodies) if (b.systemId === sy.id) b.systemId = other.id;
          cz.systems = cz.systems.filter(x => x !== sy); save(); switchTo(other.id);
        });
      }
      side.querySelectorAll('[data-go-sys]').forEach(a => a.onclick = e => { e.preventDefault(); switchTo(a.dataset.goSys); });
      side.querySelector('#cz-addsys2')?.addEventListener('click', () => systemDialog(null));
      side.querySelector('#cz-addplane2')?.addEventListener('click', () => systemDialog(null, 'plane'));
    }
    side.querySelectorAll('[data-sel-body]').forEach(a => a.onclick = e => {
      e.preventDefault(); const b = cz.bodies.find(x => x.id === a.dataset.selBody); if (!b) return;
      if (!inView(b)) switchTo(b.systemId);
      selected = { kind: 'body', id: b.id }; cam.focus = P(b); drawSide();
    });
  }

  // ---------- editing ----------
  function bodyDialog(body) {
    const isNew = !body;
    const n = cz.bodies.length;
    const d = body ? JSON.parse(JSON.stringify(body)) : { id: uid(), name: '', kind: 'planet', typeName: '', color: COLORS[n % COLORS.length], size: 4, rings: false, mapIds: [], entryId: '', desc: '', systemId: cur !== 'all' ? cur : ensureSystem().id, ...randomSpot() };
    if (!d.systemId) d.systemId = ensureSystem().id;
    d.mapIds = d.mapIds || [];
    let custom = !!d.typeName;
    openModal(`<h2>${isNew ? 'New celestial body' : 'Edit ' + esc(body.name)}</h2>
      <label>Name</label><input id="bn" value="${esc(d.name)}" placeholder="e.g. Vael, the Feywild, the Silver Moon" autofocus>
      <div class="row"><div><label>Type</label><select id="bt">${Object.entries(KINDS).map(([k, [i, l]]) => `<option value="${k}" ${!custom && d.kind === k ? 'selected' : ''}>${i} ${l}</option>`).join('')}
          <option value="__custom" ${custom ? 'selected' : ''}>✦ Custom…</option></select></div>
        <div style="flex:0 0 84px"><label>Colour</label><input type="color" id="bc" value="${esc(d.color)}"></div></div>
      <div id="bcustom" class="row ${custom ? '' : 'hidden'}"><div><label>Custom type name</label><input id="btn" value="${esc(d.typeName || '')}" placeholder="e.g. Shard, Dreamscape, Prison plane"></div>
        <div><label>Looks like</label><select id="blook">${Object.entries(KINDS).filter(([k]) => k !== 'other').map(([k, [i, l]]) => `<option value="${k}" ${d.kind === k ? 'selected' : ''}>${i} ${l}</option>`).join('')}</select></div></div>
      ${cz.systems.length > 1 ? `<label>In</label><select id="bsys">${cz.systems.map(x => `<option value="${x.id}" ${x.id === d.systemId ? 'selected' : ''}>${isPlaneSys(x) ? '🌀' : '☀️'} ${esc(x.name)}</option>`).join('')}</select>` : ''}
      <label>Size <span class="val" id="bsv">${d.size}</span></label><input type="range" id="bs" min="1" max="10" value="${d.size}">
      <label class="check"><input type="checkbox" id="br" ${d.rings ? 'checked' : ''}> Rings</label>
      ${worldDetailsHTML(d)}

      <label>Maps of this place</label>
      <div class="picker" id="mp"><div class="chips" id="mchips"></div><input class="pick-search" id="msearch" placeholder="🔍 Search your maps to attach…" autocomplete="off"><div class="pick-results hidden" id="mres"></div></div>

      <label>Encyclopaedia entry</label>
      <div class="picker" id="ep"><div id="echip"></div><input class="pick-search" id="esearch" placeholder="🔍 Search entries to link…" autocomplete="off"><div class="pick-results hidden" id="eres"></div></div>

      <label>Notes</label>${editorHTML('bd', d.desc, 4, 'What is this place like? Type @ to link entries.')}
      <div class="modal-actions"><button data-a="no">Cancel</button><button class="primary" data-a="yes">${isNew ? 'Add' : 'Save'}</button></div>`, m => {
      attachEditor(m.querySelector('#bd'), v => d.desc = v);
      const $ = q => m.querySelector(q);
      $('#bs').oninput = e => { $('#bsv').textContent = e.target.value; };
      $('#bt').onchange = e => { custom = e.target.value === '__custom'; $('#bcustom').classList.toggle('hidden', !custom); if (!custom) d.kind = e.target.value; else $('#btn').focus(); $('#wdet').classList.toggle('hidden', !WORLDISH.includes(custom ? $('#blook').value : e.target.value)); };
      $('#wd-map')?.addEventListener('click', () => { m.querySelector('[data-a=yes]').dataset.thenMap = '1'; m.querySelector('[data-a=yes]').click(); });
      $('#bn').addEventListener('input', () => drawEntry());

      // ---- maps: chips + search ----
      const drawMaps = () => {
        $('#mchips').innerHTML = d.mapIds.map(getMap).filter(Boolean).map(mp => `<span class="chip"><img ${A.src(mp.image)} alt="">${esc(mp.name)}<button type="button" data-unmap="${mp.id}" title="Remove">✕</button></span>`).join('')
          || '<span class="small muted">No maps attached yet.</span>';
      };
      const searchMaps = () => {
        const q = $('#msearch').value.trim().toLowerCase();
        const hits = w.maps.filter(mp => !mp.layerOf && !d.mapIds.includes(mp.id) && (!q || mp.name.toLowerCase().includes(q))).slice(0, 8);
        $('#mres').innerHTML = hits.length ? hits.map(mp => `<button type="button" class="pick-row" data-addmap="${mp.id}"><img ${A.src(mp.image)} alt=""><span>${esc(mp.name)}${getMap(mp.parentId) ? `<small>inside ${esc(getMap(mp.parentId).name)}</small>` : ''}</span></button>`).join('')
          : `<p class="small muted" style="margin:6px">${w.maps.length ? 'No other maps match.' : 'You have no maps yet.'}</p>`;
        $('#mres').classList.remove('hidden');
      };
      $('#msearch').addEventListener('focus', searchMaps);
      $('#msearch').addEventListener('input', searchMaps);

      // ---- Encyclopaedia entry: link an existing one or create it ----
      const drawEntry = () => {
        const ent = getEntry(d.entryId);
        if (ent) {
          $('#echip').innerHTML = `<span class="chip big"><span class="type-dot" style="--tc:${typeColor(ent.type)}"></span>${TYPES[ent.type]?.ih || ''} ${esc(ent.name)}<button type="button" data-unent title="Unlink">✕</button></span>`;
          $('#esearch').classList.add('hidden'); return;
        }
        $('#esearch').classList.remove('hidden');
        const nm = $('#bn').value.trim();
        const same = nm && w.entries.find(e => e.name.toLowerCase() === nm.toLowerCase());
        $('#echip').innerHTML = same ? `<div class="pick-hint">📖 There’s already an entry called <b>${esc(same.name)}</b>. <button type="button" class="small primary" data-linkent="${same.id}">Link it</button></div>`
          : nm ? `<div class="pick-hint">Not in the Encyclopaedia yet. <button type="button" class="small" data-newent>＋ Create “${esc(nm)}”</button></div>` : '';
      };
      const searchEntries = () => {
        const q = $('#esearch').value.trim().toLowerCase(), nm = $('#bn').value.trim();
        const hits = w.entries.filter(e => !q || e.name.toLowerCase().includes(q)).sort((a, b) => a.name.localeCompare(b.name)).slice(0, 8);
        $('#eres').innerHTML = hits.map(e => `<button type="button" class="pick-row" data-linkent="${e.id}"><span class="type-dot" style="--tc:${typeColor(e.type)}"></span><span>${TYPES[e.type]?.ih || ''} ${esc(e.name)}<small>${esc(TYPES[e.type]?.label || '')}</small></span></button>`).join('')
          + `<button type="button" class="pick-row new" data-newent>＋ Create a new entry${(q || nm) ? ` “${esc($('#esearch').value.trim() || nm)}”` : ''}</button>`;
        $('#eres').classList.remove('hidden');
      };
      $('#esearch').addEventListener('focus', searchEntries);
      $('#esearch').addEventListener('input', searchEntries);
      const newEntryFlow = () => {
        const name = $('#esearch').value.trim() || $('#bn').value.trim() || 'New place';
        const typeChoices = Object.entries(TYPES).map(([k, t]) => `<option value="${k}" ${k === 'location' ? 'selected' : ''}>${t.icon} ${t.label}</option>`).join('');
        // small inline form instead of another dialog, so nothing typed so far is lost
        $('#eres').innerHTML = `<div class="pick-new"><label>New entry name</label><input id="nen" value="${esc(name)}">
          <label>Entry type</label><select id="net">${typeChoices}</select>
          <div class="row" style="gap:6px;margin-top:8px"><button type="button" class="small primary" data-makeent>Create &amp; link</button><button type="button" class="small" data-cancelent>Cancel</button></div></div>`;
        $('#eres').classList.remove('hidden'); $('#echip').innerHTML = '';
        $('#nen').focus();
      };
      m.addEventListener('click', e => {
        const t = e.target.closest('[data-unmap],[data-addmap],[data-unent],[data-linkent],[data-newent],[data-makeent],[data-cancelent]');
        if (t) {
          e.preventDefault();
          if (t.dataset.unmap) { d.mapIds = d.mapIds.filter(x => x !== t.dataset.unmap); drawMaps(); }
          else if (t.dataset.addmap) { d.mapIds.push(t.dataset.addmap); $('#msearch').value = ''; drawMaps(); searchMaps(); }
          else if (t.dataset.unent != null) { d.entryId = ''; drawEntry(); }
          else if (t.dataset.linkent) { d.entryId = t.dataset.linkent; $('#esearch').value = ''; $('#eres').classList.add('hidden'); drawEntry(); }
          else if (t.dataset.newent != null) newEntryFlow();
          else if (t.dataset.cancelent != null) { $('#eres').classList.add('hidden'); drawEntry(); }
          else if (t.dataset.makeent != null) {
            const ent = newEntry($('#net').value, $('#nen').value.trim() || 'New place');
            if (d.desc) { ent.summary = d.desc.split('\n')[0].slice(0, 200); ent.body = d.desc; }
            const kf = ent.fields.find(f => f.k === 'Kind');
            if (kf) kf.v = custom ? ($('#btn').value.trim() || 'Custom') : (KINDS[$('#bt').value] || KINDS.other)[1];
            ent.tags = [...(ent.tags || []), 'cosmos'];
            if (ent.type === 'location') ensureCosmosRoots(w);
            save();
            d.entryId = ent.id; $('#esearch').value = ''; $('#eres').classList.add('hidden'); drawEntry();
            toast(`Created “${ent.name}” in the Encyclopaedia`);
          }
          return;
        }
        // clicking elsewhere closes result lists
        if (!e.target.closest('#mp')) $('#mres').classList.add('hidden');
        if (!e.target.closest('#ep')) $('#eres').classList.add('hidden');
        const a = e.target.dataset.a; if (!a) return;
        if (a === 'yes') {
          d.name = $('#bn').value.trim() || 'Unnamed world';
          if (custom) { d.typeName = $('#btn').value.trim() || 'Custom'; d.kind = $('#blook').value; }
          else { d.typeName = ''; d.kind = $('#bt').value; }
          d.color = $('#bc').value; d.size = +$('#bs').value; d.rings = $('#br').checked;
          if ($('#bsys')) d.systemId = $('#bsys').value;
          if (WORLDISH.includes(d.kind) && $('#wdet') && !$('#wdet').classList.contains('hidden')) d.world = readWorldDetails(m);
          if (isNew) cz.bodies.push(d); else Object.assign(body, d);
          if (d.world) applyWorldDetails(isNew ? d : body);
          if (e.target.dataset.thenMap) { const ent = getEntry((isNew ? d : body).entryId); closeModal(); if (ent) go(`#/generate?planet=${ent.id}&continents=${d.world?.continents || 1}`); return; }
          const before = cz.systems.length; separatePlanes(cz); if (cz.systems.length > before) { cz.current = d.systemId; toast(`${d.name} is a plane, so it now has a realm of its own in the chart`); }
          ensureBodyEntries(w); const be = getEntry((isNew ? d : body).entryId); if (be && be.name !== d.name && !isNew && /^(New world|Moon of |New star)/.test(be.name)) be.name = d.name;
          save(); selected = { kind: 'body', id: d.id };
        }
        closeModal();
        if (a === 'yes' && (isNew && cz.bodies.length === 1 || (d.systemId !== cur && cur !== 'all'))) { if (d.systemId !== cur && cur !== 'all') cz.current = d.systemId; render(main); } else drawSide();
      });
      drawMaps(); drawEntry();
    });
  }
  function linkDialog(link, fromId) {
    if (cz.bodies.length < 2) { toast('Add at least two worlds or planes first'); return; }
    const isNew = !link;
    const d = link ? { ...link } : { id: uid(), a: fromId || cz.bodies[0].id, b: cz.bodies.find(b => b.id !== (fromId || cz.bodies[0].id))?.id, kind: 'portal', label: '', desc: '' };
    const opts = sel => cz.bodies.map(b => `<option value="${b.id}" ${sel === b.id ? 'selected' : ''}>${kindOf(b)[0]} ${esc(b.name)}</option>`).join('');
    openModal(`<h2>${isNew ? 'New connection' : 'Edit connection'}</h2>
      <div class="row"><div><label>From</label><select id="la">${opts(d.a)}</select></div><div><label>To</label><select id="lb">${opts(d.b)}</select></div></div>
      <label>Kind</label><select id="lk">${Object.entries(LINKS).map(([k, [i, l]]) => `<option value="${k}" ${d.kind === k ? 'selected' : ''}>${i} ${l}</option>`).join('')}</select>
      <p class="small muted" style="margin:4px 0 0">Orbit draws a ring around the “From” body passing through the “To” body.</p>
      <label>Name</label><input id="ll" value="${esc(d.label)}" placeholder="e.g. The Moonwell Gate">
      <label>Notes</label>${editorHTML('ld', d.desc || '', 3, 'How does it work? Who guards it? Type @ to link.')}
      <div class="modal-actions"><button data-a="no">Cancel</button><button class="primary" data-a="yes">Save</button></div>`, m => {
      attachEditor(m.querySelector('#ld'), v => d.desc = v);
      m.addEventListener('click', e => {
        const a = e.target.dataset.a; if (!a) return;
        if (a === 'yes') {
          d.a = m.querySelector('#la').value; d.b = m.querySelector('#lb').value;
          if (d.a === d.b) { toast('Pick two different places'); return; }
          d.kind = m.querySelector('#lk').value; d.label = m.querySelector('#ll').value.trim();
          if (isNew) cz.links.push(d); else Object.assign(link, d);
          save(); selected = { kind: 'link', id: d.id };
        }
        closeModal(); drawSide();
      });
    });
  }
  function randomSpot() {
    const a = Math.random() * Math.PI * 2, r = 60 + Math.random() * 90;
    return { x: Math.cos(a) * r, y: (Math.random() - 0.5) * 50, z: Math.sin(a) * r };
  }
  function example() {
    const topMaps = w.maps.filter(m => !m.parentId).map(m => m.id);
    const B = (name, kind, color, size, pos, extra = {}) => ({ id: uid(), name, kind, color, size, rings: false, mapIds: [], entryId: '', desc: '', x: pos[0], y: pos[1], z: pos[2], ...extra });
    const sun = B('The Ember Sun', 'star', '#f4b740', 6, [0, 0, 0], { desc: 'The old sun, said to be the last coal of the first fire.' });
    const home = B(w.name.replace(/\s*—.*$/, '') || 'Home', 'planet', '#5fa8d3', 5, [120, 6, 30], { mapIds: topMaps, desc: 'The mortal world, where your campaign begins.' });
    const moon = B('The Pale Lantern', 'moon', '#c8cdd8', 3, [150, 14, 55], { desc: 'A silver moon that waxes when the tides turn.' });
    const giant = B('Ossuar', 'planet', '#c9a27e', 7, [-170, -12, -60], { rings: true, desc: 'A ringed giant whose rings are made of bone-white ice.' });
    const fey = B('The Glimmerwild', 'plane', '#81e0a8', 5, [40, 70, -120], { desc: 'An echo of the world where everything is brighter, and bargains bind.' });
    const shadow = B('The Hollow Dark', 'plane', '#8a6fd6', 5, [70, -70, 140], { desc: 'A grey reflection where memories go to fade.' });
    const astral = B('The Silver Sea', 'demiplane', '#a8dadc', 4, [-60, 90, 120], { desc: 'The space between the planes, crossed only by dreamers and the dead.' });
    const sid = cur !== 'all' ? cur : ensureSystem().id;
    for (const b of [sun, home, moon, giant, fey, shadow, astral]) b.systemId = sid;
    cz.bodies.push(sun, home, moon, giant, fey, shadow, astral);
    const L = (a, b, kind, label) => cz.links.push({ id: uid(), a: a.id, b: b.id, kind, label, desc: '' });
    L(sun, home, 'orbit', 'Home orbit'); L(home, moon, 'orbit', 'Lunar orbit'); L(sun, giant, 'orbit', 'Outer orbit');
    L(home, fey, 'portal', 'The fairy rings'); L(home, shadow, 'portal', 'The Drowned Gate'); L(fey, astral, 'portal', 'The Dream Stair'); L(shadow, astral, 'bond', 'Where the dead drift');
    separatePlanes(cz); ensureBodyEntries(w); save(); selected = { kind: "body", id: home.id };
    render(main);
  }

  // ---------- true distances ----------
  function seenHTML(sy) {
    const list = seenFrom(cz, sy);
    return `<label>Seen from here <span class="muted small" style="font-weight:400">· the other suns in this system's night sky</span></label>
      <ul class="link-list cz-seen">${list.map(o => `<li title="${o.star ? `Its light left ${o.ly < 1 ? Math.round(o.ly * 365.25) + ' days' : o.ly.toFixed(1) + ' years'} ago — what you see is ${o.sy.name} as it was then.` : 'No star in it yet'}"><a href="#" data-go-sys="${o.sy.id}">${o.visible ? '✦' : '·'} ${esc(o.sy.name)}</a>
        <span class="small muted">${o.ly < 10 ? o.ly.toFixed(2) : o.ly.toFixed(1)} ly · ${o.mag == null ? 'no star' : `mag ${o.mag.toFixed(1)}, ${magWords(o.mag)}`}</span></li>`).join('')}</ul>
      <p class="small muted" style="margin:2px 0 0">Magnitude: smaller is brighter; the naked eye sees down to about 6. Light from each takes as many years to arrive as it is light-years away, so the sky shows the past.</p>`;
  }
  function distancesDialog() {
    const stars = cz.systems.filter(x => !isPlaneSys(x));
    if (stars.length < 2) return toast('Add a second star system first');
    cz.distances = cz.distances || [];
    const opt = sel => stars.map(x => `<option value="${x.id}" ${x.id === sel ? 'selected' : ''}>${esc(x.name)}</option>`).join('');
    const rows = () => cz.distances.map((d, i) => `<div class="row cz-drow" data-i="${i}"><select data-k="a">${opt(d.a)}</select><span>↔</span><select data-k="b">${opt(d.b)}</select>
      <input type="number" data-k="ly" min="0.01" step="0.1" value="${d.ly}" style="max-width:90px"><span class="small">ly</span><button class="small" data-del="${i}" title="Remove">✕</button></div>`).join('');
    const nearest = (sy) => { const b = brightestStar(cz, sy); return b ? `${esc(sy.name)}: its brightest star would drop below naked-eye view beyond ${lyForMag(b.lum, 6).toFixed(0)} ly` : ''; };
    openModal(`<h2>📐 Distances between star systems</h2>
      <p class="muted small">Give the light-years between any pairs you know. Loreforge places the systems in 3D to fit them as closely as space allows, and warns when they can't all be true. Systems you don't give stay where you drew them, at the scale below.</p>
      <div id="dl">${rows()}</div>
      <button class="small" id="dadd">＋ Distance</button>
      <label>Scale for unmeasured systems <span class="val" id="dsv">${(+cz.lyPerUnit || 0.04)}</span> ly per map unit</label>
      <input type="range" id="ds" min="0.005" max="0.5" step="0.005" value="${+cz.lyPerUnit || 0.04}">
      <div id="dwarn"></div>
      <details class="small"><summary>How far can each sun be seen?</summary><p class="small muted">${stars.map(nearest).filter(Boolean).join('<br>') || 'Add stars to see.'}</p></details>
      <div class="modal-actions"><button data-a="reset" title="Forget the solved positions; go back to the artistic map">Reset</button><button data-a="no">Close</button><button class="primary" data-a="yes">Fit positions</button></div>`, m => {
      const dl = m.querySelector('#dl'), warnEl = m.querySelector('#dwarn');
      const redraw = () => { dl.innerHTML = rows(); };
      m.querySelector('#dadd').onclick = () => { const [a, b] = stars; cz.distances.push({ a: a.id, b: b.id, ly: +lyBetween(cz, a, b).toFixed(2) || 4 }); redraw(); };
      dl.addEventListener('change', e => { const r = e.target.closest('[data-i]'); if (!r) return; const d = cz.distances[+r.dataset.i]; d[e.target.dataset.k] = e.target.dataset.k === 'ly' ? +e.target.value : e.target.value; });
      dl.addEventListener('click', e => { const x = e.target.closest('[data-del]'); if (x) { cz.distances.splice(+x.dataset.del, 1); redraw(); } });
      m.querySelector('#ds').oninput = e => { cz.lyPerUnit = +e.target.value; m.querySelector('#dsv').textContent = e.target.value; poke++; };
      m.querySelector('[data-a=no]').onclick = () => { save(); closeModal(); drawSide(); };
      m.querySelector('[data-a=reset]').onclick = () => { for (const x of cz.systems) delete x.ly; save(); poke++; warnEl.innerHTML = '<p class="small muted">Back to the artistic positions.</p>'; };
      m.querySelector('[data-a=yes]').onclick = () => {
        const r = solveDistances(cz); save(); poke++; kNow = sciK();
        warnEl.innerHTML = r.warn.length ? `<div class="sci-warn">${r.warn.map(x => `<p class="small">⚠ ${esc(x)}</p>`).join('')}</div>` : `<p class="small">✓ Fitted ${r.fitted} systems — every distance fits.</p>`;
        if (cz.layout !== 'sci') warnEl.insertAdjacentHTML('beforeend', '<p class="small muted">Switch to 🔬 True distances to see them laid out.</p>');
      };
    });
  }
  // the measuring tape: how far between two bodies, and how long it takes to cross
  function auOf(b) { // distance from its sun, in AU, if known
    if (b.kind === 'star') return 0;
    const v = b.sci?.v || {};
    if (isMoonBody(b)) { const p = orbitParent(b); return +(p?.sci?.v?.aAU) || null; }
    return +v.aAU || null;
  }
  function drawMeasure() {
    let box = stage.querySelector('#cz-meas');
    if (!measure) { box?.remove(); return; }
    if (!box) { box = document.createElement('div'); box.id = 'cz-meas'; box.className = 'cz-meas'; stage.appendChild(box); }
    const { a, b } = measure; let body = '';
    if (!a) body = '<p class="small">Click the first thing to measure from.</p>';
    else if (!b) body = `<p class="small">From <b>${esc(a.name)}</b> — now click the second.</p>`;
    else {
      const sa = sysOf(a.systemId), sb = sysOf(b.systemId);
      let km = null, text = '';
      if (isPlaneSys(sa) || isPlaneSys(sb)) text = 'Planes sit outside ordinary space — there is no distance to measure, only the way through.';
      else if (sa !== sb) { const ly = lyBetween(cz, sa, sb); km = ly * KM_PER_LY; text = `<b>${ly < 10 ? ly.toFixed(2) : ly.toFixed(1)} light-years</b> (${sa.name} → ${sb.name})`; }
      else {
        const x = auOf(a), y = auOf(b);
        if (a === b) text = 'That is the same body twice.';
        else if (isMoonBody(b) && orbitParent(b) === a || isMoonBody(a) && orbitParent(a) === b) { const mn = isMoonBody(a) ? a : b, d = +mn.sci?.v?.distKm; if (d) { km = d; text = `<b>${Math.round(d).toLocaleString()} km</b> (${(d / KM_PER_AU).toFixed(4)} AU)`; } else text = 'Open 🔭 Science on the moon to give it an orbit first.'; }
        else if (x != null && y != null) { const lo = Math.abs(x - y), hi = x + y; km = lo * KM_PER_AU; text = `<b>${lo.toFixed(2)}–${hi.toFixed(2)} AU</b> — closest when they line up on the same side of the sun, farthest on opposite sides<br><span class="muted">${Math.round(lo * KM_PER_AU / 1e6).toLocaleString()}–${Math.round(hi * KM_PER_AU / 1e6).toLocaleString()} million km</span>`; }
        else text = 'Give both an orbit in 🔭 Science to measure between them.';
      }
      const speed = SPEEDS.find(s => s[0] === (cz.speed || 'light')) || SPEEDS[0];
      body = `<p class="small" style="margin:0 0 6px">${esc(a.name)} ↔ ${esc(b.name)}</p><p class="small" style="margin:0 0 6px">${text}</p>
        ${km ? `<label class="small" style="margin:0">Travelling as</label><select id="msp">${SPEEDS.map(s => `<option value="${s[0]}" ${s === speed ? 'selected' : ''}>${s[1]}</option>`).join('')}<option value="custom" ${cz.speed === 'custom' ? 'selected' : ''}>Custom (× light speed)</option></select>
          ${cz.speed === 'custom' ? `<input type="number" id="mcs" step="any" min="0.0000001" value="${+cz.speedC || 0.5}" style="margin-top:4px">` : ''}
          <p class="small" style="margin:6px 0 0">⏱ <b>${travelTime(km, cz.speed === 'custom' ? +cz.speedC || 0.5 : speed[2])}</b>${sa !== sb ? ` · light takes ${travelTime(km, 1)}` : ''}</p>` : ''}`;
    }
    box.innerHTML = `<div class="row" style="justify-content:space-between;align-items:center;margin-bottom:4px"><b>📏 Measure</b><button class="small shrink" id="mx">✕</button></div>${body}`;
    box.querySelector('#mx').onclick = () => { measure = null; main.querySelector('#cz-measure').classList.remove('on'); drawMeasure(); poke++; };
    box.querySelector('#msp')?.addEventListener('change', e => { cz.speed = e.target.value; save(); drawMeasure(); });
    box.querySelector('#mcs')?.addEventListener('change', e => { cz.speedC = +e.target.value; save(); drawMeasure(); });
  }

  function switchTo(id) {
    cz.current = id; save();
    if (id === 'all') { kNow = sciK(); const far = Math.max(300, ...cz.systems.map(x => Math.hypot(...SY(x)))); cam.focus = [0, 0, 0]; cam.dist = Math.min(4000, far * 1.9 + 300); }
    else { cam.focus = [0, 0, 0]; cam.dist = 420; }
    cam.tx = cam.ty = cam.tz = 0;
    selected = null; render(main);
  }
  // a new solar system: its own star, its own place in the universe, and (optionally) a Encyclopaedia entry
  function systemDialog(sys, mode) {
    const isNew = !sys, plane = isNew ? mode === 'plane' : isPlaneSys(sys);
    openModal(`<h2>${isNew ? (plane ? '🌀 New plane or dimension' : '☀️ New star system') : 'Edit ' + esc(sys.name)}</h2>
      ${plane && isNew ? '<p class="muted small">A plane sits apart from the star systems of the Material Plane, as its own realm in the chart: the Feywild, the Shadowfell, an elemental plane, a demiplane. Its places sit inside it in the Encyclopaedia.</p>' : ''}
      <label>Name</label><input id="sn" value="${esc(sys?.name || '')}" placeholder="${plane ? 'e.g. The Feywild, the Plane of Fire, the Dreaming' : 'e.g. The Verdant Reach, the Twin Suns'}" autofocus>
      <label>Dimension</label><select id="sdim">${isNew && plane ? '<option value="__own">A dimension of its own</option>' : ''}${dimsOf().map(d => `<option value="${d.id}" ${(sys ? sys.dimId === d.id : !plane && d.material) ? 'selected' : ''}>${esc(d.name)}</option>`).join('')}</select>
      <div class="row"><div><label>${plane ? 'Colour' : 'Star colour'}</label><input type="color" id="sc" value="${esc(sys?.color || (plane ? ['#c77dff', '#4cc9a0', '#6a7bd8', '#e05a8a'][cz.systems.length % 4] : ['#f4b740', '#ff7a4a', '#8ec5ff', '#ffe9a8', '#c77dff'][cz.systems.length % 5]))}"></div><div></div></div>
      ${isNew ? `<label class="check"><input type="checkbox" id="sstar" checked> ${plane ? 'Show the plane itself at its centre' : 'Put a star at its centre'}</label>
      <p class="muted small" style="margin:6px 0 0">📖 It gets an Encyclopaedia entry ${plane ? 'inside the Cosmos, beside the Material Plane' : 'inside the Material Plane'}, and so does everything you add to it.</p>` : ''}
      <div class="modal-actions"><button data-a="no">Cancel</button><button class="primary" data-a="yes">${isNew ? 'Create' : 'Save'}</button></div>`, m => {
      const done = () => {
        const name = m.querySelector('#sn').value.trim() || (plane ? 'New plane' : 'New system'), color = m.querySelector('#sc').value;
        const dimSel = m.querySelector('#sdim').value;
        if (!isNew) { const own = dimsOf().find(d => d.id === sys.dimId && !d.material && d.name === sys.name && cz.systems.filter(x => x.dimId === d.id).length === 1); if (own) own.name = name; sys.name = name; sys.color = color; if (dimSel && dimSel !== '__own') sys.dimId = dimSel; const e = getEntry(sys.entryId); if (e && e.name !== name && confirm(`Rename its Encyclopaedia entry to “${name}” too?`)) e.name = name; save(); closeModal(); render(main); return; }
        if (!plane) ensureSystem();
        // star systems spread round the middle; planes float apart, in a ring above
        const i = cz.systems.length, a = i * 2.4, R = plane ? 1000 + i * 60 : 420 + i * 120;
        const ns = { id: uid(), name, color, kind: plane ? 'plane' : 'system', x: Math.cos(a) * R, y: plane ? -300 - (i % 3) * 90 : (i % 2 ? 1 : -1) * 40, z: Math.sin(a) * R, entryId: '' };
        ensureCosmosRoots(w); const e = newEntry('location', name); const kf = e.fields.find(f => f.k === 'Kind'); if (kf) kf.v = plane ? 'Plane' : 'Star system'; e.parentId = plane ? cz.rootId : cz.materialId; ns.entryId = e.id;
        if (dimSel && dimSel !== '__own') ns.dimId = dimSel;
        cz.systems.push(ns); ensureDimensions(w);
        if (m.querySelector('#sstar').checked) {
          if (plane) cz.bodies.push({ id: uid(), name, kind: 'plane', color, size: 7, rings: false, mapIds: [], entryId: ns.entryId, desc: '', systemId: ns.id, x: 0, y: 0, z: 0 });
          else cz.bodies.push({ id: uid(), name: name.replace(/\b(system|reach)\b/i, '').trim() ? `${name.replace(/^the\s+/i, '').replace(/\s+system$/i, '')} Star` : 'New star', kind: 'star', color, size: 6, rings: false, mapIds: [], entryId: '', desc: '', systemId: ns.id, x: 0, y: 0, z: 0 });
        }
        ensureBodyEntries(w); save(); closeModal(); toast(`Created ${name}`); switchTo(ns.id);
      };
      m.addEventListener('click', e => { const a = e.target.dataset.a; if (a === 'no') closeModal(); if (a === 'yes') done(); });
      m.querySelector('#sn').addEventListener('keydown', e => { if (e.key === 'Enter') done(); });
    });
  }
  main.querySelectorAll('[data-sys]').forEach(b => b.onclick = () => switchTo(b.dataset.sys));
  const sysdrop = main.querySelector('#sysdrop');
  if (sysdrop) {
    const drawList = () => {
      const q = main.querySelector('#sysq').value.trim().toLowerCase();
      const list = byName().filter(x => !q || x.name.toLowerCase().includes(q));
      main.querySelector('#syslist').innerHTML = list.map(x => { const n = cz.bodies.filter(b => b.systemId === x.id).length;
        return `<button class="sys-row ${x.id === cur ? 'on' : ''}" data-pick-sys="${x.id}"><span class="cz-sys-dot" style="background:${esc(x.color || '#f4b740')};color:${esc(x.color || '#f4b740')}"></span>${isPlaneSys(x) ? '🌀 ' : ''}${esc(x.name)}<small>${n}</small></button>`; }).join('')
        || '<p class="small muted" style="margin:6px">No solar system by that name.</p>';
    };
    main.querySelector('#sysbtn').onclick = e => { e.stopPropagation(); sysdrop.classList.toggle('hidden'); if (!sysdrop.classList.contains('hidden')) { drawList(); main.querySelector('#sysq').focus(); } };
    main.querySelector('#sysq').addEventListener('input', drawList);
    main.querySelector('#sysq').addEventListener('keydown', e => { if (e.key === 'Enter') { const f = main.querySelector('[data-pick-sys]'); if (f) switchTo(f.dataset.pickSys); } if (e.key === 'Escape') sysdrop.classList.add('hidden'); });
    sysdrop.addEventListener('click', e => { const b = e.target.closest('[data-pick-sys]'); if (b) switchTo(b.dataset.pickSys); });
    const closeDrop = e => { if (!document.body.contains(sysdrop)) return document.removeEventListener('pointerdown', closeDrop); if (!e.target.closest('.sys-pick')) sysdrop.classList.add('hidden'); };
    document.addEventListener('pointerdown', closeDrop);
  }
  main.querySelector('#cz-addsys')?.addEventListener('click', () => systemDialog(null));
  main.querySelector('#cz-addplane')?.addEventListener('click', () => systemDialog(null, 'plane'));
  main.querySelector('#cz-add').onclick = () => bodyDialog(null);
  main.querySelector('#cz-link').onclick = () => linkDialog(null, selected?.kind === 'body' ? selected.id : null);
  main.querySelector('#cz-spin').onclick = e => { cam.spin = !cam.spin; e.target.textContent = cam.spin ? '⏸ Pause' : '▶ Spin'; };
  main.querySelector('#cz-example')?.addEventListener('click', example);
  main.querySelectorAll('[data-lay]').forEach(b => b.onclick = () => { cz.layout = b.dataset.lay; save(); switchTo('all'); });
  main.querySelector('#cz-ly')?.addEventListener('change', e => { cz.showLy = e.target.checked; save(); poke++; });
  main.querySelector('#cz-dist')?.addEventListener('click', () => distancesDialog());
  main.querySelector('#cz-measure').onclick = e => { measure = measure ? null : { a: null, b: null }; e.target.classList.toggle('on', !!measure); poke++; drawMeasure(); };
  main.querySelector('#cz-add2')?.addEventListener('click', () => bodyDialog(null));
  main.querySelector('#cz-clock').onclick = () => clockDialog(selected?.kind === 'body' ? dimOfSys(sysOf(cz.bodies.find(b => b.id === selected.id)?.systemId))?.id : cur !== 'all' ? sysOf(cur)?.dimId : null);
  main.querySelector('#cz-dimnames').onchange = e => { cz.showDimNames = e.target.checked; save(); poke++; };
  main.querySelector('#cz-back')?.addEventListener('click', () => { try { sessionStorage.removeItem('lf-cz-back'); } catch { /* ignore */ } });
  if (focusTarget) {
    kNow = sciK();
    const b = focusTarget.bodyId && cz.bodies.find(x => x.id === focusTarget.bodyId), sy = b ? sysOf(b.systemId) : sysOf(focusTarget.systemId);
    if (b) { selected = { kind: 'body', id: b.id }; cam.focus = P(b); cam.dist = 380; }
    else if (sy) { cam.focus = SY(sy); cam.dist = 600; }
  }
  drawSide();
  raf = requestAnimationFrame(loop);
  return () => cancelAnimationFrame(raf);
}

function shade(hex, f) {
  const n = parseInt(hex.replace('#', ''), 16);
  const ch = s => Math.max(0, Math.min(255, Math.round(((n >> s) & 255) * (1 + f))));
  return `rgb(${ch(16)},${ch(8)},${ch(0)})`;
}

// ---------- a world's own details: continents, day, year, months, seasons ----------
const WORLDISH = ['planet', 'gasgiant', 'dwarf', 'moon'];
function worldCalendar(w, entryId) { if (!entryId) return null; if (w.calendar.planetId === entryId) return w.calendar; return (w.calendars || []).find(c => c.planetId === entryId) || null; }
function worldDetailsHTML(d) {
  const w = W(), cal = worldCalendar(w, d.entryId), wd = d.world || {};
  const contNow = d.entryId ? w.entries.filter(e => e.type === 'location' && parentOf(e) === d.entryId && /continent/i.test(placeKind(e))).length : 0;
  const v = {
    continents: wd.continents ?? (contNow || 1), hours: wd.hours ?? (+cal?.hoursPerDay || 24),
    yearDays: wd.yearDays ?? (cal ? cal.months.reduce((a, x) => a + (+x.days || 0), 0) : 360), months: wd.months ?? (cal ? cal.months.length : 12),
    seasons: wd.seasons ?? (cal?.seasons || ['Winter', 'Spring', 'Summer', 'Autumn']), useMain: wd.useMain ?? (cal ? cal === w.calendar : !(w.calendars || []).length && !w.calendar.planetId),
  };
  return `<details id="wdet" class="wd-box ${WORLDISH.includes(d.kind) ? '' : 'hidden'}" ${d.entryId && !wd.continents ? '' : 'open'}><summary>🌍 World details <span class="muted small">— continents, days, years and seasons</span></summary>
    <div class="row"><div><label>Continents</label><input id="wd-c" type="number" min="0" max="12" value="${v.continents}"></div><div><label>Hours in a day</label><input id="wd-h" type="number" min="1" step="0.5" value="${v.hours}"></div></div>
    <div class="row"><div><label>Days in a year</label><input id="wd-y" type="number" min="1" value="${v.yearDays}"></div><div><label>Months in a year</label><input id="wd-m" type="number" min="1" max="40" value="${v.months}"></div></div>
    <label>Seasons, in order <span class="muted small">(comma separated)</span></label><input id="wd-s" value="${esc(v.seasons.join(', '))}">
    <label>Calendar</label><select id="wd-cal"><option value="own" ${v.useMain ? '' : 'selected'}>Its own calendar (compare it on the Cosmos timeline)</option><option value="main" ${v.useMain ? 'selected' : ''}>The world's main calendar (this is the home world)</option></select>
    <p class="muted small" style="margin:6px 0">Saving makes sure it has a Encyclopaedia entry, adds any missing continents inside it and sets up its calendar. Month names and dates can be changed later in Timeline → 🗓 Calendar settings.</p>
    <button type="button" class="small" id="wd-map">🗺️ Save, then generate a map with these continents</button></details>`;
}
function readWorldDetails(m) {
  const n = id => +m.querySelector(id).value;
  return { continents: Math.max(0, Math.min(12, Math.round(n('#wd-c') || 0))), hours: Math.max(0.5, n('#wd-h') || 24), yearDays: Math.max(1, Math.round(n('#wd-y') || 360)), months: Math.max(1, Math.min(40, Math.round(n('#wd-m') || 12))),
    seasons: m.querySelector('#wd-s').value.split(',').map(x => x.trim()).filter(Boolean), useMain: m.querySelector('#wd-cal').value === 'main' };
}
// months that add up to the year, keeping the names you already have
function shapeMonths(old, count, days, seed) {
  const r = rng(seed + ':months'), base = Math.floor(days / count), extra = days - base * count;
  return Array.from({ length: count }, (_, i) => ({ name: old[i]?.name || realmBase(r) + r.pick(['', 'mont', 'tide', 'fall', 'moon', 'rise']), days: base + (i < extra ? 1 : 0) }));
}
function applyWorldDetails(b) {
  const w = W(), wd = b.world;
  // a Encyclopaedia entry for the world, inside its system
  let ent = getEntry(b.entryId);
  ensureSystemEntries(w);
  if (!ent) { ensureCosmosRoots(w); ent = newEntry('location', b.name); const kf = ent.fields.find(f => f.k === 'Kind'); if (kf) kf.v = KINDS[b.kind]?.[1] || 'Planet'; b.entryId = ent.id; }
  const setF = (k, v) => { const f = ent.fields.find(x => x.k.toLowerCase() === k.toLowerCase()); if (f) f.v = v; else ent.fields.push({ k, v }); };
  setF('Day length', `${wd.hours} hours`); setF('Year length', `${wd.yearDays} days, ${wd.months} months`); if (wd.seasons.length) setF('Seasons', wd.seasons.join(', '));
  // its calendar
  let cal = worldCalendar(w, ent.id);
  if (wd.useMain) { if (cal && cal !== w.calendar) w.calendars = w.calendars.filter(c => c !== cal); cal = w.calendar; cal.planetId = ent.id; }
  else if (!cal || cal === w.calendar) { if (cal === w.calendar) w.calendar.planetId = ''; cal = { id: uid(), name: `${b.name} calendar`, planetId: ent.id, hoursPerDay: wd.hours, epoch: 0, months: [], weekdays: [...w.calendar.weekdays], eras: [] }; (w.calendars = w.calendars || []).push(cal); }
  const yl = cal.months.reduce((a, x) => a + (+x.days || 0), 0);
  if (cal.months.length !== wd.months || yl !== wd.yearDays) { const n = changeMonths(cal, () => { cal.months = shapeMonths(cal.months, wd.months, wd.yearDays, b.name); }); if (n) toast(`${n} date${n === 1 ? '' : 's'} moved so ${n === 1 ? 'it stays' : 'they stay'} on the same day in ${b.name}’s new months`); }
  cal.hoursPerDay = wd.hours; cal.seasons = wd.seasons;
  // continents: add any that are missing (existing ones are never removed)
  const have = w.entries.filter(e => e.type === 'location' && parentOf(e) === ent.id && /continent/i.test(placeKind(e))).length;
  const r = rng(b.name + ':continents:' + have);
  for (let i = have; i < wd.continents; i++) { let nm; for (let k = 0; k < 20; k++) { nm = continentName(r); if (!w.entries.some(e => e.name === nm)) break; } const c = makePlace(w, nm, 'Continent', ent.id); c.summary = `A continent of ${b.name}.`; }
  save();
  toast(`${b.name}: ${wd.continents} continent${wd.continents === 1 ? '' : 's'}, ${wd.yearDays}-day year, ${wd.hours}-hour days${wd.useMain ? ' (main calendar)' : ' (own calendar)'}`);
}
