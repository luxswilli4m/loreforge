// 🌊 Tides & moons: a shoreline and a tide curve you can zoom from a day to a year, the moons' phases, and sky events.
import { W, save, uid, dayIndex, daysBeforeYear, fromDayIndex, convertDate, formatDate } from '../store.js';
import { esc, toast, sliderHTML, bindSlider, tipHTML, bindTips } from '../util.js';
import * as E from '../science/engine.js';
import { tideModel, tideAt, dayTides, timeOfDay, rangeOver, skyEvents, moonPhase, tideSettings } from '../science/tides.js';
import { worldsWithClimate, yearInfo } from '../science/climateData.js';
import { scienceDialog, calendarFor } from '../science/panel.js';

const SPANS = { day: ['Day', 1], week: ['Week', 7], month: ['Month', 30], season: ['Season', 91], year: ['Year', 365] };

export function render(main, id) {
  const all = worldsWithClimate();
  if (!all.length) { main.innerHTML = `<div class="page-head"><h1>🌊 Tides & moons</h1></div><div class="empty"><div class="big">🌊</div><p>Add a world in the <a href="#/cosmos">Cosmos</a> first.</p></div>`; return; }
  const b = all.find(x => x.id === id) || all[0], w = W(), cal = calendarFor(b), yi = yearInfo(b);
  const set = tideSettings(b);
  // time in the planet's own days; start at today in-world
  const todayT = (() => { if (!cal) return 0; const cur = cal.id === 'main' ? w.calendar.current : convertDate(w.calendar.current, 'main', cal); return dayIndex(cur, cal); })();
  let span = 'month', t0 = Math.floor(todayT), cursor = todayT + 0.5;
  const dateOf = t => { const n = Math.floor(t); if (!cal) return `Day ${n + 1}`; return formatDate(fromDayIndex(n, cal), false, cal); };
  const spanDays = () => span === 'year' ? Math.round(yi.len(1)) : span === 'season' ? Math.round(yi.len(1) / 4) : SPANS[span][1];

  const draw = () => {
    const M = tideModel(b), mode = M.mode;
    const R = rangeOver(M, t0, Math.max(1, spanDays()));
    const ev = skyEvents(M, todayT - 1, todayT + Math.max(2 * M.Y, 60), { phases: true });
    main.innerHTML = `
      <div class="page-head"><h1>🌊 Tides & moons</h1>
        <select id="td-world" style="width:auto">${all.map(x => `<option value="${x.id}" ${x === b ? 'selected' : ''}>${esc(x.name)}</option>`).join('')}</select>
        <span style="flex:1"></span><a class="btn" href="#/cosmos">← Cosmos</a><a class="btn" href="#/climate/${b.id}">🌡 Climate</a><a class="btn" href="#/sky/${b.id}">✨ Night sky</a><button id="td-sci">🔭 Science</button><button class="icon" data-tip-show="tides">?</button></div>
      ${tipHTML('tides', 'Why the sea rises and falls', `<p>Every moon (and the sun) pulls the oceans into two bulges, one facing it and one on the far side. As ${esc(b.name)} turns, each coast passes through both, so it gets two high tides per bulge-maker. When the sun and moons line up the bulges stack into big <b>spring tides</b>; when they pull at right angles they partly cancel into small <b>neap tides</b>. A body’s pull drops with the cube of its distance, so a small close moon can beat a huge far-off sun.</p><p>Zoom from a day to a year below, drag the dashed high-water line to change how strongly your coasts amplify the tides, and set when a full moon fell so the phases match your story.</p>`)}
      ${M.locked ? `<p class="sci-warn">${esc(b.name)} is tidally locked: its sun’s bulge never moves, so only its moons make tides.</p>` : ''}
      ${!M.moons.length && mode !== 'free' ? `<p class="muted">${esc(b.name)} has no moons, so its only tides come from its sun${M.locked ? ' — and those stand still' : ''}. Add moons in the <a href="#/cosmos">Cosmos</a> (right-click → 🌙 Add a moon).</p>` : ''}
      <section class="card">
        <div class="row" style="gap:8px;align-items:center;flex-wrap:wrap">
          <div class="seg small shrink" style="width:auto">${Object.entries(SPANS).map(([k, [l]]) => `<button data-span="${k}" class="${span === k ? 'on' : ''}">${l}</button>`).join('')}</div>
          <button class="icon small shrink" id="td-prev" title="Earlier">‹</button><b class="td-range">${esc(dateOf(t0))} – ${esc(dateOf(t0 + spanDays() - 1))}</b><button class="icon small shrink" id="td-next" title="Later">›</button>
          <button class="small ghost shrink" style="width:auto" id="td-today">Today in-world</button><span style="flex:1"></span>
          <span class="muted small">Highest <b>${R.hi.toFixed(2)} m</b> · lowest <b>${R.lo.toFixed(2)} m</b> · range ${(R.hi - R.lo).toFixed(2)} m</span></div>
        <div class="td-view"><canvas id="td-shore"></canvas><div class="td-chart"><canvas id="td-chart"></canvas><div class="tl-tip hidden" id="td-tip"></div></div></div>
        <div class="td-controls">
          ${sliderHTML({ id: 'td-coast', label: 'How much the coast amplifies the tides', min: 0.1, max: 8, step: 0.05, value: set.coast, fmt: v => v < 0.5 ? 'Open sea' : v < 1.4 ? 'Ordinary coast' : v < 3 ? 'Funnelled bay' : 'Extreme (like the Bay of Fundy)', ends: ['Open sea', 'Funnel-shaped bays'], title: 'Shallow, funnel-shaped bays pile the water up; open ocean barely rises' })}
          ${sliderHTML({ id: 'td-mean', label: 'Mean sea level', min: -5, max: 5, step: 0.1, value: set.mean, fmt: v => (v > 0 ? '+' : '') + v.toFixed(1) + ' m' })}
          ${mode === 'free' ? `${sliderHTML({ id: 'td-per', label: 'High tides a day', min: 0, max: 6, step: 1, value: set.free.perDay, fmt: v => v })}${sliderHTML({ id: 'td-rng', label: 'Range', min: 0, max: 20, step: 0.1, value: set.free.range, fmt: v => v.toFixed(1) + ' m' })}${sliderHTML({ id: 'td-cyc', label: 'Big-tide cycle', min: 1, max: 120, step: 0.5, value: set.free.cycle, fmt: v => v + ' days' })}` : ''}
        </div>
      </section>
      <div class="td-cols">
        <section class="card"><h3>🌙 Moons</h3>${M.moons.length ? M.moons.map(m => { const ph = moonPhase(M, m, cursor); const next = ev.find(e => e.moon === m && e.kind === 'full' && e.t > cursor);
          return `<div class="td-moon"><span class="td-moon-ic">${ph.icon}</span><div><b>${esc(m.name)}</b> · ${esc(ph.name)} (${Math.round(ph.lit * 100)}% lit)<div class="muted small">Month of ${E.fmt(m.syn, 2)} days · tides ${E.fmt(m.force, 2)}× our Moon’s${next ? ` · next full moon ${esc(dateOf(next.t))}` : ''}</div>
            <label class="small td-full">A full moon fell on day <input type="number" data-full="${m.b.id}" value="${Math.round(m.full0)}" style="width:80px"> <span class="muted">(${esc(dateOf(m.full0))})</span> · tilt of its orbit <input type="number" data-incl="${m.b.id}" min="0" max="90" step="0.5" value="${m.incl}" style="width:60px">°</label></div></div>`; }).join('') : '<p class="muted small">No moons.</p>'}
          ${M.sunForce ? `<p class="muted small">The sun adds ${Math.round(M.sunForce / (M.sunForce + M.moons.reduce((a, m) => a + m.force, 0)) * 100)}% of the pull${M.moons.length ? '' : ' — it’s all there is'}.</p>` : ''}</section>
        <section class="card"><h3>✨ Coming up in the sky</h3>${(() => { const notable = ev.filter(e => e.notable && e.t > todayT - 1).slice(0, 12);
          return notable.length ? `<ul class="td-events">${notable.map((e, i) => `<li><span>${e.icon}</span><div><b>${esc(e.title)}</b><div class="muted small">${esc(dateOf(e.t))}${e.note ? ` · ${esc(e.note)}` : ''}</div></div>${cal ? `<button class="small" data-addev="${i}" title="Add it to the Timeline">＋ Timeline</button>` : ''}</li>`).join('')}</ul>`
            : `<p class="muted small">No eclipses or alignments in the next two years.${M.moons.length ? ' A moon whose orbit is tilted a lot only lines up with the sun now and then.' : ''}</p>`; })()}
          ${ev.some(e => e.kind === 'full') ? `<p class="muted small">Full and new moons show in the Timeline’s month view and day window.</p>` : ''}</section>
      </div>`;
    bindTips(main);
    main.querySelector('#td-world').onchange = e => { location.hash = `#/tides/${e.target.value}`; };
    main.querySelector('#td-sci').onclick = () => scienceDialog(b, () => draw());
    main.querySelectorAll('[data-span]').forEach(x => x.onclick = () => { span = x.dataset.span; draw(); });
    main.querySelector('#td-prev').onclick = () => { t0 -= spanDays(); cursor = t0 + 0.5; draw(); };
    main.querySelector('#td-next').onclick = () => { t0 += spanDays(); cursor = t0 + 0.5; draw(); };
    main.querySelector('#td-today').onclick = () => { t0 = Math.floor(todayT); cursor = todayT + 0.5; draw(); };
    const live = () => { drawChart(); drawShore(); };
    bindSlider(main, 'td-coast', { fmt: v => v < 0.5 ? 'Open sea' : v < 1.4 ? 'Ordinary coast' : v < 3 ? 'Funnelled bay' : 'Extreme (like the Bay of Fundy)', onInput: v => { set.coast = v; live(); }, onChange: () => { save(); draw(); } });
    bindSlider(main, 'td-mean', { fmt: v => (v > 0 ? '+' : '') + v.toFixed(1) + ' m', onInput: v => { set.mean = v; live(); }, onChange: () => { save(); draw(); } });
    bindSlider(main, 'td-per', { fmt: v => v, onInput: v => { set.free.perDay = v; live(); }, onChange: () => { save(); draw(); } });
    bindSlider(main, 'td-rng', { fmt: v => v.toFixed(1) + ' m', onInput: v => { set.free.range = v; live(); }, onChange: () => { save(); draw(); } });
    bindSlider(main, 'td-cyc', { fmt: v => v + ' days', onInput: v => { set.free.cycle = v; live(); }, onChange: () => { save(); draw(); } });
    main.querySelectorAll('[data-full]').forEach(x => x.onchange = () => { const mn = (w.cosmos.bodies || []).find(q => q.id === x.dataset.full); if (mn) { mn.sci.v.fullDay = +x.value || 0; save(); draw(); } });
    main.querySelectorAll('[data-incl]').forEach(x => x.onchange = () => { const mn = (w.cosmos.bodies || []).find(q => q.id === x.dataset.incl); if (mn) { mn.sci.v.incl = Math.max(0, Math.min(90, +x.value || 0)); save(); draw(); } });
    main.querySelectorAll('[data-addev]').forEach(x => x.onclick = () => {
      const e = ev.filter(q => q.notable && q.t > todayT - 1)[+x.dataset.addev]; if (!e || !cal) return;
      const date = convertDate(fromDayIndex(Math.floor(e.t), cal), cal, 'main');
      w.events.push({ id: uid(), title: e.title, date, desc: `${e.note || ''}${e.note ? '. ' : ''}Worked out from ${b.name}’s moons.`, entryIds: [], cal: cal.id }); save();
      toast('Added to the Timeline'); x.disabled = true; x.textContent = '✓ Added';
    });
    drawChart(); drawShore();
  };

  // ---------- the curve ----------
  let geo = null, drag = null;
  function drawChart() {
    const cv = main.querySelector('#td-chart'); if (!cv) return;
    const M = tideModel(b), Wd = cv.parentElement.clientWidth, Hd = cv.parentElement.clientHeight, dpr = devicePixelRatio || 1;
    cv.width = Wd * dpr; cv.height = Hd * dpr; cv.style.width = Wd + 'px'; cv.style.height = Hd + 'px';
    const g = cv.getContext('2d'); g.setTransform(dpr, 0, 0, dpr, 0, 0); g.clearRect(0, 0, Wd, Hd);
    const days = Math.max(1, spanDays()), n = Math.min(4000, Math.max(400, Math.round(days * 48)));
    const pts = Array.from({ length: n + 1 }, (_, i) => { const t = t0 + days * i / n; return { t, h: tideAt(M, t) }; });
    const hi = Math.max(...pts.map(p => p.h)), lo = Math.min(...pts.map(p => p.h)), pad = Math.max(0.3, (hi - lo) * 0.15);
    const L = 42, Rr = 10, top = 14, bot = 22, Y = h => top + (hi + pad - h) / (hi - lo + 2 * pad) * (Hd - top - bot), X = t => L + (t - t0) / days * (Wd - L - Rr);
    geo = { X, Y, L, Rr, top, bot, Wd, Hd, days, hi, lo, pad };
    const css = getComputedStyle(document.body), MUT = css.getPropertyValue('--muted') || '#999', LINE = css.getPropertyValue('--line') || '#444', TEXT = css.getPropertyValue('--text') || '#ddd';
    // day bands and labels
    g.font = '11px Inter, sans-serif'; g.fillStyle = MUT; g.textAlign = 'left';
    const every = days <= 2 ? 1 : days <= 10 ? 1 : days <= 40 ? 5 : days <= 120 ? 15 : 30;
    for (let d = Math.ceil(t0); d < t0 + days; d++) { if ((d - Math.ceil(t0)) % every) continue; g.strokeStyle = LINE; g.globalAlpha = 0.4; g.beginPath(); g.moveTo(X(d), top); g.lineTo(X(d), Hd - bot); g.stroke(); g.globalAlpha = 1; g.fillText(days <= 2 ? dateOf(d) : dateOf(d).replace(/,.*$/, ''), X(d) + 3, Hd - 7); }
    if (days <= 2) for (let hh = 0; hh < days * 24; hh += 6) { const t = t0 + hh / M.dayH; if (hh % M.dayH === 0) continue; g.fillStyle = MUT; g.fillText(timeOfDay(M, t), X(t) + 2, top + 10); }
    // sea level lines
    for (const v of [0, Math.round(hi), Math.round(lo)]) { g.strokeStyle = v === 0 ? '#7fb2e5' : LINE; g.globalAlpha = v === 0 ? 0.7 : 0.35; g.beginPath(); g.moveTo(L, Y(v)); g.lineTo(Wd - Rr, Y(v)); g.stroke(); g.globalAlpha = 1; g.fillStyle = MUT; g.textAlign = 'right'; g.fillText(`${v > 0 ? '+' : ''}${v} m`, L - 5, Y(v) + 4); g.textAlign = 'left'; }
    // the water
    g.beginPath(); pts.forEach((p, i) => i ? g.lineTo(X(p.t), Y(p.h)) : g.moveTo(X(p.t), Y(p.h))); g.lineTo(X(t0 + days), Hd - bot); g.lineTo(X(t0), Hd - bot); g.closePath();
    const grd = g.createLinearGradient(0, top, 0, Hd - bot); grd.addColorStop(0, 'rgba(95,168,211,.55)'); grd.addColorStop(1, 'rgba(40,80,120,.15)'); g.fillStyle = grd; g.fill();
    g.beginPath(); pts.forEach((p, i) => i ? g.lineTo(X(p.t), Y(p.h)) : g.moveTo(X(p.t), Y(p.h))); g.strokeStyle = '#8fc6ea'; g.lineWidth = days > 60 ? 0.6 : 1.6; g.stroke();
    // moon phases along the top
    const ev = skyEvents(M, t0, t0 + days);
    g.textAlign = 'center'; g.font = '13px sans-serif';
    for (const e of ev) { if (e.kind !== 'full' && e.kind !== 'new' && !e.notable) continue; if (days > 120 && !e.notable && e.moon !== M.moons[0]) continue; g.fillStyle = TEXT; g.fillText(e.icon, X(e.t), top + (e.notable ? 24 : 12)); }
    // the high-water handle: drag it to change how much the coast amplifies the tides
    g.setLineDash([6, 5]); g.strokeStyle = '#e9a23b'; g.beginPath(); g.moveTo(L, Y(hi)); g.lineTo(Wd - Rr, Y(hi)); g.stroke(); g.setLineDash([]);
    g.fillStyle = '#e9a23b'; g.beginPath(); g.arc(Wd - Rr - 8, Y(hi), 6, 0, Math.PI * 2); g.fill();
    // the cursor
    if (cursor >= t0 && cursor <= t0 + days) { g.strokeStyle = TEXT; g.globalAlpha = 0.6; g.beginPath(); g.moveTo(X(cursor), top); g.lineTo(X(cursor), Hd - bot); g.stroke(); g.globalAlpha = 1; }
  }
  // ---------- the shoreline ----------
  function drawShore() {
    const cv = main.querySelector('#td-shore'); if (!cv) return;
    const M = tideModel(b), Wd = cv.clientWidth, Hd = cv.clientHeight, dpr = devicePixelRatio || 1;
    cv.width = Wd * dpr; cv.height = Hd * dpr;
    const g = cv.getContext('2d'); g.setTransform(dpr, 0, 0, dpr, 0, 0); g.clearRect(0, 0, Wd, Hd);
    const R = geo ? { hi: geo.hi, lo: geo.lo } : rangeOver(M, t0, spanDays()), h = tideAt(M, cursor), span = Math.max(0.5, R.hi - R.lo);
    const y = v => Hd * 0.2 + (R.hi - v) / span * Hd * 0.55;
    // sky and sea
    g.fillStyle = 'rgba(120,160,200,.12)'; g.fillRect(0, 0, Wd, Hd);
    g.fillStyle = 'rgba(60,120,170,.75)'; g.fillRect(0, y(h), Wd, Hd - y(h));
    g.strokeStyle = '#cfe8ff'; g.lineWidth = 1.5; g.beginPath(); for (let x = 0; x <= Wd; x += 4) { const yy = y(h) + Math.sin(x / 9) * 1.5; x ? g.lineTo(x, yy) : g.moveTo(x, yy); } g.stroke();
    // the beach: a slope rising to the right
    g.fillStyle = '#c9b38a'; g.beginPath(); g.moveTo(Wd * 0.15, Hd); g.lineTo(Wd, Hd * 0.12); g.lineTo(Wd, Hd); g.closePath(); g.fill();
    g.fillStyle = '#8a7a5c'; g.beginPath(); g.moveTo(Wd * 0.72, Hd * 0.35); g.lineTo(Wd, Hd * 0.12); g.lineTo(Wd, Hd * 0.2); g.lineTo(Wd * 0.75, Hd * 0.4); g.closePath(); g.fill();
    // high and low water marks
    g.font = '10px Inter, sans-serif'; g.fillStyle = '#e9a23b'; g.strokeStyle = '#e9a23b'; g.setLineDash([3, 3]);
    for (const [v, lab] of [[R.hi, 'high water'], [R.lo, 'low water']]) { g.beginPath(); g.moveTo(0, y(v)); g.lineTo(Wd, y(v)); g.stroke(); g.fillText(`${lab} ${v.toFixed(1)} m`, 4, y(v) - 3); }
    g.setLineDash([]);
    g.fillStyle = '#fff'; g.font = '600 12px Inter, sans-serif'; g.fillText(`${h >= 0 ? '+' : ''}${h.toFixed(2)} m`, 6, Hd - 22);
    g.font = '11px Inter, sans-serif'; g.fillText(`${dateOf(cursor)} ${timeOfDay(M, cursor)}`, 6, Hd - 8);
  }
  // hover moves the cursor (and the shoreline); drag the high-water handle to scale the tides
  main.addEventListener('pointermove', e => {
    const cv = main.querySelector('#td-chart'); if (!cv || !geo) return;
    const r = cv.getBoundingClientRect(), x = e.clientX - r.left, y = e.clientY - r.top;
    if (drag) { const M = tideModel(b), want = (geo.Y.inv ? 0 : 0) + (geo.hi + geo.pad - (y - geo.top) / (geo.Hd - geo.top - geo.bot) * (geo.hi - geo.lo + 2 * geo.pad)); const base = Math.max(0.01, drag.hi - set.mean); set.coast = Math.max(0.1, Math.min(8, drag.coast * Math.max(0.05, (want - set.mean) / base))); const s2 = main.querySelector('#td-coast'); if (s2) { s2.value = set.coast; s2.dispatchEvent(new Event('input')); } return; }
    if (e.target !== cv || x < geo.L) return;
    cursor = t0 + (x - geo.L) / (geo.Wd - geo.L - geo.Rr) * geo.days;
    drawShore(); drawChart();
    const M = tideModel(b), tip = main.querySelector('#td-tip'), day = dayTides(M, Math.floor(cursor));
    tip.innerHTML = `<b>${esc(dateOf(cursor))} ${timeOfDay(M, cursor)}</b> · ${tideAt(M, cursor).toFixed(2)} m<br>${day.map(d => `${d.high ? '▲' : '▼'} ${timeOfDay(M, d.t)} ${d.h.toFixed(1)} m`).join(' · ')}`;
    tip.classList.remove('hidden'); tip.style.left = Math.min(x + 14, geo.Wd - 240) + 'px'; tip.style.top = Math.max(0, y - 50) + 'px';
  });
  main.addEventListener('pointerdown', e => {
    const cv = e.target.closest('#td-chart'); if (!cv || !geo) return;
    const r = cv.getBoundingClientRect(), y = e.clientY - r.top;
    if (Math.abs(y - geo.Y(geo.hi)) < 8) { drag = { hi: geo.hi, coast: set.coast }; cv.setPointerCapture(e.pointerId); }
  });
  main.addEventListener('pointerup', () => { if (drag) { drag = null; save(); draw(); } });
  main.addEventListener('pointerleave', () => main.querySelector('#td-tip')?.classList.add('hidden'));
  const onResize = () => { drawChart(); drawShore(); };
  window.addEventListener('resize', onResize);
  draw();
  return () => window.removeEventListener('resize', onResize);
}
