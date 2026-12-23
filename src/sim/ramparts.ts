import type { Actor, GameState, MapData, Spawn } from './types';
import { tileOf } from './map';

/** Curtain, drum, parapet, rampart, and ladder ids used by the walled cities. */
export function isCurtainTile(id: number): boolean {
  return id === 23 || id === 24 || (id >= 250 && id <= 405);
}

export function isRampartTile(id: number): boolean {
  return id >= 406 && id <= 457 && (id - 406) % 4 === 0;
}

export function isParapetTile(id: number): boolean {
  return id >= 406 && id <= 457 && (id - 406) % 4 === 1;
}

export function isLadderTile(id: number): boolean {
  return id >= 406 && id <= 457 && ((id - 406) % 4 === 2 || (id - 406) % 4 === 3);
}

export function isLadderTopTile(id: number): boolean {
  return id >= 406 && id <= 457 && (id - 406) % 4 === 3;
}

/** Rampart deck and ladder tops sit above the wall face. */
export function elevatedTile(id: number): boolean {
  return isRampartTile(id) || isLadderTopTile(id);
}

export function elevatedAt(map: MapData, x: number, y: number): boolean {
  const { tx, ty } = tileOf(map, x, y);
  if (tx < 0 || ty < 0 || tx >= map.width || ty >= map.height) return false;
  return elevatedTile(map.ground[ty * map.width + tx] ?? 0);
}

/** Melee cannot cross between the wall walk and the ground. */
export function meleeHeightBlocked(map: MapData, ax: number, ay: number, bx: number, by: number): boolean {
  return elevatedAt(map, ax, ay) !== elevatedAt(map, bx, by);
}

export function isWallMass(id: number): boolean {
  return isCurtainTile(id) || isParapetTile(id) || isRampartTile(id) || isLadderTile(id);
}

export function wallGuard(defId: string): boolean {
  return defId === 'wall_guard' || defId === 'wall_archer';
}

/** Shots from the wall walk ignore parapets and curtain faces. */
export function shotLine(map: MapData, x0: number, y0: number, x1: number, y1: number): boolean {
  let { tx, ty } = tileOf(map, x0, y0);
  const end = tileOf(map, x1, y1);
  const dx = Math.abs(end.tx - tx);
  const dy = Math.abs(end.ty - ty);
  const sx = tx < end.tx ? 1 : -1;
  const sy = ty < end.ty ? 1 : -1;
  let err = dx - dy;
  while (tx !== end.tx || ty !== end.ty) {
    const doubled = 2 * err;
    if (doubled > -dy) {
      err -= dy;
      tx += sx;
    }
    if (doubled < dx) {
      err += dx;
      ty += sy;
    }
    if (tx === end.tx && ty === end.ty) break;
    if (tx < 0 || ty < 0 || tx >= map.width || ty >= map.height) return false;
    const tile = map.ground[ty * map.width + tx] ?? 0;
    if (map.collision[ty * map.width + tx] && !isWallMass(tile) && !isCurtainTile(tile)) return false;
  }
  return true;
}

export function ladderAt(map: MapData, x: number, y: number): Spawn | null {
  let best: Spawn | null = null;
  let bestGap = 16;
  for (const spawn of map.spawns) {
    if (spawn.kind !== 'ladder' || spawn.toX === undefined || spawn.toY === undefined) continue;
    const gap = Math.hypot(spawn.x - x, spawn.y - y);
    if (gap < bestGap) {
      best = spawn;
      bestGap = gap;
    }
  }
  return best;
}

export function houseDoor(spawn: Spawn): boolean {
  return spawn.kind === 'door' && spawn.toZone === 'house';
}

export function nearestRampart(map: MapData, x: number, y: number, radius = 6): { x: number; y: number } | null {
  const origin = tileOf(map, x, y);
  let best: { x: number; y: number } | null = null;
  let bestD = radius + 1;
  for (let ty = origin.ty - radius; ty <= origin.ty + radius; ty++) {
    for (let tx = origin.tx - radius; tx <= origin.tx + radius; tx++) {
      if (tx < 0 || ty < 0 || tx >= map.width || ty >= map.height) continue;
      const tile = map.ground[ty * map.width + tx] ?? 0;
      if (!isRampartTile(tile) && !isLadderTile(tile)) continue;
      if (map.collision[ty * map.width + tx]) continue;
      const d = Math.abs(tx - origin.tx) + Math.abs(ty - origin.ty);
      if (d < bestD) {
        bestD = d;
        best = { x: tx * map.tileWidth + 8, y: ty * map.tileWidth + 14 };
      }
    }
  }
  return best;
}

export function wallFoe(state: GameState, map: MapData, guard: Actor, range: number): Actor | null {
  let best: Actor | null = null;
  let bestD = range;
  for (const actor of state.actors) {
    if (actor.kind !== 'mob' || !actor.alive || actor.ally || actor.pet) continue;
    const gap = Math.hypot(actor.x - guard.x, actor.y - guard.y);
    if (gap > bestD) continue;
    if (!shotLine(map, guard.x, guard.y, actor.x, actor.y)) continue;
    best = actor;
    bestD = gap;
  }
  return best;
}
