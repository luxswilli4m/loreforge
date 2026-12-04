import { createArtTool, artSVG, STAMP_DEFS } from './mapart.js';
import { W, getMap, getEntry, uid, save, TYPES, realMaps } from '../store.js';
import { esc, openModal, closeModal, confirmDialog, pickFile, imageToDataURL, toast, go, query, typeColor, promptDialog, contextMenu, closeContextMenu, cascadeMenu, sliderHTML, bindSlider, pct, rerender, searchDropdown, matchWords } from '../util.js';
import { newEntryDialog } from './entries.js';
import { openMapGlobe, globeable, loadWorldMap } from './globe.js';
import { moveMapPlacesDialog } from '../loose.js';
import { linkBodyMaps } from '../places.js';
import { deleteMap, pinEntries } from '../cleanup.js';
import { waitingForPin, pinSpotDialog } from '../loose.js';
import * as PH from '../science/phenomena.js';
import * as FXS from '../science/consequences.js';
import { paint as paintFx, mapGeo, bodyOfMap } from '../science/consequences.js';
import { worldOn, shapes as terrainShapes } from '../science/terrain.js';
import { calendarFor } from '../science/panel.js';
import { dayIndex, daysBeforeYear, fromDayIndex } from '../store.js';
const asOf = {}; // map id → { year, day } you're looking at (none = today)
import { speedFor, matchingPreset, KINDS as TRAVEL_KINDS } from '../travel.js';
import { mapRain, rainOverlay, RAIN_STOPS, rainWords, wetness } from '../science/rain.js';
import { yearInfo } from '../science/climateData.js';
import { mapClimate, overlay as tempOverlay, tempAt, heightFor, lines as climateLines, recolourBiomes, RAMP_STOPS, ramp as tempRamp, elevations } from '../science/mapClimate.js';
import { generateWorld, renderWorld, editToBlob, BIOME_LABELS } from '../gen/world.js';
import * as A from '../assets.js';
import { placeOfMap, ancestorsOf } from '../hierarchy.js';
import { kindOf, kindIcon, isCelestial } from '../places.js';
import { AREA_KINDS, kindColor, sampleImage, traceImage, drawTrace, stroke as traceStroke, bucket as traceBucket, classFor, traceToBlob, traceFromBlob } from '../tools/trace.js';

const SVGNS = 'http://www.w3.org/2000/svg';
const PIN_COLORS = ['#d4a24c', '#e07a5f', '#5fa8d3', '#c77dff', '#81b29a', '#e9c46a', '#ffffff'];

function chain(m) {
  const out = [];
  let cur = m, guard = 0;
  while (cur && guard++ < 20) { out.unshift(cur); cur = getMap(cur.parentId); }
  return out;
}

export async function newMapDialog(parentId = '', pin = null, defName = '') {
  const f = await pickFile('image/*');
  if (!f) return null;
  toast('Loading map…');
  let img;
  try { img = await A.storeImage(f, { maxDim: 4096, quality: 0.88 }); } catch { toast('Could not read that image'); return null; }
  const def = defName || (pin ? (pin.label || getEntry(pin.entryId)?.name || '') : f.name.replace(/\.[^.]+$/, ''));
  const name = await promptDialog('Name this map', def) || def || 'Untitled map';
  const m = { id: uid(), name, image: img.ref, w: img.w, h: img.h, parentId, scale: { pxPerUnit: 0, unit: (W().settings?.units || 'metric') === 'metric' ? 'km' : 'miles' }, pins: [] };
  W().maps.push(m);
  if (pin) pin.submapId = m.id;
  save();
  return m;
}

export function renderList(main) {
  const maps = W().maps.filter(x => !x.layerOf);
  main.innerHTML = `
    <div class="page-head"><h1>Maps</h1><input id="mp-find" class="page-search" placeholder="🔍 Find a map or pin…"><span style="flex:1"></span><a class="btn" href="#/generate">✨ Generate a map</a><button class="primary" id="new">⬆ Upload a map</button></div>
    ${maps.length ? `<div class="grid">${maps.map(m => {
      const parent = getMap(m.parentId);
      const n = (m.shots || []).length;
      return `<a class="card entry-card map-card" href="#/map/${m.id}" style="text-decoration:none;color:inherit;--tc:var(--accent)">
        <img class="thumb" ${A.src(m.image)} alt="">
        <h3>${esc(m.name)}</h3>
        <p>${m.pins.length} pins${parent ? ` · inside ${esc(parent.name)}` : ''}${m.scale.pxPerUnit ? ' · scaled' : ''}</p>
        <span class="map-folder" data-folder="${m.id}" title="Open this map’s folder: the map and its snapshots">📁${n ? `<b>${n}</b>` : ''}</span></a>`;
    }).join('')}</div>`
      : `<div class="empty"><div class="big">🗺️</div>Upload a world, region, city or dungeon map — or <a href="#/generate">generate one</a>. Pins can link to entries or open deeper maps.</div>`}`;
  searchDropdown(main.querySelector('#mp-find'), q => {
    const out = [];
    for (const m of realMaps()) {
      if (matchWords(m.name, q)) out.push({ label: m.name, icon: '🗺️', sub: `${m.pins.length} pins`, pick: () => go('#/map/' + m.id) });
      for (const p of m.pins || []) { const nm = p.label || getEntry(p.entryId)?.name || ''; if (nm && matchWords(nm, q)) out.push({ label: nm, icon: '📍', sub: `pin on ${m.name}`, pick: () => go(`#/map/${m.id}?pin=${p.id}`) }); }
    }
    return out;
  });
  main.querySelector('#new').onclick = async () => { const m = await newMapDialog(); if (m) go(`#/map/${m.id}`); };
  main.querySelectorAll('[data-folder]').forEach(el => el.addEventListener('click', e => { e.preventDefault(); e.stopPropagation(); go(`#/gallery/${el.dataset.folder}`); }));
}

export function peekHTML(m) {
  return `<h2>${esc(m.name)}</h2>
    <div style="position:relative"><img ${A.src(m.image)} style="width:100%;border-radius:8px;display:block">
    ${m.pins.map(p => `<span title="${esc(p.label || getEntry(p.entryId)?.name || '')}" style="position:absolute;left:${p.x / m.w * 100}%;top:${p.y / m.h * 100}%;width:10px;height:10px;margin:-5px;border-radius:50%;background:${p.color || '#d4a24c'};border:2px solid #000"></span>`).join('')}</div>
    <ul class="link-list" style="margin-top:10px">${m.pins.map(p => `<li>📍 ${p.entryId && getEntry(p.entryId) ? `<a class="mention" style="--tc:${typeColor(getEntry(p.entryId).type)}" href="#/entry/${p.entryId}">${esc(p.label || getEntry(p.entryId).name)}</a>` : esc(p.label)}</li>`).join('')}</ul>`;
}

function fmtTime(days) {
  if (!isFinite(days)) return '—';
  if (days < 1) return `${Math.max(1, Math.round(days * 8))} h`;
  return `${days < 10 ? days.toFixed(1) : Math.round(days)} days`;
}

let keepDraw = null; // stay in Draw mode when the view re-renders after undo/redo

export function renderMap(main, id) {
  const m = getMap(id);
  if (!m) { main.innerHTML = `<div class="empty">Map not found. <a href="#/maps">Back to maps</a></div>`; return; }
  const view = { x: 0, y: 0, k: 1 };
  let mode = 'pan';
  let selected = query().pin || null;
  let measure = [];
  let calib = [];

  const crumbs = chain(m);
  main.innerHTML = `
    <div class="breadcrumbs"><a href="#/maps">Maps</a> ${crumbs.map(c => c.id === m.id ? `› <b>${esc(c.name)}</b>` : `› <a href="#/map/${c.id}">${esc(c.name)}</a>`).join(' ')}</div>
    <div class="map-shell">
      <div class="map-stage" id="stage">
        <div class="map-tools">
          <button data-mode="pan" title="Move around, click pins, drag pins">✋ Select</button>
          <button data-mode="pin" title="Click on the map to add a pin">📍 Add pin</button>
          <button data-mode="measure" title="Click points to measure distance & travel time">📏 Measure</button>
          <button data-mode="calibrate" title="Set the map scale">📐 Set scale</button>
          <button data-mode="draw" title="Draw, write and place symbols on the map">🖌️ Draw</button>
          <button id="fit" title="Fit map to view">⤢</button>
          <button id="m-asof" class="hidden" title="What weather events have done to this map: today, or any other day">📅 Today</button>
          <button id="mv-open" class="view-pick map-view-pick" title="Jump to a continent, realm, town or any pinned place — hover a name with ▸ for what's inside it"><span>🌍 Whole map</span><span class="muted">▾</span></button>
        </div>
        <svg id="svg">${STAMP_DEFS}<g id="vp"><image id="ly-orig" ${A.href(m.image)} width="${m.w}" height="${m.h}"/><foreignObject id="ly-trace" width="${m.w}" height="${m.h}" style="display:none;pointer-events:none"><canvas id="trc" xmlns="http://www.w3.org/1999/xhtml" style="width:100%;height:100%;display:block;image-rendering:pixelated"></canvas></foreignObject><image id="ly-fill" width="${m.w}" height="${m.h}" preserveAspectRatio="none" style="display:none"/><image id="ly-fx" width="${m.w}" height="${m.h}" preserveAspectRatio="none" style="pointer-events:none"/><g id="art">${artSVG(m)}</g><g id="overlay"></g><g id="pins"></g></g></svg>
        <div class="map-info hidden" id="info"></div>
      </div>
      <div class="map-side" id="side"></div>
    </div>`;

  const stage = main.querySelector('#stage');
  const svg = main.querySelector('#svg');
  const vp = main.querySelector('#vp');
  const pinsG = main.querySelector('#pins');
  const overlay = main.querySelector('#overlay');
  const info = main.querySelector('#info');
  const side = main.querySelector('#side');
  const artG = main.querySelector('#art');
  let artTool = null;
  const getArt = () => artTool || (artTool = createArtTool({ m, artG, overlay, getK: () => view.k, toMap }));

  // ---------- layers: the original picture, its trace, and a filled-in map made from it ----------
  let trace = null, traceUndo = [], traceRedo = [], traceTool = { tool: 'ink', size: 3, kind: 'land' }, traceSaveT = 0, traceStrokeAt = null;
  const L = () => m.layers;
  const fillMap = () => getMap(L()?.fill?.mapId);
  async function loadTrace() {
    if (!L()?.trace?.ref) { trace = null; return; }
    try { trace = await traceFromBlob(await A.getBlob(L().trace.ref)); } catch (e) { console.error(e); trace = null; }
  }
  function applyLayers() {
    const ly = L(), orig = main.querySelector('#ly-orig'), fi = main.querySelector('#ly-fill'), fo = main.querySelector('#ly-trace');
    orig.setAttribute('opacity', ly ? ly.orig ?? 1 : 1);
    const fm = fillMap();
    if (fm && mode !== 'trace') { if (fi.dataset.src !== fm.image) { fi.dataset.src = fm.image; A.url(fm.image).then(u => fi.setAttribute('href', u)); } fi.style.display = ''; fi.setAttribute('opacity', ly.fill.opacity ?? 1); } else fi.style.display = 'none';
    const showTrace = trace && ly?.trace && !ly.trace.merged && (ly.trace.opacity ?? 1) > 0;
    fo.style.display = showTrace || mode === 'trace' ? '' : 'none';
    if (trace) { drawTrace(trace, main.querySelector('#trc'), { fills: ly.trace.fills !== false, lines: ly.trace.lines !== false }); fo.style.opacity = mode === 'trace' ? Math.max(0.6, ly.trace.opacity ?? 1) : ly.trace.opacity ?? 1; }
  }
  const saveTraceSoon = () => { clearTimeout(traceSaveT); traceSaveT = setTimeout(async () => { if (!trace) return; L().trace.ref = await A.storeBlob(traceToBlob(trace)); save(); }, 600); };
  const snapTrace = () => { traceUndo.push({ fill: trace.fill.slice(), ink: trace.ink.slice(), classes: JSON.parse(JSON.stringify(trace.classes)) }); if (traceUndo.length > 20) traceUndo.shift(); traceRedo = []; };
  const restoreTrace = st => { trace.fill = st.fill; trace.ink = st.ink; trace.classes = st.classes; applyLayers(); saveTraceSoon(); };
  const toTrace = pt => ({ x: pt.x / m.w * trace.W - 0.5, y: pt.y / m.h * trace.H - 0.5 });
  function traceWhat() { const t = traceTool; return t.tool === 'ink' ? 'ink' : t.tool === 'erase' ? 'erase' : classFor(trace, t.kind); }

  // the trace dialog: live preview while you tune it, then name what each colour is
  async function traceDialog() {
    const src = await A.url(m.image);
    const img = await new Promise((res, rej) => { const im = new Image(); im.onload = () => res(im); im.onerror = rej; im.src = src; });
    const sample = sampleImage(img, 1600);
    const cfg = { ...(L()?.trace?.cfg || { colours: 7, lines: 0.5, cleanup: 0.5 }) };
    let tr = null, timer = 0, compare = 0.35;
    const kindOpts = sel => AREA_KINDS.map(([k, l]) => `<option value="${k}" ${k === sel ? 'selected' : ''}>${l}</option>`).join('');
    openModal(`<h2>🧭 Trace this map</h2>
      <p class="muted small" style="margin-top:-4px">Loreforge picks out the main colours and the dark lines. Name what each colour is, tune the sliders until the outlines look right, then save. You can tidy anything left over by hand afterwards.</p>
      <div class="trace-dlg"><div class="trace-prev"><img src="${src}" alt=""><canvas id="tp"></canvas><div class="trace-busy" id="tbusy">Tracing…</div></div>
      <div class="trace-opts">
        ${sliderHTML({ id: 't-col', label: 'Colours', min: 3, max: 12, step: 1, value: cfg.colours, ends: ['Fewer', 'More'] })}
        ${sliderHTML({ id: 't-lin', label: 'Line pickup', min: 0, max: 1, step: 0.05, value: cfg.lines, fmt: pct, ends: ['Bold lines only', 'Faint lines too'] })}
        ${sliderHTML({ id: 't-cln', label: 'Clean-up', min: 0, max: 1, step: 0.05, value: cfg.cleanup, fmt: pct, ends: ['Keep detail', 'Remove specks'] })}
        ${sliderHTML({ id: 't-cmp', label: 'Compare', min: 0, max: 1, step: 0.05, value: compare, fmt: pct, ends: ['Trace', 'Original'] })}
        <h4 style="margin:10px 0 4px">What each colour is</h4><div id="t-sw" class="trace-swatches"></div>
      </div></div>
      <div class="modal-actions"><button data-a="no">Cancel</button><button class="primary" data-a="yes" disabled>💾 Save trace</button></div>`, md => {
      md.classList.add('modal-wide');
      const tp = md.querySelector('#tp'), busyEl = md.querySelector('#tbusy'), yes = md.querySelector('[data-a=yes]');
      const draw = () => { if (!tr) return; drawTrace(tr, tp); tp.style.opacity = 1 - compare; };
      const swatches = () => {
        md.querySelector('#t-sw').innerHTML = tr.classes.map((c, i) => `<div class="trace-sw"><span class="sw" style="background:rgb(${c.rgb.join(',')})"></span><span class="sw-arrow">→</span><span class="sw" style="background:${kindColor(c.kind) || 'repeating-linear-gradient(45deg,#0000 0 4px,#8886 4px 8px)'}"></span><select data-ci="${i}">${kindOpts(c.kind)}</select></div>`).join('');
      };
      const run = (keepKinds = true) => {
        busyEl.style.display = 'flex'; clearTimeout(timer);
        timer = setTimeout(() => {
          tr = traceImage(sample, { ...cfg, classes: keepKinds && tr ? tr.classes : L()?.trace?.cfg?.classes });
          busyEl.style.display = 'none'; yes.disabled = false; swatches(); draw();
        }, 60);
      };
      for (const [id, key, fmt] of [['t-col', 'colours', v => v], ['t-lin', 'lines', pct], ['t-cln', 'cleanup', pct]]) bindSlider(md, id, { fmt, onInput: v => { cfg[key] = v; clearTimeout(timer); timer = setTimeout(() => run(), 350); } });
      bindSlider(md, 't-cmp', { fmt: pct, onInput: v => { compare = v; draw(); } });
      // changing what a colour is re-runs the trace, because ignored colours are filled in from their neighbours
      md.querySelector('#t-sw').addEventListener('change', e => { const i = +e.target.dataset.ci; if (Number.isNaN(i)) return; tr.classes[i].kind = e.target.value; run(true); });
      md.addEventListener('click', async e => {
        const a = e.target.dataset.a; if (!a) return;
        if (a === 'no') return closeModal();
        if (a === 'yes' && tr) {
          yes.disabled = true; yes.textContent = 'Saving…';
          const ref = await A.storeBlob(traceToBlob(tr));
          m.layers = m.layers || { orig: 1 };
          m.layers.trace = { ref, opacity: m.layers.trace?.opacity ?? 0.85, lines: true, fills: true, cfg: { ...cfg, classes: tr.classes } };
          if (m.layers.orig == null || m.layers.orig === 1) m.layers.orig = 0.6;
          trace = tr; traceUndo = []; traceRedo = []; save(); closeModal(); applyLayers(); drawSide(); toast('Trace saved — tidy it up with ✏️ Tidy trace, then fill it in');
        }
      });
      run(false);
    });
  }
  // filling in: straight over the trace, or as a separate layer above it
  function fillDialog() {
    const has = fillMap();
    openModal(`<h2>🗺️ Fill in a map</h2>
      <p class="muted small" style="margin-top:-4px">Turns the trace into a real Loreforge map — land, sea, forests, snow and mountains with heights you can reshape — opened in the map generator so you can edit it with the brushes. It lines up exactly with this picture and its pins.</p>
      ${has ? '<p class="small edit-note">This replaces the map layer you already made from this trace.</p>' : ''}
      <div class="fill-choice">
        <button class="card" data-as="replace"><b>🧩 Fill in the trace</b><span class="small muted">The trace becomes the map. One layer less to manage — best when the trace is already tidy.</span></button>
        <button class="card" data-as="layer"><b>🗂️ Add it as a new layer</b><span class="small muted">Keep the trace as its own layer and put the map above it, each with its own opacity.</span></button>
      </div>
      <div class="modal-actions"><button data-a="no">Cancel</button></div>`, md => {
      md.addEventListener('click', e => {
        if (e.target.dataset.a === 'no') return closeModal();
        const b = e.target.closest('[data-as]'); if (!b) return;
        closeModal(); go(`#/generate?trace=${m.id}&as=${b.dataset.as}`);
      });
    });
  }
  function layersHTML() {
    const ly = L();
    if (m.gen && !ly) return '';
    if (!ly?.trace && !ly?.fill) return `<div class="card side-box"><h4>🧭 Make it editable</h4>
      <p class="small muted" style="margin:0 0 8px">Trace this picture into clean outlines and areas you can tidy up, then fill it in as a real map you can edit — and keep the original underneath.</p>
      <button class="primary" id="ly-trace-go" style="width:100%">🧭 Trace this map</button></div>`;
    const sl = (id, label, v) => sliderHTML({ id, label, min: 0, max: 1, step: 0.05, value: v, fmt: pct });
    const fm = fillMap();
    return `<div class="card side-box"><h4>🗂️ Layers</h4>
      ${fm ? sl('ly-f', '🗺️ Map', ly.fill.opacity ?? 1) : ''}
      ${ly.trace && !ly.trace.merged ? sl('ly-t', '🧭 Trace', ly.trace.opacity ?? 0.85) + `<div class="ly-checks"><label class="check"><input type="checkbox" id="ly-tl" ${ly.trace.lines !== false ? 'checked' : ''}> Lines</label><label class="check"><input type="checkbox" id="ly-tf" ${ly.trace.fills !== false ? 'checked' : ''}> Areas</label></div>` : ''}
      ${sl('ly-o', '🖼️ Original', ly.orig ?? 1)}
      <div class="ly-actions">
        ${ly.trace && !ly.trace.merged ? `<button id="ly-tidy">✏️ Tidy trace</button><button id="ly-retrace">🧭 Re-trace…</button>` : ''}
        ${ly.trace ? `<button class="primary" id="ly-fillin">🗺️ ${fm ? 'Fill in again…' : 'Fill in map…'}</button>` : ''}
        ${fm ? `<button id="ly-editmap">✏️ Edit map layer</button>` : ''}
        ${ly.trace?.merged ? '<button id="ly-unmerge" title="Show the trace as its own layer again">🧭 Bring back the trace</button>' : ''}
        <button class="danger small" id="ly-clear">Remove layers</button>
      </div></div>`;
  }
  function bindLayers($s) {
    const ly = L();
    if ($s('#ly-trace-go')) $s('#ly-trace-go').onclick = traceDialog;
    if (!ly) return;
    const live = (id, set) => bindSlider(side, id, { fmt: pct, onInput: v => { set(v); applyLayers(); }, onChange: () => save() });
    live('ly-o', v => ly.orig = v); live('ly-t', v => ly.trace.opacity = v); live('ly-f', v => ly.fill.opacity = v);
    if ($s('#ly-tl')) $s('#ly-tl').onchange = e => { ly.trace.lines = e.target.checked; save(); applyLayers(); };
    if ($s('#ly-tf')) $s('#ly-tf').onchange = e => { ly.trace.fills = e.target.checked; save(); applyLayers(); };
    if ($s('#ly-tidy')) $s('#ly-tidy').onclick = () => setMode('trace');
    if ($s('#ly-retrace')) $s('#ly-retrace').onclick = async () => { if (!traceUndo.length || await confirmDialog('Re-tracing replaces the trace, including any tidying you did. Continue?')) traceDialog(); };
    if ($s('#ly-fillin')) $s('#ly-fillin').onclick = fillDialog;
    if ($s('#ly-editmap')) $s('#ly-editmap').onclick = () => go(`#/generate?edit=${ly.fill.mapId}`);
    if ($s('#ly-unmerge')) $s('#ly-unmerge').onclick = () => { ly.trace.merged = false; save(); applyLayers(); drawSide(); };
    $s('#ly-clear').onclick = async () => {
      if (!(await confirmDialog('Remove the trace and the filled-in map layer? The original picture and your pins stay.'))) return;
      const fm = fillMap(); if (fm) W().maps = W().maps.filter(x => x !== fm);
      delete m.layers; trace = null; save(); applyLayers(); drawSide();
    };
  }
  function traceSideHTML() {
    const t = traceTool, kinds = AREA_KINDS.filter(([k]) => k !== 'ignore');
    const tools = [['ink', '✏️', 'Draw line'], ['erase', '🧽', 'Erase line'], ['paint', '🖌️', 'Paint area'], ['bucket', '🪣', 'Fill area']];
    return `<div class="card side-box"><h4>✏️ Tidy the trace</h4>
      <p class="small muted" style="margin:0 0 8px">Rub out bits of lettering and texture, join broken coastlines, and repaint areas the trace got wrong. Hold Space or the middle mouse button to move around.</p>
      <div class="tools">${tools.map(([k, i, l]) => `<button class="tool ${t.tool === k ? 'on' : ''}" data-ttool="${k}"><span>${i}</span>${l}</button>`).join('')}</div>
      ${t.tool === 'paint' || t.tool === 'bucket' ? `<label>Area</label><div class="trace-kinds">${kinds.map(([k, l, c]) => `<button class="${t.kind === k ? 'on' : ''}" data-tkind="${k}" title="${l}"><span class="sw" style="background:${c}"></span>${l}</button>`).join('')}</div>` : ''}
      ${t.tool !== 'bucket' ? `<label>Brush size <span class="val" id="tsz-v">${t.size}</span></label><input type="range" id="tsz" min="1" max="40" step="1" value="${t.size}">` : '<p class="small muted" style="margin:8px 0 0">Click inside an area: everything joined to it, up to the lines, becomes the chosen area.</p>'}
      <div class="row" style="margin-top:12px"><button id="t-undo" ${traceUndo.length ? '' : 'disabled'}>↶ Undo</button><button id="t-redo" ${traceRedo.length ? '' : 'disabled'}>↷ Redo</button></div>
      <div class="row" style="margin-top:8px"><button class="primary" id="t-done">✓ Done tidying</button></div></div>`;
  }
  function bindTraceSide($s) {
    side.querySelectorAll('[data-ttool]').forEach(b => b.onclick = () => { traceTool.tool = b.dataset.ttool; drawSide(); });
    side.querySelectorAll('[data-tkind]').forEach(b => b.onclick = () => { traceTool.kind = b.dataset.tkind; drawSide(); });
    if ($s('#tsz')) $s('#tsz').oninput = e => { traceTool.size = +e.target.value; $s('#tsz-v').textContent = e.target.value; };
    $s('#t-undo').onclick = () => { if (!traceUndo.length) return; traceRedo.push({ fill: trace.fill.slice(), ink: trace.ink.slice(), classes: JSON.parse(JSON.stringify(trace.classes)) }); restoreTrace(traceUndo.pop()); drawSide(); };
    $s('#t-redo').onclick = () => { if (!traceRedo.length) return; traceUndo.push({ fill: trace.fill.slice(), ink: trace.ink.slice(), classes: JSON.parse(JSON.stringify(trace.classes)) }); restoreTrace(traceRedo.pop()); drawSide(); };
    $s('#t-done').onclick = () => setMode('pan');
  }

  const apply = () => { vp.setAttribute('transform', `translate(${view.x},${view.y}) scale(${view.k})`); drawPins(); drawOverlay(); };
  const fit = () => {
    const r = stage.getBoundingClientRect();
    view.k = Math.min(r.width / m.w, r.height / m.h) * 0.95 || 1;
    view.x = (r.width - m.w * view.k) / 2;
    view.y = (r.height - m.h * view.k) / 2;
    apply();
  };
  const centerOn = (x, y) => {
    const r = stage.getBoundingClientRect();
    view.k = Math.max(view.k, Math.min(r.width / m.w, r.height / m.h) * 2);
    view.x = r.width / 2 - x * view.k; view.y = r.height / 2 - y * view.k; apply();
  };
  // ---------- map view: fly to a region (worked out from the Web) or a single pin ----------
  let animT = 0, viewLabel = '';
  const setLabel = t => { viewLabel = t; const sp = main.querySelector('#mv-open span'); if (sp) sp.textContent = t || '🌍 Whole map'; };
  function flyTo(x0, y0, x1, y1) {
    const r = stage.getBoundingClientRect(), minW = m.w / 6, minH = m.h / 6;
    if (x1 - x0 < minW) { const c = (x0 + x1) / 2; x0 = c - minW / 2; x1 = c + minW / 2; }
    if (y1 - y0 < minH) { const c = (y0 + y1) / 2; y0 = c - minH / 2; y1 = c + minH / 2; }
    const px = (x1 - x0) * 0.12, py = (y1 - y0) * 0.12; x0 -= px; x1 += px; y0 -= py; y1 += py;
    const k = Math.min(r.width / (x1 - x0), r.height / (y1 - y0));
    const to = { k, x: r.width / 2 - (x0 + x1) / 2 * k, y: r.height / 2 - (y0 + y1) / 2 * k }, from = { ...view }, t0 = performance.now();
    cancelAnimationFrame(animT);
    const step = now => { const t = Math.min(1, (now - t0) / 420), e = 1 - (1 - t) ** 3;
      // zoom in log space so it doesn't lurch
      view.k = Math.exp(Math.log(from.k) + (Math.log(to.k) - Math.log(from.k)) * e);
      const cx = (r.width / 2 - from.x) / from.k + ((r.width / 2 - to.x) / to.k - (r.width / 2 - from.x) / from.k) * e, cy = (r.height / 2 - from.y) / from.k + ((r.height / 2 - to.y) / to.k - (r.height / 2 - from.y) / from.k) * e;
      view.x = r.width / 2 - cx * view.k; view.y = r.height / 2 - cy * view.k; apply();
      if (t < 1) animT = requestAnimationFrame(step); };
    animT = requestAnimationFrame(step);
  }
  function pulse(x, y) {
    const c = document.createElementNS(SVGNS, 'circle'); c.setAttribute('class', 'map-pulse'); c.setAttribute('cx', x); c.setAttribute('cy', y);
    c.setAttribute('r', 22 / view.k); c.setAttribute('stroke-width', 3 / view.k); vp.append(c); setTimeout(() => c.remove(), 2400);
  }
  const SETTLE = /town|city|village|capital|port|hamlet|settlement|fort|keep|citadel/i;
  // regions come from the Web: everything a pinned place sits inside, below the place this map shows
  function regionTree() {
    const root = placeOfMap(m.id), nodes = new Map(), tops = [], leaves = [];
    const nodeOf = e => { if (!nodes.has(e.id)) nodes.set(e.id, { e, kids: [], pins: [], own: null }); return nodes.get(e.id); };
    for (const p of m.pins) {
      const ent = getEntry(p.entryId);
      leaves.push({ p, ent, name: p.label || ent?.name || 'Pin' });
      if (!ent) continue;
      let chainE = ancestorsOf(ent);
      const ri = root ? chainE.findIndex(a => a.id === root) : -1;
      chainE = (ri >= 0 ? chainE.slice(ri + 1) : chainE).filter(a => !isCelestial(a) && a.type === 'location');
      let parent = null;
      for (const a of chainE) {
        const n = nodeOf(a);
        if (parent) { if (!parent.kids.includes(n)) parent.kids.push(n); } else if (!tops.includes(n)) tops.push(n);
        parent = n;
      }
      if (nodes.has(ent.id)) nodes.get(ent.id).own = p;
      else if (parent) parent.pins.push({ p, ent });
    }
    // a pinned place that turned out to be a region (a realm with its own pin) keeps its spot
    for (const n of nodes.values()) if (!n.own) n.own = m.pins.find(p => p.entryId === n.e.id) || null;
    const box = n => { const pts = []; const walk = k => { if (k.own) pts.push(k.own); k.pins.forEach(q => pts.push(q.p)); k.kids.forEach(walk); }; walk(n);
      return pts.length ? [Math.min(...pts.map(q => q.x)), Math.min(...pts.map(q => q.y)), Math.max(...pts.map(q => q.x)), Math.max(...pts.map(q => q.y))] : null; };
    return { tops, leaves, box };
  }
  function viewItems() {
    const { tops, leaves, box } = regionTree();
    const pinItem = ({ p, ent, name }) => ({ icon: ent ? (ent.type === 'location' ? kindIcon(ent) : TYPES[ent.type]?.ih || '📍') : '📍', label: name || p.label || ent?.name || 'Pin', note: ent && ent.type === 'location' ? kindOf(ent) : ent ? TYPES[ent.type]?.label : '',
      act: () => { flyTo(p.x, p.y, p.x, p.y); setLabel(`${kindIcon(ent || {})} ${name || ent?.name || p.label}`); setTimeout(() => pulse(p.x, p.y), 430); } });
    const sortPins = arr => arr.sort((a, b) => (SETTLE.test(kindOf(b.ent)) - SETTLE.test(kindOf(a.ent))) || (/capital/i.test(kindOf(b.ent)) - /capital/i.test(kindOf(a.ent))) || (a.name || a.ent?.name || '').localeCompare(b.name || b.ent?.name || ''));
    const plural = k => !k ? 'Places' : /y$/i.test(k) ? k.slice(0, -1) + 'ies' : /s$/i.test(k) ? k : k + 's';
    const grouped = list => { // group regions by kind, e.g. Continents, Realms
      const by = new Map(); for (const n of list) { const k0 = kindOf(n.e) || 'Region', k = /continent|island/i.test(k0) ? 'Continents & islands' : k0; if (!by.has(k)) by.set(k, []); by.get(k).push(n); }
      return by;
    };
    const regionItem = n => {
      const b = box(n); if (!b) return null;
      const allPins = []; const walk = k => { k.pins.forEach(q => allPins.push({ ...q, name: q.p.label || q.ent?.name })); k.kids.forEach(kk => { if (kk.own) allPins.push({ p: kk.own, ent: kk.e, name: kk.e.name }); walk(kk); }); }; walk(n);
      const kidsBy = grouped(n.kids.filter(k => box(k)));
      return { icon: kindIcon(n.e), label: n.e.name, note: kindOf(n.e), act: () => { flyTo(...b); setLabel(`${kindIcon(n.e)} ${n.e.name}`); },
        sub: () => [{ icon: kindIcon(n.e), label: `All of ${n.e.name}`, act: () => { flyTo(...b); setLabel(`${kindIcon(n.e)} ${n.e.name}`); } },
          ...[...kidsBy].flatMap(([k, ns]) => [{ sep: plural(k) }, ...ns.map(regionItem).filter(Boolean)]),
          ...(allPins.length ? [{ sep: allPins.some(q => SETTLE.test(kindOf(q.ent))) ? 'Towns, cities & places' : 'Places' }, ...sortPins(allPins).map(pinItem)] : [])] };
    };
    const topBy = grouped(tops.filter(n => box(n)));
    const settlements = sortPins(leaves.filter(l => SETTLE.test(kindOf(l.ent))));
    const others = sortPins(leaves.filter(l => !SETTLE.test(kindOf(l.ent))));
    const groupItem = (icon, label, arr) => arr.length === 1 ? arr[0] : { icon, label, note: String(arr.length), sub: () => arr };
    return [
      { icon: '🌍', label: 'Whole map', act: () => { fit(); setLabel(''); } },
      ...[...topBy].map(([k, ns]) => { const items = ns.map(regionItem).filter(Boolean); return items.length === 1 ? items[0] : { icon: kindIcon(ns[0].e), label: plural(k), note: String(items.length), sub: () => items }; }),
      ...(settlements.length ? [groupItem('🏘️', 'Towns & cities', settlements.map(pinItem))] : []),
      ...(others.length ? [groupItem('📍', settlements.length ? 'Other pins' : 'Pins', others.map(pinItem))] : []),
    ];
  }
  let closeMenu = null;
  main.querySelector('#mv-open').onclick = e => { closeMenu?.(); closeMenu = cascadeMenu(e.currentTarget, viewItems()); };

  const toMap = ev => {
    const r = svg.getBoundingClientRect();
    return { x: (ev.clientX - r.left - view.x) / view.k, y: (ev.clientY - r.top - view.y) / view.k };
  };

  function drawPins() {
    const s = 1 / view.k;
    pinsG.innerHTML = m.pins.map(p => {
      const ent = getEntry(p.entryId);
      const label = p.label || ent?.name || '';
      const col = p.color || (ent ? TYPES[ent.type]?.hex : '#d4a24c');
      const sel = p.id === selected;
      return `<g class="pin" data-pin="${p.id}" transform="translate(${p.x},${p.y}) scale(${s})">
        ${sel ? '<circle r="15" fill="none" stroke="#fff" stroke-width="2" stroke-dasharray="4 3"/>' : ''}
        <title>${esc(label)}</title><circle r="15" fill="transparent"/>
        <circle class="pin-body" r="${p.quiet && !sel ? 6 : p.submapId ? 9 : 7}" fill="${col}" fill-opacity="${p.quiet ? 0.8 : 1}" stroke="${p.quiet ? '#fff' : '#000'}" stroke-width="2"/>
        ${p.submapId ? '<circle r="3" fill="#000"/>' : ''}
        ${label && (!p.quiet || sel) ? `<text class="pin-label" x="12" y="5">${esc(label)}</text>` : ''}
      </g>`;
    }).join('');
  }

  function dist(pts) {
    let d = 0;
    for (let i = 1; i < pts.length; i++) d += Math.hypot(pts[i].x - pts[i - 1].x, pts[i].y - pts[i - 1].y);
    return d;
  }

  function drawOverlay() {
    if (mode === 'draw') return;
    const s = 1 / view.k;
    const pts = mode === 'calibrate' ? calib : measure;
    if (!pts.length) { overlay.innerHTML = ''; return; }
    overlay.innerHTML = `<polyline points="${pts.map(p => `${p.x},${p.y}`).join(' ')}" fill="none" stroke="${mode === 'calibrate' ? '#5fa8d3' : '#d4a24c'}" stroke-width="${3 * s}" stroke-dasharray="${8 * s} ${5 * s}"/>
      ${pts.map(p => `<circle cx="${p.x}" cy="${p.y}" r="${5 * s}" fill="#fff" stroke="#000" stroke-width="${1.5 * s}"/>`).join('')}`;
  }

  function updateInfo() {
    if (mode === 'measure') {
      info.classList.remove('hidden');
      if (measure.length < 2) { info.innerHTML = 'Click points on the map to trace a route. <span class="muted">Double-click or press Esc to clear.</span>'; return; }
      const px = dist(measure);
      if (!m.scale.pxPerUnit) { info.innerHTML = `Route length: ${Math.round(px)} px. <b>Set the scale</b> (📐) to get real distances and travel times.`; return; }
      const d = px / m.scale.pxPerUnit;
      const sp = k => speedFor(W(), k, m.scale.unit), pre = matchingPreset(W());
      info.innerHTML = `<b>${d < 10 ? d.toFixed(1) : Math.round(d)} ${esc(m.scale.unit)}</b> &nbsp;·&nbsp; ${TRAVEL_KINDS.map(([k, ic, l]) => `<span title="${esc(l)}: ${+sp(k).toFixed(1)} ${esc(m.scale.unit)} a day">${ic} ${fmtTime(d / sp(k))}</span>`).join(' &nbsp;·&nbsp; ')}
        <span class="muted small"> (${pre ? esc(pre.name.replace(' (default)', '')) : 'your own'} speeds, set in <a href="#/settings">World settings</a>)</span>`;
    } else if (mode === 'calibrate') {
      info.classList.remove('hidden');
      info.innerHTML = calib.length === 0 ? 'Click the start of a known distance (e.g. the ends of the map’s scale bar).' : 'Now click the end point.';
    } else if (mode === 'pin') {
      info.classList.remove('hidden');
      info.innerHTML = 'Click anywhere on the map to drop a pin.';
    } else if (mode === 'draw') {
      info.classList.add('hidden');
    } else info.classList.add('hidden');
  }

  function setMode(md) {
    const was = mode;
    mode = md; measure = []; calib = [];
    if (md === 'draw') { selected = null; drawPins(); getArt().redraw(); }
    if (was === 'draw' && md !== 'draw') { artTool?.cancel(); overlay.innerHTML = ''; }
    stage.classList.toggle('drawing', md === 'draw' || md === 'trace');
    if (md === 'trace' && !trace) { mode = 'pan'; md = 'pan'; }
    if (was === 'draw' || md === 'draw' || was === 'trace' || md === 'trace') { if (md === 'trace') selected = null; drawSide(); applyLayers(); }
    main.querySelectorAll('[data-mode]').forEach(b => b.classList.toggle('active', b.dataset.mode === md));
    stage.classList.toggle('placing', md !== 'pan');
    drawOverlay(); updateInfo();
  }

  // ---------- climate on the map ----------
  const tState = { show: false, which: 'avg', day: 0.47 };
  let tWorld = null, tRows = null;
  async function climateCard() {
    const box = side.querySelector('#m-climate'); if (!box) return;
    const world = await loadWorldMap(m).catch(() => null);
    if (!side.contains(box)) return;
    if (!world) { box.innerHTML = '<h4>🌡 Climate</h4><p class="muted small" style="margin:0">This map’s terrain file is missing, so its climate can’t be worked out.</p>'; return; }
    tWorld = world;
    const info = mapClimate(m, world);
    if (!info.b) { box.innerHTML = `<h4>🌡 Climate</h4><p class="small muted" style="margin:0">Set <b>This map shows</b> to a planet (or a place on one) that’s in the <a href="#/cosmos">Cosmos</a>, and its climate can be laid over the map: temperatures, how high is how cold, and recolouring the land to match.</p>`; return; }
    const midLat = info.whole ? 45 : (info.latN + info.latS) / 2, ln = climateLines(info, midLat);
    box.innerHTML = `<h4>🌡 Climate <span class="muted small">· ${esc(info.b.name)}</span></h4>
      ${info.whole ? '<p class="muted small" style="margin:0 0 6px">A whole world: pole to pole.</p>' : `<div class="row" style="gap:6px"><div><label>North edge</label><input type="number" id="mc-n" value="${info.latN}" min="-90" max="90" step="0.5"></div><div><label>South edge</label><input type="number" id="mc-s" value="${info.latS}" min="-90" max="90" step="0.5"></div></div><p class="muted small" style="margin:2px 0 6px">Latitudes in degrees (south is negative).</p>`}
      <label>Highest peak (m)</label><input type="number" id="mc-peak" min="100" max="30000" step="100" value="${info.peakM}">
      <label class="check" style="margin-top:8px"><input type="checkbox" id="mc-show" ${tState.show ? 'checked' : ''}> Show the climate on the map</label>
      ${tState.show ? `<select id="mc-which">${[['avg', 'Temperature: yearly average'], ['warm', 'Temperature: warmest month'], ['cold', 'Temperature: coldest month'], ['day', 'Temperature: one day…'], ['rain', '🌧 Rainfall, with rain shadows']].map(([k, l]) => `<option value="${k}" ${tState.which === k ? 'selected' : ''}>${l}</option>`).join('')}</select>
        ${tState.which === 'day' ? `<input type="range" id="mc-day" min="0" max="0.999" step="0.003" value="${tState.day}">` : ''}
        <div class="mc-legend">${tState.which === 'rain' ? RAIN_STOPS.map(([t, c]) => `<span><i style="background:rgb(${c.join(',')})"></i>${t.toLocaleString()}</span>`).join('') + '<span>mm a year</span>' : RAMP_STOPS.map(([t, c]) => `<span><i style="background:rgb(${c.join(',')})"></i>${t}°</span>`).join('')}</div>
        <p class="muted small" style="margin:4px 0 0">${tState.which === 'rain' ? 'Winds carry rain off the sea; it falls on coasts and the slopes facing the wind, and the land behind mountains lies in their rain shadow. ' : ''}Hover the map for a spot’s temperature, rain and height.</p>` : ''}
      <div class="mc-lines small">Around ${Math.abs(midLat).toFixed(0)}° ${midLat >= 0 ? 'N' : 'S'}: trees stop near <b>${ln.tree > 0 ? Math.round(ln.tree / 50) * 50 + ' m' : 'sea level'}</b>; snow lasts all year above <b>${ln.snow > 0 ? Math.round(ln.snow / 50) * 50 + ' m' : 'sea level'}</b>.</div>
      <details class="mc-find"><summary>How high for a temperature?</summary>
        <div class="row" style="gap:6px;align-items:end"><div><label>°C</label><input type="number" id="mc-tt" value="-10" step="1"></div><div><label>In the</label><select id="mc-tw"><option value="avg">year on average</option><option value="warm">warmest month</option><option value="cold">coldest month</option></select></div></div>
        <label>At latitude</label><input type="number" id="mc-tl" value="${midLat.toFixed(1)}" step="0.5">
        <p class="small" id="mc-tres" style="margin:6px 0 0"></p></details>
      <button id="mc-recolour" style="margin-top:10px;width:100%" title="Repaint the land (snow, tundra, forest, desert, jungle…) to match the temperatures and rainfall, with a before-and-after preview">🎨 Recolour the land by climate…</button>`;
    const q = s => box.querySelector(s);
    const setMC = (k, v) => { m.climate = { ...(m.climate || {}), [k]: v }; save(); };
    q('#mc-n')?.addEventListener('change', e => { setMC('latN', +e.target.value); climateCard(); applyTemp(); });
    q('#mc-s')?.addEventListener('change', e => { setMC('latS', +e.target.value); climateCard(); applyTemp(); });
    q('#mc-peak').onchange = e => { setMC('peakM', Math.max(100, +e.target.value || 6000)); climateCard(); applyTemp(); };
    q('#mc-show').onchange = e => { tState.show = e.target.checked; climateCard(); applyTemp(); };
    q('#mc-which')?.addEventListener('change', e => { tState.which = e.target.value; climateCard(); applyTemp(); });
    q('#mc-day')?.addEventListener('change', e => { tState.day = +e.target.value; applyTemp(); });
    const find = () => {
      const lat = +q('#mc-tl').value, r = heightFor(info, lat, +q('#mc-tt').value, q('#mc-tw').value);
      q('#mc-tres').innerHTML = r.m <= 0 ? `It’s already that cold at sea level there (${r.base.toFixed(1)} °C).` : `About <b>${Math.round(r.m / 10) * 10} m</b> up (sea level there is ${r.base.toFixed(1)} °C).${r.m > info.peakM ? ` That’s higher than your highest peak — <button class="small" id="mc-raise">raise the peak to ${Math.round(r.m / 100) * 100} m…</button>` : ''}`;
      q('#mc-raise')?.addEventListener('click', async () => {
        if (!(await confirmDialog(`Scale every height on this map so its highest peak is ${Math.round(r.m / 100) * 100} m? The shape of the land doesn’t change; mountains just count as taller (and colder).`, 'Raise it'))) return;
        setMC('peakM', Math.round(r.m / 100) * 100); climateCard(); applyTemp();
      });
    };
    ['#mc-tt', '#mc-tw', '#mc-tl'].forEach(s => q(s).addEventListener('input', find)); find();
    q('#mc-recolour').onclick = () => recolourDialog(info, world);
  }
  function applyTemp() {
    let el = vp.querySelector('#ly-temp');
    if (!tState.show || !tWorld) { el?.remove(); tRows = null; return; }
    const info = mapClimate(m, tWorld); if (!info.b) return;
    const o = tempOverlay(info, tWorld, tState.which === 'rain' ? 'avg' : tState.which, tState.which === 'day' ? tState.day : null);
    tRows = o.rows;
    if (tState.which === 'rain') o.canvas = rainOverlay(info, tWorld).canvas;
    if (!el) { el = document.createElementNS('http://www.w3.org/2000/svg', 'image'); el.id = 'ly-temp'; el.setAttribute('preserveAspectRatio', 'none'); el.style.pointerEvents = 'none'; el.style.opacity = '0.62'; vp.querySelector('#ly-orig').after(el); }
    el.setAttribute('width', m.w); el.setAttribute('height', m.h); el.setAttribute('href', o.canvas.toDataURL());
  }
  svg.addEventListener('pointermove', ev => {
    const tip = main.querySelector('#t-read') || (() => { const d = document.createElement('div'); d.id = 't-read'; d.className = 'tl-tip hidden'; stage.appendChild(d); return d; })();
    if (!tState.show || !tWorld || !tRows) { tip.classList.add('hidden'); return; }
    const pt = toMap(ev), d = tWorld.data, gx = Math.floor(pt.x / m.w * d.GW), gy = Math.floor(pt.y / m.h * d.GH);
    if (gx < 0 || gy < 0 || gx >= d.GW || gy >= d.GH) { tip.classList.add('hidden'); return; }
    const info = mapClimate(m, tWorld), i = gy * d.GW + gx, h = elevations(tWorld, info.peakM)[i];
    const T = w2 => tempAt(info, tWorld, tRows, w2, gx, gy).toFixed(1);
    const what = d.isOcean[i] ? 'Sea' : d.lake?.[i] ? 'Lake' : (BIOME_LABELS.find(([k]) => k === d.biome[i])?.[1] || 'Land');
    const rain = mapRain(info, tWorld)[i] * yearInfo(info.b).len(1) / 365;
    tip.innerHTML = `<b>${what}</b>${h > 0 ? ` · ${Math.round(h).toLocaleString()} m` : ''} · ${Math.abs(tRows[gy].lat)}° ${tRows[gy].lat >= 0 ? 'N' : 'S'}<br>Year ${T('avg')} °C · warmest month ${T('warm')} · coldest ${T('cold')}<br>🌧 ${Math.round(rain).toLocaleString()} mm of rain a year (${rainWords(mapRain(info, tWorld)[i])})`;
    const r = stage.getBoundingClientRect();
    tip.classList.remove('hidden'); tip.style.left = Math.min(ev.clientX - r.left + 14, r.width - 260) + 'px'; tip.style.top = (ev.clientY - r.top + 14) + 'px';
  });
  async function recolourDialog(info, world, keepWet = false) {
    toast('Working out the new land…');
    await new Promise(r => setTimeout(r, 30));
    const rainArr = keepWet ? null : mapRain(info, world);
    const rc = recolourBiomes(info, world, rainArr ? (i, avg) => wetness(rainArr[i], avg) : null);
    const edit2 = { ...world.edit, biome: rc.biome };
    const after = generateWorld(world.o, edit2);
    const style = m.gen?.style || world.o.style;
    const before = document.createElement('canvas'), aft = document.createElement('canvas');
    renderWorld(world.data, before, style, { furniture: false, layers: world.o.layers }); renderWorld(after, aft, style, { furniture: false, layers: world.o.layers });
    const names = Object.fromEntries(BIOME_LABELS);
    const pct = Math.round(rc.moved / Math.max(1, rc.land) * 100);
    openModal(`<h2>🎨 Recolour ${esc(m.name)} by climate</h2>
      <p class="muted" style="margin-top:0">${pct ? `${pct}% of the land changes to match ${esc(info.b.name)}’s temperatures (and how high each place is): ${Object.entries(rc.changed).sort((a, b) => b[1] - a[1]).slice(0, 5).map(([k, n]) => `${esc(names[k] || 'land')} ${Math.round(n / rc.land * 100)}%`).join(', ')}. ${keepWet ? ' Wet and dry places stay wet and dry.' : ' Wet and dry land comes from the rainfall, with rain shadows behind the mountains.'}` : 'The land already matches the climate.'}
        <button class="small" id="rc-mode">${keepWet ? '🌧 Use the rainfall instead' : 'Keep the map’s own wet and dry places instead'}</button></p>
      <div class="rc-compare" id="rc"><img src="${before.toDataURL()}" alt="Before"><div class="rc-after" style="width:50%"><img src="${aft.toDataURL()}" alt="After"></div><div class="rc-bar" style="left:50%"></div><span class="rc-l">Before</span><span class="rc-r">After</span></div>
      <p class="muted small">Drag across the picture to compare. Nothing changes until you choose below; towns, realms and pins stay where they are.</p>
      <div class="modal-actions"><button data-a="no">Cancel</button><button data-a="new">Save as a new map</button><button class="primary" data-a="replace">Replace this map</button></div>`, md => {
      md.classList.add('modal-wide');
      md.querySelector('#rc-mode').onclick = () => { closeModal(); recolourDialog(info, world, !keepWet); };
      const rcEl = md.querySelector('#rc'), aftEl = md.querySelector('.rc-after'), bar = md.querySelector('.rc-bar');
      const setX = x => { const r = rcEl.getBoundingClientRect(), f = Math.max(0, Math.min(1, (x - r.left) / r.width)); aftEl.style.width = f * 100 + '%'; bar.style.left = f * 100 + '%'; };
      rcEl.addEventListener('pointermove', e => setX(e.clientX));
      const fitImg = () => { aftEl.querySelector('img').style.width = rcEl.clientWidth + 'px'; };
      md.querySelector('#rc img').addEventListener('load', fitImg); setTimeout(fitImg, 50); addEventListener('resize', fitImg);
      md.addEventListener('click', async e => {
        const a = e.target.dataset.a; if (!a) return;
        if (a === 'no') return closeModal();
        e.target.disabled = true; toast('Saving…');
        const full = document.createElement('canvas');
        renderWorld(after, full, style, { layers: world.o.layers });
        const pic = await A.storeImage(full, { quality: 0.88 });
        const gen = { kind: 'world', edit: await A.storeBlob(await editToBlob({ ...edit2, labelNames: world.edit.labelNames || {} }, { ...world.o })), style };
        if (a === 'replace') { m.image = pic.ref; m.w = full.width; m.h = full.height; m.gen = gen; save(); closeModal(); toast('Map recoloured'); rerender(); }
        else {
          const nm = { ...JSON.parse(JSON.stringify(m)), id: uid(), name: `${m.name} (climate)`, image: pic.ref, w: full.width, h: full.height, gen, shots: [], pins: m.pins.map(pp => ({ ...pp, id: uid(), submapId: '' })) };
          W().maps.push(nm); save(); closeModal(); toast('Saved as a new map'); go(`#/map/${nm.id}`);
        }
      });
    });
  }

  function drawSide() {
    if (mode === 'trace') { side.innerHTML = traceSideHTML(); bindTraceSide(s2 => side.querySelector(s2)); return; }
    if (mode === 'draw') {
      const t = getArt();
      const paint = () => { side.innerHTML = t.panelHTML(); t.bindPanel(side.firstElementChild, paint); };
      paint();
      return;
    }
    const p = m.pins.find(x => x.id === selected);
    const entries = [...W().entries].sort((a, b) => a.name.localeCompare(b.name));
    const others = W().maps.filter(x => x.id !== m.id && !x.layerOf);
    const sub = p && getMap(p.submapId);
    side.innerHTML = p ? `
      <div class="card side-box city-card">
        <h4>🏰 ${sub ? 'Opens' : 'City view'}</h4>
        ${sub ? `<a href="#/map/${sub.id}" class="city-thumb"><img ${A.src(sub.image)} alt=""><span>${esc(sub.name)}</span></a>
          <div class="row" style="gap:6px;flex-wrap:wrap;margin-top:8px"><a class="btn primary" href="#/map/${sub.id}">Enter ↘</a>
            ${sub.gen?.edit ? `<a class="btn" href="#/generate?edit=${sub.id}">✏️ Edit</a>` : ''}<button class="small" id="p-unsub">Detach</button></div>`
        : `<p class="small muted" style="margin:0 0 8px">Give ${esc(p.label || getEntry(p.entryId)?.name || 'this place')} its own city or local map.</p>
          <div class="row" style="gap:6px;flex-wrap:wrap"><button class="primary" id="p-gencity">🏰 Generate a city map</button><button id="p-newsub">⬆ Upload a map</button></div>`}
      </div>
      <div class="card side-box">
        <h4>Pin</h4>
        <label>Label</label><input id="p-label" value="${esc(p.label)}" placeholder="${esc(getEntry(p.entryId)?.name || 'Pin name')}">
        <label>Linked entry</label>
        <select id="p-entry"><option value="">— none —</option>${entries.map(e => `<option value="${e.id}" ${e.id === p.entryId ? 'selected' : ''}>${TYPES[e.type].icon} ${esc(e.name)}</option>`).join('')}</select>
        <button class="small" id="p-newentry" style="margin-top:6px">＋ New entry for this pin</button>
        <label>Opens map</label>
        <select id="p-sub"><option value="">— none —</option>${others.map(x => `<option value="${x.id}" ${x.id === p.submapId ? 'selected' : ''}>${esc(x.name)}</option>`).join('')}</select>
        <label class="check"><input type="checkbox" id="p-quiet" ${p.quiet ? '' : 'checked'}> Show label on the map</label>
        <label>Colour</label>
        <div class="row" style="gap:4px">${PIN_COLORS.map(c => `<button class="icon" data-col="${c}" style="flex:0;padding:0;width:24px;height:24px;border-radius:50%;background:${c};border:2px solid ${c === p.color ? '#fff' : '#000'}"></button>`).join('')}
          <button class="small shrink" data-col="">auto</button></div>
        <div class="row" style="margin-top:14px;flex-wrap:wrap">
          ${p.entryId ? `<a class="btn" href="#/entry/${p.entryId}">Open entry</a>` : ''}
          ${p.submapId ? `<a class="btn" href="#/map/${p.submapId}">Enter map ↘</a>` : ''}
          <button class="danger" id="p-del">Delete pin</button>
        </div>
      </div>` : `
      ${layersHTML()}
      <div class="card side-box">
        <h4>Map</h4>
        <label>Name</label><input id="m-name" value="${esc(m.name)}">
        ${globeable(m) ? `<button id="m-globe" style="margin-top:8px;width:100%" title="Wrap this map round a spinning globe">🌐 Globe view</button>` : ''}
        <label>Scale</label>
        <p class="small muted" style="margin:0">${m.scale.pxPerUnit ? `${esc(m.scale.unit)}: ${m.scale.pxPerUnit.toFixed(2)} px each. ` : 'Not set. '}Use 📐 Set scale to calibrate.</p>
        <label>Parent map</label>
        <select id="m-parent"><option value="">— none (top level) —</option>${others.filter(x => !chain(x).some(c => c.id === m.id)).map(x => `<option value="${x.id}" ${x.id === m.parentId ? 'selected' : ''}>${esc(x.name)}</option>`).join('')}</select>
        <label>This map shows</label>
        <select id="m-place"><option value="">— not set —</option>${Object.entries(TYPES).filter(([k]) => k !== 'character').map(([k, t]) => {
          const opts = W().entries.filter(x => x.type === k).sort((a, b) => a.name.localeCompare(b.name));
          return opts.length ? `<optgroup label="${t.plural}">${opts.map(x => `<option value="${x.id}" ${x.id === m.placeId ? 'selected' : ''}>${esc(x.name)}</option>`).join('')}</optgroup>` : '';
        }).join('')}</select>
        <p class="small muted" style="margin:4px 0 0">${(() => { const pid = placeOfMap(m.id); return pid ? `Places pinned here become sub-places of <b>${esc(getEntry(pid).name)}</b> in the Web.` : 'Pick the country, planet or town this map is of, and everything pinned on it nests under it in the Web.'; })()}</p>
        ${m.gen?.edit ? `<button class="primary" id="m-edit" style="margin-top:12px;width:100%">✏️ Edit terrain, towns &amp; style</button>` : ''}
        ${m.gen?.kind === 'world' ? (() => { const cs = W().entries.filter(e => e.type === 'location' && e.mapId === m.id && /continent|island/i.test((e.fields.find(f => /^kind$/i.test(f.k)) || {}).v || ''));
          return cs.length ? `<h4 style="margin-top:14px">Continents</h4><ul class="link-list">${cs.map(c => { const sub = m.pins.find(p => p.entryId === c.id && p.submapId && getMap(p.submapId)); return `<li><a href="#/entry/${c.id}">${esc(c.name)}</a> ${sub ? `<a class="btn small" href="#/map/${sub.submapId}">🗺️ Open its map</a>` : `<a class="btn small" href="#/generate?continent=${c.id}&from=${m.id}" title="A closer map cut from this one, with the same coastline">🔍 Make a detailed map</a>`}</li>`; }).join('')}</ul>` : ''; })() : ''}
        <a class="btn" href="#/gallery/${m.id}" style="margin-top:8px;width:100%;justify-content:center">📁 Folder${(m.shots || []).length ? ` · ${m.shots.length} snapshot${m.shots.length > 1 ? 's' : ''}` : ''}</a>
        <div class="row" style="margin-top:12px"><button id="m-replace">Replace image</button><button class="danger" id="m-del">Delete map</button></div>
      </div>
      ${!p && m.gen?.kind === 'world' ? '<div class="card side-box" id="m-climate"><h4>🌡 Climate</h4><p class="muted small" style="margin:0">Reading the terrain…</p></div>' : ''}
      <div class="card side-box">
        <h4>Pins (${m.pins.length})</h4>
        ${m.pins.length ? `<ul class="link-list">${m.pins.map(x => `<li><a href="#" data-goto="${x.id}"><span class="type-dot" style="--tc:${x.color || TYPES[getEntry(x.entryId)?.type]?.hex || '#d4a24c'}"></span> ${esc(x.label || getEntry(x.entryId)?.name || 'Unnamed pin')}</a>${x.submapId ? ' <span class="muted small">↘ map</span>' : ''}</li>`).join('')}</ul>`
          : '<p class="small muted" style="margin:0">Use 📍 Add pin, then click the map.</p>'}
      </div>`;
    const $s = s => side.querySelector(s);
    if (p) {
      $s('#p-label').oninput = e => { p.label = e.target.value; save(); drawPins(); };
      $s('#p-entry').onchange = e => { p.entryId = e.target.value; const en = getEntry(p.entryId); if (en && !en.mapId) en.mapId = m.id; save(); drawPins(); drawSide(); };
      $s('#p-sub').onchange = e => { p.submapId = e.target.value; save(); drawPins(); drawSide(); };
      $s('#p-newentry').onclick = () => newEntryDialog('location', ent => { p.entryId = ent.id; ent.mapId = m.id; if (!p.label) p.label = ''; save(); drawPins(); drawSide(); toast(`Created ${ent.name}`); });
      if ($s('#p-unsub')) $s('#p-unsub').onclick = () => { p.submapId = ''; save(); drawPins(); drawSide(); };
      if ($s('#p-gencity')) $s('#p-gencity').onclick = () => go(`#/generate?mode=city&name=${encodeURIComponent(p.label || getEntry(p.entryId)?.name || '')}&parent=${m.id}&pin=${p.id}`);
      if ($s('#p-newsub')) $s('#p-newsub').onclick = async () => { const sub = await newMapDialog(m.id, p); if (sub) { drawPins(); drawSide(); toast('Deeper map added — click “Enter map”'); } };
      $s('#p-quiet').onchange = e => { p.quiet = !e.target.checked; save(); drawPins(); };
      side.querySelectorAll('[data-col]').forEach(b => b.onclick = () => { p.color = b.dataset.col; save(); drawPins(); drawSide(); });
      $s('#p-del').onclick = () => { m.pins = m.pins.filter(x => x !== p); selected = null; save(); drawPins(); drawSide(); };
    } else {
      bindLayers($s);
      $s('#m-name').oninput = e => { m.name = e.target.value || 'Untitled map'; save(); };
      $s('#m-parent').onchange = e => { m.parentId = e.target.value; save(); };
      $s('#m-place').onchange = e => { m.placeId = e.target.value; linkBodyMaps(W()); save(); drawSide(); if (m.placeId) moveMapPlacesDialog(m, m.placeId); };
      if ($s('#m-edit')) $s('#m-edit').onclick = () => go(`#/generate?edit=${m.id}`);
      $s('#m-globe')?.addEventListener('click', () => openMapGlobe(m));
      if ($s('#m-climate')) climateCard();
      $s('#m-replace').onclick = async () => {
        const f = await pickFile('image/*'); if (!f) return;
        const img = await A.storeImage(f, { maxDim: 4096, quality: 0.88 });
        const sx = img.w / m.w, sy = img.h / m.h;
        m.pins.forEach(x => { x.x *= sx; x.y *= sy; });
        if (m.scale.pxPerUnit) m.scale.pxPerUnit *= sx;
        Object.assign(m, { image: img.ref, w: img.w, h: img.h }); save(); renderMap(main, id);
      };
      $s('#m-del').onclick = () => deleteMapDialog(m);
      if (fxBody && fxEvents().length) {
        const geo = mapGeo(m, globeable(m)), at = asOf[m.id] || PH.todayOn(fxBody);
        const live = fxEvents().filter(p => { const t = PH.elapsed(p, at.year, at.day + 0.5, yearInfo(fxBody).len(at.year)); return t >= 0 && p.cons.effects.some(e => FXS.strength(e, p.cons, t) > 0.01); });
        side.insertAdjacentHTML('beforeend', `<div class="map-waiting small">⚡ <b>Weather events here</b> ${asOf[m.id] ? `as of ${esc(PH.dateText(fxBody, at.year, at.day))} <a href="#" id="m-asof-now">back to today</a>` : 'today'}
          ${live.length ? `<ul style="margin:4px 0 0 16px;padding:0">${live.map(p => `<li>${PH.kindOf(p).icon} ${p.entryId ? `<a href="#/entry/${p.entryId}">${esc(p.name || PH.kindOf(p).name)}</a>` : esc(p.name || PH.kindOf(p).name)} <span class="muted">${p.cons.mode === 'permanent' ? 'permanent' : 'recovering'}</span></li>`).join('')}</ul>` : '<p class="muted" style="margin:4px 0 0">Nothing has left a mark on this day.</p>'}
          ${terrainNote ? `<p style="margin:4px 0 0">🏔 ${esc(terrainNote)}</p>` : ''}${fxNote ? `<p class="muted" style="margin:4px 0 0">${esc(fxNote)}</p>` : ''}${!geo?.whole ? '<button class="small" id="m-geo" style="margin-top:4px">📐 Where this map sits</button>' : ''}</div>`);
        side.querySelector('#m-asof-now')?.addEventListener('click', e => { e.preventDefault(); delete asOf[m.id]; drawFx(); drawSide(); });
        side.querySelector('#m-geo')?.addEventListener('click', () => geoDialog(m, fxBody, () => { drawFx(); drawSide(); }));
      }
      // places filed onto this map's world before it had a map
      { const pid = m.placeId || (W().cosmos?.bodies || []).find(b => (b.mapIds || []).includes(m.id))?.entryId, wait = pid ? waitingForPin(pid) : [];
        if (wait.length) { side.insertAdjacentHTML('beforeend', `<div class="map-waiting small">📍 <b>${wait.length}</b> place${wait.length > 1 ? 's' : ''} on this world want${wait.length > 1 ? '' : 's'} a pin: ${wait.slice(0, 6).map(e => esc(e.name)).join(', ')}${wait.length > 6 ? '…' : ''} <button class="small" id="m-wait">Place ${wait.length > 1 ? 'them' : 'it'}</button></div>`);
          side.querySelector('#m-wait').onclick = () => { const next = i => { const e = wait[i]; if (!e) { renderMap(main, id); return; } pinSpotDialog(e, [m], () => next(i + 1)); }; next(0); }; } }
      side.querySelectorAll('[data-goto]').forEach(a => a.onclick = e => {
        e.preventDefault(); selected = a.dataset.goto; const pp = m.pins.find(x => x.id === selected); centerOn(pp.x, pp.y); drawSide();
      });
    }
  }

  // ----- interaction -----
  let drag = null, drawing = false, spaceDown = false;
  svg.addEventListener('pointerdown', ev => {
    if (mode === 'trace' && ev.button === 0 && !spaceDown && trace) {
      svg.setPointerCapture(ev.pointerId); snapTrace();
      const pt = toTrace(toMap(ev));
      if (traceTool.tool === 'bucket') { traceBucket(trace, pt.x, pt.y, classFor(trace, traceTool.kind)); applyLayers(); saveTraceSoon(); drawSide(); return; }
      traceStrokeAt = pt; traceStroke(trace, pt, pt, traceTool.size / 2, traceWhat()); applyLayers(); return;
    }
    if (mode === 'trace' && (ev.button === 1 || spaceDown)) {
      ev.preventDefault(); svg.setPointerCapture(ev.pointerId);
      drag = { sx: ev.clientX, sy: ev.clientY, vx: view.x, vy: view.y, moved: false, panOnly: true }; return;
    }
    if (mode === 'draw' && ev.button === 0 && !spaceDown) {
      svg.setPointerCapture(ev.pointerId); drawing = true; getArt().down(ev); return;
    }
    if (mode === 'draw' && (ev.button === 1 || spaceDown)) {
      ev.preventDefault(); svg.setPointerCapture(ev.pointerId);
      drag = { sx: ev.clientX, sy: ev.clientY, vx: view.x, vy: view.y, moved: false, panOnly: true }; return;
    }
    if (ev.button !== 0) return;
    const pinEl = ev.target.closest('.pin');
    svg.setPointerCapture(ev.pointerId);
    drag = { pinId: pinEl?.dataset.pin, sx: ev.clientX, sy: ev.clientY, vx: view.x, vy: view.y, moved: false, pin: mode === 'pan' && pinEl ? m.pins.find(p => p.id === pinEl.dataset.pin) : null };
  });
  svg.addEventListener('pointermove', ev => {
    if (traceStrokeAt) { const pt = toTrace(toMap(ev)); traceStroke(trace, traceStrokeAt, pt, traceTool.size / 2, traceWhat()); traceStrokeAt = pt; applyLayers(); return; }
    if (drawing) { getArt().move(ev); return; }
    if (!drag) return;
    const dx = ev.clientX - drag.sx, dy = ev.clientY - drag.sy;
    if (Math.abs(dx) + Math.abs(dy) > 4) drag.moved = true;
    if (!drag.moved) return;
    if (drag.pin) { const pt = toMap(ev); drag.pin.x = pt.x; drag.pin.y = pt.y; drawPins(); }
    else { stage.classList.add('dragging'); view.x = drag.vx + dx; view.y = drag.vy + dy; apply(); if (viewLabel !== '🔍 Custom view') setLabel('🔍 Custom view'); }
  });
  svg.addEventListener('pointerup', ev => {
    if (traceStrokeAt) { traceStrokeAt = null; saveTraceSoon(); drawSide(); return; }
    if (drawing) { drawing = false; getArt().up(ev); return; }
    if (!drag) return;
    const d = drag; drag = null;
    stage.classList.remove('dragging');
    if (d.panOnly) return;
    if (d.moved) { if (d.pin) save(); return; }
    const pt = toMap(ev);
    if (mode === 'pan') {
      if (d.pinId) {
        const p = m.pins.find(x => x.id === d.pinId);
        if (ev.ctrlKey || ev.metaKey) {
          if (p.submapId) return go(`#/map/${p.submapId}`);
          if (p.entryId) return go(`#/entry/${p.entryId}`);
        }
        selected = p.id;
      } else selected = null;
      drawPins(); drawSide();
    } else if (mode === 'pin') {
      if (pt.x < 0 || pt.y < 0 || pt.x > m.w || pt.y > m.h) return;
      const p = { id: uid(), x: pt.x, y: pt.y, label: '', entryId: '', submapId: '', color: '' };
      m.pins.push(p); selected = p.id; save();
      setMode('pan'); drawPins(); drawSide();
      side.querySelector('#p-label')?.focus();
    } else if (mode === 'measure') {
      measure.push(pt); drawOverlay(); updateInfo();
    } else if (mode === 'calibrate') {
      calib.push(pt); drawOverlay(); updateInfo();
      if (calib.length === 2) {
        const px = dist(calib);
        openModal(`<h2>Set map scale</h2><p class="muted small">How far is the line you just drew in real terms?</p>
          <div class="row"><input id="cd" type="number" min="0" step="any" placeholder="e.g. 100" autofocus>
          <select id="cu">${['miles', 'km', 'leagues', 'feet', 'metres'].map(u => `<option ${u === m.scale.unit ? 'selected' : ''}>${u}</option>`).join('')}</select></div>
          <div class="modal-actions"><button data-a="no">Cancel</button><button class="primary" data-a="yes">Save scale</button></div>`, md => {
          md.addEventListener('click', e => {
            const a = e.target.dataset.a; if (!a) return;
            const v = parseFloat(md.querySelector('#cd').value);
            if (a === 'yes' && v > 0) { m.scale = { pxPerUnit: px / v, unit: md.querySelector('#cu').value }; save(); toast('Scale saved — try 📏 Measure'); }
            closeModal(); setMode('pan'); drawSide();
          });
        });
      }
    }
  });
  // right-click: select / deselect and the most useful actions for whatever is under the cursor
  svg.addEventListener('contextmenu', ev => {
    ev.preventDefault();
    const pt = toMap(ev), pinEl = ev.target.closest('.pin');
    if (mode === 'draw') {
      const t = getArt(), hit = t.hitAt(ev), cur = t.selected;
      const TOOLS = [['move', '✋', 'Select & move'], ['pen', '✏️', 'Pen'], ['marker', '🖍️', 'Marker'], ['line', '╱', 'Line'], ['text', '🔤', 'Text'], ['stamp', '✦', 'Symbols'], ['eraser', '🧽', 'Eraser']];
      return contextMenu(ev.clientX, ev.clientY, [
        { header: 'Drawing' },
        ...(hit ? [{ icon: '☑', label: 'Select this', action: () => { t.selectAt(ev); drawSide(); } }, { icon: '🗑', label: 'Delete this', danger: true, action: () => { t.selectAt(ev); t.deleteSelected(); drawSide(); } }] : []),
        ...(cur ? [{ icon: '☐', label: 'Deselect', action: () => { t.deselect(); drawSide(); } }] : []),
        ...(hit || cur ? ['-'] : []),
        ...TOOLS.filter(([k]) => k !== t.tool).map(([k, i, l]) => ({ icon: i, label: l, action: () => { t.setTool(k); drawSide(); } })),
        '-',
        { icon: '⤢', label: 'Fit map to view', action: fit },
        { icon: '✓', label: 'Stop drawing', action: () => setMode('pan') },
      ]);
    }
    if (pinEl) {
      const p = m.pins.find(x => x.id === pinEl.dataset.pin); if (!p) return;
      const ent = getEntry(p.entryId), sub = getMap(p.submapId), name = p.label || ent?.name || 'Pin';
      return contextMenu(ev.clientX, ev.clientY, [
        { header: name },
        selected === p.id ? { icon: '☐', label: 'Deselect', action: () => { selected = null; drawPins(); drawSide(); } }
          : { icon: '☑', label: 'Select', action: () => { setMode('pan'); selected = p.id; drawPins(); drawSide(); } },
        ...(ent ? [{ icon: '📖', label: `Open ${ent.name}`, action: () => go(`#/entry/${ent.id}`) }] : []),
        ...(sub ? [{ icon: '↘', label: `Enter ${sub.name}`, action: () => go(`#/map/${sub.id}`) }] : []),
        { icon: '✎', label: 'Rename…', action: async () => { const v = await promptDialog('Pin label', p.label || ent?.name || ''); if (v != null) { p.label = v; save(); drawPins(); drawSide(); } } },
        { icon: '🎯', label: 'Centre on it', action: () => centerOn(p.x, p.y) },
        { icon: '📏', label: 'Measure from here', action: () => { setMode('measure'); measure = [{ x: p.x, y: p.y }]; drawOverlay(); updateInfo(); } },
        '-',
        { icon: '🗑', label: 'Delete pin', danger: true, action: () => { m.pins = m.pins.filter(x => x !== p); if (selected === p.id) selected = null; save(); drawPins(); drawSide(); } },
      ]);
    }
    const inside = pt.x >= 0 && pt.y >= 0 && pt.x <= m.w && pt.y <= m.h;
    contextMenu(ev.clientX, ev.clientY, [
      ...(selected ? [{ icon: '☐', label: 'Deselect', action: () => { selected = null; drawPins(); drawSide(); } }] : []),
      ...(inside ? [{ icon: '📍', label: 'Add a pin here', action: () => {
        const p = { id: uid(), x: pt.x, y: pt.y, label: '', entryId: '', submapId: '', color: '' };
        m.pins.push(p); selected = p.id; save(); setMode('pan'); drawPins(); drawSide(); side.querySelector('#p-label')?.focus();
      } }, { icon: '📏', label: 'Measure from here', action: () => { setMode('measure'); measure = [pt]; drawOverlay(); updateInfo(); } }] : []),
      ...(mode !== 'pan' ? [{ icon: '✋', label: 'Back to Select', action: () => setMode('pan') }] : []),
      { icon: '🖌️', label: 'Draw on the map', action: () => setMode('draw') },
      { icon: '⤢', label: 'Fit map to view', action: fit },
      ...(m.gen?.edit ? [{ icon: '✏️', label: 'Edit in the map generator', action: () => go(`#/generate?edit=${m.id}`) }] : []),
    ]);
  });
  svg.addEventListener('pointerdown', () => closeContextMenu(), true);
  svg.addEventListener('dblclick', () => { if (mode === 'measure') { measure = []; drawOverlay(); updateInfo(); } });
  svg.addEventListener('wheel', ev => {
    ev.preventDefault();
    const r = svg.getBoundingClientRect();
    const mx = ev.clientX - r.left, my = ev.clientY - r.top;
    const f = Math.exp(-ev.deltaY * 0.0015);
    const nk = Math.min(20, Math.max(0.05, view.k * f));
    view.x = mx - (mx - view.x) * (nk / view.k);
    view.y = my - (my - view.y) * (nk / view.k);
    view.k = nk; apply(); if (viewLabel !== '🔍 Custom view') setLabel('🔍 Custom view');
  }, { passive: false });

  main.querySelectorAll('[data-mode]').forEach(b => b.onclick = () => setMode(mode === b.dataset.mode ? 'pan' : b.dataset.mode));
  main.querySelector('#fit').onclick = () => { fit(); setLabel(''); };
  const typing = () => /INPUT|TEXTAREA|SELECT/.test(document.activeElement.tagName);
  const onKeyUp = e => { if (e.code === 'Space') { spaceDown = false; stage.classList.remove('space-pan'); } };
  const onKey = e => {
    if (mode === 'trace' && e.code === 'Space' && !typing()) { e.preventDefault(); spaceDown = true; stage.classList.add('space-pan'); return; }
    if (mode === 'trace' && (e.ctrlKey || e.metaKey) && /^[zy]$/i.test(e.key) && !typing()) { e.preventDefault(); side.querySelector(e.key.toLowerCase() === 'z' && !e.shiftKey ? '#t-undo' : '#t-redo')?.click(); return; }
    if (mode === 'draw' && e.code === 'Space' && !typing()) { e.preventDefault(); spaceDown = true; stage.classList.add('space-pan'); return; }
    if (mode === 'draw' && (e.key === 'Delete' || e.key === 'Backspace') && !typing()) { if (artTool?.deleteSelected()) drawSide(); return; }
    if (e.key === 'Escape' && !document.querySelector('.modal')) setMode('pan');
    if ((e.key === 'Delete' || e.key === 'Backspace') && selected && !/INPUT|TEXTAREA|SELECT/.test(document.activeElement.tagName)) {
      m.pins = m.pins.filter(x => x.id !== selected); selected = null; save(); drawPins(); drawSide();
    }
  };
  document.addEventListener('keydown', onKey);
  document.addEventListener('keyup', onKeyUp);
  const ro = new ResizeObserver(() => { if (!view.inited) { view.inited = true; fit(); const p = m.pins.find(x => x.id === selected); if (p) centerOn(p.x, p.y); } });
  ro.observe(stage);

  // ---------- weather events' marks on the land, as of a date (today unless you choose another) ----------
  const fxBody = bodyOfMap(m), fxEvents = () => fxBody ? PH.forBody(fxBody).filter(p => p.cons?.on && p.cons.effects?.length) : [];
  async function drawFx() {
    const img = main.querySelector('#ly-fx'), btn = main.querySelector('#m-asof'); if (!img) return;
    const evs = fxEvents(); btn.classList.toggle('hidden', !evs.length); if (!evs.length) { img.removeAttribute('href'); return; }
    const today = PH.todayOn(fxBody), at = asOf[m.id] || today, N = yearInfo(fxBody).len(at.year);
    btn.textContent = asOf[m.id] ? `📅 ${PH.dateText(fxBody, at.year, at.day)}` : '📅 Today';
    btn.classList.toggle('on', !!asOf[m.id]);
    const world0 = await loadWorldMap(m).catch(() => null), geo = mapGeo(m, globeable(m) || world0?.whole);
    // the ground itself, reshaped by events (generated maps): drawn in place of the saved picture
    const tw = geo ? await worldOn(m, fxBody, at.year, at.day + 0.5).catch(e => { console.error(e); return null; }) : null, world = tw || world0;
    const orig = main.querySelector('#ly-orig');
    if (tw) { const key = tw.sig + ':' + m.gen.edit; if (orig.dataset.fx !== key) { const cv0 = document.createElement('canvas'); renderWorld(tw.data, cv0, tw.o.style, { layers: tw.o.layers }); const blob = await new Promise(r => cv0.toBlob(r)); if (orig.dataset.url) URL.revokeObjectURL(orig.dataset.url); const u = URL.createObjectURL(blob); orig.setAttribute('href', u); orig.dataset.url = u; orig.dataset.fx = key; } }
    else if (orig.dataset.fx) { orig.setAttribute('href', await A.url(m.image)); if (orig.dataset.url) URL.revokeObjectURL(orig.dataset.url); delete orig.dataset.fx; delete orig.dataset.url; }
    const hadNote = terrainNote; terrainNote = tw ? 'The ground itself has changed here: coasts, heights and land types are redrawn for this day.' : '';
    if (hadNote !== terrainNote) drawSideSafe();
    if (!geo) { img.removeAttribute('href'); fxNote = `Set where this map sits on ${fxBody.name} to see what weather events did to it.`; drawSideSafe(); return; }
    fxNote = geo.guessed ? 'Its longitudes are a guess from its shape; set its edges to place events exactly.' : '';
    const Wd = Math.min(1024, m.w), H = Math.max(1, Math.round(Wd * m.h / m.w));
    const px = paintFx(fxBody, evs, at.year, at.day + 0.5, geo, Wd, H, { world: world && (globeable(m) || world.whole) ? world : null, yearLen: N, pathPoint: PH.pathPoint, elapsed: PH.elapsed, skip: tw ? (e, c) => terrainShapes(e, c) && !['burn', 'blowdown', 'dead'].includes(e.kind) : null });
    if (!px) { img.removeAttribute('href'); return; }
    const cv = document.createElement('canvas'); cv.width = Wd; cv.height = H; cv.getContext('2d').putImageData(new ImageData(px, Wd, H), 0, 0);
    img.setAttribute('href', cv.toDataURL('image/png'));
  }
  let fxNote = '', terrainNote = '';
  const drawSideSafe = () => { if (mode !== 'draw' && mode !== 'trace') drawSide(); };
  main.querySelector('#m-asof').onclick = () => asOfDialog(fxBody, m, () => { drawFx(); drawSideSafe(); });
  drawFx();
  applyLayers(); loadTrace().then(() => { applyLayers(); if (mode !== 'draw' && mode !== 'trace') drawSide(); });
  setMode(keepDraw && keepDraw.id === id && Date.now() - keepDraw.t < 1500 ? 'draw' : 'pan');
  keepDraw = null;
  if (mode !== 'draw') drawSide();
  return () => {
    if (mode === 'draw') keepDraw = { id, t: Date.now() }; document.removeEventListener('keydown', onKey); document.removeEventListener('keyup', onKeyUp); ro.disconnect(); };
}

// deleting a map: what happens to its pins (and the places they stand for)
export function deleteMapDialog(m, after = () => go('#/maps')) {
  const w = W(), others = realMaps().filter(x => x.id !== m.id), only = pinEntries(m.id), np = (m.pins || []).length;
  const bodyOf = x => (w.cosmos?.bodies || []).find(b => (b.mapIds || []).includes(x.id));
  openModal(`<h2>🗑 Delete the map “${esc(m.name)}”?</h2>
    ${np ? `<p class="muted small">It has ${np} pin${np > 1 ? 's' : ''}${only.length ? `, standing for ${only.length} place${only.length > 1 ? 's' : ''} that aren’t pinned anywhere else` : ''}. What should happen to them?</p>
    <label class="dm-opt"><input type="radio" name="dmp" value="keep" checked> <span><b>Keep the places</b><br><span class="muted small">Their entries stay in the Encyclopaedia, the Web and the Cosmos, just without a pin.</span></span></label>
    ${others.length ? `<label class="dm-opt"><input type="radio" name="dmp" value="move"> <span><b>Move the pins to another map</b> <select id="dm-to" style="width:auto">${others.map(x => `<option value="${x.id}">${esc(x.name)}${bodyOf(x) ? ` (${esc(bodyOf(x).name)})` : ''}</option>`).join('')}</select><br><span class="muted small">They land in the same spot on the picture; you can drag them after. Places move into that map’s place.</span></span></label>` : ''}
    <label class="dm-opt"><input type="radio" name="dmp" value="delete"> <span><b>Delete what the pins stand for</b><br><span class="muted small">${only.length ? `Removes ${only.map(e => esc(e.name)).slice(0, 8).join(', ')}${only.length > 8 ? ` and ${only.length - 8} more` : ''} from the Encyclopaedia, the Web and everywhere they’re linked.` : 'No places are pinned only here, so nothing else is deleted.'}</span></span></label>` : '<p class="muted small">It has no pins.</p>'}
    <div class="modal-actions"><button data-a="no">Cancel</button><button class="danger" data-a="yes">Delete the map</button></div>`, md2 => {
    md2.querySelector('[data-a=no]').onclick = closeModal;
    md2.querySelector('#dm-to')?.addEventListener('change', () => { md2.querySelector('input[value=move]').checked = true; });
    md2.querySelector('[data-a=yes]').onclick = () => {
      const pins = md2.querySelector('input[name=dmp]:checked')?.value || 'keep', toMapId = md2.querySelector('#dm-to')?.value || '';
      const r = deleteMap(m.id, { pins, toMapId }); closeModal();
      toast(pins === 'move' ? `Map deleted; ${r.n} pins moved` : pins === 'delete' ? `Map deleted, with ${r.n} place${r.n === 1 ? '' : 's'}` : 'Map deleted; its places are kept');
      after();
    };
  });
}

// choose the day a map shows (weather events' marks on it as of then)
function asOfDialog(b, m, done) {
  const cal = calendarFor(b), cur = asOf[m.id] || PH.todayOn(b);
  const dt = cal ? fromDayIndex(daysBeforeYear(cal, cur.year) + Math.floor(cur.day), cal) : null;
  openModal(`<h2>📅 Show ${esc(m.name)} as of…</h2><p class="muted small" style="margin-top:0">The map shows what weather events have done to the land by that day. Today is always the default.</p>
    <div class="row" style="gap:8px">${cal ? `<div><label>Day</label><input type="number" id="ao-d" min="1" value="${dt.day}"></div><div style="flex:2"><label>Month</label><select id="ao-m">${cal.months.map((mo, i) => `<option value="${i}" ${i === +dt.month ? 'selected' : ''}>${esc(mo.name)}</option>`).join('')}</select></div>` : `<div><label>Day of the year</label><input type="number" id="ao-d" min="1" value="${Math.floor(cur.day) + 1}"></div>`}<div><label>Year</label><input type="number" id="ao-y" value="${cur.year}"></div></div>
    <div class="modal-actions"><button data-a="today">Back to today</button><button data-a="no">Cancel</button><button class="primary" data-a="ok">Show it</button></div>`, md2 => {
    md2.querySelector('[data-a=no]').onclick = closeModal;
    md2.querySelector('[data-a=today]').onclick = () => { delete asOf[m.id]; closeModal(); done(); };
    md2.querySelector('[data-a=ok]').onclick = () => {
      const y = +md2.querySelector('#ao-y').value || 1;
      const day = cal ? dayIndex({ year: y, month: +md2.querySelector('#ao-m').value, day: Math.max(1, +md2.querySelector('#ao-d').value || 1) }, cal) - daysBeforeYear(cal, y) : Math.max(0, (+md2.querySelector('#ao-d').value || 1) - 1);
      asOf[m.id] = { year: y, day }; closeModal(); done();
    };
  });
}
// where a map of part of a world sits on it
function geoDialog(m, b, done) {
  const g = mapGeo(m, false) || { latN: 60, latS: 20, lonW: -30, lonE: 30 };
  openModal(`<h2>📐 Where ${esc(m.name)} sits on ${esc(b.name)}</h2><p class="muted small" style="margin-top:0">The latitudes and longitudes of its edges (north and east positive). Weather events are placed on the map from these.</p>
    <div class="row" style="gap:6px"><div><label>Top edge °</label><input type="number" id="g-n" value="${+g.latN.toFixed(2)}"></div><div><label>Bottom edge °</label><input type="number" id="g-s" value="${+g.latS.toFixed(2)}"></div><div><label>Left edge °</label><input type="number" id="g-w" value="${+g.lonW.toFixed(2)}"></div><div><label>Right edge °</label><input type="number" id="g-e" value="${+g.lonE.toFixed(2)}"></div></div>
    <div class="modal-actions"><button data-a="no">Cancel</button><button class="primary" data-a="ok">Save</button></div>`, md2 => {
    md2.querySelector('[data-a=no]').onclick = closeModal;
    md2.querySelector('[data-a=ok]').onclick = () => { const q = x => +md2.querySelector(x).value; m.geo = { latN: q('#g-n'), latS: q('#g-s'), lonW: q('#g-w'), lonE: q('#g-e') }; m.climate = { ...(m.climate || {}), latN: m.geo.latN, latS: m.geo.latS }; save(); closeModal(); done(); };
  });
}
