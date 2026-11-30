// Trace: turn an uploaded map picture into editable layers, entirely in the browser (no AI, no server).
// A trace is two same-sized grids: `fill` (which kind of area each pixel is: sea, land, forest…)
// and `ink` (the dark lines: coasts, borders, rivers). Both can be tidied by hand, then filled in
// as a real Loreforge map (heights + biomes) in the map generator.

export const AREA_KINDS = [
  ['sea', 'Sea', '#5b8fb0'], ['lake', 'Lake', '#7aaccb'], ['land', 'Land', '#d8c79b'], ['forest', 'Forest', '#6f9a5a'],
  ['mountains', 'Mountains', '#9c8b77'], ['hills', 'Hills', '#b9a57c'], ['desert', 'Desert', '#e6d08e'], ['snow', 'Snow & ice', '#f1f1ee'],
  ['swamp', 'Swamp', '#72805a'], ['ignore', 'Ignore (text, icons)', null],
];
export const kindColor = k => (AREA_KINDS.find(a => a[0] === k) || AREA_KINDS[2])[2];
export const isWater = k => k === 'sea' || k === 'lake';
const INK = [40, 32, 26];

const hex = h => [parseInt(h.slice(1, 3), 16), parseInt(h.slice(3, 5), 16), parseInt(h.slice(5, 7), 16)];

// guess what a colour is on a fantasy map
function guessKind([r, g, b], share, darkest) {
  const mx = Math.max(r, g, b), mn = Math.min(r, g, b), l = (mx + mn) / 510, s = mx === mn ? 0 : (mx - mn) / (255 - Math.abs(mx + mn - 255));
  if (darkest && l < 0.3) return 'ignore';
  if (b > r + 12 && b >= g - 18) return 'sea';
  if (l > 0.88 && s < 0.18) return 'snow';
  if (g > r + 6 && g > b + 6) return l < 0.32 ? 'forest' : r > g - 18 ? 'land' : 'forest';
  if (l < 0.34) return share < 0.06 ? 'ignore' : 'mountains';
  if (r > 190 && g > 165 && b < 140 && s > 0.35) return 'desert';
  if (s < 0.12 && l < 0.6) return 'mountains';
  return 'land';
}

// the picture, shrunk so the long side is at most `max` pixels
export function sampleImage(img, max = 1600) {
  const k = Math.min(1, max / Math.max(img.naturalWidth || img.width, img.naturalHeight || img.height));
  const W = Math.max(8, Math.round((img.naturalWidth || img.width) * k)), H = Math.max(8, Math.round((img.naturalHeight || img.height) * k));
  const c = document.createElement('canvas'); c.width = W; c.height = H;
  const g = c.getContext('2d', { willReadFrequently: true }); g.drawImage(img, 0, 0, W, H);
  return { W, H, px: g.getImageData(0, 0, W, H).data };
}

// the main colours, by k-means on a sample of pixels
function clusterColours(px, N, k, seed = 7) {
  let s = seed; const rnd = () => (s = (s * 16807) % 2147483647) / 2147483647;
  const S = Math.min(N, 40000), samp = new Float32Array(S * 3);
  for (let i = 0; i < S; i++) { const p = ((rnd() * N) | 0) * 4; samp[i * 3] = px[p]; samp[i * 3 + 1] = px[p + 1]; samp[i * 3 + 2] = px[p + 2]; }
  const cen = [];
  // k-means++ start: spread the first guesses out
  cen.push([samp[0], samp[1], samp[2]]);
  while (cen.length < k) {
    let best = 0, bd = -1;
    for (let t = 0; t < 400; t++) { const i = (rnd() * S) | 0; const d = Math.min(...cen.map(c => (c[0] - samp[i * 3]) ** 2 + (c[1] - samp[i * 3 + 1]) ** 2 + (c[2] - samp[i * 3 + 2]) ** 2)); if (d > bd) { bd = d; best = i; } }
    cen.push([samp[best * 3], samp[best * 3 + 1], samp[best * 3 + 2]]);
  }
  const lab = new Uint8Array(S);
  for (let it = 0; it < 12; it++) {
    const sum = cen.map(() => [0, 0, 0, 0]);
    for (let i = 0; i < S; i++) {
      let bi = 0, bd = Infinity;
      for (let j = 0; j < k; j++) { const c = cen[j], d = (c[0] - samp[i * 3]) ** 2 + (c[1] - samp[i * 3 + 1]) ** 2 + (c[2] - samp[i * 3 + 2]) ** 2; if (d < bd) { bd = d; bi = j; } }
      lab[i] = bi; const sm = sum[bi]; sm[0] += samp[i * 3]; sm[1] += samp[i * 3 + 1]; sm[2] += samp[i * 3 + 2]; sm[3]++;
    }
    sum.forEach((sm, j) => { if (sm[3]) cen[j] = [sm[0] / sm[3], sm[1] / sm[3], sm[2] / sm[3]]; });
  }
  const counts = new Array(k).fill(0); for (let i = 0; i < S; i++) counts[lab[i]]++;
  return cen.map((c, j) => ({ rgb: c.map(Math.round), share: counts[j] / S }));
}

// connected pieces of a mask; calls fn(cells) for each piece
function pieces(W, H, inMask, fn) {
  const seen = new Uint8Array(W * H), stack = new Int32Array(W * H);
  for (let i = 0; i < W * H; i++) {
    if (seen[i] || !inMask(i)) continue;
    let sp = 0, n = 0; stack[sp++] = i; seen[i] = 1; const cells = [];
    while (sp) {
      const c = stack[--sp]; cells.push(c); n++;
      const x = c % W, y = (c / W) | 0;
      for (let dy = -1; dy <= 1; dy++) for (let dx = -1; dx <= 1; dx++) {
        if (!dx && !dy) continue; const nx = x + dx, ny = y + dy; if (nx < 0 || ny < 0 || nx >= W || ny >= H) continue;
        const nn = ny * W + nx; if (!seen[nn] && inMask(nn)) { seen[nn] = 1; stack[sp++] = nn; }
      }
    }
    fn(cells);
  }
}

// cells marked 255 take the most common kind among their neighbours, growing in from the edges
function fillHoles(W, H, fill) {
  for (let pass = 0; pass < 400; pass++) {
    const todo = []; let left = 0;
    for (let i = 0; i < W * H; i++) {
      if (fill[i] !== 255) continue; left++;
      const x = i % W, y = (i / W) | 0, cnt = {};
      let best = 255, bc = 0;
      for (let dy = -1; dy <= 1; dy++) for (let dx = -1; dx <= 1; dx++) {
        const nx = x + dx, ny = y + dy; if (nx < 0 || ny < 0 || nx >= W || ny >= H) continue;
        const v = fill[ny * W + nx]; if (v === 255) continue; cnt[v] = (cnt[v] || 0) + 1; if (cnt[v] > bc) { bc = cnt[v]; best = v; }
      }
      if (best !== 255) todo.push(i, best);
    }
    if (!left) return;
    if (!todo.length) { for (let i = 0; i < W * H; i++) if (fill[i] === 255) fill[i] = 0; return; }
    for (let t = 0; t < todo.length; t += 2) fill[todo[t]] = todo[t + 1];
  }
}

// Trace a picture. opts: colours (3–12), lines (0–1 sensitivity), cleanup (0–1), classes (to keep labels on a re-run)
export function traceImage(sample, opts = {}) {
  const { W, H, px } = sample, N = W * H;
  const k = Math.max(3, Math.min(12, opts.colours || 7));
  const cl = clusterColours(px, N, k);
  const darkest = cl.reduce((a, c) => (c.rgb[0] + c.rgb[1] + c.rgb[2] < a.rgb[0] + a.rgb[1] + a.rgb[2] ? c : a), cl[0]);
  // keep the labels from last time where a colour is close to an old one
  const classes = cl.map(c => {
    const old = (opts.classes || []).find(o => Math.hypot(o.rgb[0] - c.rgb[0], o.rgb[1] - c.rgb[1], o.rgb[2] - c.rgb[2]) < 28);
    return { rgb: c.rgb, share: c.share, kind: old?.kind || guessKind(c.rgb, c.share, c === darkest) };
  });
  // the biggest blue is the sea; other blues are lakes
  const blues = classes.filter(c => c.kind === 'sea').sort((a, b) => b.share - a.share);
  blues.slice(1).forEach(c => { if (!(opts.classes || []).some(o => o.kind === 'sea' && Math.hypot(o.rgb[0] - c.rgb[0], o.rgb[1] - c.rgb[1], o.rgb[2] - c.rgb[2]) < 28)) c.kind = c.share > 0.08 ? 'sea' : 'lake'; });

  // every pixel to its nearest main colour
  const fill = new Uint8Array(N);
  for (let i = 0; i < N; i++) {
    const r = px[i * 4], g = px[i * 4 + 1], b = px[i * 4 + 2];
    let bi = 0, bd = Infinity;
    for (let j = 0; j < k; j++) { const c = classes[j].rgb, d = (c[0] - r) ** 2 + (c[1] - g) ** 2 + (c[2] - b) ** 2; if (d < bd) { bd = d; bi = j; } }
    fill[i] = bi;
  }

  // ink: pixels clearly darker than their surroundings (summed-area table for the local average)
  const lum = new Float32Array(N); for (let i = 0; i < N; i++) lum[i] = (px[i * 4] * 0.3 + px[i * 4 + 1] * 0.59 + px[i * 4 + 2] * 0.11) / 255;
  const sat = new Float64Array((W + 1) * (H + 1));
  for (let y = 0; y < H; y++) { let row = 0; for (let x = 0; x < W; x++) { row += lum[y * W + x]; sat[(y + 1) * (W + 1) + x + 1] = sat[y * (W + 1) + x + 1] + row; } }
  const R = Math.max(2, Math.round(Math.max(W, H) / 400));
  const sens = opts.lines ?? 0.5, drop = 0.22 - sens * 0.16, ceil = 0.3 + sens * 0.25;
  const ink = new Uint8Array(N);
  for (let y = 0; y < H; y++) for (let x = 0; x < W; x++) {
    const x0 = Math.max(0, x - R), y0 = Math.max(0, y - R), x1 = Math.min(W, x + R + 1), y1 = Math.min(H, y + R + 1);
    const mean = (sat[y1 * (W + 1) + x1] - sat[y0 * (W + 1) + x1] - sat[y1 * (W + 1) + x0] + sat[y0 * (W + 1) + x0]) / ((x1 - x0) * (y1 - y0));
    const v = lum[y * W + x]; if (v < mean - drop && v < ceil) ink[y * W + x] = 1;
  }
  // clean-up: drop specks of ink (bits of lettering, texture) and tiny islands of colour
  const cu = opts.cleanup ?? 0.5, speck = Math.round(4 + cu * cu * N / 6000), blob = Math.round(10 + cu * cu * N / 1500);
  pieces(W, H, i => ink[i] === 1, cells => { if (cells.length < speck) for (const c of cells) ink[c] = 0; });
  // ignored colours and the ink itself are filled in from their neighbours, so areas run unbroken under the lines
  for (let i = 0; i < N; i++) if (classes[fill[i]].kind === 'ignore' || ink[i]) fill[i] = 255;
  fillHoles(W, H, fill);
  for (let pass = 0; pass < 2; pass++) { // smooth ragged edges with a majority vote
    const next = fill.slice();
    for (let y = 1; y < H - 1; y++) for (let x = 1; x < W - 1; x++) {
      const cnt = {}; let best = fill[y * W + x], bc = 0;
      for (let dy = -1; dy <= 1; dy++) for (let dx = -1; dx <= 1; dx++) { const v = fill[(y + dy) * W + x + dx]; cnt[v] = (cnt[v] || 0) + 1; if (cnt[v] > bc) { bc = cnt[v]; best = v; } }
      if (bc >= 5) next[y * W + x] = best;
    }
    fill.set(next);
  }
  for (let j = 0; j < k; j++) pieces(W, H, i => fill[i] === j, cells => { if (cells.length < blob) for (const c of cells) fill[c] = 255; });
  fillHoles(W, H, fill);
  return { W, H, classes: classes.map(({ rgb, kind }) => ({ rgb, kind })), fill, ink, opts: { colours: k, lines: sens, cleanup: cu } };
}

// draw a trace: flat area colours (by kind), the ink, and an outline wherever water meets land
export function drawTrace(tr, canvas, { fills = true, lines = true, coast = true } = {}) {
  const { W, H, fill, ink, classes } = tr;
  if (canvas.width !== W || canvas.height !== H) { canvas.width = W; canvas.height = H; }
  const g = canvas.getContext('2d'), img = g.createImageData(W, H), d = img.data;
  const col = classes.map(c => c.kind === 'ignore' ? null : hex(kindColor(c.kind)));
  const water = classes.map(c => isWater(c.kind));
  for (let i = 0; i < W * H; i++) {
    let rgb = null, a = 0;
    if (fills && col[fill[i]]) { rgb = col[fill[i]]; a = 255; }
    if (lines && ink[i]) { rgb = INK; a = 255; }
    else if (coast && lines) {
      const x = i % W;
      const w0 = water[fill[i]];
      if ((x + 1 < W && water[fill[i + 1]] !== w0) || (i + W < W * H && water[fill[i + W]] !== w0)) { rgb = INK; a = 255; }
    }
    if (rgb) { d[i * 4] = rgb[0]; d[i * 4 + 1] = rgb[1]; d[i * 4 + 2] = rgb[2]; d[i * 4 + 3] = a; }
  }
  g.putImageData(img, 0, 0);
}

// ---------- hand edits ----------
// a round brush at trace pixel (x, y): 'ink' draws lines, 'erase' removes them, a class index paints that area
export function brush(tr, x, y, r, what) {
  const { W, H } = tr, r2 = r * r;
  for (let dy = -Math.ceil(r); dy <= r; dy++) for (let dx = -Math.ceil(r); dx <= r; dx++) {
    if (dx * dx + dy * dy > r2) continue;
    const nx = Math.round(x + dx), ny = Math.round(y + dy); if (nx < 0 || ny < 0 || nx >= W || ny >= H) continue;
    const i = ny * W + nx;
    if (what === 'ink') tr.ink[i] = 1; else if (what === 'erase') tr.ink[i] = 0; else tr.fill[i] = what;
  }
}
export function stroke(tr, a, b, r, what) {
  const n = Math.max(1, Math.ceil(Math.hypot(b.x - a.x, b.y - a.y) / Math.max(0.5, r * 0.4)));
  for (let t = 0; t <= n; t++) brush(tr, a.x + (b.x - a.x) * t / n, a.y + (b.y - a.y) * t / n, r, what);
}
// bucket: the whole connected area under (x, y) becomes kind index `to` (lines stop it)
export function bucket(tr, x, y, to) {
  const { W, H, fill, ink } = tr; x = Math.round(x); y = Math.round(y);
  if (x < 0 || y < 0 || x >= W || y >= H) return;
  const from = fill[y * W + x]; if (from === to) return;
  const stack = [y * W + x]; const seen = new Uint8Array(W * H); seen[y * W + x] = 1;
  while (stack.length) {
    const c = stack.pop(); fill[c] = to;
    const cx = c % W, cy = (c / W) | 0;
    for (const [dx, dy] of [[1, 0], [-1, 0], [0, 1], [0, -1]]) {
      const nx = cx + dx, ny = cy + dy; if (nx < 0 || ny < 0 || nx >= W || ny >= H) continue;
      const n = ny * W + nx; if (seen[n] || fill[n] !== from || ink[n]) continue; seen[n] = 1; stack.push(n);
    }
  }
}
// make sure there's a class for every kind, so any kind can be painted
export function classFor(tr, kind) {
  let i = tr.classes.findIndex(c => c.kind === kind);
  if (i < 0) { tr.classes.push({ rgb: hex(kindColor(kind) || '#888888'), kind }); i = tr.classes.length - 1; }
  return i;
}

// ---------- saving ----------
export function traceToBlob(tr) {
  const head = new TextEncoder().encode(JSON.stringify({ v: 1, W: tr.W, H: tr.H, classes: tr.classes, opts: tr.opts }));
  return new Blob([new Uint32Array([head.length]), head, tr.fill, tr.ink], { type: 'application/octet-stream' });
}
export async function traceFromBlob(blob) {
  const buf = await blob.arrayBuffer(), n = new Uint32Array(buf, 0, 1)[0];
  const head = JSON.parse(new TextDecoder().decode(new Uint8Array(buf, 4, n)));
  const N = head.W * head.H, off = 4 + n;
  return { ...head, fill: new Uint8Array(buf.slice(off, off + N)), ink: new Uint8Array(buf.slice(off + N, off + 2 * N)) };
}

// ---------- filling in: a height picture and a biome grid for the map generator ----------
const BIOME_OF = { land: 1, hills: 1, forest: 2, desert: 5, snow: 8, swamp: 9 };
export function traceToTerrain(tr, GW, GH) {
  const { W, H, fill, classes } = tr, kinds = classes.map(c => c.kind);
  const at = (gx, gy) => kinds[fill[Math.min(H - 1, Math.floor((gy + 0.5) / GH * H)) * W + Math.min(W - 1, Math.floor((gx + 0.5) / GW * W))]];
  const N = GW * GH, k = new Array(N);
  for (let i = 0; i < N; i++) k[i] = at(i % GW, (i / GW) | 0);
  // distance to the other side of the coast, so land rises inland and sea deepens offshore
  const dist = new Float32Array(N).fill(1e9), q = [];
  for (let i = 0; i < N; i++) {
    const x = i % GW, y = (i / GW) | 0, w = isWater(k[i]);
    if ((x > 0 && isWater(k[i - 1]) !== w) || (x < GW - 1 && isWater(k[i + 1]) !== w) || (y > 0 && isWater(k[i - GW]) !== w) || (y < GH - 1 && isWater(k[i + GW]) !== w)) { dist[i] = 0; q.push(i); }
  }
  for (let h = 0; h < q.length; h++) {
    const c = q[h], x = c % GW, y = (c / GW) | 0;
    for (const n of [x > 0 ? c - 1 : -1, x < GW - 1 ? c + 1 : -1, y > 0 ? c - GW : -1, y < GH - 1 ? c + GW : -1]) if (n >= 0 && dist[n] > dist[c] + 1) { dist[n] = dist[c] + 1; q.push(n); }
  }
  let maxD = 1; for (let i = 0; i < N; i++) if (!isWater(k[i]) && dist[i] < 1e8 && dist[i] > maxD) maxD = dist[i];
  const c = document.createElement('canvas'); c.width = GW; c.height = GH;
  const g = c.getContext('2d'), img = g.createImageData(GW, GH);
  const biome = new Uint8Array(N).fill(255);
  let land = 0;
  for (let i = 0; i < N; i++) {
    let v;
    const d = Math.min(dist[i], 1e3);
    if (isWater(k[i])) v = 0.5 * Math.max(0.15, 0.92 - Math.min(1, d / 24) * 0.7);
    else {
      land++;
      const inland = Math.min(1, d / Math.max(6, maxD * 0.6));
      const up = k[i] === 'mountains' ? 0.6 : k[i] === 'hills' ? 0.3 : 0;
      v = 0.5 + 0.5 * Math.min(1, 0.12 + inland * 0.2 + up);
      if (BIOME_OF[k[i]] != null) biome[i] = BIOME_OF[k[i]];
    }
    const b = Math.round(Math.max(0, Math.min(1, v)) * 255); img.data[i * 4] = img.data[i * 4 + 1] = img.data[i * 4 + 2] = b; img.data[i * 4 + 3] = 255;
  }
  g.putImageData(img, 0, 0);
  return { heights: c, biome, land: land / N };
}
