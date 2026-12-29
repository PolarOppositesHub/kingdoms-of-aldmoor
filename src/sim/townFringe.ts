/**
 * The first stretch of land outside a town or racial city.
 * Distance is chebyshev tiles from the nearest safe town tile.
 * Map tiles are not edited. Only mob spawn points and stand-in creatures change.
 */
import type { ContentDb, MapData, MobDef, Spawn } from './types';
import { bodyBlocked } from './map';
import { isHarmlessWildlife } from './wildlife';
import { rewriteFringeLoot } from './lootPass';

/** Tiles of open ground outside the walls that should stay level 1–5. */
export const TOWN_FRINGE_RADIUS = 22;

/** A safe yard smaller than this is a camp, not a town. */
const MIN_TOWN_TILES = 12;

export function softenCreatureName(name: string): string {
  return name
    .replace(/\bstags\b/gi, 'fawns')
    .replace(/\bstag\b/gi, 'fawn')
    .replace(/\bbucks\b/gi, 'fawns')
    .replace(/\bbuck\b/gi, 'fawn')
    .replace(/\bbulls\b/gi, 'calves')
    .replace(/\bbull\b/gi, 'calf')
    .replace(/\balphas\b/gi, 'young')
    .replace(/\balpha\b/gi, 'young')
    .replace(/\bdire\b/gi, 'young')
    .replace(/\belders\b/gi, 'young')
    .replace(/\belder\b/gi, 'young')
    .replace(/\bgreat\b/gi, 'young')
    .replace(/\bgiants\b/gi, 'young')
    .replace(/\bgiant\b/gi, 'young')
    .replace(/\bancients\b/gi, 'young')
    .replace(/\bancient\b/gi, 'young')
    .replace(/\s+/g, ' ')
    .trim();
}

function hashId(id: string): number {
  let hash = 0;
  for (let i = 0; i < id.length; i++) hash = (hash * 33 + id.charCodeAt(i)) >>> 0;
  return hash;
}

/** A level 1–5 stand-in that can wait by the gate in place of a tougher creature. */
export function fringeStandIn(mob: MobDef): MobDef {
  const level = 1 + (hashId(mob.id) % 5);
  const ratio = Math.min(1, level / Math.max(1, mob.level));
  const wildlife = isHarmlessWildlife(mob);
  return {
    ...mob,
    id: `fringe_${mob.id}`,
    name: softenCreatureName(mob.name),
    level,
    hp: Math.max(8, Math.round(mob.hp * ratio)),
    ac: Math.max(0, Math.round(mob.ac * ratio)),
    attack: Math.max(1, Math.round(mob.attack * ratio)),
    xp: Math.max(1, Math.round(mob.xp * ratio)),
    aggroRange: wildlife ? 0 : mob.aggroRange,
    assistRange: wildlife ? 0 : Math.min(mob.assistRange, 48),
    named: false,
    rare: false,
    coinMin: Math.max(0, Math.round(mob.coinMin * ratio)),
    coinMax: Math.max(0, Math.round(mob.coinMax * ratio)),
  };
}

function outdoor(map: MapData): boolean {
  return map.width >= 200 && map.height >= 200;
}

function walkable(map: MapData, tx: number, ty: number): boolean {
  if (tx < 0 || ty < 0 || tx >= map.width || ty >= map.height) return false;
  return map.collision[ty * map.width + tx] === 0;
}

/** Chebyshev distance to the nearest safe tile of a town. -1 where there is no town. */
export function townFringeDistance(map: MapData): Int16Array | null {
  if (!outdoor(map)) return null;
  const count = map.width * map.height;
  const town = new Uint8Array(count);
  const seen = new Uint8Array(count);
  let any = false;
  for (let start = 0; start < count; start++) {
    if (!map.safe[start] || seen[start]) continue;
    const queue = [start];
    seen[start] = 1;
    let size = 0;
    for (let i = 0; i < queue.length; i++) {
      const index = queue[i];
      size += 1;
      const tx = index % map.width;
      const ty = Math.floor(index / map.width);
      for (const [dx, dy] of [
        [1, 0],
        [-1, 0],
        [0, 1],
        [0, -1],
      ] as const) {
        const nx = tx + dx;
        const ny = ty + dy;
        if (nx < 0 || ny < 0 || nx >= map.width || ny >= map.height) continue;
        const next = ny * map.width + nx;
        if (seen[next] || !map.safe[next]) continue;
        seen[next] = 1;
        queue.push(next);
      }
    }
    if (size < MIN_TOWN_TILES) continue;
    any = true;
    for (const index of queue) town[index] = 1;
  }
  if (!any) return null;
  const dist = new Int16Array(count);
  dist.fill(-1);
  let ring: number[] = [];
  for (let index = 0; index < count; index++) {
    if (!town[index]) continue;
    dist[index] = 0;
    ring.push(index);
  }
  for (let radius = 0; radius < TOWN_FRINGE_RADIUS && ring.length; radius++) {
    const next: number[] = [];
    for (const index of ring) {
      const tx = index % map.width;
      const ty = Math.floor(index / map.width);
      for (let dy = -1; dy <= 1; dy++) {
        for (let dx = -1; dx <= 1; dx++) {
          if (!dx && !dy) continue;
          const nx = tx + dx;
          const ny = ty + dy;
          if (nx < 0 || ny < 0 || nx >= map.width || ny >= map.height) continue;
          const at = ny * map.width + nx;
          if (dist[at] !== -1) continue;
          dist[at] = radius + 1;
          next.push(at);
        }
      }
    }
    ring = next;
  }
  return dist;
}

function ensureStandIn(content: ContentDb, def: MobDef): MobDef {
  const id = `fringe_${def.id}`;
  const existing = content.mobs[id];
  if (existing) return existing;
  const stand = fringeStandIn(def);
  rewriteFringeLoot(stand, content.items);
  content.mobs[id] = stand;
  return stand;
}

function feet(map: MapData, tx: number, ty: number): { x: number; y: number } {
  const tw = map.tileWidth || 16;
  return { x: tx * tw + tw / 2, y: ty * tw + tw - 2 };
}

function placeable(map: MapData, dist: Int16Array, tx: number, ty: number, taken: Set<number>): boolean {
  if (tx < 0 || ty < 0 || tx >= map.width || ty >= map.height) return false;
  const index = ty * map.width + tx;
  if (dist[index] !== -1 && dist[index] <= TOWN_FRINGE_RADIUS) return false;
  if (!walkable(map, tx, ty)) return false;
  if (map.swim?.[index]) return false;
  if (taken.has(index)) return false;
  const spot = feet(map, tx, ty);
  if (bodyBlocked(map, spot.x, spot.y, 5, 3, true)) return false;
  return true;
}

function pushOut(map: MapData, dist: Int16Array, tx: number, ty: number, taken: Set<number>): { tx: number; ty: number } | null {
  let cx = 0;
  let cy = 0;
  let n = 0;
  for (let index = 0; index < dist.length; index++) {
    if (dist[index] !== 0) continue;
    cx += index % map.width;
    cy += Math.floor(index / map.width);
    n += 1;
  }
  cx = n ? cx / n : tx;
  cy = n ? cy / n : ty;
  const dx = tx - cx;
  const dy = ty - cy;
  const len = Math.hypot(dx, dy) || 1;
  const ux = dx / len;
  const uy = dy / len;
  const limit = Math.max(map.width, map.height);
  for (let step = TOWN_FRINGE_RADIUS + 1; step < limit; step++) {
    const bx = Math.round(cx + ux * step);
    const by = Math.round(cy + uy * step);
    const shifts = [0, 1, -1, 2, -2, 3, -3, 4, -4, 6, -6, 8, -8, 12, -12];
    for (const side of shifts) {
      const px = bx + Math.round(-uy * side * 2);
      const py = by + Math.round(ux * side * 2);
      if (placeable(map, dist, px, py, taken)) return { tx: px, ty: py };
    }
  }
  const idealX = cx + ux * (TOWN_FRINGE_RADIUS + 8);
  const idealY = cy + uy * (TOWN_FRINGE_RADIUS + 8);
  let best: { tx: number; ty: number; score: number } | null = null;
  for (let ty = 1; ty < map.height - 1; ty++) {
    for (let tx = 1; tx < map.width - 1; tx++) {
      if (!placeable(map, dist, tx, ty, taken)) continue;
      const score = (tx - idealX) ** 2 + (ty - idealY) ** 2;
      if (!best || score < best.score) best = { tx, ty, score };
    }
  }
  return best ? { tx: best.tx, ty: best.ty } : null;
}

/**
 * High-level spawns beside a town move farther out.
 * A level 1–5 stand-in, with a softer name when the old one sounded tougher, keeps the spot.
 */
export function applyTownFringe(map: MapData, content: ContentDb): { moved: number; replaced: number; stuck: number } {
  const tally = { moved: 0, replaced: 0, stuck: 0 };
  const dist = townFringeDistance(map);
  if (!dist) return tally;
  const taken = new Set<number>();
  for (const spawn of map.spawns) {
    if (spawn.kind !== 'mob') continue;
    const tx = Math.floor(spawn.x / map.tileWidth);
    const ty = Math.floor(spawn.y / map.tileWidth);
    if (tx < 0 || ty < 0 || tx >= map.width || ty >= map.height) continue;
    taken.add(ty * map.width + tx);
  }
  const extras: Spawn[] = [];
  for (const spawn of map.spawns) {
    if (spawn.kind !== 'mob' || spawn.defId.startsWith('fringe_')) continue;
    const tx = Math.floor(spawn.x / map.tileWidth);
    const ty = Math.floor(spawn.y / map.tileWidth);
    if (tx < 0 || ty < 0 || tx >= map.width || ty >= map.height) continue;
    const index = ty * map.width + tx;
    const away = dist[index];
    if (away < 0 || away > TOWN_FRINGE_RADIUS) continue;
    const def = content.mobs[spawn.defId];
    if (!def || def.level < 6) continue;
    const stand = ensureStandIn(content, def);
    const oldX = spawn.x;
    const oldY = spawn.y;
    taken.delete(index);
    const next = pushOut(map, dist, tx, ty, taken);
    if (next) {
      const spot = feet(map, next.tx, next.ty);
      spawn.x = spot.x;
      spawn.y = spot.y;
      taken.add(next.ty * map.width + next.tx);
      extras.push({
        kind: 'mob',
        name: stand.name,
        x: oldX,
        y: oldY,
        defId: stand.id,
        sprite: spawn.sprite,
      });
      taken.add(index);
      tally.moved += 1;
    } else if (!def.named && !def.rare) {
      spawn.defId = stand.id;
      spawn.name = stand.name;
      taken.add(index);
      tally.replaced += 1;
    } else {
      taken.add(index);
      tally.stuck += 1;
    }
  }
  map.spawns.push(...extras);
  return tally;
}
