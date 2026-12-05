import { W, uid, save, getMap, getEntry, newEntry, TYPES } from '../store.js';
import { ensureGovernment } from '../realms.js';
import { isCelestial, ensureCosmosRoots, linkBodyMaps, kindOf as placeKind } from '../places.js';
import { parentOf } from '../hierarchy.js';
import { esc, query, go, toast, openModal, closeModal, promptDialog, pickFile, contextMenu, closeContextMenu, cascadeMenu, sliderHTML, pct } from '../util.js';
import { openGlobe, worldTexture } from './globe.js';
import { randomSeed, ensureFonts, drawFrame, drawCompass, drawScaleBar, drawCartouche, chaikin } from '../gen/core.js';
import { generateWorld, renderWorld, WORLD_DEFAULTS, WORLD_SIZES, worldUnits, worldFrameStyle, makeEditState, completeEdit, SHAPES, shapePreview, heightsFromImage, LAYERS, cloneEdit, applyBrush, drawEditPreview,
  editToBlob, editFromBlob, BIOME_LABELS, REALM_COLORS, gridFor } from '../gen/world.js';
import { traceFromBlob, traceToTerrain, drawTrace } from '../tools/trace.js';
import { generateCity, renderCity, CITY_DEFAULTS, CITY_EXTENTS, cityFrameStyle, citySubtitle, ROOF_SWATCHES, ROAD_SWATCHES, cloneCity, cityBrush, addCityWall, nearestWall, removeCityWall, snapToRoad, addCityRiver, addCityPond, nearestWater, removeCityWater, streetAngle, reshapeCityLine, addCityRoad, nearestRoad, removeCityRoad, cityToBlob, cityFromBlob } from '../gen/city.js';
import { ICONS, iconGroups, iconThumb, drawIcon, registerCustomIcons } from '../gen/icons.js';
import { BUILDINGS, SETS, PIECE, layoutOf, transformer, placePiece, groupAt, pickUpPiece } from '../gen/cityPresets.js';
import { curveFromPts, samplePath, segMid, hitCurve, pullSegment, addElbow, removeElbow, straighten, cloneLine } from '../gen/bend.js';
import { placeName, realmBase, realmName, withNameStyle } from '../gen/names.js';
import { styleOptionsHTML, valueToStyle } from '../names/engine.js';
import { rng } from '../gen/core.js';
import * as A from '../assets.js';

const STYLE_SWATCH = {
  parchment: 'linear-gradient(135deg,#eadcbf 0 55%,#b9bfb0 55% 100%)',
  atlas: 'linear-gradient(135deg,#a8c47a 0 55%,#3f6f99 55% 100%)',
  night: 'linear-gradient(135deg,#3a3446 0 55%,#d4a24c 55% 58%,#101b2a 58% 100%)',
  quill: 'linear-gradient(135deg,#e2d0aa 0 52%,#3e2b18 52% 56%,#d6c39c 56% 100%)',
  storybook: 'linear-gradient(135deg,#b4d874 0 40%,#68b65c 40% 55%,#78d2de 55% 100%)',
  painted: 'linear-gradient(135deg,#b2aa54 0 40%,#3c5c32 40% 55%,#7ec0c8 55% 60%,#18384f 60% 100%)',
  relief: 'linear-gradient(135deg,#769e5c 0 32%,#ba9668 32% 50%,#f0f0f4 50% 57%,#1a4a86 57% 100%)',
  cells: 'linear-gradient(135deg,#d88a62 0 30%,#8fb764 30% 55%,#a2c9e2 55% 100%)',
  pastel: 'linear-gradient(135deg,#f0c6b6 0 30%,#c8e4c0 30% 50%,#e8d0ec 50% 62%,#7f9cc8 62% 100%)',
};
const STYLE_LABEL = { parchment: 'Parchment', atlas: 'Atlas', night: 'Night', quill: 'Ink & Quill', storybook: 'Storybook', painted: 'Painted', relief: 'Realistic', cells: 'Political', pastel: 'Pastel' };
const STYLE_HINT = {
  quill: 'Pen-and-ink on sepia — the classic epic-fantasy look', storybook: 'Bright, friendly colours', painted: 'Painted terrain with cloud edges',
  relief: 'Realistic shaded elevation', cells: 'Coloured realm cells, like Azgaar', pastel: 'Soft realm colours, layered seas and dashed borders — Azgaar’s political look',
};
const MODE_STYLES = { world: Object.keys(STYLE_SWATCH), city: ['parchment', 'atlas', 'night', 'storybook', 'quill'] };

const TOOLS = [
  ['Terrain', [['raise', '⬆️', 'Raise'], ['lower', '⬇️', 'Lower'], ['mountain', '🏔️', 'Mountains'], ['smooth', '〰️', 'Smooth'], ['flatten', '▁', 'Flatten'], ['land', '🏝️', 'Add land'], ['sea', '🌊', 'Add sea']]],
  ['Paint', [['biome', '🌲', 'Biome'], ['realm', '🚩', 'Realm']]],
  ['Water & routes', [['river', '〰️', 'Draw river'], ['dry', '🏜️', 'Dry up rivers'], ['road', '🛣️', 'Draw road'], ['bend', '〽️', 'Edit & bend'], ['erase', '✂️', 'Erase drawn']]],
  ['Places & labels', [['town', '🏘️', 'Towns'], ['label', '🏷️', 'Labels'], ['icon', '🐉', 'Map icons']]],
];
// brush sizes run from a hair (0.1) to huge (40) on a curved slider, so small sizes get plenty of room
const sizeToSlider = v => Math.round(Math.log(v / 0.1) / Math.log(400) * 100);
const sliderToSize = s => +(0.1 * Math.pow(400, s / 100)).toFixed(s < 30 ? 2 : 1);
const fmtSize = v => v < 1 ? v.toFixed(2).replace(/0$/, '') : v < 10 ? v.toFixed(1) : Math.round(v);
const BRUSH_TOOLS = ['raise', 'lower', 'mountain', 'smooth', 'flatten', 'land', 'sea', 'biome', 'realm', 'dry'];
const TOOL_HELP = {
  raise: 'Drag to raise the ground. Lift the sea floor to make new land.', lower: 'Drag to lower the ground — carve valleys, bays and lakes.',
  mountain: 'Drag to build mountain ranges.', smooth: 'Drag to soften rough terrain and coastlines.', flatten: 'Drag to wear mountains down into plains.',
  land: 'Drag across the sea to add land.', sea: 'Drag across land to flood it.',
  biome: 'Paint forests, deserts, swamps… “Automatic” lets the climate decide again.', realm: 'Paint land into a realm. “Automatic” lets borders grow naturally again.',
  town: 'Click land to add a town. Drag a town to move it. Click a town to rename it, make it a capital or delete it.',
  river: 'Freehand: drag from the source to the sea. Point to point: click along its course, then double-click or press Enter. Rivers start thin and widen as they go; reshape them later with Bend & elbows.', dry: 'Drag over generated rivers to dry them up.',
  road: 'Freehand: drag to draw a road or trade route. Point to point: click along it, then double-click or press Enter.', erase: 'Click a river or road you drew to remove it.',
  bend: 'Click any road or river (generated ones too) to pick it up and change its width. Drag the line to bend it; drag a dot to move an end or elbow. Double-click the line to add an elbow, double-click an elbow to remove it. Right-click to let go.',
  icon: 'Pick an icon below, then click the map to drop it. Drag an icon to move it; click one to resize, flip or remove it (Delete key works too).',
  label: 'Click empty space to add your own label. Click an existing label (realm, mountain, forest, sea or yours) to rename it — leave it blank to hide it.',
};

const CITY_TOOLS = [
  ['Buildings', [['stamp', '🏛️', 'Buildings & sets'], ['bld-add', '🏠', 'Add houses'], ['bld-del', '🧹', 'Remove'], ['bld-paint', '🎨', 'Paint roofs']]],
  ['Nature', [['tree-add', '🌳', 'Add trees'], ['tree-del', '🪓', 'Clear trees']]],
  ['Walls & roads', [['wall', '🧱', 'Draw wall'], ['wall-del', '⛏️', 'Remove wall'], ['road', '🛣️', 'Draw road'], ['road-paint', '🖌️', 'Colour road'], ['road-del', '✂️', 'Remove road']]],
  ['Water', [['river', '〰️', 'Draw river'], ['lake', '💧', 'Draw lake'], ['water-del', '🏜️', 'Remove water']]],
  ['Shape', [['bend', '〽️', 'Edit & bend']]],
  ['Icons', [['icon', '🐉', 'Map icons']]],
];
const POLY_TOOLS = ['wall', 'road', 'river', 'lake'];
const POLY_NAME = { wall: 'wall', road: 'road', river: 'river', lake: 'lake' };
const CITY_HELP = {
  stamp: 'Pick a building or a whole set, then click the map to drop it. Scroll the mouse wheel or press A / D to rotate (Ctrl + scroll still zooms). Drag something you placed to move it.',
  'bld-add': 'Drag to fill an area with houses. They line up with the nearest street.', 'bld-del': 'Drag over buildings to knock them down.',
  'bld-paint': 'Drag over buildings to repaint their roofs.', 'tree-add': 'Drag to plant trees.', 'tree-del': 'Drag to clear trees.',
  wall: 'Click to place wall corners; double-click or press Enter to finish (right-click cancels). A closed wall loops back to the start; an open wall stays a line. Gates open where roads cross.',
  'wall-del': 'Click a wall to knock it down.',
  road: 'Freehand: drag to draw. Point to point: click along the road, then double-click or press Enter (right-click cancels). Connected roads latch onto roads already on the map.',
  river: 'Freehand: drag along the river’s course. Point to point: click along it, then double-click or press Enter. Bridges appear where roads cross; reshape it later with Bend & elbows.',
  lake: 'Click around the shore of a lake or pond; click the first point again, double-click or press Enter to fill it.',
  'water-del': 'Click a river or lake to drain it (this works on the generated river too).',
  bend: 'Click any road or river (generated ones too) to pick it up and change its width. Drag the line to bend it; drag a dot to move an end or elbow. Double-click the line to add an elbow, double-click an elbow to remove it. Right-click to let go. Works on every road and river, including the generated ones.',
  icon: 'Pick an icon below, then click the map to drop it. Drag an icon to move it; click one to resize, flip or remove it (Delete key works too).',
  'road-paint': 'Click a road to give it the colour below.', 'road-del': 'Click a road to remove it.',
};

// remembered between visits in this session
// new place names while hand-editing a world map follow the map's chosen name style
const styled = fn => withNameStyle(valueToStyle(memo.world?.nameStyle || 'any'), fn);
const memo = { mode: 'world', world: { ...WORLD_DEFAULTS, seed: randomSeed() }, city: { ...CITY_DEFAULTS, seed: randomSeed() },
  tool: { tool: 'raise', size: 8, strength: 0.5, biome: 2, realm: -2, riverW: 2.2, labelSize: 1, icon: 'castle', iconSize: 1 },
  ctool: { tool: 'bld-add', stampTab: 'buildings', stamp: 'church', stampRot: 0, stampScale: 1, stampLabel: true, stampSnap: true, size: 70, roof: '', road: '#b8946a', wallClosed: true, roadSnap: true, uniform: true, riverW: 1, icon: 'castle', iconSize: 1 } };
memo.lineMode = 'free'; // rivers & roads: 'free' (drag) or 'points' (click elbow to elbow), shared by both editors
const BW = 1000; // layout width of the zoomable map

export function render(main) {
  registerCustomIcons(W().assets);
  const q = query();
  if (q.mode === 'city' || q.mode === 'world') memo.mode = q.mode;
  if (q.name && memo.mode === 'city') memo.city.name = q.name;
  // opened from a planet in the Cosmos: a world map of that planet, with as many continents as it should have
  if (q.planet && getEntry(q.planet)) { memo.mode = 'world'; memo.planet = q.planet; memo.world.name = getEntry(q.planet).name; const n = +q.continents || 0; if (n > 1) { memo.world.shape = 'multi'; memo.world.continents = n; memo.world.realms = Math.max(memo.world.realms, n * 2); } else if (n === 1) memo.world.shape = 'continent'; memo.world.size = 'world'; memo.world.mapW = 16000; memo.world.mapH = 8000; }
  if (!memo.world.name) memo.world.name = W().name;
  if (!memo.city.name) memo.city.name = placeName(rng(memo.city.seed));
  let link = q.parent ? { parent: q.parent, pin: q.pin || '' } : null;
  if (!q.continent) { delete memo.contName; delete memo.knownRealms; delete memo.contPin; }
  if (!q.trace && !q.edit) delete memo.traceFrom;
  if (!q.planet && !q.continent) delete memo.planet;

  let data = null, lastKey = '', timer = null, busy = false, pending = false;
  // world editor state
  let ed = null, wEdit = false, selTown = -1, edVersion = 0;
  // city editor state
  let ced = null, cEdit = false, cVersion = 0, poly = null, selIcon = null, bendSel = null, wpoly = null;
  let undoStack = [], redoStack = [];
  let editMapId = q.edit || '';
  let pendingShots = [];
  const editing = () => memo.mode === 'world' ? wEdit : cEdit;

  const canvas = document.createElement('canvas');
  const ov = document.createElement('canvas'); ov.className = 'gen-overlay';
  const cov = document.createElement('canvas'); cov.className = 'gen-overlay city-ov';
  const cur = document.createElement('div'); cur.className = 'brush-cur';
  const mark = document.createElement('div'); mark.className = 'town-mark';
  const zw = document.createElement('div'); zw.className = 'gen-zoom';
  const det = document.createElement('canvas'); det.className = 'gen-detail';
  // reference layers when the map is being made from a traced picture: the original and its trace, faded over the map
  const refImg = document.createElement('img'); refImg.className = 'gen-ref'; refImg.alt = '';
  const refTrace = document.createElement('canvas'); refTrace.className = 'gen-ref';
  zw.append(canvas, det, refImg, refTrace, ov, cov, mark);

  function styleButtons(o) {
    return MODE_STYLES[memo.mode].map(s => `<button class="swatch ${o.style === s ? 'on' : ''}" data-style="${s}" title="${esc(STYLE_HINT[s] || STYLE_LABEL[s])}"><span style="background:${STYLE_SWATCH[s]}"></span>${STYLE_LABEL[s]}</button>`).join('');
  }

  function layersHTML(o) {
    const L = o.layers || {};
    return `<details class="layers-box"><summary>🗂️ Layers</summary><div class="checks">${LAYERS.map(([k, l]) =>
      `<label class="check"><input type="checkbox" data-layer="${k}" ${L[k] !== false ? 'checked' : ''}> ${l}</label>`).join('')}</div></details>`;
  }
  // map size: presets in km × km, or your own
  function sizeHTML(o, list, key, unit, step) {
    const cur = o[key] || (o.mapW ? 'custom' : list[1][0]);
    const fmt = v => (+v).toLocaleString(undefined, { maximumFractionDigits: 2 });
    return `<label>Map size <span class="muted">— the area you have to work with</span></label>
      <select data-k="${key}">${list.map(([v, l, w, h]) => `<option value="${v}" ${cur === v ? 'selected' : ''}>${l}${w ? ` · ${fmt(w)} × ${fmt(h)} ${unit}` : ''}</option>`).join('')}${!o.mapW ? '<option value="legacy" selected>Original size</option>' : ''}</select>
      ${cur === 'custom' ? `<div class="row"><div><label>Width (${unit})</label><input type="number" data-k="mapW" data-num min="${step}" step="${step}" value="${o.mapW || ''}"></div>
        <div><label>Height (${unit})</label><input type="number" data-k="mapH" data-num min="${step}" step="${step}" value="${o.mapH || ''}"></div></div>` : ''}`;
  }

  function controlsHTML() {
    const mode = memo.mode, o = memo[mode];
    if (mode === 'world' && wEdit) return editHTML();
    if (mode === 'city' && cEdit) return cityEditHTML();
    const common = `
      <label>Map title</label><input data-k="name" value="${esc(o.name)}" placeholder="${mode === 'world' ? 'e.g. The Shattered Coast' : 'e.g. Saltmere'}">
      <label>Seed <span class="muted">— same seed, same map</span></label>
      <div class="row"><input data-k="seed" value="${esc(o.seed)}"><button class="shrink" id="reroll" title="Random seed">🎲</button></div>
      ${mode === 'world' ? `<label>Place names <span class="muted">— towns and realms in this style</span></label><select data-k="nameStyle">${styleOptionsHTML(o.nameStyle || 'any')}</select>` : ''}`;
    const world = `
      <label>Landmass template</label>
      <button class="template-btn" id="tpl"><canvas id="tpl-prev" width="120" height="76"></canvas><span><b>${esc(o.shape === 'import' ? 'Imported heightmap' : (SHAPES.find(x => x[0] === o.shape)?.[1] || 'Continent'))}</b><small>Change template…</small></span></button>
      ${sizeHTML(o, WORLD_SIZES, 'size', 'km', 1)}
      ${viewHTML()}
      <label>Land vs sea <span class="val">${Math.round(o.land * 100)}% land</span></label><input type="range" data-k="land" data-num min="0.2" max="0.7" step="0.01" value="${o.land}">
      <label>Rivers <span class="val">${o.rivers < 0.3 ? 'Few' : o.rivers < 0.7 ? 'Some' : 'Many'}</span></label><input type="range" data-k="rivers" data-num min="0" max="1" step="0.05" value="${o.rivers}">
      <div class="row">
        ${o.shape === 'multi' ? `<div><label>Continents</label><input type="number" data-k="continents" data-num min="1" max="8" value="${o.continents || 3}"></div>` : ''}
        <div><label>Realms</label><input type="number" data-k="realms" data-num min="1" max="12" value="${o.realms}"></div>
        <div><label>Towns</label><input type="number" data-k="towns" data-num min="0" max="40" value="${o.towns}"></div>
      </div>
      ${o.shape === 'multi' ? `<label>Continent shapes</label>
      <div class="row" style="gap:6px;align-items:stretch"><div class="seg small" style="flex:1">${[['classic', '⚪ Rounded', 'Simple round landmasses of similar size'], ['varied', '🗺️ Varied', 'Mixed sizes, stretched shapes, peninsulas and bays'], ['wild', '🌋 Wild', 'Ragged coasts, long arms, very different sizes']].map(([v, l, tip]) =>
        `<button data-cstyle="${v}" class="${(o.contStyle || 'varied') === v ? 'on' : ''}" title="${tip}">${l}</button>`).join('')}</div>
        <button class="shrink" id="c-layout" title="Shuffle where the continents sit and how they're shaped — the seed, names and other settings stay">🎲 Shuffle</button></div>` : ''}
      <label>Climate</label><select data-k="climate">${['cold', 'temperate', 'warm'].map(c => `<option ${o.climate === c ? 'selected' : ''}>${c}</option>`).join('')}</select>
`;
    const city = `
      <label>Size</label>
      <div class="seg small">${['village', 'town', 'city', 'capital'].map(s => `<button data-size="${s}" class="${o.size === s ? 'on' : ''}">${s[0].toUpperCase() + s.slice(1)}</button>`).join('')}</div>
      ${sizeHTML(o, CITY_EXTENTS, 'extent', 'km', 0.1)}
      <label>Features</label>
      <div class="checks">${[['walls', 'City walls'], ['river', 'River'], ['coast', 'Harbour & sea'], ['castle', 'Castle'], ['temple', 'Temple']].map(([k, l]) =>
        `<label class="check"><input type="checkbox" data-k="${k}" ${o[k] ? 'checked' : ''}> ${l}</label>`).join('')}</div>`;
    const hasEdits = mode === 'world' ? ed : ced;
    return `
      ${editMapId ? '' : `<div class="seg" id="mode"><button data-mode="world" class="${mode === 'world' ? 'on' : ''}">🌍 World</button><button data-mode="city" class="${mode === 'city' ? 'on' : ''}">🏰 City</button></div>`}
      ${tabsHTML()}
      ${atlasHTML()}
      ${refHTML()}
      ${hasEdits ? `<p class="small edit-note">✏️ This map has hand edits. Changing an option below regenerates it and replaces them — you’ll be asked first, and the map title is always safe to change.</p>` : ''}
      ${common}
      ${mode === 'world' ? world : city}
      <label>Style</label><div class="swatches">${styleButtons(o)}</div>
      ${mode === 'world' ? layersHTML(o) : ''}
      <div class="gen-actions">
        <button id="newmap">✨ Surprise me</button>
        <button id="shot" title="Save what’s inside the frame as a picture attached to this map">📸 Snapshot</button>
        <button class="primary wide" id="save">💾 ${editMapId ? 'Save' : 'Save to my maps'}</button>
      </div>
      ${shotNote()}
      ${link ? `<p class="small muted" style="margin:10px 0 0">Will open from the pin on <b>${esc(getMap(link.parent)?.name || 'your map')}</b>.</p>` : ''}`;
  }

  // one generator, two tabs: the options that build the map, and the hand tools that touch it up
  const tabsHTML = () => `<div class="seg gen-tabs"><button data-gtab="setup" class="${editing() ? '' : 'on'}" title="Template, size, continents, realms, towns, climate">⚙️ Generate</button><button data-gtab="edit" class="${editing() ? 'on' : ''}" title="${memo.mode === 'world' ? 'Brushes, biomes, realms, towns, labels' : 'Buildings, roofs, walls, roads, trees'}">✏️ Edit by hand</button></div>`;
  // ---- atlas: hop between a world map and the detailed maps of its continents, in either editor ----
  const kindField = e => (e.fields.find(f => /^kind$/i.test(f.k)) || {}).v || '';
  const continentsOf = wm => W().entries.filter(e => e.type === 'location' && e.mapId === wm.id && /continent|island/i.test(kindField(e)));
  function atlasHTML() {
    if (memo.mode !== 'world' || memo.traceFrom) return '';
    const cur = editMapId && getMap(editMapId);
    let wm = null, hereEnt = '';
    if (cur && cur.parentId && getMap(cur.parentId)?.gen?.kind === 'world') wm = getMap(cur.parentId);
    else if (!cur && q.continent && q.from) { wm = getMap(q.from); hereEnt = q.continent; }
    else if (cur?.gen?.kind === 'world') wm = cur;
    if (!wm) return `<details class="atlas" open><summary>🗺️ Atlas</summary><p class="small muted" style="margin:6px 0 0">Save this map and each of its continents can get its own detailed map — you’ll be able to jump between them from here.</p></details>`;
    const btn = (hash, label, cls = '') => `<button class="small ${cls}" data-atlas="${esc(hash)}">${label}</button>`;
    const worldHere = cur && cur.id === wm.id;
    const rows = continentsOf(wm).map(c => {
      const pin = wm.pins.find(p => p.entryId === c.id && p.submapId && getMap(p.submapId)), sub = pin && getMap(pin.submapId);
      const here = (sub && cur && sub.id === cur.id) || hereEnt === c.id;
      const icon = /island/i.test(kindField(c)) ? '🏝️' : '🗾';
      return `<div class="atlas-row ${here ? 'here' : ''}"><span title="${esc(c.name)}">${icon} ${esc(c.name)}</span>${here ? '<span class="small muted">you’re here</span>'
        : sub ? `${btn(`#/generate?edit=${sub.id}`, '✏️ Edit')}${btn(`#/map/${sub.id}`, 'Open')}`
        : btn(`#/generate?continent=${c.id}&from=${wm.id}`, '🔍 Make detailed map')}</div>`;
    }).join('');
    return `<details class="atlas" ${memo.atlasShut ? '' : 'open'}><summary>🗺️ Atlas — ${esc(wm.name)}</summary>
      <div class="atlas-row ${worldHere ? 'here' : ''}"><span>🌍 World map</span>${worldHere ? '<span class="small muted">you’re here</span>' : `${btn(`#/generate?edit=${wm.id}`, '✏️ Edit')}${btn(`#/map/${wm.id}`, 'Open')}`}</div>
      ${rows || '<p class="small muted" style="margin:6px 0 0">No continents saved from this map yet — save it once more and they’ll appear.</p>'}</details>`;
  }

  const shotNote = () => pendingShots.length ? `<p class="small edit-note">📸 ${pendingShots.length} snapshot${pendingShots.length > 1 ? 's' : ''} will be attached when you save this map.</p>` : '';
  const undoRow = () => `
      <div class="row" style="margin-top:12px">
        <button id="undo" ${undoStack.length ? '' : 'disabled'} title="Undo (Ctrl+Z)">↶ Undo</button>
        <button id="redo" ${redoStack.length ? '' : 'disabled'} title="Redo (Ctrl+Y)">↷ Redo</button>
        <button id="reset" class="shrink" title="Throw away all hand edits">⟲</button>
      </div>
      <div class="gen-actions"><button id="shot" title="Save what’s inside the frame as a picture attached to this map">📸 Snapshot</button><button class="primary" id="save">💾 ${editMapId ? 'Save changes' : 'Save to my maps'}</button></div>
      ${shotNote()}`;

  function editHTML() {
    const t = memo.tool, o = memo.world;
    const tools = TOOLS.map(([g, list]) => `<div class="tg-label">${g}</div><div class="tools">${list.map(([id, ic, lb]) =>
      `<button class="tool ${t.tool === id ? 'on' : ''}" data-tool="${id}" title="${esc(TOOL_HELP[id])}"><span>${ic}</span>${lb}</button>`).join('')}</div>`).join('');
    const brush = BRUSH_TOOLS.includes(t.tool) ? `
      <label>Brush size <span class="val">${fmtSize(t.size)}</span></label><input type="range" data-t="size" data-log min="0" max="100" step="1" value="${sizeToSlider(t.size)}">
      ${['biome', 'realm', 'dry'].includes(t.tool) ? '' : `<label>Strength <span class="val">${Math.round(t.strength * 100)}%</span></label><input type="range" data-t="strength" min="0.05" max="1" step="0.05" value="${t.strength}">`}` : '';
    const riverOpt = (t.tool === 'river' || t.tool === 'road' ? lineModeHTML() : '') + (t.tool === 'river' ? `<label>River width at the mouth <span class="val">${(+t.riverW).toFixed(1)}</span></label><input type="range" data-t="riverW" min="0.4" max="9" step="0.1" value="${t.riverW}"><div class="range-ends"><span>Stream</span><span>Great river</span></div>` : '')
      + (wpoly ? `<div class="row" style="margin-top:8px"><button class="small primary" id="w-finish">Finish ${wpoly.tool}</button><button class="small" id="w-cancel">Cancel</button></div>` : '');
    const labelOpt = t.tool === 'label' ? `<label>New label size</label><select data-t="labelSize">${[[0.7, 'Small'], [1, 'Medium'], [1.5, 'Large'], [2.2, 'Huge']].map(([v, l]) => `<option value="${v}" ${+t.labelSize === v ? 'selected' : ''}>${l}</option>`).join('')}</select>` : '';
    const drawn = (ed.rivers?.length || ed.roads?.length) ? `<p class="small muted" style="margin:8px 0 0">Drawn: ${ed.rivers.length} river${ed.rivers.length === 1 ? '' : 's'}, ${ed.roads.length} road${ed.roads.length === 1 ? '' : 's'}</p>` : '';
    const regen = `<div class="tg-label">Regenerate</div><div class="regen-row">
      <button class="small" id="rg-names" title="New names for towns, realms, seas, mountains and forests">🎲 Names</button>
      <button class="small" id="rg-borders" title="Throw away painted borders and let realms grow naturally">🧭 Borders</button>
      <button class="small" id="rg-towns" title="Place a fresh set of towns and capitals">🏘️ Towns</button>
      <button class="small" id="rg-roads" title="Show or hide the automatic roads (your drawn roads stay)">🛣️ ${ed.noRoads ? 'Show' : 'Hide'} auto roads</button></div>`;
    const biome = t.tool === 'biome' ? `<label>Paint with</label><select data-t="biome">${BIOME_LABELS.map(([v, l]) => `<option value="${v}" ${+t.biome === v ? 'selected' : ''}>${l}</option>`).join('')}<option value="255" ${+t.biome === 255 ? 'selected' : ''}>✨ Automatic (let climate decide)</option></select>` : '';
    const realm = t.tool === 'realm' ? `<label>Paint with</label><select data-t="realm">${ed.realms.map(rl => `<option value="${rl.id}" ${+t.realm === rl.id ? 'selected' : ''}>${esc(rl.name)}</option>`).join('')}<option value="-1" ${+t.realm === -1 ? 'selected' : ''}>Unclaimed land</option><option value="-2" ${+t.realm === -2 ? 'selected' : ''}>✨ Automatic (natural borders)</option></select>` : '';
    const bendOpt = t.tool === 'bend' ? (bendSel ? `<div class="sel-town"><b>${esc(bendSel.label)}</b> <span class="muted small">· ${bendSel.line.ctl.length - 2} elbow${bendSel.line.ctl.length === 3 ? '' : 's'}</span>
        ${widthHTML()}
        <div class="row" style="margin-top:8px;gap:6px;flex-wrap:wrap"><button class="small" id="bd-straight">Straighten bends</button><button class="small" id="bd-done">Let go</button></div></div>` : `<p class="small muted" style="margin:8px 0 0">Click any road or river to start.</p>`) : '';
    const tw = selTown >= 0 ? ed.towns[selTown] : null;
    const town = t.tool === 'town' ? (tw ? `<div class="sel-town">
        <label>Town name</label><input id="tw-name" value="${esc(tw.name)}">
        <label class="check"><input type="checkbox" id="tw-cap" ${tw.capital ? 'checked' : ''}> Capital of its own realm</label>
        <div class="row" style="margin-top:8px"><button id="tw-done" class="small">Done</button><button id="tw-del" class="danger small">Delete town</button></div>
        ${cityViewHTML(tw)}</div>`
      : `<p class="small muted" style="margin:8px 0 0">${ed.towns.length} towns · ${ed.realms.length} realms</p>`) : '';
    const realms = `<details class="realm-list" ${t.tool === 'realm' ? 'open' : ''}><summary>Realms (${ed.realms.length})</summary>${ed.realms.map(rl =>
      `<div class="row realm-row"><input type="color" data-rc="${rl.id}" value="${rl.color}"><input data-rn="${rl.id}" value="${esc(rl.name)}"></div>`).join('') || '<p class="small muted">Make a town a capital to found a realm.</p>'}</details>`;
    return `
      ${tabsHTML()}
      ${atlasHTML()}
      ${refHTML()}
      ${viewHTML()}
      <div class="edit-head"><b>✏️ Editing ${esc(o.name || 'map')}</b></div>
      ${tools}
      <p class="small muted tool-help">${esc(TOOL_HELP[t.tool])}</p>
      ${brush}${biome}${realm}${riverOpt}${labelOpt}${t.tool === 'icon' ? iconPanelHTML(t, o.style) : ''}${bendOpt}${town}${drawn}
      ${regen}
      ${realms}
      <label>Style</label><div class="swatches">${styleButtons(o)}</div>
      ${layersHTML(o)}
      ${undoRow()}`;
  }

  // the saved map's pin for a town (matched by name), so a town can open or get its own city map
  function townPin(tw) {
    const m = editMapId && getMap(editMapId);
    if (!m) return null;
    const nm = tw.name.toLowerCase();
    return m.pins.find(p => (p.label || getEntry(p.entryId)?.name || '').toLowerCase() === nm) || null;
  }
  function cityViewHTML(tw) {
    if (!editMapId) return `<div class="city-view"><b>🏰 City view</b><p class="small muted" style="margin:4px 0 0">Save this map first, then each town can have its own city map.</p></div>`;
    const pin = townPin(tw), sub = pin && getMap(pin.submapId);
    if (sub) return `<div class="city-view"><b>🏰 City view</b><img ${A.src(sub.image)} alt="">
      <div class="row" style="gap:6px;flex-wrap:wrap"><button class="small primary" data-cv="open" data-map="${sub.id}">Open ↘</button>${sub.gen?.edit ? `<button class="small" data-cv="edit" data-map="${sub.id}">✏️ Edit city</button>` : ''}</div></div>`;
    return `<div class="city-view"><b>🏰 City view</b><p class="small muted" style="margin:4px 0 6px">${pin ? 'No city map yet.' : 'Save the map once more to give this new town a pin.'}</p>
      ${pin ? `<button class="small primary" data-cv="gen" data-pin="${pin.id}">🏰 Generate a city map</button>` : ''}</div>`;
  }
  async function leaveTo(hash) {
    if (dirty && !confirm('You have unsaved changes to this map. Leave without saving? (Cancel to stay and save first.)')) return;
    go(hash);
  }

  const seg = (key, opts, val) => `<div class="seg small">${opts.map(([v, l, tip]) => `<button class="${val === v ? 'on' : ''}" data-seg="${key}" data-v="${v}" title="${esc(tip || '')}">${l}</button>`).join('')}</div>`;
  const lineModeHTML = () => `<label>How to draw</label><div class="seg small"><button class="${memo.lineMode === 'free' ? 'on' : ''}" data-lmode="free" title="Hold and drag, like a pen">✏️ Freehand</button><button class="${memo.lineMode === 'points' ? 'on' : ''}" data-lmode="points" title="Click from point to point; double-click or Enter to finish">📍 Point to point</button></div>`;
  function iconPanelHTML(t, style) {
    const sel = selIcon, look = sel ? (sel.look || '') : (t.iconLook || '');
    return `<label>Icon look</label><div class="seg small"><button class="${!look ? 'on' : ''}" data-ilook="" title="Coloured to match the map style">🎨 Match map</button><button class="${look === 'marker' ? 'on' : ''}" data-ilook="marker" title="Flat cream markers with a dark outline">◈ Marker</button></div>
      <div class="icon-pick">${iconGroups().map(g => `<div class="tg-label">${g}</div><div class="icon-grid">${Object.entries(ICONS).filter(([, ic]) => ic.group === g).map(([id, ic]) =>
      `<button class="icon-btn ${t.icon === id ? 'on' : ''}" data-icon="${id}" title="${esc(ic.label)}"><img src="${iconThumb(id, style, 44, look)}" alt=""></button>`).join('')}</div>`).join('')}</div>
      <label>${sel ? 'Selected icon size' : 'Icon size'} <span class="val">${(sel ? sel.s / iconBase() : t.iconSize).toFixed(1)}×</span></label>
      <input type="range" id="ic-size" min="0.3" max="4" step="0.1" value="${sel ? (sel.s / iconBase()).toFixed(1) : t.iconSize}">
      ${sel ? `<div class="row" style="margin-top:8px;gap:6px"><b class="small" style="flex:1">${esc(ICONS[sel.t]?.label || '')}</b><button class="small" id="ic-flip">⇋ Flip</button><button class="small danger" id="ic-del">Remove</button></div>` : ''}`;
  }

  function cityEditHTML() {
    const t = memo.ctool, o = memo.city;
    const tools = CITY_TOOLS.map(([g, list]) => `<div class="tg-label">${g}</div><div class="tools">${list.map(([id, ic, lb]) =>
      `<button class="tool ${t.tool === id ? 'on' : ''}" data-ctool="${id}" title="${esc(CITY_HELP[id])}"><span>${ic}</span>${lb}</button>`).join('')}</div>`).join('');
    const brushTools = ['bld-add', 'bld-del', 'bld-paint', 'tree-add', 'tree-del'];
    const size = brushTools.includes(t.tool) ? `<label>Brush size <span class="val">${t.size}</span></label><input type="range" data-ct="size" min="15" max="260" step="5" value="${t.size}">` : '';
    const roof = ['bld-add', 'bld-paint'].includes(t.tool) ? `<label>Roof colour</label><div class="color-row">
        <button class="swatch-dot style-dot ${!t.roof ? 'on' : ''}" data-roof="" title="Use the map style’s colours">✦</button>
        ${ROOF_SWATCHES.map(c => `<button class="swatch-dot ${t.roof === c ? 'on' : ''}" data-roof="${c}" style="background:${c}"></button>`).join('')}
        <input type="color" id="c-roof" value="${t.roof || '#cc5c46'}" title="Any colour"></div>` : '';
    const road = ['road', 'road-paint'].includes(t.tool) ? `<label>Road colour</label><div class="color-row">
        <button class="swatch-dot style-dot ${!t.road ? 'on' : ''}" data-road="" title="Use the map style’s colour">✦</button>
        ${ROAD_SWATCHES.map(c => `<button class="swatch-dot ${t.road === c ? 'on' : ''}" data-road="${c}" style="background:${c}"></button>`).join('')}
        <input type="color" id="c-road" value="${t.road || '#c2beb6'}" title="Any colour"></div>
        ${t.tool === 'road-paint' ? '<button class="small" id="c-allroads" style="margin-top:8px">Colour every road</button>' : ''}` : '';
    const wall = t.tool === 'wall' ? `<label>Wall shape</label>${seg('wallClosed', [['1', '⭕ Closed loop', 'Joins back to where you started'], ['0', '➖ Open line', 'A straight or winding wall that doesn’t close']], t.wallClosed ? '1' : '0')}` : '';
    const roadMode = t.tool === 'road' ? `<label>Road joins</label>${seg('roadSnap', [['1', '🔗 Connected', 'Points near another road latch onto it'], ['0', '✏️ Free', 'Points go exactly where you click']], t.roadSnap ? '1' : '0')}` : '';
    const bld = t.tool === 'bld-add' ? `<label>Layout</label>${seg('uniform', [['1', '▦ Uniform', 'Tight rows along the street, like the town'], ['0', '⁘ Loose', 'Scattered cottages']], t.uniform ? '1' : '0')}` : '';
    const river = (t.tool === 'river' || t.tool === 'road' ? lineModeHTML() : '') + (t.tool === 'river' ? `<label>River width <span class="val">${(+t.riverW).toFixed(1)}×</span></label><input type="range" data-ct="riverW" min="0.25" max="3.5" step="0.05" value="${t.riverW}"><div class="range-ends"><span>Stream</span><span>Great river</span></div>` : '');
    const icons = t.tool === 'icon' ? iconPanelHTML(t, o.style) : '';
    const deg = Math.round(((t.stampRot * 180 / Math.PI) % 360 + 360) % 360);
    const stampP = t.tool === 'stamp' ? `<div class="seg small" style="margin-top:6px"><button class="${t.stampTab === 'buildings' ? 'on' : ''}" data-stab="buildings">🏛️ Buildings (${Object.keys(BUILDINGS).length})</button><button class="${t.stampTab === 'sets' ? 'on' : ''}" data-stab="sets">🏘️ Sets with streets (${Object.keys(SETS).length})</button></div>
      <div class="piece-grid">${Object.entries(t.stampTab === 'sets' ? SETS : BUILDINGS).map(([k, d]) => `<button class="piece-btn ${t.stamp === k ? 'on' : ''}" data-stamp="${k}" title="${esc(d.label)}"><span>${d.emoji}</span>${esc(d.label)}</button>`).join('')}</div>
      <label>Size <span class="val">${(+t.stampScale).toFixed(1)}×</span></label><input type="range" data-ct="stampScale" min="0.5" max="2" step="0.1" value="${t.stampScale}">
      <div class="row" style="align-items:center;gap:6px;margin-top:6px"><span class="small">Rotation <b id="rotv">${deg}°</b></span><span style="flex:1"></span><button class="small" data-rot="-1" title="Rotate left (A)">⟲</button><button class="small" data-rot="1" title="Rotate right (D)">⟳</button><button class="small" data-rot="0" title="Face south again">0°</button></div>
      <label class="check"><input type="checkbox" id="st-snap" ${t.stampSnap ? 'checked' : ''}> Join its streets onto nearby roads</label>
      <label class="check"><input type="checkbox" id="st-label" ${t.stampLabel ? 'checked' : ''}> Label it on the map</label>
      ${t.stampTab === 'sets' ? '<button class="small" id="st-reroll" style="margin-top:6px">🎲 Shuffle the houses</button>' : ''}` : '';
    const bendOpt = t.tool === 'bend' ? (bendSel ? `<div class="sel-town"><b>${esc(bendSel.label)}</b> <span class="muted small">· ${bendSel.line.ctl.length - 2} elbow${bendSel.line.ctl.length === 3 ? '' : 's'}</span>
        ${widthHTML()}
        <div class="row" style="margin-top:8px;gap:6px;flex-wrap:wrap"><button class="small" id="bd-straight">Straighten bends</button><button class="small" id="bd-done">Let go</button></div></div>` : `<p class="small muted" style="margin:8px 0 0">Click any road or river to start.</p>`) : '';

    const drawing = poly ? `<div class="row" style="margin-top:8px"><button class="small primary" id="c-finish">Finish ${POLY_NAME[t.tool] || 'line'}</button><button class="small" id="c-cancel">Cancel</button></div>` : '';
    return `
      ${tabsHTML()}
      <div class="edit-head"><b>✏️ Editing ${esc(o.name || 'city')}</b></div>
      ${tools}
      <p class="small muted tool-help">${esc(CITY_HELP[t.tool])}</p>
      ${stampP}${bld}${size}${roof}${roadMode}${road}${wall}${river}${icons}${bendOpt}${drawing}
      <p class="small muted" style="margin:10px 0 0">${ced.buildings.length} buildings · ${ced.roads.length} roads · ${(ced.wall ? 1 : 0) + (ced.walls2?.length || 0)} walls · ${ced.trees.length} trees</p>
      <label>Style</label><div class="swatches">${styleButtons(o)}</div>
      ${undoRow()}`;
  }

  main.innerHTML = `
    <div class="page-head gen-head"><h1>Map generator</h1>
      <span class="muted small gen-hint">Scroll to zoom · drag to move${''}</span>
      <div class="zoom-bar"><button id="z-out" title="Zoom out">－</button><button id="z-in" title="Zoom in">＋</button><button id="z-fit" title="Fit the whole map in the frame">⤢ Fit</button></div></div>
    <div class="gen-shell">
      <div class="card gen-controls" id="ctl"></div>
      <div class="gen-preview" id="pv">
        <canvas class="gen-frame" id="fur"></canvas>
        <div class="gen-busy" id="busy"><div class="spinner"></div><span>Drawing your map…</span></div>
      </div>
    </div>`;
  const ctl = main.querySelector('#ctl'), pv = main.querySelector('#pv'), busyEl = main.querySelector('#busy'), fur = main.querySelector('#fur');
  pv.prepend(zw); pv.append(cur); // the brush ring lives in screen space so it stays crisp at any zoom

  const drawControls = () => {
    ctl.innerHTML = controlsHTML();
    const tp = ctl.querySelector('#tpl-prev');
    if (tp) setTimeout(() => { try { if (memo.world.shape !== 'import') tp.getContext('2d').drawImage(shapePreview(memo.world), 0, 0); } catch (e) { console.error(e); } }, 0);
    pv.classList.toggle('editing', editing());
    pv.dataset.tool = editing() ? (memo.mode === 'world' ? memo.tool.tool : memo.ctool.tool) : '';
    drawMark();
  };

  // ---------- zoom & pan ----------
  const view = { k: 1, x: 0, y: 0, fitted: true, fitK: 1 };
  const CUSTOM = '🔍 Custom view';
  const applyView = () => { zw.style.transform = `translate(${view.x}px,${view.y}px) scale(${view.k})`; drawFurniture(); scheduleDetail(); };
  const PAD = 34; // room for the frame
  function fit() {
    const r = pv.getBoundingClientRect();
    const h = BW * (canvas.height / canvas.width || 0.625);
    zw.style.height = h + 'px';
    view.fitK = view.k = Math.min((r.width - PAD * 2) / BW, (r.height - PAD * 2) / h);
    view.x = (r.width - BW * view.k) / 2; view.y = (r.height - h * view.k) / 2;
    view.fitted = true; applyView();
    if (memo.viewLabel) { memo.viewLabel = ''; const sp = ctl?.querySelector('#vw-open span'); if (sp) sp.textContent = '🌍 Whole world'; }
  }
  // ---------- frame, title, compass & scale pinned to the view ----------
  const frameStyle = () => memo.mode === 'world' ? worldFrameStyle(memo.world.style) : cityFrameStyle(memo.city.style);
  function paintFurniture(ctx, w, h, s, scr) {
    if (!data?.gen) return;
    const fs = frameStyle(), g = data.gen;
    const title = memo[memo.mode].name || (memo.mode === 'world' ? 'Untitled Realm' : 'Unnamed Town');
    const sub = memo.mode === 'world' ? `${g.realms.length} realms · ${g.towns.length} settlements` : citySubtitle(g);
    const cs = Math.min(1, w / (1100 * s)) * s;
    drawFrame(ctx, w, h, fs.ink, fs.paper, s);
    drawCartouche(ctx, 30 * s, 30 * s, title, sub, fs.ink, fs.paper, cs * 0.8);
    drawCompass(ctx, w - 78 * s, h - 92 * s, 46 * s, fs.ink, fs.paper, 'rgb(181,72,63)');
    if (memo.mode === 'world') { const u = worldUnits(g.o); drawScaleBar(ctx, 46 * s, h - 46 * s, canvas.width / u.per * scr, u.unit, fs.ink, fs.paper, s); }
    else drawScaleBar(ctx, 46 * s, h - 46 * s, g.s / 230 * (g.u || 1) * scr, 'feet', fs.ink, fs.paper, s);
  }
  function drawFurniture() {
    const r = pv.getBoundingClientRect(), dpr = devicePixelRatio || 1;
    fur.width = Math.round(r.width * dpr); fur.height = Math.round(r.height * dpr);
    const ctx = fur.getContext('2d');
    ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
    const cr = canvas.getBoundingClientRect();
    paintFurniture(ctx, r.width, r.height, 1, cr.width / (canvas.width || 1));
  }
  // ---------- sharp zoom: redraw just the visible part at screen resolution ----------
  let detTimer = null, detBusy = false;
  const scheduleDetail = () => { clearTimeout(detTimer); detTimer = setTimeout(renderDetail, 220); };
  function visibleRect() {
    const cr = canvas.getBoundingClientRect(), pr = pv.getBoundingClientRect(), scr = cr.width / canvas.width;
    const x0 = Math.max(0, (pr.left - cr.left) / scr), y0 = Math.max(0, (pr.top - cr.top) / scr);
    const x1 = Math.min(canvas.width, (pr.right - cr.left) / scr), y1 = Math.min(canvas.height, (pr.bottom - cr.top) / scr);
    return { x0, y0, x1, y1, scr };
  }
  async function renderDetail() {
    if (!data?.gen || !canvas.width) return;
    if (busy || detBusy || stroke || pan) { scheduleDetail(); return; }
    const dpr = devicePixelRatio || 1, v = visibleRect();
    if (v.scr * dpr <= 1.05 || v.x1 <= v.x0 || v.y1 <= v.y0) { det.style.display = 'none'; return; }
    const s = Math.min(v.scr * dpr, 8);
    const view = { x: v.x0, y: v.y0, w: v.x1 - v.x0, h: v.y1 - v.y0, s };
    detBusy = true; busyEl.classList.add('soft', 'on');
    await new Promise(r => setTimeout(r, 20));
    try {
      const tmp = document.createElement('canvas');
      if (memo.mode === 'world') renderWorld(data.gen, tmp, memo.world.style, { view, furniture: false, layers: memo.world.layers });
      else renderCity(data.gen, tmp, memo.city.style, { view, furniture: false });
      det.width = tmp.width; det.height = tmp.height;
      det.getContext('2d').drawImage(tmp, 0, 0);
      const f = BW / canvas.width;
      Object.assign(det.style, { display: 'block', left: view.x * f + 'px', top: view.y * f + 'px', width: view.w * f + 'px', height: view.h * f + 'px' });
    } catch (e) { console.error(e); }
    detBusy = false; if (!busy) busyEl.classList.remove('on');
  }
  function zoomAt(f, cx, cy) {
    const r = pv.getBoundingClientRect();
    if (cx == null) { cx = r.width / 2; cy = r.height / 2; }
    const nk = Math.min(view.fitK * 14, Math.max(view.fitK * 0.35, view.k * f));
    view.x = cx - (cx - view.x) * (nk / view.k); view.y = cy - (cy - view.y) * (nk / view.k);
    view.k = nk; view.fitted = false; applyView();
    if (memo.mode === 'world' && memo.viewLabel !== CUSTOM) setViewLabel(CUSTOM);
  }
  // ---------- map view: jump the preview to the whole world, a continent, a realm or a town ----------
  const boxCache = new WeakMap();
  function regionBoxes(g) {
    if (boxCache.has(g)) return boxCache.get(g);
    const mk = () => ({ x0: Infinity, y0: Infinity, x1: -Infinity, y1: -Infinity, n: 0 });
    const conts = (g.continents || []).map(mk), realms = g.realms.map(mk);
    const add = (b, x, y) => { if (x < b.x0) b.x0 = x; if (y < b.y0) b.y0 = y; if (x > b.x1) b.x1 = x; if (y > b.y1) b.y1 = y; b.n++; };
    for (let i = 0; i < g.GW * g.GH; i++) {
      const x = i % g.GW, y = (i / g.GW) | 0;
      if (g.cont && g.cont[i] >= 0 && conts[g.cont[i]]) add(conts[g.cont[i]], x, y);
      if (!g.isOcean[i] && g.owner && g.owner[i] >= 0 && realms[g.owner[i]]) add(realms[g.owner[i]], x, y);
    }
    const out = { conts, realms }; boxCache.set(g, out); return out;
  }
  const layoutH = () => BW * (canvas.height / canvas.width || 0.625);
  function zoomToBox(gx0, gy0, gx1, gy1, maxF = 14) {
    const g = data?.gen; if (!g) return;
    const r = pv.getBoundingClientRect(), h = layoutH();
    const x0 = gx0 / g.GW * BW, x1 = (gx1 + 1) / g.GW * BW, y0 = gy0 / g.GH * h, y1 = (gy1 + 1) / g.GH * h;
    const k = Math.max(view.fitK, Math.min(view.fitK * maxF, Math.min((r.width - PAD * 2) / Math.max(1, x1 - x0), (r.height - PAD * 2) / Math.max(1, y1 - y0))));
    view.k = k; view.x = r.width / 2 - (x0 + x1) / 2 * k; view.y = r.height / 2 - (y0 + y1) / 2 * k; view.fitted = false;
    zw.style.transition = 'transform .45s ease'; applyView();
    clearTimeout(zoomToBox.t); zoomToBox.t = setTimeout(() => { zw.style.transition = ''; drawFurniture(); scheduleDetail(); }, 470);
  }
  function pulseAt(gx, gy) {
    const g = data.gen, ring = document.createElement('div'); ring.className = 'view-pulse';
    const sz = 30 / view.k;
    Object.assign(ring.style, { left: (gx + 0.5) / g.GW * BW - sz / 2 + 'px', top: (gy + 0.5) / g.GH * layoutH() - sz / 2 + 'px', width: sz + 'px', height: sz + 'px', borderWidth: 3 / view.k + 'px' });
    zw.append(ring); setTimeout(() => ring.remove(), 2600);
  }
  const setViewLabel = t => { memo.viewLabel = t; const sp = ctl.querySelector('#vw-open span'); if (sp) sp.textContent = t || '🌍 Whole world'; };
  const ISLE = '\u{1F3DD}️', CONT = '\u{1F5FE}';
  const viewTo = {
    world() { fit(); },
    cont(id) { const g = data.gen, b = regionBoxes(g).conts[id], c = g.continents[id]; if (!b?.n) return; zoomToBox(b.x0 - 3, b.y0 - 3, b.x1 + 3, b.y1 + 3); setViewLabel(`${c.kind === 'Island' ? ISLE : CONT} ${c.name}`); },
    realm(id) { const g = data.gen, b = regionBoxes(g).realms[id], rl = g.realms[id]; if (!b?.n) return; zoomToBox(b.x0 - 2, b.y0 - 2, b.x1 + 2, b.y1 + 2); setViewLabel(`👑 ${rl.name}`); },
    town(i) { const tw = data.gen.towns[i]; if (!tw) return; const R = Math.max(5, Math.round(data.gen.GW / 20)); zoomToBox(tw.gx - R, tw.gy - R, tw.gx + R, tw.gy + R, 10); setViewLabel(`${tw.capital ? '🏰' : '🏘️'} ${tw.name}`); setTimeout(() => pulseAt(tw.gx, tw.gy), 480); },
  };
  function viewMenuItems() {
    const g = data?.gen; if (!g) return [];
    const townsBy = f => g.towns.map((tw, i) => ({ tw, i })).filter(({ tw }) => f(tw)).sort((a, b) => (b.tw.capital - a.tw.capital) || a.tw.name.localeCompare(b.tw.name))
      .map(({ tw, i }) => ({ icon: tw.capital ? '🏰' : '🏘️', label: tw.name, note: tw.capital ? 'capital' : tw.port ? 'port' : '', act: () => viewTo.town(i) }));
    const realmItem = rl => { const ts = townsBy(tw => tw.realm === rl.id); return { icon: '👑', label: rl.name, act: () => viewTo.realm(rl.id), sub: ts.length ? () => [{ icon: '👑', label: `All of ${rl.name}`, act: () => viewTo.realm(rl.id) }, { sep: 'Towns & cities' }, ...ts] : null }; };
    const conts = (g.continents || []).filter(c => regionBoxes(g).conts[c.id]?.n);
    const contItem = c => {
      const rs = g.realms.filter(rl => rl.continent === c.id), ts = townsBy(tw => tw.continent === c.id);
      return { icon: c.kind === 'Island' ? '🏝️' : '🗾', label: c.name, act: () => viewTo.cont(c.id),
        sub: () => [{ icon: c.kind === 'Island' ? '🏝️' : '🗾', label: `All of ${c.name}`, act: () => viewTo.cont(c.id) },
          ...(rs.length ? [{ sep: 'Realms' }, ...rs.map(realmItem)] : []), ...(ts.length ? [{ sep: 'Towns & cities' }, ...ts] : [])] };
    };
    const allTowns = townsBy(() => true);
    return [
      { icon: '🌍', label: 'Whole world', act: () => viewTo.world() },
      ...(memo.world.size === 'world' ? [{ icon: '🌐', label: 'Globe view', note: 'spin it', act: () => openGlobe(worldTexture(data.gen, memo.world.style, memo.world.layers), memo.world.name || 'World') }] : []),
      ...(conts.length ? [conts.length === 1 ? { ...contItem(conts[0]), label: `Continent: ${conts[0].name}` } : { icon: '🗾', label: 'Continents & islands', note: String(conts.length), sub: () => conts.map(contItem) }] : []),
      ...(g.realms.length ? [{ icon: '👑', label: 'Realms', note: String(g.realms.length), sub: () => g.realms.map(realmItem) }] : []),
      ...(allTowns.length ? [allTowns.length === 1 ? allTowns[0] : { icon: '🏘️', label: 'Towns & cities', note: String(allTowns.length), sub: () => allTowns }] : []),
    ];
  }
  function openViewMenu(btn) { closeViewMenu(); closeViewMenu.fn = cascadeMenu(btn, viewMenuItems()); }
  function closeViewMenu() { const f = closeViewMenu.fn; closeViewMenu.fn = null; f?.(); }
  const viewHTML = () => memo.mode !== 'world' ? '' : `<label>Map view <span class="muted small">— jump the preview to a place</span></label>
      <div class="row" style="gap:6px"><button class="view-pick" id="vw-open" title="Whole world, a continent, a realm or a town — hover a name with ▸ for what's inside it"><span>${esc(memo.viewLabel || '🌍 Whole world')}</span><span class="muted">▾</span></button>
      ${memo.world.size === 'world' ? '<button class="shrink" id="globe" title="Globe view — spin your whole world">🌐</button>' : '<button class="shrink" id="vw-world" title="Show the whole world">🌍</button>'}</div>`;
  pv.addEventListener('wheel', ev => {
    ev.preventDefault();
    if (stampOn() && !ev.ctrlKey && !ev.metaKey) { rotateStamp(ev.deltaY > 0 ? 1 : -1); return; }
    const r = pv.getBoundingClientRect();
    zoomAt(Math.exp(-ev.deltaY * 0.0015), ev.clientX - r.left, ev.clientY - r.top);
  }, { passive: false });
  main.querySelector('#z-in').onclick = () => zoomAt(1.4);
  main.querySelector('#z-out').onclick = () => zoomAt(1 / 1.4);
  main.querySelector('#z-fit').onclick = fit;
  let pan = null, spaceDown = false;
  pv.addEventListener('pointerdown', ev => {
    closeContextMenu();
    // right-click while drawing a line cancels it
    if (ev.button === 2 && editing() && (poly || wpoly)) {
      ev.preventDefault(); ev.stopPropagation();
      poly = null; wpoly = null; drawLine(null); toast('Drawing cancelled');
      drawPoly(); drawControls(); return;
    }
    const wantPan = ev.button === 1 || ev.button === 2 || spaceDown || (ev.button === 0 && !editing());
    if (!wantPan || ev.target.closest('.zoom-btns')) return;
    ev.preventDefault(); ev.stopPropagation();
    pv.setPointerCapture(ev.pointerId);
    pan = { sx: ev.clientX, sy: ev.clientY, x: view.x, y: view.y, button: ev.button, ev };
    pv.classList.add('panning');
  }, true);
  pv.addEventListener('pointermove', ev => {
    if (!pan) return;
    view.x = pan.x + ev.clientX - pan.sx; view.y = pan.y + ev.clientY - pan.sy; view.fitted = false; applyView(); if (memo.mode === 'world' && memo.viewLabel !== CUSTOM) setViewLabel(CUSTOM);
  });
  const endPan = e => {
    if (!pan) return;
    const p0 = pan; pan = null; pv.classList.remove('panning');
    // a right-click that didn't drag opens the menu
    if (p0.button === 2 && e && Math.hypot(e.clientX - p0.sx, e.clientY - p0.sy) < 5) genMenu(e);
  };
  pv.addEventListener('pointerup', endPan); pv.addEventListener('pointercancel', () => endPan());
  pv.addEventListener('contextmenu', ev => ev.preventDefault());

  // Names that already exist in the Encyclopaedia take the place of made-up ones:
  // the planet's continents and islands (biggest landmass first), and, for a continent's own map,
  // the continent itself and the realms the world map put on it (each matched to the nearest capital).
  function applyKnownNames(gen) {
    if (!gen?.continents) return;
    const renamed = new Set(Object.keys(ed?.labelNames || {}));
    const labelOf = c => gen.regionLabels.find(l => l.cont === c.id);
    const setName = (c, nm) => { const lab = labelOf(c); if (lab && renamed.has(lab.key) && lab.name !== nm) return; c.name = nm; if (lab) lab.name = nm; };
    if (memo.contName) {
      const big = [...gen.continents].sort((a, b) => b.size - a.size)[0];
      if (big) { big.kind = 'Continent'; const lab = labelOf(big); if (lab) lab.kind = 'continent'; setName(big, memo.contName); }
    } else if (memo.planet && getEntry(memo.planet)) {
      for (const kind of ['Continent', 'Island']) {
        const known = W().entries.filter(e => e.type === 'location' && parentOf(e) === memo.planet && new RegExp(kind, 'i').test(placeKind(e)) && (!e.mapId || e.mapId === editMapId))
          .sort((a, b) => (a.created || 0) - (b.created || 0));
        gen.continents.filter(c => c.kind === kind).sort((a, b) => b.size - a.size).forEach((c, i) => { if (known[i]) setName(c, known[i].name); });
      }
    }
    if (memo.knownRealms?.length && gen.realms?.length) {
      const free = [...memo.knownRealms];
      for (const rl of [...gen.realms].sort((a, b) => b.size - a.size)) {
        if (!free.length) break;
        const x = rl.capital.gx / gen.GW, y = rl.capital.gy / gen.GH;
        let bi = 0, bd = Infinity; free.forEach((k, i) => { const d = Math.hypot(k.x - x, k.y - y); if (d < bd) { bd = d; bi = i; } });
        const er = ed?.realms?.find(z => z.id === rl.rid);
        if (!er || er.name === rl.name) { rl.name = free[bi].name; if (er) er.name = rl.name; }
        free.splice(bi, 1);
      }
    }
  }
  // A continent's own, closer map: its land is cut from the world map (so the coastline matches) and grown again in more detail
  // a map filled in from a traced picture: heights and biomes come from the trace's areas
  async function prepTrace(mapId, as) {
    const m = getMap(mapId), ref = m?.layers?.trace?.ref;
    if (!ref) { toast('That map has no trace yet'); return; }
    const tr = await traceFromBlob(await A.getBlob(ref));
    const unitKm = { miles: 1.609, km: 1, kilometres: 1, leagues: 4.83, feet: 0.0003048, metres: 0.001 }[m.scale?.unit] || 0;
    const wKm = m.scale?.pxPerUnit && unitKm ? Math.round(m.w / m.scale.pxPerUnit * unitKm) : 1600;
    const hidden = { realms: false, borders: false, roads: false, towns: false, townLabels: false, realmLabels: false };
    memo.mode = 'world';
    memo.world = { ...WORLD_DEFAULTS, seed: randomSeed(), name: m.name, shape: 'import', size: 'custom', mapW: Math.max(50, wKm), mapH: Math.max(30, Math.round(wKm * m.h / m.w)),
      realms: 1, towns: 0, climate: memo.world.climate || 'temperate', style: memo.world.style || 'parchment', rivers: 0.35, layers: { ...(memo.world.layers || {}), ...hidden } };
    const { GW, GH } = gridFor(memo.world);
    const t = traceToTerrain(tr, GW, GH);
    memo.world.land = Math.max(0.05, Math.min(0.95, t.land));
    ed = heightsFromImage(t.heights, memo.world); ed.biome = t.biome;
    // heights mean the same everywhere (not ranked), so only the traced mountains become mountains
    ed.sea = 0.5; ed.hmax = 1; ed.eCurve = Array.from({ length: 257 }, (_, j) => 0.45 * j / 256 + j * 1e-7);
    edVersion++; lastKey = '';
    memo.traceFrom = { mapId, as };
  }
  async function setupRefs() {
    const orig = memo.traceFrom && getMap(memo.traceFrom.mapId);
    if (!orig) { refImg.style.display = refTrace.style.display = 'none'; return; }
    memo.refOp = memo.refOp || { orig: 0, trace: 0 };
    refImg.src = await A.url(orig.image);
    if (orig.layers?.trace?.ref) { try { drawTrace(await traceFromBlob(await A.getBlob(orig.layers.trace.ref)), refTrace); } catch (e) { console.error(e); } }
    applyRefs();
  }
  const applyRefs = () => { const r = memo.refOp || { orig: 0, trace: 0 }; refImg.style.display = refTrace.style.display = memo.traceFrom ? '' : 'none'; refImg.style.opacity = r.orig; refTrace.style.opacity = r.trace; };
  const refHTML = () => memo.mode !== 'world' || !memo.traceFrom ? '' : `<div class="ref-box"><div class="tg-label">Reference — fade in to compare</div>
      ${[['orig', '🖼️ Original'], ['trace', '🧭 Trace']].map(([k, l]) => sliderHTML({ id: 'ref-' + k, label: l, min: 0, max: 1, step: 0.05, value: (memo.refOp || {})[k] || 0, fmt: pct, attrs: `data-ref="${k}"` })).join('')}</div>`;

  async function prepContinent(entId, fromId) {
    const ent = getEntry(entId), m = getMap(fromId);
    if (!ent || !m?.gen?.edit) { toast('That continent’s world map can’t be opened'); return; }
    const blob = await A.getBlob(m.gen.edit); if (!blob) { toast('The world map’s terrain file is missing'); return; }
    const st = await editFromBlob(blob), wo = { ...WORLD_DEFAULTS, ...st.o };
    const wd = generateWorld(wo, st.edit);
    let idx = wd.continents.findIndex(c => c.name.toLowerCase() === ent.name.toLowerCase());
    if (idx < 0) idx = [...wd.continents].sort((a, b) => b.size - a.size)[0]?.id ?? -1;
    if (idx < 0) { toast('No land found on that map'); return; }
    let x0 = wd.GW, y0 = wd.GH, x1 = 0, y1 = 0, cells = 0;
    for (let i = 0; i < wd.cont.length; i++) if (wd.cont[i] === idx) { const x = i % wd.GW, y = (i / wd.GW) | 0; if (x < x0) x0 = x; if (x > x1) x1 = x; if (y < y0) y0 = y; if (y > y1) y1 = y; cells++; }
    const mx = Math.max(4, Math.round((x1 - x0) * 0.1)), my = Math.max(4, Math.round((y1 - y0) * 0.1));
    x0 = Math.max(0, x0 - mx); y0 = Math.max(0, y0 - my); x1 = Math.min(wd.GW - 1, x1 + mx); y1 = Math.min(wd.GH - 1, y1 + my);
    const bw = x1 - x0 + 1, bh = y1 - y0 + 1;
    // heights as a picture: sea below middle grey, land above it
    let hmin = Infinity; for (const v of wd.h) if (v < hmin) hmin = v;
    const c = document.createElement('canvas'); c.width = bw; c.height = bh; const g = c.getContext('2d'), id = g.createImageData(bw, bh);
    let land = 0;
    for (let y = 0; y < bh; y++) for (let x = 0; x < bw; x++) {
      const i = (y + y0) * wd.GW + (x + x0), h = wd.h[i], sea = !!wd.isOcean[i]; if (!sea) land++;
      const v = sea ? 0.5 * Math.max(0, Math.min(1, (h - hmin) / Math.max(1e-6, wd.sea - hmin))) * 0.96 : 0.5 + 0.5 * Math.max(0.02, Math.min(1, (h - wd.sea) / Math.max(1e-6, wd.hmax - wd.sea)));
      const k = (y * bw + x) * 4; id.data[k] = id.data[k + 1] = id.data[k + 2] = Math.round(v * 255); id.data[k + 3] = 255;
    }
    g.putImageData(id, 0, 0);
    const kmPer = (wo.mapW || 1200) / wd.GW;
    const realmsHere = wd.realms.filter(rl => rl.continent === idx);
    memo.mode = 'world';
    memo.world = { ...WORLD_DEFAULTS, seed: `${wo.seed}:${ent.name}`, name: ent.name, shape: 'import', size: 'custom', mapW: Math.round(bw * kmPer), mapH: Math.round(bh * kmPer),
      land: Math.max(0.1, Math.min(0.9, land / (bw * bh))), realms: Math.max(1, realmsHere.length || 3), capitalHints: realmsHere.map(rl => ({ name: rl.name, x: (rl.capital.gx - x0 + 0.5) / bw, y: (rl.capital.gy - y0 + 0.5) / bh })), towns: Math.max(12, wd.towns.filter(t => t.continent === idx).length * 2), climate: wo.climate, style: wo.style, rivers: wo.rivers };
    memo.contName = ent.name; memo.planet = ent.id;
    memo.knownRealms = realmsHere.map(rl => ({ name: rl.name, x: (rl.capital.gx - x0 + 0.5) / bw, y: (rl.capital.gy - y0 + 0.5) / bh }));
    // where the continent sits on the world map, for the pin that opens this map
    const pos = wd.continents[idx].pos, cs = (m.w || 1) / wd.GW;
    memo.contPin = { mapId: m.id, x: (pos[0] + 0.5) * cs, y: (pos[1] + 0.5) * cs, entryId: ent.id };
    link = { parent: m.id, pin: '' };
    ed = heightsFromImage(c, memo.world); edVersion++; lastKey = '';
    toast(`A closer map of ${ent.name}, cut from ${m.name}`);
  }

  async function regen(force = false) {
    if (busy) { pending = true; return; }
    const mode = memo.mode, o = memo[mode];
    const key = mode + JSON.stringify({ ...o, style: '', name: '' }) + (mode === 'world' && ed ? ':e' + edVersion : '') + (mode === 'city' && ced ? ':c' + cVersion : '');
    busy = true;
    busyEl.classList.toggle('soft', !!(editing() || ed || ced || data));
    busyEl.classList.add('on');
    await ensureFonts();
    await new Promise(r => setTimeout(r, 30));
    const prevW = canvas.width, prevH = canvas.height;
    try {
      if (force || key !== lastKey || !data || data.mode !== mode) {
        data = { mode, gen: mode === 'world' ? generateWorld(o, ed) : (ced || generateCity(o)) };
        if (mode === 'world') applyKnownNames(data.gen);
        if (mode === 'world' && ed) completeEdit(ed, data.gen);
        lastKey = key;
      }
      data.gen.o.name = o.name;
      if (mode === 'world' && ed) data.gen.icons = ed.icons || [];
      data.gen.o.style = o.style;
      data.result = mode === 'world' ? renderWorld(data.gen, canvas, o.style, { furniture: false, layers: o.layers }) : renderCity(data.gen, canvas, o.style, { furniture: false });
      // beyond the map's edge, continue the colour of its own border so the frame looks seamless
      try { const px = canvas.getContext('2d').getImageData(4, Math.round(canvas.height / 2), 1, 1).data; pv.style.background = `rgb(${px[0]},${px[1]},${px[2]})`; }
      catch { pv.style.background = frameStyle().back; }
      det.style.display = 'none';
    } catch (e) { console.error(e); toast('Something went wrong drawing that map — try another seed'); }
    busy = false; busyEl.classList.remove('on');
    ov.classList.remove('on');
    if (!stroke) { if (memo.mode === 'city' && poly) drawPoly(); else if (wpoly) drawWPoly(); else if (stampOn()) drawStampGhost(stampHover); else { clearCov(); drawIconSel(); drawBend(); } }
    if (view.fitted || prevW !== canvas.width || prevH !== canvas.height) fit(); else { drawFurniture(); scheduleDetail(); }
    drawMark();
    if (pending) { pending = false; regen(); }
  }
  const schedule = (ms = 350) => { clearTimeout(timer); timer = setTimeout(() => regen(), ms); };

  // ---------- editing (shared) ----------
  const snap = () => memo.mode === 'world' ? cloneEdit(ed) : cloneCity(ced);
  const restore = st => { if (memo.mode === 'world') ed = st; else ced = st; };
  const pushUndo = () => { undoStack.push(snap()); if (undoStack.length > 30) undoStack.shift(); redoStack = []; };
  let dirty = false;
  const changed = () => { dirty = true; if (memo.mode === 'world') edVersion++; else { cVersion++; ced.o = { ...ced.o }; } schedule(60); };
  function startEditing() {
    if (!data) return;
    if (memo.mode === 'world') {
      if (data.mode !== 'world') return;
      if (!ed) { ed = makeEditState(data.gen); edVersion++; lastKey = ''; }
      wEdit = true; selTown = -1;
    } else {
      if (data.mode !== 'city') return;
      if (!ced) { ced = cloneCity(data.gen); cVersion++; lastKey = ''; }
      cEdit = true;
    }
    drawControls();
  }
  function discardEdits(mode = memo.mode) {
    if (mode === 'world') { ed = null; wEdit = false; selTown = -1; edVersion++; }
    else { ced = null; cEdit = false; poly = null; drawPoly(); cVersion++; }
    undoStack = []; redoStack = [];
  }
  function undo() { if (!undoStack.length) return; redoStack.push(snap()); restore(undoStack.pop()); selTown = -1; selIcon = null; bendSel = null; poly = null; drawPoly(); drawControls(); changed(); }
  function redo() { if (!redoStack.length) return; undoStack.push(snap()); restore(redoStack.pop()); selTown = -1; selIcon = null; bendSel = null; drawControls(); changed(); }
  const relPos = ev => { const rc = canvas.getBoundingClientRect(); return [(ev.clientX - rc.left) / rc.width, (ev.clientY - rc.top) / rc.height]; };
  const gdim = () => { const g = ed || data?.gen; return [g?.GW || 320, g?.GH || 200]; };
  const gridPos = ev => { const [fx, fy] = relPos(ev), [GW, GH] = gdim(); return [fx * GW - 0.5, fy * GH - 0.5]; };
  // city positions are in the map's design pixels (the picture is u of those)
  const cu = () => (ced || data?.gen)?.u || 1;
  const cityPos = ev => { const [fx, fy] = relPos(ev), g = ced || data.gen; return [fx * g.W, fy * g.H]; };
  const cityTol = px => px / (canvas.getBoundingClientRect().width / canvas.width) / cu();
  const lay = () => [BW, BW * canvas.height / canvas.width];
  function drawMark() {
    const tw = memo.mode === 'world' && wEdit && memo.tool.tool === 'town' && selTown >= 0 ? ed?.towns[selTown] : null;
    mark.style.display = tw ? 'block' : 'none';
    if (tw) { const [lw, lh] = lay(), [GW, GH] = gdim(); mark.style.left = (tw.gx + 0.5) / GW * lw + 'px'; mark.style.top = (tw.gy + 0.5) / GH * lh + 'px'; }
  }
  function nearestTown(gx, gy, maxD) {
    let best = -1, bd = maxD;
    ed.towns.forEach((t, i) => { const d = Math.hypot(t.gx - gx, t.gy - gy); if (d < bd) { bd = d; best = i; } });
    return best;
  }
  const newRealmId = () => ed.realms.reduce((m, rl) => Math.max(m, rl.id), -1) + 1;
  function makeCapital(tw, on) {
    if (on && !tw.capital) {
      const id = newRealmId(), r = rng(Math.random().toString(36));
      const used = new Set(ed.realms.map(rl => rl.color));
      ed.realms.push({ id, name: styled(() => realmName(r, realmBase(r))), color: REALM_COLORS.find(c => !used.has(c)) || REALM_COLORS[id % REALM_COLORS.length] });
      tw.capital = true; tw.rid = id;
    } else if (!on && tw.capital) {
      ed.realms = ed.realms.filter(rl => rl.id !== tw.rid);
      for (let i = 0; i < ed.realmPaint.length; i++) if (ed.realmPaint[i] === tw.rid) ed.realmPaint[i] = -2;
      if (+memo.tool.realm === tw.rid) memo.tool.realm = -2;
      tw.capital = false; delete tw.rid;
    }
  }
  // wall / road / river / lake outline being drawn (city)
  const polyClosed = () => memo.ctool.tool === 'lake' || (memo.ctool.tool === 'wall' && memo.ctool.wallClosed);
  const clearCov = () => { cov.width = canvas.width || 2000; cov.height = canvas.height || 1600; };
  function drawPoly(hover, snapped) {
    clearCov();
    const c = cov.getContext('2d'), u = cu();
    if (!poly || !poly.length) { drawIconSel(); return; }
    c.setTransform(u, 0, 0, u, 0, 0);
    const lw = 1 / u, t = memo.ctool.tool;
    const pts = hover ? [...poly, hover] : poly;
    c.lineJoin = c.lineCap = 'round';
    c.beginPath(); pts.forEach((p, i) => i ? c.lineTo(...p) : c.moveTo(...p));
    if (polyClosed() && hover && poly.length > 2) c.lineTo(...poly[0]);
    if (t === 'lake' && pts.length > 2) { c.fillStyle = 'rgba(90,162,196,.35)'; c.fill(); }
    c.strokeStyle = 'rgba(0,0,0,.55)'; c.lineWidth = 14 * lw; c.stroke();
    c.strokeStyle = t === 'wall' ? '#d8d2c4' : t === 'river' || t === 'lake' ? '#5aa2c4' : (memo.ctool.road || '#c2beb6'); c.lineWidth = 8 * lw; c.stroke();
    for (const [i, p] of poly.entries()) { c.beginPath(); c.arc(p[0], p[1], (i === 0 && polyClosed() ? 11 : 7) * lw, 0, Math.PI * 2); c.fillStyle = i === 0 ? '#d4a24c' : '#fff'; c.fill(); c.strokeStyle = '#000'; c.lineWidth = 2 * lw; c.stroke(); }
    if (hover && snapped) { c.beginPath(); c.arc(hover[0], hover[1], 13 * lw, 0, Math.PI * 2); c.strokeStyle = '#d4a24c'; c.lineWidth = 3 * lw; c.stroke(); }
  }
  // snap a road point onto a nearby road when roads are "connected"
  const roadPoint = p => {
    if (memo.ctool.tool !== 'road' || !memo.ctool.roadSnap) return [p, false];
    const q = snapToRoad(ced, p, cityTol(22) + ced.roadW / 2);
    return q ? [q, true] : [p, false];
  };
  function finishPoly() {
    if (!poly) return;
    const t = memo.ctool.tool, pts = poly; poly = null; drawPoly();
    const need = t === 'road' || t === 'river' || (t === 'wall' && !memo.ctool.wallClosed) ? 2 : 3;
    if (pts.length >= need) {
      pushUndo();
      if (t === 'wall') addCityWall(ced, pts, !!memo.ctool.wallClosed);
      else if (t === 'road') { addCityRoad(ced, pts); if (memo.ctool.road) ced.roadColors[ced.roads.length - 1] = memo.ctool.road; }
      else if (t === 'river') addCityRiver(ced, pts, ced.riverW * (+memo.ctool.riverW || 1));
      else if (t === 'lake') addCityPond(ced, pts);
      changed();
    }
    drawControls();
  }

  // ---------- map icons (stickers), shared by world and city ----------
  const iconList = () => memo.mode === 'world' ? (ed.icons = ed.icons || []) : (ced.icons = ced.icons || []);
  const iconTool = () => memo.mode === 'world' ? memo.tool : memo.ctool;
  const iconBase = () => memo.mode === 'world' ? gdim()[0] / 24 : (ced || data.gen).s * 1.5;
  const iconPos = ev => memo.mode === 'world' ? gridPos(ev) : cityPos(ev);
  // icon centre and size in canvas pixels
  const iconCv = ic => { if (memo.mode === 'world') { const k = canvas.width / gdim()[0]; return [(ic.x + 0.5) * k, (ic.y + 0.5) * k, ic.s * k]; } const u = cu(); return [ic.x * u, ic.y * u, ic.s * u]; };
  function hitIcon(ev) {
    const [mx, my] = iconPos(ev), list = iconList();
    for (let i = list.length - 1; i >= 0; i--) { const ic = list[i]; if (Math.hypot(mx - ic.x, my - ic.y) < ic.s * 0.45) return ic; }
    return null;
  }
  // re-draw the map after an icon change; the world isn't regenerated, just painted again
  const iconsChanged = () => { if (memo.mode === 'world') { dirty = true; schedule(10); } else changed(); };
  function drawIconSel() {
    if (!selIcon || !editing() || iconTool().tool !== 'icon') return;
    const c = cov.getContext('2d'); c.setTransform(1, 0, 0, 1, 0, 0);
    const [x, y, sz] = iconCv(selIcon), sc = canvas.width / canvas.getBoundingClientRect().width;
    c.beginPath(); c.ellipse(x, y, sz * 0.55, sz * 0.55, 0, 0, Math.PI * 2);
    c.setLineDash([6 * sc, 5 * sc]); c.strokeStyle = '#d4a24c'; c.lineWidth = 2.5 * sc; c.stroke(); c.setLineDash([]);
  }
  function drawIconDrag(ic) {
    clearCov();
    const c = cov.getContext('2d'), [x, y, sz] = iconCv(ic);
    c.globalAlpha = 0.85; drawIcon(c, ic.t, x, y, sz, memo[memo.mode].style, { flip: ic.flip, look: ic.look }); c.globalAlpha = 1;
  }
  // a faint preview of the icon you're about to drop, under the cursor
  function drawIconGhost(ev) {
    clearCov(); drawIconSel();
    if (hitIcon(ev)) return;
    const t = iconTool(), [mx, my] = iconPos(ev);
    const ic = { t: t.icon || 'castle', x: mx, y: my, s: iconBase() * (+t.iconSize || 1), look: t.iconLook };
    const c = cov.getContext('2d'), [x, y, sz] = iconCv(ic);
    c.globalAlpha = 0.5; drawIcon(c, ic.t, x, y, sz, memo[memo.mode].style, { look: ic.look, halo: false }); c.globalAlpha = 1;
  }
  function iconDown(ev) {
    const t = iconTool(), hit = hitIcon(ev);
    pushUndo();
    if (hit) {
      selIcon = hit;
      const list = iconList(); list.splice(list.indexOf(hit), 1);
      const [mx, my] = iconPos(ev);
      stroke = { kind: 'icon', ic: hit, dx: hit.x - mx, dy: hit.y - my, sx: ev.clientX, sy: ev.clientY, moved: false };
      iconsChanged(); drawIconDrag(hit); drawControls();
      return;
    }
    const [x, y] = iconPos(ev);
    const ic = { id: uid(), t: t.icon || 'castle', x: +x.toFixed(2), y: +y.toFixed(2), s: +(iconBase() * (+t.iconSize || 1)).toFixed(2), ...(t.iconLook ? { look: t.iconLook } : {}) };
    iconList().push(ic); selIcon = ic;
    iconsChanged(); drawControls();
  }


  // ---------- bending roads & rivers (world and city) ----------
  const isWorldM = () => memo.mode === 'world';
  const bendTool = () => (isWorldM() ? memo.tool : memo.ctool).tool === 'bend';
  const bTol = px => isWorldM() ? px * (canvas.width / canvas.getBoundingClientRect().width) / (canvas.width / gdim()[0]) : cityTol(px);
  const bPos = ev => isWorldM() ? gridPos(ev) : cityPos(ev);
  const bCv = p => { if (isWorldM()) { const k = canvas.width / gdim()[0]; return [(p[0] + 0.5) * k, (p[1] + 0.5) * k]; } const u = cu(); return [p[0] * u, p[1] * u]; };
  const bStep = () => isWorldM() ? 0.45 : 8;
  // every line that can be bent, with where its shape is stored
  function bendRefs() {
    if (isWorldM()) return [...(ed.rivers || []).map((r, i) => ({ type: 'river', i, obj: r, label: 'River', w: 3, color: 'rgb(60,120,190)' })),
      ...(ed.roads || []).map((r, i) => ({ type: 'road', i, obj: r, label: 'Road', w: 2.4, color: 'rgb(170,100,50)' })),
      ...(data?.gen?.rivers || []).filter(r => !r.hand && r.src != null).map(r => ({ type: 'gen', src: r.src, pts: r.map(p => [p.x, p.y]), label: 'River', w: 3, color: 'rgb(60,120,190)' }))];
    const d = ced, out = [];
    d.roads.forEach((r, i) => out.push({ type: 'road', i, pts: r, label: 'Road', w: d.roadW, color: d.roadColors?.[i] || '#c2beb6' }));
    if (d.river) out.push({ type: 'mainriver', pts: d.river, label: 'River', w: d.riverW, color: '#5aa2c4' });
    (d.rivers2 || []).forEach((r, i) => out.push({ type: 'river2', i, pts: r.pts, label: 'River', w: r.w, color: '#5aa2c4' }));
    return out;
  }
  const refPts = ref => ref.obj ? ref.obj.pts : ref.pts;
  function refLine(ref) {
    let m = ref.type === 'gen' ? null : ref.obj ? (ref.obj.ctl ? { ctl: ref.obj.ctl, bend: ref.obj.bend } : null)
      : ref.type === 'road' ? ced.roadCtl?.[ref.i] : ref.type === 'mainriver' ? ced.riverCtl : ced.rivers2[ref.i].ctl ? { ctl: ced.rivers2[ref.i].ctl, bend: ced.rivers2[ref.i].bend } : null;
    if (!m || !m.ctl?.length) m = curveFromPts(refPts(ref), isWorldM() ? 0.6 : 10);
    return cloneLine(m);
  }
  // write the new shape back (and the dense path everything else draws from)
  function applyBend(sel) {
    adoptGen(sel);
    const ref = sel.ref, line = cloneLine(sel.line);
    let pts = samplePath(line, bStep());
    if (isWorldM()) { pts = pts.map(p => [+p[0].toFixed(2), +p[1].toFixed(2)]); ref.obj.pts = pts; ref.obj.ctl = line.ctl; ref.obj.bend = line.bend; return; }
    if (ref.type === 'road') { ced.roadCtl = ced.roadCtl || []; ced.roadCtl[ref.i] = line; }
    else if (ref.type === 'mainriver') ced.riverCtl = line;
    else { ced.rivers2[ref.i].ctl = line.ctl; ced.rivers2[ref.i].bend = line.bend; }
    reshapeCityLine(ced, ref, pts);
  }
  // width controls for the picked-up river (Azgaar-style: any river, generated or drawn)
  function widthHTML() {
    const ref = bendSel?.ref; if (!ref) return '';
    const sl = (key, label, v, min, max, step, unit = '') => `<label>${label} <span class="val">${(+v).toFixed(step < 1 ? 1 : 0)}${unit}</span></label><input type="range" data-bw="${key}" min="${min}" max="${max}" step="${step}" value="${v}">`;
    if (isWorldM()) {
      if (ref.type === 'gen') return sl('k', 'Width', ed.riverK?.[ref.src] || 1, 0.3, 4, 0.05, '×');
      if (ref.type === 'river') return sl('w', 'Width at the mouth', ref.obj.w ?? 2.2, 0.4, 9, 0.1) + sl('w0', 'Width at the source', ref.obj.w0 ?? 0.15, 0, 4, 0.05);
      return '';
    }
    if (ref.type === 'mainriver') return sl('w', 'Width', ced.riverW, 4, 120, 1);
    if (ref.type === 'river2') return sl('w', 'Width', ced.rivers2[ref.i].w, 4, 120, 1);
    return '';
  }
  let widthUndoArmed = true;
  function setWidth(key, v) {
    const ref = bendSel.ref;
    if (widthUndoArmed) { pushUndo(); widthUndoArmed = false; }
    if (isWorldM()) {
      if (ref.type === 'gen') { ed.riverK = { ...(ed.riverK || {}), [ref.src]: v }; }
      else ref.obj[key] = v;
    } else if (ref.type === 'mainriver') { ced.riverW = v; updateBridgesNow(); }
    else { ced.rivers2[ref.i].w = v; updateBridgesNow(); }
    changed();
  }
  const updateBridgesNow = () => reshapeCityLine(ced, bendSel.ref, refPts(bendSel.ref));
  // a generated river becomes a hand-drawn one the first time it's bent, so its new shape can be kept
  function adoptGen(sel) {
    const ref = sel.ref; if (ref.type !== 'gen') return;
    const segs = (data.gen.rivers || []).filter(r => r.src === ref.src && !r.hand);
    const path = segs.sort((a, b) => b.length - a.length)[0]; if (!path) return;
    const px = p => Math.min(4.5, 0.7 + Math.sqrt(p.w) * 0.75) * (path.k || 1);
    const obj = { pts: path.map(p => [+p.x.toFixed(2), +p.y.toFixed(2)]), w: Math.max(0.4, (px(path[path.length - 1]) - 0.4) / 0.75), w0: Math.max(0, (px(path[0]) - 0.4) / 0.75) };
    ed.rivers.push(obj);
    for (const sg of segs) for (const c of sg.cells || []) ed.noRiver[c] = 1;
    sel.ref = { type: 'river', i: ed.rivers.length - 1, obj, label: 'River', w: 3, color: 'rgb(60,120,190)' };
  }
  function drawBend() {
    if (!bendSel) return;
    const c = cov.getContext('2d'); c.setTransform(1, 0, 0, 1, 0, 0);
    const sc = canvas.width / canvas.getBoundingClientRect().width, L = bendSel.line;
    const pts = samplePath(L, bStep()).map(bCv);
    c.lineJoin = c.lineCap = 'round';
    c.beginPath(); pts.forEach((p, i) => i ? c.lineTo(...p) : c.moveTo(...p));
    c.strokeStyle = 'rgba(0,0,0,.5)'; c.lineWidth = 3.5 * sc; c.setLineDash([8 * sc, 6 * sc]); c.stroke();
    c.strokeStyle = '#ffd98a'; c.lineWidth = 1.6 * sc; c.stroke(); c.setLineDash([]);
    // bend handles (middle of each stretch)
    for (let i = 0; i < L.ctl.length - 1; i++) {
      const [x, y] = bCv(segMid(L, i)), r = 5 * sc;
      c.beginPath(); c.moveTo(x, y - r); c.lineTo(x + r, y); c.lineTo(x, y + r); c.lineTo(x - r, y); c.closePath();
      c.fillStyle = L.bend[i] ? '#d4a24c' : 'rgba(255,255,255,.85)'; c.fill(); c.strokeStyle = '#1a1408'; c.lineWidth = 1.5 * sc; c.stroke();
    }
    // ends and elbows
    L.ctl.forEach((p, i) => {
      const [x, y] = bCv(p), end = i === 0 || i === L.ctl.length - 1;
      c.beginPath(); if (end) c.rect(x - 6 * sc, y - 6 * sc, 12 * sc, 12 * sc); else c.arc(x, y, 6.5 * sc, 0, Math.PI * 2);
      c.fillStyle = end ? '#fff' : '#d4a24c'; c.fill(); c.strokeStyle = '#1a1408'; c.lineWidth = 2 * sc; c.stroke();
    });
  }
  function redrawBend() { clearCov(); drawIconSel(); drawBend(); }
  // what's under the cursor on the picked-up line
  function bendHit(p) {
    const L = bendSel.line, tp = bTol(10);
    for (let i = 0; i < L.ctl.length; i++) if (Math.hypot(L.ctl[i][0] - p[0], L.ctl[i][1] - p[1]) < tp) return { kind: 'pt', i };
    for (let i = 0; i < L.ctl.length - 1; i++) { const m = segMid(L, i); if (Math.hypot(m[0] - p[0], m[1] - p[1]) < tp) return { kind: 'seg', seg: i, t: 0.5 }; }
    const h = hitCurve(L, p);
    if (h && h.d < bTol(9)) return { kind: 'seg', seg: h.seg, t: h.t };
    return null;
  }
  function pickBendLine(p) {
    let best = null, bd = bTol(12);
    for (const ref of bendRefs()) {
      const pts = refPts(ref);
      for (let j = 1; j < pts.length; j++) { const d = segD(p, pts[j - 1], pts[j]) - (isWorldM() ? 0 : ref.w / 2); if (d < bd) { bd = d; best = ref; } }
    }
    return best;
  }
  function bendDown(ev) {
    const p = bPos(ev);
    if (bendSel) {
      const h = bendHit(p);
      if (h) { pushUndo(); stroke = { kind: 'bend', h, moved: false, sx: ev.clientX, sy: ev.clientY }; return; }
    }
    const ref = pickBendLine(p);
    if (!ref) { if (bendSel) { bendSel = null; redrawBend(); drawControls(); } else toast(isWorldM() ? 'Click right on a river or road you drew' : 'Click right on a road or river'); return; }
    bendSel = { ref, line: refLine(ref), label: ref.label };
    redrawBend(); drawControls();
  }
  function bendMove(ev) {
    if (!stroke.moved && Math.hypot(ev.clientX - stroke.sx, ev.clientY - stroke.sy) < 3) return;
    stroke.moved = true;
    const p = bPos(ev), h = stroke.h, L = bendSel.line;
    if (h.kind === 'pt') {
      const old = L.ctl[h.i], dx = p[0] - old[0], dy = p[1] - old[1];
      L.ctl[h.i] = [p[0], p[1]];
      // neighbouring bends move half as much, so the curve keeps its feel
      for (const k of [h.i - 1, h.i]) if (L.bend[k]) L.bend[k] = [L.bend[k][0] + dx / 2, L.bend[k][1] + dy / 2];
    } else pullSegment(L, h.seg, h.t, p);
    redrawBend();
  }
  function bendUp() {
    const s0 = stroke; stroke = null;
    if (!s0.moved) { undoStack.pop(); return; }
    applyBend(bendSel); bendSel.line = refLine(bendSel.ref); changed(); drawControls();
  }
  function bendDbl(ev) {
    if (!bendSel) return;
    const p = bPos(ev), h = bendHit(p); if (!h) return;
    pushUndo();
    if (h.kind === 'pt') { if (!removeElbow(bendSel.line, h.i)) { undoStack.pop(); toast('The two ends always stay — drag them to move'); return; } }
    else addElbow(bendSel.line, h.seg, Math.max(0.05, Math.min(0.95, h.t)));
    applyBend(bendSel); changed(); redrawBend(); drawControls();
  }


  // ---------- world: rivers & roads point to point ----------
  function drawWPoly(hover) {
    if (!wpoly) { drawLine(null); return; }
    const pts = hover ? [...wpoly.pts, hover] : wpoly.pts;
    drawLine({ tool: wpoly.tool, pts: pts.length > 2 ? chaikin(pts, 2) : pts });
    const c = cov.getContext('2d'), k = canvas.width / gdim()[0], sc = canvas.width / canvas.getBoundingClientRect().width;
    for (const [i, p] of wpoly.pts.entries()) { c.beginPath(); c.arc((p[0] + 0.5) * k, (p[1] + 0.5) * k, (i ? 5 : 6.5) * sc, 0, Math.PI * 2); c.fillStyle = i ? '#fff' : '#d4a24c'; c.fill(); c.strokeStyle = '#000'; c.lineWidth = 1.6 * sc; c.stroke(); }
  }
  function finishWPoly() {
    if (!wpoly) return;
    const w0 = wpoly; wpoly = null; drawLine(null);
    if (w0.pts.length >= 2) {
      pushUndo();
      const pts = (w0.pts.length > 2 ? chaikin(w0.pts, 3) : w0.pts).map(p => [+p[0].toFixed(2), +p[1].toFixed(2)]);
      if (w0.tool === 'river') ed.rivers.push({ pts, w: +memo.tool.riverW || 2.2 }); else ed.roads.push({ pts });
      changed();
    }
    drawControls();
  }
  // ---------- city: rivers & roads freehand ----------
  function drawFree(st) {
    clearCov();
    const c = cov.getContext('2d'), u = cu();
    c.setTransform(u, 0, 0, u, 0, 0); c.lineJoin = c.lineCap = 'round';
    c.beginPath(); st.pts.forEach((p, i) => i ? c.lineTo(...p) : c.moveTo(...p));
    const w = st.tool === 'river' ? ced.riverW * (+memo.ctool.riverW || 1) : ced.roadW;
    c.strokeStyle = 'rgba(0,0,0,.45)'; c.lineWidth = w + 4 / u; c.stroke();
    c.strokeStyle = st.tool === 'river' ? '#5aa2c4' : (memo.ctool.road || '#c2beb6'); c.lineWidth = w; c.stroke();
  }
  function finishFree(st) {
    clearCov();
    let pts = st.pts;
    if (pts.length < 2) { undoStack.pop(); return; }
    if (st.tool === 'road' && memo.ctool.roadSnap) {
      const tol = cityTol(22) + ced.roadW / 2;
      const a = snapToRoad(ced, pts[0], tol), b = snapToRoad(ced, pts[pts.length - 1], tol);
      pts = [...pts]; if (a) pts[0] = a; if (b) pts[pts.length - 1] = b;
    }
    if (st.tool === 'river') addCityRiver(ced, pts, ced.riverW * (+memo.ctool.riverW || 1));
    else { addCityRoad(ced, pts); if (memo.ctool.road) ced.roadColors[ced.roads.length - 1] = memo.ctool.road; }
    changed(); drawControls();
  }


  // ---------- right-click menu (select / deselect, quick tools) ----------
  function genMenu(ev) {
    if (!data) return;
    const items = [];
    if (!editing()) {
      items.push({ header: 'Map' }, { icon: '✏️', label: 'Edit this map', action: () => startEditing() });
    } else {
      const world = memo.mode === 'world', t = world ? memo.tool : memo.ctool;
      const ic = hitIcon(ev), line = pickBendLine(bPos(ev));
      items.push({ header: world ? 'World editor' : 'City editor' });
      if (ic && ic !== selIcon) items.push({ icon: '☑', label: `Select ${ICONS[ic.t]?.label || 'icon'}`, action: () => { t.tool = 'icon'; bendSel = null; selIcon = ic; drawControls(); redrawBend(); } });
      if (selIcon) items.push({ icon: '☐', label: 'Deselect icon', action: () => { selIcon = null; redrawBend(); drawControls(); } },
        { icon: '⇋', label: 'Flip icon', action: () => { pushUndo(); selIcon.flip = !selIcon.flip; iconsChanged(); } },
        { icon: '🗑', label: 'Remove icon', danger: true, action: () => { pushUndo(); const l = iconList(), i = l.indexOf(selIcon); if (i >= 0) l.splice(i, 1); selIcon = null; drawControls(); iconsChanged(); } });
      if (line && (!bendSel || bendSel.ref.type !== line.type || bendSel.ref.i !== line.i)) items.push({ icon: '〽️', label: `Edit this ${line.label.toLowerCase()}`, action: () => { t.tool = 'bend'; selIcon = null; bendSel = { ref: line, line: refLine(line), label: line.label }; drawControls(); redrawBend(); } });
      if (bendSel) items.push({ icon: '☐', label: `Deselect the ${bendSel.label.toLowerCase()}`, action: () => { bendSel = null; redrawBend(); drawControls(); } },
        { icon: '⌒', label: 'Straighten its bends', action: () => { pushUndo(); straighten(bendSel.line); applyBend(bendSel); changed(); redrawBend(); drawControls(); } });
      if (world && t.tool === 'town' && selTown >= 0) items.push({ icon: '☐', label: 'Deselect town', action: () => { selTown = -1; drawControls(); drawMark(); } });
      if (items.length > 1) items.push('-');
      const quick = world ? [['raise', '⬆️', 'Raise land'], ['river', '〰️', 'Draw river'], ['road', '🛣️', 'Draw road'], ['bend', '〽️', 'Edit & bend'], ['town', '🏘️', 'Towns'], ['label', '🏷️', 'Labels'], ['icon', '🐉', 'Map icons']]
        : [['bld-add', '🏠', 'Add buildings'], ['wall', '🧱', 'Draw wall'], ['road', '🛣️', 'Draw road'], ['river', '〰️', 'Draw river'], ['bend', '〽️', 'Edit & bend'], ['icon', '🐉', 'Map icons']];
      for (const [k, i, l] of quick) if (k !== t.tool) items.push({ icon: i, label: l, action: () => { t.tool = k; selIcon = null; bendSel = null; poly = null; wpoly = null; clearCov(); drawControls(); } });
      items.push('-');
      if (undoStack.length) items.push({ icon: '↶', label: 'Undo', hint: 'Ctrl+Z', action: undo });
      if (redoStack.length) items.push({ icon: '↷', label: 'Redo', hint: 'Ctrl+Y', action: redo });
    }
    items.push({ icon: '⤢', label: 'Fit the whole map', action: fit });
    if (editing()) items.push({ icon: '✓', label: 'Done editing', action: () => { wEdit = cEdit = false; poly = null; wpoly = null; selIcon = null; bendSel = null; clearCov(); cur.style.display = 'none'; drawControls(); } });
    contextMenu(ev.clientX, ev.clientY, items);
  }


  // ---------- buildings & sets (city) ----------
  let stampSeed = Math.floor(Math.random() * 1e6), stampHover = null;
  const stampOn = () => memo.mode === 'city' && cEdit && memo.ctool.tool === 'stamp';
  function drawStampGhost(at) {
    clearCov(); if (!at) return;
    const t = memo.ctool, lay = layoutOf(t.stamp, stampSeed); if (!lay) return;
    const T = transformer(ced, at, t.stampRot, t.stampScale), c = cov.getContext('2d'), u = cu(), lw = 1 / u;
    c.setTransform(u, 0, 0, u, 0, 0); c.lineJoin = c.lineCap = 'round';
    const path = (pts, close) => { c.beginPath(); pts.forEach((p, i) => i ? c.lineTo(...T(p)) : c.moveTo(...T(p))); if (close) c.closePath(); };
    for (const f of lay.fields) { path(f.poly, true); c.fillStyle = 'rgba(214,196,120,.35)'; c.fill(); }
    for (const pl of lay.plazas) { path(pl, true); c.fillStyle = 'rgba(255,248,225,.55)'; c.fill(); }
    for (const rd of lay.roads) { path(rd.pts); c.strokeStyle = 'rgba(0,0,0,.4)'; c.lineWidth = ced.roadW + 4 * lw; c.stroke(); c.strokeStyle = 'rgba(240,230,205,.9)'; c.lineWidth = ced.roadW; c.stroke(); }
    for (const w of lay.walls) { path(w.pts, w.closed); c.strokeStyle = 'rgba(60,50,40,.8)'; c.lineWidth = 6 * lw; c.setLineDash([10 * lw, 6 * lw]); c.stroke(); c.setLineDash([]); }
    for (const b of lay.buildings) { path(b.poly, true); c.fillStyle = b.color ? b.color : b.mat === 'stone' ? 'rgba(150,155,175,.85)' : 'rgba(212,162,76,.85)'; c.fill(); c.strokeStyle = '#1a1408'; c.lineWidth = 1.6 * lw; c.stroke(); }
    for (const [x, y, sz] of lay.trees) { const [px, py] = T([x, y]); c.beginPath(); c.arc(px, py, sz * T.U * 0.75, 0, Math.PI * 2); c.fillStyle = 'rgba(90,140,80,.7)'; c.fill(); }
    // a little arrow showing which way the front faces
    const a = T([0, 0]), b = T([0, 4]);
    c.beginPath(); c.moveTo(...a); c.lineTo(...b); c.strokeStyle = '#d4a24c'; c.lineWidth = 3 * lw; c.stroke();
  }
  function rotateStamp(dir) {
    const t = memo.ctool, step = Math.PI / 12;
    t.stampRot = dir === 0 ? 0 : t.stampRot + dir * step;
    const rv = document.getElementById('rotv'); if (rv) rv.textContent = Math.round(((t.stampRot * 180 / Math.PI) % 360 + 360) % 360) + '°';
    drawStampGhost(stampHover);
  }
  function stampDown(ev) {
    const p = cityPos(ev), t = memo.ctool, g = groupAt(ced, p);
    pushUndo();
    if (g) {
      // pick a placed piece up; it follows the cursor until it's let go
      const info = pickUpPiece(ced, g);
      if (info) {
        t.stamp = info.key; t.stampTab = SETS[info.key] ? 'sets' : 'buildings'; t.stampRot = info.rot; t.stampScale = info.scale; stampSeed = info.seed;
        stroke = { kind: 'stampdrag' }; changed(); drawControls(); drawStampGhost(p); return;
      }
    }
    placePiece(ced, t.stamp, stampSeed, p, t.stampRot, t.stampScale, { snap: t.stampSnap, labels: t.stampLabel });
    stampSeed = Math.floor(Math.random() * 1e6);
    changed(); drawControls();
  }

  let stroke = null;
  canvas.addEventListener('pointermove', ev => {
    if (!editing() || pan) return;
    const rc = canvas.getBoundingClientRect(), [lw] = lay();
    const showCur = memo.mode === 'world' ? BRUSH_TOOLS.includes(memo.tool.tool) : ['bld-add', 'bld-del', 'bld-paint', 'tree-add', 'tree-del'].includes(memo.ctool.tool);
    if (showCur) {
      const d = memo.mode === 'world' ? memo.tool.size * 2 / gdim()[0] * rc.width : memo.ctool.size * 2 * cu() / canvas.width * rc.width;
      const pr = pv.getBoundingClientRect();
      cur.style.width = cur.style.height = Math.max(4, d) + 'px';
      cur.style.left = (ev.clientX - pr.left) + 'px'; cur.style.top = (ev.clientY - pr.top) + 'px';
      cur.style.display = 'block';
    } else cur.style.display = 'none';
    if (stroke?.kind === 'bend') { bendMove(ev); return; }
    if (stampOn()) { stampHover = cityPos(ev); drawStampGhost(stampHover); return; }
    if (stroke?.kind === 'cfree') {
      const p = cityPos(ev), l = stroke.pts[stroke.pts.length - 1];
      if (Math.hypot(p[0] - l[0], p[1] - l[1]) >= cityTol(5)) { stroke.pts.push(p); drawFree(stroke); }
      return;
    }
    if (wpoly && memo.mode === 'world') { drawWPoly(gridPos(ev)); }
    if (stroke?.kind === 'icon') {
      if (!stroke.moved && Math.hypot(ev.clientX - stroke.sx, ev.clientY - stroke.sy) < 3) return;
      stroke.moved = true;
      const [mx, my] = iconPos(ev); stroke.ic.x = +(mx + stroke.dx).toFixed(2); stroke.ic.y = +(my + stroke.dy).toFixed(2);
      drawIconDrag(stroke.ic); return;
    }
    if (!stroke && iconTool().tool === 'icon') { drawIconGhost(ev); return; }
    if (memo.mode === 'city') {
      if (poly) { const [hp, sn] = roadPoint(cityPos(ev)); drawPoly(hp, sn); }
      if (stroke?.kind === 'cbrush') {
        const [x, y] = cityPos(ev), step = Math.max(6, memo.ctool.size * 0.35);
        if (Math.hypot(x - stroke.x, y - stroke.y) >= step) { if (cityDab(x, y)) stroke.dirty = true; stroke.x = x; stroke.y = y; }
      }
      return;
    }
    if (!stroke) return;
    const t = memo.tool;
    const [gx, gy] = gridPos(ev);
    if (stroke.kind === 'brush') {
      const dist = Math.hypot(gx - stroke.x, gy - stroke.y), step = t.tool === 'dry' ? Math.max(0.12, t.size * 0.3) : Math.max(0.6, t.size * 0.25);
      for (let s2 = step; s2 <= dist; s2 += step) {
        const f = s2 / dist;
        dab(stroke.x + (gx - stroke.x) * f, stroke.y + (gy - stroke.y) * f);
      }
      if (dist >= step) { stroke.x = gx; stroke.y = gy; if (t.tool !== 'dry') drawEditPreview(ed, ov, data?.gen); }
    } else if (stroke.kind === 'line') {
      const l = stroke.pts[stroke.pts.length - 1];
      if (Math.hypot(gx - l[0], gy - l[1]) >= 0.7) { stroke.pts.push([+gx.toFixed(2), +gy.toFixed(2)]); drawLine(stroke); }
    } else if (stroke.kind === 'town') {
      if (!stroke.moved && Math.hypot(gx - stroke.x, gy - stroke.y) < 0.8) return;
      if (!stroke.moved) { pushUndo(); stroke.moved = true; }
      const [GW, GH] = gdim();
      const tw = ed.towns[stroke.i]; tw.gx = Math.max(0, Math.min(GW - 1, gx)); tw.gy = Math.max(0, Math.min(GH - 1, gy));
      drawMark();
    }
  });
  canvas.addEventListener('pointerleave', () => { cur.style.display = 'none'; if (iconTool().tool === 'icon' && !stroke) { clearCov(); drawIconSel(); } });
  const dab = (gx, gy) => {
    const t = memo.tool;
    applyBrush(ed, t.tool, gx, gy, t.size, t.strength, t.tool === 'biome' ? +t.biome : t.tool === 'realm' ? +t.realm : 0);
  };
  const cityDab = (x, y) => {
    const t = memo.ctool;
    const ok = cityBrush(ced, t.tool, x, y, t.size, t.roof || null, Math.random, t.tool === 'bld-add' && t.uniform ? { uniform: true, origin: stroke?.origin || [x, y], angle: stroke?.angle } : {});
    if (ok) { const c = cov.getContext('2d'), u = cu(); c.setTransform(u, 0, 0, u, 0, 0); c.beginPath(); c.arc(x, y, t.size, 0, Math.PI * 2); c.fillStyle = t.tool.endsWith('del') ? 'rgba(255,80,60,.18)' : 'rgba(255,255,255,.18)'; c.fill(); }
    return ok;
  };
  canvas.addEventListener('pointerdown', ev => {
    if (!editing() || ev.button !== 0 || spaceDown) return;
    ev.preventDefault();
    canvas.setPointerCapture(ev.pointerId);
    if (memo.mode === 'city') {
      const t = memo.ctool, p = cityPos(ev);
      if (t.tool === 'icon') { iconDown(ev); return; }
      if (t.tool === 'stamp') { stampDown(ev); return; }
      if (t.tool === 'bend') { bendDown(ev); return; }
      if ((t.tool === 'river' || t.tool === 'road') && memo.lineMode === 'free' && !poly) {
        pushUndo();
        const [q] = roadPoint(p);
        stroke = { kind: 'cfree', tool: t.tool, pts: [q] };
        return;
      }
      if (POLY_TOOLS.includes(t.tool)) {
        if (!poly) poly = [];
        if (polyClosed() && poly.length > 2 && Math.hypot(p[0] - poly[0][0], p[1] - poly[0][1]) < cityTol(24)) { finishPoly(); return; }
        const [q] = roadPoint(p);
        const last = poly[poly.length - 1];
        if (!last || Math.hypot(q[0] - last[0], q[1] - last[1]) > 4) poly.push(q);
        drawPoly(); if (poly.length === 1) drawControls();
        return;
      }
      if (t.tool === 'wall-del') {
        const i = nearestWall(ced, p, cityTol(18) + 8);
        if (i == null) { toast('Click right on a wall'); return; }
        pushUndo(); removeCityWall(ced, i); drawControls(); changed(); return;
      }
      if (t.tool === 'water-del') {
        const w = nearestWater(ced, p, cityTol(14));
        if (!w) { toast('Click right on a river or lake'); return; }
        pushUndo(); removeCityWater(ced, w); drawControls(); changed(); return;
      }
      if (t.tool === 'road-paint' || t.tool === 'road-del') {
        const tol = cityTol(18);
        const i = nearestRoad(ced, p, tol + ced.roadW / 2);
        if (i < 0) { toast('Click right on a road'); return; }
        pushUndo();
        if (t.tool === 'road-del') removeCityRoad(ced, i); else ced.roadColors[i] = t.road || null;
        drawControls(); changed(); return;
      }
      pushUndo();
      drawPoly();
      stroke = { kind: 'cbrush', x: p[0], y: p[1], origin: p, angle: streetAngle(ced, p) };
      stroke.dirty = cityDab(p[0], p[1]);
      return;
    }
    const [gx, gy] = gridPos(ev), t = memo.tool;
    const tolG = 12 / canvas.getBoundingClientRect().width * gdim()[0] + 0.6;
    if ((t.tool === 'river' || t.tool === 'road') && memo.lineMode === 'points') {
      if (!wpoly) wpoly = { tool: t.tool, pts: [] };
      const last = wpoly.pts[wpoly.pts.length - 1];
      if (!last || Math.hypot(gx - last[0], gy - last[1]) > 0.3) wpoly.pts.push([gx, gy]);
      drawWPoly(); if (wpoly.pts.length === 1) drawControls();
      return;
    }
    if (t.tool === 'river' || t.tool === 'road') { stroke = { kind: 'line', tool: t.tool, pts: [[+gx.toFixed(2), +gy.toFixed(2)]] }; drawLine(stroke); return; }
    if (t.tool === 'erase') {
      const near = (list) => list.findIndex(l => l.pts.some((p, j) => j && segD([gx, gy], l.pts[j - 1], p) < tolG));
      let i = near(ed.rivers);
      if (i >= 0) { pushUndo(); ed.rivers.splice(i, 1); drawControls(); changed(); return; }
      i = near(ed.roads);
      if (i >= 0) { pushUndo(); ed.roads.splice(i, 1); drawControls(); changed(); return; }
      toast('Click right on a river or road you drew'); return;
    }
    if (t.tool === 'label') { labelClick(gx, gy, tolG * 2.5); return; }
    if (t.tool === 'icon') { iconDown(ev); return; }
    if (t.tool === 'bend') { bendDown(ev); return; }
    if (t.tool === 'town') {
      const rc = canvas.getBoundingClientRect();
      const i = nearestTown(gx, gy, 14 / rc.width * gdim()[0] + 0.8);
      if (i >= 0) { selTown = i; stroke = { kind: 'town', i, x: gx, y: gy, moved: false }; drawControls(); return; }
      const c = Math.round(gy) * gdim()[0] + Math.round(gx);
      if (ed.h[c] < ed.sea) { toast('Towns go on land — click somewhere on the land'); return; }
      pushUndo();
      const r = rng(Math.random().toString(36)), names = new Set(ed.towns.map(x => x.name));
      let nm, guard = 0; do { nm = styled(() => placeName(r)); } while (names.has(nm) && ++guard < 40);
      ed.towns.push({ gx, gy, name: nm, capital: false });
      selTown = ed.towns.length - 1;
      drawControls(); changed();
      return;
    }
    pushUndo();
    stroke = { kind: 'brush', x: gx, y: gy };
    dab(gx, gy);
    drawEditPreview(ed, ov, data?.gen);
    ov.classList.add('on');
  });
  canvas.addEventListener('dblclick', ev => { if (editing() && wpoly) { ev.preventDefault(); finishWPoly(); return; } if (editing() && bendTool()) { ev.preventDefault(); bendDbl(ev); return; } if (memo.mode === 'city' && cEdit && poly) { ev.preventDefault(); finishPoly(); } });
  const endStroke = () => {
    if (!stroke) return;
    const s0 = stroke; stroke = null;
    if (s0.kind === 'bend') { stroke = s0; bendUp(); return; }
    if (s0.kind === 'cfree') { finishFree(s0); return; }
    if (s0.kind === 'stampdrag') { const t = memo.ctool; placePiece(ced, t.stamp, stampSeed, stampHover || [ced.W / 2, ced.H / 2], t.stampRot, t.stampScale, { snap: t.stampSnap, labels: t.stampLabel }); stampSeed = Math.floor(Math.random() * 1e6); changed(); drawControls(); return; }
    if (s0.kind === 'icon') {
      iconList().push(s0.ic);
      if (!s0.moved) undoStack.pop();
      iconsChanged(); drawControls(); return;
    }
    if (s0.kind === 'cbrush') { if (s0.dirty) { drawControls(); changed(); } else { undoStack.pop(); drawPoly(); } return; }
    if (s0.kind === 'line') {
      drawLine(null);
      if (s0.pts.length < 2) return;
      pushUndo();
      if (s0.tool === 'river') ed.rivers.push({ pts: s0.pts, w: +memo.tool.riverW || 2.2 });
      else ed.roads.push({ pts: s0.pts });
      drawControls(); changed(); return;
    }
    if (s0.kind === 'brush' || s0.moved) { drawControls(); changed(); }
  };
  // world: preview of a river or road being drawn
  function drawLine(st) {
    cov.width = canvas.width || 2400; cov.height = canvas.height || 1500;
    const c = cov.getContext('2d');
    c.clearRect(0, 0, cov.width, cov.height);
    if (!st || st.pts.length < 1) return;
    const cs = canvas.width / gdim()[0], sc = canvas.width / canvas.getBoundingClientRect().width;
    c.lineJoin = c.lineCap = 'round';
    c.beginPath(); st.pts.forEach(([x, y], i) => i ? c.lineTo((x + 0.5) * cs, (y + 0.5) * cs) : c.moveTo((x + 0.5) * cs, (y + 0.5) * cs));
    c.strokeStyle = 'rgba(255,255,255,.8)'; c.lineWidth = 5 * sc; c.stroke();
    c.strokeStyle = st.tool === 'river' ? 'rgb(60,120,190)' : 'rgb(170,100,50)'; c.lineWidth = 2.5 * sc; c.stroke();
  }
  const segD = (p, a, b) => { const vx = b[0] - a[0], vy = b[1] - a[1], L = vx * vx + vy * vy || 1; const t = Math.max(0, Math.min(1, ((p[0] - a[0]) * vx + (p[1] - a[1]) * vy) / L)); return Math.hypot(p[0] - a[0] - vx * t, p[1] - a[1] - vy * t); };
  // labels: rename what's there, or place a new one
  async function labelClick(gx, gy, tol) {
    const g = data.gen;
    let best = null, bd = tol;
    for (const rl of g.realms) { const d = Math.hypot(rl.anchor[0] - gx, rl.anchor[1] - gy); if (d < bd) { bd = d; best = { realm: rl }; } }
    for (const lb of g.regionLabels) { const d = Math.hypot(lb.pos[0] - gx, lb.pos[1] - gy); if (d < bd) { bd = d; best = { label: lb }; } }
    if (best?.realm) {
      const er = ed.realms.find(x => x.id === best.realm.rid);
      const v = await promptDialog('Rename this realm', er?.name || best.realm.name);
      if (v && er) { pushUndo(); er.name = v; drawControls(); changed(); }
      return;
    }
    if (best?.label) {
      const lb = best.label;
      const v = await promptDialogBlank(`Rename this label (leave blank to hide it)`, lb.name);
      if (v === null) return;
      pushUndo();
      if (lb.key.startsWith('c:')) { const id = lb.key.slice(2); if (v) ed.labels.find(x => x.id === id).text = v; else ed.labels = ed.labels.filter(x => x.id !== id); }
      else ed.labelNames[lb.key] = v;
      changed(); return;
    }
    const v = await promptDialog('New label', '', 'e.g. The Shattered Isles');
    if (!v) return;
    pushUndo();
    ed.labels.push({ id: uid(), x: +gx.toFixed(2), y: +gy.toFixed(2), text: v, size: +memo.tool.labelSize || 1 });
    changed();
  }
  // like promptDialog, but an empty answer is allowed (null only on Cancel)
  function promptDialogBlank(title, value) {
    return new Promise(resolve => {
      openModal(`<h2>${esc(title)}</h2><input id="pdb" value="${esc(value)}">
        <div class="modal-actions"><button data-a="no">Cancel</button><button class="primary" data-a="yes">OK</button></div>`, m => {
        const input = m.querySelector('#pdb');
        const done = ok => { const v = input.value.trim(); closeModal(); resolve(ok ? v : null); };
        m.addEventListener('click', e => { if (e.target.dataset.a) done(e.target.dataset.a === 'yes'); });
        input.addEventListener('keydown', e => { if (e.key === 'Enter') done(true); if (e.key === 'Escape') done(false); });
        setTimeout(() => input.select(), 30);
      });
    });
  }
  canvas.addEventListener('pointerup', endStroke);
  canvas.addEventListener('pointercancel', endStroke);
  const onResize = () => { if (view.fitted) fit(); drawMark(); };
  window.addEventListener('resize', onResize);
  const typing = ev => ev.target.matches?.('input,textarea,select');
  const onKey = ev => {
    if (ev.code === 'Space' && !typing(ev)) { if (!spaceDown) { spaceDown = true; pv.classList.add('space-pan'); } ev.preventDefault(); return; }
    if (!editing() || typing(ev)) return;
    if (poly && ev.key === 'Enter') { ev.preventDefault(); finishPoly(); return; }
    if (wpoly && ev.key === 'Enter') { ev.preventDefault(); finishWPoly(); return; }
    if (wpoly && ev.key === 'Escape') { ev.preventDefault(); ev.stopImmediatePropagation(); wpoly = null; drawLine(null); drawControls(); return; }
    if (selIcon && (ev.key === 'Delete' || ev.key === 'Backspace')) { ev.preventDefault(); pushUndo(); const l = iconList(), i = l.indexOf(selIcon); if (i >= 0) l.splice(i, 1); selIcon = null; drawControls(); iconsChanged(); return; }
    if (bendSel && ev.key === 'Escape') { bendSel = null; redrawBend(); drawControls(); return; }
    if (selIcon && ev.key === 'Escape') { selIcon = null; drawPoly(); drawControls(); return; }
    if (poly && ev.key === 'Escape') { ev.preventDefault(); ev.stopImmediatePropagation(); poly = null; drawPoly(); drawControls(); return; }
    if (stampOn() && !ev.ctrlKey && !ev.metaKey && !ev.altKey && /^[ad]$/i.test(ev.key)) { ev.preventDefault(); ev.stopImmediatePropagation(); rotateStamp(ev.key.toLowerCase() === 'a' ? -1 : 1); return; }
    if (!(ev.ctrlKey || ev.metaKey) || ev.altKey) return;
    const k = ev.key.toLowerCase();
    if (k === 'z' && !ev.shiftKey) { ev.preventDefault(); ev.stopImmediatePropagation(); undo(); }
    else if (k === 'y' || (k === 'z' && ev.shiftKey)) { ev.preventDefault(); ev.stopImmediatePropagation(); redo(); }
  };
  const onKeyUp = ev => { if (ev.code === 'Space') { spaceDown = false; pv.classList.remove('space-pan'); } };
  window.addEventListener('keydown', onKey, true);
  window.addEventListener('keyup', onKeyUp, true);

  // ---------- controls ----------
  let nameUndoArmed = true;
  let sizeUndoArmed = true;
  ctl.addEventListener('input', e => {
    if (e.target.dataset.ref) { memo.refOp = memo.refOp || { orig: 0, trace: 0 }; memo.refOp[e.target.dataset.ref] = +e.target.value; const v = ctl.querySelector('#' + e.target.id + '-v'); if (v) v.textContent = pct(+e.target.value); applyRefs(); return; }
    const t = e.target;
    if (t.dataset.layer) return;
    if (t.dataset.bw && bendSel) { const v = +t.value, val = t.previousElementSibling?.querySelector('.val'); if (val) val.textContent = v.toFixed(+t.step < 1 ? 1 : 0) + (t.dataset.bw === 'k' ? '×' : ''); setWidth(t.dataset.bw, v); return; }
    if (t.id === 'ic-size') {
      const v = +t.value, val = t.previousElementSibling?.querySelector?.('.val'); if (val) val.textContent = v.toFixed(1) + '×';
      iconTool().iconSize = v;
      if (selIcon) { if (sizeUndoArmed) { pushUndo(); sizeUndoArmed = false; } selIcon.s = +(iconBase() * v).toFixed(2); iconsChanged(); }
      return;
    }
    if (editing()) {
      if (t.dataset.t || t.dataset.ct) {
        const key = t.dataset.t || t.dataset.ct, tool = t.dataset.t ? memo.tool : memo.ctool;
        tool[key] = t.dataset.log != null ? sliderToSize(+t.value) : t.type === 'range' ? +t.value : t.value;
        const val = t.previousElementSibling?.querySelector?.('.val');
        if (val) val.textContent = key === 'strength' ? Math.round(+t.value * 100) + '%' : t.dataset.log != null ? fmtSize(tool[key]) : t.value;
        return;
      }
      if (t.id === 'c-roof') { memo.ctool.roof = t.value; ctl.querySelectorAll('[data-roof]').forEach(x => x.classList.remove('on')); return; }
      if (t.id === 'c-road') { memo.ctool.road = t.value; ctl.querySelectorAll('[data-road]').forEach(x => x.classList.remove('on')); return; }
      if (t.id === 'tw-name' && selTown >= 0) { if (nameUndoArmed) { pushUndo(); nameUndoArmed = false; } ed.towns[selTown].name = t.value; changed(); return; }
      if (t.dataset.rn != null) { const rl = ed.realms.find(x => x.id === +t.dataset.rn); if (rl) { rl.name = t.value; changed(); } return; }
      if (t.dataset.rc != null) { const rl = ed.realms.find(x => x.id === +t.dataset.rc); if (rl) { rl.color = t.value; changed(); } return; }
      return;
    }
    const k = t.dataset.k; if (!k) return;
    const o = memo[memo.mode];
    const hasEdits = memo.mode === 'world' ? ed : ced;
    if (hasEdits && k !== 'name') {
      if (!confirm('Changing this starts a fresh map and throws away your hand edits. Continue?')) { drawControls(); return; }
      discardEdits();
      if (t.type === 'checkbox') o[k] = t.checked; else o[k] = t.dataset.num != null ? +t.value : t.value;
      drawControls();
    }
    if (t.type === 'checkbox') o[k] = t.checked;
    else o[k] = t.dataset.num != null ? +t.value : t.value;
    if (k === 'name' && ced) ced.o.name = t.value;
    if (k === 'size' && memo.mode === 'world' || k === 'extent') {
      const pr = (memo.mode === 'world' ? WORLD_SIZES : CITY_EXTENTS).find(x => x[0] === t.value);
      if (pr && pr[2]) { o.mapW = pr[2]; o.mapH = pr[3]; }
      else if (!o.mapW) { o.mapW = memo.mode === 'world' ? 1200 : 1.5; o.mapH = memo.mode === 'world' ? 750 : 1.2; }
      view.fitted = true; drawControls();
    }
    if ((k === 'mapW' || k === 'mapH') && !(o[k] > 0)) return;
    if (k === 'mapW' || k === 'mapH') view.fitted = true;
    if (k === 'name') drawFurniture();
    const val = t.previousElementSibling?.querySelector?.('.val');
    if (val && k === 'land') val.textContent = Math.round(o.land * 100) + '% land';
    if (val && k === 'rivers') val.textContent = o.rivers < 0.3 ? 'Few' : o.rivers < 0.7 ? 'Some' : 'Many';
    schedule(t.type === 'range' || t.type === 'text' || t.type === 'number' ? 450 : 50);
  });
  ctl.addEventListener('change', e => {
    const t = e.target;
    if (t.dataset.layer) { memo.world.layers = { ...(memo.world.layers || {}), [t.dataset.layer]: t.checked }; regen(); return; }
    if (t.dataset.t === 'riverW' || t.dataset.t === 'labelSize') { memo.tool[t.dataset.t] = +t.value; return; }
    if (!editing()) return;
    if (t.id === 'tw-cap' && selTown >= 0) { pushUndo(); makeCapital(ed.towns[selTown], t.checked); drawControls(); changed(); }
    if (t.dataset.t === 'biome' || t.dataset.t === 'realm') memo.tool[t.dataset.t] = +t.value;
    if (t.id === 'c-roof' || t.id === 'c-road') drawControls();
  });
  ctl.addEventListener('change', e => { if (e.target.id === 'st-snap') memo.ctool.stampSnap = e.target.checked; if (e.target.id === 'st-label') memo.ctool.stampLabel = e.target.checked; if (e.target.id === 'ic-size') sizeUndoArmed = true; if (e.target.dataset.bw) widthUndoArmed = true; });
  ctl.addEventListener('focusin', e => { if (e.target.id === 'tw-name') nameUndoArmed = true; });
  ctl.addEventListener('click', e => {
    const sm = e.target.closest('.atlas > summary'); if (sm) { memo.atlasShut = sm.parentElement.open; return; }
    const b = e.target.closest('button'); if (!b) return;
    const o = memo[memo.mode];
    if (b.dataset.tool) { selIcon = null; bendSel = null; wpoly = null; clearCov(); memo.tool.tool = b.dataset.tool; if (b.dataset.tool !== 'town') selTown = -1; if (b.dataset.tool === 'realm' && +memo.tool.realm === -2 && ed.realms[0]) memo.tool.realm = ed.realms[0].id; drawControls(); }
    else if (b.dataset.ctool) { selIcon = null; bendSel = null; poly = null; memo.ctool.tool = b.dataset.ctool; drawPoly(); drawControls(); }
    else if (b.dataset.stab) { memo.ctool.stampTab = b.dataset.stab; const list = b.dataset.stab === 'sets' ? SETS : BUILDINGS; if (!list[memo.ctool.stamp]) memo.ctool.stamp = Object.keys(list)[0]; drawControls(); }
    else if (b.dataset.stamp) { memo.ctool.stamp = b.dataset.stamp; stampSeed = Math.floor(Math.random() * 1e6); drawControls(); }
    else if (b.dataset.rot != null) rotateStamp(+b.dataset.rot);
    else if (b.id === 'st-reroll') { stampSeed = Math.floor(Math.random() * 1e6); drawStampGhost(stampHover); }
    else if (b.dataset.lmode) { memo.lineMode = b.dataset.lmode; poly = null; wpoly = null; drawPoly(); drawControls(); }
    else if (b.dataset.wriver) { memo.tool.riverW = +b.dataset.wriver; drawControls(); }
    else if (b.id === 'w-finish') finishWPoly();
    else if (b.id === 'w-cancel') { wpoly = null; drawLine(null); drawControls(); }
    else if (b.dataset.seg) { const k = b.dataset.seg, v = b.dataset.v; memo.ctool[k] = k === 'riverW' ? +v : v === '1'; if (poly && k === 'wallClosed') drawPoly(); drawControls(); }
    else if (b.dataset.ilook != null) { const v = b.dataset.ilook; iconTool().iconLook = v; if (selIcon) { pushUndo(); if (v) selIcon.look = v; else delete selIcon.look; iconsChanged(); } drawControls(); }
    else if (b.dataset.icon) { iconTool().icon = b.dataset.icon; selIcon = null; drawPoly(); drawControls(); }
    else if (b.id === 'bd-straight' && bendSel) { pushUndo(); straighten(bendSel.line); applyBend(bendSel); changed(); redrawBend(); drawControls(); }
    else if (b.id === 'bd-done') { bendSel = null; redrawBend(); drawControls(); }
    else if (b.id === 'ic-flip' && selIcon) { pushUndo(); selIcon.flip = !selIcon.flip; iconsChanged(); }
    else if (b.id === 'ic-del' && selIcon) { pushUndo(); const l = iconList(), i = l.indexOf(selIcon); if (i >= 0) l.splice(i, 1); selIcon = null; drawControls(); iconsChanged(); }
    else if (b.dataset.roof != null) { memo.ctool.roof = b.dataset.roof; drawControls(); }
    else if (b.dataset.road != null) { memo.ctool.road = b.dataset.road; drawControls(); }
    else if (b.id === 'c-allroads') { pushUndo(); ced.roadColors = ced.roads.map(() => memo.ctool.road || null); changed(); }
    else if (b.id === 'c-finish') finishPoly();
    else if (b.id === 'c-cancel') { poly = null; drawPoly(); drawControls(); }
    else if (b.dataset.style) { o.style = b.dataset.style; if (ced && memo.mode === 'city') ced.o = { ...ced.o, style: o.style }; drawControls(); regen(); }
    else if (b.id === 'startedit') startEditing();
    else if (b.id === 'tpl') templateDialog();
    else if (b.id === 'globe') { if (data?.mode === 'world') openGlobe(worldTexture(data.gen, memo.world.style, memo.world.layers), memo.world.name || 'World'); }
    else if (b.id === 'rg-names') {
      pushUndo();
      const r = rng(Math.random().toString(36)), used = new Set();
      ed.nameSeed = Math.random().toString(36).slice(2, 7); ed.labelNames = {};
      for (const tw of ed.towns) { let nm, guard = 0; do { nm = styled(() => placeName(r)); } while (used.has(nm) && ++guard < 40); used.add(nm); tw.name = nm; }
      for (const rl of ed.realms) rl.name = styled(() => realmName(r, realmBase(r)));
      drawControls(); changed();
    }
    else if (b.id === 'rg-borders') { pushUndo(); ed.realmPaint.fill(-2); changed(); }
    else if (b.id === 'rg-towns') { pushUndo(); ed.towns = null; ed.realms = null; ed.realmPaint.fill(-2); ed.townSeed = Math.random().toString(36).slice(2, 7); selTown = -1; changed(); setTimeout(drawControls, 900); }
    else if (b.id === 'rg-roads') { pushUndo(); ed.noRoads = !ed.noRoads; drawControls(); changed(); }
    else if (b.id === 'enddone') { wEdit = cEdit = false; poly = null; drawPoly(); cur.style.display = 'none'; drawControls(); }
    else if (b.id === 'undo') undo();
    else if (b.id === 'redo') redo();
    else if (b.id === 'reset') { if (confirm('Throw away every hand edit and go back to the generated map?')) { discardEdits(); drawControls(); regen(true); } }
    else if (b.id === 'tw-done') { selTown = -1; drawControls(); }
    else if (b.id === 'vw-open') openViewMenu(b);
    else if (b.id === 'vw-world') viewTo.world();
    else if (b.dataset.atlas) leaveTo(b.dataset.atlas);
    else if (b.dataset.gtab) { if (b.dataset.gtab === 'edit') { if (!editing()) startEditing(); } else if (editing()) { wEdit = cEdit = false; poly = null; drawPoly(); cur.style.display = 'none'; drawControls(); } }
    else if (b.dataset.cv === 'open') leaveTo(`#/map/${b.dataset.map}`);
    else if (b.dataset.cv === 'edit') leaveTo(`#/generate?edit=${b.dataset.map}`);
    else if (b.dataset.cv === 'gen') { const tw = ed.towns[selTown]; leaveTo(`#/generate?mode=city&name=${encodeURIComponent(tw?.name || '')}&parent=${editMapId}&pin=${b.dataset.pin}`); }
    else if (b.id === 'tw-del' && selTown >= 0) { pushUndo(); makeCapital(ed.towns[selTown], false); ed.towns.splice(selTown, 1); selTown = -1; drawControls(); changed(); }
    else if (b.dataset.mode) {
      if (b.dataset.mode === memo.mode) return;
      const hasEdits = memo.mode === 'world' ? ed : ced;
      if (hasEdits && !confirm(`Switching to a ${b.dataset.mode} map throws away your hand edits to this ${memo.mode} map. Continue?`)) return;
      discardEdits();
      memo.mode = b.dataset.mode; view.fitted = true; drawControls(); regen();
    }
    else if (b.dataset.size) {
      if (ced && !confirm('This starts a fresh map and throws away your hand edits. Continue?')) return;
      if (ced) discardEdits();
      o.size = b.dataset.size; if (o.size === 'village') { o.walls = false; o.castle = false; } drawControls(); regen();
    }
    else if (b.dataset.cstyle || b.id === 'c-layout') {
      if (ed && !confirm('This reshapes the continents and throws away your hand edits. Continue?')) return;
      if (ed) discardEdits();
      if (b.dataset.cstyle) o.contStyle = b.dataset.cstyle; else o.contSeed = Math.random().toString(36).slice(2, 8);
      drawControls(); regen();
    }
    else if (b.id === 'reroll' || b.id === 'newmap') {
      const hasEdits = memo.mode === 'world' ? ed : ced;
      if (hasEdits && !confirm('This starts a fresh map and throws away your hand edits. Continue?')) return;
      discardEdits();
      o.seed = randomSeed();
      if (b.id === 'newmap') {
        const rr = rng(o.seed + ':opts');
        if (memo.mode === 'world') { o.shape = rr.pick(['continent', 'large', 'twin', 'archipelago', 'coast']); o.land = +rr.range(0.32, 0.55).toFixed(2); o.realms = rr.int(2, 6); o.towns = rr.int(10, 24); }
        else { o.name = placeName(rr); o.coast = rr.chance(0.4); o.river = rr.chance(0.7); }
      }
      drawControls(); regen();
    } else if (b.id === 'save') saveDialog();
    else if (b.id === 'shot') takeSnapshot();
  });

  // ---------- snapshots: exactly what's inside the frame, saved as a picture on the map ----------
  async function takeSnapshot() {
    if (!data?.gen || busy) return;
    const pr = pv.getBoundingClientRect(), cr = canvas.getBoundingClientRect();
    const scr = cr.width / canvas.width;
    const out = document.createElement('canvas');
    const f = Math.min(2, 2600 / pr.width);
    out.width = Math.round(pr.width * f); out.height = Math.round(pr.height * f);
    const ctx = out.getContext('2d');
    ctx.fillStyle = getComputedStyle(pv).backgroundColor || frameStyle().back; ctx.fillRect(0, 0, out.width, out.height);
    const v = visibleRect();
    toast('Taking snapshot…');
    await new Promise(r => setTimeout(r, 20));
    if (v.x1 > v.x0 && v.y1 > v.y0) {
      const s = scr * f, view = { x: v.x0, y: v.y0, w: v.x1 - v.x0, h: v.y1 - v.y0, s };
      const tmp = document.createElement('canvas');
      if (memo.mode === 'world') renderWorld(data.gen, tmp, memo.world.style, { view, furniture: false, layers: memo.world.layers });
      else renderCity(data.gen, tmp, memo.city.style, { view, furniture: false });
      ctx.drawImage(tmp, (cr.left - pr.left + v.x0 * scr) * f, (cr.top - pr.top + v.y0 * scr) * f);
    }
    paintFurniture(ctx, out.width, out.height, f, scr * f);
    const n = (getMap(editMapId)?.shots?.length || 0) + pendingShots.length + 1;
    const name = await promptDialog('Name this snapshot', `${memo[memo.mode].name || 'Map'} — view ${n}`);
    if (name === null) return;
    const pic = await A.storeImage(out, { quality: 0.9 });
    const shot = { id: uid(), name: name || `View ${n}`, image: pic.ref, w: pic.w, h: pic.h, caption: '', created: Date.now() };
    const m = editMapId && getMap(editMapId);
    if (m) { (m.shots = m.shots || []).push(shot); save(); toast(`Snapshot attached to ${m.name} — open its 📁 folder on the Maps page`); }
    else { pendingShots.push(shot); toast('Snapshot taken — it’ll be attached when you save this map'); drawControls(); }
  }

  // ---------- landmass templates (like Azgaar's heightmap picker) ----------
  function templateDialog() {
    const o = memo.world;
    openModal(`<h2>Landmass templates</h2><p class="small muted" style="margin-top:-6px">Previews use your current seed. Pick one to start a fresh map.</p>
      <div class="tpl-grid">${SHAPES.map(([k, l]) => `<button class="tpl ${o.shape === k ? 'on' : ''}" data-shape="${k}"><canvas width="120" height="76"></canvas><span>${l}</span></button>`).join('')}</div>
      <div class="row" style="margin-top:12px;gap:8px;flex-wrap:wrap">
        <button id="tpl-import">📥 Import heightmap image…</button><button id="tpl-reseed">🎲 New seed</button>
        <span class="small muted" style="flex:1">Any greyscale picture works — light is high ground, dark is sea floor. Real-world heightmaps from the web are perfect.</span>
      </div>
      <div class="modal-actions"><button data-a="no">Close</button></div>`, m => {
      m.closest('.modal')?.classList.add('wide');
      const paint = () => [...m.querySelectorAll('[data-shape]')].forEach((btn, i) => setTimeout(() => {
        try { btn.querySelector('canvas').getContext('2d').drawImage(shapePreview({ ...o, shape: btn.dataset.shape }), 0, 0); } catch (e) { console.error(e); }
      }, i * 15));
      paint();
      m.addEventListener('click', async ev => {
        const b = ev.target.closest('button'); if (!b) return;
        if (b.dataset.a) { closeModal(); return; }
        if (b.id === 'tpl-reseed') { o.seed = randomSeed(); paint(); return; }
        if (b.id === 'tpl-import') { closeModal(); importHeightmap(); return; }
        if (b.dataset.shape) {
          if (ed && !confirm('This starts a fresh map and throws away your hand edits. Continue?')) return;
          if (ed) discardEdits();
          o.shape = b.dataset.shape; closeModal(); view.fitted = true; drawControls(); regen();
        }
      });
    });
  }
  async function importHeightmap() {
    const f = await pickFile('image/*');
    if (!f) return;
    if (ed && !confirm('Importing starts a fresh map and throws away your hand edits. Continue?')) return;
    const img = new Image();
    img.onload = () => {
      discardEdits();
      const o = memo.world;
      // match the map's shape to the picture
      if (o.size !== 'custom' || !o.mapW) { const ar = img.width / img.height; o.size = 'custom'; o.mapH = o.mapH || 750; o.mapW = Math.round(o.mapH * ar); }
      o.shape = 'import';
      ed = heightsFromImage(img, o); edVersion++; lastKey = '';
      view.fitted = true; drawControls(); regen();
      toast('Heightmap imported — use ✏️ Edit this map to keep shaping it');
    };
    img.onerror = () => toast('Couldn’t read that picture');
    img.src = URL.createObjectURL(f);
  }

  function saveDialog() {
    if (busy || !data) return;
    const mode = data.mode, o = memo[mode];
    const maps = W().maps;
    const isWorld = mode === 'world';
    const existing = editMapId ? getMap(editMapId) : null;
    openModal(`<h2>Save map</h2>
      ${existing ? `<div class="seg" id="smode" style="margin-bottom:8px"><button data-sm="update" class="on">Update “${esc(existing.name)}”</button><button data-sm="new">Save as a new map</button></div>` : ''}
      <label>Map name</label><input id="sn" value="${esc(existing?.name || o.name || (isWorld ? 'World map' : 'City map'))}">
      ${memo.traceFrom && isWorld ? `<p class="small muted" style="margin:6px 0">Saved as the map layer of <b>${esc(getMap(memo.traceFrom.mapId)?.name || 'your picture')}</b>, lined up with its pins.</p>` : ''}
      <label class="check"><input type="checkbox" id="spins" ${memo.traceFrom ? '' : 'checked'}> Add pins for ${isWorld ? 'every town and capital' : 'landmarks and districts'}</label>
      <label class="check"><input type="checkbox" id="sent" ${isWorld && !memo.traceFrom ? 'checked' : ''}> Create Encyclopaedia entries ${isWorld ? '(realms and towns as Locations, towns inside their realm)' : '(landmarks & districts as Locations)'}</label>
      ${isWorld ? `<label>This map is of</label>
      <select id="splace"><option value="">— not set —</option><option value="__new">＋ A new planet entry (named after the map)</option>${[['Planets, moons & planes', x => isCelestial(x)], ['Other places', x => !isCelestial(x)]].map(([lab, test]) => {
        const list = W().entries.filter(x => x.type === 'location' && test(x)).sort((a, b) => a.name.localeCompare(b.name));
        return list.length ? `<optgroup label="${lab}">${list.map(x => `<option value="${x.id}" ${x.id === (existing?.placeId || memo.planet) ? 'selected' : ''}>${esc(x.name)}</option>`).join('')}</optgroup>` : '';
      }).join('')}</select>
      <p class="small muted" style="margin:4px 0 0">Its realms become sub-places of this in the Web, with their towns inside them.</p>` : ''}
      <label>Opens from a pin on</label>
      <select id="sparent"><option value="">— nothing (top-level map) —</option>${maps.map(m => `<option value="${m.id}" ${link?.parent === m.id ? 'selected' : ''}>${esc(m.name)}</option>`).join('')}</select>
      <div id="spinwrap"></div>
      <div class="modal-actions"><button data-a="no">Cancel</button><button class="primary" data-a="yes">Save map</button></div>`, m => {
      const drawPinSel = () => {
        const pm = getMap(m.querySelector('#sparent').value);
        m.querySelector('#spinwrap').innerHTML = pm ? `<label>Which pin?</label><select id="spin"><option value="">— add a new pin in the middle —</option>${pm.pins.map(p => `<option value="${p.id}" ${link?.pin === p.id ? 'selected' : ''}>${esc(p.label || getEntry(p.entryId)?.name || 'Unnamed pin')}</option>`).join('')}</select>` : '';
      };
      drawPinSel();
      m.querySelector('#sparent').onchange = drawPinSel;
      let smode = existing ? 'update' : 'new';
      const syncMode = () => {
        m.querySelectorAll('[data-sm]').forEach(x => x.classList.toggle('on', x.dataset.sm === smode));
        m.querySelector('#sparent').closest('label') && (m.querySelector('#sparent').disabled = smode === 'update');
        m.querySelector('#sparent').style.opacity = smode === 'update' ? 0.5 : 1;
      };
      if (existing) syncMode();
      m.addEventListener('click', ev => {
        if (ev.target.dataset.sm) { smode = ev.target.dataset.sm; syncMode(); return; }
        const a = ev.target.dataset.a; if (!a) return;
        if (a === 'no') return closeModal();
        const opts = {
          name: m.querySelector('#sn').value.trim() || 'Generated map',
          pins: m.querySelector('#spins').checked, entries: m.querySelector('#sent').checked,
          parent: m.querySelector('#sparent').value, pin: m.querySelector('#spin')?.value || '',
          update: smode === 'update' ? existing : null, place: m.querySelector('#splace') ? m.querySelector('#splace').value : undefined,
        };
        closeModal();
        toast('Saving map…');
        commit(opts).then(map => { toast(map.layerOf ? 'Map layer saved' : 'Map saved'); go(`#/map/${map.layerOf || map.id}`); }).catch(e => { console.error(e); toast('Couldn’t save the map — ' + e.message); });
      });
    });
  }

  async function commit(opts) {
    const w = W();
    const isWorld = data.mode === 'world';
    if (isWorld && opts.place && opts.place !== '__new' && !memo.contName) { memo.planet = opts.place; applyKnownNames(data.gen); }
    const full = document.createElement('canvas');
    const res = isWorld ? renderWorld(data.gen, full, memo.world.style, { layers: memo.world.layers, furniture: !memo.traceFrom }) : renderCity(data.gen, full, memo.city.style);
    const pic = await A.storeImage(full, { quality: 0.88 });
    const shots = pendingShots; pendingShots = [];
    dirty = false;
    // keep the editable terrain with world maps so they can be reopened in the editor later
    let gen = null;
    if (isWorld) {
      const state = ed || makeEditState(data.gen);
      // keep the continent and realm names with the map, so reopening it shows the same names
      state.labelNames = state.labelNames || {};
      for (const l of data.gen.regionLabels) if (l.cont != null && l.key) state.labelNames[l.key] = l.name;
      if (state.realms) for (const rl of state.realms) { const g2 = data.gen.realms.find(x => x.rid === rl.id); if (g2) rl.name = g2.name; }
      gen = { kind: 'world', whole: memo.world.size === 'world', edit: await A.storeBlob(await editToBlob(state, { ...memo.world })), style: memo.world.style };
    } else {
      gen = { kind: 'city', edit: await A.storeBlob(await cityToBlob(ced || data.gen, { ...memo.city })), style: memo.city.style };
    }
    // the planet / continent this map shows
    const placeFor = () => {
      if (opts.place === '__new') { const pe = newEntry('location', opts.name); pe.summary = 'A world.'; const kf = pe.fields.find(f => f.k === 'Kind'); if (kf) kf.v = 'Planet'; pe.parentId = ensureCosmosRoots(w).material.id; return pe.id; }
      return opts.place || '';
    };
    if (opts.update) {
      const map = opts.update;
      if (opts.place !== undefined && opts.place !== (map.placeId || '')) map.placeId = placeFor();
      map.name = opts.name; map.image = pic.ref; map.w = full.width; map.h = full.height; map.gen = gen;
      if (shots.length) map.shots = [...(map.shots || []), ...shots];
      map.scale = { pxPerUnit: res.pxPerUnit, unit: res.unit || (isWorld ? 'miles' : 'feet') };
      // move pins that match a town, add pins for new towns, leave everything else alone
      const pinName = p => (p.label || getEntry(p.entryId)?.name || '').toLowerCase();
      // realms (countries) become places in the Encyclopaedia; towns sit inside their realm
      const realmEnt = {};
      // continents and islands sit on the planet; realms sit on their continent
      const contEnt = {};
      if (isWorld && opts.entries) for (const c of (data.gen.continents || []).filter(c2 => !memo.contName || c2.name === memo.contName)) {
        let ce = w.entries.find(x => x.type === 'location' && x.name.toLowerCase() === c.name.toLowerCase());
        if (!ce) { ce = newEntry('location', c.name); ce.summary = `${c.kind === 'Island' ? 'An island' : 'A continent'} of ${opts.name}.`; ce.tags = ['generated']; const kf = ce.fields.find(f => f.k === 'Kind'); if (kf) kf.v = c.kind; }
        if (!ce.mapId) ce.mapId = map.id;
        if (!ce.parentId && map.placeId && map.placeId !== ce.id) ce.parentId = map.placeId;
        contEnt[c.id] = ce;
      }
      if (isWorld) for (const rl of data.gen.realms) {
        let re = w.entries.find(x => x.name.toLowerCase() === rl.name.toLowerCase());
        if (!re && opts.entries) { re = newEntry('location', rl.name); re.summary = `A realm of ${opts.name}.`; re.tags = ['generated']; const kf = re.fields.find(f => f.k === 'Kind'); if (kf) kf.v = 'Realm'; re.fields.push({ k: 'Capital', v: rl.capital?.name || '' }); ensureGovernment(w, re); }
        if (re) { if (!re.mapId) re.mapId = map.id; realmEnt[rl.name] = re; const ce = contEnt[rl.continent]; if (ce && ce !== re && (!re.parentId || getEntry(re.parentId)?.mapId === map.id || re.parentId === map.placeId)) re.parentId = ce.id; }
      }
      const autoParent = ent => !ent.parentId || getEntry(ent.parentId)?.mapId === map.id;
      for (const p of res.pins) {
        const pin = map.pins.find(x => pinName(x) === p.name.toLowerCase());
        if (pin) {
          pin.x = p.x; pin.y = p.y;
          const ent = getEntry(pin.entryId), re = realmEnt[p.realm];
          if (ent && re && ent !== re && autoParent(ent)) ent.parentId = re.id;
          continue;
        }
        if (!opts.pins) continue;
        let ent = null;
        if (opts.entries) {
          ent = w.entries.find(x => x.name.toLowerCase() === p.name.toLowerCase());
          if (!ent) { ent = newEntry('location', p.name); ent.summary = isWorld ? `${p.capital ? 'Capital' : p.port ? 'Port town' : 'Town'}${p.realm ? ' in ' + p.realm : ''}.` : `${p.kind === 'district' ? 'A district' : 'A landmark'} of ${opts.name}.`; ent.tags = ['generated']; }
          if (!ent.mapId) ent.mapId = map.id;
          const re = realmEnt[p.realm] || Object.values(contEnt).find(c => c.name === p.continent);
          if (re && re !== ent && autoParent(ent)) ent.parentId = re.id;
        }
        map.pins.push({ id: uid(), x: p.x, y: p.y, label: ent ? '' : p.name, entryId: ent?.id || '', submapId: '', color: isWorld ? (p.capital ? '#d4a24c' : '') : (p.kind === 'district' ? '#a5a5c7' : ''), quiet: true });
      }
      save();
      return map;
    }
    const map = {
      id: uid(), name: opts.name, image: pic.ref, w: full.width, h: full.height, shots,
      parentId: opts.parent || '', placeId: isWorld && opts.place ? placeFor() : '', scale: { pxPerUnit: res.pxPerUnit, unit: res.unit || (isWorld ? 'miles' : 'feet') }, pins: [], ...(gen ? { gen } : {}),
    };
    const findOrCreate = (name, type, summary, fields) => {
      let e = w.entries.find(x => x.name.toLowerCase() === name.toLowerCase());
      if (!e) {
        e = newEntry(type, name);
        e.summary = summary;
        for (const [k2, v] of Object.entries(fields)) { const f = e.fields.find(x => x.k === k2); if (f) f.v = v; else e.fields.push({ k: k2, v }); }
        e.tags = ['generated'];
      }
      return e;
    };

    // parent pin
    let parentEntry = null;
    if (opts.parent) {
      const pm = getMap(opts.parent);
      if (pm) {
        let pin = pm.pins.find(p => p.id === opts.pin);
        if (!pin && memo.contPin?.mapId === pm.id) pin = pm.pins.find(p => p.entryId === memo.contPin.entryId);
        if (!pin) { const cp = memo.contPin?.mapId === pm.id ? memo.contPin : null; pin = { id: uid(), x: cp ? cp.x : pm.w / 2, y: cp ? cp.y : pm.h / 2, label: cp ? '' : opts.name, entryId: cp ? cp.entryId : '', submapId: '', color: cp ? '#7fb7e0' : '' }; pm.pins.push(pin); }
        pin.submapId = map.id;
        parentEntry = getEntry(pin.entryId);
      }
    }

    if (isWorld) {
      const realmEntries = {}, contEntries = {};
      // continents and islands sit on the planet this map shows; realms sit on their continent
      if (opts.entries) for (const c of (data.gen.continents || []).filter(c2 => !memo.contName || c2.name === memo.contName)) {
        const ce = contEntries[c.id] = findOrCreate(c.name, 'location', `${c.kind === 'Island' ? 'An island' : 'A continent'} of ${opts.name}.`, { Kind: c.kind });
        if (!ce.mapId) ce.mapId = map.id;
        if (!ce.parentId && map.placeId && map.placeId !== ce.id) ce.parentId = map.placeId;
      }
      if (opts.entries) for (const rl of data.gen.realms) {
        const re = realmEntries[rl.name] = findOrCreate(rl.name, 'location', `A realm of ${opts.name}.`, { Kind: 'Realm', Capital: rl.capital.name });
        if (!re.mapId) re.mapId = map.id;
        const ce = contEntries[rl.continent]; if (ce && ce !== re && !re.parentId) re.parentId = ce.id;
        // the realm is a place; the court or council that rules it is a faction of its own
        if (re.type === 'location') ensureGovernment(w, re);
      }
      for (const p of res.pins) {
        let ent = null;
        if (opts.entries) {
          ent = findOrCreate(p.name, 'location', `${p.capital ? 'Capital' : p.port ? 'Port town' : 'Town'}${p.realm ? ' in ' + p.realm : ''}.`,
            { Kind: p.capital ? 'Capital city' : p.port ? 'Port town' : 'Town' });
          if (!ent.mapId) ent.mapId = map.id;
          const re = realmEntries[p.realm] || Object.values(contEntries).find(c => c.name === p.continent);
          if (re && re !== ent && !ent.parentId) ent.parentId = re.id;
        }
        if (opts.pins) map.pins.push({ id: uid(), x: p.x, y: p.y, label: ent ? '' : p.name, entryId: ent?.id || '', submapId: '', color: p.capital ? '#d4a24c' : '', quiet: true });
      }
    } else {
      for (const p of res.pins) {
        let ent = null;
        if (opts.entries) {
          ent = findOrCreate(p.name === 'Market Square' || p.name === 'Castle' || p.name === 'The Docks' || p.name === 'Royal Gardens' ? `${p.name} of ${opts.name}` : p.name,
            'location', `${p.kind === 'district' ? 'A district' : 'A landmark'} of ${opts.name}.`, { Kind: p.kind === 'district' ? 'District' : 'Landmark' });
          if (!ent.mapId) ent.mapId = map.id;
          if (parentEntry && parentEntry !== ent && !ent.parentId) ent.parentId = parentEntry.id;
        }
        if (opts.pins) map.pins.push({ id: uid(), x: p.x, y: p.y, label: ent ? '' : p.name, entryId: ent?.id || '', submapId: '', color: p.kind === 'district' ? '#a5a5c7' : '', quiet: true });
      }
    }
    w.maps.push(map);
    // a map filled in from a trace becomes a layer of the original picture, not a map of its own
    if (memo.traceFrom && memo.traceFrom.as !== 'edit') {
      const orig = getMap(memo.traceFrom.mapId);
      if (orig) {
        map.layerOf = orig.id; map.pins = [];
        const old = getMap(orig.layers?.fill?.mapId); if (old && old !== map) w.maps = w.maps.filter(x => x !== old);
        orig.layers = orig.layers || { orig: 1 };
        orig.layers.fill = { mapId: map.id, opacity: 1 };
        if (memo.traceFrom.as === 'replace' && orig.layers.trace) orig.layers.trace.merged = true;
        memo.traceFrom = { mapId: orig.id, as: 'edit' };
      }
    }
    linkBodyMaps(w);
    save();
    return map;
  }

  async function boot() {
    if (q.continent && q.from) await prepContinent(q.continent, q.from);
    if (q.trace) await prepTrace(q.trace, q.as === 'replace' ? 'replace' : 'layer');
    if (editMapId) {
      const m = getMap(editMapId);
      try {
        if (!m?.gen?.edit) throw new Error('not editable');
        const blob = await A.getBlob(m.gen.edit);
        if (!blob) throw new Error('missing');
        if (m.gen.kind === 'city') {
          const st = await cityFromBlob(blob);
          memo.mode = 'city';
          memo.city = { ...CITY_DEFAULTS, ...st.o, name: st.o.name || m.name };
          if (!st.o.mapW) { delete memo.city.mapW; delete memo.city.mapH; memo.city.extent = 'legacy'; }
          ced = st.data; cEdit = true; cVersion++;
        } else {
          const st = await editFromBlob(blob);
          memo.mode = 'world';
          memo.world = { ...WORLD_DEFAULTS, ...st.o, name: st.o.name || m.name };
          if (!st.o.mapW) { delete memo.world.mapW; delete memo.world.mapH; memo.world.size = 'legacy'; }
          ed = st.edit; wEdit = true; edVersion++;
          if (m.layerOf && getMap(m.layerOf)) memo.traceFrom = { mapId: m.layerOf, as: 'edit' }; else delete memo.traceFrom;
        }
      } catch (e) {
        console.warn(e);
        toast('Couldn’t open that map for editing — its map file is missing');
        editMapId = '';
      }
    }
    drawControls();
    regen();
    setupRefs();
  }
  boot();
  return () => { closeViewMenu(); clearTimeout(timer); window.removeEventListener('keydown', onKey, true); window.removeEventListener('keyup', onKeyUp, true); window.removeEventListener('resize', onResize); };
}
