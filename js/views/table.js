// 🎙 Host a session (#/host, the GM) and the players' table (#/table/<room>/<password>).
import { W, realMaps } from '../store.js';
import { esc, md, toast, openModal, closeModal, confirmDialog, go } from '../util.js';
import * as A from '../assets.js';
import * as H from '../host.js';
import { pickEntryDialog } from './graph.js';

const DICE = ['d4', 'd6', 'd8', 'd10', 'd12', 'd20', 'd100'];
const ago = t => { const s = Math.round((Date.now() - t) / 1000); return s < 60 ? 'just now' : s < 3600 ? `${Math.floor(s / 60)} min ago` : new Date(t).toLocaleTimeString([], { hour: 'numeric', minute: '2-digit' }); };
const logHTML = list => list.length ? list.map(x => x.kind === 'roll'
  ? `<div class="tl-row roll ${x.crit ? 'crit' : x.fumble ? 'fumble' : ''}"><span class="tl-total">${esc(x.total)}</span><div><b>${esc(x.who)}</b> <span class="muted small">${ago(x.at)}</span><br><span class="small">${esc(x.text)}</span></div></div>`
  : `<div class="tl-row chat"><span class="tl-ic">💬</span><div><b>${esc(x.who)}</b> <span class="muted small">${ago(x.at)}</span><br>${esc(x.text)}</div></div>`).join('') : '<p class="muted small">Rolls and messages from everyone at the table show here.</p>';
const handoutHTML = (h, gm) => `<article class="ho" data-ho="${esc(h.id)}">${h.img ? `<img ${A.src(h.img)} alt="" class="ho-img">` : ''}<div class="ho-body"><div class="muted small">${esc(h.kind)} · ${ago(h.at)}</div><h3>${esc(h.title)}</h3>${h.text ? `<div class="ho-text">${md(h.text)}</div>` : ''}</div>${gm ? `<button class="icon small" data-hdel="${esc(h.id)}" title="Stop showing this">✕</button>` : ''}</article>`;

// dice, chat and the log: the same on both sides
function tableBox(box) {
  box.innerHTML = `<h3>🎲 Table</h3>
    <div class="row" style="gap:4px;flex-wrap:wrap">${DICE.map(d => `<button class="small" data-die="${d}">${d}</button>`).join('')}</div>
    <div class="row" style="gap:6px;margin-top:6px"><input id="tb-expr" placeholder="2d6+3, adv+5…" style="flex:1"><input id="tb-label" placeholder="For (optional)" style="flex:1"><button class="primary small" id="tb-roll">Roll</button></div>
    <div class="row" style="gap:6px;margin-top:6px"><input id="tb-chat" placeholder="Say something to the table…" style="flex:1"><button class="small" id="tb-send">Send</button></div>
    <div class="tl" id="tb-log"></div>`;
  const roll = async e => { try { await H.rollAtTable(e, box.querySelector('#tb-label').value.trim()); } catch (err) { toast(err.message); } };
  box.querySelectorAll('[data-die]').forEach(b => b.onclick = () => roll('1' + b.dataset.die));
  box.querySelector('#tb-roll').onclick = () => roll(box.querySelector('#tb-expr').value);
  box.querySelector('#tb-expr').onkeydown = e => { if (e.key === 'Enter') roll(e.target.value); };
  const send = () => { const i = box.querySelector('#tb-chat'); H.chat(i.value); i.value = ''; };
  box.querySelector('#tb-send').onclick = send;
  box.querySelector('#tb-chat').onkeydown = e => { if (e.key === 'Enter') send(); };
  return () => { const l = box.querySelector('#tb-log'); if (l && H.S.st) l.innerHTML = logHTML(H.S.st.log.get()); };
}
function notesBox(box) {
  box.innerHTML = `<h3>📝 Party notes</h3><p class="muted small" style="margin-top:0">Everyone at the table can write here. Changes reach everyone within a second or two.</p><textarea id="pn-text" rows="10" placeholder="Who you met, what you owe, the name of that inn…"></textarea><div class="muted small" id="pn-st"></div>`;
  const ta = box.querySelector('#pn-text'); let t;
  ta.oninput = () => { clearTimeout(t); box.querySelector('#pn-st').textContent = 'Saving…'; t = setTimeout(async () => { await H.setNotes(ta.value); box.querySelector('#pn-st').textContent = 'Saved for everyone'; }, 700); };
  return () => { const v = H.S.st?.notes.get()?.text ?? ''; if (document.activeElement !== ta && ta.value !== v) ta.value = v; };
}

// ---------- the GM: #/host ----------
export function renderHost(main) {
  const w = W();
  const draw = () => {
    if (!H.hosting()) {
      const prev = H.savedHost(), same = prev?.worldId === w.id;
      main.innerHTML = `<div class="page-head"><h1>🎙 Host a session</h1></div>
        <div class="card host-intro"><p>Run this world for your players live. Your Loreforge hosts the table and players join from a link you send them, on any device, with nothing to install and no account. They see:</p>
          <ul><li><b>Handouts</b> you show them: entries, pictures and maps, never your secret notes</li><li>Your <b>combat tracker</b> and <b>battle map</b> as you run them (the same player view as their second window: no hidden HP)</li><li>A shared <b>dice and chat log</b>, and <b>party notes</b> everyone can edit</li></ul>
          <label>Your name at the table</label><input id="h-name" value="${esc(prev?.name || 'GM')}" style="max-width:280px">
          <div class="row" style="gap:8px;margin-top:12px;flex-wrap:wrap"><button class="primary" id="h-start">🎙 ${same ? 'Start hosting (same link as last time)' : 'Start hosting'}</button>${same ? '<button id="h-new">Start with a new link</button>' : ''}</div>
          <p class="muted small" style="margin-top:12px">Players connect straight to you. Keep this app open while you play; if you reload it, hosting picks up again with the same link. A few strict networks (some schools and offices) block direct connections; a phone hotspot usually gets round that.</p><p class="small" id="h-err" style="color:var(--danger)">${esc(H.S.err)}</p></div>`;
      const start = async (resume) => { const b = main.querySelector('#h-start'); b.disabled = true; b.textContent = 'Starting…'; try { if (!resume) H.forgetSession(); await H.startHosting({ name: main.querySelector('#h-name').value.trim() || 'GM', resume }); } catch (e) { H.S.err = e.message || String(e); H.S.status = 'off'; draw(); } };
      main.querySelector('#h-start').onclick = () => start(same);
      main.querySelector('#h-new')?.addEventListener('click', () => start(false));
      return;
    }
    const maps = realMaps().filter(m => m.image);
    main.innerHTML = `<div class="page-head"><h1>🎙 Hosting <span class="muted" style="font-weight:400">· ${esc(w.name)}</span></h1><button class="danger" id="h-stop">Stop hosting</button></div>
      <div class="host-grid"><div>
        <div class="card"><h3>Invite players</h3><p class="muted small" style="margin-top:0">Send this link to your players. The password is part of it, so only people with the link can join.</p>
          <div class="row" style="gap:6px"><input id="h-link" readonly value="${esc(H.S.link)}" style="flex:1;font-size:12px"><button class="primary small" id="h-copy">Copy link</button></div></div>
        <div class="card"><h3>At the table</h3><div id="h-people"></div></div>
        <div class="card"><h3>📜 Show players</h3>
          <div class="row" style="gap:6px;flex-wrap:wrap"><button class="small" id="h-entry">📖 An entry…</button>${maps.length ? `<select id="h-map" style="width:auto"><option value="">🗺 A map…</option>${maps.map(m => `<option value="${m.id}">${esc(m.name)}</option>`).join('')}</select>` : ''}<button class="small" id="h-note">✍️ A note…</button></div>
          <p class="muted small">Players see the entry’s picture, summary, details and text, never its GM secret.</p><div id="h-hos"></div></div>
        <div class="card"><h3>⚔️ Combat and battle map</h3><p class="muted small" style="margin-top:0">Players see these live while you run them: open the <a href="#/combat">Combat tracker</a> or the <a href="#/battle">Battle map</a> and they follow along. Hidden creatures stay hidden.</p><p class="small" id="h-live"></p></div>
      </div><div>
        <div class="card" id="h-table"></div>
        <div class="card" id="h-notes"></div>
      </div></div>`;
    main.querySelector('#h-copy').onclick = () => navigator.clipboard.writeText(H.S.link).then(() => toast('Link copied. Send it to your players.'), () => main.querySelector('#h-link').select());
    main.querySelector('#h-stop').onclick = async () => { if (await confirmDialog('Stop hosting? Players are disconnected. Starting again later uses the same link.', 'Stop hosting')) { H.stopHosting(); } };
    main.querySelector('#h-entry').onclick = () => pickEntryDialog('Show players an entry', null, async e => { await H.shareEntry(e.id); toast(`Showing “${e.name}” to your players`); });
    main.querySelector('#h-map')?.addEventListener('change', async ev => { const id = ev.target.value; ev.target.value = ''; if (!id) return; try { await H.shareMap(id); toast('Map shown to your players'); } catch (e) { toast(e.message); } });
    main.querySelector('#h-note').onclick = () => openModal(`<h2>✍️ Show players a note</h2><label>Title</label><input id="hn-t" placeholder="A letter sealed with red wax" autofocus><label>Text</label><textarea id="hn-b" rows="8"></textarea><div class="modal-actions"><button data-a="no">Cancel</button><button class="primary" data-a="yes">Show players</button></div>`, m => {
      m.querySelector('[data-a=no]').onclick = closeModal;
      m.querySelector('[data-a=yes]').onclick = async () => { await H.shareNote(m.querySelector('#hn-t').value.trim(), m.querySelector('#hn-b').value); closeModal(); toast('Note shown to your players'); };
    });
    main.querySelector('#h-hos').addEventListener('click', e => { const id = e.target.closest('[data-hdel]')?.dataset.hdel; if (id) H.removeHandout(id); });
    main.querySelector('#h-people').addEventListener('click', async e => { const id = e.target.closest('[data-kick]')?.dataset.kick; if (id && await confirmDialog('Remove this player from the session? They can’t rejoin with this link.', 'Remove')) H.kick(id); });
    const upTable = tableBox(main.querySelector('#h-table')), upNotes = notesBox(main.querySelector('#h-notes'));
    main.querySelector('#h-table').insertAdjacentHTML('beforeend', '<button class="small" id="h-clear" style="margin-top:8px">Clear the log</button>');
    main.querySelector('#h-clear').onclick = () => H.clearLog();
    paint = () => {
      const ppl = H.people(), el = main.querySelector('#h-people'); if (!el) return;
      el.innerHTML = ppl.length > 1 ? ppl.map(p => `<div class="row tp-row"><span>${p.gm ? '🎙' : '🧑'}</span><b>${esc(p.name)}</b>${p.self ? '<span class="muted small">you</span>' : `<span style="flex:1"></span><button class="icon small" data-kick="${esc(p.id)}" title="Remove from the session">✕</button>`}</div>`).join('') : '<p class="muted small" style="margin:0">Nobody yet. Send your players the link above.</p>';
      main.querySelector('#h-hos').innerHTML = (H.S.st.handouts.get() || []).map(h => handoutHTML(h, true)).join('') || '<p class="muted small">Nothing shown yet.</p>';
      const c = H.S.st.combat.get(), b = H.S.st.battle.get();
      main.querySelector('#h-live').innerHTML = [c ? `⚔️ Combat: <b>${esc(c.name || 'Combat')}</b>, ${c.started ? `round ${c.round}` : 'not started'}, ${c.list?.length || 0} in the order` : '⚔️ No combat shared yet.', b ? `🗺 Battle map: ${b.tokens?.length || 0} tokens` : '🗺 No battle map shared yet.'].join('<br>');
      upTable(); upNotes();
    };
    paint();
  };
  let paint = null;
  const onHost = () => { if (H.hosting() && paint && main.querySelector('#h-people')) paint(); else draw(); };
  window.addEventListener('lf-host', onHost);
  const tick = setInterval(() => paint && main.querySelector('#h-people') && paint(), 30000);
  draw();
  return () => { window.removeEventListener('lf-host', onHost); clearInterval(tick); };
}

// ---------- a player: #/table/<room>/<password> ----------
export function renderTable(main, roomId, pass) {
  document.body.classList.add('player-view', 'table-view');
  const saved = H.savedJoin();
  if (!roomId && saved) { roomId = saved.roomId; pass = saved.pass; }
  let tab = 'handouts', sub = null, seen = new Set(), paint = null;
  const keepClass = () => document.body.classList.add('player-view', 'table-view');
  const askName = () => {
    main.innerHTML = `<div class="tv-join card"><h1>🎲 Join the table</h1>${roomId ? `<p class="muted">Your GM invited you to a session. What should everyone call you?</p>
      <label>Your name (or your character’s)</label><input id="tj-name" value="${esc(saved?.roomId === roomId ? saved.name : '')}" placeholder="e.g. Mira the bard" autofocus>
      <button class="primary" id="tj-go" style="margin-top:12px">Join</button><p class="small" id="tj-err" style="color:var(--danger)"></p>` : '<p>Open the link your GM sent you to join their table.</p>'}
      <p class="muted small" style="margin-top:14px">Nothing to install and no account. You connect straight to your GM’s Loreforge.</p><a href="#/worlds" class="small">← Back to Loreforge</a></div>`;
    const btn = main.querySelector('#tj-go'); if (!btn) return;
    const go2 = async () => { const name = main.querySelector('#tj-name').value.trim(); if (!name) return; btn.disabled = true; btn.textContent = 'Connecting…'; try { await H.joinTable(roomId, pass, name); draw(); } catch (e) { main.querySelector('#tj-err').textContent = e.message || String(e); btn.disabled = false; btn.textContent = 'Join'; } };
    btn.onclick = go2; main.querySelector('#tj-name').onkeydown = e => { if (e.key === 'Enter') go2(); };
  };
  async function showTab() {
    if (sub) { try { sub(); } catch { /* already gone */ } sub = null; keepClass(); }
    const box = main.querySelector('#tv-body'); if (!box) return;
    main.querySelectorAll('[data-tvt]').forEach(b => b.classList.toggle('on', b.dataset.tvt === tab));
    if (tab === 'combat') { const { renderPlayerView } = await import('./combat.js'); sub = renderPlayerView(box); keepClass(); }
    else if (tab === 'battle') { const { renderPlayerBattle } = await import('./battle.js'); sub = renderPlayerBattle(box); keepClass(); }
    else if (tab === 'table') { box.innerHTML = '<div class="card" id="tv-tbl"></div>'; const up = tableBox(box.querySelector('#tv-tbl')); paint = up; up(); }
    else if (tab === 'notes') { box.innerHTML = '<div class="card" id="tv-nt"></div>'; const up = notesBox(box.querySelector('#tv-nt')); paint = up; up(); }
    else { paint = () => { const hos = H.S.st?.handouts.get() || []; box.innerHTML = hos.length ? `<div class="ho-list">${hos.map(h => handoutHTML(h, false)).join('')}</div>` : '<div class="empty"><div class="big">📜</div>Nothing yet. Handouts your GM shows you appear here.</div>'; }; paint(); }
  }
  function draw() {
    if (!H.joined()) return askName();
    const info = H.S.st.info.get() || {};
    main.innerHTML = `<div class="tv"><div class="tv-head"><div><h1>🎲 ${esc(info.world || 'The table')}</h1><div class="muted small" id="tv-who"></div></div><span style="flex:1"></span><button class="small" id="tv-name">✎ ${esc(H.S.name)}</button><button class="small" id="tv-leave">Leave</button></div>
      <div class="tv-tabs">${[['handouts', '📜 Handouts'], ['combat', '⚔️ Initiative'], ['battle', '🗺 Battle map'], ['table', '🎲 Dice & chat'], ['notes', '📝 Party notes']].map(([k, l]) => `<button data-tvt="${k}">${l}<b class="nav-badge hidden" data-badge="${k}"></b></button>`).join('')}</div>
      <div id="tv-body" class="tv-body"></div></div>`;
    main.querySelectorAll('[data-tvt]').forEach(b => b.onclick = () => { tab = b.dataset.tvt; paint = null; badge(tab, 0); showTab(); });
    main.querySelector('#tv-leave').onclick = async () => { if (await confirmDialog('Leave the table? You can come back with the same link.', 'Leave')) { await H.leaveTable({ forget: true }); go('#/worlds'); } };
    main.querySelector('#tv-name').onclick = () => openModal(`<h2>Your name at the table</h2><input id="rn" value="${esc(H.S.name)}" autofocus><div class="modal-actions"><button data-a="no">Cancel</button><button class="primary" data-a="yes">Save</button></div>`, m => {
      m.querySelector('[data-a=no]').onclick = closeModal; m.querySelector('[data-a=yes]').onclick = async () => { const v = m.querySelector('#rn').value.trim(); if (v) { await H.rename(v); draw(); } closeModal(); };
    });
    seen = new Set((H.S.st.handouts.get() || []).map(h => h.id));
    who(); showTab();
  }
  const badge = (k, n) => { const b = main.querySelector(`[data-badge="${k}"]`); if (b) { b.textContent = n; b.classList.toggle('hidden', !n); } };
  const who = () => { const h1 = main.querySelector('.tv-head h1'), wn = H.S.st?.info.get()?.world; if (h1 && wn) h1.textContent = `🎲 ${wn}`; const el = main.querySelector('#tv-who'); if (el) { const p = H.people(), gm = p.find(x => x.gm); el.textContent = `${gm ? `GM: ${gm.name}` : 'Waiting for the GM…'} · At the table: ${p.filter(x => !x.gm).map(x => x.self ? `${x.name} (you)` : x.name).join(', ')}`; } };
  const onHost = () => {
    if (!H.joined()) return;
    if (!main.querySelector('.tv')) return draw();
    who();
    // a new handout: say so, and mark the tab if you're elsewhere
    const hos = H.S.st.handouts.get() || [], fresh = hos.filter(h => !seen.has(h.id));
    if (fresh.length) { fresh.forEach(h => seen.add(h.id)); toast(`📜 New handout: ${fresh[0].title}`); if (tab !== 'handouts') badge('handouts', fresh.length); }
    if (paint && (tab === 'handouts' || tab === 'table' || tab === 'notes')) paint();
  };
  window.addEventListener('lf-host', onHost);
  main.addEventListener('click', e => { const h = e.target.closest('.ho'); if (!h || e.target.closest('button') || H.S.role === 'gm') return; const ho = (H.S.st?.handouts.get() || []).find(x => x.id === h.dataset.ho); if (ho) openModal(`<div class="ho-big">${handoutHTML(ho, false)}</div><div class="modal-actions"><button class="primary" data-a="ok">Close</button></div>`, m => { m.classList.add('modal-wide'); m.querySelector('[data-a=ok]').onclick = closeModal; }); });
  const tick = setInterval(() => { if (tab === 'table' && paint) paint(); }, 30000);
  // came back to the same table (a reload): reconnect without asking again
  if (!H.joined() && roomId && saved?.roomId === roomId && saved.name) H.joinTable(roomId, pass, saved.name).then(draw).catch(() => askName());
  else draw();
  return () => { window.removeEventListener('lf-host', onHost); clearInterval(tick); if (sub) try { sub(); } catch { /* gone */ } document.body.classList.remove('player-view', 'table-view'); };
}
