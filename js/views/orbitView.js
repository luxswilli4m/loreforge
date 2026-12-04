// A planet's orbit seen from above: its sun(s), the habitable zone, its path (and a proposed new one), its neighbours,
// where it is on a chosen day, its closest point and northern midsummer.
import { orbitAt } from '../science/climate.js';

// o: { stars: [{name, color}], pairAU, aAU, ecc, closest (0–1), midsummer (0–1), day (0–1), hz: {inner, outer},
//      planet: {name, color}, others: [{name, aAU, ecc, color}], proposed: {aAU, ecc} | null }
export function drawOrbit(cv, o) {
  const W = cv.clientWidth, H = cv.clientHeight, dpr = devicePixelRatio || 1;
  cv.width = W * dpr; cv.height = H * dpr;
  const g = cv.getContext('2d'); g.setTransform(dpr, 0, 0, dpr, 0, 0); g.clearRect(0, 0, W, H);
  const css = getComputedStyle(document.body), MUT = css.getPropertyValue('--muted') || '#999', TEXT = css.getPropertyValue('--text') || '#ddd';
  const e = Math.min(0.95, o.ecc || 0), pe = Math.min(0.95, o.proposed?.ecc ?? e);
  const far = Math.max(o.aAU * (1 + e), o.proposed ? o.proposed.aAU * (1 + pe) : 0, o.hz?.outer || 0, ...((o.others || []).filter(x => x.aAU < o.aAU * 4).map(x => x.aAU * (1 + (x.ecc || 0)))));
  const s = o.scale || Math.min(W, H) * 0.44 / Math.max(1e-6, far), cx = W / 2, cy = H / 2;
  // the sun sits at one focus; the perihelion points right
  const path = (a, ec, dash, col, w) => {
    const b = a * Math.sqrt(1 - ec * ec), c = a * ec;
    g.beginPath(); g.ellipse(cx - c * s, cy, a * s, b * s, 0, 0, Math.PI * 2);
    g.setLineDash(dash); g.strokeStyle = col; g.lineWidth = w; g.stroke(); g.setLineDash([]);
  };
  // habitable zone
  if (o.hz) {
    g.beginPath(); g.arc(cx, cy, o.hz.outer * s, 0, Math.PI * 2); g.arc(cx, cy, o.hz.inner * s, 0, Math.PI * 2, true);
    g.fillStyle = 'rgba(110, 200, 120, .12)'; g.fill();
    g.fillStyle = 'rgba(140, 210, 150, .7)'; g.font = '11px Inter, sans-serif'; g.textAlign = 'center';
    g.fillText('habitable zone', cx, cy - o.hz.outer * s + 13);
  }
  for (const x of o.others || []) { path(x.aAU, x.ecc || 0, [2, 5], MUT, 1); }
  // sun(s)
  const sun = (x, y, col, r) => { const gr = g.createRadialGradient(x, y, 0, x, y, r * 3); gr.addColorStop(0, col); gr.addColorStop(0.35, col + 'aa'); gr.addColorStop(1, col + '00'); g.fillStyle = gr; g.beginPath(); g.arc(x, y, r * 3, 0, Math.PI * 2); g.fill(); g.fillStyle = col; g.beginPath(); g.arc(x, y, r, 0, Math.PI * 2); g.fill(); };
  if (o.stars?.length > 1) { const d = Math.max(7, (o.pairAU || 0.1) * s / 2); sun(cx - d, cy, o.stars[0].color || '#ffd27a', 6); sun(cx + d, cy, o.stars[1].color || '#ffb26f', 5); }
  else sun(cx, cy, o.stars?.[0]?.color || '#ffd27a', 7);
  // the orbit, and the proposed one
  path(o.aAU, e, [], o.planet?.color || '#7fb2e5', 2);
  if (o.proposed) path(o.proposed.aAU, pe, [6, 5], '#e9a23b', 2);
  // markers: closest point, midsummer, the planet on the chosen day
  const at = (a, ec, t) => { const { nu } = orbitAt(t, ec, o.closest || 0), r = a * (1 - ec * ec) / (1 + ec * Math.cos(nu)); return { x: cx + Math.cos(nu) * r * s, y: cy - Math.sin(nu) * r * s }; };
  if (e > 0.005) { const p = at(o.aAU, e, o.closest || 0); g.fillStyle = TEXT; g.beginPath(); g.arc(p.x, p.y, 3, 0, Math.PI * 2); g.fill(); g.font = '11px Inter, sans-serif'; g.textAlign = 'left'; g.fillText('closest', p.x + 6, p.y + 4); }
  if (o.midsummer != null) { const p = at(o.aAU, e, o.midsummer); g.font = '13px sans-serif'; g.textAlign = 'center'; g.fillText('☀', p.x, p.y - 9); g.font = '10px Inter, sans-serif'; g.fillStyle = MUT; g.fillText('N. midsummer', p.x, p.y - 22); }
  const p = at(o.aAU, e, o.day ?? 0);
  // crosshairs on the world: a ring with ticks, and guide lines across the view while it's being dragged
  g.save(); g.strokeStyle = o.dragging ? '#ffd27a' : 'rgba(255,255,255,.55)'; g.lineWidth = 1;
  if (o.dragging) { g.setLineDash([4, 4]); g.beginPath(); g.moveTo(0, p.y); g.lineTo(W, p.y); g.moveTo(p.x, 0); g.lineTo(p.x, H); g.stroke(); g.setLineDash([]);
    g.beginPath(); g.moveTo(cx, cy); g.lineTo(p.x, p.y); g.stroke(); }
  g.beginPath(); g.arc(p.x, p.y, 13, 0, Math.PI * 2); for (const [dx, dy] of [[1, 0], [-1, 0], [0, 1], [0, -1]]) { g.moveTo(p.x + dx * 10, p.y + dy * 10); g.lineTo(p.x + dx * 18, p.y + dy * 18); } g.stroke(); g.restore();
  g.fillStyle = o.planet?.color || '#7fb2e5'; g.beginPath(); g.arc(p.x, p.y, 7, 0, Math.PI * 2); g.fill(); g.lineWidth = 2; g.strokeStyle = '#fff'; g.stroke();
  g.fillStyle = TEXT; g.font = '600 12px Inter, sans-serif'; g.textAlign = 'left'; g.fillText(o.planet?.name || '', p.x + 11, p.y + 4);
  if (o.proposed) { const q = at(o.proposed.aAU, pe, o.day ?? 0); g.fillStyle = '#e9a23b'; g.beginPath(); g.arc(q.x, q.y, 5, 0, Math.PI * 2); g.fill(); }
  // scale bar
  const step = [0.01, 0.02, 0.05, 0.1, 0.2, 0.5, 1, 2, 5, 10, 20, 50].find(v => v * s > 60) || 100;
  g.strokeStyle = MUT; g.lineWidth = 1.5; g.beginPath(); g.moveTo(14, H - 14); g.lineTo(14 + step * s, H - 14); g.stroke();
  g.fillStyle = MUT; g.font = '11px Inter, sans-serif'; g.textAlign = 'left'; g.fillText(`${step} AU`, 14, H - 20);
  return { s, cx, cy, px: p.x, py: p.y };
}
