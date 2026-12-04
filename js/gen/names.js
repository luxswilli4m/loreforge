// Procedural names for places on generated maps.
// A map can name its places in a style from the name engine (its options' nameStyle); with none ('any') the classic
// lists below are used, so maps made before name styles keep exactly the same names.
import { placeNameIn } from '../names/engine.js';
let STYLE = null;
// run fn with every placeName/realmBase inside it using a style (deterministic: no weighting against the world)
export function withNameStyle(style, fn) { const prev = STYLE; STYLE = style && style.kind && style.kind !== 'any' ? style : null; try { return fn(); } finally { STYLE = prev; } }
const PRE = ['Ash', 'Bram', 'Cold', 'Dun', 'Elder', 'Fair', 'Gold', 'Grey', 'High', 'Iron', 'Kings', 'Mill', 'North', 'Oak', 'Raven', 'Red', 'Salt', 'Silver',
  'Stone', 'Thorn', 'West', 'Wolf', 'Wyn', 'Black', 'Brook', 'Frost', 'Har', 'Mor', 'Ell', 'Lyn', 'Sun', 'Glen', 'Hollow', 'Crow', 'Amber', 'Briar', 'Cinder',
  'Dawn', 'Ember', 'Fen', 'Gull', 'Hart', 'Ivy', 'Lark', 'Mire', 'Pike', 'Rook', 'Swan', 'Tarn', 'Wren'];
const SUF = ['ford', 'haven', 'wick', 'mere', 'stead', 'bury', 'hold', 'gate', 'fall', 'moor', 'reach', 'vale', 'watch', 'cross', 'well', 'port', 'dale', 'ton',
  'by', 'helm', 'brook', 'field', 'hurst', 'ley', 'mouth', 'wall', 'barrow', 'combe', 'den', 'shaw'];
const SYL1 = ['Ar', 'Val', 'Mor', 'Ith', 'Eld', 'Kar', 'Ser', 'Thal', 'Ys', 'Dor', 'Bel', 'Cal', 'Ny', 'Ost', 'Rha', 'Aes', 'Vey', 'Lor', 'Quel', 'Zan', 'Cor', 'Hal', 'Myr', 'Tor', 'Ul'];
const SYL2 = ['an', 'ar', 'el', 'en', 'is', 'or', 'ur', 'ae', 'ith', 'on', 'ev', 'ad', 'om', 'yr'];
const SYL3 = ['ia', 'or', 'eth', 'ara', 'ion', 'und', 'ane', 'is', 'os', 'ea', 'heim', 'mar', 'dell', 'wyn', 'ros', 'dor'];

export function placeName(r) {
  if (STYLE) return placeNameIn(STYLE, r, { noWorld: true });
  let n = r.pick(PRE) + r.pick(SUF);
  n = n.replace(/(.)\1\1/, '$1$1');
  return n;
}
export function realmBase(r) {
  if (STYLE) return placeNameIn(STYLE, r, { noWorld: true });
  for (let i = 0; i < 20; i++) {
    const n = r.pick(SYL1) + (r.chance(0.45) ? r.pick(SYL2) : '') + r.pick(SYL3);
    if (!/(..).*\1/i.test(n) && !/(.)\1\1/.test(n)) return n;
  }
  return r.pick(SYL1) + r.pick(SYL3);
}
export function realmName(r, base) {
  const f = r.pick(['Kingdom of {}', '{}', 'The {} Reach', 'Duchy of {}', '{} Dominion', 'Free Cities of {}', 'Principality of {}', 'The {} Marches']);
  return f.replace('{}', base);
}
// a continent's name: usually a single grand word, sometimes with a flourish
export function continentName(r) {
  const b = realmBase(r);
  return r.pick(['{}', '{}', '{}', 'Greater {}', 'The {} Expanse', '{} Major', 'The Lands of {}']).replace('{}', b);
}
export function islandName(r) {
  return r.pick(['Isle of {}', 'The {} Isles', '{} Island', 'The Isle of {}']).replace('{}', r.chance(0.5) ? realmBase(r) : r.pick(['Gulls', 'Thorns', 'Mist', 'Salt', 'Bones', 'Lanterns', 'Ash', 'Pearls']));
}
export function seaName(r) {
  return r.pick(['The {} Sea', 'Sea of {}', 'The {} Deep', 'Gulf of {}', 'The {} Expanse']).replace('{}', r.chance(0.5) ? realmBase(r) : r.pick(['Sorrows', 'Storms', 'Glass', 'Whispers', 'Embers', 'Silence', 'Pearls', 'Mists', 'Teeth', 'Dawn']));
}
export function mountainName(r) {
  return r.pick(['The {} Peaks', 'The {} Spine', '{} Mountains', 'The {}crags', 'The {} Teeth', 'The {} Heights']).replace('{}', r.pick(['Grey', 'Iron', 'Frost', 'Dragon', 'Ash', 'Sky', 'Thunder', 'Crown', realmBase(r)]));
}
export function forestName(r) {
  return r.pick(['{} Wood', 'The {}weald', '{} Forest', 'The {} Thicket', '{}wood']).replace('{}', r.pick(['Whisper', 'Elder', 'Briar', 'Shadow', 'Moss', 'Raven', 'Thorn', 'Hollow', 'Wild', realmBase(r)]));
}
export function districtName(r, used) {
  const opts = ['Lantern Row', 'Tanners’ Quarter', 'Old Gate', 'Fishmarket', 'Copperhill', 'The Shambles', 'Weavers’ End', 'Saltyard', 'Bellward', 'Cobblers’ Lane',
    'Smithy Row', 'The Narrows', 'Highside', 'Lowtown', 'Chandlers’ Court', 'Mercers’ Quarter', 'Brewers’ Hill', 'Temple Ward', 'Scholars’ Close', 'Ropewalk',
    'Thieves’ Warren', 'Goldgate', 'Ashfield', 'Millbank', 'Crowsnest', 'Kingsway', 'Potters’ Yard', 'The Rookery', 'Dyers’ Steps', 'Glassblowers’ Row'];
  const avail = opts.filter(o => !used.has(o));
  const n = avail.length ? r.pick(avail) : placeName(r) + ' Ward';
  used.add(n);
  return n;
}
export function templeName(r) {
  return r.pick(['Cathedral of {}', 'Temple of {}', 'Sanctum of {}', 'Shrine of {}']).replace('{}', r.pick(['the Dawn', 'the Tides', 'Saint Arden', 'the Flame', 'the Moon', 'the Seven', 'Mercy', 'the Forge']));
}
