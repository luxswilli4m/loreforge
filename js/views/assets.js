// Asset Forge: make your own assets. Right now that means map icons, drawn from simple shapes in the same
// 100×100 box as the built-in ones; fills are colour roles, so each icon repaints itself for every map style.
// Assets live in world.assets = [{ id, kind, name, group, shapes, trace, updated }] so more kinds can join later.
import { W, uid, save } from '../store.js';
import { esc, go, toast, confirmDialog, pickFile, query, contextMenu, openModal, closeModal } from '../util.js';
import * as A from '../assets.js';
import { drawIcon, iconThumb, registerCustomIcons, ROLES, roleColor } from '../gen/icons.js';
import { SHAPES, makeShape, shapeSVG } from '../gen/shapePresets.js';

const KINDS = { icon: { label: 'Map icons', one: 'map icon', emoji: '🐉', note: 'Stickers for the map generator — they show up under their group in the Map icons palette.' } };
const SEL_TOOLS = [['select', '✋', 'Select & move', 'Click a shape to pick it; drag a box over empty space to pick everything it touches'], ['area', '⬚', 'Box select', 'Drag a box: every shape or line it touches is picked'], ['lasso', '➰', 'Lasso', 'Draw round the shapes you want: every shape or line the loop touches is picked']];
const isSelTool = t => t === 'select' || t === 'area' || t === 'lasso';
let lastSel = 'select';
const TOOLS = [['select', '✋', 'Select & move'], ['pen', '✏️', 'Freehand'], ['poly', '⬠', 'Shape (click points)'], ['line', '╱', 'Line (click points)'], ['rect', '▭', 'Box'], ['ell', '◯', 'Oval']];
const PREVIEWS = [['parchment', 'Parchment'], ['storybook', 'Storybook'], ['night', 'Night'], ['quill', 'Ink & Quill']];
const ed = { tool: 'pen', fill: 'stone', stroke: true, lw: 1, snap: true, look: '', bg: 'parchment', traceOpacity: 0.35, gallery: false };
const G = 5; // snap grid: every 5 units (half of a grid square)

function selToolBtn() {
  const k = isSelTool(ed.tool) ? ed.tool : lastSel, [, i, l, tip] = SEL_TOOLS.find(t => t[0] === k);
  return `<button class="tool af-seltool ${isSelTool(ed.tool) ? 'on' : ''}" data-tool="${k}" data-selgroup="1" title="${l}: ${tip}. Right-click for the other select tools."><span>${i}</span>${l}<i class="af-flyout">◢</i></button>`;
}
export function render(main) {
  const w = W();
  w.assets = w.assets || [];
  registerCustomIcons(w.assets);
  const id = query().id;
  let cur = w.assets.find(a => a.id === id) || null;
  let sel = -1, grp = [], marq = null, draft = null, undo = [], redo = [], traceImg = null;

  main.innerHTML = `
    <div class="page-head"><h1>Asset Forge</h1><span class="muted small">Make your own assets for your maps.</span><span style="flex:1"></span>
      <button class="primary" id="af-new">＋ New map icon</button></div>
    <div class="af-shell">
      <div class="card side-box af-list" id="list"></div>
      <div class="af-main" id="mainpane"></div>
      <div class="card side-box af-side" id="side"></div>
    </div>`;
  const listEl = main.querySelector('#list'), pane = main.querySelector('#mainpane'), side = main.querySelector('#side');

  const touch = () => { cur.updated = Date.now(); registerCustomIcons(w.assets); save(); };
  const snap = () => JSON.stringify(cur.shapes);
  const pushUndo = () => { undo.push(snap()); if (undo.length > 60) undo.shift(); redo = []; };

  function drawList() {
    const byKind = Object.entries(KINDS).map(([k, info]) => {
      const list = w.assets.filter(a => a.kind === k).sort((a, b) => (a.group || '').localeCompare(b.group || '') || a.name.localeCompare(b.name));
      return `<div class="tg-label">${info.emoji} ${info.label} (${list.length})</div>
        ${list.length ? `<div class="af-grid">${list.map(a => `<button class="af-item ${a === cur ? 'on' : ''}" data-open="${a.id}" data-tip="${esc(a.name)}${a.group ? ' · ' + esc(a.group) : ''}"><img src="${iconThumb('c:' + a.id, 'parchment', 44, ed.look)}" alt=""><span>${esc(a.name)}</span></button>`).join('')}</div>`
          : `<p class="small muted">${info.note}</p>`}`;
    }).join('');
    listEl.innerHTML = `${byKind}<p class="small muted af-future">More kinds of custom assets will live here too.</p>`;
  }
  // long names are cut short on the cards; the whole name pops up above a card while you hover it
  let tipEl = null;
  const hideTip = () => { tipEl?.remove(); tipEl = null; };
  listEl.addEventListener('pointerover', e => {
    const it = e.target.closest('[data-tip]'); if (!it) return;
    if (!tipEl) { tipEl = document.createElement('div'); tipEl.className = 'af-tipname'; document.body.append(tipEl); }
    tipEl.textContent = it.dataset.tip;
    const r = it.getBoundingClientRect(), tw = tipEl.offsetWidth;
    Object.assign(tipEl.style, { left: Math.max(6, Math.min(innerWidth - tw - 6, r.left + r.width / 2 - tw / 2)) + 'px', top: Math.max(6, r.top - tipEl.offsetHeight - 6) + 'px' });
  });
  listEl.addEventListener('pointerout', e => { if (!e.relatedTarget || !e.relatedTarget.closest?.('[data-tip]')) hideTip(); });
  listEl.addEventListener('click', hideTip, true); addEventListener('hashchange', hideTip, { once: true });
  listEl.addEventListener('click', e => { const b = e.target.closest('[data-open]'); if (b) go(`#/assets?id=${b.dataset.open}`); });

  function newIcon() {
    const a = { id: uid(), kind: 'icon', name: 'New icon', group: 'Custom', shapes: [], created: Date.now(), updated: Date.now() };
    w.assets.push(a); registerCustomIcons(w.assets); save();
    go(`#/assets?id=${a.id}`);
  }
  main.querySelector('#af-new').onclick = newIcon;

  if (!cur) {
    pane.innerHTML = `<div class="af-empty"><div class="big">🛠️</div><h2>Make your own map icons</h2>
      <p class="muted">Draw with simple shapes: freehand, boxes, ovals and click-point shapes. Fill them with colour <i>roles</i> like Stone, Roof or Leaf
      and they’ll repaint themselves to match every map style, just like the built-in icons. You can trace over a picture as a guide.</p>
      <button class="primary" id="af-new2">＋ Make a map icon</button></div>`;
    pane.querySelector('#af-new2').onclick = newIcon;
    side.classList.add('af-tip'); side.innerHTML = `<h4>How custom icons are used</h4><p class="small muted">Open the <a href="#/generate">Map generator</a>, start editing, choose <b>🐉 Map icons</b> — your icons sit at the top under their group name.</p>`;
    drawList();
    return;
  }

  // ---------- the editor ----------
  pane.innerHTML = `
    <div class="af-head">
      <input id="af-name" value="${esc(cur.name)}" placeholder="Icon name" class="af-name">
      <input id="af-group" value="${esc(cur.group || '')}" placeholder="Group (e.g. My ruins)" list="af-groups" class="af-group">
      <datalist id="af-groups">${[...new Set(w.assets.map(a => a.group).filter(Boolean))].map(g => `<option value="${esc(g)}">`).join('')}</datalist>
    </div>
    <div class="af-tools">${TOOLS.map(([k, i, l]) => k === 'select' ? selToolBtn() : `<button class="tool ${ed.tool === k ? 'on' : ''}" data-tool="${k}" title="${l}"><span>${i}</span>${l.split(' (')[0]}</button>`).join('')}
      <button class="tool ${ed.gallery ? 'on' : ''}" id="af-gal-btn" title="Ready-made shapes: drag one onto the box, or click to drop it in the middle"><span>🔷</span>Shapes ▾</button></div>
    <div class="af-gallery" id="af-gallery" ${ed.gallery ? '' : 'hidden'}>${SHAPES.map((d, i) => `<button class="af-shape" draggable="true" data-shape="${i}" title="${d.label} — drag onto the box, or click">${shapeSVG(d)}</button>`).join('')}</div>
    <div class="af-stage"><canvas id="cv"></canvas></div>
    <div class="row af-bar">
      <button id="af-undo" title="Undo (Ctrl+Z)">↶ Undo</button><button id="af-redo" title="Redo (Ctrl+Y)">↷ Redo</button>
      <label class="check" style="margin:0" title="Corners, points, moves and resizes lock onto the grid (every half square). Freehand is never snapped. Hold Alt to ignore the grid for a moment."><input type="checkbox" id="af-snap" ${ed.snap ? 'checked' : ''}> Snap to grid</label>
      <span style="flex:1"></span>
      <label class="row shrink" style="margin:0;gap:6px">Paper <select id="af-bg">${PREVIEWS.map(([k, l]) => `<option value="${k}" ${ed.bg === k ? 'selected' : ''}>${l}</option>`).join('')}</select></label>
    </div>`;
  const cv = pane.querySelector('#cv'), ctx = cv.getContext('2d');
  let Spx = 4, CW = 480;
  const PAD = 6; // units of margin around the 100×100 box
  const snapOn = ev => ed.snap && !ev.altKey;
  const sn = v => Math.round(v / G) * G;
  const toU = ev => { const r = cv.getBoundingClientRect(); let x = (ev.clientX - r.left) / Spx - 50 - PAD, y = (ev.clientY - r.top) / Spx - 50 - PAD; if (snapOn(ev)) { x = sn(x); y = sn(y); } return [+x.toFixed(1), +y.toFixed(1)]; };
  const rawU = ev => toU({ clientX: ev.clientX, clientY: ev.clientY, altKey: true });
  let hoverPt = null, editPts = -1; // editPts: the shape whose points are being edited
  const toPx = p => [(p[0] + 50 + PAD) * Spx, (p[1] + 50 + PAD) * Spx];

  function resize() {
    const box = pane.querySelector('.af-stage').getBoundingClientRect();
    CW = Math.max(260, Math.min(box.width, box.height) - 4);
    const dpr = devicePixelRatio || 1;
    cv.style.width = cv.style.height = CW + 'px'; cv.width = cv.height = Math.round(CW * dpr);
    ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
    Spx = CW / (100 + PAD * 2);
    draw();
  }

  const PAPER = { parchment: '#efe3c8', storybook: '#9cc06a', night: '#1e1b26', quill: '#e2d0aa' };
  function bbox(sh) {
    if (sh.t === 'rect') return [Math.min(sh.x, sh.x + sh.w), Math.min(sh.y, sh.y + sh.h), Math.max(sh.x, sh.x + sh.w), Math.max(sh.y, sh.y + sh.h)];
    if (sh.t === 'ell') return [sh.cx - Math.abs(sh.rx), sh.cy - Math.abs(sh.ry), sh.cx + Math.abs(sh.rx), sh.cy + Math.abs(sh.ry)];
    const xs = sh.pts.map(p => p[0]), ys = sh.pts.map(p => p[1]);
    return [Math.min(...xs), Math.min(...ys), Math.max(...xs), Math.max(...ys)];
  }
  // several shapes picked together (a bundle): grp holds their places in the list; sel is the one shape otherwise
  const multi = () => grp.length > 1;
  const pickedIds = () => multi() ? grp : sel >= 0 && cur.shapes[sel] ? [sel] : [];
  function setSel(ids) { ids = [...new Set(ids)].filter(i => cur.shapes[i]).sort((a, b) => a - b); grp = ids.length > 1 ? ids : []; sel = ids.length === 1 ? ids[0] : -1; }
  function selBox() {
    const ids = pickedIds(); if (!ids.length) return null;
    const bs = ids.map(i => bbox(cur.shapes[i]));
    return [Math.min(...bs.map(b => b[0])), Math.min(...bs.map(b => b[1])), Math.max(...bs.map(b => b[2])), Math.max(...bs.map(b => b[3]))];
  }
  // handle positions in canvas pixels: 4 corners (top-left, top-right, bottom-right, bottom-left), then the turn handle
  function handles() {
    const [x0, y0, x1, y1] = selBox(), a = toPx([x0, y0]), b = toPx([x1, y1]);
    return [[a[0] - 4, a[1] - 4], [b[0] + 4, a[1] - 4], [b[0] + 4, b[1] + 4], [a[0] - 4, b[1] + 4], [(a[0] + b[0]) / 2, a[1] - 26]];
  }
  function handleAt(ev) {
    if (!selBox() || (!isSelTool(ed.tool)) || editPts >= 0) return -1;
    const r = cv.getBoundingClientRect(), x = ev.clientX - r.left, y = ev.clientY - r.top;
    return handles().findIndex(([hx, hy]) => Math.hypot(hx - x, hy - y) < 9);
  }
  // boxes and ovals become point shapes when they're turned, since they can only sit square
  function toPoints(sh) {
    if (sh.t === 'rect') return { ...sh, t: 'poly', pts: [[sh.x, sh.y], [sh.x + sh.w, sh.y], [sh.x + sh.w, sh.y + sh.h], [sh.x, sh.y + sh.h]], x: undefined, y: undefined, w: undefined, h: undefined };
    if (sh.t === 'ell') return { ...sh, t: 'path', closed: true, pts: Array.from({ length: 40 }, (_, i) => { const a = i / 40 * Math.PI * 2; return [sh.cx + Math.cos(a) * Math.abs(sh.rx), sh.cy + Math.sin(a) * Math.abs(sh.ry)]; }), cx: undefined, cy: undefined, rx: undefined, ry: undefined };
    return sh;
  }
  const R1 = v => +v.toFixed(1);
  function resized(o, bb, nb) {
    const sx = (nb[2] - nb[0]) / ((bb[2] - bb[0]) || 1), sy = (nb[3] - nb[1]) / ((bb[3] - bb[1]) || 1);
    const fx = x => R1(nb[0] + (x - bb[0]) * sx), fy = y => R1(nb[1] + (y - bb[1]) * sy);
    if (o.t === 'rect') return { ...o, x: fx(o.x), y: fy(o.y), w: R1(o.w * sx), h: R1(o.h * sy) };
    if (o.t === 'ell') return { ...o, cx: fx(o.cx), cy: fy(o.cy), rx: R1(o.rx * sx), ry: R1(o.ry * sy) };
    return { ...o, pts: o.pts.map(([x, y]) => [fx(x), fy(y)]) };
  }
  function turned(o, c, ang) {
    const p = toPoints(o), cs = Math.cos(ang), sn2 = Math.sin(ang);
    return { ...p, pts: p.pts.map(([x, y]) => [R1(c[0] + (x - c[0]) * cs - (y - c[1]) * sn2), R1(c[1] + (x - c[0]) * sn2 + (y - c[1]) * cs)]) };
  }
  const clean = sh => { for (const k of Object.keys(sh)) if (sh[k] === undefined) delete sh[k]; return sh; };

  function draw() {
    ctx.clearRect(0, 0, CW, CW);
    ctx.fillStyle = PAPER[ed.bg]; ctx.fillRect(0, 0, CW, CW);
    // trace picture
    if (traceImg && cur.trace) { ctx.globalAlpha = ed.traceOpacity; const s = 100 * Spx, r = Math.min(s / traceImg.width, s / traceImg.height); ctx.drawImage(traceImg, PAD * Spx + (s - traceImg.width * r) / 2, PAD * Spx + (s - traceImg.height * r) / 2, traceImg.width * r, traceImg.height * r); ctx.globalAlpha = 1; }
    // grid, the icon box and its ground line
    const dark = ed.bg === 'night';
    ctx.lineWidth = 1;
    for (let u = -50; u <= 50; u += ed.snap ? G : 10) {
      const [x] = toPx([u, 0]), [, y] = toPx([0, u]), major = u % 10 === 0;
      ctx.strokeStyle = dark ? `rgba(255,255,255,${major ? 0.09 : 0.035})` : `rgba(0,0,0,${major ? 0.09 : 0.035})`;
      ctx.beginPath(); ctx.moveTo(x, toPx([0, -50])[1]); ctx.lineTo(x, toPx([0, 50])[1]); ctx.moveTo(toPx([-50, 0])[0], y); ctx.lineTo(toPx([50, 0])[0], y); ctx.stroke();
    }
    const [bx, by] = toPx([-50, -50]);
    ctx.strokeStyle = dark ? 'rgba(255,255,255,.25)' : 'rgba(0,0,0,.25)'; ctx.setLineDash([4, 4]); ctx.strokeRect(bx, by, 100 * Spx, 100 * Spx);
    const [gx0, gy] = toPx([-50, 38]); ctx.strokeStyle = 'rgba(212,162,76,.7)'; ctx.beginPath(); ctx.moveTo(gx0, gy); ctx.lineTo(gx0 + 100 * Spx, gy); ctx.stroke(); ctx.setLineDash([]);
    ctx.font = '11px Inter, sans-serif'; ctx.fillStyle = 'rgba(212,162,76,.9)'; ctx.fillText('ground', gx0 + 4, gy - 4);
    // the icon, drawn exactly as maps will draw it
    drawIcon(ctx, 'c:' + cur.id, toPx([0, 0])[0], toPx([0, 0])[1], 100 * Spx, ed.bg, { halo: false, look: ed.look });
    // the shape being drawn
    if (draft) {
      ctx.save(); ctx.strokeStyle = '#d4a24c'; ctx.lineWidth = 2; ctx.setLineDash([5, 4]);
      ctx.beginPath();
      if (draft.t === 'rect') { const [x, y] = toPx([draft.x, draft.y]); ctx.rect(x, y, draft.w * Spx, draft.h * Spx); }
      else if (draft.t === 'ell') { const [x, y] = toPx([draft.cx, draft.cy]); ctx.ellipse(x, y, Math.abs(draft.rx) * Spx, Math.abs(draft.ry) * Spx, 0, 0, Math.PI * 2); }
      else { const pts = draft.hover ? [...draft.pts, draft.hover] : draft.pts; pts.forEach((p, i) => { const q = toPx(p); i ? ctx.lineTo(...q) : ctx.moveTo(...q); }); if (draft.t === 'poly' && pts.length > 2) ctx.closePath(); }
      ctx.stroke(); ctx.setLineDash([]);
      if (draft.t === 'poly' || draft.t === 'line') for (const [i, p] of draft.pts.entries()) { const [x, y] = toPx(p); ctx.beginPath(); ctx.arc(x, y, i ? 4 : 6, 0, Math.PI * 2); ctx.fillStyle = i ? '#fff' : '#d4a24c'; ctx.fill(); ctx.strokeStyle = '#000'; ctx.lineWidth = 1.2; ctx.stroke(); }
      ctx.restore();
    }
    // selection box, with handles to resize (corners) and turn (the round one on top)
    const box = editPts < 0 ? selBox() : null;
    if (box) {
      // in a bundle, each shape gets a faint outline of its own inside the bundle's box
      if (multi()) for (const i of grp) { const [u0, v0, u1, v1] = bbox(cur.shapes[i]), p = toPx([u0, v0]), q = toPx([u1, v1]); ctx.strokeStyle = 'rgba(78,164,255,.55)'; ctx.lineWidth = 1; ctx.setLineDash([2, 3]); ctx.strokeRect(p[0] - 2, p[1] - 2, q[0] - p[0] + 4, q[1] - p[1] + 4); }
      const [x0, y0, x1, y1] = box, a = toPx([x0, y0]), b = toPx([x1, y1]);
      ctx.strokeStyle = '#4ea4ff'; ctx.lineWidth = 1.5; ctx.setLineDash([4, 3]); ctx.strokeRect(a[0] - 4, a[1] - 4, b[0] - a[0] + 8, b[1] - a[1] + 8); ctx.setLineDash([]);
      if (multi()) { ctx.font = '600 11px Inter, sans-serif'; ctx.fillStyle = '#4ea4ff'; ctx.fillText(`${grp.length} shapes`, a[0] - 4, b[1] + 18); }
      if (isSelTool(ed.tool)) {
        const hs = handles();
        ctx.beginPath(); ctx.moveTo(hs[4][0], hs[4][1]); ctx.lineTo(hs[4][0], a[1] - 4); ctx.stroke();
        hs.forEach(([x, y], i) => { ctx.beginPath(); if (i === 4) ctx.arc(x, y, 6, 0, Math.PI * 2); else ctx.rect(x - 5, y - 5, 10, 10); ctx.fillStyle = '#fff'; ctx.fill(); ctx.strokeStyle = '#4ea4ff'; ctx.lineWidth = 2; ctx.stroke(); });
      }
    }
    if (editPts >= 0) drawEditPts();
    // the box being dragged out to pick shapes
    if (marq?.loop) { ctx.save(); ctx.beginPath(); marq.loop.forEach((q, k) => { const [x, y] = toPx(q); k ? ctx.lineTo(x, y) : ctx.moveTo(x, y); }); ctx.closePath(); ctx.fillStyle = 'rgba(78,164,255,.12)'; ctx.fill(); ctx.strokeStyle = '#4ea4ff'; ctx.lineWidth = 1.4; ctx.setLineDash([5, 4]); ctx.stroke(); ctx.restore(); }
    else if (marq) { const a = toPx(marq.a), b = toPx(marq.b); ctx.save(); ctx.fillStyle = 'rgba(78,164,255,.12)'; ctx.fillRect(a[0], a[1], b[0] - a[0], b[1] - a[1]); ctx.strokeStyle = '#4ea4ff'; ctx.lineWidth = 1.2; ctx.setLineDash([5, 4]); ctx.strokeRect(a[0], a[1], b[0] - a[0], b[1] - a[1]); ctx.restore(); }
    // where the next point will land when snapping
    if (hoverPt && ed.snap && ['poly', 'line', 'rect', 'ell'].includes(ed.tool)) {
      const [x, y] = toPx(hoverPt); ctx.beginPath(); ctx.arc(x, y, 4, 0, Math.PI * 2); ctx.fillStyle = 'rgba(212,162,76,.9)'; ctx.fill(); ctx.strokeStyle = 'rgba(0,0,0,.6)'; ctx.lineWidth = 1; ctx.stroke();
    }
  }

  // ---------- side panel: colours, outline, layers, previews ----------
  function drawSide() {
    const ps = pickedIds().map(i => cur.shapes[i]), s = ps[0] || null, fill = s ? (s.fill || '') : ed.fill, stroke = s ? s.stroke !== false : ed.stroke, lw = s ? (s.lw || 1) : ed.lw;
    side.classList.remove('af-tip'); side.innerHTML = `
      <h4>${multi() ? `${grp.length} shapes selected` : s ? 'Selected shape' : 'New shapes'}</h4>${multi() ? '<p class="small muted" style="margin:0 0 6px">Changes here apply to all of them. Drag any of them to move the bundle.</p>' : ''}
      <label>Fill</label>
      <div class="af-roles">${ROLES.map(([k, l]) => `<button class="swatch-dot ${fill === k ? 'on' : ''}" data-fill="${k}" title="${l} (changes with the map style)" style="background:${roleColor(k)}"></button>`).join('')}
        <button class="swatch-dot af-none ${!fill ? 'on' : ''}" data-fill="" title="No fill">⌀</button>
        <input type="color" id="af-hex" value="${fill?.[0] === '#' ? fill : '#b06a3a'}" title="An exact colour (stays the same in every style)"></div>
      <p class="small muted" style="margin:4px 0 0">${fill?.[0] === '#' ? 'Exact colour — the same in every style.' : fill ? `<b>${ROLES.find(r => r[0] === fill)?.[1] || fill}</b> — repaints to suit each map style.` : 'No fill — just an outline.'}</p>
      <label class="check"><input type="checkbox" id="af-stroke" ${stroke ? 'checked' : ''}> Ink outline</label>
      <label>Line weight <span class="val">${lw.toFixed(1)}×</span></label><input type="range" id="af-lw" min="0.4" max="3" step="0.1" value="${lw}">
      ${multi() ? `<div class="row" style="gap:6px;flex-wrap:wrap;margin-top:8px"><button class="small" id="af-gfront">⬆ To front</button><button class="small" id="af-gback">⬇ To back</button><button class="small" id="af-dup">⧉ Copy</button><button class="small danger" id="af-del">Delete ${grp.length}</button></div>`
        : s ? `<div class="row" style="gap:6px;flex-wrap:wrap;margin-top:8px"><button class="small" id="af-up">▲ Forward</button><button class="small" id="af-down">▼ Back</button><button class="small" id="af-dup">⧉ Copy</button><button class="small danger" id="af-del">Delete</button></div>` : ''}
      <label>Shapes (${cur.shapes.length})</label>
      <div class="af-layers">${cur.shapes.map((sh, i) => ({ sh, i })).reverse().map(({ sh, i }) => `<button class="af-layer ${i === sel || grp.includes(i) ? 'on' : ''}" data-sel="${i}" title="Shift-click to pick several"><span class="rk-dot" style="background:${sh.fill ? roleColor(sh.fill) : 'transparent'};border:1px solid #888"></span>${esc(sh.name || ({ rect: 'Box', ell: 'Oval', poly: 'Shape', path: sh.closed ? 'Freehand shape' : 'Freehand line', line: 'Line' })[sh.t])}</button>`).join('') || '<p class="small muted">Nothing drawn yet — pick a tool and draw in the box.</p>'}</div>
      <label>Preview</label>
      <div class="af-previews">${PREVIEWS.map(([k, l]) => `<div class="af-pv" data-pv="${k}" title="Click to see it bigger"><img src="${previewURL(k)}" alt=""><span>${l}</span></div>`).join('')}<div class="af-pv" data-pv="parchment" data-look="marker" title="Click to see it bigger"><img src="${previewURL('parchment', 'marker')}" alt=""><span>Marker</span></div></div>
      <label>Trace over a picture</label>
      <div class="row" style="gap:6px;flex-wrap:wrap"><button class="small" id="af-trace">${cur.trace ? 'Replace picture' : '⬆ Add a picture'}</button>${cur.trace ? '<button class="small" id="af-notrace">Remove</button>' : ''}</div>
      ${cur.trace ? `<label>Picture strength</label><input type="range" id="af-tr" min="0.05" max="0.9" step="0.05" value="${ed.traceOpacity}">` : ''}
      <p class="small muted">The picture is only a guide in this editor; it never appears on maps.</p>
      <div class="row" style="margin-top:14px;gap:6px"><a class="btn small" href="#/generate">Use it in the Map generator ↗</a><button class="small danger" id="af-delicon">Delete icon</button></div>`;
  }
  function previewURL(style, look = '', px = 96) {
    const c = document.createElement('canvas'); c.width = c.height = px;
    const x = c.getContext('2d'); x.fillStyle = PAPER[style]; x.fillRect(0, 0, px, px);
    drawIcon(x, 'c:' + cur.id, px / 2, px * 50 / 96, px * 84 / 96, style, { look });
    return c.toDataURL();
  }
  // a preview, big: switch between the map styles, and see it at the size it sits on a map
  function bigPreview(style, look) {
    const all = [...PREVIEWS.map(([k, l]) => [k, '', l]), ['parchment', 'marker', 'Marker']];
    let i = Math.max(0, all.findIndex(([k, lk]) => k === style && lk === (look || '')));
    openModal('<div id="afbig"></div>', m => {
      m.classList.add('af-big-modal');
      const root = m.querySelector('#afbig');
      const paint = () => {
        const [k, lk, l] = all[i];
        root.innerHTML = `<h2>${esc(cur.name || 'Icon')} <span class="muted small">· ${esc(l)}</span></h2>
          <div class="af-big"><img src="${previewURL(k, lk, 680)}" alt="" class="af-big-img"><div class="af-big-side"><span class="muted small">On a map</span>${[24, 36, 56].map(sz => `<img src="${previewURL(k, lk, sz * 2)}" style="width:${sz}px;height:${sz}px" alt="">`).join('')}</div></div>
          <div class="seg small" style="width:auto;margin-top:8px">${all.map(([, , l2], j) => `<button data-bj="${j}" class="${j === i ? 'on' : ''}">${esc(l2)}</button>`).join('')}</div>
          <div class="modal-actions"><span class="muted small" style="margin-right:auto">← → to switch styles</span><button class="primary" data-a="ok">Close</button></div>`;
        root.querySelectorAll('[data-bj]').forEach(b => b.onclick = () => { i = +b.dataset.bj; paint(); });
        root.querySelector('[data-a=ok]').onclick = closeModal;
      };
      const key = e => { if (!root.isConnected) { removeEventListener('keydown', key, true); return; } if (e.key === 'ArrowRight' || e.key === 'ArrowLeft') { e.preventDefault(); e.stopPropagation(); i = (i + (e.key === 'ArrowRight' ? 1 : all.length - 1)) % all.length; paint(); } };
      addEventListener('keydown', key, true);
      paint();
    });
  }
  side.addEventListener('click', async e => {
    const pv = e.target.closest('[data-pv]'); if (pv) { bigPreview(pv.dataset.pv, pv.dataset.look || ''); return; }
    const b = e.target.closest('button'); if (!b) return;
    const s = sel >= 0 ? cur.shapes[sel] : null, ps = pickedIds().map(i => cur.shapes[i]);
    if (b.dataset.fill != null) { if (ps.length) { pushUndo(); ps.forEach(x => { x.fill = b.dataset.fill; }); touch(); } else ed.fill = b.dataset.fill; refresh(); }
    else if (b.dataset.sel != null && e.shiftKey) { const i = +b.dataset.sel, ids = pickedIds(); setSel(ids.includes(i) ? ids.filter(x => x !== i) : [...ids, i]); ed.tool = 'select'; syncTools(); refresh(); }
    else if (multi() && (b.id === 'af-dup' || b.id === 'af-del' || b.id === 'af-gfront' || b.id === 'af-gback')) groupAct(b.id.slice(3));
    else if (b.dataset.sel != null) { grp = []; sel = +b.dataset.sel; ed.tool = 'select'; syncTools(); refresh(); }
    else if (b.id === 'af-up' && sel < cur.shapes.length - 1) { pushUndo(); cur.shapes.splice(sel + 1, 0, cur.shapes.splice(sel, 1)[0]); sel++; touch(); refresh(); }
    else if (b.id === 'af-down' && sel > 0) { pushUndo(); cur.shapes.splice(sel - 1, 0, cur.shapes.splice(sel, 1)[0]); sel--; touch(); refresh(); }
    else if (b.id === 'af-dup' && s) { pushUndo(); const c2 = JSON.parse(JSON.stringify(s)); moveShape(c2, 5, 5); cur.shapes.push(c2); sel = cur.shapes.length - 1; touch(); refresh(); }
    else if (b.id === 'af-del' && s) { pushUndo(); cur.shapes.splice(sel, 1); sel = -1; grp = []; touch(); refresh(); }
    else if (b.id === 'af-trace') { const f = await pickFile('image/*'); if (!f) return; cur.trace = (await A.storeImage(f, { maxDim: 800 })).ref; save(); await loadTrace(); refresh(); }
    else if (b.id === 'af-notrace') { cur.trace = ''; traceImg = null; save(); refresh(); }
    else if (b.id === 'af-delicon') {
      if (!(await confirmDialog(`Delete “${cur.name}”? Maps that already use it will no longer show it.`))) return;
      w.assets = w.assets.filter(a => a !== cur); registerCustomIcons(w.assets); save(); go('#/assets');
    }
  });
  side.addEventListener('input', e => {
    const t = e.target, ps = pickedIds().map(i => cur.shapes[i]);
    if (t.id === 'af-hex') { if (ps.length) { ps.forEach(x => { x.fill = t.value; }); touch(); draw(); } else ed.fill = t.value; }
    if (t.id === 'af-stroke') { if (ps.length) { pushUndo(); ps.forEach(x => { x.stroke = t.checked; }); touch(); draw(); } else ed.stroke = t.checked; }
    if (t.id === 'af-lw') { const v = +t.value; t.previousElementSibling.querySelector('.val').textContent = v.toFixed(1) + '×'; if (ps.length) { ps.forEach(x => { x.lw = v; }); touch(); draw(); } else ed.lw = v; }
    if (t.id === 'af-tr') { ed.traceOpacity = +t.value; draw(); }
  });
  side.addEventListener('change', e => { if (['af-hex', 'af-lw'].includes(e.target.id)) refresh(); });

  function refresh() { draw(); drawSide(); drawList(); }
  function syncTools() {
    if (isSelTool(ed.tool)) lastSel = ed.tool;
    const sb = pane.querySelector('[data-selgroup]'); if (sb) { const t = document.createElement('div'); t.innerHTML = selToolBtn(); const nb = t.firstElementChild; nb.onclick = sb.onclick; nb.oncontextmenu = sb.oncontextmenu; sb.replaceWith(nb); }
    pane.querySelectorAll('[data-tool]').forEach(b => b.classList.toggle('on', b.dataset.tool === ed.tool)); draw();
  }
  async function loadTrace() {
    traceImg = null; if (!cur.trace) return;
    const u = await A.url(cur.trace); if (!u) return;
    await new Promise(r => { const im = new Image(); im.onload = () => { traceImg = im; r(); }; im.onerror = r; im.src = u; });
  }

  // ---------- drawing on the canvas ----------
  const newShapeStyle = () => ({ fill: ed.fill, stroke: ed.stroke, lw: ed.lw });
  function moveShape(sh, dx, dy) {
    if (sh.t === 'rect') { sh.x += dx; sh.y += dy; }
    else if (sh.t === 'ell') { sh.cx += dx; sh.cy += dy; }
    else sh.pts = sh.pts.map(p => [+(p[0] + dx).toFixed(1), +(p[1] + dy).toFixed(1)]);
  }
  const inPoly = (p, pts) => { let c = false; for (let i = 0, j = pts.length - 1; i < pts.length; j = i++) { const a = pts[i], b = pts[j]; if ((a[1] > p[1]) !== (b[1] > p[1]) && p[0] < (b[0] - a[0]) * (p[1] - a[1]) / (b[1] - a[1]) + a[0]) c = !c; } return c; };
  const segD = (p, a, b) => { const vx = b[0] - a[0], vy = b[1] - a[1], L = vx * vx + vy * vy || 1; const t = Math.max(0, Math.min(1, ((p[0] - a[0]) * vx + (p[1] - a[1]) * vy) / L)); return Math.hypot(p[0] - a[0] - vx * t, p[1] - a[1] - vy * t); };
  function hit(p) {
    for (let i = cur.shapes.length - 1; i >= 0; i--) {
      const sh = cur.shapes[i];
      if (sh.t === 'rect' || sh.t === 'ell') { const [x0, y0, x1, y1] = bbox(sh); if (sh.t === 'rect' ? p[0] >= x0 && p[0] <= x1 && p[1] >= y0 && p[1] <= y1 : ((p[0] - sh.cx) / (Math.abs(sh.rx) || 1)) ** 2 + ((p[1] - sh.cy) / (Math.abs(sh.ry) || 1)) ** 2 <= 1) return i; }
      else if ((sh.t === 'poly' || sh.closed) && inPoly(p, sh.pts)) return i;
      else if (sh.pts.some((q, j) => j && segD(p, sh.pts[j - 1], q) < 3)) return i;
    }
    return -1;
  }
  // a shape is touched by a box if any of its outline crosses or lies in the box, or (filled) the box sits inside it
  const segRect = (a, b, r) => {
    let t0 = 0, t1 = 1; const dx = b[0] - a[0], dy = b[1] - a[1];
    for (const [pp, q] of [[-dx, a[0] - r[0]], [dx, r[2] - a[0]], [-dy, a[1] - r[1]], [dy, r[3] - a[1]]]) {
      if (pp === 0) { if (q < 0) return false; continue; }
      const t = q / pp; if (pp < 0) { if (t > t1) return false; if (t > t0) t0 = t; } else { if (t < t0) return false; if (t < t1) t1 = t; }
    }
    return true;
  };
  function touches(sh, r) {
    const b = bbox(sh); if (b[2] < r[0] || b[0] > r[2] || b[3] < r[1] || b[1] > r[3]) return false;
    const pt = toPoints(sh), pts = pt.pts, closed = pt.t === 'poly' || pt.closed, n = pts.length;
    if (pts.some(q => q[0] >= r[0] && q[0] <= r[2] && q[1] >= r[1] && q[1] <= r[3])) return true;
    for (let i = 0; i < n - (closed ? 0 : 1); i++) if (segRect(pts[i], pts[(i + 1) % n], r)) return true;
    return closed && inPoly([(r[0] + r[2]) / 2, (r[1] + r[3]) / 2], pts);
  }
  // the lasso: a shape is touched if any of its outline lies inside the loop or crosses it, or (filled) the loop sits inside it
  const cross = (a, b, c, d) => { const o = (p, q, r) => Math.sign((q[0] - p[0]) * (r[1] - p[1]) - (q[1] - p[1]) * (r[0] - p[0])); return o(a, b, c) !== o(a, b, d) && o(c, d, a) !== o(c, d, b); };
  function touchesLoop(sh, loop) {
    const pt = toPoints(sh), pts = pt.pts, closed = pt.t === 'poly' || pt.closed, n = pts.length, L = loop.length;
    if (pts.some(q => inPoly(q, loop))) return true;
    for (let i = 0; i < n - (closed ? 0 : 1); i++) for (let j = 0; j < L; j++) if (cross(pts[i], pts[(i + 1) % n], loop[j], loop[(j + 1) % L])) return true;
    return closed && inPoly(loop[0], pts);
  }
  // copy, delete, or restack every shape in the bundle at once
  function groupAct(what) {
    const ids = pickedIds(); if (!ids.length) return;
    pushUndo();
    const picked = ids.map(i => cur.shapes[i]), rest = cur.shapes.filter((_, i) => !ids.includes(i));
    if (what === 'del') { cur.shapes = rest; setSel([]); }
    else if (what === 'dup') { const copies = picked.map(x => { const c = JSON.parse(JSON.stringify(x)); moveShape(c, 5, 5); return c; }); cur.shapes.push(...copies); setSel(copies.map((_, k) => cur.shapes.length - copies.length + k)); }
    else if (what === 'gfront') { cur.shapes = [...rest, ...picked]; setSel(picked.map((_, k) => rest.length + k)); }
    else if (what === 'gback') { cur.shapes = [...picked, ...rest]; setSel(picked.map((_, k) => k)); }
    touch(); refresh();
  }
  const clone = x => JSON.parse(JSON.stringify(x));
  function commitShape(sh) { pushUndo(); cur.shapes.push(sh); sel = -1; grp = []; touch(); refresh(); }
  // Enter and double-click finish a point shape as you drew it: it only closes (and fills) when you click its first point
  function finishPoints(close = false) {
    if (!draft || (draft.t !== 'poly' && draft.t !== 'line')) return;
    const d = draft; draft = null;
    if (d.t === 'poly' && close && d.pts.length >= 3) commitShape({ t: 'poly', pts: d.pts, ...newShapeStyle() });
    else if (d.pts.length >= 2) { commitShape({ t: 'line', pts: d.pts, ...newShapeStyle() }); if (d.t === 'poly') toast('Left open, as drawn. To close it, click its first point, or right-click it → Close the shape.'); }
    else draw();
  }
  let drag = null;
  // ---------- editing a shape's points (right-click a shape → Edit its points) ----------
  const ptsOf = () => editPts >= 0 ? cur.shapes[editPts]?.pts : null;
  const vertAt = ev => { const pts = ptsOf(); if (!pts) return -1; const r = cv.getBoundingClientRect(), x = ev.clientX - r.left, y = ev.clientY - r.top; return pts.findIndex(q => { const [a, b] = toPx(q); return Math.hypot(a - x, b - y) < 8; }); };
  const midAt = ev => { const pts = ptsOf(); if (!pts) return -1; const sh = cur.shapes[editPts], closed = sh.t === 'poly' || sh.closed, r = cv.getBoundingClientRect(), x = ev.clientX - r.left, y = ev.clientY - r.top;
    for (let i = 0; i < pts.length - (closed ? 0 : 1); i++) { const a = toPx(pts[i]), b = toPx(pts[(i + 1) % pts.length]); if (Math.hypot((a[0] + b[0]) / 2 - x, (a[1] + b[1]) / 2 - y) < 7) return i; } return -1; };
  function startEditPts(i) {
    const sh = cur.shapes[i]; if (!sh) return;
    if (sh.t === 'rect' || sh.t === 'ell') { pushUndo(); cur.shapes[i] = clean(toPoints(sh)); touch(); }
    if (!cur.shapes[i].pts) return;
    editPts = i; grp = []; sel = i; ed.tool = 'select'; syncTools(); refresh();
    toast('Drag a point to move it · drag a ＋ to add one · right-click a point to remove it · Enter or Esc when done');
  }
  const endEditPts = () => { if (editPts < 0) return; editPts = -1; refresh(); };
  function drawEditPts() {
    const pts = ptsOf(); if (!pts) return;
    const sh = cur.shapes[editPts], closed = sh.t === 'poly' || sh.closed;
    ctx.save();
    for (let i = 0; i < pts.length - (closed ? 0 : 1); i++) { const a = toPx(pts[i]), b = toPx(pts[(i + 1) % pts.length]), mx = (a[0] + b[0]) / 2, my = (a[1] + b[1]) / 2;
      ctx.beginPath(); ctx.arc(mx, my, 5, 0, Math.PI * 2); ctx.fillStyle = 'rgba(212,162,76,.85)'; ctx.fill(); ctx.strokeStyle = '#fff'; ctx.lineWidth = 1.5; ctx.beginPath(); ctx.moveTo(mx - 3, my); ctx.lineTo(mx + 3, my); ctx.moveTo(mx, my - 3); ctx.lineTo(mx, my + 3); ctx.stroke(); }
    pts.forEach((q, i) => { const [x, y] = toPx(q); ctx.beginPath(); ctx.rect(x - 5, y - 5, 10, 10); ctx.fillStyle = i === 0 ? '#d4a24c' : '#fff'; ctx.fill(); ctx.strokeStyle = '#000'; ctx.lineWidth = 1.2; ctx.stroke(); });
    ctx.restore();
  }
  function shapeMenu(e, i) {
    const sh = cur.shapes[i], open = sh.t === 'line' || (sh.t === 'path' && !sh.closed), canClose = sh.pts && (sh.t === 'line' || sh.t === 'path') && sh.pts.length >= 3;
    sel = i; refresh();
    contextMenu(e.clientX, e.clientY, [{ header: 'This shape' },
      { icon: '✏️', label: sh.t === 'rect' || sh.t === 'ell' ? 'Edit its points (turns it into a free shape)' : 'Edit its points', action: () => startEditPts(i) },
      ...(canClose && open ? [{ icon: '⬠', label: 'Close the shape', action: () => { pushUndo(); if (sh.t === 'line') sh.t = 'poly'; else sh.closed = true; touch(); refresh(); } }] : []),
      ...(!open && sh.pts && (sh.t === 'poly' || sh.closed) ? [{ icon: '〰', label: 'Open the shape', action: () => { pushUndo(); if (sh.t === 'poly') sh.t = 'line'; else sh.closed = false; touch(); refresh(); } }] : []),
      { icon: '⧉', label: 'Duplicate', action: () => { pushUndo(); const c = JSON.parse(JSON.stringify(sh)); cur.shapes.push(c); moveShape(c, 4, 4); sel = cur.shapes.length - 1; touch(); refresh(); } },
      { icon: '⬆', label: 'Bring to front', action: () => { pushUndo(); cur.shapes.splice(i, 1); cur.shapes.push(sh); sel = cur.shapes.length - 1; touch(); refresh(); } },
      { icon: '⬇', label: 'Send to back', action: () => { pushUndo(); cur.shapes.splice(i, 1); cur.shapes.unshift(sh); sel = 0; touch(); refresh(); } },
      { icon: '🗑', label: 'Delete', action: () => { pushUndo(); cur.shapes.splice(i, 1); sel = -1; grp = []; touch(); refresh(); } }]);
  }
  cv.addEventListener('pointerdown', e => {
    if (e.button === 2) return;
    const p = toU(e);
    cv.setPointerCapture(e.pointerId);
    if (editPts >= 0) {
      const v = vertAt(e);
      if (v >= 0) { pushUndo(); drag = { kind: 'vert', i: v, moved: false }; return; }
      const m = midAt(e);
      if (m >= 0) { pushUndo(); ptsOf().splice(m + 1, 0, p); drag = { kind: 'vert', i: m + 1, moved: true }; draw(); return; }
      if (hit(rawU(e)) !== editPts) { endEditPts(); return; }
      return;
    }
    if (isSelTool(ed.tool)) {
      const h = handleAt(e), q = rawU(e);
      if (h >= 0) {
        // size or turn the shape, or the whole bundle about its middle
        const ids = pickedIds(), bb = selBox();
        pushUndo(); drag = { kind: h === 4 ? 'turn' : 'size', h, ids, os: ids.map(i => clone(cur.shapes[i])), bb, c: [(bb[0] + bb[2]) / 2, (bb[1] + bb[3]) / 2], start: q, moved: false };
        return;
      }
      const i = hit(q), box = selBox(), inBox = box && q[0] >= box[0] && q[0] <= box[2] && q[1] >= box[1] && q[1] <= box[3];
      // Shift-click adds a shape to the bundle, or takes it out
      if (e.shiftKey && i >= 0) { const ids = pickedIds(); setSel(ids.includes(i) ? ids.filter(x => x !== i) : [...ids, i]); refresh(); return; }
      // grab the bundle (any of its shapes, or anywhere in its box with the area tool) to move it all together
      const grab = multi() && (grp.includes(i) || ((ed.tool === 'area' || ed.tool === 'lasso') && inBox)) ? grp : ed.tool === 'select' && i >= 0 ? [i] : (ed.tool === 'area' || ed.tool === 'lasso') && sel >= 0 && inBox ? [sel] : null;
      if (grab) { if (grab !== grp) setSel(grab); pushUndo(); drag = { kind: 'move', ids: [...grab], os: grab.map(k => clone(cur.shapes[k])), bb: selBox(), start: q, moved: false }; refresh(); return; }
      // otherwise drag out a box: everything it touches is picked (Shift adds to what's picked already)
      marq = ed.tool === 'lasso' ? { a: q, b: q, loop: [q] } : { a: q, b: q }; drag = { kind: 'marq', add: e.shiftKey ? pickedIds() : [], at: i };
      if (!e.shiftKey) setSel([]);
      refresh(); return;
    }
    if (ed.tool === 'poly' || ed.tool === 'line') {
      if (!draft) draft = { t: ed.tool, pts: [] };
      if (draft.t === 'poly' && draft.pts.length > 2 && Math.hypot(p[0] - draft.pts[0][0], p[1] - draft.pts[0][1]) < 4) { finishPoints(true); return; }
      const l = draft.pts[draft.pts.length - 1];
      if (!l || Math.hypot(p[0] - l[0], p[1] - l[1]) > 0.5) draft.pts.push(p);
      draw(); return;
    }
    if (ed.tool === 'pen') { draft = { t: 'path', pts: [toU({ ...e, altKey: true, clientX: e.clientX, clientY: e.clientY })] }; drag = { kind: 'pen' }; return; }
    if (ed.tool === 'rect') { draft = { t: 'rect', x: p[0], y: p[1], w: 0, h: 0, o: p }; drag = { kind: 'box' }; return; }
    if (ed.tool === 'ell') { draft = { t: 'ell', cx: p[0], cy: p[1], rx: 0, ry: 0, o: p }; drag = { kind: 'box' }; return; }
  });
  cv.addEventListener('pointermove', e => {
    const p = toU(e);
    if (!drag) {
      hoverPt = p;
      if (draft && (draft.t === 'poly' || draft.t === 'line')) draft.hover = p;
      if (isSelTool(ed.tool)) { const h = handleAt(e), q = rawU(e), i = hit(q), box = selBox(), inBox = box && q[0] >= box[0] && q[0] <= box[2] && q[1] >= box[1] && q[1] <= box[3];
        cv.style.cursor = h === 4 ? 'grab' : h === 0 || h === 2 ? 'nwse-resize' : h === 1 || h === 3 ? 'nesw-resize' : (multi() && grp.includes(i)) || ((ed.tool === 'area' || ed.tool === 'lasso') && inBox) || (ed.tool === 'select' && i >= 0) ? 'move' : 'crosshair'; }
      else cv.style.cursor = 'crosshair';
      draw(); return;
    }
    if (drag.kind === 'move') {
      // the shape's top-left corner lands on the grid when snapping
      const q = rawU(e); let dx = q[0] - drag.start[0], dy = q[1] - drag.start[1];
      if (snapOn(e)) { dx = sn(drag.bb[0] + dx) - drag.bb[0]; dy = sn(drag.bb[1] + dy) - drag.bb[1]; }
      drag.ids.forEach((k, j) => { const o = clone(drag.os[j]); moveShape(o, dx, dy); cur.shapes[k] = o; }); drag.moved = true; draw(); return;
    }
    if (drag.kind === 'size') {
      // drag a corner; the opposite corner stays put. Shift keeps the proportions.
      const bb = drag.bb, fixed = [[bb[2], bb[3]], [bb[0], bb[3]], [bb[0], bb[1]], [bb[2], bb[1]]][drag.h];
      let q = p;
      if (e.shiftKey) { const w0 = bb[2] - bb[0] || 1, h0 = bb[3] - bb[1] || 1, k = Math.max(Math.abs(q[0] - fixed[0]) / w0, Math.abs(q[1] - fixed[1]) / h0); q = [fixed[0] + Math.sign(q[0] - fixed[0] || 1) * w0 * k, fixed[1] + Math.sign(q[1] - fixed[1] || 1) * h0 * k]; }
      if (Math.abs(q[0] - fixed[0]) < 1 || Math.abs(q[1] - fixed[1]) < 1) return;
      const nb = [Math.min(q[0], fixed[0]), Math.min(q[1], fixed[1]), Math.max(q[0], fixed[0]), Math.max(q[1], fixed[1])];
      drag.ids.forEach((k, j) => { cur.shapes[k] = resized(drag.os[j], bb, nb); }); drag.moved = true; draw(); return;
    }
    if (drag.kind === 'marq') { const q = rawU(e); marq.b = q; if (marq.loop) { const l = marq.loop[marq.loop.length - 1]; if (Math.hypot(q[0] - l[0], q[1] - l[1]) > 0.8) marq.loop.push(q); } draw(); return; }
    if (drag.kind === 'vert') { const pts = ptsOf(); if (pts) { pts[drag.i] = toU(e); drag.moved = true; draw(); } return; }
    if (drag.kind === 'turn') {
      const q = rawU(e), c = drag.c;
      let ang = Math.atan2(q[1] - c[1], q[0] - c[0]) - Math.atan2(drag.start[1] - c[1], drag.start[0] - c[0]);
      if (e.shiftKey || snapOn(e)) ang = Math.round(ang / (Math.PI / 12)) * Math.PI / 12; // 15° steps
      drag.ids.forEach((k, j) => { cur.shapes[k] = ang ? clean(turned(drag.os[j], c, ang)) : clone(drag.os[j]); }); drag.moved = true; draw(); return;
    }
    if (drag.kind === 'pen') { const q = toU({ clientX: e.clientX, clientY: e.clientY, altKey: true }), l = draft.pts[draft.pts.length - 1]; if (Math.hypot(q[0] - l[0], q[1] - l[1]) > 1.2) { draft.pts.push(q); draw(); } return; }
    if (drag.kind === 'box') {
      const o = draft.o;
      if (draft.t === 'rect') { draft.x = Math.min(o[0], p[0]); draft.y = Math.min(o[1], p[1]); draft.w = Math.abs(p[0] - o[0]); draft.h = Math.abs(p[1] - o[1]); }
      else { draft.cx = (o[0] + p[0]) / 2; draft.cy = (o[1] + p[1]) / 2; draft.rx = Math.abs(p[0] - o[0]) / 2; draft.ry = Math.abs(p[1] - o[1]) / 2; }
      draw();
    }
  });
  cv.addEventListener('pointerup', () => {
    const d = drag; drag = null; if (!d) return;
    if (d.kind === 'marq') {
      const m = marq; marq = null;
      const ps = m.loop || [m.a, m.b], xs = ps.map(q => q[0]), ys = ps.map(q => q[1]), r = [Math.min(...xs), Math.min(...ys), Math.max(...xs), Math.max(...ys)]; // a loop ends where it began, so measure all of it
      // a click rather than a drag picks just the shape under the pointer
      const loop = m.loop && m.loop.length > 2 ? m.loop : null;
      const got = r[2] - r[0] < 1 && r[3] - r[1] < 1 ? (d.at >= 0 ? [d.at] : []) : cur.shapes.map((x, i) => (loop ? touchesLoop(x, loop) : touches(x, r)) ? i : -1).filter(i => i >= 0);
      setSel([...d.add, ...got]); refresh(); return;
    }
    if (d.kind === 'vert') { if (d.moved) touch(); else undo.pop(); refresh(); return; }
    if (d.kind === 'move' || d.kind === 'size' || d.kind === 'turn') { if (d.moved) touch(); else undo.pop(); refresh(); return; }
    if (d.kind === 'pen') {
      const dr = draft; draft = null;
      if (dr.pts.length < 3) { draw(); return; }
      // a stroke that ends near where it started becomes a filled shape
      const a = dr.pts[0], z = dr.pts[dr.pts.length - 1], closed = Math.hypot(a[0] - z[0], a[1] - z[1]) < 7;
      const pts = dr.pts.filter((_, i) => i % 2 === 0 || i === dr.pts.length - 1);
      commitShape({ t: 'path', pts, closed, ...newShapeStyle() });
      return;
    }
    if (d.kind === 'box') {
      const dr = draft; draft = null; delete dr.o;
      if ((dr.t === 'rect' ? Math.min(dr.w, dr.h) : Math.min(dr.rx, dr.ry)) < 1) { draw(); return; }
      commitShape({ ...dr, ...newShapeStyle() });
    }
  });
  cv.addEventListener('dblclick', () => finishPoints());
  // turn the selected shape: mouse wheel, or A / D (15° steps when snapping, 5° otherwise; Shift for 1°)
  let lastTurn = 0;
  function turnSel(dir, ev) {
    const ids = pickedIds(); if (!ids.length) return false;
    const step = ev.shiftKey ? 1 : ed.snap && !ev.altKey ? 15 : 5;
    if (Date.now() - lastTurn > 700) pushUndo(); // one undo step per burst of turning
    lastTurn = Date.now();
    const bb = selBox(), c = [(bb[0] + bb[2]) / 2, (bb[1] + bb[3]) / 2];
    for (const i of ids) cur.shapes[i] = clean(turned(cur.shapes[i], c, dir * step * Math.PI / 180));
    touch(); draw(); clearTimeout(turnSel.t); turnSel.t = setTimeout(drawSide, 300);
    return true;
  }
  cv.addEventListener('wheel', e => { if (pickedIds().length && !e.ctrlKey && turnSel(Math.sign(e.deltaY || e.deltaX), e)) e.preventDefault(); }, { passive: false });
  cv.addEventListener('pointerleave', () => { hoverPt = null; if (!drag) draw(); });
  // ---------- ready-made shapes: drag from the gallery, or click to drop in the middle ----------
  function placeShape(i, at) {
    const def = SHAPES[i]; if (!def) return;
    let [x, y] = at || [0, 0];
    if (ed.snap) { x = sn(x); y = sn(y); }
    const sh = { ...makeShape(def, x, y, 40), ...newShapeStyle() };
    if (def.t === 'line' && !sh.fill) sh.stroke = true;
    pushUndo(); cur.shapes.push(sh); grp = []; sel = cur.shapes.length - 1; ed.tool = 'select'; syncTools(); touch(); refresh();
  }
  const gal = pane.querySelector('#af-gallery');
  pane.querySelector('#af-gal-btn').onclick = () => { ed.gallery = !ed.gallery; gal.hidden = !ed.gallery; pane.querySelector('#af-gal-btn').classList.toggle('on', ed.gallery); resize(); };
  gal.addEventListener('click', e => { const b = e.target.closest('[data-shape]'); if (b) placeShape(+b.dataset.shape); });
  gal.addEventListener('dragstart', e => { const b = e.target.closest('[data-shape]'); if (!b) return; e.dataTransfer.setData('text/x-lf-shape', b.dataset.shape); e.dataTransfer.effectAllowed = 'copy'; });
  cv.addEventListener('dragover', e => { if ([...e.dataTransfer.types].includes('text/x-lf-shape')) { e.preventDefault(); e.dataTransfer.dropEffect = 'copy'; hoverPt = toU(e); draw(); } });
  cv.addEventListener('drop', e => { const i = e.dataTransfer.getData('text/x-lf-shape'); if (i === '') return; e.preventDefault(); hoverPt = null; placeShape(+i, rawU(e)); });
  cv.addEventListener('contextmenu', e => {
    e.preventDefault();
    if (draft) { draft = null; draw(); return; }
    // while editing points: right-click a point to remove it
    if (editPts >= 0) { const v = vertAt(e), sh = cur.shapes[editPts]; if (v >= 0 && sh.pts.length > (sh.t === 'poly' || sh.closed ? 3 : 2)) { pushUndo(); sh.pts.splice(v, 1); touch(); refresh(); } else if (v < 0) endEditPts(); return; }
    const i = hit(rawU(e));
    if (i >= 0 && multi() && grp.includes(i)) {
      contextMenu(e.clientX, e.clientY, [{ header: `${grp.length} shapes` }, { icon: '⧉', label: 'Duplicate them', action: () => groupAct('dup') }, { icon: '⬆', label: 'Bring to front', action: () => groupAct('gfront') }, { icon: '⬇', label: 'Send to back', action: () => groupAct('gback') }, { icon: '🗑', label: `Delete all ${grp.length}`, action: () => groupAct('del') }]);
      return;
    }
    if (i >= 0) { grp = []; shapeMenu(e, i); return; }
    if (sel >= 0) { sel = -1; grp = []; refresh(); }
  });

  const pickTool = k => { finishPoints(); draft = null; editPts = -1; ed.tool = k; if (!isSelTool(k)) { sel = -1; grp = []; } syncTools(); refresh(); };
  const selBtn = pane.querySelector('[data-selgroup]');
  selBtn.oncontextmenu = ev => { ev.preventDefault(); contextMenu(ev.clientX, ev.clientY, [{ header: 'Select tools' }, ...SEL_TOOLS.map(([k, i, l]) => ({ icon: i, label: l + (k === (isSelTool(ed.tool) ? ed.tool : lastSel) ? '  ✓' : ''), action: () => pickTool(k) }))]); };
  pane.querySelectorAll('[data-tool]').forEach(b => b.onclick = () => pickTool(b.dataset.selgroup ? (isSelTool(ed.tool) ? ed.tool : lastSel) : b.dataset.tool));
  const doUndo = () => { if (!undo.length) return; redo.push(snap()); cur.shapes = JSON.parse(undo.pop()); sel = -1; grp = []; touch(); refresh(); };
  const doRedo = () => { if (!redo.length) return; undo.push(snap()); cur.shapes = JSON.parse(redo.pop()); sel = -1; grp = []; touch(); refresh(); };
  pane.querySelector('#af-undo').onclick = doUndo;
  pane.querySelector('#af-redo').onclick = doRedo;
  pane.querySelector('#af-snap').onchange = e => { ed.snap = e.target.checked; draw(); };
  pane.querySelector('#af-bg').onchange = e => { ed.bg = e.target.value; draw(); };
  pane.querySelector('#af-name').oninput = e => { cur.name = e.target.value || 'Untitled icon'; touch(); drawList(); };
  pane.querySelector('#af-group').oninput = e => { cur.group = e.target.value; touch(); drawList(); };
  const typing = () => /INPUT|TEXTAREA|SELECT/.test(document.activeElement?.tagName || '');
  const onKey = e => {
    if (!document.body.contains(cv) || typing()) return;
    if (e.key === 'Enter') { finishPoints(); return; }
    if (editPts >= 0 && (e.key === 'Escape' || e.key === 'Enter')) { e.preventDefault(); endEditPts(); return; }
    if (e.key === 'Escape') { draft = null; sel = -1; grp = []; refresh(); return; }
    if ((e.key === 'Delete' || e.key === 'Backspace') && pickedIds().length) { e.preventDefault(); groupAct('del'); return; }
    // Ctrl+A picks every shape
    if ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === 'a' && cur.shapes.length) { e.preventDefault(); e.stopImmediatePropagation(); setSel(cur.shapes.map((_, i) => i)); if (!isSelTool(ed.tool)) ed.tool = 'select'; syncTools(); refresh(); return; }
    if (pickedIds().length && !e.ctrlKey && !e.metaKey && (e.key === 'a' || e.key === 'A' || e.key === 'd' || e.key === 'D')) { e.preventDefault(); e.stopImmediatePropagation(); turnSel(e.key.toLowerCase() === 'a' ? -1 : 1, e); return; }
    if (pickedIds().length && e.key.startsWith('Arrow')) { e.preventDefault(); const st = e.shiftKey ? 5 : 1; pushUndo(); for (const i of pickedIds()) moveShape(cur.shapes[i], e.key === 'ArrowLeft' ? -st : e.key === 'ArrowRight' ? st : 0, e.key === 'ArrowUp' ? -st : e.key === 'ArrowDown' ? st : 0); touch(); refresh(); return; }
    if ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === 'z') { e.preventDefault(); e.stopImmediatePropagation(); e.shiftKey ? doRedo() : doUndo(); }
    else if ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === 'y') { e.preventDefault(); e.stopImmediatePropagation(); doRedo(); }
  };
  window.addEventListener('keydown', onKey, true);
  const ro = new ResizeObserver(resize); ro.observe(pane.querySelector('.af-stage'));
  drawList(); drawSide(); resize();
  loadTrace().then(draw);
  return () => { window.removeEventListener('keydown', onKey, true); ro.disconnect(); };
}
