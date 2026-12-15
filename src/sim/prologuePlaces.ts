/**
 * Hand-picked gates and dens for the ten home cities.
 * Tiles were read off the parsed v28 maps. The maps themselves are not edited.
 * A blocked tile falls back to the old ring search in prologue.ts.
 */

export interface PrologueTile {
  tx: number;
  ty: number;
}

export interface ProloguePlace {
  zoneId: string;
  raceId: string;
  /** Walkable tile just outside the city, where the raiders stand. */
  gate: PrologueTile;
  /** Open tile beside the gate. The guard spawns here. */
  guard: PrologueTile;
  /** Open tile in the nearby wilds, on the path the directions describe. */
  den: PrologueTile;
  raiderId: string;
  denId: string;
  raiderSprite: string;
  denSprite: string;
  guardSprite: string;
  /** Tracker line while the raid is up. */
  raidTitle: string;
  /** What a guide says if you ask during the raid. */
  raidAsk: string;
  /** Log line when the pack arrives. */
  raidCall: string;
  /** What a guide says once the den quest is up. */
  directions: string;
  questName: string;
  objective: string;
  description: string;
  giver: string;
  /** Log line when the raid breaks. */
  doneLine: string;
}

export const PROLOGUE_PLACES: readonly ProloguePlace[] = [
  {
    zoneId: 'hoffender',
    raceId: 'barbarian',
    gate: { tx: 122, ty: 119 },
    guard: { tx: 123, ty: 119 },
    den: { tx: 172, ty: 146 },
    raiderId: 'raid_goblin',
    denId: 'den_wolf',
    raiderSprite: 'kobold',
    denSprite: 'wolf',
    guardSprite: 'folk_barb_guard',
    raidTitle: 'Break the goblin raid',
    raidAsk: 'The goblins? They are at the north gate, on the Frostmere road. Step out and the guard will stand with you.',
    raidCall: 'Goblins hit the north gate. A guard is already outside. Step out and stand with them.',
    directions: 'The wolf den? Head out the north gate and follow the road east into Whitepine. The den sits in the pines where that road enters the fringe.',
    questName: 'The Den Outside',
    objective: 'Clear the wolf den',
    description: 'Clear the wolf den. Head out the north gate and follow the road east into Whitepine. The den sits in the pines where that road enters the fringe. A strapped chest waits when the den is quiet.',
    giver: 'Sigrun Ashmantle',
    doneLine: 'The guard points east. Clear the wolf den. Follow the north road into Whitepine. A chest waits when the den is quiet.',
  },
  {
    zoneId: 'thornhaven',
    raceId: 'human',
    gate: { tx: 79, ty: 131 },
    guard: { tx: 80, ty: 132 },
    den: { tx: 96, ty: 164 },
    raiderId: 'lane_cutthroat',
    denId: 'lane_tusker',
    raiderSprite: 'bandit',
    denSprite: 'boar',
    guardSprite: 'folk_human_guard',
    raidTitle: 'Break the lane raid',
    raidAsk: 'The cutthroats? They are at the east gate. Step out and the guard will stand with you.',
    raidCall: 'Cutthroats are at the east gate. A guard is already outside. Step out and stand with them.',
    directions: 'The camp? Head out the east gate and follow the south lane. The boars den just past the first bend.',
    questName: 'The South Lane',
    objective: 'Clear the lane boars',
    description: 'Clear the boars on the south lane. Head out the east gate and follow the lane past the first bend. A strapped chest waits when the den is quiet.',
    giver: 'The gate guard',
    doneLine: 'The guard points south. Clear the boars on the south lane, just past the first bend. A chest waits when the den is quiet.',
  },
  {
    zoneId: 'brightforge',
    raceId: 'dwarf',
    gate: { tx: 128, ty: 113 },
    guard: { tx: 127, ty: 114 },
    den: { tx: 122, ty: 136 },
    raiderId: 'slope_bandit',
    denId: 'slope_ram',
    raiderSprite: 'bandit',
    denSprite: 'ram',
    guardSprite: 'folk_dwarf_guard',
    raidTitle: 'Break the slope raid',
    raidAsk: 'The bandits? They are at the south gate, where the slope road starts. Step out and the guard will stand with you.',
    raidCall: 'Bandits are at the south gate. A guard is already outside. Step out and stand with them.',
    directions: 'The camp? Leave by the south gate and follow the slope road. The rams den in the rocks past the first switchback.',
    questName: 'The Slope Den',
    objective: 'Clear the slope rams',
    description: 'Clear the rams on the Lightbrune Slopes. Leave by the south gate and follow the slope road into the rocks past the first switchback. A strapped chest waits when the den is quiet.',
    giver: 'The gate guard',
    doneLine: 'The guard points south. Clear the rams in the rocks past the first switchback. A chest waits when the den is quiet.',
  },
  {
    zoneId: 'eldenmoor',
    raceId: 'high_elf',
    gate: { tx: 128, ty: 155 },
    guard: { tx: 129, ty: 155 },
    den: { tx: 128, ty: 140 },
    raiderId: 'elden_cutthroat',
    denId: 'weald_lynx',
    raiderSprite: 'bandit',
    denSprite: 'lynx',
    guardSprite: 'folk_elf_guard',
    raidTitle: 'Break the weald raid',
    raidAsk: 'The cutthroats? They are at the north gate, on the road into the Eldenweald. Step out and the guard will stand with you.',
    raidCall: 'Cutthroats are at the north gate. A guard is already outside. Step out and stand with them.',
    directions: 'The den? Go out the north gate into the Eldenweald. The lynx sit in the first stand of trees.',
    questName: 'The First Stand',
    objective: 'Clear the weald lynx',
    description: 'Clear the lynx in the Eldenweald. Go out the north gate. They sit in the first stand of trees. A strapped chest waits when the den is quiet.',
    giver: 'The gate guard',
    doneLine: 'The guard points north. Clear the lynx in the first stand of trees. A chest waits when the den is quiet.',
  },
  {
    zoneId: 'canipure',
    raceId: 'wood_elf',
    gate: { tx: 147, ty: 120 },
    guard: { tx: 146, ty: 120 },
    den: { tx: 132, ty: 118 },
    raiderId: 'bough_poacher',
    denId: 'green_boar',
    raiderSprite: 'bandit',
    denSprite: 'boar',
    guardSprite: 'folk_wood_guard',
    raidTitle: 'Break the bough raid',
    raidAsk: 'The poachers? They are at the west boughs. Step out and the guard will stand with you.',
    raidCall: 'Poachers are at the west boughs. A guard is already outside. Step out and stand with them.',
    directions: 'The den? Step west through the boughs into the Greenreach. The boars camp under the first big limbs.',
    questName: 'Under the Limbs',
    objective: 'Clear the reach boars',
    description: 'Clear the boars in the Greenreach. Step west through the boughs. They camp under the first big limbs. A strapped chest waits when the den is quiet.',
    giver: 'The gate guard',
    doneLine: 'The guard points west. Clear the boars under the first big limbs. A chest waits when the den is quiet.',
  },
  {
    zoneId: 'grokthul',
    raceId: 'ogre',
    gate: { tx: 128, ty: 113 },
    guard: { tx: 128, ty: 114 },
    den: { tx: 128, ty: 132 },
    raiderId: 'valley_bandit',
    denId: 'valley_ram',
    raiderSprite: 'bandit',
    denSprite: 'ram',
    guardSprite: 'folk_ogre_guard',
    raidTitle: 'Break the valley raid',
    raidAsk: 'The bandits? They are at the south gate of the hold. Step out and the guard will stand with you.',
    raidCall: 'Bandits are at the south gate. A guard is already outside. Step out and stand with them.',
    directions: 'The camp? Leave the hold by the south gate. The rams den in the valley just past the gate.',
    questName: 'The Valley Den',
    objective: 'Clear the valley rams',
    description: 'Clear the rams in the valley. Leave the hold by the south gate. They den just past it. A strapped chest waits when the den is quiet.',
    giver: 'The gate guard',
    doneLine: 'The guard points south. Clear the rams in the valley just past the gate. A chest waits when the den is quiet.',
  },
  {
    zoneId: 'bramblebrook',
    raceId: 'halfling',
    gate: { tx: 128, ty: 125 },
    guard: { tx: 127, ty: 126 },
    den: { tx: 120, ty: 148 },
    raiderId: 'hedge_bandit',
    denId: 'row_boar',
    raiderSprite: 'bandit',
    denSprite: 'boar',
    guardSprite: 'folk_halfling_guard',
    raidTitle: 'Break the hedge raid',
    raidAsk: 'The bandits? They are at the south gate, where the rows start. Step out and the guard will stand with you.',
    raidCall: 'Bandits are at the south gate. A guard is already outside. Step out and stand with them.',
    directions: 'The den? Leave the green by the south gate and follow the rows. The boars camp past the first hedge.',
    questName: 'Past the Hedge',
    objective: 'Clear the row boars',
    description: 'Clear the boars in the rows. Leave the green by the south gate and follow the rows past the first hedge. A strapped chest waits when the den is quiet.',
    giver: 'The gate guard',
    doneLine: 'The guard points south. Clear the boars past the first hedge. A chest waits when the den is quiet.',
  },
  {
    zoneId: 'illindral',
    raceId: 'dark_elf',
    gate: { tx: 120, ty: 155 },
    guard: { tx: 121, ty: 155 },
    den: { tx: 120, ty: 146 },
    raiderId: 'night_spider',
    denId: 'wall_bandit',
    raiderSprite: 'spider',
    denSprite: 'bandit',
    guardSprite: 'folk_dark_elf_guard',
    raidTitle: 'Break the night raid',
    raidAsk: 'The spiders? They are at the north gate. Step out and the guard will stand with you.',
    raidCall: 'Spiders are at the north gate. A guard is already outside. Step out and stand with them.',
    directions: 'The den? Head out the north gate. The camp is just beyond the wall, on the Night Gate road.',
    questName: 'Beyond the Wall',
    objective: 'Clear the wall camp',
    description: 'Clear the camp just beyond the north wall. Head out the north gate. They are on the Night Gate road. A strapped chest waits when the camp is quiet.',
    giver: 'The gate guard',
    doneLine: 'The guard points north. Clear the camp just beyond the wall. A chest waits when it is quiet.',
  },
  {
    zoneId: 'gloomreach',
    raceId: 'troll',
    gate: { tx: 27, ty: 124 },
    guard: { tx: 26, ty: 124 },
    den: { tx: 16, ty: 124 },
    raiderId: 'gate_toad',
    denId: 'bog_spider',
    raiderSprite: 'beetle',
    denSprite: 'spider',
    guardSprite: 'folk_troll_guard',
    raidTitle: 'Break the fen raid',
    raidAsk: 'The toads? They are at the west gate. Step out and the guard will stand with you.',
    raidCall: 'Fen toads are at the west gate. A guard is already outside. Step out and stand with them.',
    directions: 'The camp? Step outside the west gate. The spiders den past the first toads, down the fen road.',
    questName: 'Past the Toads',
    objective: 'Clear the bog spiders',
    description: 'Clear the spiders in the fens. Step outside the west gate and go past the first toads. A strapped chest waits when the den is quiet.',
    giver: 'The gate guard',
    doneLine: 'The guard points west. Clear the spiders past the first toads. A chest waits when the den is quiet.',
  },
  {
    zoneId: 'zasar',
    raceId: 'zasarizian',
    gate: { tx: 128, ty: 167 },
    guard: { tx: 127, ty: 167 },
    den: { tx: 128, ty: 152 },
    raiderId: 'gate_lizard',
    denId: 'road_boar',
    raiderSprite: 'beetle',
    denSprite: 'boar',
    guardSprite: 'folk_zasarizian_guard',
    raidTitle: 'Break the dust raid',
    raidAsk: 'The lizards? They are at the north gate. Step out and the guard will stand with you.',
    raidCall: 'Dust lizards are at the north gate. A guard is already outside. Step out and stand with them.',
    directions: 'The den? Head out the north gate, past the dust lizards, and stay on the road toward the sea. The boars are on that road.',
    questName: 'The Dust Road',
    objective: 'Clear the dust boars',
    description: 'Clear the boars on the road north of Zasar. Head out the north gate, past the dust lizards, toward the sea. A strapped chest waits when the den is quiet.',
    giver: 'The gate guard',
    doneLine: 'The guard points north. Clear the boars on the road past the dust lizards. A chest waits when the den is quiet.',
  },
];

const BY_ZONE = new Map(PROLOGUE_PLACES.map((place) => [place.zoneId, place]));
const BY_RACE = new Map(PROLOGUE_PLACES.map((place) => [place.raceId, place]));

export function prologuePlace(zoneId: string): ProloguePlace | undefined {
  return BY_ZONE.get(zoneId);
}

export function prologueForRace(raceId: string): ProloguePlace | undefined {
  return BY_RACE.get(raceId);
}

export function countsAsDenKill(defId: string): boolean {
  return PROLOGUE_PLACES.some((place) => place.denId === defId);
}

/** The city whose opening text should be spoken. Home first, then wherever the hero is standing. */
export function prologueZone(zoneId: string, bindZone: string): string {
  if (BY_ZONE.has(zoneId)) return zoneId;
  if (BY_ZONE.has(bindZone)) return bindZone;
  return 'hoffender';
}
