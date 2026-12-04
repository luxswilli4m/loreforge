// Story Forge page: request → story grounded in the world → save as quest / entries / handout.
import { W, TYPES, getEntry, newEntry, uid, save } from '../store.js';
import { npcTemplate, npcOptions, npcById, monsterToSheet, statblockHTML } from '../gen/statblocks.js';
import { ensureSheet, speedText } from './sheet.js';
import { esc, md, go, toast, openModal, closeModal, typeColor, mentionLink, query } from '../util.js';
import { gatherContext } from '../tools/storyforge.js';
import { KINDS, TONES, RECIPES, SLOT_LABEL, forgeStory, compose, tablesFor } from '../tools/recipes.js';
import { makePerson } from './builder.js';

const req = { kind: 'bounty', text: '', location: '', ties: [], tone: 'Heroic', level: 3, tables: {} };
let result = null;
const locks = new Set(); // slots you've locked: rolling again keeps them
const PLACEHOLDER = {
  bounty: 'e.g. a cult assassin hiding in the docks who killed a priest',
  quest: 'e.g. recover a stolen relic before the festival',
  rumours: 'e.g. gossip about the new governor',
  mystery: 'e.g. a poisoning at the guild feast',
  heist: 'e.g. lift the duke’s seal from his own study',
  festival: 'e.g. the midsummer fair goes wrong',
  travel: 'e.g. a week on the mountain road to the monastery',
  npc: 'e.g. a nervous priest who knows too much',
  encounter: 'e.g. smugglers caught unloading at night',
};

export function render(main) {
  const w = W();
  const q = query();
  if (q.loc && getEntry(q.loc)) { req.location = q.loc; history.replaceState(null, '', '#/forge'); }
  if (q.kind && KINDS[q.kind]) req.kind = q.kind;
  const locs = w.entries.filter(e => e.type === 'location').sort((a, b) => a.name.localeCompare(b.name));
  const ctx = gatherContext(req.location, []);
  const tieCands = w.entries.filter(e => e.type === 'faction' || e.type === 'lore' || (e.type === 'character' && ctx.people.includes(e)))
    .sort((a, b) => (ctx.factions.includes(b) - ctx.factions.includes(a)) || a.name.localeCompare(b.name));
  main.innerHTML = `
    <div class="page-head"><h1>Story Forge</h1><span class="muted small">Pick what you need. It’s built from your world first: its places, rivalries, faiths, festivals, quests and history. Then lock what you like and roll the rest.</span></div>
    <div class="forge">
      <div class="card forge-form">
        <label>What should I forge?</label>
        <div class="kind-grid">${Object.entries(KINDS).map(([k, v]) => `<button class="kind ${req.kind === k ? 'on' : ''}" data-kind="${k}" title="${v.desc}"><span>${v.icon}</span>${v.label}</button>`).join('')}</div>
        <label>Your request <span class="muted">(optional)</span></label>
        <textarea id="ftext" rows="3" placeholder="${esc(PLACEHOLDER[req.kind])}">${esc(req.text)}</textarea>
        <label>Set in</label>
        <select id="floc"><option value="">— anywhere (invent a place) —</option>${locs.map(l => `<option value="${l.id}" ${req.location === l.id ? 'selected' : ''}>${esc(l.name)}</option>`).join('')}</select>
        ${ctx.loc ? `<p class="small muted ctx-note">Knows about: ${[ctx.ruler && `ruler ${esc(ctx.ruler.name)}`, ctx.places.length && `${ctx.places.length} districts/landmarks`, ctx.people.length && `${ctx.people.length} locals`, ctx.factions.length && `${ctx.factions.length} factions`].filter(Boolean).join(' · ') || 'just the place itself — add links to it for richer stories'}</p>` : ''}
        <label>Tie it into <span class="muted">(factions, religions, lore)</span></label>
        <div class="filters tie-list">${tieCands.length ? tieCands.map(e => `<button class="chip ${req.ties.includes(e.id) ? 'on' : ''}" style="--tc:${typeColor(e.type)}" data-tie="${e.id}">${TYPES[e.type].ih} ${esc(e.name)}</button>`).join('') : '<span class="muted small">Add factions or lore (e.g. a religion) to your Encyclopaedia to tie them in.</span>'}</div>
        <div class="row">
          <div><label>Tone</label><select id="ftone">${TONES.map(t => `<option ${req.tone === t ? 'selected' : ''}>${t}</option>`).join('')}</select></div>
          <div class="shrink" style="width:110px"><label>Party level</label><input id="flvl" type="number" min="1" max="20" value="${req.level}"></div>
        </div>
        <button class="primary forge-go" id="fgo">🔮 Forge it</button>
      </div>
      <div class="forge-out" id="fout">${result ? '' : `<div class="empty forge-empty"><div class="big">🔮</div><b>Your story will appear here.</b><br>Pick what you need, where it happens and what it ties into, then press <b>Forge it</b>. Every part can then be locked, re-rolled, rolled from one of your own random tables, or rewritten by hand.</div>`}</div>
    </div>`;
  const $m = s => main.querySelector(s);
  if (result) drawResult();

  main.querySelectorAll('[data-kind]').forEach(b => b.onclick = () => { if (req.kind !== b.dataset.kind) locks.clear(); req.kind = b.dataset.kind; render(main); });
  $m('#ftext').oninput = e => req.text = e.target.value;
  $m('#floc').onchange = e => { req.location = e.target.value; render(main); };
  main.querySelectorAll('[data-tie]').forEach(b => b.onclick = () => { const id = b.dataset.tie; req.ties = req.ties.includes(id) ? req.ties.filter(x => x !== id) : [...req.ties, id]; b.classList.toggle('on'); });
  $m('#ftone').onchange = e => req.tone = e.target.value;
  $m('#flvl').oninput = e => req.level = +e.target.value || 1;
  $m('#fgo').onclick = forge;

  async function forge() {
    // people are made by the one character builder, in the place you picked
    if (req.kind === 'npc') { const { openBuilder } = await import('./builder.js'); openBuilder({ depth: 'story', homeId: req.location || '', role: (req.text || '').trim() || undefined, title: 'Story Forge: a character' }); return; }
    const out = $m('#fout');
    out.innerHTML = `<div class="forge-busy"><div class="spinner"></div><span>Forging…</span></div>`;
    $m('#fgo').disabled = true;
    try {
      result = await forgeStory(req, result?.kind === req.kind ? result : null, locks);
      drawResult();
    } catch (e) {
      out.innerHTML = `<div class="card forge-error"><h3>That didn’t work</h3><p>${esc(e.message)}</p></div>`;
    }
    const g = $m('#fgo'); if (g) g.disabled = false;
  }
  // re-roll one slot, or rebuild the words after a slot was edited by hand
  async function reroll(k) { result = await forgeStory(req, result, locks, k); drawResult(); }
  function recompose() { result = compose(req, gatherContext(req.location, req.ties), result.slots, result.base); drawResult(); }

  function refHTML(x) {
    if (!x) return '';
    if (x.id && getEntry(x.id)) return mentionLink(x.id);
    return `<b>${esc(x.name)}</b>`;
  }

  function drawResult() {
    const r = result, out = $m('#fout');
    const list = (title, arr, cls = '') => arr?.length ? `<h4>${title}</h4><ul class="${cls}">${arr.map(x => `<li>${esc(x)}</li>`).join('')}</ul>` : '';
    const loc = getEntry(r.location);
    out.innerHTML = `
      ${r.kind === 'bounty' && r.target ? `<div class="wanted">
        <div class="wanted-nail l"></div><div class="wanted-nail r"></div>
        <div class="wanted-head">WANTED</div>
        <div class="wanted-sub">${r.target.type === 'creature' ? 'for the slaying of' : 'dead or alive'}</div>
        <div class="wanted-portrait">${r.target.type === 'creature' ? '🐉' : '👤'}</div>
        <div class="wanted-name">${esc(r.target.name)}</div>
        <p class="wanted-crime">${esc(r.target.crime ? `For having ${r.target.crime}.` : r.target.description)}</p>
        <div class="wanted-reward">REWARD<br><span>${esc(r.reward)}</span></div>
        <div class="wanted-foot">Apply to ${esc(r.giver?.name || 'the authorities')}${loc ? ` · ${esc(loc.name)}` : ''}</div>
      </div>` : ''}
      <div class="card forge-result">
        <div class="row" style="align-items:flex-start"><div>
          <span class="tag">${KINDS[r.kind]?.icon} ${KINDS[r.kind]?.label} · 🔮 from your world</span>
          <h2 style="margin:6px 0">${esc(r.title)}</h2></div></div>
        ${r.hook ? `<blockquote class="forge-hook">${esc(r.hook)}</blockquote>` : ''}
        ${r.summary ? `<p>${esc(r.summary)}</p>` : ''}
        <div class="forge-cols">
          <div>
            ${r.target ? `<h4>${r.kind === 'npc' ? 'Character' : 'Target'}</h4><p>${refHTML(r.target)}${r.target.id ? '' : ` <span class="muted small">(new ${TYPES[r.target.type]?.label.toLowerCase()})</span>`}<br>${esc(r.target.description || '')}</p>` : ''}
            ${r.kind === 'npc' ? profileHTML(r.target) : ''}
            ${r.giver ? `<h4>Quest giver</h4><p>${refHTML(r.giver)}${r.giver.description && !r.giver.id ? `<br><span class="muted small">${esc(r.giver.description)}</span>` : ''}</p>` : ''}
            ${r.reward ? `<h4>Reward</h4><p>${esc(r.reward)}</p>` : ''}
            ${r.ties?.length ? `<h4>Woven into</h4><ul class="link-list">${r.ties.map(t => `<li>${t.id && getEntry(t.id) ? `<span class="type-dot" style="--tc:${typeColor(getEntry(t.id).type)}"></span>${mentionLink(t.id)}` : `<b>${esc(t.name)}</b>`}<span class="muted small">${t.rel ? `<b>${esc(t.rel)}</b> · ` : ''}${esc(t.detail || '')}</span></li>`).join('')}</ul>` : ''}
          </div>
          <div>
            ${list('Objectives', r.objectives, 'checks-list')}
            ${list('Clues', r.clues)}
            ${list('Complications', r.complications)}
            ${list('Rumours', r.rumours)}
            ${list('Plot hooks', r.hooks)}
          </div>
        </div>
        ${statsHTML(r)}
        ${r.twist || r.target?.secret ? `<div class="secret"><div class="secret-label">🔒 GM only</div>${r.twist ? `<p><b>Twist:</b> ${esc(r.twist)}</p>` : ''}${r.target?.secret ? `<p><b>Secret:</b> ${esc(r.target.secret)}</p>` : ''}</div>` : ''}
        ${slotsHTML(r)}
        ${r.newEntries?.length ? `<h4>New people</h4><p class="small muted">${r.newEntries.map(n => `${TYPES[n.type]?.ih} ${esc(n.name)}`).join(' · ')} — made by the character builder when you save.</p>` : ''}
        <div class="forge-actions">
          ${['bounty', 'quest', 'encounter', 'mystery', 'heist', 'festival', 'travel'].includes(r.kind) ? '<button class="primary" data-act="quest">💾 Save as quest</button>' : ''}
          <button data-act="rollall" title="Roll every part that isn’t locked">🎲 Roll unlocked</button>
          ${r.kind === 'npc' ? `<button class="primary" data-act="npc">💾 Save to Encyclopaedia</button>${(() => { const pm = pinMapFor(getEntry(r.location)); return pm ? `<label class="check" style="margin:0"><input type="checkbox" id="fpin" checked> 📍 Pin on ${esc(pm.map.name)}</label>` : ''; })()}` : ''}
          ${r.kind === 'rumours' ? '<button class="primary" data-act="rumours">💾 Save as journal</button>' : ''}
          ${r.kind === 'bounty' ? '<button data-act="poster">📜 Save poster as player handout</button>' : ''}
          <button data-act="again" title="A fresh story, nothing locked">🔁 Forge another</button>
          <button data-act="copy">📋 Copy</button>
        </div>
      </div>`;
    // the character's combat stats: picked to suit the story and the party's level, changeable here
    const ss = out.querySelector('#fs-stats');
    if (ss) ss.onchange = () => { r.stats = ss.value; out.querySelector('#fs-sb').innerHTML = statblockHTML({ ...npcById(r.stats), name: r.target.name }, { unit: v => speedText(v), rollable: false }); out.querySelector('#fs-sum').innerHTML = statSummary(npcById(r.stats)); };
    out.querySelector('.forge-actions').onclick = e => {
      const b = e.target.closest('[data-act]'); if (!b) return;
      const act = b.dataset.act;
      if (act === 'again') { locks.clear(); return main.querySelector('#fgo').click(); }
      if (act === 'rollall') return main.querySelector('#fgo').click();
      if (act === 'copy') { navigator.clipboard?.writeText(asText(r)); return toast('Copied'); }
      if (act === 'quest') { const q = saveQuest(r); toast('Quest saved — target and links created'); go(`#/quest/${q.id}`); }
      if (act === 'npc') {
        const ent = ensureEntry(r.target, r);
        const pinned = out.querySelector('#fpin')?.checked ? pinOnMap(ent, getEntry(r.location)) : null;
        save(); toast(`${ent.name} added${pinned ? ` and pinned on ${pinned.name}` : ''}`); go(`#/entry/${ent.id}`);
      }
      if (act === 'rumours') { const j = saveJournal(r.title, 'Notes', `${r.hook}\n\n${r.rumours.map(x => '- ' + linkify(x, r)).join('\n')}`); go(`#/journal/${j.id}`); }
      if (act === 'poster') {
        ensureEntry(r.target, r);
        const j = saveJournal(`Wanted: ${r.target.name}`, 'Player handout', `# WANTED\n## ${r.target.name}\n\n${r.target.crime ? `For having ${r.target.crime}.` : r.target.description}\n\n**Reward:** ${r.reward}\n\n*Apply to ${r.giver?.name || 'the authorities'}${loc ? ` in ${loc.name}` : ''}.*`, r);
        toast('Poster saved as a player handout'); go(`#/journal/${j.id}`);
      }
    };
    // the building blocks: edit, lock, re-roll, or roll from one of your own tables
    const bl = out.querySelector('.forge-slots');
    if (bl) {
      bl.addEventListener('change', e => {
        const t = e.target, k = t.dataset.slot || t.dataset.src; if (!k) return;
        if (t.dataset.src) { if (t.value) req.tables[k] = t.value; else delete req.tables[k]; const was = locks.delete(k); reroll(k).then(() => { if (was) { locks.add(k); drawResult(); } }); return; }
        const sl = r.slots[k]; if (!sl || sl.text === t.value) return;
        r.slots[k] = { text: t.value }; locks.add(k); recompose();
      });
      bl.addEventListener('click', e => {
        const b = e.target.closest('button'); if (!b) return;
        if (b.dataset.sreroll) { const k = b.dataset.sreroll, was = locks.delete(k); reroll(k).then(() => { if (was) { locks.add(k); drawResult(); } }); }
        if (b.dataset.slock) { const k = b.dataset.slock; locks.has(k) ? locks.delete(k) : locks.add(k); drawResult(); }
      });
    }
  }
}

// ---------- the slots a story is built from ----------
function slotsHTML(r) {
  const keys = RECIPES[r.kind]; if (!keys || !r.slots) return '';
  return `<details class="forge-slots" open><summary><b>🧩 Building blocks</b> <span class="muted small">lock what you like, roll the rest, or roll a part from one of your own tables</span></summary>
    ${keys.map(k => { const sl = r.slots[k] || {}, tabs = tablesFor(k), cur = req.tables[k] || '';
      return `<div class="fs-row ${/GM only/.test(SLOT_LABEL[k]) ? 'fs-gm' : ''}"><span class="fs-l">${esc(SLOT_LABEL[k] || k)}</span>
        <input data-slot="${k}" value="${esc(sl.text || '')}" title="${sl.id ? 'Linked to an entry in your world' : sl.from ? 'From ' + esc(sl.from) : ''}">${sl.id ? '<span class="fs-link" title="An entry in your world">🔗</span>' : ''}
        ${tabs.length ? `<select data-src="${k}" title="Where this part comes from"><option value="">🌍 World</option>${tabs.map(t => `<option value="${t.id}" ${t.id === cur ? 'selected' : ''}>${t.pack ? '📦' : '🎲'} ${esc(t.name)}${t.pack ? ` (${esc(t.pack)})` : ''}</option>`).join('')}</select>` : ''}
        <button class="icon small" data-sreroll="${k}" title="Roll just this">🎲</button><button class="icon small fs-lock ${locks.has(k) ? 'on' : ''}" data-slock="${k}" title="${locks.has(k) ? 'Locked' : 'Lock this'}">${locks.has(k) ? '🔒' : '🔓'}</button></div>`; }).join('')}
  </details>`;
}

// ---------- combat stats for characters ----------
const statSummary = m => `AC ${m.ac} · HP ${m.hp} · CR ${m.cr} · ${m.actions.filter(a => a.hit != null).map(a => esc(a.n)).join(', ') || 'no attacks'}`;
function statsHTML(r) {
  const t = r.target; if (!t || (t.type && t.type !== 'character')) return '';
  if (!r.stats) r.stats = npcTemplate(`${t.name} ${t.description || ''} ${r.title || ''}`, req.level).monster.id;
  const m = npcById(r.stats);
  return `<div class="forge-stats"><h4>⚔️ Combat stats</h4>
    <div class="row" style="gap:8px;align-items:center;flex-wrap:wrap"><span class="small">Based on</span><select id="fs-stats" style="width:auto">${npcOptions().map(o => `<option value="${o.id}" ${o.id === r.stats ? 'selected' : ''}>${esc(o.name)} (CR ${o.cr})</option>`).join('')}</select>
      <span class="small muted" id="fs-sum">${statSummary(m)}</span></div>
    <details><summary class="small">Full stat block</summary><div id="fs-sb">${statblockHTML({ ...m, name: t.name }, { unit: v => speedText(v), rollable: false })}</div></details>
    <p class="small muted" style="margin:4px 0 0">Saved with a full character sheet, ready for the combat tracker. Stat blocks from the SRD 5.1 (CC-BY-4.0).</p></div>`;
}

// ---------- saving ----------
function ensureEntry(x, r) {
  if (!x) return null;
  if (x.id && getEntry(x.id)) return getEntry(x.id);
  const existing = W().entries.find(e => e.name.toLowerCase() === x.name.toLowerCase());
  if (existing) { x.id = existing.id; return existing; }
  // people go through the one character builder, with the story's name, role, description and secret kept
  if ((x.type || 'character') === 'character') {
    const p = makePerson({ name: x.name, role: x.role || '', homeId: r.location, description: linkify(x.description || '', r), secret: linkify(x.secret || '', r), level: req.level });
    p.tags = ['story-forge', 'builder']; x.id = p.id;
    if (x === r.target && r.stats && npcById(r.stats)) { const tpl = npcById(r.stats); p.sheet = monsterToSheet({ ...tpl, name: x.name }, { theme: 'parchment' }); p.sheet.src = ''; p.sheet.cr = tpl.cr; p.sheet.notes = `Combat stats based on the SRD’s ${tpl.name} (CR ${tpl.cr}).`; ensureSheet(p); }
    if (x.memberOf && getEntry(x.memberOf.id) && !W().relations.some(rl => rl.from === p.id && rl.to === x.memberOf.id)) W().relations.push({ id: uid(), from: p.id, to: x.memberOf.id, label: 'member of' });
    save(); return p;
  }
  const e = newEntry(x.type || 'character', x.name);
  e.summary = (x.description || '').split('. ')[0].slice(0, 200);
  e.body = x.description || '';
  e.secret = x.secret || '';
  const isNpc = r.kind === 'npc' && x === r.target;
  if (isNpc) {
    const setF = (k, v) => { if (!v) return; const f = e.fields.find(f2 => f2.k === k); if (f) f.v = v; else e.fields.push({ k, v }); };
    setF('Race', x.race); setF('Role', x.role && x.role[0].toUpperCase() + x.role.slice(1)); setF('Age', x.age); setF('Alignment', x.alignment); setF('Status', x.status || 'Alive');
    const L = t => linkify(t, r);
    const sec = (h, t) => t ? `### ${h}\n${L(t)}` : '';
    e.body = [L(x.description || ''), sec('Appearance', x.appearance), sec('Personality', x.personality), sec('Voice & mannerisms', x.voice), sec('Wants', x.wants), sec('Fears', x.fears),
      r.hooks?.length ? `### Plot hooks\n${r.hooks.map(h => '- ' + L(h)).join('\n')}` : '',
      r.ties?.length ? `### Connections\n${r.ties.map(t => `- ${t.rel ? t.rel[0].toUpperCase() + t.rel.slice(1) + ' ' : ''}${t.id && getEntry(t.id) ? `@[${getEntry(t.id).name}](${t.id})` : t.name}${t.detail ? ' — ' + L(t.detail) : ''}`).join('\n')}` : '',
    ].filter(Boolean).join('\n\n');
    e.secret = L(x.secret || '');
  }
  e.tags = ['story-forge'];
  x.id = e.id;
  // new characters come with a full stat block, so they can join a fight
  if (e.type === 'character') {
    const tpl = (x === r.target && r.stats && npcById(r.stats)) || npcTemplate(`${x.name} ${x.description || ''}`, req.level).monster;
    e.sheet = monsterToSheet({ ...tpl, name: x.name }, { theme: 'parchment' }); e.sheet.src = ''; e.sheet.cr = tpl.cr;
    e.sheet.notes = `Combat stats based on the SRD’s ${tpl.name} (CR ${tpl.cr}).`;
    ensureSheet(e);
  }
  const loc = getEntry(r.location);
  const link = (to, label) => { if (!to || to === e.id || !getEntry(to)) return; if (W().relations.some(rl => rl.from === e.id && rl.to === to)) return; W().relations.push({ id: uid(), from: e.id, to, label }); };
  // an NPC is linked to everything it was woven into, each with its own kind of link
  if (isNpc) for (const t of r.ties || []) if (t.id) link(t.id, t.rel || 'connected to');
  if (loc && e.type !== 'location') link(loc.id, e.type === 'creature' ? 'lairs near' : r.kind === 'bounty' ? 'hiding in' : 'found in');
  if (x.memberOf) link(x.memberOf.id, 'member of');
  return e;
}
// the character profile shown on a forged NPC
function profileHTML(t) {
  if (!t) return '';
  const meta = [t.race, t.role && t.role[0].toUpperCase() + t.role.slice(1), t.age, t.alignment].filter(Boolean).map(esc).join(' · ');
  const row = (k, v) => v ? `<div><dt>${k}</dt><dd>${esc(v)}</dd></div>` : '';
  const rows = row('Appearance', t.appearance) + row('Personality', t.personality) + row('Voice & mannerisms', t.voice) + row('Wants', t.wants) + row('Fears', t.fears);
  return meta || rows ? `<div class="npc-profile">${meta ? `<p class="small npc-meta">${meta}</p>` : ''}<dl>${rows}</dl></div>` : '';
}
// where to pin a new NPC: the place's own map if it has one, otherwise beside the place's pin on a bigger map
function pinMapFor(loc) {
  if (!loc) return null;
  const maps = W().maps.filter(m => !m.layerOf);
  const own = maps.find(m => m.placeId === loc.id) || maps.find(m => m.id === maps.flatMap(m2 => m2.pins).find(p => p.entryId === loc.id && p.submapId)?.submapId);
  if (own) return { map: own, at: null };
  const host = maps.find(m => m.pins.some(p => p.entryId === loc.id));
  return host ? { map: host, at: host.pins.find(p => p.entryId === loc.id) } : null;
}
function pinOnMap(ent, loc) {
  const pm = pinMapFor(loc); if (!pm) return null;
  const m = pm.map, a = Math.random() * Math.PI * 2;
  if (m.pins.some(p => p.entryId === ent.id)) return m;
  const x = pm.at ? pm.at.x + Math.cos(a) * m.w * 0.025 : m.w * (0.3 + Math.random() * 0.4);
  const y = pm.at ? pm.at.y + Math.sin(a) * m.h * 0.025 : m.h * (0.3 + Math.random() * 0.4);
  m.pins.push({ id: uid(), x: Math.max(0, Math.min(m.w, x)), y: Math.max(0, Math.min(m.h, y)), label: '', entryId: ent.id, submapId: '', color: '#e07a5f' });
  return m;
}
function linkify(text, r) {
  if (!text) return '';
  const known = [r.target, r.giver, ...(r.ties || [])].filter(x => x?.id && getEntry(x.id)).map(x => ({ name: getEntry(x.id).name, id: x.id }));
  const loc = getEntry(r.location); if (loc) known.push({ name: loc.name, id: loc.id });
  // any other entry in the world named in the text becomes a link too (whole words only, longer names first)
  for (const e of W().entries) if (e.name.length >= 5 && !known.some(k => k.id === e.id)) known.push({ name: e.name, id: e.id });
  const isWordChar = ch => !!ch && /[\p{L}\p{N}]/u.test(ch);
  let out = text;
  for (const k of known.sort((a, b) => b.name.length - a.name.length)) {
    // only replace outside existing @[...](...) links
    const parts = out.split(/(@\[[^\]]*\]\([a-z0-9]+\))/);
    const variants = [k.name, k.name.replace(/^the /i, '')].filter(v => v.length > 2);
    let done = false;
    for (let i = 0; i < parts.length && !done; i += 2) {
      for (const v of variants) {
        const lower = parts[i].toLowerCase();
        let j = -1;
        for (let from = 0; ; ) { const at = lower.indexOf(v.toLowerCase(), from); if (at < 0) break; if (!isWordChar(parts[i][at - 1]) && !isWordChar(parts[i][at + v.length])) { j = at; break; } from = at + 1; }
        if (j < 0) continue;
        let len = v.length;
        if (v !== k.name && lower.slice(Math.max(0, j - 4), j) === 'the ') { j -= 4; len += 4; }
        parts[i] = parts[i].slice(0, j) + `@[${k.name}](${k.id})` + parts[i].slice(j + len);
        done = true; break;
      }
    }
    out = parts.join('');
  }
  return out;
}
function saveJournal(title, category, body, r) {
  const j = { id: uid(), title, category, body: r ? linkify(body, r) : body, created: Date.now(), updated: Date.now() };
  W().journals.push(j); save();
  return j;
}
function saveQuest(r) {
  const w = W();
  if (r.target) ensureEntry(r.target, r);
  if (r.giver && !r.giver.id) ensureEntry({ ...r.giver, type: 'character' }, { ...r, kind: 'giver' });
  for (const n of r.newEntries || []) {
    if (W().entries.some(e => e.name.toLowerCase() === n.name.toLowerCase())) continue;
    if (n.type === 'character') makePerson({ name: n.name, role: n.role || '', homeId: r.location, description: n.summary || '', level: req.level });
    else { const e = newEntry(n.type, n.name); e.summary = n.summary; e.tags = ['story-forge']; }
  }
  if (r.giver?.id && r.target?.id && r.kind === 'bounty') w.relations.push({ id: uid(), from: r.giver.id, to: r.target.id, label: 'put a bounty on' });
  const L = t => linkify(t, r);
  const desc = [
    r.summary && L(r.summary),
    r.target && `### ${r.kind === 'bounty' ? 'The target' : 'Key figure'}\n${L(r.target.name)} — ${L(r.target.description || '')}`,
    r.clues?.length && `### Clues\n${r.clues.map(c => '- ' + L(c)).join('\n')}`,
    r.complications?.length && `### Complications\n${r.complications.map(c => '- ' + L(c)).join('\n')}`,
    r.ties?.length && `### Woven into\n${r.ties.map(t => `- ${t.id && getEntry(t.id) ? `@[${getEntry(t.id).name}](${t.id})` : t.name}${t.detail ? ' — ' + t.detail : ''}`).join('\n')}`,
    (r.twist || r.target?.secret) && `### 🔒 GM notes\n${r.twist ? `**Twist:** ${L(r.twist)}\n\n` : ''}${r.target?.secret ? `**Secret:** ${L(r.target.secret)}` : ''}`,
  ].filter(Boolean).join('\n\n');
  const q = { id: uid(), title: r.title, status: 'active', giver: r.giver ? L(r.giver.name) : '', reward: r.reward || '', summary: L(r.hook || ''), desc,
    objectives: (r.objectives || []).map(t => ({ id: uid(), text: L(t), done: false })), created: Date.now(), updated: Date.now() };
  w.quests.push(q);
  save();
  return q;
}
function asText(r) {
  return [r.title, r.hook, r.summary, r.target && `Target: ${r.target.name} — ${r.target.description}`, r.giver && `Giver: ${r.giver.name}`, r.reward && `Reward: ${r.reward}`,
    r.objectives?.length && 'Objectives:\n' + r.objectives.map(x => '- ' + x).join('\n'), r.clues?.length && 'Clues:\n' + r.clues.map(x => '- ' + x).join('\n'),
    r.complications?.length && 'Complications:\n' + r.complications.map(x => '- ' + x).join('\n'), r.rumours?.length && 'Rumours:\n' + r.rumours.map(x => '- ' + x).join('\n'),
    r.twist && `Twist: ${r.twist}`].filter(Boolean).join('\n\n');
}
