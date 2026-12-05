import { isCelestial, kindOf as kindOfPlace } from '../places.js';
import { erasFor, eraCovers, eraStartIn, ERA_COLORS } from '../store.js';
import { W, uid, save, formatDate, dateKey, eraFor, dayIndex, fromDayIndex, monthDays, isLeapYear, daysBeforeYear, yearDays, relabelDates, calendarShapeChanged, brokenDates, suggestDate, yearLength, getEntry, mentionsIn, allCalendars, calOf, convertDate, epochFor, TYPES, flowOf, clockOf, materialDim, healDate } from '../store.js';
import { calendarFlowMaths } from './dimensions.js';
import { VERSIONS, versionOf, orbitFor, outOfDate, buildVersion } from '../science/calendars.js';
import { versionDialog } from '../science/versionDialog.js';
import * as PH from '../science/phenomena.js';
import { weatherOn, bodyForCalendar, seasonAtT } from '../science/climateData.js';
import { seasonAt } from '../science/climate.js';
import { skyOn, monthMarks, isMoonFestivalDay, moonsOfCalendar } from '../science/tides.js';
import { isSkyFestivalDay, SKY_RULES, zodiac } from '../science/sky.js';
import { seasonsOf } from '../science/climateData.js';
import { esc, md, openModal, closeModal, confirmDialog, editorHTML, attachEditor, typeColor, toast, searchDropdown, matchWords } from '../util.js';

export function datePickerHTML(id, d, calendar) {
  const cal = calendar ? calOf(calendar) : W().calendar;
  return `<div id="${id}" class="row" style="gap:6px">
    <input data-p="day" type="number" min="1" placeholder="Day" value="${d ? esc(d.day) : ''}" style="max-width:70px">
    <select data-p="month">${cal.months.map((m, i) => `<option value="${i}" ${d && +d.month === i ? 'selected' : ''}>${esc(m.name)}</option>`).join('')}</select>
    <input data-p="year" type="number" placeholder="Year" value="${d ? esc(d.year) : ''}" style="max-width:90px">
  </div>`;
}
export function readDatePicker(root, id) {
  const el = root.querySelector('#' + id);
  const v = k => el.querySelector(`[data-p=${k}]`).value;
  if (v('year') === '') return null;
  return { year: +v('year'), month: +v('month'), day: Math.max(1, +v('day') || 1) };
}

let showSessions = true;
let calView = null;
let tlMode = 'list';      // 'list' | 'chart'
let calZoom = 'month';    // 'month' | 'year' | 'decade'
let chartView = null;     // { t0, t1 } visible span of the overview, in years
let viewCalId = 'main';   // which calendar dates are shown in
let viewDay = null;       // a day you're looking at (main-calendar terms); never changes the world's date
const vcal = () => calOf(allCalendars().some(c => c.id === viewCalId) ? viewCalId : 'main');
const conv = d => d ? convertDate(d, 'main', vcal()) : d;
export const calLabel = c => c.name || (c.id === 'main' ? 'Main calendar' : 'Calendar') + (c.planetId && getEntry(c.planetId) ? ` · ${getEntry(c.planetId).name}` : '');

function items() {
  const w = W();
  const out = w.events.map(ev => ({ kind: 'event', ev, date: ev.date }));
  if (showSessions) for (const s of w.sessions) if (s.date) out.push({ kind: 'session', s, date: s.date });
  return out.sort((a, b) => dateKey(a.date) - dateKey(b.date));
}

export function render(main) {
  const w = W();
  const cal = w.calendar, vc = vcal();
  { const h = healDate(cal.current, cal); if (h !== cal.current) { cal.current = h; save({ keepTime: true }); } }
  if (!calView) { const c = conv(cal.current); calView = { year: c.year, month: c.month }; }
  if (!(calView.month < vcal().months.length)) calView.month = Math.max(0, vcal().months.length - 1);
  const list = items();
  let lastEra;
  const listHTML = list.length ? `<div class="timeline">${list.map(it => {
          const era = eraFor(+conv(it.date).year, vc);
          const head = era?.id !== lastEra?.id || (!era && lastEra === undefined) ? `<div class="tl-era" ${era ? `style="--ec:${esc(era.color || 'var(--accent)')}"` : ''}>${esc(era ? era.name : 'Before recorded eras')}${era ? ` <button class="icon small shrink tl-era-ed" data-era-ed="${era.id}" title="Edit this era">✎</button>` : ''}</div>` : '';
          lastEra = era;
          if (it.kind === 'session') return head + `<div class="tl-item" style="--tc:var(--accent)"><a class="card" href="#/session/${it.s.id}" style="display:block;text-decoration:none;color:inherit">
            <div class="tl-date">${esc(formatDate(conv(it.date), true, vc))}</div><b>🎲 Session ${it.s.number}: ${esc(it.s.title)}</b>
            ${it.s.recap ? `<div class="prose small muted">${md(it.s.recap.split('\n')[0])}</div>` : ''}</a></div>`;
          const ev = it.ev;
          const first = [...mentionsIn(ev.desc)].map(getEntry).find(Boolean);
          return head + `<div class="tl-item" style="--tc:${first ? typeColor(first.type) : 'var(--muted)'}"><div class="card">
            <div class="row"><div class="tl-date">${esc(formatDate(conv(ev.date), true, vc))}</div>
              <button class="icon small shrink" data-edit="${ev.id}">✎</button><button class="icon small shrink" data-del="${ev.id}">🗑</button></div>
            <b>${esc(ev.title)}</b><div class="prose">${md(ev.desc)}</div></div></div>`;
        }).join('')}</div>` : `<div class="empty"><div class="big">⏳</div>Record wars, births, coronations and prophecies. Sessions with an in-world date appear here too.</div>`;
  const sideHTML = `<div class="card side-box" id="cal"></div>
        <div class="card side-box era-box"><div class="row" style="align-items:center;gap:6px"><h4 style="margin:0;flex:1">Eras <span class="muted small" style="font-weight:400;text-transform:none;letter-spacing:0">· ${esc(eraViewLabel())}</span></h4><button class="small shrink" id="era-add" title="Add an era">＋ Era</button></div>
          ${shownEras().length ? shownEras().map(e => { const on = eraCovers(e, vc), st = on ? eraStartIn(e, vc) : +e.start, sc = on ? vc : calOf(e.startCal);
            return `<div class="era-row" style="--ec:${esc(e.color || 'var(--accent)')}"><span class="era-sw"></span><div style="flex:1;min-width:0"><b>${esc(e.name)}</b>${e.abbr ? ` <span class="muted small">(${esc(e.abbr)})</span>` : ''}
              <div class="muted small">from year ${st}${sc !== vc ? ` of ${esc(calLabel(sc))}` : ''} · ${esc(scopeText(e))}</div>${e.notes ? `<div class="prose small">${md(e.notes.split('\n')[0].slice(0, 160))}</div>` : ''}</div>
              <button class="icon small shrink" data-era-ed="${e.id}" title="Edit">✎</button></div>`; }).join('')
            : `<p class="muted small">${W().eras.length ? 'No eras in this view. Change the Eras switch at the top, or add one.' : 'None yet. Eras name stretches of history (the Age of Embers, the Second Reign) and label the years inside them.'}</p>`}</div>`;
  main.innerHTML = `
    <div class="page-head"><h1>Timeline</h1>
      <div class="seg small" id="tlmode"><button data-tm="list" class="${tlMode === 'list' ? 'on' : ''}">☰ List</button><button data-tm="chart" class="${tlMode === 'chart' ? 'on' : ''}">⟷ Overview</button><button data-tm="cosmos" class="${tlMode === 'cosmos' ? 'on' : ''}" title="Every world's calendar side by side">🪐 Cosmos timeline</button></div>
      <label class="row shrink" style="margin:0;gap:6px;color:var(--text)"><input type="checkbox" id="ss" ${showSessions ? 'checked' : ''}> Show sessions</label>
      <input id="tl-find" class="page-search" placeholder="🔍 Find an event…"><button id="calset">🗓 Calendar settings</button><button class="primary" id="add">＋ Event</button></div>
    <p class="row tl-nowrow"><span class="tl-now"><span class="muted">Today in-world:</span> <b>${esc(formatDate(conv(cal.current), true, vc))}</b>${seasonOf(conv(cal.current), vc) ? ` <span class="tag">${esc(seasonOf(conv(cal.current), vc))}</span>` : ''}</span>
      ${viewDay ? `<span class="tl-viewing" title="The day you’re looking at (today in-world doesn’t change)"><span>👁</span><b>${esc(formatDate(conv(viewDay), true, vc))}</b><button class="small" id="tl-vd" title="Look at another day">📅</button><button class="small primary" id="tl-present" title="Back to today in-world">⏮ Present</button></span>` : `<button class="small" id="tl-vd" title="Look at another day: moves the calendar and the overview there, without changing today in-world">📅 View a day</button>`}</p>
    <p class="row tl-ctlrow">${allCalendars().length > 1 ? `<label class="row shrink" style="margin:0;gap:6px"><span class="muted small">Show dates in</span><select id="vcal" style="width:auto">${allCalendars().map(c => `<option value="${c.id}" ${c === vc ? 'selected' : ''}>${esc(calLabel(c))}</option>`).join('')}</select></label>` : ''}${versionSeg(vc)}<span class="tl-bars">${eraSwitch()}${calSwitch()}</span></p>
    ${tlMode === 'cosmos' ? `
      <div class="card tl-chart-card"><div class="tl-chart-tools"><span class="muted small">${esc(calViewLabel())} · click a calendar’s name to see dates in it</span><span style="flex:1"></span>
        <button class="small" id="ct-out">－</button><button class="small" id="ct-in">＋</button><button class="small" id="ct-fit">⤢ Fit</button></div>
        <div class="ct-scroll" id="ct-scroll"><div class="tl-chart ct-chart" id="cchart"><canvas></canvas><div class="tl-tip hidden" id="ctip"></div></div></div>
        <div class="ct-grip" id="ct-grip" title="Drag to make the timeline taller or shorter"></div>
        <p class="muted small" style="margin:6px 0 0">Each band is one calendar. An event sits at the same moment in all of them: hover it to see its date in each. Scroll to zoom, drag to move. ${allCalendars().length < 2 ? 'Add planet calendars in 🗓 Calendar settings (or from a planet in the Cosmos) to compare worlds.' : ''}</p></div>
      <div class="tl-under">${sideHTML}</div>`
    : tlMode === 'chart' ? `
      <div class="card tl-chart-card"><div class="tl-chart-tools"><span class="muted small">Scroll to zoom · drag to move · hover for dates · click an event to open it</span>
        <button class="small" id="tz-out">－</button><button class="small" id="tz-in">＋</button><button class="small" id="tz-fit">⤢ Fit</button></div>
        <div class="tl-chart" id="chart"><canvas></canvas><div class="tl-tip hidden" id="tip"></div></div></div>
      <div class="tl-under">${sideHTML}</div>`
    : `<div class="entry-layout"><div>${listHTML}</div><div>${sideHTML}</div></div>`}`;
  drawCal(main);
  main.querySelector('#ss').onchange = e => { showSessions = e.target.checked; render(main); };
  main.querySelector('#vcal')?.addEventListener('change', e => { viewCalId = e.target.value; calView = null; render(main); });
  main.querySelectorAll('[data-tm]').forEach(b => b.onclick = () => { tlMode = b.dataset.tm; render(main); });
  main.querySelector('#add').onclick = () => eventDialog(null, main);
  main.querySelector('#calset').onclick = () => calendarDialog(main);
  main.querySelectorAll('[data-ev]').forEach(b => b.onclick = () => { const v = eraView(); if (b.dataset.ev === 'some') return pickErasDialog(main); v.mode = b.dataset.ev; save(); render(main); });
  main.querySelectorAll('[data-cv]').forEach(b => b.onclick = () => { const v = calFilter(); if (b.dataset.cv === 'some') return pickCalsDialog(main); v.mode = b.dataset.cv; save(); render(main); });
  main.querySelector('#era-add')?.addEventListener('click', () => eraDialog(null, main));
  main.querySelectorAll('[data-era-ed]').forEach(b => b.onclick = () => eraDialog(W().eras.find(e => e.id === b.dataset.eraEd), main));
  main.querySelectorAll('[data-ver]').forEach(b => b.onclick = () => versionDialog(vc, () => { calView = null; render(main); }, b.dataset.ver));
  main.querySelector('#tl-drift')?.addEventListener('click', () => driftDialog(main));
  main.querySelector('#tl-broken')?.addEventListener('click', () => fixDatesDialog(main));
  main.querySelector('#tl-vd')?.addEventListener('click', () => viewDayDialog(main));
  // find an event or session: jump the calendar and the overview to its day
  searchDropdown(main.querySelector('#tl-find'), q => items().map(it => ({ ...it, title: it.ev?.title || it.s?.title || it.s?.name || '', desc: it.ev?.desc || it.s?.notes || '' })).filter(it => matchWords(it.title + ' ' + it.desc, q)).map(it => ({ label: it.title || 'Untitled', icon: it.kind === 'session' ? '🎲' : '⏳', sub: formatDate(conv(it.date), false, vcal()),
    pick: () => { viewDay = { ...it.date }; const c = conv(it.date); calView = { year: c.year, month: c.month }; calZoom = 'month'; render(main); } })));
  main.querySelector('#tl-present')?.addEventListener('click', () => { viewDay = null; calView = null; chartView = null; render(main); });
  main.querySelectorAll('[data-edit]').forEach(b => b.onclick = () => eventDialog(w.events.find(e => e.id === b.dataset.edit), main));
  main.querySelectorAll('[data-del]').forEach(b => b.onclick = async () => {
    if (await confirmDialog('Delete this event?')) { w.events = w.events.filter(e => e.id !== b.dataset.del); save(); render(main); }
  });
  if (tlMode === 'chart') return drawChart(main, list);
  if (tlMode === 'cosmos') return drawCosmosChart(main, list);
}

// Yours / Merged / Scientific, for calendars whose planet has an orbit worked out
function versionSeg(cal) {
  const cur = versionOf(cal), o = orbitFor(cal);
  if (o.why && cur === 'yours') return '';
  return `<span class="seg small shrink tl-ver" title="Count the days your way, kept in step with the orbit, or as the orbit says">${Object.entries(VERSIONS).map(([k, l]) => `<button data-ver="${k}" class="${cur === k ? 'on' : ''}">${l}</button>`).join('')}</span>${outOfDate(cal) ? '<button class="sci-warn small tl-drift" id="tl-drift" title="See what changed and fix it">⚠ orbit changed</button>' : ''}${(() => { const n = brokenDates().length; return n ? `<button class="sci-warn small tl-drift" id="tl-broken" title="Dates pointing at a month or day this calendar no longer has">⚠ ${n} date${n === 1 ? '' : 's'} to fix</button>` : ''; })()}`;
}

// ---------- eras: their own layer over every calendar ----------
// the Eras switch: every era, the ones on the calendar you're viewing, or the ones on calendars you pick
export function eraView() { const st = W().settings; if (!st.eraView) st.eraView = { mode: 'all', eras: [] }; const v = st.eraView; if (!Array.isArray(v.eras)) { v.eras = []; if (v.mode === 'some') v.mode = 'all'; } return v; }
export function calFilter() { const st = W().settings; if (!st.calView) st.calView = { mode: 'all', cals: [] }; return st.calView; }
const eraViewLabel = () => { const v = eraView(); return v.mode === 'this' ? `${calLabel(vcal())}’s eras` : v.mode === 'some' ? `${v.eras.length} chosen era${v.eras.length === 1 ? '' : 's'}` : 'all eras'; };
const calViewLabel = () => { const v = calFilter(), n = shownCalendars().length; return v.mode === 'this' ? `Showing ${calLabel(vcal())}` : v.mode === 'some' ? `Showing ${n} chosen calendar${n === 1 ? '' : 's'}` : `Showing all ${n} calendars`; };
function shownEras() {
  const v = eraView(), all = W().eras || [], vc = vcal();
  const list = v.mode === 'this' ? all.filter(e => eraCovers(e, vc)) : v.mode === 'some' ? all.filter(e => v.eras.includes(e.id)) : all;
  return [...list].sort((a, b) => (eraCovers(a, vc) ? eraStartIn(a, vc) : eraStartIn(a, 'main')) - (eraCovers(b, vc) ? eraStartIn(b, vc) : eraStartIn(b, 'main')));
}
// which calendars the Cosmos timeline shows: all, the one you're viewing, or the ones you tick
export function shownCalendars() {
  const v = calFilter(), cals = allCalendars();
  const list = v.mode === 'this' ? [vcal()] : v.mode === 'some' ? cals.filter(c => v.cals.includes(c.id)) : cals;
  return list.length ? list : cals;
}
const scopeText = e => e.scope === 'all' ? 'all calendars' : (e.cals || []).map(id => allCalendars().find(c => c.id === id)).filter(Boolean).map(calLabel).join(', ') || 'no calendars';
const barHTML = (key, label, opts, v, title) => `<span class="seg small shrink tl-bar" title="${title}"><span class="muted small tl-bar-l">${label}:</span>${opts.map(([k, l]) => `<button data-${key}="${k}" class="${v.mode === k ? 'on' : ''}">${l}</button>`).join('')}</span>`;
function eraSwitch() {
  const v = eraView();
  return barHTML('ev', 'Eras', [['all', 'All eras'], ['this', 'This calendar’s eras'], ['some', v.mode === 'some' ? `Select eras (${v.eras.length})…` : 'Select eras…']], v, 'Which eras to show: in the Eras box and as shading on the timelines');
}
function calSwitch() {
  const v = calFilter();
  if (allCalendars().length < 2) return '';
  return barHTML('cv', 'Calendars', [['all', 'All calendars'], ['this', 'This calendar'], ['some', v.mode === 'some' ? `Select calendars (${v.cals.length})…` : 'Select calendars…']], v, 'Which calendars the Cosmos timeline shows, one band each');
}
function pickErasDialog(main) {
  const v = eraView(), all = W().eras || [], cur = new Set(v.mode === 'some' ? v.eras : all.map(e => e.id));
  if (!all.length) return toast('No eras yet: add one with ＋ Era');
  openModal(`<h2>Show these eras</h2>
    <p class="muted small" style="margin-top:0">Ticked eras appear in the Eras box and as shading on the timelines. Year labels still use every era on a calendar.</p>
    <div class="era-cals">${all.map(e => `<label class="chk-row"><input type="checkbox" data-pe="${e.id}" ${cur.has(e.id) ? 'checked' : ''} style="width:auto"> <span class="era-sw" style="--ec:${esc(e.color || 'var(--accent)')};margin:0"></span><span>${esc(e.name)} <span class="muted small">· ${esc(scopeText(e))}</span></span></label>`).join('')}</div>
    <div class="modal-actions"><button data-a="all" style="margin-right:auto">All</button><button data-a="none">None</button><button data-a="no">Cancel</button><button class="primary" data-a="yes">Show these</button></div>`, m => {
    m.querySelector('[data-a=no]').onclick = closeModal;
    m.querySelector('[data-a=all]').onclick = () => m.querySelectorAll('[data-pe]').forEach(x => { x.checked = true; });
    m.querySelector('[data-a=none]').onclick = () => m.querySelectorAll('[data-pe]').forEach(x => { x.checked = false; });
    m.querySelector('[data-a=yes]').onclick = () => { const ids = [...m.querySelectorAll('[data-pe]:checked')].map(x => x.dataset.pe); if (!ids.length) return toast('Tick at least one era'); v.mode = 'some'; v.eras = ids; save(); closeModal(); render(main); };
  });
}
function pickCalsDialog(main) {
  const v = calFilter(), cals = allCalendars(), cur = new Set(v.mode === 'some' && v.cals.length ? v.cals : cals.map(c => c.id));
  openModal(`<h2>Show these calendars</h2>
    <p class="muted small" style="margin-top:0">Each ticked calendar gets a band on the Cosmos timeline.</p>
    <div class="era-cals">${cals.map(c => `<label class="chk-row"><input type="checkbox" data-pc="${c.id}" ${cur.has(c.id) ? 'checked' : ''} style="width:auto"> <span>${c.id === 'main' ? '🗓' : '🪐'}</span><span>${esc(calLabel(c))}</span></label>`).join('')}</div>
    <div class="modal-actions"><button data-a="all" style="margin-right:auto">All</button><button data-a="none">None</button><button data-a="no">Cancel</button><button class="primary" data-a="yes">Show these</button></div>`, m => {
    m.querySelector('[data-a=no]').onclick = closeModal;
    m.querySelector('[data-a=all]').onclick = () => m.querySelectorAll('[data-pc]').forEach(x => { x.checked = true; });
    m.querySelector('[data-a=none]').onclick = () => m.querySelectorAll('[data-pc]').forEach(x => { x.checked = false; });
    m.querySelector('[data-a=yes]').onclick = () => { const ids = [...m.querySelectorAll('[data-pc]:checked')].map(x => x.dataset.pc); if (!ids.length) return toast('Tick at least one calendar'); v.mode = 'some'; v.cals = ids; save(); closeModal(); render(main); };
  });
}
// add or edit an era: when it starts, which calendars it covers, its colour and its story
function eraDialog(era, main) {
  const w = W(), isNew = !era, v = eraView(), vc = vcal(), cals = allCalendars();
  const d = era ? { ...era, cals: [...(era.cals || [])] } : { id: uid(), name: '', abbr: '', color: ERA_COLORS[(w.eras || []).length % ERA_COLORS.length], notes: '', startCal: vc.id,
    start: +conv(w.calendar.current).year || 1, scope: 'cals', cals: [vc.id] };
  const draw = m => {
    m.innerHTML = `<h2>${isNew ? '＋ New era' : '✎ ' + esc(era.name)}</h2>
      <div class="row" style="gap:8px"><div style="flex:2"><label>Name</label><input id="en" value="${esc(d.name)}" placeholder="e.g. The Second Reign, the Drowned Years" autofocus></div>
        <div style="flex:1"><label>Abbreviation</label><input id="ea" value="${esc(d.abbr)}" placeholder="e.g. SR" maxlength="8"></div>
        <div style="flex:0 0 70px"><label>Colour</label><input type="color" id="ec" value="${esc(d.color || '#d4a24c')}"></div></div>
      <label>Starts in</label>
      <div class="row" style="gap:8px;align-items:center"><span>year</span><input id="es" type="number" value="${d.start}" style="max-width:110px"><span>of</span>
        <select id="esc" style="flex:1">${cals.map(c => `<option value="${c.id}" ${c.id === d.startCal ? 'selected' : ''}>${esc(calLabel(c))}</option>`).join('')}</select></div>
      <p class="muted small" style="margin:4px 0 0">It begins at that one moment everywhere. Each calendar it covers counts its years from there in its own way${cals.length > 1 ? `: ${cals.filter(c => d.scope === 'all' || d.cals.includes(c.id)).slice(0, 4).map(c => `year ${eraStartIn(d, c)} of ${esc(calLabel(c))}`).join(', ')}` : ''}.</p>
      <label>Covers</label>
      <div class="seg small" style="margin-bottom:6px"><button data-sc="all" class="${d.scope === 'all' ? 'on' : ''}">All calendars</button><button data-sc="one" class="${d.scope !== 'all' && d.cals.length === 1 && d.cals[0] === vc.id ? 'on' : ''}">Only ${esc(calLabel(vc))}</button><button data-sc="some" class="${d.scope !== 'all' && !(d.cals.length === 1 && d.cals[0] === vc.id) ? 'on' : ''}">Selected calendars</button></div>
      ${d.scope !== 'all' ? `<div class="era-cals">${cals.map(c => `<label class="row" style="gap:8px;font-weight:400;margin:3px 0"><input type="checkbox" data-ec="${c.id}" ${d.cals.includes(c.id) ? 'checked' : ''} style="width:auto"> <span>${c.id === 'main' ? '🗓' : '🪐'}</span><span>${esc(calLabel(c))}</span></label>`).join('')}</div>` : '<p class="muted small" style="margin:0">Every calendar, including ones you add later.</p>'}
      <label>Notes</label><textarea id="eno" rows="4" placeholder="What defines this age: who ruled, what changed, how it began and ended…">${esc(d.notes || '')}</textarea>
      <div class="modal-actions">${isNew ? '' : '<button class="danger" data-a="del" style="margin-right:auto">Delete</button>'}<button data-a="no">Cancel</button><button class="primary" data-a="yes">${isNew ? 'Add era' : 'Save'}</button></div>`;
  };
  const read = m => { d.name = m.querySelector('#en').value; d.abbr = m.querySelector('#ea').value.trim(); d.color = m.querySelector('#ec').value; d.start = +m.querySelector('#es').value || 0; d.startCal = m.querySelector('#esc').value; d.notes = m.querySelector('#eno').value; if (d.scope !== 'all') d.cals = [...m.querySelectorAll('[data-ec]:checked')].map(x => x.dataset.ec); };
  openModal('', m => {
    draw(m);
    m.addEventListener('change', e => { if (e.target.id === 'es' || e.target.id === 'esc' || e.target.dataset.ec) { read(m); draw(m); } });
    m.addEventListener('click', async e => {
      const t = e.target.closest('[data-sc],[data-a]'); if (!t) return;
      if (t.dataset.sc) { read(m); if (t.dataset.sc === 'all') d.scope = 'all'; else { d.scope = 'cals'; if (t.dataset.sc === 'one') d.cals = [vc.id]; else if (!d.cals.length) d.cals = [vc.id]; } draw(m); return; }
      const a = t.dataset.a;
      if (a === 'no') return closeModal();
      if (a === 'del') { if (!(await confirmDialog(`Delete the era “${era.name}”? Years are just labelled differently; no events change.`))) return; w.eras = w.eras.filter(x => x.id !== era.id); save(); closeModal(); render(main); return; }
      if (a === 'yes') {
        read(m);
        d.name = d.name.trim() || 'New era';
        if (d.scope !== 'all' && !d.cals.length) return toast('Tick at least one calendar, or choose All calendars');
        const clean = { id: d.id, name: d.name, abbr: d.abbr, color: d.color, notes: d.notes, start: d.start, startCal: d.startCal, scope: d.scope, cals: d.scope === 'all' ? [] : d.cals };
        if (isNew) w.eras.push(clean); else Object.assign(era, clean);
        save(); closeModal(); render(main);
      }
    });
  });
}

const yearLabel = (y, cal = vcal()) => { const era = eraFor(+y, cal); return era ? `${+y - era.start + 1} ${era.abbr || era.name}` : `Year ${y}`; };

function drawCal(main) {
  const w = W(), cal = vcal(), cur = conv(w.calendar.current);
  const box = main.querySelector('#cal');
  const all = items().map(it => ({ ...it, date: conv(it.date) }));
  const nav = (title, sub) => `<div class="row cal-nav"><button class="icon shrink" id="pm">‹</button>
    <button class="cal-title" id="zoomout" title="${calZoom === 'decade' ? '' : 'Zoom out'}"><b>${esc(title)}</b>${sub ? `<small>${esc(sub)}</small>` : ''}</button><button class="icon shrink" id="nm">›</button></div>`;
  const step = dir => {
    if (calZoom === 'month') { calView.month += dir; if (calView.month < 0) { calView.month = cal.months.length - 1; calView.year--; } if (calView.month >= cal.months.length) { calView.month = 0; calView.year++; } }
    else if (calZoom === 'year') calView.year += dir;
    else calView.year += dir * 12;
    drawCal(main);
  };
  if (calZoom === 'month') {
    const month = cal.months[calView.month] || cal.months[0];
    const wd = cal.weekdays.length || 7;
    const offset = ((dayIndex({ year: calView.year, month: calView.month, day: 1 }, cal) % wd) + wd) % wd;
    const marks = new Set(all.filter(it => +it.date.year === +calView.year && +it.date.month === +calView.month).map(it => +it.date.day));
    const at = d => ({ year: calView.year, month: calView.month, day: d });
    const noted = d => !!W().dayNotes[keyOf(at(d))]?.text;
    const yearlyOn = d => yearlyFor(at(d));
    const today = +cur.year === +calView.year && +cur.month === +calView.month ? +cur.day : -1;
    const vd = viewDay && conv(viewDay), viewing = vd && +vd.year === +calView.year && +vd.month === +calView.month ? +vd.day : -1;
    const len = monthDays(cal, calView.year, calView.month);
    const moonMk = (() => { try { return monthMarks(cal, calView.year, calView.month, len); } catch { return {}; } })();
    box.innerHTML = nav(`${month?.name || ''} · ${yearLabel(calView.year)}`, month?.inter ? (len ? `${len} day${len === 1 ? '' : 's'} between the months` : 'only in leap years') : isLeapYear(cal, calView.year) && cal.leap && +cal.leap.month === +calView.month ? 'leap year: +' + (len - (+month.days || 0)) + ' day' : '') + `
    <div class="cal-grid" style="--cols:${wd}">
      ${cal.weekdays.map(d => `<div class="head">${esc(d.slice(0, 2))}</div>`).join('')}
      ${'<div style="background:transparent"></div>'.repeat(offset)}
      ${Array.from({ length: monthDays(cal, calView.year, calView.month) }, (_, i) => i + 1).map(d => { const y = yearlyOn(d), n = noted(d);
        return `<div class="cal-day ${marks.has(d) ? 'has' : ''} ${d === today ? 'today' : ''} ${d === viewing ? 'viewing' : ''} ${dayPopFor && +dayPopFor.year === +calView.year && +dayPopFor.month === +calView.month && +dayPopFor.day === d ? 'picked' : ''}" data-d="${d}" ${y.length ? `style="--yc:${y[0].color || 'var(--accent-2, #c9a0ff)'}"` : ''}
          title="${esc([marks.has(d) ? 'Has events' : '', n ? 'Has notes' : '', ...y.map(x => x.title)].filter(Boolean).join(' · ') || 'Click for this day')}">${d}${n ? '<i class="cd-note"></i>' : ''}${moonMk[d] ? `<i class="cd-moon">${moonMk[d]}</i>` : ''}${y.length ? '<i class="cd-year"></i>' : ''}</div>`; }).join('')}
    </div>`;
  } else if (calZoom === 'year') {
    const count = m => all.filter(it => +it.date.year === +calView.year && +it.date.month === m).length;
    box.innerHTML = nav(yearLabel(calView.year), `Year ${calView.year}`) + `<div class="cal-year">${cal.months.map((mo, i) => {
      const n = count(i), isCur = +cur.year === +calView.year && +cur.month === i;
      return `<button class="cal-cell ${n ? 'has' : ''} ${isCur ? 'today' : ''}" data-month="${i}"><span>${esc(mo.name)}</span>${n ? `<small>${n} event${n > 1 ? 's' : ''}</small>` : ''}</button>`;
    }).join('')}</div>`;
  } else {
    const start = calView.year - ((calView.year % 12) + 12) % 12;
    const years = Array.from({ length: 12 }, (_, i) => start + i);
    box.innerHTML = nav(`${yearLabel(start)} – ${yearLabel(start + 11)}`, '') + `<div class="cal-year">${years.map(y => {
      const n = all.filter(it => +it.date.year === y).length, isCur = +cur.year === y;
      return `<button class="cal-cell ${n ? 'has' : ''} ${isCur ? 'today' : ''}" data-year="${y}"><span>${esc(yearLabel(y))}</span>${n ? `<small>${n} event${n > 1 ? 's' : ''}</small>` : ''}</button>`;
    }).join('')}</div>`;
  }
  box.querySelectorAll('.cal-day[data-d]').forEach(c => c.onclick = () => openDay(main, { year: calView.year, month: calView.month, day: +c.dataset.d }));
  box.querySelector('#pm').onclick = () => step(-1);
  box.querySelector('#nm').onclick = () => step(1);
  box.querySelector('#zoomout').onclick = () => { calZoom = calZoom === 'month' ? 'year' : 'decade'; drawCal(main); };
  box.querySelectorAll('[data-month]').forEach(b => b.onclick = () => { calView.month = +b.dataset.month; calZoom = 'month'; drawCal(main); });
  box.querySelectorAll('[data-year]').forEach(b => b.onclick = () => { calView.year = +b.dataset.year; calZoom = 'year'; drawCal(main); });
}

// ---------- the horizontal overview ----------
function drawChart(main, list) {
  const w = W(), cal = w.calendar, months = cal.months, ylen = yearLength();
  const host = main.querySelector('#chart'), cv = host.querySelector('canvas'), tip = main.querySelector('#tip');
  // leap-aware: a year is one unit wide however many days it has
  const tOf = d => +d.year + (dayIndex(d, cal) - daysBeforeYear(cal, +d.year)) / yearDays(cal, +d.year);
  const fromT = t => { const year = Math.floor(t); return fromDayIndex(daysBeforeYear(cal, year) + Math.floor((t - year) * yearDays(cal, year)), cal); };
  const pts = list.map(it => ({ ...it, t: tOf(it.date) }));
  const showIds = new Set(shownEras().map(e => e.id)), eras = erasFor(cal).filter(e => showIds.has(e.id));
  const now = tOf(cal.current);
  // fit around the events themselves (era starts can be ages earlier)
  const all = pts.length ? [...pts.map(p => p.t), now] : [now, ...eras.map(e => e.start)];
  let lo = Math.min(...all), hi = Math.max(...all);
  if (hi - lo < 2) { lo -= 1; hi += 1; }
  const pad = (hi - lo) * 0.06;
  const fit = () => { chartView = { t0: lo - pad, t1: hi + pad }; };
  if (!chartView) fit();
  if (viewDay && chartView.jump !== dateKey(viewDay)) { const v = tOf(viewDay), half = (chartView.t1 - chartView.t0) / 2; chartView = { t0: v - half, t1: v + half, jump: dateKey(viewDay) }; }
  let hover = null, boxes = [], mouseX = null, drag = null;

  function niceStep(span, px) {
    const target = span / Math.max(2, px / 110);
    const steps = [1 / ylen, 7 / ylen, 1 / 12, 0.25, 0.5, 1, 2, 5, 10, 20, 25, 50, 100, 200, 250, 500, 1000, 2000, 5000, 10000, 25000, 50000, 100000];
    return steps.find(s => s >= target) || steps.at(-1);
  }
  function draw() {
    const W2 = host.clientWidth, H2 = host.clientHeight, dpr = devicePixelRatio || 1;
    cv.width = W2 * dpr; cv.height = H2 * dpr; cv.style.width = W2 + 'px'; cv.style.height = H2 + 'px';
    const c = cv.getContext('2d'); c.setTransform(dpr, 0, 0, dpr, 0, 0); c.lineJoin = 'round';
    const css = getComputedStyle(document.body), text = css.getPropertyValue('--text') || '#eee', muted = css.getPropertyValue('--muted') || '#999', line = css.getPropertyValue('--line') || '#333', accent = css.getPropertyValue('--accent') || '#d4a24c';
    const { t0, t1 } = chartView, X = t => (t - t0) / (t1 - t0) * W2;
    const axisY = Math.round(H2 * 0.72);
    c.clearRect(0, 0, W2, H2);
    // era bands
    eras.forEach((e, i) => {
      const a = X(e.start), b = X(eras[i + 1]?.start ?? t1 + (t1 - t0)), col = e.color || ERA_COLORS[i % ERA_COLORS.length];
      c.fillStyle = col + '1c'; c.fillRect(a, 0, b - a, H2);
      c.fillStyle = col + 'aa'; c.fillRect(a, axisY - 3, b - a, 6);
      c.font = '600 15px "Cormorant Garamond", Georgia, serif'; c.fillStyle = col;
      const lx = Math.max(a, 0) + 8, room = Math.min(b, W2) - lx - 8;
      if (room > 30) { c.save(); c.beginPath(); c.rect(lx, 0, room, 40); c.clip(); c.fillText(e.name, lx, 22); c.restore(); }
    });
    // axis ticks
    const st = niceStep(t1 - t0, W2);
    c.strokeStyle = line; c.fillStyle = muted; c.font = '12px Inter, sans-serif'; c.textAlign = 'center';
    c.beginPath(); c.moveTo(0, axisY); c.lineTo(W2, axisY); c.lineWidth = 1; c.stroke();
    for (let t = Math.ceil(t0 / st) * st; t <= t1; t += st) {
      const x = X(t); c.beginPath(); c.moveTo(x, axisY); c.lineTo(x, axisY + 7); c.stroke();
      const d = fromT(t + 1e-9);
      const lbl = st >= 1 ? yearLabel(Math.round(t), cal) : st >= 1 / 12 - 1e-9 ? `${months[d.month]?.name?.slice(0, 3) || ''} ${yearLabel(d.year, cal)}` : `${d.day} ${months[d.month]?.name?.slice(0, 3) || ''}`;
      c.fillText(lbl, x, axisY + 22);
      c.strokeStyle = line + '55'; c.beginPath(); c.moveTo(x, 34); c.lineTo(x, axisY); c.stroke(); c.strokeStyle = line;
    }
    // today
    const xn = X(now);
    c.strokeStyle = accent; c.setLineDash([4, 4]); c.beginPath(); c.moveTo(xn, 30); c.lineTo(xn, H2); c.stroke(); c.setLineDash([]);
    c.fillStyle = accent; c.font = '600 11px Inter, sans-serif'; c.fillText('Today', xn, H2 - 6);
    if (viewDay) { const xv = X(tOf(viewDay)); c.strokeStyle = '#7fc8ff'; c.lineWidth = 2; c.beginPath(); c.moveTo(xv, 30); c.lineTo(xv, H2); c.stroke(); c.lineWidth = 1; c.fillStyle = '#7fc8ff'; c.fillText('Viewing', xv, 42); }
    // events above the axis in lanes, sessions below
    boxes = [];
    const lanesUp = [], lanesDown = [];
    c.textAlign = 'left';
    for (const p of pts) {
      const x = X(p.t);
      if (x < -200 || x > W2 + 200) continue;
      const isS = p.kind === 'session';
      const title = isS ? `🎲 ${p.s.number}: ${p.s.title}` : p.ev.title;
      c.font = (isS ? '600 12px' : '600 13px') + ' Inter, sans-serif';
      const tw = Math.min(220, c.measureText(title).width) + 16;
      const lanes = isS ? lanesDown : lanesUp;
      const bx = x + tw > W2 - 4 ? x - tw : x; // flip labels that would run off the right edge
      let lane = 0; while ((lanes[lane] ?? -1e9) > bx - 4) lane++;
      lanes[lane] = bx + tw;
      const first = !isS && [...mentionsIn(p.ev.desc)].map(getEntry).find(Boolean);
      const col = isS ? accent : first ? typeColor(first.type) : '#9aa';
      const y = isS ? axisY + 34 + lane * 26 : axisY - 44 - lane * 30;
      c.strokeStyle = col; c.globalAlpha = 0.55; c.beginPath(); c.moveTo(x, axisY); c.lineTo(x, isS ? y : y + 22); c.stroke(); c.globalAlpha = 1;
      c.fillStyle = col; c.beginPath(); c.arc(x, axisY, 5, 0, Math.PI * 2); c.fill();
      const hov = hover && hover.p === p;
      c.fillStyle = hov ? col : 'rgba(20,18,28,.88)'; c.strokeStyle = col; c.lineWidth = hov ? 2 : 1.2;
      c.beginPath(); c.roundRect ? c.roundRect(bx, y, tw, 22, 6) : c.rect(bx, y, tw, 22); c.fill(); c.stroke();
      c.save(); c.beginPath(); c.rect(bx + 6, y, tw - 10, 22); c.clip();
      c.fillStyle = hov ? '#14121c' : text; c.fillText(title, bx + 8, y + 15); c.restore();
      boxes.push({ p, x: bx, y, w: tw, h: 22 });
    }
    // cursor guide
    if (mouseX != null && !hover) {
      const t = t0 + mouseX / W2 * (t1 - t0), d = fromT(t);
      c.strokeStyle = text; c.globalAlpha = 0.5; c.beginPath(); c.moveTo(mouseX, 30); c.lineTo(mouseX, H2); c.stroke(); c.globalAlpha = 1;
      tip.classList.remove('hidden');
      tip.innerHTML = `<b>${esc(yearLabel(d.year, cal))}</b>${t1 - t0 < 40 ? `<br><span class="muted">${esc(formatDate(d))}</span>` : ''}<br><span class="muted small">Year ${d.year}${eraFor(d.year) ? ' · ' + esc(eraFor(d.year).name) : ''}</span>`;
      tip.style.left = Math.min(W2 - 190, mouseX + 12) + 'px'; tip.style.top = (axisY - 110) + 'px';
    } else if (hover) {
      const p = hover.p;
      tip.classList.remove('hidden');
      tip.innerHTML = p.kind === 'session'
        ? `<b>🎲 Session ${p.s.number}: ${esc(p.s.title)}</b><br><span class="muted">${esc(formatDate(p.date, true))}</span>`
        : `<b>${esc(p.ev.title)}</b><br><span class="muted">${esc(formatDate(p.date, true))}</span>${p.ev.desc ? `<div class="small" style="margin-top:4px">${esc(p.ev.desc.replace(/@\[([^\]]+)\]\([^)]+\)/g, '$1').slice(0, 160))}</div>` : ''}`;
      tip.style.left = Math.min(W2 - 260, hover.x) + 'px'; tip.style.top = Math.max(4, hover.y - 70) + 'px';
    } else tip.classList.add('hidden');
  }
  const hit = (mx, my) => boxes.slice().reverse().find(b => mx >= b.x - 6 && mx <= b.x + b.w && my >= b.y - 4 && my <= b.y + b.h + 4) || null;
  cv.addEventListener('pointermove', e => {
    const r = cv.getBoundingClientRect(), mx = e.clientX - r.left, my = e.clientY - r.top;
    if (drag) { const dt = (mx - drag.x) / r.width * (drag.t1 - drag.t0); chartView = { t0: drag.t0 - dt, t1: drag.t1 - dt }; drag.moved = drag.moved || Math.abs(mx - drag.x) > 3; }
    mouseX = mx; hover = drag ? null : hit(mx, my);
    cv.style.cursor = hover ? 'pointer' : drag ? 'grabbing' : 'crosshair';
    draw();
  });
  cv.addEventListener('pointerleave', () => { mouseX = null; hover = null; draw(); });
  cv.addEventListener('pointerdown', e => { const r = cv.getBoundingClientRect(); cv.setPointerCapture(e.pointerId); drag = { x: e.clientX - r.left, ...chartView, moved: false }; });
  cv.addEventListener('pointerup', e => {
    const d = drag; drag = null;
    if (d?.moved) return;
    const r = cv.getBoundingClientRect(), h = hit(e.clientX - r.left, e.clientY - r.top);
    if (!h) return;
    if (h.p.kind === 'session') location.hash = `#/session/${h.p.s.id}`;
    else eventDialog(h.p.ev, main);
  });
  const zoom = (f, mx) => {
    const { t0, t1 } = chartView, Wd = host.clientWidth, at = t0 + (mx ?? Wd / 2) / Wd * (t1 - t0);
    const span = Math.max(3 / ylen, Math.min((hi - lo) * 50 + 100, (t1 - t0) * f));
    chartView = { t0: at - (at - t0) / (t1 - t0) * span, t1: at + (t1 - at) / (t1 - t0) * span }; draw();
  };
  cv.addEventListener('wheel', e => { e.preventDefault(); const r = cv.getBoundingClientRect(); zoom(Math.exp(e.deltaY * 0.0015), e.clientX - r.left); }, { passive: false });
  main.querySelector('#tz-in').onclick = () => zoom(1 / 1.6);
  main.querySelector('#tz-out').onclick = () => zoom(1.6);
  main.querySelector('#tz-fit').onclick = () => { fit(); draw(); };
  const ro = new ResizeObserver(draw); ro.observe(host);
  draw();
  return () => ro.disconnect();
}

function eventDialog(ev, main, preset, done, back = null) {
  const isNew = !ev;
  const draft = ev ? { ...ev } : { id: uid(), title: '', date: { ...(preset || W().calendar.current) }, desc: '', entryIds: [] };
  // the date can be given in any calendar (e.g. "on Kethia, 3rd of Ashmonth"); it is kept in the main one
  let inCal = allCalendars().some(c => c.id === draft.cal) ? draft.cal : (viewCalId && allCalendars().some(c => c.id === viewCalId) ? viewCalId : 'main');
  const shown = () => convertDate(draft.date, 'main', inCal);
  openModal(`<h2>${isNew ? 'New event' : 'Edit event'}</h2>
    <label>Title</label><input id="et" value="${esc(draft.title)}" placeholder="e.g. The Fall of Highspire" autofocus>
    <div class="row" style="gap:8px;align-items:end"><div style="flex:2"><label>Date</label><div id="edwrap">${datePickerHTML('ed', shown(), inCal)}</div></div>
      ${allCalendars().length > 1 ? `<div style="flex:1"><label>In the calendar of</label><select id="ecal">${allCalendars().map(c => `<option value="${c.id}" ${c.id === inCal ? 'selected' : ''}>${esc(calLabel(c))}</option>`).join('')}</select></div>` : ''}</div>
    <p class="muted small" id="eother"></p>
    <label>Description</label>${editorHTML('edesc', draft.desc, 6, 'What happened? Type @ to link who and where.')}
    <div class="modal-actions"><button data-a="no">Cancel</button><button class="primary" data-a="yes">Save</button></div>`, m => {
    attachEditor(m.querySelector('#edesc'), v => draft.desc = v);
    const read = () => { const d = readDatePicker(m, 'ed'); if (d) draft.date = convertDate(d, inCal, 'main'); };
    const others = () => { const el = m.querySelector('#eother'); if (!el) return; el.textContent = allCalendars().length > 1 ? allCalendars().filter(c => c.id !== inCal).map(c => `${calLabel(c)}: ${formatDate(convertDate(draft.date, 'main', c), false, c)}`).join(' · ') : ''; };
    m.querySelector('#ecal')?.addEventListener('change', e => { read(); inCal = e.target.value; m.querySelector('#edwrap').innerHTML = datePickerHTML('ed', shown(), inCal); others(); });
    m.addEventListener('input', e => { if (e.target.closest('#ed')) { read(); others(); } });
    others();
    m.addEventListener('click', e => {
      const a = e.target.dataset.a; if (!a) return;
      if (a === 'yes') {
        draft.title = m.querySelector('#et').value.trim() || 'Untitled event';
        read(); draft.cal = inCal;
        if (isNew) W().events.push(draft); else Object.assign(ev, draft);
        save();
      }
      closeModal(); if (done) done(); else render(main);
    });
  }, { back });
}

function calendarDialog(main) {
  const w = W();
  // edit copies of every calendar; the main one is always first
  const cals = JSON.parse(JSON.stringify(allCalendars()));
  let sel = Math.max(0, cals.findIndex(c => c.id === viewCalId));
  const planets = w.entries.filter(e => e.type === 'location' && isCelestial(e) && !/universe|system/i.test(kindOfPlace(e))).sort((a, b) => a.name.localeCompare(b.name));
  const mainCal = () => cals[0];
  let keepMoment = true, curTouched = false;
  // year 1, day 1 of a planet's calendar, as a main-calendar date
  const startOf = c => { const hpd = (+mainCal().hoursPerDay > 0 ? +mainCal().hoursPerDay : 24) * flowOf(mainCal()); const n = Math.floor((+c.epoch || 0) / hpd + 1e-9); const yl = mainCal().months.reduce((a, m) => a + (+m.days || 0), 0) || 1; const year = Math.floor(n / yl) + 1; let r = n - (year - 1) * yl, month = 0; while (month < mainCal().months.length - 1 && r >= +mainCal().months[month].days) { r -= +mainCal().months[month].days; month++; } return { year, month, day: r + 1 }; };
  const draw = m => {
    const d = cals[sel], isMain = sel === 0;
    m.innerHTML = `<h2>Calendars</h2>
      <p class="muted small">The main calendar is the one your dates are kept in. Add a calendar for any planet or moon whose days, months or years run differently; the Timeline can then show every date in that planet's reckoning.</p>
      <div class="seg small cal-tabs">${cals.map((c, i) => `<button data-tab="${i}" class="${i === sel ? 'on' : ''}">${i ? '🪐' : '🗓'} ${esc(calLabel(c))}</button>`).join('')}<button id="addcal" title="A calendar for another planet">＋ Planet calendar</button></div>
      <div class="cal-ed">
        <div class="row" style="gap:8px"><div><label>Calendar name</label><input id="cname" value="${esc(d.name || '')}" placeholder="${isMain ? 'Main calendar' : 'e.g. Kethian reckoning'}"></div>
          <div><label>Planet</label><select id="cplanet"><option value="">${isMain ? '— the main world —' : '— none —'}</option>${planets.map(p => `<option value="${p.id}" ${d.planetId === p.id ? 'selected' : ''}>${esc(p.name)}</option>`).join('')}</select></div>
          <div style="max-width:150px"><label>Hours in a day</label><input id="chours" type="number" min="1" step="0.5" value="${+d.hoursPerDay || 24}"></div></div>
        ${planets.length ? '' : '<p class="muted small">Planets and moons are Locations whose Kind is Planet, Moon and so on (the Cosmos star chart makes them); add one to tie a calendar to it.</p>'}
        <label>Months (name · days)</label>
        <div id="months">${d.months.map((x, i) => `<div class="field-row"><input data-mn="${i}" value="${esc(x.name)}"><input data-md="${i}" type="number" min="1" value="${x.days}"><button class="icon" data-mdel="${i}">✕</button></div>`).join('')}</div>
        <button class="small" id="addm">＋ Month</button> <span class="muted small">${d.months.reduce((a, x) => a + (+x.days || 0), 0)} days a year</span>
        ${isMain && calendarShapeChanged(w.calendar, d) ? `<div class="cal-keep"><b>Your months have changed.</b> What should happen to events, sessions and today’s date?
          <label class="row" style="gap:6px;margin:4px 0 0;font-weight:400"><input type="radio" name="keepm" value="moment" ${keepMoment ? 'checked' : ''}> Keep them on the same day — their dates are relabelled to fit the new months <span class="muted">(recommended)</span></label>
          <label class="row" style="gap:6px;margin:2px 0 0;font-weight:400"><input type="radio" name="keepm" value="label" ${keepMoment ? '' : 'checked'}> Keep their dates exactly as written</label></div>` : ''}
        <label>Weekdays (comma separated)</label><input id="wds" value="${esc(d.weekdays.join(', '))}">
        <label>Seasons (comma separated, in order from the first month)</label><input id="csea" value="${esc((d.seasons || []).join(', '))}" placeholder="e.g. Winter, Spring, Summer, Autumn (leave empty for none)">
        <label>Eras</label>
        <p class="muted small" style="margin:0">${(W().eras || []).filter(x => eraCovers(x, d.id)).map(x => `<b>${esc(x.name)}</b>`).join(', ') || 'None on this calendar.'} Eras live in the <b>Eras</b> box on the Timeline page, where one era can cover several calendars.</p>
        ${isMain ? `<label>Today’s in-world date</label>${datePickerHTML('cur', d.current)}
          <p class="muted small">Years count continuously; eras just change how they're labelled (e.g. year 1201 shown as “1 SR” if the Second Reign starts in 1201).</p>`
          : `<label>Year 1, day 1 of this calendar fell on (main calendar)</label>${datePickerHTML('start', startOf(d))}
          <p class="muted small">That lines the two calendars up. Together with the length of a day, it lets any date be shown in either.</p>
          <button class="small danger" id="delcal">🗑️ Remove this calendar</button>`}
      </div>
      <div class="modal-actions"><button data-a="no">Cancel</button><button class="primary" data-a="yes">Save</button></div>`;
    // a Merged or Scientific version is built from your months: show it, and edit your own months from the Yours version
    if ((d.version || 'yours') !== 'yours') {
      const box = m.querySelector('#months'); m.querySelector('#addm')?.parentElement && m.querySelector('#addm').nextElementSibling?.remove(); m.querySelector('#addm')?.remove();
      box.outerHTML = `<div class="cal-ver-note">Showing its <b>${VERSIONS[d.version]}</b> version: ${d.months.map(x => `${esc(x.name)} ${x.days}${x.inter ? ' (between months)' : ''}`).join(' · ')}${d.leap ? ` · leap: ${d.leap.k} day${d.leap.k > 1 ? 's' : ''} every ${d.leap.n} years` : ''}.<br><span class="muted small">Your own months are kept safe; switch back to Yours to edit them.</span> <button class="small" data-verdlg="1">🔭 Versions…</button></div>`;
    }
  };
  openModal('', m => {
    m.classList.add('modal-wide');
    draw(m);
    m.addEventListener('input', e => {
      const d = cals[sel], t = e.target.dataset;
      if (t.mn) d.months[+t.mn].name = e.target.value;
      if (t.md) d.months[+t.md].days = Math.max(1, +e.target.value || 1);
      if (t.en) d.eras[+t.en].name = e.target.value;
      if (t.ea) d.eras[+t.ea].abbr = e.target.value;
      if (t.es) d.eras[+t.es].start = +e.target.value || 0;
      if (e.target.id === 'cname') d.name = e.target.value;
      if (e.target.id === 'cplanet') d.planetId = e.target.value;
      if (e.target.id === 'chours') d.hoursPerDay = Math.max(0.5, +e.target.value || 24);
      if (e.target.closest('#cur')) { d.current = readDatePicker(m, 'cur') || d.current; curTouched = true; }
      if (e.target.name === 'keepm') keepMoment = e.target.value === 'moment';
      if (e.target.closest('#start')) { const st = readDatePicker(m, 'start'); if (st) d.epoch = dayIndexIn(st, mainCal()) * (+mainCal().hoursPerDay || 24) * flowOf(mainCal()); }
      if (e.target.id === 'wds') d.weekdays = e.target.value.split(',').map(x => x.trim()).filter(Boolean);
      if (e.target.id === 'csea') d.seasons = e.target.value.split(',').map(x => x.trim()).filter(Boolean);
    });
    m.addEventListener('change', e => { if (e.target.dataset.md && sel === 0) { draw(m); return; } if (e.target.id === 'cplanet') { const d = cals[sel]; if (!d.name && e.target.value) d.name = (getEntry(e.target.value)?.name || '') + ' calendar'; draw(m); } });
    m.addEventListener('click', e => {
      const d = cals[sel], t = e.target.dataset;
      if (t.tab) { sel = +t.tab; draw(m); return; }
      if (t.verdlg) { const real = allCalendars().find(c => c.id === d.id); closeModal(); if (real) versionDialog(real, () => { calView = null; render(main); }, null, { label: 'Calendar settings', fn: () => calendarDialog(main) }); return; }
      if (e.target.id === 'addcal') { cals.push({ id: uid(), name: '', planetId: '', hoursPerDay: clockOf(materialDim()).hd || 24, epoch: 0, months: JSON.parse(JSON.stringify(mainCal().months)), weekdays: [...mainCal().weekdays], eras: [] }); sel = cals.length - 1; draw(m); return; }
      if (e.target.id === 'delcal' && sel > 0) { cals.splice(sel, 1); sel = 0; draw(m); return; }
      if (t.mdel && d.months.length > 1) { d.months.splice(+t.mdel, 1); draw(m); }
      if (t.edel) { d.eras.splice(+t.edel, 1); draw(m); }
      if (e.target.id === 'addm') { d.months.push({ name: 'New month', days: 30 }); draw(m); }
      if (e.target.id === 'adde') { d.eras.push({ name: 'New era', abbr: 'NE', start: (d.eras.at(-1)?.start || 0) + 100 }); draw(m); }
      if (t.a === 'yes') {
        for (const c of cals) if (!c.weekdays.length) c.weekdays = ['Day'];
        const before = JSON.parse(JSON.stringify(w.calendar)), shapeChanged = calendarShapeChanged(before, cals[0]);
        Object.assign(w.calendar, cals[0]); w.calendars = cals.slice(1);
        if (shapeChanged && keepMoment) {
          const n = relabelDates(before, w.calendar);
          if (!curTouched) w.calendar.current = fromDayIndex(dayIndex(before.current, before), w.calendar);
          if (n) toast(`${n} date${n === 1 ? '' : 's'} relabelled so ${n === 1 ? 'it stays' : 'they stay'} on the same day`);
        }
        if (!allCalendars().some(c => c.id === viewCalId)) viewCalId = 'main';
        save(); calView = null; closeModal(); render(main);
        if (brokenDates().length) fixDatesDialog(main);
      }
      if (t.a === 'no') closeModal();
    });
  });
}
// days since year 1 in a calendar that hasn't been saved yet
const dayIndexIn = (d, cal) => dayIndex(d, cal);

// the season a date falls in, for calendars that have seasons (spread evenly from the first month)
export function seasonOf(d, cal) {
  cal = calOf(cal);
  // a planet with climate seasons uses their real start days
  const b = d && bodyForCalendar(cal), cs = b?.sci?.climate?.seasons;
  if (cs?.length) return seasonAtT(b, (dayIndex(d, cal) - daysBeforeYear(cal, +d.year)) / yearDays(cal, +d.year))?.name || '';
  const ss = (cal.seasons || []).filter(Boolean); if (!d || !ss.length) return '';
  const m = cal.months.length || 1; return ss[Math.min(ss.length - 1, Math.floor(+d.month / m * ss.length))] || '';
}

// ---------- the cosmos timeline: one band per world, the same moments lined up ----------
let ctView = null;
function drawCosmosChart(main, list) {
  const cals = allCalendars();
  const shownCals = () => shownCalendars();
  const hpdRaw = c => +c.hoursPerDay > 0 ? +c.hoursPerDay : 24;
  // a day's length in Material Plane hours: a world in a slower or faster dimension stretches or squeezes its band
  const hpd = c => hpdRaw(c) * flowOf(c);
  const ylen = c => yearLength(c);
  const abs = (d, c) => dayIndex(d, c) * hpd(c) + (+c.epoch || 0); // hours since the main calendar's year 1
  const main0 = W().calendar;
  // the box can be dragged taller or shorter; the bands scroll inside it
  const scroller = main.querySelector('#ct-scroll'), grip = main.querySelector('#ct-grip');
  const setH = () => { const want = +W().settings.ctHeight || 0; scroller.style.maxHeight = want ? want + 'px' : ''; };
  setH();
  grip.onpointerdown = e => { e.preventDefault(); const y0 = e.clientY, h0 = scroller.getBoundingClientRect().height; grip.setPointerCapture(e.pointerId);
    grip.onpointermove = ev => { const full = main.querySelector('#cchart').offsetHeight; W().settings.ctHeight = Math.max(120, Math.min(full, h0 + ev.clientY - y0)); setH(); };
    grip.onpointerup = () => { grip.onpointermove = null; save(); }; };
  grip.ondblclick = () => { delete W().settings.ctHeight; setH(); save(); };
  const host = main.querySelector('#cchart'), cv = host.querySelector('canvas'), tip = main.querySelector('#ctip');
  const pts = list.map(it => ({ it, t: abs(it.date, main0) }));
  const fit = () => { const ts = pts.map(p => p.t); const yl = ylen(main0) * hpd(main0); let a = ts.length ? Math.min(...ts) : 0, b = ts.length ? Math.max(...ts) : yl * 10; if (b - a < yl * 4) { const m = (a + b) / 2; a = m - yl * 2; b = m + yl * 2; } const pad = (b - a) * 0.08; ctView = { t0: a - pad, t1: b + pad }; };
  if (!ctView) fit();
  const BAND = 64, TOP = 10;
  let hits = [];
  function draw() {
    const shown = shownCals(), W2 = host.clientWidth, H2 = TOP * 2 + shown.length * BAND + 18, dpr = devicePixelRatio || 1;
    host.style.height = H2 + 'px'; cv.width = W2 * dpr; cv.height = H2 * dpr; cv.style.width = W2 + 'px'; cv.style.height = H2 + 'px';
    const g = cv.getContext('2d'); g.setTransform(dpr, 0, 0, dpr, 0, 0); g.clearRect(0, 0, W2, H2); g.lineJoin = 'round';
    const LEFT = 150, X = t => LEFT + (t - ctView.t0) / (ctView.t1 - ctView.t0) * (W2 - LEFT - 12);
    const css = getComputedStyle(document.body), ink = css.getPropertyValue('--text') || '#ddd', mut = css.getPropertyValue('--muted') || '#999', line = css.getPropertyValue('--line') || '#444', acc = css.getPropertyValue('--accent') || '#d4a24c';
    g.font = '12px Inter, sans-serif'; g.textBaseline = 'middle';
    const showIds = new Set(shownEras().map(e => e.id)), vcId = vcal().id;
    shown.forEach((c, i) => {
      const y0 = TOP + i * BAND;
      g.fillStyle = i % 2 ? 'rgba(255,255,255,.025)' : 'rgba(255,255,255,.05)'; g.fillRect(LEFT, y0, W2 - LEFT - 12, BAND - 6);
      // this calendar's eras, shaded behind its band
      { const yh0 = ylen(c) * hpd(c), ep0 = +c.epoch || 0, es = erasFor(c).filter(e => showIds.has(e.id));
        g.save(); g.beginPath(); g.rect(LEFT, y0, W2 - LEFT - 12, BAND - 6); g.clip();
        es.forEach((e, k) => {
          const a = X(ep0 + (e.start - 1) * yh0), b = k + 1 < es.length ? X(ep0 + (es[k + 1].start - 1) * yh0) : W2, col = e.color || ERA_COLORS[k % ERA_COLORS.length];
          g.fillStyle = col + '26'; g.fillRect(a, y0, b - a, BAND - 6);
          g.fillStyle = col + 'bb'; g.fillRect(a, y0 + BAND - 9, b - a, 3);
          const lx = Math.max(a, LEFT) + 6; if (Math.min(b, W2 - 12) - lx > 50) { g.font = 'italic 600 12px "Cormorant Garamond", Georgia, serif'; g.fillStyle = col; g.textAlign = 'left'; g.fillText(e.name, lx, y0 + BAND - 18); }
        });
        g.restore(); }
      // the calendar's name: click it to view everything in that calendar
      if (c.id === vcId) { g.fillStyle = acc; g.globalAlpha = 0.14; g.fillRect(4, y0, LEFT - 8, BAND - 6); g.globalAlpha = 1; g.fillStyle = acc; g.fillRect(4, y0, 3, BAND - 6); }
      g.fillStyle = c.id === vcId ? acc : ink; g.font = '600 13px Inter, sans-serif'; g.textAlign = 'right'; g.fillText(calLabel(c).slice(0, 22), LEFT - 10, y0 + BAND / 2 - 8);
      g.fillStyle = mut; g.font = '11px Inter, sans-serif'; g.fillText(`${ylen(c)} days · ${hpdRaw(c)} h`, LEFT - 10, y0 + BAND / 2 + 9);
      { const mth = calendarFlowMaths(c); if (mth) { g.font = '11px Inter, sans-serif'; g.textAlign = 'right'; const tw = g.measureText('⏳ ' + mth).width; g.fillStyle = 'rgba(10,11,20,.7)'; g.fillRect(W2 - 18 - tw - 6, y0 + 16, tw + 10, 16); g.fillStyle = '#d9c8ff'; g.fillText('⏳ ' + mth, W2 - 16, y0 + 24); } }
      // year ticks in this calendar
      const yh = ylen(c) * hpd(c), ep = +c.epoch || 0;
      const span = ctView.t1 - ctView.t0, px = (W2 - LEFT - 12) / (span / yh);
      const step = [1, 2, 5, 10, 20, 50, 100, 200, 500, 1000, 2000, 5000].find(s2 => s2 * px >= 70) || 10000;
      const yA = Math.floor((ctView.t0 - ep) / yh) + 1, yB = Math.ceil((ctView.t1 - ep) / yh) + 1;
      g.textAlign = 'left';
      for (let y = Math.ceil(yA / step) * step; y <= yB; y += step) {
        const x = X(ep + (y - 1) * yh); if (x < LEFT || x > W2 - 12) continue;
        g.strokeStyle = line; g.globalAlpha = 0.6; g.beginPath(); g.moveTo(x, y0); g.lineTo(x, y0 + BAND - 6); g.stroke(); g.globalAlpha = 1;
        const era = eraFor(y, c), lab = era ? `${y - era.start + 1} ${era.abbr || era.name}` : `Y${y}`;
        g.fillStyle = mut; g.fillText(lab, x + 3, y0 + 9);
      }
    });
    // events: one line through every band
    hits = [];
    for (const p of pts) {
      const x = X(p.t); if (x < LEFT || x > W2 - 12) continue;
      const own = p.it.kind === 'event' ? p.it.ev.cal : null;
      g.strokeStyle = p.it.kind === 'session' ? acc : '#7fb7e0'; g.globalAlpha = 0.85; g.lineWidth = 1.5;
      g.beginPath(); g.moveTo(x, TOP); g.lineTo(x, TOP + shown.length * BAND - 6); g.stroke(); g.globalAlpha = 1;
      shown.forEach((c, i) => { const y = TOP + i * BAND + BAND / 2 + 6; g.fillStyle = own === c.id || (!own && c.id === 'main') ? '#ffd27f' : (p.it.kind === 'session' ? acc : '#7fb7e0'); g.beginPath(); g.arc(x, y, own === c.id ? 5.5 : 4, 0, Math.PI * 2); g.fill(); });
      hits.push({ x, p });
    }
  }
  const ro = new ResizeObserver(draw); ro.observe(host);
  const labelAt = e => { const r = host.getBoundingClientRect(), mx = e.clientX - r.left, my = e.clientY - r.top; if (mx > 150) return null; const i = Math.floor((my - TOP) / BAND); return shownCals()[i] || null; };
  host.onclick = e => { const c = labelAt(e); if (c && c.id !== vcal().id) { viewCalId = c.id; calView = null; render(main); } };
  host.onmousemove = e => {
    const r = host.getBoundingClientRect(), mx = e.clientX - r.left;
    const lab = labelAt(e); host.style.cursor = lab ? 'pointer' : ''; if (lab) { tip.innerHTML = lab.id === vcal().id ? `<b>${esc(calLabel(lab))}</b><br><span class="muted">Dates, the month and the eras below are shown in this calendar</span>` : `Show dates, the month and eras in <b>${esc(calLabel(lab))}</b>`; tip.style.left = '150px'; tip.style.top = '8px'; tip.classList.remove('hidden'); return; }
    const h = hits.reduce((b, x) => Math.abs(x.x - mx) < 6 && (!b || Math.abs(x.x - mx) < Math.abs(b.x - mx)) ? x : b, null);
    if (!h) { tip.classList.add('hidden'); return; }
    const it = h.p.it, title = it.kind === 'session' ? `🎲 Session ${it.s.number}: ${it.s.title}` : it.ev.title;
    tip.innerHTML = `<b>${esc(title)}</b>${shownCals().map(c => `<br><span class="muted">${esc(calLabel(c))}:</span> ${esc(formatDate(convertDate(it.date, 'main', c), true, c))}${seasonOf(convertDate(it.date, 'main', c), c) ? ` <i class="muted">(${esc(seasonOf(convertDate(it.date, 'main', c), c))})</i>` : ''}`).join('')}`;
    tip.style.left = Math.min(mx + 14, r.width - 260) + 'px'; tip.style.top = '8px'; tip.classList.remove('hidden');
  };
  host.onmouseleave = () => tip.classList.add('hidden');
  host.onwheel = e => { e.preventDefault(); const r = host.getBoundingClientRect(), f = e.deltaY > 0 ? 1.2 : 1 / 1.2, LEFT = 150, frac = Math.max(0, Math.min(1, (e.clientX - r.left - LEFT) / (r.width - LEFT - 12))), at = ctView.t0 + frac * (ctView.t1 - ctView.t0); ctView = { t0: at - (at - ctView.t0) * f, t1: at + (ctView.t1 - at) * f }; draw(); };
  let dragX = null;
  host.onpointerdown = e => { if (labelAt(e)) return; dragX = { x: e.clientX, v: { ...ctView } }; host.setPointerCapture(e.pointerId); };
  host.onpointermove = e => { if (!dragX) return; const r = host.getBoundingClientRect(), dt = (e.clientX - dragX.x) / (r.width - 162) * (dragX.v.t1 - dragX.v.t0); ctView = { t0: dragX.v.t0 - dt, t1: dragX.v.t1 - dt }; draw(); };
  host.onpointerup = () => { dragX = null; };
  main.querySelector('#ct-in').onclick = () => { const m = (ctView.t0 + ctView.t1) / 2, h = (ctView.t1 - ctView.t0) / 2 / 1.5; ctView = { t0: m - h, t1: m + h }; draw(); };
  main.querySelector('#ct-out').onclick = () => { const m = (ctView.t0 + ctView.t1) / 2, h = (ctView.t1 - ctView.t0) / 2 * 1.5; ctView = { t0: m - h, t1: m + h }; draw(); };
  main.querySelector('#ct-fit').onclick = () => { fit(); draw(); };
  draw();
  return () => ro.disconnect();
}


// ---------- the day window: click a day in the month view ----------
// notes are kept against the day itself (its number in the main calendar), so they stay put whichever calendar you view
const keyOf = d => String(dayIndex(convertDate(d, vcal(), 'main'), 'main'));
// days marked "every year" belong to the calendar they were marked in
// fixed days match by month and day; festivals that move with the moon are worked out for each year
const yearlyFor = d => (W().yearly || []).filter(y => (y.cal || 'main') === vcal().id && (y.rule ? (y.rule.sky ? isSkyFestivalDay(vcal(), d, y.rule) : isMoonFestivalDay(vcal(), d, y.rule)) : +y.month === +d.month && +y.day === +d.day));
let dayPop = null, dayPopFor = null;
function closeDay() { dayPop?.remove(); dayPop = null; if (dayPopFor) { dayPopFor = null; document.querySelectorAll('.cal-day.picked').forEach(c => c.classList.remove('picked')); } }
document.addEventListener('pointerdown', e => { if (dayPop && !dayPop.contains(e.target) && !e.target.closest('.cal-day, .modal-back, .modal, #modal-root, .ctx-menu, .mention-pop, #toast')) closeDay(); });
document.addEventListener('keydown', e => { if (e.key === 'Escape' && dayPop && !document.querySelector('#modal-root')?.innerHTML) closeDay(); });
window.addEventListener('hashchange', closeDay);

function openDay(main, d) {
  const w = W(), cal = vcal(), main0 = convertDate(d, cal, 'main'), key = keyOf(d);
  dayPopFor = d;
  const evs = items().filter(it => { const c = conv(it.date); return +c.year === +d.year && +c.month === +d.month && +c.day === +d.day; });
  const note = w.dayNotes[key]?.text || '';
  const yearly = yearlyFor(d);
  const cur = conv(w.calendar.current), isToday = +cur.year === +d.year && +cur.month === +d.month && +cur.day === +d.day;
  const season = seasonOf(d, cal);
  const others = allCalendars().filter(c => c.id !== cal.id).map(c => `<div><span class="muted">${esc(calLabel(c))}:</span> ${esc(formatDate(convertDate(main0, 'main', c), true, c))}</div>`).join('');
  if (!dayPop) { dayPop = document.createElement('div'); dayPop.className = 'day-pop card'; document.body.appendChild(dayPop); }
  dayPop.innerHTML = `
    <div class="dp-head"><div><b>${esc(formatDate(d, true, cal))}</b>
      <div class="dp-tags">${season ? `<span class="tag">${esc(season)}</span>` : ''}${cal.months[d.month]?.inter ? '<span class="tag">Between the months</span>' : ''}${isLeapYear(cal, d.year) ? '<span class="tag">Leap year</span>' : ''}${isToday ? '<span class="tag dp-today">Today in-world</span>' : ''}</div></div>
      <button class="icon small shrink" data-dp="close" title="Close (Esc)">✕</button></div>
    ${others ? `<div class="dp-others small">${others}</div>` : ''}
    ${(() => { const sk = skyOn(cal, d); if (!sk) return '';
      const hi = sk.tides.filter(x => x.high), lo = sk.tides.filter(x => !x.high), tod = x => { const h = ((x.t % 1) + 1) % 1 * sk.M.dayH; return `${String(Math.floor(h)).padStart(2, '0')}:${String(Math.floor((h % 1) * 60)).padStart(2, '0')}`; };
      return `<div class="dp-sky">${sk.moons.length ? `<span>${sk.moons.map(mn => `${mn.icon} ${esc(mn.moon)}: ${esc(mn.phase.toLowerCase())}`).join(' · ')}</span>` : '<span class="muted">No moons</span>'}<a class="small" href="#/tides/${sk.body.id}" title="Tides & moons">🌊</a></div>
        ${sk.tides.length ? `<div class="muted small">High tide ${hi.map(x => `${tod(x)} (${x.h.toFixed(1)} m)`).join(', ') || '—'} · low ${lo.map(x => `${tod(x)} (${x.h.toFixed(1)} m)`).join(', ') || '—'}</div>` : ''}
        ${sk.events.filter(e => e.notable).map(e => `<div class="dp-skyev">${e.icon} <b>${esc(e.title)}</b></div>`).join('')}`; })()}
    ${(() => { const wx = weatherOn(cal, d); if (!wx) return ''; const note = (wx.season?.notes || '').split('\n')[0];
      return `<div class="dp-wx"><b>${wx.icon}</b><span>${esc(wx.label)}, ${wx.lo}° to ${wx.hi}°${wx.locked ? ' 🔒' : ''}</span><a class="small" href="#/climate/${wx.body.id}" title="Climate & weather for ${esc(wx.body.name)}">🌡</a></div>${note ? `<p class="muted small" style="margin:4px 0 0">${esc(wx.season.name)}: ${esc(note.slice(0, 140))}</p>` : ''}${(() => { try { const at = PH.dayOfDate(wx.body, d, cal), on = at ? PH.activeOn(wx.body, at.year, at.day) : []; return on.map(p => { const k = PH.kindOf(p); return `<div class="dp-wx dp-ev"><b>${k.icon}</b><span>${p.entryId ? `<a href="#/entry/${p.entryId}">${esc(p.name || k.name)}</a>` : esc(p.name || k.name)} <span class="muted small">${esc(PH.severityText(p))}</span></span></div>`; }).join(''); } catch { return ''; } })()}`; })()}
    ${yearly.length ? `<div class="dp-sec"><h5>Every year</h5>${yearly.map(y => `<div class="dp-item" style="--tc:${y.color || 'var(--accent)'}"><div class="dp-main"><b>★ ${esc(y.title)}</b>${y.text ? `<div class="prose small">${md(y.text)}</div>` : ''}</div>
      <button class="icon small shrink" data-dp="yedit" data-id="${y.id}" title="Edit">✎</button></div>`).join('')}</div>` : ''}
    <div class="dp-sec"><h5>Events</h5>${evs.length ? evs.map(it => it.kind === 'session'
      ? `<div class="dp-item" style="--tc:var(--accent)"><div class="dp-main"><a href="#/session/${it.s.id}"><b>🎲 Session ${it.s.number}: ${esc(it.s.title)}</b></a></div></div>`
      : `<div class="dp-item" style="--tc:${(() => { const f = [...mentionsIn(it.ev.desc)].map(getEntry).find(Boolean); return f ? typeColor(f.type) : 'var(--muted)'; })()}"><div class="dp-main"><b>${esc(it.ev.title)}</b>${it.ev.desc ? `<div class="prose small">${md(it.ev.desc)}</div>` : ''}</div>
        <button class="icon small shrink" data-dp="eedit" data-id="${it.ev.id}" title="Edit this event">✎</button></div>`).join('') : '<p class="muted small" style="margin:0">Nothing recorded on this day.</p>'}</div>
    <div class="dp-sec"><h5>Notes</h5>${note ? `<div class="prose small dp-note">${md(note)}</div>` : '<p class="muted small" style="margin:0">No notes yet.</p>'}</div>
    <div class="dp-actions">
      <button class="small primary" data-dp="event">＋ Event</button>
      <button class="small" data-dp="note">✎ ${note ? 'Edit notes' : 'Add notes'}</button>
      <button class="small" data-dp="yearly" title="Mark this day every year: a holiday, festival, season change or anniversary">★ Every year…</button>
      ${isToday ? '' : '<button class="small ghost" data-dp="today" title="Make this the in-world date for your campaign">⏱ Make today</button>'}
    </div>`;
  const again = () => { render(main); const fresh = main.querySelector(`.cal-day[data-d="${d.day}"]`); if (fresh && calZoom === 'month' && +calView.year === +d.year && +calView.month === +d.month) openDay(main, d); else closeDay(); };
  dayPop.onclick = async e => {
    const b = e.target.closest('[data-dp]'); if (!b) return;
    const a = b.dataset.dp;
    if (a === 'close') return closeDay();
    if (a === 'event') return eventDialog(null, main, main0, again, { label: formatDate(d, true, cal), fn: again });
    if (a === 'eedit') return eventDialog(w.events.find(x => x.id === b.dataset.id), main, null, again, { label: formatDate(d, true, cal), fn: again });
    if (a === 'note') return noteDialog(d, again);
    if (a === 'yearly') return yearlyDialog(null, d, again);
    if (a === 'yedit') return yearlyDialog(w.yearly.find(x => x.id === b.dataset.id), d, again);
    if (a === 'today') { w.calendar.current = { ...main0 }; save(); again(); }
  };
  document.querySelectorAll('.cal-day.picked').forEach(c => c.classList.remove('picked'));
  const cell = main.querySelector(`.cal-day[data-d="${d.day}"]`); cell?.classList.add('picked');
  // sit beside the day, on whichever side has room
  const r = (cell || main).getBoundingClientRect(), pw = Math.min(360, innerWidth - 20);
  dayPop.style.width = pw + 'px';
  let left = r.left - pw - 12; if (left < 10) left = Math.min(innerWidth - pw - 10, r.right + 12);
  dayPop.style.left = left + 'px';
  dayPop.style.top = '0px';
  const h = dayPop.offsetHeight; dayPop.style.top = Math.max(10, Math.min(innerHeight - h - 10, r.top - 20)) + 'px';
}

function noteDialog(d, done) {
  const w = W(), key = keyOf(d);
  let text = w.dayNotes[key]?.text || '';
  openModal(`<h2>Notes · ${esc(formatDate(d, true, vcal()))}</h2>
    ${editorHTML('dnote', text, 8, 'Anything about this day: weather, omens, who was where… type @ to link an entry.')}
    <div class="modal-actions">${text ? '<button data-a="clear" class="danger" style="margin-right:auto">Clear notes</button>' : ''}<button data-a="no">Cancel</button><button class="primary" data-a="yes">Save</button></div>`, m => {
    attachEditor(m.querySelector('#dnote'), v => text = v);
    m.addEventListener('click', e => {
      const a = e.target.dataset.a; if (!a) return;
      if (a === 'yes' || a === 'clear') {
        if (a === 'clear' || !text.trim()) delete w.dayNotes[key]; else w.dayNotes[key] = { text };
        save();
      }
      closeModal(); done();
    });
  }, { back: { label: formatDate(d, true, vcal()), fn: done } });
}

function yearlyDialog(y, d, done) {
  const w = W(), isNew = !y, cal = vcal();
  const draft = y ? { ...y } : { id: uid(), cal: cal.id, month: d.month, day: d.day, title: '', text: '', color: '#d4a24c' };
  openModal(`<h2>${isNew ? 'Mark a day every year' : 'Edit yearly day'}</h2>
    <p class="muted small" style="margin-top:0">${esc(draft.day)} ${esc(cal.months[draft.month]?.name || '')}, every year, in the ${esc(calLabel(cal))}. Holidays, festivals, the first frost, a king's birthday…</p>
    <label>Name</label><input id="yt" value="${esc(draft.title)}" placeholder="e.g. Festival of Lanterns" autofocus>
    <div class="row" style="gap:8px;align-items:end"><div style="flex:1"><label>Colour</label><input type="color" id="yc" value="${esc(draft.color)}"></div></div>
    ${(() => { const pb = bodyForCalendar(cal); if (!pb?.sci?.v) return ''; const r = draft.rule?.sky ? draft.rule : {}; const z = (() => { try { return zodiac(pb, 1); } catch { return []; } })();
      return `<label class="row" style="gap:6px;margin-top:10px;font-weight:400"><input type="checkbox" id="ysky" ${r.sky ? 'checked' : ''} style="width:auto"> Set by the sky each year</label>
      <div class="y-sky ${r.sky ? '' : 'hidden'}">On <select id="yskyr">${Object.entries(SKY_RULES).map(([k, [l]]) => `<option value="${k}" ${r.sky === k ? 'selected' : ''}>${esc(l)}</option>`).join('')}
        ${z.map(x => `<option value="enter:${x.con.id}" ${r.sky === 'enter' && r.conId === x.con.id ? 'selected' : ''}>the day the sun enters ${esc(x.con.name)}</option>`).join('')}</select>
        <p class="muted small" style="margin:4px 0 0">Worked out from ${esc(pb.name)}’s tilt and orbit${z.length ? ' and its zodiac' : ''} — see ✨ <a href="#/sky/${pb.id}">the night sky</a>.</p></div>`; })()}
    ${(() => { const moons = moonsOfCalendar(cal); if (!moons.length) return ''; const r = draft.rule && !draft.rule.sky ? draft.rule : {}; const seas = (() => { const b = W().cosmos?.bodies?.find(x => x.entryId === cal.planetId); return b?.sci?.climate ? seasonsOf(b).map(q => q.name) : []; })();
      return `<label class="row" style="gap:6px;margin-top:10px;font-weight:400"><input type="checkbox" id="yrule" ${draft.rule && !draft.rule.sky ? 'checked' : ''} style="width:auto"> Moves with the moon each year</label>
      <div class="y-rule ${draft.rule && !draft.rule.sky ? '' : 'hidden'}">The <select id="yn">${[1, 2, 3].map(n => `<option value="${n}" ${+r.n === n ? 'selected' : ''}>${['first', 'second', 'third'][n - 1]}</option>`).join('')}</select>
        <select id="yph"><option value="full" ${r.phase !== 'new' ? 'selected' : ''}>full</option><option value="new" ${r.phase === 'new' ? 'selected' : ''}>new</option></select> moon of
        <select id="ymoon">${moons.map(mn => `<option value="${mn.id}" ${r.moonId === mn.id ? 'selected' : ''}>${esc(mn.name)}</option>`).join('')}</select> after
        <select id="yafter">${seas.map(q => `<option value="s:${esc(q)}" ${r.after?.season === q ? 'selected' : ''}>the start of ${esc(q)}</option>`).join('')}<option value="d" ${!r.after?.season ? 'selected' : ''}>${esc(cal.months[draft.month]?.name || '')} ${draft.day} (this day)</option></select>
        <p class="muted small" style="margin:4px 0 0">Like Easter: the date changes every year, worked out from the moon’s phases.</p></div>`; })()}
    <label>About it</label>${editorHTML('ytext', draft.text, 5, 'What happens, who celebrates it… type @ to link an entry.')}
    <div class="modal-actions">${isNew ? '' : '<button data-a="del" class="danger" style="margin-right:auto">Remove</button>'}<button data-a="no">Cancel</button><button class="primary" data-a="yes">Save</button></div>`, m => {
    attachEditor(m.querySelector('#ytext'), v => draft.text = v);
    const exclusive = (me, other, box, obox) => m.querySelector(me)?.addEventListener('change', e => { m.querySelector(box).classList.toggle('hidden', !e.target.checked); const o = m.querySelector(other); if (e.target.checked && o) { o.checked = false; m.querySelector(obox)?.classList.add('hidden'); } });
    exclusive('#yrule', '#ysky', '.y-rule', '.y-sky'); exclusive('#ysky', '#yrule', '.y-sky', '.y-rule');
    m.addEventListener('click', e => {
      const a = e.target.dataset.a; if (!a) return;
      if (a === 'yes') {
        draft.title = m.querySelector('#yt').value.trim() || 'Yearly day'; draft.color = m.querySelector('#yc').value;
        if (m.querySelector('#ysky')?.checked) { const v = m.querySelector('#yskyr').value; draft.rule = v.startsWith('enter:') ? { sky: 'enter', conId: v.slice(6) } : { sky: v }; }
        else if (m.querySelector('#yrule')?.checked) {
          const af = m.querySelector('#yafter').value;
          draft.rule = { moonId: m.querySelector('#ymoon').value, phase: m.querySelector('#yph').value, n: +m.querySelector('#yn').value, after: af.startsWith('s:') ? { season: af.slice(2) } : { month: draft.month, day: draft.day } };
        } else delete draft.rule;
        if (isNew) w.yearly.push(draft); else Object.assign(y, draft);
        save();
      }
      if (a === 'del') { w.yearly = w.yearly.filter(x => x.id !== y.id); save(); }
      closeModal(); done();
    });
  }, { back: { label: formatDate(d, true, vcal()), fn: done } });
}


// ---------- look at another day (the world's own date stays put) ----------
function viewDayDialog(main) {
  const vc = vcal(), d0 = conv(viewDay || W().calendar.current);
  openModal(`<h2>📅 View a day</h2><p class="muted small">Moves the calendar and the overview to that day, in ${esc(calLabel(vc))}. Today in-world stays ${esc(formatDate(conv(W().calendar.current), false, vc))}.</p>
    <div class="row" style="gap:8px"><div><label>Day</label><input type="number" id="vd-d" min="1" value="${d0.day}"></div><div style="flex:2"><label>Month</label><select id="vd-m">${vc.months.map((m, i) => `<option value="${i}" ${i === +d0.month ? 'selected' : ''}>${esc(m.name)}</option>`).join('')}</select></div><div><label>Year</label><input type="number" id="vd-y" value="${d0.year}"></div></div>
    <div class="row" style="gap:6px;margin-top:8px;flex-wrap:wrap">${[[-365, '−1 year'], [-30, '−30 days'], [-7, '−7 days'], [-1, '−1 day'], [1, '+1 day'], [7, '+7 days'], [30, '+30 days'], [365, '+1 year']].map(([n, l]) => `<button class="small" data-jump="${n}">${l}</button>`).join('')}</div>
    <div class="modal-actions"><button data-a="no">Cancel</button><button class="primary" data-a="ok">View it</button></div>`, m => {
    const read = () => healDate({ year: +m.querySelector('#vd-y').value || 1, month: +m.querySelector('#vd-m').value, day: +m.querySelector('#vd-d').value || 1 }, vc);
    m.querySelectorAll('[data-jump]').forEach(b => b.onclick = () => { const d = fromDayIndex(dayIndex(read(), vc) + +b.dataset.jump, vc); m.querySelector('#vd-y').value = d.year; m.querySelector('#vd-m').value = d.month; m.querySelector('#vd-d').value = d.day; });
    m.querySelector('[data-a=no]').onclick = closeModal;
    m.querySelector('[data-a=ok]').onclick = () => { const d = read(); viewDay = convertDate(d, vc, 'main'); calView = { year: d.year, month: d.month }; calZoom = 'month'; closeModal(); render(main); };
  });
}

// ---------- “orbit changed”: what's different, and where to go about it ----------
function driftDialog(main) {
  const w = W(), stale = allCalendars().filter(c => outOfDate(c));
  const block = cal => {
    const o = orbitFor(cal), b = o.body, ver = versionOf(cal), now = buildVersion(cal, ver, o), was = cal.months;
    const rows = [];
    const yWas = was.reduce((a, m) => a + (+m.days || 0), 0), yNow = now.months.reduce((a, m) => a + (+m.days || 0), 0);
    rows.push(`<li>Year: was <b>${(+cal.versionYear).toFixed(3)}</b> of its days when this version was built, now <b>${o.year.toFixed(3)}</b> (${o.year > cal.versionYear ? '+' : ''}${(o.year - cal.versionYear).toFixed(3)}).</li>`);
    if (yWas !== yNow) rows.push(`<li>Months would hold <b>${yNow}</b> days a year instead of ${yWas}.</li>`);
    const names = new Set([...was.map(m => m.name), ...now.months.map(m => m.name)]);
    for (const n of names) { const a = was.find(m => m.name === n), z = now.months.find(m => m.name === n);
      if (!a) rows.push(`<li>New month: <b>${esc(n)}</b> (${z.days} days)</li>`); else if (!z) rows.push(`<li>Month gone: <b>${esc(n)}</b></li>`); else if (+a.days !== +z.days) rows.push(`<li><b>${esc(n)}</b>: ${a.days} → ${z.days} days</li>`); }
    const lw = cal.leap ? `${cal.leap.k} every ${cal.leap.n} years` : 'none', ln = now.leap ? `${now.leap.k} every ${now.leap.n} years` : 'none';
    if (lw !== ln) rows.push(`<li>Leap days: ${lw} → ${ln}</li>`);
    const cur = cal === w.calendar ? healDate(cal.current, cal) : null;
    if (cur && (+cal.current.month >= was.length)) rows.push(`<li class="sci-warn">Today’s date pointed at a month that no longer exists; it’s been moved to ${esc(formatDate(cur, false, cal))}.</li>`);
    for (const n of now.notes || []) rows.push(`<li class="muted">${esc(n)}</li>`);
    return `<section class="drift-cal"><h3 style="margin:8px 0 4px">${esc(calLabel(cal))} <span class="muted small">(${esc(VERSIONS[ver])} version)</span></h3>
      <p class="small" style="margin:0 0 4px">Why: ${b ? `<a href="#/climate/${b.id}" data-go>${esc(b.name)}</a>’s orbit or day changed` : 'its planet changed'}. ${b ? `<a href="#/cosmos" data-go>See it in the Cosmos</a> · <a href="#/climate/${b.id}" data-go>Orbit & climate</a>${b.entryId ? ` · <a href="#/entry/${b.entryId}" data-go>Its encyclopaedia page</a>` : ''}` : ''}</p>
      <ul class="small" style="margin:4px 0 8px 18px">${rows.join('')}</ul>
      <div class="row" style="gap:6px"><button class="small primary" data-rebuild="${esc(cal.id || 'main')}">🔄 Rebuild it from the new orbit</button><button class="small" data-keep="${esc(cal.id || 'main')}">Keep the old months (stop warning)</button></div></section>`;
  };
  openModal(`<h2>⚠ The orbit changed</h2><p class="muted small">These calendars were built from an orbit that has since changed. Events and dates keep the same moment when you rebuild.</p>${stale.length ? stale.map(block).join('') : '<p>Everything is up to date now.</p>'}
    <div class="modal-actions"><button data-a="no">Close</button></div>`, m => {
    m.querySelector('[data-a=no]').onclick = closeModal;
    m.querySelectorAll('[data-go]').forEach(a => a.addEventListener('click', closeModal));
    m.querySelectorAll('[data-rebuild]').forEach(b => b.onclick = () => { const cal = allCalendars().find(c => (c.id || 'main') === b.dataset.rebuild); closeModal(); if (cal) versionDialog(cal, () => { calView = null; render(main); }, versionOf(cal)); });
    m.querySelectorAll('[data-keep]').forEach(b => b.onclick = () => { const cal = allCalendars().find(c => (c.id || 'main') === b.dataset.keep); if (cal) { cal.versionYear = orbitFor(cal).year; save(); } closeModal(); render(main); toast('Kept the months as they are'); });
  });
}

// ---------- dates that no longer fit the calendar ----------
export function fixDatesDialog(main, after) {
  const cal = W().calendar, list = brokenDates();
  if (!list.length) { toast('Every date fits the calendar'); return; }
  const raw = d => `day ${d.day} of ${cal.months[+d.month] ? esc(cal.months[+d.month].name) : `month ${+d.month + 1} (no longer exists)`}${d.year != null ? `, year ${d.year}` : ''}`;
  const sug = list.map(x => x.yearly ? (() => { const s2 = suggestDate({ ...x.get() }, cal); return { year: 1, month: s2.month, day: s2.day }; })() : suggestDate({ ...x.get() }, cal));
  const pick = list.map((_, i) => ({ ...sug[i] }));
  openModal(`<h2>⚠ ${list.length} date${list.length === 1 ? '' : 's'} to fix</h2>
    <p class="muted small" style="margin-top:0">These point at a month or day your calendar no longer has, usually because its months changed. Each has a suggested day: counting on through the months as they are now. Change any before moving them. Nothing moves until you press the button.</p>
    <div class="fd-list">${list.map((x, i) => `<div class="fd-row"><div class="fd-what">${{ today: '📍', event: '⏳', session: '🎲', yearly: '🔁' }[x.kind] || '•'} <b>${esc(x.label)}</b><div class="muted small">was ${raw(x.get())}</div></div>
      <div class="fd-to"><span class="small">→</span><input type="number" min="1" data-fd="${i}" data-k="day" value="${pick[i].day}" style="width:64px"><select data-fd="${i}" data-k="month" style="width:auto">${cal.months.map((mo, j) => `<option value="${j}" ${j === +pick[i].month ? 'selected' : ''}>${esc(mo.name)}</option>`).join('')}</select>${x.yearly ? '<span class="small muted">every year</span>' : `<input type="number" data-fd="${i}" data-k="year" value="${pick[i].year}" style="width:80px">`}</div></div>`).join('')}</div>
    <div class="modal-actions"><button data-a="no">Not now</button><button class="primary" data-a="yes">Move ${list.length === 1 ? 'it' : `all ${list.length}`}</button></div>`, m => {
    m.classList.add('modal-wide');
    m.querySelectorAll('[data-fd]').forEach(inp => inp.onchange = () => { pick[+inp.dataset.fd][inp.dataset.k] = +inp.value; });
    m.querySelector('[data-a=no]').onclick = closeModal;
    m.querySelector('[data-a=yes]').onclick = () => {
      list.forEach((x, i) => { const d = { ...pick[i] }; d.month = Math.max(0, Math.min(cal.months.length - 1, +d.month)); d.day = Math.max(1, Math.min(+d.day || 1, +cal.months[d.month]?.days || 1)); x.set(x.yearly ? { month: d.month, day: d.day } : { year: +d.year || 1, month: d.month, day: d.day }); });
      save(); closeModal(); toast(`${list.length} date${list.length === 1 ? '' : 's'} moved. The Undo button puts them back.`); if (main) render(main); after?.();
    };
  });
}
