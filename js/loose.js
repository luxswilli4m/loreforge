// Places that aren't inside anything in the Cosmos yet (usually continents and realms from a map generated
// without a planet), and a window to file them into worlds in one go.
import { W, save, getEntry } from './store.js';
import { esc, openModal, closeModal, toast } from './util.js';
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
