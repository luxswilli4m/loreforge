// The calendar version dialog: Yours / Merged / Scientific, with where extra and leap days go and a preview.
import * as E from './engine.js';
import { W, save } from '../store.js';
import { esc, openModal, closeModal, toast, tipHTML, bindTips } from '../util.js';
import { VERSIONS, versionOf, orbitFor, buildMerged, buildScience, applyVersion, leapOptions, previewYears, outOfDate } from './calendars.js';

const label = c => c.name || (c.id === 'main' ? 'Main calendar' : 'Calendar');

export function versionDialog(cal, onDone, pick, back = null) {
  const orbit = orbitFor(cal), cur = versionOf(cal);
  let want = pick || (cur === 'yours' ? 'merged' : cur);
  const mcfg = { where: 'end', month: 0, name: 'The Turning Days', leapWhere: 'month', leapName: 'Leap Day', leapYear: 0, ...(cal.mergeCfg || {}) };
  const scfg = { moon: '', restName: 'Year’s End', leapName: 'Leap Day', leapYear: 0, ...(cal.sciCfg || {}) };
  const realMonths = () => (cal.yours?.months || cal.months).filter(m => !m.inter);
  const rule0 = () => { const cfg = want === 'merged' ? mcfg : scfg, rs = leapOptions(orbit.year); return rs.find(r => r.k === +cfg.leap?.k && r.n === +cfg.leap?.n) || rs[0]; };
  const build = () => want === 'merged' ? buildMerged(cal, orbit, mcfg) : buildScience(cal, orbit, scfg);

  openModal('<div id="vd"></div>', m => {
    m.classList.add('modal-wide');
    const root = m.querySelector('#vd');
    const draw = () => {
      const yoursLen = (cal.yours?.months || cal.months).filter(x => !x.leapOnly).reduce((a, x) => a + (+x.days || 0), 0);
      if (orbit.why) {
        root.innerHTML = `<h2>${esc(label(cal))} · versions</h2><p>${esc(orbit.why)}</p>
          ${cur !== 'yours' ? `<p class="muted small">It’s currently showing its ${VERSIONS[cur]} version.</p>` : ''}
          <div class="modal-actions">${cur !== 'yours' ? '<button data-v="yours">Back to Yours</button>' : ''}<button class="primary" data-a="close">Close</button></div>`;
        return;
      }
      const def = want === 'yours' ? null : build();
      const rules = leapOptions(orbit.year), cfg = want === 'merged' ? mcfg : scfg;
      const extra = (rule0()?.base ?? Math.round(orbit.year)) - yoursLen;
      const mo = (sel, attr) => `<select ${attr}>${realMonths().map((x, i) => `<option value="${i}" ${+sel === i ? 'selected' : ''}>${esc(x.name)}</option>`).join('')}</select>`;
      const rule = rules.find(r => r.k === +cfg.leap?.k && r.n === +cfg.leap?.n) || rules[0];
      const ruleSel = rules.length ? `<select data-c="leap">${rules.map(r => `<option value="${r.k}/${r.n}" ${r === rule ? 'selected' : ''}>${esc(r.base + ' days, ' + r.text.replace(/^\d+ days, with /, ''))} — off by ${E.fmt(r.drift, 2)} days a century</option>`).join('')}</select>` : '<span class="muted small">The orbit is a whole number of days: no leap days needed.</span>';
      const cycle = rule ? `<select data-c="leapYear" title="Which year of the ${rule.n}-year cycle gets the leap day">${Array.from({ length: rule.n }, (_, i) => `<option value="${i}" ${+cfg.leapYear === i ? 'selected' : ''}>${i === 0 ? `every ${rule.n}th year (year ${rule.n}, ${rule.n * 2}…)` : `year ${rule.n - i}, ${rule.n * 2 - i}…`}</option>`).join('')}</select>` : '';
      root.innerHTML = `
        <h2>${esc(label(cal))} · versions</h2>
        ${tipHTML('cal-versions', 'Three ways to count the same days', '<p><b>Yours</b> is the calendar you designed. <b>Merged</b> keeps your months and names but adds (or trims) days and leap days so festivals stay in the same season every year. <b>Scientific</b> is built from the orbit itself: months follow a moon’s phases. Switching never moves anything in time: every event stays on the same day, only its date is relabelled. You can always switch back.</p>')}
        ${outOfDate(cal) ? `<div class="sci-warn" style="margin-bottom:8px">⚠ ${esc(orbit.body.name)}’s orbit has changed since the ${VERSIONS[cur]} version was built. Apply it again to update.</div>` : ''}
        <div class="vd-facts">
          <div><span class="muted small">Your calendar</span><b>${yoursLen} days</b></div>
          <div><span class="muted small">${esc(orbit.body.name)}’s orbit</span><b>${E.fmt(orbit.year, 3)} days</b></div>
          <div><span class="muted small">Drift</span><b>${E.fmt(Math.abs(orbit.year - yoursLen), 2)} days a year ${orbit.year > yoursLen ? 'short' : orbit.year < yoursLen ? 'long' : ''}</b></div>
          <div><span class="muted small">Showing now</span><b>${VERSIONS[cur]}</b></div>
        </div>
        <div class="seg small vd-tabs">${Object.entries(VERSIONS).map(([k, l]) => `<button data-want="${k}" class="${want === k ? 'on' : ''}">${l}${cur === k ? ' ✓' : ''}</button>`).join('')}</div>
        ${want === 'yours' ? `<p>Your own months, exactly as you designed them in 🗓 Calendar settings. ${Math.abs(orbit.year - yoursLen) > 0.01 ? `It drifts ${E.fmt(Math.abs(orbit.year - yoursLen), 2)} days a year against the seasons, so a festival slides a whole season every ${E.fmt(orbit.year / Math.max(1, (cal.seasons || []).length || 4) / Math.max(1e-9, Math.abs(orbit.year - yoursLen)), 0)} years — which can be lore in itself.` : 'It already matches the orbit.'}</p>`
        : want === 'merged' ? `
          <div class="vd-grid">
            <section class="sci-card"><h4>${extra >= 0 ? `The ${extra} extra day${extra === 1 ? '' : 's'}` : `The ${-extra} day${extra === -1 ? '' : 's'} too many`}</h4>
              <p class="muted small" style="margin-top:0">${extra > 0 ? `Your year is ${extra} day${extra === 1 ? '' : 's'} shorter than the orbit, so ${extra === 1 ? 'one is' : 'they are'} added every year.` : extra < 0 ? `Your year is ${-extra} day${extra === -1 ? '' : 's'} longer than the orbit, so ${extra === -1 ? 'one is' : 'they are'} taken out every year.` : 'Your year already has the right number of whole days.'}</p>
              ${extra ? `<label class="vd-opt"><input type="radio" name="where" value="end" ${mcfg.where === 'end' ? 'checked' : ''}> ${extra > 0 ? 'Add them to the end of' : 'Take them from'} ${mo(mcfg.month, 'data-c="month"')}</label>
                <label class="vd-opt"><input type="radio" name="where" value="spread" ${mcfg.where === 'spread' ? 'checked' : ''}> Spread them one per month</label>
                ${extra > 0 ? `<label class="vd-opt"><input type="radio" name="where" value="inter" ${mcfg.where === 'inter' ? 'checked' : ''}> As named days outside any month, after ${mo(mcfg.month, 'data-c="month"')} called <input data-c="name" value="${esc(mcfg.name)}" style="width:160px"></label>` : ''}` : ''}
            </section>
            <section class="sci-card"><h4>Leap days</h4>
              <p class="muted small" style="margin-top:0">${rule && rule.k < 0 ? `The orbit is ${E.fmt(Math.ceil(orbit.year) - orbit.year, 4)} of a day short of ${Math.ceil(orbit.year)} days, so now and then a day is dropped.` : `The orbit has ${E.fmt(orbit.year - Math.floor(orbit.year), 4)} of a day left over each year.`}</p>
              ${ruleSel}
              ${rule && rule.k < 0 ? `<label class="vd-opt">The dropped day comes out of ${mo(mcfg.leapMonth ?? realMonths().length - 1, 'data-c="leapMonth"')}</label>` : ''}
              ${rule && rule.k > 0 ? `<label class="vd-opt"><input type="radio" name="leapWhere" value="month" ${mcfg.leapWhere !== 'inter' ? 'checked' : ''}> At the end of ${mo(mcfg.leapMonth ?? realMonths().length - 1, 'data-c="leapMonth"')}</label>
                <label class="vd-opt"><input type="radio" name="leapWhere" value="inter" ${mcfg.leapWhere === 'inter' ? 'checked' : ''}> As a named day after ${mo(mcfg.leapMonth ?? realMonths().length - 1, 'data-c="leapMonth"')} called <input data-c="leapName" value="${esc(mcfg.leapName)}" style="width:130px"></label>` : ''}
              ${rule ? `
                <label class="vd-opt">Falls in ${cycle}</label>` : ''}
            </section>
          </div>`
        : `
          <div class="vd-grid">
            <section class="sci-card"><h4>Months</h4>
              <label class="vd-opt">Follow ${orbit.moons.length ? `<select data-c="moon">${orbit.moons.map(x => `<option value="${x.b.id}" ${scfg.moon === x.b.id ? 'selected' : ''}>${esc(x.b.name)} (${E.fmt(x.month, 2)}-day month)</option>`).join('')}<option value="none" ${scfg.moon === 'none' ? 'selected' : ''}>no moon: split the year evenly</option></select>` : '<b>no moon</b> (it has none): the year is split evenly'}</label>
              <label class="vd-opt">Days left over are called <input data-c="restName" value="${esc(scfg.restName)}" style="width:150px"></label>
              <p class="muted small">Your month names are kept where there are enough of them.</p>
            </section>
            <section class="sci-card"><h4>Leap days</h4>${ruleSel}${rule ? `<label class="vd-opt">Named <input data-c="leapName" value="${esc(scfg.leapName)}" style="width:130px">, after the last month</label><label class="vd-opt">Falls in ${cycle}</label>` : ''}</section>
          </div>`}
        ${def ? previewHTML(def) : ''}
        <div class="modal-actions">${def ? `<span class="muted small" style="margin-right:auto">${esc(def.notes.join(' · '))}</span>` : ''}
          <button data-a="close">Cancel</button>
          <button class="primary" data-v="${want}" ${want === cur && !outOfDate(cal) && !(want !== 'yours') ? 'disabled' : ''}>${want === 'yours' ? (cur === 'yours' ? 'Already using Yours' : 'Back to Yours') : `${cur === want ? 'Apply again' : 'Use'} ${VERSIONS[want]}`}</button></div>`;
      bindTips(root);
    };
    draw();
    root.addEventListener('change', e => {
      const t = e.target, cfg = want === 'merged' ? mcfg : scfg;
      if (t.name === 'where') mcfg.where = t.value;
      if (t.name === 'leapWhere') mcfg.leapWhere = t.value;
      const c = t.dataset.c;
      if (c === 'leap') { const [k, n] = t.value.split('/').map(Number); cfg.leap = { k, n }; cfg.leapYear = 0; }
      else if (c === 'month' || c === 'leapMonth' || c === 'leapYear') cfg[c] = +t.value;
      else if (c) cfg[c] = t.value;
      draw();
    });
    root.addEventListener('click', e => {
      const b = e.target.closest('button'); if (!b) return;
      if (b.dataset.want) { want = b.dataset.want; draw(); }
      if (b.dataset.a === 'close') closeModal();
      if (b.dataset.v) {
        cal.mergeCfg = mcfg; cal.sciCfg = scfg;
        const r = applyVersion(cal, b.dataset.v);
        if (r.error) { toast(r.error); return; }
        save(); closeModal();
        toast(`${label(cal)} now uses ${b.dataset.v === 'yours' ? 'your own months' : `its ${VERSIONS[b.dataset.v]} version`}${r.n ? ` · ${r.n} date${r.n === 1 ? '' : 's'} relabelled to stay on the same day` : ''}`);
        onDone?.();
      }
    });
  }, { back });
}

function leapYears(def) {
  const out = [];
  for (let y = 1; y < 5000 && out.length < 4; y++) { const p = previewYears(def, y, 1)[0]; if (p.leap) out.push(y); }
  return out;
}
function previewHTML(def) {
  const yrs = previewYears(def, 1, 8);
  return `<div class="vd-preview">
    <div><h4>Months</h4><div class="vd-months">${def.months.map((x, i) => `<span class="${x.inter ? 'inter' : ''}">${esc(x.name)} <b>${x.days}${def.leap && def.leap.month === i ? (def.leap.k > 0 ? `+${def.leap.k}` : `−${-def.leap.k}`) : ''}</b>${x.leapOnly ? ' <i>(leap years)</i>' : ''}</span>`).join('')}</div></div>
    <div><h4>The first years</h4><div class="vd-years">${yrs.map(y => `<span class="${y.leap ? 'leap' : ''}">Year ${y.year}: <b>${y.len}</b>${y.leap ? ' leap' : ''}</span>`).join('')}</div>
      ${def.leap ? `<p class="muted small" style="margin:6px 0 0">${def.leap.k > 0 ? 'Leap' : 'Short'} years: ${leapYears(def).join(', ')}…</p>` : ''}</div>
  </div>`;
}
