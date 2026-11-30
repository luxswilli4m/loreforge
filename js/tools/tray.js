// Floating dice tray available on every page (the 🎲 button bottom-right).
import { rollAndLog, rollHTML, history } from './dice.js';
import { esc, toast } from '../util.js';
import { openDiceTable } from './diceTable.js';
import { hooks } from '../store.js';

// ---------- the 🎲 button can be dragged anywhere; Ctrl+Z puts it back ----------
const POS_KEY = 'loreforge:dice-fab';
const fabUndo = [], fabRedo = [];
let lastWorldEdit = 0;
hooks.afterSave.push(() => { lastWorldEdit = Date.now(); });
const readPos = () => { try { return JSON.parse(localStorage.getItem(POS_KEY) || 'null'); } catch { return null; } };
const writePos = p => { try { if (p) localStorage.setItem(POS_KEY, JSON.stringify(p)); else localStorage.removeItem(POS_KEY); } catch { /* storage unavailable */ } };
let placeFab = () => {};
// Ctrl+Z / Ctrl+Y: a button move is undone first if it happened after your last change to the world
export function fabUndoStep(redo = false) {
  const from = redo ? fabRedo : fabUndo, to = redo ? fabUndo : fabRedo;
  const top = from[from.length - 1];
  if (!top || top.t < lastWorldEdit) return false;
  from.pop(); to.push({ pos: readPos(), t: top.t });
  writePos(top.pos); placeFab(); return true;
}

let open = false;
export function initTray() {
  const fab = document.createElement('button');
  fab.id = 'dice-fab'; fab.title = 'Dice tray'; fab.textContent = '🎲';
  const tray = document.createElement('div');
  tray.id = 'dice-tray'; tray.className = 'hidden';
  tray.innerHTML = `<div class="row"><b style="flex:1">Dice tray</b><button class="icon small" data-close>✕</button></div>
    <div class="dice-buttons">${['d4', 'd6', 'd8', 'd10', 'd12', 'd20', 'd100'].map(d => `<button data-roll="1${d}">${d}</button>`).join('')}<button data-roll="adv">Adv</button><button data-roll="dis">Dis</button></div>
    <div class="row" style="margin-top:8px"><input id="tray-expr" placeholder="2d6+3"><button class="primary shrink" data-go>Roll</button></div>
    <button class="dt-open" data-table>🎲 Open the dice table <span class="muted small">— roll real dice on a tray</span></button>
    <div id="tray-out"></div><div id="tray-hist" class="dice-hist"></div>`;
  document.body.append(fab, tray);
  // where the button sits: saved as a share of the window, so it stays in the same spot when the window changes size
  placeFab = () => {
    const p = readPos(), S = 54, m = 6;
    if (!p) { fab.style.left = fab.style.top = ''; fab.style.right = ''; fab.style.bottom = ''; fab.classList.remove('moved'); placeTray(); return; }
    const x = Math.max(m, Math.min(innerWidth - S - m, p.x * innerWidth)), y = Math.max(m, Math.min(innerHeight - S - m, p.y * innerHeight));
    Object.assign(fab.style, { left: x + 'px', top: y + 'px', right: 'auto', bottom: 'auto' }); fab.classList.add('moved'); placeTray();
  };
  // the tray opens beside the button, on whichever side has room
  const placeTray = () => {
    const r = fab.getBoundingClientRect(), tw = 320, th = Math.min(tray.offsetHeight || 420, innerHeight - 20);
    const left = r.left + r.width / 2 > innerWidth / 2 ? r.right - tw : r.left, top = r.top > innerHeight / 2 ? r.top - th - 12 : r.bottom + 12;
    Object.assign(tray.style, { left: Math.max(10, Math.min(innerWidth - tw - 10, left)) + 'px', top: Math.max(10, Math.min(innerHeight - th - 10, top)) + 'px', right: 'auto', bottom: 'auto' });
  };
  let drag = null;
  fab.addEventListener('pointerdown', e => { if (e.button !== 0) return; drag = { sx: e.clientX, sy: e.clientY, r: fab.getBoundingClientRect(), moved: false, before: readPos() }; fab.setPointerCapture(e.pointerId); });
  fab.addEventListener('pointermove', e => {
    if (!drag) return;
    const dx = e.clientX - drag.sx, dy = e.clientY - drag.sy;
    if (!drag.moved && Math.hypot(dx, dy) < 6) return;
    drag.moved = true; fab.classList.add('dragging');
    writePos({ x: (drag.r.left + dx) / innerWidth, y: (drag.r.top + dy) / innerHeight }); placeFab();
  });
  fab.addEventListener('pointerup', () => {
    if (!drag) return; const d = drag; drag = null; fab.classList.remove('dragging');
    if (d.moved) { fabUndo.push({ pos: d.before, t: Date.now() }); fabRedo.length = 0; fab.dataset.justMoved = '1'; setTimeout(() => delete fab.dataset.justMoved, 0); }
  });
  fab.addEventListener('dblclick', e => e.preventDefault());
  window.addEventListener('resize', placeFab);
  placeFab();
  const out = tray.querySelector('#tray-out'), hist = tray.querySelector('#tray-hist'), input = tray.querySelector('#tray-expr');
  const draw = () => {
    out.innerHTML = history[0] ? rollHTML(history[0], esc) : '<p class="muted small">Click a die or type a roll.</p>';
    hist.innerHTML = history.slice(1, 6).map(h => `<button class="hist-row" data-roll="${esc(h.input)}"><b>${h.total}</b><span>${esc(h.input)}</span></button>`).join('');
  };
  const roll = e => { try { rollAndLog(e); } catch (err) { toast(err.message); } };
  const toggle = v => { open = v ?? !open; tray.classList.toggle('hidden', !open); fab.classList.toggle('on', open); if (open) { draw(); placeTray(); input.focus(); } };
  fab.onclick = () => { if (fab.dataset.justMoved) return; toggle(); };
  tray.addEventListener('click', e => {
    const b = e.target.closest('[data-roll]'); if (b) roll(b.dataset.roll);
    if (e.target.closest('[data-go]')) roll(input.value);
    if (e.target.closest('[data-close]')) toggle(false);
    if (e.target.closest('[data-table]')) { openDiceTable(); toggle(false); }
  });
  input.addEventListener('keydown', e => { if (e.key === 'Enter') roll(input.value); if (e.key === 'Escape') toggle(false); });
  window.addEventListener('lf-roll', () => { if (open) draw(); });
  return { toggle };
}
