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
export function inBorderPass(map: MapData, spawn: Spawn, tx: number, ty: number): boolean {
  if (isSeaDoor(map.zoneId, spawn)) return false;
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

function landOn(dest: MapData, edge: Edge, along: number): { x: number; y: number } | null {
  for (let inset = 3; inset <= 10; inset += 1) {
    for (let delta = 0; delta <= 14; delta += 1) {
      for (const sign of delta === 0 ? [0] : [-delta, delta]) {
        const spot = tileOn(dest, edge, along + sign, inset);
        if (!openLand(dest, spot.tx, spot.ty)) continue;
        return feet(dest, spot.tx, spot.ty);
      }
    }
  }
  return null;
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
  const dest = maps.get(door.toZone ?? '');
  if (!dest) return null;
  const srcLen = Math.max(1, lengthOf(map, here.edge) - 1);
  const destEdge = opposite(here.edge);
  const destLen = Math.max(1, lengthOf(dest, destEdge) - 1);
  const destAlong = Math.round((along / srcLen) * destLen);
  const spot = landOn(dest, destEdge, destAlong);
  if (!spot) return null;
  return { zoneId: dest.zoneId, x: spot.x, y: spot.y, facing: facingOf(here.edge) };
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
    if (spawn.kind !== 'door' || !spawn.toZone || !inBorderPass(map, spawn, tx, ty)) continue;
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
  const dest = maps.get(door.toZone ?? '');
  if (!dest) return null;
  const facing = facingOf(here.edge);
  if (typeof door.toX === 'number' && typeof door.toY === 'number') {
    const ax = Math.floor(door.toX / dest.tileWidth);
    const ay = Math.floor(door.toY / dest.tileWidth);
    if (openLand(dest, ax, ay)) return { zoneId: dest.zoneId, x: door.toX, y: door.toY, facing };
  }
  const srcLen = Math.max(1, lengthOf(map, here.edge) - 1);
  const destEdge = opposite(here.edge);
  const destLen = Math.max(1, lengthOf(dest, destEdge) - 1);
  const destAlong = Math.round((along / srcLen) * destLen);
  const spot = landOn(dest, destEdge, destAlong);
  if (!spot) return null;
  return { zoneId: dest.zoneId, x: spot.x, y: spot.y, facing };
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
