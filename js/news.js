// 📣 Announcements: news from the developer, read from news/announcements.json on the site (published from the
// Studio app). New ones open in a window when you come into the app; all of them live on the Announcements page.
// The file is left out of the offline bundle's version, so posting news doesn't count as an app update.
// File: { items: [{ id, date: 'YYYY-MM-DD', title, body (markdown), level: 'info'|'update'|'important', pinned? }] }
import { esc, md, openModal, closeModal } from './util.js';

const SEEN = 'lf-news-seen', URL_ = 'news/announcements.json';
let items = null;
const seen = () => { try { return new Set(JSON.parse(localStorage.getItem(SEEN) || '[]')); } catch { return new Set(); } };
function markSeen(ids) { const s = seen(); ids.forEach(i => s.add(i)); try { localStorage.setItem(SEEN, JSON.stringify([...s])); } catch { /* storage unavailable */ } window.dispatchEvent(new Event('lf-news')); }
export async function loadNews(force = false) {
  if (items && !force) return items;
  try {
    const r = await fetch(URL_, { cache: 'no-cache' });
    const d = r.ok ? await r.json() : { items: [] };
    items = (d.items || []).filter(x => x?.id && x.title).sort((a, b) => (b.pinned ? 1 : 0) - (a.pinned ? 1 : 0) || String(b.date).localeCompare(String(a.date)));
  } catch { items = items || []; }
  return items;
}
export const unread = () => (items || []).filter(x => !seen().has(x.id));

const LEVEL = { important: ['❗', 'Important'], update: ['✨', 'Update'], info: ['📣', 'News'] };
const day = s => { const d = new Date(String(s) + 'T12:00'); return isNaN(d) ? '' : d.toLocaleDateString(undefined, { day: 'numeric', month: 'long', year: 'numeric' }); };
const card = (x, isNew) => { const [ic, lv] = LEVEL[x.level] || LEVEL.info; return `<article class="news-item lvl-${esc(x.level || 'info')}">
  <div class="news-h"><span class="news-ic">${ic}</span><div><h3>${esc(x.title)}${isNew ? ' <span class="news-new">new</span>' : ''}${x.pinned ? ' <span class="muted small">📌</span>' : ''}</h3><div class="muted small">${esc(lv)} · ${esc(day(x.date))}</div></div></div>
  <div class="news-body">${md(x.body || '')}</div></article>`; };

export async function renderNews(main) {
  main.innerHTML = `<div class="page-head"><h1>📣 Announcements</h1></div><p class="muted" style="margin-top:-6px">News about Loreforge: what’s coming, what’s changed and anything you should know. Patch notes for each update are under the version number at the top of the sidebar.</p><div id="news-list"><p class="muted">Loading…</p></div>`;
  const list = await loadNews(true), s = seen();
  main.querySelector('#news-list').innerHTML = list.length ? list.map(x => card(x, !s.has(x.id))).join('') : '<div class="empty"><div class="big">📣</div>No announcements yet.</div>';
  markSeen(list.map(x => x.id));
}

// when you come into the app: show anything new (after the patch notes window, if that's open)
export async function newsOnStart() {
  await loadNews();
  const fresh = unread(); window.dispatchEvent(new Event('lf-news'));
  if (!fresh.length) return;
  const show = () => {
    if (document.body.classList.contains('player-view')) return; // not on a player's screen
    if (document.getElementById('modal-root')?.innerHTML) return setTimeout(show, 800);
    openModal(`<h2>📣 ${fresh.length === 1 ? 'Announcement' : `${fresh.length} new announcements`}</h2><div class="news-pop">${fresh.slice(0, 5).map(x => card(x, false)).join('')}</div>
      <div class="modal-actions"><a class="btn" href="#/news" data-a="all">All announcements</a><button class="primary" data-a="ok">Got it</button></div>`, m => {
      m.querySelector('[data-a=ok]').onclick = closeModal;
      m.querySelector('[data-a=all]').onclick = () => closeModal();
    });
    markSeen(fresh.map(x => x.id));
  };
  setTimeout(show, 1200);
}
