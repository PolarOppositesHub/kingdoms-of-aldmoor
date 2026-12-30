/**
 * Load-time repair for the Hoffender south guild doors.
 * The inner rampart row crowded the walk up to those halls. The outer rampart
 * row stays, so the wall watch can still cross. Authored maps stay on disk.
 */
import type { MapData } from './types';
import { isRampartTile } from './ramparts';
import { isRooftopTile } from './rooftops';

const HOFF_SOUTH: Array<[number, number]> = [
  [1768, 2894],
  [1784, 2894],
  [2072, 2894],
  [2088, 2894],
  [2296, 2894],
  [2312, 2894],
];

function idx(map: MapData, x: number, y: number): number {
  return y * map.width + x;
}

/** Clear the inner rampart tiles sitting on the three south guild doorsteps. */
export function clearDoorApproaches(map: MapData): void {
  if (map.zoneId !== 'hoffender') return;
  for (const door of map.spawns) {
    if (door.kind !== 'door') continue;
    if (!HOFF_SOUTH.some(([x, y]) => Math.hypot(door.x - x, door.y - y) < 4)) continue;
    const tx = Math.floor(door.x / map.tileWidth);
    const ty = Math.floor(door.y / map.tileWidth);
    // Door at ty, street at ty+1, inner rampart at ty+2. Leave ty+3 for the wall walk.
    for (const dx of [0, 1]) {
      const x = tx + dx;
      const y = ty + 2;
      if (x < 0 || y < 0 || x >= map.width || y >= map.height) continue;
      const i = idx(map, x, y);
      const id = map.ground[i] ?? 0;
      if (!isRampartTile(id) && !isRooftopTile(id) && !(id >= 289 && id <= 405)) continue;
      map.ground[i] = 1;
      map.collision[i] = 0;
      if (map.under) map.under[i] = 0;
    }
  }
}
