// Weather events on a world: the list on its climate page, the editor, and the flat map for placing them and
// drawing their paths.
import { W, getEntry, TYPES } from '../store.js';
import { esc, openModal, closeModal, toast, confirmDialog, editorHTML, attachEditor } from '../util.js';
import * as P from '../science/phenomena.js';
import { FX, autoFill } from '../science/consequences.js';
import { worldMapOf, yearInfo } from '../science/climateData.js';
import { calendarFor } from '../science/panel.js';
import { mapTexture } from './globe.js';
import * as A from '../assets.js';
import { mapGeo } from '../science/consequences.js';
import { fromDayIndex, daysBeforeYear, dayIndex } from '../store.js';

const latTxt = v => `${Math.abs(Math.round(v * 10) / 10)}° ${v >= 0 ? 'N' : 'S'}`, lonTxt = v => `${Math.abs(Math.round(v * 10) / 10)}° ${v >= 0 ? 'E' : 'W'}`;

// ---------- the card on the climate page ----------
export function eventsCardHTML(b, year) {
  const evs = P.forBody(b), auto = b.sci?.climate?.autoStorms ? P.autoStorms(b, year).filter(a => !evs.some(p => p.fromAuto === a.id)) : [];
  return `<section class="card cl-ev-card"><div class="row" style="align-items:center;gap:8px;flex-wrap:wrap"><h3 style="margin:0">⚡ Weather events and disasters</h3><span class="muted small">on ${esc(b.name)}</span><span style="flex:1"></span>
    <label class="row shrink" style="margin:0;gap:6px;font-weight:400" title="Tropical cyclones that the climate makes each year, where the sea is hot enough"><input type="checkbox" id="ev-auto" ${b.sci?.climate?.autoStorms ? 'checked' : ''} style="width:auto"> 🌀 Natural storm seasons</label>
    <button class="small" id="ev-kinds" title="Make your own kinds of event">🛠 Your own kinds</button><button class="small primary" id="ev-add">＋ Weather event</button></div>
    ${b.sci?.climate?.autoStorms ? `<div class="ev-auto"><span class="small muted">${auto.length ? `The climate makes ${auto.length} cyclone${auto.length === 1 ? '' : 's'} this year. Keep one to name it, change it, or give it consequences.` : `No cyclones this year: the sea doesn’t get hot enough (about 26 °C), or there’s too little of it.`}</span>
      ${auto.map(a => `<span class="ev-chip">🌀 ${esc(a.name)} <span class="muted">cat ${a.severity + 1} · ${esc(P.dateText(b, a.start.year, a.start.day))}</span><button class="icon small" data-auto-show="${a.id}" title="Play it on the globe">▶</button><button class="icon small" data-auto-keep="${a.id}" title="Keep it as one of your events">＋</button></span>`).join('')}</div>` : ''}
    ${evs.length ? `<div class="ev-list">${evs.map(p => { const k = P.kindOf(p);
      return `<div class="ev-row" style="--tc:${esc(k.color)}"><span class="ev-ic">${k.icon}</span><div style="flex:1;min-width:0"><b>${esc(p.name || k.name)}</b> <span class="muted small">${esc(k.name)}${P.severityText(p) ? ' · ' + esc(P.severityText(p)) : ''}</span>
        <div class="small muted">${esc(P.dateText(b, p.start.year, p.start.day))}${p.permanent ? ' · permanent' : ` · ${+p.days || 1} day${+p.days === 1 ? '' : 's'}`} · ${p.motion?.mode === 'path' ? `travels a path (${p.motion.path.length} points)` : p.motion?.mode === 'circulate' ? 'drifts round the world' : `at ${latTxt(p.lat)}, ${lonTxt(p.lon)}`}${p.cause?.kind === 'spell' ? ` · 🪄 ${esc(p.cause.spell || 'a spell')}` : ''}</div></div>
        <button class="small" data-ev-show="${p.id}" title="Play it on the globe">▶ Show</button><button class="icon small" data-ev-edit="${p.id}" title="Edit">✎</button></div>`; }).join('')}</div>`
      : '<p class="muted small" style="margin:6px 0 0">None yet. Add a cyclone, an eruption, a mana storm or your own kind of event. It shows on the live weather globe, changes the forecast where it passes, and can go in the Encyclopaedia and the Timeline.</p>'}
  </section>`;
}
export function bindEventsCard(main, b, { onChange, onShow, at, year }) {
  main.querySelector('#ev-auto')?.addEventListener('change', e => { b.sci.climate.autoStorms = e.target.checked; import('../store.js').then(S => S.save()); onChange?.(); });
  main.querySelector('#ev-kinds')?.addEventListener('click', () => kindsDialog(onChange));
  const autoOf = id => P.autoStorms(b, year?.() ?? 1).find(a => a.id === id);
  main.querySelectorAll('[data-auto-show]').forEach(x => x.onclick = () => onShow?.(autoOf(x.dataset.autoShow)));
  main.querySelectorAll('[data-auto-keep]').forEach(x => x.onclick = () => { const a = autoOf(x.dataset.autoKeep); if (!a) return; const p = P.keepStorm(a, b); toast(`Kept ${p.name}`); eventDialog(b, p, { onDone: onChange }); });
  main.querySelector('#ev-add')?.addEventListener('click', () => eventDialog(b, null, { at: at?.(), onDone: onChange }));
  main.querySelectorAll('[data-ev-edit]').forEach(x => x.onclick = () => eventDialog(b, P.list().find(p => p.id === x.dataset.evEdit), { onDone: onChange }));
  main.querySelectorAll('[data-ev-show]').forEach(x => x.onclick = () => onShow?.(P.list().find(p => p.id === x.dataset.evShow)));
}

// ---------- the editor ----------
export function eventDialog(b, p, { at, onDone, draft } = {}) {
  const isNew = !p, today = P.todayOn(b);
  const d = draft || (p ? JSON.parse(JSON.stringify(p)) : null) || P.blank(b, 'cyclone', { lat: at?.lat, lon: at?.lon, year: at?.year ?? today.year, day: at?.day ?? today.day });
  d.cons = d.cons || { on: false, mode: 'temporary', lastsDays: '', autofill: true, effects: [] }; d.rules = d.rules || [];
  const kinds = P.kindsAll(), cal = calendarFor(b), yi = yearInfo(b);
  const consHTML = () => { const c = d.cons, k = kinds[d.kind] || kinds.cyclone, effs = c.on && c.autofill ? autoFill(d, k) : c.effects;
    return `<div class="ev-sec"><label class="row shrink" style="margin:0;gap:6px"><input type="checkbox" id="e-cons" ${c.on ? 'checked' : ''} style="width:auto"> <b>🌍 Real world consequences</b> <span class="muted small" style="font-weight:400">it leaves its mark on the land, the maps and the climate</span></label>
      ${c.on ? `<div class="row" style="gap:10px;align-items:center;flex-wrap:wrap;margin-top:6px"><div class="seg small" style="width:auto"><button data-cm="temporary" class="${c.mode !== 'permanent' ? 'on' : ''}">⏳ Temporary</button><button data-cm="permanent" class="${c.mode === 'permanent' ? 'on' : ''}">♾ Permanent</button></div>
        ${c.mode !== 'permanent' ? `<span class="small">Each effect lasts</span><input type="number" id="e-clast" min="0" step="any" value="${c.lastsDays ?? ''}" placeholder="auto" style="width:80px"><span class="small">days, then recovers</span>` : '<span class="small muted">Nothing recovers: the land stays changed.</span>'}
        <label class="row shrink" style="margin:0;gap:6px;font-weight:400"><input type="checkbox" id="e-cauto" ${c.autofill ? 'checked' : ''} style="width:auto"> ✨ Auto fill from the ${esc(k.scale.label.toLowerCase())}</label></div>
        <div class="ev-fx">${effs.map((e, i) => `<div class="ev-fx-row" data-fx="${i}"><select data-k="kind" ${c.autofill ? 'disabled' : ''}>${Object.entries(FX).map(([id, f]) => `<option value="${id}" ${e.kind === id ? 'selected' : ''}>${f.icon} ${esc(f.name)}</option>`).join('')}</select>
          <label title="How far it reaches">↔ <input type="number" data-k="radius" step="any" value="${+(+e.radius).toFixed(2)}" ${c.autofill ? 'disabled' : ''}> km</label>${e.inland != null ? `<label title="Only land this close to the sea">🏖 <input type="number" data-k="inland" step="any" value="${+(+e.inland).toFixed(2)}" ${c.autofill ? 'disabled' : ''}> km in</label>` : ''}
          <label title="Days to reach its full extent">grows <input type="number" data-k="ramp" step="any" value="${+(+e.ramp).toFixed(2)}" ${c.autofill ? 'disabled' : ''}> d</label>${c.mode !== 'permanent' ? `<label title="Days it stays at full strength">holds <input type="number" data-k="hold" step="any" value="${Math.round(+e.hold)}" ${c.autofill ? 'disabled' : ''}> d</label><label title="Days to recover afterwards">heals <input type="number" data-k="recover" step="any" value="${Math.round(+e.recover)}" ${c.autofill ? 'disabled' : ''}> d</label>` : ''}
          <label title="Temperature change it causes (°C)">🌡 <input type="number" data-k="dT" step="any" value="${+e.dT || 0}" ${c.autofill ? 'disabled' : ''}></label>${d.motion.mode === 'path' ? `<label title="Along the whole path, not just its start"><input type="checkbox" data-k="along" ${e.along ? 'checked' : ''} ${c.autofill ? 'disabled' : ''} style="width:auto"> path</label>` : ''}${e.global ? '<span class="tag">whole world</span>' : ''}
          ${c.autofill ? '' : '<button class="icon small" data-fxdel title="Remove">✕</button>'}</div>`).join('') || '<p class="muted small">No lasting effects.</p>'}</div>
        ${c.autofill ? '<p class="muted small" style="margin:4px 0 0">Worked out from the kind and severity. Untick Auto fill to change any of it.</p>' : '<button class="small" id="e-fxadd">＋ Effect</button>'}` : ''}</div>`; };
  const rulesHTML = () => `<div class="ev-sec"><div class="row" style="gap:8px;align-items:center"><b>🎲 Rules at the table</b><span class="muted small">buffs, debuffs, saves and damage, in 5e terms</span><span style="flex:1"></span>${(P.RULES[d.kind] || kinds[d.kind]?.rules?.length) ? '<button class="small" id="e-rfill">Fill in the usual</button>' : ''}<button class="small" id="e-radd">＋ Rule</button></div>
    ${d.rules.map((r, i) => `<div class="ev-rule" data-rule="${i}"><input data-r="what" value="${esc(r.what)}" placeholder="What it affects (e.g. Ranged attacks, Concentration)"><input data-r="mod" value="${esc(r.mod)}" placeholder="Effect (advantage, disadvantage, +1d4, DC 12 Con save each hour…)"><button class="icon small" data-rdel title="Remove">✕</button></div>`).join('') || '<p class="muted small" style="margin:4px 0 0">None. They show on the GM Screen while it’s happening.</p>'}</div>`;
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
      ${consHTML()}${rulesHTML()}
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
      if (q('#e-cons')) { d.cons.on = q('#e-cons').checked; if (q('#e-clast')) d.cons.lastsDays = q('#e-clast').value === '' ? '' : +q('#e-clast').value; if (q('#e-cauto')) d.cons.autofill = q('#e-cauto').checked;
        if (!d.cons.autofill) root.querySelectorAll('[data-fx]').forEach(row => { const e = d.cons.effects[+row.dataset.fx]; if (!e) return; row.querySelectorAll('[data-k]').forEach(inp => { const kk = inp.dataset.k; e[kk] = inp.type === 'checkbox' ? inp.checked : kk === 'kind' ? inp.value : +inp.value; }); }); }
      root.querySelectorAll('[data-rule]').forEach(row => { const r = d.rules[+row.dataset.rule]; if (r) { r.what = row.querySelector('[data-r=what]').value; r.mod = row.querySelector('[data-r=mod]').value; } });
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
      q('#e-cons')?.addEventListener('change', () => { keep(); paint(); });
      root.querySelectorAll('[data-cm]').forEach(x => x.onclick = () => { keep(); d.cons.mode = x.dataset.cm; paint(); });
      q('#e-cauto')?.addEventListener('change', () => { const was = d.cons.autofill; keep(); if (was && !d.cons.autofill) d.cons.effects = autoFill(d, kinds[d.kind]); paint(); });
      q('#e-fxadd')?.addEventListener('click', () => { keep(); d.cons.effects.push({ id: Math.random().toString(36).slice(2, 8), kind: 'flood', radius: d.radius || 50, ramp: 1, hold: 14, recover: 30, dT: 0, rain: 1, along: d.motion.mode === 'path' }); paint(); });
      root.querySelectorAll('[data-fxdel]').forEach(x => x.onclick = () => { keep(); d.cons.effects.splice(+x.closest('[data-fx]').dataset.fx, 1); paint(); });
      q('#e-radd').onclick = () => { keep(); d.rules.push({ what: '', mod: '' }); paint(); };
      q('#e-rfill')?.addEventListener('click', () => { keep(); for (const r of P.RULES[d.kind] || kinds[d.kind]?.rules || []) if (!d.rules.some(x => x.what === r.what)) d.rules.push({ ...r }); paint(); });
      root.querySelectorAll('[data-rdel]').forEach(x => x.onclick = () => { keep(); d.rules.splice(+x.closest('[data-rule]').dataset.rule, 1); paint(); });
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
// the maps of a world that know where they sit on it (a whole-world map, or a map of part of it with its edges set)
function placedMaps(b) {
  const w = W(), wm = worldMapOf(b), ids = new Set([...(b.mapIds || []), ...w.maps.filter(m => b.entryId && m.placeId === b.entryId).map(m => m.id)]);
  const all = w.maps.filter(m => ids.has(m.id) && !m.layerOf && m.image);
  return all.map(m => ({ m, geo: mapGeo(m, m === wm) })).sort((a, z) => (z.m === wm) - (a.m === wm));
}
async function mapDialog(b, d, done, useId) {
  const isPath = d.motion.mode === 'path', maps = placedMaps(b), pick = maps.find(x => x.m.id === useId && x.geo) || maps.find(x => x.geo), mp = pick?.m || null, geo = pick?.geo || { latN: 90, latS: -90, lonW: -180, lonE: 180, whole: true };
  let tex = null;
  if (mp && geo.whole) tex = (await mapTexture(mp).catch(() => null))?.tex?.canvas || null;
  else if (mp) tex = await new Promise(res => { A.url(mp.image).then(u => { const im = new Image(); im.onload = () => res(im); im.onerror = () => res(null); im.src = u; }).catch(() => res(null)); });
  const aspect = geo.whole ? 0.5 : Math.min(1.4, Math.max(0.3, (mp?.h || 1) / (mp?.w || 2)));
  let path = (d.motion.path || []).map(x => [...x]), pt = [d.lat, d.lon], drag = -1;
  openModal(`<h2>🗺 ${isPath ? 'Draw its path' : 'Where is it?'}</h2>
    <p class="muted small" style="margin-top:0">${isPath ? 'Click to add points along the way; drag a point to move it, right-click a point to remove it. The path follows the curve of the world between points.' : 'Click where it is centred.'} ${mp ? '' : `${esc(b.name)} has no whole-world map yet, so this is a plain grid of latitude and longitude.`}</p>
    ${maps.length > 1 ? `<div class="row" style="gap:6px;align-items:center;margin-bottom:6px"><span class="small">Map</span><select id="evm-map" style="width:auto">${maps.map(x => `<option value="${x.m.id}" ${x.m === mp ? 'selected' : ''} ${x.geo ? '' : 'disabled'}>${esc(x.m.name)}${x.geo?.whole ? ' (whole world)' : x.geo ? '' : ' (set where it sits on its map page first)'}</option>`).join('')}</select><span class="muted small">use a map of a kingdom or a city to place it exactly</span></div>` : ''}
    <div class="ev-map"><canvas id="evm" width="1440" height="${Math.round(1440 * aspect)}"></canvas></div>
    <div class="row" style="gap:6px;margin-top:6px;align-items:center"><span class="small" id="evm-at"></span><span style="flex:1"></span>${isPath ? '<button class="small" id="evm-undo">↶ Remove last point</button><button class="small" id="evm-clear">Clear</button>' : ''}</div>
    <div class="modal-actions"><button data-a="no">Cancel</button><button class="primary" data-a="ok">Done</button></div>`, m => {
    m.classList.add('modal-wide');
    const cv = m.querySelector('#evm'), g = cv.getContext('2d'), Wd = cv.width, H = cv.height;
    const X = lon => (lon - geo.lonW) / (geo.lonE - geo.lonW) * Wd, Y = lat => (geo.latN - lat) / (geo.latN - geo.latS) * H;
    const toLL = e => { const r = cv.getBoundingClientRect(); return [Math.max(-89.9, Math.min(89.9, geo.latN + (geo.latS - geo.latN) * (e.clientY - r.top) / r.height)), Math.max(-180, Math.min(180, geo.lonW + (geo.lonE - geo.lonW) * (e.clientX - r.left) / r.width))]; };
    m.querySelector('#evm-map')?.addEventListener('change', ev => { if (isPath) d.motion.path = path; else { d.lat = +pt[0].toFixed(4); d.lon = +pt[1].toFixed(4); } closeModal(); mapDialog(b, d, done, ev.target.value); });
    const R = +b.sci?.v?.radiusKm || 6371, radDeg = (d.radius / R) * 180 / Math.PI;
    const draw = () => {
      if (tex) g.drawImage(tex, 0, 0, Wd, H); else { g.fillStyle = '#21405f'; g.fillRect(0, 0, Wd, H); }
      if (geo.whole) { g.strokeStyle = 'rgba(255,255,255,.18)'; g.lineWidth = 1; for (let la = -60; la <= 60; la += 30) { g.beginPath(); g.moveTo(0, Y(la)); g.lineTo(Wd, Y(la)); g.stroke(); } for (let lo = -150; lo <= 150; lo += 30) { g.beginPath(); g.moveTo(X(lo), 0); g.lineTo(X(lo), H); g.stroke(); }
        g.strokeStyle = 'rgba(255,210,122,.45)'; g.beginPath(); g.moveTo(0, Y(0)); g.lineTo(Wd, Y(0)); g.stroke(); }
      const k = P.kindOf(d);
      if (isPath) {
        const full = d.motion.end === 'loop' && path.length > 2 ? [...path, path[0]] : path;
        g.strokeStyle = k.color; g.lineWidth = 3; g.setLineDash([10, 6]);
        for (let i = 1; i < full.length; i++) { g.beginPath(); let prev = null; for (let s = 0; s <= 24; s++) { const p2 = P.pathPoint([full[i - 1], full[i]], s / 24), x = X(p2[1]), y = Y(p2[0]); if (prev && Math.abs(x - prev) > Wd / 2) g.moveTo(x, y); else s ? g.lineTo(x, y) : g.moveTo(x, y); prev = x; } g.stroke(); }
        g.setLineDash([]);
        path.forEach((p2, i) => { g.beginPath(); g.arc(X(p2[1]), Y(p2[0]), i === 0 ? 10 : 7, 0, Math.PI * 2); g.fillStyle = i === 0 ? '#5fd38a' : i === path.length - 1 ? '#e05a3a' : '#fff'; g.fill(); g.lineWidth = 2; g.strokeStyle = '#000'; g.stroke(); });
        m.querySelector('#evm-at').textContent = path.length ? `${path.length} point${path.length === 1 ? '' : 's'} · ${Math.round(pathKm(b, path)).toLocaleString()} km · green is the start, red the end` : 'Click on the map to start the path.';
      } else {
        const rx = radDeg / Math.max(0.15, Math.cos(pt[0] * Math.PI / 180)) / Math.abs(geo.lonE - geo.lonW) * Wd, ry = radDeg / Math.abs(geo.latN - geo.latS) * H;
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
    m.querySelector('[data-a=ok]').onclick = () => { if (isPath) d.motion.path = path; else { d.lat = +pt[0].toFixed(4); d.lon = +pt[1].toFixed(4); } closeModal(); reopen(); };
    draw();
  });
  // the event editor was replaced by this window: bring it back with the draft
  function reopen() { done(); }
}

// ---------- drawing events on a globe ----------
export function drawOnGlobe(ctx, project, b, year, t, N, { S }) {
  const R = +b.sci?.v?.radiusKm || 6371;
  for (const p of P.allFor(b, year)) {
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

// ---------- your own kinds of event ----------
export function kindsDialog(onDone) {
  const w = W(); w.phenomenonKinds = w.phenomenonKinds || [];
  let sel = null;
  openModal('<div id="kd"></div>', m => {
    m.classList.add('modal-wide');
    const root = m.querySelector('#kd');
    const paint = () => {
      const k = sel;
      root.innerHTML = `<h2>🛠 Your own kinds of event</h2><p class="muted small" style="margin-top:0">Make a kind once (a “Glass rain”, a “Wild Hunt storm”, a “Godfall”), then add as many events of it as you like. They appear under “Your own” when you add a weather event.</p>
        <div class="kd-grid"><div class="kd-list">${w.phenomenonKinds.map(x => `<button class="kd-item ${x === k ? 'on' : ''}" data-kd="${x.id}">${esc(x.icon || '⚡')} ${esc(x.name)}</button>`).join('')}<button class="small" id="kd-new">＋ New kind</button></div>
        <div>${k ? `<div class="row" style="gap:8px"><div style="width:80px"><label>Icon</label><input id="kd-ic" value="${esc(k.icon || '⚡')}"></div><div style="flex:1"><label>Name</label><input id="kd-name" value="${esc(k.name)}"></div><div style="width:90px"><label>Colour</label><input type="color" id="kd-col" value="${esc(k.color || '#b06bff')}"></div></div>
          <label>Description</label><input id="kd-hint" value="${esc(k.hint || '')}" placeholder="What it is, in a line">
          <label>How it’s measured</label><div class="row" style="gap:8px;flex-wrap:wrap"><input id="kd-sl" value="${esc(k.scale?.label || 'Strength')}" placeholder="Scale name" style="flex:1"><select id="kd-st" style="width:auto"><option value="steps" ${k.scale?.num ? '' : 'selected'}>Named levels</option><option value="num" ${k.scale?.num ? 'selected' : ''}>A number</option></select></div>
          ${k.scale?.num ? `<div class="row" style="gap:6px"><div><label>From</label><input type="number" id="kd-min" value="${k.scale.num.min}"></div><div><label>To</label><input type="number" id="kd-max" value="${k.scale.num.max}"></div><div><label>Unit</label><input id="kd-unit" value="${esc(k.scale.num.unit)}"></div></div>` : `<label>Levels, one per line</label><textarea id="kd-steps" rows="3">${esc((k.scale?.steps || []).join('\n'))}</textarea>`}
          <div class="row" style="gap:8px;flex-wrap:wrap"><div><label>Usual reach (km)</label><input type="number" id="kd-rad" value="${k.radius || 100}"></div><div><label>Usually</label><select id="kd-move"><option value="still" ${k.move === 'still' ? 'selected' : ''}>stays put</option><option value="circulate" ${k.move === 'circulate' ? 'selected' : ''}>circles the globe</option><option value="path" ${k.move === 'path' ? 'selected' : ''}>travels a path</option></select></div></div>
          <label>Weather it brings</label><div class="row" style="gap:10px;flex-wrap:wrap">${[['storm', 'Storms'], ['wet', 'Rain'], ['dry', 'Dry spells']].map(([f, l]) => `<label class="row shrink" style="margin:0;gap:4px;font-weight:400"><input type="checkbox" data-wx="${f}" ${k.weather?.[f] ? 'checked' : ''} style="width:auto"> ${l}</label>`).join('')}
            <label class="row shrink" style="margin:0;gap:4px;font-weight:400">Temperature ± <input type="number" id="kd-dt" value="${k.weather?.dTfix || ''}" style="width:70px"> °C</label><label class="row shrink" style="margin:0;gap:4px;font-weight:400"><input type="checkbox" id="kd-tint" ${k.weather?.tint ? 'checked' : ''} style="width:auto"> tint the sky its colour</label></div>
          <label>What it leaves on the land (with Real world consequences)</label><div class="kd-fx">${Object.entries(FX).map(([id, f]) => `<label class="row shrink" style="margin:0;gap:4px;font-weight:400"><input type="checkbox" data-fxk="${id}" ${(k.fx || []).includes(id) ? 'checked' : ''} style="width:auto"> ${f.icon} ${esc(f.name)}</label>`).join('')}</div>
          <label>Rules at the table</label><textarea id="kd-rules" rows="3" placeholder="One per line: what it affects: the effect (e.g. Spell attacks: disadvantage)">${esc((k.rules || []).map(r => `${r.what}: ${r.mod}`).join('\n'))}</textarea>
          <div class="row" style="gap:6px;margin-top:10px"><button class="danger small" id="kd-del">Delete this kind</button></div>` : '<p class="muted">Choose a kind, or make a new one.</p>'}</div></div>
        <div class="modal-actions"><button class="primary" data-a="ok">Done</button></div>`;
      root.querySelectorAll('[data-kd]').forEach(x => x.onclick = () => { read(); sel = w.phenomenonKinds.find(z => z.id === x.dataset.kd); paint(); });
      root.querySelector('#kd-new').onclick = () => { read(); sel = { id: 'my-' + Math.random().toString(36).slice(2, 7), name: 'New kind', icon: '⚡', color: '#b06bff', radius: 100, move: 'still', scale: { label: 'Strength', steps: ['Mild', 'Strong', 'Extreme'] }, weather: {}, fx: [], rules: [] }; w.phenomenonKinds.push(sel); paint(); };
      root.querySelector('#kd-st')?.addEventListener('change', e => { read(); sel.scale = e.target.value === 'num' ? { label: sel.scale.label, num: { min: 0, max: 10, step: 1, unit: '', def: 5 } } : { label: sel.scale.label, steps: ['Mild', 'Strong', 'Extreme'] }; paint(); });
      root.querySelector('#kd-del')?.addEventListener('click', async () => { if (P.list().some(p => p.kind === sel.id)) return toast('Some events are this kind; delete or change them first'); w.phenomenonKinds = w.phenomenonKinds.filter(z => z !== sel); sel = null; save2(); paint(); });
      root.querySelector('[data-a=ok]').onclick = () => { read(); save2(); closeModal(); onDone?.(); };
    };
    const read = () => {
      if (!sel || !root.querySelector('#kd-name')) return;
      const q = x => root.querySelector(x);
      sel.icon = q('#kd-ic').value.trim() || '⚡'; sel.name = q('#kd-name').value.trim() || 'Unnamed kind'; sel.color = q('#kd-col').value; sel.hint = q('#kd-hint').value;
      sel.scale.label = q('#kd-sl').value || 'Strength';
      if (sel.scale.num) { sel.scale.num.min = +q('#kd-min').value; sel.scale.num.max = +q('#kd-max').value; sel.scale.num.unit = q('#kd-unit').value; sel.scale.num.def = (sel.scale.num.min + sel.scale.num.max) / 2; sel.scale.num.step = Math.abs(sel.scale.num.max - sel.scale.num.min) > 20 ? 1 : 0.1; }
      else { const st = q('#kd-steps').value.split('\n').map(x => x.trim()).filter(Boolean).slice(0, 12); sel.scale.steps = st.length ? st : ['Mild']; }
      sel.radius = Math.max(0.1, +q('#kd-rad').value || 100); sel.move = q('#kd-move').value;
      sel.weather = {}; root.querySelectorAll('[data-wx]').forEach(x => { if (x.checked) sel.weather[x.dataset.wx] = true; }); if (+q('#kd-dt').value) sel.weather.dTfix = +q('#kd-dt').value;
      if (q('#kd-tint').checked) { const h = sel.color.replace('#', ''); sel.weather.tint = [0, 2, 4].map(i => parseInt(h.slice(i, i + 2), 16)); }
      sel.fx = [...root.querySelectorAll('[data-fxk]:checked')].map(x => x.dataset.fxk);
      sel.rules = q('#kd-rules').value.split('\n').map(l => { const i = l.indexOf(':'); return i > 0 ? { what: l.slice(0, i).trim(), mod: l.slice(i + 1).trim() } : l.trim() ? { what: l.trim(), mod: '' } : null; }).filter(Boolean);
    };
    const save2 = () => import('../store.js').then(S => S.save());
    paint();
  });
}
