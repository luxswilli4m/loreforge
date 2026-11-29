// Appearance: theme "vibes", torn-paper panels, and backgrounds (generated world map by default).
import { assetGet, assetPut } from './db.js';
import { rng, makeNoise, randomSeed, ensureFonts } from './gen/core.js';
import { url as assetURL } from './assets.js';

export const THEMES = {
  tavern: { label: 'Tavern', desc: 'Candlelit dark wood & gold', swatch: ['#1d1a24', '#d4a24c', '#ebe5d8'], mapStyle: 'night' },
  parchment: { label: 'Parchment', desc: 'Inked pages on old paper', swatch: ['#efe6d2', '#9a6b12', '#2b2520'], mapStyle: 'parchment' },
  arcane: { label: 'Arcane', desc: 'Starlit blues & glowing runes', swatch: ['#171b33', '#7cc4ff', '#e4e6f5'], mapStyle: 'night' },
  verdant: { label: 'Verdant', desc: 'Mossy forest & druid green', swatch: ['#17221b', '#9ccf6b', '#e6efe3'], mapStyle: 'atlas' },
  ember: { label: 'Ember', desc: 'Forge-fire reds & ash', swatch: ['#261512', '#ff8a4c', '#f3e3d6'], mapStyle: 'night' },
  custom: { label: 'Your own', desc: 'Pick your paper & accent colours',
    get swatch() { const c = getPrefs().custom, v = customVars(c); return [c.paper, c.accent, v['--text']]; },
    get mapStyle() { return lum(getPrefs().custom.paper) > 0.5 ? 'parchment' : 'night'; } },
};

// ---------- a vibe of your own: everything is worked out from a paper colour and an accent colour ----------
const hex2rgb = h => { const m = /^#?([0-9a-f]{6})$/i.exec(h || ''); const n = m ? parseInt(m[1], 16) : 0x1d1a24; return [n >> 16, (n >> 8) & 255, n & 255]; };
const rgb2hex = c => '#' + c.map(v => Math.round(Math.max(0, Math.min(255, v))).toString(16).padStart(2, '0')).join('');
const mixC = (a, b, t) => a.map((v, i) => v + (b[i] - v) * t);
function lum(h) { const [r, g, b] = hex2rgb(h).map(v => { v /= 255; return v <= 0.03928 ? v / 12.92 : ((v + 0.055) / 1.055) ** 2.4; }); return 0.2126 * r + 0.7152 * g + 0.0722 * b; }
export function customVars(c) {
  const P = hex2rgb(c.paper), A = hex2rgb(c.accent), light = lum(c.paper) > 0.4;
  const K = [0, 0, 0], Wh = [255, 255, 255];
  const text = light ? mixC(P, K, 0.85) : mixC(P, Wh, 0.88);
  return {
    '--bg': rgb2hex(mixC(P, K, light ? 0.14 : 0.3)),
    '--bg-2': rgb2hex(P),
    '--bg-3': rgb2hex(light ? mixC(P, K, 0.06) : mixC(P, Wh, 0.07)),
    '--line': rgb2hex(light ? mixC(P, K, 0.18) : mixC(P, Wh, 0.16)),
    '--text': rgb2hex(text),
    '--muted': rgb2hex(mixC(text, P, 0.38)),
    '--accent': rgb2hex(A),
    '--accent-2': rgb2hex(light ? mixC(A, K, 0.22) : mixC(A, Wh, 0.3)),
    '--panel-rgb': P.map(Math.round).join(' '),
    '--on-accent': lum(c.accent) > 0.35 ? rgb2hex(mixC(A, K, 0.85)) : rgb2hex(mixC(A, Wh, 0.92)),
    '--edge': light ? `rgba(${mixC(P, K, 0.6).map(Math.round).join(',')},.42)` : 'rgba(0,0,0,.6)',
  };
}
const CUSTOM_KEYS = Object.keys(customVars({ paper: '#000000', accent: '#ffffff' }));

export const PRESETS = {
  night: { label: 'Night sky', css: 'radial-gradient(ellipse at 20% 10%, #2a2350 0%, transparent 55%), radial-gradient(ellipse at 85% 90%, #3b1d3a 0%, transparent 50%), #0c0b14' },
  ember: { label: 'Ember glow', css: 'radial-gradient(ellipse at 50% 110%, #a1401c 0%, #4a160c 35%, #160807 75%)' },
  forest: { label: 'Forest mist', css: 'radial-gradient(ellipse at 30% 20%, #3c5a3e 0%, transparent 60%), radial-gradient(ellipse at 80% 80%, #22382a 0%, transparent 60%), #0d1510' },
  sea: { label: 'Deep sea', css: 'radial-gradient(ellipse at 50% 0%, #2d6a8a 0%, #12324a 45%, #07131f 85%)' },
  desk: { label: 'Wooden desk', css: 'repeating-linear-gradient(92deg, rgba(0,0,0,.08) 0 3px, transparent 3px 22px), linear-gradient(180deg, #5b3a22, #3b2414)' },
  dusk: { label: 'Dusk', css: 'linear-gradient(160deg, #3d2a52 0%, #8a4b5e 45%, #e09a6b 100%)' },
};

const DEFAULTS = {
  theme: 'tavern', custom: { paper: '#2a1f2e', accent: '#e0a458' }, edge: true, torn: true, tear: 1, panelOpacity: 0.9, fontSize: 15, easyRead: false,
  bg: { kind: 'generated', seed: '', preset: 'night', dim: 0.22, blur: 0, mapId: '' },
};

export function getPrefs() {
  let p = {};
  try { p = JSON.parse(localStorage.getItem('loreforge:prefs') || '{}'); } catch { /* ignore */ }
  if (p.light && !p.theme) p.theme = 'parchment';
  const out = { ...DEFAULTS, ...p, bg: { ...DEFAULTS.bg, ...(p.bg || {}) }, custom: { ...DEFAULTS.custom, ...(p.custom || {}) } };
  if (!out.bg.seed) { out.bg.seed = randomSeed(); localStorage.setItem('loreforge:prefs', JSON.stringify(out)); }
  return out;
}
export function setPrefs(patch) {
  const p = getPrefs();
  const next = { ...p, ...patch, bg: { ...p.bg, ...(patch.bg || {}) }, custom: { ...p.custom, ...(patch.custom || {}) } };
  localStorage.setItem('loreforge:prefs', JSON.stringify(next));
  applyTheme();
  return next;
}

// ---------- grain texture ----------
let grainURL = null;
function grain() {
  if (grainURL) return grainURL;
  const c = document.createElement('canvas'); c.width = c.height = 220;
  const ctx = c.getContext('2d'), img = ctx.createImageData(220, 220);
  const r = rng('grain'), n = makeNoise(r);
  for (let y = 0; y < 220; y++) for (let x = 0; x < 220; x++) {
    const i = (y * 220 + x) * 4;
    const v = (r() - 0.5) * 60 + n.fbm(x / 40, y / 40, 3) * 80;
    img.data[i] = img.data[i + 1] = img.data[i + 2] = v > 0 ? 255 : 0;
    img.data[i + 3] = Math.min(255, Math.abs(v) * 0.16);
  }
  ctx.putImageData(img, 0, 0);
  grainURL = c.toDataURL('image/png');
  return grainURL;
}

// ---------- torn edges ----------
const tornObservers = new Map();
function tornPolygon(w, h, seed, depth) {
  const r = rng(seed), n = makeNoise(r);
  const pts = [];
  const step = 6;
  const off = t => {
    const base = 1.5 + depth * (0.55 + 0.45 * n(t / 55, 0.5));
    const notch = n(t / 18, 7.3) > 0.42 ? depth * 0.9 * (n(t / 18, 7.3) - 0.42) * 4 : 0;
    return Math.min(depth * 2.4, base + notch + r() * depth * 0.35);
  };
  let t = 0;
  const c = depth * 1.6; // corners are nipped off so edges meet cleanly
  for (let x = c; x <= w - c; x += step, t += step) pts.push([x, off(t)]);
  for (let y = c; y <= h - c; y += step, t += step) pts.push([w - off(t), y]);
  for (let x = w - c; x >= c; x -= step, t += step) pts.push([x, h - off(t)]);
  for (let y = h - c; y >= c; y -= step, t += step) pts.push([off(t), y]);
  return `polygon(${pts.map(p => `${p[0].toFixed(1)}px ${p[1].toFixed(1)}px`).join(',')})`;
}
function applyTorn(enabled, depth) {
  document.querySelectorAll('.paper').forEach(el => {
    const old = tornObservers.get(el);
    if (old) { old.disconnect(); tornObservers.delete(el); }
    if (!enabled || innerWidth < 700) { el.style.clipPath = ''; return; }
    const seed = el.id || 'paper';
    const ro = new ResizeObserver(() => {
      const { width, height } = el.getBoundingClientRect();
      if (width && height) el.style.clipPath = tornPolygon(width, height, seed, 7 * depth);
    });
    ro.observe(el);
    tornObservers.set(el, ro);
  });
}

// ---------- cracked & creased edges (edge-to-edge layout) ----------
const creaseObs = new Map();
function drawCrease(w, h, seed, d) {
  const dpr = Math.min(1.5, devicePixelRatio || 1);
  const c = document.createElement('canvas'); c.width = Math.round(w * dpr); c.height = Math.round(h * dpr);
  const g = c.getContext('2d'); g.scale(dpr, dpr);
  const r = rng(seed + ':crease'), n = makeNoise(r);
  const per = 2 * (w + h);
  // a point on the edge and the direction pointing into the paper
  const edgePt = t => { t = ((t % per) + per) % per;
    if (t < w) return [t, 0, Math.PI / 2]; t -= w;
    if (t < h) return [w, t, Math.PI]; t -= h;
    if (t < w) return [w - t, h, -Math.PI / 2]; t -= w;
    return [0, h - t, 0]; };
  // the slider is gentle at the bottom and gets dramatic at the top: D grows faster than d, H only kicks in past 100%
  const D = Math.pow(d, 1.8), H = Math.max(0, Math.min(1, (d - 1) / 1.2));
  const path = pts => { g.beginPath(); g.moveTo(pts[0][0], pts[0][1]); for (const q of pts.slice(1)) g.lineTo(q[0], q[1]); };
  const pair = (pts, dark, lightA, wd) => { // a crack or fold: a shadow line with a thin highlight beside it
    g.lineJoin = 'round'; g.lineCap = 'round';
    g.strokeStyle = `rgba(255,255,255,${lightA})`; g.lineWidth = wd * 0.8; path(pts.map(q => [q[0] + 0.9, q[1] + 0.9])); g.stroke();
    g.strokeStyle = `rgba(0,0,0,${dark})`; g.lineWidth = wd; path(pts); g.stroke();
  };
  // age stains creeping in from the edges and corners (only when the paper is well worn)
  const nStains = Math.round(H * 9 + (H > 0 ? 2 : 0));
  for (let i = 0; i < nStains; i++) {
    const [ex, ey, ea] = i < 4 ? [[0, 0, 0], [w, 0, 0], [w, h, 0], [0, h, 0]][i] : edgePt(r() * per);
    const cx = ex + Math.cos(ea) * r() * 30, cy = ey + Math.sin(ea) * r() * 30, rad = (60 + r() * 160) * (0.6 + H);
    const gr = g.createRadialGradient(cx, cy, 0, cx, cy, rad);
    gr.addColorStop(0, `rgba(70,40,15,${0.22 * H})`); gr.addColorStop(0.55, `rgba(60,35,12,${0.1 * H})`); gr.addColorStop(1, 'rgba(60,35,12,0)');
    g.fillStyle = gr; g.fillRect(cx - rad, cy - rad, rad * 2, rad * 2);
  }
  // worn, darkened rim: many short strokes of uneven depth, deeper and darker as wear goes up
  for (let t = 0; t < per; t += 2) {
    const [x, y, a] = edgePt(t), k = 0.5 + 0.5 * n(t / 70, 1.7), len = (1 + k * 4 + r() * 1.5) * D;
    g.strokeStyle = `rgba(0,0,0,${Math.min(0.2, (0.03 + 0.05 * k) * D)})`; g.lineWidth = 2.2;
    g.beginPath(); g.moveTo(x, y); g.lineTo(x + Math.cos(a) * len, y + Math.sin(a) * len); g.stroke();
  }
  // chipped edge: little bites knocked out of the rim
  const nChips = Math.round(per / 160 * H * 1.6);
  for (let i = 0; i < nChips; i++) {
    const [x, y, a] = edgePt(r() * per), cw = 4 + r() * 14, cd = 2 + r() * 7;
    const bx = -Math.sin(a), by = Math.cos(a);
    const pts = [[x - bx * cw, y - by * cw]];
    for (let j = 1; j < 6; j++) { const f = j / 6 - 0.5, dep = cd * (1 - Math.abs(f) * 1.6) * (0.6 + r() * 0.6); pts.push([x + bx * cw * 2 * f + Math.cos(a) * dep, y + by * cw * 2 * f + Math.sin(a) * dep]); }
    pts.push([x + bx * cw, y + by * cw]);
    g.fillStyle = 'rgba(0,0,0,.42)'; path(pts); g.closePath(); g.fill();
    pair(pts.slice(1, -1), 0.5, 0.18, 1);
  }
  // little cracks, branching in from the edge
  const crack = (x, y, a, len, wd, depth2) => {
    const pts = [[x, y]]; let L = 0;
    while (L < len) { const st = 2.5 + r() * 4; a += (r() - 0.5) * 0.9; x += Math.cos(a) * st; y += Math.sin(a) * st; L += st; pts.push([x, y]);
      if (depth2 < 2 && r() < 0.06 + 0.06 * H) crack(x, y, a + (r() < 0.5 ? -1 : 1) * (0.5 + r() * 0.6), (len - L) * 0.6, wd * 0.7, depth2 + 1); }
    pair(pts, Math.min(0.6, (0.34 - depth2 * 0.08) * (1 + H * 0.8)), 0.13 + 0.08 * H, wd);
  };
  const nCracks = Math.round(per / 120 * D);
  for (let i = 0; i < nCracks; i++) { const [x, y, a] = edgePt(r() * per); crack(x, y, a + (r() - 0.5) * 0.8, (3 + r() ** 3 * 24) * D, (0.8 + r() * 0.4) * (1 + H * 0.6), 0); }
  // long soft creases, fading as they run into the page
  const nCreases = Math.round(per / 700 * D);
  for (let i = 0; i < nCreases; i++) {
    let [x, y, a] = edgePt(r() * per); a += (r() < 0.5 ? -1 : 1) * (0.35 + r() * 0.7);
    const len = (20 + r() * 60) * D, segs = 14;
    for (let s2 = 0; s2 < segs; s2++) {
      const nx = x + Math.cos(a) * len / segs, ny = y + Math.sin(a) * len / segs, f = 1 - s2 / segs;
      pair([[x, y], [nx, ny]], (0.14 + 0.12 * H) * f, (0.08 + 0.06 * H) * f, 1.2 + H); x = nx; y = ny; a += (r() - 0.5) * 0.08;
    }
  }
  // fold lines right across the sheet, like a map that's been folded in a pocket — with cracking along the fold
  const nFolds = Math.round(H * 3);
  for (let i = 0; i < nFolds; i++) {
    const vert = (i % 2 === 0) === (w > h), pos = (vert ? w : h) * (0.25 + r() * 0.5), tilt = (r() - 0.5) * 0.04 * (vert ? h : w);
    const A0 = vert ? [pos - tilt, 0] : [0, pos - tilt], A1 = vert ? [pos + tilt, h] : [w, pos + tilt];
    const nx = vert ? 1 : 0, ny = vert ? 0 : 1, bw = 10 + 8 * H;
    const gr = g.createLinearGradient(A0[0] - nx * bw, A0[1] - ny * bw, A0[0] + nx * bw, A0[1] + ny * bw);
    gr.addColorStop(0, 'rgba(0,0,0,0)'); gr.addColorStop(0.45, `rgba(0,0,0,${0.16 * H + 0.04})`); gr.addColorStop(0.5, `rgba(0,0,0,${0.3 * H + 0.05})`);
    gr.addColorStop(0.56, `rgba(255,255,255,${0.12 * H})`); gr.addColorStop(1, 'rgba(255,255,255,0)');
    g.fillStyle = gr; g.beginPath(); g.moveTo(A0[0] - nx * bw, A0[1] - ny * bw); g.lineTo(A1[0] - nx * bw, A1[1] - ny * bw); g.lineTo(A1[0] + nx * bw, A1[1] + ny * bw); g.lineTo(A0[0] + nx * bw, A0[1] + ny * bw); g.closePath(); g.fill();
    const L = Math.hypot(A1[0] - A0[0], A1[1] - A0[1]), nBits = Math.round(L / 40 * H);
    for (let j = 0; j < nBits; j++) { const t = r(), x = A0[0] + (A1[0] - A0[0]) * t, y = A0[1] + (A1[1] - A0[1]) * t, side = r() < 0.5 ? -1 : 1; crack(x, y, Math.atan2(ny * side, nx * side) + (r() - 0.5) * 1.2, 4 + r() * 18 * H, 0.8, 1); }
  }
  // dog-eared corners
  for (const [cx, cy, sx, sy] of [[0, 0, 1, 1], [w, 0, -1, 1], [w, h, -1, -1], [0, h, 1, -1]]) {
    if (r() > Math.min(0.95, 0.35 * D)) continue;
    const s3 = (8 + r() * 12) * D, a1 = [cx + sx * s3 * (0.7 + r() * 0.6), cy], a2 = [cx, cy + sy * s3 * (0.7 + r() * 0.6)];
    const gr = g.createLinearGradient(cx, cy, (a1[0] + a2[0]) / 2, (a1[1] + a2[1]) / 2);
    gr.addColorStop(0, `rgba(0,0,0,${0.28 + 0.2 * H})`); gr.addColorStop(1, 'rgba(255,255,255,.08)');
    g.fillStyle = gr; g.beginPath(); g.moveTo(cx, cy); g.lineTo(...a1); g.lineTo(...a2); g.closePath(); g.fill();
    pair([a1, a2], 0.45 + 0.2 * H, 0.22, 1.1 + H);
  }
  return c;
}
function applyCrease(enabled, depth) {
  for (const [el, o] of creaseObs) { o.ro.disconnect(); clearTimeout(o.t); if (o.url) URL.revokeObjectURL(o.url); el.style.removeProperty('--crease'); }
  creaseObs.clear();
  if (!enabled || innerWidth < 900) return;
  document.querySelectorAll('.paper-wrap').forEach(el => {
    const o = { url: '', t: 0 };
    const redraw = () => {
      const { width, height } = el.getBoundingClientRect(); if (!width || !height) return;
      drawCrease(width, height, el.id || 'paper', depth).toBlob(b => {
        if (!b || creaseObs.get(el) !== o) return;
        if (o.url) URL.revokeObjectURL(o.url);
        o.url = URL.createObjectURL(b); el.style.setProperty('--crease', `url(${o.url})`);
      });
    };
    o.ro = new ResizeObserver(() => { clearTimeout(o.t); o.t = setTimeout(redraw, 120); });
    o.ro.observe(el); creaseObs.set(el, o);
  });
}

// ---------- background ----------
let bgToken = 0;
async function generatedBackground(seed, style, force = false) {
  const key = `bg:gen:${seed}:${style}`;
  if (!force) { const cached = await assetGet('bg:generated'); if (cached && cached.key === key) return cached.url; }
  const { generateWorld, renderWorld } = await import('./gen/world.js');
  await ensureFonts();
  const r = rng(seed + ':bg');
  const data = generateWorld({ seed, shape: r.pick(['continent', 'large', 'twin', 'archipelago']), land: r.range(0.38, 0.5), realms: r.int(3, 6), towns: r.int(12, 20), name: '' });
  const c = document.createElement('canvas');
  renderWorld(data, c, style, { furniture: false });
  const url = c.toDataURL('image/jpeg', 0.8);
  await assetPut('bg:generated', { key, url });
  return url;
}

export async function resolveBackground(p, world) {
  const bg = p.bg;
  if (bg.kind === 'none') return { css: 'none' };
  if (bg.kind === 'preset') return { css: PRESETS[bg.preset]?.css || PRESETS.night.css };
  if (bg.kind === 'upload') { const a = await assetGet('bg:upload'); return a ? { url: a } : { css: PRESETS.night.css }; }
  if (bg.kind === 'map') { const m = world?.maps.find(x => x.id === bg.mapId); const u = m && await assetURL(m.image); return u ? { url: u } : { css: PRESETS.night.css }; }
  return { url: await generatedBackground(bg.seed, THEMES[p.theme]?.mapStyle || 'night') };
}

function setBackdrop(res, p) {
  const el = document.getElementById('backdrop');
  if (!el) return;
  const img = el.querySelector('.bd-img');
  if (res.url) { img.style.background = `center / cover no-repeat url("${res.url}")`; }
  else img.style.background = res.css === 'none' ? 'var(--bg)' : res.css;
  img.style.filter = p.bg.blur ? `blur(${p.bg.blur}px)` : '';
  img.style.inset = p.bg.blur ? `-${p.bg.blur * 2}px` : '0';
  el.querySelector('.bd-dim').style.background = `rgba(0,0,0,${p.bg.dim})`;
}

export async function applyBackground(world, force = false) {
  const p = getPrefs();
  const token = ++bgToken;
  const el = document.getElementById('backdrop');
  if (p.bg.kind === 'generated') {
    el?.classList.add('loading');
    if (force) await assetPut('bg:generated', null);
  }
  try {
    const res = await resolveBackground(p, world);
    if (token === bgToken) setBackdrop(res, p);
  } catch (e) { console.error(e); setBackdrop({ css: PRESETS.night.css }, p); }
  el?.classList.remove('loading');
}

export function applyTheme() {
  const p = getPrefs();
  const b = document.body;
  b.dataset.theme = THEMES[p.theme] ? p.theme : 'tavern';
  if (p.theme === 'custom') { const v = customVars(p.custom); for (const k of CUSTOM_KEYS) b.style.setProperty(k, v[k]); }
  else for (const k of CUSTOM_KEYS) b.style.removeProperty(k);
  b.classList.toggle('easy-read', !!p.easyRead);
  b.classList.remove('light');
  document.documentElement.style.setProperty('--fs', (p.fontSize || 15) + 'px');
  document.documentElement.style.setProperty('--panel-a', p.panelOpacity);
  document.documentElement.style.setProperty('--grain', `url(${grain()})`);
  // edge to edge: panels fill the window with no margin around them; the background still shows through them
  b.classList.toggle('edge', !!p.edge);
  b.classList.toggle('torn', !!p.torn && !p.edge);
  applyTorn(p.torn && !p.edge, p.tear || 1);
  // edge to edge has nothing to tear, so the same setting cracks and creases the paper's edges instead
  b.classList.toggle('creased', !!p.torn && !!p.edge);
  applyCrease(p.torn && p.edge, p.tear || 1);
  const dim = document.querySelector('#backdrop .bd-dim');
  if (dim) dim.style.background = `rgba(0,0,0,${p.bg.dim})`;
}
