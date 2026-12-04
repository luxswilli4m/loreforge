// 🧙 The one character builder. Every person in Loreforge is made here, whoever you are (GM, player or worldbuilder)
// and wherever you start (＋ New character, the GM Screen, Story Forge, the combat tracker, a place's "who lives here?").
// Roll everything, 🔒 lock what you like, roll again: only the unlocked parts change. Locks ripple: lock a culture and
// re-rolled names, faith and customs stay in that culture. Quick → Story → Full sheet changes how much it asks, never loses anything.
import { W, save, uid, getEntry, newEntry, TYPES } from '../store.js';
import { esc, toast, openModal, closeModal, go } from '../util.js';
import { rng, randomSeed } from '../gen/core.js';
import { SPECIES } from '../gen/classes.js';
import { npcTemplate, npcOptions, npcById, monsterToSheet } from '../gen/statblocks.js';
import { personName, fullName, styleOptionsHTML, valueToStyle, nameSettings, speciesTheme } from '../names/engine.js';
import { cultureList, culturesOfPlace } from './cultures.js';
import { gatherContext, isReligion } from '../tools/storyforge.js';
import { ensureSheet } from './sheet.js';

// ---------- tables ----------
const BUILD = ['wiry', 'broad-shouldered', 'stooped', 'tall and gaunt', 'short and round', 'lean and weathered', 'heavyset', 'small and quick', 'willowy', 'stocky', 'barrel-chested', 'slight and graceful'];
const FEATURE = ['a crooked nose broken more than once', 'a burn scar across one cheek', 'ink-stained fingers', 'a gap-toothed grin', 'braided silver hair', 'tattooed forearms', 'unsettlingly pale eyes',
  'a carefully waxed moustache', 'calloused, scarred hands', 'a missing ear', 'freckles and wild red hair', 'rings on every finger', 'a shaved head and a ritual tattoo', 'one milky eye', 'a laugh line deep as a scar',
  'a jaw like a shovel', 'long, elegant fingers', 'a fading bruise they won’t explain', 'very white, very straight teeth', 'a streak of white in dark hair'];
const DRESS = ['a patched coat a size too big', 'faded finery that was expensive once', 'practical leathers, well oiled', 'robes that smell of incense', 'a hat with a ridiculous feather', 'a spotless apron',
  'dark clothes that don’t catch the eye', 'a sailor’s salt-stained jacket', 'mismatched armour, lovingly kept', 'a scholar’s ink-spotted gown', 'bright silks in clashing colours', 'a travel-worn cloak with a hood always up'];
const COLD = ['wrapped in furs against the cold', 'in a heavy wool cloak, collar up'], HOT = ['in light, loose linen against the heat', 'with a wide hat against the sun'];
const TRAITS = ['nervous', 'warm', 'suspicious', 'blunt', 'charming', 'pious', 'greedy', 'curious', 'proud', 'gloomy', 'cheerful', 'secretive', 'kind-hearted', 'short-tempered', 'patient', 'boastful', 'shy',
  'sardonic', 'loyal', 'scheming', 'generous', 'superstitious', 'meticulous', 'reckless', 'gentle', 'nosy', 'world-weary', 'idealistic', 'stubborn', 'flirtatious'];
const VOICE = ['speaks in a whisper and checks over their shoulder', 'laughs at their own jokes before the punchline', 'never makes eye contact', 'taps the table while thinking', 'quotes scripture at every chance',
  'calls everyone “friend”, even enemies', 'has a thick accent from somewhere far away', 'answers questions with questions', 'cracks their knuckles when nervous', 'talks too fast when excited', 'hums old sea shanties',
  'is always eating something', 'speaks very formally, even to children', 'finishes other people’s sentences', 'pauses a long time before answering', 'uses far too many long words, some wrongly'];
const FEARS = ['fire', 'deep water', 'being forgotten', 'the dark', 'losing their family', 'the gods’ judgement', 'poverty', 'magic they don’t understand', 'being found out', 'growing old', 'crowds', 'the sea',
  'their own temper', 'debt collectors', 'heights', 'the dead'];
const ALIGN = ['Lawful good', 'Neutral good', 'Chaotic good', 'Lawful neutral', 'Neutral', 'Chaotic neutral', 'Lawful evil', 'Neutral evil', 'Chaotic evil'];
const AGES = ['young, barely twenty', 'in their twenties', 'in their thirties', 'middle-aged', 'in their fifties', 'grey and in their sixties', 'very old'];
const JOBS = {
  port: ['sailor', 'dockhand', 'smuggler', 'harbourmaster', 'fishmonger', 'shipwright', 'net-mender', 'customs officer', 'tavern keeper', 'cartographer'],
  city: ['merchant', 'city guard', 'scribe', 'priest', 'noble', 'thief', 'innkeeper', 'alchemist', 'tailor', 'moneylender', 'street performer', 'magistrate', 'courtier', 'bookseller'],
  village: ['farmer', 'miller', 'blacksmith', 'innkeeper', 'herbalist', 'shepherd', 'midwife', 'village elder', 'brewer', 'carpenter'],
  mountain: ['miner', 'prospector', 'smith', 'mountain guide', 'stonemason', 'goat herder', 'gem cutter', 'hermit'],
  wild: ['hunter', 'druid', 'hermit', 'ranger', 'trapper', 'woodcutter', 'outlaw', 'charcoal burner'],
  temple: ['priest', 'acolyte', 'pilgrim', 'temple guard', 'archivist', 'healer', 'oracle'],
  castle: ['knight', 'steward', 'guard captain', 'courtier', 'herald', 'stablemaster', 'castellan', 'squire'],
  any: ['merchant', 'guard', 'innkeeper', 'blacksmith', 'priest', 'scholar', 'farmer', 'thief', 'mercenary', 'bard', 'healer', 'noble', 'servant', 'hunter'],
};
const placeKind = loc => {
  if (!loc) return 'any';
  const t = `${loc.name} ${loc.fields?.map(f => f.v).join(' ')} ${loc.summary}`.toLowerCase();
  return /port|harbou?r|dock|coast|bay|isle|island/.test(t) ? 'port' : /temple|abbey|shrine|monaster|cathedral/.test(t) ? 'temple' : /castle|keep|fort|citadel|palace/.test(t) ? 'castle'
    : /mine|mountain|peak|hold|deep/.test(t) ? 'mountain' : /forest|wood|wild|swamp|marsh|moor|camp/.test(t) ? 'wild' : /village|hamlet|farm|town/.test(t) ? 'village' : /city|capital|metropol/.test(t) ? 'city' : 'any';
};
// starter-culture folk → the species most of them are
const FOLK = { elf: 'Elf', dwarf: 'Dwarf', halfling: 'Halfling', gnome: 'Gnome', orc: 'Half-Orc', goblin: 'Goblin', dragonborn: 'Dragonborn', deep: 'Elf', fey: 'Elf' };
const SPECIES_POOL = () => { const names = Object.values(SPECIES).map(s => s.name); return ['Human', 'Human', 'Human', 'Human', ...names.filter(n => n !== 'Human')]; };
const an = w => /^[aeiou]/i.test(w) ? 'an' : 'a';
const capf = s => s ? s[0].toUpperCase() + s.slice(1) : s;
const ent = id => id && getEntry(id);

// ---------- the fields, in the order they roll (so each can lean on the ones before it) ----------
// depth: 1 quick, 2 story, 3 full sheet
const FIELDS = [
  { k: 'culture', label: 'Culture', depth: 2 },
  { k: 'species', label: 'Species', depth: 1 },
  { k: 'name', label: 'Name', depth: 1 },
  { k: 'role', label: 'Role', depth: 1 },
  { k: 'age', label: 'Age', depth: 2 },
  { k: 'faith', label: 'Faith', depth: 2 },
  { k: 'alignment', label: 'Alignment', depth: 2 },
  { k: 'look', label: 'Look', depth: 1, long: true },
  { k: 'personality', label: 'Personality', depth: 1 },
  { k: 'voice', label: 'Voice & manner', depth: 1 },
  { k: 'want', label: 'Wants', depth: 1 },
  { k: 'fear', label: 'Fears', depth: 2 },
  { k: 'bond', label: 'Bond', depth: 2 },
  { k: 'secret', label: 'Secret', depth: 1, gm: true },
  { k: 'history', label: 'History', depth: 2, long: true },
  { k: 'ties', label: 'Ties', depth: 2 },
  { k: 'stats', label: 'Combat stats', depth: 1 },
];
const NAME_PARTS = [['given', 'Given'], ['family', 'Family'], ['epithet', 'Epithet'], ['title', 'Title'], ['nick', 'Nickname']];

// what the world offers around a home: its cultures, faiths, people, powers, quests and events
function worldAround(homeId) {
  const ctx = gatherContext(homeId || '');
  const w = W(), home = ent(homeId);
  ctx.cultures = home ? culturesOfPlace(home).list.map(x => ({ c: getEntry(x.id), share: +x.share || 1 })).filter(x => x.c) : [];
  ctx.faiths = [...new Set([...(ctx.religions || []), ...w.entries.filter(e => e.type === 'faction' && isReligion(e))])].slice(0, 30);
  ctx.quests = (w.quests || []).filter(q => q.status === 'active' || q.status === 'open');
  ctx.events = [...(w.events || [])].slice(-12);
  ctx.kind = placeKind(home);
  const cl = (home?.fields?.find(f => /climate/i.test(f.k))?.v || '').toLowerCase();
  ctx.climate = /cold|arctic|tundra|snow|frozen|polar/.test(cl) ? 'cold' : /hot|desert|tropic|arid/.test(cl) ? 'hot' : '';
  return ctx;
}

// roll one field, given the rest of the state (r = seeded random)
function rollField(k, st, ctx, r) {
  const f = st.f, culture = ent(f.culture), species = f.species || 'Human';
  const faction = ctx.factions?.find(x => !isReligion(x)), ruler = ctx.ruler, friend = (ctx.people || []).find(p => p !== ruler && p.name !== f.name);
  switch (k) {
    case 'culture': {
      if (!ctx.cultures.length) return f.culture || '';
      const tot = ctx.cultures.reduce((a, x) => a + x.share, 0); let v = r() * tot;
      for (const x of ctx.cultures) { v -= x.share; if (v <= 0) return x.c.id; } return ctx.cultures[0].c.id;
    }
    case 'species': { const folk = culture && FOLK[culture.culture?.preset]; return folk && r() < 0.85 ? folk : r.pick(SPECIES_POOL()); }
    case 'name': return rollName(st, ctx, r);
    case 'role': return r.pick(r() < 0.75 ? JOBS[ctx.kind] : JOBS.any);
    case 'age': return r.pick(AGES);
    case 'faith': { const fs = ctx.religions?.length ? ctx.religions : ctx.faiths; return fs.length && r() < 0.8 ? r.pick(fs).id : ''; }
    case 'alignment': return r.pick(ALIGN);
    case 'look': { const b = r.pick(BUILD); return capf(`${an(b)} ${b} ${species.toLowerCase()} with ${r.pick(FEATURE)}, ${ctx.climate === 'cold' ? r.pick(COLD) : ctx.climate === 'hot' ? r.pick(HOT) : 'wearing ' + r.pick(DRESS)}.`); }
    case 'personality': { const t = r.shuffle(TRAITS.slice()); return `${capf(t[0])} and ${t[1]}.`; }
    case 'voice': return capf(r.pick(VOICE)) + '.';
    case 'want': return capf(r.pick([
      faction && `to rise in ${faction.name}’s favour`, ruler && `to see ${ruler.name} brought down a peg`, friend && `to pay back what they owe ${friend.name}`,
      ctx.quests.length && `to see “${r.pick(ctx.quests).title}” settled one way or another`, ent(f.faith) && `to be named to high office in ${ent(f.faith).name}`,
      ctx.loc && `to leave ${ctx.loc.name} and never come back`, 'to protect a younger sibling', 'to find out who burned their old home', 'to earn enough to buy their own place', 'to be remembered for something',
      'to win back a lost love', 'to clear their family’s name',
    ].filter(Boolean))) + '.';
    case 'fear': return capf(r.pick(FEARS)) + '.';
    case 'bond': return capf(r.pick([
      friend && `would do anything for ${friend.name}`, faction && `owes ${faction.name} their life`, ent(f.faith) && `is devoted to ${ent(f.faith).name}`, ctx.loc && `loves ${ctx.loc.name} more than they admit`,
      culture && `keeps the old customs of ${culture.name}`, 'keeps a promise made to a dying friend', 'carries a keepsake from someone they lost',
    ].filter(Boolean))) + '.';
    case 'secret': return r.pick([
      faction ? `They secretly report everything they hear to ${faction.name}.` : 'They pass everything they hear to a mysterious buyer.',
      ent(f.faith) ? `They lost their faith in ${ent(f.faith).name} years ago and only pretend.` : 'They stole the money that set them up here.',
      ruler ? `They are ${ruler.name}’s unacknowledged child.` : 'They are hiding from a powerful family.',
      ctx.events.length ? `They know the truth of “${r.pick(ctx.events).title}”, and it isn’t what people think.` : 'They witnessed a murder and told no one.',
      `They aren’t really ${an(species)} ${species.toLowerCase()}: it’s an illusion they keep up every day.`,
    ]);
    case 'history': return `${f.role ? capf(an(f.role) + ' ' + f.role) : 'Someone'}${ctx.loc ? ` in ${ctx.loc.name}` : ''}${culture ? `, raised among ${culture.name.replace(/^The /, 'the ')}` : ''}. ${r.pick(['They came here running from something and stayed.', 'They have never left home and never wanted to.',
      'They inherited the work from a parent who vanished.', 'They were a soldier once and don’t talk about it.', 'They lost everything once and rebuilt it from nothing.', 'They arrived penniless on the last ship of the season.'])}`.replace(/^\s+/, '').replace(' ,', ',');
    case 'ties': return rollTies(st, ctx, r);
    case 'stats': return npcTemplate(`${f.role || ''}`, st.partyLevel).monster.id;
  }
  return '';
}
function effectiveStyle(st) {
  if (st.styleVal && st.styleVal !== 'auto') return valueToStyle(st.styleVal);
  if (st.f.culture && ent(st.f.culture)) return { kind: 'culture', key: st.f.culture };
  if (st.homeId && ent(st.homeId) && culturesOfPlace(ent(st.homeId)).list.length) return { kind: 'realm', key: st.homeId };
  if (st.f.species && speciesTheme(st.f.species)) return { kind: 'species', key: st.f.species };
  return { kind: 'any' };
}
function rollName(st, ctx, r) {
  const ns = nameSettings(), keep = {};
  for (const [p] of NAME_PARTS) if (st.locks.has('name.' + p) && st.name[p] != null) keep[p] = st.name[p];
  const n = personName({ style: effectiveStyle(st), gender: st.gender, parts: st.partsOn, role: st.f.role, rarity: st.rare ? Math.max(0.5, ns.rarity) : ns.rarity * 0.4, keep, used: st.used, r });
  st.name = { given: n.given, family: n.family, epithet: n.epithet, title: n.title, nick: n.nick };
  st.nameOrder = n.order;
  return n.full;
}
function rollTies(st, ctx, r) {
  const f = st.f, out = [], add = (e, rel) => { if (e && !out.some(t => t.id === e.id)) out.push({ id: e.id, rel }); };
  if (ctx.loc) add(ctx.loc, /hunter|ranger|trapper|hermit|druid/.test(f.role) ? 'lives near' : 'lives in');
  if (ent(f.faith)) add(ent(f.faith), /priest|acolyte|monk|archivist|oracle/.test(f.role) ? 'serves' : 'worships');
  const faction = ctx.factions?.find(x => !isReligion(x)); if (faction && r() < 0.7) add(faction, r.pick(['member of', 'informant for', 'owes money to', 'secretly opposes', 'does business with']));
  if (ctx.ruler && r() < 0.6) add(ctx.ruler, /guard|knight|courtier|steward|herald|castellan|squire/.test(f.role) ? 'serves' : r.pick(['distrusts', 'petitioned', 'fears']));
  const people = (ctx.people || []).filter(p => p !== ctx.ruler); if (people.length && r() < 0.7) add(r.pick(people), r.pick(['old friend of', 'rival of', 'sibling of', 'owes a favour to', 'in love with']));
  return out;
}

// ---------- the window ----------
// opts: { depth: 'quick'|'story'|'full', homeId, role, cultureId, name, onDone(entry), title }
export function openBuilder(opts = {}) {
  const w = W(), ns = nameSettings();
  const st = {
    depth: { quick: 1, story: 2, full: 3 }[opts.depth] || 2, homeId: opts.homeId || '', styleVal: 'auto', gender: ns.gender, rare: ns.preferRare,
    partyLevel: +w.settings.partyLevel || 3, f: {}, locks: new Set(), name: {}, nameOrder: 'given-family',
    partsOn: { family: true, epithet: false, title: false, nick: false }, used: new Set(), hist: [],
  };
  if (opts.cultureId) { st.f.culture = opts.cultureId; st.locks.add('culture'); }
  if (opts.role) { st.f.role = opts.role; st.locks.add('role'); }
  if (opts.name) { st.f.name = opts.name; st.locks.add('name'); }
  const visible = () => FIELDS.filter(x => x.depth <= Math.min(st.depth, 2));
  const snap = () => JSON.stringify({ f: st.f, name: st.name, nameOrder: st.nameOrder });
  const roll = (only = null) => {
    st.hist.push(snap()); if (st.hist.length > 40) st.hist.shift();
    const ctx = worldAround(st.homeId), r = rng(randomSeed());
    for (const fd of FIELDS) {
      if (only && only !== fd.k) continue;
      if (fd.k === 'name') { if (st.locks.has('name')) continue; st.f.name = rollField('name', st, ctx, r); continue; }
      if (st.locks.has(fd.k)) continue;
      st.f[fd.k] = rollField(fd.k, st, ctx, r);
    }
  };
  const undo = () => { const s = st.hist.pop(); if (!s) return toast('Nothing to step back to'); const o = JSON.parse(s); st.f = o.f; st.name = o.name; st.nameOrder = o.nameOrder; };
  roll(); st.hist = [];

  const places = () => w.entries.filter(e => e.type === 'location').sort((a, b) => a.name.localeCompare(b.name));
  const lockBtn = k => `<button class="icon small bl-lock ${st.locks.has(k) ? 'on' : ''}" data-lock="${k}" title="${st.locks.has(k) ? 'Locked: rolling leaves this alone' : 'Lock this so rolling leaves it alone'}">${st.locks.has(k) ? '🔒' : '🔓'}</button>`;
  const dieBtn = k => `<button class="icon small" data-roll="${k}" title="Roll just this">🎲</button>`;
  function valueHTML(fd) {
    const v = st.f[fd.k] ?? '';
    if (fd.k === 'culture') return `<select data-f="culture"><option value="">None</option>${cultureList().map(c => `<option value="${c.id}" ${c.id === v ? 'selected' : ''}>${esc(c.name)}</option>`).join('')}</select>`;
    if (fd.k === 'faith') { const fs = worldAround(st.homeId).faiths; return `<select data-f="faith"><option value="">None</option>${fs.map(e => `<option value="${e.id}" ${e.id === v ? 'selected' : ''}>${esc(e.name)}</option>`).join('')}</select>`; }
    if (fd.k === 'species') return `<input data-f="species" list="bl-species" value="${esc(v)}"><datalist id="bl-species">${[...new Set(SPECIES_POOL())].map(s => `<option value="${esc(s)}">`).join('')}</datalist>`;
    if (fd.k === 'alignment') return `<select data-f="alignment">${ALIGN.map(a => `<option ${a === v ? 'selected' : ''}>${a}</option>`).join('')}</select>`;
    if (fd.k === 'stats') return `<select data-f="stats">${npcOptions().map(o => `<option value="${o.id}" ${o.id === v ? 'selected' : ''}>${esc(o.name)} (CR ${o.cr})</option>`).join('')}</select>`;
    if (fd.k === 'ties') return `<div class="bl-ties">${(v || []).map((t, i) => `<span class="chip">${esc(t.rel)} <a href="#/entry/${t.id}" target="_blank">${esc(ent(t.id)?.name || '?')}</a> <button class="icon small" data-untie="${i}" title="Remove">✕</button></span>`).join('') || '<span class="muted small">No ties yet</span>'}</div>`;
    if (fd.k === 'name') return `<div class="bl-name"><input data-f="name" value="${esc(v)}" class="bl-fullname">
      <div class="bl-parts">${NAME_PARTS.map(([p, l]) => p !== 'given' && !st.partsOn[p] ? '' : `<span class="bl-part"><span class="muted small">${l}</span><input data-part="${p}" value="${esc(st.name[p] || '')}">${lockBtn('name.' + p)}</span>`).join('')}</div>
      <div class="bl-parton small">${NAME_PARTS.slice(1).map(([p, l]) => `<label class="check"><input type="checkbox" data-parton="${p}" ${st.partsOn[p] ? 'checked' : ''}> ${l}</label>`).join('')}</div></div>`;
    return fd.long ? `<textarea data-f="${fd.k}" rows="2">${esc(v)}</textarea>` : `<input data-f="${fd.k}" value="${esc(v)}">`;
  }
  const draw = m => {
    m.innerHTML = `<h2>🧙 ${esc(opts.title || 'Character builder')}</h2>
      <div class="row bl-top" style="gap:8px;flex-wrap:wrap;align-items:center">
        <div class="seg small shrink" style="width:auto">${[[1, '⚡ Quick'], [2, '📖 Story'], [3, '📜 Full sheet']].map(([d, l]) => `<button data-depth="${d}" class="${st.depth === d ? 'on' : ''}">${l}</button>`).join('')}</div>
        <span style="flex:1"></span>
        <button class="primary" data-a="roll" title="Roll everything that isn’t locked">🎲 Roll</button><button data-a="undo" title="Step back to the last roll">↶</button><button data-a="batch" title="Roll several at once and keep the ones you like">🎲×6</button>
      </div>
      <div class="bl-ctx">
        <label>Lives in<select id="bl-home"><option value="">Nowhere in particular</option>${places().map(p => `<option value="${p.id}" ${p.id === st.homeId ? 'selected' : ''}>${esc(p.name)}</option>`).join('')}</select></label>
        <label>Name style<select id="bl-style"><option value="auto" ${st.styleVal === 'auto' ? 'selected' : ''}>Follow culture, home or species</option>${styleOptionsHTML(st.styleVal, { species: [...new Set(SPECIES_POOL())] })}</select></label>
        <label>Name<div class="seg small">${[['any', 'Any'], ['f', 'Feminine'], ['m', 'Masculine'], ['n', 'Neutral']].map(([g, l]) => `<button data-gender="${g}" class="${st.gender === g ? 'on' : ''}">${l}</button>`).join('')}</div></label>
        <label class="check" style="align-self:end"><input type="checkbox" id="bl-rare" ${st.rare ? 'checked' : ''}> Prefer rarer names</label>
        <label style="max-width:90px">Party level<input type="number" id="bl-lvl" min="1" max="20" value="${st.partyLevel}"></label>
      </div>
      <div class="bl-grid">${visible().map(fd => `<div class="bl-row ${fd.gm ? 'bl-gm' : ''}" data-row="${fd.k}"><span class="bl-l">${fd.label}${fd.gm ? ' <span class="muted small" title="Hidden from players">🔒 GM</span>' : ''}</span><div class="bl-v">${valueHTML(fd)}</div>${fd.k === 'ties' ? '' : dieBtn(fd.k)}${fd.k === 'ties' ? dieBtn('ties') : lockBtn(fd.k)}</div>`).join('')}</div>
      ${st.depth === 3 ? '<p class="small muted">📜 Full sheet: after saving, the class builder opens to choose a class, level, ability scores and skills for a complete character sheet.</p>' : ''}
      <div class="modal-actions"><button data-a="cancel">Cancel</button><button class="primary" data-a="save">${st.depth === 3 ? 'Save and build the sheet →' : '📚 Save to the Encyclopaedia'}</button></div>`;
  };
  const readInputs = m => {
    m.querySelectorAll('[data-f]').forEach(el => { const k = el.dataset.f; if (k === 'ties') return; st.f[k] = el.value; });
    m.querySelectorAll('[data-part]').forEach(el => { st.name[el.dataset.part] = el.value; });
  };
  openModal('', m => {
    m.classList.add('modal-wide', 'bl-modal');
    draw(m);
    m.addEventListener('input', e => {
      const t = e.target;
      if (t.dataset.part) { st.name[t.dataset.part] = t.value; st.f.name = fullName({ ...st.name, order: st.nameOrder }); const fn = m.querySelector('.bl-fullname'); if (fn) fn.value = st.f.name; return; }
      if (t.dataset.f && t.dataset.f !== 'name') st.f[t.dataset.f] = t.value;
      if (t.dataset.f === 'name') st.f.name = t.value;
    });
    m.addEventListener('change', e => {
      const t = e.target;
      if (t.id === 'bl-home') { st.homeId = t.value; roll(); draw(m); }
      else if (t.id === 'bl-style') { st.styleVal = t.value; roll('name'); draw(m); }
      else if (t.id === 'bl-rare') { st.rare = t.checked; }
      else if (t.id === 'bl-lvl') { st.partyLevel = Math.max(1, Math.min(20, +t.value || 3)); w.settings.partyLevel = st.partyLevel; save(); if (!st.locks.has('stats')) { roll('stats'); draw(m); } }
      else if (t.dataset.parton) { st.partsOn[t.dataset.parton] = t.checked; roll('name'); draw(m); }
      else if (t.dataset.f === 'culture' || t.dataset.f === 'species') { st.f[t.dataset.f] = t.value; if (!st.locks.has('name')) roll('name'); draw(m); }
    });
    m.addEventListener('click', e => {
      const b = e.target.closest('button'); if (!b) return;
      readInputs(m);
      if (b.dataset.depth) { st.depth = +b.dataset.depth; roll(); draw(m); return; }
      if (b.dataset.gender) { st.gender = b.dataset.gender; roll('name'); draw(m); return; }
      if (b.dataset.lock) { const k = b.dataset.lock; st.locks.has(k) ? st.locks.delete(k) : st.locks.add(k); draw(m); return; }
      if (b.dataset.roll) { const k = b.dataset.roll; const was = st.locks.has(k); st.locks.delete(k); roll(k); if (was) st.locks.add(k); draw(m); return; }
      if (b.dataset.untie != null) { st.f.ties.splice(+b.dataset.untie, 1); draw(m); return; }
      const a = b.dataset.a;
      if (a === 'roll') { roll(); draw(m); }
      else if (a === 'undo') { undo(); draw(m); }
      else if (a === 'cancel') closeModal();
      else if (a === 'batch') batchDialog(st, opts);
      else if (a === 'save') {
        if (!String(st.f.name || '').trim()) return toast('Give them a name first');
        const e2 = saveCharacter(st);
        closeModal();
        toast(`${e2.name} added to the Encyclopaedia`);
        if (st.depth === 3) import('./creator.js').then(({ openCreator }) => openCreator(e2, () => { opts.onDone ? opts.onDone(e2) : go(`#/entry/${e2.id}`); }));
        else if (opts.onDone) opts.onDone(e2); else go(`#/entry/${e2.id}`);
      }
    });
  });
}

// several at once: roll six, keep the ones you like (each keeps the builder's locks and settings)
function batchDialog(st0, opts) {
  const ctx = worldAround(st0.homeId), used = new Set(), list = [];
  const make = () => { const st = JSON.parse(JSON.stringify({ ...st0, locks: [], used: [], hist: [] })); st.locks = new Set(st0.locks); st.used = used; st.hist = [];
    const r = rng(randomSeed()); for (const fd of FIELDS) { if (st.locks.has(fd.k) && fd.k !== 'name') continue; if (fd.k === 'name' && st.locks.has('name')) { st.locks.delete('name'); } st.f[fd.k] = rollField(fd.k, st, ctx, r); }
    used.add(String(st.name.given || '').toLowerCase()); return st; };
  for (let i = 0; i < 6; i++) list.push(make());
  openModal('', m => {
    m.classList.add('modal-wide');
    const drawB = () => {
      m.innerHTML = `<h2>🎲×6 A batch of characters</h2><p class="muted small" style="margin-top:0">Tick the ones to keep. Locked parts from the builder are kept for all of them; names never repeat.</p>
        <div class="bl-batch">${list.map((s, i) => `<label class="card bl-bcard"><input type="checkbox" data-keep="${i}" checked> <b>${esc(s.f.name)}</b><span class="small muted">${esc([s.f.species, s.f.role].filter(Boolean).join(' · '))}</span>
          <span class="small">${esc(s.f.look || '')}</span><span class="small">${esc(s.f.personality || '')} ${esc(s.f.want ? 'Wants ' + s.f.want.toLowerCase() : '')}</span></label>`).join('')}</div>
        <div class="modal-actions"><button data-a="again">🎲 Roll six more</button><span style="flex:1"></span><button data-a="cancel">Cancel</button><button class="primary" data-a="keep">📚 Keep the ticked ones</button></div>`;
    };
    drawB();
    m.addEventListener('click', e => {
      const a = e.target.closest('[data-a]')?.dataset.a; if (!a) return;
      if (a === 'again') { list.length = 0; for (let i = 0; i < 6; i++) list.push(make()); drawB(); }
      else if (a === 'cancel') closeModal();
      else if (a === 'keep') {
        const keep = [...m.querySelectorAll('[data-keep]:checked')].map(x => list[+x.dataset.keep]);
        const made = keep.map(s => saveCharacter({ ...s, depth: Math.min(2, s.depth) }));
        closeModal(); toast(`${made.length} character${made.length === 1 ? '' : 's'} added to the Encyclopaedia`);
        if (opts.onDone && made.length) made.forEach(x => opts.onDone(x, { batch: true }));
      }
    });
  });
}

// the builder's state → an Encyclopaedia character with a sheet, ties and the right links
export function saveCharacter(st) {
  const f = st.f, w = W(), e = newEntry('character', String(f.name).trim());
  const set = (k, v) => { if (!v) return; const x = e.fields.find(y => y.k === k); if (x) x.v = v; else e.fields.push({ k, v }); };
  const link = id => ent(id) ? `@[${ent(id).name}](${id})` : '';
  set('Race', f.species); set('Role', capf(f.role || '')); set('Age', capf(f.age || '')); set('Alignment', f.alignment); set('Status', 'Alive');
  if (f.culture) set('Culture', link(f.culture)); if (f.faith) set('Faith', link(f.faith)); if (st.homeId) set('Home', link(st.homeId));
  e.summary = capf(`${an(f.species || 'person')} ${String(f.species || 'person').toLowerCase()} ${f.role || ''}${ent(st.homeId) ? ` of ${ent(st.homeId).name}` : ''}${f.personality ? ', ' + f.personality.replace(/\.$/, '').toLowerCase() : ''}.`).replace(/\s+/g, ' ');
  const sec = (k, v) => v ? `**${k}:** ${v}` : '';
  e.body = [sec('Look', f.look), sec('Personality', f.personality), sec('Voice & manner', f.voice), sec('Wants', f.want), sec('Fears', f.fear), sec('Bond', f.bond), f.history ? `### History\n\n${f.history}` : ''].filter(Boolean).join('\n\n');
  e.secret = f.secret || '';
  e.tags = ['builder'];
  if (st.name) e.nameParts = { ...st.name, order: st.nameOrder };
  // NPC combat stats from the SRD, so they can join a fight straight away (a full build replaces these)
  const tpl = (f.stats && npcById(f.stats)) || npcTemplate(f.role || '', st.partyLevel).monster;
  e.sheet = monsterToSheet({ ...tpl, name: e.name }, { theme: 'parchment' }); e.sheet.src = ''; e.sheet.cr = tpl.cr;
  e.sheet.notes = `Combat stats based on the SRD’s ${tpl.name} (CR ${tpl.cr}).`;
  ensureSheet(e);
  for (const t of f.ties || []) if (ent(t.id) && !w.relations.some(rl => rl.from === e.id && rl.to === t.id)) w.relations.push({ id: uid(), from: e.id, to: t.id, label: t.rel });
  if (st.homeId && !(f.ties || []).some(t => t.id === st.homeId)) w.relations.push({ id: uid(), from: e.id, to: st.homeId, label: 'lives in' });
  void TYPES;
  save();
  return e;
}

// Someone a story needs (a quest giver, a victim, a stranger): rolled by the same builder with their name and role kept,
// so they arrive with a look, a voice, wants, ties and stats like everyone else.
export function makePerson({ name, role = '', homeId = '', description = '', secret = '', level = 0 }) {
  const ns = nameSettings();
  const st = { depth: 2, homeId: homeId || '', styleVal: 'auto', gender: ns.gender, rare: ns.preferRare, partyLevel: level || +W().settings.partyLevel || 3,
    f: { name, role }, locks: new Set(['name', ...(role ? ['role'] : [])]), name: {}, nameOrder: 'given-family', partsOn: { family: true }, used: new Set(), hist: [] };
  const ctx = worldAround(st.homeId), r = rng(randomSeed());
  for (const fd of FIELDS) if (!st.locks.has(fd.k)) st.f[fd.k] = rollField(fd.k, st, ctx, r);
  if (secret) st.f.secret = secret;
  const e = saveCharacter(st);
  if (description) { e.summary = description.split(/(?<=\.)\s/)[0].slice(0, 220); e.body = `${description}\n\n${e.body}`; }
  save();
  return e;
}
