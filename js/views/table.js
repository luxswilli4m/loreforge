// 🎙 Host a session (#/host, the GM) and the players' table (#/table/<room>/<password>).
import { W, realMaps, save } from '../store.js';
import { esc, md, toast, openModal, closeModal, confirmDialog, go } from '../util.js';
import * as A from '../assets.js';
import * as H from '../host.js';
import { pickEntryDialog } from './graph.js';
import { ABIL, SKILLS, sgn } from './sheet.js';
import { CONDS } from './combat.js';

// what a GM can ask for: initiative, a skill, a saving throw, an ability check, or any dice
const ASKS = [['init:', 'Initiative'], ...SKILLS.map(([k, l]) => [`skill:${k}`, l]), ...ABIL.map(([k, l]) => [`save:${k}`, `${l} saving throw`]), ...ABIL.map(([k, l]) => [`abil:${k}`, `${l} check`]), ['custom:', 'Custom dice…']];
const askLabel = v => ASKS.find(a => a[0] === v)?.[1] || v;
// the bonus a player's sheet gives to what was asked
function askMod(a, pc) {
  if (!pc) return null;
  if (a.kind === 'init') return pc.init; if (a.kind === 'skill') return pc.skills?.[a.key]; if (a.kind === 'save') return pc.saves?.[a.key]; if (a.kind === 'abil') return pc.abil?.[a.key]?.[1];
  return null;
}
const d20 = () => 1 + Math.floor(Math.random() * 20);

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
        <div class="card"><h3>Invite players</h3>
          <div class="h-invite"><div class="h-qr" id="h-qr" title="Players can scan this with their phone camera"></div><div style="flex:1;min-width:0">
            <div class="h-code"><span class="muted small">Table code</span><b>${esc(H.S.code || '')}</b><span class="muted small">Password</span><b>${esc((H.S.pass || '').replace(/-/g, ' '))}</b></div>
            <div class="row" style="gap:6px;margin-top:8px"><input id="h-link" readonly value="${esc(H.S.short || H.S.link)}" style="flex:1;font-size:12px"><button class="primary small" id="h-copy">Copy link</button></div>
            <p class="muted small" style="margin:6px 0 0">Send the link, let them scan the code, or read out the table code and password: they type them on Loreforge’s <b>Join a table</b> page. The password keeps everyone else out. <a href="#" id="h-long">Copy the full link</a> (works even if the code lookup is slow).</p>
          </div></div></div>
        <div class="card"><h3>At the table</h3><div id="h-people"></div><p class="muted small" style="margin:8px 0 0">Link each player to the character they play: they get its sheet on their screen, can track its HP, spell slots and conditions, and their rolls use its bonuses.</p></div>
        <div class="card" id="h-ask"></div>
        <div class="card"><h3>📜 Show players</h3>
          <div class="row" style="gap:6px;flex-wrap:wrap"><button class="small" id="h-entry">📖 An entry…</button>${maps.length ? `<select id="h-map" style="width:auto"><option value="">🗺 A map…</option>${maps.map(m => `<option value="${m.id}">${esc(m.name)}</option>`).join('')}</select>` : ''}<button class="small" id="h-note">✍️ A note…</button></div>
          <p class="muted small">Players see the entry’s picture, summary, details and text, never its GM secret.</p><div id="h-hos"></div></div>
        <div class="card"><h3>⚔️ Combat and battle map</h3><p class="muted small" style="margin-top:0">Players see these live while you run them: open the <a href="#/combat">Combat tracker</a> or the <a href="#/battle">Battle map</a> and they follow along. Hidden creatures stay hidden.</p><p class="small" id="h-live"></p>
          <label class="check"><input type="checkbox" id="h-fog" ${w.settings?.noFog ? '' : 'checked'}> Fog of war <span class="small muted">(off: players always see the whole battle map)</span></label></div>
      </div><div>
        <div class="card" id="h-table"></div>
        <div class="card" id="h-notes"></div>
      </div></div>`;
    main.querySelector('#h-fog').onchange = e => { w.settings = w.settings || {}; w.settings.noFog = !e.target.checked; save(); toast(e.target.checked ? 'Fog of war can be used on the battle map' : 'No fog of war: players always see the whole map'); const b = H.S.st?.battle.get(); if (!e.target.checked && b?.fog) H.S.st.battle.set({ ...b, fog: null }); };
    main.querySelector('#h-copy').onclick = () => navigator.clipboard.writeText(H.S.short || H.S.link).then(() => toast('Link copied. Send it to your players.'), () => main.querySelector('#h-link').select());
    main.querySelector('#h-long').onclick = e => { e.preventDefault(); navigator.clipboard.writeText(H.S.link).then(() => toast('Full link copied')); };
    drawQR(main.querySelector('#h-qr'), H.S.short || H.S.link);
    main.querySelector('#h-stop').onclick = async () => { if (await confirmDialog('Stop hosting? Players are disconnected. Starting again later uses the same link.', 'Stop hosting')) { H.stopHosting(); } };
    main.querySelector('#h-entry').onclick = () => pickEntryDialog('Show players an entry', null, async e => { await H.shareEntry(e.id); toast(`Showing “${e.name}” to your players`); });
    main.querySelector('#h-map')?.addEventListener('change', async ev => { const id = ev.target.value; ev.target.value = ''; if (!id) return; try { await H.shareMap(id); toast('Map shown to your players'); } catch (e) { toast(e.message); } });
    main.querySelector('#h-note').onclick = () => openModal(`<h2>✍️ Show players a note</h2><label>Title</label><input id="hn-t" placeholder="A letter sealed with red wax" autofocus><label>Text</label><textarea id="hn-b" rows="8"></textarea><div class="modal-actions"><button data-a="no">Cancel</button><button class="primary" data-a="yes">Show players</button></div>`, m => {
      m.querySelector('[data-a=no]').onclick = closeModal;
      m.querySelector('[data-a=yes]').onclick = async () => { await H.shareNote(m.querySelector('#hn-t').value.trim(), m.querySelector('#hn-b').value); closeModal(); toast('Note shown to your players'); };
    });
    main.querySelector('#h-hos').addEventListener('click', e => { const id = e.target.closest('[data-hdel]')?.dataset.hdel; if (id) H.removeHandout(id); });
    main.querySelector('#h-people').addEventListener('change', e => { const s2 = e.target.closest('[data-link]'); if (s2) { H.linkCharacter(s2.dataset.link, s2.value); toast(s2.value ? 'They can now see and keep their character’s sheet' : 'Unlinked'); } });
    main.querySelector('#h-people').addEventListener('click', async e => { const id = e.target.closest('[data-kick]')?.dataset.kick; if (id && await confirmDialog('Remove this player from the session? They can’t rejoin with this link.', 'Remove')) H.kick(id); });
    // asking players for a roll
    drawAsk = () => {
      const box = main.querySelector('#h-ask'); if (!box) return;
      const a = H.S.st.ask.get(), ppl = H.people().filter(p => !p.gm);
      if (!a) {
        box.innerHTML = `<h3>🎲 Ask for a roll</h3><div class="row" style="gap:6px;flex-wrap:wrap"><select id="ak-what" style="width:auto">${ASKS.map(([v, l]) => `<option value="${v}" ${v === askPick ? 'selected' : ''}>${esc(l)}</option>`).join('')}</select><input id="ak-expr" placeholder="e.g. 1d20+2" style="width:120px;${askPick === 'custom:' ? '' : 'display:none'}">
          <select id="ak-who" style="width:auto"><option value="all">Everyone</option>${ppl.map(p => `<option value="${esc(p.id)}">${esc(p.name)}</option>`).join('')}</select></div>
          <label class="check" style="margin-top:6px"><input type="checkbox" id="ak-secret"> Only I see the results</label>
          <button class="primary small" id="ak-go" style="margin-top:6px" ${ppl.length ? '' : 'disabled title="Nobody is at the table yet"'}>Ask</button>
          <p class="muted small">Each player gets a pop-up to roll, with their character’s bonus already added. Initiative goes straight into the combat tracker.</p>`;
        box.querySelector('#ak-what').onchange = e => { askPick = e.target.value; box.querySelector('#ak-expr').style.display = askPick === 'custom:' ? '' : 'none'; };
        box.querySelector('#ak-go').onclick = async () => { const [kind, key] = askPick.split(':'), who = box.querySelector('#ak-who').value; await H.askRoll({ label: kind === 'custom' ? (box.querySelector('#ak-expr').value.trim() || '1d20') : kind === 'skill' ? askLabel(askPick) + ' check' : askLabel(askPick), kind, key, expr: box.querySelector('#ak-expr').value.trim(), to: who === 'all' ? 'all' : [who], secret: box.querySelector('#ak-secret').checked }); };
        return;
      }
      const ans = H.answers[a.id] || {}, wanted = a.to === 'all' ? ppl : ppl.filter(p => a.to.includes(p.id));
      box.innerHTML = `<h3>🎲 ${esc(a.label)}${a.secret ? ' <span class="muted small">(only you see these)</span>' : ''}</h3>
        ${wanted.map(p => { const r = ans[p.id]; return `<div class="row tp-row"><b style="min-width:120px">${esc(p.name)}</b>${r ? `<span class="tl-total" style="min-width:36px;height:32px;font-size:16px">${esc(r.total)}</span><span class="small muted">${esc(r.text)}</span>` : '<span class="muted small">waiting…</span>'}</div>`; }).join('') || '<p class="muted small">Nobody to ask.</p>'}
        <button class="small" id="ak-done" style="margin-top:8px">Done</button>`;
      box.querySelector('#ak-done').onclick = () => H.endAsk();
    };
    const upTable = tableBox(main.querySelector('#h-table')), upNotes = notesBox(main.querySelector('#h-notes'));
    main.querySelector('#h-table').insertAdjacentHTML('beforeend', '<button class="small" id="h-clear" style="margin-top:8px">Clear the log</button>');
    main.querySelector('#h-clear').onclick = () => H.clearLog();
    paint = () => {
      const ppl = H.people(), el = main.querySelector('#h-people'); if (!el) return;
      const chars = w.entries.filter(e => e.type === 'character').sort((a, b) => (w.party.some(p => p.entryId === b.id) - w.party.some(p => p.entryId === a.id)) || a.name.localeCompare(b.name));
      el.innerHTML = ppl.length > 1 ? ppl.map(p => `<div class="row tp-row"><span>${p.gm ? '🎙' : '🧑'}</span><b>${esc(p.name)}</b>${p.self ? '<span class="muted small">you</span>' : `<span style="flex:1"></span><select data-link="${esc(p.id)}" title="The character this player plays: they see its sheet and keep its HP, slots and conditions" style="width:auto;max-width:200px"><option value="">Plays… (no character)</option>${chars.map(e => `<option value="${e.id}" ${H.linkOf(p.id) === e.id ? 'selected' : ''}>🧙 ${esc(e.name)}</option>`).join('')}</select><button class="icon small" data-kick="${esc(p.id)}" title="Remove from the session">✕</button>`}</div>`).join('') : '<p class="muted small" style="margin:0">Nobody yet. Send your players the link above.</p>';
      drawAsk();
      main.querySelector('#h-hos').innerHTML = (H.S.st.handouts.get() || []).map(h => handoutHTML(h, true)).join('') || '<p class="muted small">Nothing shown yet.</p>';
      const c = H.S.st.combat.get(), b = H.S.st.battle.get();
      main.querySelector('#h-live').innerHTML = [c ? `⚔️ Combat: <b>${esc(c.name || 'Combat')}</b>, ${c.started ? `round ${c.round}` : 'not started'}, ${c.list?.length || 0} in the order` : '⚔️ No combat shared yet.', b ? `🗺 Battle map: ${b.tokens?.length || 0} tokens` : '🗺 No battle map shared yet.'].join('<br>');
      upTable(); upNotes();
    };
    paint();
  };
  let paint = null, drawAsk = () => {}, askPick = 'skill:perception';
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
    else if (tab === 'pc') { paint = () => { box.innerHTML = pcHTML(H.myPC()); }; paint(); }
    else if (tab === 'notes') { box.innerHTML = '<div class="card" id="tv-nt"></div>'; const up = notesBox(box.querySelector('#tv-nt')); paint = up; up(); }
    else { paint = () => { const hos = H.S.st?.handouts.get() || []; box.innerHTML = hos.length ? `<div class="ho-list">${hos.map(h => handoutHTML(h, false)).join('')}</div>` : '<div class="empty"><div class="big">📜</div>Nothing yet. Handouts your GM shows you appear here.</div>'; }; paint(); }
  }
  function draw() {
    if (!H.joined()) return askName();
    const info = H.S.st.info.get() || {};
    main.innerHTML = `<div class="tv"><div class="tv-head"><div><h1>🎲 ${esc(info.world || 'The table')}</h1><div class="muted small" id="tv-who"></div></div><span style="flex:1"></span><button class="small" id="tv-name">✎ ${esc(H.S.name)}</button><button class="small" id="tv-leave">Leave</button></div>
      <div class="tv-tabs">${[['handouts', '📜 Handouts'], ...(H.myPC() ? [['pc', '🧙 ' + H.myPC().name]] : []), ['combat', '⚔️ Initiative'], ['battle', '🗺 Battle map'], ['table', '🎲 Dice & chat'], ['notes', '📝 Party notes']].map(([k, l]) => `<button data-tvt="${k}">${l}<b class="nav-badge hidden" data-badge="${k}"></b></button>`).join('')}</div>
      <div id="tv-body" class="tv-body"></div></div>`;
    main.querySelectorAll('[data-tvt]').forEach(b => b.onclick = () => { tab = b.dataset.tvt; paint = null; badge(tab, 0); showTab(); });
    main.querySelector('#tv-leave').onclick = async () => { if (await confirmDialog('Leave the table? You can come back with the same link.', 'Leave')) { await H.leaveTable({ forget: true }); go('#/worlds'); } };
    main.querySelector('#tv-name').onclick = () => openModal(`<h2>Your name at the table</h2><input id="rn" value="${esc(H.S.name)}" autofocus><div class="modal-actions"><button data-a="no">Cancel</button><button class="primary" data-a="yes">Save</button></div>`, m => {
      m.querySelector('[data-a=no]').onclick = closeModal; m.querySelector('[data-a=yes]').onclick = async () => { const v = m.querySelector('#rn').value.trim(); if (v) { await H.rename(v); draw(); } closeModal(); };
    });
    seen = new Set((H.S.st.handouts.get() || []).map(h => h.id));
    who(); showTab(); askPop();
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
    // linked to a character (or unlinked): the tab appears or goes
    const hasPC = !!H.myPC(), tabNow = !!main.querySelector('[data-tvt=pc]');
    if (hasPC !== tabNow || (hasPC && main.querySelector('[data-tvt=pc]').textContent.slice(3) !== H.myPC().name)) { if (!hasPC && tab === 'pc') tab = 'handouts'; return draw(); }
    if (paint && (tab === 'handouts' || tab === 'table' || tab === 'notes' || (tab === 'pc' && !main.querySelector('.pc :focus')))) paint();
    askPop();
  };
  // the GM asked for a roll: a pop-up with the right bonus already added
  let askShown = '';
  function askPop() {
    const a = H.S.st?.ask.get();
    if (!a || H.answered(a) || askShown === a.id || (a.to !== 'all' && !a.to.includes(H.S.selfId))) { if (!a && askShown) { if (document.querySelector('.ask-pop')) closeModal(); askShown = ''; } return; }
    askShown = a.id;
    const pc = H.myPC(), m = askMod(a, pc), custom = a.kind === 'custom';
    openModal(`<div class="ask-pop"><h2>🎲 ${esc(a.gm || 'The GM')} ${a.kind === 'init' ? 'asks you to roll initiative' : `asks for ${custom ? 'a roll' : esc(/^[AEIOU]/.test(a.label) ? 'an ' + a.label : 'a ' + a.label)}`}</h2>
      ${custom ? `<p>Roll <b>${esc(a.expr || a.label)}</b>.</p>` : m != null ? `<p>d20 ${sgn(m)} <span class="muted small">(from ${esc(pc.name)}’s sheet)</span></p>` : `<label>Your bonus</label><input id="ap-mod" type="number" value="0" style="width:90px">`}
      ${a.secret ? '<p class="muted small">Only the GM sees the result.</p>' : ''}
      <div class="modal-actions">${custom ? '' : '<button data-a="dis">Disadvantage</button><button data-a="adv">Advantage</button>'}<button data-a="skip">Not now</button><button class="primary" data-a="roll">🎲 Roll</button></div></div>`, mm => {
      mm.querySelector('[data-a=skip]').onclick = closeModal;
      const go2 = async mode => {
        let total, text, crit = false, fumble = false;
        if (custom) { const { roll } = await import('../tools/dice.js'); const r = roll(a.expr || a.label); total = r.total; text = `${r.input} → ${r.parts.map(p => p.rolls ? `[${p.rolls.filter(x => x.kept).map(x => x.v).join(', ')}]` : p.text).join(' ')}`; }
        else { const bonus = m != null ? m : +(mm.querySelector('#ap-mod')?.value || 0), r1 = d20(), r2 = d20(), die = mode === 'adv' ? Math.max(r1, r2) : mode === 'dis' ? Math.min(r1, r2) : r1;
          total = die + bonus; crit = die === 20; fumble = die === 1; text = `d20${mode ? ` (${mode === 'adv' ? 'advantage' : 'disadvantage'}: ${r1}, ${r2})` : ` [${die}]`} ${sgn(bonus)} = ${total}`; }
        await H.answerAsk(a, { total, text, crit, fumble }); closeModal(); toast(`🎲 ${a.label}: ${total}${a.secret ? ' (sent to the GM)' : ''}`);
      };
      mm.querySelector('[data-a=roll]').onclick = () => go2('');
      mm.querySelector('[data-a=adv]')?.addEventListener('click', () => go2('adv'));
      mm.querySelector('[data-a=dis]')?.addEventListener('click', () => go2('dis'));
    });
  }
  window.addEventListener('lf-host', onHost);
  // the player's own character: roll from it, and keep its HP, slots and conditions
  main.addEventListener('click', async e => {
    const pc = H.myPC(); if (!pc || !e.target.closest('.pc')) return;
    const rl = e.target.closest('[data-roll]'); if (rl) { try { await H.rollAtTable(rl.dataset.roll, rl.dataset.label); toast(`🎲 ${rl.dataset.label}`); } catch (err) { toast(err.message); } return; }
    const hp = e.target.closest('[data-hp]'); if (hp) { const n = Math.max(0, +main.querySelector('#pc-amt').value || 0); if (!n) return toast('Type an amount first'); let { hp: h, temp: t } = pc;
      if (hp.dataset.hp === 'dmg') { const fromTemp = Math.min(t, n); t -= fromTemp; h = Math.max(0, h - (n - fromTemp)); } else if (hp.dataset.hp === 'heal') h = Math.min(pc.hpMax || h + n, h + n); else t = n;
      await H.sendPC({ op: 'hp', hp: h, temp: t }); main.querySelector('#pc-amt').value = ''; return; }
    const sl = e.target.closest('[data-slot]'); if (sl) { const [l, i] = sl.dataset.slot.split(':').map(Number), used = +(pc.spell.slots[l]?.used || 0); await H.sendPC({ op: 'slot', lvl: l, used: i < used ? i : i + 1 }); return; }
    const cd = e.target.closest('[data-cond]'); if (cd) { await H.sendPC({ op: 'cond', k: cd.dataset.cond, on: !pc.conds.includes(cd.dataset.cond) }); return; }
    if (e.target.closest('[data-insp]')) { await H.sendPC({ op: 'insp', on: !pc.insp }); return; }
    const ds = e.target.closest('[data-death]'); if (ds) { const [k, i] = ds.dataset.death.split(':'), d = { ...pc.death }; d[k] = +i < (d[k] || 0) ? +i : +i + 1; await H.sendPC({ op: 'death', ...d }); }
  });
  main.addEventListener('click', e => { const h = e.target.closest('.ho'); if (!h || e.target.closest('button') || H.S.role === 'gm') return; const ho = (H.S.st?.handouts.get() || []).find(x => x.id === h.dataset.ho); if (ho) openModal(`<div class="ho-big">${handoutHTML(ho, false)}</div><div class="modal-actions"><button class="primary" data-a="ok">Close</button></div>`, m => { m.classList.add('modal-wide'); m.querySelector('[data-a=ok]').onclick = closeModal; }); });
  const tick = setInterval(() => { if (tab === 'table' && paint) paint(); }, 30000);
  // came back to the same table (a reload): reconnect without asking again
  if (!H.joined() && roomId && saved?.roomId === roomId && saved.name) H.joinTable(roomId, pass, saved.name).then(draw).catch(() => askName());
  else draw();
  return () => { window.removeEventListener('lf-host', onHost); clearInterval(tick); if (sub) try { sub(); } catch { /* gone */ } document.body.classList.remove('player-view', 'table-view'); };
}

// ---------- a player's own character sheet, on their table screen ----------
function pcHTML(pc) {
  if (!pc) return '<div class="empty"><div class="big">🧙</div>Your GM hasn’t linked you to a character yet.</div>';
  const R = (expr, label, inner, cls = '') => `<button class="pc-roll ${cls}" data-roll="${esc(expr)}" data-label="${esc(label)}" title="Roll ${esc(label)} for the table">${inner}</button>`;
  const md2 = n => `1d20${n >= 0 ? '+' : ''}${n}`;
  const lvls = Object.keys(pc.spell?.slots || {}).filter(l => +pc.spell.slots[l]?.max).sort((a, b) => a - b);
  return `<div class="pc">
    <div class="pc-head">${pc.img ? `<img ${A.src(pc.img)} alt="" class="pc-img">` : '<div class="pc-img pc-noimg">🧙</div>'}<div><h2>${esc(pc.name)}</h2><div class="muted">${esc([pc.cls, pc.level && 'level ' + pc.level].filter(Boolean).join(', '))}</div>
      <div class="pc-stats"><span><b>${esc(pc.ac)}</b> AC</span><span><b>${esc(pc.speed)}</b> speed</span>${R(md2(pc.init), 'Initiative', `<b>${sgn(pc.init)}</b> initiative`)}<span><b>${sgn(pc.prof)}</b> proficiency</span><span><b>${esc(pc.pp)}</b> passive Perception</span><button class="pc-roll ${pc.insp ? 'on' : ''}" data-insp title="Inspiration">✨ ${pc.insp ? 'Inspired' : 'Inspiration'}</button></div></div></div>
    <div class="pc-grid"><div class="card pc-hp"><h3>Hit points</h3>${!pc.hpMax ? '<p class="muted small">Your GM hasn’t set this character’s hit points yet.</p>' : ''}<div class="pc-hpbig"><b>${pc.hpMax ? pc.hp : '—'}</b><span class="muted">/ ${pc.hpMax || '—'}</span>${pc.temp ? `<span class="pc-temp">+${pc.temp} temp</span>` : ''}</div>
      <div class="pc-bar"><i style="width:${pc.hpMax ? Math.max(0, Math.min(100, pc.hp / pc.hpMax * 100)) : 0}%"></i></div>
      <div class="row" style="gap:6px;margin-top:8px"><input id="pc-amt" type="number" min="0" placeholder="Amount" style="width:90px"><button class="small" data-hp="dmg">Damage</button><button class="small" data-hp="heal">Heal</button><button class="small" data-hp="temp">Set temp</button></div>
      ${pc.hpMax && pc.hp <= 0 ? `<div class="pc-death"><b>Death saves</b><div>Successes ${[0, 1, 2].map(i => `<button class="pip ${i < (pc.death.s || 0) ? 'on ok' : ''}" data-death="s:${i}"></button>`).join('')}</div><div>Failures ${[0, 1, 2].map(i => `<button class="pip ${i < (pc.death.f || 0) ? 'on bad' : ''}" data-death="f:${i}"></button>`).join('')}</div>${R('1d20', 'Death saving throw', '🎲 Roll a death save')}</div>` : ''}
      <h3 style="margin-top:12px">Conditions</h3><div class="pc-conds">${Object.keys(CONDS).map(k => `<button class="pc-cond ${pc.conds.includes(k) ? 'on' : ''}" data-cond="${esc(k)}">${esc(CONDS[k]?.[0] || '')} ${esc(k)}</button>`).join('')}</div></div>
    <div class="card"><h3>Abilities <span class="muted small">(click to roll)</span></h3><div class="pc-abil">${ABIL.map(([k, l]) => R(md2(pc.abil[k][1]), `${l} check`, `<span class="muted small">${l.slice(0, 3)}</span><b>${sgn(pc.abil[k][1])}</b><span class="small">${pc.abil[k][0]}</span>`)).join('')}</div>
      <h3 style="margin-top:12px">Saving throws</h3><div class="pc-list">${ABIL.map(([k, l]) => R(md2(pc.saves[k]), `${l} saving throw`, `<span>${pc.saveProf[k] ? '●' : '○'} ${l}</span><b>${sgn(pc.saves[k])}</b>`)).join('')}</div></div>
    <div class="card"><h3>Skills</h3><div class="pc-list">${SKILLS.map(([k, l]) => R(md2(pc.skills[k]), l, `<span>${+pc.skillProf[k] === 2 ? '◉' : +pc.skillProf[k] ? '●' : '○'} ${l}</span><b>${sgn(pc.skills[k])}</b>`)).join('')}</div></div>
    ${pc.attacks.length ? `<div class="card"><h3>Attacks</h3><div class="pc-list">${pc.attacks.map(a => `<div class="pc-atk"><b>${esc(a.name)}</b>${R(md2(+a.hit || 0), `${a.name} to hit`, `${sgn(+a.hit || 0)} to hit`)}${a.dmg ? R(a.dmg, `${a.name} damage`, `${esc(a.dmg)} ${esc(a.type || '')}`) : ''}</div>`).join('')}</div></div>` : ''}
    ${pc.spell ? `<div class="card"><h3>Spells${pc.spell.dc ? ` <span class="muted small">save DC ${pc.spell.dc} · attack ${sgn(pc.spell.atk)}</span>` : ''}</h3>
      ${lvls.length ? `<div class="pc-slots">${lvls.map(l => { const s2 = pc.spell.slots[l]; return `<div><span class="muted small">Level ${l}</span> ${Array.from({ length: +s2.max }, (_, i) => `<button class="pip ${i < (+s2.used || 0) ? 'on' : ''}" data-slot="${l}:${i}" title="Mark a level ${l} slot used"></button>`).join('')}</div>`; }).join('')}</div>` : ''}
      ${pc.spell.atk != null ? R(md2(pc.spell.atk), 'Spell attack', '🎲 Spell attack') : ''}
      <div class="pc-spells">${pc.spell.list.map(x => `<span class="pc-spell ${x.p ? 'prep' : ''}" title="${x.l ? 'Level ' + x.l : 'Cantrip'}${x.p ? ', prepared' : ''}">${x.l ? `<small>${x.l}</small>` : ''}${esc(x.n)}</span>`).join('')}</div></div>` : ''}
    ${pc.features ? `<div class="card"><h3>Features</h3><div class="small">${md(pc.features)}</div></div>` : ''}
    ${pc.items.length ? `<div class="card"><h3>Gear</h3><p class="small">${pc.items.map(esc).join(', ')}</p></div>` : ''}
    </div></div>`;
}

// ---------- a QR code for the invite ----------
async function drawQR(box, text) {
  if (!box || !text) return;
  const { default: qrcode } = await import('../vendor/qrcode.js');
  const q = qrcode(0, 'M'); q.addData(text); q.make();
  const n = q.getModuleCount(), px = 4, pad = 4, size = (n + pad * 2) * px, cv = document.createElement('canvas');
  cv.width = cv.height = size; const g = cv.getContext('2d'); g.fillStyle = '#fff'; g.fillRect(0, 0, size, size); g.fillStyle = '#000';
  for (let r = 0; r < n; r++) for (let c = 0; c < n; c++) if (q.isDark(r, c)) g.fillRect((c + pad) * px, (r + pad) * px, px, px);
  box.innerHTML = ''; box.append(cv);
}

// ---------- join with a table code ----------
export function renderJoin(main, code, pass) {
  document.body.classList.add('player-view', 'table-view');
  const saved = H.savedJoin();
  main.innerHTML = `<div class="tv-join card"><h1>🎲 Join a table</h1><p class="muted">Type the table code and password your GM gave you.</p>
    <label>Table code</label><input id="jn-code" value="${esc(H.cleanCode(code || ''))}" placeholder="e.g. AMBER-RAVEN-42" autocapitalize="characters" spellcheck="false">
    <label>Password</label><input id="jn-pass" value="${esc((H.cleanPass(pass || '')).replace(/-/g, ' '))}" placeholder="three words, e.g. frost willow cobalt" autocapitalize="none" spellcheck="false">
    <label>Your name (or your character’s)</label><input id="jn-name" value="${esc(saved?.name || '')}" placeholder="e.g. Mira the bard">
    <button class="primary" id="jn-go" style="margin-top:12px">Join</button><p class="small" id="jn-err" style="color:var(--danger)"></p>
    <p class="muted small" style="margin-top:14px">Nothing to install and no account. You connect straight to your GM’s Loreforge.</p><a href="#/worlds" class="small">← Back to Loreforge</a></div>`;
  const btn = main.querySelector('#jn-go'), err = main.querySelector('#jn-err');
  const go2 = async () => {
    const c = main.querySelector('#jn-code').value, p = main.querySelector('#jn-pass').value, name = main.querySelector('#jn-name').value.trim();
    if (!name) { err.textContent = 'Add your name so everyone knows who you are'; return; }
    btn.disabled = true; btn.textContent = 'Finding the table…'; err.textContent = '';
    try {
      const roomId = await H.findTable(c, p); btn.textContent = 'Joining…';
      await H.joinTable(roomId, H.cleanPass(p), name);
      go('#/table');
    } catch (e) { err.textContent = e.message || String(e); btn.disabled = false; btn.textContent = 'Join'; }
  };
  btn.onclick = go2; main.querySelectorAll('input').forEach(i => i.onkeydown = e => { if (e.key === 'Enter') go2(); });
  (main.querySelector(code ? (pass ? '#jn-name' : '#jn-pass') : '#jn-code'))?.focus();
}
