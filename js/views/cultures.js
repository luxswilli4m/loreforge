// 🎭 Cultures: a category of the Cosmos Encyclopaedia. A culture entry keeps a breakdown (values, family, faith, customs,
// festivals, taboos, how it sees the sky) and a naming style. Places carry cultures with shares and inherit them from
// the place they sit in. Presets live in a starter library rather than in every new world.
import { W, save, getEntry, newEntry, TYPES } from '../store.js';
import { esc, md, openModal, closeModal, toast, go, rerender, typeColor } from '../util.js';

export const SECTIONS = [
  ['values', 'Values & temperament'], ['family', 'Family & rank'], ['faith', 'Faith'], ['customs', 'Customs & daily life'],
  ['festivals', 'Festivals'], ['taboos', 'Taboos'], ['sky', 'The sky & the seasons'],
];

// ---------- the starter library ----------
export const PRESETS = [
  { key: 'elf', name: 'Elf-like', icon: '🌿', blurb: 'Long-lived, patient keepers of old forests and older songs.',
    sections: { values: 'Patience, beauty and memory. A promise is kept for centuries; haste is a kind of rudeness.', family: 'Lineages run through the mother’s house. Elders lead by consensus; age is respected above wealth.', faith: 'Reverence for the stars and the eldest trees, which are thought to remember every name spoken beneath them.', customs: 'Song is used for teaching, law and mourning. Homes are grown rather than built.', festivals: 'Starfall Vigil on the longest night; the Greening when the first leaves open.', taboos: 'Felling a living tree without its forest’s leave; forgetting a name you were given.', sky: 'Constellations are ancestors. Each season is a slow breath of the world, and the long year is counted by the moon.' },
    naming: { note: 'Flowing names with soft consonants and long vowels.', first: ['Ae', 'Ela', 'Lyr', 'Sil', 'Thal', 'Ith', 'Ari', 'Nae', 'Cael', 'Fae', 'Mira', 'Syl'], mid: ['ri', 'la', 'the', 'va', 'ne', 'lo', 'wy'], end: ['iel', 'wen', 'ion', 'ara', 'ith', 'ael', 'ys', 'anor', 'eth', 'ira'], place: { start: ['Sil', 'Ael', 'Lor', 'Thal', 'Ith', 'Ela'], end: ['wood', 'thalas', 'lond', 'mere', 'ithil', 'aris'] } } },
  { key: 'dwarf', name: 'Dwarf-like', icon: '⚒️', blurb: 'Stubborn, proud clans of miners, smiths and keepers of grudges.',
    sections: { values: 'Craft, honour and endurance. Good work outlives its maker; debts are always paid.', family: 'Clans led by the eldest master crafter. Rank is earned at the forge and recorded in stone.', faith: 'The Maker who shaped the mountains; ancestors watch from the deep halls.', customs: 'Contracts carved in stone, beards and braids as records of deeds, ale at every agreement.', festivals: 'The Founding, when a hold remembers its first stone; Forgefire, when the great furnaces are relit.', taboos: 'Breaking an oath, abandoning a hold, selling shoddy work as good.', sky: 'Few see the sky; the year is measured by the furnace calendar and the seasons by the ice in the high passes.' },
    naming: { note: 'Short, hard names; clan names built from deeds.', first: ['Bor', 'Dur', 'Thra', 'Gim', 'Kal', 'Brom', 'Hel', 'Mor', 'Dag', 'Tor', 'Bal', 'Hild'], mid: ['in', 'ar', 'ur', 'om'], end: ['in', 'ak', 'grim', 'dur', 'rek', 'na', 'dis', 'ra', 'bek', 'gar'], place: { start: ['Khaz', 'Dun', 'Kar', 'Bar', 'Thor', 'Grim'], end: ['hold', 'deep', 'dum', 'garn', 'heim', 'forge'] } } },
  { key: 'feudal', name: 'Feudal kingdom', icon: '🏰', blurb: 'Lords, vassals and peasants bound by land, oaths and the church.',
    sections: { values: 'Loyalty, duty and order. Everyone has a place and a lord to answer to.', family: 'Inheritance through the eldest child; marriages seal alliances. Nobles, knights, freeholders and serfs.', faith: 'An organised church with saints, tithes and holy days; the clergy rival the crown.', customs: 'Fealty oaths, tourneys, market days, the lord’s justice at the manor court.', festivals: 'Harvest-home, Midwinter feast, saints’ days, the king’s birthday.', taboos: 'Breaking fealty, poaching the lord’s deer, heresy.', sky: 'Comets and eclipses are omens for kings; the farming year rules the calendar.' },
    naming: { note: 'Familiar-sounding given names with family or place surnames.', first: ['Al', 'Ed', 'Wil', 'Ro', 'Mar', 'Hen', 'Is', 'El', 'Gar', 'Ber', 'Al', 'Ma'], mid: ['ri', 'mun', 'an', 'el'], end: ['ric', 'wyn', 'mund', 'ard', 'bert', 'a', 'ine', 'eth', 'old', 'ora'], place: { start: ['Ash', 'Bright', 'King', 'Wes', 'Har', 'Stan'], end: ['ford', 'ton', 'bury', 'field', 'wick', 'ham'] } } },
  { key: 'nomad', name: 'Steppe nomads', icon: '🐎', blurb: 'Horse-riding clans who follow the grass and the seasons.',
    sections: { values: 'Freedom, hospitality and courage. Land cannot be owned; a guest is sacred for three days.', family: 'Clans gathered into hordes under a chosen khan; status by herds, horses and deeds.', faith: 'The Eternal Sky above and the Earth Mother below; shamans speak with spirits of place.', customs: 'Felt tents moved with the seasons, horse races, oral law, gifts that must be returned.', festivals: 'The great gathering at midsummer: racing, wrestling and archery; the first-milk feast in spring.', taboos: 'Spilling blood on the earth carelessly, refusing a guest, stepping on a tent’s threshold.', sky: 'Migrations follow the seasons exactly; the stars are the only map, and every clan has its guiding star.' },
    naming: { note: 'Strong, open names often meaning qualities or animals.', first: ['Tem', 'Bat', 'Kha', 'Sar', 'Ar', 'Bor', 'Ol', 'Tu', 'Al', 'Ka', 'Mun', 'Yes'], mid: ['ul', 'an', 'ur', 'gi'], end: ['jin', 'khan', 'ai', 'tar', 'gul', 'bek', 'sar', 'bayar', 'nar', 'chi'], place: { start: ['Kara', 'Ulan', 'Bay', 'Tal', 'Ak', 'Kor'], end: ['steppe', 'kul', 'tag', 'ordu', 'su', 'dala'] } } },
  { key: 'sea', name: 'Seafarers', icon: '⛵', blurb: 'Island traders, raiders and navigators who read the stars and the swell.',
    sections: { values: 'Daring, skill and fair trade. The sea tests everyone equally.', family: 'Ship-crews as families; captains elected by their crew; houses known by their fleets.', faith: 'The sea gods who give and take; offerings before every voyage.', customs: 'Tattoos marking voyages, trade-tongues, salvage law, burial at sea.', festivals: 'The Launching of new ships; the Spring Tide feast when the great tides return.', taboos: 'Whistling on deck, leaving a crewmate behind, killing a seabird.', sky: 'Navigators know every star and every moon’s pull on the tides; calendars are counted in tides.' },
    naming: { note: 'Bright names; bynames from ships and voyages.', first: ['Kai', 'Mar', 'Tal', 'Ren', 'Isa', 'Nal', 'Cor', 'Ves', 'Lio', 'Ara', 'Sen', 'Tor'], mid: ['a', 'o', 'e', 'ri'], end: ['no', 'ra', 'lo', 'mai', 'vel', 'ina', 'sen', 'do', 'kai', 'lu'], place: { start: ['Sal', 'Port', 'Cor', 'Tide', 'Sea', 'Mar'], end: ['haven', 'reach', 'isle', 'port', 'mouth', 'strand'] } } },
  { key: 'imperial', name: 'Imperial', icon: '🏛️', blurb: 'A vast, ordered empire of law, roads and legions.',
    sections: { values: 'Order, law and civic glory. The empire brings peace through strength.', family: 'Patrician houses, citizens, freedmen and subjects; adoption is common among the powerful.', faith: 'An official pantheon with the emperor as high priest; local gods are welcomed into it.', customs: 'Public baths, games, written law, roads and milestones everywhere.', festivals: 'Triumphs for victories, the New Year consulship, games in honour of the gods.', taboos: 'Insulting the emperor, crossing the sacred city boundary in arms.', sky: 'Astronomers serve the state; the official calendar is reformed by decree when it drifts from the seasons.' },
    naming: { note: 'Formal names with family names and titles.', first: ['Aur', 'Cas', 'Val', 'Luc', 'Mar', 'Tib', 'Jul', 'Sev', 'Oct', 'Liv', 'Flav', 'Cor'], mid: ['e', 'i', 'el'], end: ['ius', 'ia', 'ian', 'us', 'ina', 'ella', 'onius', 'ilia', 'or', 'ax'], place: { start: ['Nova', 'Aug', 'Port', 'Val', 'Cast', 'Aqu'], end: ['ium', 'ia', 'ensis', 'a', 'opolis', 'um'] } } },
  { key: 'orc', name: 'Orc-like clans', icon: '🪓', blurb: 'Fierce warrior clans who prize strength and loyalty to the war-band.',
    sections: { values: 'Strength, loyalty and survival. Respect is taken, not given; the clan comes first.', family: 'War-bands under the strongest chief; elders and shamans hold the clan’s memory.', faith: 'Ancestor spirits and the war god; scars are prayers.', customs: 'Trophies of battle, challenge-rights to leadership, feasting after raids.', festivals: 'The Blood Moon gathering when clans meet; naming rites after a first hunt.', taboos: 'Cowardice before the clan, breaking a blood oath.', sky: 'A red moon calls the clans to war; winter is the time of telling.' },
    naming: { note: 'Harsh, guttural names with deed-names.', first: ['Gro', 'Thrak', 'Ur', 'Mog', 'Gash', 'Kru', 'Zog', 'Dur', 'Bra', 'Gor', 'Sha', 'Vrak'], mid: ['ma', 'ug', 'ak'], end: ['nash', 'gul', 'mak', 'ra', 'thok', 'ga', 'dush', 'ruk', 'gar', 'za'], place: { start: ['Gor', 'Ur', 'Mok', 'Thrak', 'Skul', 'Bloo'], end: ['gash', 'nak', 'mok', 'grim', 'tusk', 'dur'] } } },
  { key: 'halfling', name: 'Hearthfolk', icon: '🍀', blurb: 'Small, cheerful farming folk who love comfort, food and family.',
    sections: { values: 'Comfort, community and good cheer. Adventures are best heard about, not had.', family: 'Large extended families; the eldest matriarch or patriarch settles disputes over dinner.', faith: 'Hearth and harvest spirits honoured with small offerings of food.', customs: 'Six meals a day, gift-giving on one’s own birthday, gardens everywhere.', festivals: 'Harvest Moon fair, the long Midsummer picnic, the first-snow storytelling.', taboos: 'Refusing food offered, being rude to a neighbour, wasting a harvest.', sky: 'Planting and harvest follow the moon closely; the seasons are counted in festivals.' },
    naming: { note: 'Homely, rounded names; surnames from places and trades.', first: ['Pip', 'Mer', 'Ros', 'Sam', 'Bel', 'Lob', 'Dai', 'Fen', 'Til', 'Mil', 'Nel', 'Hob'], mid: ['a', 'i', 'o'], end: ['pin', 'ry', 'ie', 'wise', 'bo', 'la', 'ly', 'kin', 'ry', 'dy'], place: { start: ['Bram', 'Thistle', 'Mill', 'Hollow', 'Bree', 'Under'], end: ['bottom', 'hill', 'brook', 'by', 'dale', 'ton'] } } },
  { key: 'desert', name: 'Desert traders', icon: '🐪', blurb: 'Caravan peoples of oases and markets who live by water and bargains.',
    sections: { values: 'Generosity, cunning and endurance. Water is life; a deal is an art.', family: 'Great merchant families and caravan houses; hospitality binds strangers into kin.', faith: 'The One beyond the stars, and djinn of wind and sand who must be respected.', customs: 'Bargaining as courtesy, coffee and dates for every guest, travel by night.', festivals: 'The Rain feast when the wadis run; the Caravan return market.', taboos: 'Wasting water, betraying a guest, travelling in the noon heat without need.', sky: 'Caravans travel by the stars at night; the year turns on the rains and the rising of a bright star.' },
    naming: { note: 'Melodic names with family and place lineage.', first: ['Ha', 'Za', 'Ka', 'Ra', 'Sa', 'Na', 'Ja', 'Fa', 'Ta', 'Ama', 'Ish', 'Om'], mid: ['li', 'mi', 'ri', 'si'], end: ['im', 'ra', 'ad', 'id', 'ira', 'ma', 'ar', 'eem', 'ah', 'ul'], place: { start: ['Al', 'Qar', 'Sar', 'Bah', 'Zar', 'Ras'], end: ['abad', 'ara', 'qand', 'ish', 'ar', 'oum'] } } },
];

// ---------- names ----------
function rng(seed) { let h = 2166136261; for (const c of String(seed)) { h ^= c.charCodeAt(0); h = Math.imul(h, 16777619); } return () => { h += 0x6D2B79F5; let t = h; t = Math.imul(t ^ t >>> 15, t | 1); t ^= t + Math.imul(t ^ t >>> 7, t | 61); return ((t ^ t >>> 14) >>> 0) / 4294967296; }; }
const cap = s => s.charAt(0).toUpperCase() + s.slice(1);
const pick = (r, a) => a[Math.floor(r() * a.length)];
export function cultureNames(naming, seed, n = 8) {
  if (!naming?.first?.length) return [];
  const r = rng(seed), out = new Set();
  for (let i = 0; i < n * 4 && out.size < n; i++) out.add(cap((pick(r, naming.first) + (r() < 0.35 && naming.mid?.length ? pick(r, naming.mid) : '') + pick(r, naming.end)).toLowerCase()));
  return [...out];
}
export function culturePlaces(naming, seed, n = 4) {
  if (!naming?.place?.start?.length) return [];
  const r = rng(seed + ':p'), out = new Set();
  for (let i = 0; i < n * 4 && out.size < n; i++) out.add(cap((pick(r, naming.place.start) + pick(r, naming.place.end)).toLowerCase()));
  return [...out];
}
// a name in a culture's style (used by the new-entry dialog's 🎲)
export function nameFor(cultureId, kind = 'person') {
  const c = getEntry(cultureId), nm = namingOf(c); if (!nm) return '';
  const seed = Math.random().toString(36);
  return (kind === 'place' ? culturePlaces(nm, seed, 1) : cultureNames(nm, seed, 1))[0] || '';
}

// ---------- a culture's own data, with what it inherits from its parent culture ----------
export const isCulture = e => e?.type === 'culture';
export const cultureList = () => W().entries.filter(isCulture).sort((a, b) => a.name.localeCompare(b.name));
const parentCulture = e => { const p = e?.parentId && getEntry(e.parentId); return isCulture(p) ? p : null; };
export function sectionOf(e, key) {
  for (let c = e, i = 0; c && i < 20; c = parentCulture(c), i++) { const v = c.culture?.sections?.[key]; if (v) return { text: v, from: c === e ? null : c }; }
  return { text: '', from: null };
}
export function namingOf(e) { for (let c = e, i = 0; c && i < 20; c = parentCulture(c), i++) if (c.culture?.naming?.first?.length) return c.culture.naming; return null; }

// ---------- places: their cultures, shares and inheritance ----------
// e.cultures = [{ id, share }]; with none of its own, a place shares the cultures of the place it sits in
export function culturesOfPlace(e) {
  for (let p = e, i = 0; p && i < 40; p = p.parentId && getEntry(p.parentId), i++) {
    const own = (p.cultures || []).filter(x => getEntry(x.id));
    if (own.length) return { list: own, from: p === e ? null : p };
  }
  return { list: [], from: null };
}
export const placesOfCulture = id => W().entries.filter(x => (x.cultures || []).some(c => c.id === id));
const canHaveCultures = e => e && !isCulture(e) && ['location', 'faction'].includes(e.type);

// ---------- HTML for the entry page ----------
export function cultureMainHTML(e, compact) {
  if (!isCulture(e)) return '';
  const nm = namingOf(e), seed = e.id + ':' + (e.culture?.nameRoll || 0);
  const subs = W().entries.filter(x => isCulture(x) && x.parentId === e.id);
  const places = placesOfCulture(e.id);
  const empty = !SECTIONS.some(([k]) => sectionOf(e, k).text) && !nm;
  return `<div class="cult">
    ${empty ? `<div class="card cult-empty"><p>This culture is a blank page. Fill it in yourself, or start from one of the ready-made cultures in the starter library and change whatever you like.</p>
      ${compact ? '' : `<div class="row" style="gap:6px;flex-wrap:wrap"><button class="primary" data-cult-lib="${e.id}">📚 Start from the starter library</button><button data-cult-edit="${e.id}">✎ Fill it in</button></div>`}</div>` : `
    <div class="cult-sections">${SECTIONS.map(([k, label]) => { const s = sectionOf(e, k); return s.text ? `<section><h4>${label}${s.from ? ` <span class="muted small">· from ${esc(s.from.name)}</span>` : ''}</h4><div class="prose">${md(s.text)}</div></section>` : ''; }).join('')}</div>
    ${nm ? `<section class="cult-names"><h4>Names${nm.note ? ` <span class="muted small">· ${esc(nm.note)}</span>` : ''}</h4>
      <div class="cult-namelist">${cultureNames(nm, seed, 10).map(n => `<span>${esc(n)}</span>`).join('')}</div>
      <div class="cult-namelist places">${culturePlaces(nm, seed, 5).map(n => `<span>📍 ${esc(n)}</span>`).join('')}</div>
      ${compact ? '' : `<button class="small" data-cult-roll="${e.id}">🎲 More names</button>`}</section>` : ''}
    ${compact ? '' : `<div class="row" style="gap:6px;margin-top:8px"><button class="small" data-cult-edit="${e.id}">✎ Edit the culture</button><button class="small" data-cult-lib="${e.id}">📚 Starter library</button></div>`}`}
    ${(() => { const cons = (W().cosmos?.constellations || []).filter(k => k.cultureId === e.id); const named = (W().cosmos?.skyStars || []).filter(s => s.names?.[e.id]).length;
      return `<section class="cult-sky"><h4>✨ In their sky</h4>${cons.length || named ? `<p class="small" style="margin:0">${cons.length ? `Constellations: ${cons.map(k => `<b>${esc(k.name)}</b>`).join(', ')}.` : ''}${named ? ` ${named} star${named === 1 ? '' : 's'} with their own names.` : ''}</p>` : '<p class="muted small" style="margin:0">No constellations of theirs yet.</p>'}
        ${compact ? '' : `<a class="small" href="#/sky/_/${e.id}">✨ Open the night sky as they see it</a>`}</section>`; })()}
    <section class="cult-where"><h4>Where they live</h4>${places.length ? `<ul class="link-list">${places.map(p => { const sh = p.cultures.find(c => c.id === e.id)?.share; return `<li><span class="type-dot" style="--tc:${typeColor(p.type)}"></span><a href="#/entry/${p.id}">${esc(p.name)}</a>${sh ? ` <span class="muted small">${sh}%</span>` : ''}</li>`; }).join('')}</ul><p class="muted small" style="margin:4px 0 0">…and every place inside those, unless it sets its own.</p>` : '<p class="muted small" style="margin:0">No places yet. Open a place (a planet, continent, realm or town) and add this culture in its <b>Cultures</b> box.</p>'}
      ${subs.length ? `<h4 style="margin-top:10px">Subcultures</h4><ul class="link-list">${subs.map(s => `<li><a href="#/entry/${s.id}">🎭 ${esc(s.name)}</a></li>`).join('')}</ul>` : ''}</section>
  </div>`;
}
export function placeCulturesHTML(e, compact) {
  if (!canHaveCultures(e)) return '';
  const { list, from } = culturesOfPlace(e);
  return `<div class="card side-box"><h4>🎭 Cultures</h4>
    ${list.length ? `<ul class="link-list">${list.map(c => { const ce = getEntry(c.id); return `<li><a href="#/entry/${ce.id}">${TYPES.culture?.ih || '🎭'} ${esc(ce.name)}</a>${c.share ? `<span class="muted small">${c.share}%</span>` : ''}</li>`; }).join('')}</ul>
      ${from ? `<p class="muted small" style="margin:4px 0 0">Shared with <a href="#/entry/${from.id}">${esc(from.name)}</a>, the place it sits in.</p>` : ''}` : '<p class="muted small" style="margin:0">None yet.</p>'}
    ${compact ? '' : `<button class="small" data-cult-place="${e.id}" style="margin-top:6px">${from || !list.length ? '＋ Set its own cultures' : '✎ Change'}</button>`}</div>`;
}

// ---------- dialogs ----------
export function libraryDialog(intoId) {
  const into = intoId && getEntry(intoId);
  openModal(`<h2>📚 Starter cultures</h2>
    <p class="muted" style="margin-top:0">${into ? `Fill <b>${esc(into.name)}</b> from a ready-made culture: its empty sections and naming style are filled in, and anything you’ve already written stays.` : 'Ready-made cultures to start from. Each becomes an ordinary entry in your world that you can rename and rewrite completely.'}</p>
    <div class="cult-lib">${PRESETS.map(p => `<button class="cult-card" data-preset="${p.key}"><span class="cult-ic">${p.icon}</span><b>${esc(p.name)}</b><span class="small muted">${esc(p.blurb)}</span></button>`).join('')}</div>
    <div class="modal-actions">${into ? '' : `<button data-a="all" style="margin-right:auto" title="One entry for each starter culture">＋ Add all ${PRESETS.length}</button>`}<button data-a="no">Close</button></div>`, m => {
    m.classList.add('modal-wide');
    m.addEventListener('click', e => {
      const b = e.target.closest('[data-preset]'), a = e.target.dataset.a;
      if (a === 'no') return closeModal();
      if (a === 'all') { const made = PRESETS.filter(p => !cultureList().some(c => c.culture?.preset === p.key)).map(p => fromPreset(p)); closeModal(); toast(`${made.length} cultures added`); go('#/entries/culture'); return; }
      if (!b) return;
      const p = PRESETS.find(x => x.key === b.dataset.preset);
      if (into) { into.culture = into.culture || { sections: {} }; into.culture.sections = into.culture.sections || {}; for (const [k] of SECTIONS) if (!into.culture.sections[k]) into.culture.sections[k] = p.sections[k]; if (!into.culture.naming?.first?.length) into.culture.naming = JSON.parse(JSON.stringify(p.naming)); into.culture.preset = into.culture.preset || p.key; if (!into.summary) into.summary = p.blurb; save(); closeModal(); rerender(); }
      else { const ce = fromPreset(p); closeModal(); go(`#/entry/${ce.id}`); }
    });
  });
}
function fromPreset(p) {
  const e = newEntry('culture', p.name.replace(/-like$/, '') + (p.name.endsWith('-like') ? ' folk' : ''));
  e.summary = p.blurb; e.culture = { preset: p.key, sections: { ...p.sections }, naming: JSON.parse(JSON.stringify(p.naming)) };
  save(); return e;
}
export function editCultureDialog(id) {
  const e = getEntry(id); if (!e) return;
  const c = JSON.parse(JSON.stringify(e.culture || { sections: {} })); c.sections = c.sections || {};
  const others = cultureList().filter(x => x.id !== e.id);
  const nm = c.naming || { note: '', first: [], mid: [], end: [], place: { start: [], end: [] } };
  const list = a => (a || []).join(', ');
  openModal(`<h2>🎭 ${esc(e.name)}</h2>
    <label>Part of (a subculture of)</label><select id="cu-parent"><option value="">— its own culture —</option>${others.map(o => `<option value="${o.id}" ${e.parentId === o.id ? 'selected' : ''}>${esc(o.name)}</option>`).join('')}</select>
    <p class="muted small" style="margin:2px 0 8px">A subculture shares its parent’s breakdown wherever its own is left empty.</p>
    ${SECTIONS.map(([k, label]) => { const inh = !c.sections[k] && e.parentId ? sectionOf(getEntry(e.parentId), k).text : ''; return `<label>${label}</label><textarea data-sec="${k}" rows="2" placeholder="${esc(inh ? 'From the parent culture: ' + inh.slice(0, 120) : '')}">${esc(c.sections[k] || '')}</textarea>`; }).join('')}
    <h3 style="margin:14px 0 4px">Naming style</h3>
    <label>In a few words</label><input id="cu-note" value="${esc(nm.note || '')}" placeholder="e.g. Short, hard names; clan names built from deeds">
    <div class="row" style="gap:6px"><div><label>Name beginnings</label><input id="cu-first" value="${esc(list(nm.first))}" placeholder="Bor, Dur, Thra"></div><div><label>Middles (sometimes)</label><input id="cu-mid" value="${esc(list(nm.mid))}" placeholder="in, ar"></div><div><label>Endings</label><input id="cu-end" value="${esc(list(nm.end))}" placeholder="in, ak, grim"></div></div>
    <div class="row" style="gap:6px"><div><label>Place-name beginnings</label><input id="cu-ps" value="${esc(list(nm.place?.start))}" placeholder="Khaz, Dun"></div><div><label>Place-name endings</label><input id="cu-pe" value="${esc(list(nm.place?.end))}" placeholder="hold, deep"></div></div>
    <p class="muted small" id="cu-try"></p>
    <div class="modal-actions"><button data-a="no">Cancel</button><button class="primary" data-a="yes">Save</button></div>`, m => {
    m.classList.add('modal-wide');
    const split = s => s.split(',').map(x => x.trim()).filter(Boolean);
    const read = () => ({ note: m.querySelector('#cu-note').value.trim(), first: split(m.querySelector('#cu-first').value), mid: split(m.querySelector('#cu-mid').value), end: split(m.querySelector('#cu-end').value), place: { start: split(m.querySelector('#cu-ps').value), end: split(m.querySelector('#cu-pe').value) } });
    const tryNames = () => { const n = read(); const ex = [...cultureNames(n, 'try' + Math.random(), 5), ...culturePlaces(n, 'tp' + Math.random(), 2)]; m.querySelector('#cu-try').textContent = ex.length ? 'For example: ' + ex.join(', ') : 'Add some beginnings and endings to generate names.'; };
    m.addEventListener('input', e2 => { if (e2.target.id?.startsWith('cu-') && e2.target.id !== 'cu-parent') tryNames(); });
    tryNames();
    m.addEventListener('click', ev => {
      const a = ev.target.dataset.a; if (!a) return;
      if (a === 'yes') {
        m.querySelectorAll('[data-sec]').forEach(t => { const v = t.value.trim(); if (v) c.sections[t.dataset.sec] = v; else delete c.sections[t.dataset.sec]; });
        const n = read(); c.naming = n.first.length || n.end.length || n.place.start.length ? n : null;
        e.culture = c; e.parentId = m.querySelector('#cu-parent').value || undefined; e.updated = Date.now(); save();
      }
      closeModal(); if (a === 'yes') rerender();
    });
  });
}
export function placeCulturesDialog(id) {
  const e = getEntry(id); if (!e) return;
  const all = cultureList();
  if (!all.length) { openModal(`<h2>🎭 Cultures of ${esc(e.name)}</h2><p>There are no cultures in this world yet.</p><div class="modal-actions"><button data-a="no">Close</button><button class="primary" data-a="lib">📚 Starter cultures</button></div>`, m => m.addEventListener('click', ev => { const a = ev.target.dataset.a; if (a === 'no') closeModal(); if (a === 'lib') { closeModal(); libraryDialog(); } })); return; }
  const rows = JSON.parse(JSON.stringify(e.cultures || []));
  const inh = culturesOfPlace(e);
  const draw = m => {
    m.innerHTML = `<h2>🎭 Cultures of ${esc(e.name)}</h2>
      <p class="muted small" style="margin-top:0">Who lives here, and roughly how many. Places inside ${esc(e.name)} share these unless they set their own.${inh.from ? ` Right now it shares <b>${esc(inh.from.name)}</b>’s: ${inh.list.map(c => esc(getEntry(c.id)?.name)).join(', ')}.` : ''}</p>
      <div class="cult-rows">${rows.map((r, i) => `<div class="row" style="gap:6px;align-items:center;margin-bottom:6px"><select data-cid="${i}">${all.map(c => `<option value="${c.id}" ${r.id === c.id ? 'selected' : ''}>${esc(c.name)}</option>`).join('')}</select>
        <input type="number" data-csh="${i}" min="0" max="100" value="${r.share ?? ''}" placeholder="%" style="width:80px"><span class="muted small">%</span><button class="icon small" data-cdel="${i}">✕</button></div>`).join('') || '<p class="muted small">None of its own.</p>'}</div>
      <button class="small" data-a="add">＋ Add a culture</button>
      ${rows.length > 1 ? `<p class="muted small">Shares add up to ${rows.reduce((a, r) => a + (+r.share || 0), 0)}%. Leave them empty if you’d rather not say.</p>` : ''}
      <div class="modal-actions">${(e.cultures || []).length ? `<button data-a="clear" style="margin-right:auto">Use the parent place’s instead</button>` : ''}<button data-a="no">Cancel</button><button class="primary" data-a="yes">Save</button></div>`;
  };
  openModal('', m => {
    draw(m);
    m.addEventListener('input', ev => { const t = ev.target; if (t.dataset.cid) rows[+t.dataset.cid].id = t.value; if (t.dataset.csh) rows[+t.dataset.csh].share = t.value === '' ? undefined : Math.max(0, Math.min(100, +t.value)); });
    m.addEventListener('change', ev => { if (ev.target.dataset.cid) rows[+ev.target.dataset.cid].id = ev.target.value; });
    m.addEventListener('click', ev => {
      const a = ev.target.dataset.a, d = ev.target.dataset.cdel;
      if (d != null) { rows.splice(+d, 1); draw(m); return; }
      if (a === 'add') { rows.push({ id: (all.find(c => !rows.some(r => r.id === c.id)) || all[0]).id }); draw(m); return; }
      if (a === 'no') return closeModal();
      if (a === 'clear') { delete e.cultures; save(); closeModal(); rerender(); return; }
      if (a === 'yes') { const seen = new Set(); e.cultures = rows.filter(r => r.id && !seen.has(r.id) && seen.add(r.id)); if (!e.cultures.length) delete e.cultures; save(); closeModal(); rerender(); }
    });
  });
}

// one listener for the buttons on any entry page or reading pane
let wired = false;
export function wireCultures() {
  if (wired) return; wired = true;
  document.addEventListener('click', e => {
    const b = e.target.closest('[data-cult-lib], [data-cult-edit], [data-cult-roll], [data-cult-place], [data-cult-newlib]'); if (!b) return;
    if (b.dataset.cultLib != null) libraryDialog(b.dataset.cultLib || null);
    else if (b.dataset.cultNewlib != null) libraryDialog(null);
    else if (b.dataset.cultEdit) editCultureDialog(b.dataset.cultEdit);
    else if (b.dataset.cultPlace) placeCulturesDialog(b.dataset.cultPlace);
    else if (b.dataset.cultRoll) { const c = getEntry(b.dataset.cultRoll); c.culture = c.culture || {}; c.culture.nameRoll = (c.culture.nameRoll || 0) + 1; save(); rerender(); }
  });
}
