// The Shortcuts page: every action with its key; click a key to set your own.
import { ACTIONS, keyOf, setKey, resetAll, comboOf, pretty, custom } from '../shortcuts.js';
import { esc, toast } from '../util.js';

// keys the browser or Windows keep for themselves, so they're worth a warning
const RESERVED = ['Ctrl+W', 'Ctrl+T', 'Ctrl+N', 'Ctrl+Shift+T', 'Ctrl+Shift+N', 'Ctrl+Tab', 'Alt+F4', 'Ctrl+L', 'Alt+F', 'Alt+D', 'Alt+E', 'F5', 'Ctrl+R', 'F11', 'F12', 'Ctrl+P'];

export function render(main) {
  let filter = '';
  const draw = () => {
    const c = custom(), q = filter.toLowerCase();
    const groups = {};
    for (const a of ACTIONS) if (!q || (a[2] + ' ' + a[1] + ' ' + keyOf(a[0])).toLowerCase().includes(q)) (groups[a[1]] = groups[a[1]] || []).push(a);
    main.innerHTML = `
      <div class="page-head"><h1>Shortcuts</h1>
        <input id="scq" placeholder="Find an action or key…" value="${esc(filter)}" style="max-width:240px">
        <button id="screset" ${Object.keys(c).length ? '' : 'disabled'}>↺ All back to the defaults</button></div>
      <p class="muted" style="max-width:80ch;margin-top:-6px">Click a key to change it, then press the keys you want. <kbd>Backspace</kbd> clears it, <kbd>Esc</kbd> cancels. Single keys (like <kbd>N</kbd>) never fire while you're typing in a box. Cosmos Web keys only work on the Cosmos Web, so they can share keys with other pages.</p>
      <div class="sc-groups">${Object.entries(groups).map(([g, list]) => `<section class="card sc-group"><h3>${esc(g)}</h3>
        ${list.map(([id, , label, def]) => { const k = keyOf(id), changed = id in c;
          return `<div class="sc-row"><span>${esc(label)}</span>
            <button class="sc-key ${changed ? 'changed' : ''}" data-id="${id}" title="Click, then press the new keys">${pretty(k)}</button>
            ${changed ? `<button class="icon small" data-reset="${id}" title="Back to ${def ? def : 'no key'}">↺</button>` : '<span class="sc-pad"></span>'}</div>`; }).join('')}
      </section>`).join('') || '<p class="muted">Nothing matches.</p>'}</div>`;
    const qi = main.querySelector('#scq'); qi.oninput = e => { filter = e.target.value; draw(); main.querySelector('#scq').focus(); main.querySelector('#scq').setSelectionRange(filter.length, filter.length); };
    main.querySelector('#screset').onclick = () => { if (!confirm('Put every shortcut back to its default key?')) return; resetAll(); draw(); toast('Shortcuts reset'); };
    main.querySelectorAll('[data-reset]').forEach(b => b.onclick = () => { const a = ACTIONS.find(x => x[0] === b.dataset.reset); setKey(a[0], a[3]); draw(); });
    main.querySelectorAll('.sc-key').forEach(b => b.onclick = () => capture(b));
  };
  function capture(btn) {
    const id = btn.dataset.id, a = ACTIONS.find(x => x[0] === id);
    btn.classList.add('listening'); btn.innerHTML = '<span class="muted small">Press keys…</span>';
    const onKey = e => {
      if (['Control', 'Shift', 'Alt', 'Meta'].includes(e.key)) return;
      e.preventDefault(); e.stopImmediatePropagation();
      window.removeEventListener('keydown', onKey, true); document.removeEventListener('pointerdown', cancel, true);
      if (e.key === 'Escape') return draw();
      const combo = e.key === 'Backspace' && !e.ctrlKey && !e.altKey ? '' : comboOf(e);
      // the same key on another action that would fire in the same place is moved off it
      const clash = combo && ACTIONS.find(x => x[0] !== id && keyOf(x[0]) === combo && (!x[4] || !a[4] || x[4] === a[4]));
      if (clash && !confirm(`${combo} is already used for “${clash[2]}”. Use it here instead (and clear it there)?`)) return draw();
      if (clash) setKey(clash[0], '');
      if (RESERVED.includes(combo)) toast(`${combo} is usually taken by the browser or Windows, so it may not reach Loreforge`);
      setKey(id, combo); draw();
    };
    const cancel = e => { if (e.target === btn || btn.contains(e.target)) return; window.removeEventListener('keydown', onKey, true); document.removeEventListener('pointerdown', cancel, true); draw(); };
    window.addEventListener('keydown', onKey, true);
    setTimeout(() => document.addEventListener('pointerdown', cancel, true));
  }
  draw();
}
