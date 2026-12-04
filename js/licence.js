// Unlock keys: extras (cloud sync now; paid expansions later) are switched on by a key, not a server.
// A key is signed with a private key that only the developer holds (in the Studio app) and checked here with
// the matching public key, so a key can't be made up or edited, and checking one needs no internet.
// Key format: LF1.<payload, base64url JSON>.<ECDSA P-256 SHA-256 signature, base64url>
// payload: { id, name, f: ['cloud', …] or ['*'], iat (ms), exp? (ms) }
import { esc, toast, openModal, closeModal } from './util.js';

const PUBLIC_KEY = { kty: 'EC', crv: 'P-256', x: '7a5mLcxVy2--JjVUOEZ8RBhl8sO4BNTFwo7mnm1IDGI', y: 'h_DFQBvm5le0UBOAAOqS_Kk7o0ex1Z_Cp_nfoOlLhu0' };
const STORE = 'lf-key';
// what a key can unlock (names shown to people)
export const FEATURES = { cloud: { icon: '☁️', name: 'Cloud sync', about: 'Sync your worlds between all your devices automatically, phones included.' } };

let current = null; // the checked payload of the stored key, or null
const b64u = s => Uint8Array.from(atob(s.replace(/-/g, '+').replace(/_/g, '/') + '==='.slice((s.length + 3) % 4)), c => c.charCodeAt(0));
async function check(key) {
  const m = /^LF1\.([\w-]+)\.([\w-]+)$/.exec(String(key || '').trim().replace(/\s+/g, ''));
  if (!m) throw new Error('That doesn’t look like a Loreforge key (they start with LF1.)');
  const pub = await crypto.subtle.importKey('jwk', PUBLIC_KEY, { name: 'ECDSA', namedCurve: 'P-256' }, false, ['verify']);
  const ok = await crypto.subtle.verify({ name: 'ECDSA', hash: 'SHA-256' }, pub, b64u(m[2]), new TextEncoder().encode(m[1]));
  if (!ok) throw new Error('That key isn’t genuine, or part of it is missing');
  const p = JSON.parse(new TextDecoder().decode(b64u(m[1])));
  if (p.exp && Date.now() > p.exp) throw new Error(`That key ran out on ${new Date(p.exp).toLocaleDateString()}`);
  return p;
}

// a device already connected to a sync server before keys existed keeps syncing
const legacyCloud = () => { try { const c = JSON.parse(localStorage.getItem('loreforge:cloud') || '{}'); return !!(c.url && c.token); } catch { return false; } };
export const keyInfo = () => current;
export function has(feature) {
  if (current && (current.f?.includes('*') || current.f?.includes(feature))) return true;
  return feature === 'cloud' && legacyCloud();
}
export const isDeveloper = () => !!current?.f?.includes('*');

export async function initLicence() {
  let k = ''; try { k = localStorage.getItem(STORE) || ''; } catch { /* storage unavailable */ }
  if (!k) return;
  try { current = await check(k); } catch (e) { current = null; console.warn('Stored key not accepted:', e.message); }
}
export async function enterKey(key) {
  const p = await check(key);
  current = p; try { localStorage.setItem(STORE, String(key).trim().replace(/\s+/g, '')); } catch { /* storage unavailable */ }
  window.dispatchEvent(new Event('lf-licence'));
  return p;
}
export function removeKey() { current = null; try { localStorage.removeItem(STORE); } catch { /* storage unavailable */ } window.dispatchEvent(new Event('lf-licence')); }

const unlocked = p => p.f?.includes('*') ? 'Everything (developer key)' : p.f.map(f => FEATURES[f] ? `${FEATURES[f].icon} ${FEATURES[f].name}` : f).join(', ');
// the window for entering, checking and removing a key
export function keyDialog() {
  const p = current;
  openModal(`<h2>🔑 Unlock key</h2>
    ${p ? `<div class="key-on"><b>${esc(p.name || 'Your key')}</b><br><span class="small">Unlocks: ${esc(unlocked(p))}${p.exp ? ` · until ${esc(new Date(p.exp).toLocaleDateString())}` : ''}</span></div>`
      : '<p class="muted small" style="margin-top:0">A key switches on extras such as cloud sync. Everything else in Loreforge is free and needs no key.</p>'}
    <label>${p ? 'Replace it with another key' : 'Your key'}</label><textarea id="key-in" rows="3" placeholder="LF1.…" spellcheck="false" style="font-family:monospace;font-size:12px"></textarea>
    <p class="small" id="key-msg" style="min-height:1.2em;margin:4px 0 0"></p>
    <div class="modal-actions">${p ? '<button class="danger" data-a="rm">Remove key</button><span style="flex:1"></span>' : ''}<button data-a="no">Close</button><button class="primary" data-a="ok">Unlock</button></div>`, m => {
    const msg = m.querySelector('#key-msg');
    m.querySelector('[data-a=no]').onclick = closeModal;
    m.querySelector('[data-a=rm]')?.addEventListener('click', () => { removeKey(); closeModal(); toast('Key removed from this device'); });
    m.querySelector('[data-a=ok]').onclick = async () => {
      try { const k = await enterKey(m.querySelector('#key-in').value); closeModal(); toast(`🔑 Unlocked: ${unlocked(k)}`); }
      catch (e) { msg.textContent = '⚠️ ' + e.message; msg.style.color = 'var(--danger)'; }
    };
  });
}
