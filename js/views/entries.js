import { cultureMainHTML, placeCulturesHTML, isCulture, libraryDialog } from './cultures.js';
import { W, TYPES, recordKinds, DEFAULT_RECORDS, DEFAULT_TYPES, CORE_TYPES, defaultCategories, applyCategories, getEntry, newEntry, deleteEntry, backlinks, mentionsIn, save, uid, formatDate } from '../store.js';
import { suggestName } from '../tools/generators.js';
import { hosting, shareEntry } from '../host.js';
import { personName, placeNameIn, styleOptionsHTML, valueToStyle, nameSettings } from '../names/engine.js';
import { openBuilder } from './builder.js';
import * as A from '../assets.js';
import { parentOf, childrenOf, ancestorsOf, isDescendant, mapsFor, placeOfMap, relColor, relKindPicker, wireRelKindPicker } from '../hierarchy.js';
import { mountSheet } from './sheet.js';
import { render as codexRender, bibleView as codexBibleView, viewSeg as codexViewSeg, bindViewSeg, categoryBarHTML, bindCategoryBar } from './codex.js';
import { PLACE_KINDS, kindOf as placeKind, kindIcon } from '../places.js';
import { esc, md, typeBadge, typeColor, mentionLink, openModal, closeModal, confirmDialog, editorHTML, attachEditor, pickFile, imageToDataURL, toast, go, rerender } from '../util.js';

let listFilter = { q: '', tag: '', tagsOpen: false, tagQ: '', kind: '' };

export function renderList(main, type) {
  // journals, quests and other records only have the list view
  if (codexBibleView() === 'list' || (type && DEFAULT_RECORDS[type])) return codexRender(main, type || '');
  return renderCards(main, type);
}
export function renderCards(main, type) {
  const w = W();
  if (type && !TYPES[type]) type = '';
  const tagCount = {}; for (const e of w.entries) for (const t of e.tags) tagCount[t] = (tagCount[t] || 0) + 1;
  const allTags = Object.keys(tagCount).sort();
  main.innerHTML = `
    <div class="page-head"><h1>Encyclopaedia</h1>
      ${codexViewSeg('cards')}
      <input id="q" placeholder="Filter…" value="${esc(listFilter.q)}" style="max-width:220px">
      ${type === 'culture' ? '<button data-cult-newlib title="Ready-made cultures to start from">📚 Starter cultures</button>' : ''}<button class="primary" id="new">＋ New entry</button></div>
    ${categoryBarHTML(type || '', { ...Object.fromEntries(Object.keys(TYPES).map(k => [k, w.entries.filter(e => e.type === k).length])),
      journal: w.journals.length, quest: w.quests.length, session: w.sessions.length, map: w.maps.filter(m => !m.layerOf).length, event: w.events.length, doc: (w.library || []).length })}
    ${type === 'location' ? (() => { const ks = [...new Set(w.entries.filter(e => e.type === 'location').map(e => placeKind(e).trim()).filter(Boolean))]; const rank = k => { const i = PLACE_KINDS.findIndex(([n]) => n.toLowerCase() === k.toLowerCase()); return i < 0 ? 99 : i; }; ks.sort((a, b) => rank(a) - rank(b) || a.localeCompare(b)); if (listFilter.kind && !ks.includes(listFilter.kind)) listFilter.kind = '';
      return ks.length > 1 ? `<div class="filters kind-filters"><button class="chip ${!listFilter.kind ? 'on' : ''}" data-kind="">Every kind</button>${ks.map(k => `<button class="chip ${listFilter.kind === k ? 'on' : ''}" data-kind="${esc(k)}">${kindIcon({ fields: [{ k: 'Kind', v: k }] })} ${esc(k)} <span class="muted small">${w.entries.filter(e => e.type === 'location' && placeKind(e).trim() === k).length}</span></button>`).join('')}</div>` : ''; })() : ''}
    ${allTags.length ? `<details class="tagbar" ${listFilter.tagsOpen || listFilter.tag ? 'open' : ''}><summary><span>#</span> Tags <span class="muted small">(${allTags.length})</span>${listFilter.tag ? ` <span class="chip on small">#${esc(listFilter.tag)} ✕</span>` : ''}</summary>
      <input id="tagq" placeholder="Search tags…" value="${esc(listFilter.tagQ)}">
      <div class="filters" id="tags"></div></details>` : ''}
    <div id="list"></div>`;
  const draw = () => {
    const q = listFilter.q.toLowerCase();
    const items = w.entries
      .filter(e => !type || e.type === type)
      .filter(e => !listFilter.tag || e.tags.includes(listFilter.tag))
      .filter(e => type !== 'location' || !listFilter.kind || placeKind(e).trim() === listFilter.kind)
      .filter(e => !q || (e.name + ' ' + e.summary + ' ' + e.tags.join(' ')).toLowerCase().includes(q))
      .sort((a, b) => a.name.localeCompare(b.name));
    main.querySelector('#list').innerHTML = items.length ? `<div class="grid">${items.map(cardHTML).join('')}</div>`
      : `<div class="empty"><div class="big">${type ? TYPES[type].ih : '📚'}</div>Nothing here yet.</div>`;
  };
  const drawTags = () => {
    const el = main.querySelector('#tags'); if (!el) return;
    const tq = listFilter.tagQ.toLowerCase().replace(/^#/, '');
    const shown = allTags.filter(t => !tq || t.toLowerCase().includes(tq));
    el.innerHTML = shown.map(t => `<button class="chip ${listFilter.tag === t ? 'on' : ''}" data-tag="${esc(t)}">#${esc(t)} <span class="muted small">${tagCount[t]}</span></button>`).join('') || '<span class="muted small">No tags match.</span>';
  };
  draw(); drawTags();
  main.querySelector('#q').addEventListener('input', e => { listFilter.q = e.target.value; draw(); });
  main.querySelector('#tagq')?.addEventListener('input', e => { listFilter.tagQ = e.target.value; drawTags(); });
  main.querySelector('.tagbar')?.addEventListener('toggle', e => { listFilter.tagsOpen = e.target.open; });
  main.querySelector('.tagbar summary .chip')?.addEventListener('click', e => { e.preventDefault(); listFilter.tag = ''; renderList(main, type); });
  main.querySelector('#tags')?.addEventListener('click', e => { const b = e.target.closest('[data-tag]'); if (!b) return; listFilter.tag = listFilter.tag === b.dataset.tag ? '' : b.dataset.tag; renderList(main, type); });
  main.querySelectorAll('[data-kind]').forEach(b => b.onclick = () => { listFilter.kind = b.dataset.kind; renderList(main, type); });
  main.querySelector('#new').onclick = () => newEntryDialog(type);
  bindViewSeg(main, type);
  bindCategoryBar(main, () => renderList(main, type));
}

// ---------- the categories themselves (the master nodes of the Web) ----------
// a grid of icons that suit a fantasy world, plus room to paste or type any other emoji
const CAT_ICONS = ['🧙', '🧝', '🧛', '🧟', '🤴', '👸', '🥷', '🧚', '🏰', '🏯', '🏛️', '⛪', '🏘️', '🏙️', '🗺️', '🌍', '🪐', '🌌', '⭐', '🌙', '⚜️', '🛡️', '⚔️', '🗡️', '🏹', '🪓', '🔱', '👑', '💍', '💎', '📿', '🔮', '🪄', '🧪', '📜', '📖', '📚', '🕯️', '🗝️', '⚱️',
  '🐉', '🐲', '🦄', '🐺', '🦅', '🐍', '🕷️', '🦇', '🐙', '🦂', '🌲', '🌋', '⛰️', '🏔️', '🌊', '🔥', '⚡', '❄️', '☠️', '💀', '👁️', '🎭', '⚖️', '💰', '⚓', '⛵', '🐎', '🍺', '🎲', '🏷️', '🧭', '⏳', '🧩', '🌿', '🍄', '🌹', '🕸️', '🪦', '🗿', '🧿'];
function iconPicker(anchor, onPick, hasImg = false) {
  document.querySelector('.icon-pop')?.remove();
  const pop = document.createElement('div'); pop.className = 'icon-pop';
  pop.innerHTML = `<div class="icon-pop-grid">${CAT_ICONS.map(ic => `<button type="button" data-ic="${ic}">${ic}</button>`).join('')}</div>
    <div class="row" style="gap:6px;margin-top:8px;align-items:center"><input id="ic-own" maxlength="4" placeholder="Any emoji" style="width:90px;text-align:center"><button type="button" class="small" id="ic-use">Use it</button></div>
    <p class="muted small" style="margin:6px 0 0">Tip: on Windows press <kbd>Win</kbd> + <kbd>.</kbd> for every emoji.</p>
    <div class="row" style="gap:6px;margin-top:8px"><button type="button" class="small" id="ic-upload">🖼️ Use my own picture…</button>${hasImg ? '<button type="button" class="small" id="ic-clear">Back to an emoji</button>' : ''}</div>`;
  document.body.append(pop);
  const r = anchor.getBoundingClientRect();
  Object.assign(pop.style, { left: Math.min(innerWidth - pop.offsetWidth - 10, r.left) + 'px', top: Math.min(innerHeight - pop.offsetHeight - 10, r.bottom + 6) + 'px' });
  const close = () => { pop.remove(); document.removeEventListener('pointerdown', out, true); };
  const out = e => { if (!pop.contains(e.target) && e.target !== anchor) close(); };
  setTimeout(() => document.addEventListener('pointerdown', out, true));
  pop.addEventListener('click', e => {
    const b = e.target.closest('[data-ic]'); if (b) { onPick(b.dataset.ic); close(); }
    if (e.target.id === 'ic-upload') {
      // shrunk to a small square picture kept with the category, so it shows instantly everywhere
      pickFile('image/*').then(f => { if (!f) return; const url = URL.createObjectURL(f), im = new Image();
        im.onload = () => { const c = document.createElement('canvas'); c.width = c.height = 96; const g = c.getContext('2d'), k = Math.max(96 / im.width, 96 / im.height);
          g.drawImage(im, (96 - im.width * k) / 2, (96 - im.height * k) / 2, im.width * k, im.height * k); URL.revokeObjectURL(url); onPick(null, c.toDataURL('image/png')); close(); };
        im.onerror = () => toast('Couldn’t read that picture'); im.src = url; });
      return;
    }
    if (e.target.id === 'ic-clear') { onPick(anchor.dataset.emoji || '🏷️', null); close(); return; }
    if (e.target.id === 'ic-use') { const v = pop.querySelector('#ic-own').value.trim(); if (v) { onPick(v); close(); } }
  });
  pop.querySelector('#ic-own').addEventListener('keydown', e => { if (e.key === 'Enter') pop.querySelector('#ic-use').click(); });
}

export function categoriesDialog(onDone, { add = false, focus = '' } = {}) {
  const w = W();
  let cats = JSON.parse(JSON.stringify(Array.isArray(w.categories) && w.categories.length ? w.categories : defaultCategories()));
  const moves = {}; // removed key -> key its entries move to
  const count = k => w.entries.filter(e => e.type === k).length;
  const row = (c, i) => {
    const core = CORE_TYPES.includes(c.key), n = count(c.key);
    return `<div class="cat-row" data-i="${i}">
      <div class="cat-move"><button class="icon small" data-a="up" ${i ? '' : 'disabled'} title="Move up">▲</button><button class="icon small" data-a="down" ${i < cats.length - 1 ? '' : 'disabled'} title="Move down">▼</button></div>
      <button type="button" class="cat-icon" data-a="icon" data-emoji="${esc(c.icon)}" title="Choose an icon">${c.img ? `<img class="ic-img" src="${c.img}" alt="">` : esc(c.icon)}</button>
      <input data-f="label" value="${esc(c.label)}" placeholder="Name (one)" title="Name for one entry, e.g. Faction">
      <input data-f="plural" value="${esc(c.plural)}" placeholder="Name (many)" title="Name for the group, e.g. Factions">
      <input type="color" data-f="hex" value="${esc(c.hex || '#9aa0b4')}" title="Colour">
      <input class="cat-fields" data-f="fields" value="${esc((c.fields || []).join(', '))}" placeholder="Fields, comma separated" title="The details every new entry of this kind starts with">
      <span class="muted small cat-n">${n} ${n === 1 ? 'entry' : 'entries'}</span>
      ${core ? `<span class="muted small" title="Maps, the character sheet and the Cosmos rely on this category, so it can be renamed but not removed">🔒</span>` : `<button class="icon small danger" data-a="del" title="Remove this category">🗑️</button>`}
    </div>`;
  };
  openModal(`<h2>Categories</h2>
    <p class="muted small">These are the Encyclopaedia's categories and the master nodes of the Web — a new one shows up as a master node straight away. Click an icon to change it, rename them, recolour or reorder them, or add your own. Renaming never breaks links: entries keep their place in the web.</p>
    <div class="cat-row cat-head"><span></span><span>Icon</span><span>Name for one</span><span title="The plural, used for groups: Encyclopaedia tabs, filters and master nodes">Name for many (plural)</span><span>Colour</span><span title="See the note below">Starting fields</span><span></span><span></span></div>
    <div id="cat-list" class="cat-list"></div>
    <p class="muted small cat-note"><b>Name for one / many:</b> “Character” is used for a single entry (“New character”, the type on an entry), “Characters” for groups (Encyclopaedia tabs, the Filters panel, master nodes). <b>Starting fields:</b> the details a new entry of this category comes with, ready to fill in — e.g. every new Character starts with Race, Role, Age… You can still add or remove fields on any entry. Mostly they’re for your notes, but a few names are read by the app: a Location’s <i>Kind</i> places it in the Universe tree and on maps (Planet, Continent, Realm, Town…), and the Story Forge fills in <i>Race, Role, Age, Alignment, Status</i>. Changing this list only affects new entries.</p>
    <div class="row" style="gap:8px;margin-top:10px"><button id="cat-add">＋ Add a category</button><span style="flex:1"></span></div>
    <h4 style="margin:16px 0 4px">Other records <span class="muted small" style="font-weight:400">— also listed in the Encyclopaedia. Rename them or change their icons and colours; they can’t be removed.</span></h4>
    <div id="rec-list" class="cat-list"></div>
    <div class="row" style="gap:8px;margin-top:10px"><button id="cat-reset" class="ghost">↺ Back to the defaults</button></div>
    <div class="modal-actions"><button data-a="no">Cancel</button><button class="primary" data-a="save">Save</button></div>`, m => {
    m.classList.add('modal-wide');
    const list = m.querySelector('#cat-list');
    const draw = () => { list.innerHTML = cats.map(row).join(''); };
    // records (journals, quests…) in the same layout, minus fields and removal
    const recs = JSON.parse(JSON.stringify(w.recordKinds || {})), recNow = k => ({ ...DEFAULT_RECORDS[k], ...(recs[k] || {}) });
    const recList = m.querySelector('#rec-list');
    const drawRecs = () => { recList.innerHTML = Object.keys(DEFAULT_RECORDS).map(k => { const c = recNow(k); return `<div class="cat-row rec-row" data-rk="${k}"><span></span>
      <button type="button" class="cat-icon" data-a="ricon" data-emoji="${esc(c.icon)}" title="Choose an icon">${c.img ? `<img class="ic-img" src="${c.img}" alt="">` : esc(c.icon)}</button>
      <input data-r="label" value="${esc(c.label)}" title="Name for one"><input data-r="plural" value="${esc(c.plural)}" title="Name for many (plural)">
      <input type="color" data-r="hex" value="${esc(c.hex)}" title="Colour"><span class="muted small">Built in</span><span></span><span class="muted small" title="Built in, so it can be renamed but not removed">🔒</span></div>`; }).join(''); };
    drawRecs();
    recList.addEventListener('input', e => { const r = e.target.closest('[data-rk]'), f = e.target.dataset.r; if (!r || !f) return; (recs[r.dataset.rk] = recs[r.dataset.rk] || {})[f] = e.target.value; });
    recList.addEventListener('click', e => { const b = e.target.closest('[data-a=ricon]'); if (!b) return; const k = b.closest('[data-rk]').dataset.rk;
      iconPicker(b, (ic, img) => { const r = recs[k] = recs[k] || {}; if (img) r.img = img; else { r.icon = ic; delete r.img; } b.innerHTML = img ? `<img class="ic-img" src="${img}" alt="">` : esc(ic); }, !!recNow(k).img); });
    m._saveRecs = () => { w.recordKinds = recs; };
    draw();
    // opened from a category's menu: start on that row, or with a fresh row ready to fill in
    if (add) setTimeout(() => m.querySelector('#cat-add').click());
    else if (focus && DEFAULT_RECORDS[focus]) { const r = m.querySelector(`[data-rk="${focus}"]`); if (r) { r.classList.add('cat-focus'); r.scrollIntoView({ block: 'center' }); r.querySelector('[data-r=label]')?.select(); } }
    else if (focus) { const i = cats.findIndex(c => c.key === focus); const r = list.children[i]; if (r) { r.classList.add('cat-focus'); r.scrollIntoView({ block: 'center' }); r.querySelector('[data-f=label]')?.select(); } }
    list.addEventListener('input', e => { const r = e.target.closest('.cat-row'), f = e.target.dataset.f; if (!r || !f) return; const c = cats[+r.dataset.i]; c[f] = f === 'fields' ? e.target.value.split(',').map(x => x.trim()).filter(Boolean) : e.target.value; });
    list.addEventListener('click', e => {
      const b = e.target.closest('[data-a]'), r = e.target.closest('.cat-row'); if (!b || !r) return;
      const i = +r.dataset.i, a = b.dataset.a;
      if (a === 'icon') { iconPicker(b, (ic, img) => { if (img) cats[i].img = img; else { cats[i].icon = ic; delete cats[i].img; } b.innerHTML = img ? `<img class="ic-img" src="${img}" alt="">` : esc(ic); }, !!cats[i].img); return; }
      if (a === 'up' || a === 'down') { const j = a === 'up' ? i - 1 : i + 1; [cats[i], cats[j]] = [cats[j], cats[i]]; draw(); }
      if (a === 'del') {
        const c = cats[i], n = count(c.key);
        if (!n) { cats.splice(i, 1); draw(); return; }
        const others = cats.filter(x => x.key !== c.key);
        r.outerHTML = `<div class="cat-row cat-del" data-i="${i}"><span>Remove <b>${esc(c.icon)} ${esc(c.plural)}</b>? Its ${n} ${n === 1 ? 'entry moves' : 'entries move'} to</span>
          <select data-to>${others.map(o => `<option value="${o.key}">${esc(o.icon)} ${esc(o.plural)}</option>`).join('')}</select>
          <button class="small danger" data-a="confirm">Remove</button><button class="small" data-a="keep">Keep it</button></div>`;
      }
      if (a === 'confirm') { const to = r.querySelector('[data-to]').value; moves[cats[i].key] = to; cats.splice(i, 1); draw(); }
      if (a === 'keep') draw();
    });
    m.querySelector('#cat-add').onclick = () => { cats.push({ key: 'c_' + uid(), label: 'New category', plural: 'New category', icon: '🏷️', hex: '#8fb0a8', fields: [] }); draw(); list.lastElementChild?.querySelector('[data-f=label]')?.select(); };
    m.querySelector('#cat-reset').onclick = () => {
      // keep any custom categories that still have entries, so nothing goes missing
      cats = [...defaultCategories(), ...cats.filter(c => !DEFAULT_TYPES[c.key] && count(c.key))]; draw();
    };
    m.addEventListener('click', e => {
      const a = e.target.dataset.a; if (a !== 'no' && a !== 'save') return;
      if (a === 'save') {
        for (const c of cats) { c.label = (c.label || '').trim() || 'Untitled'; c.plural = (c.plural || '').trim() || c.label; c.icon = (c.icon || '').trim() || '🏷️'; }
        // entries of removed categories move where you said (following the chain if their new home was removed too)
        const dest = k => { for (let i = 0; i < 10 && moves[k]; i++) k = moves[k]; return k; };
        for (const e of w.entries) if (moves[e.type]) e.type = dest(e.type);
        w.categories = cats; m._saveRecs?.(); applyCategories(w); save(); toast('Categories saved');
      }
      document.querySelector('.icon-pop')?.remove(); closeModal(); if (a === 'save') onDone?.();
    });
  });
}

function cardHTML(e) {
  return `<a class="card entry-card" href="#/entry/${e.id}" style="--tc:${typeColor(e.type)};text-decoration:none;color:inherit">
    ${e.image ? `<img class="thumb" ${A.src(e.image)} alt="">` : ''}
    ${typeBadge(e.type)}<h3>${esc(e.name)}</h3><p>${esc(e.summary)}</p>
    ${e.tags.length ? `<div style="margin-top:6px">${e.tags.map(t => `<span class="tag">#${esc(t)}</span>`).join('')}</div>` : ''}
  </a>`;
}

export function newEntryDialog(type = 'character', after) {
  openModal(`<h2>New entry</h2>
    <label>Name</label><div class="row"><input id="n" autofocus placeholder="e.g. Captain Mira Vex"><button class="shrink" id="sugg" title="Suggest a name">🎲</button></div>
    <label>Type</label>
    <div class="filters">${Object.entries(TYPES).map(([k, t]) => `<button class="chip ${k === (type || 'character') ? 'on' : ''}" style="--tc:${t.color}" data-t="${k}">${t.ih} ${t.label}</button>`).join('')}</div>
    <label class="row ne-style" style="gap:6px;margin-top:8px;font-weight:400;flex-wrap:wrap">🎲 names in the style of <select id="nstyle" style="width:auto;max-width:260px">${styleOptionsHTML(W().settings.lastNameStyle || 'any')}</select>
      <label class="check" style="margin:0"><input type="checkbox" id="nrare" ${nameSettings().preferRare ? 'checked' : ''}> rarer</label></label>
    <p class="small ne-builder ${type === 'character' || !type ? '' : 'hidden'}" style="margin:6px 0 0">Or roll a whole person, looks, wants and secrets included: <button class="small" data-a="builder">🧙 Character builder</button></p>
    <p class="muted small new-cult-lib ${type === 'culture' ? '' : 'hidden'}">Or start from a ready-made culture: <button class="small" data-a="lib">📚 Starter cultures</button></p>
    <div class="modal-actions"><button data-a="no">Cancel</button><button class="primary" data-a="yes">Create</button></div>`, m => {
    let t = type || 'character';
    m.addEventListener('click', e => {
      const b = e.target.closest('[data-t]');
      if (b) { t = b.dataset.t; m.querySelectorAll('[data-t]').forEach(x => x.classList.toggle('on', x === b)); m.querySelector('.new-cult-lib')?.classList.toggle('hidden', t !== 'culture'); m.querySelector('.ne-builder')?.classList.toggle('hidden', t !== 'character'); }
      const a = e.target.dataset.a;
      if (a === 'lib') { closeModal(); libraryDialog(); return; }
      if (a === 'builder') { const nm = m.querySelector('#n').value.trim(); closeModal(); openBuilder({ name: nm || undefined, onDone: after }); return; }
      if (a === 'no') closeModal();
      if (a === 'yes') create();
    });
    const create = () => {
      const name = m.querySelector('#n').value.trim();
      if (!name) return m.querySelector('#n').focus();
      const ent = newEntry(t, name);
      closeModal();
      if (after) after(ent); else go(`#/entry/${ent.id}/edit`);
    };
    m.querySelector('#n').addEventListener('keydown', e => { if (e.key === 'Enter') create(); });
    // one name engine for every 🎲: people and creatures get a person's name, places a place name, the rest the classic suggestions
    const used = new Set();
    m.querySelector('#nstyle').onchange = e => { W().settings.lastNameStyle = e.target.value; save(); };
    m.querySelector('#sugg').onclick = () => {
      const style = valueToStyle(m.querySelector('#nstyle').value), ns = nameSettings(), rare = m.querySelector('#nrare').checked;
      const rarity = rare ? Math.max(0.5, ns.rarity) : ns.rarity * 0.4;
      let v = '';
      if (t === 'character' || t === 'creature') { const n = personName({ style, gender: ns.gender, rarity, used }); used.add(n.given.toLowerCase()); v = n.full; }
      else if (t === 'location') v = placeNameIn(style, null, { rarity, used });
      else v = suggestName(t);
      m.querySelector('#n').value = v; m.querySelector('#n').focus();
    };
  });
}

export function readHTML(e, compact = false) {
  const w = W();
  const rels = w.relations.filter(r => r.from === e.id || r.to === e.id);
  const back = backlinks(e.id);
  const outs = [...mentionsIn(e.body + ' ' + e.summary)].filter(id => id !== e.id && getEntry(id));
  const pins = w.maps.flatMap(m => m.pins.filter(p => p.entryId === e.id).map(p => ({ m, p })));
  const fields = e.fields.filter(f => f.v);
  const kindHref = { quest: x => `#/quest/${x.id}`, entry: x => `#/entry/${x.id}`, session: x => `#/session/${x.id}`, journal: x => `#/journal/${x.id}`, event: () => '#/timeline', shot: x => `#/gallery/${x.mapId}?shot=${x.id}` };
  const kindName = { quest: x => `Quest: ${x.title}`, entry: x => x.name, session: x => `Session ${x.number}: ${x.title}`, journal: x => x.title, event: x => `${x.title} (${formatDate(x.date)})`, shot: x => `📸 ${x.name} (${x.mapName})` };
  return `
  <div class="entry-layout">
    <div>
      ${e.image ? `<img class="entry-hero" ${A.src(e.image)} alt="">` : ''}
      ${typeBadge(e.type)}
      ${ancestorsOf(e).length ? `<div class="place-trail">${ancestorsOf(e).map(a => `<a href="#/entry/${a.id}">${TYPES[a.type]?.ih || ''} ${esc(a.name)}</a>`).join(' <span>›</span> ')} <span>›</span></div>` : ''}
      <h1 style="margin-top:4px">${esc(e.name)}</h1>
      ${e.summary ? `<p class="muted" style="font-size:1.1em;font-style:italic">${md(e.summary).replace(/^<p>|<\/p>$/g, '')}</p>` : ''}
      <div class="prose">${md(e.body) || (isCulture(e) ? '' : '<p class="muted">No description yet.</p>')}</div>
      ${cultureMainHTML(e, compact)}
      ${e.secret ? `<div class="secret"><div class="secret-label">🔒 GM secrets — hidden from wiki export</div><div class="prose">${md(e.secret)}</div></div>` : ''}
    </div>
    <div>
      ${placeCulturesHTML(e, compact)}
      ${fields.length ? `<div class="card side-box"><h4>Details</h4><table class="fields-table">${fields.map(f => `<tr><td>${esc(f.k)}</td><td>${md(f.v).replace(/^<p>|<\/p>$/g, '')}</td></tr>`).join('')}</table></div>` : ''}
      ${e.tags.length ? `<div class="card side-box"><h4>Tags</h4>${e.tags.map(t => `<span class="tag">#${esc(t)}</span>`).join('')}</div>` : ''}
      <div class="card side-box"><h4>Relationships</h4>
        ${rels.length ? `<ul class="link-list">${rels.map(r => {
          const other = r.from === e.id ? r.to : r.from;
          const label = r.from === e.id ? r.label : (r.label ? `${r.label} (of this)` : '');
          return `<li style="align-items:flex-start"><span class="type-dot" style="--tc:${typeColor(getEntry(other)?.type)};margin-top:8px"></span><div style="flex:1">${label ? `<div class="rel-label" style="color:${relColor(r)}">${esc(label)}</div>` : ''}${mentionLink(other, '?')}</div>
            ${compact ? '' : `<button class="icon small" data-delrel="${r.id}" title="Remove">✕</button>`}</li>`;
        }).join('')}</ul>` : '<p class="muted small" style="margin:0">None yet.</p>'}
        ${compact ? '' : '<button class="small" id="addrel" style="margin-top:8px">＋ Add relationship</button>'}
      </div>
      ${outs.length ? `<div class="card side-box"><h4>Links to</h4><ul class="link-list">${outs.map(id => `<li><span class="type-dot" style="--tc:${typeColor(getEntry(id).type)}"></span>${mentionLink(id)}</li>`).join('')}</ul></div>` : ''}
      ${back.length ? `<div class="card side-box"><h4>Mentioned in</h4><ul class="link-list">${back.map(b => `<li><a href="${kindHref[b.kind](b.item)}">${esc(kindName[b.kind](b.item))}</a><span class="muted small">${b.kind}</span></li>`).join('')}</ul></div>` : ''}
      ${(() => { const kids = isCulture(e) ? [] : childrenOf(e.id).sort((a, b) => a.name.localeCompare(b.name)); return kids.length ? `<div class="card side-box"><h4>Places inside (${kids.length})</h4><ul class="link-list">${kids.slice(0, 40).map(k => `<li><span class="type-dot" style="--tc:${typeColor(k.type)}"></span><a href="#/entry/${k.id}">${esc(k.name)}</a>${childrenOf(k.id).length ? `<span class="muted small">${childrenOf(k.id).length} inside</span>` : ''}</li>`).join('')}</ul>${kids.length > 40 ? `<p class="small muted">…and ${kids.length - 40} more</p>` : ''}</div>` : ''; })()}
      ${(() => { const own = [...new Set(mapsFor(e).own)].map(id => W().maps.find(m => m.id === id)).filter(m => m && !m.layerOf); const placey = e.type === 'location' || e.type === 'faction';
        return own.length || placey || e.image ? `<div class="card side-box"><h4>Maps of ${esc(e.name)}</h4>${own.length ? `<ul class="link-list">${own.map(m => `<li><a href="#/map/${m.id}">🗺️ ${esc(m.name)}</a>${m.layers?.fill ? '<span class="muted small">traced</span>' : ''}</li>`).join('')}</ul>` : '<p class="small muted" style="margin:0 0 6px">No maps yet. Upload one to pin places on it, or trace it into a map you can edit.</p>'}
          <div class="row" style="gap:6px;flex-wrap:wrap;margin-top:6px"><button class="small" id="e-upmap">⬆ Upload a map</button>${e.image ? '<button class="small" id="e-picmap" title="Open this entry’s picture on the map page, where you can pin it and trace it">🗺️ Use the picture as a map</button>' : ''}</div></div>` : ''; })()}
      ${pins.length ? `<div class="card side-box"><h4>On maps</h4><ul class="link-list">${pins.map(({ m, p }) => `<li><a href="#/map/${m.id}?pin=${p.id}">📍 ${esc(m.name)}</a></li>`).join('')}</ul></div>` : ''}
    </div>
  </div>`;
}

export function renderView(main, id) {
  const e = getEntry(id);
  if (!e) { main.innerHTML = `<div class="empty"><div class="big">❓</div>Entry not found. <a href="#/entries">Back to Encyclopaedia</a></div>`; return; }
  const hasSheet = e.type === 'character' || e.type === 'creature';
  main.innerHTML = `
    <div class="page-head"><div class="breadcrumbs" style="flex:1"><a href="#/entries">Encyclopaedia</a> › <a href="#/entries/${e.type}">${TYPES[e.type]?.plural}</a></div>
      <button id="fav" title="${e.fav ? 'Unpin from sidebar' : 'Pin to sidebar'}" class="${e.fav ? 'active' : ''}">${e.fav ? '⭐ Pinned' : '☆ Pin'}</button>
      ${e.type === 'location' ? `<a class="btn" href="#/forge?loc=${e.id}&kind=bounty" title="Generate a bounty, quest or rumours set here">🔮 Forge a story here</a>` : ''}
      ${e.type === 'location' ? `<button id="e-wholives" title="Roll someone who lives here, in this place’s cultures and faiths">🧙 Who lives here?</button>` : ''}
      ${hasSheet ? `<a class="btn" href="#/combat?add=${e.id}">⚔️ Add to combat</a>` : ''}
      ${hosting() ? `<button id="e-show" title="Show this entry to the players at your table (never its GM secret)">📤 Show players</button>` : ''}
      <a class="btn" href="#/graph?focus=${e.id}">🕸️ Web</a>
      <a class="btn primary" href="#/entry/${e.id}/edit" style="background:var(--accent);color:var(--on-accent)">✎ Edit</a>
      <button class="danger" id="del">Delete</button></div>
    ${hasSheet ? `<div class="entry-split"><div class="es-story">${readHTML(e)}</div><div class="es-sheet" id="es-sheet"></div></div>` : readHTML(e)}`;
  const stopSheet = hasSheet ? mountSheet(main.querySelector('#es-sheet'), e, { hideName: true }) : null;
  main.querySelector('#del').onclick = async () => {
    if (await confirmDialog(`Delete “${e.name}”? Links to it elsewhere will show as broken.`)) { deleteEntry(e.id); go(`#/entries/${e.type}`); }
  };
  main.querySelector('#addrel').onclick = () => relationDialog(e);
  main.querySelector('#e-show')?.addEventListener('click', async () => { await shareEntry(e.id); toast(`Showing “${e.name}” to your players`); });
  main.querySelector('#e-wholives')?.addEventListener('click', () => openBuilder({ depth: 'quick', homeId: e.id, title: `Who lives in ${e.name}?` }));
  // maps of this place: upload one, or turn the entry's own picture into one (then pin it, trace it…)
  const upMap = main.querySelector('#e-upmap');
  if (upMap) upMap.onclick = async () => { const { newMapDialog } = await import('./maps.js'); const m = await newMapDialog('', null, e.name); if (!m) return; m.placeId = e.id; save(); go(`#/map/${m.id}`); };
  const picMap = main.querySelector('#e-picmap');
  if (picMap) picMap.onclick = async () => {
    const src = await A.url(e.image); if (!src) return toast('Couldn’t read the picture');
    const im = await new Promise((res, rej) => { const i = new Image(); i.onload = () => res(i); i.onerror = rej; i.src = src; }).catch(() => null);
    if (!im) return toast('Couldn’t read the picture');
    const ref = A.isAsset(e.image) ? e.image : (await A.storeImage(src, { maxDim: 4096, quality: 0.9 })).ref;
    const m = { id: uid(), name: e.name, image: ref, w: im.naturalWidth, h: im.naturalHeight, parentId: '', placeId: e.id, scale: { pxPerUnit: 0, unit: (W().settings?.units || 'metric') === 'metric' ? 'km' : 'miles' }, pins: [] };
    W().maps.push(m); save(); toast('Map made from the picture — pin places on it, or trace it'); go(`#/map/${m.id}`);
  };
  main.querySelector('#fav').onclick = () => { e.fav = !e.fav; save(); rerender(); };
  main.querySelectorAll('[data-delrel]').forEach(b => b.onclick = () => {
    W().relations = W().relations.filter(r => r.id !== b.dataset.delrel); save(); rerender();
  });
  return () => stopSheet?.();
}

export function relationDialog(e, onDone) {
  const others = W().entries.filter(x => x.id !== e.id).sort((a, b) => a.name.localeCompare(b.name));
  if (!others.length) return toast('Create another entry first');
  openModal(`<h2>New relationship</h2>
    <p class="muted small">How is <b>${esc(e.name)}</b> connected to something else?</p>
    <div class="row"><div><label>${esc(e.name)} is…</label><input id="lab" list="rel-sugg" placeholder="e.g. ally of, rules, sister of" autofocus>
      <datalist id="rel-sugg">${['ally of', 'enemy of', 'member of', 'leader of', 'rules', 'lives in', 'parent of', 'child of', 'sibling of', 'married to', 'in love with', 'hunts', 'rival of', 'owns', 'serves', 'worships', 'created'].map(s => `<option value="${s}">`).join('')}</datalist></div>
    <div><label>…this entry</label><select id="to">${others.map(o => `<option value="${o.id}">${esc(o.name)} (${TYPES[o.type]?.label})</option>`).join('')}</select></div></div>
    <label>Kind (sets its colour in the Web)</label>${relKindPicker('')}
    <div class="modal-actions"><button data-a="no">Cancel</button><button class="primary" data-a="yes">Add</button></div>`, m => {
    let kind = '';
    wireRelKindPicker(m, k => kind = k);
    m.addEventListener('click', ev => {
      const a = ev.target.dataset.a;
      if (a === 'no') closeModal();
      if (a === 'yes') {
        W().relations.push({ id: uid(), from: e.id, to: m.querySelector('#to').value, label: m.querySelector('#lab').value.trim(), ...(kind ? { kind } : {}) });
        save(); closeModal(); (onDone || rerender)();
      }
    });
  });
}

export function renderEdit(main, id) {
  const e = getEntry(id);
  if (!e) { main.innerHTML = `<div class="empty">Entry not found.</div>`; return; }
  const touch = () => { e.updated = Date.now(); save(); };
  main.innerHTML = `
    <div class="page-head"><h1>Editing</h1><span class="muted small">Saves automatically</span>
      <a class="btn primary" href="#/entry/${e.id}" style="background:var(--accent);color:var(--on-accent)">✓ Done</a></div>
    <div class="entry-layout">
      <div>
        <label>Name</label><input id="name" value="${esc(e.name)}" style="font-size:1.3em;font-family:var(--display);font-weight:700">
        <label>One-line summary</label><input id="summary" value="${esc(e.summary)}" placeholder="Shown on cards and in previews">
        <label>Description</label>${editorHTML('body', e.body, 16)}
        <label>🔒 GM secrets (never included in the wiki export)</label>${editorHTML('secret', e.secret, 5, 'Hidden motives, twists, stat blocks… type @ to link')}
      </div>
      <div>
        <div class="card side-box">
          <h4>Type</h4>
          <select id="type">${Object.entries(TYPES).map(([k, t]) => `<option value="${k}" ${k === e.type ? 'selected' : ''}>${t.icon} ${t.label}</option>`).join('')}</select>
        </div>
        <div class="card side-box">
          <h4>Part of</h4>
          <p class="small muted" style="margin:0 0 6px">The place (or planet, realm…) this sits inside. It becomes a sub-node of it in the Web.</p>
          <select id="parent"><option value="">— nothing —</option>${Object.entries(TYPES).filter(([k]) => k !== 'character').map(([k, t]) => {
            const opts = W().entries.filter(x => x.type === k && x.id !== e.id && !isDescendant(x.id, e.id)).sort((a, b) => a.name.localeCompare(b.name));
            return opts.length ? `<optgroup label="${t.plural}">${opts.map(x => `<option value="${x.id}" ${x.id === e.parentId ? 'selected' : ''}>${esc(x.name)}</option>`).join('')}</optgroup>` : '';
          }).join('')}</select>
          ${!e.parentId && parentOf(e) ? `<p class="small muted" style="margin:6px 0 0">Inside <b>${esc(getEntry(parentOf(e)).name)}</b> because of its map.</p>` : ''}
        </div>
        <div class="card side-box">
          <h4>Image</h4>
          ${e.image ? `<img ${A.src(e.image)} style="width:100%;border-radius:8px;margin-bottom:8px">` : ''}
          <div class="row"><button id="img">${e.image ? 'Replace' : '⬆ Upload'}</button>${e.image ? '<button id="noimg" class="danger">Remove</button>' : ''}</div>
        </div>
        <div class="card side-box">
          <h4>Details</h4>
          <div id="fields">${e.fields.map((f, i) => `<div class="field-row"><input data-fk="${i}" value="${esc(f.k)}" placeholder="Field"><input data-fv="${i}" value="${esc(f.v)}" placeholder="Value"><button class="icon" data-fdel="${i}">✕</button></div>`).join('')}</div>
          <button class="small" id="addf">＋ Field</button>
        </div>
        <div class="card side-box">
          <h4>Tags</h4>
          <input id="tags" value="${esc(e.tags.join(', '))}" placeholder="comma, separated">
        </div>
      </div>
    </div>`;
  const $m = s => main.querySelector(s);
  $m('#name').addEventListener('input', ev => { e.name = ev.target.value || 'Untitled'; touch(); });
  $m('#summary').addEventListener('input', ev => { e.summary = ev.target.value; touch(); });
  $m('#type').addEventListener('change', ev => {
    e.type = ev.target.value;
    // add the new type's default fields if missing
    for (const k of TYPES[e.type].fields) if (!e.fields.some(f => f.k === k)) e.fields.push({ k, v: '' });
    touch(); renderEdit(main, id);
  });
  $m('#parent').addEventListener('change', ev => { e.parentId = ev.target.value; touch(); renderEdit(main, id); });
  $m('#tags').addEventListener('input', ev => { e.tags = ev.target.value.split(',').map(s => s.trim().replace(/^#/, '')).filter(Boolean); touch(); });
  attachEditor($m('#body'), v => { e.body = v; touch(); });
  attachEditor($m('#secret'), v => { e.secret = v; touch(); });
  $m('#fields').addEventListener('input', ev => {
    const t = ev.target;
    if (t.dataset.fk) e.fields[+t.dataset.fk].k = t.value;
    if (t.dataset.fv) e.fields[+t.dataset.fv].v = t.value;
    touch();
  });
  $m('#fields').addEventListener('click', ev => {
    const d = ev.target.closest('[data-fdel]');
    if (d) { e.fields.splice(+d.dataset.fdel, 1); touch(); renderEdit(main, id); }
  });
  $m('#addf').onclick = () => { e.fields.push({ k: '', v: '' }); touch(); renderEdit(main, id); main.querySelector('#fields .field-row:last-child input')?.focus(); };
  $m('#img').onclick = async () => {
    const f = await pickFile('image/*'); if (!f) return;
    try { e.image = (await A.storeImage(f, { maxDim: 1200 })).ref; touch(); renderEdit(main, id); } catch { toast('Could not read that image'); }
  };
  const noimg = $m('#noimg'); if (noimg) noimg.onclick = () => { e.image = ''; touch(); renderEdit(main, id); };
}

// ---------- one category at a time: the menu you get by right-clicking a category anywhere ----------
function setCategory(key, patch) {
  const w = W();
  if (DEFAULT_RECORDS[key]) { const rk = w.recordKinds = w.recordKinds || {}; const c = rk[key] = { ...(rk[key] || {}), ...patch }; for (const k of Object.keys(patch)) if (patch[k] == null) delete c[k]; save(); return; }
  const cats = JSON.parse(JSON.stringify(Array.isArray(w.categories) && w.categories.length ? w.categories : defaultCategories()));
  const c = cats.find(x => x.key === key); if (!c) return;
  Object.assign(c, patch); for (const k of Object.keys(patch)) if (patch[k] == null) delete c[k];
  w.categories = cats; applyCategories(w); save();
}
// the edit part of a category's menu, shared by every place a category can be right-clicked (Encyclopaedia, Overview, Web)
export function categoryEditItems(key, x, y, anchor, onDone, promptDialog) {
  const rec = DEFAULT_RECORDS[key] ? recordKinds()[key] : null, t = rec || TYPES[key]; if (!t) return [];
  return [
    { icon: '😀', label: 'Change icon…', action: () => iconPicker(anchor, (ic, img) => { setCategory(key, img ? { img } : { icon: ic, img: null }); onDone?.(); }, !!t.img) },
    { icon: '✎', label: 'Rename…', action: async () => {
      const one = await promptDialog('Name for one (e.g. Faction)', t.label); if (one == null) return;
      const many = await promptDialog('Name for many — the plural (e.g. Factions)', t.plural === t.label ? one : (one && t.plural === t.label + 's' ? one + 's' : t.plural)); if (many == null) return;
      setCategory(key, { label: one.trim() || t.label, plural: many.trim() || one.trim() || t.plural }); onDone?.();
    } },
    { icon: '🎨', label: 'Change colour…', action: () => { const inp = document.createElement('input'); inp.type = 'color'; inp.value = t.hex; inp.style.cssText = `position:fixed;left:${x}px;top:${y}px;opacity:0`; document.body.append(inp); inp.oninput = () => { setCategory(key, { hex: inp.value }); }; inp.onchange = () => { inp.remove(); onDone?.(); }; inp.click(); } },
    { icon: '🏷️', label: 'Edit all categories…', action: () => categoriesDialog(onDone, { focus: key }) },
    { icon: '＋', label: 'Add a new category…', action: () => categoriesDialog(onDone, { add: true }) },
  ];
}
export function categoryMenu(ev, key, onDone) {
  ev.preventDefault();
  const rec = DEFAULT_RECORDS[key] ? recordKinds()[key] : null;
  const t = rec || TYPES[key]; if (!t) return;
  const anchor = ev.target.closest('a,button,div') || ev.target;
  const x = ev.clientX, y = ev.clientY;
  import('../util.js').then(({ contextMenu, promptDialog }) => contextMenu(x, y, [
    { header: t.plural, headIcon: t.ih },
    { icon: '📚', label: `Show ${t.plural}`, action: () => go(`#/entries/${key}`) },
    ...(rec ? [{ icon: '↗', label: `Open the ${t.plural} page`, action: () => go(rec.href) }] : [{ icon: '＋', label: `New ${t.label.toLowerCase()}…`, action: () => newEntryDialog(key) }]),
    '-',
    ...categoryEditItems(key, x, y, anchor, onDone, promptDialog),
  ]));
}
export const addCategory = onDone => categoriesDialog(onDone, { add: true });
