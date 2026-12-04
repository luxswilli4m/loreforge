// Weather events on a world: the list on its climate page, the editor, and the flat map for placing them and
// drawing their paths.
import { W, getEntry, TYPES } from '../store.js';
import { esc, openModal, closeModal, toast, confirmDialog, editorHTML, attachEditor } from '../util.js';
import * as P from '../science/phenomena.js';
import { worldMapOf, yearInfo } from '../science/climateData.js';
import { calendarFor } from '../science/panel.js';
import { mapTexture } from './globe.js';
import { fromDayIndex, daysBeforeYear, dayIndex } from '../store.js';

const latTxt = v => `${Math.abs(Math.round(v * 10) / 10)}° ${v >= 0 ? 'N' : 'S'}`, lonTxt = v => `${Math.abs(Math.round(v * 10) / 10)}° ${v >= 0 ? 'E' : 'W'}`;

// ---------- the card on the climate page ----------
export function eventsCardHTML(b) {
  const evs = P.forBody(b), N = yearInfo(b);
  return `<section class="card cl-ev-card"><div class="row" style="align-items:center;gap:8px;flex-wrap:wrap"><h3 style="margin:0">⚡ Weather events and disasters</h3><span class="muted small">on ${esc(b.name)}</span><span style="flex:1"></span><button class="small primary" id="ev-add">＋ Weather event</button></div>
    ${evs.length ? `<div class="ev-list">${evs.map(p => { const k = P.kindOf(p);
      return `<div class="ev-row" style="--tc:${esc(k.color)}"><span class="ev-ic">${k.icon}</span><div style="flex:1;min-width:0"><b>${esc(p.name || k.name)}</b> <span class="muted small">${esc(k.name)}${P.severityText(p) ? ' · ' + esc(P.severityText(p)) : ''}</span>
        <div class="small muted">${esc(P.dateText(b, p.start.year, p.start.day))}${p.permanent ? ' · permanent' : ` · ${+p.days || 1} day${+p.days === 1 ? '' : 's'}`} · ${p.motion?.mode === 'path' ? `travels a path (${p.motion.path.length} points)` : p.motion?.mode === 'circulate' ? 'drifts round the world' : `at ${latTxt(p.lat)}, ${lonTxt(p.lon)}`}${p.cause?.kind === 'spell' ? ` · 🪄 ${esc(p.cause.spell || 'a spell')}` : ''}</div></div>
        <button class="small" data-ev-show="${p.id}" title="Play it on the globe">▶ Show</button><button class="icon small" data-ev-edit="${p.id}" title="Edit">✎</button></div>`; }).join('')}</div>`
      : '<p class="muted small" style="margin:6px 0 0">None yet. Add a cyclone, an eruption, a mana storm or your own kind of event. It shows on the live weather globe, changes the forecast where it passes, and can go in the Encyclopaedia and the Timeline.</p>'}
  </section>`;
}
export function bindEventsCard(main, b, { onChange, onShow, at }) {
  main.querySelector('#ev-add')?.addEventListener('click', () => eventDialog(b, null, { at: at?.(), onDone: onChange }));
  main.querySelectorAll('[data-ev-edit]').forEach(x => x.onclick = () => eventDialog(b, P.list().find(p => p.id === x.dataset.evEdit), { onDone: onChange }));
  main.querySelectorAll('[data-ev-show]').forEach(x => x.onclick = () => onShow?.(P.list().find(p => p.id === x.dataset.evShow)));
}

// ---------- the editor ----------
export function eventDialog(b, p, { at, onDone, draft } = {}) {
  const isNew = !p, today = P.todayOn(b);
  const d = draft || (p ? JSON.parse(JSON.stringify(p)) : null) || P.blank(b, 'cyclone', { lat: at?.lat, lon: at?.lon, year: at?.year ?? today.year, day: at?.day ?? today.day });
  const kinds = P.kindsAll(), cal = calendarFor(b), yi = yearInfo(b);
  const grp = g => Object.entries(kinds).filter(([, k]) => k.group === g);
  let paint;
  openModal('<div id="evd"></div>', m => {
    m.classList.add('modal-wide');
    const root = m.querySelector('#evd');
    const startFields = () => {
      if (!cal) return `<div><label>Year</label><input type="number" id="e-y" value="${d.start.year}"></div><div><label>Day of the year</label><input type="number" id="e-d" min="1" max="${yi.len(d.start.year)}" value="${Math.floor(d.start.day) + 1}"></div>`;
      const dt = fromDayIndex(daysBeforeYear(cal, d.start.year) + Math.floor(d.start.day), cal);
      return `<div><label>Day</label><input type="number" id="e-dd" min="1" value="${dt.day}"></div><div style="flex:2"><label>Month</label><select id="e-mm">${cal.months.map((mo, i) => `<option value="${i}" ${i === +dt.month ? 'selected' : ''}>${esc(mo.name)}</option>`).join('')}</select></div><div><label>Year</label><input type="number" id="e-y" value="${d.start.year}"></div>`;
    };
    const readStart = () => {
      const hr = Math.max(0, Math.min(23.99, +root.querySelector('#e-hr').value || 0)) / (+b.sci?.v?.dayHours || 24);
      if (!cal) { d.start = { year: +root.querySelector('#e-y').value || 1, day: Math.max(0, (+root.querySelector('#e-d').value || 1) - 1) + hr }; return; }
      const y = +root.querySelector('#e-y').value || 1, dt = { year: y, month: +root.querySelector('#e-mm').value, day: Math.max(1, +root.querySelector('#e-dd').value || 1) };
      d.start = { year: y, day: dayIndex(dt, cal) - daysBeforeYear(cal, y) + hr };
    };
    paint = () => {
      const k = kinds[d.kind] || kinds.cyclone, s = k.scale, m2 = d.motion;
      root.innerHTML = `<h2>${k.icon} ${isNew ? 'New weather event' : esc(d.name || k.name)}</h2>
      <div class="ev-grid"><div>
        <label>What is it?</label><select id="e-kind">${[['natural', 'Natural'], ['fantasy', 'Fantasy'], ['custom', 'Your own']].map(([g, l]) => grp(g).length ? `<optgroup label="${l}">${grp(g).map(([id, kk]) => `<option value="${id}" ${id === d.kind ? 'selected' : ''}>${kk.icon} ${esc(kk.name)}</option>`).join('')}</optgroup>` : '').join('')}</select>
        ${k.hint ? `<p class="muted small" style="margin:4px 0 0">${esc(k.hint)}</p>` : ''}
        <label>Name <span class="muted small">(optional: “Cyclone Ilsa”, “The Red Hours”)</span></label><input id="e-name" value="${esc(d.name)}" placeholder="${esc(k.name)}">
        <label>${esc(s.label)}</label>${s.num ? `<div class="row" style="gap:6px;align-items:center"><input type="range" id="e-sev" min="${s.num.min}" max="${s.num.max}" step="${s.num.step}" value="${d.severity ?? s.num.def}" style="flex:1"><input type="number" id="e-sevn" min="${s.num.min}" max="${s.num.max}" step="${s.num.step}" value="${d.severity ?? s.num.def}" style="width:90px"> <span class="small">${esc(s.num.unit)}</span></div>`
          : `<select id="e-sev">${s.steps.map((l, i) => `<option value="${i}" ${+d.severity === i ? 'selected' : ''}>${esc(l)}</option>`).join('')}</select>`}
        <label>Cause</label><div class="row" style="gap:6px;flex-wrap:wrap"><select id="e-cause" style="width:auto">${[['nature', '🌍 Nature'], ['spell', '🪄 A spell'], ['divine', '✨ A god or a curse'], ['other', '❔ Something else']].map(([v, l]) => `<option value="${v}" ${d.cause.kind === v ? 'selected' : ''}>${l}</option>`).join('')}</select>
          ${d.cause.kind === 'spell' ? `<input id="e-spell" list="e-spells" value="${esc(d.cause.spell)}" placeholder="Which spell?" style="flex:1;min-width:140px"><datalist id="e-spells">${P.SPELLS.map(x => `<option value="${esc(x)}">`).join('')}</datalist>` : ''}
          ${d.cause.kind !== 'nature' ? `<select id="e-by" style="flex:1;min-width:140px"><option value="">Who or what caused it?</option>${W().entries.filter(e => ['character', 'faction', 'creature', 'item'].includes(e.type)).sort((a, z) => a.name.localeCompare(z.name)).map(e => `<option value="${e.id}" ${d.cause.by === e.id ? 'selected' : ''}>${TYPES[e.type]?.ih || ''} ${esc(e.name)}</option>`).join('')}</select>` : ''}</div>
        ${k.group === 'fantasy' || k.group === 'custom' || d.cause.kind !== 'nature' ? `<details class="ev-more" ${d.custom?.tempSet !== undefined && d.custom.tempSet !== '' || d.custom?.dT || d.custom?.chaos ? 'open' : ''}><summary>Weather it brings</summary>
          <div class="row" style="gap:8px;flex-wrap:wrap"><div><label>Set the temperature to</label><input type="number" id="e-tset" value="${d.custom?.tempSet ?? ''}" placeholder="leave blank" style="width:110px"> °C</div><div><label>Or change it by</label><input type="number" id="e-dt" value="${d.custom?.dT ?? ''}" placeholder="0" style="width:90px"> °C</div><div><label>Chaos</label><input type="range" id="e-chaos" min="0" max="100" value="${d.custom?.chaos || 0}"> <span class="small" id="e-chaosv">${d.custom?.chaos || 0}%</span></div></div>
          <p class="muted small" style="margin:2px 0 0">Set the temperature to ignore the planet and its seasons entirely inside the area. Chaos makes it swing wildly from day to day.</p></details>` : ''}
      </div><div>
        <label>Where</label><div class="row" style="gap:6px;align-items:center;flex-wrap:wrap"><span class="small">${m2.mode === 'path' && m2.path.length ? `Starts at ${latTxt(m2.path[0][0])}, ${lonTxt(m2.path[0][1])}` : `${latTxt(d.lat)}, ${lonTxt(d.lon)}`}</span><button class="small" id="e-pick">🗺 ${m2.mode === 'path' ? 'Draw its path' : 'Pick on the map'}</button></div>
        <label>Reaches</label><div class="row" style="gap:6px;align-items:center"><input type="number" id="e-rad" min="0.1" step="any" value="${d.radius}" style="width:110px"> <span class="small">km around its centre</span></div>
        <label>How it moves</label><div class="seg small" style="width:auto">${[['still', '📍 Stays put'], ['circulate', '🌐 Circles the globe'], ['path', '〰 Travels along a path']].map(([v, l]) => `<button data-mv="${v}" class="${m2.mode === v ? 'on' : ''}">${l}</button>`).join('')}</div>
        ${m2.mode === 'circulate' ? `<div class="row" style="gap:6px;align-items:center;margin-top:6px;flex-wrap:wrap"><span class="small">Once round in</span><input type="number" id="e-lap" min="0.1" step="any" value="${m2.days}" style="width:80px"><span class="small">days, heading</span><select id="e-dir" style="width:auto"><option value="east" ${m2.dir !== 'west' ? 'selected' : ''}>east</option><option value="west" ${m2.dir === 'west' ? 'selected' : ''}>west</option></select></div>` : ''}
        ${m2.mode === 'path' ? `<div class="row" style="gap:6px;align-items:center;margin-top:6px;flex-wrap:wrap"><span class="small">Takes</span><input type="number" id="e-trip" min="0.05" step="any" value="${m2.days}" style="width:80px"><span class="small">days to travel the whole path</span><span class="muted small" id="e-speed"></span></div>
          <label>At the end of the path</label><select id="e-end">${Object.entries(P.ENDS).map(([v, l]) => `<option value="${v}" ${m2.end === v ? 'selected' : ''}>${l}</option>`).join('')}</select>` : ''}
        <label>When it starts</label><div class="row" style="gap:6px">${startFields()}<div><label>Hour</label><input type="number" id="e-hr" min="0" max="23" value="${Math.floor((d.start.day % 1) * (+b.sci?.v?.dayHours || 24))}"></div></div>
        <div class="row" style="gap:8px;align-items:center;margin-top:6px;flex-wrap:wrap"><label class="row shrink" style="margin:0;gap:6px;font-weight:400"><input type="checkbox" id="e-perm" ${d.permanent ? 'checked' : ''} style="width:auto"> Permanent</label>${d.permanent ? '' : `<span class="small">Lasts</span><input type="number" id="e-days" min="0.05" step="any" value="${d.days}" style="width:80px"><span class="small">days</span>`}</div>
        <label class="row shrink" style="margin:10px 0 0;gap:6px;font-weight:400"><input type="checkbox" id="e-codex" ${d.inCodex ? 'checked' : ''} style="width:auto"> 📚 Give it an Encyclopaedia entry (searchable, in the Web, @-linkable)</label>
        <label class="row shrink" style="margin:4px 0 0;gap:6px;font-weight:400"><input type="checkbox" id="e-tl" ${d.onTimeline ? 'checked' : ''} style="width:auto"> ⏳ Put its start and end on the Timeline</label>
      </div></div>
      <label>Notes <span class="muted small">(what happened, who was there, what it left behind; type @ to link)</span></label>${editorHTML('e-notes', d.notes, 6)}
      <div class="modal-actions">${isNew ? '' : '<button class="danger" data-a="del" style="margin-right:auto">Delete</button>'}<button data-a="no">Cancel</button><button class="primary" data-a="yes">${isNew ? 'Add it' : 'Save'}</button></div>`;
      wire();
    };
    const keep = () => { // read everything on screen into the draft
      const q = s2 => root.querySelector(s2);
      d.name = q('#e-name')?.value.trim() ?? d.name;
      const k = kinds[d.kind]; if (q('#e-sevn')) d.severity = +q('#e-sevn').value; else if (q('#e-sev')) d.severity = +q('#e-sev').value;
      if (q('#e-spell')) d.cause.spell = q('#e-spell').value; if (q('#e-by')) d.cause.by = q('#e-by').value;
      if (q('#e-tset')) { d.custom = d.custom || {}; d.custom.tempSet = q('#e-tset').value; d.custom.dT = +q('#e-dt').value || 0; d.custom.chaos = +q('#e-chaos').value || 0; }
      d.radius = Math.max(0.1, +q('#e-rad')?.value || k.radius);
      if (q('#e-lap')) { d.motion.days = Math.max(0.1, +q('#e-lap').value || 10); d.motion.dir = q('#e-dir').value; }
      if (q('#e-trip')) { d.motion.days = Math.max(0.05, +q('#e-trip').value || 3); d.motion.end = q('#e-end').value; }
      readStart();
      d.permanent = q('#e-perm').checked; if (q('#e-days')) d.days = Math.max(0.05, +q('#e-days').value || 1);
      d.inCodex = q('#e-codex').checked; d.onTimeline = q('#e-tl').checked;
      d.notes = q('#e-notes')?.value ?? d.notes;
    };
    const wire = () => {
      const q = s2 => root.querySelector(s2);
      attachEditor(q('#e-notes'), v => { d.notes = v; });
      q('#e-kind').onchange = e => { keep(); const nk = kinds[e.target.value]; d.kind = e.target.value; d.radius = nk.radius; d.severity = nk.scale.num ? nk.scale.num.def : Math.min(2, (nk.scale.steps?.length || 1) - 1); if (isNew || !d.motion.path?.length) { d.motion.mode = nk.move || 'still'; d.motion.days = d.motion.mode === 'circulate' ? 12 : 4; } paint(); };
      q('#e-cause').onchange = e => { keep(); d.cause.kind = e.target.value; paint(); };
      if (q('#e-sevn')) { q('#e-sev').oninput = e => { q('#e-sevn').value = e.target.value; }; q('#e-sevn').oninput = e => { q('#e-sev').value = e.target.value; }; }
      q('#e-chaos')?.addEventListener('input', e => { q('#e-chaosv').textContent = e.target.value + '%'; });
      root.querySelectorAll('[data-mv]').forEach(x => x.onclick = () => { keep(); d.motion.mode = x.dataset.mv; d.motion.days = d.motion.mode === 'circulate' ? 12 : 4; if (d.motion.mode === 'circulate') d.motion.dir = Math.abs(d.lat) >= 30 && Math.abs(d.lat) < 62 ? 'east' : 'west'; paint(); });
      q('#e-perm').onchange = () => { keep(); paint(); };
      q('#e-pick').onclick = () => { keep(); mapDialog(b, d, () => eventDialog(b, p, { draft: d, onDone })); };
      const sp = q('#e-speed'); if (sp && d.motion.path?.length > 1) { const km = pathKm(b, d.motion.end === 'loop' ? [...d.motion.path, d.motion.path[0]] : d.motion.path); sp.textContent = `(${Math.round(km).toLocaleString()} km, about ${Math.round(km / (d.motion.days * 24))} km/h)`; }
      q('[data-a=no]').onclick = closeModal;
      q('[data-a=del]')?.addEventListener('click', async () => {
        const hasE = p.entryId && getEntry(p.entryId);
        if (!(await confirmDialog(`Delete ${p.name || P.kindOf(p).name}?${hasE ? ' Its Encyclopaedia entry goes too.' : ''}`))) return;
        P.removeEvent(p, { entry: !!hasE }); closeModal(); onDone?.(); toast('Event deleted');
      });
      q('[data-a=yes]').onclick = () => {
        keep();
        if (d.motion.mode === 'path' && (d.motion.path?.length || 0) < 2) { toast('Draw its path on the map first (at least two points), or choose another way it moves'); return; }
        if (d.motion.mode === 'path') { d.lat = d.motion.path[0][0]; d.lon = d.motion.path[0][1]; }
        const target = p || d; if (p) Object.assign(p, d);
        P.saveEvent(target, b); closeModal(); onDone?.(target); toast(isNew ? `${P.kindOf(target).icon} Added ${target.name || P.kindOf(target).name}` : 'Saved');
      };
    };
    paint();
  });
}
const pathKm = (b, path) => { const R = +b.sci?.v?.radiusKm || 6371, D = Math.PI / 180; let s = 0; for (let i = 1; i < path.length; i++) { const a = path[i - 1], z = path[i], dl = (z[0] - a[0]) * D, dn = (z[1] - a[1]) * D, h = Math.sin(dl / 2) ** 2 + Math.cos(a[0] * D) * Math.cos(z[0] * D) * Math.sin(dn / 2) ** 2; s += 2 * Math.asin(Math.min(1, Math.sqrt(h))) * R; } return s; };

// ---------- the flat map: pick a spot, or draw a path ----------
async function mapDialog(b, d, done) {
  const mp = worldMapOf(b), tex = mp ? (await mapTexture(mp).catch(() => null))?.tex : null, isPath = d.motion.mode === 'path';
  let path = (d.motion.path || []).map(x => [...x]), pt = [d.lat, d.lon], drag = -1;
  openModal(`<h2>🗺 ${isPath ? 'Draw its path' : 'Where is it?'}</h2>
    <p class="muted small" style="margin-top:0">${isPath ? 'Click to add points along the way; drag a point to move it, right-click a point to remove it. The path follows the curve of the world between points.' : 'Click where it is centred.'} ${mp ? '' : `${esc(b.name)} has no whole-world map yet, so this is a plain grid of latitude and longitude.`}</p>
    <div class="ev-map"><canvas id="evm" width="1440" height="720"></canvas></div>
    <div class="row" style="gap:6px;margin-top:6px;align-items:center"><span class="small" id="evm-at"></span><span style="flex:1"></span>${isPath ? '<button class="small" id="evm-undo">↶ Remove last point</button><button class="small" id="evm-clear">Clear</button>' : ''}</div>
    <div class="modal-actions"><button data-a="no">Cancel</button><button class="primary" data-a="ok">Done</button></div>`, m => {
    m.classList.add('modal-wide');
    const cv = m.querySelector('#evm'), g = cv.getContext('2d'), Wd = cv.width, H = cv.height;
    const X = lon => (lon + 180) / 360 * Wd, Y = lat => (90 - lat) / 180 * H;
    const toLL = e => { const r = cv.getBoundingClientRect(); return [Math.max(-89.9, Math.min(89.9, 90 - (e.clientY - r.top) / r.height * 180)), Math.max(-180, Math.min(180, (e.clientX - r.left) / r.width * 360 - 180))]; };
    const R = +b.sci?.v?.radiusKm || 6371, radDeg = (d.radius / R) * 180 / Math.PI;
    const draw = () => {
      if (tex) g.drawImage(tex.canvas, 0, 0, Wd, H); else { g.fillStyle = '#21405f'; g.fillRect(0, 0, Wd, H); }
      g.strokeStyle = 'rgba(255,255,255,.18)'; g.lineWidth = 1; for (let la = -60; la <= 60; la += 30) { g.beginPath(); g.moveTo(0, Y(la)); g.lineTo(Wd, Y(la)); g.stroke(); } for (let lo = -150; lo <= 150; lo += 30) { g.beginPath(); g.moveTo(X(lo), 0); g.lineTo(X(lo), H); g.stroke(); }
      g.strokeStyle = 'rgba(255,210,122,.45)'; g.beginPath(); g.moveTo(0, Y(0)); g.lineTo(Wd, Y(0)); g.stroke();
      const k = P.kindOf(d);
      if (isPath) {
        const full = d.motion.end === 'loop' && path.length > 2 ? [...path, path[0]] : path;
        g.strokeStyle = k.color; g.lineWidth = 3; g.setLineDash([10, 6]);
        for (let i = 1; i < full.length; i++) { g.beginPath(); let prev = null; for (let s = 0; s <= 24; s++) { const p2 = P.pathPoint([full[i - 1], full[i]], s / 24), x = X(p2[1]), y = Y(p2[0]); if (prev && Math.abs(x - prev) > Wd / 2) g.moveTo(x, y); else s ? g.lineTo(x, y) : g.moveTo(x, y); prev = x; } g.stroke(); }
        g.setLineDash([]);
        path.forEach((p2, i) => { g.beginPath(); g.arc(X(p2[1]), Y(p2[0]), i === 0 ? 10 : 7, 0, Math.PI * 2); g.fillStyle = i === 0 ? '#5fd38a' : i === path.length - 1 ? '#e05a3a' : '#fff'; g.fill(); g.lineWidth = 2; g.strokeStyle = '#000'; g.stroke(); });
        m.querySelector('#evm-at').textContent = path.length ? `${path.length} point${path.length === 1 ? '' : 's'} · ${Math.round(pathKm(b, path)).toLocaleString()} km · green is the start, red the end` : 'Click on the map to start the path.';
      } else {
        const rx = radDeg / Math.max(0.15, Math.cos(pt[0] * Math.PI / 180)) / 360 * Wd, ry = radDeg / 180 * H;
        g.fillStyle = k.color + '55'; g.strokeStyle = k.color; g.lineWidth = 2; g.beginPath(); g.ellipse(X(pt[1]), Y(pt[0]), Math.max(4, rx), Math.max(4, ry), 0, 0, Math.PI * 2); g.fill(); g.stroke();
        g.font = '28px sans-serif'; g.textAlign = 'center'; g.textBaseline = 'middle'; g.fillText(k.icon, X(pt[1]), Y(pt[0]));
        m.querySelector('#evm-at').textContent = `${latTxt(pt[0])}, ${lonTxt(pt[1])}`;
      }
    };
    const hit = e => { const r = cv.getBoundingClientRect(), sx = Wd / r.width; return path.findIndex(p2 => Math.hypot(X(p2[1]) - (e.clientX - r.left) * sx, Y(p2[0]) - (e.clientY - r.top) * sx) < 14); };
    cv.addEventListener('pointerdown', e => { if (e.button !== 0) return; if (!isPath) { pt = toLL(e); draw(); return; } const i = hit(e); if (i >= 0) { drag = i; cv.setPointerCapture(e.pointerId); } else { path.push(toLL(e)); draw(); } });
    cv.addEventListener('pointermove', e => { if (drag >= 0) { path[drag] = toLL(e); draw(); } });
    cv.addEventListener('pointerup', () => { drag = -1; });
    cv.addEventListener('contextmenu', e => { e.preventDefault(); const i = hit(e); if (i >= 0) { path.splice(i, 1); draw(); } });
    m.querySelector('#evm-undo')?.addEventListener('click', () => { path.pop(); draw(); });
    m.querySelector('#evm-clear')?.addEventListener('click', () => { path = []; draw(); });
    m.querySelector('[data-a=no]').onclick = () => { closeModal(); reopen(); };
    m.querySelector('[data-a=ok]').onclick = () => { if (isPath) d.motion.path = path; else { d.lat = +pt[0].toFixed(2); d.lon = +pt[1].toFixed(2); } closeModal(); reopen(); };
    draw();
  });
  // the event editor was replaced by this window: bring it back with the draft
  function reopen() { done(); }
}

// ---------- drawing events on a globe ----------
export function drawOnGlobe(ctx, project, b, year, t, N, { S }) {
  const R = +b.sci?.v?.radiusKm || 6371;
  for (const p of P.forBody(b)) {
    const k = P.kindOf(p), at = P.where(p, year, t, N), m = p.motion;
    if (m?.mode === 'path' && m.path?.length > 1 && (at || Math.abs(P.elapsed(p, year, t, N)) < N)) {
      const full = m.end === 'loop' ? [...m.path, m.path[0]] : m.path;
      ctx.save(); ctx.strokeStyle = k.color; ctx.globalAlpha = at ? 0.9 : 0.35; ctx.lineWidth = Math.max(1.5, S / 300); ctx.setLineDash([S / 90, S / 140]);
      ctx.beginPath(); let on = false; for (let s = 0; s <= 120; s++) { const q = P.pathPoint(full, s / 120), pr = project(q[0], q[1]); if (pr) { on ? ctx.lineTo(pr.x, pr.y) : ctx.moveTo(pr.x, pr.y); on = true; } else on = false; } ctx.stroke(); ctx.restore();
    }
    if (!at) continue;
    const c = project(at.lat, at.lon); if (!c) continue;
    // the area: a ring of points at its radius
    const rd = p.radius / R; ctx.save(); ctx.strokeStyle = k.color; ctx.fillStyle = k.color + '33'; ctx.lineWidth = Math.max(1.5, S / 280); ctx.beginPath(); let first = true;
    for (let a = 0; a <= 36; a++) { const brg = a / 36 * 2 * Math.PI, la1 = at.lat * Math.PI / 180, lo1 = at.lon * Math.PI / 180;
      const la2 = Math.asin(Math.sin(la1) * Math.cos(rd) + Math.cos(la1) * Math.sin(rd) * Math.cos(brg)), lo2 = lo1 + Math.atan2(Math.sin(brg) * Math.sin(rd) * Math.cos(la1), Math.cos(rd) - Math.sin(la1) * Math.sin(la2));
      const pr = project(la2 * 180 / Math.PI, lo2 * 180 / Math.PI); if (!pr) continue; first ? ctx.moveTo(pr.x, pr.y) : ctx.lineTo(pr.x, pr.y); first = false; }
    ctx.closePath(); ctx.fill(); ctx.stroke();
    ctx.font = `${Math.max(14, S / 22)}px sans-serif`; ctx.textAlign = 'center'; ctx.textBaseline = 'middle'; ctx.fillText(k.icon, c.x, c.y);
    ctx.font = `600 ${Math.max(10, S / 40)}px Inter, sans-serif`; ctx.fillStyle = '#fff'; ctx.strokeStyle = 'rgba(0,0,0,.7)'; ctx.lineWidth = 3; const lab = p.name || k.name; ctx.strokeText(lab, c.x, c.y + S / 22); ctx.fillText(lab, c.x, c.y + S / 22);
    ctx.restore();
  }
}
