import { artSVG, STAMP_DEFS } from './mapart.js';
import { W, save, saveNow, TYPES, exportWorld, exportBackup, deleteWorld, formatDate, dateKey, getEntry } from '../store.js';
import { createMilestone, listMilestones, restoreMilestone, deleteMilestone, where, WHERE_LABEL } from '../milestones.js';
import { resetHistory } from '../undo.js';
import { openModal, closeModal } from '../util.js';
import { esc, md, download, slug, confirmDialog, toast, go, typeColor } from '../util.js';
import { dataURL as assetDataURL, isAsset } from '../assets.js';
import { travelOf, KINDS as TRAVEL_KINDS, BUILTIN as TRAVEL_PRESETS, presetIn, matchingPreset, convert, UNIT_LABEL } from '../travel.js';
import { uid } from '../store.js';
import { namesCard } from '../names/settingsCard.js';
import { has as hasKey, keyInfo, keyDialog, FEATURES } from '../licence.js';
import { savingPrefs, setSavingPrefs, folderState, canFolder, chooseFolder, reconnect, forgetFolder, saveToFolder, markOf, unbacked } from '../folder.js';

// ---------- 💾 Saving: where worlds are saved, and the reminders (app-wide) ----------
export function savingCard(box) {
  const p = savingPrefs(), f = folderState(), w = W(), m = w && markOf(w.id), folder = p.mode === 'folder';
  const sw = (id, on, label, hint) => `<label class="check sv-row"><input type="checkbox" id="${id}" ${on ? 'checked' : ''}${folder ? '' : ' disabled'}> <span>${label}${hint ? `<br><span class="muted small">${hint}</span>` : ''}</span></label>`;
  box.innerHTML = `<h3>💾 Saving</h3>
    <p class="muted small" style="margin:0 0 8px">Every world is always kept inside this app, in this browser, as you work. You can also save each world to a folder of your choice, as one file with its pictures and Library files, so it lives on your computer too.</p>
    <div class="seg small" style="margin-bottom:10px"><button data-svm="app" class="${folder ? '' : 'on'}">In this app only</button><button data-svm="folder" class="${folder ? 'on' : ''}">In this app and ${canFolder() ? 'a folder' : 'a file'}</button></div>
    ${folder ? (canFolder() ? `<div class="sv-folder">📁 ${f.name ? `<b>${esc(f.name)}</b>${f.perm === 'granted' ? '' : ' <span class="muted small">(needs your OK again this visit)</span>'}` : '<span class="muted">No folder chosen yet</span>'}
        <span style="flex:1"></span>${f.name && f.perm !== 'granted' ? '<button class="small primary" id="sv-reconnect">Reconnect</button>' : ''}<button class="small" id="sv-choose">${f.name ? 'Change folder…' : 'Choose a folder…'}</button>${f.name ? '<button class="small" id="sv-forget" title="Stop saving to this folder">✕</button>' : ''}</div>`
      : `<p class="small sv-note">This browser can’t keep a folder, so saving downloads the world’s file (to your Downloads) instead. Chrome or Edge on a computer can save straight into a folder.</p>`) : ''}
    ${folder && w ? `<p class="small" style="margin:8px 0">${unbacked(w) ? `⚠️ “${esc(w.name)}” has changes that aren’t saved to ${canFolder() ? 'the folder' : 'a file'}${m ? ` (last saved ${esc(new Date(m.at).toLocaleString())})` : ' yet'}.` : `✓ “${esc(w.name)}” is saved${m ? ` as <b>${esc(m.file)}</b>, ${esc(new Date(m.at).toLocaleString())}` : ''}.`} <button class="small primary" id="sv-now">💾 Save now</button></p>` : ''}
    ${canFolder() ? sw('sv-auto', p.auto, 'Save to the folder automatically as I work', 'A second or two after each change, once the folder is connected.') : ''}
    ${sw('sv-remind', p.remind, 'Remind me when a world isn’t backed up', 'The “Save not backed up” window when you switch worlds.')}
    ${sw('sv-close', p.warnClose, 'Warn me when I close the window', 'Your browser shows its own “Leave site?” box (browsers don’t allow any other wording there).')}
    <details class="sv-about"><summary>Syncing between your computers for free</summary>
      <p class="small">Choose a folder inside your OneDrive, Google Drive, Dropbox or iCloud Drive folder. Your own cloud app copies the files to your other computers, and when a newer copy turns up Loreforge offers to load it. Nothing goes through Loreforge’s servers.</p>
      <p class="small muted">Edit on one computer at a time and let the cloud app finish copying before switching, or you’ll be asked which copy to keep.</p></details>`;
  const redraw = () => savingCard(box), $ = s => box.querySelector(s);
  box.querySelectorAll('[data-svm]').forEach(b => b.onclick = async () => {
    if (b.dataset.svm === 'folder') { if (canFolder() && !folderState().name) { if (!(await chooseFolder())) return; } else setSavingPrefs({ mode: 'folder' }); toast(canFolder() ? 'Worlds will be saved to your folder too' : 'Saving now downloads a file of the world'); }
    else setSavingPrefs({ mode: 'app' });
    redraw();
  });
  $('#sv-choose')?.addEventListener('click', async () => { if (await chooseFolder()) { toast(`Saving to ${folderState().name}`); await saveToFolder({ quiet: true }); } redraw(); });
  $('#sv-reconnect')?.addEventListener('click', async () => { await reconnect(); redraw(); });
  $('#sv-forget')?.addEventListener('click', async () => { if (!(await confirmDialog('Stop saving to this folder? The files already in it stay where they are.', 'Stop'))) return; await forgetFolder(); setSavingPrefs({ mode: 'app' }); redraw(); });
  $('#sv-now')?.addEventListener('click', async () => { await saveToFolder(); redraw(); });
  $('#sv-auto')?.addEventListener('change', e => setSavingPrefs({ auto: e.target.checked }));
  $('#sv-remind')?.addEventListener('change', e => setSavingPrefs({ remind: e.target.checked }));
  $('#sv-close')?.addEventListener('change', e => setSavingPrefs({ warnClose: e.target.checked }));
}

export async function downloadBackup() {
  const w = W();
  await saveNow();
  toast('Preparing backup…');
  download(`${slug(w.name)}-backup-${new Date().toISOString().slice(0, 10)}.json`, await exportBackup());
}

// ---------- travel speeds: presets, units, and the D&D 5e standard ----------
function travelCard(box, w) {
  const s = travelOf(w), sp = s.speeds, u = s.speedUnit;
  const pre = matchingPreset(w), mine = s.speedPresets.find(p => p === pre);
  const all = [...TRAVEL_PRESETS, ...s.speedPresets];
  box.innerHTML = `<h3>Travel speeds <span class="muted small" style="font-weight:400">${pre ? `(${esc(pre.id === '5e' ? 'D&D 5e default' : pre.name)})` : '(your own)'}</span></h3>
    <p class="muted small" style="margin:0 0 8px">How far each kind of traveller gets in a day. The 📏 Measure tool on a map turns a route into travel times, converting these to the map’s own unit (miles, km, leagues…).</p>
    <div class="row" style="gap:6px;align-items:end">
      <div style="flex:1"><label>Preset</label><select id="sp-preset">${pre ? '' : '<option value="" selected>Your own speeds</option>'}${all.map((p, i) => `<option value="${i}" ${p === pre ? 'selected' : ''}>${esc(p.name)}${i >= TRAVEL_PRESETS.length ? ' ★' : ''}</option>`).join('')}</select></div>
      <div class="seg small shrink" style="width:auto" title="The unit these speeds are in — switching converts them"><button data-spu="mi" class="${u === 'mi' ? 'on' : ''}">Miles</button><button data-spu="km" class="${u === 'km' ? 'on' : ''}">Km</button></div></div>
    <div class="sp-grid">${TRAVEL_KINDS.map(([k, ic, l]) => `<div><label>${ic} ${l}</label><div class="sp-in"><input type="number" min="0.1" step="0.1" data-sp="${k}" value="${sp[k]}"><span>${UNIT_LABEL[u]} / day</span></div></div>`).join('')}</div>
    <div class="row" style="gap:6px;margin-top:8px;flex-wrap:wrap"><button class="small" id="sp-save">💾 Save as my own preset</button>${mine ? `<button class="small danger" id="sp-del">Delete “${esc(mine.name)}”</button>` : ''}</div>
    <details class="sp-about"><summary>What is the D&D 5e standard?</summary>
      <p class="small">In D&D 5e a party travels about 8 hours a day at one of three paces (Player’s Handbook):</p>
      <ul class="small"><li><b>Normal:</b> 3 miles an hour, <b>24 miles a day</b>.</li><li><b>Fast:</b> 4 miles an hour, <b>30 miles a day</b>, but −5 to passive Perception.</li><li><b>Slow:</b> 2 miles an hour, <b>18 miles a day</b>, and the party can move stealthily.</li></ul>
      <p class="small">The rules don’t give fixed daily figures for horses, wagons or ships, so the defaults are common table choices. <b>40 miles</b> on horseback is a mounted party pushing on, since mounts can gallop for short bursts. <b>16 miles</b> by wagon is a laden cart at slow pace. <b>72 miles</b> by ship is a vessel sailing day and night at 3 miles an hour, like the Dungeon Master’s Guide longship. Difficult terrain halves overland speed.</p>
      <p class="small muted">In km, 24 miles is about 38.6 km. Switch the unit above and every speed converts.</p></details>`;
  const redraw = () => travelCard(box, w);
  box.querySelectorAll('[data-sp]').forEach(i => i.onchange = () => { sp[i.dataset.sp] = Math.max(0.1, +i.value || 1); save(); redraw(); });
  box.querySelectorAll('[data-spu]').forEach(b => b.onclick = () => { const to = b.dataset.spu; if (to === s.speedUnit) return; for (const [k] of TRAVEL_KINDS) sp[k] = convert(+sp[k] || 1, s.speedUnit, to); s.speedUnit = to; save(); redraw(); });
  box.querySelector('#sp-preset').onchange = e => { const p = all[+e.target.value]; if (!p) return; Object.assign(sp, presetIn(p, s.speedUnit)); save(); redraw(); toast(`Travel speeds: ${p.name}`); };
  box.querySelector('#sp-del')?.addEventListener('click', async () => { if (!(await confirmDialog(`Delete your preset “${mine.name}”? Your current speeds stay as they are.`))) return; s.speedPresets = s.speedPresets.filter(p => p !== mine); save(); redraw(); });
  box.querySelector('#sp-save').onclick = () => openModal(`<h2>💾 Save travel speeds as a preset</h2>
      <p class="muted small" style="margin-top:0">${TRAVEL_KINDS.map(([k, ic]) => `${ic} ${sp[k]}`).join(' · ')} ${UNIT_LABEL[u]} a day</p>
      <label>Name</label><input id="spn" placeholder="e.g. Mountain roads, Elven caravans, Stormy seas" autofocus>
      <div class="modal-actions"><button data-a="no">Cancel</button><button class="primary" data-a="yes">Save</button></div>`, m => {
    const done = () => { const name = m.querySelector('#spn').value.trim() || 'My speeds'; s.speedPresets.push({ id: uid(), name, unit: s.speedUnit, speeds: { ...sp } }); save(); closeModal(); redraw(); toast(`Saved “${name}”`); };
    m.querySelector('[data-a=no]').onclick = closeModal; m.querySelector('[data-a=yes]').onclick = done;
    m.querySelector('#spn').addEventListener('keydown', e => { if (e.key === 'Enter') done(); });
  });
}

export function render(main) {
  const w = W();
  const sp = travelOf(w).speeds;
  main.innerHTML = `
    <div class="page-head"><h1>World settings</h1></div>
    <div class="grid" style="grid-template-columns:repeat(auto-fill,minmax(320px,1fr));align-items:start">
      <div class="card">
        <h3>World</h3>
        <label>Name</label><input id="wn" value="${esc(w.name)}">
        <label>Description / pitch</label><textarea id="wd" rows="4">${esc(w.description)}</textarea>
      </div>
      <div class="card">
<div id="travel-card"></div>
      </div>
      <div class="card" id="names-card"></div>
      <div class="card">
        <h3>Units</h3>
        <p class="muted small" style="margin:0 0 8px">How distances and weights show on character sheets, in the combat tracker and as the starting scale for new maps. Stored values convert automatically (5 ft = 1.5 m, 1 lb = 0.5 kg, as in metric D&D books).</p>
        <div class="seg"><button data-units="metric" class="${(w.settings.units || 'metric') === 'metric' ? 'on' : ''}">📏 Metric (m, kg)</button><button data-units="imperial" class="${w.settings.units === 'imperial' ? 'on' : ''}">📐 Imperial (ft, lb)</button></div>
      </div>
      <div class="card">
        <h3>🔭 Science</h3>
        <p class="muted small" style="margin:0 0 8px">How much real physics shapes your planets, stars and moons. Each world can still choose its own in its 🔭 Science panel in the Cosmos.</p>
        <div class="seg"><button data-sci="science" class="${w.settings.science === 'science' ? 'on' : ''}" title="Everything follows physics: change one value and the others update">🔬 Science</button><button data-sci="guided" class="${(w.settings.science || 'guided') === 'guided' ? 'on' : ''}" title="Physics suggests the numbers; you can override any of them">🧭 Guided</button><button data-sci="free" class="${w.settings.science === 'free' ? 'on' : ''}" title="No physics: disc worlds, impossible spins, whatever the story needs">✨ Free</button></div>
      </div>
      <div class="card">
        <h3>Look & feel</h3>
        <p class="muted small">Themes, torn-paper edges, backgrounds, text size and the easy-read font live on the Appearance page.</p>
        <a class="btn" href="#/appearance">🎨 Open Appearance</a>
      </div>
      <div class="card" id="saving-card"></div>
      <div class="card" id="key-card"></div>
      <div class="card"><h3>🧭 First steps</h3><p class="muted small" style="margin:0 0 8px">The short guided start on the Overview: six steps from an empty world to a place, a person and a map, ready to play.</p><button class="small" id="guide-on">${w.guide?.on ? 'Start the guide again' : 'Show the guide'}</button></div>
      <div class="card">
        <h3>Backup & sharing</h3>
        <p class="muted small">Download a copy of this world any time, with its Library files, to keep somewhere safe or move it to another computer.</p>
        <div class="row" style="flex-wrap:wrap;gap:6px"><button id="exp">⬇ Export backup (.json)</button><button id="exp-md" title="Every entry as a Markdown file, ready for Obsidian or any editor">⬇ Export as Markdown</button><button id="imp-here" title="From World Anvil, Kanka, Obsidian or Markdown notes">⬆ Import into this world</button></div>
        <p class="muted small" style="margin-top:14px">Publish a read-only wiki for your players: one HTML file you can send, upload, or host. GM secrets and session prep are left out.</p>
        <button class="primary" id="wiki">📜 Export player wiki (.html)</button>
        <p class="muted small" id="usage" style="margin-top:12px"></p>
      </div>
      <div class="card">
        <h3>⭐ Milestones</h3>
        <p class="muted small">Deliberate backups you make with the ⭐ Milestone button (bottom of the sidebar). Restore one to go back to how your world was then — your current version is saved as a milestone first, so you can always change your mind.</p>
        <p class="small" id="mswhere"></p>
        <div id="snaps"><p class="muted small">Loading…</p></div>
        <button class="small primary" id="snapnow" style="margin-top:8px">⭐ Save a milestone now</button>
      </div>
      <div class="card" style="border-color:var(--danger)">
        <h3>Danger zone</h3>
        <button class="danger" id="del">Delete this world</button>
      </div>
    </div>`;
  const $m = s => main.querySelector(s);
  main.querySelectorAll('[data-sci]').forEach(b => b.onclick = () => { w.settings.science = b.dataset.sci; save(); main.querySelectorAll('[data-sci]').forEach(x => x.classList.toggle('on', x === b)); });
  main.querySelectorAll('[data-units]').forEach(b => b.onclick = () => { w.settings.units = b.dataset.units; save(); main.querySelectorAll('[data-units]').forEach(x => x.classList.toggle('on', x === b)); toast(b.dataset.units === 'metric' ? 'Now using metres and kilograms' : 'Now using feet and pounds'); });
  $m('#wn').oninput = e => { w.name = e.target.value || 'Untitled world'; document.querySelector('#world-name').textContent = w.name; save(); };
  $m('#wd').oninput = e => { w.description = e.target.value; save(); };
  travelCard(main.querySelector('#travel-card'), w);
  namesCard(main.querySelector('#names-card'), w);
  savingCard(main.querySelector('#saving-card'));
  const keyCard = () => { const box = main.querySelector('#key-card'); if (!box) return; const k = keyInfo();
    box.innerHTML = `<h3>🔑 Extras</h3><p class="muted small" style="margin:0 0 8px">Everything in Loreforge is free. An unlock key switches on extras such as ${Object.values(FEATURES).map(f => `${f.icon} ${f.name.toLowerCase()}`).join(', ')}.</p>
      ${k ? `<p class="small" style="margin:0 0 8px">✓ <b>${esc(k.name || 'Your key')}</b> is on this device${k.f.includes('*') ? ' (developer key: everything unlocked)' : ''}.</p>` : hasKey('cloud') ? '<p class="small" style="margin:0 0 8px">☁️ Cloud sync stays on for this device because it was set up before keys existed.</p>' : ''}
      <button class="small" id="key-open">${k ? 'Manage key…' : 'Enter a key…'}</button>`;
    box.querySelector('#key-open').onclick = keyDialog; };
  keyCard(); window.addEventListener('lf-licence', keyCard);
  $m('#exp').onclick = () => downloadBackup();
  $m('#guide-on').onclick = () => import('./guide.js').then(G => { G.startGuide(w); w.guide.welcomed = true; save(); go('#/'); });
  $m('#exp-md').onclick = () => import('./importer.js').then(I => I.exportDialog());
  $m('#imp-here').onclick = () => import('./importer.js').then(I => I.importDialog({ into: 'here' }));
  $m('#wiki').onclick = async () => { toast('Building wiki…'); download(`${slug(w.name)}-wiki.html`, await buildWiki(), 'text/html'); toast('Wiki exported'); };
  $m('#del').onclick = async () => {
    if (await confirmDialog(`Permanently delete “${w.name}”? This can’t be undone unless you have a backup.`)) {
      await deleteWorld(w.id); localStorage.removeItem('loreforge:last'); go('#/worlds');
    }
  };
  const drawSnaps = async () => {
    const el = $m('#snaps'); if (!el) return;
    const dest = await where();
    $m('#mswhere') && ($m('#mswhere').innerHTML = `Saved to <b>${WHERE_LABEL[dest]}</b>${dest === 'device' && hasKey('cloud') ? ' — sign in under ☁️ Cloud & devices to keep them on your server or GitHub.' : '.'}`);
    let list = [];
    try { list = await listMilestones(w.id); } catch (e) { el.innerHTML = `<p class="danger-text small">${esc(e.message)}</p>`; return; }
    el.innerHTML = list.length ? list.map(s => `<div class="table-row"><span><b>${esc(s.name)}</b><br><span class="muted small">${new Date(s.at).toLocaleString()} · ${s.entries} entries</span></span><span style="flex:1"></span><button class="small" data-restore="${esc(s.id)}">Restore</button><button class="icon small" data-msdel="${esc(s.id)}" title="Delete">🗑</button></div>`).join('')
      : '<p class="muted small">No milestones yet.</p>';
    el._list = list;
  };
  drawSnaps();
  $m('#snapnow').onclick = () => milestoneDialog(drawSnaps);
  $m('#snaps').addEventListener('click', async e => {
    const el = $m('#snaps');
    const r = e.target.closest('[data-restore]'), d = e.target.closest('[data-msdel]');
    const m = (el._list || []).find(x => x.id === (r || d)?.dataset.restore || x.id === (r || d)?.dataset.msdel);
    if (!m) return;
    if (r) {
      if (!(await confirmDialog(`Restore “${m.name}” (${new Date(m.at).toLocaleString()})? Your current version is saved as a milestone first.`, 'Restore'))) return;
      toast('Restoring…');
      try { await restoreMilestone(w, m); resetHistory(); toast('Restored'); go('#/'); } catch (err) { toast(err.message); }
    }
    if (d && await confirmDialog(`Delete the milestone “${m.name}”? This can’t be undone.`)) { try { await deleteMilestone(w.id, m); drawSnaps(); } catch (err) { toast(err.message); } }
  });
  navigator.storage?.estimate?.().then(e => { $m('#usage') && ($m('#usage').textContent = `World size: ${(exportWorld().length / 1048576).toFixed(1)} MB · browser storage used ${(e.usage / 1048576).toFixed(1)} MB`); });
}

// ---------- Static player wiki ----------
async function buildWiki() {
  const w = W();
  // pictures are stored separately — embed them so the wiki is one self-contained file
  const pics = {};
  for (const ref of [...w.entries.map(e => e.image), ...w.maps.map(m => m.image)]) if (isAsset(ref) && !pics[ref]) pics[ref] = await assetDataURL(ref);
  const pic = ref => (isAsset(ref) ? pics[ref] : ref) || '';
  const fix = html => html.replace(/href="#\/entry\/([a-z0-9]+)"/g, 'href="#e-$1"').replace(/ data-entry="[a-z0-9]+"/g, '');
  const byType = Object.keys(TYPES).map(t => ({ t, list: w.entries.filter(e => e.type === t).sort((a, b) => a.name.localeCompare(b.name)) })).filter(g => g.list.length);
  const events = [...w.events].sort((a, b) => dateKey(a.date) - dateKey(b.date));
  const journals = w.journals.filter(j => j.category === 'History' || j.category === 'Player handout');
  const entryHTML = e => {
    const rels = w.relations.filter(r => r.from === e.id || r.to === e.id);
    const fields = e.fields.filter(f => f.v);
    return `<article id="e-${e.id}" style="--tc:${TYPES[e.type].hex}">
      <div class="badge">${TYPES[e.type].ih} ${TYPES[e.type].label}</div><h2>${esc(e.name)}</h2>
      ${e.image ? `<img src="${pic(e.image)}" alt="">` : ''}
      ${e.summary ? `<p class="sum">${esc(e.summary)}</p>` : ''}
      ${fields.length ? `<table>${fields.map(f => `<tr><td>${esc(f.k)}</td><td>${fix(md(f.v).replace(/^<p>|<\/p>$/g, ''))}</td></tr>`).join('')}</table>` : ''}
      ${fix(md(e.body))}
      ${rels.length ? `<p class="rels"><b>Connections:</b> ${rels.map(r => { const o = getEntry(r.from === e.id ? r.to : r.from); return o ? `${r.from === e.id ? esc(r.label) : ''} <a href="#e-${o.id}">${esc(o.name)}</a>${r.from !== e.id && r.label ? ` (${esc(r.label)})` : ''}` : ''; }).join(' · ')}</p>` : ''}
      ${e.tags.length ? `<p class="tags">${e.tags.map(t => '#' + esc(t)).join(' ')}</p>` : ''}
    </article>`;
  };
  return `<!DOCTYPE html><html lang="en"><head><meta charset="UTF-8"><meta name="viewport" content="width=device-width,initial-scale=1"><title>${esc(w.name)} — Wiki</title>
<link href="https://fonts.googleapis.com/css2?family=Cormorant+Garamond:wght@600;700&family=Inter:wght@400;600&display=swap" rel="stylesheet">
<style>
body{margin:0;background:#15131a;color:#ebe5d8;font:16px/1.6 Inter,system-ui,sans-serif;display:grid;grid-template-columns:260px 1fr}
nav{position:sticky;top:0;height:100vh;overflow-y:auto;background:#1d1a24;border-right:1px solid #36303f;padding:20px}
nav h1{font:700 1.8em 'Cormorant Garamond',serif;margin:0 0 10px}nav h4{margin:16px 0 4px;color:#a39b8c;font-size:.75em;text-transform:uppercase;letter-spacing:.08em}
nav a{display:block;color:#ebe5d8;text-decoration:none;padding:2px 0;font-size:.92em}nav a:hover{color:#e9c27a}
input{width:100%;box-sizing:border-box;padding:7px 10px;border-radius:8px;border:1px solid #36303f;background:#15131a;color:inherit;font:inherit}
main{padding:30px 48px;max-width:900px}h2{font:700 2em 'Cormorant Garamond',serif;margin:0 0 6px}h3{font:700 1.4em 'Cormorant Garamond',serif}
article{border-left:4px solid var(--tc,#d4a24c);padding:4px 0 4px 20px;margin:0 0 50px;scroll-margin-top:20px}
article img{max-width:100%;max-height:340px;border-radius:10px;margin:8px 0}.badge{color:var(--tc);font-size:.75em;font-weight:700;text-transform:uppercase;letter-spacing:.06em}
.sum{font-style:italic;color:#a39b8c;font-size:1.1em}a{color:#e9c27a}table{border-collapse:collapse;margin:10px 0}td{padding:4px 14px 4px 0;border-bottom:1px solid #36303f}td:first-child{color:#a39b8c}
.tags{color:#a39b8c;font-size:.85em}.rels{font-size:.92em}blockquote{border-left:3px solid #d4a24c;margin:0 0 1em;padding:2px 14px;color:#a39b8c;font-style:italic}
.sec{font:700 2.4em 'Cormorant Garamond',serif;border-bottom:1px solid #36303f;margin:40px 0 24px;color:#d4a24c}.map{position:relative}.map img{width:100%;max-height:none}
.ev{margin:0 0 16px}.ev .d{color:#e9c27a;font-size:.85em;font-weight:600}
@media(max-width:800px){body{grid-template-columns:1fr}nav{position:static;height:auto}main{padding:20px}}
</style></head><body>
<nav><h1>${esc(w.name)}</h1><input id="f" placeholder="Search…">
${byType.map(g => `<h4>${TYPES[g.t].plural}</h4>${g.list.map(e => `<a href="#e-${e.id}" data-n="${esc(e.name.toLowerCase())}">${esc(e.name)}</a>`).join('')}`).join('')}
${w.maps.length ? '<h4>Maps</h4>' + w.maps.map(m => `<a href="#m-${m.id}">${esc(m.name)}</a>`).join('') : ''}
${events.length ? '<h4>History</h4><a href="#timeline">Timeline</a>' : ''}${journals.map(j => `<a href="#j-${j.id}">${esc(j.title)}</a>`).join('')}
</nav><main>
${w.description ? `<p class="sum">${esc(w.description)}</p>` : ''}
${byType.map(g => `<div class="sec">${TYPES[g.t].plural}</div>${g.list.map(entryHTML).join('')}`).join('')}
${w.maps.length ? `<div class="sec">Maps</div>${w.maps.map(m => `<article id="m-${m.id}"><h2>${esc(m.name)}</h2><div class="map"><img src="${pic(m.image)}" alt="">${artSVG(m) ? `<svg viewBox="0 0 ${m.w} ${m.h}" style="position:absolute;inset:0;width:100%;height:100%;pointer-events:none">${STAMP_DEFS}${artSVG(m)}</svg>` : ''}
  ${m.pins.map(p => { const e = getEntry(p.entryId); const t = esc(p.label || e?.name || ''); return `<a href="${e ? '#e-' + e.id : (p.submapId ? '#m-' + p.submapId : '#')}" title="${t}" style="position:absolute;left:${p.x / m.w * 100}%;top:${p.y / m.h * 100}%;transform:translate(-50%,-50%);width:14px;height:14px;border-radius:50%;background:${p.color || (e ? TYPES[e.type].hex : '#d4a24c')};border:2px solid #000"></a><span style="position:absolute;left:calc(${p.x / m.w * 100}% + 10px);top:${p.y / m.h * 100}%;transform:translateY(-50%);font-weight:600;font-size:13px;text-shadow:0 0 3px #000,0 0 3px #000;pointer-events:none">${t}</span>`; }).join('')}</div></article>`).join('')}` : ''}
${events.length ? `<div class="sec" id="timeline">Timeline</div>${events.map(ev => `<div class="ev"><div class="d">${esc(formatDate(ev.date))}</div><b>${esc(ev.title)}</b>${fix(md(ev.desc))}</div>`).join('')}` : ''}
${journals.map(j => `<article id="j-${j.id}"><div class="badge">${esc(j.category)}</div><h2>${esc(j.title)}</h2>${fix(md(j.body))}</article>`).join('')}
<p style="color:#a39b8c;font-size:.8em;margin-top:60px">Made with Loreforge</p>
</main>
<script>document.getElementById('f').oninput=e=>{const q=e.target.value.toLowerCase();document.querySelectorAll('nav a[data-n]').forEach(a=>a.style.display=a.dataset.n.includes(q)?'':'none')}</script>
</body></html>`;
}

// ⭐ Milestone: a deliberate, named backup of the world as it is right now
export function milestoneDialog(after) {
  const w = W(); if (!w) return;
  const def = `Milestone — ${new Date().toLocaleDateString(undefined, { day: 'numeric', month: 'short', year: 'numeric' })}`;
  where().then(dest => {
    openModal(`<h2>⭐ Save a milestone</h2>
      <p class="muted small" style="margin-top:-4px">A permanent backup of <b>${esc(w.name)}</b> as it is right now, saved to <b>${WHERE_LABEL[dest]}</b>. Restore it any time from World settings.</p>
      <label>Name</label><input id="msn" value="${esc(def)}" autofocus>
      <div class="modal-actions"><button data-a="no">Cancel</button><button class="primary" data-a="yes">Save milestone</button></div>`, m => {
      const go2 = async () => {
        const name = m.querySelector('#msn').value.trim() || def;
        const btn = m.querySelector('[data-a=yes]'); btn.disabled = true; btn.textContent = 'Saving…';
        try { const d = await createMilestone(w, name); closeModal(); toast(`Milestone saved to ${WHERE_LABEL[d]}`); after?.(); }
        catch (e) { btn.disabled = false; btn.textContent = 'Save milestone'; toast(e.message); }
      };
      m.addEventListener('click', e => { if (e.target.dataset.a === 'no') closeModal(); if (e.target.dataset.a === 'yes') go2(); });
      m.querySelector('#msn').addEventListener('keydown', e => { if (e.key === 'Enter') go2(); });
      setTimeout(() => m.querySelector('#msn').select(), 30);
    });
  });
}
