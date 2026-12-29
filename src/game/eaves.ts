/**
 * Which building tiles redraw over a ground-level hero.
 * Doors and walkable floors stay behind the character so a doorway never
 * cuts through the body.
 */

import type { MapData } from '../sim/types';
import { isDoorTile, isHouseTile, isRoofFaceTile, isRoofWalkTile } from '../sim/rooftops';

export function eaveCoversTile(
  map: MapData,
  tx: number,
  ty: number,
  playerX: number,
  playerY: number,
): boolean {
  if (tx < 0 || ty < 0 || tx >= map.width || ty >= map.height) return false;
  const tw = map.tileWidth;
  const id = map.ground[ty * map.width + tx] ?? 0;
  if (isDoorTile(id)) return false;
  const roof = isRoofFaceTile(id) || isRoofWalkTile(id);
  const solidHouse = isHouseTile(id) && map.collision[ty * map.width + tx] !== 0;
  if (!roof && !solidHouse) return false;
  if (solidHouse && ty * tw + tw < playerY - 2) return false;
  if ((ty + 1) * tw < playerY - 6) return false;
  if (Math.abs(tx * tw + 8 - playerX) > 28) return false;
  return true;
}

export function eaveTilesNear(
  map: MapData,
  playerX: number,
  playerY: number,
  tx0: number,
  ty0: number,
  tx1: number,
  ty1: number,
): Array<{ tx: number; ty: number; id: number }> {
  const tiles: Array<{ tx: number; ty: number; id: number }> = [];
  for (let ty = ty0; ty <= ty1; ty++) {
    for (let tx = tx0; tx <= tx1; tx++) {
      if (!eaveCoversTile(map, tx, ty, playerX, playerY)) continue;
      tiles.push({ tx, ty, id: map.ground[ty * map.width + tx] ?? 0 });
    }
  }
  return tiles;
}
