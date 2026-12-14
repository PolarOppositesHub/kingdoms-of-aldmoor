/**
 * Signs that are not in the tiled map. Map v28 is left as drawn.
 * The free ferry is the trade ship on the east side of Valdoria Road.
 * Thornhaven's west quay charters only. The walk is the south edge.
 */

import type { MapData, Spawn } from './types';

export const SOUTH_ROAD_SIGN = 'South road';
export const QUAY_NOTICE = 'West quay notice';

export const FERRY_HINT =
  'The west quay charters boats for coin. The free ferry is the Valdoria trade ship, on the far east side of Valdoria Road. Leave Thornhaven by the south edge. You come out on the north edge of Valdoria Road, then walk east to the ship.';

function sign(name: string, x: number, y: number, text: string): Spawn {
  return { kind: 'sign', name, x, y, defId: name, sprite: 'sign', text };
}

function hasSign(map: MapData, name: string): boolean {
  return map.spawns.some((spawn) => spawn.kind === 'sign' && spawn.name === name);
}

/** Drop the two ferry signs onto Thornhaven. Idempotent. */
export function placeFerrySigns(map: MapData): void {
  if (map.zoneId !== 'thornhaven') return;
  const door = map.spawns.find((spawn) => spawn.kind === 'door' && spawn.toZone === 'valdoria');
  if (door && !hasSign(map, SOUTH_ROAD_SIGN)) {
    const tile = map.tileWidth;
    map.spawns.push(sign(SOUTH_ROAD_SIGN, door.x, Math.max(tile, door.y - tile * 3), FERRY_HINT));
  }
  const harbor = map.spawns.find((spawn) => spawn.kind === 'sign' && spawn.name === 'Thornhaven harbor');
  if (harbor && !hasSign(map, QUAY_NOTICE)) {
    const tile = map.tileWidth;
    map.spawns.push(sign(QUAY_NOTICE, harbor.x + tile * 2, harbor.y, FERRY_HINT));
  }
}
