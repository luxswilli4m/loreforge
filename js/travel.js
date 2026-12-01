// Travel speeds: distance covered per day, kept in miles or km and converted to each map's own unit.
export const TO_KM = { mi: 1.609344, mile: 1.609344, miles: 1.609344, km: 1, kilometres: 1, kilometers: 1, league: 4.828032, leagues: 4.828032, ft: 0.0003048, feet: 0.0003048, foot: 0.0003048, m: 0.001, metres: 0.001, meters: 0.001 };
export const UNIT_LABEL = { mi: 'miles', km: 'km' };
export const KINDS = [['foot', '🚶', 'On foot'], ['horse', '🐎', 'Horseback'], ['wagon', '🛒', 'Wagon'], ['ship', '⛵', 'Ship']];
export const BUILTIN = [
  { id: '5e', name: 'D&D 5e — normal pace (default)', unit: 'mi', speeds: { foot: 24, horse: 40, wagon: 16, ship: 72 } },
  { id: '5e-fast', name: 'D&D 5e — fast pace', unit: 'mi', speeds: { foot: 30, horse: 50, wagon: 20, ship: 72 } },
  { id: '5e-slow', name: 'D&D 5e — slow pace', unit: 'mi', speeds: { foot: 18, horse: 30, wagon: 12, ship: 72 } },
];
// the world's travel settings, filled in for older worlds (their speeds were always the D&D figures in miles)
export function travelOf(w) {
  const s = w.settings;
  if (!s.speeds) s.speeds = { ...BUILTIN[0].speeds };
  if (!s.speedUnit) s.speedUnit = 'mi';
  if (!Array.isArray(s.speedPresets)) s.speedPresets = [];
  return s;
}
const round1 = v => Math.round(v * 10) / 10;
export const convert = (v, from, to) => round1(v * (TO_KM[from] || 1) / (TO_KM[to] || 1));
// a preset's speeds in the given unit
export const presetIn = (p, unit) => Object.fromEntries(KINDS.map(([k]) => [k, convert(+p.speeds[k] || 0, p.unit, unit)]));
// which preset the current speeds match, if any
export function matchingPreset(w) {
  const s = travelOf(w);
  return [...BUILTIN, ...s.speedPresets].find(p => { const q = presetIn(p, s.speedUnit); return KINDS.every(([k]) => Math.abs(q[k] - (+s.speeds[k] || 0)) < 0.06); }) || null;
}
// speed per day in a map's unit; unknown map units are taken as the speeds' own unit
export function speedFor(w, kind, mapUnit) {
  const s = travelOf(w), v = +s.speeds[kind] || 1, k = TO_KM[String(mapUnit || '').toLowerCase()];
  return k ? v * TO_KM[s.speedUnit] / k : v;
}
