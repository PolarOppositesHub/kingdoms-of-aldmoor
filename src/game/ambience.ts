import type { RegionId } from './regions';

/** Field-recording beds. One file each, fetched the first time it is needed. */
export type AmbienceBed =
  | 'town-square'
  | 'wilds-forest'
  | 'wilds-open'
  | 'dungeon-cave'
  | 'dungeon-grotto'
  | 'sea-gentle'
  | 'sea-surf'
  | 'fire';

export const AMBIENCE_FILES: Record<AmbienceBed, string> = {
  'town-square': 'town-square',
  'wilds-forest': 'wilds-forest',
  'wilds-open': 'wilds-open',
  'dungeon-cave': 'dungeon-cave',
  'dungeon-grotto': 'dungeon-grotto',
  'sea-gentle': 'sea-gentle',
  'sea-surf': 'sea-surf',
  fire: 'fire',
};

/**
 * Forest at dawn. Open country uses birds and wind. A few borders share a bed
 * because the roads form an odd loop and both sides are the same kind of country.
 */
const WILDS_FOREST = new Set([
  'hoffender',
  'valdoria',
  'canipure',
  'mistwood',
  'dark_lands',
  'brightforge',
  'wyrmrest',
  'eldenmoor',
  'sunder_landing',
  'morzul',
  'scalded',
  'veilspire',
  'kharn_dolum',
  'badlands',
  'zasar',
]);

/** Big halls. The middle floor of Black Ice uses the closer grotto so the three floors do not repeat. */
const DUNGEON_CAVE = new Set(['blackice1', 'blackice3']);

/**
 * Coasts, alternating along the shore so a walk from one port to the next changes the water.
 * Gentle: Hoffender, Valdoria, Sunder Landing, Canipure.
 * Surf: Thornhaven, Saltmere, Eldenmoor.
 */
const SEA_SURF = new Set(['thornhaven', 'saltmere', 'eldenmoor']);
const SEA_GENTLE = new Set(['hoffender', 'valdoria', 'sunder_landing', 'canipure']);

/** Taverns and inns. A hearth plays here even when the room has no fire prop. */
const INNS = new Set([
  'inn',
  'mead',
  'elden_inn',
  'room_ashdeep_1',
  'room_ashen_fields_1',
  'room_badlands_1',
  'room_bramblebrook_1',
  'room_brightforge_1',
  'room_canipure_1',
  'room_dark_lands_1',
  'room_elden_outskirts_1',
  'room_eldenmoor_1',
  'room_gloomreach_1',
  'room_grokthul_1',
  'room_hoffender_1',
  'room_illindral_1',
  'room_ironhollow_1',
  'room_ironhollow_8',
  'room_mistwood_1',
  'room_morzul_1',
  'room_saltmere_1',
  'room_scalded_1',
  'room_sunder_landing_1',
  'room_thornhaven_1',
  'room_thornhaven_8',
  'room_thornhaven_15',
  'room_valdoria_1',
  'room_valdoria_8',
  'room_veilspire_1',
  'room_wyrmrest_1',
  'room_wyrmrest_8',
  'room_zasar_1',
]);

export interface Atmosphere {
  place: AmbienceBed | null;
  placeLevel: number;
  sea: AmbienceBed | null;
  seaLevel: number;
  fireLevel: number;
}

export function isInn(zoneId: string): boolean {
  return INNS.has(zoneId);
}

export function wildsBed(zoneId: string): AmbienceBed {
  return WILDS_FOREST.has(zoneId) ? 'wilds-forest' : 'wilds-open';
}

export function dungeonBed(zoneId: string): AmbienceBed {
  return DUNGEON_CAVE.has(zoneId) ? 'dungeon-cave' : 'dungeon-grotto';
}

export function seaBed(zoneId: string): AmbienceBed | null {
  if (SEA_SURF.has(zoneId)) return 'sea-surf';
  if (SEA_GENTLE.has(zoneId)) return 'sea-gentle';
  return null;
}

/** 1 on the water, falling off across about forty tiles of land. */
export function shoreGain(distanceTiles: number): number {
  if (distanceTiles >= 30000) return 0;
  if (distanceTiles <= 4) return 1;
  if (distanceTiles >= 42) return 0;
  return 1 - (distanceTiles - 4) / 38;
}

/** 1 beside a hearth, silent a dozen tiles away. An inn with no prop still crackles. */
export function hearthGain(distancePx: number | null, innWithoutFire: boolean): number {
  if (distancePx == null) return innWithoutFire ? 0.85 : 0;
  if (distancePx <= 64) return 1;
  if (distancePx >= 240) return 0;
  return 1 - (distancePx - 64) / 176;
}

export function atmosphereFor(input: {
  region: RegionId | null;
  zoneId: string;
  outdoor: boolean;
  shoreTiles: number;
  firePx: number | null;
}): Atmosphere {
  const coast = seaBed(input.zoneId);
  const shore = coast ? shoreGain(input.shoreTiles) : 0;
  let place: AmbienceBed | null = null;
  let placeLevel = 0;
  if (input.region === 'dungeon') {
    place = dungeonBed(input.zoneId);
    placeLevel = 1;
  } else if (input.region === 'sea' && coast) {
    place = coast;
    placeLevel = Math.max(0.62, shore);
  } else if (input.region === 'wilds') {
    place = wildsBed(input.zoneId);
    placeLevel = 1;
  } else if (input.region === 'town' && input.outdoor) {
    place = 'town-square';
    placeLevel = 1;
  }
  const layeredSea = input.region === 'town' || input.region === 'wilds';
  return {
    place,
    placeLevel,
    sea: layeredSea && shore > 0.02 && coast ? coast : null,
    seaLevel: layeredSea ? shore : 0,
    fireLevel: hearthGain(input.firePx, isInn(input.zoneId) && input.firePx == null),
  };
}
