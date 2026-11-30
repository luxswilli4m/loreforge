// Keyboard shortcuts: one list of actions, each with a default key you can change on the Shortcuts page.
// app.js registers what each action does; pages (like the Cosmos Web) pick up their own through the 'lf-shortcut' event.

const KEY = 'loreforge:shortcuts';

// [id, group, label, default key ('' = none until you set one), scope]  scope: '' = anywhere, otherwise the page it works on
export const ACTIONS = [
  ['search', 'General', 'Search everything', 'Ctrl+K'],
  ['help', 'General', 'Show the shortcuts', '?'],
  ['shortcuts', 'General', 'Open the Shortcuts page', 'Ctrl+/'],
  ['undo', 'General', 'Undo', 'Ctrl+Z'],
  ['redo', 'General', 'Redo', 'Ctrl+Y'],
  ['milestone', 'General', 'Save a milestone backup', 'Ctrl+S'],
  ['sidebar', 'General', 'Fold or unfold the sidebar', '['],
  ['back', 'General', 'Back', 'Alt+ArrowLeft'],
  ['forward', 'General', 'Forward', 'Alt+ArrowRight'],
  ['dice', 'General', 'Open or close the dice tray', 'D'],

  ['new-entry', 'Create', 'New Cosmos Encyclopaedia entry', 'N'],
  ['new-quest', 'Create', 'New quest', 'Shift+Q'],
  ['new-journal', 'Create', 'New journal entry', 'Shift+J'],
  ['new-session', 'Create', 'New session', 'Shift+S'],
  ['new-map', 'Create', 'Generate a new map', 'Shift+M'],

  ['go-home', 'Go to', 'Overview', 'Alt+1'],
  ['go-entries', 'Go to', 'Cosmos Encyclopaedia', 'Alt+2'],
  ['go-graph', 'Go to', 'Cosmos Web', 'Alt+3'],
  ['go-cosmos', 'Go to', 'Cosmos', 'Alt+4'],
  ['go-maps', 'Go to', 'Maps', 'Alt+5'],
  ['go-generate', 'Go to', 'Map generator', 'Alt+6'],
  ['go-campaign', 'Go to', 'Campaign', 'Alt+7'],
  ['go-timeline', 'Go to', 'Timeline', 'Alt+8'],
  ['go-quests', 'Go to', 'Quests', 'Alt+9'],
  ['go-journals', 'Go to', 'Journals', 'Alt+0'],
  ['go-gm', 'Go to', 'GM Screen', ''],
  ['go-combat', 'Go to', 'Combat tracker', ''],
  ['go-battle', 'Go to', 'Battle map', ''],
  ['go-bestiary', 'Go to', 'Bestiary', ''],
  ['go-builder', 'Go to', 'Character builder', ''],
  ['go-forge', 'Go to', 'Story Forge', ''],
  ['go-art', 'Go to', 'Scene art', ''],
  ['go-assets', 'Go to', 'Asset Forge', ''],
  ['go-dice', 'Go to', 'Dice page', ''],
  ['go-library', 'Go to', 'Library', ''],
  ['go-settings', 'Go to', 'World settings', ''],
  ['go-appearance', 'Go to', 'Appearance', ''],

  ['web-freeze', 'Cosmos Web', 'Freeze or unfreeze', 'F', 'graph'],
  ['web-arrange', 'Cosmos Web', 'Arrange (centre and spread)', 'A', 'graph'],
  ['web-relayout', 'Cosmos Web', 'Re-layout', 'R', 'graph'],
  ['web-fit', 'Cosmos Web', 'Fit everything in view', 'Shift+F', 'graph'],
  ['web-find', 'Cosmos Web', 'Find a node', '/', 'graph'],
  ['web-filters', 'Cosmos Web', 'Show or hide the filters', 'Shift+B', 'graph'],
  ['web-rename', 'Cosmos Web', 'Rename the selected node', 'F2', 'graph'],
  ['web-open', 'Cosmos Web', 'Open the selected node', 'Enter', 'graph'],
  ['web-delete', 'Cosmos Web', 'Delete the selected node', 'Delete', 'graph'],
];
export const GO = { home: '#/', entries: '#/entries', maps: '#/maps', graph: '#/graph', generate: '#/generate', cosmos: '#/cosmos', timeline: '#/timeline', quests: '#/quests', journals: '#/journals', campaign: '#/campaign',
  gm: '#/gm', combat: '#/combat', battle: '#/battle', bestiary: '#/bestiary', builder: '#/builder', forge: '#/forge', art: '#/art', assets: '#/assets', dice: '#/dice', library: '#/library', settings: '#/settings', appearance: '#/appearance' };

export function custom() { try { return JSON.parse(localStorage.getItem(KEY) || '{}'); } catch { return {}; } }
export function setKey(id, combo) { const c = custom(); const d = ACTIONS.find(a => a[0] === id)?.[3]; if (combo === d) delete c[id]; else c[id] = combo; try { localStorage.setItem(KEY, JSON.stringify(c)); } catch { /* storage unavailable */ } }
export function resetAll() { try { localStorage.removeItem(KEY); } catch { /* storage unavailable */ } }
export const keyOf = id => { const c = custom(); return id in c ? c[id] : (ACTIONS.find(a => a[0] === id)?.[3] || ''); };

// the key pressed, written the same way as the list above: Ctrl+Shift+K, Alt+1, F2, ?, ArrowLeft…
export function comboOf(e) {
  if (['Control', 'Shift', 'Alt', 'Meta'].includes(e.key)) return '';
  let k = e.key;
  // letters and digits by their key position, so Alt and Shift combos work on any keyboard layout
  const m = /^(Key([A-Z])|Digit(\d))$/.exec(e.code || '');
  if (m && (e.altKey || e.ctrlKey || e.metaKey || /^[a-z0-9]$/i.test(k))) k = m[2] || m[3];
  else if (k.length === 1) k = k.toUpperCase();
  if (k === ' ') k = 'Space';
  const symbol = k.length === 1 && !/[A-Z0-9]/.test(k); // ?, /, [ … already include Shift
  return [(e.ctrlKey || e.metaKey) && 'Ctrl', e.altKey && 'Alt', e.shiftKey && !symbol && 'Shift', k].filter(Boolean).join('+');
}
export const pretty = c => c ? c.replace(/Arrow(Left|Right|Up|Down)/, (_, d) => ({ Left: '←', Right: '→', Up: '↑', Down: '↓' })[d]).split('+').map(x => `<kbd>${x}</kbd>`).join('+') : '<span class="muted small">—</span>';

// what each action does (set up by app.js); page actions are announced for the page to handle
const handlers = {};
export const on = (id, fn) => { handlers[id] = fn; };
export function initShortcuts({ isTyping, modalOpen, page }) {
  document.addEventListener('keydown', e => {
    if (e.defaultPrevented || e.repeat && !/Arrow|Delete|Backspace/.test(e.key)) return;
    const combo = comboOf(e); if (!combo) return;
    const c = custom(), byKey = ACTIONS.filter(a => (a[0] in c ? c[a[0]] : a[3]) === combo);
    if (!byKey.length) return;
    const typing = isTyping(), plain = !/Ctrl|Alt/.test(combo) || combo === 'Ctrl+Z' || combo === 'Ctrl+Y' || combo === 'Ctrl+Shift+Z';
    // inside a text box, plain keys type (and Ctrl+Z / Ctrl+Y undo the typing, like Word)
    if (typing && (plain || ['Delete', 'Backspace', 'Enter'].includes(combo))) return;
    if (modalOpen() && !['search', 'help', 'back'].includes(byKey[0][0])) return;
    const here = page();
    const a = byKey.find(x => x[4] && x[4] === here) || byKey.find(x => !x[4]);
    if (!a) return;
    e.preventDefault();
    if (a[4]) window.dispatchEvent(new CustomEvent('lf-shortcut', { detail: a[0] }));
    else handlers[a[0]]?.(e);
  });
}
