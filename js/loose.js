// Places that aren't inside anything in the Cosmos yet (usually continents and realms from a map generated
// without a planet), and a window to file them into worlds in one go.
import { W, save, getEntry, uid } from './store.js';
import { esc, openModal, closeModal, toast, contextMenu } from './util.js';
import * as A from './assets.js';
import { isCelestial, kindOf } from './places.js';

const top = e => { let p = e, n = 0; while (p?.parentId && n++ < 40) { const q = getEntry(p.parentId); if (!q) break; p = q; } return p; };
// top-level places that aren't the cosmos itself or something in the sky
export function loosePlaces(w = W()) {
  const root = w.cosmos?.rootId;
  return w.entries.filter(e => e.type === 'location' && !e.parentId && e.id !== root && !isCelestial(e));
}
// worlds a place can go inside: planets, moons and planes (anything celestial below the star systems)
export function worldTargets(w = W()) {
  return w.entries.filter(e => e.type === 'location' && isCelestial(e) && !/universe|cosmos|system|material|star|black hole|nebula|comet|asteroid|station/i.test(kindOf(e) || '') && e.id !== w.cosmos?.rootId && e.id !== w.cosmos?.materialId)
    .sort((a, b) => a.name.localeCompare(b.name));
}
const countIn = (w, id) => { let n = 0; const walk = pid => { for (const e of w.entries) if (e.parentId === pid) { n++; walk(e.id); } }; walk(id); return n; };
export function fileLooseDialog(onDone, only) {
  const w = W(), list = only || loosePlaces(w), targets = worldTargets(w);
  if (!list.length) return toast('Every place is already filed inside something');
  if (!targets.length) return toast('Add a planet in the Cosmos first, then file places onto it');
  const map = id => (w.maps || []).find(m => m.id === id);
  const opts = (sel = '') => `<option value="">Leave it where it is</option>${targets.map(t => `<option value="${t.id}" ${t.id === sel ? 'selected' : ''}>${esc(t.name)}${kindOf(t) ? ` (${esc(kindOf(t))})` : ''}</option>`).join('')}`;
  openModal(`<h2>📍 Places not in the Cosmos yet</h2>
    <p class="muted small" style="margin-top:0">These places sit at the top level, outside every world. Most come from maps generated before a planet was chosen. Pick the world each one is on; everything inside it moves with it.</p>
    <div class="row" style="gap:8px;align-items:center;margin-bottom:8px"><span class="small">Put them all on</span><select id="lf-all" style="flex:1">${opts()}</select></div>
    <div class="pw-list">${list.map(e => { const m = map(e.mapId), n = countIn(w, e.id);
      return `<div class="pw-row"><div style="flex:1;min-width:0"><b>${esc(e.name)}</b> <span class="muted small">${esc(kindOf(e) || 'Place')}${n ? ` · ${n} place${n === 1 ? '' : 's'} inside` : ''}${m ? ` · from the map “${esc(m.name)}”` : ''}</span></div>
        <select data-lf="${e.id}" style="width:auto;max-width:45%">${opts(m?.placeId && getEntry(m.placeId) ? m.placeId : '')}</select></div>`; }).join('')}</div>
    <div class="modal-actions"><button data-a="no">Cancel</button><button class="primary" data-a="yes">File them</button></div>`, m => {
    m.querySelector('#lf-all').onchange = e => { if (e.target.value) m.querySelectorAll('[data-lf]').forEach(s => { s.value = e.target.value; }); };
    m.querySelector('[data-a=no]').onclick = closeModal;
    m.querySelector('[data-a=yes]').onclick = () => {
      let moved = 0;
      m.querySelectorAll('[data-lf]').forEach(s => { const e = getEntry(s.dataset.lf); if (e && s.value && s.value !== e.id) { e.parentId = s.value; moved++; } });
      save(); closeModal(); if (moved) toast(`Filed ${moved} place${moved === 1 ? '' : 's'}`); onDone?.();
    };
  });
}
// a map was set to a planet: offer to move the places made from it onto that planet
export function moveMapPlacesDialog(mapObj, placeId, onDone) {
  const w = W(), target = getEntry(placeId); if (!target) return;
  const mine = w.entries.filter(e => e.type === 'location' && e.mapId === mapObj.id && e.id !== placeId);
  // only the highest ones: those not inside another place from this same map
  const heads = mine.filter(e => !mine.some(o => o.id === e.parentId) && e.parentId !== placeId && !(top(e)?.id && top(e).id === top(target)?.id && e.parentId));
  if (!heads.length) return;
  openModal(`<h2>Move this map’s places onto ${esc(target.name)}?</h2>
    <p class="muted small" style="margin-top:0">These places were made from “${esc(mapObj.name)}”. Tick the ones that belong on ${esc(target.name)}; everything inside them comes along.</p>
    <div class="pw-list">${heads.map(e => `<label class="pw-row" style="font-weight:400"><input type="checkbox" data-mv="${e.id}" checked style="width:auto"> <span style="flex:1"><b>${esc(e.name)}</b> <span class="muted small">${esc(kindOf(e) || 'Place')}${e.parentId && getEntry(e.parentId) ? ` · now inside ${esc(getEntry(e.parentId).name)}` : ' · not inside anything'}</span></span></label>`).join('')}</div>
    <div class="modal-actions"><button data-a="no">Leave them</button><button class="primary" data-a="yes">Move them</button></div>`, m => {
    m.querySelector('[data-a=no]').onclick = () => { closeModal(); onDone?.(); };
    m.querySelector('[data-a=yes]').onclick = () => { let n = 0; m.querySelectorAll('[data-mv]:checked').forEach(x => { const e = getEntry(x.dataset.mv); if (e) { e.parentId = placeId; n++; } }); save(); closeModal(); if (n) toast(`Moved ${n} place${n === 1 ? '' : 's'} onto ${target.name}`); onDone?.(); };
  });
}

// right-click a place that's not in the Cosmos: choose its world, then where on that world's map it stands
export function chooseWorldMenu(e, x, y, onDone) {
  const targets = worldTargets();
  if (!targets.length) return toast('Add a planet in the Cosmos first');
  contextMenu(x, y, [{ header: `Put ${e.name} on…` }, ...targets.map(t => ({ icon: '🪐', label: t.name + (mapsOf(t.id).length ? '' : ' (no map yet)'), action: () => placeOnWorld(e, t.id, onDone) }))]);
}
// the maps that show a world: its own (placeId), or listed on its body in the Cosmos
export function mapsOf(placeId, w = W()) {
  const ids = new Set(w.maps.filter(m => !m.layerOf && m.placeId === placeId).map(m => m.id));
  for (const b of w.cosmos?.bodies || []) if (b.entryId === placeId) for (const id of b.mapIds || []) ids.add(id);
  return w.maps.filter(m => ids.has(m.id) && !m.layerOf);
}
export function placeOnWorld(e, placeId, onDone) {
  const w = W(), target = getEntry(placeId); if (!target) return;
  e.parentId = placeId; save();
  const maps = mapsOf(placeId).filter(m => m.image);
  if (!maps.length) { e.pendingPin = placeId; save(); toast(`${e.name} is on ${target.name} now. It has no map yet: when one is made, you’ll be asked where ${e.name} goes.`); onDone?.(); return; }
  pinSpotDialog(e, maps, onDone);
}
// click the map where a place stands; it gets a pin there
export async function pinSpotDialog(e, maps, onDone) {
  let m = maps[0], pt = null;
  const draw = async md2 => {
    const url = await A.url(m.image).catch(() => '');
    md2.querySelector('#ps-img').src = url; pt = null; md2.querySelector('#ps-dot').style.display = 'none';
  };
  openModal(`<h2>📍 Where is ${esc(e.name)}?</h2><p class="muted small">Click the map where it stands. You can drag the pin later on the map itself.</p>
    ${maps.length > 1 ? `<select id="ps-map">${maps.map(x => `<option value="${x.id}">${esc(x.name)}</option>`).join('')}</select>` : `<p class="small" style="margin:0 0 6px"><b>${esc(m.name)}</b></p>`}
    <div class="ps-wrap"><img id="ps-img" alt=""><div class="sk-pick-dot" id="ps-dot" style="display:none"></div></div>
    <div class="modal-actions"><button data-a="skip">No pin for now</button><button class="primary" data-a="ok" disabled>Pin it here</button></div>`, md2 => {
    modalWide(md2); draw(md2);
    md2.querySelector('#ps-map')?.addEventListener('change', ev => { m = maps.find(x => x.id === ev.target.value) || m; draw(md2); md2.querySelector('[data-a=ok]').disabled = true; });
    md2.querySelector('#ps-img').onclick = ev => { const r = ev.target.getBoundingClientRect(); pt = { fx: (ev.clientX - r.left) / r.width, fy: (ev.clientY - r.top) / r.height }; const d = md2.querySelector('#ps-dot'); Object.assign(d.style, { display: 'block', left: pt.fx * 100 + '%', top: pt.fy * 100 + '%' }); md2.querySelector('[data-a=ok]').disabled = false; };
    md2.querySelector('[data-a=skip]').onclick = () => { closeModal(); onDone?.(); };
    md2.querySelector('[data-a=ok]').onclick = () => {
      if (!pt) return;
      m.pins = m.pins || []; m.pins.push({ id: uid(), x: pt.fx * m.w, y: pt.fy * m.h, entryId: e.id, label: '' });
      delete e.pendingPin; save(); closeModal(); toast(`Pinned ${e.name} on ${m.name}`); onDone?.();
    };
  });
}
const modalWide = md2 => md2.classList.add('modal-wide');
// places filed onto a world before it had a map
export const waitingForPin = placeId => W().entries.filter(e => e.pendingPin === placeId && !W().maps.some(m => (m.pins || []).some(p => p.entryId === e.id)));
