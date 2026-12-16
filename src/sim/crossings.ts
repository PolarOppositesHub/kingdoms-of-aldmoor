import { inBorderPass, registerEdgeMaps } from './edges';
import { bodyBlocked, tryMove } from './map';
import { placeFerrySigns } from './wayfinding';
import { TICK_MS, type Dir, type MapData, type Spawn } from './types';

/**
 * Outdoor zone lines. Map v28 stays as drawn. This only slides a door off a
 * fence onto the open road, and sets the arrival on the far side of that
 * door so walking forward cannot zone straight back.
 */

const TRIGGER = 14;
const FOOT_RX = 5;
const FOOT_RY = 3;
const SPEED = 74;
/** How far a held key carries you while we still care about a bounce. */
const WALK_TICKS = 75;

/** Fence, palisade, post, wall, and stone. Water is not a flank; standing on it still moves. */
const FENCE = new Set([10, 11, 23, 24, 28, 29, 30, 31, 32]);
const BLOCK_STAND = new Set([
  7, 8, 10, 11, 12, 13, 14, 15, 16, 17, 18, 19, 20, 21, 22, 23, 24, 25, 27, 28, 29, 30, 31, 32, 33, 34, 35, 36, 37, 38,
  39, 40, 41, 42, 43, 44, 53, 54, 61, 62,
]);

export interface ArrivalShift {
  zoneId: string;
  x: number;
  y: number;
  toX: number;
  toY: number;
  facing: Dir;
}

export interface CrossingChange {
  from: string;
  name: string;
  to: string;
  kind: 'door' | 'arrival';
  before: string;
  after: string;
}

export const arrivalShifts: ArrivalShift[] = [];

const settled = new WeakSet<MapData>();
let lastChanges: CrossingChange[] = [];

type Edge = 'n' | 's' | 'e' | 'w';

interface DoorRef {
  spawn: Spawn;
  map: MapData;
}

function outdoor(map: MapData): boolean {
  return map.width >= 200 && map.height >= 200;
}

function groundAt(map: MapData, tx: number, ty: number): number {
  if (tx < 0 || ty < 0 || tx >= map.width || ty >= map.height) return 0;
  return map.ground[ty * map.width + tx];
}

function solidAt(map: MapData, tx: number, ty: number): boolean {
  if (tx < 0 || ty < 0 || tx >= map.width || ty >= map.height) return true;
  return map.collision[ty * map.width + tx] !== 0;
}

function isRoad(tile: number): boolean {
  return tile === 4 || tile === 5 || tile === 9;
}

function standsOpen(map: MapData, tx: number, ty: number): boolean {
  if (solidAt(map, tx, ty)) return false;
  return !BLOCK_STAND.has(groundAt(map, tx, ty));
}

function feet(tx: number, ty: number, tile = 16): { x: number; y: number } {
  return { x: tx * tile + tile / 2, y: ty * tile + tile - 2 };
}

function nearestEdge(tx: number, ty: number, w: number, h: number): { edge: Edge; inset: number } {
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

function inward(edge: Edge): [number, number] {
  if (edge === 'n') return [0, 1];
  if (edge === 's') return [0, -1];
  if (edge === 'w') return [1, 0];
  return [-1, 0];
}

function alongOf(tx: number, ty: number, edge: Edge): number {
  return edge === 'w' || edge === 'e' ? ty : tx;
}

/** Facing when you leave through this edge: you keep walking that way. */
export function exitFacing(map: MapData, x: number, y: number): Dir | undefined {
  if (!outdoor(map)) return undefined;
  const tx = Math.floor(x / map.tileWidth);
  const ty = Math.floor(y / map.tileWidth);
  const { edge, inset } = nearestEdge(tx, ty, map.width, map.height);
  if (inset > 24) return undefined;
  return edge;
}

function tileOfDoor(spawn: Spawn, map: MapData): { tx: number; ty: number } {
  return { tx: Math.floor(spawn.x / map.tileWidth), ty: Math.floor(spawn.y / map.tileWidth) };
}

function flankedByFence(map: MapData, tx: number, ty: number, edge: Edge): boolean {
  const along: [number, number] = edge === 'n' || edge === 's' ? [1, 0] : [0, 1];
  let neg = false;
  let pos = false;
  for (let d = 1; d <= 3; d++) {
    if (FENCE.has(groundAt(map, tx - along[0] * d, ty - along[1] * d))) neg = true;
    if (FENCE.has(groundAt(map, tx + along[0] * d, ty + along[1] * d))) pos = true;
  }
  return neg && pos;
}

function roadCloserToEdge(map: MapData, tx: number, ty: number, edge: Edge): boolean {
  const toward = { n: [0, -1], s: [0, 1], w: [-1, 0], e: [1, 0] }[edge];
  const along: [number, number] = edge === 'n' || edge === 's' ? [1, 0] : [0, 1];
  for (let step = 1; step <= 12; step++) {
    for (let a = -4; a <= 4; a++) {
      const x = tx + toward[0] * step + along[0] * a;
      const y = ty + toward[1] * step + along[1] * a;
      if (isRoad(groundAt(map, x, y)) && standsOpen(map, x, y)) return true;
    }
  }
  return false;
}

function doorNeedsSeat(map: MapData, spawn: Spawn): boolean {
  const { tx, ty } = tileOfDoor(spawn, map);
  if (!standsOpen(map, tx, ty)) return true;
  const { edge, inset } = nearestEdge(tx, ty, map.width, map.height);
  if (inset > 24) return false;
  return flankedByFence(map, tx, ty, edge) && roadCloserToEdge(map, tx, ty, edge);
}

function consider(
  map: MapData,
  spawn: Spawn,
  others: Spawn[],
  x: number,
  y: number,
  score: number,
  best: { x: number; y: number; score: number } | null,
): { x: number; y: number; score: number } | null {
  if (!standsOpen(map, x, y)) return best;
  const spot = feet(x, y, map.tileWidth);
  if (bodyBlocked(map, spot.x, spot.y, FOOT_RX, FOOT_RY, false)) return best;
  if (others.some((door) => door !== spawn && Math.hypot(door.x - spot.x, door.y - spot.y) < 22)) return best;
  if (!best || score < best.score) return { x, y, score };
  return best;
}

function seatDoor(map: MapData, spawn: Spawn, others: Spawn[]): boolean {
  const { tx, ty } = tileOfDoor(spawn, map);
  const { edge, inset } = nearestEdge(tx, ty, map.width, map.height);
  const gate = inset <= 24 && flankedByFence(map, tx, ty, edge) && roadCloserToEdge(map, tx, ty, edge);
  const toward = { n: [0, -1], s: [0, 1], w: [-1, 0], e: [1, 0] }[edge];
  const along: [number, number] = edge === 'n' || edge === 's' ? [1, 0] : [0, 1];
  let best: { x: number; y: number; score: number } | null = null;
  if (gate) {
    for (let step = 1; step <= 14; step++) {
      for (let a = -6; a <= 6; a++) {
        const x = tx + toward[0] * step + along[0] * a;
        const y = ty + toward[1] * step + along[1] * a;
        const road = isRoad(groundAt(map, x, y));
        // Outermost road on this column. A gate one tile off the posts is still the fence.
        best = consider(map, spawn, others, x, y, (road ? 0 : 80) + Math.abs(a) * 40 + (14 - step), best);
      }
    }
  } else {
    for (let r = 1; r <= 6; r++) {
      for (let dy = -r; dy <= r; dy++) {
        for (let dx = -r; dx <= r; dx++) {
          if (Math.max(Math.abs(dx), Math.abs(dy)) !== r) continue;
          const road = isRoad(groundAt(map, tx + dx, ty + dy));
          best = consider(map, spawn, others, tx + dx, ty + dy, (road ? 0 : 40) + r, best);
        }
      }
    }
  }
  if (!best) return false;
  const spot = feet(best.x, best.y, map.tileWidth);
  spawn.x = spot.x;
  spawn.y = spot.y;
  return true;
}

function doorPoints(map: MapData): Array<{ x: number; y: number }> {
  return map.spawns.filter((spawn) => spawn.kind === 'door' && spawn.toZone).map((spawn) => ({ x: spawn.x, y: spawn.y }));
}

/**
 * Walk the way the traveler is facing. A good arrival is clear of every door
 * once the portal lock ends, and the first steps are not a wall.
 */
export function forwardStays(map: MapData, x: number, y: number, facing: Dir, doors = doorPoints(map)): boolean {
  const dir: [number, number] = facing === 'n' ? [0, -1] : facing === 's' ? [0, 1] : facing === 'w' ? [-1, 0] : [1, 0];
  const step = SPEED * (TICK_MS / 1000);
  let px = x;
  let py = y;
  let moved = 0;
  let lock = 800;
  for (let i = 0; i < WALK_TICKS; i++) {
    const next = tryMove(map, px, py, dir[0] * step, dir[1] * step, FOOT_RX, FOOT_RY, false);
    moved += Math.hypot(next.x - px, next.y - py);
    px = next.x;
    py = next.y;
    if (lock > 0) {
      lock = Math.max(0, lock - TICK_MS);
      if (i === 12 && moved < 6) return false;
      continue;
    }
    if (doors.some((door) => Math.hypot(door.x - px, door.y - py) < TRIGGER)) return false;
  }
  return moved >= 48;
}

/** The road back, when this zone has one on the arrival edge. Interior mouths are not on the same column as that road. */
function returnAlong(dest: MapData, edge: Edge, sourceZone: string, fallback: number): number {
  let best = fallback;
  let bestD = Infinity;
  let found = false;
  for (const spawn of dest.spawns) {
    if (spawn.kind !== 'door' || spawn.toZone !== sourceZone) continue;
    const tx = Math.floor(spawn.x / dest.tileWidth);
    const ty = Math.floor(spawn.y / dest.tileWidth);
    const here = nearestEdge(tx, ty, dest.width, dest.height);
    if (here.edge !== edge) continue;
    const along = alongOf(tx, ty, edge);
    const gap = Math.abs(along - fallback);
    if (!found || gap < bestD) {
      found = true;
      bestD = gap;
      best = along;
    }
  }
  return best;
}

function pickLanding(dest: MapData, edge: Edge, cross: number, facing: Dir): { x: number; y: number } | null {
  const doors = doorPoints(dest);
  let best: { x: number; y: number; score: number } | null = null;
  const [fx, fy] = inward(edge);
  for (let inset = 4; inset <= 18; inset++) {
    for (let a = -12; a <= 12; a++) {
      let tx = 0;
      let ty = 0;
      if (edge === 'n') {
        ty = inset;
        tx = cross + a;
      } else if (edge === 's') {
        ty = dest.height - 1 - inset;
        tx = cross + a;
      } else if (edge === 'w') {
        tx = inset;
        ty = cross + a;
      } else {
        tx = dest.width - 1 - inset;
        ty = cross + a;
      }
      if (!standsOpen(dest, tx, ty)) continue;
      if (dest.spawns.some((spawn) => spawn.kind === 'door' && spawn.toZone && inBorderPass(dest, spawn, tx, ty))) continue;
      const here = nearestEdge(tx, ty, dest.width, dest.height);
      if (here.edge !== edge || here.inset > 18) continue;
      const spot = feet(tx, ty, dest.tileWidth);
      if (bodyBlocked(dest, spot.x, spot.y, FOOT_RX, FOOT_RY, false)) continue;
      if (doors.some((door) => Math.hypot(door.x - spot.x, door.y - spot.y) < 22)) continue;
      const ahead = doors.some((door) => {
        const dx = door.x - spot.x;
        const dy = door.y - spot.y;
        const forward = dx * fx + dy * fy;
        const side = Math.abs(dx * fy - dy * fx);
        return forward >= -8 && forward < 170 && side < 24;
      });
      if (ahead) continue;
      if (!forwardStays(dest, spot.x, spot.y, facing, doors)) continue;
      const road = isRoad(groundAt(dest, tx, ty));
      const score = (road ? 0 : 40) + Math.abs(a) * 30 + Math.abs(inset - 8);
      if (!best || score < best.score) best = { x: spot.x, y: spot.y, score };
    }
  }
  return best ? { x: best.x, y: best.y } : null;
}

function mapsOf(zones: Map<string, MapData> | Record<string, MapData>): Map<string, MapData> {
  if (zones instanceof Map) return zones;
  return new Map(Object.entries(zones));
}

/** Slide outdoor doors onto the open road and park arrivals inside the new zone. Idempotent. */
export function settleCrossings(zones: Map<string, MapData> | Record<string, MapData>): CrossingChange[] {
  const maps = mapsOf(zones);
  const sample = maps.values().next().value as MapData | undefined;
  if (sample && settled.has(sample)) return lastChanges;
  const changes: CrossingChange[] = [];
  const shifts: ArrivalShift[] = [];
  const doors: DoorRef[] = [];
  for (const map of maps.values()) {
    if (!outdoor(map)) continue;
    for (const spawn of map.spawns) {
      if (spawn.kind !== 'door' || !spawn.toZone) continue;
      const dest = maps.get(spawn.toZone);
      if (!dest || !outdoor(dest)) continue;
      doors.push({ spawn, map });
    }
  }
  for (const door of doors) {
    if (!doorNeedsSeat(door.map, door.spawn)) continue;
    const before = `${Math.floor(door.spawn.x / 16)},${Math.floor(door.spawn.y / 16)}`;
    const others = door.map.spawns.filter((spawn) => spawn.kind === 'door');
    if (!seatDoor(door.map, door.spawn, others)) continue;
    const after = `${Math.floor(door.spawn.x / 16)},${Math.floor(door.spawn.y / 16)}`;
    changes.push({
      from: door.map.zoneId,
      name: door.spawn.name,
      to: door.spawn.toZone ?? '',
      kind: 'door',
      before,
      after,
    });
  }
  for (const door of doors) {
    const dest = maps.get(door.spawn.toZone ?? '');
    if (!dest) continue;
    const { tx, ty } = tileOfDoor(door.spawn, door.map);
    const src = nearestEdge(tx, ty, door.map.width, door.map.height);
    const edge = opposite(src.edge);
    const facing = src.edge;
    const fallback = alongOf(tx, ty, src.edge);
    // An edge door already names its road. An interior mouth does not, so follow the door that leads back.
    const cross = src.inset > 24 ? returnAlong(dest, edge, door.map.zoneId, fallback) : fallback;
    const next = pickLanding(dest, edge, cross, facing);
    if (!next || door.spawn.toX === undefined || door.spawn.toY === undefined) continue;
    const oldX = door.spawn.toX;
    const oldY = door.spawn.toY;
    if (Math.hypot(next.x - oldX, next.y - oldY) < 8) continue;
    door.spawn.toX = next.x;
    door.spawn.toY = next.y;
    shifts.push({ zoneId: dest.zoneId, x: oldX, y: oldY, toX: next.x, toY: next.y, facing });
    changes.push({
      from: door.map.zoneId,
      name: door.spawn.name,
      to: dest.zoneId,
      kind: 'arrival',
      before: `${Math.floor(oldX / 16)},${Math.floor(oldY / 16)}`,
      after: `${Math.floor(next.x / 16)},${Math.floor(next.y / 16)}`,
    });
  }
  arrivalShifts.length = 0;
  arrivalShifts.push(...shifts);
  lastChanges = changes;
  for (const map of maps.values()) {
    placeFerrySigns(map);
    settled.add(map);
  }
  registerEdgeMaps(maps);
  return changes;
}

/** A save standing on an arrival this pass moved wakes on the new tile, facing into the zone. */
export function shiftArrival(zoneId: string, x: number, y: number): { x: number; y: number; facing: Dir } | null {
  let best: ArrivalShift | null = null;
  let bestD = 28;
  for (const shift of arrivalShifts) {
    if (shift.zoneId !== zoneId) continue;
    const gap = Math.hypot(shift.x - x, shift.y - y);
    if (gap < bestD) {
      bestD = gap;
      best = shift;
    }
  }
  if (!best) return null;
  return { x: best.toX, y: best.toY, facing: best.facing };
}
