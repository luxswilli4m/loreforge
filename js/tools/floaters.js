// Floating icons: right-click a sidebar tab → “Floating icon”. Each one is a button you can drag anywhere (like the
// dice tray); clicking it opens that page in a small window over whatever you're doing. Drag the window by its
// title, pull any edge or corner to size it, or snap it to half or a quarter of the screen. ⤢ opens the page in a
// window of its own (for a second screen); the main window stays where it is.
// Drop an icon on the 🎲 and it docks there, making a quick toolbar that can fold away behind a small arrow.
import { esc, contextMenu } from '../util.js';

const KEY = 'lf-floaters';
let list = [], renderInto = null;
const els = new Map(); // href → { fab, win, body, cleanup }
const load = () => { try { list = JSON.parse(localStorage.getItem(KEY) || '[]').filter(f => f?.href); } catch { list = []; } };
const keep = () => { try { localStorage.setItem(KEY, JSON.stringify(list)); } catch { /* storage unavailable */ } };
// windows stack between the page (and the dice tray, 80) and dialogs (100): bringing one forward reorders them all
const stack = [];
const front = win => { const i = stack.indexOf(win); if (i >= 0) stack.splice(i, 1); stack.push(win); stack.forEach((x, k) => { x.style.zIndex = 82 + Math.min(k, 15); }); };

export const hasFloater = href => list.some(f => f.href === href);
export function addFloater({ href, label, icon }) {
  if (hasFloater(href)) return;
  const n = list.length, f = { href, label, icon, x: Math.max(0.02, 0.94 - 0.05 * (n + 1)), y: 0.9, open: false, win: null };
  list.push(f); keep(); build(f); openWin(f);
}
export function removeFloater(href) {
  closeWin(list.find(f => f.href === href));
  list = list.filter(f => f.href !== href); keep();
  const e = els.get(href); if (e) { e.fab.remove(); e.win.remove(); els.delete(href); }
  layoutDock();
}

const clampFab = (f, fab) => { if (f.docked) return;  const S = 48, m = 6; Object.assign(fab.style, { left: Math.max(m, Math.min(innerWidth - S - m, f.x * innerWidth)) + 'px', top: Math.max(m, Math.min(innerHeight - S - m, f.y * innerHeight)) + 'px' }); };
const SNAP = { left: [0, 0, .5, 1], right: [.5, 0, .5, 1], tl: [0, 0, .5, .5], tr: [.5, 0, .5, .5], bl: [0, .5, .5, .5], br: [.5, .5, .5, .5] };
function placeWin(f, win) {
  const v = f.snap && SNAP[f.snap];
  const r = v ? { x: v[0] * innerWidth, y: v[1] * innerHeight, w: v[2] * innerWidth, h: v[3] * innerHeight }
    : f.win || (() => { const k = Math.max(0, list.indexOf(f)) % 6; return { w: Math.min(560, innerWidth - 40), h: Math.min(520, innerHeight - 80), x: Math.max(10, innerWidth - Math.min(560, innerWidth - 40) - 80 - 34 * k), y: 60 + 34 * k }; })();
  const w = Math.max(260, Math.min(innerWidth, r.w)), h = Math.max(160, Math.min(innerHeight, r.h));
  Object.assign(win.style, { width: w + 'px', height: h + 'px', left: Math.max(0, Math.min(innerWidth - Math.min(w, 120), r.x)) + 'px', top: Math.max(0, Math.min(innerHeight - 40, r.y)) + 'px' });
  win.classList.toggle('snapped', !!v);
}
function openWin(f) {
  const e = els.get(f.href); if (!e) return;
  f.open = true; keep(); e.fab.classList.add('on'); e.win.classList.remove('hidden'); front(e.win); placeWin(f, e.win); draw(f);
}
function closeWin(f) {
  const e = f && els.get(f.href); if (!e) return;
  f.open = false; keep(); e.fab.classList.remove('on'); e.win.classList.add('hidden');
  if (typeof e.cleanup === 'function') { try { e.cleanup(); } catch (err) { console.error(err); } } e.cleanup = null; e.body.innerHTML = '';
}
// the page in a window of its own, beside this one (another screen, say); both stay in step as either saves
function ownWindow(f) {
  const url = location.origin + location.pathname + f.href;
  const wdw = window.open(url, 'lf-' + f.href.replace(/[^a-z0-9]/gi, ''), 'popup,width=1200,height=820');
  if (!wdw) import('../util.js').then(U => U.toast('Your browser blocked the new window. Allow pop-ups for Loreforge and try again.'));
}
function draw(f) {
  const e = els.get(f.href); if (!e) return;
  if (typeof e.cleanup === 'function') { try { e.cleanup(); } catch (err) { console.error(err); } }
  const body = e.body.cloneNode(false); e.body.replaceWith(body); e.body = body; // fresh element: no stale listeners
  try { e.cleanup = renderInto(body, f.href); } catch (err) { console.error(err); body.innerHTML = `<p class="muted">This page couldn’t open in a window: ${esc(err.message)}</p>`; }
}

function build(f) {
  const fab = document.createElement('button'), win = document.createElement('div');
  fab.className = 'float-fab'; fab.title = `${f.label} — click to open, drag to move, right-click for options`; fab.textContent = f.icon;
  win.className = 'float-win hidden';
  win.innerHTML = `<div class="fw-head"><span class="fw-title">${esc(f.icon)} ${esc(f.label)}</span><span style="flex:1"></span>
    <button class="icon small" data-fw="snap" title="Half or a quarter of the screen">▣</button><button class="icon small" data-fw="reload" title="Refresh">⟳</button><button class="icon small" data-fw="page" title="Open in a window of its own (move it to another screen)">⤢</button><button class="icon small" data-fw="close" title="Close (the icon stays)">✕</button></div>
    <div class="fw-body"></div>`;
  document.body.append(fab, win);
  const body = win.querySelector('.fw-body');
  els.set(f.href, { fab, win, body, cleanup: null });
  clampFab(f, fab);
  // the icon: drag to move, click to open or close
  let drag = null;
  fab.addEventListener('pointerdown', ev => { if (ev.button !== 0) return; ev.preventDefault(); drag = { sx: ev.clientX, sy: ev.clientY, r: fab.getBoundingClientRect(), moved: false }; fab.setPointerCapture(ev.pointerId); });
  fab.addEventListener('pointermove', ev => {
    if (!drag) return; const dx = ev.clientX - drag.sx, dy = ev.clientY - drag.sy;
    if (!drag.moved && Math.hypot(dx, dy) < (f.docked ? 14 : 6)) return;
    if (!drag.moved && f.docked) { f.docked = false; fab.classList.remove('docked'); layoutDock(); } // pulled off the toolbar
    drag.moved = true; f.x = (drag.r.left + dx) / innerWidth; f.y = (drag.r.top + dy) / innerHeight; clampFab(f, fab);
    document.getElementById('dice-fab')?.classList.toggle('dock-target', overDice(fab));
  });
  fab.addEventListener('pointerup', () => {
    if (!drag) return; const d = drag; drag = null; document.getElementById('dice-fab')?.classList.remove('dock-target');
    if (d.moved) { if (overDice(fab)) { f.docked = true; list.splice(list.indexOf(f), 1); list.push(f); dockState.folded = false; saveDock(); } keep(); layoutDock(); }
    else (f.open ? closeWin(f) : openWin(f));
  });
  fab.addEventListener('contextmenu', ev => { ev.preventDefault(); contextMenu(ev.clientX, ev.clientY, [{ header: f.label }, { icon: f.open ? '✕' : '🪟', label: f.open ? 'Close the window' : 'Open the window', action: () => f.open ? closeWin(f) : openWin(f) }, { icon: '⤢', label: 'Open in a window of its own', action: () => ownWindow(f) }, ...(f.docked ? [{ icon: '↗', label: 'Undock from the dice', action: () => { f.docked = false; const r = fab.getBoundingClientRect(); f.x = r.left / innerWidth; f.y = (r.top + 60) / innerHeight; keep(); layoutDock(); clampFab(f, fab); } }] : []), { icon: '🗑', label: 'Remove this floating icon', action: () => { removeFloater(f.href); layoutDock(); } }]); });
  // the window: bring to front, drag by the title bar, resize from the corner (CSS resize), snap
  win.addEventListener('pointerdown', () => front(win), true);
  const head = win.querySelector('.fw-head');
  head.addEventListener('pointerdown', ev => {
    if (ev.button !== 0 || ev.target.closest('button')) return;
    const r = win.getBoundingClientRect(), sx = ev.clientX, sy = ev.clientY; head.setPointerCapture(ev.pointerId);
    if (f.snap) { f.snap = null; f.win = { ...(f.win || {}), w: Math.min(560, r.width), h: Math.min(520, r.height), x: r.left, y: r.top }; }
    const mv = e2 => { f.win = { ...(f.win || { w: r.width, h: r.height }), w: f.win?.w || r.width, h: f.win?.h || r.height, x: r.left + e2.clientX - sx, y: r.top + e2.clientY - sy }; placeWin(f, win); };
    const up = () => { head.removeEventListener('pointermove', mv); head.removeEventListener('pointerup', up); keep(); };
    head.addEventListener('pointermove', mv); head.addEventListener('pointerup', up);
  });
  head.addEventListener('dblclick', ev => { if (ev.target.closest('button')) return; f.snap = f.snap ? null : 'right'; keep(); placeWin(f, win); });
  let rz = null;
  new ResizeObserver(() => { if (win.classList.contains('hidden') || !win.dataset.userSize) return; clearTimeout(rz); rz = setTimeout(() => { const r = win.getBoundingClientRect(); f.snap = null; f.win = { x: r.left, y: r.top, w: r.width, h: r.height }; win.classList.remove('snapped'); keep(); }, 150); }).observe(win);
  win.addEventListener('pointerdown', ev => { const r = win.getBoundingClientRect(); if (ev.clientX > r.right - 18 && ev.clientY > r.bottom - 18) win.dataset.userSize = '1'; });
  win.addEventListener('pointerup', () => setTimeout(() => delete win.dataset.userSize, 200));
  head.addEventListener('click', ev => {
    const a = ev.target.closest('[data-fw]')?.dataset.fw; if (!a) return;
    if (a === 'close') closeWin(f);
    if (a === 'reload') draw(f);
    if (a === 'page') { closeWin(f); ownWindow(f); }
    if (a === 'snap') {
      const set = s => () => { f.snap = s; keep(); placeWin(f, win); };
      contextMenu(ev.clientX, ev.clientY, [{ header: 'Window size' }, { icon: '◧', label: 'Left half', action: set('left') }, { icon: '◨', label: 'Right half', action: set('right') },
        { icon: '◰', label: 'Top-left quarter', action: set('tl') }, { icon: '◳', label: 'Top-right quarter', action: set('tr') }, { icon: '◱', label: 'Bottom-left quarter', action: set('bl') }, { icon: '◲', label: 'Bottom-right quarter', action: set('br') },
        { icon: '↺', label: 'Free size (drag the corner)', action: set(null) }]);
    }
  });
  if (f.open) openWin(f);
}

// ---------- docking onto the 🎲: a quick toolbar ----------
const DOCK_KEY = 'lf-dock';
const dockState = (() => { try { return JSON.parse(localStorage.getItem(DOCK_KEY) || '{}'); } catch { return {}; } })();
const saveDock = () => { try { localStorage.setItem(DOCK_KEY, JSON.stringify(dockState)); } catch { /* storage unavailable */ } };
let arrow = null;
const shown = el => !!el && el.getClientRects().length > 0 && getComputedStyle(el).visibility !== 'hidden'; // fixed elements have no offsetParent
function overDice(fab) {
  const d = document.getElementById('dice-fab'); if (!shown(d)) return false;
  const a = d.getBoundingClientRect(), b = fab.getBoundingClientRect();
  return Math.hypot((a.left + a.right) / 2 - (b.left + b.right) / 2, (a.top + a.bottom) / 2 - (b.top + b.bottom) / 2) < (a.width + b.width) / 2 + 6;
}
// which way the toolbar grows. The screen is cut by its two diagonals into four triangles: with the dice in the top or
// bottom triangle the toolbar runs sideways, in the left or right one it runs up or down. It grows away from the
// nearer edge, and turns round if there isn't room that way.
export function dockDirection(cx, cy, W, H, need) {
  const u = cy / H, v = cx / W, sideways = (u < v && u < 1 - v) || (u > v && u > 1 - v);
  if (sideways) { const right = W - cx, left = cx; let dx = right >= left ? 1 : -1; if ((dx > 0 ? right : left) < need && (dx > 0 ? left : right) > (dx > 0 ? right : left)) dx = -dx; return [dx, 0]; }
  const down = H - cy, up = cy; let dy = down >= up ? 1 : -1; if ((dy > 0 ? down : up) < need && (dy > 0 ? up : down) > (dy > 0 ? down : up)) dy = -dy; return [0, dy];
}
export function layoutDock() {
  const dice = document.getElementById('dice-fab'), docked = list.filter(f => f.docked && els.has(f.href));
  if (!arrow) { arrow = document.createElement('button'); arrow.className = 'dock-arrow'; document.body.append(arrow);
    arrow.addEventListener('click', () => { dockState.folded = !dockState.folded; saveDock(); layoutDock(); }); }
  const hidden = !shown(dice) || !docked.length;
  arrow.classList.toggle('hidden', hidden);
  if (hidden) { docked.forEach(f => { const e = els.get(f.href); e.fab.classList.add('docked'); e.fab.classList.toggle('hidden', !shown(dice)); }); return; }
  // the dice tilts and grows a little while its tray is open; measure its untilted size so the toolbar doesn't jump away
  const b = dice.getBoundingClientRect(), cx = (b.left + b.right) / 2, cy = (b.top + b.bottom) / 2, r = { width: dice.offsetWidth, height: dice.offsetHeight }, S = 44, gap = 8, step = S + gap;
  const need = r.width / 2 + docked.length * step + 30;
  const [dx, dy] = dockDirection(cx, cy, innerWidth, innerHeight, need);
  const at = k => [cx + dx * (r.width / 2 + gap + S / 2 + k * step), cy + dy * (r.height / 2 + gap + S / 2 + k * step)];
  docked.forEach((f, k) => { const e = els.get(f.href), [x, y] = at(k); e.fab.classList.add('docked'); e.fab.classList.toggle('hidden', !!dockState.folded); Object.assign(e.fab.style, { left: (x - S / 2) + 'px', top: (y - S / 2) + 'px' }); });
  list.filter(f => !f.docked).forEach(f => { const e = els.get(f.href); if (e) { e.fab.classList.remove('docked', 'hidden'); } });
  // the arrow: at the end of the toolbar to fold it, or beside the dice to open it again
  const folded = !!dockState.folded, [ax, ay] = folded ? [cx + dx * (r.width / 2 + 14), cy + dy * (r.height / 2 + 14)] : (() => { const [x, y] = at(docked.length - 1); return [x + dx * (S / 2 + 14), y + dy * (S / 2 + 14)]; })();
  const out = dx > 0 ? '›' : dx < 0 ? '‹' : dy > 0 ? '⌄' : '⌃', back = dx > 0 ? '‹' : dx < 0 ? '›' : dy > 0 ? '⌃' : '⌄';
  arrow.textContent = folded ? out : back; arrow.title = folded ? `Show the ${docked.length} docked tool${docked.length === 1 ? '' : 's'}` : 'Fold the toolbar away';
  arrow.classList.toggle('folded', folded); arrow.dataset.n = folded ? docked.length : '';
  Object.assign(arrow.style, { left: (ax - 11) + 'px', top: (ay - 11) + 'px' });
}

export function initFloaters(render) {
  renderInto = render; load();
  // pages need the world loaded first, so draw after the app's first route
  setTimeout(() => {
    list.forEach(build); layoutDock();
    // the toolbar follows the dice wherever it's dragged, and hides with it
    const dice = document.getElementById('dice-fab');
    if (dice) new MutationObserver(() => layoutDock()).observe(dice, { attributes: true, attributeFilter: ['style', 'class'] });
    new MutationObserver(() => layoutDock()).observe(document.body, { attributes: true, attributeFilter: ['class'] });
  }, 0);
  addEventListener('resize', () => { list.forEach(f => { const e = els.get(f.href); if (e && !f.docked) { clampFab(f, e.fab); } if (e && f.open) placeWin(f, e.win); }); layoutDock(); });
  // a different world was opened: redraw open windows with it
  let wid = null; addEventListener('hashchange', () => setTimeout(async () => { const { W } = await import('../store.js'); const id = W()?.id || null; if (id !== wid) { wid = id; list.forEach(f => f.open && draw(f)); } }, 50));
}
