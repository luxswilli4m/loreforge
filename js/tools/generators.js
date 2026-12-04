// Quick table-side generators. Each returns { title, lines: [[label, text]], entry?: {type, name, summary, fields, body} }
import { rng, randomSeed } from '../gen/core.js';
import { placeName } from '../gen/names.js';
import { listOf as L } from '../names/tables.js'; // the lists live in the core pack (js/names/coreTables.js)


export function npc() {
  const r = rng(randomSeed());
  const name = `${r.pick(L('gen-first'))} ${r.pick(L('gen-family'))}`, race = r.pick(L('gen-peoples')), job = r.pick(L('npc-jobs'));
  const lines = [['Race', race], ['Occupation', job], ['Personality', r.pick(L('npc-personality'))], ['Quirk', r.pick(L('npc-quirks'))], ['Wants', r.pick(L('npc-wants'))], ['Secret', r.pick(L('npc-secrets'))]];
  return { title: name, lines, entry: { type: 'character', name, summary: `A ${race.toLowerCase()} ${job}, ${lines[2][1]}.`, fields: { Race: race, Role: job }, body: `**Quirk:** ${lines[3][1]}\n\n**Wants:** ${lines[4][1]}`, secret: lines[5][1] } };
}

export function tavern() {
  const r = rng(randomSeed());
  const name = `The ${r.pick(L('tavern-first'))} ${r.pick(L('tavern-second'))}`;
  const lines = [
    ['Atmosphere', r.pick(L('tavern-atmosphere'))],
    ['Owner', `${r.pick(L('gen-first'))} ${r.pick(L('gen-family'))}, ${r.pick(L('npc-personality'))}`],
    ['Speciality', r.pick(L('tavern-speciality'))],
    ['Rumour', r.pick(L('tavern-rumours'))],
    ['Room', `${r.int(2, 9)} sp a night — ${r.pick(L('tavern-rooms'))}`],
  ];
  return { title: name, lines, entry: { type: 'location', name, summary: `A tavern — ${lines[0][1]}.`, fields: { Kind: 'Tavern' }, body: lines.map(([k, v]) => `**${k}:** ${v}`).join('\n\n') } };
}

export function loot() {
  const r = rng(randomSeed());
  const coins = `${r.int(2, 60)} gp, ${r.int(5, 90)} sp`;
  const items = r.shuffle(L('loot-items').slice()).slice(0, r.int(1, 3));
  return { title: 'Treasure', lines: [['Coins', coins], ['Items', items.join('; ')]] };
}

export function weather() {
  const r = rng(randomSeed());
  return { title: 'Today’s weather', lines: [
    ['Sky', r.pick(L('weather-sky'))],
    ['Temperature', r.pick(L('weather-temperature'))],
    ['Wind', r.pick(L('weather-wind'))],
    ['Effect', r.pick(L('weather-effect'))],
  ] };
}

export function hook() {
  const r = rng(randomSeed());
  const who = r.pick(L('hook-who'));
  const what = r.pick(L('hook-what'));
  const obj = r.pick(L('hook-object'));
  const twist = r.pick(L('hook-twist'));
  return { title: 'Plot hook', lines: [['Hook', `${who} ${what} ${obj}…`], ['Twist', twist]] };
}

export function names() {
  const r = rng(randomSeed());
  return { title: 'Names', lines: [
    ['People', Array.from({ length: 5 }, () => `${r.pick(L('gen-first'))} ${r.pick(L('gen-family'))}`).join(', ')],
    ['Places', Array.from({ length: 5 }, () => placeName(r)).join(', ')],
    ['Taverns', Array.from({ length: 3 }, () => `The ${r.pick(L('tavern-first'))} ${r.pick(L('tavern-second'))}`).join(', ')],
  ] };
}

// a single suggested name for a new entry of the given type
export function suggestName(type) {
  const r = rng(randomSeed());
  switch (type) {
    case 'character': return `${r.pick(L('gen-first'))} ${r.pick(L('gen-family'))}`;
    case 'location': return r.chance(0.3) ? `The ${r.pick(L('tavern-first'))} ${r.pick(L('tavern-second'))}` : placeName(r);
    case 'faction': return r.pick(['The ', '']) + r.pick(['Order of the', 'Brotherhood of the', 'Circle of the', 'House', 'Guild of the', 'Children of the']) + ' ' + r.pick(['Ashen Rose', 'Silver Hand', 'Drowned Moon', 'Iron Key', 'Black Lantern', 'Seventh Star', 'Thorn', 'Gilded Crow']);
    case 'item': return r.pick(['Blade', 'Crown', 'Amulet', 'Tome', 'Ring', 'Horn', 'Lantern', 'Mask', 'Chalice']) + ' of ' + r.pick(['Whispers', 'the Deep', 'Embers', 'Sorrow', 'the First King', 'Storms', 'Ashes', 'Dawn']);
    case 'creature': return r.pick(['Gloom', 'Thorn', 'Bog', 'Frost', 'Ash', 'Shadow', 'Bone', 'Mire', 'Storm']) + r.pick(['stalker', 'wyrm', 'hound', 'crawler', 'maw', 'wing', 'back', 'fiend']);
    default: return r.pick(['The ', '']) + r.pick(['Prophecy', 'Legend', 'War', 'Fall', 'Song', 'Pact', 'Curse']) + ' of ' + placeName(r);
  }
}

export const GENERATORS = { npc: ['🧙', 'NPC', npc], tavern: ['🍺', 'Tavern', tavern], loot: ['💰', 'Loot', loot], weather: ['🌦️', 'Weather', weather], hook: ['🪝', 'Plot hook', hook], names: ['🏷️', 'Names', names] };
