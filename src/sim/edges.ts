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
    const cx = Math.floor(candidate.x / map.tileWidth);
    const cy = Math.floor(candidate.y / map.tileWidth);
    const gap = Math.abs(alongOf(cx, cy, here.edge) - along);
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
