// Floating icons: right-click a sidebar tab → “Floating icon”. Each one is a button you can drag anywhere (like the
// dice tray); clicking it opens that page in a small window over whatever you're doing. Drag the window by its
// title, pull any edge or corner to size it, or snap it to half or a quarter of the screen.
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
}

const clampFab = (f, fab) => { const S = 48, m = 6; Object.assign(fab.style, { left: Math.max(m, Math.min(innerWidth - S - m, f.x * innerWidth)) + 'px', top: Math.max(m, Math.min(innerHeight - S - m, f.y * innerHeight)) + 'px' }); };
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
    <button class="icon small" data-fw="snap" title="Half or a quarter of the screen">▣</button><button class="icon small" data-fw="reload" title="Refresh">⟳</button><button class="icon small" data-fw="page" title="Open as the full page">⤢</button><button class="icon small" data-fw="close" title="Close (the icon stays)">✕</button></div>
    <div class="fw-body"></div>`;
  document.body.append(fab, win);
  const body = win.querySelector('.fw-body');
  els.set(f.href, { fab, win, body, cleanup: null });
  clampFab(f, fab);
  // the icon: drag to move, click to open or close
  let drag = null;
  fab.addEventListener('pointerdown', ev => { if (ev.button !== 0) return; drag = { sx: ev.clientX, sy: ev.clientY, r: fab.getBoundingClientRect(), moved: false }; fab.setPointerCapture(ev.pointerId); });
  fab.addEventListener('pointermove', ev => { if (!drag) return; const dx = ev.clientX - drag.sx, dy = ev.clientY - drag.sy; if (!drag.moved && Math.hypot(dx, dy) < 6) return; drag.moved = true; f.x = (drag.r.left + dx) / innerWidth; f.y = (drag.r.top + dy) / innerHeight; clampFab(f, fab); });
  fab.addEventListener('pointerup', () => { if (!drag) return; const d = drag; drag = null; if (d.moved) keep(); else (f.open ? closeWin(f) : openWin(f)); });
  fab.addEventListener('contextmenu', ev => { ev.preventDefault(); contextMenu(ev.clientX, ev.clientY, [{ header: f.label }, { icon: f.open ? '✕' : '🪟', label: f.open ? 'Close the window' : 'Open the window', action: () => f.open ? closeWin(f) : openWin(f) }, { icon: '⤢', label: 'Open as the full page', action: () => { location.hash = f.href; } }, { icon: '🗑', label: 'Remove this floating icon', action: () => removeFloater(f.href) }]); });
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
    if (a === 'page') { closeWin(f); location.hash = f.href; }
    if (a === 'snap') {
      const set = s => () => { f.snap = s; keep(); placeWin(f, win); };
      contextMenu(ev.clientX, ev.clientY, [{ header: 'Window size' }, { icon: '◧', label: 'Left half', action: set('left') }, { icon: '◨', label: 'Right half', action: set('right') },
        { icon: '◰', label: 'Top-left quarter', action: set('tl') }, { icon: '◳', label: 'Top-right quarter', action: set('tr') }, { icon: '◱', label: 'Bottom-left quarter', action: set('bl') }, { icon: '◲', label: 'Bottom-right quarter', action: set('br') },
        { icon: '↺', label: 'Free size (drag the corner)', action: set(null) }]);
    }
  });
  if (f.open) openWin(f);
}

export function initFloaters(render) {
  renderInto = render; load();
  // pages need the world loaded first, so draw after the app's first route
  setTimeout(() => list.forEach(build), 0);
  addEventListener('resize', () => list.forEach(f => { const e = els.get(f.href); if (e) { clampFab(f, e.fab); if (f.open) placeWin(f, e.win); } }));
  // a different world was opened: redraw open windows with it
  let wid = null; addEventListener('hashchange', () => setTimeout(async () => { const { W } = await import('../store.js'); const id = W()?.id || null; if (id !== wid) { wid = id; list.forEach(f => f.open && draw(f)); } }, 50));
}
