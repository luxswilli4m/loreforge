import { W, uid, save, getJournal, getEntry, getMap, mentionsIn, formatDate, dateKey } from '../store.js';
import { esc, md, plain, confirmDialog, editorHTML, attachEditor, go, mentionLink, typeColor, toast, openModal, closeModal, pickFile, searchDropdown, matchWords } from '../util.js';
import * as A from '../assets.js';

const CATS = ['Notes', 'Session log', 'History', 'Player handout', 'Rules'];
let catFilter = '';

export function renderList(main) {
  const w = W();
  const list = [...w.journals].filter(j => !catFilter || j.category === catFilter).sort((a, b) => b.updated - a.updated);
  main.innerHTML = `
    <div class="page-head"><h1>Journals</h1><input id="jr-find" class="page-search" placeholder="🔍 Search journals…"><span style="flex:1"></span><button class="primary" id="new">＋ New journal</button></div>
    <div class="filters"><button class="chip ${!catFilter ? 'on' : ''}" data-c="">All</button>${CATS.map(c => `<button class="chip ${catFilter === c ? 'on' : ''}" data-c="${c}">${c}</button>`).join('')}</div>
    <div class="journal-list">${list.map(j => `<a class="card" href="#/journal/${j.id}" style="display:block;text-decoration:none;color:inherit">
      <div class="row"><h3 style="margin:0">${esc(j.title)}</h3><span class="tag shrink">${esc(j.category)}</span></div>
      <p class="muted small" style="margin:4px 0 0">${esc(plain(j.body).slice(0, 180))}${plain(j.body).length > 180 ? '…' : ''}</p>${(j.media || []).length ? `<div class="jr-strip">${j.media.slice(0, 6).map(m => `<img ${A.src(m.mapId ? getMap(m.mapId)?.image : m.ref)} alt="">`).join('')}</div>` : ''}</a>`).join('')
      || `<div class="empty"><div class="big">✒️</div>Long-form writing lives here: session logs, histories, handouts. Type @ to link anything in your world.</div>`}</div>`;
  main.querySelector('#new').onclick = () => {
    const j = { id: uid(), title: 'Untitled journal', category: catFilter || 'Notes', body: '', created: Date.now(), updated: Date.now() };
    w.journals.push(j); save(); go(`#/journal/${j.id}/edit`);
  };
  main.querySelectorAll('[data-c]').forEach(b => b.onclick = () => { catFilter = b.dataset.c; renderList(main); });
  // search titles and text: the drop-down shows where the words appear
  searchDropdown(main.querySelector('#jr-find'), q => w.journals.filter(j => matchWords(j.title + ' ' + plain(j.body), q)).map(j => {
    const t = plain(j.body), i = t.toLowerCase().indexOf(q.split(/\s+/)[0]);
    return { label: j.title, icon: '✒️', sub: i >= 0 ? (i > 30 ? '…' : '') + t.slice(Math.max(0, i - 30), i + 60) : j.category, pick: () => go(`#/journal/${j.id}`) };
  }));
}

export function readHTML(j) {
  return `<span class="tag">${esc(j.category)}</span><h1 style="margin-top:6px">${esc(j.title)}</h1>
    <p class="muted small">Last edited ${new Date(j.updated).toLocaleString()}</p>
    <div class="prose">${md(j.body) || '<p class="muted">Empty.</p>'}</div>`;
}

// ---------- the two-pane journal: writing on the left, pictures, maps and the timeline on the right ----------
const LK = 'loreforge:journalPane';
// mode: full (tabs and contents), mini (an icon strip), closed (hidden, with a button to bring it back)
const pane = (() => { let p; try { p = { tab: 'media', mode: 'full', width: 380, ...JSON.parse(localStorage.getItem(LK) || '{}') }; } catch { p = { tab: 'media', mode: 'full', width: 380 }; } if (p.collapsed !== undefined) { if (p.collapsed) p.width = Math.max(p.width, 640); delete p.collapsed; } return p; })();
const TABS = [['media', '🖼️', 'Pictures & maps'], ['timeline', '⏳', 'Timeline'], ['links', '🔗', 'Linked']];
const keepPane = () => { try { localStorage.setItem(LK, JSON.stringify(pane)); } catch { /* private mode */ } };

function shell(main, j, head, leftHTML) {
  j.media = j.media || [];
  main.innerHTML = `${head}
    <div class="jr-split ${pane.mode}" id="jr" style="--jr-w:${pane.width}px">
      <div class="jr-left" id="jr-left">${leftHTML}</div>
      <aside class="jr-right card" id="jr-right"><div class="jr-resize" id="jr-resize" title="Drag to make this wider or narrower (narrow folds it to icons)"></div><div id="jr-inner"></div></aside>
      <button class="jr-open" id="jr-open" title="Show pictures, maps, the timeline and links">🖼️ Extras</button>
    </div>`;
  const right = main.querySelector('#jr-right'), inner = main.querySelector('#jr-inner'), split = main.querySelector('#jr');
  let big = null; // the picture shown large
  const touch = () => { j.updated = Date.now(); save(); };
  const linked = () => new Set([...mentionsIn(j.body)].filter(getEntry));
  function draw() {
    const count = { media: j.media.length, links: linked().size };
    const head = `<div class="jr-head"><span class="jr-ttl">Extras</span><span style="flex:1"></span><button class="icon small" data-act="mini" title="${pane.mode === 'mini' ? 'Expand' : 'Shrink to icons'}">${pane.mode === 'mini' ? '⇤' : '⇥'}</button><button class="icon small jr-x" data-act="close" title="Hide">✕</button></div>`;
    if (pane.mode === 'mini') { inner.innerHTML = head + `<div class="jr-icons">${TABS.map(([k, ic, l]) => `<button data-tab="${k}" class="${pane.tab === k ? 'on' : ''}" title="${l}${count[k] != null ? ` (${count[k]})` : ''}">${ic}${count[k] ? `<b>${count[k]}</b>` : ''}</button>`).join('')}</div>`; return; }
    const tabs = `<div class="seg small jr-tabs">${TABS.map(([k, ic, l]) => `<button data-tab="${k}" class="${pane.tab === k ? 'on' : ''}">${ic} ${l}${count[k] != null ? ` (${count[k]})` : ''}</button>`).join('')}</div>`;
    let body = '';
    if (pane.tab === 'media') {
      if (big) {
        const m = j.media.find(x => x.id === big);
        const ref = m?.mapId ? getMap(m.mapId)?.image : m?.ref;
        body = m ? `<div class="jr-big"><div class="row" style="gap:6px;margin-bottom:6px"><button class="small" data-act="back">← All pictures</button>${m.mapId ? `<a class="btn small" href="#/map/${m.mapId}">🗺️ Open the map</a>` : ''}<span style="flex:1"></span><button class="small danger" data-act="rm" data-id="${m.id}">Remove</button></div>
          <img ${A.src(ref)} alt="" class="jr-bigimg"><input data-cap="${m.id}" value="${esc(m.caption || '')}" placeholder="Caption…" class="jr-cap"></div>` : '';
      }
      if (!body) body = `<div class="row" style="gap:6px;margin-bottom:8px"><button class="small primary" data-act="upload" title="Choose a file, or paste one (Ctrl+V anywhere on the journal)">⬆ Add a picture</button><button class="small" data-act="map">🗺️ Add a map</button></div>
        ${j.media.length ? `<div class="jr-grid">${j.media.map(m => { const ref = m.mapId ? getMap(m.mapId)?.image : m.ref; return `<figure class="jr-tile" data-open="${m.id}" draggable="true" data-drag="${m.id}"><img ${A.src(ref)} alt="" loading="lazy">${m.mapId ? '<span class="jr-badge">🗺️ map</span>' : ''}<figcaption>${esc(m.caption || (m.mapId ? getMap(m.mapId)?.name || 'Map' : ''))}</figcaption></figure>`; }).join('')}</div>`
          : '<p class="muted small">Illustrations, handouts and maps that go with this journal. They show here as previews, so you never have to click away to look at them. You can also drop pictures here, or paste one anywhere on the journal.</p>'}`;
    }
    if (pane.tab === 'timeline') {
      const ids = linked(), w = W(), onlyMine = pane.onlyMine;
      const items = [...w.events.map(ev => ({ date: ev.date, title: ev.title, desc: ev.desc, ids: new Set([...mentionsIn(ev.desc), ...(ev.entryIds || [])]), href: '#/timeline' })),
        ...w.sessions.filter(x => x.date).map(x => ({ date: x.date, title: `🎲 Session ${x.number}: ${x.title}`, desc: x.recap || '', ids: mentionsIn(x.notes + ' ' + x.beats.map(b => b.text).join(' ')), href: `#/session/${x.id}` }))]
        .map(it => ({ ...it, mine: [...it.ids].some(i => ids.has(i)) })).filter(it => !onlyMine || it.mine).sort((a, b) => dateKey(a.date) - dateKey(b.date));
      body = `<label class="check"><input type="checkbox" data-act="mine" ${onlyMine ? 'checked' : ''}> Only events involving what this journal mentions</label>
        <div class="jr-tl">${items.map(it => `<a class="jr-ev ${it.mine ? 'mine' : ''}" href="${it.href}"><span class="tl-date">${esc(formatDate(it.date))}</span><b>${esc(it.title)}</b>${it.desc ? `<span class="muted small">${esc(plain(it.desc).slice(0, 110))}</span>` : ''}</a>`).join('') || '<p class="muted small">No events yet.</p>'}</div>
        <a class="btn small" href="#/timeline" style="margin-top:8px">Open the full timeline →</a>`;
    }
    if (pane.tab === 'links') {
      const ids = [...linked()];
      body = ids.length ? `<ul class="link-list">${ids.map(i => `<li><span class="type-dot" style="--tc:${typeColor(getEntry(i).type)}"></span>${mentionLink(i)}</li>`).join('')}</ul>` : '<p class="muted small">Type @ while writing to link characters, places and more.</p>';
    }
    inner.innerHTML = head + tabs + `<div class="jr-body">${body}</div>`;
  }
  async function addFiles(files) {
    let n = 0;
    for (const f of files) { if (!/^image\//.test(f.type)) continue; try { const img = await A.storeImage(f, { maxDim: 3000, quality: 0.88 }); j.media.push({ id: uid(), ref: img.ref, caption: f.name.replace(/\.[^.]+$/, '') }); n++; } catch { toast(`Couldn’t read ${f.name}`); } }
    if (n) { touch(); draw(); toast(`Added ${n} picture${n > 1 ? 's' : ''}`); }
  }
  right.addEventListener('click', async e => {
    const t = e.target.closest('[data-tab],[data-act],[data-open]'); if (!t) return;
    if (t.dataset.tab) { pane.tab = t.dataset.tab; big = null; if (pane.mode === 'mini') setMode('full'); keepPane(); draw(); return; }
    if (t.dataset.open) { big = t.dataset.open; draw(); return; }
    const a = t.dataset.act;
    if (a === 'mini') { setMode(pane.mode === 'mini' ? 'full' : 'mini'); return; }
    if (a === 'close') { setMode('closed'); return; }
    if (a === 'back') { big = null; draw(); }
    if (a === 'rm') { j.media = j.media.filter(x => x.id !== t.dataset.id); big = null; touch(); draw(); }
    if (a === 'upload') { const f = await pickFile('image/*'); if (f) addFiles([f]); }
    if (a === 'map') {
      const maps = W().maps.filter(m => m.image && !m.layerOf);
      if (!maps.length) { toast('No maps yet. Make or upload one in Maps'); return; }
      openModal(`<h2>Add a map</h2><div class="jr-mappick">${maps.map(m => `<button data-pick="${m.id}"><img ${A.src(m.image)} alt=""><span>${esc(m.name)}</span></button>`).join('')}</div><div class="modal-actions"><button data-a="no">Cancel</button></div>`, md2 => md2.addEventListener('click', ev => {
        const p = ev.target.closest('[data-pick]'); if (p) { j.media.push({ id: uid(), mapId: p.dataset.pick, caption: '' }); touch(); draw(); closeModal(); }
        if (ev.target.dataset.a === 'no') closeModal();
      }));
    }
    if (a === 'mine') { pane.onlyMine = t.checked; keepPane(); draw(); }
  });
  // pasting a picture anywhere on the journal (outside the writing) adds it to its pictures
  const onPaste = e => { if (!document.body.contains(right)) return document.removeEventListener('paste', onPaste); if (e.target.closest?.('textarea, input') || document.querySelector('.pick-pic')) return; const files = [...(e.clipboardData?.files || [])].filter(f => /^image\//.test(f.type)); if (files.length) { e.preventDefault(); addFiles(files); } };
  document.addEventListener('paste', onPaste);
  right.addEventListener('input', e => { const id = e.target.dataset.cap; if (!id) return; const m = j.media.find(x => x.id === id); if (m) { m.caption = e.target.value; touch(); } });
  right.addEventListener('dragover', e => { if ([...(e.dataTransfer?.types || [])].includes('Files')) { e.preventDefault(); right.classList.add('drop'); } });
  right.addEventListener('dragleave', () => right.classList.remove('drop'));
  right.addEventListener('drop', e => { right.classList.remove('drop'); if (e.dataTransfer?.files?.length) { e.preventDefault(); addFiles([...e.dataTransfer.files]); } });
  // reorder pictures by dragging one onto another
  let dragId = null;
  right.addEventListener('dragstart', e => { dragId = e.target.closest('[data-drag]')?.dataset.drag || null; });
  right.addEventListener('drop', e => { const on = e.target.closest('[data-drag]')?.dataset.drag; if (!dragId || !on || on === dragId) return; e.preventDefault(); const from = j.media.findIndex(x => x.id === dragId), to = j.media.findIndex(x => x.id === on); j.media.splice(to, 0, j.media.splice(from, 1)[0]); dragId = null; touch(); draw(); });
  // the side panel works like the Web's filters: drag its edge to resize (narrow folds it to icons), ⇥ shrinks it, ✕ hides it
  function setMode(m) { pane.mode = m; keepPane(); split.classList.remove('full', 'mini', 'closed'); split.classList.add(m); draw(); }
  main.querySelector('#jr-open').onclick = () => setMode('full');
  main.querySelector('#jr-resize').addEventListener('pointerdown', e => {
    e.preventDefault(); const h = e.currentTarget; h.setPointerCapture(e.pointerId);
    const r = split.getBoundingClientRect(), STRIP = 56, SNAP = 14; split.classList.add('dragging');
    const mv = ev => {
      const want = r.right - ev.clientX;
      if (pane.mode === 'mini') { if (want > STRIP + SNAP) { setMode('full'); } else return; }
      else if (want <= STRIP + SNAP) { setMode('mini'); return; }
      pane.width = Math.max(240, Math.min(r.width - 260, want)); split.style.setProperty('--jr-w', pane.width + 'px');
    };
    const up = () => { h.removeEventListener('pointermove', mv); h.removeEventListener('pointerup', up); split.classList.remove('dragging'); keepPane(); };
    h.addEventListener('pointermove', mv); h.addEventListener('pointerup', up);
  });
  draw();
  return { refresh: draw };
}

export function renderView(main, id) {
  const j = getJournal(id);
  if (!j) { main.innerHTML = `<div class="empty">Journal not found. <a href="#/journals">Back</a></div>`; return; }
  shell(main, j, `<div class="page-head"><div class="breadcrumbs" style="flex:1"><a href="#/journals">Journals</a></div>
      <a class="btn" href="#/journal/${j.id}/edit">✎ Edit</a><button class="danger" id="del">Delete</button></div>`, readHTML(j));
  main.querySelector('#del').onclick = async () => {
    if (await confirmDialog(`Delete “${j.title}”?`)) { W().journals = W().journals.filter(x => x !== j); save(); go('#/journals'); }
  };
}

export function renderEdit(main, id) {
  const j = getJournal(id);
  if (!j) { main.innerHTML = `<div class="empty">Journal not found.</div>`; return; }
  const touch = () => { j.updated = Date.now(); save(); };
  const ui = shell(main, j, `<div class="page-head"><input id="t" value="${esc(j.title)}" style="flex:1;font-size:1.6em;font-family:var(--display);font-weight:700">
      <select id="c" style="width:auto">${CATS.map(c => `<option ${c === j.category ? 'selected' : ''}>${c}</option>`).join('')}</select>
      <a class="btn primary" href="#/journal/${j.id}" style="background:var(--accent);color:var(--on-accent)">✓ Done</a></div>`,
    `<div class="prose">${editorHTML('body', j.body, 26, 'Start writing… type @ to link characters, places and more.')}</div>
    <p class="muted small">Formatting: **bold**, *italic*, # Heading, - list, > quote, ▭ text boxes and ▦ tables from the toolbar. Paste or drop pictures straight in; Tab indents. Saves automatically.</p>`);
  main.querySelector('#t').oninput = e => { j.title = e.target.value || 'Untitled journal'; touch(); };
  main.querySelector('#c').onchange = e => { j.category = e.target.value; touch(); };
  let t = 0;
  attachEditor(main.querySelector('#body'), v => { j.body = v; touch(); clearTimeout(t); t = setTimeout(() => { if (W().journals.includes(j)) ui.refresh(); }, 800); });
  main.querySelector('#body').focus();
}
