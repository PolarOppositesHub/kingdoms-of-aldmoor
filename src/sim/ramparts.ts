import type { Actor, GameState, MapData, Spawn } from './types';
import { bodyBlocked, tileOf } from './map';
import { isElevatedRoofTile, isRoofWalkTile } from './rooftops';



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

/** Rampart deck, ladder tops, and rooftop walks sit above the street. */
export function elevatedTile(id: number): boolean {
  return isRampartTile(id) || isLadderTopTile(id) || (id >= 289 && id <= 405) || isElevatedRoofTile(id);
}

export function elevatedAt(map: MapData, x: number, y: number, high?: boolean): boolean {
  if (high !== undefined) return high;
  const { tx, ty } = tileOf(map, x, y);
  if (tx < 0 || ty < 0 || tx >= map.width || ty >= map.height) return false;
  if (map.under && (map.under[ty * map.width + tx] ?? 0) !== 0) return true;
  return elevatedTile(map.ground[ty * map.width + tx] ?? 0);
}

/** Melee cannot cross between the wall walk and the ground. */
export function meleeHeightBlocked(map: MapData, ax: number, ay: number, bx: number, by: number, aHigh?: boolean, bHigh?: boolean): boolean {
  return elevatedAt(map, ax, ay, aHigh) !== elevatedAt(map, bx, by, bHigh);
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

export function ladderAt(map: MapData, x: number, y: number, high?: boolean): Spawn | null {
  const { tx, ty } = tileOf(map, x, y);
  const tile = tx >= 0 && ty >= 0 && tx < map.width && ty < map.height ? (map.ground[ty * map.width + tx] ?? 0) : 0;
  const onWall = high !== undefined
    ? high
    : (map.under && (map.under[ty * map.width + tx] ?? 0) !== 0)
      ? true
      : isRampartTile(tile) || isLadderTopTile(tile) || (tile >= 289 && tile <= 405) || isRoofWalkTile(tile);
  let best: Spawn | null = null;
  let bestGap = 28;
  for (const spawn of map.spawns) {
    if (spawn.kind !== 'ladder' || spawn.toX === undefined || spawn.toY === undefined) continue;
    const down = spawn.name.endsWith('down');
    if (onWall && !down) continue;
    if (!onWall && down) continue;
    const gap = Math.hypot(spawn.x - x, spawn.y - y);
    if (gap < bestGap) {
      best = spawn;
      bestGap = gap;
    }
  }
  if (best) return best;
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

function walkableTile(map: MapData, tx: number, ty: number): boolean {
  if (tx < 0 || ty < 0 || tx >= map.width || ty >= map.height) return false;
  return map.collision[ty * map.width + tx] === 0;
}

/** Stand the hero on a walkable landing, never inside a parapet or wall. */
export function ladderLanding(map: MapData, ladder: Spawn): { x: number; y: number } {
  const tw = map.tileWidth || 16;
  const destX = ladder.toX ?? ladder.x;
  const destY = ladder.toY ?? ladder.y;
  const startTx = Math.floor(destX / tw);
  const startTy = Math.floor(destY / tw);
  const goingDown = ladder.name.endsWith('down');
  const tryTile = (tx: number, ty: number) => {
    if (!walkableTile(map, tx, ty)) return null;
    const tile = map.ground[ty * map.width + tx] ?? 0;
    if (goingDown && (isRampartTile(tile) || isLadderTopTile(tile) || (tile >= 289 && tile <= 405) || isRoofWalkTile(tile))) return null;
    const x = tx * tw + 8;
    const y = ty * tw + 14;
    return { x, y };
  };
  const direct = tryTile(startTx, startTy);
  if (direct) return direct;
  for (let radius = 1; radius <= 4; radius++) {
    for (let ty = startTy - radius; ty <= startTy + radius; ty++) {
      for (let tx = startTx - radius; tx <= startTx + radius; tx++) {
        const spot = tryTile(tx, ty);
        if (spot) return spot;
      }
    }
  }
  if (goingDown) {
    const up = map.spawns.find((spawn) => spawn.kind === 'ladder' && !spawn.name.endsWith('down') && Math.hypot((spawn.toX ?? 0) - ladder.x, (spawn.toY ?? 0) - ladder.y) < 24);
    if (up) {
      const gx = Math.floor(up.x / tw);
      const gy = Math.floor(up.y / tw);
      const spot = tryTile(gx, gy);
      if (spot) return spot;
    }
  }
  return { x: destX, y: destY };
}

export function climbLadder(player: { x: number; y: number; path: Array<{ x: number; y: number }>; high?: boolean; defId?: string }, map: MapData, ladder: Spawn): void {
  const land = ladderLanding(map, ladder);
  player.x = land.x;
  player.y = land.y;
  player.path = [];
  player.high = !ladder.name.endsWith('down');
}

export function houseDoor(spawn: Spawn): boolean {
  return spawn.kind === 'door' && spawn.toZone === 'house';
}

function walkLaneTile(map: MapData, tx: number, ty: number): boolean {
  if (tx < 0 || ty < 0 || tx >= map.width || ty >= map.height) return false;
  if (map.collision[ty * map.width + tx]) return false;
  const id = map.ground[ty * map.width + tx] ?? 0;
  return isRampartTile(id) || isLadderTopTile(id);
}

/** Center of a north-south rampart walk, so feet sit on the plank lane instead of the open edge. */
export function rampartLaneCenter(map: MapData, x: number, y: number): number | null {
  const { tx, ty } = tileOf(map, x, y);
  if (!walkLaneTile(map, tx, ty)) return null;
  const north = walkLaneTile(map, tx, ty - 1) || walkLaneTile(map, tx - 1, ty - 1) || walkLaneTile(map, tx + 1, ty - 1);
  const south = walkLaneTile(map, tx, ty + 1) || walkLaneTile(map, tx - 1, ty + 1) || walkLaneTile(map, tx + 1, ty + 1);
  if (!north && !south) return null;
  let left = tx;
  let right = tx;
  while (walkLaneTile(map, left - 1, ty)) left -= 1;
  while (walkLaneTile(map, right + 1, ty)) right += 1;
  const tw = map.tileWidth || 16;
  return ((left + right + 1) * tw) / 2;
}

/** Ease feet onto the plank lane unless the walker is stepping sideways off the wall. */
export function settleRampartLane(map: MapData, actor: { x: number; y: number }, sideways = false): void {
  if (sideways) return;
  const center = rampartLaneCenter(map, actor.x, actor.y);
  if (center == null) return;
  const next = actor.x + Math.max(-1.5, Math.min(1.5, center - actor.x));
  if (!bodyBlocked(map, next, actor.y, 2, 2, false)) actor.x = next;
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
