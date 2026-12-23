/** Where the ambience bed comes from. One loop per kind of place. */

export const REGIONS = ['town', 'wilds', 'dungeon', 'sea'] as const;
export type RegionId = (typeof REGIONS)[number];

/** Underground places. The whole map uses the dungeon bed, yards included. */
const DUNGEONS = new Set(['barrow', 'blackice1', 'blackice2', 'blackice3', 'deeproad', 'kharn_delve']);

/**
 * Coasts. Inside the safe ground the place is still a town (Saltmere, Sunder
 * Landing). Outside it, the bed is the sea.
 */
const SEA = new Set(['saltmere', 'sunder_landing']);

export function regionFor(zoneId: string, safe: boolean): RegionId {
  if (DUNGEONS.has(zoneId)) return 'dungeon';
  if (zoneId.startsWith('room_') || zoneId === 'house') return 'town';
  if (SEA.has(zoneId)) return safe ? 'town' : 'sea';
  return safe ? 'town' : 'wilds';
}
