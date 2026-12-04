// 🧭 First steps: a short guided start for a brand-new world, on its Overview. Each step ticks itself off when
// it's done (counted from when the world was made), and the guide can be hidden any time.
import { W, save, newEntry, realMaps } from '../store.js';
import { esc, go, toast, openModal, closeModal } from '../util.js';

const counts = w => ({ location: w.entries.filter(e => e.type === 'location').length, character: w.entries.filter(e => e.type === 'character').length, maps: realMaps(w).length, sessions: (w.sessions || []).length + (w.quests || []).length });
export function startGuide(w) { w.guide = { on: true, welcomed: false, base: counts(w) }; save(); }
function steps(w) {
  const c = counts(w), b = w.guide.base || {}, places = w.entries.filter(e => e.type === 'location').slice(b.location || 0);
  return [
    ['describe', '✍️', 'Say what your world is', 'A line or two: the feel, the big conflict, what makes it yours. It shows at the top of this page.', !!w.description?.trim(), 'Describe it'],
    ['place', '🏰', 'Make your first place', 'A town, a ruin, a kingdom: wherever the story starts. Places can sit inside places, so start small or start big.', c.location > (b.location || 0), 'Make a place'],
    ['person', '🧙', 'Roll someone who lives there', 'The character builder rolls a whole person who fits the place: name, looks, wants and secrets. Lock what you like and re-roll the rest.', c.character > (b.character || 0), 'Roll someone', places[0]],
    ['map', '🗺️', 'Map it', 'Generate a map from a seed, or upload one you’ve drawn. Pin your places on it.', c.maps > (b.maps || 0), 'Make a map'],
    ['link', '🔗', 'Link two things', 'Type @ in any entry’s text to link another entry. Links build the Web, and every entry lists what links to it.', w.entries.some(e => /@\[[^\]]+\]\(/.test((e.body || '') + (e.summary || ''))), 'Show me'],
    ['play', '🎲', 'Plan your first session', 'Add a session or a quest in Campaign, then run it from the GM Screen, or host it for your players online.', c.sessions > (b.sessions || 0), 'Plan a session'],
  ];
}
export function guideHTML(w) {
  if (!w.guide?.on) return '';
  const s = steps(w), done = s.filter(x => x[4]).length, all = done === s.length, next = s.find(x => !x[4]);
  return `<div class="card guide" id="guide"><div class="guide-head"><h3 style="margin:0">🧭 ${all ? 'Your world is up and running' : 'First steps'}</h3><span class="muted small">${done} of ${s.length}</span><span style="flex:1"></span><button class="small" data-g="hide">${all ? 'Done, hide this' : 'Hide the guide'}</button></div>
    <div class="guide-bar"><i style="width:${done / s.length * 100}%"></i></div>
    ${all ? '<p>🎉 You’ve made a place, a person and a map, linked them and planned a session. Everything else in Loreforge builds on those: the Cosmos and calendars, cultures, Story Forge, the combat tracker and battle map. Explore at your own pace.</p>' : ''}
    <div class="guide-steps">${s.map(([k, ic, t, d, ok, btn]) => `<div class="guide-step ${ok ? 'ok' : ''} ${next?.[0] === k ? 'next' : ''}"><span class="gs-ic">${ok ? '✓' : ic}</span><div><b>${esc(t)}</b>${ok ? '' : `<div class="small muted">${esc(d)}</div>`}</div>${ok ? '' : `<button class="small ${next?.[0] === k ? 'primary' : ''}" data-g="${k}">${esc(btn)}</button>`}</div>`).join('')}</div></div>`;
}
export function bindGuide(main, w) {
  const box = main.querySelector('#guide'); if (!box) return;
  box.addEventListener('click', async e => {
    const k = e.target.closest('[data-g]')?.dataset.g; if (!k) return;
    if (k === 'hide') { w.guide.on = false; save(); box.remove(); toast('Guide hidden. Turn it back on in World settings.'); return; }
    if (k === 'describe') go('#/settings');
    if (k === 'place') { const en = newEntry('location', ''); go(`#/entry/${en.id}/edit`); }
    if (k === 'person') { const home = steps(w)[2][6]; const { openBuilder } = await import('./builder.js'); openBuilder({ depth: 'story', homeId: home?.id, title: home ? `Who lives in ${home.name}?` : 'Roll a character', onDone: en => go(`#/entry/${en.id}`) }); }
    if (k === 'map') go('#/generator');
    if (k === 'link') { const en = [...w.entries].filter(x => x.type === 'character' || x.type === 'location').sort((a, b) => (b.updated || 0) - (a.updated || 0))[0]; toast('In the text, type @ then start typing another entry’s name, and pick it from the list'); go(en ? `#/entry/${en.id}/edit` : '#/entries'); }
    if (k === 'play') go('#/campaign');
  });
  // the first time a new world opens: offer the guide
  if (w.guide.on && !w.guide.welcomed) {
    w.guide.welcomed = true; save();
    openModal(`<h2>🧭 Welcome to ${esc(w.name)}</h2><p>Your world is empty and ready. Want a short guided start? Six steps get you from nothing to a place, a person and a map, linked together and ready to play, in about ten minutes.</p><p class="muted small">You can hide the guide any time and bring it back from World settings.</p>
      <div class="modal-actions"><button data-a="no">I’ll find my own way</button><button class="primary" data-a="yes">Show me how to start</button></div>`, m => {
      m.querySelector('[data-a=yes]').onclick = closeModal;
      m.querySelector('[data-a=no]').onclick = () => { w.guide.on = false; save(); closeModal(); box.remove(); };
    });
  }
}
