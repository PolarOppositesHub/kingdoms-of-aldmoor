/**
 * Outdoor zone lines. A hero changes zone only by stepping onto an open
 * border tile. The arrival is the same fraction along the far edge.
 * A walled border has no open tile, so only a real gap can be used.
 * Sea doors stay ships. They are not a land edge.
 */

import { isSeaDoor } from './sea';
import type { Dir, MapData, Spawn } from './types';

export type Edge = 'n' | 's' | 'e' | 'w';

const EDGE_TILES = 1;
const DOOR_INSET = 16;
/** Tiles of road either side of a border door still count as that zoneline. */
export const PASS_ALONG = 8;
/** Open ground this close to the door, inland of it, still zones. */
/** How far inland of a door we still look for the road it belongs to. */
const PASS_ROAD = 8;
const PATH_GROUND = new Set([4, 5, 9]);

const maps = new Map<string, MapData>();

export function registerEdgeMaps(zones: Map<string, MapData> | Record<string, MapData>): void {
  const source = zones instanceof Map ? zones : new Map(Object.entries(zones));
  maps.clear();
  for (const [id, map] of source) maps.set(map.zoneId || id, map);
}

export function isOutdoorMap(map: MapData): boolean {
  return map.width >= 200 && map.height >= 200;
}

export function nearestEdge(tx: number, ty: number, w: number, h: number): { edge: Edge; inset: number } {
  const dist: Record<Edge, number> = { w: tx, e: w - 1 - tx, n: ty, s: h - 1 - ty };
  let edge: Edge = 'n';
  let inset = dist.n;
  for (const key of ['w', 'e', 's'] as const) {
    if (dist[key] < inset) {
      inset = dist[key];
      edge = key;
    }
  }
  return { edge, inset };
}

function opposite(edge: Edge): Edge {
  if (edge === 'n') return 's';
  if (edge === 's') return 'n';
  if (edge === 'e') return 'w';
  return 'e';
}

function alongOf(tx: number, ty: number, edge: Edge): number {
  return edge === 'w' || edge === 'e' ? ty : tx;
}

function lengthOf(map: MapData, edge: Edge): number {
  return edge === 'w' || edge === 'e' ? map.height : map.width;
}

function solid(map: MapData, tx: number, ty: number): boolean {
  if (tx < 0 || ty < 0 || tx >= map.width || ty >= map.height) return true;
  return map.collision[ty * map.width + tx] !== 0;
}

function swim(map: MapData, tx: number, ty: number): boolean {
  if (!map.swim || tx < 0 || ty < 0 || tx >= map.width || ty >= map.height) return false;
  return map.swim[ty * map.width + tx] !== 0;
}

function openLand(map: MapData, tx: number, ty: number): boolean {
  return !solid(map, tx, ty) && !swim(map, tx, ty);
}

function feet(map: MapData, tx: number, ty: number): { x: number; y: number } {
  const tile = map.tileWidth;
  return { x: tx * tile + tile / 2, y: ty * tile + tile - 2 };
}

function isPath(map: MapData, tx: number, ty: number): boolean {
  if (tx < 0 || ty < 0 || tx >= map.width || ty >= map.height) return false;
  return PATH_GROUND.has(map.ground[ty * map.width + tx]);
}

function spawnTile(map: MapData, spawn: Spawn): { tx: number; ty: number } {
  return { tx: Math.floor(spawn.x / map.tileWidth), ty: Math.floor(spawn.y / map.tileWidth) };
}

interface RoadEdge {
  stamp: string;
  /** Outermost path tiles of each road that belongs to this door, as `inset,along`. */
  tiles: Set<string>;
}

const roadCache = new WeakMap<Spawn, RoadEdge>();

/**
 * The road that belongs to a border door, reduced to the row closest to the
 * edge. A path a few tiles off the door's own square is still that road.
 * Each connected stretch keeps its own outer row, so a side path is not dropped
 * because some other stretch sits closer to the edge.
 */
function roadEdge(map: MapData, spawn: Spawn, edge: Edge, doorAlong: number, maxInset: number): RoadEdge {
  const stamp = `${spawn.x},${spawn.y}`;
  const cached = roadCache.get(spawn);
  if (cached && cached.stamp === stamp) return cached;
  const band = new Map<string, { tx: number; ty: number; inset: number; along: number }>();
  for (let inset = 0; inset <= maxInset; inset += 1) {
    for (let delta = -PASS_ALONG; delta <= PASS_ALONG; delta += 1) {
      const along = doorAlong + delta;
      const tile = tileOn(map, edge, along, inset);
      if (!isPath(map, tile.tx, tile.ty) || swim(map, tile.tx, tile.ty)) continue;
      band.set(`${tile.tx},${tile.ty}`, { tx: tile.tx, ty: tile.ty, inset, along });
    }
  }
  const seen = new Set<string>();
  const tiles = new Set<string>();
  for (const start of band.values()) {
    const id = `${start.tx},${start.ty}`;
    if (seen.has(id) || Math.abs(start.along - doorAlong) > 2) continue;
    const component: Array<{ inset: number; along: number }> = [];
    const queue = [start];
    seen.add(id);
    for (let index = 0; index < queue.length; index += 1) {
      const tile = queue[index];
      component.push(tile);
      for (const [dx, dy] of [[1, 0], [-1, 0], [0, 1], [0, -1]] as const) {
        const next = band.get(`${tile.tx + dx},${tile.ty + dy}`);
        if (!next) continue;
        const key = `${next.tx},${next.ty}`;
        if (seen.has(key)) continue;
        seen.add(key);
        queue.push(next);
      }
    }
    let outer = component[0].inset;
    for (const tile of component) if (tile.inset < outer) outer = tile.inset;
    for (const tile of component) {
      if (tile.inset === outer) tiles.add(`${tile.inset},${tile.along}`);
    }
  }
  const result = { stamp, tiles };
  roadCache.set(spawn, result);
  return result;
}

/**
 * True when this tile is part of an outdoor border door's crossing:
 * the door itself, the open ground beside it, and the path that meets the
 * border, including a road that reaches the edge off the door's own square.
 * Stone, water, and the rest of the edge are not part of the pass.
 * A solid path tile here is an invisible wall; openBorderRoads clears it.
 */
/** Building doors can sit near a map edge. Only a door into another outdoor zone is a border crossing. */
function outdoorExit(spawn: Spawn): boolean {
  if (!spawn.toZone) return false;
  if (maps.size === 0) return true;
  const dest = maps.get(spawn.toZone);
  return Boolean(dest && isOutdoorMap(dest));
}

export function inBorderPass(map: MapData, spawn: Spawn, tx: number, ty: number): boolean {
  if (isSeaDoor(map.zoneId, spawn)) return false;
  if (!outdoorExit(spawn)) return false;
  const here = nearestEdge(tx, ty, map.width, map.height);
  const door = spawnTile(map, spawn);
  const atDoor = nearestEdge(door.tx, door.ty, map.width, map.height);
  if (here.edge !== atDoor.edge || atDoor.inset > DOOR_INSET) return false;
  const doorAlong = alongOf(door.tx, door.ty, here.edge);
  const along = alongOf(tx, ty, here.edge);
  const alongGap = Math.abs(along - doorAlong);
  if (alongGap > PASS_ALONG) return false;
  // The gate is the path where the road meets the border. A door seated a few
  // tiles off that path still uses the path, so the side of the road zones.
  // Tiles inland of that row do not, or an arrival just inside the gate would
  // be thrown straight back out.
  let gate = atDoor.inset;
  for (let inset = atDoor.inset; inset <= atDoor.inset + PASS_ROAD; inset += 1) {
    const tile = tileOn(map, here.edge, doorAlong, inset);
    if (!isPath(map, tile.tx, tile.ty) || swim(map, tile.tx, tile.ty) || solid(map, tile.tx, tile.ty)) continue;
    gate = inset;
    break;
  }
  if (here.inset === gate && (isPath(map, tx, ty) || (alongGap <= 2 && openLand(map, tx, ty)))) return true;
  const road = roadEdge(map, spawn, here.edge, doorAlong, atDoor.inset + PASS_ROAD);
  const spot = `${here.inset},${along}`;
  if (road.tiles.has(spot) && isPath(map, tx, ty)) return true;
  // The shoulder of that outer road still looks like the way through.
  if (!openLand(map, tx, ty)) return false;
  return road.tiles.has(`${here.inset},${along - 1}`) || road.tiles.has(`${here.inset},${along + 1}`);
}

function landDoors(map: MapData, edge: Edge): Spawn[] {
  const found: Spawn[] = [];
  for (const spawn of map.spawns) {
    if (spawn.kind !== 'door' || !spawn.toZone) continue;
    if (isSeaDoor(map.zoneId, spawn)) continue;
    const dest = maps.get(spawn.toZone);
    if (!dest || !isOutdoorMap(dest)) continue;
    const tx = Math.floor(spawn.x / map.tileWidth);
    const ty = Math.floor(spawn.y / map.tileWidth);
    const here = nearestEdge(tx, ty, map.width, map.height);
    if (here.edge !== edge || here.inset > DOOR_INSET) continue;
    found.push(spawn);
  }
  return found;
}

function facingOf(edge: Edge): Dir {
  return edge;
}

function tileOn(map: MapData, edge: Edge, along: number, inset: number): { tx: number; ty: number } {
  const clamped = Math.max(0, Math.min(lengthOf(map, edge) - 1, along));
  if (edge === 'n') return { tx: clamped, ty: inset };
  if (edge === 's') return { tx: clamped, ty: map.height - 1 - inset };
  if (edge === 'w') return { tx: inset, ty: clamped };
  return { tx: map.width - 1 - inset, ty: clamped };
}

function returnDoor(dest: MapData, fromZone: string, edge: Edge): Spawn | null {
  let best: Spawn | null = null;
  let bestScore = Infinity;
  for (const spawn of dest.spawns) {
    if (spawn.kind !== 'door' || spawn.toZone !== fromZone) continue;
    if (isSeaDoor(dest.zoneId, spawn)) continue;
    const tile = spawnTile(dest, spawn);
    const here = nearestEdge(tile.tx, tile.ty, dest.width, dest.height);
    const score = (here.edge === edge ? 0 : 100) + here.inset;
    if (score < bestScore) {
      bestScore = score;
      best = spawn;
    }
  }
  return best;
}

/** Keep the offset from the road: two tiles beside the door arrive two tiles beside the far door. */
function mappedAlong(map: MapData, door: Spawn, dest: MapData, along: number, destEdge: Edge): number {
  const src = spawnTile(map, door);
  const srcEdge = nearestEdge(src.tx, src.ty, map.width, map.height).edge;
  const srcAlong = alongOf(src.tx, src.ty, srcEdge);
  const back = returnDoor(dest, map.zoneId, destEdge);
  if (!back) {
    const srcLen = Math.max(1, lengthOf(map, srcEdge) - 1);
    const destLen = Math.max(1, lengthOf(dest, destEdge) - 1);
    return Math.round((along / srcLen) * destLen);
  }
  const destTile = spawnTile(dest, back);
  const backEdge = nearestEdge(destTile.tx, destTile.ty, dest.width, dest.height).edge;
  const backAlong = alongOf(destTile.tx, destTile.ty, backEdge);
  return backAlong + (along - srcAlong);
}

function inAnyPass(map: MapData, tx: number, ty: number): boolean {
  for (const spawn of map.spawns) {
    if (spawn.kind !== 'door' || !spawn.toZone) continue;
    if (inBorderPass(map, spawn, tx, ty)) return true;
  }
  return false;
}

function landOn(dest: MapData, edge: Edge, along: number): { x: number; y: number } | null {
  for (let inset = 8; inset <= 14; inset += 1) {
    for (let delta = 0; delta <= 16; delta += 1) {
      for (const sign of delta === 0 ? [0] : [-delta, delta]) {
        const spot = tileOn(dest, edge, along + sign, inset);
        if (!openLand(dest, spot.tx, spot.ty)) continue;
        if (inAnyPass(dest, spot.tx, spot.ty)) continue;
        const at = feet(dest, spot.tx, spot.ty);
        if (dest.spawns.some((spawn) => spawn.kind === 'door' && spawn.toZone && Math.hypot(spawn.x - at.x, spawn.y - at.y) < 28)) continue;
        return at;
      }
    }
  }
  for (let inset = 3; inset <= 12; inset += 1) {
    for (let delta = 0; delta <= 16; delta += 1) {
      for (const sign of delta === 0 ? [0] : [-delta, delta]) {
        const spot = tileOn(dest, edge, along + sign, inset);
        if (!openLand(dest, spot.tx, spot.ty)) continue;
        return feet(dest, spot.tx, spot.ty);
      }
    }
  }
  return null;
}

function arrivalEdge(dest: MapData, fromZone: string, fallback: Edge): Edge {
  const back = returnDoor(dest, fromZone, fallback);
  if (!back) return fallback;
  const tile = spawnTile(dest, back);
  return nearestEdge(tile.tx, tile.ty, dest.width, dest.height).edge;
}

function landNearDoor(dest: MapData, door: Spawn, alongDelta: number): { x: number; y: number } | null {
  const tile = spawnTile(dest, door);
  const here = nearestEdge(tile.tx, tile.ty, dest.width, dest.height);
  const cx = dest.width / 2;
  const cy = dest.height / 2;
  const inwardX = Math.sign(cx - tile.tx) || 0;
  const inwardY = Math.sign(cy - tile.ty) || 0;
  const alongX = here.edge === 'n' || here.edge === 's' ? 1 : 0;
  const alongY = here.edge === 'w' || here.edge === 'e' ? 1 : 0;
  for (let dist = 3; dist <= 10; dist += 1) {
    for (let delta = 0; delta <= 8; delta += 1) {
      for (const sign of delta === 0 ? [0] : [-delta, delta]) {
        const tx = tile.tx + inwardX * dist + alongX * (alongDelta + sign);
        const ty = tile.ty + inwardY * dist + alongY * (alongDelta + sign);
        if (!openLand(dest, tx, ty)) continue;
        if (Math.hypot(tx - tile.tx, ty - tile.ty) < 2) continue;
        return feet(dest, tx, ty);
      }
    }
  }
  return landOn(dest, here.edge, alongOf(tile.tx, tile.ty, here.edge) + alongDelta);
}

function hopTo(map: MapData, door: Spawn, along: number, facing: Dir): EdgeHop | null {
  const dest = maps.get(door.toZone ?? '');
  if (!dest) return null;
  const here = nearestEdge(Math.floor(door.x / map.tileWidth), Math.floor(door.y / map.tileWidth), map.width, map.height);
  const fallback = opposite(here.inset <= 24 ? here.edge : facing);
  const back = returnDoor(dest, map.zoneId, fallback);
  const src = spawnTile(map, door);
  const srcEdge = nearestEdge(src.tx, src.ty, map.width, map.height);
  const srcAlong = alongOf(src.tx, src.ty, srcEdge.edge);
  const alongDelta = along - srcAlong;
  if (back) {
    const backTile = spawnTile(dest, back);
    const backPlace = nearestEdge(backTile.tx, backTile.ty, dest.width, dest.height);
    if (backPlace.inset > 16 || here.inset > 16) {
      const spot = landNearDoor(dest, back, alongDelta);
      if (!spot) return null;
      return { zoneId: dest.zoneId, x: spot.x, y: spot.y, facing };
    }
  }
  const destEdge = arrivalEdge(dest, map.zoneId, fallback);
  const destAlong = mappedAlong(map, door, dest, along, destEdge);
  const spot = landOn(dest, destEdge, destAlong);
  if (!spot) return null;
  return { zoneId: dest.zoneId, x: spot.x, y: spot.y, facing };
}

/** Seat a land door on a chosen edge and along, on open ground. Map files stay as drawn. */
export function seatDoorOnEdge(map: MapData, spawn: Spawn, edge: Edge, along: number, others: Spawn[]): boolean {
  let best: { tx: number; ty: number; score: number } | null = null;
  for (let inset = 2; inset <= 10; inset += 1) {
    for (let delta = 0; delta <= 18; delta += 1) {
      for (const sign of delta === 0 ? [0] : [-delta, delta]) {
        const tile = tileOn(map, edge, along + sign, inset);
        if (!openLand(map, tile.tx, tile.ty)) continue;
        const spot = feet(map, tile.tx, tile.ty);
        if (others.some((door) => door !== spawn && Math.hypot(door.x - spot.x, door.y - spot.y) < 28)) continue;
        const road = isPath(map, tile.tx, tile.ty);
        const score = (road ? 0 : 30) + Math.abs(sign) * 8 + Math.abs(inset - 4);
        if (!best || score < best.score) best = { tx: tile.tx, ty: tile.ty, score };
      }
    }
  }
  if (!best) return false;
  const spot = feet(map, best.tx, best.ty);
  spawn.x = spot.x;
  spawn.y = spot.y;
  return true;
}

export interface EdgeHop {
  zoneId: string;
  x: number;
  y: number;
  facing: Dir;
}

/**
 * If the hero is standing on an open border tile, step through to the
 * outdoor neighbor at the matching fraction of the far edge.
 */
export function edgeCross(map: MapData, x: number, y: number): EdgeHop | null {
  if (!isOutdoorMap(map) || maps.size === 0) return null;
  const tx = Math.floor(x / map.tileWidth);
  const ty = Math.floor(y / map.tileWidth);
  const here = nearestEdge(tx, ty, map.width, map.height);
  if (here.inset > EDGE_TILES) return null;
  if (!openLand(map, tx, ty)) return null;
  const doors = landDoors(map, here.edge);
  if (!doors.length) return null;
  const along = alongOf(tx, ty, here.edge);
  let door = doors[0];
  let best = Infinity;
  for (const candidate of doors) {
    const spot = spawnTile(map, candidate);
    const gap = Math.abs(alongOf(spot.tx, spot.ty, here.edge) - along);
    if (gap < best) {
      best = gap;
      door = candidate;
    }
  }
  return hopTo(map, door, along, facingOf(here.edge));
}

/** A road tile beside a border door. Lands the same way as stepping off the map edge. */
export function passHop(map: MapData, x: number, y: number): EdgeHop | null {
  if (!isOutdoorMap(map) || maps.size === 0) return null;
  const tx = Math.floor(x / map.tileWidth);
  const ty = Math.floor(y / map.tileWidth);
  if (!openLand(map, tx, ty)) return null;
  let door: Spawn | null = null;
  let best = Infinity;
  let bestInset = Infinity;
  const here = nearestEdge(tx, ty, map.width, map.height);
  const along = alongOf(tx, ty, here.edge);
  for (const spawn of map.spawns) {
    if (spawn.kind !== 'door' || !spawn.toZone || !outdoorExit(spawn) || !inBorderPass(map, spawn, tx, ty)) continue;
    const spot = spawnTile(map, spawn);
    const at = nearestEdge(spot.tx, spot.ty, map.width, map.height);
    const gap = Math.abs(alongOf(spot.tx, spot.ty, here.edge) - along);
    // Two gates on one road: the one nearer the border is the one you walk into.
    if (gap < best || (gap === best && at.inset < bestInset)) {
      best = gap;
      bestInset = at.inset;
      door = spawn;
    }
  }
  if (!door) return null;
  return hopTo(map, door, along, facingOf(here.edge));
}

/** Interior mouths and any leftover door trigger. Offset from the door is kept. */
export function doorHop(map: MapData, spawn: Spawn, x: number, y: number): EdgeHop | null {
  if (!spawn.toZone) return null;
  const dest = maps.get(spawn.toZone);
  if (!dest || !isOutdoorMap(map) || !isOutdoorMap(dest)) return null;
  const tx = Math.floor(x / map.tileWidth);
  const ty = Math.floor(y / map.tileWidth);
  const here = nearestEdge(tx, ty, map.width, map.height);
  const along = alongOf(tx, ty, here.edge);
  const facing = facingOf(here.inset <= 24 ? here.edge : 's');
  return hopTo(map, spawn, along, facing);
}

/**
 * A path tile in a border pass that still has collision is an invisible wall.
 * Clear those tiles in memory. Stone, water, and every other border stay shut.
 * Map files are not rewritten.
 */
export function openBorderRoads(zones: Map<string, MapData> | Record<string, MapData>): number {
  const source = zones instanceof Map ? [...zones.values()] : Object.values(zones);
  let opened = 0;
  for (const map of source) {
    if (!isOutdoorMap(map)) continue;
    for (const edge of ['n', 's', 'e', 'w'] as const) {
      for (const door of landDoors(map, edge)) {
        const at = spawnTile(map, door);
        const place = nearestEdge(at.tx, at.ty, map.width, map.height);
        const along = alongOf(at.tx, at.ty, edge);
        for (let delta = -PASS_ALONG; delta <= PASS_ALONG; delta += 1) {
          for (let inset = 0; inset <= place.inset + PASS_ROAD; inset += 1) {
            const tile = tileOn(map, edge, along + delta, inset);
            if (!inBorderPass(map, door, tile.tx, tile.ty) || !isPath(map, tile.tx, tile.ty) || swim(map, tile.tx, tile.ty)) continue;
            const index = tile.ty * map.width + tile.tx;
            if (map.collision[index] === 0) continue;
            map.collision[index] = 0;
            opened += 1;
          }
        }
      }
    }
  }
  return opened;
}
