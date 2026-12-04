// 🎙 Hosted sessions: the GM's Loreforge hosts the table and players join from a link, peer to peer.
// No server of ours: browsers find each other through public Nostr relays (the handshake is encrypted with the
// session's password) and then talk directly over WebRTC (Trystero, js/vendor/trystero.js). The GM is the room's
// verified admin, so only the GM can change the shared scene; players can't forge it.
//
// What's shared:
//   combat   the combat tracker's player view (the same player-safe view as its second window: no hidden HP)
//   battle   the battle map's player view (tokens, grid, map picture)
//   handouts entries and maps the GM shows (never the GM's secret notes)
//   log      dice rolls and chat (players send them to the GM, who adds them)
//   notes    party notes anyone at the table can edit
// Pictures are fetched from the GM's app when a player first needs them and kept on the player's device.
import { assetGet } from './db.js';
import { getRemoteFetch, setRemoteFetch, isAsset } from './assets.js';
import { W, uid, getEntry, getMap, TYPES, save, hooks } from './store.js';
import { ensureSheet, derive, ABIL, speedText } from './views/sheet.js';
import { roll as rollDice } from './tools/dice.js';

const APP_ID = 'loreforge.tables.v1', HOST_KEY = 'lf-host', JOIN_KEY = 'lf-join', LOG_MAX = 60, BYTES = 60000;
let lib = null;
const load = () => lib ||= import('./vendor/trystero.js');
const store = (k, v) => { try { if (v === undefined) return JSON.parse(localStorage.getItem(k) || 'null'); if (v === null) localStorage.removeItem(k); else localStorage.setItem(k, JSON.stringify(v)); } catch { return null; } };
// for testing against a local relay: localStorage lf-relays = ["ws://…"]
const relayUrls = () => store('lf-relays');

export const S = { selfId: '', role: null, room: null, status: 'off', err: '', roomId: '', pass: '', link: '', name: '', st: null, me: null, act: null };
const emit = () => window.dispatchEvent(new Event('lf-host'));
export const hosting = () => S.role === 'gm' && !!S.room;
export const joined = () => S.role === 'player' && !!S.room;
export const savedHost = () => store(HOST_KEY);
export const savedJoin = () => store(JOIN_KEY);

const WORDS = ['amber', 'raven', 'ember', 'harbor', 'thistle', 'lantern', 'copper', 'willow', 'frost', 'meadow', 'cinder', 'falcon', 'quartz', 'hollow', 'saffron', 'marble', 'tundra', 'velvet', 'oaken', 'cobalt'];
const words = n => Array.from({ length: n }, () => WORDS[crypto.getRandomValues(new Uint32Array(1))[0] % WORDS.length]).join('-');
// short codes: AMBER-RAVEN-42 plus the three-word password. The GM also waits in a small “front door” room named by the
// code (encrypted with the same password) and tells anyone who comes in which table room to join, so the invite stays short.
export const makeCode = () => (words(2) + '-' + String(10 + crypto.getRandomValues(new Uint32Array(1))[0] % 90)).toUpperCase();
export const cleanCode = c => String(c || '').trim().toUpperCase().replace(/[^A-Z0-9]+/g, '-').replace(/^-|-$/g, '');
export const cleanPass = p => String(p || '').trim().toLowerCase().replace(/[^a-z]+/g, '-').replace(/^-|-$/g, '');
export const joinLink = (code, pass) => `${location.origin}${location.pathname}#/join/${encodeURIComponent(code)}/${encodeURIComponent(pass)}`;
let door = null;
async function openDoor(code, pass, roomId) {
  closeDoor();
  const { joinRoom } = await load(), urls = relayUrls();
  const room = joinRoom({ appId: APP_ID, password: pass, ...(urls ? { relayConfig: { urls } } : {}) }, 'lfdoor-' + code.toLowerCase());
  const where = room.makeAction('where');
  where.onMessage((d, { peerId }) => { if (d === 'where?') where.send({ roomId }, { target: peerId }).catch(() => {}); });
  room.onPeerJoin?.(pj => where.send({ roomId }, { target: pj?.peerId || pj }).catch(() => {}));
  door = room;
}
function closeDoor() { if (door) { door.leave().catch(() => {}); door = null; } }
// a player with a code: knock on the front door and get the table's room (and its GM's key) back
export async function findTable(code, pass, timeoutMs = 25000) {
  code = cleanCode(code); pass = cleanPass(pass);
  if (!code || !pass) throw new Error('Type the table code and its password');
  const { joinRoom } = await load(), urls = relayUrls();
  const room = joinRoom({ appId: APP_ID, password: pass, ...(urls ? { relayConfig: { urls } } : {}) }, 'lfdoor-' + code.toLowerCase());
  const where = room.makeAction('where');
  try {
    return await new Promise((ok, no) => {
      const t = setTimeout(() => no(new Error('No table answered. Check the code and password, and that your GM is hosting right now.')), timeoutMs);
      where.onMessage(d => { if (d && typeof d.roomId === 'string' && d.roomId.startsWith('lf-')) { clearTimeout(t); ok(d.roomId); } });
      room.onPeerJoin?.(pj => where.send('where?', { target: pj?.peerId || pj }).catch(() => {}));
    });
  } finally { room.leave().catch(() => {}); }
}
export const tableLink = (roomId, pass) => `${location.origin}${location.pathname}#/table/${encodeURIComponent(roomId)}/${encodeURIComponent(pass)}`;
const size = v => new Blob([JSON.stringify(v)]).size;
const trimTo = (list, max = BYTES) => { const out = [...list]; while (out.length > 1 && size(out) > max) out.pop(); return out; };

// ---------- joining a room (both sides make the same shared pieces) ----------
async function open(role, roomId, pass) {
  const { joinRoom, roles } = await load();
  const urls = relayUrls();
  const room = joinRoom({ appId: APP_ID, password: pass, use: [role === 'gm' ? roles({ selfAsAdmin: true }) : roles()], ...(urls ? { relayConfig: { urls } } : {}) }, roomId);
  const big = { maxBytes: 65536 };
  const st = {
    info: room.makeState('info', null),
    combat: room.makeState('combat', null, big),
    battle: room.makeState('battle', null, big),
    handouts: room.makeState('handouts', [], big),
    log: room.makeState('log', [], big),
    notes: room.makeState('notes', { text: '' }, { roles: '*', maxBytes: 65536 }),
    pcs: room.makeState('pcs', {}, big),
    ask: room.makeState('ask', null, { maxBytes: 8192 }),
  };
  const me = room.makeUserState('me', null, { maxBytes: 4096 });
  const act = { say: room.makeAction('say'), asset: room.makeAction('asset', { kind: 'request' }), pc: room.makeAction('pc'), answer: room.makeAction('answer') };
  room.onUserJoin(emit); room.onUserLeave(emit);
  for (const k of Object.keys(st)) st[k].onChange(emit);
  me.onChange(emit);
  room.onError(e => { if (e.code === 'room-full' || e.code === 'identity-failed') { S.err = e.message || e.code; emit(); } });
  return { room, st, me, act };
}
// everyone at the table, with their names (the GM first)
export function people() {
  if (!S.room) return [];
  const users = S.room.getUsers(), names = S.me.getAll();
  const list = Object.entries(users).filter(([id]) => id !== S.selfId).map(([id, u]) => ({ id, name: names[id]?.name || 'Someone joining…', gm: u.roles.includes('admin'), self: false }));
  if (S.selfId) list.push({ id: S.selfId, name: S.name, gm: S.role === 'gm', self: true });
  return list.sort((a, b) => b.gm - a.gm || a.name.localeCompare(b.name));
}
const nameOf = userId => S.me?.getAll()?.[userId]?.name || 'A player';
const gmPeer = () => { const u = Object.values(S.room?.getUsers() || {}).find(x => x.roles.includes('admin')); return u?.peerIds?.[0] || null; };

// ---------- the GM ----------
let bridge = null;
export async function startHosting({ name, resume = false } = {}) {
  if (S.room) return;
  const w = W(); if (!w) throw new Error('Open a world first');
  const prev = savedHost(), keep = resume && prev?.worldId === w.id;
  const base = keep ? prev.base : 'lf-' + words(2) + '-' + Math.random().toString(36).slice(2, 8), pass = keep ? prev.pass : words(3), code = (keep && prev.code) || makeCode();
  S.status = 'starting'; S.err = ''; emit();
  const r = await open('gm', base, pass);
  Object.assign(S, { role: 'gm', ...r, pass, name: name || prev?.name || 'GM' });
  const self = await r.room.getSelf();
  S.selfId = self.userId; S.roomId = self.roomId; S.link = tableLink(self.roomId, pass); S.code = code; S.short = joinLink(code, pass); S.status = 'on';
  openDoor(code, pass, self.roomId).catch(() => {});
  store(HOST_KEY, { ...(keep ? prev : {}), worldId: w.id, base, pass, code, name: S.name, active: true });
  await r.me.set({ name: S.name, gm: true });
  await r.st.info.set({ world: w.name, gm: S.name, since: Date.now() });
  // players' rolls and chat come to the GM, who adds them to the shared log
  r.act.say.onMessage((d, { userId }) => {
    if (!d || typeof d !== 'object') return;
    const text = String(d.text || '').slice(0, 500); if (!text) return;
    addLog({ kind: d.kind === 'roll' ? 'roll' : 'chat', who: nameOf(userId), text, total: d.kind === 'roll' ? +d.total : undefined, crit: !!d.crit, fumble: !!d.fumble });
  });
  // pictures for players: asset ids only, straight from this app's picture store
  r.act.asset.onRequest(async d => { const b = d?.id && await assetGet('img:' + String(d.id)); return b ? new Uint8Array(await b.arrayBuffer()) : new Uint8Array(0); });
  // a player changing their own character (HP, slots, conditions…), and answers to rolls the GM asked for
  r.act.pc.onMessage((d, { userId }) => applyPC(userId, d));
  r.act.answer.onMessage((d, { userId }) => takeAnswer(userId, d));
  startBridge(); await pushPCs(); emit();
}
export function stopHosting() {
  stopBridge(); closeDoor();
  if (S.room) S.room.leave().catch(() => {});
  const h = savedHost(); if (h) store(HOST_KEY, { ...h, active: false });
  Object.assign(S, { role: null, room: null, st: null, me: null, act: null, status: 'off', link: '', roomId: '' }); emit();
}
// a fresh link (and password) for the next session
export function forgetSession() { if (!S.room) store(HOST_KEY, null); }

// the combat tracker and battle map already post a player-safe view for their second window; relay it
const slim = v => { if (typeof v === 'string' && v.startsWith('data:') && v.length > 20000) return ''; return v; };
function startBridge() {
  if (typeof BroadcastChannel === 'undefined') return;
  const cb = new BroadcastChannel('loreforge-combat'), bb = new BroadcastChannel('loreforge-battle');
  let lastB = 0, pendB = null;
  cb.onmessage = ev => { if (ev.data?.type !== 'state' || !S.st) return; const m = { ...ev.data, list: (ev.data.list || []).map(x => ({ ...x, img: slim(x.img) })) }; S.st.combat.set(m).catch(console.warn); };
  bb.onmessage = ev => {
    if (ev.data?.type !== 'battle' || !S.st) return;
    pendB = { ...ev.data, mapRef: slim(ev.data.mapRef), tokens: (ev.data.tokens || []).map(t => ({ ...t, pic: slim(t.pic) })) };
    const go = () => { if (pendB) { S.st?.battle.set(pendB).catch(console.warn); pendB = null; lastB = Date.now(); } };
    if (Date.now() - lastB > 150) go(); else setTimeout(go, 160);
  };
  cb.postMessage({ type: 'hello' }); bb.postMessage({ type: 'hello-battle' });
  bridge = { cb, bb };
}
function stopBridge() { if (bridge) { bridge.cb.close(); bridge.bb.close(); bridge = null; } }

// ---------- handouts ----------
const plain = s => String(s || '').replace(/@\[([^\]]+)\]\([a-z0-9]+\)/g, '**$1**');
export async function shareEntry(id) {
  const e = getEntry(id); if (!e || !S.st) return;
  const fields = (e.fields || []).filter(f => f.v && String(f.v).trim()).map(f => `**${f.k}:** ${plain(f.v)}`).join('  \n');
  const text = [e.summary && `*${plain(e.summary)}*`, fields, plain(e.body)].filter(Boolean).join('\n\n').slice(0, 9000); // never e.secret
  return addHandout({ title: e.name, kind: TYPES[e.type]?.label || 'Entry', img: slim(e.image || ''), text });
}
export async function shareMap(id) {
  const m = getMap(id); if (!m || !S.st) return;
  if (!m.image) throw new Error('This map has no picture to share yet');
  return addHandout({ title: m.name, kind: 'Map', img: slim(m.image), text: plain(m.description || '').slice(0, 3000) });
}
export async function shareNote(title, text, img = '') { return addHandout({ title: title || 'Note', kind: 'Note', img, text: String(text || '').slice(0, 9000) }); }
async function addHandout(h) {
  const list = trimTo([{ id: uid(), at: Date.now(), ...h }, ...S.st.handouts.get().filter(x => x.title !== h.title || x.kind !== h.kind)]);
  await S.st.handouts.set(list); emit(); return list[0];
}
export async function removeHandout(hid) { if (S.st) await S.st.handouts.set(S.st.handouts.get().filter(x => x.id !== hid)); emit(); }

// ---------- the table log: rolls and chat ----------
async function addLog(item) {
  if (!S.st) return;
  const list = trimTo([{ id: uid(), at: Date.now(), ...item }, ...S.st.log.get()].slice(0, LOG_MAX));
  await S.st.log.set(list);
}
export async function clearLog() { if (S.st) await S.st.log.set([]); }
// roll for everyone to see (players send it to the GM; the GM adds it straight away)
export async function rollAtTable(expr, label = '') {
  const r = rollDice(expr), text = (label ? label + ': ' : '') + r.input + ' → ' + r.parts.map(p => p.rolls ? `[${p.rolls.filter(x => x.kept).map(x => x.v).join(', ')}]` : p.text).join(' ');
  const msg = { kind: 'roll', text, total: r.total, crit: r.crit, fumble: r.fumble };
  if (S.role === 'gm') await addLog({ ...msg, who: S.name + ' (GM)' }); else await S.act?.say.send(msg);
  return r;
}
export async function chat(text) {
  text = String(text || '').trim().slice(0, 500); if (!text || !S.room) return;
  if (S.role === 'gm') await addLog({ kind: 'chat', who: S.name + ' (GM)', text }); else await S.act.say.send({ kind: 'chat', text });
}
export async function setNotes(text) { if (S.st) await S.st.notes.set({ text: String(text).slice(0, 60000), at: Date.now() }); }
export async function kick(userId) { if (S.role === 'gm' && S.room?.ban) await S.room.ban(userId, { reason: 'Removed by the GM' }); emit(); }

// ---------- a player ----------
let prevFetch = null, chans = null;
export async function joinTable(roomId, pass, name) {
  if (S.room) await leaveTable();
  S.status = 'joining'; S.err = ''; emit();
  const r = await open('player', roomId, pass);
  Object.assign(S, { role: 'player', ...r, roomId, pass, name, link: tableLink(roomId, pass), status: 'on' });
  store(JOIN_KEY, { roomId, pass, name });
  S.selfId = (await r.room.getSelf()).userId;
  await r.me.set({ name });
  // pictures the GM's views refer to come from the GM's app, then stay on this device
  prevFetch = getRemoteFetch();
  setRemoteFetch(async id => {
    const gm = gmPeer();
    if (gm) { try { const bytes = await r.act.asset.request({ id }, { target: gm, timeoutMs: 45000 }); if (bytes?.byteLength) return new Blob([bytes]); } catch { /* the GM may have left */ } }
    return prevFetch ? prevFetch(id) : null;
  });
  // hand the GM's combat and battle views to this device's player views (the same screens as the GM's second window)
  if (typeof BroadcastChannel !== 'undefined') {
    const cb = new BroadcastChannel('loreforge-combat'), bb = new BroadcastChannel('loreforge-battle');
    const postC = () => { const v = r.st.combat.get(); if (v) cb.postMessage({ ...v, type: 'state' }); };
    const postB = () => { const v = r.st.battle.get(); if (v) bb.postMessage({ ...v, type: 'battle' }); };
    r.st.combat.onChange(postC); r.st.battle.onChange(postB);
    cb.onmessage = ev => { if (ev.data?.type === 'hello') postC(); };
    bb.onmessage = ev => { if (ev.data?.type === 'hello-battle') postB(); };
    chans = { cb, bb };
  }
  emit();
}
export async function leaveTable({ forget = false } = {}) {
  if (chans) { chans.cb.close(); chans.bb.close(); chans = null; }
  if (S.role === 'player') setRemoteFetch(prevFetch);
  if (S.room) await S.room.leave().catch(() => {});
  if (forget) store(JOIN_KEY, null);
  Object.assign(S, { role: null, room: null, st: null, me: null, act: null, status: 'off' }); emit();
}
export async function rename(name) { S.name = name; if (S.me) await S.me.set({ ...(S.me.get() || {}), name }); if (S.role === 'player') store(JOIN_KEY, { ...savedJoin(), name }); else { const h = savedHost(); if (h) store(HOST_KEY, { ...h, name }); } }
export { isAsset };

// ---------- characters: the GM links a player to a character; the player sees and keeps their sheet ----------
let lastPC = '', pcT = 0;
export const links = () => savedHost()?.links || {};
export const linkOf = userId => links()[userId] || '';
export async function linkCharacter(userId, entryId) {
  const h = savedHost(); const l = { ...(h?.links || {}) }; if (entryId) l[userId] = entryId; else delete l[userId];
  store(HOST_KEY, { ...h, links: l }); await pushPCs(); emit();
}
// what a player sees of their character: the sheet's numbers, worked out on the GM's side (never the GM's secret)
export function pcView(e) {
  const sh = ensureSheet(e), d = derive(sh);
  return { eid: e.id, name: e.name, img: slim(sh.portrait?.img || e.image || ''), cls: sh.cls || '', level: sh.level || '', ac: d.ac, speed: speedText(sh.speedFt),
    hp: sh.hp === '' || sh.hp == null ? +sh.hpMax || 0 : +sh.hp, hpMax: +sh.hpMax || 0, temp: +sh.temp || 0, init: d.init, prof: d.prof, pp: d.passive,
    abil: Object.fromEntries(ABIL.map(([k]) => [k, [+sh.abil[k] || 10, d.m[k]]])), saves: d.saves, saveProf: sh.saves || {}, skills: d.skills, skillProf: sh.skills || {},
    attacks: (d.attacks || []).slice(0, 12).map(a => ({ name: a.name, hit: a.hit, dmg: a.dmg, type: a.type })),
    spell: sh.spell?.ability || sh.spell?.list?.length ? { ab: sh.spell.ability, dc: d.dc, atk: d.satk, slots: sh.spell.slots || {}, list: (sh.spell.list || []).filter(x => x.name).slice(0, 60).map(x => ({ n: x.name, l: +x.lvl || 0, p: !!x.prep })) } : null,
    conds: (sh.conds || []).map(c => typeof c === 'string' ? c : c.k), death: sh.death || { s: 0, f: 0 }, insp: !!sh.inspiration, exh: +sh.exhaustion || 0,
    features: String(sh.features || '').slice(0, 2500), items: (sh.items || []).map(i => i.name).filter(Boolean).slice(0, 40) };
}
export async function pushPCs() {
  if (S.role !== 'gm' || !S.st) return;
  const out = {}; for (const [userId, eid] of Object.entries(links())) { const e = getEntry(eid); if (e) out[userId] = pcView(e); }
  const j = JSON.stringify(out); if (j === lastPC) return; lastPC = j;
  if (j.length > BYTES) for (const v of Object.values(out)) { v.features = v.features.slice(0, 400); v.items = []; if (v.spell) v.spell.list = v.spell.list.slice(0, 20); }
  await S.st.pcs.set(out).catch(console.warn);
}
// keep players' sheets in step as the GM changes them
hooks.afterSave.push(() => { if (S.role === 'gm' && S.st) { clearTimeout(pcT); pcT = setTimeout(pushPCs, 600); } });
const reshow = eid => { const h = location.hash; if (h.startsWith('#/combat') || h.startsWith('#/battle') || h === '#/entry/' + eid) window.dispatchEvent(new HashChangeEvent('hashchange')); };
function applyPC(userId, d) {
  const eid = linkOf(userId), e = eid && getEntry(eid); if (!e || !d || typeof d !== 'object') return; // only their own character
  const sh = ensureSheet(e), c = W().combat, inFight = (c?.list || []).filter(x => x.entryId === eid), num = v => Math.max(0, Math.round(+v || 0));
  if (d.op === 'hp') { sh.hp = Math.min(num(d.hp), +sh.hpMax || num(d.hp)); sh.temp = num(d.temp); for (const x of inFight) { x.hp = sh.hp; x.temp = sh.temp; } }
  if (d.op === 'slot') { const l = String(d.lvl); if (sh.spell?.slots?.[l]) sh.spell.slots[l].used = Math.min(num(d.used), +sh.spell.slots[l].max || 0); }
  if (d.op === 'cond' && typeof d.k === 'string' && d.k.length < 40) { const has = (sh.conds || []).some(c2 => (c2.k || c2) === d.k); if (d.on && !has) sh.conds = [...(sh.conds || []), { k: d.k }]; if (!d.on) sh.conds = (sh.conds || []).filter(c2 => (c2.k || c2) !== d.k); for (const x of inFight) { const xh = x.conds.some(c2 => c2.k === d.k); if (d.on && !xh) x.conds.push({ k: d.k }); if (!d.on) x.conds = x.conds.filter(c2 => c2.k !== d.k); } }
  if (d.op === 'insp') sh.inspiration = !!d.on;
  if (d.op === 'death') sh.death = { s: Math.min(3, num(d.s)), f: Math.min(3, num(d.f)) };
  save(); pushPCs(); reshow(eid);
}
export async function sendPC(op) { if (S.role === 'player' && S.act) { const gm = gmPeer(); await S.act.pc.send(op, gm ? { target: gm } : undefined); } }

// ---------- asking for rolls ----------
export const answers = {}; // askId -> { userId: { name, total, text, at } }
export async function askRoll({ label, kind, key, expr, to = 'all', secret = false }) {
  if (S.role !== 'gm' || !S.st) return;
  const a = { id: uid(), label, kind, key: key || '', expr: expr || '', to, secret: !!secret, at: Date.now(), gm: S.name };
  answers[a.id] = {}; await S.st.ask.set(a); emit(); return a;
}
export async function endAsk() { if (S.st) await S.st.ask.set(null); emit(); }
function takeAnswer(userId, d) {
  const a = S.st?.ask.get(); if (!a || !d || d.askId !== a.id) return;
  if (a.to !== 'all' && !a.to.includes(userId)) return;
  const total = Math.round(+d.total) || 0, text = String(d.text || '').slice(0, 200);
  (answers[a.id] ||= {})[userId] = { name: nameOf(userId), total, text, at: Date.now() };
  if (!a.secret) addLog({ kind: 'roll', who: nameOf(userId), text: `${a.label}: ${text}`, total, crit: !!d.crit, fumble: !!d.fumble });
  if (a.kind === 'init') applyInit(userId, total);
  emit();
}
// initiative goes straight into the combat tracker, for the character the player plays (or one with their name)
function applyInit(userId, total) {
  const c = W()?.combat; if (!c?.list) return;
  const eid = linkOf(userId), nm = nameOf(userId).toLowerCase();
  const hits = c.list.filter(x => (eid && x.entryId === eid) || (!eid && x.side === 'ally' && x.name.toLowerCase() === nm));
  if (!hits.length) return;
  for (const x of hits) x.init = total;
  import('./views/combat.js').then(C => { if (C.getPrefs().autoSort !== false) C.sortCombat(c); save(); reshow(eid); });
}
// a player answering: d20 plus the right bonus from their sheet (or what they type)
export async function answerAsk(a, { total, text, crit, fumble }) {
  if (S.role !== 'player' || !S.act) return;
  const gm = gmPeer(); await S.act.answer.send({ askId: a.id, total, text, crit, fumble }, gm ? { target: gm } : undefined);
  store('lf-answered', a.id);
}
export const answered = a => !!a && store('lf-answered') === a.id;
export const myPC = () => S.st?.pcs.get()?.[S.selfId] || null;
