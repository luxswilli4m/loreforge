// 🏷 The name engine: the one place every name in Loreforge comes from — people, families, places, realms.
// Styles, from broadest to most specific: any · a name theme · a species · one of your cultures · a realm (the cultures
// living in a place or faction, by share). Themes come from name packs (core.js, plus any expansion packs you add).
// In the background every candidate is weighed against the names already in the world, so repeats and look-alikes
// are unlikely; "prefer rarer names" leans further toward sounds the world hasn't used yet.
import { W, getEntry } from '../store.js';
import { CORE_PACK } from './core.js';
import { officialPacks } from '../packs.js';
import { namingOf, culturesOfPlace, cultureList } from '../views/cultures.js';

const BUILT_IN = [CORE_PACK];
const GEN = { m: 0, f: 1, n: 2 }; // titles are written [masculine, feminine, neutral]
const cap = s => s ? s.charAt(0).toUpperCase() + s.slice(1) : s;
const rnd = r => (typeof r === 'function' ? r : Math.random);
const pick = (r, a) => a[Math.floor(rnd(r)() * a.length)];

// ---------- packs ----------
export const builtInPacks = () => BUILT_IN;
// core, then official packs published from Studio, then packs imported into this world (a world's own copy wins)
export function allPacks() { const mine = W()?.namePacks || [], ids = new Set(mine.map(p => p.id)); return [...BUILT_IN, ...officialPacks().filter(p => !ids.has(p.id)), ...mine]; }
export function activePacks() {
  const off = new Set(W()?.settings?.packsOff || []);
  return allPacks().filter(p => !off.has(p.id));
}
export function setPackOn(id, on) {
  const s = W().settings; const off = new Set(s.packsOff || []);
  if (on) off.delete(id); else off.add(id); s.packsOff = [...off];
}
// import a pack from a JSON file's text; returns the pack or throws with a readable reason
export function importPack(text) {
  let p; try { p = JSON.parse(text); } catch { throw new Error('That file isn’t a name pack (it isn’t valid JSON).'); }
  if (!p || typeof p !== 'object' || !p.id || !p.name) throw new Error('A pack needs an id and a name.');
  p.themes = Array.isArray(p.themes) ? p.themes : []; p.tables = Array.isArray(p.tables) ? p.tables : [];
  if (!p.themes.length && !p.tables.length && !p.titles && !p.species && !p.cultures) throw new Error('That pack is empty: no name themes, tables, titles or defaults.');
  if (BUILT_IN.some(b => b.id === p.id)) throw new Error('That pack id belongs to a built-in pack.');
  for (const t of p.themes) if (!t.key || !t.name || !t.given?.start?.length) throw new Error(`The theme “${t.name || t.key || '?'}” is missing its key, name or given-name pieces.`);
  const w = W(); w.namePacks = (w.namePacks || []).filter(x => x.id !== p.id); w.namePacks.push({ ...p, builtIn: false });
  return p;
}
export function exportPack(id) { const p = allPacks().find(x => x.id === id); return p ? JSON.stringify({ ...p, builtIn: undefined }, null, 2) : ''; }

// every theme on offer: active packs first, then themes you made yourself (yours win on a matching key)
export function themes() {
  const out = new Map();
  for (const p of activePacks()) for (const t of p.themes || []) out.set(t.key, { ...t, pack: p.id });
  for (const t of W()?.nameThemes || []) out.set(t.key, { ...t, pack: 'own' });
  return [...out.values()];
}
export const themeByKey = k => themes().find(t => t.key === k) || themes()[0] || CORE_PACK.themes[0];
const packTable = key => { const o = {}; for (const p of activePacks()) Object.assign(o, p[key] || {}); return o; };
export const titleTable = () => packTable('titles');

// ---------- species ----------
const speciesKey = s => String(s || '').toLowerCase().replace(/[^a-z-]/g, '');
export function speciesTheme(species) {
  const k = speciesKey(species); if (!k) return null;
  const own = W()?.settings?.speciesNames?.[k];
  return own || packTable('species')[k] || null;
}

// ---------- cultures: their own naming, with a theme behind it for families, epithets and titles ----------
function cultureNamer(c) {
  const nm = namingOf(c); if (!nm && !c?.culture) return null;
  const baseKey = nm?.theme || c.culture?.naming?.theme || packTable('cultures')[c.culture?.preset] || 'hearthland';
  const base = themeByKey(baseKey);
  if (!nm?.first?.length) return { ...base, name: c.name, cultureId: c.id };
  const ends = nm.end || base.given.m;
  return { ...base, key: `culture:${c.id}`, name: c.name, cultureId: c.id, note: nm.note || base.note,
    given: { start: nm.first, mid: nm.mid || [], f: nm.endF || ends, m: nm.endM || ends, n: nm.endN || ends },
    place: nm.place?.start?.length ? nm.place : base.place };
}

// ---------- styles ----------
// style = { kind: 'any' | 'theme' | 'species' | 'culture' | 'realm', key }
const ANY_BLEND = ['hearthland', 'courtly', 'northern', 'seafarer', 'highland', 'fey', 'sunlands', 'steppe'];
export function resolveStyle(style = { kind: 'any' }) {
  const t = k => themes().find(x => x.key === k);
  if (style.kind === 'theme' && t(style.key)) return [{ w: 1, namer: t(style.key) }];
  if (style.kind === 'species') { const k = speciesTheme(style.key); if (k && t(k)) return [{ w: 1, namer: t(k) }]; }
  if (style.kind === 'culture') { const c = getEntry(style.key); const n = c && cultureNamer(c); if (n) return [{ w: 1, namer: n }]; }
  if (style.kind === 'realm') {
    const e = getEntry(style.key);
    const list = e ? culturesOfPlace(e).list : [];
    const out = list.map(x => { const c = getEntry(x.id); const n = c && cultureNamer(c); return n && { w: Math.max(1, +x.share || 1), namer: n }; }).filter(Boolean);
    if (out.length) return out;
  }
  return ANY_BLEND.map(t).filter(Boolean).map(n => ({ w: 1, namer: n }));
}
function weighted(r, list) { const tot = list.reduce((a, x) => a + x.w, 0); let v = rnd(r)() * tot; for (const x of list) { v -= x.w; if (v <= 0) return x; } return list[list.length - 1]; }
export function styleLabel(style) {
  if (!style || style.kind === 'any') return 'Any';
  if (style.kind === 'theme') return themeByKey(style.key)?.name || style.key;
  if (style.kind === 'species') return `${cap(style.key)} (species)`;
  return getEntry(style.key)?.name || '?';
}
export const styleToValue = s => !s || s.kind === 'any' ? 'any' : `${s.kind}:${s.key}`;
export const valueToStyle = v => { if (!v || v === 'any') return { kind: 'any' }; const i = v.indexOf(':'); return { kind: v.slice(0, i), key: v.slice(i + 1) }; };
// realms: places and factions with cultures of their own
export const realmList = () => (W()?.entries || []).filter(e => ['location', 'faction'].includes(e.type) && (e.cultures || []).length).sort((a, b) => a.name.localeCompare(b.name));
export function styleOptionsHTML(selected = 'any', { species = [] } = {}) {
  const esc = s => String(s).replace(/[&<>"]/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[c]));
  const o = (v, label) => `<option value="${esc(v)}" ${v === selected ? 'selected' : ''}>${esc(label)}</option>`;
  const cults = cultureList(), realms = realmList();
  return o('any', 'Any (a fantasy blend)')
    + `<optgroup label="Name themes">${themes().map(t => o(`theme:${t.key}`, `${t.icon || ''} ${t.name}`)).join('')}</optgroup>`
    + (species.length ? `<optgroup label="Species">${species.map(s => o(`species:${speciesKey(s)}`, s)).join('')}</optgroup>` : '')
    + (cults.length ? `<optgroup label="Your cultures">${cults.map(c => o(`culture:${c.id}`, c.name)).join('')}</optgroup>` : '')
    + (realms.length ? `<optgroup label="Realms, empires & kingdoms">${realms.map(e => o(`realm:${e.id}`, e.name)).join('')}</optgroup>` : '');
}

// ---------- the world's names, for weighting ----------
let idx = null, idxKey = '';
function worldIndex() {
  const ents = W()?.entries || [];
  const key = ents.length + ':' + (W()?.updated || 0);
  if (idx && idxKey === key) return idx;
  const words = new Set(), full = new Set(), starts = new Map(), ends = new Map();
  for (const e of ents) {
    const n = String(e.name || '').trim(); if (!n) continue;
    full.add(n.toLowerCase());
    for (const wd of n.split(/[\s\-’'.,]+/)) {
      const lw = wd.toLowerCase(); if (lw.length < 3) continue;
      words.add(lw);
      starts.set(lw.slice(0, 3), (starts.get(lw.slice(0, 3)) || 0) + 1);
      ends.set(lw.slice(-3), (ends.get(lw.slice(-3)) || 0) + 1);
    }
  }
  idx = { words: [...words], wordSet: words, full, starts, ends }; idxKey = key;
  return idx;
}
function lev(a, b, max) {
  if (Math.abs(a.length - b.length) > max) return max + 1;
  let prev = Array.from({ length: b.length + 1 }, (_, i) => i);
  for (let i = 1; i <= a.length; i++) {
    const cur = [i]; let best = i;
    for (let j = 1; j <= b.length; j++) { cur[j] = Math.min(prev[j] + 1, cur[j - 1] + 1, prev[j - 1] + (a[i - 1] === b[j - 1] ? 0 : 1)); best = Math.min(best, cur[j]); }
    if (best > max) return max + 1; prev = cur;
  }
  return prev[b.length];
}
// how welcome a word is in this world: lower for repeats and look-alikes; "rarity" (0–1) leans toward unused sounds
function wordScore(word, rarity, extraUsed) {
  const ix = worldIndex(), lw = word.toLowerCase();
  if (ix.wordSet.has(lw) || extraUsed?.has(lw)) return -100;
  let s = 0;
  for (const w of ix.words) { if (w.length < 4) continue; const d = lev(lw, w, 2); if (d <= 1) s -= 6; else if (d === 2) s -= 1.5; }
  const st = ix.starts.get(lw.slice(0, 3)) || 0, en = ix.ends.get(lw.slice(-3)) || 0;
  s -= (Math.min(st, 6) * 0.5 + Math.min(en, 6) * 0.25) * (1 + 3 * rarity);
  return s;
}
const BAD = ['fuck', 'shit', 'cunt', 'nigg', 'fag', 'rape', 'slut', 'twat', 'piss', 'cock', 'dick', 'whore', 'wank', 'kike', 'spic'];
const clean = s => !BAD.some(b => s.toLowerCase().includes(b));
const tidy = s => cap(String(s).replace(/(.)\1\1+/g, '$1$1').replace(/([iuy])\1/gi, '$1').replace(/([aeiou])\1(?=[aeiou])/gi, '$1').replace(/^-+|-+$/g, ''));

// ---------- making words ----------
function rawGiven(r, namer, gender, rarity) {
  const g = namer.given, set = gender === 'any' ? pick(r, ['f', 'm', 'n']) : gender;
  const endings = (g[set]?.length ? g[set] : g.n?.length ? g.n : g.m) || [''];
  const midChance = 0.25 + 0.35 * rarity;
  const st = pick(r, g.start), en = pick(r, endings);
  let mid = g.mid?.length && rnd(r)() < midChance ? pick(r, g.mid) : '';
  // no stutters: skip a middle that the ending (or the start) already repeats, as in El-mun-mund
  if (mid && (en.toLowerCase().startsWith(mid.toLowerCase().slice(0, 2)) || st.toLowerCase().endsWith(mid.toLowerCase()))) mid = '';
  return tidy(st + mid + en);
}
function rawFamily(r, namer, gender, rarity) {
  const f = namer.family || { style: 'none' };
  if (f.style === 'none') return '';
  if (f.style === 'patronymic') {
    const parent = rawGiven(r, namer, rnd(r)() < 0.8 ? 'm' : 'f', rarity);
    return parent + (gender === 'f' ? 'sdottir' : gender === 'm' ? 'son' : 'bur');
  }
  if (f.pre?.length && !f.suf?.length) {
    const p = pick(r, f.pre);
    const tail = /-$/.test(p) ? tidy(pick(r, namer.place?.start || g0(namer)) + pick(r, namer.place?.end || [''])) : rawGiven(r, namer, 'm', rarity);
    return /[-’' ]$/.test(p) ? p + tail : p + tail.toLowerCase();
  }
  return tidy(pick(r, f.pre) + pick(r, f.suf || ['']).toLowerCase());
}
const g0 = n => n.given.start;
// the best of several candidates, weighed against the world
function best(r, make, rarity, extraUsed, tries) {
  let top = null, topS = -Infinity;
  for (let i = 0; i < tries; i++) {
    const c = make(); if (!c || !clean(c)) continue;
    const s = wordScore(c, rarity, extraUsed) + rnd(r)() * 2;
    if (s > topS) { top = c; topS = s; }
  }
  return top || make();
}

// ---------- the public parts ----------
// A person's name. opts: { style, gender: 'f'|'m'|'n'|'any', parts: { family, epithet, title, nick }, role, rarity 0–1,
//   keep: { given, family, epithet, title, nick } (locked parts carried over), used: Set of lower-case words to avoid too, r }
export function personName(opts = {}) {
  const r = rnd(opts.r), gender = opts.gender || 'any', rarity = Math.max(0, Math.min(1, +opts.rarity || 0));
  const keep = opts.keep || {}, parts = { family: true, epithet: false, title: false, nick: false, ...(opts.parts || {}) };
  const namer = weighted(r, resolveStyle(opts.style)).namer;
  const g = gender === 'any' ? pick(r, ['f', 'm', 'f', 'm', 'n']) : gender;
  const tries = 8 + Math.round(rarity * 16);
  const given = keep.given ?? best(r, () => rawGiven(r, namer, g, rarity), rarity, opts.used, tries);
  const family = parts.family ? (keep.family ?? best(r, () => rawFamily(r, namer, g, rarity), rarity * 0.5, opts.used, tries)) : '';
  const epithet = parts.epithet ? (keep.epithet ?? pick(r, [...(namer.epithets || []), 'the Elder', 'the Younger', 'the Bold'])) : '';
  const title = parts.title ? (keep.title ?? titleFor(opts.role, g, namer)) : '';
  const nick = parts.nick ? (keep.nick ?? nickOf(given, r)) : '';
  const order = namer.order || 'given-family';
  return { given, family, epithet, title, nick, gender: g, theme: namer.key, order, familyStyle: namer.family?.style || 'none', full: fullName({ given, family, epithet, title, nick, order, familyStyle: namer.family?.style }) };
}
export function fullName({ given = '', family = '', epithet = '', title = '', nick = '', order = 'given-family', familyStyle = '' }) {
  void familyStyle;
  const g = nick ? `${given} “${nick}”` : given;
  const core = order === 'family-given' ? [family, g] : [g, family];
  return [title, ...core, epithet].filter(Boolean).join(' ').trim();
}
function nickOf(given, r) {
  const g = String(given || ''); if (g.length < 4) return '';
  return pick(r, [g.slice(0, 3), g.slice(0, 2) + (g[2] || '') + 'y', g.slice(0, 1) + g.slice(-2), g.slice(0, 4)]).replace(/^./, c => c.toUpperCase());
}
const ROLE_GROUPS = [
  ['royal', /\b(king|queen|monarch|emperor|empress|sovereign|ruler)\b/], ['noble', /\b(noble|lord|lady|duke|duchess|baron|count|heir|courtier)\b/],
  ['knight', /\b(knight|paladin)\b/], ['highclergy', /\b(high priest|bishop|abbot|hierarch)\b/], ['clergy', /\b(priest|acolyte|monk|nun|cleric|friar)\b/],
  ['military', /\b(captain|guard|soldier|sergeant|general|watch|commander|mercenary)\b/], ['scholar', /\b(scholar|wizard|sage|archivist|librarian|alchemist|mage)\b/],
  ['merchant', /\b(merchant|trader|shopkeeper|innkeeper)\b/], ['elder', /\b(elder|chief|shaman)\b/],
];
export function titleFor(role, gender = 'n', namer = null) {
  const grp = (ROLE_GROUPS.find(([, re]) => re.test(String(role || '').toLowerCase())) || [null])[0];
  if (!grp) return '';
  const set = namer?.titles?.[grp] || titleTable()[grp]; if (!set) return '';
  return set[GEN[gender] ?? 2] || set[2] || set[0];
}

// A place name in a style. kind: 'town' (default) | 'realm'. Weighted against the world like person names.
// noWorld: for map generators, which must give the same names from the same seed every time (no weighting).
export function placeNameIn(style, r, { rarity = 0, used = null, noWorld = false } = {}) {
  const namer = weighted(r, resolveStyle(style)).namer, p = namer.place || CORE_PACK.themes[0].place;
  const make = () => tidy(pick(r, p.start) + pick(r, p.end));
  if (noWorld) { for (let i = 0; i < 6; i++) { const c = make(); if (clean(c) && !used?.has(c.toLowerCase())) return c; } return make(); }
  return best(r, make, rarity, used, 6);
}

// the world's own name settings
export function nameSettings() {
  const s = W()?.settings || {};
  return { rarity: s.nameRarity ?? 0.3, preferRare: !!s.preferRare, gender: s.nameGender || 'any' };
}
