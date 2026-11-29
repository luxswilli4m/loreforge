// Places and the powers that govern them.
// A realm, a duchy or a free city is a place (a Location, with a map and towns inside it). The council, court or crown
// that runs it is a Faction that "rules" it. These helpers keep that split, for new maps and for older worlds.
const uid = () => Math.random().toString(36).slice(2, 9) + Date.now().toString(36).slice(-4);
const kindOf = e => (e.fields || []).find(f => /^kind$/i.test(f.k))?.v || '';
const setField = (e, k, v) => { const f = e.fields.find(x => x.k.toLowerCase() === k.toLowerCase()); if (f) { if (!f.v) f.v = v; } else e.fields.push({ k, v }); };

const PLACE_NAME = /^(the\s+)?(grand\s+)?(kingdom|duchy|principality|free\s+cit(y|ies)|empire|republic|county|barony|march(es)?|realm|dominion|sultanate|khanate|shogunate|emirate|province|territory|lands?|isles?|city[- ]state)\s+of\s+/i;
const PLACE_TAIL = /\s(reach|marches|march|dominion|empire|kingdom|realm|lands|isles|provinces?|territories)$/i;
const ORG_WORDS = /\b(guild|order|brotherhood|sisterhood|circle|church|temple|cult|council|court|crown|throne|company|hand|league|syndicate|cartel|band|clan|house|society|college|academy|army|legion|fleet|navy|wardens?|watch|knights?|children|disciples?)\b/i;
const REALM_KIND = /realm|kingdom|duchy|principality|empire|republic|county|barony|march|dominion|nation|country|city[- ]state|free city/i;

// what the governing body of a place is called
export function governmentName(name) {
  const n = name.trim(); let m;
  if ((m = /^(?:the\s+)?kingdom\s+of\s+(.+)$/i.exec(n))) return `The Crown of ${m[1]}`;
  if ((m = /^(?:the\s+)?(?:grand\s+)?duchy\s+of\s+(.+)$/i.exec(n))) return `The Ducal Court of ${m[1]}`;
  if ((m = /^(?:the\s+)?principality\s+of\s+(.+)$/i.exec(n))) return `The Princely Court of ${m[1]}`;
  if ((m = /^(?:the\s+)?empire\s+of\s+(.+)$/i.exec(n)) || (m = /^(?:the\s+)?(.+)\s+empire$/i.exec(n))) return `The Imperial Throne of ${m[1]}`;
  if ((m = /^(?:the\s+)?(.+)\s+dominion$/i.exec(n))) return `The Dominion Throne of ${m[1]}`;
  if ((m = /^(?:the\s+)?(.+)\s+(reach|marches|march)$/i.exec(n))) return `The Wardens of the ${m[1]} ${m[2][0].toUpperCase() + m[2].slice(1)}`;
  if (/free\s+cit|republic|city[- ]state/i.test(n)) return `${n.replace(/^the\s+/i, 'The ')} Council`;
  if ((m = /^(?:the\s+)?(county|barony)\s+of\s+(.+)$/i.exec(n))) return `The ${m[1][0].toUpperCase() + m[1].slice(1).toLowerCase()}'s Hall of ${m[2]}`;
  return `The Council of ${n.replace(/^the\s+/i, '')}`;
}
// what kind of place the name describes
function placeKind(name) {
  const m = /(kingdom|duchy|principality|free cit(?:y|ies)|empire|republic|county|barony|marches|march|reach|dominion|city[- ]state)/i.exec(name);
  if (!m) return 'Realm';
  const k = m[1].toLowerCase();
  return { 'free city': 'Free city', 'free cities': 'Free cities', 'city-state': 'City-state', 'city state': 'City-state' }[k] || (k[0].toUpperCase() + k.slice(1));
}

// does this faction entry actually describe a place?
export function looksLikePlace(w, e) {
  if (e.type !== 'faction') return false;
  if (PLACE_NAME.test(e.name) || PLACE_TAIL.test(e.name)) return !ORG_WORDS.test(e.name.replace(PLACE_NAME, ''));
  if (ORG_WORDS.test(e.name)) return false;
  if (REALM_KIND.test(kindOf(e)) || /^A realm of /.test(e.summary || '')) return true;
  if (e.mapId || w.maps.some(m => m.placeId === e.id)) return true;
  if (w.entries.some(x => x.type === 'location' && x.parentId === e.id)) return true;
  if (w.relations.some(r => r.from === e.id && /^rules from$/i.test(r.label || ''))) return true;
  return false;
}

// make sure a place has a faction that rules it; returns that faction
export function ensureGovernment(w, place, now = Date.now()) {
  const ruled = w.relations.find(r => r.to === place.id && /^(rules|governs)$/i.test(r.label || '') && w.entries.find(x => x.id === r.from)?.type === 'faction');
  if (ruled) return w.entries.find(x => x.id === ruled.from);
  const name = governmentName(place.name);
  let f = w.entries.find(x => x.type === 'faction' && x.name.toLowerCase() === name.toLowerCase());
  if (!f) {
    f = { id: uid(), type: 'faction', name, summary: `The ruling power of @[${place.name}](${place.id}).`, body: '', secret: '', tags: (place.tags || []).includes('generated') ? ['generated'] : [], image: '',
      fields: [{ k: 'Leader', v: '' }, { k: 'Headquarters', v: '' }, { k: 'Goals', v: '' }, { k: 'Size', v: '' }], created: now, updated: now };
    w.entries.push(f);
  }
  w.relations.push({ id: uid(), from: f.id, to: place.id, label: 'rules' });
  return f;
}

// relationships that belong to the people in charge rather than to the land itself
const POLITICAL = /member|serve|leads?|leader|led by|founded|ally|allied|alliance|enemy|enemies|war|rival|betray|trade|treaty|vassal|sworn|owes|employ|spy|hunts|controls|funds|opposes|supports/i;

// One-time tidy for older worlds: realms and cities that were filed as factions become places,
// each with a governing faction; places filed under a faction move under the place they sit in.
export function migrateRealms(w) {
  const now = Date.now();
  const byId = id => w.entries.find(e => e.id === id);
  for (const e of [...w.entries]) {
    if (!looksLikePlace(w, e)) continue;
    const old = Object.fromEntries((e.fields || []).map(f => [f.k.toLowerCase(), f.v]));
    e.type = 'location';
    e.fields = [{ k: 'Kind', v: REALM_KIND.test(old.kind || '') ? old.kind : placeKind(e.name) }, { k: 'Population', v: old.population || old.size || '' }, { k: 'Ruler', v: old.ruler || old.leader || '' }, { k: 'Climate', v: old.climate || '' }];
    for (const [k, v] of Object.entries(old)) if (v && !['kind', 'population', 'size', 'ruler', 'leader', 'climate', 'goals', 'headquarters'].includes(k)) e.fields.push({ k: k[0].toUpperCase() + k.slice(1), v });
    const gov = ensureGovernment(w, e, now);
    if (old.leader) setField(gov, 'Leader', old.leader);
    if (old.goals) setField(gov, 'Goals', old.goals);
    if (old.headquarters) setField(gov, 'Headquarters', old.headquarters);
    // a capital it "rules from" becomes the council's seat, and sits inside the realm
    for (const r of w.relations.filter(r => r.from === e.id && /^rules from$/i.test(r.label || ''))) {
      const cap = byId(r.to); if (!cap) continue;
      if (!cap.parentId) cap.parentId = e.id;
      setField(gov, 'Headquarters', `@[${cap.name}](${cap.id})`);
      r.from = gov.id; r.label = 'seated in';
    }
    // people and powers deal with the government, not the land
    for (const r of w.relations) {
      if (r.from === gov.id || r.to === gov.id) continue;
      const otherId = r.from === e.id ? r.to : r.to === e.id ? r.from : null; if (!otherId) continue;
      const o = byId(otherId); if (!o || (o.type !== 'character' && o.type !== 'faction')) continue;
      if (!POLITICAL.test(r.label || '')) continue;
      if (r.from === e.id) r.from = gov.id; else r.to = gov.id;
    }
  }
  // a place should never sit inside an organisation: move it to the place that organisation rules, or to the top
  for (const e of w.entries) {
    if (e.type !== 'location' || !e.parentId) continue;
    const p = byId(e.parentId); if (!p || p.type !== 'faction') continue;
    const ruled = w.relations.find(r => r.from === p.id && /^(rules|governs)$/i.test(r.label || '') && byId(r.to)?.type === 'location');
    e.parentId = ruled ? ruled.to : '';
    if (!w.relations.some(r => (r.from === p.id && r.to === e.id) || (r.from === e.id && r.to === p.id))) w.relations.push({ id: uid(), from: p.id, to: e.id, label: 'controls' });
  }
}
