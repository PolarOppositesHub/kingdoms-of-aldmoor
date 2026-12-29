/**
 * Overhead walkways keep the street underneath. Ground walkers pass through;
 * roof and rampart walkers stay on the deck until a ladder or stair.
 */

import type { Actor, MapData } from './types';
import { elevatedTile, isCurtainTile, isLadderTile, isParapetTile, isRampartTile, wallGuard } from './ramparts';
import { isHouseTile, isRoofFaceTile, isRooftopTile } from './rooftops';

function idx(map: MapData, tx: number, ty: number): number {
  return ty * map.width + tx;
}

function inMap(map: MapData, tx: number, ty: number): boolean {
  return tx >= 0 && ty >= 0 && tx < map.width && ty < map.height;
}

function wallish(id: number): boolean {
  return isCurtainTile(id) || isParapetTile(id) || isRampartTile(id) || isLadderTile(id) || (id >= 289 && id <= 405);
}

/** Street, snow, or road still sitting under an overhead deck. */
export function underpassAt(map: MapData, tx: number, ty: number): boolean {
  if (!map.under || !inMap(map, tx, ty)) return false;
  return (map.under[idx(map, tx, ty)] ?? 0) !== 0;
}

export function underpassTile(map: MapData, tx: number, ty: number): number {
  if (!map.under || !inMap(map, tx, ty)) return 0;
  return map.under[idx(map, tx, ty)] ?? 0;
}

/**
 * After ramparts and roofs rewrite the ground, remember every walkable tile
 * that became a deck so the street below stays open.
 */
export function markUnderpasses(map: MapData, rawGround: Uint16Array, rawCollision: Uint8Array): void {
  const under = new Uint16Array(map.width * map.height);
  for (let i = 0; i < under.length; i++) {
    const now = map.ground[i] ?? 0;
    if (!elevatedTile(now) || map.collision[i]) continue;
    if (rawCollision[i]) continue;
    const was = rawGround[i] ?? 0;
    if (!was || elevatedTile(was) || wallish(was) || isRoofFaceTile(was) || isHouseTile(was) || isRooftopTile(was)) continue;
    under[i] = was;
    map.collision[i] = 0;
  }
  map.under = under;
}

/** True when this walker is on a roof, rampart, or overhead deck. */
export function walkerHigh(map: MapData, x: number, y: number, high?: boolean): boolean {
  if (high !== undefined) return high;
  const tx = Math.floor(x / map.tileWidth);
  const ty = Math.floor(y / map.tileWidth);
  if (!inMap(map, tx, ty)) return false;
  if (underpassAt(map, tx, ty)) return true;
  return elevatedTile(map.ground[idx(map, tx, ty)] ?? 0);
}

export function actorHigh(map: MapData, actor: Pick<Actor, 'x' | 'y' | 'high'>): boolean {
  return walkerHigh(map, actor.x, actor.y, actor.high);
}

/** Keep a walker's stored height in step with the tile under their feet. */
export function settleActorHeight(map: MapData, actor: Pick<Actor, 'x' | 'y' | 'high' | 'defId'>): void {
  const tx = Math.floor(actor.x / map.tileWidth);
  const ty = Math.floor(actor.y / map.tileWidth);
  if (!inMap(map, tx, ty)) {
    actor.high = false;
    return;
  }
  if (underpassAt(map, tx, ty)) {
    if (actor.high === undefined) actor.high = wallGuard(actor.defId);
    return;
  }
  actor.high = elevatedTile(map.ground[idx(map, tx, ty)] ?? 0);
}

export function inferSavedHeight(map: MapData, x: number, y: number, saved?: boolean): boolean {
  if (saved !== undefined) return saved;
  const tx = Math.floor(x / map.tileWidth);
  const ty = Math.floor(y / map.tileWidth);
  if (!inMap(map, tx, ty)) return false;
  // Older saves that stood on a catwalk or gate deck were on the high path.
  if (underpassAt(map, tx, ty)) return true;
  return elevatedTile(map.ground[idx(map, tx, ty)] ?? 0);
}
