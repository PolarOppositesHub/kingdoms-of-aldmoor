/**
 * Walkable city rooftops, catwalks, stairs, and hidden caches.
 * Tile ids sit after the rampart run so authored maps stay unchanged.
 */

import type { GameState, GroundItem, MapData, Spawn } from './types';

export const ROOFTOP_START = 458;
export const ROOFTOP_CULTURES = [
  'barb', 'human', 'elf', 'wood', 'dwarf', 'darkbrune', 'mistbrune',
  'ogre', 'halfling', 'darkelf', 'troll', 'kharn', 'zasar',
] as const;
export const ROOFTOP_END = ROOFTOP_START + ROOFTOP_CULTURES.length * 5 - 1;

export interface RooftopIds {
  deck: number;
  edge: number;
  catwalk: number;
  stair: number;
  cache: number;
}

export function rooftopIds(culture: string): RooftopIds {
  const index = Math.max(0, ROOFTOP_CULTURES.indexOf(culture as (typeof ROOFTOP_CULTURES)[number]));
  const start = ROOFTOP_START + index * 5;
  return { deck: start, edge: start + 1, catwalk: start + 2, stair: start + 3, cache: start + 4 };
}

export function isRooftopTile(id: number): boolean {
  return id >= ROOFTOP_START && id <= ROOFTOP_END;
}

export function rooftopPart(id: number): number {
  return isRooftopTile(id) ? (id - ROOFTOP_START) % 5 : -1;
}

export function isRoofDeckTile(id: number): boolean {
  const part = rooftopPart(id);
  return part === 0 || part === 1 || part === 4;
}

export function isRoofEdgeTile(id: number): boolean {
  return rooftopPart(id) === 1;
}

export function isCatwalkTile(id: number): boolean {
  return rooftopPart(id) === 2;
}

export function isRoofStairTile(id: number): boolean {
  return rooftopPart(id) === 3;
}

export function isRoofCacheTile(id: number): boolean {
  return rooftopPart(id) === 4;
}

/** Decks, edges, catwalks, stairs, and cache crates sit above the street. */
export function isElevatedRoofTile(id: number): boolean {
  return isRooftopTile(id);
}

export function isRoofWalkTile(id: number): boolean {
  return isRooftopTile(id);
}

const ROOF_FACE = new Set<number>([
  14, 15, 16, 17, 18, 19, 20, 21, 22,
  69, 70, 71,
  81, 82, 83,
  93, 94, 95,
  105, 106, 107,
  117, 118, 119,
  149, 150, 151,
  161, 162, 163,
  173, 174, 175,
  185, 186, 187,
  197, 198, 199,
  209, 210, 211,
]);

export function isRoofFaceTile(id: number): boolean {
  return ROOF_FACE.has(id);
}

export function isHouseTile(id: number): boolean {
  return (id >= 10 && id <= 44) || (id >= 66 && id <= 217) || id === 9 || id === 45;
}

/**
 * Culture architecture is 12 tiles: wall, front, window, roof, eave, roof-north,
 * then the six door leaves. Tiles 126–145 sit between ogre and halfling, so the
 * later cultures do not share the first run's modulo.
 */
export function architecturePart(id: number): number {
  if (id >= 66 && id <= 125) return (id - 66) % 12;
  if (id >= 146 && id <= 217) return (id - 146) % 12;
  return -1;
}

/** Wall, front, and window faces. */
export function isWallFaceTile(id: number): boolean {
  if (id === 10 || id === 11 || id === 12 || id === 28 || id === 29 || id === 31) return true;
  const part = architecturePart(id);
  return part >= 0 && part <= 2;
}

/** Door leaves and thresholds on houses, halls, and interior south exits. */
export function isDoorTile(id: number): boolean {
  if (id === 13 || id === 27 || id === 30) return true;
  if (id >= 33 && id <= 44) return true;
  return architecturePart(id) >= 6;
}

export function cultureFromRampart(id: number): string {
  if (id >= 406 && id <= 457) return ROOFTOP_CULTURES[Math.floor((id - 406) / 4)] ?? 'barb';
  return 'barb';
}

export function rooftopCultureOf(map: MapData): string {
  const counts = new Map<number, number>();
  for (const id of map.ground) {
    if (id < 406 || id > 457) continue;
    const rampart = id - ((id - 406) % 4);
    counts.set(rampart, (counts.get(rampart) ?? 0) + 1);
  }
  let best = 406;
  let n = 0;
  for (const [id, count] of counts) {
    if (count > n) {
      best = id;
      n = count;
    }
  }
  return cultureFromRampart(best);
}

const CACHE_LOOT: Array<{ itemId: string | null; qty: number; copper: number }> = [
  { itemId: 'trail_ration', qty: 2, copper: 18 },
  { itemId: 'wool_bandage', qty: 2, copper: 12 },
  { itemId: 'trail_ration', qty: 1, copper: 24 },
];

export function cacheSpawns(map: MapData): Spawn[] {
  return map.spawns.filter((spawn) => spawn.kind === 'cache');
}

/** Drop unopened rooftop caches onto the current map. Older saves omit opened ids and see every cache. */
export function placeRooftopCaches(state: GameState, map: MapData): void {
  const opened = new Set(state.openedCaches ?? []);
  for (const spawn of cacheSpawns(map)) {
    const id = spawn.defId || spawn.name;
    if (opened.has(id)) continue;
    if (state.ground.some((pile) => pile.cacheId === id)) continue;
    const loot = CACHE_LOOT[Math.abs(hashName(id)) % CACHE_LOOT.length]!;
    const pile: GroundItem = {
      id: `cache-${id}`,
      x: spawn.x,
      y: spawn.y,
      itemId: loot.itemId,
      qty: loot.qty,
      copper: loot.copper,
      ageMs: 1000,
      notifiedFull: false,
      cache: true,
      cacheId: id,
    };
    state.ground.push(pile);
  }
}

export function markCacheOpened(state: GameState, cacheId: string): void {
  if (!state.openedCaches) state.openedCaches = [];
  if (!state.openedCaches.includes(cacheId)) state.openedCaches.push(cacheId);
}

function hashName(name: string): number {
  let n = 0;
  for (let i = 0; i < name.length; i++) n = Math.imul(n ^ name.charCodeAt(i), 16777619);
  return n | 0;
}
