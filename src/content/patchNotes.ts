/**
 * Player-facing patch notes. Newest entry first.
 * Future updates prepend a new object here; the Patch Notes screen reads this list as-is.
 */

export interface PatchNote {
  /** Stable id. Do not reuse. */
  id: string;
  /** Release name shown as the heading. */
  label: string;
  /** Version or build stamp, kept in step with the title-screen build line. */
  version: string;
  /** UTC calendar date, `YYYY-MM-DD`. */
  date: string;
  /** Short player-facing bullets. */
  notes: readonly string[];
}

/** Package version this chronicle currently describes. */
export const PATCH_NOTES_VERSION = '0.4.6';

export const PATCH_NOTES: readonly PatchNote[] = [
  {
    id: 'wide-portrait-hud-edge',
    label: 'Wide Phone HUD',
    version: 'v0.4.6',
    date: '2026-12-31',
    notes: [
      'Menu, maps, the lock, the hotbar, and the attack button stay on the right edge of a wide portrait or foldable screen.',
      'A layout saved on a narrower phone stretches onto the screen you are holding now, instead of leaving an empty strip on the right.',
      'Unlock the layout to drag Sit anywhere on the screen, and to move the minimap. Reset puts both back.',
      'The first-walk tip shows its full last line, and it stays clear of the quest tracker.',
      'On a wide portrait phone the action buttons stay in a readable grid above the movement pad, and the skill wheel stays on the right edge.',
    ],
  },
  {
    id: 'responsive-hud-reset',
    label: 'Phone HUD Reset',
    version: 'v0.4.5',
    date: '2026-12-31',
    notes: [
      'Reset puts the play HUD back on the edges of the screen you are holding, including a closed foldable, an open inner screen, and landscape.',
      'Turning the phone or opening a foldable no longer leaves Menu, maps, Sit, and the action buttons sitting over the middle of the room.',
      'Phone buttons stay at a compact 44-pixel size, and the action row, quest line, map buttons, and first-walk tip sit in the margin around an interior room.',
      'A layout you dragged on one screen shape stays with that shape, so a portrait tweak does not follow you into landscape.',
    ],
  },
  {
    id: 'maps-session-reset',
    label: 'Maps Reopen',
    version: 'v0.4.4',
    date: '2026-12-31',
    notes: [
      'Closing Maps and opening it again shows the zone you are standing in, including an inn or other interior and the parent place above it.',
      'Switching between Zone and World while Maps stays open still keeps that choice until you close the sheet.',
    ],
  },
  {
    id: 'interior-camera',
    label: 'Interior Camera',
    version: 'v0.4.3',
    date: '2026-12-30',
    notes: [
      'Inside a building the camera stays with you. A room that fits sits in the middle of the screen, and a closer zoom follows you without sliding the room off one side.',
      'Walking into or out of a shop snaps the view to that map, so a phone, a tablet, and a desktop all keep the room and the hero framed.',
    ],
  },
  {
    id: 'class-identity-and-help',
    label: 'Class Identity and Help',
    version: 'v0.4.2',
    date: '2026-12-30',
    notes: [
      'Pure damage classes still finish a same-level common fight quickly. Healers and hybrids hit harder when they fill the bar with damage arts, and a defensive bar still ends the fight in a readable time.',
      'A rogue fighting alone can cut from the front for the full knife, and later knives keep their level weight. Behind, sneak, evade, or a stun adds a flank bonus.',
      'Charm holds a regular foe at or below your level. Named foes and bosses refuse it, and a warning comes when the hold is about to break.',
      'Wizards recover mana faster between fights, and berserker rage costs match the numbers on the ability list.',
      'Hoffender south guild doors, the Graymoor smith annex exit, and Eldenmoor gate 2 stay clear to walk.',
      'Help lives in the Menu as four short cards. The ? mark stays off the HUD until Settings asks for it, and then that mark can be moved with the other windows.',
      'The Help cards scroll above Return to the title, and the first-walk hint stays off Menu and the action buttons on a short landscape phone.',
    ],
  },
  {
    id: 'balance-and-bridges',
    label: 'Steel, Spells, and Streets',
    version: 'v0.4.1',
    date: '2026-12-29',
    notes: [
      'Mid and late weapons hit harder, and trained abilities from the middle levels onward land with real weight and shorter waits.',
      'Common creatures above the early camps carry less health, so a geared solo fight stays short. Named and rare foes still take a real stand.',
      'A rogue can cut from the front when the angle is poor, and sneak, sap, evade, or a stun still open a full backstab.',
      'Enchanters, druids, and shamans spend less mana on their damage spells, and berserker rage costs match the numbers on the ability list.',
      'Hoffender, Thornhaven, Brightforge, and Grokthul Hold keep their rampart and watch walks. Other towns lose the extra wooden skybridges and roof ladders.',
      'Hall, house, and rented-room doors set you down on clear ground. Eldenmoor and Zasar gates stay walkable, and Syla in Zasar sells a full shelf.',
      'A wool bandage restores health and spends a wrap, even if the last cloth is still settling.',
      'The ability book shows one icon per row. Dialogue, shops, and the onboarding hint stay clear of the vitals, help mark, and short landscape edges.',
    ],
  },
  {
    id: 'loot-and-itemization',
    label: 'Loot and Itemization',
    version: 'v0.4.0',
    date: '2026-12-29',
    notes: [
      'Common creatures now sometimes drop gear that fits their level, so colored finds and class procs show up on ordinary hunts.',
      'Named and rare foes carry two or three gear pieces, with a common drop, a less common drop, and a rarer chase piece.',
      'Holding a siege breach can pay a piece of gear on top of copper, experience, and a trail ration.',
      'Town-edge copies of tougher creatures keep starter loot, so high-level named gear does not leak beside the gate.',
      'Bows, fist weapons, lanterns, rings, and charms now climb with you from the first camps to the late holds.',
      'Hands, legs, feet, and off-hand pieces drop from named camps, including a scale guard sold in Zasar.',
      'Eldenmoor, Grokthul Hold, Bramblebrook, Illindral, and Rotmaw sell starter and mid-tier arms that fit each city.',
      'Charts for The Mist Peak, The Waystation, Eldenmoor Outskirts, Mistwood Road, The Ashen Fields, The Broken Hold, and Cinder Rest can be bought.',
      'The character sheet has Ring and Charm slots. Older heroes load with those slots empty.',
      'Plate, chain, leather, cloth, and scale each carry their own modest stats, not armor class alone.',
      'A named foe that withholds gear five times in a row yields a piece on the next kill.',
      'Named foes return in about eight to twelve minutes, and rare foes in about fifteen to twenty-five. Common creatures still take five to eight.',
    ],
  },
  {
    id: 'walkways-and-doors',
    label: 'Walkways and Doors',
    version: 'v0.3.2',
    date: '2026-12-29',
    notes: [
      'You can walk under rooftop skybridges, catwalks, and gate ramparts. The street stays open, and the deck still carries anyone on the high path.',
      'Ladders and roof stairs still take you up and down. A wall watch can cross a gate walk without dropping into the road.',
      'Standing in a doorway no longer hides your body behind the door. Shop, hall, house, and street doors keep the hero in front of the frame.',
    ],
  },
  {
    id: 'town-walkthrough',
    label: 'Town Doors and HUD',
    version: 'v0.3.1',
    date: '2026-12-29',
    notes: [
      'Town house doors open from the inside, so you can walk back out to the street you entered from.',
      'Named halls in Brightforge, Eldenmoor, Grokthul Hold, and Bramblebrook set you down in front of their own doors.',
      'High-elf windows keep dark ink on pale sheets, and the play HUD keeps light letters on its dark panels.',
      'The quest tracker shows the current objective once. Extra tasks still open in the list under the bar.',
      'The first pelt sale hint names the local shop, not Brenna, when you are outside Hoffender.',
    ],
  },
  {
    id: 'siege-breaches',
    label: 'Siege Breaches',
    version: 'v0.3.0',
    date: '2026-12-29',
    notes: [
      'Walled cities can suffer a siege breach. Raiders split a stretch of curtain wall, and the gap stays open until the wave is driven off.',
      'Guards rally to the broken wall. You can fight in the gap from the street, shoot from the ramparts, or slip along the roofs to flank the raiders.',
      'A short banner announces the breach without stopping your walk, and the minimap and zone map mark the broken wall.',
      'When the wave is beaten, the watch seals the wall. Anyone standing in the gap is set on the nearest open ground.',
      'Breach pay, kill experience, and quest credit go to a hero who actually fought, or whose pet did.',
      'Distant guard fights stay out of the combat log, so the lines stay with you, your pet, and nearby steel.',
      'The target ring sits on the ground: the far arc fades behind the foe, and the near arc wraps the feet.',
      'Loot, rare-find, and fall sounds now play from packed effects, with no missing audio.',
      'Experience text sits on a dark pill so it stays readable on Hoffender snow.',
      'A round minimap sits clear of the D-pad on a phone held upright.',
      'An uncharted map shows a short buy-a-chart hint and a faint outline instead of a blank tan sheet.',
      'Townsfolk speech bubbles stagger so two nearby lines do not cover each other.',
      'Level-up and reward notices stay in a slim banner and leave the hero and the walk controls free.',
    ],
  },
  {
    id: 'phone-hud-clear',
    label: 'Clear Phone HUD',
    version: 'v0.2.1',
    date: '2026-12-29',
    notes: [
      'On a phone, the maps, bags, and abilities buttons stay off the nameplate, health bar, and quest tracker.',
      'The Day and Night clock sits fully inside the nameplate, with the phase and hour readable.',
      'Sit, food, and torch stay inset from the right edge of a narrow phone screen.',
      'A rooftop cache that holds more than one trail ration now says trail rations.',
    ],
  },
  {
    id: 'rooftop-shortcuts',
    label: 'Rooftop Shortcuts',
    version: 'v0.2.0',
    date: '2026-12-28',
    notes: [
      'Walled cities now have walkable rooftops. Climb a ladder, follow the plank ridge, and cross a district above the street.',
      'Wooden catwalks and short stair ramps join nearby roofs to the ramparts, so a wall walk can lead onto a roof and back again.',
      'Each roof shortcut and wall walk keeps one inner ladder, set by an alley, cache, or lookout rather than paired beside every door.',
      'Short climbs onto a rampart use weathered timber steps, and the remaining ladders match the city wall wood.',
      'A few roofs hide caches and vantage posts. Walk the high path for a quiet look over the yards, or a small stash if you find the crate.',
      'After dark you can slip around a closed gate by the roofs and wall walks, including a ladder down outside the curtain.',
      'Ground creatures cannot bite you while you stand on a roof or catwalk. Drop back to the street before you pick a fight.',
      'Zone maps mark the new roof walks, ladders, and caches so the high paths stay readable.',
      'Building doors near a city edge no longer treat the street outside as a border crossing. Walking south from Linden Goods stays on the plaza.',
    ],
  },
  {
    id: 'steady-hands',
    label: 'Steady Hands',
    version: 'v0.1.37',
    date: '2026-12-28',
    notes: [
      'Playing no longer highlights HUD text, bags, gear, menus, or other game chrome by accident.',
      'Taps on a phone no longer flash a selection or callout on buttons, slots, and panels.',
      'Name fields, quantity boxes, search, bug reports, and other text boxes can still be selected and edited.',
      'A full day now lasts 90 real minutes: about 1 hour of daylight, then 30 minutes of night. City gates close from 21:00 to 05:00.',
    ],
  },
  {
    id: 'day-night-gates',
    label: 'Day, Night, and City Gates',
    version: 'v0.1.36',
    date: '2026-12-28',
    notes: [
      'A 24-hour clock runs over the world, with Dawn, Day, Dusk, and Night on the HUD.',
      'Older heroes wake at noon. The clock is saved with the rest of the hero.',
      'Dusk and dawn wash the streets in warm amber. Night is a deep blue that still leaves walls, doors, and people readable.',
      'City braziers, gate lamps, rampart torches, and house windows light after dusk.',
      'Town guards keep the streets and open gates by day, then tighten the gatehouse and rampart watch after dark.',
      'Main city gates close at night and open again at dawn. Barred gates stop hostile creatures from walking in.',
      'A gatekeeper will let you through a closed gate, and every walled city has a marked postern so you are never locked out or trapped inside.',
      'Torches stand at gates, ramparts, crossroads, and camps across the zones, each with a warm pool of light after dusk.',
      'A Torch slot sits with your worn gear. New heroes start with torches, older heroes receive a starter stack, and general merchants sell more.',
      'Equip a torch to carry its light, or plant one on the ground and pick it back up. Planted lights are saved with the hero.',
    ],
  },
  {
    id: 'patch-notes',
    label: 'Patch Notes',
    version: 'v0.1.35',
    date: '2026-12-24',
    notes: [
      'The title screen now has a Patch Notes option.',
      'The latest update sits at the top. Older updates stay below it, newest first, so you can still read earlier features after a newer patch ships.',
      'Each entry shows its release name, version, date, and a short list of what changed.',
    ],
  },
  {
    id: 'rampart-watch',
    label: 'Rampart Watch',
    version: 'v0.1.34',
    date: '2026-12-23',
    notes: [
      'Climbing down a city ladder now lands on walkable ground. Interact, or walking onto a ladder, works from the rampart edge.',
      'Hoffender’s west rampart, including the bastion jog, is continuous, and every reachable walk can path back to a descent ladder.',
      'Hostile packs start outside gate-guard and wall-archer range. The opening raid still begins at the city gate.',
      'A chase no longer drops the moment you step through a city gate. Guards and wall archers still fight creatures that reach the gate.',
      'North-south walls show a plank walk between parapet rails. East and west ladders lean from the street up onto the rampart.',
      'The camera shakes on your own critical hits, not when a guard or wall archer strikes a creature.',
    ],
  },
  {
    id: 'city-ramparts',
    label: 'City Ramparts',
    version: 'v0.1.33',
    date: '2026-12-23',
    notes: [
      'Leftover one-tile house doors in the walled cities are wider, and those houses can be entered.',
      'City walls now have walkable ramparts, inner ladders, patrolling wall guards, and wall archers who shoot over the parapets.',
      'Ground melee cannot hit you, a guard, or an archer standing on a rampart. Archers can still shoot down at nearby threats.',
      'Climbing a ladder puts you on the raised walkway above the front wall face.',
    ],
  },
  {
    id: 'walled-cities',
    label: 'Walled Cities',
    version: 'v0.1.32',
    date: '2026-12-22',
    notes: [
      'All 31 walled cities were redrawn with cultural walls, bastions, offset streets, and street props.',
      'City curtains run straight, with chamfered corners, projecting bastions, and matching gate towers.',
      'Roads, shorelines, and terrain patches use rounded outer corners. Collision stays on the tile grid.',
      'Short houses, including Frostfang timber houses, keep taller front faces and doorways a hero can walk through.',
      'The Maps panel colors wall, tower, roof, cobble, and shore tiles, and town charts cover the redesigned walls.',
      'The title screen opens from Hoffender first. The other zones finish loading before Play or New Character enters the world.',
    ],
  },
  {
    id: 'maps-atlas',
    label: 'Maps and World Atlas',
    version: 'v0.1.31',
    date: '2026-12-22',
    notes: [
      'Maps opens on the zone you are standing in.',
      'The World Map is a hand-inked parchment atlas with one mark per outdoor zone, so land roads and sea routes stay readable.',
      'Uncharted ground is fogged. Walking reveals the ground under you. Buying a chart clears that chart at once.',
      'Walking into a zone, or buying its chart, reveals that zone on the World Map. A route draws only when both ends are discovered.',
      'Regular Mode veils undiscovered regions. Easy Mode shows unlabeled gray marks on the full continents.',
      'Older heroes still load. The current ground, the bind ground, and every owned chart are revealed.',
    ],
  },
  {
    id: 'camp-and-roads',
    label: 'Camp Board and Zone Roads',
    version: 'v0.1.30',
    date: '2026-12-21',
    notes: [
      'Land borders now round-trip. Walking east from Bramblebrook enters Canipure, and walking west returns to Bramblebrook.',
      'Edge, pass, and door crossings keep your place along the road instead of snapping you to a fixed landing.',
      'Menu → Camp opens short camp runs, daily bounties, offline pet and hireling jobs capped at eight hours, and an auction.',
      'A Welcome back sheet appears only when a sale or a job actually finished. Older heroes still load.',
    ],
  },
  {
    id: 'tracker-and-layouts',
    label: 'Tracker and Layout Fixes',
    version: 'v0.1.29',
    date: '2026-12-16',
    notes: [
      'The quest tracker stays clear of the lock, the help button, and Menu on small screens, closed or open.',
      'The Easy Mode quest arrow is a shaft with one tip.',
      'Bug report results stay on screen while the note field is focused.',
      'Character Select keeps previous and next on screen, and Next can reach a fifth hero.',
      'A trainer of another class does not speak, open a shop, or write a log line.',
    ],
  },
  {
    id: 'character-select-fixes',
    label: 'Character Select and Opening Fixes',
    version: 'v0.1.28',
    date: '2026-12-15',
    notes: [
      'The selected hero stands on a pedestal, and the backdrop follows the race.',
      'On a phone and an iPad the hero list scrolls, and Enter, Create, Rename, Delete, and Back stay on screen.',
      'Rogue Sneak fades the hero and shows a countdown. An attack breaks it. Sap works from sneak.',
      'The quest arrow, character select, and the opening raid were corrected after the Fun Build.',
    ],
  },
  {
    id: 'build-number',
    label: 'Build Number',
    version: 'v0.1.27',
    date: '2026-12-15',
    notes: [
      'Settings shows the build stamp: version, short git mark, and date.',
      'You can keep that stamp on screen while you play.',
    ],
  },
  {
    id: 'gnoll-raids',
    label: 'Gnoll Opening Raids',
    version: 'v0.1.26',
    date: '2026-12-15',
    notes: [
      'Brightforge, Grokthul Hold, and Bramblebrook now open against gnolls instead of bandits.',
      'The gnoll is original pixel art, with idle and walk frames in every facing.',
      'A raid left unfinished still finishes once, and those three cities come back as gnolls.',
    ],
  },
  {
    id: 'fun-build',
    label: 'Fun Build',
    version: 'v0.1.25',
    date: '2026-12-15',
    notes: [
      'Hits flash, knock the sprite back, and float the damage. Critical hits use a larger gold number and a short screen shake.',
      'A kill pops a burst, dropped loot bobs, and coins fly to the hero.',
      'Each class has a signature level-1 move that glows on the hotbar.',
      'New characters fight at their home city’s gate. Clearing the raid grants a level and a green class weapon. Older heroes skip the raid.',
      'A quest tracker says what to do next. Leaving mid-raid keeps the raiders you already killed.',
    ],
  },
  {
    id: 'elf-facing',
    label: 'Elf Walk Facing',
    version: 'v0.1.24',
    date: '2026-12-15',
    notes: [
      'Elf ears and slung bows trail behind the head on east walk frames, so rangers and elves face the way they walk.',
    ],
  },
  {
    id: 'build-2',
    label: 'Build 2',
    version: 'v0.1.23',
    date: '2026-12-14',
    notes: [
      'The HUD respects the phone safe area, including the unfolded Surface Duo.',
      'Place names follow you, and wayfinding marks the road you are on.',
      'Merchants can barter. The barter sheet fits a phone in portrait and landscape.',
      'Journal, settings, and the barter sheet were fitted to small screens. Older heroes still load.',
    ],
  },
  {
    id: 'build-1',
    label: 'Build 1',
    version: 'v0.1.22',
    date: '2026-12-08',
    notes: [
      'The Quest Journal uses player-facing copy, with active and completed sections.',
      'Pet, action, and hotbar buttons wrap on a narrow window and sit in one row when the window is wide.',
      'Game master mode is a Settings switch behind a password. Turning it off restores the real hero.',
      'Town gates are safer: within 22 tiles of an outdoor town, no spawn is level 6 or higher.',
      'Deer, stags, elk, hares, and the other harmless animals never aggro, and they fight back only after they are hit.',
      'Button labels stay inside their controls on small screens, and the iOS keyboard opens for the game master password.',
    ],
  },
  {
    id: 'inventory-and-phone',
    label: 'Inventory and Phone HUD',
    version: 'v0.1.21',
    date: '2026-12-08',
    notes: [
      'Character and Bags open as separate windows and can stay open together, including with a merchant.',
      'Tapping an item opens a small popover with Equip, Use, or Unequip. The windows follow the option A inventory layout.',
      'Female heroes have a silhouette you can read on a phone.',
      'The menu button stays tappable on short portrait screens, and the unfolded portrait menu sits below the safe area.',
      'Inventory stays clear of the menu and map buttons. Close buttons stay out of the Surface Duo’s dead corner.',
      'Pets take Attack, Back off, Stay, and Follow. Stick and D-pad stay on this device.',
      'Tap a target again after one second to clear it.',
    ],
  },
  {
    id: 'names-journal-gear',
    label: 'Names, Journal, and Gear',
    version: 'v0.1.20',
    date: '2026-12-08',
    notes: [
      'Heroes have names, with validation, a random name, and rename from Character Select.',
      'Every NPC has a reply that answers what they just said.',
      'The quest journal is split, and any active quest can be abandoned.',
      'The pack and merchant lists show a full gear panel.',
      'Pets mend out of combat, faster while you sit.',
      'Camera zoom stays across zones, interiors, and reloads.',
      'Outdoor zone lines sit on the open road, and arriving no longer bounces you back.',
      'The Saltmere and Valdoria crossing was restored after the coastline merge.',
    ],
  },
  {
    id: 'sea-and-swim',
    label: 'Swimming and Sea Travel',
    version: 'v0.1.19',
    date: '2026-12-08',
    notes: [
      'Heroes and pets can swim rivers, lakes, and coastal shallows. Deep ocean still needs a ferry or a charter.',
      'Swimming is slower than walking. Sitting and combat are refused in the water. A pet follows you in and will not strike until it is back on land.',
      'Every sea coast has a stable curved shore.',
      'Harbor masters keep a destination list. Scheduled ferries stay free. Other coastal boats are chartered for coin, priced by sea-chart distance.',
      'A crossing plays a short ship-and-chart scene, and a tap comes ashore.',
    ],
  },
  {
    id: 'audio-and-music',
    label: 'Audio and Music',
    version: 'v0.1.18',
    date: '2026-12-08',
    notes: [
      'Sound effects and ambience play after the first tap, click, or key press.',
      'Settings has Master, SFX, Ambience, and Music sliders, plus mute. Those prefs stay on this device.',
      'Town, wilderness, combat, and dungeon music crossfade by place. Combat music holds for a few seconds after the fight.',
      'Ambience uses field recordings: town square, hearth, wilds, dungeon, and shore.',
    ],
  },
  {
    id: 'combat-qol',
    label: 'Combat and HUD Comfort',
    version: 'v0.1.17',
    date: '2026-12-02',
    notes: [
      'The default HUD fits each screen, and an unlock padlock stays on top.',
      'HUD windows scale on narrow screens. Wide screens fill by default.',
      'Berserker rage carries between fights, then decays after two minutes out of combat.',
      'Gray-con creatures no longer aggro or assist on sight. You can still hit them.',
      'Auto-attack turns off when the current target dies, unless you turn that option off.',
      'An optional DPS meter can sit with the other HUD windows.',
      'Merchant sell rows have a quantity control. The combat log keeps the newest lines when you are already at the bottom.',
    ],
  },
  {
    id: 'vescara',
    label: 'Vescara',
    version: 'v0.1.16',
    date: '2026-12-01',
    notes: [
      'Vescara is open across the Sundering Sea. Ferries run from Saltmere and Eldenmoor to Sunder Landing.',
      'Zasarizians are playable. They wake in Zasar and may walk Warrior, Berserker, Shaman, Cleric, and Warden.',
      'The road climbs Scalebreak, Sunder Landing, the Dread March, and Morzul. King Vaelen the Undying sits the throne.',
      'The title, roster, HUD, and menus use carved dark stone, iron edges, and amber highlights.',
      'One device keeps up to eight heroes. An older single-character save becomes the first roster slot.',
    ],
  },
  {
    id: 'vaelmoor',
    label: 'Vaelmoor',
    version: 'v0.1.15',
    date: '2026-12-01',
    notes: [
      'Vaelmoor is open north of Eldenmoor. Dark elves start in Illindral. Trolls start in Rotmaw.',
      'The road runs Eldenmoor Outskirts, Mistwood Road, Ashen Fields, Kharn Dolum, Illindral, and Gloomreach Fens.',
      'Level 1 spells and drills start learned. Later ones are still bought from trainers.',
      'A targeted foe wears a glowing ring. Bows shoot, and the attack button reads Shot.',
      'Stick, D-pad, and sound live in Settings. Every playable body can crouch, sit, fall, and lie dead.',
    ],
  },
  {
    id: 'southern-maerthun',
    label: 'Southern Maerthun',
    version: 'v0.1.14',
    date: '2026-11-29',
    notes: [
      'Ashdeep and Veilspire are dwarf cities. The Deeproad mine joins them to Brightforge.',
      'Bramblebrook is the halfling town. Halflings are playable and wake on the green.',
      'Saltmere Castle is held by Lady Maren Saltmere. The Ogre Badlands are held by the hostile Zorvath clan.',
      'Every starting gate has level 1–5 quarry just outside it. Leveling roads no longer jump from a level-10 zone into only a level-30 zone.',
      'Passive wildlife shows as green in the target window. Named and rare bosses spawn once, at their lair.',
      'The HUD Menu opens Journal, Spells or Abilities, Settings, Character Select, and Log Out.',
    ],
  },
  {
    id: 'towns-and-humans',
    label: 'Towns and Valdorian Humans',
    version: 'v0.1.13',
    date: '2026-11-24',
    notes: [
      'Towns are dressed with race-styled buildings, streets, props, and named wanderers.',
      'Valdorian humans are playable and start in Thornhaven. They may walk any class except Shaman, Enchanter, and Warden.',
      'King Aldric’s starter work is on the south road east of Thornhaven.',
      'Every visible town door opens a furnished room. Interior cameras fill an iPad instead of sitting in a phone-sized corner.',
      'Settings can restyle the windows, with a default theme for each race.',
      'Eldenweald hostiles stand on the north trail.',
    ],
  },
  {
    id: 'hud-journal',
    label: 'Journal, Spells, and Settings',
    version: 'v0.1.12',
    date: '2026-11-17',
    notes: [
      'Journal, Spells or Abilities, and Settings sit on the HUD menu so the combat buttons stay clear.',
    ],
  },
  {
    id: 'phase-2',
    label: 'Wood Elves, Ogres, and Ironhollow',
    version: 'v0.1.11',
    date: '2026-11-17',
    notes: [
      'Wood elves start in Canipure and may walk Warden, Rogue, Druid, and Ranger.',
      'Grokthul ogres start in Grokthul Hold and may walk Warrior, Shaman, and Berserker.',
      'Ironhollow Keep, held by Lord Edric Hollen for King Aldric Valdor, is the level 18–28 road east of Blackpine.',
      'Each culture has its own buildings: timber halls, white elven stone, living trunks, dwarf rock, hide tents, and snow longhouses.',
    ],
  },
  {
    id: 'brightforge-wyrmrest',
    label: 'Brightforge and Wyrmrest',
    version: 'v0.1.10',
    date: '2026-11-17',
    notes: [
      'Dwarves start in Brightforge, hold of the Lightbrune clan. Classes are Warrior, Cleric, Paladin, Rogue, and Berserker.',
      'The golden trade ship leaves Valdoria’s east dock and lands at Eldenmoor.',
      'Wyrmrest is the northern castle. The road climbs Ashfall Moors, the Scalded Vale, and the Wyrmrest Spires to level 50.',
      'Every class can buy new drills through level 50. Nothing is learned by leveling alone.',
    ],
  },
  {
    id: 'hud-resize',
    label: 'Resizable HUD',
    version: 'v0.1.9',
    date: '2026-11-17',
    notes: [
      'HUD windows and panels can be resized and fitted to the phone.',
    ],
  },
  {
    id: 'eldenmoor',
    label: 'Eldenmoor and the Black Ice',
    version: 'v0.1.8',
    date: '2026-11-17',
    notes: [
      'High elves are playable and start in Eldenmoor. They may walk Wizard, Cleric, Enchanter, Paladin, or Magician.',
      'Each elven class has a hall. Spells are bought from the trainer.',
      'The road south and the Black Ice are open, with a level cap of 30.',
    ],
  },
  {
    id: 'frostfang',
    label: 'Frostfang Reach',
    version: 'v0.1.7',
    date: '2026-11-15',
    notes: [
      'The north road of the Frostmere Wilds opens into Frostfang Reach, the level 10–20 highlands.',
      'Hearthpass, Broken Fangs, Tarn of Shards, and The Fang hold highland wolves, ogres, frost trolls, and named foes.',
      'Kara Holm sells rations, a ridge axe, hardened leather, and charts, and she can bind you at the fire.',
    ],
  },
  {
    id: 'hud-target-pet',
    label: 'Target Window and Pet Panel',
    version: 'v0.1.6',
    date: '2026-11-03',
    notes: [
      'The HUD has a target window, a pet panel, and a locked layout you can drag after unlocking.',
    ],
  },
  {
    id: 'xp-hotbars',
    label: 'Experience and Hotbars',
    version: 'v0.1.5',
    date: '2026-11-03',
    notes: [
      'The experience bar shows progress through level 25.',
      'Sitting restores health. Two hotbar styles are available.',
      'Guild trainers sell the later drills. Leveling does not grant them.',
    ],
  },
  {
    id: 'frostmere-wilds',
    label: 'Frostmere Wilds',
    version: 'v0.1.4',
    date: '2026-11-03',
    notes: [
      'The Frostmere Wilds around Hoffender are a larger map, with interiors, trees, rocks, and bushes drawn as sprites.',
      'Wolf and chart cases from the first wilds pass were corrected.',
    ],
  },
  {
    id: 'worn-gear',
    label: 'Worn Gear, Halls, and Bags',
    version: 'v0.1.3',
    date: '2026-11-03',
    notes: [
      'Worn armor, helms, gloves, boots, and the weapon in hand are drawn on the hero.',
      'Guild halls open. Bags, charts, and longer camps are in.',
    ],
  },
  {
    id: 'hoffender-enlarged',
    label: 'Hoffender Enlarged',
    version: 'v0.1.2',
    date: '2026-10-31',
    notes: [
      'Hoffender was enlarged, and the Frostmere pass was filled out.',
    ],
  },
  {
    id: 'jarl-freya',
    label: 'Jarl Freya and the Frostmere Wilds',
    version: 'v0.1.1',
    date: '2026-10-30',
    notes: [
      'The wilds outside Hoffender’s gate are named the Frostmere Wilds.',
      'Jarl Freya Halvarddottir rules Hoffender from the mead hall.',
    ],
  },
  {
    id: 'hoffender-m1',
    label: 'Hoffender',
    version: 'v0.1.0',
    date: '2026-10-30',
    notes: [
      'The first playable hold: walk Hoffender, talk, trade, and fight wolves on a phone.',
      'Touch movement, tap to target, auto-attack, and Kick. The palisade is safe. Wolves assist nearby kin.',
      'Brenna buys pelts. If you fall, you wake in the Frosthearth Inn yard. Gear stays with you.',
    ],
  },
];

const MONTHS = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec'] as const;

export function latestPatchNote(notes: readonly PatchNote[] = PATCH_NOTES): PatchNote {
  const latest = notes[0];
  if (!latest) throw new Error('patch notes are empty');
  return latest;
}

export function formatPatchDate(iso: string): string {
  const match = /^(\d{4})-(\d{2})-(\d{2})$/.exec(iso);
  if (!match) return iso;
  const year = Number(match[1]);
  const month = Number(match[2]);
  const day = Number(match[3]);
  const name = MONTHS[month - 1];
  if (!name || day < 1 || day > 31) return iso;
  return `${name} ${day}, ${year}`;
}

export function patchNotesAreNewestFirst(notes: readonly PatchNote[] = PATCH_NOTES): boolean {
  for (let i = 1; i < notes.length; i += 1) {
    const newer = notes[i - 1];
    const older = notes[i];
    if (!newer || !older) return false;
    if (newer.date < older.date) return false;
  }
  return true;
}

/** `v0.1.35` → `[0, 1, 35]`. */
export function parsePatchVersion(version: string): [number, number, number] | null {
  const match = /^v(\d+)\.(\d+)\.(\d+)$/.exec(version.trim());
  if (!match) return null;
  return [Number(match[1]), Number(match[2]), Number(match[3])];
}

export function comparePatchVersions(left: string, right: string): number {
  const a = parsePatchVersion(left);
  const b = parsePatchVersion(right);
  if (!a || !b) return 0;
  for (let i = 0; i < 3; i += 1) {
    if (a[i] !== b[i]) return a[i]! - b[i]!;
  }
  return 0;
}

/** Newest entry first, each version unique and strictly newer than the one below it. */
export function patchVersionsAreUniqueDescending(notes: readonly PatchNote[] = PATCH_NOTES): boolean {
  const seen = new Set<string>();
  for (let i = 0; i < notes.length; i += 1) {
    const note = notes[i];
    if (!note || !parsePatchVersion(note.version) || seen.has(note.version)) return false;
    seen.add(note.version);
    const older = notes[i + 1];
    if (older && comparePatchVersions(note.version, older.version) <= 0) return false;
  }
  return notes.length > 0;
}
