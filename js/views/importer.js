// The windows for importing a world from another app, and exporting this one as Markdown.
import { W, TYPES } from '../store.js';
import { esc, toast, openModal, closeModal, go } from '../util.js';
import * as I from '../interop.js';

const pick = (opts) => new Promise(res => { const i = document.createElement('input'); i.type = 'file'; Object.assign(i, opts); i.onchange = () => res(i.files?.length ? i.files : null); i.click(); });
const HOW = `<details class="imp-how"><summary>How to get your world out of…</summary>
  <p><b>World Anvil</b> (Guild members): your world’s Settings → Export world, then pick the zip it gives you.</p>
  <p><b>Kanka</b>: the campaign’s Settings → Export → the JSON export, then pick that zip.</p>
  <p><b>Obsidian</b>: choose your vault folder (or a zip of it). Folders become categories; [[links]] become links between entries; the first picture on a page becomes its picture.</p>
  <p><b>Any Markdown notes</b> (Notion, Google Docs, LegendKeeper or others exported as Markdown): choose the folder or zip.</p>
  <p><b>Loreforge</b>: a backup (.json) from World settings.</p></details>`;

export function importDialog({ into = 'new' } = {}) {
  openModal(`<h2>⬆ Import a world</h2>
    <p class="muted">Bring a world in from World Anvil, Kanka, Obsidian, any Markdown notes, or a Loreforge backup. You’ll see what was found before anything is added.</p>
    <div class="row" style="gap:8px;flex-wrap:wrap"><button class="primary" id="imp-file">📄 Choose a file (.zip, .json, .md)</button><button id="imp-dir">📁 Choose a folder</button></div>
    ${HOW}<p class="small" id="imp-st"></p>
    <div class="modal-actions"><button data-a="no">Cancel</button></div>`, m => {
    m.querySelector('[data-a=no]').onclick = closeModal;
    const st = t => { m.querySelector('#imp-st').textContent = t; };
    const go2 = async files => {
      if (!files) return;
      st('Reading…');
      try {
        const fsMap = await I.readPicked(files), kind = I.detect(fsMap);
        if (!kind) return st('⚠️ Loreforge couldn’t find a world in that. Pick the export zip itself, or the folder of Markdown notes.');
        if (kind === 'loreforge') { const w = await I.importWorld(I.strFromBytes(fsMap)); closeModal(); toast('World imported'); const { openWorld } = await import('../store.js'); openWorld(w.id); go('#/'); return; }
        const pages = I.toPages(kind, fsMap);
        if (!pages.length) return st('⚠️ No pages found in that export.');
        const first = files[0], guessName = (first.webkitRelativePath || '').split('/')[0] || first.name.replace(/\.(zip|json|md)$/i, '').replace(/[-_]/g, ' ');
        closeModal(); preview(kind, pages, fsMap, guessName, into);
      } catch (e) { console.error(e); st('⚠️ ' + (e.message || e)); }
    };
    m.querySelector('#imp-file').onclick = async () => go2(await pick({ accept: '.zip,.json,.md,application/zip,application/json,text/markdown', multiple: true }));
    m.querySelector('#imp-dir').onclick = async () => go2(await pick({ webkitdirectory: true }));
  });
}

function preview(kind, pages, files, guessName, into) {
  const groups = new Map(); for (const p of pages) { if (!groups.has(p.group)) groups.set(p.group, []); groups.get(p.group).push(p); }
  const cats = Object.entries(TYPES).filter(([, t]) => t && !t.removed);
  const choice = new Map([...groups.keys()].map(g => [g, I.guessType(g)]));
  const pics = pages.filter(p => p.img).length, links = pages.reduce((n, p) => n + (p.body.match(/\[\[/g) || []).length, 0), secrets = pages.filter(p => p.secret).length;
  openModal(`<h2>⬆ ${esc(I.SOURCE[kind])}</h2>
    <p>Found <b>${pages.length}</b> page${pages.length === 1 ? '' : 's'}${pics ? `, <b>${pics}</b> with pictures` : ''}${links ? `, <b>${links}</b> links between them` : ''}${secrets ? `, <b>${secrets}</b> with private or GM-only text (kept as each entry’s GM secret)` : ''}.</p>
    <p class="muted small">Check where each group goes. Loreforge guessed from the folder or template names.</p>
    <div class="imp-groups">${[...groups].map(([g, list]) => `<div class="imp-g"><div><b>${esc(g)}</b> <span class="muted small">${list.length} · ${esc(list.slice(0, 3).map(p => p.name).join(', '))}${list.length > 3 ? '…' : ''}</span></div>
      <select data-g="${esc(g)}">${cats.map(([k, t]) => `<option value="${k}" ${choice.get(g) === k ? 'selected' : ''}>${t.icon || ''} ${esc(t.plural || t.label)}</option>`).join('')}</select></div>`).join('')}</div>
    ${W() ? `<div class="seg small" style="margin-top:12px"><button data-into="new" class="${into === 'new' ? 'on' : ''}">Make a new world</button><button data-into="here" class="${into === 'here' ? 'on' : ''}">Add to “${esc(W().name)}”</button></div>` : ''}
    <div id="imp-name" ${into === 'here' ? 'hidden' : ''}><label>New world’s name</label><input id="imp-wn" value="${esc(guessName || 'Imported world')}"></div>
    <div class="modal-actions"><button data-a="no">Cancel</button><button class="primary" data-a="ok">Import ${pages.length} page${pages.length === 1 ? '' : 's'}</button></div>`, m => {
    m.classList.add('modal-wide');
    m.querySelectorAll('[data-g]').forEach(s => s.onchange = () => choice.set(s.dataset.g, s.value));
    m.querySelectorAll('[data-into]').forEach(b => b.onclick = () => { into = b.dataset.into; m.querySelectorAll('[data-into]').forEach(x => x.classList.toggle('on', x === b)); m.querySelector('#imp-name').hidden = into === 'here'; });
    m.querySelector('[data-a=no]').onclick = closeModal;
    m.querySelector('[data-a=ok]').onclick = async () => {
      const btn = m.querySelector('[data-a=ok]'); btn.disabled = true; btn.textContent = 'Importing…';
      try {
        const r = await I.makeEntries(pages, files, { into: into === 'here' ? 'here' : 'new', worldName: m.querySelector('#imp-wn')?.value.trim(), typeOf: g => choice.get(g) });
        closeModal(); toast(`Imported ${r.count} entries into “${r.world.name}”`); go('#/entries');
      } catch (e) { console.error(e); toast('Import failed: ' + (e.message || e)); btn.disabled = false; btn.textContent = 'Import'; }
    };
  });
}

export function exportDialog() {
  openModal(`<h2>⬇ Export as Markdown</h2>
    <p>Every entry as a Markdown file in its category’s folder, with your journals, your timeline and your pictures, all in one zip. Links between entries become [[wikilinks]], so the folder opens straight in Obsidian, and any text editor can read it.</p>
    <label class="check"><input type="checkbox" id="ex-sec" checked> Include GM secrets</label>
    <label class="check"><input type="checkbox" id="ex-pic" checked> Include pictures</label>
    <p class="muted small">This is a copy for reading and moving elsewhere. To move a world between Loreforge apps, use Export backup (.json): it keeps everything, maps and calendars included.</p>
    <div class="modal-actions"><button data-a="no">Cancel</button><button class="primary" data-a="ok">⬇ Export</button></div>`, m => {
    m.querySelector('[data-a=no]').onclick = closeModal;
    m.querySelector('[data-a=ok]').onclick = async () => {
      const b = m.querySelector('[data-a=ok]'); b.disabled = true; b.textContent = 'Exporting…';
      try { const r = await I.exportMarkdown({ secrets: m.querySelector('#ex-sec').checked, pictures: m.querySelector('#ex-pic').checked });
        const a = document.createElement('a'); a.href = URL.createObjectURL(r.blob); a.download = r.name; a.click(); setTimeout(() => URL.revokeObjectURL(a.href), 4000);
        closeModal(); toast(`Exported ${r.files} files`); }
      catch (e) { console.error(e); toast('Export failed: ' + (e.message || e)); b.disabled = false; b.textContent = '⬇ Export'; }
    };
  });
}
