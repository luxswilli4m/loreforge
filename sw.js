// Loreforge offline support.
// Online, every file comes fresh from the site (so updates show straight away) and a copy is kept.
// Offline, those copies are used, so the app opens and works with no internet.
// The list below is filled in by tools/build_precache.py so the whole app is saved on the first visit,
// not just the pages you happened to open.
const VERSION = 'lf-864e5304ba'; // PRECACHE-VERSION
const FILES = ["./", "index.html", "manifest.webmanifest", "css/style.css", "css/theme.css", "data/bestiary/dnd5e.json", "data/bestiary/mythos.json", "data/bestiary/pf2e.json", "icons/icon-192.png", "icons/icon-512.png", "js/app.js", "js/assets.js", "js/build.js", "js/changelog.js", "js/cleanup.js", "js/cloud.js", "js/db.js", "js/folder.js", "js/hierarchy.js", "js/host.js", "js/interop.js", "js/licence.js", "js/loose.js", "js/milestones.js", "js/news.js", "js/packs.js", "js/places.js", "js/realms.js", "js/sample.js", "js/shortcuts.js", "js/store.js", "js/theme.js", "js/travel.js", "js/undo.js", "js/util.js", "js/gen/artCards.js", "js/gen/battlemaps.js", "js/gen/bend.js", "js/gen/bmAssets.js", "js/gen/bmPresets.js", "js/gen/city.js", "js/gen/cityPresets.js", "js/gen/classArt.js", "js/gen/classes.js", "js/gen/core.js", "js/gen/icons.js", "js/gen/names.js", "js/gen/scenes.js", "js/gen/shapePresets.js", "js/gen/srdNpcs.js", "js/gen/statblocks.js", "js/gen/world.js", "js/names/core.js", "js/names/coreTables.js", "js/names/engine.js", "js/names/settingsCard.js", "js/names/tables.js", "js/science/calendars.js", "js/science/climate.js", "js/science/climateData.js", "js/science/consequences.js", "js/science/engine.js", "js/science/mapClimate.js", "js/science/panel.js", "js/science/phenomena.js", "js/science/rain.js", "js/science/sky.js", "js/science/space.js", "js/science/terrain.js", "js/science/tides.js", "js/science/versionDialog.js", "js/science/weatherLive.js", "js/tools/dice.js", "js/tools/dice3d.js", "js/tools/diceTable.js", "js/tools/floaters.js", "js/tools/generators.js", "js/tools/recipes.js", "js/tools/storyforge.js", "js/tools/trace.js", "js/tools/tray.js", "js/vendor/fflate.js", "js/vendor/qrcode.js", "js/vendor/trystero.js", "js/views/appearance.js", "js/views/artcards.js", "js/views/assets.js", "js/views/battle.js", "js/views/bestiary.js", "js/views/builder.js", "js/views/campaign.js", "js/views/climate.js", "js/views/cloud.js", "js/views/codex.js", "js/views/combat.js", "js/views/cosmos.js", "js/views/creator.js", "js/views/cultures.js", "js/views/dice.js", "js/views/dimensions.js", "js/views/encounter.js", "js/views/entries.js", "js/views/forge.js", "js/views/gallery.js", "js/views/generator.js", "js/views/globe.js", "js/views/gm.js", "js/views/graph.js", "js/views/guide.js", "js/views/home.js", "js/views/importer.js", "js/views/journals.js", "js/views/library.js", "js/views/mapart.js", "js/views/maps.js", "js/views/orbitView.js", "js/views/phenomena.js", "js/views/placetree.js", "js/views/quests.js", "js/views/settings.js", "js/views/sheet.js", "js/views/shortcuts.js", "js/views/sky.js", "js/views/table.js", "js/views/tides.js", "js/views/timeline.js"]; // PRECACHE-FILES
const APP = 'loreforge-app', FONTS = 'loreforge-fonts';
const FONT_CSS = "https://fonts.googleapis.com/css2?family=Cormorant+Garamond:ital,wght@0,500;0,600;0,700;1,500;1,600&family=Uncial+Antiqua&family=Almendra+SC&family=Inter:wght@400;500;600;700&family=Atkinson+Hyperlegible:wght@400;700&display=swap"; // FONT-CSS

async function saveFonts() {
  try {
    const c = await caches.open(FONTS), r = await fetch(FONT_CSS, { mode: 'cors' }); if (!r.ok) return;
    await c.put(FONT_CSS, r.clone());
    const css = await r.text();
    await Promise.allSettled([...css.matchAll(/url\((https:[^)]+)\)/g)].map(m => c.match(m[1]).then(hit => hit || fetch(m[1], { mode: 'cors' }).then(f => f.ok && c.put(m[1], f)))));
  } catch { /* offline while installing: fonts get saved next time */ }
}

self.addEventListener('install', e => {
  e.waitUntil((async () => {
    const c = await caches.open(APP);
    // one at a time-ish, and a missing file never stops the rest being saved
    await Promise.allSettled(FILES.map(f => fetch(f, { cache: 'no-cache' }).then(r => r.ok && c.put(new URL(f, self.registration.scope).href, r))));
    await saveFonts();
    self.skipWaiting();
  })());
});
self.addEventListener('activate', e => e.waitUntil((async () => {
  for (const k of await caches.keys()) if (![APP, FONTS].includes(k)) await caches.delete(k);
  await self.clients.claim();
})()));

// online: fresh from the network (keeping a copy); slow or offline: the saved copy
async function networkFirst(req, key) {
  const c = await caches.open(APP);
  try {
    const net = fetch(req);
    const r = await Promise.race([net, new Promise((_, no) => setTimeout(() => no(new Error('slow')), 6000))]);
    if (r.ok) c.put(key, r.clone());
    return r;
  } catch {
    const hit = await c.match(key, { ignoreSearch: true });
    if (hit) return hit;
    if (req.mode === 'navigate') { const home = await c.match(new URL('index.html', self.registration.scope).href); if (home) return home; }
    return new Response('Offline, and this file was never saved.', { status: 503, headers: { 'Content-Type': 'text/plain' } });
  }
}
// fonts never change: use the saved copy, fetch and save if it isn't there yet
async function cacheFirst(req) {
  const c = await caches.open(FONTS), hit = await c.match(req.url);
  if (hit) return hit;
  try { const r = await fetch(req); if (r.ok) c.put(req.url, r.clone()); return r; } catch { return new Response('', { status: 503 }); }
}

self.addEventListener('fetch', e => {
  const req = e.request; if (req.method !== 'GET') return;
  const u = new URL(req.url);
  if (u.origin === 'https://fonts.googleapis.com' || u.origin === 'https://fonts.gstatic.com') return e.respondWith(cacheFirst(req));
  if (u.origin !== self.location.origin) return; // AI, cloud sync and other sites go straight through
  const key = req.mode === 'navigate' ? new URL('index.html', self.registration.scope).href : u.origin + u.pathname;
  e.respondWith(networkFirst(req, key));
});
