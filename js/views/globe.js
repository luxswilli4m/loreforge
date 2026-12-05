// Spinning globe for whole-world maps: an orthographic projection of the flat (equirectangular) map.
// createGlobe() is the reusable view (used in a pop-up window, the Climate page…); openGlobe() shows it in a window;
// openMapGlobe() loads a saved map and shows it.
import { openModal, closeModal, esc, toast } from '../util.js';
import * as A from '../assets.js';
import { generateWorld, renderWorld, editFromBlob, WORLD_DEFAULTS } from '../gen/world.js';

const TW = 2048, TH = 1024;
const DEG = Math.PI / 180;

// a whole-world map drawn flat, with no frame, title or compass, ready to wrap round a globe
export function worldTexture(data, style, layers) {
  const c = document.createElement('canvas');
  renderWorld(data, c, style || data.o?.style || 'parchment', { furniture: false, layers });
  return c;
}
export function textureFromCanvas(src) {
  const tc = document.createElement('canvas'); tc.width = TW; tc.height = TH;
  const tctx = tc.getContext('2d'); tctx.imageSmoothingQuality = 'high';
  if (src) tctx.drawImage(src, 0, 0, TW, TH); else { tctx.fillStyle = '#2b4f74'; tctx.fillRect(0, 0, TW, TH); }
  return { canvas: tc, px: new Uint32Array(tctx.getImageData(0, 0, TW, TH).data.buffer) };
}

// saved maps: the terrain is rebuilt from the map's edit file (cached), so the globe gets the whole world, unframed
const worldCache = new Map();
export async function loadWorldMap(m) {
  if (!m?.gen?.edit || m.gen.kind === 'city') return null;
  const key = m.id + ':' + m.gen.edit;
  if (worldCache.has(key)) return worldCache.get(key);
  const blob = await A.getBlob(m.gen.edit); if (!blob) return null;
  const st = await editFromBlob(blob), o = { ...WORLD_DEFAULTS, ...st.o };
  const data = generateWorld(o, st.edit);
  const out = { data, o, edit: st.edit, whole: o.size === 'world' || (o.mapW && o.mapW / Math.max(1, o.mapH) > 1.8) };
  if (worldCache.size > 4) worldCache.clear();
  worldCache.set(key, out);
  return out;
}
export async function mapTexture(m) {
  const wm = await loadWorldMap(m);
  if (wm) return { tex: textureFromCanvas(worldTexture(wm.data, wm.o.style, wm.o.layers)), world: wm };
  // an uploaded picture: wrap it as it is
  const url = await A.url(m.image).catch(() => null);
  if (!url) return null;
  const img = new Image(); img.src = url;
  await img.decode().catch(() => {});
  return img.naturalWidth ? { tex: textureFromCanvas(img), world: null } : null;
}
// is this map one that can wrap round a globe? (a generated whole world, or a 2:1 picture)
export const globeable = m => !!m && !m.layerOf && (m.gen?.whole === true || (m.gen?.whole !== false && m.w && m.h && m.w / m.h > 1.85 && m.w / m.h < 2.15) || (!m.gen && m.w && m.h && m.w / m.h > 1.7 && m.w / m.h < 2.3));

// ---------- the view ----------
// opts: { tex: {px}, shade(lat, lon, rgbInt) → rgbInt (recolour), lines: () => [lat…] dotted latitudes,
//         marker: () => {lat, lon} | null, onPick(lat, lon), size: px or null (fills wrap), spin }
export function createGlobe(cv, wrap, opts = {}) {
  // opts.state: keep the view (turn, tilt, zoom) between redraws of the page
  const st = Object.assign(opts.state || {}, { drag: null, dirty: true, moved: false });
  let raf = 0; // this view's own animation (a shared state must not let an old view stop a new one)
  if (st.lon == null) st.lon = opts.lon || 0; if (st.lat == null) st.lat = 0.35; if (st.zoom == null) st.zoom = 1; if (st.spin == null) st.spin = opts.spin !== false;
  let ctx, img, buf, S;
  let tex = opts.tex?.px || textureFromCanvas(null).px;
  function size() {
    const w = opts.size || Math.min(wrap.clientWidth - 28, 720, innerHeight * 0.68), dpr = Math.min(1.25, devicePixelRatio || 1);
    S = Math.max(80, Math.round(w * dpr));
    cv.width = cv.height = S; cv.style.width = cv.style.height = w + 'px';
    ctx = cv.getContext('2d'); img = ctx.createImageData(S, S); buf = new Uint32Array(img.data.buffer);
    st.dirty = true;
  }
  // world → screen (for lines and markers); null when on the far side
  const project = (lat, lon) => {
    const R = S * 0.44 * st.zoom, cl = Math.cos(st.lat), sl = Math.sin(st.lat);
    const lo = (lon * DEG) - st.lon, x = Math.cos(lat * DEG) * Math.sin(lo), y2 = Math.sin(lat * DEG), z2 = Math.cos(lat * DEG) * Math.cos(lo);
    const ny = y2 * cl - z2 * sl, nz = y2 * sl + z2 * cl;
    return nz < 0 ? null : { x: S / 2 + x * R, y: S / 2 - ny * R };
  };
  // screen → world
  const unproject = (px, py) => {
    const R = S * 0.44 * st.zoom, nx = (px - S / 2) / R, ny = (S / 2 - py) / R, rr = nx * nx + ny * ny; if (rr > 1) return null;
    const nz = Math.sqrt(1 - rr), cl = Math.cos(st.lat), sl = Math.sin(st.lat);
    const y2 = ny * cl + nz * sl, z2 = -ny * sl + nz * cl;
    const lat = Math.asin(Math.max(-1, Math.min(1, y2))) / DEG;
    let lon = (Math.atan2(nx, z2) + st.lon) / DEG; lon = (((lon + 180) % 360) + 360) % 360 - 180; // the same longitude the texture is drawn with
    return { lat, lon };
  };
  function draw(fast) {
    const step = fast ? 2 : 1, R = S * 0.44 * st.zoom, cx = S / 2, cy = S / 2;
    const cl = Math.cos(st.lat), sl = Math.sin(st.lat);
    buf.fill(0);
    const lx = -0.45, ly = -0.5, lz = 0.74; // light from the upper left
    const shade = opts.shade;
    for (let y = 0; y < S; y += step) {
      const ny = (cy - y) / R;
      if (ny < -1 || ny > 1) continue;
      for (let x = 0; x < S; x += step) {
        const nx = (x - cx) / R, rr = nx * nx + ny * ny;
        if (rr > 1) continue;
        const nz = Math.sqrt(1 - rr);
        const y2 = ny * cl + nz * sl, z2 = -ny * sl + nz * cl;
        const lat = Math.asin(Math.max(-1, Math.min(1, y2)));
        let lon = Math.atan2(nx, z2) + st.lon;
        lon = ((lon / (2 * Math.PI) + 0.5) % 1 + 1) % 1;
        const u = (lon * TW) | 0, v = Math.min(TH - 1, ((0.5 - lat / Math.PI) * TH) | 0);
        let c = tex[v * TW + u];
        if (shade) c = shade(v, u, c);
        const light = 0.38 + 0.62 * Math.max(0, nx * lx + ny * -ly + nz * lz) + 0.1 * nz;
        const r = Math.min(255, (c & 255) * light), g = Math.min(255, ((c >> 8) & 255) * light), b = Math.min(255, ((c >> 16) & 255) * light);
        const px = (255 << 24) | (b << 16) | (g << 8) | r;
        buf[y * S + x] = px;
        if (step === 2) { buf[y * S + x + 1] = px; if (y + 1 < S) { buf[(y + 1) * S + x] = px; buf[(y + 1) * S + x + 1] = px; } }
      }
    }
    ctx.putImageData(img, 0, 0);
    const g = ctx.createRadialGradient(cx, cy, R * 0.96, cx, cy, R * 1.12);
    g.addColorStop(0, 'rgba(140,190,255,.35)'); g.addColorStop(1, 'rgba(140,190,255,0)');
    ctx.fillStyle = g; ctx.beginPath(); ctx.arc(cx, cy, R * 1.12, 0, Math.PI * 2); ctx.fill();
    // dotted latitude lines
    for (const L of opts.lines?.() || []) {
      ctx.save(); ctx.setLineDash([4 * (S / 400), 4 * (S / 400)]); ctx.lineWidth = Math.max(1.5, S / 260); ctx.strokeStyle = '#ffd27a';
      ctx.beginPath(); let on = false;
      for (let k = 0; k <= 180; k++) { const p = project(L, -180 + k * 2); if (p) { on ? ctx.lineTo(p.x, p.y) : ctx.moveTo(p.x, p.y); on = true; } else on = false; }
      ctx.stroke(); ctx.restore();
    }
    opts.overlay?.(ctx, project, { S, R, cx, cy });
    const mk = opts.marker?.();
    if (mk) { const p = project(mk.lat, mk.lon); if (p) { ctx.beginPath(); ctx.arc(p.x, p.y, Math.max(5, S / 70), 0, Math.PI * 2); ctx.fillStyle = '#e05a3a'; ctx.fill(); ctx.lineWidth = 2; ctx.strokeStyle = '#fff'; ctx.stroke(); } }
  }
  let last = performance.now();
  function loop(now) {
    if (!document.body.contains(cv)) { cancelAnimationFrame(raf); return; }
    const dt = Math.min(0.05, (now - last) / 1000); last = now;
    if (st.spin && !st.drag) { st.lon += dt * 0.25; st.dirty = true; }
    if (st.dirty) { draw(!!st.drag); st.dirty = false; st.idle = 0; }
    else if (++st.idle === 8) draw(false); // sharpen once things settle
    raf = requestAnimationFrame(loop);
  }
  const ptr = e => { const r = cv.getBoundingClientRect(); return { x: (e.clientX - r.left) * S / r.width, y: (e.clientY - r.top) * S / r.height }; };
  cv.addEventListener('pointerdown', e => { cv.setPointerCapture(e.pointerId); st.drag = { x: e.clientX, y: e.clientY, lon: st.lon, lat: st.lat }; st.moved = false; });
  cv.addEventListener('pointermove', e => {
    if (!st.drag) return;
    if (Math.hypot(e.clientX - st.drag.x, e.clientY - st.drag.y) > 4) st.moved = true;
    const k = 2.6 / (cv.clientWidth * st.zoom);
    st.lon = st.drag.lon - (e.clientX - st.drag.x) * k;
    st.lat = Math.max(-1.4, Math.min(1.4, st.drag.lat + (e.clientY - st.drag.y) * k));
    st.dirty = true;
  });
  const up = e => {
    if (st.drag && !st.moved && opts.onPick && e?.type === 'pointerup') { const p = unproject(...Object.values(ptr(e))); if (p) { st.spin = false; opts.onPick(p.lat, p.lon); } }
    st.drag = null; st.dirty = true;
  };
  cv.addEventListener('pointerup', up); cv.addEventListener('pointercancel', up);
  cv.addEventListener('wheel', e => { e.preventDefault(); st.zoom = Math.max(0.5, Math.min(4, st.zoom * Math.exp(-e.deltaY * 0.0015))); st.dirty = true; }, { passive: false });
  size();
  raf = requestAnimationFrame(loop);
  return {
    st, redraw: () => { st.dirty = true; }, resize: size,
    setTexture: t => { tex = t?.px || tex; st.dirty = true; },
    setSpin: on => { st.spin = on; },
    reset: () => { st.lon = 0; st.lat = 0.35; st.zoom = 1; st.dirty = true; },
    stop: () => cancelAnimationFrame(raf),
  };
}

// the globe in its own window
export function openGlobe(mapCanvas, title, opts = {}) {
  const tex = textureFromCanvas(mapCanvas);
  openModal(`<div class="globe-head"><h2>🌐 ${esc(title)}</h2><div class="row" style="gap:6px">
      <button class="small" id="g-spin">⏸ Pause</button><button class="small" id="g-reset">⟲ Reset</button><button class="small" data-a="close">Close</button></div></div>
    <div class="globe-wrap"><canvas id="globe"></canvas></div>
    <p class="small muted" style="margin:8px 0 0;text-align:center">Drag to turn the world · scroll to zoom</p>`, m => {
    m.classList.add('modal-wide');
    const g = createGlobe(m.querySelector('#globe'), m.querySelector('.globe-wrap'), { tex });
    m.querySelector('#g-spin').onclick = e => { g.st.spin = !g.st.spin; e.target.textContent = g.st.spin ? '⏸ Pause' : '▶ Spin'; };
    m.querySelector('#g-reset').onclick = () => g.reset();
    m.querySelector('[data-a="close"]').onclick = () => closeModal();
  }, opts.back ? { back: opts.back } : {});
}
// a saved map on a globe
export async function openMapGlobe(m, opts = {}) {
  toast('🌐 Wrapping the map round its globe…');
  const t = await mapTexture(m).catch(e => { console.warn(e); return null; });
  if (!t) { toast('This map can’t be shown as a globe'); return; }
  openGlobe(t.tex.canvas, m.name, opts);
}
