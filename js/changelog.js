// What's new: one entry per release, newest first. Add an entry (and bump the number) with each update.
// The build stamp beside it (js/build.js) is written automatically by tools/build_precache.py.
export const CHANGES = [
  { v: '1.9', date: '2026-12-01', title: 'Version notes', items: [
    'The version and when the app was last updated now show under the Loreforge name. Click it for this list of what’s new.',
    'If a newer version comes out while Loreforge is open, the badge says so and one click reloads it.'] },
  { v: '1.8', date: '2026-12-01', title: 'Rainfall', items: [
    'Rain by latitude and season: a wet tropical belt that follows the sun, dry subtropics, stormy mid-latitudes and dry poles.',
    'Climate page: a month-by-month rainfall chart, a wetter/drier slider, and a button that sets every season’s rain odds from it.',
    'Maps: a rainfall overlay with rain shadows behind mountains; recolouring the land now uses the rainfall.'] },
  { v: '1.7', date: '2026-12-01', title: 'The night sky', items: [
    'A new ✨ Night sky page: the dome overhead from any latitude, day and hour, with play.',
    'A shared star chart: place stars, draw constellations, give them lore and names for each culture.',
    'Pole star, stars that never set or never rise, rise and set times, best season, the zodiac, and stars placed from an observation.',
    'Free skies for disc worlds, and yearly festivals set by solstices, equinoxes or the zodiac.'] },
  { v: '1.6', date: '2026-12-01', title: 'Distances between the stars', items: [
    'Artistic or true-distance Cosmos layout, light-year lines, and a Distances dialog that warns about impossible sets.',
    'A 📏 measuring tool with travel times, and each system’s view of the others (brightness and light delay).'] },
  { v: '1.5', date: '2026-12-01', title: 'Cultures', items: ['A 🎭 Cultures category with a starter library of nine cultures, naming styles, and cultures on places.'] },
  { v: '1.4', date: '2026-12-01', title: 'Tides, moons and climate on maps', items: [
    'A 🌊 Tides & moons page: tides from every moon and the sun, phases, eclipses.',
    'A 🌡 Climate card on generated maps: temperature overlay, height finder, and recolouring the land by climate.'] },
  { v: '1.3', date: '2026-12-01', title: 'Climate, seasons and weather', items: [
    'A 🌡 Climate page for each planet: temperature curves, seasons, weather odds and a full year’s weather.',
    'Globe views of maps and planets; make a planet a chosen temperature; its orbit seen from above.'] },
  { v: '1.2', date: '2026-12-01', title: 'Planet science and calendars', items: [
    'The 🔭 Science panel for stars, planets and moons, with Science, Guided and Free modes.',
    'Calendar versions (Yours, Merged, Scientific) and leap days.'] },
  { v: '1.1', date: '2026-12-01', title: 'Offline mode and the day window', items: [
    'Loreforge can be installed as an app and works with no internet.',
    'Click a day in the Timeline to see everything about it.'] },
];
export const VERSION = CHANGES[0].v;
