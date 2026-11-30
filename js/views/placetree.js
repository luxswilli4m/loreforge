// Cosmos Web → 🌌 Universe: every place as a top-down tree, from the cosmos to a single room.
// It edits the same Cosmos Encyclopaedia as everything else: adding, renaming, moving or deleting a place here
// changes it everywhere (the web, maps, the Cosmos, the Cosmos Encyclopaedia).
import { W, save, getEntry, getMap, newEntry, deleteEntry } from '../store.js';
import { parentOf, isDescendant } from '../hierarchy.js';
import { PLACE_KINDS, kindOf, kindIcon, tidyPlaces } from '../places.js';
import { esc, go, toast, openModal, closeModal, confirmDialog, contextMenu, promptDialog } from '../util.js';

const ROOT = '__world';
const prefKey = () => 'loreforge:tree:' + (W()?.id || '');
function loadState() { try { return { depth: 3, open: [], closed: [], zoom: 1, ...JSON.parse(localStorage.getItem(prefKey()) || '{}') }; } catch { return { depth: 3, open: [], closed: [], zoom: 1 }; } }

export function renderTree(main, { modeBar, onMode }) {
  const st = loadState(), open = new Set(st.open), closed = new Set(st.closed);
  let sel = null, q = '', maxLvl = 1;
  const keep = () => { try { localStorage.setItem(prefKey(), JSON.stringify({ depth: st.depth, open: [...open], closed: [...closed], zoom: st.zoom })); } catch { /* private mode */ } };
  main.innerHTML = `
    <div class="page-head"><h1>Cosmos Web</h1>${modeBar}
      <input id="tq" placeholder="Find a place…" style="max-width:200px">
      <button class="primary" id="tnew">＋ New place</button></div>
    <div class="filters web-opts">
      <span class="depth-ctl" title="How many levels of places to show">Levels
        <button class="icon small" id="tminus" title="One level less">−</button><b id="tdv"></b><button class="icon small" id="tplus" title="One level more">+</button>
        <select id="tjump" title="Jump straight to a level"></select></span>
      <button class="small" id="texpand" title="Open every place">⊕ Expand all</button><button class="small" id="tcollapse" title="Back to the chosen level">⊖ Collapse</button><button class="small" id="ttidy" title="Give every star system and plane its own entry, and move realms and towns that aren't inside anything onto the world they're drawn on">🧹 Tidy the tree</button>
      <span class="row shrink" style="gap:4px;margin-left:auto"><button class="small" id="tzout" title="Smaller">－</button><button class="small" id="tzin" title="Bigger">＋</button></span>
    </div>
    <div class="ptree-stage" id="tstage"><div class="ptree-wrap" id="twrap"></div>
      <div class="ptree-help muted small"><b>Double-click</b> a place to open or close it · <b>right-click</b> for options · <b>drag</b> a place onto another to move it inside</div></div>`;
  main.querySelector('#wmode').addEventListener('click', e => { const b = e.target.closest('[data-wm]'); if (b) onMode(b.dataset.wm); });
  const wrap = main.querySelector('#twrap');

  // ---------- the tree ----------
  const places = () => W().entries.filter(e => e.type === 'location');
  function build() {
    const all = places(), kids = {};
    for (const e of all) { let p = parentOf(e); if (!p || getEntry(p)?.type !== 'location') p = ROOT; (kids[p] = kids[p] || []).push(e); }
    const rank = e => { const k = kindOf(e).toLowerCase(); const i = PLACE_KINDS.findIndex(([n]) => k === n.toLowerCase()); return i < 0 ? 99 : i; };
    for (const list of Object.values(kids)) list.sort((a, b) => rank(a) - rank(b) || a.name.localeCompare(b.name));
    return kids;
  }
  function draw() {
    const kids = build();
    const depthOf = {}; const walk = (id, d) => { depthOf[id] = d; for (const c of kids[id] || []) walk(c.id, d + 1); };
    walk(ROOT, 1);
    maxLvl = Math.max(1, ...Object.values(depthOf));
    // a search opens the way to everything that matches
    const hits = new Set(), path = new Set();
    if (q) for (const e of places()) if (e.name.toLowerCase().includes(q)) { hits.add(e.id); let p = parentOf(e); for (let i = 0; i < 40 && p; i++) { path.add(p); p = parentOf(getEntry(p) || {}); } }
    const isOpen = (id, lvl) => q ? path.has(id) || id === ROOT : (open.has(id) || (!closed.has(id) && lvl < st.depth));
    const counted = {};
    const count = id => counted[id] ?? (counted[id] = (kids[id] || []).reduce((n, c) => n + 1 + count(c.id), 0));
    const node = (e, lvl) => {
      const id = e ? e.id : ROOT, ch = kids[id] || [], op = ch.length && isOpen(id, lvl);
      const card = e
        ? `<div class="pt-card ${sel === id ? 'sel' : ''} ${hits.has(id) ? 'hit' : ''}" data-id="${id}" draggable="true" title="${esc(e.summary || e.name)}">
            <span class="pt-ic">${kindIcon(e)}</span><span class="pt-txt"><b>${esc(e.name)}</b>${kindOf(e) ? `<small>${esc(kindOf(e))}</small>` : ''}</span>
            ${ch.length ? `<button class="pt-tog" data-tog="${id}" title="${op ? 'Close' : 'Open'}">${op ? '−' : `+${count(id)}`}</button>` : ''}</div>`
        : `<div class="pt-card root" data-id="${ROOT}"><span class="pt-ic">🌍</span><span class="pt-txt"><b>${esc(W().name)}</b><small>${all} places</small></span></div>`;
      return `<li>${card}${op ? `<ul>${ch.map(c => node(c, lvl + 1)).join('')}</ul>` : ''}</li>`;
    };
    const all = places().length;
    wrap.innerHTML = `<ul class="ptree">${node(null, 1)}</ul>`;
    wrap.style.transform = `scale(${st.zoom})`;
    const cur = Math.min(st.depth, maxLvl), allLv = st.depth >= maxLvl;
    main.querySelector('#tdv').textContent = allLv ? `All (${maxLvl})` : `${cur} of ${maxLvl}`;
    main.querySelector('#tjump').innerHTML = '<option value="" disabled>Jump to a level…</option>' + Array.from({ length: maxLvl }, (_, i) => `<option value="${i + 1}" ${cur === i + 1 ? 'selected' : ''}>${i === 0 ? 'Level 1 — the world' : i === 1 ? 'Level 2 — top places' : `Level ${i + 1}`}${i + 1 === maxLvl ? ' (all)' : ''}</option>`).join('');
    main.querySelector('#tminus').disabled = cur <= 1; main.querySelector('#tplus').disabled = allLv;
  }
  const setDepth = v => { st.depth = Math.max(1, Math.min(v, maxLvl)); open.clear(); closed.clear(); keep(); draw(); };
  main.querySelector('#tminus').onclick = () => setDepth(Math.min(st.depth, maxLvl) - 1);
  main.querySelector('#tplus').onclick = () => setDepth(Math.min(st.depth, maxLvl) + 1);
  main.querySelector('#tjump').onchange = e => setDepth(+e.target.value);
  main.querySelector('#texpand').onclick = () => { st.depth = 99; open.clear(); closed.clear(); keep(); draw(); };
  main.querySelector('#tcollapse').onclick = () => { open.clear(); closed.clear(); if (st.depth > maxLvl) st.depth = 3; keep(); draw(); };
  main.querySelector('#ttidy').onclick = () => { const r = tidyPlaces(W()); save(); draw(); toast(r.moved || r.made ? `Tidied: ${r.made ? `${r.made} star system${r.made > 1 ? 's' : ''} added` : ''}${r.made && r.moved ? ', ' : ''}${r.moved ? `${r.moved} place${r.moved > 1 ? 's' : ''} moved onto ${r.planet}` : ''}` : r.planet ? 'Everything already has a place' : 'Nothing to tidy. With several worlds, drag realms onto the right one'); };
  main.querySelector('#tzin').onclick = () => { st.zoom = Math.min(1.6, +(st.zoom + 0.1).toFixed(2)); keep(); wrap.style.transform = `scale(${st.zoom})`; };
  main.querySelector('#tzout').onclick = () => { st.zoom = Math.max(0.4, +(st.zoom - 0.1).toFixed(2)); keep(); wrap.style.transform = `scale(${st.zoom})`; };
  let qT = 0; main.querySelector('#tq').addEventListener('input', e => { q = e.target.value.trim().toLowerCase(); clearTimeout(qT); qT = setTimeout(draw, 120); });
  main.querySelector('#tnew').onclick = () => addPlace(sel && sel !== ROOT ? sel : '');

  function toggle(id) {
    const lvlOpen = wrap.querySelector(`[data-id="${id}"]`)?.parentElement?.querySelector(':scope > ul');
    if (lvlOpen) { open.delete(id); closed.add(id); } else { closed.delete(id); open.add(id); }
    keep(); draw();
  }

  // ---------- editing: every change goes straight into the Cosmos Encyclopaedia ----------
  function kindSelect(v = '') { return `<input id="pk" list="pkinds" value="${esc(v)}" placeholder="e.g. Planet, Realm, City"><datalist id="pkinds">${PLACE_KINDS.map(([n, i]) => `<option value="${n}">${i} ${n}</option>`).join('')}</datalist>`; }
  function addPlace(parentId) {
    const par = getEntry(parentId);
    openModal(`<h2>New place${par ? ` inside ${esc(par.name)}` : ''}</h2>
      <label>Name</label><input id="pn" autofocus placeholder="e.g. The Silver Moon, Kingdom of Aster, Saltmere">
      <label>Kind</label>${kindSelect(suggestKind(par))}
      <div class="modal-actions"><button data-a="no">Cancel</button><button data-a="open">Create &amp; open</button><button class="primary" data-a="yes">Create</button></div>`, m => {
      const done = how => {
        const name = m.querySelector('#pn').value.trim(); if (!name) return m.querySelector('#pn').focus();
        const e = newEntry('location', name); const kf = e.fields.find(f => f.k === 'Kind'); if (kf) kf.v = m.querySelector('#pk').value.trim();
        if (parentId) { e.parentId = parentId; closed.delete(parentId); open.add(parentId); }
        save(); closeModal(); sel = e.id; keep(); draw(); toast(`Added ${name}`);
        if (how === 'open') go(`#/entry/${e.id}/edit`);
      };
      m.addEventListener('click', e => { const a = e.target.dataset.a; if (a === 'no') closeModal(); if (a === 'yes' || a === 'open') done(a); });
      m.querySelector('#pn').addEventListener('keydown', e => { if (e.key === 'Enter') done('yes'); });
    });
  }
  function suggestKind(par) {
    const k = kindOf(par).toLowerCase();
    if (!par) return 'Realm';
    if (/universe/.test(k)) return 'Plane'; if (/plane/.test(k)) return 'Star system'; if (/system/.test(k)) return 'Planet'; if (/planet|world|giant/.test(k)) return 'Continent';
    if (/continent/.test(k)) return 'Realm'; if (/realm|kingdom|duchy|province|region/.test(k)) return 'City'; if (/city|town/.test(k)) return 'District'; return '';
  }
  async function moveDialog(e) {
    const opts = places().filter(p => p !== e && !isDescendant(p.id, e.id)).sort((a, b) => a.name.localeCompare(b.name));
    openModal(`<h2>Move ${esc(e.name)} into…</h2><input id="mq" placeholder="🔍 Search places…" autofocus>
      <div class="pt-pick" id="ml"></div><div class="modal-actions"><button data-a="top">⤒ To the top level</button><button data-a="no">Cancel</button></div>`, m => {
      const list = () => { const s = m.querySelector('#mq').value.trim().toLowerCase(); m.querySelector('#ml').innerHTML = opts.filter(p => !s || p.name.toLowerCase().includes(s)).slice(0, 60).map(p => `<button data-to="${p.id}">${kindIcon(p)} ${esc(p.name)} <small class="muted">${esc(kindOf(p))}</small></button>`).join('') || '<p class="muted small">No places match.</p>'; };
      list(); m.querySelector('#mq').addEventListener('input', list);
      m.addEventListener('click', ev => {
        const t = ev.target.closest('[data-to]'); if (t) { moveInto(e, t.dataset.to); closeModal(); return; }
        if (ev.target.dataset.a === 'top') { moveInto(e, ''); closeModal(); }
        if (ev.target.dataset.a === 'no') closeModal();
      });
    });
  }
  function moveInto(e, pid) {
    if (pid && (pid === e.id || isDescendant(pid, e.id))) { toast('A place can’t go inside itself'); return; }
    e.parentId = pid || '__top'; e.updated = Date.now(); if (pid) { closed.delete(pid); open.add(pid); }
    save(); keep(); draw(); toast(pid ? `${e.name} is now inside ${getEntry(pid).name}` : `${e.name} moved to the top level`);
  }
  function menu(id, x, y) {
    if (id === ROOT) { contextMenu(x, y, [{ header: W().name }, { icon: '＋', label: 'New top-level place…', action: () => addPlace('') }, { icon: '⊕', label: 'Expand everything', action: () => main.querySelector('#texpand').click() }]); return; }
    const e = getEntry(id); if (!e) return; sel = id; draw();
    const hasKids = places().some(p => parentOf(p) === id);
    contextMenu(x, y, [
      { header: `${kindIcon(e)} ${e.name}` },
      { icon: '📖', label: 'Open', action: () => go(`#/entry/${id}`) },
      { icon: '✎', label: 'Edit…', action: () => go(`#/entry/${id}/edit`) },
      { icon: '＋', label: 'Add a place inside…', action: () => addPlace(id) },
      { icon: '🏷️', label: 'Rename…', action: async () => { const v = await promptDialog('Rename', e.name); if (v) { e.name = v; e.updated = Date.now(); save(); draw(); } } },
      { icon: '🗂️', label: 'Change its kind…', action: () => openModal(`<h2>What kind of place is ${esc(e.name)}?</h2>${kindSelect(kindOf(e))}<div class="modal-actions"><button data-a="no">Cancel</button><button class="primary" data-a="yes">Save</button></div>`, m => m.addEventListener('click', ev => { if (ev.target.dataset.a === 'yes') { let kf = e.fields.find(f => /^kind$/i.test(f.k)); if (!kf) e.fields.unshift(kf = { k: 'Kind', v: '' }); kf.v = m.querySelector('#pk').value.trim(); save(); draw(); } if (ev.target.dataset.a) closeModal(); })) },
      { icon: '↪', label: 'Move into…', action: () => moveDialog(e) },
      ...(parentOf(e) ? [{ icon: '⤒', label: 'Move to the top level', action: () => moveInto(e, '') }] : []),
      ...(hasKids ? ['-', { icon: '⊕', label: 'Open everything inside', action: () => { const all = places(); const add = pid => { open.add(pid); closed.delete(pid); for (const c of all) if (parentOf(c) === pid) add(c.id); }; add(id); keep(); draw(); } }] : []),
      ...(/continent|island/i.test(kindOf(e)) && getMap(e.mapId)?.gen?.kind === 'world' ? [{ icon: '🔍', label: 'Make a detailed map of it', action: () => go(`#/generate?continent=${id}&from=${e.mapId}`) }] : []),
      { icon: '🕸️', label: 'Show in the web', action: () => { onMode('web', id); } },
      '-',
      { icon: '🗑', label: 'Delete…', danger: true, action: async () => {
        const kidsOf = places().filter(p => parentOf(p) === id);
        if (!(await confirmDialog(`Delete “${e.name}” from the Cosmos Encyclopaedia?${kidsOf.length ? ` The ${kidsOf.length} place${kidsOf.length > 1 ? 's' : ''} inside it move up a level.` : ''}`))) return;
        const up = parentOf(e) || '__top';
        for (const c of kidsOf) c.parentId = up;
        deleteEntry(id); sel = null; draw();
      } },
    ]);
  }

  // ---------- mouse ----------
  wrap.addEventListener('click', e => {
    const t = e.target.closest('[data-tog]'); if (t) { e.stopPropagation(); toggle(t.dataset.tog); return; }
    const c = e.target.closest('.pt-card'); if (c) { sel = c.dataset.id; wrap.querySelectorAll('.pt-card.sel').forEach(x => x.classList.remove('sel')); c.classList.add('sel'); }
  });
  wrap.addEventListener('dblclick', e => { const c = e.target.closest('.pt-card'); if (!c || e.target.closest('[data-tog]')) return; if (c.dataset.id === ROOT) return; if (places().some(p => parentOf(p) === c.dataset.id)) toggle(c.dataset.id); else go(`#/entry/${c.dataset.id}`); });
  wrap.addEventListener('contextmenu', e => { const c = e.target.closest('.pt-card'); if (!c) return; e.preventDefault(); menu(c.dataset.id, e.clientX, e.clientY); });
  let dragId = null;
  wrap.addEventListener('dragstart', e => { dragId = e.target.closest('.pt-card')?.dataset.id || null; e.dataTransfer.effectAllowed = 'move'; });
  wrap.addEventListener('dragover', e => { const c = e.target.closest('.pt-card'); if (!dragId || !c || c.dataset.id === dragId) return; e.preventDefault(); wrap.querySelectorAll('.drop').forEach(x => x.classList.remove('drop')); c.classList.add('drop'); });
  wrap.addEventListener('dragleave', e => e.target.closest?.('.pt-card')?.classList.remove('drop'));
  wrap.addEventListener('drop', e => { const c = e.target.closest('.pt-card'); wrap.querySelectorAll('.drop').forEach(x => x.classList.remove('drop')); if (!dragId || !c) return; e.preventDefault(); const ent = getEntry(dragId); if (ent) moveInto(ent, c.dataset.id === ROOT ? '' : c.dataset.id); dragId = null; });
  // drag the background to scroll around a big tree
  const stage = main.querySelector('#tstage'); let pan = null;
  stage.addEventListener('pointerdown', e => { if (e.target.closest('.pt-card') || e.button !== 0 && e.button !== 1) return; pan = { x: e.clientX, y: e.clientY, sl: stage.scrollLeft, st: stage.scrollTop }; stage.classList.add('panning'); });
  const movePan = e => { if (!pan) return; stage.scrollLeft = pan.sl - (e.clientX - pan.x); stage.scrollTop = pan.st - (e.clientY - pan.y); };
  window.addEventListener('pointermove', movePan);
  const endPan = () => { pan = null; stage.classList.remove('panning'); };
  window.addEventListener('pointerup', endPan);
  draw();
  // start with the top of the tree in view
  requestAnimationFrame(() => { stage.scrollLeft = Math.max(0, (wrap.scrollWidth * st.zoom - stage.clientWidth) / 2); });
  return () => { window.removeEventListener('pointerup', endPan); window.removeEventListener('pointermove', movePan); };
}
