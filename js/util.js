import { TYPES, getEntry, W, newEntry, MENTION_RE } from './store.js';

export const $ = (sel, root = document) => root.querySelector(sel);
export const $$ = (sel, root = document) => [...root.querySelectorAll(sel)];

export function esc(s) {
  return String(s ?? '').replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
}

export function typeColor(type) { return TYPES[type]?.color || 'var(--accent)'; }

export function typeBadge(type) {
  const t = TYPES[type] || TYPES.lore;
  return `<span class="type-badge" style="--tc:${t.color}"><span class="type-dot"></span>${t.label}</span>`;
}

export function mentionLink(id, fallbackName) {
  const e = getEntry(id);
  if (!e) return `<span class="mention broken" title="Deleted entry">${esc(fallbackName)}</span>`;
  return `<a class="mention" data-entry="${e.id}" style="--tc:${typeColor(e.type)}" href="#/entry/${e.id}">${esc(e.name)}</a>`;
}

// a picture in the text: one of the world's own (asset:…) loads like every other picture; a web address shows as is
const PIXEL_GIF = 'data:image/gif;base64,R0lGODlhAQABAIAAAAAAAP///yH5BAEAAAAALAAAAAABAAEAAAIBRAA7';
function imgTag(src, alt = '') { src = String(src); if (src.startsWith('asset:')) return `<img class="md-img" data-asset="${esc(src.slice(6))}" src="${PIXEL_GIF}" alt="${esc(alt)}">`; return /^(https?:|data:image\/)/.test(src) ? `<img class="md-img" src="${esc(src)}" alt="${esc(alt)}" loading="lazy">` : ''; }
function inline(text) {
  let s = esc(text);
  s = s.replace(/!\[([^\]]*)\]\(([^)\s]+)\)/g, (_, alt, src) => imgTag(src.replace(/&amp;/g, '&'), alt));
  s = s.replace(/(^|[^!@])\[([^\]]+)\]\((https?:[^)\s]+)\)/g, (_, pre, t, u) => `${pre}<a href="${u}" target="_blank" rel="noopener">${t}</a>`);
  s = s.replace(/@\[([^\]]+)\]\(([a-z0-9]+)\)/g, (_, name, id) => mentionLink(id, name));
  s = s.replace(/\*\*(.+?)\*\*/g, '<strong>$1</strong>');
  s = s.replace(/(^|[^*])\*(?!\s)(.+?)\*(?!\*)/g, '$1<em>$2</em>');
  s = s.replace(/~~(.+?)~~/g, '<del>$1</del>');
  return s;
}

// Minimal markdown: headings, quotes, lists, rules, paragraphs, bold/italic, @mentions
export function md(src) {
  if (!src) return '';
  const lines = String(src).replace(/\r/g, '').split('\n');
  let html = '', para = [], list = null;
  // a line indented with Tab keeps its indent when read
  const flushPara = () => { if (para.length) { html += `<p>${para.map(l => inline(l.replace(/^\t+/, t => '\u2003\u2003'.repeat(t.length)))).join('<br>')}</p>`; para = []; } };
  const flushList = () => { if (list) { html += `</${list}>`; list = null; } };
  for (let li = 0; li < lines.length; li++) {
    const raw = lines[li], line = raw.trimEnd();
    let m;
    if (!line.trim()) { flushPara(); flushList(); continue; }
    // a text box: :::box Title … :::
    if ((m = line.match(/^:::\s*(?:box|note|read|aside)?\s*(.*)$/i)) && lines.slice(li + 1).some(l => /^:::\s*$/.test(l.trim()))) {
      flushPara(); flushList(); const title = m[1] || '', inner = [];
      for (li++; li < lines.length && !/^:::\s*$/.test(lines[li].trim()); li++) inner.push(lines[li]);
      html += `<div class="md-box">${title ? `<div class="md-box-t">${inline(title)}</div>` : ''}${md(inner.join('\n'))}</div>`; continue;
    }
    // a table: lines starting with |
    if (/^\s*\|/.test(line)) {
      flushPara(); flushList(); const rows = [];
      for (; li < lines.length && /^\s*\|/.test(lines[li]); li++) rows.push(lines[li].trim().replace(/^\||\|$/g, '').split('|').map(c => c.trim()));
      li--;
      const isSep = r => r.every(c => /^:?-{2,}:?$/.test(c)), head = rows.length > 1 && isSep(rows[1]) ? rows[0] : null, body = rows.filter((r, i) => !isSep(r) && !(head && i === 0));
      html += `<div class="md-table"><table>${head ? `<thead><tr>${head.map(c => `<th>${inline(c)}</th>`).join('')}</tr></thead>` : ''}<tbody>${body.map(r => `<tr>${r.map(c => `<td>${inline(c)}</td>`).join('')}</tr>`).join('')}</tbody></table></div>`; continue;
    }
    // a picture on its own line
    if ((m = line.match(/^!\[([^\]]*)\]\(([^)\s]+)\)$/))) { flushPara(); flushList(); html += `<figure class="md-fig">${imgTag(m[2], m[1])}${m[1] ? `<figcaption>${esc(m[1])}</figcaption>` : ''}</figure>`; continue; }
    if ((m = line.match(/^(#{1,3})\s+(.*)/))) { flushPara(); flushList(); const n = m[1].length + 1; html += `<h${n}>${inline(m[2])}</h${n}>`; continue; }
    if (/^(-{3,}|\*{3,})$/.test(line.trim())) { flushPara(); flushList(); html += '<hr>'; continue; }
    if ((m = line.match(/^>\s?(.*)/))) { flushPara(); flushList(); html += `<blockquote>${inline(m[1])}</blockquote>`; continue; }
    if ((m = line.match(/^\s*[-*]\s+(.*)/))) { flushPara(); if (list !== 'ul') { flushList(); html += '<ul>'; list = 'ul'; } html += `<li>${inline(m[1])}</li>`; continue; }
    if ((m = line.match(/^\s*\d+[.)]\s+(.*)/))) { flushPara(); if (list !== 'ol') { flushList(); html += '<ol>'; list = 'ol'; } html += `<li>${inline(m[1])}</li>`; continue; }
    flushList();
    para.push(line);
  }
  flushPara(); flushList();
  return html;
}

export function plain(src) {
  return String(src || '').replace(MENTION_RE, (_, n, id) => getEntry(id)?.name || n).replace(/[#*>~_`]/g, '').trim();
}

// ---------- Toast & modals ----------
let toastTimer;
export function toast(msg) {
  const t = $('#toast');
  t.textContent = msg;
  t.classList.add('show');
  clearTimeout(toastTimer);
  toastTimer = setTimeout(() => t.classList.remove('show'), 2200);
}

// opts.back = { label, fn }: a "← label" button at the top that returns to the window this one was opened from
export function openModal(html, onMount, opts = {}) {
  const root = $('#modal-root');
  root.innerHTML = `<div class="modal-back"><div class="modal">${opts.back ? `<button class="modal-back-btn" data-modal-back title="Back (Alt+←)">← ${esc(opts.back.label || 'Back')}</button>` : ''}${html}</div></div>`;
  const back = root.firstElementChild;
  back.addEventListener('mousedown', e => { if (e.target === back) closeModal(); });
  const modal = back.firstElementChild;
  if (opts.back) {
    modal._back = opts.back;
    modal.querySelector('[data-modal-back]').onclick = () => { closeModal(); opts.back.fn(); };
  }
  onMount?.(modal);
  setTimeout(() => modal.querySelector('[autofocus], input, textarea, select')?.focus(), 20);
  return modal;
}
export function closeModal() { $('#modal-root').innerHTML = ''; }

export function confirmDialog(message, okLabel = 'Delete') {
  return new Promise(resolve => {
    openModal(`<h2>Are you sure?</h2><p>${esc(message)}</p>
      <div class="modal-actions"><button data-a="no">Cancel</button><button class="primary" data-a="yes">${esc(okLabel)}</button></div>`, m => {
      m.addEventListener('click', e => {
        const a = e.target.dataset.a;
        if (a) { closeModal(); resolve(a === 'yes'); }
      });
    });
  });
}

export function promptDialog(title, value = '', placeholder = '') {
  return new Promise(resolve => {
    openModal(`<h2>${esc(title)}</h2><input id="pd" value="${esc(value)}" placeholder="${esc(placeholder)}" autofocus>
      <div class="modal-actions"><button data-a="no">Cancel</button><button class="primary" data-a="yes">OK</button></div>`, m => {
      const input = m.querySelector('#pd');
      const done = ok => { const v = input.value.trim(); closeModal(); resolve(ok && v ? v : null); };
      m.addEventListener('click', e => { if (e.target.dataset.a) done(e.target.dataset.a === 'yes'); });
      input.addEventListener('keydown', e => { if (e.key === 'Enter') done(true); if (e.key === 'Escape') done(false); });
      setTimeout(() => input.select(), 30);
    });
  });
}

// ---------- Context menu ----------
let ctxEl = null;
const ctxOutside = e => { if (ctxEl && !ctxEl.contains(e.target)) closeContextMenu(); };
const ctxKey = e => { if (e.key === 'Escape') closeContextMenu(); };
export function closeContextMenu() {
  if (!ctxEl) return;
  ctxEl.remove(); ctxEl = null;
  document.removeEventListener('mousedown', ctxOutside, true);
  document.removeEventListener('keydown', ctxKey);
}
// items: [{ label, icon, action, danger, hint }] | '-' | { header }
export function contextMenu(x, y, items) {
  closeContextMenu();
  const m = document.createElement('div');
  m.className = 'ctx-menu';
  m.innerHTML = items.map((it, i) => it === '-' ? '<div class="ctx-sep"></div>'
    : it.header ? `<div class="ctx-head">${it.headIcon ? `<span class="ctx-hic">${it.headIcon}</span> ` : ''}${esc(it.header)}</div>`
    : `<button data-i="${i}" class="${it.danger ? 'danger' : ''}"><span class="ctx-ic">${it.icon || ''}</span><span>${esc(it.label)}</span>${it.hint ? `<kbd>${esc(it.hint)}</kbd>` : ''}</button>`).join('');
  document.body.appendChild(m);
  const r = m.getBoundingClientRect();
  m.style.left = Math.min(x, innerWidth - r.width - 8) + 'px';
  m.style.top = Math.min(y, innerHeight - r.height - 8) + 'px';
  m.addEventListener('click', e => {
    const b = e.target.closest('button[data-i]'); if (!b) return;
    const it = items[+b.dataset.i];
    closeContextMenu();
    it.action?.();
  });
  m.addEventListener('contextmenu', e => e.preventDefault());
  ctxEl = m;
  setTimeout(() => { document.addEventListener('mousedown', ctxOutside, true); document.addEventListener('keydown', ctxKey); }, 0);
}

export const REL_SUGGESTIONS = ['ally of', 'enemy of', 'member of', 'leader of', 'rules', 'lives in', 'parent of', 'child of', 'sibling of', 'married to',
  'rival of', 'owns', 'serves', 'located in', 'part of', 'worships', 'created', 'mentor of', 'hunts', 'guards', 'owes a debt to', 'in love with', 'betrayed', 'trades with'];

// ---------- Files & images ----------
export function pickFile(accept) {
  if (/image/.test(accept || '')) return pickPicture(accept);
  return new Promise(resolve => {
    const inp = document.createElement('input');
    inp.type = 'file';
    inp.accept = accept;
    inp.onchange = () => resolve(inp.files[0] || null);
    inp.click();
  });
}
// choosing a picture anywhere in the app: a file, a paste (Ctrl+V, or the Paste button), or a drop. It sits above any
// open window, so a picture can be chosen from inside one without closing it.
export function pickPicture(accept = 'image/*') {
  return new Promise(resolve => {
    const ov = document.createElement('div'); ov.className = 'pick-pic';
    ov.innerHTML = `<div class="pp-box" tabindex="-1"><h3>🖼️ Add a picture</h3><div class="pp-drop">Paste a picture (<kbd>Ctrl</kbd>+<kbd>V</kbd>), drop one here, or choose a file</div>
      <div class="pp-row"><button class="primary" data-p="file">📁 Choose a file…</button><button data-p="paste">📋 Paste</button><span style="flex:1"></span><button data-p="no">Cancel</button></div><p class="pp-msg muted small"></p></div>`;
    document.body.appendChild(ov);
    const box = ov.querySelector('.pp-box'), msg = ov.querySelector('.pp-msg'); box.focus();
    const done = f => { document.removeEventListener('paste', onPaste, true); window.removeEventListener('keydown', onKey, true); ov.remove(); resolve(f || null); };
    const asFile = (blob, name = 'Pasted picture') => blob instanceof File ? blob : new File([blob], `${name}.${(blob.type.split('/')[1] || 'png').replace('jpeg', 'jpg')}`, { type: blob.type || 'image/png' });
    const onPaste = e => { const f = [...(e.clipboardData?.files || [])].find(x => /^image\//.test(x.type)); if (f) { e.preventDefault(); e.stopPropagation(); done(asFile(f)); } else msg.textContent = 'There’s no picture to paste. Copy one first (right-click a picture → Copy image).'; };
    const onKey = e => { if (e.key === 'Escape') { e.stopPropagation(); done(null); } };
    document.addEventListener('paste', onPaste, true); window.addEventListener('keydown', onKey, true);
    ov.addEventListener('dragover', e => { e.preventDefault(); ov.classList.add('over'); });
    ov.addEventListener('dragleave', () => ov.classList.remove('over'));
    ov.addEventListener('drop', e => { e.preventDefault(); const f = [...(e.dataTransfer?.files || [])].find(x => /^image\//.test(x.type)); if (f) done(f); });
    ov.addEventListener('mousedown', e => { if (e.target === ov) done(null); });
    ov.addEventListener('click', async e => {
      const a = e.target.closest('[data-p]')?.dataset.p; if (!a) return;
      if (a === 'no') return done(null);
      if (a === 'file') { const inp = document.createElement('input'); inp.type = 'file'; inp.accept = accept; inp.onchange = () => inp.files[0] && done(inp.files[0]); inp.click(); }
      if (a === 'paste') {
        try { for (const it of await navigator.clipboard.read()) { const t = it.types.find(x => x.startsWith('image/')); if (t) return done(asFile(await it.getType(t))); } msg.textContent = 'There’s no picture on the clipboard. Copy one first, or press Ctrl+V.'; }
        catch { msg.textContent = 'Your browser didn’t allow reading the clipboard here. Press Ctrl+V instead.'; }
      }
    });
  });
}

export function readText(file) {
  return new Promise((res, rej) => { const r = new FileReader(); r.onload = () => res(r.result); r.onerror = rej; r.readAsText(file); });
}

// Load an image file and downscale it so worlds stay a manageable size
export function imageToDataURL(file, maxDim = 1400) {
  return new Promise((resolve, reject) => {
    const r = new FileReader();
    r.onerror = reject;
    r.onload = () => {
      const img = new Image();
      img.onerror = reject;
      img.onload = () => {
        const scale = Math.min(1, maxDim / Math.max(img.width, img.height));
        const c = document.createElement('canvas');
        c.width = Math.round(img.width * scale);
        c.height = Math.round(img.height * scale);
        c.getContext('2d').drawImage(img, 0, 0, c.width, c.height);
        const isPng = file.type === 'image/png' || file.type === 'image/svg+xml';
        resolve({ src: c.toDataURL(isPng ? 'image/png' : 'image/jpeg', 0.88), w: c.width, h: c.height });
      };
      img.src = r.result;
    };
    r.readAsDataURL(file);
  });
}

export function download(filename, text, type = 'application/json') {
  const blob = new Blob([text], { type });
  const a = document.createElement('a');
  a.href = URL.createObjectURL(blob);
  a.download = filename;
  a.click();
  setTimeout(() => URL.revokeObjectURL(a.href), 1000);
}

export function query() {
  const q = location.hash.split('?')[1] || '';
  return Object.fromEntries(new URLSearchParams(q));
}
export const rerender = () => window.dispatchEvent(new HashChangeEvent('hashchange'));
export function go(hash) { if (location.hash === hash) rerender(); else location.hash = hash; }

export const slug = s => String(s).toLowerCase().replace(/[^a-z0-9]+/g, '-').replace(/^-|-$/g, '') || 'world';

// ---------- Rich text editor with @mentions ----------
const MIRROR_PROPS = ['boxSizing', 'width', 'height', 'overflowX', 'overflowY', 'borderTopWidth', 'borderRightWidth', 'borderBottomWidth', 'borderLeftWidth',
  'paddingTop', 'paddingRight', 'paddingBottom', 'paddingLeft', 'fontStyle', 'fontVariant', 'fontWeight', 'fontStretch', 'fontSize', 'lineHeight', 'fontFamily',
  'textAlign', 'textTransform', 'textIndent', 'letterSpacing', 'wordSpacing', 'tabSize'];

function caretCoords(ta, pos) {
  const div = document.createElement('div');
  const cs = getComputedStyle(ta);
  for (const p of MIRROR_PROPS) div.style[p] = cs[p];
  Object.assign(div.style, { position: 'absolute', visibility: 'hidden', whiteSpace: 'pre-wrap', wordWrap: 'break-word', top: '0', left: '-9999px' });
  div.textContent = ta.value.slice(0, pos);
  const span = document.createElement('span');
  span.textContent = ta.value.slice(pos) || '.';
  div.appendChild(span);
  document.body.appendChild(div);
  const top = span.offsetTop + parseInt(cs.borderTopWidth) - ta.scrollTop;
  const left = span.offsetLeft + parseInt(cs.borderLeftWidth);
  document.body.removeChild(div);
  return { top, left, lh: parseInt(cs.lineHeight) || 22 };
}

export function editorHTML(id, value, rows = 12, placeholder = 'Write here… type @ to link an entry') {
  return `<div class="editor-wrap">
    <div class="toolbar" data-for="${id}">
      <button type="button" data-md="bold" title="Bold"><b>B</b></button>
      <button type="button" data-md="italic" title="Italic"><i>I</i></button>
      <button type="button" data-md="h2" title="Heading">H2</button>
      <button type="button" data-md="h3" title="Subheading">H3</button>
      <button type="button" data-md="list" title="List">• List</button>
      <button type="button" data-md="quote" title="Quote">❝ Quote</button>
      <button type="button" data-md="box" title="A text box: a boxed note, sidebar or read-aloud text">▭ Box</button>
      <button type="button" data-md="table" title="Insert a table">▦ Table</button>
      <button type="button" data-md="pic" title="Insert a picture (or paste or drop one straight in)">🖼️ Picture</button>
      <button type="button" data-md="mention" title="Link an entry">@ Link</button>
    </div>
    <textarea id="${id}" rows="${rows}" placeholder="${esc(placeholder)}">${esc(value)}</textarea>
  </div>`;
}

export function attachEditor(ta, onChange) {
  const wrap = ta.parentElement;
  const toolbar = wrap.querySelector('.toolbar');
  let pop = null, items = [], sel = 0, start = -1;

  const fire = () => onChange?.(ta.value);

  function wrapSel(before, after = before) {
    const { selectionStart: a, selectionEnd: b, value } = ta;
    const inner = value.slice(a, b) || 'text';
    ta.setRangeText(before + inner + after, a, b, 'end');
    ta.selectionStart = a + before.length; ta.selectionEnd = a + before.length + inner.length;
    ta.focus(); fire();
  }
  function prefixLine(prefix) {
    const a = ta.selectionStart;
    const ls = ta.value.lastIndexOf('\n', a - 1) + 1;
    ta.setRangeText(prefix, ls, ls, 'end');
    ta.focus(); fire();
  }
  toolbar?.addEventListener('click', e => {
    const b = e.target.closest('button'); if (!b) return;
    const k = b.dataset.md;
    if (k === 'bold') wrapSel('**');
    else if (k === 'italic') wrapSel('*');
    else if (k === 'h2') prefixLine('## ');
    else if (k === 'h3') prefixLine('### ');
    else if (k === 'list') prefixLine('- ');
    else if (k === 'quote') prefixLine('> ');
    else if (k === 'mention') { ta.setRangeText('@', ta.selectionStart, ta.selectionEnd, 'end'); ta.focus(); check(); }
    else if (k === 'box') { const a = ta.selectionStart, b = ta.selectionEnd, inner = ta.value.slice(a, b) || 'Text in the box'; const pre = a && ta.value[a - 1] !== '\n' ? '\n\n' : ''; ta.setRangeText(`${pre}:::box Title\n${inner}\n:::\n`, a, b, 'end'); ta.focus(); fire(); }
    else if (k === 'table') tableDialog(ta, fire);
    else if (k === 'pic') pickFile('image/*').then(f => f && insertPictures(ta, [f], fire));
  });

  function close() { pop?.remove(); pop = null; start = -1; }

  let dismissedAt = -1;
  function render(q) {
    const ql = q.toLowerCase().trim();
    const matches = W().entries
      .filter(e => e.name.toLowerCase().includes(ql))
      .sort((a, b) => (b.name.toLowerCase().startsWith(ql) - a.name.toLowerCase().startsWith(ql)) || a.name.localeCompare(b.name))
      .slice(0, 8);
    items = matches.map(e => ({ entry: e }));
    // names can have spaces. While entries match, the list stays. With no match, "Create" stays on offer for up to three
    // words without punctuation, but isn't picked by Enter (so an @ in an ordinary sentence never makes anything)
    if (!matches.length && (q.trim().split(/\s+/).length > 3 || /[.,;:!?]/.test(q))) { close(); return; }
    if (q.trim()) items.push({ create: q.trim() });
    if (!items.length) { close(); return; }
    sel = !matches.length ? (sel >= 0 ? sel : -1) : Math.max(0, Math.min(sel, items.length - 1));
    if (!pop) { pop = document.createElement('div'); pop.className = 'mention-pop'; document.body.appendChild(pop); }
    pop.innerHTML = items.map((it, i) => it.entry
      ? `<div data-i="${i}" class="${i === sel ? 'sel' : ''}"><span class="type-dot" style="--tc:${typeColor(it.entry.type)}"></span>${esc(it.entry.name)}<span class="muted small" style="margin-left:auto">${TYPES[it.entry.type]?.label || ''}</span></div>`
      : `<div data-i="${i}" class="${i === sel ? 'sel' : ''}">＋ Create “${esc(it.create)}”</div>`).join('');
    // placed by the caret, on screen: below it, or above it when there isn't room below
    const c = caretCoords(ta, ta.selectionStart), r = ta.getBoundingClientRect(), x = Math.min(r.left + c.left, innerWidth - 270), yLine = r.top + c.top;
    const room = innerHeight - (yLine + c.lh) - 10, h = Math.min(pop.scrollHeight, 300);
    pop.style.left = Math.max(8, x) + 'px';
    if (room < Math.min(h, 220) && yLine > room) { pop.style.top = ''; pop.style.bottom = (innerHeight - yLine + 4) + 'px'; pop.style.maxHeight = Math.min(300, yLine - 10) + 'px'; }
    else { pop.style.bottom = ''; pop.style.top = (yLine + c.lh + 4) + 'px'; pop.style.maxHeight = Math.min(300, Math.max(120, room)) + 'px'; }
  }

  function choose(i) {
    const it = items[i]; if (!it) return;
    const from = start, to = ta.selectionStart;
    const put = e => { ta.focus(); ta.setRangeText(`@[${e.name}](${e.id}) `, from, to, 'end'); fire(); };
    close();
    if (it.entry) return put(it.entry);
    // something new: choose its category, and optionally where it belongs
    createDialog(it.create, e => { put(e); toast(`Created “${e.name}” in ${TYPES[e.type]?.plural || e.type}`); }, () => ta.focus());
  }

  function check() {
    const pos = ta.selectionStart;
    const before = ta.value.slice(Math.max(0, pos - 50), pos);
    const m = before.match(/(?:^|[\s(])@([^\n@\[\]()]{0,40})$/);
    if (!m) { close(); return; }
    start = pos - m[1].length - 1;
    if (start === dismissedAt) { close(); start = pos - m[1].length - 1; return; } // Escape dismissed this @
    render(m[1]);
  }

  ta.addEventListener('input', () => { sel = items.some(i => i.entry) ? 0 : -1; fire(); check(); });
  ta.addEventListener('click', check);
  ta.addEventListener('blur', () => setTimeout(close, 150));
  // pictures pasted or dropped straight into the text
  ta.addEventListener('paste', e => { const files = [...(e.clipboardData?.files || [])].filter(f => /^image\//.test(f.type)); if (files.length) { e.preventDefault(); insertPictures(ta, files, fire); } });
  ta.addEventListener('drop', e => { const files = [...(e.dataTransfer?.files || [])].filter(f => /^image\//.test(f.type)); if (files.length) { e.preventDefault(); ta.focus(); insertPictures(ta, files, fire); } });
  ta.addEventListener('keydown', e => {
    // Tab indents (Shift+Tab takes it back) instead of jumping to the next box
    if (e.key === 'Tab' && !pop && !e.ctrlKey && !e.altKey && !e.metaKey) {
      e.preventDefault();
      const a = ta.selectionStart, b = ta.selectionEnd, ls = ta.value.lastIndexOf('\n', a - 1) + 1;
      if (e.shiftKey) { const lineEnd = ta.value.indexOf('\n', ls), line = ta.value.slice(ls, lineEnd < 0 ? undefined : lineEnd), cut = line.startsWith('\t') ? 1 : (line.match(/^ {1,4}/) || [''])[0].length; if (cut) { ta.setRangeText('', ls, ls + cut, 'preserve'); ta.selectionStart = Math.max(ls, a - cut); ta.selectionEnd = Math.max(ls, b - cut); } }
      else if (a !== b && ta.value.slice(a, b).includes('\n')) { const block = ta.value.slice(ls, b).replace(/^/gm, '\t'); ta.setRangeText(block, ls, b, 'select'); }
      else ta.setRangeText('\t', a, b, 'end');
      fire(); return;
    }
    if (!pop) return;
    if ((e.key === 'Enter' || e.key === 'Tab') && sel < 0) { close(); if (e.key === 'Tab') e.preventDefault(); return; }
    if (e.key === 'ArrowDown') { sel = (sel + 1) % items.length; render(ta.value.slice(start + 1, ta.selectionStart)); e.preventDefault(); }
    else if (e.key === 'ArrowUp') { sel = (sel - 1 + items.length) % items.length; render(ta.value.slice(start + 1, ta.selectionStart)); e.preventDefault(); }
    else if (e.key === 'Enter' || e.key === 'Tab') { choose(sel); e.preventDefault(); }
    else if (e.key === 'Escape') { dismissedAt = start; close(); e.preventDefault(); }
  });
  // the list lives on the page (so it isn't cut off by the box), so its clicks are caught there
  document.addEventListener('mousedown', e => {
    const d = pop && e.target.closest('.mention-pop div');
    if (d && pop.contains(d)) { e.preventDefault(); choose(+d.dataset.i); }
  }, true);
  window.addEventListener('hashchange', close, { once: true });
}

// pictures into the text: stored like any other picture, written as ![caption](asset:…)
async function insertPictures(ta, files, fire) {
  const { storeImage } = await import('./assets.js');
  let out = '';
  for (const f of files) { try { const img = await storeImage(f, { maxDim: 2400, quality: 0.88 }); out += `\n![${(f.name || 'Picture').replace(/\.[^.]+$/, '').replace(/[\[\]]/g, '')}](${img.ref})\n`; } catch { toast('Couldn’t read that picture'); } }
  if (!out) return;
  const a = ta.selectionStart; ta.setRangeText(out + '\n', a, ta.selectionEnd, 'end'); fire(); toast(files.length > 1 ? `${files.length} pictures added` : 'Picture added');
}
// a basic table: choose its size, get a grid to fill in
function tableDialog(ta, fire) {
  const pos = [ta.selectionStart, ta.selectionEnd];
  openModal(`<h2>▦ Insert a table</h2><div class="row" style="gap:10px"><div><label>Columns</label><input type="number" id="tb-c" value="3" min="1" max="12" style="width:90px"></div><div><label>Rows</label><input type="number" id="tb-r" value="3" min="1" max="50" style="width:90px"></div></div>
    <p class="muted small">You get a grid to fill in: cells are separated by | and the first row is the heading. It shows as a proper table when you read the page.</p><div class="modal-actions"><button data-a="no">Cancel</button><button class="primary" data-a="ok">Insert</button></div>`, m => {
    m.querySelector('[data-a=no]').onclick = () => { closeModal(); ta.focus(); };
    m.querySelector('[data-a=ok]').onclick = () => {
      const c = Math.max(1, Math.min(12, +m.querySelector('#tb-c').value || 3)), r = Math.max(1, Math.min(50, +m.querySelector('#tb-r').value || 3));
      const row = cells => `| ${cells.join(' | ')} |`, head = row(Array.from({ length: c }, (_, i) => `Heading ${i + 1}`)), sep = row(Array(c).fill('---')), body = Array.from({ length: r }, () => row(Array(c).fill('   '))).join('\n');
      closeModal(); ta.focus(); const pre = pos[0] && ta.value[pos[0] - 1] !== '\n' ? '\n\n' : '';
      ta.setRangeText(`${pre}${head}\n${sep}\n${body}\n`, pos[0], pos[1], 'end'); fire();
    };
  });
}
// making a new entry from an @: choose its category, and (optionally) another entry it belongs with
export function createDialog(name, done, cancel) {
  const w = W(), cats = Object.entries(TYPES).filter(([, t]) => t && !t.removed);
  openModal(`<h2>＋ Create “${esc(name)}”</h2>
    <label>Name</label><input id="cd-name" value="${esc(name)}">
    <label>Category</label><div class="cd-cats">${cats.map(([k, t], i) => `<label class="cd-cat"><input type="radio" name="cd-type" value="${k}" ${i === 0 ? 'checked' : ''}><span>${t.icon || ''} ${esc(t.label)}</span></label>`).join('')}</div>
    <label>Belongs with <span class="muted small">(optional: a place it’s in, a group it’s part of…)</span></label>
    <div class="row" style="gap:6px"><select id="cd-pcat" style="width:auto"><option value="">— nothing —</option>${cats.filter(([k]) => w.entries.some(e => e.type === k)).map(([k, t]) => `<option value="${k}">${t.icon || ''} ${esc(t.plural || t.label)}</option>`).join('')}</select><select id="cd-node" style="flex:1" hidden></select></div>
    <div class="modal-actions"><button data-a="no">Cancel</button><button class="primary" data-a="ok">Create and link</button></div>`, m => {
    const pc = m.querySelector('#cd-pcat'), node = m.querySelector('#cd-node');
    pc.onchange = () => { const list = w.entries.filter(e => e.type === pc.value).sort((a, b) => a.name.localeCompare(b.name)); node.hidden = !pc.value; node.innerHTML = list.map(e => `<option value="${e.id}">${esc(e.name)}</option>`).join(''); };
    m.querySelector('[data-a=no]').onclick = () => { closeModal(); cancel?.(); };
    m.querySelector('[data-a=ok]').onclick = () => {
      const type = m.querySelector('[name=cd-type]:checked')?.value || cats[0][0], nm = m.querySelector('#cd-name').value.trim() || name;
      const e = newEntry(type, nm), par = pc.value && node.value && getEntry(node.value);
      // places and things sit inside what they belong with; people are linked to it (lives in, member of)
      if (par) { if (type !== 'character') e.parentId = par.id; else w.relations.push({ id: Math.random().toString(36).slice(2, 12), from: e.id, to: par.id, label: par.type === 'location' ? 'lives in' : 'member of' }); }
      closeModal(); done(e);
    };
    m.querySelector('#cd-name').select();
  });
}

// A cascading menu under a button: hover (or tap) an entry with ▸ to open its list beside it, click one to act.
// items: [{ icon, label, note, act(), sub: () => items } | { sep: 'Heading' }]. Returns a function that closes it.
export function cascadeMenu(btn, items) {
  const levels = [];
  const outside = e => { if (!levels.some(l => l.contains(e.target)) && !btn.contains(e.target)) close(); };
  const onKey = e => { if (e.key === 'Escape') close(); };
  function close() { levels.forEach(l => l.remove()); levels.length = 0; document.removeEventListener('pointerdown', outside, true); window.removeEventListener('keydown', onKey, true); }
  const show = (list, depth, anchor, side) => {
    levels.splice(depth).forEach(l => l.remove());
    const m = document.createElement('div'); m.className = 'view-menu';
    m.innerHTML = list.map((it, i) => it.sep ? `<div class="vm-sep">${esc(it.sep)}</div>` : `<button class="vm-item" data-i="${i}"><span class="vm-ic">${it.icon || ''}</span><span class="vm-l">${esc(it.label)}</span>${it.note ? `<span class="vm-n">${esc(it.note)}</span>` : ''}${it.sub ? '<span class="vm-arrow">▸</span>' : ''}</button>`).join('') || '<div class="vm-sep">Nothing here yet</div>';
    document.body.append(m); levels[depth] = m;
    const a = anchor.getBoundingClientRect(), mw = m.offsetWidth, mh = Math.min(m.scrollHeight, innerHeight - 20);
    let left = side ? a.right - 2 : a.left, top = side ? a.top - 6 : a.bottom + 4;
    if (side && left + mw > innerWidth - 8) left = a.left - mw + 2;
    if (!side && left + mw > innerWidth - 8) left = innerWidth - 8 - mw;
    if (top + mh > innerHeight - 10) top = Math.max(10, innerHeight - 10 - mh);
    Object.assign(m.style, { left: Math.max(8, left) + 'px', top: top + 'px', maxHeight: (innerHeight - 20) + 'px' });
    let hoverT = 0;
    const openSub = el => { const it = list[+el.dataset.i]; m.querySelectorAll('.vm-item.open').forEach(x => x.classList.remove('open')); levels.splice(depth + 1).forEach(l => l.remove()); if (it?.sub) { el.classList.add('open'); show(it.sub(), depth + 1, el, true); } };
    m.addEventListener('pointerover', e => { const el = e.target.closest('.vm-item'); if (!el || el.classList.contains('open')) return; clearTimeout(hoverT); hoverT = setTimeout(() => openSub(el), 110); });
    m.addEventListener('click', e => { const el = e.target.closest('.vm-item'); if (!el) return; const it = list[+el.dataset.i]; if (it.act) { close(); it.act(); } else if (it.sub) openSub(el); });
  };
  show(items, 0, btn, false);
  setTimeout(() => { document.addEventListener('pointerdown', outside, true); window.addEventListener('keydown', onKey, true); });
  return close;
}

// ---------- one slider for the whole app: a label, its value, the range, and optional words at each end ----------
// sliderHTML({ id, label, min, max, step, value, fmt, ends: ['Close', 'Far'], title })
export function sliderHTML({ id, label, min = 0, max = 1, step = 0.01, value = 0, fmt = v => v, ends, title = '', attrs = '' }) {
  return `<div class="sld" ${title ? `title="${esc(title)}"` : ''}>
    <div class="sld-head"><span>${label}</span><b class="sld-v" id="${id}-v">${fmt(+value)}</b></div>
    <input type="range" id="${id}" min="${min}" max="${max}" step="${step}" value="${value}" ${attrs}>
    ${ends ? `<div class="sld-ends"><span>${ends[0]}</span><span>${ends[1]}</span></div>` : ''}</div>`;
}
// wires a slider made by sliderHTML: onInput while dragging (value shown live), onChange when let go
export function bindSlider(root, id, { fmt = v => v, onInput, onChange } = {}) {
  const el = root.querySelector('#' + id); if (!el) return null;
  const out = root.querySelector('#' + id + '-v');
  el.addEventListener('input', () => { if (out) out.textContent = fmt(+el.value); onInput?.(+el.value, el); });
  if (onChange) el.addEventListener('change', () => onChange(+el.value, el));
  return el;
}
export const pct = v => Math.round(v * 100) + '%';

// ---------- first-time tips (tutorial pop-ups) ----------
// A tip shows until it's dismissed; a "?" button can bring it back. Dismissals are remembered in this browser.
const TIPS_KEY = 'loreforge:tips-seen';
const tipsSeen = () => { try { return new Set(JSON.parse(localStorage.getItem(TIPS_KEY) || '[]')); } catch { return new Set(); } };
export function tipHTML(id, title, body) {
  return `<div class="lf-tip ${tipsSeen().has(id) ? 'hidden' : ''}" data-tip="${id}"><div class="lf-tip-body"><b>💡 ${title}</b>${body}</div><button class="small" data-tip-ok>Got it</button></div>`;
}
export function bindTips(root) {
  root.querySelectorAll('[data-tip-ok]').forEach(b => b.onclick = () => {
    const t = b.closest('[data-tip]'); t.classList.add('hidden');
    const s = tipsSeen(); s.add(t.dataset.tip); try { localStorage.setItem(TIPS_KEY, JSON.stringify([...s])); } catch { /* storage unavailable */ }
  });
  root.querySelectorAll('[data-tip-show]').forEach(b => b.onclick = () => root.querySelector(`[data-tip="${b.dataset.tipShow}"]`)?.classList.toggle('hidden'));
}
export const resetTips = () => { try { localStorage.removeItem(TIPS_KEY); } catch { /* storage unavailable */ } };

// ---------- a search box with a drop-down of matches ----------
// find(q) → [{ label, sub?, icon?, pick() }]. Arrow keys and Enter choose; it opens upward when there's no room below.
export function searchDropdown(input, find, { max = 12 } = {}) {
  let pop = null, items = [], sel = 0;
  const close = () => { pop?.remove(); pop = null; };
  const place = () => {
    if (!pop) return; const r = input.getBoundingClientRect(), h = Math.min(pop.scrollHeight, 340), below = innerHeight - r.bottom - 8;
    Object.assign(pop.style, { left: Math.max(6, Math.min(innerWidth - Math.max(260, r.width) - 6, r.left)) + 'px', width: Math.max(260, r.width) + 'px', maxHeight: '340px',
      top: (below >= h || below >= r.top ? r.bottom + 4 : r.top - h - 4) + 'px' });
  };
  const paint = () => {
    if (!items.length) { if (pop) pop.innerHTML = `<div class="sd-none muted small">No matches</div>`; place(); return; }
    pop.innerHTML = items.map((it, i) => `<button class="sd-item ${i === sel ? 'on' : ''}" data-i="${i}">${it.icon ? `<span class="sd-ic">${it.icon}</span>` : ''}<span class="sd-txt"><b>${esc(it.label)}</b>${it.sub ? `<small>${esc(it.sub)}</small>` : ''}</span></button>`).join('');
    pop.querySelector('.sd-item.on')?.scrollIntoView({ block: 'nearest' }); place();
  };
  const choose = i => { const it = items[i]; if (!it) return; close(); it.pick(); };
  const update = () => {
    const q = input.value.trim(); if (!q) { close(); return; }
    items = (find(q.toLowerCase(), q) || []).slice(0, max); sel = 0;
    if (!pop) { pop = document.createElement('div'); pop.className = 'sd-pop'; document.body.append(pop);
      pop.addEventListener('mousedown', e => { const b = e.target.closest('[data-i]'); if (b) { e.preventDefault(); choose(+b.dataset.i); } }); }
    paint();
  };
  input.addEventListener('input', update);
  input.addEventListener('focus', () => { if (input.value.trim()) update(); });
  input.addEventListener('keydown', e => {
    if (!pop) return;
    if (e.key === 'ArrowDown') { e.preventDefault(); sel = Math.min(items.length - 1, sel + 1); paint(); }
    else if (e.key === 'ArrowUp') { e.preventDefault(); sel = Math.max(0, sel - 1); paint(); }
    else if (e.key === 'Enter') { e.preventDefault(); choose(sel); }
    else if (e.key === 'Escape') close();
  });
  input.addEventListener('blur', () => setTimeout(close, 150));
  addEventListener('hashchange', close);
  return { close };
}
// does the text match every word of the search?
export const matchWords = (text, q) => { const t = String(text || '').toLowerCase(); return q.split(/\s+/).filter(Boolean).every(w => t.includes(w)); };
