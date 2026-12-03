// 🛢 Dimensions: every universe in the world, as slices of a cylinder you can spin, or as a wheel of rings and sectors.
// Each dimension has its own look, notes and laws, standard clock and time flow against the Material Plane.
import { W, save, uid, getEntry, TIME_UNITS, DEFAULT_CLOCK, clockOf, unitSec, dimRatio, dimsOf, materialDim, ensureDimensions, allCalendars, dimOfCalendar, flowOf } from '../store.js';
import { esc, md, toast, openModal, closeModal, confirmDialog, go, sliderHTML, bindSlider, tipHTML, bindTips } from '../util.js';

const D2R = Math.PI / 180;
const cz = () => W().cosmos;
const sorted = () => [...dimsOf()].sort((a, b) => (a.order ?? 0) - (b.order ?? 0));
const dimById = id => dimsOf().find(d => d.id === id);
const dimSystems = d => (cz().systems || []).filter(s => s.dimId === d.id);
const bodyDim = b => { const sy = (cz().systems || []).find(s => s.id === b?.systemId); return sy && dimById(sy.dimId); };
const UNIT_SING = Object.fromEntries(TIME_UNITS);
// singular when the number as shown is 1 (so 0.99997 hours, shown as “1”, is “1 hour”)
const unitWord = (u, n) => (Math.abs(+(+n).toPrecision(3) - 1) < 1e-9 ? u : UNIT_SING[u] || u + 's');

// ---------- time words ----------
const nice = v => { const a = Math.abs(v); return a >= 1000 ? Math.round(v).toLocaleString() : a >= 10 ? (+v.toFixed(1)).toString() : a >= 0.0001 || a === 0 ? (+v.toPrecision(3)).toString() : v.toExponential(2); };
// a Material Plane duration (seconds) in the friendliest unit
export function humanSec(sec, clock = clockOf(materialDim())) {
  const order = ['century', 'decade', 'year', 'month', 'week', 'day', 'hour', 'minute', 'second'];
  for (const u of order) { const s = unitSec(clock, u); if (sec >= s * 0.999) { const n = sec / s; if (u === 'minute' || u === 'hour') { const per = u === 'hour' ? clock.mh : clock.sm; let whole = Math.floor(n), rest = Math.round((n - whole) * per); if (rest >= per) { whole++; rest = 0; } if (rest < 1) return `${whole} ${unitWord(u, whole)}`; return rest >= 1 ? `${whole} ${unitWord(u, whole)} ${rest} ${u === 'hour' ? 'min' : 's'}` : `${nice(n)} ${unitWord(u, n)}`; } return `${nice(n)} ${unitWord(u, n)}`; } }
  return `${nice(sec)} seconds`;
}
// "1 day in the Feywild = 0.01 days in the Material Plane" and what it means
export function flowSentence(d) {
  if (!d || d.material) return 'Time here is the yardstick every other dimension is measured against.';
  const f = d.flow || { n1: 1, u1: 'day', n2: 1, u2: 'day' }, r = dimRatio(d), mat = materialDim();
  const daySec = unitSec(clockOf(d), 'day') * r;
  const homeDay = unitSec(clockOf(mat), 'day') / r;
  return `${nice(+f.n1)} ${unitWord(f.u1, +f.n1)} here = ${nice(+f.n2)} ${unitWord(f.u2, +f.n2)} in ${mat?.name || 'the Material Plane'}. A day spent here is ${humanSec(daySec)} back home; ${r < 1 ? 'a day at home is ' + humanSec(homeDay, clockOf(d)) + ' here' : r > 1 ? 'time here runs ' + nice(r) + '× slower than at home' : 'time runs the same'}.`;
}
// the maths for one calendar: its day in its dimension's days and in Material Plane days
export function calendarFlowMaths(cal) {
  const dim = dimOfCalendar(cal); if (!dim || dim.material) return '';
  const mat = materialDim(), hpd = +cal.hoursPerDay > 0 ? +cal.hoursPerDay : 24;
  const inDim = hpd / clockOf(dim).hd, matHours = hpd * flowOf(cal), inMat = matHours / clockOf(mat).hd;
  return `1 day = ${nice(inDim)} ${dim.name.replace(/^The /, '')} day${Math.abs(inDim - 1) < 1e-9 ? '' : 's'} = ${nice(inMat)} ${mat?.name ? mat.name.replace(/^The /, '') : 'Material'} days (${humanSec(matHours * unitSec(clockOf(mat), 'hour'))})`;
}

// ---------- standard clock & time flow dialog ----------
export function clockDialog(dimId, onDone) {
  ensureDimensions(W());
  let cur = dimById(dimId) || materialDim() || sorted()[0];
  const draw = m => {
    const c = clockOf(cur), f = cur.flow || { n1: 1, u1: 'day', n2: 1, u2: 'day' }, mat = materialDim();
    const unitSel = (id, v) => `<select id="${id}" style="width:auto">${TIME_UNITS.map(([u, pl]) => `<option value="${u}" ${u === v ? 'selected' : ''}>${pl}</option>`).join('')}</select>`;
    const num = (k, label, hint) => `<label class="dc-f"><span>${label}</span><input type="number" min="0.0001" step="any" data-ck="${k}" value="${c[k]}"><span class="muted small">${hint}</span></label>`;
    m.innerHTML = `<h2>🕰 Standard clock</h2>
      <p class="muted small" style="margin-top:0">Each dimension’s own idea of a minute, an hour, a day and a year. New calendars start from their dimension’s clock, so a single world can simply use this as its calendar’s base.</p>
      <div class="seg small" style="flex-wrap:wrap;margin-bottom:10px">${sorted().map(d => `<button data-dc="${d.id}" class="${d === cur ? 'on' : ''}"><span class="era-sw" style="--ec:${esc(d.color)};margin:0 4px 0 0;display:inline-block"></span>${esc(d.name)}</button>`).join('')}</div>
      <div class="dc-grid">${num('sm', 'Seconds in a minute', '')}${num('mh', 'Minutes in an hour', '')}${num('hd', 'Hours in a day', '')}${num('dw', 'Days in a week', '')}${num('dm', 'Days in a month', '')}${num('my', 'Months in a year', '')}${num('dy', 'Days in a year', `${c.dm * c.my !== c.dy ? `(${c.dm}×${c.my} = ${c.dm * c.my})` : ''}`)}</div>
      <p class="muted small" style="margin:4px 0 0">A decade is 10 years and a century 100.</p>
      ${cur.material ? `<p class="small" style="margin-top:12px">⏳ ${esc(flowSentence(cur))}</p>` : `<h3 style="margin:14px 0 6px">⏳ Time flow</h3>
        <div class="row dc-eq" style="gap:6px;align-items:center;flex-wrap:wrap"><input type="number" id="fn1" step="any" min="0" value="${f.n1}" style="width:90px">${unitSel('fu1', f.u1)}<span>in ${esc(cur.name)} =</span>
          <input type="number" id="fn2" step="any" min="0" value="${f.n2}" style="width:90px">${unitSel('fu2', f.u2)}<span>in ${esc(mat?.name || 'the Material Plane')}</span></div>
        <p class="small" id="dc-say" style="margin:8px 0 0">${esc(flowSentence(cur))}</p>
        ${(() => { const cals = allCalendars().filter(k => dimOfCalendar(k)?.id === cur.id); return cals.length ? `<p class="small muted" style="margin:6px 0 0">${cals.map(k => `🪐 <b>${esc(k.name || 'Calendar')}</b>: ${esc(calendarFlowMaths(k))}`).join('<br>')}</p>` : ''; })()}`}
      <div class="modal-actions"><button class="primary" data-a="done">Done</button></div>`;
  };
  openModal('', m => {
    draw(m);
    m.addEventListener('click', e => {
      const t = e.target.closest('[data-dc],[data-a]'); if (!t) return;
      if (t.dataset.dc) { cur = dimById(t.dataset.dc); draw(m); return; }
      if (t.dataset.a === 'done') { save(); closeModal(); onDone?.(); }
    });
    m.addEventListener('change', e => {
      const t = e.target;
      if (t.dataset.ck) { const old = clockOf(cur); cur.clock = { ...old, [t.dataset.ck]: Math.max(0.0001, +t.value || DEFAULT_CLOCK[t.dataset.ck]) }; if ((t.dataset.ck === 'dm' || t.dataset.ck === 'my') && Math.abs(old.dy - old.dm * old.my) < 1e-9) cur.clock.dy = cur.clock.dm * cur.clock.my; }
      if (['fn1', 'fn2', 'fu1', 'fu2'].includes(t.id)) cur.flow = { n1: +m.querySelector('#fn1').value || 1, u1: m.querySelector('#fu1').value, n2: +m.querySelector('#fn2').value || 1, u2: m.querySelector('#fu2').value };
      save(); draw(m);
    });
  });
}

// ---------- connections between dimensions ----------
function connectionsOf(d) {
  const c = cz(), out = [];
  for (const l of c.links || []) {
    if (l.kind === 'orbit') continue;
    const a = c.bodies.find(b => b.id === l.a), b = c.bodies.find(b => b.id === l.b); if (!a || !b) continue;
    const da = bodyDim(a), db = bodyDim(b); if (!da || !db || da === db) continue;
    if (da !== d && db !== d) continue;
    const here = da === d ? a : b, there = da === d ? b : a;
    out.push({ l, here, there, other: da === d ? db : da });
  }
  return out;
}
const sysName = b => (cz().systems || []).find(s => s.id === b.systemId)?.name || '';

// ---------- the D&D 5e Great Wheel ----------
const OUTER = [['Mount Celestia', '#f6e7a1'], ['Bytopia', '#d9e8a0'], ['Elysium', '#a8e0a0'], ['The Beastlands', '#7fcf8a'], ['Arborea', '#6fc8b8'], ['Ysgard', '#7fb0e0'], ['Limbo', '#9a8fe0'], ['Pandemonium', '#8a6fc0'],
  ['The Abyss', '#b0405a'], ['Carceri', '#a0506e'], ['Hades', '#7a6a70'], ['Gehenna', '#a06040'], ['The Nine Hells', '#c0402a'], ['Acheron', '#a08070'], ['Mechanus', '#b8b0a0'], ['Arcadia', '#e0d090']];
function greatWheel() {
  const c = cz(), dims = c.dimensions, byName = n => dims.find(d => d.name.toLowerCase().replace(/^the /, '') === n.toLowerCase().replace(/^the /, ''));
  const make = (name, color, notes = '') => { let d = byName(name); if (!d) { d = { id: uid(), name, color, opacity: 0.55, notes, clock: { ...DEFAULT_CLOCK }, flow: { n1: 1, u1: 'day', n2: 1, u2: 'day' }, order: dims.length }; dims.push(d); } return d; };
  const mat = materialDim();
  const fey = make('The Feywild', '#7be0a0', 'The Material Plane’s bright, wild echo, home of the fey. Time often runs strangely here.');
  const shadow = make('The Shadowfell', '#6a6f8a', 'The Material Plane’s dark, grey echo: a land of shadow, despair and the restless dead.');
  const eth = make('The Ethereal Plane', '#c8d8f0', 'A misty border that touches the Material Plane and the Inner Planes.');
  const inner = [make('Plane of Air', '#cfe8ff'), make('Plane of Earth', '#b08a5a'), make('Plane of Fire', '#ff7a3a'), make('Plane of Water', '#3a8ad8'), make('The Elemental Chaos', '#9a7ad0')];
  const astral = make('The Astral Plane', '#d8d0ff', 'A silver void of thought that links the Material Plane to the Outer Planes.');
  const out = make('The Outlands', '#c0a878', 'The neutral land at the hub of the Outer Planes, where the city of Sigil hangs above an endless spire.');
  const outer = OUTER.map(([n, col]) => make(n, col));
  const even = (list, start = -90) => list.map((d, i) => ({ id: uid(), a: i * 360 / list.length + start, dimId: d.id }));
  c.wheel = { rings: [
    { id: uid(), r: 0.2, sectors: even([mat]) },
    { id: uid(), r: 0.35, sectors: even([shadow, fey], 0) },
    { id: uid(), r: 0.42, sectors: even([eth]) },
    { id: uid(), r: 0.57, sectors: even(inner) },
    { id: uid(), r: 0.64, sectors: even([astral]) },
    { id: uid(), r: 0.72, sectors: even([out]) },
    { id: uid(), r: 1, sectors: even(outer) },
  ] };
  save();
}
function defaultWheel() {
  const ds = sorted(), mat = materialDim() || ds[0], rest = ds.filter(d => d !== mat);
  return { rings: [{ id: uid(), r: 0.3, sectors: [{ id: uid(), a: -90, dimId: mat?.id || '' }] }, { id: uid(), r: 1, sectors: (rest.length ? rest : [null]).map((d, i, l) => ({ id: uid(), a: i * 360 / l.length - 90, dimId: d?.id || '' })) }] };
}

// ---------- the page ----------
let shape = 'cylinder', selId = null, wheelSel = null;
const camC = { yaw: 0.5, pitch: 0.42, dist: 1 };

export function render(main, arg) {
  const w = W(); ensureDimensions(w);
  if (arg === 'wheel' || arg === 'cylinder') shape = arg;
  const c = cz(); if (!c.wheel) c.wheel = defaultWheel();
  if (selId && !dimById(selId)) selId = null;
  let raf = 0, hits = [], hover = null, drag = null, wheelHit = null, ro = null;
  const draw = () => {
    main.innerHTML = `
      <div class="page-head"><h1>Dimensions</h1>
        <div class="seg small shrink" style="width:auto"><button data-shape="cylinder" class="${shape === 'cylinder' ? 'on' : ''}">🛢 Cylinder</button><button data-shape="wheel" class="${shape === 'wheel' ? 'on' : ''}">☸ Wheel</button></div>
        ${shape === 'wheel' ? `<button id="wh-ring" title="Add a ring round the outside">＋ Ring</button><button id="wh-dnd" title="Lay the wheel out as D&D 5e’s Great Wheel, adding any planes you don’t have yet">☸ D&D 5e default</button>` : ''}<span style="flex:1"></span>
        <label class="row shrink" style="margin:0;gap:6px;font-weight:400"><input type="checkbox" id="dm-names" ${c.showDimNames !== false ? 'checked' : ''} style="width:auto"> Dimension names</label>
        <button id="dm-clock">🕰 Standard clock</button><a class="btn" href="#/cosmos">🌌 Cosmos</a><button class="primary" id="dm-add">＋ Dimension</button><button class="icon" data-tip-show="dims">?</button></div>
      ${tipHTML('dims', 'Dimensions', `<p>Each dimension is a universe of its own (the Material Plane, the Feywild, a dream realm…), with its own worlds, laws and flow of time. The <b>Cylinder</b> stacks them as slices you can spin and zoom; zoom in to see the portals that join them. The <b>Wheel</b> lays them out in rings and sectors where position carries meaning, like D&D’s Great Wheel; drag any border to reshape it.</p><p>Click a dimension to see its laws, its clock and every crossing to another dimension, with links straight to the worlds.</p>`)}
      <div class="dm-wrap"><div class="dm-stage" id="dm-stage"><canvas id="dm-cv"></canvas><div class="tl-tip hidden" id="dm-tip"></div>
        <div class="dm-hint muted small">${shape === 'wheel' ? 'Drag a ring’s edge or a sector’s border to reshape · click a sector to choose its dimension · drag a dimension from the list onto a sector' : 'Drag to spin · scroll to zoom (closer shows the crossings) · click a slice'}</div></div>
        <aside class="dm-side" id="dm-side"></aside></div>`;
    bindTips(main);
    main.querySelectorAll('[data-shape]').forEach(b => b.onclick = () => { shape = b.dataset.shape; wheelSel = null; draw(); paint(); });
    main.querySelector('#dm-names').onchange = e => { c.showDimNames = e.target.checked; save(); paint(); };
    main.querySelector('#wh-ring')?.addEventListener('click', () => { const rs = c.wheel.rings, n = rs.length; rs.forEach((r, i) => { r.r = r.r * n / (n + 1); }); rs.push({ id: uid(), r: 1, sectors: [{ id: uid(), a: -90, dimId: '' }] }); save(); paint(); toast('Added an outer ring. Click it to choose its dimension, or split it into sectors.'); });
    main.querySelector('#wh-dnd')?.addEventListener('click', async () => { if (!(await confirmDialog('Lay out the wheel as D&D 5e’s Great Wheel? Missing planes (the Feywild, the Elemental planes, the 16 Outer Planes…) are added as dimensions; ones you already have are reused.', 'Build the Great Wheel'))) return; greatWheel(); wheelSel = null; draw(); paint(); toast('The Great Wheel is laid out. Drag any border to make it your own.'); });
    main.querySelector('#dm-clock').onclick = () => clockDialog(selId, () => side());
    main.querySelector('#dm-add').onclick = () => { const d = { id: uid(), name: 'New dimension', color: ['#7be0a0', '#c77dff', '#ff9a6a', '#6ab0ff', '#e0c060'][dimsOf().length % 5], opacity: 0.5, notes: '', clock: { ...DEFAULT_CLOCK }, flow: { n1: 1, u1: 'day', n2: 1, u2: 'day' }, order: Math.max(0, ...dimsOf().map(x => x.order ?? 0)) + 1 }; c.dimensions.push(d); selId = d.id; save(); side(); toast('Added a dimension. Name it in the panel.'); };
    wire(); side();
  };

  // ---------- the right panel ----------
  function side() {
    const el = main.querySelector('#dm-side'); if (!el) return;
    const d = selId && dimById(selId);
    if (shape === 'wheel' && wheelSel) return wheelSide(el);
    if (!d) {
      el.innerHTML = `<h4>Dimensions</h4><p class="muted small" style="margin-top:0">${shape === 'cylinder' ? 'Top of the list is the top of the cylinder. Drag to reorder.' : 'Drag a dimension onto a sector of the wheel.'}</p>
        <ul class="dm-list">${sorted().map(x => `<li draggable="true" data-dd="${x.id}"><span class="dm-grip">⋮⋮</span><span class="era-sw" style="--ec:${esc(x.color)};margin:0"></span><a href="#" data-pick="${x.id}">${esc(x.name)}</a><span class="muted small">${dimSystems(x).length} realm${dimSystems(x).length === 1 ? '' : 's'}</span></li>`).join('')}</ul>
`;
      listDnD(el);
      return;
    }
    const conns = connectionsOf(d), syss = dimSystems(d);
    el.innerHTML = `<div class="row" style="align-items:center;gap:6px"><a href="#" id="dm-back" class="small">← All dimensions</a></div>
      <h4 style="margin-top:8px">${d.material ? '🌍' : '🌀'} Dimension</h4>
      <input id="dm-name" value="${esc(d.name)}" style="font-family:var(--display);font-size:1.3em;margin-bottom:8px">
      <div class="row" style="gap:10px;align-items:center"><label style="margin:0">Colour</label><input type="color" id="dm-col" value="${esc(d.color)}" style="width:48px;height:32px;padding:0">
        <div style="flex:1">${sliderHTML({ id: 'dm-op', label: 'Opacity', min: 0.1, max: 1, step: 0.05, value: d.opacity ?? 0.5, fmt: v => Math.round(v * 100) + '%' })}</div></div>
      <label>Notes & laws</label><textarea id="dm-notes" rows="5" placeholder="What is true here? e.g. “A creature that knows your true name can command you.” “Iron burns the fey.” “No one here can lie.”">${esc(d.notes || '')}</textarea>
      <label>⏳ Time</label><p class="small" style="margin:0 0 6px">${esc(flowSentence(d))}</p><button class="small" id="dm-clk">🕰 Clock & time flow…</button>
      <label>Realms here</label>${syss.length ? `<ul class="link-list">${syss.map(s => `<li><a href="#" data-sys="${s.id}">${s.kind === 'plane' ? '🌀' : '☀️'} ${esc(s.name)}</a><span class="muted small">${(c.bodies || []).filter(b => b.systemId === s.id).length} bodies</span></li>`).join('')}</ul>` : '<p class="muted small" style="margin:0">None yet. Move a star system or plane here from the Cosmos (its ✎ Rename / colour).</p>'}
      <label>Crossings to other dimensions</label>${conns.length ? `<ul class="link-list dm-conns">${conns.map(x => `<li><span>${x.l.kind === 'portal' ? '🌀' : '🚀'} ${esc(x.l.label || (x.l.kind === 'portal' ? 'Portal' : 'Route'))}</span>
          <span class="small"><a href="#" data-body="${x.here.id}">${esc(x.here.name)}</a> <span class="muted">(${esc(sysName(x.here))})</span> → <a href="#" data-body="${x.there.id}">${esc(x.there.name)}</a>${x.other.name === x.there.name ? '' : ` <span class="muted">in ${esc(x.other.name)}</span>`}</span></li>`).join('')}</ul>`
        : '<p class="muted small" style="margin:0">No portals or routes to other dimensions yet. Make one in the Cosmos with ＋ Connection.</p>'}
      ${d.material ? '' : '<button class="small danger" id="dm-del" style="margin-top:12px">Delete this dimension</button>'}`;
    el.querySelector('#dm-back').onclick = e => { e.preventDefault(); selId = null; side(); };
    el.querySelector('#dm-name').oninput = e => { d.name = e.target.value || 'Unnamed'; save(); };
    el.querySelector('#dm-col').oninput = e => { d.color = e.target.value; save(); paint(); };
    bindSlider(el, 'dm-op', { fmt: v => Math.round(v * 100) + '%', onInput: v => { d.opacity = v; paint(); }, onChange: () => save() });
    el.querySelector('#dm-notes').oninput = e => { d.notes = e.target.value; save(); };
    el.querySelector('#dm-clk').onclick = () => clockDialog(d.id, () => side());
    el.querySelectorAll('[data-body]').forEach(a => a.onclick = e => { e.preventDefault(); openInCosmos({ bodyId: a.dataset.body }); });
    el.querySelectorAll('[data-sys]').forEach(a => a.onclick = e => { e.preventDefault(); openInCosmos({ systemId: a.dataset.sys }); });
    el.querySelector('#dm-del')?.addEventListener('click', async () => {
      if (!(await confirmDialog(`Delete the dimension “${d.name}”? Its realms move to the Material Plane; nothing else is deleted.`, 'Delete'))) return;
      for (const s of dimSystems(d)) s.dimId = materialDim()?.id; c.dimensions = c.dimensions.filter(x => x !== d);
      for (const r of c.wheel.rings) for (const s of r.sectors) if (s.dimId === d.id) s.dimId = ''; selId = null; save(); side(); paint();
    });
  }
  function openInCosmos(target) {
    try { sessionStorage.setItem('lf-cz-back', `#/dimensions/${shape}`); } catch { /* ignore */ }
    try { sessionStorage.setItem('lf-cz-focus', JSON.stringify(target)); } catch { /* ignore */ }
    go('#/cosmos');
  }
  // reorder by dragging rows (cylinder order), or drop a row onto the wheel
  function listDnD(el) {
    let dragId = null;
    el.querySelectorAll('[data-dd]').forEach(li => {
      li.ondragstart = e => { dragId = li.dataset.dd; e.dataTransfer.setData('text/plain', dragId); li.classList.add('dragging'); };
      li.ondragend = () => li.classList.remove('dragging');
      li.ondragover = e => { e.preventDefault(); li.classList.add('over'); };
      li.ondragleave = () => li.classList.remove('over');
      li.ondrop = e => { e.preventDefault(); li.classList.remove('over'); const from = e.dataTransfer.getData('text/plain'), to = li.dataset.dd; if (!from || from === to) return; const list = sorted(), a = list.findIndex(x => x.id === from), b = list.findIndex(x => x.id === to); const [m] = list.splice(a, 1); list.splice(b, 0, m); list.forEach((x, i) => { x.order = i; }); save(); side(); };
    });
    el.querySelectorAll('[data-pick]').forEach(a => a.onclick = e => { e.preventDefault(); selId = a.dataset.pick; side(); });
  }

  // ---------- canvas ----------
  const cv = () => main.querySelector('#dm-cv');
  function size() { const st = main.querySelector('#dm-stage'), cnv = cv(), Wd = st.clientWidth, Hd = st.clientHeight, dpr = devicePixelRatio || 1; if (cnv.width !== Math.round(Wd * dpr) || cnv.height !== Math.round(Hd * dpr)) { cnv.width = Math.round(Wd * dpr); cnv.height = Math.round(Hd * dpr); cnv.style.width = Wd + 'px'; cnv.style.height = Hd + 'px'; } const g = cnv.getContext('2d'); g.setTransform(dpr, 0, 0, dpr, 0, 0); g.lineJoin = 'round'; return { g, Wd, Hd }; }
  const alphaHex = a => Math.round(Math.max(0, Math.min(1, a)) * 255).toString(16).padStart(2, '0');

  // the cylinder: slices stacked top to bottom in list order
  function cylinder(t) {
    const { g, Wd, Hd } = size(); g.clearRect(0, 0, Wd, Hd);
    const bg = g.createRadialGradient(Wd / 2, Hd / 2, 0, Wd / 2, Hd / 2, Math.max(Wd, Hd) * 0.7); bg.addColorStop(0, '#1a1d33'); bg.addColorStop(1, '#0a0b14'); g.fillStyle = bg; g.fillRect(0, 0, Wd, Hd);
    const ds = sorted(), n = ds.length, R = Math.min(Wd * 0.3, 240) * camC.dist, TH = 28 * camC.dist, GAP = Math.max(28, 260 / Math.max(1, n)) * camC.dist;
    const total = n * TH + (n - 1) * GAP, cy = Hd / 2, cx = Wd / 2;
    const sy = Math.sin(camC.pitch), cyw = Math.cos(camC.yaw), syw = Math.sin(camC.yaw);
    // a point on the cylinder: angle round it, radius fraction, height (px from top of the stack)
    const pt = (a, rf, h) => { const x = Math.cos(a) * R * rf, z = Math.sin(a) * R * rf; const xr = x * cyw - z * syw, zr = x * syw + z * cyw; return { x: cx + xr, y: cy - total / 2 + h * Math.cos(camC.pitch) + zr * sy, z: zr }; };
    hits = [];
    const slicePos = new Map();
    const orderDraw = camC.pitch >= 0 ? [...ds].reverse() : ds; // draw the far slices first
    for (const d of orderDraw) {
      const i = ds.indexOf(d), top = i * (TH + GAP), col = d.color || '#888', op = d.opacity ?? 0.5, sel = d.id === selId, hov = hover === d.id;
      const ring = (h) => { const p = []; for (let k = 0; k <= 64; k++) p.push(pt(k / 64 * Math.PI * 2, 1, h)); return p; };
      const topR = ring(top), botR = ring(top + TH);
      // side wall (front half)
      g.beginPath(); for (let k = 0; k <= 64; k++) { const p = botR[k]; k ? g.lineTo(p.x, p.y) : g.moveTo(p.x, p.y); } for (let k = 64; k >= 0; k--) { const p = topR[k]; g.lineTo(p.x, p.y); }
      g.closePath(); g.fillStyle = col + alphaHex(op * 0.7); g.fill();
      // top face
      g.beginPath(); topR.forEach((p, k) => k ? g.lineTo(p.x, p.y) : g.moveTo(p.x, p.y)); g.closePath();
      const gr = g.createLinearGradient(cx - R, 0, cx + R, 0); gr.addColorStop(0, col + alphaHex(op * 0.55)); gr.addColorStop(0.5, col + alphaHex(op)); gr.addColorStop(1, col + alphaHex(op * 0.55));
      g.fillStyle = gr; g.fill();
      g.strokeStyle = sel ? '#ffd27a' : hov ? '#ffffff' : col; g.lineWidth = sel ? 2.5 : hov ? 1.6 : 1; g.globalAlpha = sel || hov ? 1 : 0.8; g.stroke(); g.globalAlpha = 1;
      // its realms as points on the top face
      const syss = dimSystems(d), cxs = syss.map(s => [s.x || 0, s.z || 0]), mx = cxs.reduce((a, p) => a + p[0], 0) / (cxs.length || 1), mz = cxs.reduce((a, p) => a + p[1], 0) / (cxs.length || 1);
      const far = Math.max(1, ...cxs.map(p => Math.hypot(p[0] - mx, p[1] - mz)));
      const spots = {};
      syss.forEach((s, k) => { const dx = ((s.x || 0) - mx) / far, dz = ((s.z || 0) - mz) / far, rf = syss.length === 1 ? 0 : Math.min(0.8, Math.hypot(dx, dz) * 0.8), a = Math.atan2(dz, dx); const p = pt(a, rf, top); spots[s.id] = p;
        g.fillStyle = s.kind === 'plane' ? '#ffffff' : '#ffe9a8'; g.beginPath(); g.arc(p.x, p.y, 3 * Math.max(0.8, camC.dist), 0, Math.PI * 2); g.fill();
        if (camC.dist > 1.3) { g.font = '11px Inter, sans-serif'; g.fillStyle = 'rgba(230,235,255,.85)'; g.textAlign = 'center'; g.fillText(s.name, p.x, p.y - 8); } });
      slicePos.set(d.id, { top, spots, ring: topR, bot: botR });
      if (c.showDimNames !== false) { const rx = Math.max(...topR.map(p => p.x)); g.font = `600 ${Math.max(11, 13 * Math.min(1.4, camC.dist))}px Inter, sans-serif`; g.textAlign = 'left'; g.fillStyle = sel ? '#ffd27a' : '#e8ecff'; g.strokeStyle = 'rgba(0,0,0,.6)'; g.lineWidth = 3; const ly = (Math.min(...topR.map(p => p.y)) + Math.max(...botR.map(p => p.y))) / 2; g.strokeText(d.name, rx + 12, ly + 4); g.fillText(d.name, rx + 12, ly + 4); hits.push({ d, label: { x: rx + 10, y: ly - 10, w: g.measureText(d.name).width + 8, h: 22 } }); }
      hits.push({ d, poly: topR, side: [botR, topR] });
    }
    // crossings: threads between slices, brighter as you zoom in
    const zoomA = Math.max(0.15, Math.min(1, (camC.dist - 0.8) / 1.2));
    for (const d of ds) for (const x of connectionsOf(d)) {
      if (bodyDim(x.here) !== d || ds.indexOf(x.other) < ds.indexOf(d)) continue;
      const A = slicePos.get(d.id)?.spots[x.here.systemId], B = slicePos.get(x.other.id)?.spots[x.there.systemId]; if (!A || !B) continue;
      const col = x.l.kind === 'portal' ? '#c77dff' : '#5fa8d3';
      g.save(); g.strokeStyle = col; g.shadowColor = col; g.shadowBlur = 10 * zoomA; g.globalAlpha = 0.3 + 0.6 * zoomA; g.lineWidth = 1.2 + 1.6 * zoomA; g.setLineDash([8, 6]); g.lineDashOffset = -t * 20;
      g.beginPath(); g.moveTo(A.x, A.y); g.bezierCurveTo(A.x + 30, (A.y + B.y) / 2, B.x + 30, (A.y + B.y) / 2, B.x, B.y); g.stroke(); g.restore();
      if (camC.dist > 1.15) { g.fillStyle = col; for (const P of [A, B]) { g.beginPath(); g.arc(P.x, P.y, 4.5, 0, Math.PI * 2); g.fill(); }
        g.font = '11px Inter, sans-serif'; g.fillStyle = '#f0e6ff'; g.textAlign = 'left'; g.fillText(`${x.l.label || 'Portal'}: ${x.here.name} → ${x.there.name}`, (A.x + B.x) / 2 + 36, (A.y + B.y) / 2); }
    }
  }
  const inPoly = (x, y, poly) => { let ins = false; for (let i = 0, j = poly.length - 1; i < poly.length; j = i++) { const a = poly[i], b = poly[j]; if ((a.y > y) !== (b.y > y) && x < (b.x - a.x) * (y - a.y) / (b.y - a.y) + a.x) ins = !ins; } return ins; };
  function hitCylinder(x, y) {
    for (let k = hits.length - 1; k >= 0; k--) { const h = hits[k]; if (h.label && x >= h.label.x && x <= h.label.x + h.label.w && y >= h.label.y && y <= h.label.y + h.label.h) return h.d; }
    for (let k = hits.length - 1; k >= 0; k--) { const h = hits[k]; if (!h.poly) continue; if (inPoly(x, y, h.poly)) return h.d; const [b, t2] = h.side; const quad = [...b, ...[...t2].reverse()]; if (inPoly(x, y, quad)) return h.d; }
    return null;
  }

  // the wheel: rings from the centre out, each split into sectors
  // leaves room under the wheel for the hint line
function wheelGeom(Wd, Hd) { const H = Hd - 44, R = Math.max(40, Math.min(Wd, H) / 2 - 18); return { cx: Wd / 2, cy: H / 2 + 4, R }; }
  function wheel() {
    const { g, Wd, Hd } = size(); g.clearRect(0, 0, Wd, Hd);
    const bg = g.createRadialGradient(Wd / 2, Hd / 2, 0, Wd / 2, Hd / 2, Math.max(Wd, Hd) * 0.7); bg.addColorStop(0, '#1a1d33'); bg.addColorStop(1, '#0a0b14'); g.fillStyle = bg; g.fillRect(0, 0, Wd, Hd);
    const { cx, cy, R } = wheelGeom(Wd, Hd), rings = c.wheel.rings;
    let r0 = 0;
    rings.forEach((ring, ri) => {
      const r1 = ring.r * R, secs = [...ring.sectors].sort((a, b) => a.a - b.a);
      secs.forEach((s, si) => {
        const a0 = s.a * D2R, a1 = (si + 1 < secs.length ? secs[si + 1].a : secs[0].a + 360) * D2R, d = dimById(s.dimId);
        const isSel = wheelSel?.sector === s.id, isHov = wheelHit?.sector === s.id && !wheelHit.edge;
        g.beginPath(); if (r0 === 0 && secs.length === 1) g.arc(cx, cy, r1, 0, Math.PI * 2); else { g.arc(cx, cy, r1, a0, a1); g.arc(cx, cy, r0, a1, a0, true); } g.closePath();
        g.fillStyle = d ? d.color + alphaHex(d.opacity ?? 0.5) : 'rgba(255,255,255,.04)'; g.fill();
        if (isSel || isHov) { g.fillStyle = isSel ? 'rgba(255,210,122,.25)' : 'rgba(255,255,255,.1)'; g.fill(); }
        // name in the middle of the sector
        if (d && c.showDimNames !== false) { const am = (a0 + a1) / 2, hub = r0 === 0 && secs.length === 1, rm = hub ? 0 : (r0 + r1) / 2, px = cx + Math.cos(am) * rm, py = cy + Math.sin(am) * rm;
          const words = d.name.split(' '), half = Math.ceil(words.length / 2), lines = hub && words.length > 2 ? [words.slice(0, half).join(' '), words.slice(half).join(' ')] : [d.name], longest = Math.max(...lines.map(l => l.length));
          const span = hub ? r1 * 1.8 : (a1 - a0) * rm, fs = Math.max(8, Math.min(14, hub ? r1 * 0.5 : (r1 - r0) * 0.4, span / Math.max(4, longest) / 0.6));
          g.font = `600 ${fs}px Inter, sans-serif`; g.textAlign = 'center'; g.textBaseline = 'middle'; g.fillStyle = '#f2f4ff'; g.strokeStyle = 'rgba(0,0,0,.55)'; g.lineWidth = 3;
          lines.forEach((l, k) => { const ly = py + (k - (lines.length - 1) / 2) * fs * 1.15; g.strokeText(l, px, ly); g.fillText(l, px, ly); }); g.textBaseline = 'alphabetic'; }
      });
      // borders: ring edge and sector lines (gold when hovered or dragged)
      const edgeHot = wheelHit?.edge === 'ring' && wheelHit.ring === ri;
      g.strokeStyle = edgeHot ? '#ffd27a' : 'rgba(230,235,255,.55)'; g.lineWidth = edgeHot ? 3 : 1.2; g.beginPath(); g.arc(cx, cy, r1, 0, Math.PI * 2); g.stroke();
      if (secs.length > 1) secs.forEach(s => { const hot = wheelHit?.edge === 'sector' && wheelHit.sector === s.id; g.strokeStyle = hot ? '#ffd27a' : 'rgba(230,235,255,.45)'; g.lineWidth = hot ? 3 : 1; g.beginPath(); g.moveTo(cx + Math.cos(s.a * D2R) * r0, cy + Math.sin(s.a * D2R) * r0); g.lineTo(cx + Math.cos(s.a * D2R) * r1, cy + Math.sin(s.a * D2R) * r1); g.stroke(); });
      r0 = r1;
    });
  }
  // what's under the pointer on the wheel: a ring edge, a sector border, or a sector
  function hitWheel(x, y) {
    const { Wd, Hd } = size(), { cx, cy, R } = wheelGeom(Wd, Hd), rings = c.wheel.rings;
    const dx = x - cx, dy = y - cy, dist = Math.hypot(dx, dy); let ang = Math.atan2(dy, dx) / D2R;
    let r0 = 0;
    for (let ri = 0; ri < rings.length; ri++) {
      const ring = rings[ri], r1 = ring.r * R;
      if (Math.abs(dist - r1) < 6 && ri < rings.length - 1) return { edge: 'ring', ring: ri };
      if (dist >= r0 && dist < r1) {
        const secs = [...ring.sectors].sort((a, b) => a.a - b.a);
        if (secs.length > 1 && !(r0 === 0)) for (const s of secs) { let da = ((ang - s.a) % 360 + 540) % 360 - 180; if (Math.abs(da * D2R * dist) < 6) return { edge: 'sector', ring: ri, sector: s.id }; }
        if (secs.length > 1 && r0 === 0) for (const s of secs) { let da = ((ang - s.a) % 360 + 540) % 360 - 180; if (Math.abs(da * D2R * dist) < 6 && dist > 10) return { edge: 'sector', ring: ri, sector: s.id }; }
        let found = secs[secs.length - 1];
        for (const s of secs) { const rel = ((ang - secs[0].a) % 360 + 360) % 360, srel = ((s.a - secs[0].a) % 360 + 360) % 360; if (srel <= rel) found = s; }
        return { ring: ri, sector: found.id };
      }
      r0 = r1;
    }
    return null;
  }
  function wheelSide(el) {
    const ring = c.wheel.rings[wheelSel.ring], s = ring?.sectors.find(x => x.id === wheelSel.sector); if (!s) { wheelSel = null; return side(); }
    const d = dimById(s.dimId);
    el.innerHTML = `<a href="#" id="wh-back" class="small">← All dimensions</a>
      <h4 style="margin-top:8px">Ring ${wheelSel.ring + 1}${wheelSel.ring === 0 ? ' (the hub)' : ''} · sector</h4>
      <label>Dimension here</label><select id="wh-dim"><option value="">Empty</option>${sorted().map(x => `<option value="${x.id}" ${x.id === s.dimId ? 'selected' : ''}>${esc(x.name)}</option>`).join('')}<option value="__new">＋ New dimension…</option></select>
      <div class="row" style="gap:6px;flex-wrap:wrap;margin-top:10px"><button class="small" id="wh-split">✂ Split in two</button>${ring.sectors.length > 1 ? '<button class="small" id="wh-merge">Merge with the next</button>' : ''}${c.wheel.rings.length > 1 ? '<button class="small danger" id="wh-delring">Remove this ring</button>' : ''}</div>
      ${d ? `<div class="dm-mini"><p class="small" style="margin:10px 0 4px"><span class="era-sw" style="--ec:${esc(d.color)};margin:0 6px 0 0;display:inline-block"></span><b>${esc(d.name)}</b></p>${d.notes ? `<div class="prose small">${md(d.notes)}</div>` : ''}<p class="small muted">${esc(flowSentence(d))}</p><button class="small" id="wh-open">Open ${esc(d.name)}’s details</button></div>` : ''}`;
    el.querySelector('#wh-back').onclick = e => { e.preventDefault(); wheelSel = null; side(); paint(); };
    el.querySelector('#wh-dim').onchange = e => { let v = e.target.value; if (v === '__new') { const nd = { id: uid(), name: 'New dimension', color: '#9a8fe0', opacity: 0.55, notes: '', clock: { ...DEFAULT_CLOCK }, flow: { n1: 1, u1: 'day', n2: 1, u2: 'day' }, order: dimsOf().length }; c.dimensions.push(nd); v = nd.id; selId = nd.id; wheelSel = null; } s.dimId = v; save(); side(); paint(); };
    el.querySelector('#wh-split').onclick = () => { const secs = [...ring.sectors].sort((a, b) => a.a - b.a), i = secs.indexOf(s), next = i + 1 < secs.length ? secs[i + 1].a : secs[0].a + 360; ring.sectors.push({ id: uid(), a: (s.a + next) / 2, dimId: '' }); save(); paint(); side(); };
    el.querySelector('#wh-merge')?.addEventListener('click', () => { const secs = [...ring.sectors].sort((a, b) => a.a - b.a), i = secs.indexOf(s), nx = secs[(i + 1) % secs.length]; ring.sectors = ring.sectors.filter(x => x !== nx); save(); paint(); side(); });
    el.querySelector('#wh-delring')?.addEventListener('click', () => { const rs = c.wheel.rings, i = wheelSel.ring, outerR = rs[rs.length - 1].r; rs.splice(i, 1); if (rs.length) rs[rs.length - 1].r = outerR; wheelSel = null; save(); paint(); side(); });
    el.querySelector('#wh-open')?.addEventListener('click', () => { selId = d.id; wheelSel = null; side(); });
  }

  function paint(t = performance.now() / 1000) { if (!cv()) return; if (shape === 'wheel') wheel(); else cylinder(t); }
  function wire() {
    const cnv = cv(), tip = main.querySelector('#dm-tip');
    // repaint whenever the stage changes size (window resize, the page fitting itself to the window)
    ro?.disconnect(); ro = new ResizeObserver(() => paint()); ro.observe(main.querySelector('#dm-stage'));
    const pos = e => { const r = cnv.getBoundingClientRect(); return [e.clientX - r.left, e.clientY - r.top]; };
    cnv.addEventListener('pointerdown', e => {
      const [x, y] = pos(e);
      if (shape === 'wheel') { const h = hitWheel(x, y); if (h?.edge) { drag = { wheel: h }; cnv.setPointerCapture(e.pointerId); } else drag = { click: h, x, y }; return; }
      drag = { x, y, yaw: camC.yaw, pitch: camC.pitch, moved: false }; cnv.setPointerCapture(e.pointerId);
    });
    cnv.addEventListener('pointermove', e => {
      const [x, y] = pos(e);
      if (shape === 'wheel') {
        if (drag?.wheel) {
          const { Wd, Hd } = size(), { cx, cy, R } = wheelGeom(Wd, Hd), rings = c.wheel.rings, h = drag.wheel;
          if (h.edge === 'ring') { const lo = (h.ring > 0 ? rings[h.ring - 1].r : 0) + 0.04, hi = rings[h.ring + 1].r - 0.04; rings[h.ring].r = Math.max(lo, Math.min(hi, Math.hypot(x - cx, y - cy) / R)); }
          else { const ring = rings[h.ring], secs = [...ring.sectors].sort((a, b) => a.a - b.a), s = ring.sectors.find(q => q.id === h.sector), i = secs.indexOf(s); let ang = Math.atan2(y - cy, x - cx) / D2R;
            const prev = secs[(i - 1 + secs.length) % secs.length].a + (i === 0 ? -360 : 0), next = secs[(i + 1) % secs.length].a + (i === secs.length - 1 ? 360 : 0);
            while (ang < prev) ang += 360; while (ang > next) ang -= 360; s.a = Math.max(prev + 3, Math.min(next - 3, ang)); }
          paint(); return;
        }
        const h = hitWheel(x, y); if (JSON.stringify(h) !== JSON.stringify(wheelHit)) { wheelHit = h; paint(); }
        cnv.style.cursor = h?.edge === 'ring' ? 'ew-resize' : h?.edge === 'sector' ? 'grab' : h ? 'pointer' : '';
        const s = h && !h.edge && c.wheel.rings[h.ring].sectors.find(q => q.id === h.sector), d = s && dimById(s.dimId);
        if (d) { tip.classList.remove('hidden'); tip.style.left = (x + 14) + 'px'; tip.style.top = (y + 10) + 'px'; tip.innerHTML = `<b>${esc(d.name)}</b>${d.notes ? `<br><span class="muted">${esc(d.notes.split('\n')[0].slice(0, 90))}</span>` : ''}`; } else tip.classList.add('hidden');
        return;
      }
      if (drag && !drag.click) { const dx = x - drag.x, dy = y - drag.y; if (Math.hypot(dx, dy) > 3) drag.moved = true; camC.yaw = drag.yaw + dx * 0.008; camC.pitch = Math.max(-1.2, Math.min(1.2, drag.pitch + dy * 0.006)); return; }
      const d = hitCylinder(x, y); hover = d?.id || null; cnv.style.cursor = d ? 'pointer' : 'grab';
      if (d) { tip.classList.remove('hidden'); tip.style.left = (x + 14) + 'px'; tip.style.top = (y + 10) + 'px'; tip.innerHTML = `<b>${esc(d.name)}</b><br><span class="muted">${dimSystems(d).length} realm${dimSystems(d).length === 1 ? '' : 's'} · ${connectionsOf(d).length} crossing${connectionsOf(d).length === 1 ? '' : 's'}</span>`; } else tip.classList.add('hidden');
    });
    cnv.addEventListener('pointerup', e => {
      const [x, y] = pos(e), dr = drag; drag = null;
      if (shape === 'wheel') { if (dr?.wheel) { save(); return; } const h = hitWheel(x, y); wheelSel = h && !h.edge ? h : null; paint(); side(); return; }
      if (dr?.moved) return;
      const d = hitCylinder(x, y); selId = d?.id || null; side();
    });
    cnv.addEventListener('pointerleave', () => { tip.classList.add('hidden'); hover = null; });
    cnv.addEventListener('wheel', e => { if (shape === 'wheel') return; e.preventDefault(); camC.dist = Math.max(0.5, Math.min(3, camC.dist * Math.exp(-e.deltaY * 0.0012))); }, { passive: false });
    // drop a dimension from the list onto a wheel sector
    cnv.addEventListener('dragover', e => { if (shape === 'wheel') e.preventDefault(); });
    cnv.addEventListener('drop', e => { if (shape !== 'wheel') return; e.preventDefault(); const [x, y] = pos(e), id = e.dataTransfer.getData('text/plain'), h = hitWheel(x, y); if (!h || h.edge || !dimById(id)) return; const s = c.wheel.rings[h.ring].sectors.find(q => q.id === h.sector); s.dimId = id; save(); paint(); toast(`${dimById(id).name} placed on the wheel`); });
  }
  const loop = () => { if (!cv() || !document.body.contains(cv())) return; if (shape !== 'wheel') paint(); raf = requestAnimationFrame(loop); };
  draw(); paint();
  raf = requestAnimationFrame(loop);
  return () => { cancelAnimationFrame(raf); ro?.disconnect(); };
}
