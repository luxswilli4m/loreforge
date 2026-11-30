import { state, loadWorlds, openWorld, saveNow, save, W, TYPES, applyCategories, getEntry, getSession, getJournal, getMap, getQuest, getDoc } from './store.js';
import { $, esc, query, openModal, closeModal, typeColor, plain, toast } from './util.js';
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
import * as appearance from './views/appearance.js';
import { applyTheme, applyBackground, getPrefs } from './theme.js';
import * as gm from './views/gm.js';
import * as quests from './views/quests.js';
import * as library from './views/library.js';
import * as forge from './views/forge.js';
import * as cloudView from './views/cloud.js';
import * as gallery from './views/gallery.js';
import * as cosmos from './views/cosmos.js';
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
import { initAssets, migrateWorld } from './assets.js';
import { initUndo, undoStep, redoStep, canUndo, canRedo, track as trackUndo, resetHistory } from './undo.js';
import { newEntryDialog } from './views/entries.js';

const NAV = [
  { href: '#/', icon: '🏠', label: 'Overview', match: /^$/ },
  { href: '#/entries', icon: '📚', label: 'World Bible', match: /^(entries|entry|codex)/ },
  { href: '#/maps', icon: '🗺️', label: 'Maps', match: /^(maps|map)(\/|$)/ },
  { href: '#/generate', icon: '✨', label: 'Map generator', match: /^generate/ },
  { href: '#/art', icon: '🖼️', label: 'Scene art', match: /^art(\?|$)/ },
  { href: '#/graph', icon: '🕸️', label: 'World Web', match: /^graph/ },
  { href: '#/cosmos', icon: '🌌', label: 'Cosmos', match: /^cosmos/ },
  { href: '#/assets', icon: '🛠️', label: 'Asset Forge', match: /^assets/ },
  null,
  { href: '#/campaign', icon: '🎲', label: 'Campaign', match: /^(campaign|session)/ },
  { href: '#/timeline', icon: '⏳', label: 'Timeline', match: /^timeline/ },
  { href: '#/quests', icon: '🧭', label: 'Quests', match: /^(quests|quest)(\/|$)/ },
  { href: '#/journals', icon: '✒️', label: 'Journals', match: /^(journals|journal)/ },
  { href: '#/gm', icon: '🛡️', label: 'GM Screen', match: /^gm/ },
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
  { href: '#/cloud', icon: '☁️', label: 'Cloud & devices', match: /^cloud/ },
  { href: '#/worlds', icon: '🌍', label: 'Switch world', match: /^worlds/ },
];

let cleanup = null;
let lastWorldId = null;

function renderNav(path) {
  const nav = $('#nav');
  if (!W()) {
    $('#world-name').textContent = '';
    const basic = [
      { href: '#/worlds', icon: '🌍', label: 'Your worlds', match: /^(worlds|)$/ },
      { href: '#/appearance', icon: '🎨', label: 'Appearance', match: /^appearance/ },
      { href: '#/cloud', icon: '☁️', label: 'Cloud & devices', match: /^cloud/ },
    ];
    nav.innerHTML = basic.map(n => `<a href="${n.href}" class="${n.match.test(path) ? 'active' : ''}" title="${n.label}"><span>${n.icon}</span><span class="nl">${n.label}</span></a>`).join('');
    return;
  }
  $('#world-name').textContent = W().name;
  const favs = W().entries.filter(e => e.fav).sort((a, b) => a.name.localeCompare(b.name));
  nav.innerHTML = NAV.map(n => n ? `<a href="${n.href}" class="${n.match.test(path) ? 'active' : ''}" title="${n.label}"><span>${n.icon}</span><span class="nl">${n.label}</span></a>` : '<div class="nav-sep"></div>').join('')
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

  // a world-specific background (one of its maps) follows the open world
  trackUndo();
  applyCategories();
  const wid = W()?.id || '';
  if (wid !== lastWorldId) {
    lastWorldId = wid;
    if (getPrefs().bg.kind === 'map') applyBackground(W());
    // move pictures out of older worlds (one-off, in the background)
    if (W()) migrateWorld(W()).then(changed => { if (changed) { save(); toast('Optimised this world’s pictures'); } }).catch(console.error);
  }
  if (!W() && view !== 'worlds' && view !== 'appearance' && view !== 'cloud') {
    renderNav('worlds');
    cleanup = home.renderPicker(main);
    return;
  }
  renderNav(path);
  main.scrollTop = 0;
  const r = {
    '': () => home.render(main),
    worlds: () => home.renderPicker(main),
    entries: () => entries.renderList(main, a),
    entry: () => b === 'edit' ? entries.renderEdit(main, a) : entries.renderView(main, a),
    maps: () => maps.renderList(main),
    map: () => maps.renderMap(main, a),
    gallery: () => gallery.render(main, a),
    cosmos: () => cosmos.render(main),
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
    codex: () => { const it = query().item; history.replaceState(history.state, '', '#/entries' + (it ? '?item=' + encodeURIComponent(it) : '')); return codex.render(main, ''); },
    appearance: () => appearance.render(main),
    gm: () => gm.render(main),
    quests: () => quests.renderList(main),
    quest: () => quests.renderQuest(main, a),
    library: () => library.renderList(main),
    doc: () => library.renderDoc(main, a),
    forge: () => forge.render(main),
    cloud: () => cloudView.render(main),
  }[view];
  cleanup = r ? r() : home.render(main);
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
document.addEventListener('keydown', e => {
  if ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === 'k') { e.preventDefault(); openSearch(); }
  if (e.key === 'Escape' && $('#modal-root').innerHTML) closeModal();
});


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
document.addEventListener('keydown', e => { if (e.altKey && !e.ctrlKey && (e.key === 'ArrowLeft' || e.key === 'ArrowRight')) { e.preventDefault(); stepTrail(e.key === 'ArrowLeft' ? -1 : 1); } });
document.addEventListener('mouseup', e => { if (e.button === 3 || e.button === 4) { e.preventDefault(); stepTrail(e.button === 3 ? -1 : 1); } });

// ---------- a sidebar that folds down to its icons ----------
const NAVK = 'loreforge:navCollapsed';
function setCollapsed(on) { document.body.classList.toggle('nav-collapsed', on); $('#nav-toggle').textContent = on ? '⇥' : '⇤'; $('#nav-toggle').title = on ? 'Expand the sidebar' : 'Collapse the sidebar to icons'; try { localStorage.setItem(NAVK, on ? '1' : ''); } catch { /* private mode */ } window.dispatchEvent(new Event('resize')); }
$('#nav-toggle').onclick = () => setCollapsed(!document.body.classList.contains('nav-collapsed'));
setCollapsed(!!localStorage.getItem(NAVK));

window.addEventListener('hashchange', () => { trackTrail(); route(); });
window.addEventListener('beforeunload', () => { saveNow(); });

(async function init() {
  applyTheme();
  initAssets();
  initUndo();
  await loadWorlds();
  const last = localStorage.getItem('loreforge:last');
  if (last && state.worlds.some(w => w.id === last)) openWorld(last);
  trackTrail(); route();
  setTimeout(() => applyBackground(W()), 60);
  onConflict(cloudView.conflictPrompt);
  initCloud();
})();

// ---------- Dice tray & keyboard shortcuts ----------
const tray = initTray();
function shortcutsHelp() {
  openModal(`<h2>Keyboard shortcuts</h2><table class="fields-table">
    ${[['Ctrl / ⌘ + Z', 'Undo (anything this session)'], ['Ctrl / ⌘ + Y', 'Redo'], ['Ctrl / ⌘ + K', 'Search everything'], ['N', 'New World Bible entry'], ['?', 'This list'], ['Ctrl / ⌘ + click a link', 'Open it in the side panel'],
      ['@ (while typing)', 'Link an entry'], ['Esc', 'Close dialogs and menus'], ['Right-click (World Web)', 'Connect, add notes, create entries'], ['Shift + drag (World Web)', 'Connect two nodes']]
      .map(([k, v]) => `<tr><td><kbd>${k}</kbd></td><td>${v}</td></tr>`).join('')}</table>
    <div class="modal-actions"><button class="primary" onclick="document.getElementById('modal-root').innerHTML=''">Got it</button></div>`);
}
document.addEventListener('keydown', e => {
  if (e.defaultPrevented || e.ctrlKey || e.metaKey || e.altKey) return;
  if (/INPUT|TEXTAREA|SELECT/.test(document.activeElement?.tagName) || document.activeElement?.isContentEditable) return;
  if ($('#modal-root').innerHTML) return;
  if ((e.key === 'n' || e.key === 'N') && W()) { e.preventDefault(); newEntryDialog('character'); }
  else if (e.key === '?') { e.preventDefault(); shortcutsHelp(); }
});

// ---------- sync indicator ----------
const syncEl = document.createElement('a');
syncEl.id = 'sync-ind'; syncEl.href = '#/cloud';
document.querySelector('.sidebar-foot').prepend(syncEl);
let reloadTimer;
window.addEventListener('lf-sync', e => {
  const s = e.detail;
  const map = { idle: ['☁️', 'Synced'], syncing: ['↻', 'Syncing…'], pending: ['☁️', 'Saving soon…'], error: ['⚠️', 'Sync problem'], offline: ['📴', 'Offline'], conflict: ['⚠️', 'Needs attention'], off: ['☁️', 'Not syncing'] };
  const [ic, label] = map[s.state] || map.off;
  syncEl.className = 'sync-ind ' + s.state;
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
document.addEventListener('keydown', e => {
  if (!(e.ctrlKey || e.metaKey) || e.altKey || !W()) return;
  const k = e.key.toLowerCase();
  if (k !== 'z' && k !== 'y') return;
  // inside a text box, let the browser undo the typing itself (like Word)
  if (/INPUT|TEXTAREA|SELECT/.test(document.activeElement?.tagName) || document.activeElement?.isContentEditable) return;
  if ($('#modal-root').innerHTML) return;
  e.preventDefault();
  doUndo(k === 'y' || (k === 'z' && e.shiftKey));
});
$('#u-ms').onclick = () => settings.milestoneDialog();

// ---------- full-height tools fill the window ----------
// Big workspaces (maps, the web, the generator, the cosmos…) stretch down to just above the bottom edge,
// whatever sits above them on the page, instead of guessing with fixed heights.
const FILL = '.map-shell, .web-body, .codex, .gen-shell, .gallery-shell, .cosmos-shell, .af-shell, .dice-page, .bm, .enc, .ptree-stage';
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
