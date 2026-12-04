// 🏷 The Names card in World settings: how unusual names should be, name packs (expansions), and each species' default theme.
import { save } from '../store.js';
import { esc, toast, download } from '../util.js';
import { allPacks, activePacks, setPackOn, importPack, exportPack, themes, speciesTheme, personName, styleOptionsHTML, valueToStyle, nameSettings } from './engine.js';
import { SPECIES } from '../gen/classes.js';

export function namesCard(box, w) {
  const draw = () => {
    const ns = nameSettings(), on = new Set(activePacks().map(p => p.id));
    const species = Object.values(SPECIES).map(s => s.name);
    const themeOpts = sel => themes().map(t => `<option value="${t.key}" ${t.key === sel ? 'selected' : ''}>${esc(t.name)}</option>`).join('');
    box.innerHTML = `<h3>🏷 Names</h3>
      <p class="muted small" style="margin:0 0 8px">Every 🎲 name in Loreforge comes from one name engine. It always steers away from names your world already uses; these settings lean it further.</p>
      <label class="check"><input type="checkbox" id="nm-rare" ${ns.preferRare ? 'checked' : ''}> Prefer rarer names</label>
      <label>How unusual <span class="val">${Math.round(ns.rarity * 100)}%</span></label><input type="range" id="nm-rarity" min="0" max="1" step="0.05" value="${ns.rarity}">
      <label>Names are for</label><div class="seg small">${[['any', 'Anyone'], ['f', 'Feminine'], ['m', 'Masculine'], ['n', 'Neutral']].map(([v, l]) => `<button data-g="${v}" class="${ns.gender === v ? 'on' : ''}">${l}</button>`).join('')}</div>
      <label>Try a style</label><div class="row"><select id="nm-try">${styleOptionsHTML('any', { species })}</select><button class="shrink" id="nm-roll">🎲</button></div>
      <p class="small" id="nm-out" style="min-height:1.4em"></p>
      <details ${box.dataset.packs ? 'open' : ''} data-sec="packs"><summary class="small"><b>Name packs</b> (${on.size} of ${allPacks().length} on)</summary>
        <div class="nm-packs">${allPacks().map(p => `<label class="check" title="${esc(p.note || '')}"><input type="checkbox" data-pack="${esc(p.id)}" ${on.has(p.id) ? 'checked' : ''} ${p.builtIn ? 'disabled' : ''}> ${esc(p.name)} <span class="muted small">v${esc(p.version || 1)} · ${(p.themes || []).length} themes${p.builtIn ? ' · built in' : p.official ? ' · official' : ''}${p.tables?.length ? ` · ${p.tables.length} tables` : ''}</span>
          <button class="icon small" data-export="${esc(p.id)}" title="Download this pack as a file">📤</button></label>`).join('')}</div>
        <p class="muted small">Packs add name themes, species defaults and titles. More can come as expansions, or you can share your own as a file.</p>
        <label class="btn small" style="display:inline-block">📥 Add a pack (.json)<input type="file" id="nm-import" accept=".json,application/json" hidden></label>
      </details>
      <details ${box.dataset.species ? 'open' : ''} data-sec="species"><summary class="small"><b>Species defaults</b></summary>
        <p class="muted small">Which theme a species names in when nothing more specific (a culture or a realm) applies.</p>
        <div class="nm-species">${species.map(s => `<label class="row" style="gap:8px;margin:2px 0"><span style="min-width:90px">${esc(s)}</span><select data-sp="${esc(s.toLowerCase().replace(/[^a-z-]/g, ''))}">${themeOpts(speciesTheme(s) || 'hearthland')}</select></label>`).join('')}</div>
      </details>`;
    const s = w.settings;
    box.querySelectorAll('details[data-sec]').forEach(d => d.ontoggle = () => { box.dataset[d.dataset.sec] = d.open ? '1' : ''; });
    box.querySelector('#nm-rare').onchange = e => { s.preferRare = e.target.checked; save(); };
    box.querySelector('#nm-rarity').oninput = e => { s.nameRarity = +e.target.value; e.target.previousElementSibling.querySelector('.val').textContent = Math.round(s.nameRarity * 100) + '%'; save(); };
    box.querySelectorAll('[data-g]').forEach(b => b.onclick = () => { s.nameGender = b.dataset.g; save(); draw(); });
    const roll = () => { const ns2 = nameSettings(), st = valueToStyle(box.querySelector('#nm-try').value), used = new Set();
      box.querySelector('#nm-out').textContent = Array.from({ length: 6 }, () => { const n = personName({ style: st, gender: ns2.gender, rarity: ns2.preferRare ? ns2.rarity : ns2.rarity * 0.3, used }); used.add(n.given.toLowerCase()); return n.full; }).join(' · '); };
    box.querySelector('#nm-roll').onclick = roll; box.querySelector('#nm-try').onchange = roll;
    box.querySelectorAll('[data-pack]').forEach(c => c.onchange = () => { setPackOn(c.dataset.pack, c.checked); save(); draw(); });
    box.querySelectorAll('[data-export]').forEach(b => b.onclick = e => { e.preventDefault(); download(`${b.dataset.export}-names.json`, exportPack(b.dataset.export), 'application/json'); });
    box.querySelector('#nm-import').onchange = async e => {
      const f = e.target.files?.[0]; if (!f) return;
      try { const p = importPack(await f.text()); save(); toast(`Added the “${p.name}” name pack`); draw(); }
      catch (err) { toast(err.message); }
    };
    box.querySelectorAll('[data-sp]').forEach(sel => sel.onchange = () => { s.speciesNames = { ...(s.speciesNames || {}), [sel.dataset.sp]: sel.value }; save(); });
  };
  draw();
}
