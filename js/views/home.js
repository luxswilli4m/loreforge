import { state, createWorld, openWorld, deleteWorld, importWorld, W, TYPES, formatDate, dateKey, brokenDates } from '../store.js';
import { esc, promptDialog, confirmDialog, pickFile, readText, toast, go, typeColor, typeBadge } from '../util.js';
import { sampleWorld } from '../sample.js';
import { startGuide, guideHTML, bindGuide } from './guide.js';
import { downloadBackup } from './settings.js';
import { categoryMenu, addCategory } from './entries.js';
import { connected as cloudConnected, baseOf } from '../cloud.js';
import { milestoneDialog } from './settings.js';
import { has as hasKey, keyDialog } from '../licence.js';
import { reconnect, markOf, guardLeave, folderMode, folderState, folderWorlds, openFromFolder, canFolder } from '../folder.js';

export function renderPicker(main) {
  const worlds = state.worlds;
  main.innerHTML = `
    <div class="hero">
      <h1>Lore<span style="color:var(--accent)">forge</span></h1>
      <p class="muted">Build your world, map it, and run your campaign — all in one place. ${folderMode() ? (canFolder() ? `Your worlds are kept in this app and saved to your folder${folderState().name ? ` <b>${esc(folderState().name)}</b>` : ''}.` : 'Your worlds are kept in this app and saved to files you download.') : 'Everything is kept privately in this app, in this browser.'}</p>
      <div class="row" style="justify-content:center;gap:10px;flex-wrap:wrap">
        <button class="primary shrink" id="new">＋ New world</button>
        <button class="shrink" id="sample">✨ Try a sample world</button>
        <button class="shrink" id="import" title="From World Anvil, Kanka, Obsidian, Markdown notes or a Loreforge backup">⬆ Import a world</button>
      </div>
    </div>
    ${worlds.length ? `<h2>Your worlds</h2><div class="grid">${worlds.map(w => `
      <div class="card world-card" data-id="${w.id}">
        <h3>${esc(w.name)}</h3>
        <p class="muted small">${w.entries.length} entries · ${w.maps.filter(m => !m.layerOf).length} maps · ${w.sessions.length} sessions</p>
        <p class="muted small">Edited ${new Date(w.updated).toLocaleDateString()}</p>
        <button class="icon danger small" data-del="${w.id}" title="Delete world">🗑 Delete</button>
      </div>`).join('')}</div>` : `<div class="empty"><div class="big">🌍</div>No worlds yet. Create one or try the sample to see how everything fits together.</div>`}
    <div id="folder-worlds"></div>
    <p class="muted small" style="text-align:center;margin-top:28px"><a href="#/join">🎲 Join someone’s table</a> · <a href="#" id="have-key">🔑 Have an unlock key?</a></p>
  `;
  main.querySelector('#have-key').onclick = e => { e.preventDefault(); keyDialog(); };
  const open = async id => { if (W() && W().id !== id && !(await guardLeave())) return; openWorld(id); go('#/'); };
  // worlds saved in your folder that this app doesn't have yet (e.g. made on another computer)
  { const f = folderState(); if (folderMode() && f.supported && f.name && f.perm !== 'granted') {
    const box = main.querySelector('#folder-worlds');
    box.innerHTML = `<div class="card folder-card row" style="align-items:center;gap:10px;margin-top:18px">📁 <span style="flex:1">Your worlds are saved in <b>${esc(f.name)}</b>. Reconnect it to save there again and to see worlds saved from your other computers.</span><button class="primary small" id="fw-reconnect">Reconnect folder</button></div>`;
    box.querySelector('#fw-reconnect').onclick = async () => { if (await reconnect()) renderPicker(main); };
  } }
  folderWorlds().then(list => {
    const box = main.querySelector('#folder-worlds'), have = new Map(state.worlds.map(w => [w.id, w]));
    const extra = list.filter(f => !have.has(f.id) || (f.updated || 0) > (have.get(f.id).updated || 0) + 1000);
    if (!box || !extra.length) return;
    box.innerHTML = `<h2>📁 In your folder</h2><p class="muted small" style="margin-top:-6px">Worlds saved in <b>${esc(folderState().name)}</b> that are newer than, or missing from, this app.</p><div class="grid">${extra.map(f => `
      <div class="card folder-card" data-file="${esc(f.file)}"><h3>${esc(f.name)}</h3><p class="muted small">${have.has(f.id) ? 'Newer than the copy here' : 'Not in this app yet'} · saved ${esc(new Date(f.updated).toLocaleString())}</p><p class="muted small">${esc(f.file)} · ${(f.size / 1048576).toFixed(1)} MB</p><button class="small primary" data-load="${esc(f.file)}">${have.has(f.id) ? '⬇ Load the newer copy' : '⬇ Open it here'}</button></div>`).join('')}</div>`;
    box.querySelectorAll('[data-load]').forEach(b => b.onclick = async e => {
      e.stopPropagation(); b.disabled = true; b.textContent = 'Loading…';
      try { const w = await openFromFolder(b.dataset.load); toast(`Loaded “${w.name}” from your folder`); open(w.id); } catch (err) { toast('Couldn’t load it: ' + (err.message || err)); b.disabled = false; }
    });
  }).catch(console.error);

  main.querySelector('#new').onclick = async () => {
    const name = await promptDialog('Name your world', '', 'e.g. The Shattered Coast');
    if (!name) return;
    if (W() && !(await guardLeave())) return; // leaving a world with changes not in its file: ask first
    const w = await createWorld(name); openWorld(w.id); startGuide(W()); go('#/');
  };
  main.querySelector('#sample').onclick = async () => {
    const w = await createWorld('Vael — sample world', sampleWorld());
    toast('Sample world created');
    open(w.id);
  };
  main.querySelector('#import').onclick = () => import('./importer.js').then(I => I.importDialog({ into: 'new' }));
  main.addEventListener('click', async e => {
    const del = e.target.closest('[data-del]');
    if (del) {
      e.stopPropagation();
      const w = state.worlds.find(x => x.id === del.dataset.del);
      if (await confirmDialog(`Delete “${w.name}” and everything in it? Export a backup first if you might want it back. ${hasKey('cloud') ? 'If cloud sync is on, the cloud copy is deleted too.' : ''}`)) {
        await deleteWorld(w.id); renderPicker(main);
      }
      return;
    }
    const card = e.target.closest('.world-card');
    if (card) open(card.dataset.id);
  });
}

export function render(main) {
  const w = W();
  const counts = Object.keys(TYPES).map(t => ({ t, n: w.entries.filter(e => e.type === t).length }));
  const recent = [...w.entries].sort((a, b) => (b.updated || 0) - (a.updated || 0)).slice(0, 6);
  const upcoming = w.sessions.filter(s => s.status === 'planned').sort((a, b) => a.number - b.number)[0];
  const cal = w.calendar;
  main.innerHTML = `
    <div class="page-head"><h1>${esc(w.name)}</h1>
      <a class="btn" href="#/settings">Edit world</a></div>
    ${(() => { const n = brokenDates().length; return n ? `<div class="card fd-banner">⚠ <b>${n} date${n === 1 ? '' : 's'}</b> ${n === 1 ? 'points' : 'point'} at a month or day your calendar no longer has (its months changed). <button class="small primary" id="fd-open">Look and fix</button></div>` : ''; })()}
    ${guideHTML(w)}
    ${(() => {
      // a backup is a downloaded file, a milestone, or a sync to your server — whichever is most recent
      const synced = cloudConnected() ? (baseOf(w.id) || 0) : 0, last = Math.max(w.lastExport || 0, w.lastMilestone || 0, synced, markOf(w.id)?.at || 0);
      if (w.entries.length < 5 || (last && Date.now() - last <= 14 * 864e5)) return '';
      return `<div class="backup-nag">💾 <span>${last ? `It’s been ${Math.floor((Date.now() - last) / 864e5)} days since your last backup.` : 'You haven’t backed up this world yet.'} ${synced ? '' : 'Your world only lives in this browser.'}</span><button class="primary small" id="nagexp">Download a backup</button><button class="small" id="nagms">⭐ Save a milestone</button></div>`;
    })()}
    ${w.description ? `<p class="muted" style="max-width:75ch">${esc(w.description)}</p>` : ''}
    <p><span class="muted">Today in-world:</span> <b>${esc(formatDate(cal.current, true))}</b></p>
    <div class="stats">
      ${counts.map(c =>  `<a class="card stat" href="#/entries/${c.t}" data-cat="${c.t}" title="Right-click to rename it, change its icon or colour" style="text-decoration:none;color:inherit"><b style="color:${TYPES[c.t].color}">${c.n}</b>${TYPES[c.t].ih} ${TYPES[c.t].plural}</a>`).join('')}
      <a class="card stat" href="#/maps" style="text-decoration:none;color:inherit"><b>${w.maps.filter(m => !m.layerOf).length}</b>🗺️ Maps</a>
      <a class="card stat" href="#/campaign" style="text-decoration:none;color:inherit"><b>${w.sessions.length}</b>🎲 Sessions</a>
      <button class="card stat stat-add" id="addcat" title="Add a category to the Encyclopaedia and the Web"><b>＋</b>Add category</button>
    </div>
    <div class="entry-layout">
      <div>
        <h2>Recently edited</h2>
        ${recent.length ? `<div class="grid">${recent.map(e => `
          <a class="card entry-card" href="#/entry/${e.id}" style="--tc:${typeColor(e.type)};text-decoration:none;color:inherit">
            ${typeBadge(e.type)}<h3>${esc(e.name)}</h3><p>${esc(e.summary)}</p></a>`).join('')}</div>`
          : `<div class="empty"><div class="big">📚</div>Your Encyclopaedia is empty. <a href="#/entries">Add your first entry</a>.</div>`}
      </div>
      <div>
        <div class="card side-box">
          <h4>Next session</h4>
          ${upcoming ? `<a href="#/session/${upcoming.id}"><b>#${upcoming.number} ${esc(upcoming.title)}</b></a>
            <p class="muted small">${upcoming.beats.filter(b => b.done).length}/${upcoming.beats.length} beats ready${upcoming.realDate ? ' · ' + esc(upcoming.realDate) : ''}</p>`
            : `<p class="muted small">No planned sessions. <a href="#/campaign">Plan one</a>.</p>`}
        </div>
        <div class="card side-box">
          <h4>Active quests</h4>
          ${w.quests.filter(q => q.status === 'active').slice(0, 4).map(q => `<p style="margin:0 0 6px"><a href="#/quest/${q.id}">🧭 ${esc(q.title)}</a> <span class="muted small">${q.objectives.filter(o => o.done).length}/${q.objectives.length}</span></p>`).join('') || '<p class="muted small" style="margin:0">None yet. <a href="#/quests">Start one</a>.</p>'}
        </div>
        <div class="card side-box">
          <h4>Latest world events</h4>
          ${[...w.events].sort((a, b) => dateKey(b.date) - dateKey(a.date)).slice(0, 4).map(ev =>
            `<p style="margin:0 0 8px"><span class="tl-date">${esc(formatDate(ev.date))}</span><br>${esc(ev.title)}</p>`).join('') || '<p class="muted small">Nothing on the timeline yet.</p>'}
          <a class="small" href="#/timeline">Open timeline →</a>
        </div>
        <div class="card side-box">
          <h4>Tips</h4>
          <p class="small muted" style="margin:0">Type <b>@</b> in any text box to link an entry. <b>Ctrl+click</b> any link to open it in a side panel. <b>Ctrl+K</b> searches everything, <b>D</b> rolls dice, and <b>?</b> shows every shortcut.</p>
        </div>
      </div>
    </div>`;
  main.querySelectorAll('[data-cat]').forEach(el => el.addEventListener('contextmenu', ev => categoryMenu(ev, el.dataset.cat, () => render(main))));
  main.querySelector('#addcat').onclick = () => addCategory(() => render(main));
  bindGuide(main, w);
  main.querySelector('#fd-open')?.addEventListener('click', () => import('./timeline.js').then(T => T.fixDatesDialog(null, () => render(main))));
  const nag = main.querySelector('#nagexp');
  if (nag) nag.onclick = async () => { await downloadBackup(); render(main); };
  const nagMs = main.querySelector('#nagms'); if (nagMs) nagMs.onclick = () => milestoneDialog();
}
