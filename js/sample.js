// A small demo world so new users can see every feature working together.
function mapSVG() {
  const svg = `<svg xmlns="http://www.w3.org/2000/svg" width="1600" height="1000" viewBox="0 0 1600 1000">
  <defs>
    <radialGradient id="sea" cx="50%" cy="50%" r="75%"><stop offset="0" stop-color="#2c4a5e"/><stop offset="1" stop-color="#16283a"/></radialGradient>
    <pattern id="waves" width="60" height="30" patternUnits="userSpaceOnUse"><path d="M0 15 q15 -8 30 0 t30 0" fill="none" stroke="#3d6178" stroke-width="1.2" opacity=".5"/></pattern>
    <linearGradient id="land" x1="0" y1="0" x2="0" y2="1"><stop offset="0" stop-color="#cdb98a"/><stop offset="1" stop-color="#a8935f"/></linearGradient>
  </defs>
  <rect width="1600" height="1000" fill="url(#sea)"/><rect width="1600" height="1000" fill="url(#waves)"/>
  <path d="M230 260 C330 140 560 120 700 170 C820 210 900 150 1040 160 C1210 170 1330 260 1350 380 C1370 480 1300 540 1320 640 C1340 760 1210 850 1060 830 C930 815 860 880 720 860 C560 840 470 780 380 790 C250 800 170 700 190 590 C205 500 150 420 180 350 Z" fill="url(#land)" stroke="#5b4a2a" stroke-width="5"/>
  <path d="M1420 180 C1480 160 1540 210 1520 270 C1500 330 1430 320 1410 270 C1395 230 1395 195 1420 180 Z" fill="url(#land)" stroke="#5b4a2a" stroke-width="4"/>
  <g fill="#7d8f5a" opacity=".85">
    <ellipse cx="420" cy="430" rx="130" ry="80"/><ellipse cx="520" cy="500" rx="90" ry="60"/><ellipse cx="360" cy="520" rx="70" ry="50"/>
  </g>
  <g fill="#6b5a3a" stroke="#3e321e" stroke-width="3">
    <path d="M820 330 l40 -80 l40 80 z"/><path d="M880 360 l50 -100 l50 100 z"/><path d="M950 330 l38 -75 l38 75 z"/><path d="M1010 370 l45 -90 l45 90 z"/><path d="M780 380 l35 -70 l35 70 z"/>
  </g>
  <g fill="#fff" opacity=".8"><path d="M880 360 l50 -100 l12 24 l-24 8 z" /><path d="M1010 370 l45 -90 l10 20 l-20 8 z"/></g>
  <path d="M700 300 C690 420 760 520 720 640 C700 700 740 780 720 860" fill="none" stroke="#3d6c8c" stroke-width="7" stroke-linecap="round"/>
  <ellipse cx="1080" cy="600" rx="80" ry="45" fill="#3d6c8c" stroke="#5b4a2a" stroke-width="3"/>
  <g stroke="#7a6136" stroke-width="3" stroke-dasharray="10 8" fill="none" opacity=".8"><path d="M720 640 C820 620 900 610 1000 600"/><path d="M720 640 C620 600 520 520 430 470"/></g>
  <g font-family="Georgia,serif" fill="#3e321e" font-style="italic" text-anchor="middle">
    <text x="900" y="230" font-size="30" letter-spacing="6">THE GREYSPINE</text>
    <text x="440" y="400" font-size="26" letter-spacing="4">Whisperwood</text>
  </g>
  <g font-family="Georgia,serif" fill="#a9c3d3" font-style="italic" text-anchor="middle" font-size="34" letter-spacing="8"><text x="800" y="960">THE SHATTERED SEA</text></g>
  <g transform="translate(1440 860)"><circle r="60" fill="none" stroke="#a9c3d3" stroke-width="2"/><path d="M0 -70 L10 0 L0 70 L-10 0 Z" fill="#a9c3d3"/><text y="-78" text-anchor="middle" fill="#a9c3d3" font-family="Georgia" font-size="20">N</text></g>
  <g transform="translate(80 930)" font-family="Georgia,serif" fill="#a9c3d3" font-size="18"><rect width="200" height="8" fill="#a9c3d3"/><rect width="100" height="8" fill="#16283a"/><text y="-8">0</text><text x="200" y="-8" text-anchor="middle">100 miles</text></g>
</svg>`;
  return 'data:image/svg+xml;base64,' + btoa(svg);
}

export function sampleWorld() {
  const e = (id, type, name, summary, body, fields = [], tags = [], secret = '') =>
    ({ id, type, name, summary, body, secret, tags, image: '', fields, created: Date.now(), updated: Date.now() });
  const f = o => Object.entries(o).map(([k, v]) => ({ k, v }));
  const out = {
    name: 'Vael',
    description: 'A storm-wracked land where the old Ember Kings are gone, and a drowned crown waits beneath the Shattered Sea.',
    entries: [
      e('mira', 'character', 'Captain Mira Vex', 'A smuggler-captain who knows every hidden cove of the Shattered Sea.',
        'Mira commands the *Gull’s Lament* out of @[Saltmere](saltmere). She owes a dangerous debt to the @[Ashen Hand](ashen) and quietly searches for the @[Drowned Crown](crown).\n\n## Personality\n- Dry humour, never raises her voice\n- Fiercely loyal to her crew\n\n> “The sea keeps every secret. I just know where it hides them.”',
        f({ Race: 'Human', Role: 'Smuggler captain', Age: '38', Alignment: 'Chaotic good', Status: 'Alive' }), ['npc', 'ally'],
        'Mira is the last living heir of the Ember Kings — she doesn’t know it yet.'),
      e('oren', 'character', 'High Warden Oren Thale', 'The iron-willed ruler of Saltmere.',
        'Oren governs @[Saltmere](saltmere) from the Tidewatch keep. He publicly hunts the @[Ashen Hand](ashen) while privately taking their bribes.',
        f({ Race: 'Human', Role: 'Ruler of Saltmere', Age: '61', Status: 'Alive' }), ['npc', 'villain'], 'Secretly a member of the Ashen Hand’s inner circle.'),
      e('sela', 'character', 'Sela of the Thorn', 'A druid who speaks for Whisperwood.',
        'Sela tends the @[Whisperwood](whisper) and distrusts anyone from @[Saltmere](saltmere). She once sailed with @[Captain Mira Vex](mira).',
        f({ Race: 'Half-elf', Role: 'Druid', Age: '112', Status: 'Alive' }), ['npc']),
      e('duchy', 'location', 'The Duchy of Vael', 'The storm coast between the Greyspine and the Shattered Sea.',
        'All that is left of the Ember Kings’ realm: @[Saltmere](saltmere), the @[Whisperwood](whisper) and the high passes of @[The Greyspine](greyspine). Ruled in name by the @[Ducal Court of Vael](court), in practice by whoever holds the port.',
        f({ Kind: 'Duchy', Population: '90,000', Ruler: '@[The Ducal Court of Vael](court)', Climate: 'Wet, stormy' }), ['realm']),
      e('court', 'faction', 'The Ducal Court of Vael', 'The squabbling nobles who govern the Duchy of Vael.',
        'A council of old houses that rules @[The Duchy of Vael](duchy) from the Tidewatch keep. @[High Warden Oren Thale](oren) holds the deciding vote.',
        f({ Leader: '@[High Warden Oren Thale](oren)', Headquarters: 'Tidewatch, @[Saltmere](saltmere)', Goals: 'Keep the coast loyal and the taxes flowing', Size: 'Seven noble houses' }), ['government']),
      e('council', 'faction', 'The Saltmere Harbour Council', 'Merchants and dock-bosses who run the free port of Saltmere.',
        'The council governs @[Saltmere](saltmere) day to day: tariffs, the watch and the docks. Half its members are in the pocket of the @[Ashen Hand](ashen).',
        f({ Leader: '@[High Warden Oren Thale](oren)', Headquarters: 'The Customs House, @[Saltmere](saltmere)', Goals: 'Profit and a quiet harbour', Size: 'Twelve seats' }), ['government']),
      e('saltmere', 'location', 'Saltmere', 'A rain-soaked port city built on the bones of an older one.',
        'The largest port on the coast. Ruled by @[High Warden Oren Thale](oren). Its lower docks are thick with smugglers and spies of the @[Ashen Hand](ashen).\n\n## Districts\n- **Tidewatch** — the keep and noble houses\n- **The Sump** — flooded lower streets\n- **Lantern Row** — markets and taverns',
        f({ Kind: 'Free port city', Population: '24,000', Ruler: '@[The Saltmere Harbour Council](council)', Climate: 'Wet, stormy' }), ['city']),
      e('whisper', 'location', 'Whisperwood', 'An ancient forest where the trees remember.',
        'A vast old-growth forest west of @[Saltmere](saltmere), watched over by @[Sela of the Thorn](sela). @[Thornbacks](thornback) roam its depths.',
        f({ Kind: 'Forest', Climate: 'Temperate' }), ['wilderness']),
      e('greyspine', 'location', 'The Greyspine', 'Jagged mountains said to be the Ember Kings’ tomb.',
        'Snow-capped peaks to the north-east. Ruins of the Ember Kings dot the high passes.', f({ Kind: 'Mountain range', Climate: 'Cold' }), ['wilderness']),
      e('ashen', 'faction', 'The Ashen Hand', 'A smuggling cartel with a cult at its heart.',
        'They run the black market in @[Saltmere](saltmere) and seek the @[Drowned Crown](crown) to wake something beneath the sea.',
        f({ Leader: 'Unknown (“the Ash Mother”)', Headquarters: 'The Sump, Saltmere', Goals: 'Recover the Drowned Crown', Size: 'Hundreds' }), ['villain'],
        'The Ash Mother is a drowned priestess kept alive by the crown’s curse.'),
      e('crown', 'item', 'The Drowned Crown', 'The lost crown of the last Ember King.',
        'Sank with the royal flagship during the @[Night of Broken Tides](tides). Whoever wears it can command the sea — at a price.',
        f({ Rarity: 'Artifact', Owner: 'Lost', Properties: 'Command water; slowly drowns the wearer' }), ['macguffin']),
      e('thornback', 'creature', 'Thornback', 'A bramble-covered beast the size of a bear.',
        'Thornbacks guard the deep places of @[Whisperwood](whisper). They are calm unless the forest is harmed.', f({ Habitat: 'Whisperwood', Danger: 'Moderate', Size: 'Large' })),
      e('tidechurch', 'lore', 'The Tide Church', 'The faith of the drowned god, strongest in the port cities.',
        'Priests of the Tide Church tend shrines along the docks of @[Saltmere](saltmere) and say the drowned god will rise when the @[Drowned Crown](crown) is found.',
        f({ Category: 'Religion', Origin: 'The Drowned Years' }), ['religion']),
      e('sump', 'location', 'The Sump', 'Flooded lower streets where the Ashen Hand rules.', 'Half-sunk alleys of @[Saltmere](saltmere), thick with smugglers.', f({ Kind: 'District' }), ['district']),
      e('lantern', 'location', 'Lantern Row', 'Markets and taverns that never sleep.', 'The loud heart of @[Saltmere](saltmere).', f({ Kind: 'District' }), ['district']),
      e('tides', 'lore', 'Night of Broken Tides', 'The storm that ended the Ember Kings.',
        'In a single night the sea rose and swallowed the royal fleet and the @[Drowned Crown](crown) with it. Sailors still refuse to speak of it.', f({ Category: 'History', Origin: 'Year 1187' }), ['history']),
      Object.assign(e('vaelish', 'culture', 'The Vaelish', 'Proud, stubborn coast-folk who still keep the Ember Kings’ old oaths.',
        'Most people of @[The Duchy of Vael](duchy) are Vaelish: farmers, fisherfolk and petty nobles who remember a kingdom that drowned.',
        f({ Language: 'Vaelish (Old Ember tongue)', Homeland: '@[The Duchy of Vael](duchy)', Population: 'About 180,000' })), { culture: { preset: 'feudal', naming: null, sections: {
        values: 'Loyalty to house and coast, stubbornness, and long memories. A Vaelish grudge outlives the people who started it.',
        family: 'Seven noble houses over freeholders and tenant fishers; inheritance goes to the eldest who can hold the land.',
        faith: 'Most follow @[The Tide Church](tidechurch), though inland villages still leave bread for the old hearth spirits.',
        customs: 'Storm-lanterns in every window, oaths sworn on salt, and toasts to the Ember Kings that nobody admits are treason.',
        festivals: 'The Night of Broken Tides is a night of silence; Harvest-home in autumn; the Duke’s Muster in spring.',
        taboos: 'Speaking a drowned sailor’s name before a year has passed; whistling at sea; selling land to outsiders.',
        sky: 'Storms rule the calendar. The year starts with the first spring calm, and comets are bad news for dukes.' } } }),
      Object.assign(e('saltfolk', 'culture', 'Saltmere dockfolk', 'The quick-tongued port crowd of Saltmere, half Vaelish, half everyone else.',
        'A subculture of @[The Vaelish](vaelish) shaped by the free port: sailors, smugglers, hawkers and dock-bosses from every coast.',
        f({ Language: 'Vaelish and a harbour trade-cant', Homeland: '@[Saltmere](saltmere)', Population: 'About 24,000' })), { parentId: 'vaelish', culture: { preset: 'sea', naming: null, sections: {
        values: 'Quick wits, a good bargain and keeping your mouth shut. Everyone owes someone.',
        customs: 'Trade-cant hand signs, crew tattoos for every voyage, and Lantern Row debts settled before dawn.',
        festivals: 'The Spring Tide feast, when the harbour chain comes down and the fleet goes out.',
        taboos: 'Snitching to the Watch, cheating your own crew, and rowing over the Sump’s drowned bells.' } } }),
      Object.assign(e('thornkin', 'culture', 'The Thornkin', 'Quiet forest-keepers of the Whisperwood who trust trees more than townsfolk.',
        'A small, ancient people of the @[Whisperwood](whisper), led by wardens like @[Sela of the Thorn](sela).',
        f({ Language: 'Thornspeech', Homeland: '@[Whisperwood](whisper)', Population: 'A few thousand' })), { culture: { preset: 'elf', naming: null, sections: {
        values: 'Patience and guardianship. The forest was here first and will be here last.',
        family: 'Grove-families led by a warden chosen by the eldest trees, or so they say.',
        faith: 'The Green Below, a slow spirit of root and rot. The @[Thornbacks](thornback) are its watchmen.',
        customs: 'Thorn-braided hair, songs for every path, and a single cut branch given as a promise.',
        festivals: 'The Greening when the first leaves open; Long Night, when no fire is lit in the wood.',
        taboos: 'Felling a living tree, carrying iron into the deep groves, and lying to a warden.',
        sky: 'They steer by the Antler, a bright constellation that stands over the forest all winter.' } } }),
    ],
    relations: [
      { id: 'r1', from: 'oren', to: 'saltmere', label: 'rules' },
      { id: 'r2', from: 'mira', to: 'ashen', label: 'owes a debt to' },
      { id: 'r3', from: 'oren', to: 'ashen', label: 'secretly allied with' },
      { id: 'r4', from: 'sela', to: 'whisper', label: 'protects' },
      { id: 'r5', from: 'mira', to: 'sela', label: 'old friend of' },
      { id: 'r6', from: 'ashen', to: 'crown', label: 'hunts' },
      { id: 'r7', from: 'sump', to: 'saltmere', label: 'located in' },
      { id: 'r8', from: 'lantern', to: 'saltmere', label: 'located in' },
      { id: 'r9', from: 'ashen', to: 'sump', label: 'controls' },
      { id: 'r10', from: 'court', to: 'duchy', label: 'rules' },
      { id: 'r11', from: 'council', to: 'saltmere', label: 'rules' },
      { id: 'r12', from: 'oren', to: 'council', label: 'leads' },
      { id: 'r13', from: 'oren', to: 'court', label: 'member of' },
      { id: 'r14', from: 'saltmere', to: 'duchy', label: 'located in' },
      { id: 'r15', from: 'whisper', to: 'duchy', label: 'located in' },
      { id: 'r16', from: 'greyspine', to: 'duchy', label: 'located in' },
    ],
    maps: [{
      id: 'vaelmap', name: 'The Coast of Vael', image: mapSVG(), w: 1600, h: 1000, parentId: '', placeId: 'duchy',
      scale: { pxPerUnit: 2, unit: 'miles' },
      pins: [
        { id: 'p1', x: 720, y: 640, label: '', entryId: 'saltmere', submapId: '', color: '' },
        { id: 'p2', x: 430, y: 470, label: '', entryId: 'whisper', submapId: '', color: '' },
        { id: 'p3', x: 920, y: 300, label: '', entryId: 'greyspine', submapId: '', color: '' },
        { id: 'p4', x: 1000, y: 880, label: 'Wreck of the Ember Fleet', entryId: 'tides', submapId: '', color: '#ffffff' },
      ],
    }],
    events: [
      { id: 'ev1', title: 'The Night of Broken Tides', date: { year: 1187, month: 10, day: 13 }, desc: 'The Ember Kings’ fleet is lost with the @[Drowned Crown](crown).', entryIds: [] },
      { id: 'ev2', title: 'Oren Thale becomes High Warden', date: { year: 1201, month: 3, day: 1 }, desc: '@[High Warden Oren Thale](oren) takes control of @[Saltmere](saltmere).', entryIds: [] },
      { id: 'ev3', title: 'The Ashen Hand surfaces', date: { year: 1210, month: 6, day: 20 }, desc: 'The @[Ashen Hand](ashen) seize the Sump.', entryIds: [] },
    ],
    arcs: [{ id: 'arc1', name: 'Act I: Salt and Ash', desc: 'The party arrives in Saltmere and is drawn into the hunt for the Drowned Crown.', order: 0 }],
    sessions: [
      { id: 's1', arcId: 'arc1', number: 1, title: 'Storm at Saltmere', status: 'played', realDate: '', date: { year: 1214, month: 8, day: 3 },
        beats: [
          { id: 'b1', text: 'Shipwreck — the party washes up near @[Saltmere](saltmere)', done: true },
          { id: 'b2', text: 'Meet @[Captain Mira Vex](mira) at the Gull’s Lament', done: true },
          { id: 'b3', text: 'Ambush by @[Ashen Hand](ashen) thugs in the Sump', done: true },
        ], notes: '', recap: 'The party survived the wreck, befriended Mira and fought off Ashen Hand thugs.' },
      { id: 's2', arcId: 'arc1', number: 2, title: 'Into the Whisperwood', status: 'planned', realDate: '', date: { year: 1214, month: 8, day: 6 },
        beats: [
          { id: 'b4', text: 'Mira asks the party to find @[Sela of the Thorn](sela)', done: true },
          { id: 'b5', text: 'Travel to @[Whisperwood](whisper) — use the Measure tool for travel time', done: false },
          { id: 'b6', text: 'Encounter: a wounded @[Thornback](thornback)', done: false },
          { id: 'b7', text: 'Sela reveals a clue about @[Drowned Crown](crown)', done: false },
        ], notes: '**Secret:** Sela knows where the Ember fleet sank.', recap: '' },
    ],
    quests: [
      { id: 'q1', title: 'The Drowned Crown', status: 'active', giver: '@[Captain Mira Vex](mira)', reward: 'A share of the Ember treasure', summary: 'Find the lost crown before @[Ashen Hand](ashen) gets it.',
        desc: 'The crown sank with the Ember fleet. @[Sela of the Thorn](sela) may know where.', created: Date.now(), updated: Date.now(),
        objectives: [{ id: 'o1', text: 'Meet @[Captain Mira Vex](mira)', done: true }, { id: 'o2', text: 'Find @[Sela of the Thorn](sela) in the @[Whisperwood](whisper)', done: false }, { id: 'o3', text: 'Locate the wreck of the Ember fleet', done: false }] },
      { id: 'q2', title: 'Rats in the Sump', status: 'rumoured', giver: '', reward: '50 gp', summary: 'Dock workers whisper about something big under @[Saltmere](saltmere).', desc: '', created: Date.now(), updated: Date.now(), objectives: [] },
    ],
    tables: [{ id: 't1', name: 'Saltmere street encounters', rows: [{ w: 3, text: '1d4 drunk sailors looking for a fight' }, { w: 2, text: 'A pickpocket from the Ashen Hand' }, { w: 2, text: 'A street preacher warning of the drowned king' }, { w: 1, text: 'The Warden’s guards demanding papers' }, { w: 1, text: 'A gull steals something shiny' }] }],
    party: [{ id: 'pc1', name: 'Thorin', ac: '18', hp: '34', init: 0, pp: '12' }, { id: 'pc2', name: 'Lyra', ac: '14', hp: '24', init: 3, pp: '15' }, { id: 'pc3', name: 'Pip', ac: '15', hp: '22', init: 4, pp: '14' }],
    journals: [
      { id: 'j1', title: 'A Brief History of Vael', category: 'History', created: Date.now(), updated: Date.now(),
        body: '# The Ember Kings\nFor four centuries the Ember Kings ruled from the @[The Greyspine](greyspine).\n\n# The Fall\nAll of it ended on the @[Night of Broken Tides](tides).' },
    ],
    calendar: {
      months: [
        { name: 'Frostwane', days: 30 }, { name: 'Thawmoon', days: 30 }, { name: 'Seedtide', days: 30 },
        { name: 'Bloomrise', days: 30 }, { name: 'Highsun', days: 30 }, { name: 'Emberfall', days: 30 },
        { name: 'Goldleaf', days: 30 }, { name: 'Harvestend', days: 30 }, { name: 'Mistveil', days: 30 },
        { name: 'Duskmarch', days: 30 }, { name: 'Longnight', days: 30 }, { name: 'Deepwinter', days: 30 },
      ],
      weekdays: ['Sunday', 'Moonday', 'Tideday', 'Windsday', 'Thunderday', 'Fireday', 'Starday'],
      eras: [{ name: 'Age of Embers', abbr: 'AE', start: 1 }, { name: 'The Drowned Years', abbr: 'DY', start: 1188 }],
      current: { year: 1214, month: 8, day: 6 },
    },
    settings: { speeds: { foot: 24, horse: 40, wagon: 16, ship: 72 }, speedUnit: 'mi' },
  };
  // who lives where
  const ent = id => out.entries.find(x => x.id === id);
  ent('duchy').cultures = [{ id: 'vaelish', share: 85 }, { id: 'thornkin', share: 5 }];
  ent('saltmere').cultures = [{ id: 'saltfolk', share: 70 }, { id: 'vaelish', share: 30 }];
  ent('whisper').cultures = [{ id: 'thornkin', share: 90 }, { id: 'vaelish', share: 10 }];
  return out;
}
