// Web: an interactive relationship map of every entry, with right-click tools.
import { W, TYPES, recordKinds, mentionsIn, getEntry, getMap, newEntry, deleteEntry, save, uid } from '../store.js';
import { esc, query, go, rerender, toast, openModal, closeModal, confirmDialog, promptDialog, contextMenu, closeContextMenu, editorHTML, attachEditor, REL_SUGGESTIONS, typeColor, sliderHTML, bindSlider, pct, searchDropdown, matchWords } from '../util.js';
import { renderTree } from './placetree.js';
import { loosePlaces, fileLooseDialog, chooseWorldMenu } from '../loose.js';
import { categoryEditItems } from './entries.js';
import { REL_KINDS, relKind, relColor, familyLink, parentOf, mapHref, relKindPicker, wireRelKindPicker } from '../hierarchy.js';

const hidden = new Set();
let showMentions = true;
// web settings kept between visits
const opt = { records: false, masters: true, nest: true, rel: 'all', mode: 'web', famFocus: '', depth: 99 };
let maxLvl = 1; // the deepest level of sub-nodes in the current web
// level 1 is the world and its master nodes; level 2 the entries on them; level 3 what sits inside those, and so on
const lvlOff = () => opt.masters && opt.mode !== 'family' ? 1 : 0;
const levelName = n => lvlOff() ? (n === 1 ? 'Level 1 — the world and its categories' : n === 2 ? 'Level 2 — top entries' : `Level ${n}`) : (n === 1 ? 'Level 1 — top entries' : `Level ${n}`);
const collapsed = new Set();
const opened = new Set(); // nodes double-clicked open past the Levels limit
let lastView = null;      // { world, k, x, y, back } — where you were, so coming back to the web puts you there again
// filters are remembered per world in this browser, so the web looks the same when you come back
const prefKey = () => 'loreforge:web:' + (W()?.id || '');
function loadPrefs() {
  try {
    const p = JSON.parse(localStorage.getItem(prefKey()) || 'null'); if (!p) return;
    Object.assign(opt, p.opt || {});
    hidden.clear(); for (const t of p.hidden || []) hidden.add(t);
    collapsed.clear(); for (const c of p.collapsed || []) collapsed.add(c);
    opened.clear(); for (const c of p.opened || []) opened.add(c);
    if (typeof p.mentions === 'boolean') showMentions = p.mentions;
  } catch { /* storage unavailable */ }
}
function savePrefs() {
  try { localStorage.setItem(prefKey(), JSON.stringify({ opt, hidden: [...hidden], collapsed: [...collapsed], opened: [...opened], mentions: showMentions })); } catch { /* storage unavailable */ }
}
const live = new Map(); // id -> {x,y,vx,vy} kept between visits

// nodes used to be pinnable; now everything floats, so old pins are cleared
function pinnedStore() { const w = W(); if (!w.graph) w.graph = {}; if (w.graph.pinned && Object.keys(w.graph.pinned).length) { w.graph.pinned = {}; save(); } w.graph.pinned = w.graph.pinned || {}; return w.graph.pinned; }

// ---------- dialogs shared with other views ----------
export function connectDialog(fromId, toId, onDone, rel = null) {
  let a = fromId, b = toId, kind = rel?.kind || '';
  const draw = m => {
    const A = getEntry(a), B = getEntry(b);
    m.innerHTML = `<h2>${rel ? 'Edit connection' : 'New connection'}</h2>
      <div class="conn-preview"><span class="mention" style="--tc:${typeColor(A.type)}">${esc(A.name)}</span>
        <input id="cl" list="cl-s" value="${esc(rel?.label || '')}" placeholder="is… (e.g. ally of)" autofocus>
        <span class="mention" style="--tc:${typeColor(B.type)}">${esc(B.name)}</span></div>
      <datalist id="cl-s">${REL_SUGGESTIONS.map(s => `<option value="${s}">`).join('')}</datalist>
      <div class="filters" style="margin-top:12px">${REL_SUGGESTIONS.slice(0, 12).map(s => `<button class="chip" data-s="${s}">${s}</button>`).join('')}</div>
      <label>Kind (its colour in the web)</label>${relKindPicker(kind)}
      <div class="modal-actions"><button data-a="swap" title="Swap direction">⇄ Swap</button><span style="flex:1"></span><button data-a="no">Cancel</button><button class="primary" data-a="yes">${rel ? 'Save' : 'Connect'}</button></div>`;
    setTimeout(() => m.querySelector('#cl')?.focus(), 20);
  };
  openModal('', m => {
    draw(m);
    const done = () => {
      const label = m.querySelector('#cl').value.trim();
      const w = W();
      if (rel) { Object.assign(rel, { from: a, to: b, label }); if (kind) rel.kind = kind; else delete rel.kind; }
      else w.relations.push({ id: uid(), from: a, to: b, label, ...(kind ? { kind } : {}) });
      save(); closeModal(); onDone?.();
    };
    m.addEventListener('click', e => {
      const k = e.target.closest('[data-rk]');
      if (k) { kind = k.dataset.rk; m.querySelectorAll('[data-rk]').forEach(x => x.classList.toggle('on', x === k)); return; }
      const t = e.target.closest('[data-a],[data-s]'); if (!t) return;
      if (t.dataset.s) { m.querySelector('#cl').value = t.dataset.s; m.querySelector('#cl').focus(); return; }
      if (t.dataset.a === 'swap') { const v = m.querySelector('#cl').value; [a, b] = [b, a]; draw(m); m.querySelector('#cl').value = v; }
      if (t.dataset.a === 'no') closeModal();
      if (t.dataset.a === 'yes') done();
    });
    m.addEventListener('keydown', e => { if (e.key === 'Enter' && e.target.id === 'cl') done(); });
  });
}

export function pickEntryDialog(title, exclude, onPick) {
  const list = W().entries.filter(e => e.id !== exclude).sort((x, y) => x.name.localeCompare(y.name));
  openModal(`<h2>${esc(title)}</h2><input id="pq" placeholder="Search entries…" autofocus><div class="search-results" id="pr"></div>`, m => {
    const q = m.querySelector('#pq'), pr = m.querySelector('#pr');
    let res = [], sel = 0;
    const draw = () => {
      const s = q.value.toLowerCase();
      res = list.filter(e => e.name.toLowerCase().includes(s)).slice(0, 10);
      sel = Math.min(sel, Math.max(0, res.length - 1));
      pr.innerHTML = res.map((e, i) => `<div class="res ${i === sel ? 'sel' : ''}" data-i="${i}"><span class="type-dot" style="--tc:${typeColor(e.type)}"></span><b>${esc(e.name)}</b><span class="muted small">${TYPES[e.type]?.label}</span></div>`).join('') || '<p class="muted">No matches.</p>';
    };
    const pick = i => { const e = res[i]; if (!e) return; closeModal(); onPick(e); };
    q.addEventListener('input', () => { sel = 0; draw(); });
    q.addEventListener('keydown', e => {
      if (e.key === 'ArrowDown') { sel = Math.min(sel + 1, res.length - 1); draw(); e.preventDefault(); }
      if (e.key === 'ArrowUp') { sel = Math.max(sel - 1, 0); draw(); e.preventDefault(); }
      if (e.key === 'Enter') pick(sel);
    });
    pr.addEventListener('click', e => { const d = e.target.closest('.res'); if (d) pick(+d.dataset.i); });
    draw();
  });
}

export function newConnectedDialog(src, onDone) {
  let type = src.type === 'location' ? 'character' : 'location';
  openModal(`<h2>New entry connected to ${esc(src.name)}</h2>
    <label>Name</label><input id="nn" autofocus placeholder="e.g. The Gull’s Lament">
    <label>Type</label>
    <div class="filters" id="nt">${Object.entries(TYPES).map(([k, t]) => `<button class="chip ${k === type ? 'on' : ''}" style="--tc:${t.color}" data-t="${k}">${t.ih} ${t.label}</button>`).join('')}</div>
    <label>${esc(src.name)} is…</label>
    <input id="nl" list="nl-s" placeholder="e.g. owns, ally of, lives in"><datalist id="nl-s">${REL_SUGGESTIONS.map(s => `<option value="${s}">`).join('')}</datalist>
    <label>One-line summary (optional)</label><input id="ns">
    <div class="modal-actions"><button data-a="no">Cancel</button><button class="primary" data-a="yes">Create & connect</button></div>`, m => {
    m.querySelector('#nt').addEventListener('click', e => {
      const b = e.target.closest('[data-t]'); if (!b) return;
      type = b.dataset.t; m.querySelectorAll('[data-t]').forEach(x => x.classList.toggle('on', x === b));
    });
    const done = () => {
      const name = m.querySelector('#nn').value.trim();
      if (!name) return m.querySelector('#nn').focus();
      const e = newEntry(type, name);
      e.summary = m.querySelector('#ns').value.trim();
      W().relations.push({ id: uid(), from: src.id, to: e.id, label: m.querySelector('#nl').value.trim() });
      save(); closeModal(); toast(`Created ${name}`); onDone?.(e);
    };
    m.addEventListener('click', e => { const a = e.target.dataset.a; if (a === 'no') closeModal(); if (a === 'yes') done(); });
    m.addEventListener('keydown', e => { if (e.key === 'Enter' && e.target.tagName === 'INPUT') done(); });
  });
}

export function addNoteDialog(ent, onDone) {
  openModal(`<h2>📝 Note on ${esc(ent.name)}</h2>
    <p class="muted small" style="margin-top:-4px">Added to the end of its description with today’s date. Type @ to link other entries.</p>
    ${editorHTML('note', '', 6, 'What did you learn, decide, or want to remember?')}
    <label class="check"><input type="checkbox" id="nsecret"> GM secret (hidden from the player wiki)</label>
    <div class="modal-actions"><button data-a="no">Cancel</button><button class="primary" data-a="yes">Add note</button></div>`, m => {
    const ta = m.querySelector('#note');
    attachEditor(ta);
    m.addEventListener('click', e => {
      const a = e.target.dataset.a; if (!a) return;
      if (a === 'yes' && ta.value.trim()) {
        const stamp = new Date().toLocaleDateString(undefined, { day: 'numeric', month: 'short', year: 'numeric' });
        const block = `### Note — ${stamp}\n${ta.value.trim()}`;
        const key = m.querySelector('#nsecret').checked ? 'secret' : 'body';
        ent[key] = (ent[key] ? ent[key].trimEnd() + '\n\n' : '') + block;
        ent.updated = Date.now(); save(); toast('Note added');
      }
      closeModal(); if (a === 'yes') onDone?.();
    });
  });
}

// ---------- the web ----------
const ROOT = '__root', TN = t => '__t:' + t;
// the other records (journals, quests, sessions, maps, timeline events, library) sit in the web like categories too
let RKc = null;
const RK = () => RKc || (RKc = recordKinds());
const CAT = t => TYPES[t] || RK()[t];
const isRec = t => !TYPES[t] && !!RK()[t];
function recordItems() {
  const w = W(), out = [];
  const add = (kind, id, name, href, text, extra = []) => {
    const refs = new Set([...mentionsIn(text || ''), ...extra].filter(x => x && getEntry(x)));
    out.push({ id: `r:${kind}:${id}`, type: kind, name: name || 'Untitled', rec: true, href, refs, body: '', summary: '' });
  };
  for (const j of w.journals || []) add('journal', j.id, j.title, `#/journal/${j.id}`, j.body);
  for (const q of w.quests || []) add('quest', q.id, q.title, `#/quest/${q.id}`, [q.giver, q.summary, q.desc, ...(q.objectives || []).map(o => o.text)].join(' '));
  for (const x of w.sessions || []) add('session', x.id, `Session ${x.number}: ${x.title}`, `#/session/${x.id}`, [x.notes, x.recap, ...(x.beats || []).map(b => b.text)].join(' '));
  for (const m of (w.maps || []).filter(m => !m.layerOf)) add('map', m.id, m.name, `#/map/${m.id}`, '', [...(m.pins || []).map(p => p.entryId), ...w.entries.filter(e => e.mapId === m.id).map(e => e.id)]);
  for (const ev of w.events || []) add('event', ev.id, ev.title, '#/timeline', ev.desc, ev.entryIds || []);
  for (const d of w.library || []) add('doc', d.id, d.name, `#/doc/${d.id}`, '');
  return out;
}
const showWord = v => v >= 1.5 ? 'early' : v <= 0.7 ? 'late' : 'normal';
const iconImgs = new Map();
let iconLoaded = 0;
const iconImg = src => { if (!iconImgs.has(src)) { const im = new Image(); im.onload = () => { iconLoaded++; }; im.src = src; iconImgs.set(src, im); } return iconImgs.get(src); };

export function render(main) {
  RKc = null;
  const w = W();
  loadPrefs();
  const focusQ = query().focus;
  if (focusQ) opt.mode = 'web';
  const modeBar = `<div class="seg small" id="wmode"><button data-wm="web" class="${opt.mode === 'web' ? 'on' : ''}">🕸️ Web</button><button data-wm="family" class="${opt.mode === 'family' ? 'on' : ''}">🌳 Family tree</button><button data-wm="tree" class="${opt.mode === 'tree' ? 'on' : ''}" title="Every place as a tree, from the cosmos down">🌌 Universe</button></div>`;
  // the Universe tree is its own page; switching to or from it redraws the whole view
  if (opt.mode === 'tree') return renderTree(main, { modeBar, onMode: (m, focus) => { opt.mode = m; savePrefs(); go(focus ? `#/graph?focus=${focus}` : '#/graph'); } });
  // the filter panel is made of folding sections; which ones are open is remembered
  opt.secs = opt.secs || { types: true, show: true, levels: true, layout: true, rels: true, key: false };
  if (opt.secs.layout == null) opt.secs.layout = true;
  // the filter panel floats over the web: full, shrunk to icons, or hidden behind a button; its width is yours to drag
  if (!['full', 'mini', 'closed'].includes(opt.panel)) opt.panel = opt.panelPinned === false ? 'closed' : 'full';
  opt.panelW = Math.max(70, Math.min(440, opt.panelW || 212));
  const sec = (key, title, body) => `<details class="wp-sec" data-sec="${key}" ${opt.secs[key] !== false ? 'open' : ''}><summary>${title}</summary><div class="wp-body">${body}</div></details>`;
  const relOpts = [['all', 'All relationships'], ['none', 'None (just the tree)'], ...Object.entries(REL_KINDS).map(([k, v]) => [k, v.label])];
  main.innerHTML = `
    <div class="page-head"><h1>Web</h1>
      ${modeBar}
      <input id="find" placeholder="Find a node…" style="max-width:200px">
      <button id="freeze" title="${opt.frozen ? 'Let the web settle itself again' : 'Hold everything where it is: unfolding only places the new nodes, dragging moves a node and its branch'}">${opt.frozen ? '▶ Unfreeze' : '⏸ Freeze'}</button>
      <button id="arrange" title="Centre the web on the world and set how far apart everything spreads">⌖ Arrange</button>
      <button id="armedit" title="Edit arms: click the line between two nodes to make that arm longer or shorter">✏ Edit arms</button>
      <button id="relayout" title="Unpin everything and re-arrange">↺ Re-layout</button>
      <button class="primary" id="newnode">＋ New entry</button>
    </div>
    <div class="web-body" id="wbody">
      <div class="graph-stage" id="stage"><canvas id="cv"></canvas>
        <aside class="web-panel ${opt.panel}" id="wpanel" style="--wpw:${opt.panelW}px">
          <div class="wp-head"><b class="wp-lab">⚙️ Filters</b><span class="wp-lab" style="flex:1"></span>
            <button class="icon small" id="wp-mini" title="${opt.panel === 'mini' ? 'Expand the filters' : 'Shrink to icons'}">${opt.panel === 'mini' ? '⇥' : '⇤'}</button>
            <button class="icon small wp-lab" id="wp-close" title="Hide the filters">✕</button></div>
          <div class="wp-scroll">
            ${sec('types', 'Entry types', `<div class="wp-list"><div class="wp-allnone wp-lab"><button class="small" id="wp-all" title="Show every type and every record">All</button><button class="small" id="wp-none" title="Hide every type and record">None</button></div>${[...Object.entries(TYPES), ...Object.entries(RK()).map(([k, t]) => [k, t, true])].map(([k, t, rec], i, all) => `${rec && !all[i - 1]?.[2] ? `<span class="wp-sep"></span><button class="wp-toggle wp-recs ${opt.records ? 'on' : ''}" id="wp-recs" title="Other records: journals, quests, sessions, maps, timeline events and library documents. Turning this on shows them all; off hides them all."><span class="wp-sw"></span><span class="wp-lab">🗂️ Other records</span></button>` : ''}<button class="chip ${hidden.has(k) ? '' : 'on'}" style="--tc:${t.color}" data-type="${k}" title="${t.plural} — click to show or hide, right-click for more"><span class="wp-ic">${t.ih}</span><span class="wp-lab">${t.plural}</span></button>`).join('')}
              <button class="wp-edit" id="wp-cats" title="Edit the categories: rename, change icons and colours, add or remove types"><span class="wp-ic">✏️</span><span class="wp-lab">Edit categories…</span></button></div>`)}
            <div id="wopts"></div>
            ${sec('key', 'Key & tips', '<div id="legend" class="wp-legend"></div>')}
          </div>
          <div class="wp-resize" id="wp-resize" title="Drag to make the filters wider or narrower"></div>
        </aside>
        <button class="wp-open" id="wp-open" title="Filters: entry types, master nodes, levels, relationships">⚙️ Filters</button>
        <div class="graph-card hidden" id="card"></div>
        <div class="graph-hint hidden" id="hint"></div>
      </div>
    </div>`;

  const cv = main.querySelector('#cv'), stage = main.querySelector('#stage');
  const card = main.querySelector('#card'), hint = main.querySelector('#hint'), legend = main.querySelector('#legend'), wopts = main.querySelector('#wopts');
  const ctx = cv.getContext('2d'); ctx.lineJoin = 'round';
  const view = { x: 0, y: 0, k: 1, inited: false };
  let W_ = 0, H_ = 0, alpha = 1, hover = null, hoverLink = null, raf, selected = focusQ && getEntry(focusQ) ? focusQ : null;
  let nodes = [], links = [], tree = [], byId = {}, kidsOf = {}, wpanelReady = false, tops2 = () => nodes.filter(n => n.top === n), fresh = new Set(), follow = null, drawStamp = 0, lastKey = '';
  let fam = null; // family-tree layout
  let linkMode = null; // { from: node, x, y }
  const pinned = pinnedStore();

  function drawOpts() {
    if (opt.mode === 'family') {
      const chars = famPeople();
      wopts.innerHTML = sec('show', 'Family', `<label style="margin-top:0">Show the family of</label>
        <select id="ffocus"><option value="">everyone</option>${chars.map(e => `<option value="${e.id}" ${opt.famFocus === e.id ? 'selected' : ''}>${esc(e.name)}</option>`).join('')}</select>
        <p class="muted small" style="margin:6px 0 0">Built from relationships like <i>parent of</i>, <i>child of</i>, <i>married to</i> and <i>sibling of</i> between characters.</p>`);
      wopts.querySelector('#ffocus').onchange = e => { opt.famFocus = e.target.value; rebuild(); fitFamily(); };
      return;
    }
    const tog = (k, on, label, tip) => `<button class="wp-toggle ${on ? 'on' : ''}" data-o="${k}" title="${label.replace(/^\S+ /, '')}: ${tip}"><span class="wp-sw"></span><span class="wp-lab">${label}</span></button>`;
    wopts.innerHTML = sec('show', 'Show', `${tog('masters', opt.masters, '◎ Master nodes', 'A centre node for the world, a node for each entry type, and every entry hanging off its type')}
        ${tog('nest', opt.nest, '⤷ Places inside places', 'Towns inside realms, realms inside planets… as sub-nodes')}
        ${tog('mentions', showMentions, '@ Mentions', 'Dashed lines wherever one entry mentions another')}`)
      + sec('levels', 'Levels', `<div class="depth-ctl" title="How many levels of sub-nodes to show (towns inside realms inside planets…)">
        <button class="icon small" id="dminus" title="Show one level less">−</button><b id="depthv"></b><button class="icon small" id="dplus" title="Show one level more">+</button></div>
        <select id="djump" title="Jump straight to a level" style="margin-top:6px"></select>
        <div class="depth-ctl" style="margin-top:8px" title="Open or close branches one ring at a time, whatever the level is — handy for closing branches you opened by double-clicking">
          <button class="icon small" id="bminus" title="Close the outermost open branches">−</button><span class="small">Branches</span><button class="icon small" id="bplus" title="Open the branches you just closed, or one more ring of branches">+</button></div>`)
      + sec('layout', 'Layout', `<label style="margin:0 0 4px">Sub-nodes</label><div class="seg small" title="How a node's sub-nodes arrange themselves">${[['away', '↗ Away from centre', 'Sub-nodes fan out on the side facing away from the world, level after level'], ['even', '✳ Even spread', 'Sub-nodes spread evenly all the way round their node'], ['natural', '〰 Natural', 'Sub-nodes settle wherever the pushing and pulling leaves them']].map(([k, l, t]) => `<button data-arr="${k}" class="${(opt.arrange || 'away') === k ? 'on' : ''}" title="${t}">${l}</button>`).join('')}</div>
        ${sliderHTML({ id: 'wsp', label: 'Spread', min: 0.4, max: 2.5, step: 0.05, value: opt.spread || 1, fmt: pct, ends: ['Close', 'Far'], title: 'How far apart everything spreads' })}
        ${tog('slices', opt.slices !== false, '◔ Keep branches in slices', 'Each master node and everything under it keeps to its own slice of the web, like a pie chart')}
        ${sliderHTML({ id: 'wns', label: 'Name size', min: 0.7, max: 1.8, step: 0.05, value: opt.nameSize || 1, fmt: pct, title: 'How big names are at every level' })}
        ${sliderHTML({ id: 'wnt', label: 'Step between levels', min: 0, max: 2, step: 0.1, value: opt.nameStep ?? 1, fmt: pct, ends: ['Same size', 'Big drop'], title: 'How much smaller each level’s names are than the level above' })}
        ${sliderHTML({ id: 'wna', label: 'Names appear', min: 0.5, max: 2.5, step: 0.1, value: opt.nameShow || 1, fmt: showWord, ends: ['Late', 'Early'], title: 'How soon names show as you zoom in' })}
        <div class="row" style="gap:6px;margin-top:6px"><button class="small" id="wsp-centre" title="Centre the web on the world">⌖ Centre</button><button class="small" id="wsp-fit">⤢ Fit</button></div>
        <p class="muted small" style="margin:6px 0 0">Right-click any node with sub-nodes → <b>Spread of its sub-nodes…</b> to spread just that branch.${Object.keys(opt.nodeSpread || {}).length ? ` <a href="#" id="wsp-reset">Reset ${Object.keys(opt.nodeSpread).length} branch spread${Object.keys(opt.nodeSpread).length > 1 ? 's' : ''}</a>` : ''}</p>`)
      + sec('rels', 'Relationships', `<button class="icon small wp-expand wp-mini-only" title="Relationships — open the filters to choose">🔗</button><select id="relf">${relOpts.map(([k, l]) => `<option value="${k}" ${opt.rel === k ? 'selected' : ''}>${l}</option>`).join('')}</select>`);
    wopts.querySelectorAll('[data-o]').forEach(b => b.onclick = () => {
      const k = b.dataset.o;
      if (k === 'mentions') showMentions = !showMentions; else if (k === 'slices') opt.slices = opt.slices === false; else opt[k] = !opt[k];
      drawOpts(); rebuild(); alpha = 1;
    });
    wopts.querySelector('#relf').onchange = e => { opt.rel = e.target.value; rebuild(); alpha = 1; };
    bindSlider(wopts, 'wsp', { fmt: pct, onInput: v => { if (opt.frozen) main.querySelector('#freeze')?.click(); opt.spread = v; alpha = Math.max(alpha, 0.7); }, onChange: savePrefs });
    for (const [id, key, fmt] of [['wns', 'nameSize', pct], ['wnt', 'nameStep', pct], ['wna', 'nameShow', showWord]]) bindSlider(wopts, id, { fmt, onInput: v => { opt[key] = v; drawStamp++; }, onChange: savePrefs });
    wopts.querySelector('#wsp-centre').onclick = () => { const rt = byId[ROOT]; if (rt) { rt.x = 0; rt.y = 0; } view.x = W_ / 2; view.y = H_ / 2; alpha = Math.max(alpha, 0.4); };
    wopts.querySelector('#wsp-fit').onclick = () => fit();
    const rs = wopts.querySelector('#wsp-reset'); if (rs) rs.onclick = e => { e.preventDefault(); opt.nodeSpread = {}; savePrefs(); alpha = 1; drawOpts(); };
    // choosing a level shows exactly that many levels: branches opened or closed by hand (double-click, Branches −/+) start fresh
    const setDepth = v => { opt.depth = v >= maxLvl ? 99 : Math.max(1, v); collapsed.clear(); opened.clear(); branchStack.length = 0; rebuild(); alpha = Math.max(alpha, 0.6); };
    wopts.querySelector('#dminus').onclick = () => setDepth(Math.min(opt.depth, maxLvl) - 1);
    wopts.querySelector('#dplus').onclick = () => setDepth(Math.min(opt.depth, maxLvl) + 1);
    wopts.querySelector('#djump').onchange = e => setDepth(+e.target.value);
    wopts.querySelector('#bminus').onclick = branchesLess;
    wopts.querySelector('#bplus').onclick = branchesMore;
    wopts.querySelectorAll('[data-arr]').forEach(b => b.onclick = () => { if (opt.frozen) main.querySelector('#freeze')?.click(); opt.arrange = b.dataset.arr; savePrefs(); wopts.querySelectorAll('[data-arr]').forEach(x => x.classList.toggle('on', x === b)); orderKids(); alpha = 1; });
    depthUI();
    if (wpanelReady) syncSecs();
  }
  // the level controls: − and + step one level at a time, the list jumps straight to any level
  function depthUI() {
    const v = wopts.querySelector('#depthv'), sel = wopts.querySelector('#djump'); if (!v || !sel) return;
    const cur = Math.min(opt.depth, maxLvl), all = opt.depth >= maxLvl;
    v.textContent = all ? `All (${maxLvl})` : `${cur} of ${maxLvl}`;
    sel.innerHTML = `<option value="" disabled>Jump to a level…</option>` + Array.from({ length: maxLvl }, (_, i) => `<option value="${i + 1}" ${!all && cur === i + 1 ? 'selected' : ''}>${levelName(i + 1)}${i + 1 === maxLvl ? ' (all)' : ''}</option>`).join('');
    if (all) sel.value = String(maxLvl);
    wopts.querySelector('#dminus').disabled = cur <= 1; wopts.querySelector('#dplus').disabled = all;
  }
  function drawLegend() {
    if (opt.mode === 'family') {
      legend.innerHTML = `<div><svg width="26" height="8"><line x1="0" y1="2" x2="26" y2="2" stroke="${REL_KINDS.love.color}" stroke-width="2"/><line x1="0" y1="6" x2="26" y2="6" stroke="${REL_KINDS.love.color}" stroke-width="2"/></svg> married / partners</div>
        <div><svg width="26" height="10"><path d="M2 0 V5 H24 V10" fill="none" stroke="${REL_KINDS.family.color}" stroke-width="2"/></svg> parent → child</div>
        <div><svg width="26" height="8"><path d="M2 8 V2 H24 V8" fill="none" stroke="#9aa4b8" stroke-width="2" stroke-dasharray="3 2"/></svg> siblings</div>
        <div class="muted legend-help">Click a card for details · double-click to open<br>Drag to move · scroll to zoom</div>`;
      return;
    }
    const used = new Set(links.filter(l => l.rel).map(l => l.kind));
    legend.innerHTML = `${opt.masters || opt.nest ? `<div><svg width="26" height="6"><line x1="0" y1="3" x2="26" y2="3" stroke="#8a90a8" stroke-width="2.5" opacity=".6"/></svg> belongs to / inside</div>` : ''}
      ${Object.entries(REL_KINDS).filter(([k]) => used.has(k)).map(([k, v]) => `<div><svg width="26" height="8"><line x1="0" y1="4" x2="20" y2="4" stroke="${v.color}" stroke-width="2"/><path d="M26 4 L19 0.5 L19 7.5 Z" fill="${v.color}"/></svg> ${v.label}</div>`).join('')}
      ${showMentions ? `<div><svg width="26" height="6"><line x1="0" y1="3" x2="26" y2="3" stroke="#888" stroke-width="1.5" stroke-dasharray="4 3"/></svg> @mention</div>` : ''}
      <div class="muted legend-help"><b>Right-click</b> anything for options<br><b>Shift + drag</b> node → node to connect<br>Double-click a place to open its map<br>Double-click a master node to fold it</div>`;
  }

  // the panel: full, shrunk to icons (like the sidebar), or hidden behind ⚙️ Filters
  const wpanel = main.querySelector('#wpanel');
  const setPanel = st => {
    opt.panel = st; savePrefs();
    wpanel.classList.remove('full', 'mini', 'closed'); wpanel.classList.add(st);
    const mb = main.querySelector('#wp-mini'); mb.textContent = st === 'mini' ? '⇥' : '⇤'; mb.title = st === 'mini' ? 'Expand the filters' : 'Shrink to icons';
    syncSecs(); placeCard();
  };
  // shrunk to icons, every section shows; full, each keeps the open/closed state you gave it
  let syncing = false;
  const syncSecs = () => { syncing = true; wpanel.querySelectorAll('.wp-sec').forEach(d => { d.open = opt.panel === 'mini' ? true : opt.secs[d.dataset.sec] !== false; }); setTimeout(() => { syncing = false; }); };
  // the details card sits just right of the panel so they never overlap
  const placeCard = () => { const w = opt.panel === 'full' ? opt.panelW : opt.panel === 'mini' ? 58 : 0; stage.style.setProperty('--wp-off', (w ? w + 20 : 12) + 'px'); };
  main.querySelector('#wp-cats').onclick = e => { const r = e.currentTarget.getBoundingClientRect(); worldMenu(r.left, r.bottom + 4); };
  // right-click in the filters: a type gets its own menu, anywhere else gets the world's menu plus the panel's options
  wpanel.addEventListener('contextmenu', e => {
    e.preventDefault();
    const chip = e.target.closest('[data-type]');
    if (chip) return typeMenu(chip.dataset.type, e.clientX, e.clientY);
    worldMenu(e.clientX, e.clientY, true);
  });
  function worldMenu(x, y, panel = false) {
    contextMenu(x, y, [
      { header: W().name },
      { icon: '🏷️', label: 'Edit the categories (rename, icon, colour, add, remove)…', action: editCategories },
      { icon: '✎', label: 'Rename this world…', action: async () => { const { promptDialog } = await import('../util.js'); const v = await promptDialog('Name your world', W().name); if (v) { W().name = v; save(); rebuild(); const wn = document.getElementById('world-name'); if (wn) wn.textContent = v; } } },
      { icon: '＋', label: 'New entry…', action: () => main.querySelector('#newnode').click() },
      ...(opt.masters ? [{ icon: '⊖', label: 'Fold every type', action: () => { for (const t of Object.keys(TYPES)) collapsed.add(TN(t)); rebuild(); } }, { icon: '⊕', label: 'Unfold everything', action: () => { collapsed.clear(); rebuild(); } }] : []),
      ...(hidden.size ? [{ icon: '👁️', label: 'Show every type', action: () => { hidden.clear(); syncChips(); savePrefs(); rebuild(); alpha = 1; } }] : []),
      ...(panel ? ['-', opt.panel === 'mini' ? { icon: '⇥', label: 'Expand the filters', action: () => setPanel('full') } : { icon: '⇤', label: 'Shrink the filters to icons', action: () => setPanel('mini') },
        { icon: '↔', label: 'Reset the filters’ width', action: () => { opt.panelW = 212; wpanel.style.setProperty('--wpw', '212px'); placeCard(); savePrefs(); } },
        { icon: '✕', label: 'Hide the filters', action: () => setPanel('closed') }] : []),
    ]);
  }
  main.querySelector('#wp-open').onclick = () => setPanel('full');
  main.querySelector('#wp-close').onclick = () => setPanel('closed');
  main.querySelector('#wp-mini').onclick = () => setPanel(opt.panel === 'mini' ? 'full' : 'mini');
  // in the icon strip, anything without its own job (a section heading, the level list) opens the full panel
  wpanel.addEventListener('click', e => { if (opt.panel === 'mini' && e.target.closest('.wp-sec > summary, .wp-expand')) { e.preventDefault(); setPanel('full'); } });
  main.querySelector('#wp-resize').addEventListener('pointerdown', e => {
    e.preventDefault(); const h = e.currentTarget; h.setPointerCapture(e.pointerId);
    // measured from the panel's left edge: drag it narrow and it folds to the icon strip; drag the strip out and it opens again
    const left = wpanel.getBoundingClientRect().left, w0 = opt.panel === 'mini' ? 0 : opt.panelW;
    // the panel follows the cursor the whole way; it only snaps to the icon strip in the last few pixels
    const STRIP = 58, SNAP = 12, maxW = Math.min(440, stage.clientWidth - 120);
    const snap = () => { wpanel.classList.add('snap'); clearTimeout(wpanel._snapT); wpanel._snapT = setTimeout(() => wpanel.classList.remove('snap'), 220); };
    wpanel.classList.add('dragging');
    const mv = ev => {
      const want = ev.clientX - left;
      if (opt.panel === 'mini') { if (want <= STRIP + SNAP) return; snap(); setPanel('full'); }
      else if (want <= STRIP + SNAP) { snap(); setPanel('mini'); return; }
      opt.panelW = Math.max(STRIP + SNAP, Math.min(maxW, want)); wpanel.style.setProperty('--wpw', opt.panelW + 'px'); placeCard();
    };
    const up = () => {
      h.removeEventListener('pointermove', mv); h.removeEventListener('pointerup', up); wpanel.classList.remove('dragging');
      // folded away: next time it opens at the width it had before
      if (opt.panel === 'mini' && w0) { opt.panelW = w0; wpanel.style.setProperty('--wpw', w0 + 'px'); }
      savePrefs();
    };
    h.addEventListener('pointermove', mv); h.addEventListener('pointerup', up);
  });
  placeCard();
  wpanel.addEventListener('toggle', e => { const d = e.target.closest?.('.wp-sec'); if (d && !syncing && opt.panel !== 'mini') { opt.secs[d.dataset.sec] = d.open; savePrefs(); } }, true);
  syncSecs(); wpanelReady = true;
  const recKinds = () => Object.keys(RK()), recsBtn = main.querySelector('#wp-recs');
  const syncRecs = () => { recsBtn?.classList.toggle('on', !!opt.records); main.querySelectorAll('[data-type]').forEach(b => { b.classList.toggle('on', !hidden.has(b.dataset.type)); b.classList.toggle('wp-off', recKinds().includes(b.dataset.type) && !opt.records); }); };
  main.querySelectorAll('[data-type]').forEach(b => b.onclick = () => {
    const k = b.dataset.type, isRec = recKinds().includes(k);
    // a record kind clicked while records are off: switch records on, showing just that kind
    if (isRec && !opt.records) { opt.records = true; for (const r of recKinds()) hidden.add(r); hidden.delete(k); }
    else hidden.has(k) ? hidden.delete(k) : hidden.add(k);
    if (isRec && recKinds().every(r => hidden.has(r))) opt.records = false;
    syncRecs(); savePrefs(); rebuild(); alpha = Math.max(alpha, 0.6);
  });
  recsBtn?.addEventListener('click', () => { opt.records = !opt.records; for (const r of recKinds()) opt.records ? hidden.delete(r) : hidden.add(r); syncRecs(); savePrefs(); rebuild(); alpha = 1; });
  main.querySelector('#wp-all')?.addEventListener('click', () => { hidden.clear(); opt.records = true; syncRecs(); savePrefs(); rebuild(); alpha = 1; });
  main.querySelector('#wp-none')?.addEventListener('click', () => { for (const k of [...Object.keys(TYPES), ...recKinds()]) hidden.add(k); opt.records = false; syncRecs(); savePrefs(); rebuild(); alpha = 1; });
  syncRecs();
  main.querySelectorAll('[data-wm]').forEach(b => b.onclick = () => {
    if (b.dataset.wm === 'tree') { opt.mode = 'tree'; savePrefs(); rerender(); return; }
    opt.mode = b.dataset.wm; main.querySelectorAll('[data-wm]').forEach(x => x.classList.toggle('on', x === b));
    selected = null; drawCard(); drawOpts(); rebuild(); if (opt.mode === 'family') fitFamily(); else fit();
  });

  const nodeState = (id, near) => {
    let st = live.get(id);
    if (!st) {
      const p = pinned[id];
      if (p) st = { x: p[0], y: p[1], vx: 0, vy: 0 };
      else { const a = Math.random() * Math.PI * 2, r0 = near ? 60 : 200 + Math.random() * 200; st = { x: (near?.x || 0) + Math.cos(a) * r0, y: (near?.y || 0) + Math.sin(a) * r0, vx: 0, vy: 0, born: true }; }
      live.set(id, st);
    }
    return st;
  };

  function rebuild() {
    savePrefs();
    if (opt.mode === 'family') { buildFamily(); drawLegend(); drawCard(); return; }
    RKc = null;
    const recs = opt.records ? recordItems().filter(r => !hidden.has(r.type)) : [];
    const recKinds = new Set(recs.map(r => r.type));
    const ents = [...W().entries.filter(e => !hidden.has(e.type)), ...recs];
    const vis = new Set(ents.map(e => e.id));
    // which relationships are shown
    const relShown = r => opt.rel !== 'none' && (opt.rel === 'all' || relKind(r) === opt.rel);
    const rels = W().relations.filter(r => vis.has(r.from) && vis.has(r.to) && r.from !== r.to && relShown(r));
    // the tree: every entry's parent (a place it sits in, or its type's master node)
    const parent = {};
    for (const e of ents) {
      const p = opt.nest ? parentOf(e) : '';
      if (p && vis.has(p)) parent[e.id] = p;
      // the world sits at the very centre; every category (the cosmos included) is a master node off it
      else if (opt.masters) parent[e.id] = TN(e.type);
    }
    // places outside every world gather under one node off Locations, so they're easy to spot and file
    const LOOSE = '__t:~loose', looseIds = opt.masters && opt.nest && W().cosmos?.rootId && !hidden.has('location') ? new Set(loosePlaces().map(e => e.id)) : new Set();
    if (looseIds.size) { for (const id of looseIds) if (parent[id] === TN('location')) parent[id] = LOOSE; parent[LOOSE] = TN('location'); }
    // every category gets its master node, even before it has entries (right-click it to add the first)
    // record kinds only get a master node when they have something in them (like the Encyclopaedia's bar)
    const types = [...Object.keys(TYPES), ...Object.keys(RK()).filter(k => recKinds.has(k))].filter(t => !hidden.has(t));
    if (opt.masters) for (const t of types) parent[TN(t)] = ROOT;
    kidsOf = {};
    for (const [c, p] of Object.entries(parent)) (kidsOf[p] = kidsOf[p] || []).push(c);
    // hide everything under a folded node
    // past the Levels limit, a node still shows if every node between it and the limit was double-clicked open
    const pastDepth = id => { let cur = id; for (let i = 0; i < 40; i++) { if (levelOf(cur) + lvlOff() <= opt.depth) return false; const p = parent[cur]; if (!p || !opened.has(p)) return true; cur = p; } return true; };
    const folded = id => { let p = parent[id]; for (let i = 0; i < 40 && p; i++) { if (collapsed.has(p)) return true; p = parent[p]; } return pastDepth(id); };
    // level 1 = entries sitting right on a master node (or top-level entries), 2 = places inside those, and so on
    const levelOf = id => { let d = 0, p = id; for (let i = 0; i < 40 && p && p !== ROOT && !p.startsWith('__t:'); i++) { d++; p = parent[p]; } return d; };
    maxLvl = Math.max(1, ...ents.map(e => levelOf(e.id) + lvlOff()));
    depthUI();
    const descCount = {};
    const countDesc = id => { if (descCount[id] != null) return descCount[id]; let n = 0; for (const c of kidsOf[id] || []) n += 1 + countDesc(c); return (descCount[id] = n); };

    const prevIds = new Set(nodes.map(n => n.id));
    nodes = [];
    if (opt.masters) {
      const rs = nodeState(ROOT); rs.x = rs.x || 0; rs.y = rs.y || 0;
      nodes.push(Object.assign(rs, { id: ROOT, virt: 'root', name: W().name || 'My world', deg: 0, fixed: true }));
      rs.x = 0; rs.y = 0;
      types.forEach((t, i) => {
        if (folded(TN(t))) return;
        let st = live.get(TN(t));
        if (!st) { const a = i / types.length * Math.PI * 2 - Math.PI / 2; st = { x: Math.cos(a) * 320, y: Math.sin(a) * 320, vx: 0, vy: 0 }; live.set(TN(t), st); }
        nodes.push(Object.assign(st, { id: TN(t), virt: 'type', type: t, name: CAT(t).plural, deg: 0, fixed: false }));
      });
    }
    if (looseIds.size && !folded(LOOSE) && nodes.some(n => n.id === TN('location'))) {
      let st = live.get(LOOSE); if (!st) { const lp = live.get(TN('location')) || { x: 0, y: 0 }; st = { x: lp.x * 1.4 + 60, y: lp.y * 1.4 + 60, vx: 0, vy: 0 }; live.set(LOOSE, st); }
      nodes.push(Object.assign(st, { id: LOOSE, virt: 'type', loose: true, type: 'location', name: 'Not in the Cosmos yet', deg: 0, fixed: false }));
    }
    byId = Object.fromEntries(nodes.map(n => [n.id, n]));
    // entries: parents first so children can start next to them
    const order = [...ents].sort((a, b) => depth(a.id) - depth(b.id));
    function depth(id) { let d = 0, p = parent[id]; while (p && d < 40) { d++; p = parent[p]; } return d; }
    for (const e of order) {
      if (folded(e.id)) continue;
      const st = nodeState(e.id, byId[parent[e.id]]);
      const n = Object.assign(st, { id: e.id, e, virt: null, type: e.type, name: e.name, deg: 0, fixed: false });
      nodes.push(n); byId[e.id] = n;
    }
    // frozen: only nodes that just appeared get to move, settling around their parent; everything else stays put
    // (on the first build, only nodes with no remembered position count as new)
    fresh = new Set(nodes.filter(n => !prevIds.has(n.id) && (prevIds.size || n.born)).map(n => n.id));
    for (const n of nodes) n.born = false;
    if (opt.frozen) {
      const ring = {};
      for (const n of nodes) {
        if (!fresh.has(n.id)) continue;
        const par = byId[parent[n.id]]; if (!par) continue;
        if (Math.hypot(n.x - par.x, n.y - par.y) > 220) { const k = ring[par.id] = (ring[par.id] || 0) + 1, a = k * 2.399; n.x = par.x + Math.cos(a) * (70 + k * 6); n.y = par.y + Math.sin(a) * (70 + k * 6); n.vx = n.vy = 0; }
      }
    }
    for (const n of nodes) { n.desc = countDesc(n.id); n.hiddenKids = collapsed.has(n.id) || (!opened.has(n.id) && ((!n.virt && levelOf(n.id) + lvlOff() >= opt.depth && !(kidsOf[n.id] || []).some(c => byId[c])) || (n.virt === 'type' && opt.depth <= 1))) ? n.desc : 0; if (n.virt === 'type') n.total = n.loose ? looseIds.size : ents.filter(e => e.type === n.type).length; }
    tree = [];
    for (const [c, p] of Object.entries(parent)) if (byId[c] && byId[p]) tree.push({ s: byId[c], t: byId[p], tree: true, master: p === ROOT || p.startsWith('__t:') });
    links = [];
    const treePair = new Set(tree.map(l => l.s.id + '>' + l.t.id));
    const seen = new Set();
    for (const r of rels) {
      if (!byId[r.from] || !byId[r.to]) continue;
      // a "part of" link that the tree already shows doesn't need drawing twice
      if (treePair.has(r.from + '>' + r.to) || treePair.has(r.to + '>' + r.from)) continue;
      links.push({ s: byId[r.from], t: byId[r.to], label: r.label, rel: r, kind: relKind(r), color: relColor(r) });
      seen.add(r.from + r.to); seen.add(r.to + r.from);
    }
    if (showMentions) for (const e of ents) {
      if (!byId[e.id]) continue;
      for (const id of mentionsIn(e.body + ' ' + e.summary)) {
        if (id !== e.id && byId[id] && !seen.has(e.id + id)) { links.push({ s: byId[e.id], t: byId[id], rel: null }); seen.add(e.id + id); seen.add(id + e.id); }
      }
    }
    // places link to the cultures that live there
    for (const e of ents) {
      if (!e.cultures?.length || !byId[e.id]) continue;
      for (const c of e.cultures) if (byId[c.id] && !seen.has(e.id + c.id)) { links.push({ s: byId[e.id], t: byId[c.id], rel: null, label: c.share ? `${c.share}%` : 'culture' }); seen.add(e.id + c.id); seen.add(c.id + e.id); }
    }
    // records link to the entries they mention, pin or involve
    for (const r of recs) {
      if (!byId[r.id]) continue;
      for (const id of r.refs) if (byId[id] && !seen.has(r.id + id)) { links.push({ s: byId[r.id], t: byId[id], rel: null, rec: true }); seen.add(r.id + id); seen.add(id + r.id); }
    }
    drawStamp++;
    for (const l of [...links, ...tree]) { l.s.deg++; l.t.deg++; }
    // how many sub-nodes each node is showing: big families get a wider ring, and sit further from their own parent
    for (const n of nodes) { n.vk = 0; n.par = null; n.vd = 0; }
    for (const l of tree) l.t.vk++;
    for (const l of tree) { l.s.sib = l.t.vk; l.s.par = l.t; }
    // visible descendants: a family's whole size, so deep trees (continents → realms → towns) get room too
    for (const n of nodes) { let p = n.par; for (let i = 0; p && i < 40; i++, p = p.par) p.vd++; }
    for (const n of nodes) { n.ancs = new Set(); let p = n.par; for (let i = 0; p && i < 40; i++, p = p.par) n.ancs.add(p.id); n.depth = n.ancs.size; }
    // pie slices: each top-level branch (a master node and everything under it) gets its own wedge around the centre,
    // sized by how much is in it, so a branch's nodes stay on its side of the web
    for (const n of nodes) { let t = n; while (t.par && t.par.virt !== 'root') t = t.par; n.top = t.virt === 'root' ? null : t; }
    const tops = nodes.filter(n => n.top === n);
    const wt = t => Math.pow(1 + (t.vd || 0), 0.75);
    const total = tops.reduce((a, t) => a + wt(t), 0) || 1;
    // keep the slices in the order the branches already sit, so turning this on doesn't spin everything around
    tops.sort((a, b) => Math.atan2(a.y, a.x) - Math.atan2(b.y, b.x));
    let a0 = tops.length ? Math.atan2(tops[0].y, tops[0].x) - Math.PI * wt(tops[0]) / total : 0;
    for (const t of tops) { const w = 2 * Math.PI * wt(t) / total; t.wc = a0 + w / 2; t.wh = w / 2; a0 += w; }
    orderKids();
    alpha = Math.max(alpha, 0.5);
    drawLegend(); drawCard();
  }

  const css = getComputedStyle(document.body);
  const textCol = () => css.getPropertyValue('--text').trim() || '#eee';
  const mutedCol = () => css.getPropertyValue('--muted').trim() || '#999';
  const accent = () => css.getPropertyValue('--accent').trim() || '#d4a24c';
  const halo = () => `rgb(${css.getPropertyValue('--panel-rgb').trim().split(/\s+/).join(',') || '0,0,0'})`;

  function resize() {
    const r = cv.getBoundingClientRect();
    const dpr = window.devicePixelRatio || 1;
    W_ = r.width; H_ = r.height;
    cv.width = W_ * dpr; cv.height = H_ * dpr;
    ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
    if (!view.inited) { view.x = W_ / 2; view.y = H_ / 2; view.inited = true; }
  }

  const R = n => n.virt === 'root' ? 34 : n.virt === 'type' ? 24 : 7 + Math.min(14, Math.sqrt(n.desc || 0) * 2.4 + Math.min(4, n.deg * 0.8));
  // ---------- spacing ----------
  // a steady 0–1 number per node, so each one keeps its own distance from its parent between visits
  const jit = id => { let h = 2166136261; for (let i = 0; i < id.length; i++) { h ^= id.charCodeAt(i); h = Math.imul(h, 16777619); } return ((h >>> 0) % 1000) / 1000; };
  const spreadOf = n => (opt.spread || 1) * ((opt.nodeSpread || {})[n.id] || 1);
  // the ring a node's children sit on: wide enough for each name, times the overall and per-node spread
  const ring = n => (n.virt === 'root' ? 240 : Math.max(n.virt === 'type' ? 110 : 70, (n.vk || 0) * 30 / (2 * Math.PI) * 0.8 + 40)) * spreadOf(n);
  // big families stagger their children over several distances (some close in, some further out) instead of one thin ring
  const reach = (child, par) => ring(par) * ((par.vk || 0) > 8 ? 0.55 + 0.65 * jit(child.id) : 0.9 + 0.2 * jit(child.id));
  // how far a node's whole family reaches: its own ring, or more if the family runs several levels deep
  const outer = n => Math.max(ring(n) * ((n.vk || 0) > 8 ? 1.2 : 1.1), Math.sqrt(n.vd || 0) * 24 * spreadOf(n));
  // an arm's own length, set with ✏ Edit arms (1 = as the layout chooses)
  const armOf = n => (opt.armLen || {})[n.id] || 1;
  function tick() {
    if (opt.frozen && alpha < 0.03 && fresh.size) fresh.clear();
    if (opt.mode === 'web' && alpha > 0.005 && !(opt.frozen && !fresh.size)) {
      // repulsion only between nodes near each other: bucket them into a grid the size of the cut-off
      const sp = opt.spread || 1, CUT = 800 * Math.max(1, sp), CUT2 = CUT * CUT, KF = 5200 * sp * sp * alpha;
      const grid = new Map();
      for (const n of nodes) { n.w = n.virt ? 3 : 1 + Math.min(2, (n.vk || 0) / 12); const key = Math.floor(n.x / CUT) + ',' + Math.floor(n.y / CUT); let c = grid.get(key); if (!c) grid.set(key, c = []); c.push(n); }
      for (const [key, cell] of grid) {
        const [cx, cy] = key.split(',').map(Number);
        for (let gx = cx; gx <= cx + 1; gx++) for (let gy = cy - 1; gy <= cy + 1; gy++) {
          if (gx === cx && gy < cy) continue; // each pair of cells once
          if (gx === cx && gy === cy - 1) continue;
          const other = gx === cx && gy === cy ? cell : grid.get(gx + ',' + gy); if (!other) continue;
          const same = other === cell;
          for (let i = 0; i < cell.length; i++) {
            const a = cell[i];
            for (let j = same ? i + 1 : 0; j < other.length; j++) {
              const b = other[j];
              let dx = b.x - a.x, dy = b.y - a.y, d2 = dx * dx + dy * dy;
              if (d2 > CUT2) continue;
              if (d2 < 1) { dx = Math.random() - 0.5; dy = Math.random() - 0.5; d2 = 1; }
              d2 = Math.max(d2, 400);
              const d = Math.sqrt(d2), f = KF * Math.min(a.w * b.w, 4) / d2;
              dx /= d; dy /= d;
              a.vx -= dx * f; a.vy -= dy * f; b.vx += dx * f; b.vy += dy * f;
            }
          }
        }
      }
      for (const l of tree) {
        // the ring a node's children sit on grows with how many there are (room for each label around it),
        // and a node with a big ring of its own is pushed further out from its parent so the rings don't collide
        const rest = (reach(l.s, l.t) + (l.s.vd ? outer(l.s) * 0.85 : 0)) * armOf(l.s);
        const dx = l.t.x - l.s.x, dy = l.t.y - l.s.y, d = Math.hypot(dx, dy) || 1;
        const f = (d - rest) / d * 0.06 * alpha;
        l.s.vx += dx * f; l.s.vy += dy * f; l.t.vx -= dx * f * 0.4; l.t.vy -= dy * f * 0.4;
      }
      // Even spread / Away from centre: pull each sub-node toward its own place on its parent's ring or fan
      if ((opt.arrange || 'away') !== 'natural') for (const p of nodes) {
        const kids = p.kidsVis; if (!kids?.length || p.virt === 'root') continue;
        const k = kids.length, o = outDir(p);
        // a fan wide enough for every name, up to a half circle; bigger families reach further out instead of wrapping round
        const need = k * 0.3, w = Math.min(Math.PI, Math.max(0.55, need)), far = opt.arrange === 'even' ? 1 : Math.sqrt(Math.max(1, need / Math.PI));
        for (let i = 0; i < k; i++) {
          const c = kids[i]; if (c.fixed || c === dragNode) continue;
          const a = opt.arrange === 'even' ? o + Math.PI + 2 * Math.PI * (i + 0.5) / k : o + w * ((i + 0.5) / k - 0.5);
          const rr = (reach(c, p) + (c.vd ? outer(c) * 0.85 : 0)) * far * armOf(c);
          c.vx += (p.x + Math.cos(a) * rr - c.x) * 0.05 * alpha; c.vy += (p.y + Math.sin(a) * rr - c.y) * 0.05 * alpha;
        }
      }
      // keep every node inside its branch's slice (tops nudge toward the middle of theirs)
      if (opt.slices !== false && tops2().length > 1) {
        for (const n of nodes) {
          const t = n.top; if (!t || n.fixed || n === dragNode || t.wh == null) continue;
          const r = Math.hypot(n.x, n.y); if (r < 30) continue;
          let d = Math.atan2(n.y, n.x) - t.wc; d = Math.atan2(Math.sin(d), Math.cos(d));
          const lim = n === t ? 0 : t.wh * 0.88;
          const over = Math.abs(d) - lim; if (over <= 0) continue;
          const f = over * r * (n === t ? 0.02 : 0.06) * alpha * Math.sign(d);
          // push sideways (around the centre) back toward the slice
          n.vx += Math.sin(Math.atan2(n.y, n.x)) * f; n.vy -= Math.cos(Math.atan2(n.y, n.x)) * f;
        }
      }
      for (const h of nodes) {
        if ((h.vd || 0) < 6 || h.virt === 'root') continue;
        const R0 = outer(h) + 26;
        for (const n of nodes) {
          if (n === h || n.ancs?.has(h.id) || h.ancs?.has(n.id)) continue;
          const dx = n.x - h.x, dy = n.y - h.y, d = Math.hypot(dx, dy) || 1;
          if (d >= R0) continue;
          const f = (R0 - d) / d * 0.08 * alpha;
          if (!n.fixed) { n.vx += dx * f; n.vy += dy * f; }
          if (!h.fixed) { h.vx -= dx * f * 0.5; h.vy -= dy * f * 0.5; }
        }
      }
      for (const l of links) {
        const dx = l.t.x - l.s.x, dy = l.t.y - l.s.y, d = Math.hypot(dx, dy) || 1;
        const f = (d - (l.rel ? 170 : 210)) / d * 0.03 * alpha * (l.rel ? 1 : 0.5);
        l.s.vx += dx * f; l.s.vy += dy * f; l.t.vx -= dx * f; l.t.vy -= dy * f;
      }
      for (const n of nodes) {
        if (n.fixed || n === dragNode || (opt.frozen && !fresh.has(n.id))) { n.vx = n.vy = 0; continue; }
        const gk = (opt.arrange || 'away') === 'natural' ? 0.0025 / (1 + Math.max(0, (n.depth || 1) - 1) * 0.6) : (n.par && n.par.virt !== 'root' ? 0 : 0.0025);
        n.vx -= n.x * gk * alpha; n.vy -= n.y * gk * alpha;
        n.vx *= 0.82; n.vy *= 0.82;
        const sp = Math.hypot(n.vx, n.vy); if (sp > 30) { n.vx *= 30 / sp; n.vy *= 30 / sp; }
        n.x += n.vx; n.y += n.vy;
      }
      let moved = 0; for (const n of nodes) { const v = Math.abs(n.vx) + Math.abs(n.vy); if (v > moved) moved = v; }
      alpha *= 0.99;
      if (moved < 0.03 && !dragNode) alpha = Math.min(alpha, 0.004); // nothing is really moving: stop working
      drawStamp++;
      if (dragNode) alpha = Math.max(alpha, 0.35);
    }
    // just back from an entry: keep that node centred while the web settles, until you move the view yourself
    if (follow) { if (Date.now() > follow.until || pan || dragNode || !byId[follow.id]) follow = null; else center(byId[follow.id]); }
    if (opt.mode === 'family') drawFamily();
    else {
      const key = `${view.x}|${view.y}|${view.k}|${hover?.id}|${selected}|${links.indexOf(hoverLink)}|${linkMode ? linkMode.x + ',' + linkMode.y : ''}|${W_}|${H_}|${drawStamp}|${nodes.length}|${iconLoaded}|${opt.mode}`;
      if (key !== lastKey) { lastKey = key; draw(); }
    }
    raf = requestAnimationFrame(tick);
  }

  const neighbours = id => { const s = new Set([id]); for (const l of [...links, ...tree]) { if (l.s.id === id) s.add(l.t.id); if (l.t.id === id) s.add(l.s.id); } return s; };
  const nodeColor = n => n.virt === 'root' ? accent() : CAT(n.type)?.hex || '#aaa';

  function arrow(x, y, ux, uy, size) { ctx.beginPath(); ctx.moveTo(x, y); ctx.lineTo(x - ux * size - uy * size * 0.5, y - uy * size + ux * size * 0.5); ctx.lineTo(x - ux * size + uy * size * 0.5, y - uy * size - ux * size * 0.5); ctx.closePath(); ctx.fill(); }

  function draw() {
    ctx.clearRect(0, 0, W_, H_);
    ctx.save();
    ctx.translate(view.x, view.y); ctx.scale(view.k, view.k);
    const focus = selected || (hover && hover.id);
    const near = focus ? neighbours(focus) : null;
    const sk = Math.sqrt(view.k);
    // colours looked up once per frame, not once per line or name
    const HALO = halo(), TEXT = textCol(), ACC = accent();
    // only draw what's on screen (plus a margin for names that hang over the edge)
    const m = 160 / view.k, vx0 = -view.x / view.k - m, vy0 = -view.y / view.k - m, vx1 = (W_ - view.x) / view.k + m, vy1 = (H_ - view.y) / view.k + m;
    const inView = n => n.x >= vx0 && n.x <= vx1 && n.y >= vy0 && n.y <= vy1;
    const lineOut = (a, b) => (a.x < vx0 && b.x < vx0) || (a.x > vx1 && b.x > vx1) || (a.y < vy0 && b.y < vy0) || (a.y > vy1 && b.y > vy1);
    // tree lines
    ctx.lineCap = 'round';
    for (const l of tree) {
      if (lineOut(l.s, l.t)) continue;
      const active = focus && (l.s.id === focus || l.t.id === focus);
      ctx.globalAlpha = focus && !active ? 0.08 : l.master ? 0.32 : 0.55;
      ctx.strokeStyle = l.master ? (l.t.virt === 'root' ? ACC : CAT(l.s.type)?.hex || '#8a90a8') : CAT(l.s.type)?.hex || '#8a90a8';
      ctx.lineWidth = (l.t.virt === 'root' ? 4 : l.master ? 1.4 : 2.4) / sk;
      ctx.setLineDash([]);
      ctx.beginPath(); ctx.moveTo(l.s.x, l.s.y); ctx.lineTo(l.t.x, l.t.y); ctx.stroke();
      if (armMode && (l === hoverArm || l === editArm || armOf(l.s) !== 1)) {
        ctx.globalAlpha = 1; ctx.strokeStyle = ACC; ctx.lineWidth = (l === hoverArm || l === editArm ? 5 : 2.5) / sk;
        ctx.beginPath(); ctx.moveTo(l.s.x, l.s.y); ctx.lineTo(l.t.x, l.t.y); ctx.stroke();
        if (armOf(l.s) !== 1) { ctx.font = `600 ${11 / sk}px Inter, sans-serif`; ctx.textAlign = 'center'; ctx.fillStyle = ACC; ctx.fillText(`×${armOf(l.s).toFixed(2).replace(/\.?0+$/, '')}`, (l.s.x + l.t.x) / 2, (l.s.y + l.t.y) / 2 - 6 / sk); }
      }
    }
    for (const l of links) {
      if (lineOut(l.s, l.t)) continue;
      const active = focus && (l.s.id === focus || l.t.id === focus);
      const isHover = l === hoverLink;
      ctx.globalAlpha = focus && !active && !isHover ? 0.08 : (l.rel ? 0.9 : 0.45);
      const col = l.rel ? l.color : '#888';
      ctx.strokeStyle = col; ctx.fillStyle = col;
      ctx.lineWidth = (isHover ? 4 : l.rel ? 2.2 : 1.2) / sk;
      ctx.setLineDash(l.rel ? [] : [4, 3]);
      const dx = l.t.x - l.s.x, dy = l.t.y - l.s.y, d = Math.hypot(dx, dy) || 1;
      const ux = dx / d, uy = dy / d;
      // a gentle curve so two-way relationships don't sit on top of each other
      const mx = (l.s.x + l.t.x) / 2 - uy * d * 0.08, my = (l.s.y + l.t.y) / 2 + ux * d * 0.08;
      const ex = l.t.x - ux * (R(l.t) + 3), ey = l.t.y - uy * (R(l.t) + 3);
      ctx.beginPath(); ctx.moveTo(l.s.x, l.s.y); ctx.quadraticCurveTo(mx, my, ex, ey); ctx.stroke();
      if (l.rel) {
        ctx.setLineDash([]);
        const tx = ex - mx, ty = ey - my, td = Math.hypot(tx, ty) || 1;
        arrow(ex, ey, tx / td, ty / td, 9 / sk);
        if (l.label && (active || isHover || view.k > 1.3)) {
          ctx.globalAlpha = 1;
          ctx.font = `600 ${11 / sk}px Inter, sans-serif`;
          ctx.textAlign = 'center';
          const lx = (l.s.x + 2 * mx + l.t.x) / 4, ly = (l.s.y + 2 * my + l.t.y) / 4;
          ctx.lineWidth = 3 / sk; ctx.strokeStyle = HALO; ctx.strokeText(l.label, lx, ly - 5 / sk);
          ctx.fillStyle = l.color; ctx.fillText(l.label, lx, ly - 5 / sk);
        }
      }
    }
    ctx.setLineDash([]);
    if (linkMode) {
      ctx.globalAlpha = 1; ctx.strokeStyle = ACC; ctx.lineWidth = 2.5 / sk; ctx.setLineDash([6 / sk, 4 / sk]);
      ctx.beginPath(); ctx.moveTo(linkMode.from.x, linkMode.from.y); ctx.lineTo(linkMode.x, linkMode.y); ctx.stroke(); ctx.setLineDash([]);
    }
    const labels = [];
    for (const n of nodes) {
      if (!inView(n)) continue;
      ctx.globalAlpha = near && !near.has(n.id) ? 0.18 : 1;
      const r = R(n), col = nodeColor(n);
      if (n.virt) {
        // master nodes: a ringed disc with the type's icon
        ctx.beginPath(); ctx.arc(n.x, n.y, r + 5, 0, Math.PI * 2); ctx.fillStyle = col; ctx.globalAlpha *= 0.25; ctx.fill(); ctx.globalAlpha = near && !near.has(n.id) ? 0.18 : 1;
        ctx.beginPath(); ctx.arc(n.x, n.y, r, 0, Math.PI * 2); ctx.fillStyle = HALO; ctx.fill();
        ctx.lineWidth = 3; ctx.strokeStyle = col; ctx.stroke();
        ctx.font = `${n.virt === 'root' ? 28 : 20}px "Segoe UI Emoji","Apple Color Emoji",sans-serif`; ctx.textAlign = 'center'; ctx.textBaseline = 'middle';
        const pic = n.virt === 'type' && !n.loose && CAT(n.type)?.img ? iconImg(CAT(n.type).img) : null;
        if (pic?.complete && pic.naturalWidth) { const s2 = r * 1.25; ctx.save(); ctx.beginPath(); ctx.arc(n.x, n.y, r - 2, 0, Math.PI * 2); ctx.clip(); ctx.drawImage(pic, n.x - s2 / 2, n.y - s2 / 2, s2, s2); ctx.restore(); }
        else { ctx.fillStyle = TEXT; ctx.fillText(n.virt === 'root' ? '🌍' : n.loose ? '📍' : CAT(n.type).icon, n.x, n.y + 1); }
        ctx.textBaseline = 'alphabetic';
      } else {
        ctx.fillStyle = col;
        ctx.beginPath(); ctx.arc(n.x, n.y, r, 0, Math.PI * 2); ctx.fill();
        ctx.lineWidth = 2; ctx.strokeStyle = 'rgba(0,0,0,.45)'; ctx.stroke();
        if (n.desc && !n.hiddenKids) { ctx.beginPath(); ctx.arc(n.x, n.y, r * 0.42, 0, Math.PI * 2); ctx.fillStyle = 'rgba(0,0,0,.28)'; ctx.fill(); }
      }
      if (n.id === selected || n === hover) { ctx.strokeStyle = '#fff'; ctx.lineWidth = 3; ctx.beginPath(); ctx.arc(n.x, n.y, r + (n.virt ? 8 : 3), 0, Math.PI * 2); ctx.stroke(); }
      if (n.fixed && !n.virt) { ctx.fillStyle = 'rgba(0,0,0,.55)'; ctx.beginPath(); ctx.arc(n.x, n.y, 2.5, 0, Math.PI * 2); ctx.fill(); }
      // folded: a badge with how many sub-nodes are tucked away
      if (n.hiddenKids) {
        const bx = n.x + r * 0.8, by = n.y - r * 0.8, txt = '+' + n.hiddenKids;
        ctx.font = `700 ${11 / sk}px Inter, sans-serif`; const tw = ctx.measureText(txt).width + 10 / sk;
        ctx.fillStyle = ACC; ctx.beginPath(); ctx.roundRect(bx - tw / 2, by - 9 / sk, tw, 18 / sk, 9 / sk); ctx.fill();
        ctx.fillStyle = '#1b1408'; ctx.textAlign = 'center'; ctx.fillText(txt, bx, by + 4 / sk);
      }
      // names are sized by level alone, so every node at the same level looks the same:
      // the world, then the categories, then level 1 entries, level 2 and so on, each a step smaller
      const lvl = Math.max(0, (n.depth || 0) - (opt.masters ? 2 : 0));
      const NS = opt.nameSize || 1, STEP = 1.2 * (opt.nameStep ?? 1);
      const big = (n.virt === 'root' ? 16 : n.virt === 'type' ? 14 : Math.max(8, 13 - lvl * STEP)) * NS;
      const focusN = n === hover || n.id === selected;
      // zoomed out, deeper names fade and then wait until you zoom in; "Names appear" sets how soon they come back
      let fade = 1;
      const cut = 5.5 / (opt.nameShow || 1);
      if (!focusN && !n.virt) { const onScreen = big * sk; if (onScreen < cut) continue; fade = Math.min(1, (onScreen - cut) / 2.5); }
      labels.push({ n, big, focusN, col, r, fade, a: ctx.globalAlpha, pri: n.virt === 'root' ? 99 : n.virt === 'type' ? 90 : 50 - lvl * 5 + (focusN ? 200 : 0), lvl });
    }
    // draw the names last, the most important on top, so a parent's name is never hidden under its children
    labels.sort((a, b) => a.pri - b.pri);
    for (const L of labels) {
      const { n, big, focusN, col, r } = L;
      ctx.globalAlpha = L.a * L.fade;
      ctx.font = `${n.virt || focusN || L.lvl === 0 ? 700 : L.lvl === 1 ? 600 : 500} ${big / sk}px Inter, sans-serif`;
      ctx.textAlign = 'center';
      const ty = n.y + r + (n.virt ? 20 : 14) / sk;
      const label = n.virt === 'type' ? `${n.name} · ${n.total}` : n.name;
      ctx.lineWidth = 3.5 / sk; ctx.strokeStyle = HALO; ctx.strokeText(label, n.x, ty);
      ctx.fillStyle = n.virt === 'type' ? col : TEXT; ctx.fillText(label, n.x, ty);
    }
    ctx.restore();
  }

  // ---------- family tree ----------
  function famRels() { return W().relations.map(r => ({ r, f: familyLink(r) })).filter(x => x.f && getEntry(x.r.from)?.type === 'character' && getEntry(x.r.to)?.type === 'character'); }
  function famPeople() {
    const ids = new Set(); for (const { r } of famRels()) { ids.add(r.from); ids.add(r.to); }
    return [...ids].map(getEntry).filter(Boolean).sort((a, b) => a.name.localeCompare(b.name));
  }
  function buildFamily() {
    const fr = famRels();
    let ids = new Set(); for (const { r } of fr) { ids.add(r.from); ids.add(r.to); }
    // just one family: everyone reachable from the chosen person
    if (opt.famFocus && ids.has(opt.famFocus)) {
      const adj = {}; for (const { r } of fr) { (adj[r.from] = adj[r.from] || []).push(r.to); (adj[r.to] = adj[r.to] || []).push(r.from); }
      const keep = new Set([opt.famFocus]), q = [opt.famFocus];
      while (q.length) { const c = q.shift(); for (const n of adj[c] || []) if (!keep.has(n)) { keep.add(n); q.push(n); } }
      ids = keep;
    }
    const pc = [], sp = [], sib = [];
    for (const { f } of fr) {
      if (f.parent && ids.has(f.parent) && ids.has(f.child)) pc.push([f.parent, f.child]);
      else if (f.spouse && ids.has(f.spouse[0]) && ids.has(f.spouse[1])) sp.push(f.spouse);
      else if (f.sibling && ids.has(f.sibling[0]) && ids.has(f.sibling[1])) sib.push(f.sibling);
    }
    // generations: children below parents, partners and siblings side by side
    const gen = {}; for (const id of ids) gen[id] = 0;
    for (let it = 0; it < 60; it++) {
      let ch = false;
      for (const [p, c] of pc) if (gen[c] < gen[p] + 1) { gen[c] = gen[p] + 1; ch = true; }
      for (const [a, b] of [...sp, ...sib]) { const m = Math.max(gen[a], gen[b]); if (gen[a] !== m || gen[b] !== m) { gen[a] = gen[b] = m; ch = true; } }
      if (!ch) break;
    }
    const rows = {};
    for (const id of ids) (rows[gen[id]] = rows[gen[id]] || []).push(id);
    const gens = Object.keys(rows).map(Number).sort((a, b) => a - b);
    const parentsOf = id => pc.filter(([, c]) => c === id).map(([p]) => p);
    const partnerOf = id => sp.filter(x => x.includes(id)).map(x => x[0] === id ? x[1] : x[0]);
    const pos = {}, CW = 168, RH = 130;
    // order each row by where the parents are, keeping partners next to each other
    for (const g of gens) {
      let row = rows[g];
      row.sort((a, b) => {
        const pa = parentsOf(a), pb = parentsOf(b);
        const xa = pa.length ? pa.reduce((s, p) => s + (pos[p]?.x || 0), 0) / pa.length : Infinity, xb = pb.length ? pb.reduce((s, p) => s + (pos[p]?.x || 0), 0) / pb.length : Infinity;
        return xa - xb || getEntry(a).name.localeCompare(getEntry(b).name);
      });
      const out = [];
      for (const id of row) { if (out.includes(id)) continue; out.push(id); for (const p of partnerOf(id)) if (row.includes(p) && !out.includes(p)) out.push(p); }
      out.forEach((id, i) => { pos[id] = { x: (i - (out.length - 1) / 2) * CW, y: g * RH }; });
      // pull children under their parents where there is room
      if (g > gens[0]) for (let pass = 0; pass < 2; pass++) {
        for (let i = 0; i < out.length; i++) {
          const ps = parentsOf(out[i]); if (!ps.length) continue;
          const want = ps.reduce((s, p) => s + pos[p].x, 0) / ps.length;
          const lo = i ? pos[out[i - 1]].x + CW : -Infinity;
          pos[out[i]].x = Math.max(lo, (pos[out[i]].x + want) / 2);
        }
        for (let i = 1; i < out.length; i++) pos[out[i]].x = Math.max(pos[out[i]].x, pos[out[i - 1]].x + CW);
      }
    }
    fam = { ids: [...ids], pos, pc, sp, sib, CW, RH };
  }
  function fitFamily() {
    if (!fam || !fam.ids.length) return;
    const xs = fam.ids.map(id => fam.pos[id].x), ys = fam.ids.map(id => fam.pos[id].y);
    const x0 = Math.min(...xs) - 110, x1 = Math.max(...xs) + 110, y0 = Math.min(...ys) - 80, y1 = Math.max(...ys) + 80;
    view.k = Math.max(0.25, Math.min(1.6, Math.min(W_ / (x1 - x0), H_ / (y1 - y0))));
    view.x = W_ / 2 - (x0 + x1) / 2 * view.k; view.y = H_ / 2 - (y0 + y1) / 2 * view.k;
  }
  const FW = 140, FH = 46;
  function famHit(p) { if (!fam) return null; for (const id of fam.ids) { const q = fam.pos[id]; if (Math.abs(p.x - q.x) < FW / 2 && Math.abs(p.y - q.y) < FH / 2) return id; } return null; }
  function drawFamily() {
    ctx.clearRect(0, 0, W_, H_);
    if (!fam || !fam.ids.length) {
      ctx.fillStyle = mutedCol(); ctx.font = '15px Inter, sans-serif'; ctx.textAlign = 'center';
      ctx.fillText('No family relationships yet.', W_ / 2, H_ / 2 - 12);
      ctx.font = '13px Inter, sans-serif';
      ctx.fillText('Connect two characters with “parent of”, “child of”, “married to” or “sibling of” and they appear here.', W_ / 2, H_ / 2 + 14);
      return;
    }
    ctx.save(); ctx.translate(view.x, view.y); ctx.scale(view.k, view.k);
    const P = fam.pos;
    ctx.lineCap = 'round'; ctx.lineJoin = 'round';
    // partners: a double line
    ctx.strokeStyle = REL_KINDS.love.color; ctx.lineWidth = 2;
    for (const [a, b] of fam.sp) {
      const [l, r] = P[a].x < P[b].x ? [P[a], P[b]] : [P[b], P[a]];
      for (const off of [-3, 3]) { ctx.beginPath(); ctx.moveTo(l.x + FW / 2, l.y + off); ctx.lineTo(r.x - FW / 2, r.y + off); ctx.stroke(); }
    }
    // parents → children, grouped by the pair of parents
    const groups = {};
    for (const [p, c] of fam.pc) { const ps = fam.pc.filter(([, cc]) => cc === c).map(([pp]) => pp).sort().join('|'); (groups[ps] = groups[ps] || new Set()).add(c); }
    ctx.strokeStyle = REL_KINDS.family.color; ctx.lineWidth = 2.2;
    for (const [key, kids] of Object.entries(groups)) {
      const ps = key.split('|').filter(id => P[id]); if (!ps.length) continue;
      const ox = ps.reduce((s, id) => s + P[id].x, 0) / ps.length, oy = Math.max(...ps.map(id => P[id].y)) + (ps.length > 1 ? 0 : FH / 2);
      const ks = [...kids].filter(id => P[id]); if (!ks.length) continue;
      const ky = Math.min(...ks.map(id => P[id].y)) - FH / 2, midY = (oy + ky) / 2 + (ps.length > 1 ? FH / 4 : 0);
      ctx.beginPath(); ctx.moveTo(ox, oy); ctx.lineTo(ox, midY);
      const xs = [...ks.map(id => P[id].x), ox];
      ctx.moveTo(Math.min(...xs), midY); ctx.lineTo(Math.max(...xs), midY);
      for (const id of ks) { ctx.moveTo(P[id].x, midY); ctx.lineTo(P[id].x, P[id].y - FH / 2); }
      ctx.stroke();
    }
    // siblings without known parents: a bracket over the top
    ctx.strokeStyle = '#9aa4b8'; ctx.setLineDash([5, 4]); ctx.lineWidth = 2;
    for (const [a, b] of fam.sib) {
      if (fam.pc.some(([, c]) => c === a) && fam.pc.some(([, c]) => c === b)) continue;
      const y = Math.min(P[a].y, P[b].y) - FH / 2 - 16;
      ctx.beginPath(); ctx.moveTo(P[a].x, P[a].y - FH / 2); ctx.lineTo(P[a].x, y); ctx.lineTo(P[b].x, y); ctx.lineTo(P[b].x, P[b].y - FH / 2); ctx.stroke();
    }
    ctx.setLineDash([]);
    // people
    for (const id of fam.ids) {
      const e = getEntry(id), q = P[id];
      const sel = id === selected || id === hover?.id;
      ctx.beginPath(); ctx.roundRect(q.x - FW / 2, q.y - FH / 2, FW, FH, 10);
      ctx.fillStyle = halo(); ctx.fill();
      ctx.lineWidth = sel ? 3 : 1.5; ctx.strokeStyle = sel ? '#fff' : TYPES.character.hex; ctx.stroke();
      ctx.beginPath(); ctx.roundRect(q.x - FW / 2, q.y - FH / 2, 6, FH, [10, 0, 0, 10]); ctx.fillStyle = TYPES.character.hex; ctx.fill();
      ctx.textAlign = 'center'; ctx.fillStyle = textCol(); ctx.font = '700 13px Inter, sans-serif';
      const nm = e.name.length > 18 ? e.name.slice(0, 17) + '…' : e.name;
      const sub = e.fields?.find(f => /role|title|status/i.test(f.k) && f.v)?.v || '';
      ctx.fillText(nm, q.x + 3, q.y + (sub ? -2 : 5));
      if (sub) { ctx.font = '11px Inter, sans-serif'; ctx.fillStyle = mutedCol(); ctx.fillText(sub.length > 22 ? sub.slice(0, 21) + '…' : sub, q.x + 3, q.y + 14); }
    }
    ctx.restore();
  }

  function drawCard() {
    const e = selected && getEntry(selected);
    if (!e) { card.classList.add('hidden'); return; }
    const rels = W().relations.filter(r => r.from === e.id || r.to === e.id).length;
    const mh = mapHref(e), n = byId[e.id], kids = kidsOf[e.id]?.length || 0, pe = getEntry(parentOf(e));
    card.classList.remove('hidden');
    card.style.setProperty('--tc', typeColor(e.type));
    card.innerHTML = `<div class="type-badge" style="--tc:${typeColor(e.type)}"><span class="type-dot"></span>${TYPES[e.type]?.label}</div>
      <h3>${esc(e.name)}</h3>${e.summary ? `<p class="muted small">${esc(e.summary)}</p>` : ''}
      ${pe ? `<p class="small" style="margin:0 0 4px">Inside <a href="#/entry/${pe.id}">${esc(pe.name)}</a></p>` : ''}
      <p class="small muted">${rels} connection${rels === 1 ? '' : 's'}${n?.desc ? ` · ${n.desc} inside` : ''}</p>
      <div class="row" style="gap:6px;flex-wrap:wrap">
        <a class="btn small" href="#/entry/${e.id}">Open</a>
        ${mh ? `<a class="btn small" href="${mh}">🗺️ Map</a>` : ''}
        ${opt.mode === 'web' ? `<button class="small" data-c="connect">🔗 Connect</button>
        <button class="small" data-c="child">＋ New linked</button>
        ${kids ? `<button class="small" data-c="fold">${collapsed.has(e.id) ? '⊕ Unfold' : '⊖ Fold'}</button>` : ''}` : ''}
        <button class="small" data-c="note">📝 Note</button>
      </div>`;
  }
  card.addEventListener('click', e => {
    const b = e.target.closest('[data-c]'); if (!b) return;
    const ent = getEntry(selected); if (!ent) return;
    if (b.dataset.c === 'connect') startLink(byId[ent.id]);
    if (b.dataset.c === 'child') spawnChild(byId[ent.id]);
    if (b.dataset.c === 'note') addNoteDialog(ent, drawCard);
    if (b.dataset.c === 'fold') toggleFold(ent.id);
  });
  // open a node's sub-nodes (past the Levels limit too), or fold them away if they're showing
  // ---------- branches: close the outermost open ring, or open one more, whatever the Levels setting ----------
  const branchStack = [];
  function branchesLess() {
    const showing = nodes.filter(n => n.virt !== 'root' && (kidsOf[n.id] || []).some(c => byId[c]));
    if (!showing.length) return toast('No branches are open');
    const deepest = Math.max(...showing.map(n => n.depth || 0)), shut = showing.filter(n => (n.depth || 0) === deepest).map(n => n.id);
    branchStack.push(shut); for (const id of shut) { collapsed.add(id); opened.delete(id); }
    rebuild(); alpha = Math.max(alpha, 0.5);
  }
  function branchesMore() {
    let ids = branchStack.pop();
    if (!ids) { const shut = nodes.filter(n => n.virt !== 'root' && n.hiddenKids > 0); if (!shut.length) return toast('Every branch is already open'); const top = Math.min(...shut.map(n => n.depth || 0)); ids = shut.filter(n => (n.depth || 0) === top).map(n => n.id); }
    for (const id of ids) { collapsed.delete(id); opened.add(id); }
    rebuild(); alpha = Math.max(alpha, 0.5);
  }
  // which way a node's sub-nodes face: away from the world's centre, or straight on from its own parent
  const outDir = p => opt.arrange === 'even' && p.par && p.par.virt !== 'root' ? Math.atan2(p.y - p.par.y, p.x - p.par.x) : Math.atan2(p.y, p.x);
  // each node's sub-nodes keep a steady order (as they sit now), so they don't swap places while spreading
  function orderKids() {
    for (const p of nodes) p.kidsVis = [];
    for (const l of tree) l.t.kidsVis.push(l.s);
    for (const p of nodes) {
      if (p.kidsVis.length < 2) continue;
      const o = outDir(p), rel = c => { const a = Math.atan2(c.y - p.y, c.x - p.x) - o - (opt.arrange === 'even' ? Math.PI : 0); return ((a % (2 * Math.PI)) + 2 * Math.PI) % (2 * Math.PI); };
      p.kidsVis.sort((a, b) => opt.arrange === 'even' ? rel(a) - rel(b) : (Math.atan2(Math.sin(rel(a)), Math.cos(rel(a))) - Math.atan2(Math.sin(rel(b)), Math.cos(rel(b)))));
    }
  }
  function toggleFold(id) {
    const n = byId[id], showing = (kidsOf[id] || []).some(c => byId[c]);
    if (showing) { collapsed.add(id); opened.delete(id); }
    else { collapsed.delete(id); opened.add(id); }
    rebuild(); alpha = Math.max(alpha, 0.5);
  }

  const toWorld = (cx, cy) => { const r = cv.getBoundingClientRect(); return { x: (cx - r.left - view.x) / view.k, y: (cy - r.top - view.y) / view.k }; };
  const hitNode = p => { for (let i = nodes.length - 1; i >= 0; i--) { const n = nodes[i]; if (Math.hypot(n.x - p.x, n.y - p.y) < R(n) + 4) return n; } return null; };
  let armMode = false, hoverArm = null, editArm = null;
  // the tree arm (parent → sub-node line) under the pointer
  const hitArm = p => {
    let best = null, bd = 8 / view.k;
    for (const l of tree) {
      const dx = l.t.x - l.s.x, dy = l.t.y - l.s.y, len2 = dx * dx + dy * dy || 1;
      const t = Math.max(0.08, Math.min(0.92, ((p.x - l.s.x) * dx + (p.y - l.s.y) * dy) / len2));
      const d = Math.hypot(p.x - l.s.x - dx * t, p.y - l.s.y - dy * t);
      if (d < bd) { bd = d; best = l; }
    }
    return best;
  };
  function armPop(l, x, y) {
    if (opt.frozen) setFrozen(false);
    editArm = l; drawStamp++;
    const n = Object.keys(opt.armLen || {}).length;
    const pop = sliderPop(x + 12, y + 12, `Arm: ${l.t.name} → ${l.s.name}`, armOf(l.s), 0.2, 4, v => { opt.armLen = opt.armLen || {}; if (Math.abs(v - 1) < 0.001) delete opt.armLen[l.s.id]; else opt.armLen[l.s.id] = v; alpha = Math.max(alpha, 0.7); drawStamp++; },
      `<p class="muted small" style="margin:6px 0 0">Longer or shorter than the layout would make it. Its sub-nodes come with it.</p><div class="row" style="gap:6px;margin-top:8px"><button class="small" data-act="one">Reset this arm</button>${n ? `<button class="small" data-act="all">Reset all ${n} arm${n > 1 ? 's' : ''}</button>` : ''}</div>`,
      (act, inp) => {
        opt.armLen = opt.armLen || {};
        if (act === 'one') { delete opt.armLen[l.s.id]; inp.value = 1; inp.dispatchEvent(new Event('input')); }
        if (act === 'all') { opt.armLen = {}; inp.value = 1; inp.dispatchEvent(new Event('input')); }
        savePrefs(); alpha = 1; drawStamp++;
      }, 'Length', ['Shorter', 'Longer']);
    new MutationObserver((_, ob) => { if (!document.body.contains(pop)) { editArm = null; drawStamp++; ob.disconnect(); } }).observe(document.body, { childList: true });
  }
  const hitLink = p => {
    let best = null, bd = 7 / view.k;
    for (const l of links) {
      const dx = l.t.x - l.s.x, dy = l.t.y - l.s.y, len2 = dx * dx + dy * dy || 1;
      const t = Math.max(0, Math.min(1, ((p.x - l.s.x) * dx + (p.y - l.s.y) * dy) / len2));
      const d = Math.hypot(p.x - l.s.x - dx * t, p.y - l.s.y - dy * t);
      if (d < bd) { bd = d; best = l; }
    }
    return best;
  };

  // after a drag the node is let go again, and the web settles around it
  function savePin(n) { alpha = Math.max(alpha, 0.6); }
  function center(n) { view.x = W_ / 2 - n.x * view.k; view.y = H_ / 2 - n.y * view.k; }

  function startLink(from) {
    if (!from || from.virt || from.e?.rec) return;
    linkMode = { from, x: from.x, y: from.y };
    hint.textContent = `Click another node to connect it to ${from.name} · Esc to cancel`;
    hint.classList.remove('hidden');
  }
  function endLink() { linkMode = null; hint.classList.add('hidden'); }

  function spawnChild(src) {
    newConnectedDialog(src.e, ent => {
      const a = Math.random() * Math.PI * 2;
      live.set(ent.id, { x: src.x + Math.cos(a) * 140, y: src.y + Math.sin(a) * 140, vx: 0, vy: 0 });
      selected = ent.id;
      rebuild();
    });
  }

  function masterMenu(n, x, y) {
    if (n.virt === 'root') {
      contextMenu(x, y, [
        { header: n.name },
        { icon: '⊖', label: 'Fold every type', action: () => { for (const t of Object.keys(TYPES)) collapsed.add(TN(t)); rebuild(); } },
        { icon: '⊕', label: 'Unfold everything', action: () => { collapsed.clear(); rebuild(); } },
        { icon: '✎', label: 'Rename this world…', action: async () => { const { promptDialog } = await import('../util.js'); const v = await promptDialog('Name your world', W().name); if (v) { W().name = v; save(); rebuild(); const wn = document.getElementById('world-name'); if (wn) wn.textContent = v; } } },
        { icon: '🏷️', label: 'Edit the categories (master nodes)…', action: async () => { const { categoriesDialog } = await import('./entries.js'); categoriesDialog(() => render(main)); } },
        { icon: '◎', label: 'Hide master nodes', action: () => { opt.masters = false; drawOpts(); rebuild(); alpha = 1; } },
      ]);
      return;
    }
    typeMenu(n.type, x, y, { x: n.x + 60, y: n.y + 60 });
  }
  // one menu for an entry type, wherever you right-click it: its master node, its chip in the filters, or the ✏️ button
  const editCategories = async () => { const { categoriesDialog } = await import('./entries.js'); categoriesDialog(() => render(main)); };
  const syncChips = () => main.querySelectorAll('[data-type]').forEach(b => b.classList.toggle('on', !hidden.has(b.dataset.type)));
  function typeMenu(type, x, y, at) {
    const t = CAT(type); if (!t) return;
    const rec = isRec(type), node = byId[TN(type)], off = hidden.has(type);
    const centre = () => { const r = stage.getBoundingClientRect(); return toWorld(r.left + r.width / 2, r.top + r.height / 2); };
    contextMenu(x, y, [
      { header: t.plural, headIcon: t.ih },
      ...(node ? [{ icon: collapsed.has(node.id) ? '⊕' : '⊖', label: collapsed.has(node.id) ? 'Unfold' : 'Fold away its entries', action: () => toggleFold(node.id) }] : []),
      ...(node?.vk ? [{ icon: '↔', label: `Spread of its ${node.vk} entries…`, action: () => nodeSpreadPop(node, x, y) }] : []),
      { icon: '📚', label: `Open ${t.plural} in the Encyclopaedia`, action: () => go(`#/entries/${type}`) },
      rec ? { icon: '↗', label: `Go to ${t.plural}`, action: () => go(t.href) }
        : { icon: '＋', label: `New ${t.label.toLowerCase()}…`, action: () => { if (off) { hidden.delete(type); syncChips(); } newHere(at || centre(), type); } },
      off ? { icon: '👁️', label: `Show ${t.plural}`, action: () => { hidden.delete(type); syncChips(); savePrefs(); rebuild(); alpha = Math.max(alpha, 0.6); } }
        : { icon: '🙈', label: `Hide ${t.plural}`, action: () => { hidden.add(type); syncChips(); savePrefs(); rebuild(); } },
      { icon: '🎯', label: `Show only ${t.plural}`, action: () => { hidden.clear(); for (const k of [...Object.keys(TYPES), ...Object.keys(RK())]) if (k !== type) hidden.add(k); syncChips(); savePrefs(); rebuild(); alpha = 1; } },
      ...(hidden.size ? [{ icon: '👁️', label: 'Show every type', action: () => { hidden.clear(); syncChips(); savePrefs(); rebuild(); alpha = 1; } }] : []),
      '-',
      ...categoryEditItems(type, x, y, document.elementFromPoint(x, y) || stage, () => render(main), promptDialog),
    ]);
  }
  function nodeMenu(n, x, y) {
    if (n.virt) return masterMenu(n, x, y);
    if (n.e?.rec) {
      const t = CAT(n.type);
      return contextMenu(x, y, [
        { header: n.name, headIcon: t?.ih },
        { icon: '📖', label: `Open this ${(t?.label || 'record').toLowerCase()}`, action: () => go(n.e.href) },
        ...(n.vk ? [{ icon: '↔', label: 'Spread of its sub-nodes…', action: () => nodeSpreadPop(n, x, y) }] : []),
        { icon: '🙈', label: `Hide ${t?.plural || 'these'}`, action: () => { hidden.add(n.type); syncChips(); savePrefs(); rebuild(); } },
      ]);
    }
    const e = n.e, mh = mapHref(e);
    contextMenu(x, y, [
      { header: e.name },
      { icon: '📖', label: 'Open entry', action: () => go(`#/entry/${e.id}`) },
      ...(e.type === 'location' && loosePlaces().some(x => x.id === e.id) ? [{ icon: '🪐', label: 'Put it on a world…', action: () => chooseWorldMenu(e, x, y, rebuild) }] : []),
      ...(mh ? [{ icon: '🗺️', label: 'Open its map', action: () => go(mh) }] : []),
      { icon: '🗂️', label: 'Open in side panel', action: () => { const a = document.createElement('a'); a.href = `#/entry/${e.id}`; document.body.appendChild(a); a.dispatchEvent(new MouseEvent('click', { bubbles: true, ctrlKey: true })); a.remove(); } },
      { icon: '✎', label: 'Edit', action: () => go(`#/entry/${e.id}/edit`) },
      ...(n.vk ? [{ icon: '↔', label: `Spread of its ${n.vk} sub-nodes…`, action: () => nodeSpreadPop(n, x, y) }] : []),
      '-',
      { icon: '🔗', label: 'Connect to…', hint: 'click a node', action: () => startLink(n) },
      { icon: '🔎', label: 'Connect to (search)…', action: () => pickEntryDialog(`Connect ${e.name} to…`, e.id, t => connectDialog(e.id, t.id, rebuild)) },
      { icon: '⤷', label: 'Put inside…', action: () => pickEntryDialog(`${e.name} is inside…`, e.id, t => { e.parentId = t.id; save(); rebuild(); toast(`${e.name} is now inside ${t.name}`); }) },
      { icon: '＋', label: 'New connected entry…', action: () => spawnChild(n) },
      { icon: '📝', label: 'Add a note…', action: () => addNoteDialog(e, drawCard) },
      '-',
      ...(kidsOf[e.id]?.length ? [{ icon: collapsed.has(e.id) ? '⊕' : '⊖', label: collapsed.has(e.id) ? 'Unfold sub-nodes' : `Fold its ${n.desc} sub-nodes`, action: () => toggleFold(e.id) }] : []),
      { icon: '🎯', label: selected === n.id ? 'Clear focus' : 'Focus on this', action: () => { selected = selected === n.id ? null : n.id; drawCard(); } },
      '-',
      { icon: '🗑', label: 'Delete entry', danger: true, action: async () => { if (await confirmDialog(`Delete “${e.name}”?`)) { deleteEntry(e.id); live.delete(e.id); delete pinned[e.id]; if (selected === e.id) selected = null; rebuild(); } } },
    ]);
  }
  function linkMenu(l, x, y) {
    if (!l.rel) {
      contextMenu(x, y, [
        { header: `${l.s.name} mentions ${l.t.name}` },
        { icon: '📖', label: `Open ${l.s.name}`, action: () => go(`#/entry/${l.s.id}`) },
        { icon: '🔗', label: 'Turn into a named connection…', action: () => connectDialog(l.s.id, l.t.id, rebuild) },
      ]);
      return;
    }
    contextMenu(x, y, [
      { header: `${l.s.name} → ${l.t.name}` },
      { icon: '✎', label: 'Edit connection…', action: () => connectDialog(l.rel.from, l.rel.to, rebuild, l.rel) },
      { icon: '⇄', label: 'Reverse direction', action: () => { [l.rel.from, l.rel.to] = [l.rel.to, l.rel.from]; save(); rebuild(); } },
      '-',
      { icon: '🗑', label: 'Delete connection', danger: true, action: () => { W().relations = W().relations.filter(r => r !== l.rel); save(); rebuild(); } },
    ]);
  }
  function canvasMenu(p, x, y) {
    contextMenu(x, y, [
      { icon: '＋', label: 'New entry here…', action: () => newHere(p) },
      { icon: '⤢', label: 'Fit everything in view', action: fit },
      { icon: '↺', label: 'Re-layout', action: relayout },
    ]);
  }
  function newHere(p, type = 'character') {
    openModal(`<h2>New entry</h2><label>Name</label><input id="hn" autofocus>
      <div class="filters" style="margin-top:10px" id="ht">${Object.entries(TYPES).map(([k, t]) => `<button class="chip ${k === type ? 'on' : ''}" style="--tc:${t.color}" data-t="${k}">${t.ih} ${t.label}</button>`).join('')}</div>
      <div class="modal-actions"><button data-a="no">Cancel</button><button class="primary" data-a="yes">Create</button></div>`, m => {
      m.querySelector('#ht').addEventListener('click', e => { const b = e.target.closest('[data-t]'); if (b) { type = b.dataset.t; m.querySelectorAll('[data-t]').forEach(x => x.classList.toggle('on', x === b)); } });
      const done = () => {
        const name = m.querySelector('#hn').value.trim(); if (!name) return;
        const e = newEntry(type, name);
        live.set(e.id, { x: p.x, y: p.y, vx: 0, vy: 0 });
        save(); closeModal(); selected = e.id; rebuild();
      };
      m.addEventListener('click', e => { if (e.target.dataset.a === 'no') closeModal(); if (e.target.dataset.a === 'yes') done(); });
      m.querySelector('#hn').addEventListener('keydown', e => { if (e.key === 'Enter') done(); });
    });
  }
  function fit() {
    if (opt.mode === 'family') return fitFamily();
    if (!nodes.length) return;
    const xs = nodes.map(n => n.x), ys = nodes.map(n => n.y);
    const x0 = Math.min(...xs) - 60, x1 = Math.max(...xs) + 60, y0 = Math.min(...ys) - 60, y1 = Math.max(...ys) + 60;
    view.k = Math.max(0.15, Math.min(2.5, Math.min(W_ / (x1 - x0), H_ / (y1 - y0))));
    view.x = W_ / 2 - (x0 + x1) / 2 * view.k; view.y = H_ / 2 - (y0 + y1) / 2 * view.k;
  }
  function relayout() { for (const n of nodes) { if (n.virt === 'root') continue; n.fixed = false; delete pinned[n.id]; n.x += (Math.random() - 0.5) * 40; n.y += (Math.random() - 0.5) * 40; } save(); alpha = 1; }

  // ----- pointer handling -----
  let dragNode = null, pan = null, moved = false, shiftLink = false;
  cv.addEventListener('contextmenu', ev => {
    ev.preventDefault();
    if (opt.mode === 'family') { const id = famHit(toWorld(ev.clientX, ev.clientY)); if (id) nodeMenuFam(id, ev.clientX, ev.clientY); return; }
    if (linkMode) { endLink(); return; }
    const p = toWorld(ev.clientX, ev.clientY);
    const n = hitNode(p);
    if (n?.loose) return contextMenu(ev.clientX, ev.clientY, [{ header: 'Not in the Cosmos yet' }, { icon: '📍', label: 'File these places onto worlds…', action: () => fileLooseDialog(rebuild) }]);
    if (n) return nodeMenu(n, ev.clientX, ev.clientY);
    const l = hitLink(p);
    if (l) return linkMenu(l, ev.clientX, ev.clientY);
    const a = hitArm(p);
    if (a) return contextMenu(ev.clientX, ev.clientY, [{ header: `${a.t.name} → ${a.s.name}` }, { icon: '↔', label: 'Arm length…', action: () => armPop(a, ev.clientX, ev.clientY) }]);
    canvasMenu(p, ev.clientX, ev.clientY);
  });
  function nodeMenuFam(id, x, y) {
    const e = getEntry(id);
    contextMenu(x, y, [
      { header: e.name },
      { icon: '📖', label: 'Open entry', action: () => go(`#/entry/${id}`) },
      { icon: '🌳', label: `Show only ${e.name}’s family`, action: () => { opt.famFocus = id; drawOpts(); rebuild(); fitFamily(); } },
      { icon: '🔎', label: 'Add a family member…', action: () => pickEntryDialog(`${e.name} is related to…`, id, t => connectDialog(id, t.id, rebuild)) },
      { icon: '🕸️', label: 'Show in the web', action: () => { opt.mode = 'web'; go(`#/graph?focus=${id}`); } },
    ]);
  }
  cv.addEventListener('pointerdown', ev => {
    if (ev.button === 1) { ev.preventDefault(); cv.setPointerCapture(ev.pointerId); moved = false; pan = { sx: ev.clientX, sy: ev.clientY, vx: view.x, vy: view.y, mid: true }; cv.style.cursor = 'grabbing'; return; }
    if (ev.button !== 0) return;
    closeContextMenu();
    cv.setPointerCapture(ev.pointerId);
    const p = toWorld(ev.clientX, ev.clientY); moved = false;
    if (opt.mode === 'family') { pan = { sx: ev.clientX, sy: ev.clientY, vx: view.x, vy: view.y, hit: famHit(p) }; return; }
    const n = hitNode(p);
    if (linkMode) return;
    if (armMode && !n) { const a = hitArm(p); if (a) { armPop(a, ev.clientX, ev.clientY); return; } }
    if (n && ev.shiftKey && !n.virt) { shiftLink = true; startLink(n); return; }
    dragNode = n;
    if (!n) pan = { sx: ev.clientX, sy: ev.clientY, vx: view.x, vy: view.y };
  });
  cv.addEventListener('pointermove', ev => {
    const p = toWorld(ev.clientX, ev.clientY);
    if (linkMode) { linkMode.x = p.x; linkMode.y = p.y; hover = hitNode(p); cv.style.cursor = hover ? 'copy' : 'crosshair'; return; }
    if (dragNode) {
      moved = true;
      if (opt.frozen) { // the whole branch moves with the node you drag, so its layout stays as it was
        const dx = p.x - dragNode.x, dy = p.y - dragNode.y, seen = new Set();
        const walk = id => { for (const c of kidsOf[id] || []) { if (seen.has(c)) continue; seen.add(c); const k = byId[c]; if (k && !k.fixed) { k.x += dx; k.y += dy; } walk(c); } };
        if (!dragNode.virt || dragNode.virt === 'type') walk(dragNode.id);
      }
      dragNode.x = p.x; dragNode.y = p.y; drawStamp++; if (!opt.frozen) alpha = Math.max(alpha, 0.2);
    }
    else if (pan) { if (Math.abs(ev.clientX - pan.sx) + Math.abs(ev.clientY - pan.sy) > 3) moved = true; view.x = pan.vx + ev.clientX - pan.sx; view.y = pan.vy + ev.clientY - pan.sy; }
    else if (opt.mode === 'family') { const id = famHit(p); hover = id ? { id } : null; cv.style.cursor = id ? 'pointer' : 'grab'; }
    else {
      const h = hitNode(p);
      hover = h;
      const ha = armMode && !h ? hitArm(p) : null; if (ha !== hoverArm) { hoverArm = ha; drawStamp++; }
      hoverLink = h || ha ? null : hitLink(p);
      cv.style.cursor = h ? 'pointer' : ha ? 'pointer' : hoverLink ? 'context-menu' : 'grab';
    }
  });
  cv.addEventListener('auxclick', ev => { if (ev.button === 1) ev.preventDefault(); });
  cv.addEventListener('mousedown', ev => { if (ev.button === 1) ev.preventDefault(); });
  cv.addEventListener('pointerup', ev => {
    const p = toWorld(ev.clientX, ev.clientY);
    if (pan?.mid) { pan = null; cv.style.cursor = 'grab'; return; }
    if (opt.mode === 'family') {
      if (pan && !moved) { selected = pan.hit && selected !== pan.hit ? pan.hit : null; drawCard(); }
      pan = null; return;
    }
    if (linkMode) {
      const t = hitNode(p);
      const from = linkMode.from;
      if (t && t !== from && !t.virt && !t.e?.rec) { endLink(); connectDialog(from.id, t.id, rebuild); }
      else if (shiftLink || (!t && !moved)) { if (shiftLink) endLink(); }
      shiftLink = false;
      return;
    }
    if (dragNode) {
      const n = dragNode; dragNode = null;
      if (moved) savePin(n);
      else if (n.virt) { /* master nodes: double-click folds */ }
      else if (ev.ctrlKey || ev.metaKey) { const a = document.createElement('a'); a.href = n.e?.rec ? n.e.href : `#/entry/${n.id}`; document.body.appendChild(a); a.dispatchEvent(new MouseEvent('click', { bubbles: true, ctrlKey: true })); a.remove(); }
      else { selected = selected === n.id ? null : n.id; drawCard(); }
      return;
    }
    if (pan && !moved) { selected = null; drawCard(); }
    pan = null;
  });
  cv.addEventListener('dblclick', ev => {
    const p = toWorld(ev.clientX, ev.clientY);
    if (opt.mode === 'family') { const id = famHit(p); if (id) go(`#/entry/${id}`); return; }
    const n = hitNode(p); if (!n) return;
    if (n.desc || (kidsOf[n.id] || []).length) { toggleFold(n.id); return; }
    if (n.loose) { fileLooseDialog(rebuild); return; }
    if (n.virt) { if (n.virt === 'root') go('#/'); return; }
    if (n.e?.rec) { go(n.e.href); return; }
    const mh = mapHref(n.e);
    go(mh || `#/entry/${n.id}`);
  });
  cv.addEventListener('wheel', ev => {
    ev.preventDefault(); follow = null;
    const r = cv.getBoundingClientRect();
    const mx = ev.clientX - r.left, my = ev.clientY - r.top;
    const nk = Math.min(4, Math.max(0.1, view.k * Math.exp(-ev.deltaY * 0.0015)));
    view.x = mx - (mx - view.x) * (nk / view.k); view.y = my - (my - view.y) * (nk / view.k); view.k = nk;
  }, { passive: false });
  const onKey = e => { if (e.key === 'Escape' && linkMode) endLink(); };
  document.addEventListener('keydown', onKey);
  // keyboard shortcuts for the web (keys set on the Shortcuts page)
  const onShortcut = async ev => {
    const sel = selected && getEntry(selected);
    switch (ev.detail) {
      case 'web-freeze': main.querySelector('#freeze')?.click(); break;
      case 'web-arrange': main.querySelector('#arrange')?.click(); break;
      case 'web-relayout': main.querySelector('#relayout')?.click(); break;
      case 'web-fit': fit(); break;
      case 'web-find': main.querySelector('#find')?.focus(); break;
      case 'web-filters': setPanel(opt.panel === 'closed' ? 'full' : 'closed'); break;
      case 'web-open': if (sel) go(`#/entry/${sel.id}`); break;
      case 'web-rename': if (sel) { const v = await promptDialog('Rename', sel.name); if (v && v.trim()) { sel.name = v.trim(); save(); rebuild(); } } else toast('Click a node first'); break;
      case 'web-delete': if (sel && await confirmDialog(`Delete “${sel.name}”?`)) { deleteEntry(sel.id); live.delete(sel.id); delete pinned[sel.id]; selected = null; rebuild(); } break;
    }
  };
  window.addEventListener('lf-shortcut', onShortcut);

  // a small floating slider box, under a button or at the cursor
  function sliderPop(x, y, title, value, min, max, onInput, extra = '', onExtra, label = 'Spread', ends = ['Close', 'Far']) {
    document.querySelector('.spread-pop')?.remove();
    const pop = document.createElement('div'); pop.className = 'spread-pop';
    pop.innerHTML = `<div class="row" style="align-items:center"><b style="flex:1">${esc(title)}</b><button class="icon small" data-x>✕</button></div>
      ${sliderHTML({ id: 'sp-sl', label, min, max, step: 0.05, value, fmt: pct, ends })}${extra}`;
    document.body.append(pop);
    Object.assign(pop.style, { left: Math.min(innerWidth - pop.offsetWidth - 10, x) + 'px', top: Math.min(innerHeight - pop.offsetHeight - 10, y) + 'px' });
    const inp = bindSlider(pop, 'sp-sl', { fmt: pct, onInput: v => onInput(v) });
    inp.onchange = () => savePrefs();
    pop.addEventListener('click', e => { if (e.target.closest('[data-x]')) close(); else if (e.target.dataset.act) onExtra?.(e.target.dataset.act, inp, pop); });
    const outside = e => { if (!pop.contains(e.target) && !e.target.closest('#arrange') && !(armMode && e.target === cv)) close(); };
    function close() { pop.remove(); document.removeEventListener('pointerdown', outside, true); }
    setTimeout(() => document.addEventListener('pointerdown', outside, true));
    return pop;
  }
  main.querySelector('#armedit').onclick = e => {
    armMode = !armMode; e.currentTarget.classList.toggle('on', armMode); hoverArm = null; drawStamp++;
    if (armMode) toast('Edit arms: click the line between two nodes to set its length. Right-click any arm works too.');
    else document.querySelector('.spread-pop')?.remove();
  };
  // Arrange: centre the world node, then spread everything closer or further with one slider
  main.querySelector('#arrange').onclick = e => {
    if (opt.mode !== 'web') return;
    if (opt.frozen) setFrozen(false);
    const root = byId[ROOT]; if (root) { root.x = 0; root.y = 0; }
    view.x = W_ / 2 - (root ? 0 : 0) * view.k; view.y = H_ / 2; alpha = Math.max(alpha, 0.8);
    if (document.querySelector('.spread-pop')) return document.querySelector('.spread-pop').remove();
    const r = e.currentTarget.getBoundingClientRect();
    sliderPop(r.left, r.bottom + 6, 'Spread', opt.spread || 1, 0.4, 2.5, v => { opt.spread = v; alpha = Math.max(alpha, 0.7); },
      `<div class="row" style="gap:6px;margin-top:8px"><button class="small" data-act="centre">⌖ Centre again</button><button class="small" data-act="fit">⤢ Fit all</button>${Object.keys(opt.nodeSpread || {}).length ? '<button class="small" data-act="reset">Reset node spreads</button>' : ''}</div>`,
      (act, inp, pop) => {
        if (act === 'centre') { const rt = byId[ROOT]; if (rt) { rt.x = 0; rt.y = 0; } view.x = W_ / 2; view.y = H_ / 2; alpha = Math.max(alpha, 0.5); }
        if (act === 'fit') fit();
        if (act === 'reset') { opt.nodeSpread = {}; savePrefs(); alpha = 1; pop.querySelector('[data-act=reset]')?.remove(); }
      });
  };
  // right-click a node: how far its own sub-nodes spread
  function nodeSpreadPop(n, x, y) {
    if (opt.frozen) setFrozen(false);
    opt.nodeSpread = opt.nodeSpread || {};
    sliderPop(x, y, `Spread of ${n.virt ? n.name : n.e.name}’s sub-nodes`, opt.nodeSpread[n.id] || 1, 0.3, 3, v => { if (Math.abs(v - 1) < 0.03) delete opt.nodeSpread[n.id]; else opt.nodeSpread[n.id] = v; alpha = Math.max(alpha, 0.6); },
      '<div class="row" style="margin-top:8px"><button class="small" data-act="reset">Back to normal</button></div>',
      (act, inp, pop) => { if (act === 'reset') { delete opt.nodeSpread[n.id]; inp.value = 1; pop.querySelector('#sp-sl-v').textContent = '100%'; savePrefs(); alpha = Math.max(alpha, 0.6); } });
  }
  const freezeBtn = main.querySelector('#freeze');
  const setFrozen = f => { opt.frozen = f; savePrefs(); freezeBtn.textContent = f ? '▶ Unfreeze' : '⏸ Freeze'; freezeBtn.classList.toggle('on', f); freezeBtn.title = f ? 'Let the web settle itself again' : 'Hold everything where it is: unfolding only places the new nodes, dragging moves a node and its branch'; if (!f) alpha = Math.max(alpha, 0.4); else fresh.clear(); };
  freezeBtn.classList.toggle('on', !!opt.frozen);
  freezeBtn.onclick = () => setFrozen(!opt.frozen);
  main.querySelector('#relayout').onclick = () => { if (opt.mode === 'family') return fitFamily(); if (opt.frozen) setFrozen(false); relayout(); };
  main.querySelector('#newnode').onclick = () => newHere({ x: (W_ / 2 - view.x) / view.k, y: (H_ / 2 - view.y) / view.k });
  searchDropdown(main.querySelector('#find'), q => {
    if (opt.mode === 'family') return (fam?.ids || []).map(getEntry).filter(e => e && matchWords(e.name, q)).map(e => ({ label: e.name, icon: TYPES[e.type]?.ih, sub: 'in the family tree', pick: () => { selected = e.id; const p = fam.pos[e.id]; if (p) { view.x = W_ / 2 - p.x * view.k; view.y = H_ / 2 - p.y * view.k; } drawCard(); } }));
    const shown = nodes.filter(n => !n.virt && matchWords(n.name, q)), ids = new Set(shown.map(n => n.id));
    const rank = n => n.name.toLowerCase().startsWith(q) ? 0 : 1;
    const out = shown.sort((a, b) => rank(a) - rank(b) || a.name.localeCompare(b.name)).map(n => { const e = getEntry(n.id), t = TYPES[e?.type] || RK()[n.type];
      return { label: n.name, icon: t?.ih, sub: t?.label || '', pick: () => { selected = n.id; center(n); drawCard(); } }; });
    // entries the filters hide: picking one shows its type again
    for (const e of W().entries) if (!ids.has(e.id) && matchWords(e.name, q)) out.push({ label: e.name, icon: TYPES[e.type]?.ih, sub: `${TYPES[e.type]?.label || ''} · hidden by the filters, pick to show`, pick: () => { hidden.delete(e.type); syncRecs(); rebuild(); setTimeout(() => { const n = nodes.find(x => x.id === e.id); if (n) { selected = n.id; center(n); drawCard(); } }, 60); } });
    return out;
  });
  main.querySelector('#find').addEventListener('input', e => {
    const q = e.target.value.toLowerCase(); if (!q) return;
    if (opt.mode === 'family') {
      const id = fam?.ids.find(i => getEntry(i).name.toLowerCase().includes(q));
      if (id) { selected = id; view.x = W_ / 2 - fam.pos[id].x * view.k; view.y = H_ / 2 - fam.pos[id].y * view.k; drawCard(); }
      return;
    }
    const n = nodes.find(x => x.name.toLowerCase().startsWith(q)) || nodes.find(x => x.name.toLowerCase().includes(q));
    if (n) { selected = n.virt ? null : n.id; center(n); drawCard(); }
  });

  const ro = new ResizeObserver(resize);
  ro.observe(cv);
  resize();
  drawOpts();
  rebuild();
  if (!W().entries.length) {
    card.classList.remove('hidden');
    card.innerHTML = `<h3>Your web is empty</h3><p class="muted small">Right-click anywhere to add your first entry, then right-click it to grow connections.</p>`;
  }
  const lv = lastView && lastView.world === W().id && opt.mode === 'web' ? lastView : null;
  if (selected && byId[selected]) setTimeout(() => center(byId[selected]), 50);
  else if (opt.mode === 'family') setTimeout(fitFamily, 30);
  else if (lv) {
    // back from an entry or map: same zoom, centred on the node you went into (or exactly where you were)
    view.k = lv.k; view.x = lv.x; view.y = lv.y; view.inited = true;
    const b = lv.back && byId[lv.back];
    if (b) { selected = b.id; center(b); drawCard(); follow = { id: b.id, until: Date.now() + 2500 }; }
  }
  else { let tries = 0; const autoFit = () => { if (opt.mode !== 'web') return; if (alpha > 0.25 && tries++ < 40) return setTimeout(autoFit, 150); fit(); }; setTimeout(autoFit, 400); }
  tick();
  // for testing: where a node is on screen
  cv._screenOf = id => { const n = byId[id]; if (!n) return null; const r = cv.getBoundingClientRect(); return { x: r.left + view.x + n.x * view.k, y: r.top + view.y + n.y * view.k, hidden: n.hiddenKids }; };
  return () => {
    // where you went: an entry, or a map of a place, so the web can centre on it when you come back
    const h = location.hash, me = h.match(/^#\/entry\/([^/?]+)/), mm = h.match(/^#\/map\/([^/?]+)/);
    let back = me ? me[1] : mm ? (getMap(mm[1])?.placeId || W().entries.find(e => e.mapId === mm[1] && W().maps.some(m => m.pins.some(p => p.submapId === mm[1] && p.entryId === e.id)))?.id || '') : '';
    if (back && !byId[back]) back = '';
    if (opt.mode === 'web') lastView = { world: W().id, k: view.k, x: view.x, y: view.y, back };
    cancelAnimationFrame(raf); ro.disconnect(); document.removeEventListener('keydown', onKey); window.removeEventListener('lf-shortcut', onShortcut); closeContextMenu(); document.querySelector('.spread-pop')?.remove();
  };
}
