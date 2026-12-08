import type { RegionId } from './regions';

/** One score at a time. */
export type MusicSlot =
  | 'town-good'
  | 'town-evil'
  | 'wilds'
  | 'combat'
  | 'dungeon-drums'
  | 'dungeon-dark'
  | 'dungeon-ossuary'
  | 'dungeon-temple'
  | 'dungeon-catacombs';

export const MUSIC_TRACKS: Record<MusicSlot, string> = {
  'town-good': 'town-good',
  'town-evil': 'town-evil',
  wilds: 'wilds',
  combat: 'combat',
  'dungeon-drums': 'dungeon-drums',
  'dungeon-dark': 'dungeon-dark',
  'dungeon-ossuary': 'dungeon-ossuary',
  'dungeon-temple': 'dungeon-temple',
  'dungeon-catacombs': 'dungeon-catacombs',
};

/**
 * Deeproad and Kharn Delve are the deep works.
 * The Barrow is a crypt. Black Ice alternates so the three floors do not repeat:
 * the mouth is Ossuary, the gallery is the temple, the vault is the catacombs.
 */
const DUNGEON_SCORE: Record<string, MusicSlot> = {
  deeproad: 'dungeon-drums',
  kharn_delve: 'dungeon-drums',
  barrow: 'dungeon-dark',
  blackice1: 'dungeon-ossuary',
  blackice2: 'dungeon-temple',
  blackice3: 'dungeon-catacombs',
};

export function dungeonScore(zoneId: string): MusicSlot {
  return DUNGEON_SCORE[zoneId] ?? 'dungeon-dark';
}

/** How long combat music keeps playing after the last foe drops hate. */
export const COMBAT_HOLD_MS = 4000;

export type TownSide = 'good' | 'evil';

/**
 * Evil home cities and the yards of those peoples.
 * Dark elves (Illindral), trolls (Gloomreach and Rotmaw), ogres (Grokthul
 * and the Zorvath badlands), Zasarizians, and Morzul. Everything else,
 * including neutral ports, is the good town theme.
 */
const EVIL_PREFIXES = [
  'illindral',
  'ill_',
  'room_illindral',
  'gloomreach',
  'room_gloomreach',
  'rotmaw',
  'rot_',
  'grokthul',
  'grok_',
  'room_grokthul',
  'zasar',
  'zas_',
  'room_zasar',
  'dark_lands',
  'room_dark',
  'night_gate',
  'morzul',
  'room_morzul',
  'dread_march',
  'cinder_rest',
  'tribal_lands',
  'scalebreak',
  'zorvath',
  'badlands',
  'room_badlands',
];

export function townSide(zoneId: string): TownSide {
  const id = zoneId.toLowerCase();
  for (const prefix of EVIL_PREFIXES) {
    if (id.startsWith(prefix)) return 'evil';
  }
  return 'good';
}

/** Which score should be heard. The sea has no separate theme. */
export function musicSlot(region: RegionId | null, zoneId: string, combat: boolean): MusicSlot | null {
  if (combat) return 'combat';
  if (region === 'town') return townSide(zoneId) === 'evil' ? 'town-evil' : 'town-good';
  if (region === 'wilds') return 'wilds';
  if (region === 'dungeon') return dungeonScore(zoneId);
  return null;
}

/**
 * Combat music latches on the first hostile and holds after the fight so a
 * short gap between swings does not restart the track.
 */
export function combatLatch(
  fighting: boolean,
  latched: boolean,
  holdUntil: number,
  now: number,
): { latched: boolean; holdUntil: number } {
  if (fighting) return { latched: true, holdUntil: 0 };
  if (!latched) return { latched: false, holdUntil: 0 };
  if (holdUntil <= 0) return { latched: true, holdUntil: now + COMBAT_HOLD_MS };
  if (now < holdUntil) return { latched: true, holdUntil };
  return { latched: false, holdUntil: 0 };
}
