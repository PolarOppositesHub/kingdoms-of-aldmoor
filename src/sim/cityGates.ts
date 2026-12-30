/**
 * Walled-city gates and the night postern.
 * Mouth tiles stay open by day. After dark they close, and the player
 * still has a gatekeeper hail and a marked postern so nobody is trapped.
 */

import type { GameState, MapData } from './types';
import { bodyBlocked, tileOf } from './map';
import { elevatedTile, isCurtainTile, isLadderTile, isParapetTile, isRampartTile, isWallMass } from './ramparts';
import { terrainGroup } from '../game/autotile';
import { gatesClosedAt, worldHour } from './worldClock';
import { getPlayer } from './state';

export interface CityGate {
  id: string;
  /** Collision tiles that seal the passage between the gatehouse piers. */
  mouths: Array<{ tx: number; ty: number }>;
  /** Road tiles the closed portcullis is drawn across. */
  road: Array<{ tx: number; ty: number }>;
  axis: 'ns' | 'ew';
  inner: { x: number; y: number };
  outer: { x: number; y: number };
  cx: number;
  cy: number;
}

export interface CityPostern {
  x: number;
  y: number;
  inner: { x: number; y: number };
  outer: { x: number; y: number };
}

const PREPARED = new WeakSet<MapData>();

function walkable(map: MapData, tx: number, ty: number): boolean {
  if (tx < 0 || ty < 0 || tx >= map.width || ty >= map.height) return false;
  return map.collision[ty * map.width + tx] === 0;
}

function safeAt(map: MapData, tx: number, ty: number): boolean {
  if (tx < 0 || ty < 0 || tx >= map.width || ty >= map.height) return false;
  return map.safe[ty * map.width + tx] !== 0;
}

function wallAt(map: MapData, tx: number, ty: number): boolean {
  if (tx < 0 || ty < 0 || tx >= map.width || ty >= map.height) return false;
  return isWallMass(map.ground[ty * map.width + tx] ?? 0);
}

function curtainCount(map: MapData): number {
  let n = 0;
  for (let i = 0; i < map.ground.length; i++) {
    if (isCurtainTile(map.ground[i] ?? 0)) n += 1;
  }
  return n;
}

export function isWalledCity(map: MapData): boolean {
  return map.width >= 48 && map.height >= 48 && curtainCount(map) > 20;
}

function gateSeal(map: MapData, tx: number, ty: number): boolean {
  const wall = (nx: number, ny: number) => wallAt(map, nx, ny);
  for (let dist = 1; dist <= 8; dist++) {
    if (wall(tx - dist, ty) && wall(tx + dist, ty)) return true;
    if (wall(tx, ty - dist) && wall(tx, ty + dist)) return true;
  }
  return false;
}

function tileCenter(map: MapData, tx: number, ty: number): { x: number; y: number } {
  const tw = map.tileWidth || 16;
  return { x: tx * tw + tw / 2, y: ty * tw + tw / 2 };
}

function nearestWalk(map: MapData, tx: number, ty: number, wantSafe: boolean, radius = 8): { x: number; y: number } | null {
  let best: { x: number; y: number; d: number } | null = null;
  for (let dy = -radius; dy <= radius; dy++) {
    for (let dx = -radius; dx <= radius; dx++) {
      const nx = tx + dx;
      const ny = ty + dy;
      if (!walkable(map, nx, ny)) continue;
      if (safeAt(map, nx, ny) !== wantSafe) continue;
      const d = Math.abs(dx) + Math.abs(dy);
      if (!best || d < best.d) best = { ...tileCenter(map, nx, ny), d };
    }
  }
  return best ? { x: best.x, y: best.y } : null;
}

function clusterMouths(tiles: Array<{ tx: number; ty: number }>): Array<Array<{ tx: number; ty: number }>> {
  const left = new Set(tiles.map((tile) => `${tile.tx},${tile.ty}`));
  const groups: Array<Array<{ tx: number; ty: number }>> = [];
  while (left.size) {
    const start = left.values().next().value as string;
    left.delete(start);
    const [sx, sy] = start.split(',').map(Number);
    const group = [{ tx: sx, ty: sy }];
    const stack = [{ tx: sx, ty: sy }];
    while (stack.length) {
      const cur = stack.pop()!;
      for (const [dx, dy] of [[1, 0], [-1, 0], [0, 1], [0, -1], [1, 1], [1, -1], [-1, 1], [-1, -1]] as const) {
        const key = `${cur.tx + dx},${cur.ty + dy}`;
        if (!left.has(key)) continue;
        left.delete(key);
        const next = { tx: cur.tx + dx, ty: cur.ty + dy };
        group.push(next);
        stack.push(next);
      }
    }
    groups.push(group);
  }
  return groups;
}

function groundId(map: MapData, tx: number, ty: number): number {
  if (tx < 0 || ty < 0 || tx >= map.width || ty >= map.height) return 0;
  return map.ground[ty * map.width + tx] ?? 0;
}

function isRoadTile(map: MapData, tx: number, ty: number): boolean {
  return terrainGroup(groundId(map, tx, ty)) === 'path';
}

function scanWall(map: MapData, tx: number, ty: number, dx: number, dy: number, max = 8): number | null {
  for (let dist = 1; dist <= max; dist++) {
    if (wallAt(map, tx + dx * dist, ty + dy * dist)) return dist;
  }
  return null;
}

function roadBetweenPiers(map: MapData, tx: number, ty: number): 'ns' | 'ew' | null {
  if (!walkable(map, tx, ty) || !isRoadTile(map, tx, ty)) return null;
  const ground = groundId(map, tx, ty);
  if (isRampartTile(ground) || isParapetTile(ground) || isLadderTile(ground) || elevatedTile(ground)) return null;
  const west = scanWall(map, tx, ty, -1, 0);
  const east = scanWall(map, tx, ty, 1, 0);
  const north = scanWall(map, tx, ty, 0, -1);
  const south = scanWall(map, tx, ty, 0, 1);
  if (west && east && west + east <= 8) return 'ns';
  if (north && south && north + south <= 8) return 'ew';
  if (gateSeal(map, tx, ty) && ((west && east) || (north && south))) return west && east ? 'ns' : 'ew';
  return null;
}

function pathRun(map: MapData, tx: number, ty: number, axis: 'x' | 'y'): number[] {
  const road = (n: number) => (axis === 'x' ? isRoadTile(map, n, ty) && walkable(map, n, ty) : isRoadTile(map, tx, n) && walkable(map, tx, n));
  if (!road(axis === 'x' ? tx : ty)) return [];
  let lo = axis === 'x' ? tx : ty;
  let hi = lo;
  while (road(lo - 1) && hi - (lo - 1) < 6) lo -= 1;
  while (road(hi + 1) && hi + 1 - lo < 6) hi += 1;
  const run: number[] = [];
  for (let n = lo; n <= hi; n++) run.push(n);
  return run;
}

function sealTile(map: MapData, tx: number, ty: number): boolean {
  if (!walkable(map, tx, ty)) return false;
  const id = groundId(map, tx, ty);
  // Rampart decks stay walkable so the wall watch can still move. Curtain and road tiles seal the cut.
  if (id >= 406 && id <= 457) return false;
  return isRoadTile(map, tx, ty) || isCurtainTile(id);
}

/**
 * The road cut through the curtain: full width between the gatehouse piers,
 * including the wall band the road crosses. Approach tiles beside the piers are not the opening.
 */
function gatePassage(map: MapData, road: Array<{ tx: number; ty: number }>, axis: 'ns' | 'ew'): {
  road: Array<{ tx: number; ty: number }>;
  mouths: Array<{ tx: number; ty: number }>;
} {
  const seed = road[0]!;
  if (axis === 'ns') {
    let cols: number[] = [];
    for (let ty = seed.ty - 3; ty <= seed.ty + 4; ty++) {
      for (let tx = seed.tx - 2; tx <= seed.tx + 3; tx++) {
        const run = pathRun(map, tx, ty, 'x');
        if (!run.length || run.length > 4) continue;
        if (!run.some((col) => Math.abs(col - seed.tx) <= 2)) continue;
        if (run.length > cols.length) cols = run;
      }
    }
    if (!cols.length) cols = [...new Set(road.map((tile) => tile.tx))].sort((a, b) => a - b);
    const minTx = cols[0]!;
    const maxTx = cols[cols.length - 1]!;
    let band0 = seed.ty;
    let band1 = seed.ty;
    let found = false;
    for (let ty = seed.ty - 3; ty <= seed.ty + 4; ty++) {
      const pier = wallAt(map, minTx - 1, ty) || wallAt(map, maxTx + 1, ty);
      const cut = cols.some((tx) => wallAt(map, tx, ty));
      if (!cut && !pier) continue;
      if (!cut) continue;
      if (!found) {
        band0 = ty;
        band1 = ty;
        found = true;
      } else if (ty === band1 + 1) {
        band1 = ty;
      } else if (ty < band0 && ty === band0 - 1) {
        band0 = ty;
      }
    }
    if (!found) {
      band0 = seed.ty;
      band1 = seed.ty;
    }
    // South face is the last wall row of the cut, where the 3/4 facade drops toward the street.
    let faceTy = band1;
    for (let ty = band1; ty >= band0; ty--) {
      if (cols.some((tx) => wallAt(map, tx, ty))) {
        faceTy = ty;
        break;
      }
    }
    const face = cols.map((tx) => ({ tx, ty: faceTy }));
    const mouths: Array<{ tx: number; ty: number }> = [];
    for (let ty = band0; ty <= band1; ty++) {
      for (const tx of cols) {
        if (sealTile(map, tx, ty)) mouths.push({ tx, ty });
      }
    }
    // If the cut itself has no sealable road tile, close the road row that meets the wall.
    const sealedRoad = mouths.some((tile) => isRoadTile(map, tile.tx, tile.ty));
    if (!sealedRoad) {
      for (const ty of [band0 - 1, band1 + 1]) {
        for (const tx of cols) {
          if (isRoadTile(map, tx, ty) && sealTile(map, tx, ty)) mouths.push({ tx, ty });
        }
      }
    } else {
      for (const ty of [band0, band1]) {
        for (const tx of cols) {
          if (isRoadTile(map, tx, ty) && sealTile(map, tx, ty) && !mouths.some((tile) => tile.tx === tx && tile.ty === ty)) {
            mouths.push({ tx, ty });
          }
        }
      }
      for (const ty of [band1 + 1, band0 - 1]) {
        const rowHasWall = cols.some((tx) => wallAt(map, tx, ty));
        if (rowHasWall) continue;
        let added = false;
        for (const tx of cols) {
          if (isRoadTile(map, tx, ty) && sealTile(map, tx, ty)) {
            mouths.push({ tx, ty });
            added = true;
          }
        }
        if (added) break;
      }
    }
    return { road: face.length ? face : road, mouths: mouths.length ? mouths : face };
  }

  let rows: number[] = [];
  for (let tx = seed.tx - 3; tx <= seed.tx + 4; tx++) {
    for (let ty = seed.ty - 2; ty <= seed.ty + 3; ty++) {
      const run = pathRun(map, tx, ty, 'y');
      if (!run.length || run.length > 4) continue;
      if (!run.some((row) => Math.abs(row - seed.ty) <= 2)) continue;
      if (run.length > rows.length) rows = run;
    }
  }
  if (!rows.length) rows = [...new Set(road.map((tile) => tile.ty))].sort((a, b) => a - b);
  const minTy = rows[0]!;
  const maxTy = rows[rows.length - 1]!;
  let band0 = seed.tx;
  let band1 = seed.tx;
  let found = false;
  for (let tx = seed.tx - 3; tx <= seed.tx + 4; tx++) {
    const cut = rows.some((ty) => wallAt(map, tx, ty));
    if (!cut) continue;
    if (!found) {
      band0 = tx;
      band1 = tx;
      found = true;
    } else if (tx === band1 + 1) {
      band1 = tx;
    } else if (tx < band0 && tx === band0 - 1) {
      band0 = tx;
    }
  }
  if (!found) {
    band0 = seed.tx;
    band1 = seed.tx;
  }
  const faceTx = band1;
  const face = rows.map((ty) => ({ tx: faceTx, ty }));
  const mouths: Array<{ tx: number; ty: number }> = [];
  for (let tx = band0; tx <= band1; tx++) {
    for (const ty of rows) {
      if (sealTile(map, tx, ty)) mouths.push({ tx, ty });
    }
  }
  for (const tx of [band0 - 1, band1 + 1]) {
    for (const ty of rows) {
      if (isRoadTile(map, tx, ty) && sealTile(map, tx, ty)) mouths.push({ tx, ty });
    }
  }
  return { road: face.length ? face : road, mouths: mouths.length ? mouths : face };
}

function growRoad(map: MapData, seed: Array<{ tx: number; ty: number }>): Array<{ tx: number; ty: number }> {
  const seen = new Set(seed.map((tile) => `${tile.tx},${tile.ty}`));
  const road = seed.map((tile) => ({ tx: tile.tx, ty: tile.ty }));
  const stack = [...road];
  while (stack.length) {
    const cur = stack.pop()!;
    for (const [dx, dy] of [[1, 0], [-1, 0], [0, 1], [0, -1]] as const) {
      const tx = cur.tx + dx;
      const ty = cur.ty + dy;
      const key = `${tx},${ty}`;
      if (seen.has(key) || !walkable(map, tx, ty) || !isRoadTile(map, tx, ty)) continue;
      const ground = groundId(map, tx, ty);
      if (isRampartTile(ground) || isParapetTile(ground) || isLadderTile(ground) || elevatedTile(ground)) continue;
      if (road.length >= 8) continue;
      const nearSeed = seed.some((tile) => Math.abs(tile.tx - tx) + Math.abs(tile.ty - ty) <= 2);
      if (!nearSeed && !roadBetweenPiers(map, tx, ty) && !gateSeal(map, tx, ty)) continue;
      seen.add(key);
      const next = { tx, ty };
      road.push(next);
      stack.push(next);
    }
  }
  return road;
}

function dedupeGates(gates: CityGate[]): CityGate[] {
  const kept: CityGate[] = [];
  for (const gate of gates) {
    const dup = kept.find((other) => Math.hypot(other.cx - gate.cx, other.cy - gate.cy) < 48 || (Math.hypot(other.inner.x - gate.inner.x, other.inner.y - gate.inner.y) < 24 && Math.hypot(other.outer.x - gate.outer.x, other.outer.y - gate.outer.y) < 24));
    if (dup) continue;
    kept.push(gate);
  }
  return kept.map((gate, index) => ({ ...gate, id: gate.id.replace(/-gate-\d+$/, `-gate-${index + 1}`) }));
}

function openGateRoads(map: MapData, gates: CityGate[]): void {
  const tw = map.tileWidth || 16;
  for (const gate of gates) {
    const points = [gate.outer, { x: gate.cx, y: gate.cy }, gate.inner];
    for (let i = 0; i < points.length - 1; i++) {
      const a = points[i]!;
      const b = points[i + 1]!;
      const steps = Math.max(2, Math.ceil(Math.hypot(b.x - a.x, b.y - a.y) / 8));
      for (let s = 0; s <= steps; s++) {
        const x = a.x + ((b.x - a.x) * s) / steps;
        const y = a.y + ((b.y - a.y) * s) / steps;
        const tx = Math.floor(x / tw);
        const ty = Math.floor(y / tw);
        if (tx < 0 || ty < 0 || tx >= map.width || ty >= map.height) continue;
        const id = map.ground[ty * map.width + tx] ?? 0;
        if (isRampartTile(id) || isParapetTile(id) || isLadderTile(id) || (id >= 289 && id <= 405)) continue;
        if ((id >= 250 && id <= 288) || id === 23 || id === 24) {
          map.ground[ty * map.width + tx] = 4;
          map.collision[ty * map.width + tx] = 0;
          continue;
        }
        if (map.collision[ty * map.width + tx]) map.collision[ty * map.width + tx] = 0;
      }
    }
    for (const tile of [...gate.road, ...gate.mouths]) {
      if (tile.tx < 0 || tile.ty < 0 || tile.tx >= map.width || tile.ty >= map.height) continue;
      const id = map.ground[tile.ty * map.width + tile.tx] ?? 0;
      if (isRampartTile(id) || isParapetTile(id) || isLadderTile(id) || (id >= 289 && id <= 405)) continue;
      if ((id >= 250 && id <= 288) || id === 23 || id === 24) {
        map.ground[tile.ty * map.width + tile.tx] = 4;
        map.collision[tile.ty * map.width + tile.tx] = 0;
        continue;
      }
      map.collision[tile.ty * map.width + tile.tx] = 0;
    }
  }
}

function detectGates(map: MapData): CityGate[] {
  if (!isWalledCity(map)) return [];
  const roads: Array<{ tx: number; ty: number; axis: 'ns' | 'ew' }> = [];
  for (let ty = 1; ty < map.height - 1; ty++) {
    for (let tx = 1; tx < map.width - 1; tx++) {
      const axis = roadBetweenPiers(map, tx, ty);
      if (!axis) continue;
      const nearSafe = safeAt(map, tx, ty) || safeAt(map, tx + 1, ty) || safeAt(map, tx - 1, ty) || safeAt(map, tx, ty + 1) || safeAt(map, tx, ty - 1);
      const nearWild = !safeAt(map, tx, ty) || !safeAt(map, tx + 1, ty) || !safeAt(map, tx - 1, ty) || !safeAt(map, tx, ty + 1) || !safeAt(map, tx, ty - 1);
      if (!nearSafe || !nearWild) continue;
      roads.push({ tx, ty, axis });
    }
  }
  const gates: CityGate[] = [];
  for (const group of clusterMouths(roads)) {
    if (group.length < 1 || group.length > 12) continue;
    const axis = roads.find((tile) => tile.tx === group[0]!.tx && tile.ty === group[0]!.ty)?.axis ?? 'ns';
    const grown = growRoad(map, group.map((tile) => ({ tx: tile.tx, ty: tile.ty })));
    const passage = gatePassage(map, grown, axis);
    const road = passage.road;
    if (!road.length) continue;
    const mouths = passage.mouths;
    const cx = road.reduce((sum, tile) => sum + tile.tx, 0) / road.length;
    const cy = road.reduce((sum, tile) => sum + tile.ty, 0) / road.length;
    const inner = nearestWalk(map, Math.round(cx), Math.round(cy), true);
    const outer = nearestWalk(map, Math.round(cx), Math.round(cy), false);
    if (!inner || !outer) continue;
    gates.push({
      id: `${map.zoneId}-gate-${gates.length + 1}`,
      mouths,
      road,
      axis,
      inner,
      outer,
      cx: cx * (map.tileWidth || 16) + (map.tileWidth || 16) / 2,
      cy: cy * (map.tileWidth || 16) + (map.tileWidth || 16) / 2,
    });
  }
  return gates;
}

function detectPostern(map: MapData, gates: CityGate[]): CityPostern | null {
  if (!gates.length) return null;
  const main = gates[0]!;
  let best: { score: number; postern: CityPostern } | null = null;
  for (let ty = 2; ty < map.height - 2; ty++) {
    for (let tx = 2; tx < map.width - 2; tx++) {
      if (!wallAt(map, tx, ty)) continue;
      const pairs: Array<[{ tx: number; ty: number }, { tx: number; ty: number }]> = [
        [{ tx: tx - 1, ty }, { tx: tx + 1, ty }],
        [{ tx: tx, ty: ty - 1 }, { tx: tx, ty: ty + 1 }],
      ];
      for (const [a, b] of pairs) {
        if (!walkable(map, a.tx, a.ty) || !walkable(map, b.tx, b.ty)) continue;
        const aSafe = safeAt(map, a.tx, a.ty);
        const bSafe = safeAt(map, b.tx, b.ty);
        if (aSafe === bSafe) continue;
        const innerTile = aSafe ? a : b;
        const outerTile = aSafe ? b : a;
        if (!isCurtainTile(groundId(map, tx, ty))) continue;
        if (isRampartTile(groundId(map, tx, ty)) || isParapetTile(groundId(map, tx, ty)) || isLadderTile(groundId(map, tx, ty))) continue;
        const southFace = !wallAt(map, tx, ty + 1);
        if (!southFace) continue;
        const groundSouth = walkable(map, tx, ty + 1) && !isWallMass(groundId(map, tx, ty + 1));
        if (!groundSouth && !walkable(map, tx, ty - 1)) continue;
        const gap = Math.hypot(tx - main.road[0]!.tx, ty - main.road[0]!.ty);
        if (gap < 10) continue;
        const nearOtherGate = gates.some((gate) => Math.hypot(tx - gate.road[0]!.tx, ty - gate.road[0]!.ty) < 8);
        if (nearOtherGate) continue;
        const score = (groundSouth ? 0 : 40) + gap;
        if (!best || score < best.score) {
          best = {
            score,
            postern: {
              ...tileCenter(map, tx, ty),
              inner: tileCenter(map, innerTile.tx, innerTile.ty),
              outer: tileCenter(map, outerTile.tx, outerTile.ty),
            },
          };
        }
      }
    }
  }
  return best?.postern ?? fallbackPostern(map, gates);
}

function fallbackPostern(map: MapData, gates: CityGate[]): CityPostern | null {
  const gate = gates[0];
  if (!gate) return null;
  const inner = gate.inner;
  const outer = nearestWalk(map, Math.round(gate.outer.x / map.tileWidth) + 12, Math.round(gate.outer.y / map.tileWidth), false, 20);
  if (!outer) return null;
  return { x: inner.x, y: inner.y, inner, outer };
}

/** Re-open a gate road if a later roof or wall repair sealed a tile. */
export function openCityGateRoads(map: MapData): void {
  if (!map.cityGates?.length) return;
  openGateRoads(map, map.cityGates);
}

export function prepareCityGates(map: MapData): void {
  if (PREPARED.has(map)) return;
  PREPARED.add(map);
  if (!isWalledCity(map)) {
    map.cityGates = [];
    map.cityPostern = null;
    return;
  }
  const gates = dedupeGates(detectGates(map));
  openGateRoads(map, gates);
  map.cityGates = gates;
  map.cityPostern = detectPostern(map, gates);
  map.nightClosed = new Uint8Array(map.width * map.height);
  if (map.cityPostern && !map.spawns.some((spawn) => spawn.kind === 'postern')) {
    map.spawns.push({
      kind: 'postern',
      name: 'Postern door',
      x: map.cityPostern.inner.x,
      y: map.cityPostern.inner.y,
      defId: 'postern',
      sprite: 'signpost',
      text: 'A narrow postern. After dark the watch lets townsfolk slip through here.',
    });
  }
}

export function cityGatesClosed(map: MapData, state?: Pick<GameState, 'clockMs'>): boolean {
  prepareCityGates(map);
  if (!map.cityGates?.length) return false;
  if (map.nightClosed && map.nightClosed.some((bit) => bit !== 0)) return true;
  if (!state) return false;
  return gatesClosedAt(worldHour(state));
}

export function nightMouthClosed(map: MapData, tx: number, ty: number): boolean {
  if (!map.nightClosed) return false;
  if (tx < 0 || ty < 0 || tx >= map.width || ty >= map.height) return false;
  return map.nightClosed[ty * map.width + tx] !== 0;
}

function occupySafe(map: MapData): void {
  if (!map.nightClosed) map.nightClosed = new Uint8Array(map.width * map.height);
  for (const gate of map.cityGates ?? []) {
    for (const mouth of gate.mouths) {
      map.nightClosed[mouth.ty * map.width + mouth.tx] = 1;
    }
  }
}

function clearMouths(map: MapData): void {
  if (!map.nightClosed) return;
  map.nightClosed.fill(0);
}

function standClear(map: MapData, spot: { x: number; y: number }): { x: number; y: number } {
  if (!bodyBlocked(map, spot.x, spot.y, 5, 3, false)) return spot;
  return spot;
}

function nudgeOffMouth(map: MapData, actor: { x: number; y: number }): void {
  const { tx, ty } = tileOf(map, actor.x, actor.y);
  if (!nightMouthClosed(map, tx, ty)) return;
  const gate = (map.cityGates ?? []).find((entry) => entry.mouths.some((mouth) => mouth.tx === tx && mouth.ty === ty));
  if (!gate) return;
  const preferInner = safeAt(map, tx, ty) || Math.hypot(actor.x - gate.inner.x, actor.y - gate.inner.y) <= Math.hypot(actor.x - gate.outer.x, actor.y - gate.outer.y);
  const dest = preferInner ? gate.inner : gate.outer;
  actor.x = dest.x;
  actor.y = dest.y;
}

export function syncCityNight(state: GameState, map: MapData): void {
  prepareCityGates(map);
  if (!map.cityGates?.length) return;
  const closed = gatesClosedAt(worldHour(state));
  if (closed) occupySafe(map);
  else clearMouths(map);
  if (!closed) return;
  for (const actor of state.actors) {
    if (!actor.alive) continue;
    nudgeOffMouth(map, actor);
  }
}

export function nearestCityGate(map: MapData, x: number, y: number, maxDist = 56): CityGate | null {
  prepareCityGates(map);
  let best: CityGate | null = null;
  let bestD = maxDist;
  for (const gate of map.cityGates ?? []) {
    const d = Math.hypot(gate.cx - x, gate.cy - y);
    if (d < bestD) {
      best = gate;
      bestD = d;
    }
  }
  return best;
}

export function nearPostern(map: MapData, x: number, y: number, maxDist = 36): boolean {
  prepareCityGates(map);
  const postern = map.cityPostern;
  if (!postern) return false;
  return Math.hypot(postern.inner.x - x, postern.inner.y - y) <= maxDist || Math.hypot(postern.outer.x - x, postern.outer.y - y) <= maxDist || Math.hypot(postern.x - x, postern.y - y) <= maxDist;
}

export function passThroughGate(state: GameState, map: MapData): boolean {
  prepareCityGates(map);
  const player = getPlayer(state);
  const gate = nearestCityGate(map, player.x, player.y, 72);
  if (!gate) return false;
  const inside = safeAt(map, tileOf(map, player.x, player.y).tx, tileOf(map, player.x, player.y).ty);
  const dest = standClear(map, inside ? gate.outer : gate.inner);
  player.x = dest.x;
  player.y = dest.y;
  player.path = [];
  state.input.dest = null;
  state.portalLockMs = 600;
  return true;
}

export function passThroughPostern(state: GameState, map: MapData): boolean {
  prepareCityGates(map);
  const postern = map.cityPostern;
  if (!postern) return false;
  const player = getPlayer(state);
  if (!nearPostern(map, player.x, player.y, 40)) return false;
  const inside = safeAt(map, tileOf(map, player.x, player.y).tx, tileOf(map, player.x, player.y).ty);
  const dest = inside ? postern.outer : postern.inner;
  player.x = dest.x;
  player.y = dest.y;
  player.path = [];
  state.input.dest = null;
  state.portalLockMs = 600;
  return true;
}

export function gateHailText(state: GameState, map: MapData): string {
  if (gatesClosedAt(worldHour(state))) {
    return 'The gates are barred for the night. I can let you through, and the postern on the side wall is marked if you would rather slip out that way.';
  }
  return 'The gates stand open. Come and go as you please.';
}

export function posternText(): string {
  return 'A narrow postern in the curtain wall. The watch lets townsfolk slip through after the main gates are barred.';
}
