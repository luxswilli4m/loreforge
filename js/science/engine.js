// Loreforge science engine: the maths behind planets, stars, moons and orbits.
// Pure functions, no DOM. Everything takes and returns friendly units:
//   km, Earth masses, g/cm³, g (Earth gravities), hours, Earth days, AU, solar masses/luminosities/radii, kelvin.
// Modes: 'science' (everything follows physics), 'guided' (physics suggests; any value can be overridden),
// 'free' (no physics at all: disc worlds, impossible spins, anything).

export const G = 6.674e-11;
export const EARTH = { r: 6371, m: 5.972e24, g: 9.80665, rho: 5.514 };
export const SUN = { m: 1.989e30, r: 695700, L: 3.828e26, T: 5772 };
export const MOON = { m: 7.342e22, r: 1737.4, d: 384400 };
export const AU = 1.495978707e11; // metres
export const YEAR_DAYS = 365.256; // Earth's orbit, in Earth days
const DEG = Math.PI / 180;

export const MODES = { science: 'Science', guided: 'Guided', free: 'Free' };
export const modeOf = (body, world) => body?.sci?.mode || world?.settings?.science || 'guided';

const num = v => (v === '' || v == null || !isFinite(+v)) ? null : +v;
const clamp = (v, a, b) => Math.max(a, Math.min(b, v));

// ---------- stars ----------
// main-sequence rules of thumb, good enough for worldbuilding
export function starFromMass(m) {
  m = Math.max(0.08, m);
  const L = m < 0.43 ? 0.23 * m ** 2.3 : m < 2 ? m ** 4 : m < 55 ? 1.4 * m ** 3.5 : 32000 * m;
  const R = m < 1 ? m ** 0.8 : m ** 0.57;
  const T = SUN.T * (L / (R * R)) ** 0.25;
  return { mass: m, lum: L, radius: R, temp: T };
}
export function spectralClass(T) {
  return T >= 30000 ? 'O' : T >= 10000 ? 'B' : T >= 7500 ? 'A' : T >= 6000 ? 'F' : T >= 5200 ? 'G' : T >= 3700 ? 'K' : 'M';
}
export const CLASS_NAMES = { O: 'blue giant', B: 'blue-white', A: 'white', F: 'yellow-white', G: 'yellow, like the Sun', K: 'orange', M: 'red dwarf' };
// the colour a star of this temperature glows (blackbody approximation)
export function starColor(T) {
  const t = clamp(T, 1000, 40000) / 100; let r, g, b;
  if (t <= 66) { r = 255; g = 99.47 * Math.log(t) - 161.12; b = t <= 19 ? 0 : 138.52 * Math.log(t - 10) - 305.04; }
  else { r = 329.7 * (t - 60) ** -0.1332; g = 288.12 * (t - 60) ** -0.0755; b = 255; }
  const h = v => Math.round(clamp(v, 0, 255)).toString(16).padStart(2, '0');
  return '#' + h(r) + h(g) + h(b);
}
export const lifetimeYears = (m, L) => 1e10 * m / Math.max(L, 1e-6);
// where liquid water is possible (AU), from total brightness
export const habitableZone = L => ({ inner: Math.sqrt(L / 1.1), outer: Math.sqrt(L / 0.53) });

// ---------- sizes ----------
export const sizeFrom = (field, v) => {
  const r = field === 'diameterKm' ? v / 2 : field === 'circumKm' ? v / (2 * Math.PI) : v;
  return { radiusKm: r, diameterKm: 2 * r, circumKm: 2 * Math.PI * r };
};
// mass, density and surface gravity are tied together by the radius: give one, get the other two
export function massGroup(field, v, radiusKm) {
  const r = radiusKm * 1000, vol = 4 / 3 * Math.PI * r ** 3;
  let m;
  if (field === 'massEarth') m = v * EARTH.m;
  else if (field === 'densityGcc') m = v * 1000 * vol;
  else m = v * EARTH.g * r * r / G;
  return { massEarth: m / EARTH.m, densityGcc: m / vol / 1000, gravityG: G * m / (r * r) / EARTH.g };
}
export const escapeVelocity = (massEarth, radiusKm) => Math.sqrt(2 * G * massEarth * EARTH.m / (radiusKm * 1000)) / 1000; // km/s

// a spinning world bulges at its equator. q = how strong the spin is against gravity (≥1: it would fly apart)
export function spinShape(radiusKm, massEarth, siderealHours) {
  const R = radiusKm * 1000, w = 2 * Math.PI / (siderealHours * 3600), GM = G * massEarth * EARTH.m;
  const q = w * w * R ** 3 / GM;
  const f = clamp(q, 0, 0.45); // flattening, about equal to q for real (centrally dense) planets
  const eq = radiusKm * (1 + f / 3), po = radiusKm * (1 - 2 * f / 3);
  const h = ((eq - po) / (eq + po)) ** 2, meridian = Math.PI * (eq + po) * (1 + 3 * h / (10 + Math.sqrt(4 - 3 * h)));
  return { q, flattening: f, eqRadius: eq, polarRadius: po, eqCircum: 2 * Math.PI * eq, meridianCircum: meridian };
}

// ---------- orbits ----------
// Kepler's third law: year² = distance³ / mass (years, AU, solar masses)
export const yearFromDistance = (aAU, mSun) => Math.sqrt(aAU ** 3 / Math.max(mSun, 1e-9)) * YEAR_DAYS; // Earth days
export const distanceFromYear = (days, mSun) => Math.cbrt((days / YEAR_DAYS) ** 2 * Math.max(mSun, 1e-9));
// a planet must turn a little more than once for its sun to come back: the star day is shorter than the sun day
export const siderealFromSolar = (solarH, yearH) => 1 / (1 / solarH + 1 / yearH);
// moons, in km and Earth days around a planet of this many Earth masses
export const moonPeriodDays = (dKm, mEarth) => 2 * Math.PI * Math.sqrt((dKm * 1000) ** 3 / (G * mEarth * EARTH.m)) / 86400;
export const moonDistanceKm = (days, mEarth) => Math.cbrt(G * mEarth * EARTH.m * (days * 86400 / (2 * Math.PI)) ** 2) / 1000;
// new moon to new moon, as seen from the planet (Earth days)
export const synodicDays = (moonDays, yearDays) => 1 / (1 / moonDays - 1 / yearDays);
export const rocheKm = (planetRadiusKm, planetRho, moonRho) => 2.44 * planetRadiusKm * Math.cbrt(planetRho / Math.max(moonRho, 0.1));
export const hillKm = (aAU, ecc, mPlanetEarth, mStarSun) => aAU * AU / 1000 * (1 - (ecc || 0)) * Math.cbrt(mPlanetEarth * EARTH.m / (3 * mStarSun * SUN.m));
// tidal pull compared with our Moon on Earth
export const tideVsMoon = (moonMassEarth, dKm) => (moonMassEarth * EARTH.m / MOON.m) / (dKm / MOON.d) ** 3;
// how big things look in the sky, in degrees
export const angularDeg = (radiusKm, distKm) => 2 * Math.atan(radiusKm / distKm) / DEG;

// rough surface temperature (°C) before seasons: from starlight, reflectivity and how much heat the air keeps
export function tempEstimate(L, aAU, albedo = 0.3, greenhouseK = 33) {
  const Teq = 278.6 * L ** 0.25 / Math.sqrt(aAU) * (1 - albedo) ** 0.25;
  return { bare: Teq - 273.15, withAir: Teq + greenhouseK - 273.15 };
}

// a calendar year is a whole number of days; a real orbit almost never is. Suggest simple leap rules:
// either add days to a shorter year ("1 extra day every 4 years") or drop days from a longer one ("1 day dropped every 166 years").
// Each rule: { k (negative = days dropped), n, base (normal year length), drift (days off per century), text }
function fractions(x, maxN = 400) {
  const out = []; let a = x, h = [0, 1], k = [1, 0];
  for (let i = 0; i < 8; i++) {
    const ai = Math.floor(a); [h[0], h[1]] = [h[1], ai * h[1] + h[0]]; [k[0], k[1]] = [k[1], ai * k[1] + k[0]];
    if (k[1] > maxN) break;
    if (h[1] > 0 && k[1] >= 1) out.push([h[1], k[1]]);
    const r = a - ai; if (r < 1e-9) break; a = 1 / r;
  }
  return out;
}
export function leapRules(daysPerYear) {
  const whole = Math.floor(daysPerYear), frac = daysPerYear - whole;
  if (frac < 1e-4 || frac > 1 - 1e-4) return { whole: Math.round(daysPerYear), frac: 0, rules: [] };
  const rules = [];
  for (const [h, n] of fractions(frac)) if (n >= 2 && h < n) rules.push({ k: h, n, base: whole, drift: Math.abs(frac - h / n) * 100, text: `${whole} days, with ${h === 1 ? '1 extra day' : `${h} extra days`} every ${n} years` });
  for (const [h, n] of fractions(1 - frac)) if (n >= 2 && h < n) rules.push({ k: -h, n, base: whole + 1, drift: Math.abs((1 - frac) - h / n) * 100, text: `${whole + 1} days, with ${h === 1 ? '1 day' : `${h} days`} dropped every ${n} years` });
  const seen = new Set();
  // keep the simpler of each mirrored pair ("1 extra day every 4 years" rather than "3 days dropped every 4 years")
  const uniq = rules.filter(r => Math.abs(r.k) * 2 <= r.n && !seen.has(r.text) && seen.add(r.text));
  // simplest rules that keep within a day a century first, then the rest by accuracy
  uniq.sort((a, b) => ((a.drift >= 1) - (b.drift >= 1)) || (a.drift < 1 ? a.n - b.n : a.drift - b.drift));
  return { whole, frac, rules: uniq.slice(0, 5) };
}

// ---------- templates ----------
// distance-dependent templates place the world by its star's brightness, so they suit any sun
export const TEMPLATES = {
  earth: { label: 'Earth-like', v: { radiusKm: 6371, densityGcc: 5.51, dayHours: 24, tiltDeg: 23.4, ecc: 0.017, locked: false, shape: 'sphere' }, hz: 0.47 },
  desert: { label: 'Desert world', v: { radiusKm: 5600, densityGcc: 5.1, dayHours: 31, tiltDeg: 11, ecc: 0.06, locked: false, shape: 'sphere' }, hz: 0.12 },
  ice: { label: 'Ice world', v: { radiusKm: 6900, densityGcc: 4.9, dayHours: 20, tiltDeg: 34, ecc: 0.03, locked: false, shape: 'sphere' }, hz: 0.98 },
  ocean: { label: 'Ocean world', v: { radiusKm: 7400, densityGcc: 4.4, dayHours: 22, tiltDeg: 18, ecc: 0.01, locked: false, shape: 'sphere' }, hz: 0.55 },
  super: { label: 'Super-Earth', v: { radiusKm: 9800, densityGcc: 6.2, dayHours: 18, tiltDeg: 21, ecc: 0.04, locked: false, shape: 'sphere' }, hz: 0.5 },
  locked: { label: 'Tidally locked', v: { radiusKm: 6000, densityGcc: 5.3, tiltDeg: 0, ecc: 0.01, locked: true, shape: 'sphere' }, hz: 0.35 },
  giant: { label: 'Gas giant', v: { radiusKm: 69911, densityGcc: 1.33, dayHours: 10, tiltDeg: 3, ecc: 0.05, locked: false, shape: 'sphere' }, au: 5.2 },
  disc: { label: 'Disc world (Free)', mode: 'free', v: { shape: 'disc', radiusKm: 10000, thicknessKm: 600, dayHours: 24, tiltDeg: 0, locked: false } },
};

// ---------- the solver ----------
// A world's science lives in body.sci = { mode, v: {values}, anchor: {group: field}, over: {field: true} }.
// Linked fields come in groups; the last field you typed in a group "anchors" it and the rest follow.
export const WORLD_GROUPS = {
  size: ['radiusKm', 'diameterKm', 'circumKm'],
  mass: ['massEarth', 'densityGcc', 'gravityG'],
  orbit: ['aAU', 'yearEarthDays', 'yearLocalDays'],
};
export const MOON_GROUPS = { ...WORLD_GROUPS, orbit: ['distKm', 'periodDays'] };
export const STAR_GROUPS = { star: ['massSun', 'lumSun', 'radiusSun', 'tempK'] };
export const groupOf = (groups, f) => Object.keys(groups).find(g => groups[g].includes(f));

// ctx: { centralMassSun (planets) | planetMassEarth (moons), yearDaysOfPlanet (moons) }
export function solveWorld(sci, ctx, isMoon = false) {
  const v = sci.v, over = sci.over || {}, a = sci.anchor || {}, phys = {};
  const set = (k, x) => { phys[k] = x; if (!over[k]) v[k] = x; };
  // size
  const sa = a.size || 'radiusKm', sv = num(v[sa]) ?? num(v.radiusKm) ?? EARTH.r;
  const s = sizeFrom(sa, sv); for (const k of WORLD_GROUPS.size) set(k, s[k]);
  const r = num(v.radiusKm) || s.radiusKm;
  // mass
  const ma = a.mass || 'densityGcc', mv = num(v[ma]) ?? (ma === 'densityGcc' ? EARTH.rho : ma === 'gravityG' ? 1 : 1);
  const mg = massGroup(ma, mv, r); for (const k of WORLD_GROUPS.mass) set(k, mg[k]);
  const mE = num(v.massEarth) || mg.massEarth;
  // orbit
  if (isMoon) {
    const pm = ctx.planetMassEarth || 1;
    const oa = a.orbit || 'distKm', ov = num(v[oa]) ?? (oa === 'distKm' ? MOON.d : 27.32);
    if (oa === 'distKm') { set('distKm', ov); set('periodDays', moonPeriodDays(ov, pm + mE)); }
    else { set('periodDays', ov); set('distKm', moonDistanceKm(ov, pm + mE)); }
  } else {
    const M = ctx.centralMassSun || 1;
    const oa = a.orbit || 'aAU', ov = num(v[oa]) ?? (oa === 'aAU' ? 1 : YEAR_DAYS);
    const dayH = v.locked ? null : (num(v.dayHours) || 24);
    let yd;
    if (oa === 'aAU') yd = yearFromDistance(ov, M);
    else if (oa === 'yearEarthDays') yd = ov;
    else yd = dayH ? ov * dayH / 24 : (num(v.yearEarthDays) ?? YEAR_DAYS);
    set('yearEarthDays', yd); set('aAU', distanceFromYear(yd, M));
    if (dayH) set('yearLocalDays', yd * 24 / dayH); else phys.yearLocalDays = v.yearLocalDays = null;
  }
  return phys;
}

export function solveStar(sci) {
  const v = sci.v, over = sci.over || {}, phys = {};
  const set = (k, x) => { phys[k] = x; if (!over[k]) v[k] = x; };
  // mass drives the rest; typing luminosity, radius or temperature works out the mass that would give it
  const a = sci.anchor?.star || 'massSun';
  let m = num(v.massSun) ?? 1;
  if (a !== 'massSun' && num(v[a]) != null) {
    const target = +v[a], key = { lumSun: 'lum', radiusSun: 'radius', tempK: 'temp' }[a];
    let lo = 0.08, hi = 150; // the relations all rise with mass, so search for it
    for (let i = 0; i < 60; i++) { const mid = Math.sqrt(lo * hi); if (starFromMass(mid)[key] < target) lo = mid; else hi = mid; }
    m = Math.sqrt(lo * hi);
  }
  const st = starFromMass(m);
  set('massSun', m); set('lumSun', st.lum); set('radiusSun', st.radius); set('tempK', st.temp);
  return phys;
}

// does a value disagree with physics? (Guided mode overrides)
export const disagrees = (mine, phys, tol = 0.02) => mine != null && phys != null && Math.abs(mine - phys) > tol * Math.max(Math.abs(phys), 1e-9);

// ---------- binary stars ----------
export const binaryPeriodDays = (sepAU, mTotal) => yearFromDistance(sepAU, mTotal);
// rough stability (Holman & Wiegert): around both stars, stay outside ~3× their gap; around one, inside ~⅓
export const circumbinaryMinAU = sepAU => 3 * sepAU;
export const sTypeMaxAU = sepAU => sepAU / 3;

// formatting helpers shared by the panels
export function fmt(x, d = 2) {
  if (x == null || !isFinite(x)) return '—';
  const ax = Math.abs(x);
  if (ax >= 1e6) return x.toExponential(2).replace('e+', '×10^');
  if (ax >= 1000) return Math.round(x).toLocaleString();
  if (ax >= 100) return x.toFixed(Math.min(d, 1)).replace(/\.0$/, '');
  if (ax >= 1) return (+x.toFixed(d)).toString();
  if (ax === 0) return '0';
  return (+x.toPrecision(3)).toString();
}
