/**
 * Keep ordinary wilderness packs off the gate line.
 * Guards and wall archers still fight anything that walks or is trained in.
 * The opening raid is spawned later by the prologue and is not a map spawn.
 */
import type { ContentDb, MapData, Spawn } from './types';
import { bodyBlocked } from './map';
import { GATE_WATCH_PX, gateCenter } from './gateWatch';
import { isHarmlessWildlife } from './wildlife';
import { wallGuard } from './ramparts';

/** Wall archers shoot this far. Matches systems.ts. */
export const WALL_ARCHER_RANGE = 168;
/** Extra tiles so a wandering pack does not start the load-in fight. */
export const CITY_MOB_PAD = 56;
export const CITY_MOB_CLEARANCE = Math.max(GATE_WATCH_PX, WALL_ARCHER_RANGE) + CITY_MOB_PAD;

const SKIP = new Set(['wall_guard', 'wall_archer', 'town_guard', 'raid_goblin']);

function hostile(content: ContentDb, spawn: Spawn): boolean {
  if (spawn.kind !== 'mob') return false;
  if (SKIP.has(spawn.defId)) return false;
  if (spawn.defId.startsWith('fringe_') && SKIP.has(spawn.defId.slice(7))) return false;
  if (wallGuard(spawn.defId)) return false;
  const def = content.mobs[spawn.defId] ?? content.mobs[spawn.defId.replace(/^fringe_/, '')];
  if (!def || def.aggroRange <= 0) return false;
  if (isHarmlessWildlife(def)) return false;
  return true;
}

function threats(map: MapData): Array<{ x: number; y: number }> {
  const spots: Array<{ x: number; y: number }> = [];
  const gate = gateCenter(map);
  if (gate) spots.push(gate);
  for (const spawn of map.spawns) {
    if (spawn.kind !== 'mob' && spawn.kind !== 'npc') continue;
    if (spawn.defId === 'town_guard' || spawn.defId === 'wall_guard' || spawn.defId === 'wall_archer') {
      spots.push({ x: spawn.x, y: spawn.y });
    }
  }
  return spots;
}

function tooClose(spots: Array<{ x: number; y: number }>, x: number, y: number): boolean {
  return spots.some((spot) => Math.hypot(spot.x - x, spot.y - y) < CITY_MOB_CLEARANCE);
}

function outdoorTile(map: MapData, tx: number, ty: number): boolean {
  if (tx < 1 || ty < 1 || tx >= map.width - 1 || ty >= map.height - 1) return false;
  const index = ty * map.width + tx;
  if (map.collision[index]) return false;
  if (map.safe[index]) return false;
  if (map.swim?.[index]) return false;
  const tile = map.ground[index] ?? 0;
  if (tile >= 406 && tile <= 457) return false;
  const x = tx * map.tileWidth + 8;
  const y = ty * map.tileWidth + 14;
  return !bodyBlocked(map, x, y, 5, 3, true);
}

function pushOne(map: MapData, spawn: Spawn, spots: Array<{ x: number; y: number }>, taken: Set<number>): boolean {
  const nearest = spots.reduce(
    (best, spot) => {
      const gap = Math.hypot(spot.x - spawn.x, spot.y - spawn.y);
      return gap < best.gap ? { spot, gap } : best;
    },
    { spot: spots[0]!, gap: Number.POSITIVE_INFINITY },
  );
  let dx = spawn.x - nearest.spot.x;
  let dy = spawn.y - nearest.spot.y;
  const len = Math.hypot(dx, dy) || 1;
  dx /= len;
  dy /= len;
  const startTx = Math.floor(spawn.x / map.tileWidth);
  const startTy = Math.floor(spawn.y / map.tileWidth);
  for (let step = 1; step <= 36; step++) {
    for (const side of [0, 1, -1, 2, -2, 3, -3, 5, -5]) {
      const tx = Math.round(startTx + dx * step + -dy * side);
      const ty = Math.round(startTy + dy * step + dx * side);
      if (!outdoorTile(map, tx, ty)) continue;
      const index = ty * map.width + tx;
      if (taken.has(index)) continue;
      const x = tx * map.tileWidth + 8;
      const y = ty * map.tileWidth + 14;
      if (tooClose(spots, x, y)) continue;
      spawn.x = x;
      spawn.y = y;
      taken.add(index);
      return true;
    }
  }
  let best: { tx: number; ty: number; score: number } | null = null;
  for (let ty = 1; ty < map.height - 1; ty++) {
    for (let tx = 1; tx < map.width - 1; tx++) {
      if (!outdoorTile(map, tx, ty)) continue;
      const index = ty * map.width + tx;
      if (taken.has(index)) continue;
      const x = tx * map.tileWidth + 8;
      const y = ty * map.tileWidth + 14;
      if (tooClose(spots, x, y)) continue;
      const score = (tx - startTx) ** 2 + (ty - startTy) ** 2;
      if (!best || score < best.score) best = { tx, ty, score };
    }
  }
  if (!best) return false;
  spawn.x = best.tx * map.tileWidth + 8;
  spawn.y = best.ty * map.tileWidth + 14;
  taken.add(best.ty * map.width + best.tx);
  return true;
}

/** Move hostile map spawns outside gate-watch and wall-archer range. */
export function pushCityMobs(map: MapData, content: ContentDb): number {
  if (map.width < 200 || map.height < 200) return 0;
  const spots = threats(map);
  if (!spots.length) return 0;
  const taken = new Set<number>();
  for (const spawn of map.spawns) {
    if (spawn.kind !== 'mob') continue;
    taken.add(Math.floor(spawn.y / map.tileWidth) * map.width + Math.floor(spawn.x / map.tileWidth));
  }
  let moved = 0;
  for (const spawn of map.spawns) {
    if (!hostile(content, spawn)) continue;
    const tx = Math.floor(spawn.x / map.tileWidth);
    const ty = Math.floor(spawn.y / map.tileWidth);
    const safe = tx >= 0 && ty >= 0 && tx < map.width && ty < map.height && map.safe[ty * map.width + tx];
    if (!safe && !tooClose(spots, spawn.x, spawn.y)) continue;
    taken.delete(ty * map.width + tx);
    if (pushOne(map, spawn, spots, taken)) moved += 1;
    else taken.add(ty * map.width + tx);
  }
  return moved;
}
