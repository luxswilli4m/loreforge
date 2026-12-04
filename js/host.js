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
import { W, uid, getEntry, getMap, TYPES } from './store.js';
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
  };
  const me = room.makeUserState('me', null, { maxBytes: 4096 });
  const act = { say: room.makeAction('say'), asset: room.makeAction('asset', { kind: 'request' }) };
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
  const base = keep ? prev.base : 'lf-' + words(2) + '-' + Math.random().toString(36).slice(2, 8), pass = keep ? prev.pass : words(3);
  S.status = 'starting'; S.err = ''; emit();
  const r = await open('gm', base, pass);
  Object.assign(S, { role: 'gm', ...r, pass, name: name || prev?.name || 'GM' });
  const self = await r.room.getSelf();
  S.selfId = self.userId; S.roomId = self.roomId; S.link = tableLink(self.roomId, pass); S.status = 'on';
  store(HOST_KEY, { worldId: w.id, base, pass, name: S.name, active: true });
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
  startBridge(); emit();
}
export function stopHosting() {
  stopBridge();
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
