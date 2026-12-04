// Saving: every world is always kept inside the app (this browser's storage). You can also save worlds to a folder
// you choose, each as one file (pictures and Library files included), so they live on your computer as well; put
// that folder inside OneDrive, Google Drive, Dropbox or iCloud and your own cloud app keeps your computers in step.
// Browsers that can't keep a folder (Firefox, Safari, phones) download the file instead.
// A world is "backed up" when its file holds its latest changes; leaving a world that isn't asks first
// ("Save not backed up", with "don't ask me again"), and closing the window shows the browser's own warning.
import { state, W, saveNow, exportBackup, importFiles, putWorldRecord, normalizeWorld, snapshot, hooks } from './store.js';
import { assetGet, assetPut, assetDel } from './db.js';
import { esc, toast, slug, download, openModal, closeModal } from './util.js';

const PREF = 'lf-saving', MARK = 'lf-backed', HANDLE = 'folder:handle', EXT = '.loreforge.json';
export const canFolder = () => typeof window.showDirectoryPicker === 'function';

// ---------- preferences (app-wide, kept in this browser) ----------
const DEF = { mode: 'app', auto: true, remind: true, warnClose: true, folderName: '' };
export function savingPrefs() { try { return { ...DEF, ...JSON.parse(localStorage.getItem(PREF) || '{}') }; } catch { return { ...DEF }; } }
export function setSavingPrefs(patch) { const p = { ...savingPrefs(), ...patch }; try { localStorage.setItem(PREF, JSON.stringify(p)); } catch { /* storage unavailable */ } emit(); return p; }
export const folderMode = () => savingPrefs().mode === 'folder';

// ---------- what has been backed up: per world, the "updated" time its file holds ----------
const marks = () => { try { return JSON.parse(localStorage.getItem(MARK) || '{}'); } catch { return {}; } };
export const markOf = id => marks()[id] || null;
function setMark(id, m) { const all = marks(); if (m) all[id] = { ...(all[id] || {}), ...m }; else delete all[id]; try { localStorage.setItem(MARK, JSON.stringify(all)); } catch { /* storage unavailable */ } emit(); }
// a world needs backing up when it has changed since its file was written (and it has something in it)
export function unbacked(w = W()) {
  if (!w || !folderMode()) return false;
  const m = markOf(w.id);
  if (!m) return (w.entries?.length || 0) + (w.maps?.length || 0) + (w.sessions?.length || 0) > 0;
  return (w.updated || 0) > (m.t || 0);
}
export const fileNameFor = w => markOf(w.id)?.file || `${slug(w.name) || 'world'}${EXT}`;

// ---------- the folder ----------
let handle = null, perm = 'none'; // perm: none | granted | prompt
export const folderState = () => ({ supported: canFolder(), name: handle?.name || savingPrefs().folderName || '', perm });
async function loadHandle() {
  if (!canFolder()) return;
  try { handle = (await assetGet(HANDLE)) || null; } catch { handle = null; }
  perm = handle ? await handle.queryPermission({ mode: 'readwrite' }).catch(() => 'prompt') : 'none';
  if (perm === 'denied') perm = 'prompt';
}
export async function chooseFolder() {
  if (!canFolder()) return false;
  try {
    const h = await window.showDirectoryPicker({ id: 'loreforge', mode: 'readwrite', startIn: 'documents' });
    handle = h; perm = 'granted'; await assetPut(HANDLE, h);
    setSavingPrefs({ mode: 'folder', folderName: h.name });
    // a different folder holds different files: every world needs saving into it again
    try { localStorage.removeItem(MARK); } catch { /* storage unavailable */ }
    emit(); return true;
  } catch (e) { if (e?.name !== 'AbortError') toast('Couldn’t use that folder: ' + (e.message || e)); return false; }
}
export async function forgetFolder() { handle = null; perm = 'none'; await assetDel(HANDLE).catch(() => {}); setSavingPrefs({ folderName: '' }); }
// ask again for permission to the remembered folder (browsers forget it between visits; needs a click)
export async function reconnect() {
  if (!handle) return chooseFolder();
  try { perm = await handle.requestPermission({ mode: 'readwrite' }); } catch { perm = 'prompt'; }
  if (perm === 'denied') perm = 'prompt';
  emit(); return perm === 'granted';
}
const ready = () => handle && perm === 'granted';

// ---------- saving one world ----------
let busy = null;
// save the open world to its file. With no folder (or one that needs a click) it asks or downloads.
export async function saveToFolder({ quiet = false } = {}) {
  const w = W(); if (!w) return false;
  if (busy) return busy;
  busy = (async () => {
    await saveNow();
    const at = w.updated, file = fileNameFor(w);
    if (!canFolder()) {
      download(file, await exportBackup());
      setMark(w.id, { t: at, at: Date.now(), file, how: 'download' });
      if (!quiet) toast(`Saved “${w.name}” to a file (check your Downloads)`);
      return true;
    }
    if (!handle && !(await chooseFolder())) return false;
    if (!ready() && !(await reconnect())) { if (!quiet) toast('Loreforge needs permission to save into your folder'); return false; }
    try {
      const json = await exportBackup();
      const fh = await handle.getFileHandle(file, { create: true }), out = await fh.createWritable();
      await out.write(json); await out.close();
      setMark(w.id, { t: at, at: Date.now(), file, how: 'folder' });
      if (!quiet) toast(`Saved “${w.name}” to ${handle.name}`);
      return true;
    } catch (e) { console.error(e); if (!quiet) toast('Couldn’t save to the folder: ' + (e.message || e)); return false; }
  })();
  try { return await busy; } finally { busy = null; }
}
// saving as you work (folder mode with automatic saving, only once permission is in hand: never pops anything up)
let autoTimer;
function autoSave(w) {
  const p = savingPrefs();
  if (p.mode !== 'folder' || !p.auto || !ready() || w !== W()) return;
  clearTimeout(autoTimer); autoTimer = setTimeout(() => { if (unbacked()) saveToFolder({ quiet: true }); }, 1500);
}

// ---------- reading the folder ----------
async function readFile(name) { const f = await (await handle.getFileHandle(name)).getFile(); return JSON.parse(await f.text()); }
// worlds in the folder: [{ file, id, name, updated, size }]
export async function folderWorlds() {
  if (!ready()) return [];
  const out = [];
  for await (const [name, h] of handle.entries()) {
    if (h.kind !== 'file' || !name.endsWith(EXT)) continue;
    try { const f = await h.getFile(), txt = await f.text(), d = JSON.parse(txt), w = d.world || d; if (w?.id && Array.isArray(w.entries)) out.push({ file: name, id: w.id, name: w.name, updated: w.updated || f.lastModified, size: f.size }); } catch { /* not a world */ }
  }
  return out;
}
// put a world file's contents into the app under its own id (replacing that world, if the app has it)
async function loadFromFile(file) {
  const data = await readFile(file), world = data.world || data;
  if (state.world?.id === world.id) await snapshot(true); // the copy being replaced stays restorable
  await importFiles(data);
  const w = await putWorldRecord(normalizeWorld(world));
  setMark(w.id, { t: w.updated, at: Date.now(), file, how: 'folder' });
  return w;
}
export async function openFromFolder(file) { return loadFromFile(file); }

// when a world opens, see whether its file is newer (changed on another computer, through the user's cloud folder)
const checked = new Set();
export async function checkNewer(w = W()) {
  if (!w || !folderMode() || !ready() || checked.has(w.id)) return;
  checked.add(w.id);
  const m = markOf(w.id); let file = m?.file;
  if (!file) { const found = (await folderWorlds().catch(() => [])).find(x => x.id === w.id); file = found?.file; }
  if (!file) return;
  let disk; try { disk = (await readFile(file)).world; } catch { return; }
  if (!disk || disk.id !== w.id || (disk.updated || 0) <= (w.updated || 0) || disk.updated === m?.t) return;
  const when = new Date(disk.updated).toLocaleString();
  openModal(`<h2>📁 A newer copy is in your folder</h2>
    <p>The file <b>${esc(file)}</b> in <b>${esc(handle.name)}</b> holds “${esc(disk.name)}” as it was on <b>${esc(when)}</b>, which is newer than the copy in this app (${esc(new Date(w.updated).toLocaleString())}). It was probably changed on another computer.</p>
    <p class="muted small">Loading it replaces the copy here; the copy here is kept as a snapshot first, so you can get it back from World settings.</p>
    <div class="modal-actions"><button data-a="keep">Keep the copy here</button><button class="primary" data-a="load">Load the folder copy</button></div>`, mm => {
    mm.querySelector('[data-a=keep]').onclick = () => { closeModal(); toast('Kept the copy here. Saving to the folder will replace the file with it.'); };
    mm.querySelector('[data-a=load]').onclick = async () => { closeModal(); try { await loadFromFile(file); toast('Loaded the newer copy from your folder'); window.dispatchEvent(new HashChangeEvent('hashchange')); } catch (e) { toast('Couldn’t load it: ' + (e.message || e)); } };
  });
}

// ---------- "Save not backed up" ----------
// call before leaving the open world (switching to another); resolves true to go on, false to stay
export function guardLeave(action = 'switching worlds') {
  const w = W();
  if (!w || !savingPrefs().remind || !unbacked(w)) return Promise.resolve(true);
  const hasFolder = canFolder(), m = markOf(w.id);
  return new Promise(res => {
    let done = false; const finish = v => { if (done) return; done = true; closeModal(); res(v); };
    openModal(`<h2>💾 Save not backed up</h2>
      <p>“<b>${esc(w.name)}</b>” has changes that aren’t in ${m ? `its file${m.how === 'folder' && handle ? ` in <b>${esc(handle.name)}</b>` : ''}` : 'a file yet'}. They’re safe in this app, but not ${hasFolder ? 'in your folder' : 'in a saved file'}.</p>
      <label class="check" style="margin-top:10px"><input type="checkbox" id="sb-never"> Don’t ask me again <span class="muted small">(switch it back on in World settings → Saving)</span></label>
      <div class="modal-actions"><button data-a="stay">Stay</button><button data-a="go">Continue without saving</button><button class="primary" data-a="save">💾 ${hasFolder ? 'Save to folder' : 'Save to a file'} and continue</button></div>`, mm => {
      const never = () => { if (mm.querySelector('#sb-never').checked) setSavingPrefs({ remind: false }); };
      mm.querySelector('[data-a=stay]').onclick = () => { never(); finish(false); };
      mm.querySelector('[data-a=go]').onclick = () => { never(); finish(true); };
      mm.querySelector('[data-a=save]').onclick = async () => { never(); const ok = await saveToFolder(); if (ok) finish(true); };
    });
  });
}

// ---------- the sidebar's save button ----------
function emit() { window.dispatchEvent(new Event('lf-saving')); }
export function statusOf(w = W()) {
  if (!w || !folderMode()) return null;
  if (canFolder() && handle && perm !== 'granted') return { cls: 'need', icon: '📁', label: 'Reconnect folder', tip: `Click to let Loreforge save into “${handle.name}” again (browsers ask once per visit)` };
  if (canFolder() && !handle) return { cls: 'need', icon: '📁', label: 'Choose a folder', tip: 'Choose the folder your worlds are saved to' };
  if (unbacked(w)) return { cls: 'dirty', icon: '💾', label: canFolder() ? 'Save to folder' : 'Save to a file', tip: `Changes since ${markOf(w.id) ? new Date(markOf(w.id).at).toLocaleTimeString() : 'it was made'} aren’t in ${canFolder() ? 'your folder' : 'a saved file'} yet` };
  const m = markOf(w.id);
  if (!m) return { cls: 'ok', icon: '·', label: 'Nothing to save yet', tip: 'This world is empty; it will be saved once you add something' };
  return { cls: 'ok', icon: '✓', label: canFolder() ? 'Saved to folder' : 'Saved to a file', tip: `${m?.file || ''} · ${m ? new Date(m.at).toLocaleString() : ''}` };
}
export async function statusClick() {
  if (canFolder() && handle && perm !== 'granted') { if (await reconnect()) { toast(`Connected to ${handle.name}`); checkNewer(); if (unbacked()) saveToFolder({ quiet: true }); } return; }
  await saveToFolder();
}

// ---------- start-up ----------
export async function initSaving() {
  await loadHandle();
  hooks.afterSave.push(w => { autoSave(w); emit(); });
  // closing the window: browsers only allow their own generic "Leave site?" box here
  window.addEventListener('beforeunload', e => { const p = savingPrefs(); if (p.warnClose && unbacked()) { e.preventDefault(); e.returnValue = ''; } });
  emit();
}
