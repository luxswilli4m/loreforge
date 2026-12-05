import * as tableView from './views/table.js';
import { S as hostS, hosting, savedHost, startHosting, people as tablePeople } from './host.js';
import { initLicence, has as hasKey } from './licence.js';
import { renderNews, newsOnStart, unread as newsUnread } from './news.js';
import { initSaving, statusOf, statusClick, checkNewer } from './folder.js';
import { state, loadWorlds, openWorld, saveNow, save, uid, W, TYPES, applyCategories, recordKinds, getEntry, getSession, getJournal, getMap, getQuest, getDoc, hooks } from './store.js';
import { $, esc, query, go, openModal, closeModal, typeColor, plain, toast, contextMenu } from './util.js';
import * as home from './views/home.js';
import * as entries from './views/entries.js';
import * as maps from './views/maps.js';
import * as graph from './views/graph.js';
import * as campaign from './views/campaign.js';
import * as timeline from './views/timeline.js';
import * as journals from './views/journals.js';
import * as settings from './views/settings.js';
import * as generator from './views/generator.js';
import * as codex from './views/codex.js';
import * as SC from './shortcuts.js';
import * as shortcutsView from './views/shortcuts.js';
import * as appearance from './views/appearance.js';
import { applyTheme, applyBackground, getPrefs } from './theme.js';
import * as gm from './views/gm.js';
import * as quests from './views/quests.js';
import * as library from './views/library.js';
import * as forge from './views/forge.js';
import * as cloudView from './views/cloud.js';
import * as gallery from './views/gallery.js';
import * as cosmos from './views/cosmos.js';
import * as dimensionsView from './views/dimensions.js';
import * as climateView from './views/climate.js';
import * as tidesView from './views/tides.js';
import * as skyView from './views/sky.js';
import { wireCultures } from './views/cultures.js';
import * as assetForge from './views/assets.js';
import * as diceView from './views/dice.js';
import * as combat from './views/combat.js';
import { renderBuilderPage } from './views/creator.js';
import * as bestiary from './views/bestiary.js';
import * as battle from './views/battle.js';
import * as encounter from './views/encounter.js';
import * as artcards from './views/artcards.js';
import { initCloud, onConflict, connected as cloudConnected, status as syncStatus } from './cloud.js';
import { initTray, fabUndoStep } from './tools/tray.js';
import { initFloaters, addFloater, removeFloater, hasFloater } from './tools/floaters.js';
import { initAssets, migrateWorld } from './assets.js';
import { initUndo, undoStep, redoStep, canUndo, canRedo, track as trackUndo, resetHistory } from './undo.js';
import { newEntryDialog } from './views/entries.js';

const NAV = [
  { href: '#/', icon: '🏠', label: 'Overview', match: /^$/ },
  { href: '#/entries', icon: '📚', label: 'Encyclopaedia', match: /^(entries|entry|codex)/ },
  { href: '#/graph', icon: '🕸️', label: 'Web', match: /^graph/ },
  { href: '#/cosmos', icon: '🌌', label: 'Cosmos', match: /^(cosmos|climate|tides|sky|dimensions)/ },
  { href: '#/maps', icon: '🗺️', label: 'Maps', match: /^(maps|map)(\/|$)/ },
  { href: '#/generate', icon: '✨', label: 'Map generator', match: /^generate/ },
  { href: '#/art', icon: '🖼️', label: 'Scene art', match: /^art(\?|$)/ },
  { href: '#/assets', icon: '🛠️', label: 'Asset Forge', match: /^assets/ },
  null,
  { href: '#/campaign', icon: '🎲', label: 'Campaign', match: /^(campaign|session)/ },
  { href: '#/timeline', icon: '⏳', label: 'Timeline', match: /^timeline/ },
  { href: '#/quests', icon: '🧭', label: 'Quests', match: /^(quests|quest)(\/|$)/ },
  { href: '#/journals', icon: '✒️', label: 'Journals', match: /^(journals|journal)/ },
  { href: '#/gm', icon: '🛡️', label: 'GM Screen', match: /^gm/ },
  { href: '#/host', icon: '🎙', label: 'Host a session', match: /^host/ },
  { href: '#/builder', icon: '🧙', label: 'Character builder', match: /^builder/ },
  { href: '#/bestiary', icon: '🐲', label: 'Bestiary', match: /^bestiary/ },
  { href: '#/combat', icon: '⚔️', label: 'Combat tracker', match: /^combat/ },
  { href: '#/battle', icon: '🗺️', label: 'Battle map', match: /^battle/ },
  { href: '#/encounter', icon: '🖌️', label: 'Encounter map editor', match: /^encounter/ },
  { href: '#/dice', icon: '🎯', label: 'Dice', match: /^dice/ },
  { href: '#/forge', icon: '🔮', label: 'Story Forge', match: /^forge/ },
  { href: '#/library', icon: '🏛️', label: 'Library', match: /^(library|doc)/ },
  null,
  { href: '#/settings', icon: '⚙️', label: 'World settings', match: /^settings/ },
  { href: '#/appearance', icon: '🎨', label: 'Appearance', match: /^appearance/ },
  { href: '#/shortcuts', icon: '⌨️', label: 'Shortcuts', match: /^shortcuts/ },
  { href: '#/news', icon: '📣', label: 'Announcements', match: /^news/ },
  { href: '#/cloud', icon: '☁️', label: 'Cloud & devices', match: /^cloud/ },
  { href: '#/worlds', icon: '🌍', label: 'Switch world', match: /^worlds/ },
];

let cleanup = null;
let lastWorldId = null;

// ---------- your own tab order: drag tabs in the sidebar; remembered in this browser ----------
const NAV_ORDER = 'loreforge:nav-order';
const navSaved = () => { try { const v = JSON.parse(localStorage.getItem(NAV_ORDER) || 'null'); return Array.isArray(v) ? v : null; } catch { return null; } };
const navFlat = list => list.map(n => n ? n.href : '|');
// the sidebar as you arranged it ('|' marks a gap between groups); tabs added in later versions land where they are by default
function navOrdered() {
  const saved = navSaved(); if (!saved) return NAV;
  const by = Object.fromEntries(NAV.filter(Boolean).map(n => [n.href, n]));
  const out = saved.filter(h => h === '|' || by[h]).map(h => h === '|' ? null : by[h]);
  const have = new Set(saved);
  NAV.forEach((n, i) => {
    if (!n || have.has(n.href)) return;
    // put it after the tab that comes before it by default
    const prev = NAV.slice(0, i).reverse().find(x => x && have.has(x.href));
    const at = prev ? out.indexOf(prev) + 1 : 0; out.splice(at, 0, n); have.add(n.href);
  });
  return out;
}
function bindNavDrag(nav) {
  let dragged = null;
  const clear = () => nav.querySelectorAll('.drop-before,.drop-after').forEach(x => x.classList.remove('drop-before', 'drop-after'));
  nav.addEventListener('dragstart', e => { const a = e.target.closest?.('a[data-nav]'); if (!a) return; dragged = a.dataset.nav; a.classList.add('dragging'); e.dataTransfer.effectAllowed = 'move'; e.dataTransfer.setData('text/plain', a.title); });
  nav.addEventListener('dragover', e => {
    if (!dragged) return; const a = e.target.closest?.('a[data-nav]'); if (!a || a.dataset.nav === dragged) { clear(); return; }
    e.preventDefault(); const r = a.getBoundingClientRect(), after = e.clientY > r.top + r.height / 2;
    clear(); a.classList.add(after ? 'drop-after' : 'drop-before');
  });
  nav.addEventListener('dragleave', e => { if (!nav.contains(e.relatedTarget)) clear(); });
  nav.addEventListener('drop', e => {
    const a = e.target.closest?.('a[data-nav]'); if (!dragged || !a || a.dataset.nav === dragged) return;
    e.preventDefault();
    const after = a.classList.contains('drop-after'), list = navFlat(navOrdered()).filter(h => h !== dragged);
    list.splice(list.indexOf(a.dataset.nav) + (after ? 1 : 0), 0, dragged);
    try { localStorage.setItem(NAV_ORDER, JSON.stringify(list)); } catch { /* storage unavailable */ }
    clear(); dragged = null; renderNav(location.hash.replace(/^#\/?/, '').split('?')[0]);
  });
  nav.addEventListener('dragend', () => { clear(); nav.querySelectorAll('.dragging').forEach(x => x.classList.remove('dragging')); dragged = null; });
  nav.addEventListener('contextmenu', e => {
    const a = e.target.closest('a[data-nav]'); if (!a) return;
    e.preventDefault();
    const href = a.dataset.nav, n = NAV.find(x => x?.href === href), label = n?.label || a.title.split(' — ')[0], icon = a.querySelector('span')?.textContent || '🪟';
    contextMenu(e.clientX, e.clientY, [{ header: label }, { icon: '🫧', label: hasFloater(href) ? 'Remove its floating icon' : 'Floating icon', action: () => hasFloater(href) ? removeFloater(href) : addFloater({ href, label, icon }) },
      ...(navSaved() ? [{ icon: '↺', label: 'Put the tabs back in their usual order', action: () => { try { localStorage.removeItem(NAV_ORDER); } catch { /* storage unavailable */ } renderNav(location.hash.replace(/^#\/?/, '').split('?')[0]); } }] : [])]);
  });
}

// tabs only some people have: Cloud & devices needs an unlock key; Announcements shows how many are new
const navShown = n => !n || n.href !== '#/cloud' || hasKey('cloud');
const navBadge = n => { const k = n?.href === '#/news' ? newsUnread().length : 0; return k ? `<b class="nav-badge">${k}</b>` : ''; };
function renderNav(path) {
  const nav = $('#nav');
  if (!W()) {
    $('#world-name').textContent = '';
    const basic = [
      { href: '#/worlds', icon: '🌍', label: 'Your worlds', match: /^(worlds|)$/ },
      { href: '#/appearance', icon: '🎨', label: 'Appearance', match: /^appearance/ },
      { href: '#/shortcuts', icon: '⌨️', label: 'Shortcuts', match: /^shortcuts/ },
      { href: '#/news', icon: '📣', label: 'Announcements', match: /^news/ },
      { href: '#/cloud', icon: '☁️', label: 'Cloud & devices', match: /^cloud/ },
    ].filter(navShown);
    nav.innerHTML = basic.map(n => `<a href="${n.href}" class="${n.match.test(path) ? 'active' : ''}" title="${n.label}"><span>${n.icon}</span><span class="nl">${n.label}</span>${navBadge(n)}</a>`).join('');
    return;
  }
  $('#world-name').textContent = W().name;
  const favs = W().entries.filter(e => e.fav).sort((a, b) => a.name.localeCompare(b.name));
  // pages for record kinds use the icon you gave that kind (an emoji or your own picture)
  const RK = recordKinds(), navRec = { '#/journals': 'journal', '#/quests': 'quest', '#/maps': 'map', '#/campaign': 'session', '#/timeline': 'event', '#/library': 'doc' };
  const navIcon = n => { const k = navRec[n.href], r = k && W().recordKinds?.[k]; return r && (r.img || r.icon) ? RK[k].ih : n.icon; };
  nav.innerHTML = navOrdered().filter(navShown).map(n => n ? `<a href="${n.href}" draggable="true" data-nav="${n.href}" class="${n.match.test(path) ? 'active' : ''}" title="${n.label} — drag to move this tab"><span>${navIcon(n)}</span><span class="nl">${n.label}</span>${navBadge(n)}</a>` : '<div class="nav-sep"></div>').join('')
    + (favs.length ? `<div class="nav-sep"></div><div class="nav-pins-head"><span>⭐</span><span class="nl"> Pinned</span></div>${favs.map(e => `<a href="#/entry/${e.id}" class="nav-pin ${path === 'entry/' + e.id ? 'active' : ''}" title="${esc(e.name)}"><span class="type-dot" style="--tc:${typeColor(e.type)}"></span><span class="nl">${esc(e.name)}</span></a>`).join('')}` : '');
}

export function route() {
  const path = location.hash.replace(/^#\/?/, '').split('?')[0];
  const [view, a, b] = path.split('/').map(decodeURIComponent);
  if (typeof cleanup === 'function') { try { cleanup(); } catch (e) { console.error(e); } }
  cleanup = null;
  // every page gets a fresh #main, so listeners a page put on it can't pile up and fire twice on the next visit
  const oldMain = $('#main'), main = oldMain.cloneNode(false);
  oldMain.replaceWith(main);
  closeModal();
  // the Cosmos' “← Dimensions” button only lasts while you stay in the Cosmos
  if (view !== 'cosmos') { try { sessionStorage.removeItem('lf-cz-back'); } catch { /* storage unavailable */ } }

  // a world-specific background (one of its maps) follows the open world
  trackUndo();
  applyCategories();
  const wid = W()?.id || '';
  if (wid !== lastWorldId) {
    lastWorldId = wid;
    if (getPrefs().bg.kind === 'map') applyBackground(W());
    // move pictures out of older worlds (one-off, in the background)
    if (W()) setTimeout(() => checkNewer(W()).catch(console.error), 400);
    if (W()) migrateWorld(W()).then(changed => { if (changed) { save(); toast('Optimised this world’s pictures'); } }).catch(console.error);
  }
  if (!W() && view !== 'worlds' && view !== 'appearance' && view !== 'cloud' && view !== 'shortcuts' && view !== 'news' && view !== 'table' && view !== 'join') {
    renderNav('worlds');
    cleanup = home.renderPicker(main);
    return;
  }
  renderNav(path);
  main.scrollTop = 0;
  const r = pagesFor(main, a, b)[view];
  cleanup = r ? r() : home.render(main);
}

// every page, drawn into any element (the main page, or a floating window)
function pagesFor(main, a, b) {
  return {
    '': () => home.render(main),
    worlds: () => home.renderPicker(main),
    entries: () => entries.renderList(main, a),
    entry: () => b === 'edit' ? entries.renderEdit(main, a) : entries.renderView(main, a),
    maps: () => maps.renderList(main),
    map: () => maps.renderMap(main, a),
    gallery: () => gallery.render(main, a),
    cosmos: () => cosmos.render(main),
    dimensions: () => dimensionsView.render(main, a),
    climate: () => climateView.render(main, a),
    tides: () => tidesView.render(main, a),
    sky: () => skyView.render(main, a, b),
    assets: () => assetForge.render(main),
    dice: () => diceView.render(main),
    combat: () => combat.render(main),
    builder: () => renderBuilderPage(main),
    bestiary: () => bestiary.render(main),
    battle: () => battle.render(main),
    encounter: () => encounter.render(main),
    art: () => artcards.render(main),
    battleview: () => battle.renderPlayerBattle(main),
    playerview: () => combat.renderPlayerView(main),
    graph: () => graph.render(main),
    campaign: () => campaign.renderList(main),
    session: () => campaign.renderSession(main, a),
    timeline: () => timeline.render(main),
    journals: () => journals.renderList(main),
    journal: () => b === 'edit' ? journals.renderEdit(main, a) : journals.renderView(main, a),
    settings: () => settings.render(main),
    generate: () => generator.render(main),
    shortcuts: () => shortcutsView.render(main),
    codex: () => { const it = query().item; history.replaceState(history.state, '', '#/entries' + (it ? '?item=' + encodeURIComponent(it) : '')); return codex.render(main, ''); },
    appearance: () => appearance.render(main),
    gm: () => gm.render(main),
    quests: () => quests.renderList(main),
    quest: () => quests.renderQuest(main, a),
    library: () => library.renderList(main),
    doc: () => library.renderDoc(main, a),
    forge: () => forge.render(main),
    cloud: () => { if (hasKey('cloud')) return cloudView.render(main); location.replace('#/'); import('./licence.js').then(L => L.keyDialog()); },
    news: () => renderNews(main),
    host: () => tableView.renderHost(main),
    table: () => tableView.renderTable(main, a, b),
    join: () => tableView.renderJoin(main, a, b),
  };
}
export function renderPageInto(el, hash) {
  const [view, a, b] = hash.replace(/^#\/?/, '').split('?')[0].split('/').map(decodeURIComponent);
  if (!W() && !['appearance', 'shortcuts', 'news', 'cloud', 'worlds', ''].includes(view)) { el.innerHTML = '<p class="muted">Open a world first.</p>'; return null; }
  const r = pagesFor(el, a, b)[view]; return r ? r() : null;
}

// ---------- Side panel (Ctrl/Cmd+click any link) ----------
export function openPeek(hash) {
  const [view, id] = hash.replace(/^#\/?/, '').split('?')[0].split('/');
  let html = '';
  if (view === 'entry' && getEntry(id)) html = entries.readHTML(getEntry(id), true);
  else if (view === 'session' && getSession(id)) html = campaign.readHTML(getSession(id));
  else if (view === 'journal' && getJournal(id)) html = journals.readHTML(getJournal(id));
  else if (view === 'map' && getMap(id)) html = maps.peekHTML(getMap(id));
  else if (view === 'quest' && getQuest(id)) html = quests.readHTML(getQuest(id));
  else if (view === 'doc' && getDoc(id)) {
    const d = getDoc(id);
    html = `<h2>${esc(d.name)}</h2><div id="peek-doc"><p class="muted">Opening…</p></div>`;
    library.viewerHTML(d, 'calc(100vh - 220px)').then(h => { const el = document.getElementById('peek-doc'); if (el) el.innerHTML = h; });
  }
  else return false;
  $('#peek-body').innerHTML = html + `<p style="margin-top:20px"><a class="btn" href="${hash}">Open full page →</a></p>`;
  $('#peek-wrap').classList.remove('hidden');
  return true;
}
$('#peek-close').onclick = () => $('#peek-wrap').classList.add('hidden');

document.addEventListener('click', e => {
  const a = e.target.closest('a[href^="#/"]');
  if (a && (e.ctrlKey || e.metaKey)) {
    if (openPeek(a.getAttribute('href'))) e.preventDefault();
  }
});

// ---------- Search ----------
function openSearch() {
  if (!W()) return;
  const m = openModal(`<input id="q" placeholder="Search entries, sessions, journals…" autofocus><div class="search-results" id="sr"></div>
    <p class="muted small" style="margin:10px 0 0">Enter to open · Ctrl+Enter to open in side panel</p>`);
  const q = m.querySelector('#q'), sr = m.querySelector('#sr');
  let results = [], sel = 0;
  const run = () => {
    const s = q.value.trim().toLowerCase();
    const w = W();
    const all = [
      ...w.entries.map(e => ({ href: `#/entry/${e.id}`, name: e.name, sub: TYPES[e.type]?.label, color: typeColor(e.type), text: e.name + ' ' + e.summary + ' ' + plain(e.body) + ' ' + e.tags.join(' ') })),
      ...w.sessions.map(x => ({ href: `#/session/${x.id}`, name: x.title, sub: 'Session', color: 'var(--accent)', text: x.title + ' ' + plain(x.notes) })),
      ...w.journals.map(x => ({ href: `#/journal/${x.id}`, name: x.title, sub: 'Journal', color: 'var(--muted)', text: x.title + ' ' + plain(x.body) })),
      ...w.maps.filter(x => !x.layerOf).map(x => ({ href: `#/map/${x.id}`, name: x.name, sub: 'Map', color: 'var(--muted)', text: x.name })),
      ...w.quests.map(x => ({ href: `#/quest/${x.id}`, name: x.title, sub: 'Quest', color: 'var(--accent)', text: x.title + ' ' + plain(x.summary) + ' ' + plain(x.desc) })),
      ...w.library.map(x => ({ href: `#/doc/${x.id}`, name: x.name, sub: 'Library · ' + x.cat, color: 'var(--muted)', text: x.name + ' ' + x.cat })),
    ];
    results = s ? all.filter(r => r.text.toLowerCase().includes(s))
      .sort((a, b) => (b.name.toLowerCase().includes(s) - a.name.toLowerCase().includes(s))).slice(0, 12) : all.slice(0, 8);
    sel = 0;
    draw();
  };
  const draw = () => {
    sr.innerHTML = results.map((r, i) => `<div class="res ${i === sel ? 'sel' : ''}" data-i="${i}"><span class="type-dot" style="--tc:${r.color}"></span><b>${esc(r.name)}</b><span class="muted small">${esc(r.sub || '')}</span></div>`).join('') || '<p class="muted">No matches.</p>';
  };
  const go = (i, peek) => { const r = results[i]; if (!r) return; closeModal(); if (peek) openPeek(r.href); else location.hash = r.href; };
  q.addEventListener('input', run);
  q.addEventListener('keydown', e => {
    if (e.key === 'ArrowDown') { sel = Math.min(sel + 1, results.length - 1); draw(); e.preventDefault(); }
    if (e.key === 'ArrowUp') { sel = Math.max(sel - 1, 0); draw(); e.preventDefault(); }
    if (e.key === 'Enter') go(sel, e.ctrlKey || e.metaKey);
    if (e.key === 'Escape') closeModal();
  });
  sr.addEventListener('click', e => { const d = e.target.closest('.res'); if (d) go(+d.dataset.i, e.ctrlKey || e.metaKey); });
  run();
}
$('#btn-search').onclick = openSearch;
document.addEventListener('keydown', e => { if (e.key === 'Escape' && $('#modal-root').innerHTML) closeModal(); });


// ---------- back / forward through what you've opened ----------
// Following links builds a trail you can step back and forward through. Choosing something in the sidebar starts a new trail.
const trail = { list: [], i: -1, gen: 0, fromNav: false, popped: undefined };
// each browser history entry remembers where it sits in the trail, so back/forward (ours or the browser's)
// moves along the trail, while following any link — even one back to a page you just left — adds a new step
window.addEventListener('popstate', e => { trail.popped = e.state; });
function trackTrail() {
  const h = location.hash || '#/', st = trail.popped; trail.popped = undefined;
  if (trail.fromNav || trail.i < 0) { trail.list = [h]; trail.i = 0; trail.gen = Date.now() + Math.random(); }
  else if (st && st.tg === trail.gen && trail.list[st.ti] === h) trail.i = st.ti;
  else if (trail.list[trail.i] !== h) { trail.list = trail.list.slice(0, trail.i + 1); trail.list.push(h); if (trail.list.length > 100) { trail.list.shift(); } trail.i = trail.list.length - 1; }
  trail.fromNav = false;
  try { history.replaceState({ ...(history.state || {}), tg: trail.gen, ti: trail.i }, ''); } catch { /* sandboxed */ }
  $('#nav-back').disabled = trail.i <= 0; $('#nav-fwd').disabled = trail.i >= trail.list.length - 1;
}
function stepTrail(d) { const j = trail.i + d; if (j < 0 || j >= trail.list.length) return; history.go(d); }
$('#nav-back').onclick = () => stepTrail(-1);
$('#nav-fwd').onclick = () => stepTrail(1);
$('#sidebar').addEventListener('click', e => { if (e.target.closest('#nav a, .brand')) trail.fromNav = true; }, true);

document.addEventListener('mouseup', e => { if (e.button === 3 || e.button === 4) { e.preventDefault(); stepTrail(e.button === 3 ? -1 : 1); } });

// ---------- a sidebar that folds down to its icons ----------
const NAVK = 'loreforge:navCollapsed';
function setCollapsed(on) { document.body.classList.toggle('nav-collapsed', on); $('#nav-toggle').textContent = on ? '⇥' : '⇤'; $('#nav-toggle').title = on ? 'Expand the sidebar' : 'Collapse the sidebar to icons'; try { localStorage.setItem(NAVK, on ? '1' : ''); } catch { /* private mode */ } window.dispatchEvent(new Event('resize')); }
$('#nav-toggle').onclick = () => setCollapsed(!document.body.classList.contains('nav-collapsed'));
setCollapsed(!!localStorage.getItem(NAVK));
// drag the sidebar's edge: wider or narrower, folding to icons when it gets narrow and opening again when dragged out
const NAVW = 'loreforge:navW';
const setNavW = w => document.documentElement.style.setProperty('--sbw', w + 'px');
{ const w = +localStorage.getItem(NAVW); if (w) setNavW(w); }
(() => {
  const g = $('#sb-grip'); if (!g) return;
  g.addEventListener('dblclick', () => setCollapsed(!document.body.classList.contains('nav-collapsed')));
  g.addEventListener('pointerdown', e => {
    e.preventDefault(); g.setPointerCapture(e.pointerId); document.body.classList.add('sb-resizing');
    const left = $('#sidebar-wrap').getBoundingClientRect().left;
    const ICONS = 74, SNAP = 12, cur = () => parseInt(getComputedStyle(document.documentElement).getPropertyValue('--sbw')) || 236;
    const w0 = document.body.classList.contains('nav-collapsed') ? 0 : cur();
    // the sidebar follows the cursor the whole way; it only snaps to icons in the last few pixels
    const snap = () => { document.body.classList.add('sb-snap'); clearTimeout(snap.t); snap.t = setTimeout(() => document.body.classList.remove('sb-snap'), 220); };
    const mv = ev => {
      const want = ev.clientX - left, folded = document.body.classList.contains('nav-collapsed');
      if (folded) { if (want > ICONS + SNAP) { setNavW(Math.min(420, want)); snap(); setCollapsed(false); } return; }
      if (want <= ICONS + SNAP) { snap(); setCollapsed(true); return; }
      setNavW(Math.min(420, want));
    };
    const up = () => {
      g.removeEventListener('pointermove', mv); g.removeEventListener('pointerup', up); document.body.classList.remove('sb-resizing');
      // folded away: the ⇥ button opens it at the width it had before
      if (document.body.classList.contains('nav-collapsed') && w0) setNavW(w0);
      try { localStorage.setItem(NAVW, cur()); } catch { /* storage unavailable */ }
      window.dispatchEvent(new Event('resize'));
    };
    g.addEventListener('pointermove', mv); g.addEventListener('pointerup', up);
  });
})();

window.addEventListener('hashchange', () => { trackTrail(); route(); });
window.addEventListener('beforeunload', () => { saveNow(); });

(async function init() {
  applyTheme();
  initAssets();
  initUndo();
  await loadWorlds();
  await initSaving().catch(console.error);
  await initLicence().catch(console.error);
  const last = localStorage.getItem('loreforge:last');
  if (last && state.worlds.some(w => w.id === last)) openWorld(last);
  trackTrail(); route();
  setTimeout(() => applyBackground(W()), 60);
  onConflict(cloudView.conflictPrompt);
  startCloud();
  newsOnStart().catch(console.error);
  // the GM reloaded mid-session: pick hosting up again with the same link
  { const h = savedHost(); if (h?.active && W()?.id === h.worldId) startHosting({ resume: true }).catch(console.error); }
  import('./packs.js').then(P => P.loadOfficialPacks()).catch(console.error);
})();

// cloud sync only runs with a key that unlocks it (or on a device that was already connected before keys existed)
let cloudOn = false;
function startCloud() { if (cloudOn || !hasKey('cloud')) return; cloudOn = true; initCloud(); }
const navNow = () => renderNav(location.hash.replace(/^#\/?/, '').split('?')[0]);
window.addEventListener('lf-licence', () => { startCloud(); navNow(); syncEl.classList.toggle('hidden', !hasKey('cloud')); });
window.addEventListener('lf-news', navNow);

// ---------- Dice tray & keyboard shortcuts ----------
const tray = initTray();
initFloaters(renderPageInto);
function shortcutsHelp() {
  const groups = {}; for (const [id, g, label, , scope] of SC.ACTIONS) { const k = SC.keyOf(id); if (k) (groups[g] = groups[g] || []).push([k, label]); }
  openModal(`<h2>Keyboard shortcuts</h2><div class="sc-help">${Object.entries(groups).map(([g, rows]) => `<div><h4>${g}</h4><table class="fields-table">${rows.map(([k, v]) => `<tr><td>${SC.pretty(k)}</td><td>${v}</td></tr>`).join('')}</table></div>`).join('')}
      <div><h4>Mouse</h4><table class="fields-table">${[['Ctrl + click a link', 'Open it in the side panel'], ['@ while typing', 'Link an entry'], ['Right-click', 'Options for whatever is under the cursor'], ['Shift + drag (Web)', 'Connect two nodes']].map(([k, v]) => `<tr><td><kbd>${k}</kbd></td><td>${v}</td></tr>`).join('')}</table></div></div>
    <div class="modal-actions"><a class="btn" href="#/shortcuts" onclick="document.getElementById('modal-root').innerHTML=''">⌨️ Change shortcuts…</a><button class="primary" onclick="document.getElementById('modal-root').innerHTML=''">Got it</button></div>`, m => m.classList.add('modal-wide'));
}
// what each shortcut does (keys are set on the Shortcuts page)
const goNav = h => { trail.fromNav = true; go(h); };
SC.on('search', () => openSearch());
SC.on('help', () => shortcutsHelp());
SC.on('shortcuts', () => goNav('#/shortcuts'));
SC.on('undo', () => { if (W()) doUndo(false); });
SC.on('redo', () => { if (W()) doUndo(true); });
SC.on('milestone', () => { if (W()) settings.milestoneDialog(); });
SC.on('sidebar', () => setCollapsed(!document.body.classList.contains('nav-collapsed')));
SC.on('back', () => { const m = document.querySelector('#modal-root .modal'); if (m) { if (m._back) { closeModal(); m._back.fn(); } return; } stepTrail(-1); });
SC.on('forward', () => stepTrail(1));
SC.on('dice', () => tray.toggle());
SC.on('new-entry', () => { if (W()) newEntryDialog('character'); });
SC.on('new-quest', () => { if (W()) go(`#/quest/${quests.newQuest().id}`); });
SC.on('new-journal', () => { if (!W()) return; const j = { id: uid(), title: 'Untitled journal', category: 'Notes', body: '', created: Date.now(), updated: Date.now() }; W().journals.push(j); save(); go(`#/journal/${j.id}/edit`); });
SC.on('new-session', () => { if (W()) go(`#/session/${campaign.newSession(W().arcs?.at(-1)?.id || '').id}`); });
SC.on('new-map', () => { if (W()) goNav('#/generate'); });
for (const [k, h] of Object.entries(SC.GO)) SC.on('go-' + k, () => { if (W() || k === 'appearance') goNav(h); });
bindNavDrag($('#nav'));
wireCultures();
SC.initShortcuts({
  isTyping: () => /INPUT|TEXTAREA|SELECT/.test(document.activeElement?.tagName) || !!document.activeElement?.isContentEditable,
  modalOpen: () => !!$('#modal-root').innerHTML,
  page: () => location.hash.replace(/^#\/?/, '').split(/[/?]/)[0],
});

// ---------- sync indicator ----------
const syncEl = document.createElement('a');
syncEl.id = 'sync-ind'; syncEl.href = '#/cloud';
document.querySelector('.sidebar-foot').prepend(syncEl);
syncEl.classList.toggle('hidden', !hasKey('cloud'));
let reloadTimer;
hooks.external.push(() => {
  clearTimeout(reloadTimer);
  const tryIt = () => { const typing = /INPUT|TEXTAREA|SELECT/.test(document.activeElement?.tagName || '') || document.activeElement?.isContentEditable;
    if (typing || $('#modal-root').innerHTML) { reloadTimer = setTimeout(tryIt, 1500); return; } route(); };
  reloadTimer = setTimeout(tryIt, 300);
});
window.addEventListener('lf-sync', e => {
  const s = e.detail;
  const map = { idle: ['☁️', 'Synced'], syncing: ['↻', 'Syncing…'], pending: ['☁️', 'Saving soon…'], error: ['⚠️', 'Sync problem'], offline: ['📴', 'Offline'], conflict: ['⚠️', 'Needs attention'], off: ['☁️', 'Not syncing'] };
  const [ic, label] = map[s.state] || map.off;
  syncEl.className = 'sync-ind ' + s.state + (hasKey('cloud') ? '' : ' hidden');
  syncEl.innerHTML = `<span>${ic}</span>${cloudConnected() ? label : 'Set up sync'}`;
  syncEl.title = s.msg || '';
  // another device's changes arrived: refresh the view (unless the person is typing)
  if (s.reload) {
    clearTimeout(reloadTimer);
    resetHistory();
    reloadTimer = setTimeout(() => {
      const typing = /INPUT|TEXTAREA|SELECT/.test(document.activeElement?.tagName);
      if (!typing && !$('#modal-root').innerHTML && (s.reload === '*' || s.reload === W()?.id)) route();
    }, 300);
    s.reload = '';
  }
});

// ---------- hosting: the sidebar shows the session while it runs ----------
const hostEl = document.createElement('a');
hostEl.id = 'host-ind'; hostEl.href = '#/host'; hostEl.className = 'sync-ind host-ind hidden';
document.querySelector('.sidebar-foot').prepend(hostEl);
window.addEventListener('lf-host', () => { const on = hosting(); hostEl.classList.toggle('hidden', !on); if (on) { const n = tablePeople().filter(p => !p.gm).length; hostEl.innerHTML = `<span>🎙</span><span class="nl">Hosting · ${n} player${n === 1 ? '' : 's'}</span>`; hostEl.title = 'You’re hosting a session. Click to manage it.'; } });

// ---------- undo / redo ----------
const undoBar = document.createElement('div');
undoBar.className = 'undo-bar';
undoBar.innerHTML = `<button id="u-undo" title="Undo (Ctrl+Z)">↶<span class="nl"> Undo</span></button><button id="u-redo" title="Redo (Ctrl+Y)">↷<span class="nl"> Redo</span></button><button id="u-ms" title="Save a milestone backup">⭐<span class="nl"> Save</span></button>`;
document.querySelector('.sidebar-foot').prepend(undoBar);
const drawUndo = () => { $('#u-undo').disabled = !canUndo(); $('#u-redo').disabled = !canRedo(); undoBar.classList.toggle('hidden', !W()); };
window.addEventListener('lf-undo', drawUndo);
drawUndo();
function doUndo(redo = false) {
  if (fabUndoStep(redo)) { toast(redo ? 'Dice button moved back' : 'Dice button put back'); return; }
  const ok = redo ? redoStep() : undoStep();
  if (!ok) { toast(redo ? 'Nothing to redo' : 'Nothing to undo this session'); return; }
  toast(redo ? 'Redone' : 'Undone');
  setTimeout(route, 30);
}
$('#u-undo').onclick = () => doUndo(false);
$('#u-redo').onclick = () => doUndo(true);

$('#u-ms').onclick = () => settings.milestoneDialog();

// ---------- saving to your folder: the sidebar shows whether the open world's file is up to date ----------
const saveEl = document.createElement('button');
saveEl.id = 'save-ind'; saveEl.className = 'save-ind hidden';
document.querySelector('.sidebar-foot').prepend(saveEl);
const drawSave = () => { const st = statusOf(); saveEl.classList.toggle('hidden', !st); if (!st) return; saveEl.className = 'save-ind ' + st.cls; saveEl.innerHTML = `<span>${st.icon}</span><span class="nl">${st.label}</span>`; saveEl.title = st.tip; };
saveEl.onclick = () => statusClick();
window.addEventListener('lf-saving', drawSave);
window.addEventListener('hashchange', drawSave);
drawSave();

// ---------- full-height tools fill the window ----------
// Big workspaces (maps, the web, the generator, the cosmos…) stretch down to just above the bottom edge,
// whatever sits above them on the page, instead of guessing with fixed heights.
const FILL = '.map-shell, .web-body, .codex, .gen-shell, .gallery-shell, .cosmos-shell, .dm-wrap, .af-shell, .dice-page, .bm, .enc, .ptree-stage';
let fillRaf = 0;
function fitFill() {
  cancelAnimationFrame(fillRaf);
  fillRaf = requestAnimationFrame(() => {
    const main = $('#main'); if (!main) return;
    const els = [...main.querySelectorAll(FILL)].filter(el => !el.parentElement.closest(FILL));
    main.classList.toggle('filled', els.length > 0);
    for (const el of els) {
      const top = el.getBoundingClientRect().top + main.scrollTop - main.getBoundingClientRect().top;
      const min = parseFloat(getComputedStyle(el).minHeight) || 380;
      const h = Math.max(min, Math.floor(main.clientHeight - top - 16));
      if (el.style.height !== h + 'px') el.style.height = h + 'px';
    }
  });
}
new MutationObserver(fitFill).observe($('#main-paper'), { childList: true, subtree: true });
window.addEventListener('resize', fitFill);

// ---------- version and what's new ----------
import('./changelog.js').then(async ({ CHANGES, VERSION }) => {
  const { BUILD } = await import('./build.js');
  const when = t => { if (!t) return ''; const d = new Date(t); return isNaN(d) ? '' : d.toLocaleString(undefined, { day: 'numeric', month: 'short', hour: 'numeric', minute: '2-digit' }); };
  const fmtDay = s2 => new Date(s2 + 'T12:00').toLocaleDateString(undefined, { day: 'numeric', month: 'long', year: 'numeric' });
  const el = document.createElement('button');
  el.className = 'ver-chip'; el.id = 'ver-chip';
  $('#world-name').before(el);
  let seen = ''; try { seen = localStorage.getItem('lf-seen-version') || ''; } catch { /* storage unavailable */ }
  let newer = null;
  const paint = () => {
    const fresh = seen !== VERSION;
    el.classList.toggle('fresh', fresh); el.classList.toggle('newer', !!newer);
    el.innerHTML = newer ? '<span>⬆</span><span class="nl">Update ready — click to reload</span>'
      : `<span>v${VERSION}</span><span class="nl">${BUILD.time ? `· updated ${esc(when(BUILD.time))}` : ''}${fresh ? ' · <b>new</b>' : ''}</span>`;
    el.title = newer ? 'A newer version of Loreforge is on the site. Click to load it (your work is saved).' : `Loreforge ${VERSION}${BUILD.id !== 'dev' ? ` (build ${BUILD.id})` : ''}. Click for the patch notes.`;
  };
  const showNotes = (pick = 0) => {
    let auto = true; try { auto = localStorage.getItem('lf-patch-auto') !== 'off'; } catch { /* storage unavailable */ }
    const tag = (k, label) => `<span class="pn-tag pn-${k}">${label}</span>`;
    const body = c => `<div class="pn-hero"><div class="pn-icon">${c.icon || '✨'}</div><div><div class="pn-kicker">Patch notes · v${esc(c.v)}${c === CHANGES[0] ? ' · <b>latest</b>' : ''}</div><h2>${esc(c.title)}</h2><div class="pn-date">${esc(fmtDay(c.date))}</div></div></div>
      ${c.summary ? `<p class="pn-sum">${esc(c.summary)}</p>` : ''}
      ${c.sections ? `${c.sections.length > 1 ? `<nav class="pn-toc">${c.sections.map((x, i) => `<a href="#" data-pnsec="${i}">${x.icon || '•'} ${esc(x.title)}</a>`).join('')}</nav>` : ''}${c.sections.map((x, i) => `<div class="pn-feature" id="pn-f${i}"><h2 class="pn-ft">${x.icon || ''} ${esc(x.title)}</h2>${x.summary ? `<p class="pn-fsum">${esc(x.summary)}</p>` : ''}${lists(x)}</div>`).join('')}` : lists(c)}`;
    const lists = c => [['added', 'New'], ['improved', 'Improved'], ['fixed', 'Fixed']].map(([k, l]) => c[k]?.length ? `<section class="pn-sec"><h3>${tag(k, l)} <span class="muted small">${c[k].length} ${c[k].length === 1 ? 'change' : 'changes'}</span></h3><ul>${c[k].map(x => `<li>${esc(x)}</li>`).join('')}</ul></section>` : '').join('');
    const count = (c, k) => (c[k]?.length || 0) + (c.sections || []).reduce((a, x) => a + (x[k]?.length || 0), 0);
    openModal(`<div class="pn">
      <aside class="pn-list"><div class="pn-list-h">Updates</div>${CHANGES.map((c, i) => `<button data-pn="${i}" class="${i === pick ? 'on' : ''}"><b>v${esc(c.v)}</b><span>${esc(c.title)}</span><small>${[count(c, 'added') && `${count(c, 'added')} new`, count(c, 'improved') && `${count(c, 'improved')} improved`, count(c, 'fixed') && `${count(c, 'fixed')} fixed`].filter(Boolean).join(' · ')}</small></button>`).join('')}</aside>
      <div class="pn-main"><div class="pn-body" id="pn-body">${body(CHANGES[pick])}</div>
        <div class="pn-foot"><label class="row" style="gap:6px;margin:0;font-weight:400"><input type="checkbox" id="pn-auto" ${auto ? 'checked' : ''} style="width:auto"> Show patch notes after each update</label>
          <span class="muted small">You’re on v${VERSION}${BUILD.time ? `, updated ${esc(when(BUILD.time))}` : ''}${BUILD.id !== 'dev' ? ` · build ${esc(BUILD.id)}` : ''}</span><span style="flex:1"></span><button class="primary" data-a="ok">Continue</button></div></div></div>`, m => {
      m.classList.add('modal-patch');
      m.querySelector('[data-a=ok]').onclick = closeModal;
      m.addEventListener('click', e => { const t = e.target.closest('[data-pnsec]'); if (!t) return; e.preventDefault(); m.querySelector('#pn-f' + t.dataset.pnsec)?.scrollIntoView({ behavior: 'smooth', block: 'start' }); });
      m.querySelectorAll('[data-pn]').forEach(bt => bt.onclick = () => { m.querySelectorAll('[data-pn]').forEach(x => x.classList.toggle('on', x === bt)); const b2 = m.querySelector('#pn-body'); b2.innerHTML = body(CHANGES[+bt.dataset.pn]); b2.scrollTop = 0; });
      m.querySelector('#pn-auto').onchange = e => { try { localStorage.setItem('lf-patch-auto', e.target.checked ? 'on' : 'off'); } catch { /* storage unavailable */ } };
    });
    seen = VERSION; try { localStorage.setItem('lf-seen-version', VERSION); } catch { /* storage unavailable */ }
    paint();
  };
  el.onclick = () => newer ? location.reload() : showNotes();
  paint();
  // just updated: open the patch notes once (like a game launcher), unless switched off
  if (seen && seen !== VERSION) { let auto = true; try { auto = localStorage.getItem('lf-patch-auto') !== 'off'; } catch { /* storage unavailable */ }
    if (auto) setTimeout(() => { if (!document.querySelector('#modal-root .modal')) showNotes(); else toast(`Loreforge updated to v${VERSION} — click the version under the name for the patch notes`); }, 900);
    else toast(`Loreforge updated to v${VERSION} — click the version under the name for the patch notes`); }
  if (!seen) { seen = VERSION; try { localStorage.setItem('lf-seen-version', VERSION); } catch { /* storage unavailable */ } paint(); }
  // while open, notice when a newer version goes up on the site
  const check = async () => {
    if (!navigator.onLine || BUILD.id === 'dev') return;
    try { const t = await (await fetch('js/build.js?t=' + Date.now(), { cache: 'no-store' })).text(); const id = t.match(/id: '([^']+)'/)?.[1]; if (id && id !== BUILD.id && !newer) { newer = id; paint(); toast('A new version of Loreforge is ready — click ⬆ in the sidebar to load it'); } } catch { /* offline */ }
  };
  setInterval(check, 10 * 60 * 1000);
  window.addEventListener('focus', check);
}).catch(console.error);

// ---------- offline mode ----------
// a saved copy of the whole app (sw.js), so Loreforge opens and works with no internet
if ('serviceWorker' in navigator && /^https?:$/.test(location.protocol)) {
  window.addEventListener('load', () => navigator.serviceWorker.register('sw.js').catch(() => { /* not supported here: works online as before */ }));
}
// while offline, a badge in the sidebar says what's paused
const offEl = document.createElement('div');
offEl.className = 'offline-ind';
offEl.innerHTML = '<span>📴</span><span class="nl">Offline mode</span>';
offEl.title = 'You’re offline. Everything you write is saved on this computer as normal, and every tool works without the internet.';
document.querySelector('.sidebar-foot').prepend(offEl);
const showOnline = (first) => {
  const off = !navigator.onLine;
  document.body.classList.toggle('is-offline', off);
  if (!first) toast(off ? `📴 You’re offline. Everything still saves on this computer${hasKey('cloud') ? '; cloud sync waits until you’re back' : ''}.` : '🌐 Back online.');
};
window.addEventListener('online', () => showOnline());
window.addEventListener('offline', () => showOnline());
showOnline(true);
