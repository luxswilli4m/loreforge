// 🔮 Story Forge recipes: every kind of story is a set of slots (giver, target, place, twist…). Slots fill from your
// world first (rivalries in the Web, open quests, recent events, cultures' festivals and taboos, moons and portals,
// the bestiary) and only then from built-in tables, or from one of your own random tables if you pick it.
// Each slot can be locked or re-rolled on its own; the story's title, hook and summary are rebuilt from the slots.
import { W, getEntry } from '../store.js';
import { rng, randomSeed } from '../gen/core.js';
import { gatherContext, offlineStory, isReligion } from './storyforge.js';
import { sectionOf, culturesOfPlace } from '../views/cultures.js';
import { personName, activePacks } from '../names/engine.js';
import { ancestorsOf } from '../hierarchy.js';
import { loadLibrary, crNum } from '../gen/statblocks.js';
import { roll as rollDice } from './dice.js';

export const KINDS = {
  bounty: { label: 'Bounty', icon: '🎯', desc: 'A wanted target to hunt down' },
  quest: { label: 'Quest', icon: '🧭', desc: 'A mission with objectives' },
  mystery: { label: 'Mystery', icon: '🔍', desc: 'A crime to solve: victim, culprit, clues and a red herring' },
  heist: { label: 'Heist', icon: '🗝️', desc: 'Something worth stealing, and everything in the way' },
  encounter: { label: 'Encounter', icon: '⚔️', desc: 'A scene the party stumbles into' },
  festival: { label: 'Festival', icon: '🎉', desc: 'A celebration from the local cultures, and trouble at it' },
  travel: { label: 'Travel', icon: '🧳', desc: 'Something that happens on the road' },
  rumours: { label: 'Rumours', icon: '👂', desc: 'Gossip and leads in a place' },
  npc: { label: 'NPC', icon: '🧙', desc: 'A character rooted in the setting (opens the character builder)' },
};
export const TONES = ['Heroic', 'Grim', 'Mysterious', 'Political', 'Comic'];

// the slots of each recipe, in the order they fill (later slots can lean on earlier ones)
export const RECIPES = {
  bounty: ['giver', 'target', 'crime', 'place', 'reward', 'deadline', 'complication', 'twist'],
  quest: ['giver', 'goal', 'target', 'place', 'reward', 'deadline', 'complication', 'twist'],
  mystery: ['victim', 'scene', 'culprit', 'motive', 'clue1', 'clue2', 'clue3', 'herring', 'twist'],
  heist: ['mark', 'owner', 'vault', 'inside', 'obstacle', 'complication', 'reward', 'twist'],
  encounter: ['foe', 'place', 'trigger', 'complication', 'twist'],
  festival: ['festival', 'place', 'guest', 'trouble', 'twist'],
  travel: ['route', 'event', 'stranger', 'complication', 'twist'],
  rumours: ['rumour1', 'rumour2', 'rumour3', 'rumour4', 'rumour5'],
};
export const SLOT_LABEL = { giver: 'Quest giver', target: 'Target', crime: 'Crime', place: 'Where', reward: 'Reward', deadline: 'Deadline', complication: 'Complication', twist: 'Twist (GM only)',
  goal: 'Goal', victim: 'Victim', scene: 'Scene of the crime', culprit: 'Culprit (GM only)', motive: 'Motive (GM only)', clue1: 'Clue', clue2: 'Clue', clue3: 'Clue', herring: 'Red herring',
  mark: 'The prize', owner: 'Owner', vault: 'Where it’s kept', inside: 'Inside help', obstacle: 'Obstacle', foe: 'Foe', trigger: 'Why it happens', festival: 'Festival', guest: 'Notable guest',
  trouble: 'Trouble', route: 'Route', event: 'On the road', stranger: 'A stranger', rumour1: 'Rumour', rumour2: 'Rumour', rumour3: 'Rumour', rumour4: 'Rumour', rumour5: 'Rumour' };
// which of your random tables a slot will offer, guessed from the table's name
const TABLE_HINT = { target: /villain|target|wanted|foe|enem/, foe: /encounter|monster|foe|enem|creature/, reward: /reward|loot|treasure/, mark: /treasure|loot|item|prize/,
  complication: /complicat|problem|trouble/, trouble: /complicat|trouble/, twist: /twist/, rumour1: /rumou?r|gossip/, rumour2: /rumou?r|gossip/, rumour3: /rumou?r|gossip/, rumour4: /rumou?r|gossip/, rumour5: /rumou?r|gossip/,
  event: /travel|road|weather|journey|encounter/, festival: /festival|holiday|celebrat/, clue1: /clue/, clue2: /clue/, clue3: /clue/, place: /place|location|spot/, stranger: /npc|stranger|people/, motive: /motive/ };
// your own random tables, then the tables in your switched-on packs (read-only, ids start pack:)
export function allTables() {
  const own = (W()?.tables || []).filter(t => t.rows?.length);
  const fromPacks = activePacks().flatMap(p => (p.tables || []).map(t => ({ ...t, id: `pack:${p.id}:${t.id}`, pack: p.name })));
  return [...own, ...fromPacks];
}
export const tablesFor = slot => allTables().filter(t => t.rows?.length).sort((a, b) => (TABLE_HINT[slot]?.test(b.name.toLowerCase()) || 0) - (TABLE_HINT[slot]?.test(a.name.toLowerCase()) || 0));
export function rollTable(t) {
  const total = t.rows.reduce((a, x) => a + (+x.w || 1), 0); let v = Math.random() * total, row = t.rows[0];
  for (const x of t.rows) { v -= +x.w || 1; if (v < 0) { row = x; break; } }
  return row.text.replace(/\b(\d*d\d+(?:[+-]\d+)?)\b/g, m => { try { return String(rollDice(m).total); } catch { return m; } });
}

const an = w => /^[aeiou]/i.test(w) ? 'an' : 'a';
const capf = s => s ? s[0].toUpperCase() + s.slice(1) : s;
// a festival sentence's name part: "The Night of Broken Tides is a night of silence" → "The Night of Broken Tides"
export const festName = t => (String(t).match(/^(.*?)(?:\s+(?:is|are|when|where|marks|honours|celebrates)\b|[,;:(—–]|$)/i)?.[1] || String(t)).trim();
const sentences = t => String(t || '').split(/(?<=[.;])\s+|;\s*/).map(s => s.replace(/[.;]\s*$/, '').trim()).filter(s => s.length > 6);

// ---------- what the world offers ----------
export function worldSeeds(ctx) {
  const w = W(), loc = ctx.loc;
  const near = new Set([loc?.id, ...(ctx.places || []).map(p => p.id), ...(ctx.people || []).map(p => p.id), ...(ctx.factions || []).map(p => p.id), ctx.ruler?.id].filter(Boolean));
  // rivalries from the Web: pairs whose link speaks of rivalry, war or hatred (nearby ones first)
  const rivals = w.relations.filter(rl => /rival|enem|war|hate|feud|oppos|hunt|betray|vendetta|grudge/i.test(rl.label || '')).map(rl => [getEntry(rl.from), getEntry(rl.to), rl.label]).filter(([a, b]) => a && b)
    .sort((x, y) => (near.has(y[0].id) || near.has(y[1].id)) - (near.has(x[0].id) || near.has(x[1].id)));
  const quests = (w.quests || []).filter(q => q.status === 'active');
  const events = [...(w.events || [])].slice(-10);
  const cults = loc ? culturesOfPlace(loc).list.map(x => getEntry(x.id)).filter(Boolean) : [];
  const festivals = cults.flatMap(c => sentences(sectionOf(c, 'festivals').text).map(t => ({ t, c })));
  const taboos = cults.flatMap(c => sentences(sectionOf(c, 'taboos').text).map(t => ({ t, c })));
  // the sky over this place: moons of its world, portals out of it
  const cz = w.cosmos || { bodies: [], links: [] }, anc = loc ? ancestorsOf(loc) : [];
  const planet = cz.bodies?.find(b => b.entryId && (b.entryId === loc?.id || anc.some(a => a.id === b.entryId)) && /planet|dwarf|moon/.test(b.kind));
  const moons = planet ? (cz.links || []).filter(l => l.kind === 'orbit' && (l.a === planet.id || l.b === planet.id)).map(l => cz.bodies.find(b => b.id === (l.a === planet.id ? l.b : l.a))).filter(b => b?.kind === 'moon') : (cz.bodies || []).filter(b => b.kind === 'moon').slice(0, 2);
  const portals = (cz.links || []).filter(l => l.kind === 'portal').map(l => [cz.bodies.find(b => b.id === l.a), cz.bodies.find(b => b.id === l.b), l.label]).filter(([a, b]) => a && b);
  const dims = (cz.dimensions || []).filter(d => !d.material);
  const items = w.entries.filter(e => e.type === 'item');
  const climate = (loc?.fields?.find(f => /climate/i.test(f.k))?.v || '').toLowerCase();
  return { rivals, quests, events, cults, festivals, taboos, moons, portals, dims, items, climate };
}

const GENERIC = {
  deadline: ['within three days', 'before the tenday is out', 'by the next market day', 'before the harvest is in', 'before word reaches the capital'],
  goal: ['recover {treasure}', 'escort a key witness safely out of {where}', 'find out who is behind the trouble in {where}', 'broker peace before blood is spilled', 'deliver a sealed message no one else can be trusted with', 'clear the old road of whatever lairs on it'],
  treasure: ['the Sunstone Chalice', 'a dragon-bone key', 'the city charter', 'a reliquary of a forgotten saint', 'the harbour master’s ledger', 'a crown that was never worn', 'a map drawn in silver ink', 'the last copy of a banned book'],
  motive: ['money: debts that could not wait', 'love, or what was left of it', 'revenge for something years old', 'to keep a secret buried', 'ambition: the victim stood in the way', 'fear: the victim knew too much', 'faith: they believed it was ordained'],
  scene: ['a locked study', 'the back room of a tavern', 'the temple steps at dawn', 'a barge on the river', 'the market at closing time', 'a burned-out warehouse', 'a garden maze'],
  vault: ['a vault beneath the counting-house', 'the top room of a guarded tower', 'a shrine’s sealed reliquary', 'a ship anchored offshore', 'a noble’s private gallery', 'the governor’s strongbox'],
  obstacle: ['a guard rotation that never quite leaves a gap', 'wards that scream when touched', 'a vault door that needs two keys', 'a nosy household servant', 'a hound that never sleeps', 'a floor that creaks in a pattern'],
  inside: ['a disgruntled clerk', 'a bribed guard', 'the owner’s estranged child', 'a cleaner who sees everything', 'a forger who owes the party a favour'],
  trigger: ['a debt is being collected the hard way', 'they mistake the party for someone else', 'a bargain went wrong moments ago', 'they were paid to stop anyone passing', 'hunger: it is the lean season', 'the party is standing on sacred ground'],
  trouble: ['a pickpocket ring works the crowd', 'a rival’s agent plans to humiliate the hosts', 'the festival’s centrepiece goes missing', 'a fight breaks out over an old insult', 'someone has poisoned the wine', 'an uninvited guest arrives with a grudge'],
  festival: ['the Lantern Night, when every window is lit', 'a harvest fair with games and a prize ox', 'the Feast of Masks', 'a coronation anniversary', 'the first-thaw procession', 'a remembrance day for an old war'],
  event: ['a sudden storm forces the party to shelter', 'a broken bridge and a ferryman who names his price', 'a toll gate where none should be', 'smoke on the horizon from a burning farm', 'a merchant caravan stuck in the mud', 'tracks that circle the camp in the night'],
  weatherCold: ['a blizzard closes the pass for a day', 'thin ice over a lake that is the only way across'], weatherHot: ['a dust storm swallows the road', 'the wells along the route are dry'],
  stranger: ['a pilgrim walking the wrong way', 'a wounded messenger', 'a child alone at a crossroads', 'a peddler who knows the party’s names', 'a knight with no colours'],
};

// a name for someone new, in the style of where the story happens
function newName(ctx, role) {
  const style = ctx.loc && culturesOfPlace(ctx.loc).list.length ? { kind: 'realm', key: ctx.loc.id } : { kind: 'any' };
  return personName({ style, role }).full;
}
const person = (e, extra = {}) => e ? { text: e.name, id: e.id, name: e.name, ...extra } : null;

// fill one slot. base = a world-aware story from the core engine, used as source material
async function fillSlot(k, req, ctx, seeds, base, r, slots) {
  const v = await fillSlotNow(k, req, ctx, seeds, base, r, slots);
  if (v && !['target', 'culprit', 'giver', 'foe'].includes(k)) v.about = { target: base?.target?.name || '', giver: base?.giver?.name || '' };
  return v;
}
async function fillSlotNow(k, req, ctx, seeds, base, r, slots) {
  const tbl = req.tables?.[k] && allTables().find(t => t.id === req.tables[k]);
  if (tbl?.rows?.length) return { text: rollTable(tbl), from: tbl.name };
  const where = ctx.loc?.name || 'the city', spots = [...(ctx.places || []).map(p => p.name), ...GENERIC.scene];
  const faction = (ctx.factions || []).find(f => !isReligion(f)), religion = (ctx.religions || [])[0];
  const fillT = s => s.replace('{where}', where).replace('{treasure}', slots.mark?.text || r.pick(seeds.items.length ? seeds.items.map(i => i.name) : GENERIC.treasure));
  switch (k) {
    case 'giver': return base.giver?.id ? person(getEntry(base.giver.id)) : { text: base.giver?.name || newName(ctx, 'captain'), name: base.giver?.name, newPerson: { role: 'quest giver', description: base.giver?.description } };
    case 'target': case 'culprit': {
      const t = base.target; if (!t) return { text: newName(ctx) };
      return { text: t.name, name: t.name, obj: t, newPerson: t.type === 'creature' ? null : { role: t.role, description: t.description, secret: t.secret } };
    }
    case 'crime': return { text: base.target?.crime || 'crimes no one will speak of' };
    case 'place': case 'scene': { const pl = (ctx.places || []).length && r() < 0.6 ? r.pick(ctx.places) : null; return pl ? person(pl) : { text: r.pick(k === 'scene' ? GENERIC.scene : spots) }; }
    case 'reward': return { text: base.reward };
    case 'deadline': {
      const opts = [...GENERIC.deadline];
      if (seeds.moons.length) opts.push(`before ${r.pick(seeds.moons).name} is next full`, `before the eclipse of ${r.pick(seeds.moons).name}`);
      if (seeds.festivals.length) opts.push(`before ${festName(r.pick(seeds.festivals).t).replace(/^The /, 'the ')} begins`);
      if (/cold|snow|arctic/.test(seeds.climate)) opts.push('before the snows close the passes');
      return { text: r.pick(opts) };
    }
    case 'complication': case 'trouble': {
      const world = [];
      const rv = seeds.rivals[0] && (r() < 0.5 ? seeds.rivals[0] : r.pick(seeds.rivals));
      if (rv) world.push(`${rv[0].name} and ${rv[1].name} (${rv[2]}) both have a stake in this, and neither will back down.`);
      if (seeds.taboos.length) { const tb = r.pick(seeds.taboos); world.push(`Doing it the easy way means breaking a taboo of ${tb.c.name}: ${tb.t.toLowerCase()}.`); }
      if (seeds.events.length) world.push(`Since “${r.pick(seeds.events).title}”, everyone in ${where} is on edge.`);
      if (seeds.quests.length) world.push(`It collides with the party’s unfinished business: “${r.pick(seeds.quests).title}”.`);
      const pool = k === 'trouble' ? GENERIC.trouble.map(capf).map(s => s + '.') : base.complications || [];
      return { text: world.length && r() < 0.6 ? r.pick(world) : r.pick(pool.length ? pool : GENERIC.trouble.map(capf)) };
    }
    case 'twist': {
      const world = [];
      if (seeds.portals.length) { const [a, b] = r.pick(seeds.portals); world.push(`It all leads back to the crossing between ${a.name} and ${b.name}, and something has come through.`); }
      if (seeds.dims.length && r() < 0.5) world.push(`Time runs strangely around it: whoever is behind this has spent years in ${r.pick(seeds.dims).name}, though only weeks have passed here.`);
      if (seeds.rivals.length) { const [a, b] = r.pick(seeds.rivals); world.push(`${a.name} arranged everything to ruin ${b.name}.`); }
      if (seeds.quests.length) world.push(`It is the missing piece of “${r.pick(seeds.quests).title}”.`);
      return { text: world.length && r() < 0.45 ? r.pick(world) : base.twist || 'Nothing is what it seemed.' };
    }
    case 'goal': return { text: fillT(r.pick(GENERIC.goal)) };
    case 'victim': { const ppl = (ctx.people || []).filter(p => p !== ctx.ruler); return ppl.length && r() < 0.6 ? person(r.pick(ppl)) : { text: newName(ctx, 'merchant'), newPerson: { role: r.pick(['merchant', 'scholar', 'priest', 'guard captain', 'noble']), description: 'Found dead, and not by accident.' } }; }
    case 'motive': { const rv = seeds.rivals.find(x => x[0].type === 'faction' || x[1].type === 'faction'); return { text: rv && r() < 0.4 ? `to strike at ${rv[1].name} on behalf of ${rv[0].name}` : r.pick(GENERIC.motive) }; }
    case 'clue1': case 'clue2': case 'clue3': { const used = new Set([slots.clue1?.text, slots.clue2?.text]); const pool = (base.clues || []).filter(c => !used.has(c)); return { text: pool.length ? r.pick(pool) : `A ${r.pick(['torn cloak', 'letter', 'ledger page', 'holy symbol', 'muddy boot print'])} that points toward ${r.pick(spots)}.` }; }
    case 'herring': { const cands = [...(ctx.people || []), ...(ctx.factions || [])].filter(e => e.name !== slots.culprit?.text && e.name !== slots.victim?.text); const h = cands.length ? r.pick(cands) : null; return h ? person(h, { text: `${h.name}, who had every reason and no alibi` }) : { text: `${newName(ctx)}, a stranger seen near the scene` }; }
    case 'mark': return seeds.items.length && r() < 0.5 ? person(r.pick(seeds.items)) : { text: r.pick(GENERIC.treasure) };
    case 'owner': return ctx.ruler && r() < 0.5 ? person(ctx.ruler) : faction ? person(faction) : religion ? person(religion) : { text: newName(ctx, 'noble'), newPerson: { role: 'noble', description: 'Rich, careful and well guarded.' } };
    case 'vault': { const pl = (ctx.places || []).length && r() < 0.4 ? r.pick(ctx.places) : null; return pl ? person(pl) : { text: r.pick(GENERIC.vault) }; }
    case 'inside': { const ppl = (ctx.people || []).filter(p => p !== ctx.ruler); return ppl.length && r() < 0.4 ? person(ppl[0], { text: `${ppl[0].name}, for a price` }) : { text: `${newName(ctx)}, ${r.pick(GENERIC.inside)}`, newPerson: { role: 'insider', description: 'Knows the way in, wants something in return.' } }; }
    case 'obstacle': return { text: capf(r.pick(GENERIC.obstacle)) + '.' };
    case 'foe': return foeSlot(req, ctx, seeds, base, r);
    case 'trigger': return { text: capf(r.pick(GENERIC.trigger)) + '.' };
    case 'festival': return seeds.festivals.length && r() < 0.8 ? (f => ({ text: capf(f.t), id: f.c.id, name: f.c.name, from: f.c.name }))(r.pick(seeds.festivals)) : { text: capf(r.pick(GENERIC.festival)) };
    case 'guest': return ctx.ruler?.type === 'character' && r() < 0.5 ? person(ctx.ruler) : (ctx.people || []).filter(p => p.type === 'character').length && r() < 0.5 ? person(r.pick(ctx.people.filter(p => p.type === 'character'))) : { text: newName(ctx, 'noble'), newPerson: { role: 'noble', description: 'An honoured guest everyone wants a word with.' } };
    case 'route': {
      const others = W().entries.filter(e => e.type === 'location' && e.id !== ctx.loc?.id);
      const dest = (ctx.places || []).length && r() < 0.4 ? r.pick(ctx.places) : others.length ? r.pick(others) : null;
      return { text: `From ${where} to ${dest ? dest.name : r.pick(['the border forts', 'the coast', 'the mountain monastery', 'the next market town'])}`, id: dest?.id, name: dest?.name };
    }
    case 'event': {
      const opts = [...GENERIC.event];
      if (/cold|snow|arctic|tundra/.test(seeds.climate)) opts.push(...GENERIC.weatherCold); if (/hot|desert|arid/.test(seeds.climate)) opts.push(...GENERIC.weatherHot);
      if (seeds.moons.length) opts.push(`${r.pick(seeds.moons).name} turns red overhead, and the animals refuse to go on`);
      if (seeds.portals.length) { const [a, b] = r.pick(seeds.portals); opts.push(`the air tears open: a passage between ${a.name} and ${b.name} flickers beside the road`); }
      if (seeds.dims.length) opts.push(`for an hour the road runs through ${r.pick(seeds.dims).name}, and time there runs differently`);
      return { text: capf(r.pick(opts)) + '.' };
    }
    case 'stranger': return { text: `${newName(ctx)}, ${r.pick(GENERIC.stranger)}`, newPerson: { role: 'traveller', description: 'Met on the road.' } };
    default: if (/^rumour/.test(k)) return rumourSlot(ctx, seeds, base, r, slots);
  }
  return { text: '' };
}
async function foeSlot(req, ctx, seeds, base, r) {
  // a creature from the bestiary that suits the place and the party's level, or the core engine's foe
  if (r() < 0.6) {
    try {
      const all = await loadLibrary('dnd5e'), lvl = Math.max(1, +req.level || 3);
      const kind = /port|coast|harbou?r|sea/.test(`${ctx.loc?.name} ${seeds.climate}`) ? /beast|monstrosity|aberration/ : /temple|crypt|grave/.test(ctx.loc?.name || '') ? /undead|fiend/ : /mountain|peak/.test(ctx.loc?.name || '') ? /giant|dragon|elemental/ : /humanoid|beast|monstrosity/;
      const fit = all.filter(m => kind.test(String(m.type || '').toLowerCase()) && crNum(m.cr) <= lvl && crNum(m.cr) >= Math.max(0.25, lvl / 4));
      if (fit.length) { const m = r.pick(fit); const n = Math.max(1, Math.round(lvl / Math.max(0.5, crNum(m.cr)) / 2)); return { text: n > 1 ? `${n} × ${m.name}` : `${an(m.name)} ${m.name}`, monster: `dnd5e:${m.id}` }; }
    } catch { /* offline with no bestiary cached: fall through */ }
  }
  const t = base.target; return t ? { text: t.name, name: t.name, obj: t } : { text: 'a band of desperate thugs' };
}
function rumourSlot(ctx, seeds, base, r, slots) {
  const where = ctx.loc?.name || 'town', used = new Set(Object.values(slots).map(s => s?.text));
  const pool = [
    ...(base.rumours || []),
    ...seeds.rivals.slice(0, 4).map(([a, b, l]) => `${a.name} and ${b.name} are closer to open war than anyone admits (${l}).`),
    ...seeds.events.slice(-4).map(e => `Nobody believes the official story of “${e.title}”.`),
    ...seeds.quests.slice(0, 3).map(q => `Someone else is chasing “${q.title}”, and they’re ahead.`),
    ...seeds.festivals.slice(0, 3).map(f => `This year’s ${f.t.split(',')[0].toLowerCase()} will be one to remember, or so the ${f.c.name} say.`),
    ...seeds.moons.map(m => `Fishermen swear ${m.name} rose twice last night.`),
    ...seeds.portals.slice(0, 2).map(([a]) => `Lights have been seen around ${a.name} again.`),
    ctx.ruler ? `${ctx.ruler.name} hasn’t been seen in public for nine days.` : `The council of ${where} meets in secret every night.`,
    `There’s a tunnel under ${(ctx.places || [])[0]?.name || 'the old chapel'} that leads outside the walls.`,
    `A stranger is paying gold for maps of the hills.`,
  ].filter(x => x && !used.has(x));
  return { text: pool.length ? r.pick(pool) : `Nothing much is happening in ${where}… which is suspicious.` };
}

// ---------- making a story ----------
// prev: the last result (for locked slots); locks: Set of slot keys to keep; only: re-roll just this slot
export async function forgeStory(req, prev = null, locks = new Set(), only = null) {
  const ctx = gatherContext(req.location, req.ties), seeds = worldSeeds(ctx);
  const base = offlineStory({ ...req, kind: req.kind === 'bounty' ? 'bounty' : req.kind === 'rumours' ? 'rumours' : 'quest' });
  const r = rng(randomSeed()), slots = {};
  for (const k of RECIPES[req.kind] || RECIPES.quest) {
    if (prev?.slots?.[k] && (locks.has(k) || (only && only !== k))) { slots[k] = prev.slots[k]; continue; }
    slots[k] = await fillSlot(k, req, ctx, seeds, base, r, slots);
  }
  return compose(req, ctx, slots, base);
}
// rebuild the story's words from its slots (also after you edit a slot by hand)
export function compose(req, ctx, slots, base) {
  const where = ctx.loc?.name || 'the city', k = req.kind;
  // words written about an earlier target or giver now name the current ones
  const cur = { target: (slots.target || slots.culprit || slots.foe)?.text || '', giver: slots.giver?.text || '' };
  const s = key => { let t = slots[key]?.text || ''; const ab = slots[key]?.about; if (ab) for (const who of ['target', 'giver']) if (ab[who] && cur[who] && ab[who] !== cur[who]) t = t.split(ab[who]).join(cur[who]); return t; };
  const ref = x => x ? { name: x.name || x.text, id: x.id || null, description: x.newPerson?.description || '', type: 'character', role: x.newPerson?.role, secret: x.newPerson?.secret } : null;
  const out = { engine: 'recipe', kind: k, location: req.location, slots, base: base ? { target: base.target, giver: base.giver, clues: base.clues, ties: base.ties } : null,
    giver: null, target: null, reward: '', objectives: [], clues: [], complications: [], rumours: [], twist: s('twist'), ties: base?.ties || [], newEntries: [], hooks: [] };
  const targetOf = x => x?.obj ? { ...x.obj, name: x.text || x.obj.name } : x ? { type: 'character', name: x.text, description: x.newPerson?.description || '', id: x.id || null, secret: x.newPerson?.secret } : null;
  if (k === 'bounty') {
    out.giver = ref(slots.giver); out.target = targetOf(slots.target); out.target && (out.target.crime = s('crime')); out.reward = s('reward');
    out.title = `Wanted: ${s('target')}`;
    out.hook = `A notice nailed up across ${where}: WANTED, ${s('target')}, who ${s('crime')}. ${s('giver')} offers ${s('reward')}. ${capf(s('deadline'))}.`;
    out.summary = `${s('giver')} wants ${s('target')} brought to justice ${s('deadline')}. The trail starts at ${s('place')}.`;
    out.objectives = [`Speak with ${s('giver')} about the bounty`, `Find leads at ${s('place')}`, `Capture or kill ${s('target')}`, `Bring proof back to ${s('giver')} ${s('deadline')}`];
    out.complications = [s('complication')]; out.clues = (base?.clues || []).map(c => cur.target && base?.target?.name && base.target.name !== cur.target ? c.split(base.target.name).join(cur.target) : c);
  } else if (k === 'quest') {
    out.giver = ref(slots.giver); out.target = targetOf(slots.target); out.reward = s('reward');
    out.title = capf(s('goal'));
    out.hook = `${s('giver')} needs capable hands to ${s('goal')}, ${s('deadline')}. The pay is ${s('reward')}.`;
    out.summary = `The party must ${s('goal')}. Standing in the way: ${s('target')}. It begins at ${s('place')}.`;
    out.objectives = [`Meet ${s('giver')}`, `Investigate ${s('place')}`, `Deal with ${s('target')}`, `${capf(s('goal'))} ${s('deadline')}`];
    out.complications = [s('complication')]; out.clues = base?.clues || [];
  } else if (k === 'mystery') {
    out.target = targetOf(slots.culprit); out.giver = null;
    out.title = `Who killed ${s('victim')}?`;
    out.hook = `${s('victim')} has been found dead at ${s('scene')}, and the story everyone is telling doesn’t add up.`;
    out.summary = `A death at ${s('scene')}. The clues point several ways; one of them is a lie.`;
    out.clues = [s('clue1'), s('clue2'), s('clue3')].filter(Boolean); out.complications = [`Red herring: ${s('herring')}`];
    out.twist = [s('twist'), `The culprit is ${s('culprit')}, driven by ${s('motive')}.`].filter(Boolean).join(' ');
    out.objectives = [`Examine ${s('scene')}`, 'Follow the clues', `Question ${s('herring').split(',')[0]}`, 'Name the culprit'];
  } else if (k === 'heist') {
    out.giver = null; out.target = null; out.reward = s('reward');
    out.title = `The ${s('mark').replace(/^(the|a|an) /i, '').replace(/^./, c => c.toUpperCase())} Job`;
    out.hook = `${capf(s('mark'))} belongs to ${s('owner')} and sits in ${s('vault')}. Someone wants it taken, and ${s('inside')}${s('inside').includes(',') ? ',' : ''} can get you in.`;
    out.summary = `Steal ${s('mark')} from ${s('owner')}. Obstacle: ${s('obstacle')}`;
    out.objectives = [`Meet ${s('inside').split(',')[0]}`, `Case ${s('vault')}`, `Get past: ${s('obstacle').replace(/\.$/, '')}`, `Take ${s('mark')} and get out`];
    out.complications = [s('complication')];
  } else if (k === 'encounter') {
    out.target = targetOf(slots.foe); out.title = `Trouble at ${s('place')}`;
    out.hook = `As the party passes ${s('place')}, ${s('foe')} block${/^\d/.test(s('foe')) ? '' : 's'} the way. ${s('trigger')}`;
    out.summary = `A scene at ${s('place')}. ${s('trigger')}`;
    out.objectives = ['Survive the first round', 'Find out why this is happening', 'Fight, talk or flee'];
    out.complications = [s('complication')]; out.monster = slots.foe?.monster || null;
  } else if (k === 'festival') {
    // a culture's festival is often a sentence ("The Night of Broken Tides is a night of silence"): its name, then what it is
    const fm = s('festival').match(/^(.*?)(?:\s+(?:is|are|when|where|marks|honours|celebrates)\b|[,;:(—–]|$)(.*)$/i) || [];
    const fname = capf((fm[1] || s('festival')).trim()), fwhat = (fm[2] || '').replace(/^[\s,;:(—–]+|[).]+$/g, '').trim();
    out.title = fname;
    out.hook = `${fname} comes to ${s('place')}${fwhat ? (/^(when|where|as) /i.test(fwhat) ? `, ${fwhat}` : `: ${fwhat.replace(/^(a|an|the) /i, m => m.toLowerCase())}`) : ''}. ${s('guest')} is the guest everyone wants to see.`;
    out.summary = `A celebration in ${s('place')}, and trouble at it: ${s('trouble').replace(/\.$/, '')}.`;
    out.objectives = ['Enjoy the festival', `Catch the eye of ${s('guest')}`, `Deal with the trouble: ${s('trouble').replace(/\.$/, '')}`];
    out.complications = [s('trouble')];
  } else if (k === 'travel') {
    out.title = s('route');
    out.hook = `${s('route')}. On the way: ${s('event').replace(/\.$/, '').replace(/^./, c => c.toLowerCase())}.`;
    out.summary = `${s('event')} Then ${s('stranger')} appears.`;
    out.objectives = ['Keep moving', `Decide what to do about ${s('stranger').split(',')[0]}`, 'Reach the destination'];
    out.complications = [s('complication')];
  } else if (k === 'rumours') {
    out.title = `Rumours in ${where}`; out.hook = `What people are whispering in ${where} this week.`; out.summary = 'Leads the party can pick up in taverns and markets.';
    out.rumours = ['rumour1', 'rumour2', 'rumour3', 'rumour4', 'rumour5'].map(s).filter(Boolean);
  }
  // anyone new in the story becomes an entry when you save (through the character builder)
  for (const key of ['giver', 'victim', 'inside', 'owner', 'guest', 'stranger', 'herring']) {
    const x = slots[key]; if (x?.newPerson && !x.id) out.newEntries.push({ type: 'character', name: x.text.split(',')[0], summary: x.newPerson.description || '', role: x.newPerson.role });
  }
  if (out.giver && slots.giver?.newPerson) out.newEntries = out.newEntries.filter(n => n.name !== out.giver.name);
  return out;
}
