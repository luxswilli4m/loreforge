// 🌡 Climate, seasons & weather for a planet: a draggable temperature curve, seasons with notes, and a year of weather.
import { W, save, uid, fromDayIndex, dayIndex, daysBeforeYear, monthDays, convertDate } from '../store.js';
import { esc, toast, sliderHTML, bindSlider, tipHTML, bindTips, confirmDialog, contextMenu } from '../util.js';
import * as E from '../science/engine.js';
import * as C from '../science/climate.js';
import { scienceDialog, worldFacts } from '../science/panel.js';
import { fieldOf, weatherAt, eventsAt, consFn } from '../science/weatherLive.js';
import { paint as paintFx } from '../science/consequences.js';
import * as PH from '../science/phenomena.js';
import { eventsCardHTML, bindEventsCard, eventDialog, drawOnGlobe } from './phenomena.js';
import { solveFor, averageOf, paramsFor, seasonShift, climateOf, modeFor, curves, seasonsOf, yearInfo, weatherYear, lockDay, worldsWithClimate, run, SEASON_COLOURS, worldMapOf } from '../science/climateData.js';
import { createGlobe, mapTexture, textureFromCanvas, openMapGlobe, worldTexture } from './globe.js';
import { worldOn, changesOn, shapes as terrainShapes } from '../science/terrain.js';
import { BIOME_LABELS } from '../gen/world.js';
import { drawOrbit } from './orbitView.js';
import { elevations } from '../science/mapClimate.js';
import { orbitParent, orbitChildren, WORLDISH } from '../science/panel.js';
import { openModal, closeModal } from '../util.js';
import { getMap } from '../store.js';
import { rainProfile, rainWords, oddsFor, windAt, mapRain as mapRainOf } from '../science/rain.js';

const MODE_NOTE = {
  science: '🔬 <b>Science mode</b>: the curve follows physics exactly. Switch the planet to Guided in its 🔭 Science panel to drag it.',
  guided: '🧭 <b>Guided</b>: physics draws the curve; drag any point to change it (right-click a handle to remove it).',
  free: '✨ <b>Free</b>: physics is off. Set an average and a swing, then drag the curve into any shape.',
};
const latFmt = v => v === 0 ? 'Equator' : `${Math.abs(v)}° ${v > 0 ? 'N' : 'S'}`;

export function render(main, id) {
  const all = worldsWithClimate();
  if (!all.length) {
    main.innerHTML = `<div class="page-head"><h1>🌡 Climate & weather</h1></div><div class="empty"><div class="big">🌡</div><p>Climate belongs to a planet. Add a world in the <a href="#/cosmos">Cosmos</a> first, then open its 🔭 Science panel.</p></div>`;
    return;
  }
  const b = all.find(x => x.id === id) || all.find(x => x.sci?.climate) || all[0];
  const c = climateOf(b), yi = yearInfo(b), cal = yi.cal;
  const w = W();
  let wxYear = (() => { if (!cal) return 1; const cur = cal.id === 'main' ? w.calendar.current : convertDate(w.calendar.current, 'main', cal); return +cur?.year || 1; })();
  let pickedDay = null, globeMode = 'map', globeDay = null, picked = null, globe = null;
  // playing the temperature globe through the year: days a second
  const GSPD = [[1 / 24, 'an hour a second'], [0.25, '6 hours a second'], [1, '1 day a second'], [3, '3 days a second'], [7, 'a week a second'], [15, '15 days a second'], [30, 'a month a second'], [60, '2 months a second']];
  const gPlay = { on: false, i: 2, t: null };
  let showWind = true;
  const gstate = {};
  // where the planet is in its orbit: today in-world, or northern midsummer if it has no calendar
  let orbitDay = (() => { if (!cal) return c.midsummer ?? 0.47; const cur = cal.id === 'main' ? w.calendar.current : convertDate(w.calendar.current, 'main', cal); try { return Math.max(0, Math.min(0.999, (dayIndex(cur, cal) - daysBeforeYear(cal, +cur.year)) / yi.len(+cur.year))); } catch { return 0.47; } })();

  // ---- date helpers in the planet's own calendar ----
  const N = () => yi.len(wxYear);
  const dateHourOf = t => { const n = t * N(), hpd = +b.sci?.v?.dayHours || 24, h = (n - Math.floor(n)) * hpd; return `${dateOf(t)}, ${Math.floor(h)}:${String(Math.floor((h % 1) * 60)).padStart(2, '0')}`; };
  const dateOf = t => { const n = Math.min(N() - 1, Math.max(0, Math.floor(t * N()))); if (!cal) return `Day ${n + 1}`; const d = fromDayIndex(daysBeforeYear(cal, wxYear) + n, cal); return `${d.day} ${cal.months[d.month]?.name || ''}`; };
  const monthTicks = () => { if (!cal) return []; let acc = 0; const out = []; const len = N(); cal.months.forEach((m, i) => { const n = monthDays(cal, wxYear, i); if (n) out.push({ t: acc / len, name: m.name, inter: m.inter }); acc += n; }); return out; };

  const draw = () => {
    const mode = modeFor(b), locked = b.sci.v.locked, F = worldFacts(b), seasons = seasonsOf(b);
    main.innerHTML = `
      <div class="page-head"><h1>🌡 Climate & weather</h1>
        <select id="cl-world" style="width:auto">${all.map(x => `<option value="${x.id}" ${x === b ? 'selected' : ''}>${esc(x.name)}</option>`).join('')}</select>
        <span style="flex:1"></span>
        <a class="btn" href="#/cosmos">← Cosmos</a><a class="btn" href="#/tides/${b.id}">🌊 Tides & moons</a><a class="btn" href="#/sky/${b.id}">✨ Night sky</a><button id="cl-sci">🔭 ${esc(b.name)} · Science</button><button class="icon" data-tip-show="climate" title="How this works">?</button></div>
      ${tipHTML('climate', 'A year of weather, worked out from the sky', `<p>The curve is the daily high (warm line) and low (cool line) through ${esc(b.name)}’s year at the latitude you choose, worked out from its tilt, orbit, suns, oceans and air. The shaded band is how far a day can stray. Coloured strips along the top are the seasons: drag their edges to move them. In <b>Guided</b> mode, drag the peak, the trough or any point on a line to reshape it; right-click a handle to remove it.</p><p>Below, give each season its notes and its weather odds — like a 90% chance of rain and spells that last 4 days — and a whole year’s weather is rolled out day by day. Lock the days you’ve played so rerolling never changes them.</p>`)}
      <p class="cl-mode">${MODE_NOTE[mode]}</p>
      ${(() => { if (mode === 'free' || locked) return ''; const cu = curves(b, 45), avg = cu.mean.reduce((a, x) => a + x, 0) / cu.mean.length; if (avg > -8) return '';
        const sun = (F.centre?.lum || 1) / Math.max(0.01, +b.sci.v.aAU || 1) ** 2;
        return `<div class="sci-warn cl-frozen">❄️ ${esc(b.name)} is a frozen world: it gets ${Math.round(sun * 100)}% of the sunlight Earth does${sun < 0.9 ? `, sitting ${E.fmt(+b.sci.v.aAU, 2)} AU from its sun` : ''}. To warm it, move it closer in <button class="small" id="cl-sci2">🔭 Science</button> (or pick the Earth-like template there), or raise “Heat trapped by the air” below.</div>`; })()}
      ${locked ? `<div class="card"><h3>Tidally locked</h3><p>${esc(b.name)} always shows the same face to its sun, so it has no seasons and no days: the sunward side bakes, the far side freezes, and a ring of twilight runs between them. Its weather is ruled by the endless wind from the hot side to the cold.</p>
        ${F.temp ? `<p class="muted">Average across the planet with Earth-like air: about ${E.fmt(F.temp.withAir, 0)} °C. The sunward point could be far hotter, the night side far colder.</p>` : ''}</div>` : `
      <div class="cl-top">
        <section class="card cl-controls">
          <h4>Where and what</h4>
          ${sliderHTML({ id: 'cl-lat', label: 'Latitude shown', min: -90, max: 90, step: 1, value: c.lat ?? 45, fmt: latFmt, ends: ['South pole', 'North pole'] })}
          ${mode === 'free' ? `${sliderHTML({ id: 'cl-base', label: 'Average temperature', min: -60, max: 60, step: 1, value: c.freeBase, fmt: v => v + ' °C' })}${sliderHTML({ id: 'cl-swing', label: 'Summer–winter swing', min: 0, max: 80, step: 1, value: c.freeSwing, fmt: v => v + ' °C' })}` : `
          ${sliderHTML({ id: 'cl-ocean', label: 'Oceans', min: 0, max: 1, step: 0.05, value: c.ocean, fmt: v => v < 0.15 ? 'Bone dry' : v < 0.4 ? 'Mostly land' : v < 0.75 ? 'Earth-like' : 'Ocean world', ends: ['Dry: big swings', 'Wet: gentle'], title: 'Water stores heat: more ocean softens summers and winters' })}
          ${sliderHTML({ id: 'cl-air', label: 'Heat trapped by the air', min: 0, max: 150, step: 1, value: c.greenhouseK, fmt: v => v === 33 ? 'Earth-like (+33 °C)' : `+${v} °C`, ends: ['Thin air', 'Thick, Venus-like'] })}
          ${sliderHTML({ id: 'cl-alb', label: 'Reflectivity', min: 0.05, max: 0.9, step: 0.01, value: c.albedo, fmt: v => v === 0.3 ? 'Earth-like (30%)' : Math.round(v * 100) + '%', ends: ['Dark rock', 'Bright cloud and ice'] })}`}
          ${sliderHTML({ id: 'cl-mid', label: 'Northern midsummer', min: 0, max: 0.999, step: 0.001, value: c.midsummer ?? 0.47, fmt: dateOf, title: 'When the north tilts most towards the sun' })}
          ${mode !== 'free' && +b.sci.v.ecc > 0.001 ? sliderHTML({ id: 'cl-peri', label: 'Closest to the sun', min: 0, max: 0.999, step: 0.001, value: c.closest ?? 0, fmt: dateOf, title: 'When the oval orbit brings it nearest its sun' }) : ''}
          ${mode !== 'free' ? `<h4 style="margin-top:12px">Effects</h4><div class="cl-fx">${[['tilt', 'Tilt seasons'], ...(+b.sci.v.ecc > 0.001 ? [['orbit', 'Oval-orbit seasons']] : []), ...(F.second ? [['second', 'Second sun']] : []), ['ocean', 'Ocean softening'], ['air', 'Heat-trapping air']].map(([k, l]) => `<label><input type="checkbox" data-fx="${k}" ${c.effects[k] !== false ? 'checked' : ''}> ${l}</label>`).join('')}</div>` : ''}
          <button class="small primary" id="cl-target" style="margin-top:12px;width:100%" title="Choose the planet-wide average and let the engine work out how to get there">🎯 Make it this temperature…</button>
          ${mode !== 'science' && (c.handles.length || c.shiftC) ? `<button class="small" id="cl-reset" style="margin-top:8px">↺ Undo my changes to the curve</button>` : ''}
        </section>
        <section class="card cl-chart-card">
          <div class="cl-chart" id="cl-chart"><canvas></canvas><div class="tl-tip hidden" id="cl-tip"></div></div>
          <div class="cl-stats" id="cl-stats"></div><p class="muted small" id="cl-hemi" style="margin:6px 0 0"></p>
        </section>
      </div>
      <section class="card cl-rain-card"><div class="row" style="align-items:center;gap:8px;flex-wrap:wrap"><h3 style="margin:0">🌧 Rainfall</h3><span class="muted small cl-sub" id="cl-rain-sub"></span>
          <button class="small" id="cl-rainodds" title="Give every season the chance of a wet day and spell length this rainfall implies">🌧 Set the seasons’ rain odds from this</button></div>
        <div class="cl-rain"><canvas id="cl-rain"></canvas></div>
        ${mode !== 'science' ? sliderHTML({ id: 'cl-rainK', label: 'Wetter or drier than the physics says', min: 0.2, max: 3, step: 0.05, value: +c.rainK || 1, fmt: v => `× ${v.toFixed(2)}`, ends: ['Drier', 'Wetter'] }) : ''}
        <p class="muted small" id="cl-rain-note" style="margin:6px 0 0"></p></section>
      <section class="card cl-orbit-card"><div class="row" style="align-items:center;gap:8px;flex-wrap:wrap"><h3 style="margin:0">🪐 ${esc(b.name)}’s orbit, from above</h3><span style="flex:1"></span>
          <div style="min-width:260px">${sliderHTML({ id: 'cl-oday', label: 'Where it is on', min: 0, max: 0.999, step: 0.002, value: orbitDay, fmt: dateOf })}</div></div>
        <div class="cl-orbit"><canvas id="cl-orbit"></canvas><div class="cl-orbit-facts" id="cl-orbit-facts"></div></div></section>
      <section class="card cl-globe-card"><div class="row" style="align-items:center;gap:8px;flex-wrap:wrap"><h3 style="margin:0">🌐 ${esc(b.name)} as a globe</h3>
        <div class="seg small shrink" style="width:auto"><button data-gm="map" class="${globeMode === 'map' ? 'on' : ''}">🗺 Map</button><button data-gm="temp" class="${globeMode === 'temp' ? 'on' : ''}">🌡 Temperature</button><button data-gm="live" class="${globeMode === 'live' ? 'on' : ''}" title="Clouds, rain, snow and storms moving over the world, day by day">🌦 Live weather</button></div>
        <span style="flex:1"></span>
        <label class="row shrink" style="margin:0;gap:6px" title="How tall the highest mountain on the world map is. Every 1,000 m up is about 6.5 °C colder.">Highest peak <input type="number" id="cl-peak" min="100" max="30000" step="100" value="${c.peakM || 6000}" style="width:90px"> m</label></div>
        ${globeMode === 'temp' || globeMode === 'live' ? `<div class="cl-gday-row"><div class="cl-gplay"><button class="small" data-gp="slow" title="Slower">−</button><button class="small primary" data-gp="play" title="Play or pause the year">${gPlay.on ? '⏸' : '▶'}</button><button class="small" data-gp="fast" title="Faster">＋</button><span class="small muted" id="cl-gspd">${GSPD[gPlay.i][1]}</span></div><div style="flex:1;min-width:200px">${sliderHTML({ id: 'cl-gday', label: globeMode === 'live' ? 'Day and hour shown' : 'Day shown', min: 0, max: 0.9999, step: globeMode === 'live' ? 0.0001 : 0.002, value: globeDay ?? (c.midsummer ?? 0.47), fmt: globeMode === 'live' ? dateHourOf : dateOf })}</div></div>` : ''}
        ${globeMode === 'live' ? `<div class="cl-legend"><span><i style="background:#f4f6fa"></i>cloud</span><span><i style="background:#5d7fb8"></i>rain</span><span><i style="background:#3d4660"></i>storm</span><span><i style="background:#ffffff;outline:1px solid #9ab"></i>snow falling or lying</span><span><i style="background:#cfe6f2"></i>sea ice</span><label class="row shrink" style="margin:0 0 0 8px;gap:4px;font-weight:400"><input type="checkbox" id="cl-wind" ${showWind ? 'checked' : ''} style="width:auto"> 💨 Winds</label><span class="muted small">the same weather the forecast below uses</span></div>` : ''}
        ${globeMode === 'temp' ? `<div class="cl-legend">${[-40, -20, 0, 10, 20, 30, 45].map(t => `<span><i style="background:${(() => { const st = [[-40, [70, 90, 200]], [-15, [120, 170, 240]], [0, [235, 245, 255]], [12, [120, 200, 120]], [24, [240, 200, 80]], [36, [230, 110, 50]], [50, [170, 30, 40]]]; let c = st[st.length - 1][1]; for (let i = 1; i < st.length; i++) if (t <= st[i][0]) { const f = (t - st[i - 1][0]) / (st[i][0] - st[i - 1][0]); c = st[i - 1][1].map((x, j) => Math.round(x + (st[i][1][j] - x) * f)); break; } return `rgb(${c.join(',')})`; })()}"></i>${t}°</span>`).join('')}<span class="muted small">average for the day, colder with height</span></div>` : ''}
        <div class="cl-globe"><div class="cl-globe-wrap"><canvas id="cl-globe"></canvas></div><div class="cl-place" id="cl-place"></div></div>
      </section>
      ${eventsCardHTML(b, wxYear)}
      <section class="card"><div class="row" style="align-items:center;gap:8px"><h3 style="margin:0">Seasons</h3><span class="muted small cl-sub">${seasons.length} in ${esc(b.name)}’s year · days in ${cal ? esc(cal.name || 'its calendar') : 'its orbit'}</span><span style="flex:1"></span>
        <button class="small" id="cl-suggest" title="Space the seasons evenly, with the coldest in the middle of the first">✨ Line up with the curve</button><button class="small" id="cl-addseason">＋ Season</button></div>
        <p class="muted small" style="margin:4px 0 0">Start days are for the northern hemisphere; south of the equator each season arrives about half a year later, and the chart and weather follow that automatically.</p>
        <div class="cl-seasons">${seasons.map((s, i) => `<div class="cl-season" data-si="${i}">
          <input type="color" data-sf="color" value="${esc(s.color || SEASON_COLOURS[i % SEASON_COLOURS.length])}">
          <input data-sf="name" value="${esc(s.name)}" class="cl-sname">
          <label>starts <input type="number" data-sf="startDay" min="1" max="${N()}" value="${Math.floor(s.start * N()) + 1}"> <span class="muted small">${esc(dateOf(s.start))}</span></label>
          <label title="Chance that any day this season is wet">🌧 <input type="number" data-sf="rain" min="0" max="100" value="${s.rain ?? 35}">%</label>
          <label title="How many days a wet spell lasts on average">spells <input type="number" data-sf="spell" min="1" max="60" step="0.5" value="${s.spell ?? 2}"> days</label>
          <label title="How far a day can stray from the curve">± <input type="number" data-sf="vary" min="0" max="40" step="0.5" value="${s.vary ?? 3}"> °C</label>
          <button class="icon small" data-sdel="${i}" title="Remove this season">✕</button>
          ${(s.rain ?? 35) / 100 > (s.spell ?? 2) / ((s.spell ?? 2) + 1) + 0.005 ? `<p class="sci-warn small" style="grid-column:1/-1;margin:0">⚠ With wet spells of ${s.spell ?? 2} days, at most ${Math.round(100 * (s.spell ?? 2) / ((s.spell ?? 2) + 1))}% of days can be wet (dry gaps last at least a day). Lengthen the spells to reach ${s.rain}%.</p>` : ''}
          <textarea data-sf="notes" rows="2" placeholder="What happens this season: a flower that only blooms now, migrations, festivals… (@ links work)">${esc(s.notes || '')}</textarea>
        </div>`).join('')}</div>
      </section>
      <section class="card"><div class="row" style="align-items:center;gap:8px;flex-wrap:wrap"><h3 style="margin:0">Weather</h3>
        <label class="row shrink" style="margin:0;gap:6px"><input type="checkbox" id="cl-auto" ${c.weather.auto ? 'checked' : ''}> Roll weather for every day automatically (shows in the Timeline’s day window and the GM Screen)</label>
        <span style="flex:1"></span>
        <label class="row shrink" style="margin:0;gap:6px">Year <input type="number" id="cl-year" value="${wxYear}" style="width:90px"></label>
        <button class="small" id="cl-reroll" title="A fresh roll of the dice for every day that isn't locked">🎲 Reroll</button>
        ${cal ? '<button class="small" id="cl-lockpast" title="Lock every day up to today in-world, so rerolls never change what has been played">🔒 Lock up to today</button>' : ''}
        ${Object.keys(c.weather.locked).length ? '<button class="small ghost" id="cl-unlock">Unlock all</button>' : ''}</div>
        <p class="muted small" id="cl-wxat" style="margin:4px 0 8px"><b>Weather at ${latFmt(c.lat ?? 45)}, ${Math.abs(c.lon ?? 0)}° ${(c.lon ?? 0) >= 0 ? 'E' : 'W'}</b>${c.homeDT ? ` · about ${Math.round(c.homeDT / 6.5 * 1000).toLocaleString()} m up` : ''}: click anywhere on the globe below to see the weather there instead. Each place has its own weather, and storms travel. Rain comes in spells; days below freezing bring snow or sleet instead. Click a day to see it, change it or lock it.</p>
        <div id="cl-wx"></div><div id="cl-wxday"></div><div id="cl-wxsum" class="cl-wxsum"></div>
      </section>`}`;
    bindTips(main);
    main.querySelector('#cl-world').onchange = e => { location.hash = `#/climate/${e.target.value}`; };
    main.querySelector('#cl-sci').onclick = () => scienceDialog(b, () => draw());
    main.querySelector('#cl-sci2')?.addEventListener('click', () => scienceDialog(b, () => draw()));
    if (locked) return;
    chart(); drawWeather(); rainChart();
    bindControls(mode);
    initGlobe();
    bindEventsCard(main, b, { year: () => wxYear, onChange: () => { wxGrid = null; fxGrid = null; draw(); }, at: () => picked ? { lat: picked.lat, lon: picked.lon } : null,
      onShow: p => { globeMode = 'live'; wxYear = p.start.year; globeDay = Math.max(0, Math.min(0.9999, p.start.day / N())); { const s0 = p.motion?.mode === 'path' && p.motion.path?.[0] ? p.motion.path[0] : [p.lat, p.lon]; gstate.lon = s0[1] * Math.PI / 180; gstate.lat = Math.max(-1.2, Math.min(1.2, s0[0] * Math.PI / 180)); } gstate.spin = false; wxGrid = null; draw(); main.querySelector('#cl-globe')?.scrollIntoView({ block: 'center' }); } });
    orbitCard();
  };

  // ---------- controls ----------
  function bindControls(mode) {
    const upd = (k, v) => { c[k] = v; chart(); rainChart(); };
    bindSlider(main, 'cl-rainK', { fmt: v => `× ${v.toFixed(2)}`, onInput: v => { c.rainK = v; rainChart(); }, onChange: () => { save(); showPlace(); } });
    main.querySelector('#cl-rainodds')?.addEventListener('click', () => {
      const lat = c.lat ?? 45, prof = rainProfile(b, lat).day, sh = seasonShift(b, lat), ss = seasonsOf(b);
      if (!c.seasons?.length) c.seasons = ss;
      const sorted = [...c.seasons].sort((a, z) => a.start - z.start);
      for (const [k, se] of sorted.entries()) {
        const a = se.start, z = k + 1 < sorted.length ? sorted[k + 1].start : sorted[0].start + 1;
        let sum = 0, n = 0; for (let t = a; t < z; t += 1 / 360) { sum += prof[Math.floor((((t + sh) % 1) + 1) % 1 * 360) % 360]; n++; }
        Object.assign(se, oddsFor(n ? sum / n : 1));
      }
      save(); draw(); toast(`Rain odds set from ${latFmt(lat)}’s rainfall`);
    });
    bindSlider(main, 'cl-lat', { fmt: latFmt, onInput: v => upd('lat', v), onChange: () => { save(); drawWeather(); } });
    bindSlider(main, 'cl-base', { fmt: v => v + ' °C', onInput: v => upd('freeBase', v), onChange: () => { save(); drawWeather(); } });
    bindSlider(main, 'cl-swing', { fmt: v => v + ' °C', onInput: v => upd('freeSwing', v), onChange: () => { save(); drawWeather(); } });
    const ocF = v => v < 0.15 ? 'Bone dry' : v < 0.4 ? 'Mostly land' : v < 0.75 ? 'Earth-like' : 'Ocean world';
    bindSlider(main, 'cl-ocean', { fmt: ocF, onInput: v => upd('ocean', v), onChange: () => { save(); drawWeather(); } });
    bindSlider(main, 'cl-air', { fmt: v => v === 33 ? 'Earth-like (+33 °C)' : `+${v} °C`, onInput: v => upd('greenhouseK', v), onChange: () => { save(); drawWeather(); } });
    bindSlider(main, 'cl-alb', { fmt: v => v === 0.3 ? 'Earth-like (30%)' : Math.round(v * 100) + '%', onInput: v => upd('albedo', v), onChange: () => { save(); drawWeather(); } });
    bindSlider(main, 'cl-mid', { fmt: dateOf, onInput: v => upd('midsummer', v), onChange: () => { save(); drawWeather(); } });
    bindSlider(main, 'cl-peri', { fmt: dateOf, onInput: v => upd('closest', v), onChange: () => { save(); drawWeather(); } });
    main.querySelectorAll('[data-fx]').forEach(x => x.onchange = () => { c.effects[x.dataset.fx] = x.checked; save(); chart(); drawWeather(); });
    main.querySelector('#cl-reset')?.addEventListener('click', () => { c.handles = []; delete c.shiftC; save(); draw(); });
    main.querySelector('#cl-target')?.addEventListener('click', targetDialog);
    // seasons
    const seasonsNow = () => { if (!c.seasons?.length) c.seasons = seasonsOf(b).map(s => ({ ...s })); return c.seasons; };
    main.querySelector('.cl-seasons').addEventListener('input', e => {
      const row = e.target.closest('[data-si]'), f = e.target.dataset.sf; if (!row || !f) return;
      const s = seasonsNow()[+row.dataset.si];
      if (f === 'startDay') { const d = Math.max(1, Math.min(N(), +e.target.value || 1)); s.start = (d - 1) / N(); e.target.nextElementSibling.textContent = dateOf(s.start); }
      else if (['rain', 'spell', 'vary'].includes(f)) s[f] = +e.target.value;
      else s[f] = e.target.value;
      save(); chart(); if (f !== 'notes' && f !== 'name') drawWeather();
    });
    main.querySelector('.cl-seasons').addEventListener('change', e => { if (['rain', 'spell'].includes(e.target.dataset.sf)) draw(); });
    main.querySelectorAll('[data-sdel]').forEach(x => x.onclick = () => { const ss = seasonsNow(); if (ss.length <= 1) return toast('A year needs at least one season'); ss.splice(+x.dataset.sdel, 1); save(); draw(); });
    main.querySelector('#cl-addseason').onclick = () => { const ss = seasonsNow(); const last = [...ss].sort((a, z) => a.start - z.start).pop(); ss.push({ id: uid(), name: 'New season', start: ((last?.start ?? 0) + 0.05) % 1, color: SEASON_COLOURS[ss.length % SEASON_COLOURS.length], notes: '', rain: 35, spell: 2, vary: 3 }); save(); draw(); };
    main.querySelector('#cl-suggest').onclick = () => {
      const ss = seasonsNow(), ord = [...ss].sort((a, z) => a.start - z.start), sug = C.suggestSeasons(curves(b, c.lat).mean, ord.map(s => s.name));
      ord.forEach((s, i) => { s.start = sug[i].start; }); save(); draw();
    };
    // weather
    main.querySelector('#cl-auto').onchange = e => { c.weather.auto = e.target.checked; save(); };
    main.querySelector('#cl-year').onchange = e => { wxYear = Math.round(+e.target.value || 1); pickedDay = null; drawWeather(); };
    main.querySelector('#cl-reroll').onclick = () => { c.weather.seed = (c.weather.seed || 1) + 1; save(); pickedDay = null; drawWeather(); toast('Fresh weather rolled (locked days kept)'); };
    main.querySelector('#cl-lockpast')?.addEventListener('click', () => {
      const cur = cal.id === 'main' ? W().calendar.current : convertDate(W().calendar.current, 'main', cal);
      let n = 0;
      for (let y = Math.min(wxYear, +cur.year); y <= +cur.year; y++) {
        const yr = weatherYear(b, y), upto = y < +cur.year ? yr.length : (fromIdx(cur) + 1);
        for (let i = 0; i < upto; i++) if (!yr[i].locked) { c.weather.locked[`${y}:${i}`] = { type: yr[i].type, hi: yr[i].hi, lo: yr[i].lo }; n++; }
      }
      save(); drawWeather(); draw(); toast(`${n} day${n === 1 ? '' : 's'} locked`);
    });
    main.querySelector('#cl-unlock')?.addEventListener('click', async () => { if (!(await confirmDialog('Unlock every locked day? Rerolling could then change them.', 'Unlock'))) return; c.weather.locked = {}; save(); draw(); });
  }
  // a date's place in its year (0 = the first day)
  const fromIdx = d => dayIndex(d, cal) - daysBeforeYear(cal, +d.year);

  // ---------- rainfall through the year, month by month ----------
  function rainChart() {
    const cv = main.querySelector('#cl-rain'); if (!cv) return;
    const lat = c.lat ?? 45, P = rainProfile(b, lat), len = N(), dpr = devicePixelRatio || 1;
    const Wd = cv.parentElement.clientWidth, H = 150; cv.width = Wd * dpr; cv.height = H * dpr; cv.style.width = Wd + 'px'; cv.style.height = H + 'px';
    const g = cv.getContext('2d'); g.setTransform(dpr, 0, 0, dpr, 0, 0); g.clearRect(0, 0, Wd, H);
    // months of the calendar, or twelve equal parts
    const ticks = monthTicks().filter(m => !m.inter), parts = ticks.length ? ticks.map((m, i) => ({ name: m.name, a: m.t, z: i + 1 < ticks.length ? ticks[i + 1].t : 1 })) : Array.from({ length: 12 }, (_, i) => ({ name: `month ${i + 1}`, a: i / 12, z: (i + 1) / 12 }));
    const vals = parts.map(p => { let s = 0, n = 0; for (let t = p.a; t < p.z; t += 1 / 360) { s += P.day[Math.min(359, Math.floor(t * 360))]; n++; } return (n ? s / n : 0) * (p.z - p.a) * len; });
    const max = Math.max(10, ...vals), pl = 40, bw = (Wd - pl - 6) / parts.length;
    g.font = '10px Inter, sans-serif'; g.fillStyle = 'rgba(160,170,190,.8)'; g.textAlign = 'right'; g.save(); g.textAlign = 'left'; g.fillText('mm / month', 2, 8); g.restore();
    for (const f of [0, 0.5, 1]) { const y = 16 + (H - 38) * (1 - f); g.fillText(Math.round(max * f) + '', pl - 4, y + 3); g.strokeStyle = 'rgba(160,170,190,.15)'; g.beginPath(); g.moveTo(pl, y); g.lineTo(Wd, y); g.stroke(); }
    parts.forEach((p, i) => { const h = (H - 38) * vals[i] / max, x = pl + i * bw;
      g.fillStyle = '#4f9bd6'; g.fillRect(x + bw * 0.15, 16 + (H - 38) - h, bw * 0.7, h);
      g.fillStyle = 'rgba(200,210,230,.85)'; g.textAlign = 'center'; g.fillText(p.name.replace(/^month /, '').slice(0, bw < 40 ? 3 : 9), x + bw / 2, H - 8); });
    const yr = P.year * len, wet = parts[vals.indexOf(Math.max(...vals))], dry = parts[vals.indexOf(Math.min(...vals))];
    const sub = main.querySelector('#cl-rain-sub'); sub.textContent = `at ${latFmt(lat)} · ${Math.round(yr).toLocaleString()} mm a year (${rainWords(yr * 365 / len)})`; sub.title = sub.textContent;
    const wind = windAt(b, lat) > 0 ? 'westerlies (from the west)' : 'easterlies (from the east)';
    main.querySelector('#cl-rain-note').textContent = `Wettest in ${wet.name}, driest in ${dry.name}. Winds here are mostly ${wind}: coasts and slopes facing them get more, and the land behind mountains far less (see a map’s 🌡 Climate card for rain shadows). This is the average for open lowland at this latitude.`;
  }

  // ---------- the chart ----------
  let handles = [], geo = null, drag = null;
  function chart() {
    const host = main.querySelector('#cl-chart'); if (!host) return;
    const cv = host.querySelector('canvas'), Wd = host.clientWidth, Hd = host.clientHeight, dpr = devicePixelRatio || 1;
    cv.width = Wd * dpr; cv.height = Hd * dpr; cv.style.width = Wd + 'px'; cv.style.height = Hd + 'px';
    const g = cv.getContext('2d'); g.setTransform(dpr, 0, 0, dpr, 0, 0); g.clearRect(0, 0, Wd, Hd);
    const mode = modeFor(b), cur = curves(b, c.lat), sh = seasonShift(b, c.lat ?? 45);
    // south of the equator the seasons come later in the year: show them where they fall at this latitude
    const seasons = [...seasonsOf(b)].map(s => ({ ...s, src: s, start: ((s.start + sh) % 1 + 1) % 1 })).sort((a, z) => a.start - z.start);
    const vary = i => (C.seasonAt(seasons, i / 360)?.vary ?? 3);
    const top = 24, bottom = 24, L = 44, R = 12;
    let tmin = Math.min(...cur.lo.map((x, i) => x - vary(i))), tmax = Math.max(...cur.hi.map((x, i) => x + vary(i)));
    tmin = Math.floor((tmin - 2) / 5) * 5; tmax = Math.ceil((tmax + 2) / 5) * 5;
    const X = t => L + t * (Wd - L - R), Y = T => top + (tmax - T) / (tmax - tmin) * (Hd - top - bottom);
    geo = { X, Y, L, R, top, bottom, Wd, Hd, tmin, tmax, cur, seasons };
    const css = getComputedStyle(document.body), TEXT = css.getPropertyValue('--text') || '#ddd', MUT = css.getPropertyValue('--muted') || '#999', LINE = css.getPropertyValue('--line') || '#444', ACC = css.getPropertyValue('--accent') || '#d4a24c';
    // seasons: a tint behind and a ribbon along the top
    seasons.forEach((s, i) => {
      const a = s.start, z = seasons[(i + 1) % seasons.length].start, segs = z > a ? [[a, z]] : [[a, 1], [0, z]];
      for (const [p, q] of segs) {
        g.fillStyle = s.color; g.globalAlpha = 0.08; g.fillRect(X(p), top, X(q) - X(p), Hd - top - bottom);
        g.globalAlpha = 0.85; g.fillRect(X(p), 3, X(q) - X(p) - 1, 16);
        g.globalAlpha = 1; g.fillStyle = '#10131a'; g.font = '600 11px Inter, sans-serif'; g.textAlign = 'left';
        if (X(q) - X(p) > 40) g.fillText(s.name, X(p) + 5, 15, X(q) - X(p) - 8);
      }
    });
    // grid
    g.font = '11px Inter, sans-serif'; g.textAlign = 'right'; g.fillStyle = MUT; g.strokeStyle = LINE; g.lineWidth = 1;
    const step = tmax - tmin > 60 ? 20 : tmax - tmin > 30 ? 10 : 5;
    for (let T = tmin; T <= tmax; T += step) { g.globalAlpha = T === 0 ? 0.8 : 0.35; g.strokeStyle = T === 0 ? '#7fb2e5' : LINE; g.beginPath(); g.moveTo(L, Y(T)); g.lineTo(Wd - R, Y(T)); g.stroke(); g.globalAlpha = 1; g.fillText(`${T}°`, L - 6, Y(T) + 4); }
    g.textAlign = 'left';
    for (const m of monthTicks()) { g.globalAlpha = 0.35; g.strokeStyle = LINE; g.beginPath(); g.moveTo(X(m.t), top); g.lineTo(X(m.t), Hd - bottom); g.stroke(); g.globalAlpha = 0.9; g.fillStyle = m.inter ? ACC : MUT; g.fillText(m.name.slice(0, 3), X(m.t) + 3, Hd - 8); }
    g.globalAlpha = 1;
    // variation band
    g.beginPath(); cur.hi.forEach((h, i) => { const x = X(i / 359), y = Y(h + vary(i)); i ? g.lineTo(x, y) : g.moveTo(x, y); });
    for (let i = 359; i >= 0; i--) g.lineTo(X(i / 359), Y(cur.lo[i] - vary(i)));
    g.closePath(); g.fillStyle = '#9aa4b8'; g.globalAlpha = 0.14; g.fill(); g.globalAlpha = 1;
    const line = (arr, col, w, dash) => { g.beginPath(); arr.forEach((v, i) => { const x = X(i / 359), y = Y(v); i ? g.lineTo(x, y) : g.moveTo(x, y); }); g.strokeStyle = col; g.lineWidth = w; g.setLineDash(dash || []); g.stroke(); g.setLineDash([]); };
    line(cur.mean, MUT, 1, [4, 4]); line(cur.hi, '#e9a23b', 2.4); line(cur.lo, '#5fa8d3', 2.4);
    // handles: your points, plus the peak and trough to grab
    handles = [];
    if (mode !== 'science') {
      for (const h of c.handles) { handles.push({ h, key: 'dHi', t: h.t }); handles.push({ h, key: 'dLo', t: h.t }); }
      const pk = cur.hi.indexOf(Math.max(...cur.hi)) / 360, tr = cur.lo.indexOf(Math.min(...cur.lo)) / 360;
      if (!c.handles.some(h => Math.abs(h.t - pk) < 0.03)) handles.push({ virt: true, key: 'dHi', t: pk });
      if (!c.handles.some(h => Math.abs(h.t - tr) < 0.03)) handles.push({ virt: true, key: 'dLo', t: tr });
      for (const hd of handles) {
        const k = Math.min(359, Math.round(hd.t * 360)), x = X(hd.t), y = Y(hd.key === 'dHi' ? cur.hi[k] : cur.lo[k]);
        hd.x = x; hd.y = y;
        g.beginPath(); g.arc(x, y, hd.virt ? 6 : 5, 0, Math.PI * 2); g.fillStyle = hd.virt ? 'transparent' : (hd.key === 'dHi' ? '#e9a23b' : '#5fa8d3'); g.fill();
        g.lineWidth = 2; g.strokeStyle = hd.virt ? (hd.key === 'dHi' ? '#e9a23b' : '#5fa8d3') : TEXT; g.stroke();
      }
    }
    stats();
    const note = main.querySelector('#cl-hemi');
    if (note) note.textContent = sh ? `Southern hemisphere: the seasons arrive about ${Math.round(sh * N())} days later than in the north, so they’re shown where they fall here.` : Math.abs(c.lat ?? 45) < 12 ? 'Near the equator the tilt barely changes the sunlight, so the seasons here are mild versions of the north’s.' : '';
  }
  function stats() {
    const cur = geo.cur, hiMax = Math.max(...cur.hi), loMin = Math.min(...cur.lo), mean = cur.mean.reduce((a, x) => a + x, 0) / cur.mean.length;
    const band = lat => { const k = curves(b, lat); return `${Math.round(Math.min(...k.lo))}° to ${Math.round(Math.max(...k.hi))}°`; };
    main.querySelector('#cl-stats').innerHTML = `
      <span>🔥 Hottest <b>${hiMax.toFixed(1)} °C</b> around ${esc(dateOf(cur.hi.indexOf(hiMax) / 360))}</span>
      <span>❄️ Coldest <b>${loMin.toFixed(1)} °C</b> around ${esc(dateOf(cur.lo.indexOf(loMin) / 360))}</span>
      <span>Average <b>${mean.toFixed(1)} °C</b></span>
      <span class="muted small">Tropics ${band(15)} · temperate ${band(45)} · polar ${band(75)}${Math.abs(b.sci.v.tiltDeg || 0) > 1 ? ` · far south ${band(-75)}` : ''}</span>`;
  }

  // dragging handles and season edges
  main.addEventListener('pointerdown', e => {
    const cv = e.target.closest('#cl-chart canvas'); if (!cv || !geo) return;
    const r = cv.getBoundingClientRect(), x = e.clientX - r.left, y = e.clientY - r.top, mode = modeFor(b);
    if (e.button === 2) return;
    // season edge in the ribbon
    if (y < geo.top) {
      const s = geo.seasons.find(s => Math.abs(geo.X(s.start) - x) < 7);
      if (s) { const fresh = !c.seasons?.length; if (fresh) c.seasons = seasonsOf(b).map(q => ({ ...q })); drag = { season: fresh ? c.seasons.find(q => q.name === s.name && Math.abs(q.start - s.src.start) < 1e-6) : s.src, shift: seasonShift(b, c.lat ?? 45) }; cv.setPointerCapture(e.pointerId); return; }
    }
    if (mode === 'science') return;
    let hd = handles.find(h => Math.hypot(h.x - x, h.y - y) < 9);
    const tAt = Math.max(0, Math.min(0.9999, (x - geo.L) / (geo.Wd - geo.L - geo.R)));
    if (!hd) {
      const k = Math.min(359, Math.round(tAt * 360)), onHi = Math.abs(geo.Y(geo.cur.hi[k]) - y) < 7, onLo = Math.abs(geo.Y(geo.cur.lo[k]) - y) < 7;
      if (!onHi && !onLo) return;
      hd = { virt: true, key: onHi ? 'dHi' : 'dLo', t: tAt };
    }
    if (hd.virt) { const h = { t: hd.t, dHi: C.offsetAt(c.handles, hd.t, 'dHi'), dLo: C.offsetAt(c.handles, hd.t, 'dLo') }; c.handles.push(h); hd = { h, key: hd.key, t: h.t }; }
    drag = { hd, y0: y, x0: x, v0: hd.h[hd.key], t0: hd.h.t };
    cv.setPointerCapture(e.pointerId);
  });
  main.addEventListener('pointermove', e => {
    const cv = main.querySelector('#cl-chart canvas'); if (!cv || !geo) return;
    const r = cv.getBoundingClientRect(), x = e.clientX - r.left, y = e.clientY - r.top;
    const tAt = Math.max(0, Math.min(0.9999, (x - geo.L) / (geo.Wd - geo.L - geo.R)));
    if (drag?.season) { drag.season.start = +((((tAt - drag.shift) % 1) + 1) % 1).toFixed(4); chart(); return; }
    if (drag?.hd) {
      const perPx = (geo.tmax - geo.tmin) / (geo.Hd - geo.top - geo.bottom);
      drag.hd.h[drag.hd.key] = drag.v0 + (drag.y0 - y) * perPx;
      drag.hd.h.t = Math.max(0, Math.min(0.9999, drag.t0 + (x - drag.x0) / (geo.Wd - geo.L - geo.R)));
      chart(); return;
    }
    // hover readout
    const tip = main.querySelector('#cl-tip'); if (!tip) return;
    if (e.target !== cv || x < geo.L || x > geo.Wd - geo.R) { tip.classList.add('hidden'); return; }
    const k = Math.min(359, Math.round(tAt * 360)), s = C.seasonAt(geo.seasons, tAt);
    if (s) s.name = s.src?.name || s.name;
    tip.innerHTML = `<b>${esc(dateOf(tAt))}</b>${s ? ` · ${esc(s.name)}` : ''}<br>High ${E.fmt(geo.cur.hi[k], 1)} °C · low ${E.fmt(geo.cur.lo[k], 1)} °C${s?.vary ? ` (± ${s.vary})` : ''}`;
    tip.classList.remove('hidden'); tip.style.left = Math.min(x + 14, geo.Wd - 200) + 'px'; tip.style.top = Math.max(0, y - 40) + 'px';
  });
  main.addEventListener('pointerup', () => {
    if (!drag) return;
    const wasSeason = !!drag.season; drag = null; save(); drawWeather();
    if (wasSeason) draw(); else if (!main.querySelector('#cl-reset')) draw();
  });
  main.addEventListener('contextmenu', e => {
    const cv = e.target.closest('#cl-chart canvas'); if (!cv || !geo) return;
    const r = cv.getBoundingClientRect(), x = e.clientX - r.left, y = e.clientY - r.top;
    const hd = handles.find(h => !h.virt && Math.hypot(h.x - x, h.y - y) < 9); if (!hd) return;
    e.preventDefault();
    contextMenu(e.clientX, e.clientY, [{ header: `Point at ${dateOf(hd.h.t)}` }, { icon: '🗑', label: 'Remove this point', action: () => { c.handles = c.handles.filter(h => h !== hd.h); save(); draw(); } }]);
  });
  const onResize = () => { chart(); rainChart(); };
  window.addEventListener('resize', onResize);

  // ---------- weather ----------
  function drawWeather() {
    const box = main.querySelector('#cl-wx'); if (!box) return;
    const at = main.querySelector('#cl-wxat b'); if (at) at.textContent = `Weather at ${latFmt(c.lat ?? 45)}, ${Math.abs(c.lon ?? 0)}° ${(c.lon ?? 0) >= 0 ? 'E' : 'W'}${c.homeDT ? `, about ${Math.round(c.homeDT / 6.5 * 1000).toLocaleString()} m up` : ''}`;
    const yr = weatherYear(b, wxYear), seasons = seasonsOf(b);
    // grouped by month (or rows of 30)
    const groups = [];
    if (cal) { let i = 0; cal.months.forEach((m, mi) => { const n = Math.min(yr.length - i, monthDays(cal, wxYear, mi)); if (n > 0) groups.push({ name: m.name, from: i, n }); i += Math.max(0, n); }); }
    else for (let i = 0; i < yr.length; i += 30) groups.push({ name: `Days ${i + 1}–${Math.min(yr.length, i + 30)}`, from: i, n: Math.min(30, yr.length - i) });
    box.innerHTML = `<div class="wx-months">${groups.map(gp => `<div class="wx-month"><span class="wx-mname">${esc(gp.name)}</span><div class="wx-days">${Array.from({ length: gp.n }, (_, j) => { const i = gp.from + j, d = yr[i];
      return `<button class="wx-day wx-${d.type} ${d.locked ? 'locked' : ''} ${pickedDay === i ? 'picked' : ''}" data-wx="${i}" title="${esc(`${j + 1} ${gp.name}: ${C.WEATHER[d.type][1]}, ${d.lo}° to ${d.hi}°${d.event ? ` · ${d.event.name}` : ''}${d.locked ? ' (locked)' : ''}`)}">${C.WEATHER[d.type][0]}${d.event ? `<i class="wx-ev">${d.event.icon}</i>` : ''}</button>`; }).join('')}</div></div>`).join('')}</div>`;
    box.querySelectorAll('[data-wx]').forEach(x => x.onclick = () => { pickedDay = +x.dataset.wx; drawWeather(); });
    // the chosen day
    const dayBox = main.querySelector('#cl-wxday');
    if (pickedDay != null && yr[pickedDay]) {
      const d = yr[pickedDay], s = d.season;
      dayBox.innerHTML = `<div class="wx-detail"><b>${esc(dateOf((pickedDay + 0.5) / yr.length))}, year ${wxYear}</b>${s ? ` <span class="tag" style="--tc:${esc(s.color)}">${esc(s.name)}</span>` : ''}
        <span>${C.WEATHER[d.type][0]} <select id="wx-type">${Object.entries(C.WEATHER).map(([k, [ic, l]]) => `<option value="${k}" ${d.type === k ? 'selected' : ''}>${ic} ${l}</option>`).join('')}</select></span>
        <label>low <input type="number" id="wx-lo" step="0.5" value="${d.lo}"> °C</label><label>high <input type="number" id="wx-hi" step="0.5" value="${d.hi}"> °C</label>
        <button class="small" id="wx-lock">${d.locked ? '🔓 Unlock' : '🔒 Lock'}</button><span class="muted small">${d.locked ? 'Locked: rerolls leave it alone.' : 'Changing it locks it.'}</span></div>`;
      const setDay = () => { lockDay(b, wxYear, pickedDay, { type: dayBox.querySelector('#wx-type').value, hi: +dayBox.querySelector('#wx-hi').value, lo: +dayBox.querySelector('#wx-lo').value }); drawWeather(); };
      dayBox.querySelectorAll('#wx-type, #wx-hi, #wx-lo').forEach(x => x.onchange = setDay);
      dayBox.querySelector('#wx-lock').onclick = () => { if (d.locked) lockDay(b, wxYear, pickedDay, null); else lockDay(b, wxYear, pickedDay, d); drawWeather(); };
    } else dayBox.innerHTML = '';
    // a summary per season
    const sum = seasons.map(s => { const ds = yr.filter(d => d.season === s || d.season?.name === s.name); const wet = ds.filter(d => d.wet || ['rain', 'storm', 'snow', 'sleet'].includes(d.type)).length;
      return ds.length ? `<span style="--tc:${esc(s.color)}"><b>${esc(s.name)}</b> ${wet} wet day${wet === 1 ? '' : 's'} of ${ds.length} · ${E.fmt(ds.reduce((a, d) => a + d.lo, 0) / ds.length, 0)}° to ${E.fmt(ds.reduce((a, d) => a + d.hi, 0) / ds.length, 0)}°${s.notes ? `<span class="muted small"> · ${esc(s.notes.split('\n')[0].slice(0, 80))}</span>` : ''}</span>` : ''; });
    main.querySelector('#cl-wxsum').innerHTML = sum.join('');
  }

  // ---------- the orbit ----------
  function orbitInfo(proposed) {
    const F = worldFacts(b), v = b.sci.v, par = orbitParent(b), cen = F.centre || {};
    const others = par ? orbitChildren(par).filter(x => x !== b && WORLDISH.includes(x.kind) && x.sci?.v?.aAU).map(x => ({ name: x.name, aAU: +x.sci.v.aAU, ecc: +x.sci.v.ecc || 0, color: x.color })) : [];
    return { stars: (cen.both ? cen.stars : cen.stars?.slice(0, 1) || []).map(x => ({ name: x.name, color: x.color })), pairAU: cen.pair?.sepAU, aAU: +v.aAU || 1, ecc: c.effects.orbit === false ? 0 : +v.ecc || 0,
      closest: c.closest ?? 0, midsummer: c.midsummer ?? 0.47, day: orbitDay, hz: F.hz, planet: { name: b.name, color: b.color }, others, proposed };
  }
  function orbitCard() {
    const cv = main.querySelector('#cl-orbit'); if (!cv) return;
    let geo = drawOrbit(cv, orbitInfo(null)), dragA = null, dragS = null;
    const redrawOrbit = () => { const o = orbitInfo(null); if (dragA != null) { o.aAU = dragA; o.dragging = true; o.scale = dragS; } geo = drawOrbit(cv, o); };
    bindSlider(main, 'cl-oday', { fmt: dateOf, onInput: v => { orbitDay = v; redrawOrbit(); } });
    facts();
    // drag the world in or out (the crosshairs follow it), or type the distance
    const near = e => { const r = cv.getBoundingClientRect(); return Math.hypot(e.clientX - r.left - geo.px, e.clientY - r.top - geo.py) < 22; };
    const aFrom = e => { const r = cv.getBoundingClientRect(), d = Math.hypot(e.clientX - r.left - geo.cx, e.clientY - r.top - geo.cy) / geo.s; return Math.max(0.005, +d.toFixed(3)); };
    cv.addEventListener('pointermove', e => { if (dragA == null) { cv.style.cursor = near(e) ? 'grab' : ''; return; } dragA = aFrom(e); redrawOrbit(); facts(dragA); });
    cv.addEventListener('pointerdown', e => { if (e.button !== 0 || !near(e)) return; cv.setPointerCapture(e.pointerId); dragA = +b.sci.v.aAU || 1; dragS = geo.s; cv.style.cursor = 'grabbing'; redrawOrbit(); });
    const end = () => { if (dragA == null) return; const a = dragA; dragA = null; cv.style.cursor = ''; setDistance(a); };
    cv.addEventListener('pointerup', end); cv.addEventListener('pointercancel', end);
  }
  function facts(previewA) {
    const v = b.sci.v, e = +v.ecc || 0, F = worldFacts(b), lum = F.centre?.lum || 1, a = previewA ?? +v.aAU, M = F.centre?.mass || 1;
    const yr = previewA != null ? E.yearFromDistance(a, M) : +v.yearEarthDays;
    const box = main.querySelector('#cl-orbit-facts');
    const html = `
      <div class="row" style="gap:6px;align-items:center;flex-wrap:wrap;margin-bottom:8px"><label style="margin:0" title="Type a distance, or drag ${esc(b.name)} on the orbit">Distance from ${esc(F.centre?.both ? 'its suns' : 'its sun')} <input type="number" id="cl-au" min="0.005" step="0.001" value="${+a.toFixed(3)}" style="width:110px"> AU</label>${previewA != null ? '<span class="small muted">let go to set it</span>' : ''}</div>
      <p><b>${E.fmt(a, 3)} AU</b> from ${esc(F.centre?.both ? 'its suns' : (F.centre?.stars?.[0]?.name || 'its sun'))}${e > 0.005 ? `, swinging between ${E.fmt(a * (1 - e), 3)} and ${E.fmt(a * (1 + e), 3)} AU` : ''}.</p>
      <p>A year of <b>${E.fmt(yr, 1)} Earth days</b>${previewA == null && +v.yearLocalDays ? ` (${E.fmt(+v.yearLocalDays, 1)} of its own)` : ''}${previewA == null && b.sci.over?.yearEarthDays ? ' <span class="sci-warn small">📌 pinned: physics would say ' + E.fmt(E.yearFromDistance(a, M), 1) + '</span>' : ''}.</p>
      <p>Sunlight: <b>${Math.round(lum / a ** 2 * 100)}%</b> of what Earth gets${e > 0.005 ? `, ${Math.round((((1 + e) / (1 - e)) ** 2 - 1) * 100)}% stronger at its closest` : ''}.</p>
      ${F.hz ? `<p class="muted small">Habitable zone ${E.fmt(F.hz.inner, 2)}–${E.fmt(F.hz.outer, 2)} AU${a < F.hz.inner ? ' (it’s inside: too hot for open water)' : a > F.hz.outer ? ' (it’s beyond: too cold for open water)' : ''}. Drag ${esc(b.name)} in or out to move it; “Closest to the sun” and “Northern midsummer” in the controls turn the orbit.</p>` : ''}`;
    if (previewA != null && box.querySelector('#cl-au')) { box.querySelector('#cl-au').value = +a.toFixed(3); box.querySelectorAll('p').forEach(x => x.remove()); box.insertAdjacentHTML('beforeend', html.slice(html.indexOf('<p>'))); return; }
    box.innerHTML = html;
    box.querySelector('#cl-au').onchange = ev => { const n = +ev.target.value; if (n > 0) setDistance(n); };
  }
  // one distance, everywhere: the world's science (its year follows), and its place in the Cosmos keeps the same scale
  function setDistance(a) {
    const v = b.sci.v, old = +v.aAU || a;
    if (Math.abs(a - old) < 1e-6) { orbitCard(); return; }
    v.aAU = a; b.sci.anchor = { ...(b.sci.anchor || {}), orbit: 'aAU' }; if (b.sci.over) delete b.sci.over.aAU;
    const host = orbitParent(b);
    if (host && old > 0 && [b.x, b.z, host.x, host.z].every(n => isFinite(+n))) {
      const k = a / old, ox = +b.x, oy = +b.y || 0, oz = +b.z;
      b.x = host.x + (ox - host.x) * k; b.y = (+host.y || 0) + (oy - (+host.y || 0)) * k; b.z = host.z + (oz - host.z) * k;
      for (const m of orbitChildren(b)) if (isFinite(+m.x)) { m.x += b.x - ox; m.y = (+m.y || 0) + b.y - oy; m.z += b.z - oz; } // its moons come along
    }
    worldFacts(b); save(); toast(`${b.name} is now ${E.fmt(a, 3)} AU out; its year, sunlight and climate follow`); draw();
  }

  // ---------- make it this temperature ----------
  function targetDialog() {
    const mode = modeFor(b), v = b.sci.v, F = worldFacts(b), M = F.centre?.mass || 1, hpd = +v.dayHours || 24;
    const curAvg = mode === 'free' ? c.freeBase + (+c.shiftC || 0) : averageOf(paramsFor(b)) + (+c.shiftC || 0);
    let target = Math.round(curAvg), opts = null, pick = null;
    const yearTxt = days => `${E.fmt(days, 1)} Earth days${hpd ? ` (${E.fmt(days * 24 / hpd, 1)} of its own)` : ''}`;
    openModal('<div id="tg"></div>', m => {
      m.classList.add('modal-wide');
      const root = m.querySelector('#tg');
      const paint = () => {
        root.innerHTML = `<h2>🎯 Make ${esc(b.name)} this temperature</h2>
          <p class="muted" style="margin-top:0">Planet-wide average today: <b>${curAvg.toFixed(1)} °C</b> (Earth is about 14 °C). Choose a new average and how to get there.</p>
          <div class="row" style="gap:8px;align-items:end"><label style="margin:0">New average <input type="number" id="tg-t" step="0.5" value="${target}" style="width:100px"> °C</label>
            <button id="tg-go" class="primary shrink" style="width:auto">Work it out</button></div>
          <div id="tg-opts" style="margin-top:12px">${opts === 'busy' ? '<p class="muted">Working it out…</p>' : opts ? optsHTML() : ''}</div>
          ${opts && opts !== 'busy' ? `<canvas id="tg-orbit" class="tg-orbit"></canvas>` : ''}
          <div class="modal-actions"><button data-a="close">Cancel</button>${opts && opts !== 'busy' && pick ? '<button class="primary" id="tg-apply">Apply</button>' : ''}</div>`;
        const cv = root.querySelector('#tg-orbit');
        if (cv) { const o = opts.find(x => x.key === pick); drawOrbit(cv, orbitInfo(o?.aAU ? { aAU: o.aAU, ecc: +v.ecc || 0 } : null)); }
      };
      const optsHTML = () => opts.map(o => `<label class="tg-opt ${o.disabled ? 'off' : ''}"><input type="radio" name="tg" value="${o.key}" ${pick === o.key ? 'checked' : ''} ${o.disabled ? 'disabled' : ''}>
        <div><b>${o.title}</b><div class="small">${o.body}</div>${o.note ? `<div class="small sci-warn">${o.note}</div>` : ''}</div></label>`).join('');
      const work = () => {
        target = +root.querySelector('#tg-t').value; opts = 'busy'; paint();
        setTimeout(() => {
          const out = [], diff = target - curAvg;
          if (mode === 'free') {
            out.push({ key: 'free', title: '✨ Set the average', body: `Free mode: the curve simply moves to average ${target} °C.` });
          } else {
            const A = solveFor(b, 'aAU', target), cal2 = yi.cal;
            const verNote = cal2 && cal2.version && cal2.version !== 'yours' ? ` ${esc(cal2.name || 'Its calendar')} uses its ${cal2.version === 'merged' ? 'Merged' : 'Scientific'} version, which will need updating.` : '';
            if (A.ok) {
              const ny = E.yearFromDistance(A.value, M);
              out.push({ key: 'move', aAU: A.value, title: '🪐 Move it — and the year changes with it (science)', body: `${E.fmt(+v.aAU, 3)} → <b>${E.fmt(A.value, 3)} AU</b>. Its year goes from ${yearTxt(+v.yearEarthDays)} to <b>${yearTxt(ny)}</b>, as a real orbit would.`, note: Math.abs(ny - +v.yearEarthDays) > 0.5 ? `Calendars tied to ${esc(b.name)} will drift differently.${verNote}` : '' });
              out.push({ key: 'keep', aAU: A.value, title: '🪐 Move it — but keep its year (bends physics)', body: `${E.fmt(+v.aAU, 3)} → <b>${E.fmt(A.value, 3)} AU</b>, and its year stays ${yearTxt(+v.yearEarthDays)}. Your calendar doesn’t change.`, note: `${mode === 'science' ? `${esc(b.name)} switches to 🧭 Guided so its year can be 📌 pinned.` : 'Its year is 📌 pinned.'} Physics would give a ${E.fmt(ny, 1)}-day year at that distance.` });
            } else out.push({ key: 'move', disabled: true, title: '🪐 Move it', body: `Moving it can only reach ${A.minT.toFixed(0)} °C to ${A.maxT.toFixed(0)} °C.` });
            const G = solveFor(b, 'greenhouseK', target);
            out.push(G.ok ? { key: 'air', value: G.value, title: '🌫 Keep its orbit — change the air', body: `Heat trapped by the air: +${Math.round(c.greenhouseK)} °C → <b>+${Math.round(G.value)} °C</b>. Its orbit and year stay exactly as they are.` }
              : { key: 'air', disabled: true, title: '🌫 Keep its orbit — change the air', body: `Thickening or thinning the air can only reach ${G.minT.toFixed(0)} °C to ${G.maxT.toFixed(0)} °C here.` });
            out.push({ key: 'shift', disabled: mode === 'science', title: '✏️ Just shift my curve', body: `Every day ${diff >= 0 ? '+' : ''}${diff.toFixed(1)} °C, with nothing else changed. Your own override, like the 📌 pins.`, note: mode === 'science' ? 'Not in 🔬 Science mode: switch the planet to Guided to use your own changes.' : '' });
          }
          opts = out; pick = out.find(o => !o.disabled)?.key || null; paint();
        }, 30);
      };
      root.addEventListener('click', e => {
        if (e.target.id === 'tg-go') work();
        if (e.target.dataset.a === 'close') closeModal();
        if (e.target.id === 'tg-apply') {
          const o = opts.find(x => x.key === pick); if (!o) return;
          const over = b.sci.over = b.sci.over || {};
          if (o.key === 'move') { v.aAU = o.aAU; b.sci.anchor.orbit = 'aAU'; delete over.aAU; delete over.yearEarthDays; delete over.yearLocalDays; }
          if (o.key === 'keep') { if (mode === 'science') b.sci.mode = 'guided'; v.aAU = o.aAU; b.sci.anchor.orbit = 'aAU'; over.yearEarthDays = true; over.yearLocalDays = true; }
          if (o.key === 'air') c.greenhouseK = Math.round(o.value * 10) / 10;
          if (o.key === 'shift') c.shiftC = (+c.shiftC || 0) + (target - curAvg);
          if (o.key === 'free') c.freeBase = c.freeBase + (target - curAvg);
          save(); closeModal(); toast(`${b.name} now averages about ${target} °C`); draw();
        }
      });
      root.addEventListener('change', e => { if (e.target.name === 'tg') { pick = e.target.value; paint(); } });
      root.addEventListener('keydown', e => { if (e.key === 'Enter' && e.target.id === 'tg-t') work(); });
      paint();
    });
  }

  // ---------- the globe ----------
  // the planet's whole-world map (terrain and heights), or plain ocean if it has none
  let world = null, texP = null, texFor = null, terrainNow = false;
  const terrainSig = () => { try { const td = PH.todayOn(b); return changesOn(b, td.year, td.day + 0.5).sig; } catch { return ''; } };
  const DEGR = Math.PI / 180;
  function initGlobe() {
    const cv = main.querySelector('#cl-globe'); if (!cv) return;
    const mp = worldMapOf(b);
    const place = main.querySelector('#cl-place');
    const peakIn = main.querySelector('#cl-peak');
    peakIn.onchange = () => { c.peakM = Math.max(100, +peakIn.value || 6000); save(); elev = null; globe?.redraw(); showPlace(); };
    main.querySelectorAll('[data-gm]').forEach(x => x.onclick = () => { globeMode = x.dataset.gm; draw(); });
    main.querySelector('#cl-wind')?.addEventListener('change', e => { showWind = e.target.checked; globe?.redraw(); });
    bindSlider(main, 'cl-gday', { fmt: globeMode === 'live' ? dateHourOf : dateOf, onInput: v => { globeDay = v; gPlay.d = null; rows = null; globe?.redraw(); } });
    const gsl = main.querySelector('#cl-gday');
    const tick = () => {
      if (!gsl.isConnected || !gPlay.on) { gPlay.on = false; gPlay.t = null; return; }
      const nd = ((gPlay.d ?? globeDay ?? +gsl.value) + GSPD[gPlay.i][0] / N() / 8) % 1; gsl.value = nd; gsl.dispatchEvent(new Event('input')); globeDay = gPlay.d = nd; rows = null; globe?.redraw();
      gPlay.t = setTimeout(tick, 125);
    };
    main.querySelector('.cl-gplay')?.addEventListener('click', e => {
      const a = e.target.closest('[data-gp]')?.dataset.gp; if (!a) return;
      if (a === 'play') { gPlay.on = !gPlay.on; gPlay.d = null; e.target.closest('button').textContent = gPlay.on ? '⏸' : '▶'; if (gPlay.on && !gPlay.t) tick(); }
      if (a === 'slow') gPlay.i = Math.max(0, gPlay.i - 1);
      if (a === 'fast') gPlay.i = Math.min(GSPD.length - 1, gPlay.i + 1);
      main.querySelector('#cl-gspd').textContent = GSPD[gPlay.i][1];
    });
    if (gPlay.on && gsl && !gPlay.t) tick();
    globe = createGlobe(cv, cv.parentElement, {
      size: Math.min(420, Math.max(240, (main.querySelector('.cl-globe')?.clientWidth || 600) * 0.48)), state: gstate,
      shade: withFx(globeMode === 'temp' ? shadeTemp : globeMode === 'live' ? shadeLive : (world ? null : shadeSea)),
      overlay: (ctx, project, o) => { if (globeMode === 'live') windArrows(ctx, project, o); drawOnGlobe(ctx, project, b, wxYear, (globeDay ?? (c.midsummer ?? 0.47)) * N(), N(), o); },
      lines: () => [c.lat ?? 45],
      marker: () => picked,
      onPick: (lat, lon) => { picked = { lat, lon }; gstate.spin = false; c.lat = Math.round(lat); c.lon = Math.round(lon); { const v = Math.min(1023, Math.floor((90 - lat) / 180 * 1024)), u = Math.min(2047, Math.floor((lon + 180) / 360 * 2048)); c.homeDT = +(6.5 * elevAt(v, u) / 1000).toFixed(2); c.homeRainK = +rainKAt(v, u).toFixed(3); } save(); const ls = main.querySelector('#cl-lat'); if (ls) { ls.value = c.lat; ls.dispatchEvent(new Event('input')); } chart(); drawWeather(); showPlace(); },
    });
    if (mp && texFor !== mp.id + ':' + (mp.gen?.edit || mp.image) + ':' + terrainSig()) {
      place.innerHTML = '<p class="muted small">Wrapping the world map round the globe…</p>';
      mapTexture(mp).then(async t => { if (!t) return; texP = t.tex; world = t.world; texFor = mp.id + ':' + (mp.gen?.edit || mp.image) + ':' + terrainSig(); elev = null; rkGrid = null;
        // the land as it stands today, if weather events have reshaped it
        try { const td = PH.todayOn(b), tw = await worldOn(mp, b, td.year, td.day + 0.5); if (tw) { world = tw; texP = textureFromCanvas(worldTexture(tw.data, tw.o.style, tw.o.layers)); terrainNow = true; } else terrainNow = false; } catch (e) { console.error(e); }
        globe.setTexture(texP); globe.redraw?.(); showPlace(); }).catch(() => showPlace());
    } else { if (texP) globe.setTexture(texP); showPlace(); }
  }
  const shadeSea = (v, u, col) => 0xff74502b; // deep blue when there's no map
  // height in metres at a spot on the texture, from the world map's terrain
  let elev = null;
  function elevAt(v, u) {
    if (!world) return 0;
    const d = world.data;
    if (!elev) {
      elev = elevations(world, c.peakM || 6000);
    }
    const gx = Math.min(d.GW - 1, Math.floor(u / 2048 * d.GW)), gy = Math.min(d.GH - 1, Math.floor(v / 1024 * d.GH));
    return elev[gy * d.GW + gx];
  }
  // temperature on the chosen day by latitude (every 2°), then colder with height
  let rows = null;
  function rowTemps() {
    if (rows) return rows;
    const k = Math.min(359, Math.floor((globeDay ?? (c.midsummer ?? 0.47)) * 360)), out = new Float32Array(91);
    for (let i = 0; i <= 90; i++) { const cu = curves(b, -90 + i * 2); out[i] = (cu.hi[k] + cu.lo[k]) / 2; }
    return (rows = out);
  }
  const ramp = T => { const st = [[-40, [70, 90, 200]], [-15, [120, 170, 240]], [0, [235, 245, 255]], [12, [120, 200, 120]], [24, [240, 200, 80]], [36, [230, 110, 50]], [50, [170, 30, 40]]];
    if (T <= st[0][0]) return st[0][1]; for (let i = 1; i < st.length; i++) if (T <= st[i][0]) { const f = (T - st[i - 1][0]) / (st[i][0] - st[i - 1][0]), a = st[i - 1][1], z = st[i][1]; return a.map((x, j) => x + (z[j] - x) * f); } return st[st.length - 1][1]; };
  function shadeTemp(v, u, col) {
    const R = rowTemps(), lat = 90 - (v + 0.5) / 1024 * 180, f = (lat + 90) / 2, i = Math.min(89, Math.floor(f));
    const T = R[i] + (R[i + 1] - R[i]) * (f - i) - 6.5 * elevAt(v, u) / 1000;
    const [r, g, bb] = ramp(T), base = world || texP ? 0.28 : 0;
    const cr = col & 255, cg = (col >> 8) & 255, cb = (col >> 16) & 255;
    return (255 << 24) | ((cb * base + bb * (1 - base)) << 16) | ((cg * base + g * (1 - base)) << 8) | (cr * base + r * (1 - base));
  }
  // rain at a spot on the globe: the latitude's rainfall, with the world map's rain shadows when there is one
  function placeRain(lat, v, u) {
    const base = rainProfile(b, lat).year * N();
    if (!world) return base;
    try { const info = { b, whole: true, latN: 90, latS: -90, peakM: c.peakM || 6000 }, d = world.data, r = mapRainOf(info, world), gi = Math.min(d.GH - 1, Math.floor(v / 1024 * d.GH)) * d.GW + Math.min(d.GW - 1, Math.floor(u / 2048 * d.GW)); return r[gi] * N() / 365; } catch { return base; }
  }
  // ---------- what weather events have left on the land, drawn over any globe mode ----------
  const FXW = 512, FXH = 256; let fxGrid = null, fxKey = '';
  function fxNow() {
    const t = (globeDay ?? (c.midsummer ?? 0.47)) * N(), key = `${wxYear}:${Math.floor(t * 4)}`;
    if (fxGrid !== null && fxKey === key) return fxGrid;
    const evs = PH.forBody(b).filter(p => p.cons?.on);
    fxGrid = evs.length ? paintFx(b, evs, wxYear, t, { latN: 90, latS: -90, lonW: -180, lonE: 180 }, FXW, FXH, { world, yearLen: N(), pathPoint: PH.pathPoint, elapsed: PH.elapsed, skip: terrainNow ? (e, cc) => terrainShapes(e, cc) && !['burn', 'blowdown', 'dead'].includes(e.kind) : null }) || false : false;
    fxKey = key; return fxGrid;
  }
  const withFx = base => (v, u, col) => {
    let c2 = base ? base(v, u, col) : col; const g = fxNow(); if (!g) return c2;
    const i = (Math.min(FXH - 1, Math.floor(v / 1024 * FXH)) * FXW + Math.min(FXW - 1, Math.floor(u / 2048 * FXW))) * 4, a = g[i + 3] / 255; if (a <= 0) return c2;
    const r = (c2 & 255) * (1 - a) + g[i] * a, gg = ((c2 >> 8) & 255) * (1 - a) + g[i + 1] * a, bb = ((c2 >> 16) & 255) * (1 - a) + g[i + 2] * a;
    return (255 << 24) | (Math.round(bb) << 16) | (Math.round(gg) << 8) | Math.round(r);
  };
  // ---------- live weather on the globe ----------
  // the weather field sampled on a coarse grid for the moment shown, then read per pixel
  const GW_ = 192, GH_ = 96; let wxGrid = null, wxGridT = null, rkGrid = null;
  function rainKAt(v, u) {
    if (!world) return 1;
    if (!rkGrid) { try { const d = world.data, r = mapRainOf({ b, whole: true, latN: 90, latS: -90, peakM: c.peakM || 6000 }, world); rkGrid = new Float32Array(d.GW * d.GH); for (let y = 0; y < d.GH; y++) { const lat = 90 - (y + 0.5) / d.GH * 180, base = Math.max(1, rainProfile(b, lat).year * 365); for (let x = 0; x < d.GW; x++) rkGrid[y * d.GW + x] = Math.max(0.15, Math.min(3, r[y * d.GW + x] / base)); } } catch { rkGrid = new Float32Array(1).fill(1); } }
    if (rkGrid.length === 1) return 1;
    const d = world.data, gi = Math.min(d.GH - 1, Math.floor(v / 1024 * d.GH)) * d.GW + Math.min(d.GW - 1, Math.floor(u / 2048 * d.GW)); return rkGrid[gi];
  }
  function liveGrid() {
    const t = (globeDay ?? (c.midsummer ?? 0.47)) * N();
    if (wxGrid && Math.abs(wxGridT - t) < 1e-6) return wxGrid;
    const F = fieldOf(b, wxYear), g = { cloud: new Float32Array(GW_ * GH_), wet: new Float32Array(GW_ * GH_), T: new Float32Array(GW_ * GH_), tk: new Float32Array(GW_ * GH_), tc: new Int32Array(GW_ * GH_) }, evs = eventsAt(b, wxYear, t, N()), cf = consFn(b, wxYear, t, N());
    for (let y = 0; y < GH_; y++) { const lat = 90 - (y + 0.5) / GH_ * 180, v = Math.floor((y + 0.5) / GH_ * 1024);
      for (let x = 0; x < GW_; x++) { const lon = (x + 0.5) / GW_ * 360 - 180, u = Math.floor((x + 0.5) / GW_ * 2048);
        const w = weatherAt(F, lat, lon, t, { dT: 6.5 * elevAt(v, u) / 1000, rainK: rainKAt(v, u), events: evs, cons: cf }), i = y * GW_ + x;
        g.cloud[i] = w.cloud; g.wet[i] = w.wet ? Math.min(1.6, w.inten) : -1; g.T[i] = (w.hi + w.lo) / 2; if (w.tint) { g.tk[i] = w.tintK; g.tc[i] = (w.tint[0] << 16) | (w.tint[1] << 8) | w.tint[2]; } } }
    wxGrid = g; wxGridT = t; return g;
  }
  const mix = (a, b2, f) => a + (b2 - a) * f;
  function shadeLive(v, u, col) {
    const g = liveGrid(), fx = (u + 0.5) / 2048 * GW_ - 0.5, fy = (v + 0.5) / 1024 * GH_ - 0.5;
    const x0 = ((Math.floor(fx) % GW_) + GW_) % GW_, x1 = (x0 + 1) % GW_, y0 = Math.max(0, Math.min(GH_ - 1, Math.floor(fy))), y1 = Math.min(GH_ - 1, y0 + 1), ax = fx - Math.floor(fx), ay = Math.max(0, Math.min(1, fy - y0));
    const bil = arr => mix(mix(arr[y0 * GW_ + x0], arr[y0 * GW_ + x1], ax), mix(arr[y1 * GW_ + x0], arr[y1 * GW_ + x1], ax), ay);
    const cl = bil(g.cloud), wet = bil(g.wet), T = bil(g.T) - 6.5 * elevAt(v, u) / 1000 * 0; // grid already includes height
    let r = col & 255, gg = (col >> 8) & 255, bb = (col >> 16) & 255;
    const sea = world ? world.data.isOcean[Math.min(world.data.GH - 1, Math.floor(v / 1024 * world.data.GH)) * world.data.GW + Math.min(world.data.GW - 1, Math.floor(u / 2048 * world.data.GW))] : true;
    // a light wash of the temperature so warm and cold still read
    const [tr, tg, tb] = ramp(T); r = mix(r, tr, 0.22); gg = mix(gg, tg, 0.22); bb = mix(bb, tb, 0.22);
    // lying snow on land and sea ice
    if (!sea && T < -0.5) { const k = Math.min(1, (-0.5 - T) / 4) * 0.85; r = mix(r, 248, k); gg = mix(gg, 250, k); bb = mix(bb, 255, k); }
    if (sea && T < -3) { const k = Math.min(1, (-3 - T) / 5) * 0.8; r = mix(r, 205, k); gg = mix(gg, 230, k); bb = mix(bb, 242, k); }
    // clouds, then rain, snow or storm under them
    const ck = Math.pow(Math.max(0, cl), 1.6) * 0.72; r = mix(r, 244, ck); gg = mix(gg, 246, ck); bb = mix(bb, 250, ck);
    if (wet > 0) { const k = Math.min(1, wet / 1.2), snow = T < 0.5;
      const [wr, wg, wb] = snow ? [255, 255, 255] : wet > 1.1 && T > 18 ? [61, 70, 96] : [93, 127, 184]; const kk = 0.25 + 0.5 * k; r = mix(r, wr, kk); gg = mix(gg, wg, kk); bb = mix(bb, wb, kk); }
    // fantasy weather tints its area (nearest cell, so the colour stays clean)
    { const ni = Math.max(0, Math.min(GH_ - 1, Math.round(fy))) * GW_ + (((Math.round(fx) % GW_) + GW_) % GW_), tk = bil(g.tk); if (tk > 0.01 && g.tc[ni]) { const tc = g.tc[ni]; r = mix(r, (tc >> 16) & 255, tk); gg = mix(gg, (tc >> 8) & 255, tk); bb = mix(bb, tc & 255, tk); } }
    return (255 << 24) | (Math.round(bb) << 16) | (Math.round(gg) << 8) | Math.round(r);
  }
  // prevailing winds: trades towards the equator from the east, westerlies, polar easterlies
  function windArrows(ctx, project, { S }) {
    if (!showWind) return;
    ctx.save(); ctx.strokeStyle = 'rgba(255,255,255,.75)'; ctx.fillStyle = 'rgba(255,255,255,.75)'; ctx.lineWidth = Math.max(1, S / 380);
    for (let lat = -75; lat <= 75; lat += 15) for (let lon = -180; lon < 180; lon += 20) {
      const a = Math.abs(lat), ns = lat >= 0 ? 1 : -1, east = a < 30 ? -1 : a < 62 ? 1 : -1, merid = a < 30 ? -0.45 * ns : a < 62 ? 0.3 * ns : -0.3 * ns;
      const p = project(lat, lon), q = project(lat + merid * 6, lon + east * 8 / Math.max(0.3, Math.cos(lat * Math.PI / 180)));
      if (!p || !q) continue;
      const dx = q.x - p.x, dy = q.y - p.y, L = Math.hypot(dx, dy) || 1, k = S / 32 / L;
      const ex = p.x + dx * k, ey = p.y + dy * k; ctx.beginPath(); ctx.moveTo(p.x, p.y); ctx.lineTo(ex, ey); ctx.stroke();
      const ang = Math.atan2(ey - p.y, ex - p.x), h = S / 110; ctx.beginPath(); ctx.moveTo(ex, ey); ctx.lineTo(ex - h * Math.cos(ang - 0.5), ey - h * Math.sin(ang - 0.5)); ctx.lineTo(ex - h * Math.cos(ang + 0.5), ey - h * Math.sin(ang + 0.5)); ctx.closePath(); ctx.fill();
    }
    ctx.restore();
  }
  function showPlace() {
    const box = main.querySelector('#cl-place'); if (!box) return;
    const mp = worldMapOf(b);
    if (!picked) {
      box.innerHTML = `<p><b>Click anywhere on the globe</b> to see that place’s year: its height, temperatures and weather. The dotted line is the latitude the chart above is showing.</p>
        ${mp ? `<p class="muted small">Wrapped from <a href="#/map/${mp.id}">${esc(mp.name)}</a>${world ? '' : ' (a picture, so heights aren’t known)'}. <button class="small" id="cl-bigglobe">🌐 Full-size globe</button></p>` : `<p class="muted small">${esc(b.name)} has no whole-world map yet, so the globe is plain ocean. Make one in the <a href="#/generate">Map generator</a> (Map size: Whole world) and link it to ${esc(b.name)}, and its land, mountains and heights appear here.</p>`}`;
      box.querySelector('#cl-bigglobe')?.addEventListener('click', () => openMapGlobe(mp));
      return;
    }
    const { lat, lon } = picked, v = Math.min(1023, Math.floor((90 - lat) / 180 * 1024)), u = Math.min(2047, Math.floor((lon + 180) / 360 * 2048));
    const h = elevAt(v, u), dT = 6.5 * h / 1000;
    let what = '';
    if (world) { const d = world.data, gi = Math.min(d.GH - 1, Math.floor(v / 1024 * d.GH)) * d.GW + Math.min(d.GW - 1, Math.floor(u / 2048 * d.GW)); what = d.isOcean[gi] ? 'Open sea' : d.lake?.[gi] ? 'Lake' : (BIOME_LABELS.find(([k]) => k === d.biome[gi])?.[1] || 'Land'); }
    const cu = curves(b, lat), hi = Math.max(...cu.hi) - dT, lo = Math.min(...cu.lo) - dT;
    const yr = weatherYear(b, wxYear, { lat, lon, dT, rainK: rainKAt(v, u) }), seasons = seasonsOf(b);
    const per = seasons.map(s => { const ds = yr.filter(d => d.season?.name === s.name); if (!ds.length) return ''; const wet = ds.filter(d => d.wet).length, snow = ds.filter(d => d.type === 'snow' || d.type === 'sleet').length;
      return `<li style="--tc:${esc(s.color)}"><b>${esc(s.name)}</b>: ${Math.round(ds.reduce((a, d) => a + d.lo, 0) / ds.length)}° to ${Math.round(ds.reduce((a, d) => a + d.hi, 0) / ds.length)}°, ${wet} wet day${wet === 1 ? '' : 's'}${snow ? ` (${snow} of snow or sleet)` : ''}</li>`; }).join('');
    box.innerHTML = `<h4 style="margin:0 0 4px">${Math.abs(lat).toFixed(1)}° ${lat >= 0 ? 'N' : 'S'}, ${Math.abs(lon).toFixed(1)}° ${lon >= 0 ? 'E' : 'W'}</h4>
      <p style="margin:0 0 6px">${what ? `<b>${esc(what)}</b> · ` : ''}${world ? `${Math.round(h).toLocaleString()} m up${h > 50 ? ` (${dT.toFixed(1)} °C colder than sea level)` : ''}` : 'height unknown'}</p>
      <p style="margin:0 0 6px">🌧 About <b>${Math.round(placeRain(lat, v, u)).toLocaleString()} mm</b> of rain a year (${rainWords(placeRain(lat, v, u) * 365 / N())}).</p>
      <p style="margin:0 0 6px">Through the year: <b>${lo.toFixed(0)} °C</b> on the coldest nights to <b>${hi.toFixed(0)} °C</b> on the hottest days.</p>
      <ul class="cl-place-seasons">${per}</ul>
      <p class="muted small" style="margin:6px 0 0">The chart above now shows this latitude. Heights come from the world map, scaled so its highest peak is ${(c.peakM || 6000).toLocaleString()} m.</p>
      <div class="row" style="gap:6px;margin-top:6px"><button class="small" id="cl-unpick">Clear</button><button class="small primary" id="cl-evhere">⚡ Weather event here</button></div>`;
    box.querySelector('#cl-evhere').onclick = () => eventDialog(b, null, { at: { lat, lon, year: wxYear, day: (globeDay ?? 0) * N() }, onDone: () => { wxGrid = null; draw(); } });
    box.querySelector('#cl-unpick').onclick = () => { picked = null; globe?.redraw(); showPlace(); };
  }

  draw();
  return () => window.removeEventListener('resize', onResize);
}
