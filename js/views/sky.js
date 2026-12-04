// ✨ The night sky: the dome overhead from any latitude, day and hour, and the star chart where you place the background
// stars and draw constellations for each culture.
import { W, save, uid, dayIndex, daysBeforeYear, fromDayIndex, convertDate, formatDate, getEntry } from '../store.js';
import { esc, md, toast, openModal, closeModal, confirmDialog, sliderHTML, bindSlider, tipHTML, bindTips } from '../util.js';
import { worldsWithClimate, yearInfo, worldMapOf } from '../science/climateData.js';
import { mapTexture } from './globe.js';
import { scienceDialog, calendarFor } from '../science/panel.js';
import { magWords } from '../science/space.js';
import { skyData, skySet, isFreeSky, skyAt, poleStars, riseSet, bestSeason, zodiac, starName, fromAltAz, eclOf, eqOf, fixedStars, systemOf } from '../science/sky.js';
import { cultureList } from './cultures.js';

const D = Math.PI / 180;
const COLOURS = ['#ffffff', '#fff1d6', '#ffd39a', '#ffb27a', '#d4e2ff', '#aecbff'];

export function render(main, id, cultureArg) {
  const all = worldsWithClimate();
  if (!all.length) { main.innerHTML = `<div class="page-head"><h1>✨ The night sky</h1></div><div class="empty"><div class="big">✨</div><p>The sky is seen from a world. Add one in the <a href="#/cosmos">Cosmos</a> first.</p></div>`; return; }
  const b = all.find(x => x.id === id) || all[0], w = W(), cz = skyData(), cal = calendarFor(b), yi = yearInfo(b), set = skySet(b);
  if (cultureArg && getEntry(cultureArg)) set.culture = cultureArg;
  const dayH = b.sci.v.locked ? 24 : (+b.sci.v.dayHours || 24);
  // start at today in-world, just after dusk
  const today = (() => { if (!cal) return { year: 1, doy: 0 }; const cur = cal.id === 'main' ? w.calendar.current : convertDate(w.calendar.current, 'main', cal); const n = dayIndex(cur, cal); return { year: +cur.year, doy: n - daysBeforeYear(cal, +cur.year) }; })();
  const st = { year: today.year, doy: today.doy, hr: 0.9, view: 'dome', tool: 'select', conId: '', sel: null, playing: false, speed: 'hours', lines: true, labels: true, grid: false };
  const N = () => yi.len(st.year);
  const dateLabel = () => cal ? formatDate(fromDayIndex(daysBeforeYear(cal, st.year) + Math.floor(st.doy), cal), false, cal) : `Day ${Math.floor(st.doy) + 1}`;
  const doyLabel = d => { if (!cal) return `day ${Math.floor(d) + 1}`; const x = fromDayIndex(daysBeforeYear(cal, st.year) + Math.floor(d), cal); return `${x.day} ${cal.months[x.month]?.name || ''}`; };
  const hrLabel = hr => { const h = ((hr % 1) + 1) % 1 * dayH, hh = Math.floor(h), mm = Math.round((h - hh) * 60) % 60; return `${hh}:${String(mm).padStart(2, '0')}`; };
  const free = isFreeSky(b), cult = () => set.culture || '';
  let raf = 0, ctx = null, hit = [];

  const draw = () => {
    const cultures = cultureList(), cons = cz.constellations.filter(k => !cult() || k.cultureId === cult());
    main.innerHTML = `
      <div class="page-head"><h1>✨ The night sky</h1>
        <select id="sk-world" style="width:auto">${all.map(x => `<option value="${x.id}" ${x === b ? 'selected' : ''}>${esc(x.name)}</option>`).join('')}</select>
        <select id="sk-cult" style="width:auto" title="Whose star names and constellations to show"><option value="">All cultures</option>${cultures.map(c => `<option value="${c.id}" ${cult() === c.id ? 'selected' : ''}>🎭 ${esc(c.name)}</option>`).join('')}</select>
        <span style="flex:1"></span><a class="btn" href="#/cosmos">← Cosmos</a><a class="btn" href="#/climate/${b.id}">🌡 Climate</a><a class="btn" href="#/tides/${b.id}">🌊 Tides</a><button id="sk-sci">🔭 Science</button><button class="icon" data-tip-show="sky">?</button></div>
      ${tipHTML('sky', 'Reading the sky', `<p>The <b>dome</b> is the whole sky above one place: the centre is straight up, the rim is the horizon, north at the top and east on the left, as if you lay on your back looking up. Change the day, the hour and the latitude, or press ▶ to watch it turn.</p><p>The <b>star chart</b> is shared by every world in your cosmos. Place background stars on it, and draw constellations for each culture. Your real star systems sit on it by their true directions, so a sun next door can be a bright star in someone else’s sky.</p><p>${esc(b.name)}’s axis tilt decides which star sits over its pole, which never set and which never rise. The sun’s yearly path through the constellations becomes the zodiac.</p>`)}
      ${st.view === 'dome' && b.sci.v.locked && !free ? `<p class="sci-warn">${esc(b.name)} is tidally locked: its sun never moves in its sky. The hour slider becomes <i>where on the planet you stand</i> — noon on the day side, midnight on the night side, where the stars are always out.</p>` : ''}
      <section class="card sk-main">
        <div class="row" style="gap:8px;align-items:center;flex-wrap:wrap">
          <div class="seg small shrink" style="width:auto"><button data-view="dome" class="${st.view === 'dome' ? 'on' : ''}">🔭 From the ground</button><button data-view="chart" class="${st.view === 'chart' ? 'on' : ''}">🗺 Star chart</button></div>
          ${st.view === 'chart' ? `<div class="seg small shrink" style="width:auto" title="What a click does"><button data-tool="select" class="${st.tool === 'select' ? 'on' : ''}" title="Click to see a star, drag to move it">👆 Select & move</button><button data-tool="add" class="${st.tool === 'add' ? 'on' : ''}">＋ Star</button><button data-tool="draw" class="${st.tool === 'draw' ? 'on' : ''}" title="Click two stars to join or unjoin them">✏ Draw lines</button></div>
            ${st.tool === 'draw' ? `<select id="sk-con" style="width:auto">${cons.map(k => `<option value="${k.id}" ${st.conId === k.id ? 'selected' : ''}>${esc(k.name)}</option>`).join('')}<option value="__new">＋ New constellation…</option></select>` : ''}` : ''}
          <span style="flex:1"></span>
          <label class="row shrink" style="margin:0;gap:4px;font-weight:400"><input type="checkbox" id="sk-lines" ${st.lines ? 'checked' : ''} style="width:auto"> Lines</label>
          <label class="row shrink" style="margin:0;gap:4px;font-weight:400"><input type="checkbox" id="sk-labels" ${st.labels ? 'checked' : ''} style="width:auto"> Names</label>
          <label class="row shrink" style="margin:0;gap:4px;font-weight:400"><input type="checkbox" id="sk-grid" ${st.grid ? 'checked' : ''} style="width:auto"> Grid</label>
          <button class="small shrink" id="sk-obs" title="Add a star from where someone saw it">📍 From an observation</button></div>
        <div class="sk-wrap"><div class="sk-stage"><canvas id="sk-cv"></canvas><div class="tl-tip hidden" id="sk-tip"></div></div><aside class="sk-side" id="sk-side"></aside></div>
        <div class="sk-time">
          <button class="icon shrink" id="sk-play" title="Play">${st.playing ? '⏸' : '▶'}</button>
          <div class="seg small shrink" style="width:auto"><button data-speed="hours" class="${st.speed === 'hours' ? 'on' : ''}" title="Watch one night">Hours</button><button data-speed="days" class="${st.speed === 'days' ? 'on' : ''}" title="The same hour, day after day">Days</button></div>
          <div class="sk-sl">${sliderHTML({ id: 'sk-doy', label: 'Day of the year', min: 0, max: N() - 1, step: 1, value: Math.floor(st.doy), fmt: () => dateLabel() })}</div>
          <div class="sk-sl">${sliderHTML({ id: 'sk-hr', label: b.sci.v.locked && !free ? 'Where you stand' : 'Time of day', min: 0, max: 0.999, step: 0.001, value: st.hr, fmt: v => b.sci.v.locked && !free ? (Math.abs(v - 0.5) < 0.25 ? 'Day side' : 'Night side') : hrLabel(v) })}</div>
          <div class="sk-sl">${free ? sliderHTML({ id: 'sk-pole', label: 'How high the sky’s pole stands', min: -90, max: 90, step: 1, value: +set.poleAlt, fmt: v => `${v}°` })
            : sliderHTML({ id: 'sk-lat', label: 'Latitude', min: -90, max: 90, step: 1, value: +set.lat, fmt: v => `${Math.abs(v)}° ${v >= 0 ? 'N' : 'S'}` }) + `<button class="small" id="sk-mappick" title="Click a spot on ${esc(b.name)}’s world map to stand there">🗺 Pick on the map</button>`}</div>
        </div>
      </section>
      <div class="sk-cols">
        <section class="card" id="sk-pole-card"></section>
        <section class="card"><h3>♈ The zodiac</h3><div id="sk-zod"></div></section>
        <section class="card"><h3>✦ Constellations ${cult() ? `of ${esc(getEntry(cult())?.name || '')}` : ''}</h3>
          ${cons.length ? `<ul class="sk-cons">${cons.map(k => `<li><div><b>${esc(k.name)}</b>${k.cultureId ? ` <span class="muted small">· 🎭 ${esc(getEntry(k.cultureId)?.name || '?')}</span>` : ''} <span class="muted small">· ${(k.lines || []).length} line${(k.lines || []).length === 1 ? '' : 's'}</span>${k.notes ? `<div class="prose small">${md(k.notes.slice(0, 240))}</div>` : ''}</div>
            <div class="row shrink" style="gap:4px"><button class="small" data-con-draw="${k.id}">✏ Draw</button><button class="small" data-con-edit="${k.id}">✎</button></div></li>`).join('')}</ul>` : '<p class="muted small">None yet. Open the 🗺 Star chart, add some stars, then choose ✏ Draw lines.</p>'}
          <button class="small" id="sk-newcon">＋ Constellation</button></section>
        <section class="card"><h3>⚙ This sky</h3>
          ${free ? `<p class="muted small" style="margin-top:0">${esc(b.name)} is set to Free, so its sky follows your rules, not an orbit.</p>
            ${sliderHTML({ id: 'sk-turn', label: 'The stars turn once every', min: 1, max: 240, step: 1, value: +set.turnHours, fmt: v => `${v} hours` })}
            ${sliderHTML({ id: 'sk-swing', label: 'How far the sun swings north and south over the year', min: 0, max: 80, step: 1, value: +set.sunSwing, fmt: v => `${v}°` })}
            <label class="row" style="gap:6px;font-weight:400"><input type="checkbox" id="sk-still" ${set.still ? 'checked' : ''} style="width:auto"> The stars never move (a painted dome, a fixed firmament)</label>`
            : `<p class="muted small" style="margin-top:0">Tilt ${+b.sci.v.tiltDeg || 0}° — change it in 🔭 Science. Below: which way the tilt leans against the background stars, which decides the pole star and the zodiac.</p>`}
          ${sliderHTML({ id: 'sk-eq', label: 'Which way the axis leans (against the star chart)', min: 0, max: 359, step: 1, value: +set.equinoxLon || 0, fmt: v => `${v}°` })}
          <p class="muted small">Stars on the chart: ${cz.skyStars.length} · star systems: ${fixedStars(b).filter(o => o.kind === 'system').length}</p></section>
      </div>`;
    bindTips(main);
    wire(); refresh();
  };

  // ---------- recompute and redraw the canvas and the side cards ----------
  const refresh = (light) => {
    ctx = skyAt(b, { year: st.year, doy: Math.floor(st.doy), hr: st.hr });
    if (st.view === 'dome') drawDome(); else drawChart();
    if (!light) { drawSide(); drawPole(); drawZodiac(); }
  };
  const sizeCanvas = (cv, h) => { const wrap = cv.parentElement, Wd = wrap.clientWidth, dpr = devicePixelRatio || 1; cv.width = Wd * dpr; cv.height = h * dpr; cv.style.width = Wd + 'px'; cv.style.height = h + 'px'; const c = cv.getContext('2d'); c.setTransform(dpr, 0, 0, dpr, 0, 0); c.lineJoin = 'round'; return { c, Wd }; };
  const starR = m => Math.max(0.7, Math.min(5, 3.4 - 0.55 * m));
  const objsById = () => Object.fromEntries(ctx.objs.map(o => [o.id, o]));

  function drawDome() {
    const cv = main.querySelector('#sk-cv'); const { c, Wd } = sizeCanvas(cv, Math.min(620, Math.max(360, main.querySelector('.sk-stage').clientWidth * 0.75)));
    const H = cv.clientHeight, R = Math.min(Wd, H) / 2 - 30, cx = Wd / 2, cy = H / 2, dark = ctx.dark;
    const P = (alt, az) => { const r = R * (1 - alt / (Math.PI / 2)); return [cx - r * Math.sin(az), cy - r * Math.cos(az)]; };
    c.fillStyle = '#0a0c14'; c.fillRect(0, 0, Wd, H);
    const g = c.createRadialGradient(cx, cy, 0, cx, cy, R);
    const day = 1 - dark, mix = (a, b2, t) => a.map((v, i) => Math.round(v + (b2[i] - v) * t));
    const top = mix([8, 10, 26], [70, 130, 210], day), rim = mix([20, 22, 44], [160, 200, 240], day);
    g.addColorStop(0, `rgb(${top})`); g.addColorStop(1, `rgb(${rim})`); c.fillStyle = g; c.beginPath(); c.arc(cx, cy, R, 0, Math.PI * 2); c.fill();
    c.save(); c.beginPath(); c.arc(cx, cy, R, 0, Math.PI * 2); c.clip();
    if (st.grid) { c.strokeStyle = 'rgba(160,190,255,.18)'; c.lineWidth = 1; for (const a of [30, 60]) { c.beginPath(); c.arc(cx, cy, R * (1 - a / 90), 0, Math.PI * 2); c.stroke(); }
      // the sky's equator and the sun's path
      const path = (fn, col) => { c.strokeStyle = col; c.beginPath(); let on = false; for (let k = 0; k <= 180; k++) { const q = fn(k / 180 * Math.PI * 2); if (q.alt < -0.02) { on = false; continue; } const [x, y] = P(q.alt, q.az); if (on) c.lineTo(x, y); else c.moveTo(x, y); on = true; } c.stroke(); };
      path(ra => altAzAt(ra, 0), 'rgba(120,200,255,.35)');
      path(l => { const e = eqOf(l, 0, ctx.eps); return altAzAt(e.ra, e.dec); }, 'rgba(255,210,120,.4)'); }
    hit = [];
    const lim = -4 + 10 * dark; // faintest star you can see
    const byId = objsById();
    if (st.lines) { c.lineWidth = 1.2; for (const k of cz.constellations) { if (cult() && k.cultureId !== cult()) continue; c.strokeStyle = `rgba(150,190,255,${0.15 + 0.45 * dark})`;
      for (const [a, z] of k.lines || []) { const p = byId[a], q = byId[z]; if (!p || !q || (p.alt < -0.1 && q.alt < -0.1)) continue; const [x1, y1] = P(p.alt, p.az), [x2, y2] = P(q.alt, q.az); if (Math.hypot(x2 - x1, y2 - y1) > R) continue; c.beginPath(); c.moveTo(x1, y1); c.lineTo(x2, y2); c.stroke(); }
      if (st.labels && dark > 0.3) { const pts = [...new Set((k.lines || []).flat())].map(i => byId[i]).filter(o => o && o.alt > 0); if (pts.length) { const x = pts.reduce((s, o) => s + P(o.alt, o.az)[0], 0) / pts.length, y = pts.reduce((s, o) => s + P(o.alt, o.az)[1], 0) / pts.length; c.font = 'italic 600 12px "Cormorant Garamond", Georgia, serif'; c.fillStyle = 'rgba(190,210,255,.75)'; c.textAlign = 'center'; c.fillText(k.name, x, y - 10); } } } }
    for (const o of ctx.objs) {
      if (o.alt < -0.01) continue;
      const [x, y] = P(o.alt, o.az);
      if (o.kind === 'sun') { const r = 9, gg = c.createRadialGradient(x, y, 0, x, y, r * 4); gg.addColorStop(0, o.color); gg.addColorStop(0.25, o.color + 'cc'); gg.addColorStop(1, o.color + '00'); c.fillStyle = gg; c.beginPath(); c.arc(x, y, r * 4, 0, 7); c.fill(); c.fillStyle = '#fffbe8'; c.beginPath(); c.arc(x, y, r, 0, 7); c.fill(); }
      else if (o.kind === 'moon') { const r = Math.max(5, Math.min(14, (o.deg || 0.5) * 12)); c.fillStyle = '#2a2d3a'; c.beginPath(); c.arc(x, y, r, 0, 7); c.fill(); c.fillStyle = '#f2eedc'; c.globalAlpha = 0.25 + 0.75 * o.lit; c.beginPath(); c.arc(x, y, r, 0, 7); c.fill(); c.globalAlpha = 1; c.font = `${r * 1.6}px serif`; c.textAlign = 'center'; c.textBaseline = 'middle'; c.fillText(o.icon, x, y + 1); c.textBaseline = 'alphabetic'; }
      else { if (o.mag > lim) continue; const r = starR(o.mag); c.fillStyle = o.color; c.globalAlpha = Math.min(1, 0.4 + 0.6 * dark + (o.kind === 'planet' ? 0.3 : 0)); c.beginPath(); c.arc(x, y, r, 0, 7); c.fill();
        if (o.kind === 'system') { c.strokeStyle = o.color; c.globalAlpha *= 0.6; c.beginPath(); c.arc(x, y, r + 3, 0, 7); c.stroke(); }
        c.globalAlpha = 1; }
      if (st.labels && (o.kind !== 'star' || o.mag < 2.2 || st.sel === o.id)) { c.font = '600 11px Inter, sans-serif'; c.textAlign = 'left'; c.fillStyle = o.kind === 'star' ? 'rgba(220,230,255,.75)' : '#ffe6a8'; c.fillText(starName(o, cult()), x + 7, y - 5); }
      if (st.sel === o.id) { c.strokeStyle = '#ffd27a'; c.lineWidth = 1.5; c.beginPath(); c.arc(x, y, 10, 0, 7); c.stroke(); }
      hit.push({ x, y, o });
    }
    c.restore();
    // horizon ring and compass
    c.strokeStyle = 'rgba(200,210,240,.6)'; c.lineWidth = 2; c.beginPath(); c.arc(cx, cy, R, 0, Math.PI * 2); c.stroke();
    c.font = '700 13px Inter, sans-serif'; c.fillStyle = '#e8ecff'; c.textAlign = 'center'; c.textBaseline = 'middle';
    [['N', 0], ['E', 90], ['S', 180], ['W', 270]].forEach(([t, a]) => { const x = cx - (R + 15) * Math.sin(a * D), y = cy - (R + 15) * Math.cos(a * D); c.fillText(t, x, y); }); c.textBaseline = 'alphabetic';
    c.font = '11px Inter, sans-serif'; c.textAlign = 'left'; c.fillStyle = 'rgba(220,230,255,.7)';
    c.fillText(`${dateLabel()} · ${b.sci.v.locked && !free ? '' : hrLabel(st.hr) + ' · '}${ctx.sunAlt > 0 ? 'day' : ctx.dark < 1 ? 'twilight' : 'night'}`, 10, H - 10);
  }
  const altAzAt = (ra, dec) => { const H = ctx.lst - ra, L = ctx.lat; const alt = Math.asin(Math.sin(L) * Math.sin(dec) + Math.cos(L) * Math.cos(dec) * Math.cos(H)); const az = Math.atan2(-Math.cos(dec) * Math.sin(H), Math.sin(dec) * Math.cos(L) - Math.cos(dec) * Math.sin(L) * Math.cos(H)); return { alt, az }; };

  // ---------- the chart: cosmos longitude across, latitude up ----------
  let chart = null;
  function drawChart() {
    const cv = main.querySelector('#sk-cv'), stage = main.querySelector('.sk-stage'); const { c, Wd } = sizeCanvas(cv, Math.round(stage.clientWidth / 2) + 24);
    const H = cv.clientHeight, pad = 12, CW = Wd - pad * 2, CH = H - pad * 2 - 12;
    const X = lon => pad + (((lon / D) % 360 + 360) % 360) / 360 * CW, Y = lat => pad + (90 - lat / D) / 180 * CH;
    chart = { X, Y, pad, CW, CH, inv: (x, y) => ({ lon: (x - pad) / CW * 360, lat: 90 - (y - pad) / CH * 180 }) };
    c.fillStyle = '#0b0e1a'; c.fillRect(0, 0, Wd, H);
    c.strokeStyle = 'rgba(160,190,255,.12)'; c.lineWidth = 1;
    for (let l = 0; l <= 360; l += 30) { c.beginPath(); c.moveTo(X(l * D) || pad, pad); c.lineTo(X(l * D) || pad, pad + CH); c.stroke(); }
    for (let a = -60; a <= 60; a += 30) { c.beginPath(); c.moveTo(pad, Y(a * D)); c.lineTo(pad + CW, Y(a * D)); c.stroke(); }
    // the sun's path (the plane of the orbits) and this world's sky equator
    c.strokeStyle = 'rgba(255,210,120,.5)'; c.setLineDash([6, 4]); c.beginPath(); c.moveTo(pad, Y(0)); c.lineTo(pad + CW, Y(0)); c.stroke(); c.setLineDash([]);
    c.strokeStyle = 'rgba(120,200,255,.45)'; c.beginPath(); let px = null;
    for (let k = 0; k <= 360; k++) { const e = eclOf(k * D, 0, ctx.eps), x = X(e.lam + ctx.lam0), y = Y(e.bet); if (px != null && Math.abs(x - px) < CW / 2) c.lineTo(x, y); else c.moveTo(x, y); px = x; } c.stroke();
    const pole = eclOf(0, Math.PI / 2 - 1e-4, ctx.eps), spole = eclOf(0, -Math.PI / 2 + 1e-4, ctx.eps);
    c.font = '11px Inter, sans-serif'; c.fillStyle = 'rgba(120,200,255,.8)'; c.textAlign = 'center';
    for (const [p, t] of [[pole, '✛ N pole'], [spole, '✛ S pole']]) c.fillText(t, X(p.lam + ctx.lam0), Y(p.bet) + 4);
    c.fillStyle = 'rgba(255,210,120,.7)'; c.textAlign = 'right'; c.fillText('the sun’s path', pad + CW - 4, Y(0) - 6);
    { let lo = 0; for (let k = 0; k < 360; k += 5) { const e = eclOf(k * D, 0, ctx.eps); if (e.bet < eclOf(lo * D, 0, ctx.eps).bet) lo = k; } const e = eclOf(lo * D, 0, ctx.eps); c.fillStyle = 'rgba(120,200,255,.7)'; c.textAlign = 'center'; c.fillText(`${b.name}’s equator`, X(e.lam + ctx.lam0), Y(e.bet) + 16); }
    const fixed = ctx.objs.filter(o => o.kind === 'star' || o.kind === 'system'), byId = Object.fromEntries(fixed.map(o => [o.id, o]));
    if (st.lines) for (const k of cz.constellations) { if (cult() && k.cultureId !== cult()) continue; c.strokeStyle = k.id === st.conId && st.tool === 'draw' ? '#ffd27a' : 'rgba(150,190,255,.55)'; c.lineWidth = 1.3;
      for (const [a, z] of k.lines || []) { const p = byId[a], q = byId[z]; if (!p || !q) continue; const x1 = X(p.lon), x2 = X(q.lon); if (Math.abs(x2 - x1) > CW / 2) continue; c.beginPath(); c.moveTo(x1, Y(p.lat)); c.lineTo(x2, Y(q.lat)); c.stroke(); }
      if (st.labels) { const pts = [...new Set((k.lines || []).flat())].map(i => byId[i]).filter(Boolean); if (pts.length) { c.font = 'italic 600 12px "Cormorant Garamond", Georgia, serif'; c.fillStyle = 'rgba(190,210,255,.8)'; c.textAlign = 'center'; c.fillText(k.name, pts.reduce((s, o) => s + X(o.lon), 0) / pts.length, Math.min(...pts.map(o => Y(o.lat))) - 10); } } }
    hit = [];
    for (const o of fixed) {
      const x = X(o.lon), y = Y(o.lat), r = starR(Math.min(o.mag, 6.5)) + (o.kind === 'system' ? 0.5 : 0);
      c.globalAlpha = o.mag > 6 ? 0.35 : 1; c.fillStyle = o.color; c.beginPath(); c.arc(x, y, r, 0, 7); c.fill();
      if (o.kind === 'system') { c.strokeStyle = o.color; c.globalAlpha = 0.7; c.beginPath(); c.arc(x, y, r + 3, 0, 7); c.stroke(); }
      c.globalAlpha = 1;
      if (st.labels && (o.mag < 2.5 || o.kind === 'system' || st.sel === o.id)) { c.font = '600 11px Inter, sans-serif'; c.textAlign = 'left'; c.fillStyle = o.kind === 'system' ? '#ffe6a8' : 'rgba(220,230,255,.75)'; c.fillText(starName(o, cult()) + (o.kind === 'system' && o.mag > 6 ? ' (too faint to see)' : ''), x + 7, y - 5); }
      if (st.sel === o.id || st.drawFrom === o.id) { c.strokeStyle = '#ffd27a'; c.lineWidth = 1.5; c.beginPath(); c.arc(x, y, 9, 0, 7); c.stroke(); }
      hit.push({ x, y, o });
    }
    // where the sun is today
    const sun = ctx.objs.find(o => o.kind === 'sun'); { const x = X(sun.lam + ctx.lam0), y = Y(0); c.fillStyle = '#ffd27a'; c.beginPath(); c.arc(x, y, 6, 0, 7); c.fill(); c.font = '11px Inter, sans-serif'; c.textAlign = 'center'; c.fillText('☀ today', x, y + 18); }
    c.fillStyle = 'rgba(220,230,255,.6)'; c.font = '11px Inter, sans-serif'; c.textAlign = 'left';
    c.fillText(st.tool === 'add' ? 'Click anywhere to place a star' : st.tool === 'draw' ? (st.drawFrom ? 'Now click the star to join it to' : 'Click a star to start a line (click a joined pair again to remove the line)') : 'Click a star to see it · drag a background star to move it', pad, H - 6);
  }

  const nearest = (x, y, max = 10) => { let best = null; for (const h of hit) { const d = Math.hypot(h.x - x, h.y - y); if (d < max && (!best || d < best.d)) best = { d, o: h.o }; } return best?.o || null; };

  // ---------- side: the selected object ----------
  function drawSide() {
    const side = main.querySelector('#sk-side'); if (!side) return;
    const o = ctx.objs.find(x => x.id === st.sel);
    if (!o) { const vis = ctx.objs.filter(x => x.alt > 0 && (x.kind !== 'star' || x.mag <= -4 + 10 * ctx.dark)).sort((a, z) => a.mag - z.mag).slice(0, 8);
      side.innerHTML = `<h4>Up now</h4>${vis.length ? `<ul class="link-list">${vis.map(x => `<li><a href="#" data-pick="${x.id}">${x.kind === 'moon' ? x.icon : x.kind === 'sun' ? '☀' : x.kind === 'planet' ? '●' : '✦'} ${esc(starName(x, cult()))}</a><span class="muted small">${Math.round(x.alt / D)}° up</span></li>`).join('')}</ul>` : '<p class="muted small">Nothing bright above the horizon.</p>'}<p class="muted small">Click anything in the sky to learn about it.</p>`;
      side.querySelectorAll('[data-pick]').forEach(a => a.onclick = e => { e.preventDefault(); st.sel = a.dataset.pick; refresh(); });
      return;
    }
    const rs = riseSet(o, ctx), fixed = o.kind === 'star' || o.kind === 'system';
    const inCons = fixed ? cz.constellations.filter(k => (k.lines || []).some(l => l.includes(o.id))) : [];
    const names = o.names ? Object.entries(o.names).filter(([k, v]) => v && getEntry(k)) : [];
    const best = fixed && rs.status !== 'never' && !(ctx.free && skySet(b).still) ? bestSeason(b, o, st.year) : null;
    side.innerHTML = `<h4>${{ sun: '☀ The sun', moon: '🌙 Moon', planet: '● Planet', system: '☀️ A star system', star: '✦ Star' }[o.kind]}</h4>
      <h2 style="margin:0 0 4px;font-family:var(--display)">${esc(starName(o, cult()))}</h2>
      ${names.length ? `<p class="small" style="margin:0 0 6px">${names.map(([k, v]) => `🎭 ${esc(getEntry(k).name)}: <b>${esc(v)}</b>`).join('<br>')}${cult() && starName(o, cult()) !== o.name ? `<br><span class="muted">chart name: ${esc(o.name)}</span>` : ''}</p>` : ''}
      ${o.kind === 'moon' ? `<p class="small">${o.icon} ${esc(o.phase)}, ${Math.round(o.lit * 100)}% lit</p>` : ''}
      <p class="small">${o.alt > 0 ? `${Math.round(o.alt / D)}° above the horizon, toward the ${compass(o.az)}` : 'Below the horizon right now'}.</p>
      ${o.kind !== 'sun' && o.kind !== 'moon' ? `<p class="small">Magnitude ${o.mag.toFixed(1)}: ${esc(magWords(o.mag))}.</p>` : ''}
      ${o.kind === 'system' ? `<p class="small">${o.ly < 10 ? o.ly.toFixed(2) : o.ly.toFixed(1)} light-years away. Its light left ${o.ly < 1 ? Math.round(o.ly * 365.25) + ' days' : o.ly.toFixed(1) + ' years'} ago — this is how it looked then.</p>` : ''}
      <p class="small">${rs.status === 'always' ? '⭮ <b>Never sets</b> here — it circles the pole all night, every night.' : rs.status === 'never' ? '⤓ <b>Never rises</b> at this latitude. Travel ' + (ctx.lat > 0 ? 'south' : 'north') + ' to see it.' : `Rises ${hrLabel(rs.rise)} · highest ${hrLabel(rs.transit)} · sets ${hrLabel(rs.set)}`}</p>
      ${best ? `<p class="small">Best seen around <b>${esc(doyLabel(best.doy))}</b>, when it is highest at midnight.</p>` : ''}
      ${inCons.length ? `<p class="small">Part of ${inCons.map(k => `<b>${esc(k.name)}</b>`).join(', ')}.</p>` : ''}
      ${o.s?.notes ? `<div class="prose small">${md(o.s.notes)}</div>` : ''}
      <div class="row" style="gap:6px;flex-wrap:wrap;margin-top:8px">${fixed ? `<button class="small" id="sk-edit">✎ ${o.kind === 'star' ? 'Edit star' : 'Names'}</button>` : ''}<button class="small" id="sk-close">Close</button></div>`;
    side.querySelector('#sk-edit')?.addEventListener('click', () => starDialog(o));
    side.querySelector('#sk-close').onclick = () => { st.sel = null; refresh(); };
  }
  const compass = az => ['north', 'north-east', 'east', 'south-east', 'south', 'south-west', 'west', 'north-west'][Math.round(az / D / 45) % 8];

  function drawPole() {
    const el = main.querySelector('#sk-pole-card'); if (!el) return;
    const p = poleStars(b, ctx), L = ctx.lat / D, up = L >= 0 ? p.north : p.south;
    const fixed = ctx.objs.filter(o => (o.kind === 'star' || o.kind === 'system') && o.mag < 4);
    const always = fixed.filter(o => riseSet(o, ctx).status === 'always'), never = fixed.filter(o => riseSet(o, ctx).status === 'never');
    const nm = o => esc(starName(o, cult()));
    el.innerHTML = `<h3>🧭 The pole</h3>
      ${ctx.free && set.still ? '<p class="small">A still sky has no pole: the stars hang where they are.</p>' : up ? `<p class="small">${up.d < 3 * D ? `<b>${nm(up.o)}</b> is ${L >= 0 ? 'the north' : 'the south'} star — the whole sky turns around it, ${Math.abs(Math.round(L))}° above the ${L >= 0 ? 'northern' : 'southern'} horizon.` : `No bright star marks the ${L >= 0 ? 'north' : 'south'} pole; the nearest, <b>${nm(up.o)}</b>, is ${(up.d / D).toFixed(1)}° from it.`}</p>` : '<p class="small muted">Add stars to the chart to find a pole star.</p>'}
      ${Math.abs(L) > 1 ? `<p class="small"><b>Never set here:</b> ${always.length ? always.slice(0, 10).map(nm).join(', ') : 'none of the bright stars'}.</p><p class="small"><b>Never rise here:</b> ${never.length ? never.slice(0, 10).map(nm).join(', ') : 'none — every bright star shows some time'}.</p>` : '<p class="small">At the equator every star rises and sets.</p>'}`;
  }
  function drawZodiac() {
    const el = main.querySelector('#sk-zod'); if (!el) return;
    const z = zodiac(b, st.year).filter(r => !cult() || r.con.cultureId === cult());
    el.innerHTML = z.length ? `<p class="muted small" style="margin-top:0">The constellations the sun passes in front of through ${esc(b.name)}’s year, and when.</p><ul class="link-list">${z.map(r => `<li><b>${esc(r.con.name)}</b><span class="muted small">${esc(doyLabel(r.from % N()))} – ${esc(doyLabel(r.to % N()))}</span></li>`).join('')}</ul>`
      : '<p class="muted small">Draw constellations near the sun’s path (the dashed gold line on the star chart) and they become this world’s zodiac.</p>';
  }

  // ---------- dialogs ----------
  function starDialog(o) {
    const s = o.kind === 'star' ? o.s : o.sy, isStar = o.kind === 'star';
    const names = { ...(isStar ? s.names : s.skyNames) || {} };
    openModal(`<h2>${isStar ? '✦ ' + esc(s.name || 'New star') : '☀️ ' + esc(s.name) + ' in the sky'}</h2>
      ${isStar ? `<label>Name on the chart</label><input id="sn" value="${esc(s.name || '')}" placeholder="e.g. the Lantern, Vesh’s Eye">
        ${sliderHTML({ id: 'smag', label: 'Brightness (magnitude)', min: -1.5, max: 6, step: 0.1, value: +s.mag, fmt: v => `${v.toFixed(1)} · ${magWords(v)}`, ends: ['Brightest', 'Faintest you can see'] })}
        <label>Colour</label><div class="row" style="gap:6px">${COLOURS.map(c => `<button class="sk-col ${s.color === c ? 'on' : ''}" data-col="${c}" style="background:${c}" title="${c}"></button>`).join('')}</div>`
        : `<p class="muted small">A real star system: its place and brightness come from its distance. Give it the names each culture calls it.</p>`}
      <label>What each culture calls it</label>
      ${cultureList().length ? cultureList().map(c => `<div class="row" style="gap:6px;align-items:center;margin-bottom:4px"><span style="flex:0 0 140px" class="small">🎭 ${esc(c.name)}</span><input data-cn="${c.id}" value="${esc(names[c.id] || '')}" placeholder="${esc(s.name || '')}"></div>`).join('') : '<p class="muted small">Add cultures to the Encyclopaedia to name stars their way.</p>'}
      ${isStar ? `<label>Lore</label><textarea id="snotes" rows="3" placeholder="Stories told about it, omens, what sailors steer by…">${esc(s.notes || '')}</textarea>` : ''}
      <div class="modal-actions">${isStar ? '<button class="danger" data-a="del" style="margin-right:auto">Delete</button>' : ''}<button data-a="no">Cancel</button><button class="primary" data-a="yes">Save</button></div>`, m => {
      let col = s.color || '#ffffff';
      bindSlider(m, 'smag', { fmt: v => `${v.toFixed(1)} · ${magWords(v)}` });
      m.querySelectorAll('[data-col]').forEach(x => x.onclick = () => { col = x.dataset.col; m.querySelectorAll('[data-col]').forEach(y => y.classList.toggle('on', y === x)); });
      m.querySelector('[data-a=no]').onclick = closeModal;
      m.querySelector('[data-a=del]')?.addEventListener('click', async () => {
        if (!(await confirmDialog(`Delete ${s.name || 'this star'}? Its constellation lines go too.`))) return;
        cz.skyStars = cz.skyStars.filter(x => x !== s); for (const k of cz.constellations) k.lines = (k.lines || []).filter(l => !l.includes('st:' + s.id));
        save(); st.sel = null; closeModal(); refresh();
      });
      m.querySelector('[data-a=yes]').onclick = () => {
        const nn = {}; m.querySelectorAll('[data-cn]').forEach(x => { if (x.value.trim()) nn[x.dataset.cn] = x.value.trim(); });
        if (isStar) { s.name = m.querySelector('#sn').value.trim() || 'Unnamed star'; s.mag = +m.querySelector('#smag').value; s.color = col; s.names = nn; s.notes = m.querySelector('#snotes').value; }
        else s.skyNames = nn;
        save(); closeModal(); refresh();
      };
    });
  }
  function conDialog(k, after) {
    const isNew = !k, d = k ? { ...k } : { id: uid(), name: '', cultureId: cult(), lines: [], notes: '' };
    openModal(`<h2>${isNew ? '✦ New constellation' : 'Edit ' + esc(k.name)}</h2>
      <label>Name</label><input id="cn" value="${esc(d.name)}" placeholder="e.g. the Hunter, the Plough, the Drowned Crown" autofocus>
      <label>Whose sky is it in?</label><select id="cc"><option value="">Everyone’s (no one culture)</option>${cultureList().map(c => `<option value="${c.id}" ${d.cultureId === c.id ? 'selected' : ''}>🎭 ${esc(c.name)}</option>`).join('')}</select>
      <label>Lore</label><textarea id="cnotes" rows="5" placeholder="The story behind it, what it means when it rises, which festival it marks…">${esc(d.notes || '')}</textarea>
      <div class="modal-actions">${isNew ? '' : '<button class="danger" data-a="del" style="margin-right:auto">Delete</button>'}<button data-a="no">Cancel</button><button class="primary" data-a="yes">${isNew ? 'Create & draw it' : 'Save'}</button></div>`, m => {
      m.querySelector('[data-a=no]').onclick = () => { closeModal(); after?.(null); };
      m.querySelector('[data-a=del]')?.addEventListener('click', async () => { if (!(await confirmDialog(`Delete the constellation ${k.name}? Its stars stay.`))) return; cz.constellations = cz.constellations.filter(x => x !== k); save(); closeModal(); draw(); });
      m.querySelector('[data-a=yes]').onclick = () => {
        d.name = m.querySelector('#cn').value.trim() || 'Unnamed constellation'; d.cultureId = m.querySelector('#cc').value; d.notes = m.querySelector('#cnotes').value;
        if (isNew) cz.constellations.push(d); else Object.assign(k, d);
        save(); closeModal(); after ? after(d) : draw();
      };
    });
  }
  // stand somewhere: click a whole-world map (2:1, equirectangular) and read its latitude and longitude
  async function mapPick(useId) {
    const maps = (b.mapIds || []).map(id => (W().maps || []).find(x => x.id === id)).filter(x => x && !x.layerOf), wm = worldMapOf(b);
    const m = maps.find(x => x.id === useId) || wm || maps[0];
    if (!m) return toast(`${b.name} has no map yet. Link or make one on its Cosmos card, or use the latitude slider.`);
    const whole = m === wm, span = m.latSpan || { top: 60, bottom: 20, left: -30, right: 30 };
    const t = (await mapTexture(m).catch(() => null))?.tex; if (!t) return toast('Couldn’t load that map.');
    const ratio = whole ? 0.5 : (m.h && m.w ? m.h / m.w : 0.6);
    openModal(`<h2>🗺 Where are you standing?</h2>
      ${maps.length > 1 ? `<label>Map</label><select id="skpm">${maps.map(x => `<option value="${x.id}" ${x === m ? 'selected' : ''}>${esc(x.name || 'Map')}${x === wm ? ' (whole world)' : ''}</option>`).join('')}</select>` : ''}
      ${whole ? `<p class="muted small">Its whole width is a full trip around ${esc(b.name)}: top edge the north pole, bottom edge the south.</p>`
        : `<p class="muted small">This map shows part of ${esc(b.name)}, so tell Loreforge which latitudes and longitudes its edges sit at (kept with the map).</p>
        <div class="row" style="gap:6px"><div><label>Top edge °</label><input type="number" id="spt" min="-90" max="90" value="${span.top}"></div><div><label>Bottom edge °</label><input type="number" id="spb" min="-90" max="90" value="${span.bottom}"></div><div><label>Left edge °</label><input type="number" id="spl" min="-180" max="180" value="${span.left}"></div><div><label>Right edge °</label><input type="number" id="spr" min="-180" max="180" value="${span.right}"></div></div>
        <p class="muted small" style="margin-top:2px">North and east are positive, south and west negative.</p>`}
      <div class="sk-pick" style="aspect-ratio:${1 / ratio}"><canvas id="skp" width="${t.canvas.width}" height="${t.canvas.height}" style="height:100%"></canvas><div class="sk-pick-dot" id="skpd"></div></div>
      <p class="small" id="skpv"></p>
      <div class="modal-actions"><button data-a="no">Cancel</button><button class="primary" data-a="ok">Stand here</button></div>`, md2 => {
      const cv = md2.querySelector('#skp'), dot = md2.querySelector('#skpd'); cv.getContext('2d').drawImage(t.canvas, 0, 0);
      const ed = () => whole ? { top: 90, bottom: -90, left: -180, right: 180 } : { top: +md2.querySelector('#spt').value, bottom: +md2.querySelector('#spb').value, left: +md2.querySelector('#spl').value, right: +md2.querySelector('#spr').value };
      let fx = 0.5, fy = (() => { const e = ed(); return Math.max(0, Math.min(1, (e.top - set.lat) / ((e.top - e.bottom) || 1))); })();
      const at = () => { const e = ed(); return { lat: Math.round(Math.max(-90, Math.min(90, e.top + (e.bottom - e.top) * fy))), lon: Math.round(e.left + (e.right - e.left) * fx) }; };
      const show = () => { const p = at(); dot.style.left = fx * 100 + '%'; dot.style.top = fy * 100 + '%'; md2.querySelector('#skpv').textContent = `${Math.abs(p.lat)}° ${p.lat >= 0 ? 'N' : 'S'}, ${Math.abs(p.lon)}° ${p.lon >= 0 ? 'E' : 'W'}`; };
      show();
      cv.onclick = e => { const r = cv.getBoundingClientRect(); fx = (e.clientX - r.left) / r.width; fy = (e.clientY - r.top) / r.height; show(); };
      md2.querySelectorAll('#spt,#spb,#spl,#spr').forEach(x => x.oninput = show);
      md2.querySelector('#skpm')?.addEventListener('change', e => { closeModal(); mapPick(e.target.value); });
      md2.querySelector('[data-a=no]').onclick = closeModal;
      md2.querySelector('[data-a=ok]').onclick = () => { const p = at(); if (!whole) m.latSpan = ed(); set.lat = p.lat; set.lon = p.lon; save(); closeModal(); draw(); toast(`Standing at ${Math.abs(p.lat)}° ${p.lat >= 0 ? 'N' : 'S'}, ${Math.abs(p.lon)}° ${p.lon >= 0 ? 'E' : 'W'}`); };
    });
  }
  function obsDialog() {
    openModal(`<h2>📍 A star from an observation</h2>
      <p class="muted small">Someone at <b>${ctx.free ? `a sky pole ${Math.round(set.poleAlt)}° up` : `${Math.abs(Math.round(set.lat))}° ${set.lat >= 0 ? 'N' : 'S'}`}</b> on <b>${esc(dateLabel())}</b>${b.sci.v.locked && !free ? '' : ` at <b>${hrLabel(st.hr)}</b>`} saw a star… (set the latitude, day and time on the page first).</p>
      <div class="row"><div><label>How high above the horizon</label><input type="number" id="oalt" min="0" max="90" value="40"> °</div><div><label>Bearing (0 = north, 90 = east)</label><input type="number" id="oaz" min="0" max="359" value="180"> °</div></div>
      <div class="row"><div><label>Name</label><input id="on" placeholder="e.g. the Wanderer’s Lamp"></div><div><label>Brightness</label><input type="number" id="omag" step="0.1" min="-1.5" max="6" value="2"></div></div>
      <div class="modal-actions"><button data-a="no">Cancel</button><button class="primary" data-a="yes">Place it</button></div>`, m => {
      m.querySelector('[data-a=no]').onclick = closeModal;
      m.querySelector('[data-a=yes]').onclick = () => {
        const alt = Math.max(0, Math.min(90, +m.querySelector('#oalt').value || 0)) * D, az = ((+m.querySelector('#oaz').value || 0) % 360) * D;
        const eq = fromAltAz(alt, az, ctx.lst, ctx.lat), ec = eclOf(eq.ra, eq.dec, ctx.eps);
        const s = { id: uid(), name: m.querySelector('#on').value.trim() || 'Observed star', lon: +(((ec.lam + ctx.lam0) / D % 360 + 360) % 360).toFixed(2), lat: +(ec.bet / D).toFixed(2), mag: +m.querySelector('#omag').value || 2, color: '#ffffff', names: {} };
        cz.skyStars.push(s); save(); st.sel = 'st:' + s.id; closeModal(); refresh(); toast(`Placed ${s.name} on the star chart`);
      };
    });
  }

  // ---------- wiring ----------
  function wire() {
    main.querySelector('#sk-world').onchange = e => { location.hash = `#/sky/${e.target.value}`; };
    main.querySelector('#sk-cult').onchange = e => { set.culture = e.target.value; save(); draw(); };
    main.querySelector('#sk-sci').onclick = () => scienceDialog(b, () => draw());
    main.querySelectorAll('[data-view]').forEach(x => x.onclick = () => { st.view = x.dataset.view; st.drawFrom = null; draw(); });
    main.querySelectorAll('[data-tool]').forEach(x => x.onclick = () => { st.tool = x.dataset.tool; st.drawFrom = null; if (st.tool === 'draw' && !st.conId) st.conId = cz.constellations.find(k => !cult() || k.cultureId === cult())?.id || ''; if (st.tool === 'draw' && !st.conId) return conDialog(null, d => { if (d) st.conId = d.id; else st.tool = 'select'; draw(); }); draw(); });
    main.querySelector('#sk-con')?.addEventListener('change', e => { if (e.target.value === '__new') { e.target.value = st.conId || ''; return conDialog(null, d => { if (d) st.conId = d.id; draw(); }); } st.conId = e.target.value; st.drawFrom = null; refresh(true); });
    main.querySelector('#sk-lines').onchange = e => { st.lines = e.target.checked; refresh(true); };
    main.querySelector('#sk-labels').onchange = e => { st.labels = e.target.checked; refresh(true); };
    main.querySelector('#sk-grid').onchange = e => { st.grid = e.target.checked; refresh(true); };
    main.querySelector('#sk-obs').onclick = obsDialog;
    main.querySelector('#sk-mappick')?.addEventListener('click', () => mapPick());
    main.querySelector('#sk-newcon').onclick = () => conDialog(null, d => { if (d) { st.view = 'chart'; st.tool = 'draw'; st.conId = d.id; } draw(); });
    main.querySelectorAll('[data-con-edit]').forEach(x => x.onclick = () => conDialog(cz.constellations.find(k => k.id === x.dataset.conEdit)));
    main.querySelectorAll('[data-con-draw]').forEach(x => x.onclick = () => { st.view = 'chart'; st.tool = 'draw'; st.conId = x.dataset.conDraw; draw(); });
    main.querySelectorAll('[data-speed]').forEach(x => x.onclick = () => { st.speed = x.dataset.speed; main.querySelectorAll('[data-speed]').forEach(y => y.classList.toggle('on', y === x)); });
    bindSlider(main, 'sk-doy', { fmt: () => dateLabel(), onInput: v => { st.doy = v; main.querySelector('#sk-doy-v').textContent = dateLabel(); refresh(true); }, onChange: () => refresh() });
    bindSlider(main, 'sk-hr', { fmt: v => b.sci.v.locked && !free ? (Math.abs(v - 0.5) < 0.25 ? 'Day side' : 'Night side') : hrLabel(v), onInput: v => { st.hr = v; refresh(true); }, onChange: () => refresh() });
    bindSlider(main, 'sk-lat', { fmt: v => `${Math.abs(v)}° ${v >= 0 ? 'N' : 'S'}`, onInput: v => { set.lat = v; refresh(true); }, onChange: () => { save(); refresh(); } });
    bindSlider(main, 'sk-pole', { fmt: v => `${v}°`, onInput: v => { set.poleAlt = v; refresh(true); }, onChange: () => { save(); refresh(); } });
    bindSlider(main, 'sk-turn', { fmt: v => `${v} hours`, onInput: v => { set.turnHours = v; refresh(true); }, onChange: () => { save(); refresh(); } });
    bindSlider(main, 'sk-swing', { fmt: v => `${v}°`, onInput: v => { set.sunSwing = v; refresh(true); }, onChange: () => { save(); refresh(); } });
    bindSlider(main, 'sk-eq', { fmt: v => `${v}°`, onInput: v => { set.equinoxLon = v; refresh(true); }, onChange: () => { save(); refresh(); } });
    main.querySelector('#sk-still')?.addEventListener('change', e => { set.still = e.target.checked; save(); refresh(); });
    main.querySelector('#sk-play').onclick = e => { st.playing = !st.playing; e.target.textContent = st.playing ? '⏸' : '▶'; if (st.playing) play(); };

    const cv = main.querySelector('#sk-cv'), tip = main.querySelector('#sk-tip');
    let drag = null;
    const pos = e => { const r = cv.getBoundingClientRect(); return [e.clientX - r.left, e.clientY - r.top]; };
    cv.addEventListener('pointerdown', e => {
      const [x, y] = pos(e), o = nearest(x, y);
      if (st.view === 'chart' && st.tool === 'select' && o?.kind === 'star') { drag = { o, moved: false }; cv.setPointerCapture(e.pointerId); }
    });
    cv.addEventListener('pointermove', e => {
      const [x, y] = pos(e);
      if (drag) { const p = chart.inv(x, y); drag.o.s.lon = +(((p.lon % 360) + 360) % 360).toFixed(2); drag.o.s.lat = +Math.max(-90, Math.min(90, p.lat)).toFixed(2); drag.moved = true; refresh(true); return; }
      const o = nearest(x, y);
      if (o) { tip.classList.remove('hidden'); tip.style.left = (x + 14) + 'px'; tip.style.top = (y + 10) + 'px'; tip.innerHTML = `<b>${esc(starName(o, cult()))}</b>${o.kind === 'system' ? ` · ${o.ly.toFixed(1)} ly` : ''}${o.mag != null && o.kind !== 'sun' && o.kind !== 'moon' ? ` · mag ${o.mag.toFixed(1)}` : ''}${o.kind === 'moon' ? ` · ${esc(o.phase)}` : ''}`; cv.style.cursor = 'pointer'; }
      else { tip.classList.add('hidden'); cv.style.cursor = st.view === 'chart' && st.tool === 'add' ? 'crosshair' : ''; }
    });
    cv.addEventListener('pointerleave', () => tip.classList.add('hidden'));
    cv.addEventListener('pointerup', e => {
      const [x, y] = pos(e), o = nearest(x, y);
      if (drag) { const d = drag; drag = null; if (d.moved) { save(); refresh(); return; } }
      if (st.view === 'chart' && st.tool === 'add') {
        const p = chart.inv(x, y); if (p.lat < -90 || p.lat > 90) return;
        const s = { id: uid(), name: `Star ${cz.skyStars.length + 1}`, lon: +(((p.lon % 360) + 360) % 360).toFixed(2), lat: +p.lat.toFixed(2), mag: 3, color: '#ffffff', names: {} };
        cz.skyStars.push(s); save(); st.sel = 'st:' + s.id; refresh(); return;
      }
      if (st.view === 'chart' && st.tool === 'draw') {
        const k = cz.constellations.find(q => q.id === st.conId); if (!k || !o || !(o.kind === 'star' || o.kind === 'system')) return;
        if (!st.drawFrom) { st.drawFrom = o.id; refresh(true); return; }
        if (st.drawFrom !== o.id) { k.lines = k.lines || []; const i = k.lines.findIndex(l => l.includes(st.drawFrom) && l.includes(o.id)); if (i >= 0) k.lines.splice(i, 1); else k.lines.push([st.drawFrom, o.id]); save(); }
        st.drawFrom = e.shiftKey ? st.drawFrom : o.id; refresh(); return;
      }
      st.sel = o ? o.id : null; refresh();
    });
    window.addEventListener('keydown', esc_);
  }
  const esc_ = e => { if (e.key === 'Escape' && st.drawFrom) { st.drawFrom = null; refresh(true); } };

  let last = 0, lastSide = 0;
  function play() {
    cancelAnimationFrame(raf); last = performance.now();
    const step = now => {
      if (!st.playing || !document.body.contains(main.querySelector('#sk-cv'))) return;
      const dt = Math.min(0.1, (now - last) / 1000); last = now;
      if (st.speed === 'hours') st.hr += dt * 2 / dayH; else st.doy += dt * 6;
      if (st.hr >= 1) { st.hr -= 1; st.doy += 1; }
      if (st.doy >= N()) { st.doy -= N(); st.year++; }
      const hs = main.querySelector('#sk-hr'), ds = main.querySelector('#sk-doy');
      if (hs) { hs.value = st.hr; main.querySelector('#sk-hr-v').textContent = b.sci.v.locked && !free ? '' : hrLabel(st.hr); }
      if (ds) { ds.max = N() - 1; ds.value = Math.floor(st.doy); main.querySelector('#sk-doy-v').textContent = dateLabel(); }
      refresh(now - lastSide < 500); if (now - lastSide >= 500) lastSide = now;
      raf = requestAnimationFrame(step);
    };
    raf = requestAnimationFrame(step);
  }

  draw();
  const onResize = () => refresh(true);
  window.addEventListener('resize', onResize);
  return () => { st.playing = false; cancelAnimationFrame(raf); window.removeEventListener('resize', onResize); window.removeEventListener('keydown', esc_); };
}
