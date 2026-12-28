/**
 * Walled-city gates and the night postern.
 * Mouth tiles stay open by day. After dark they close, and the player
 * still has a gatekeeper hail and a marked postern so nobody is trapped.
 */

import type { GameState, MapData } from './types';
import { bodyBlocked, tileOf } from './map';
import { elevatedTile, isCurtainTile, isLadderTile, isParapetTile, isRampartTile, isWallMass } from './ramparts';
import { gatesClosedAt, worldHour } from './worldClock';
import { getPlayer } from './state';

export interface CityGate {
  id: string;
  mouths: Array<{ tx: number; ty: number }>;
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

function detectGates(map: MapData): CityGate[] {
  if (!isWalledCity(map)) return [];
  const mouths: Array<{ tx: number; ty: number }> = [];
  for (let ty = 1; ty < map.height - 1; ty++) {
    for (let tx = 1; tx < map.width - 1; tx++) {
      if (!walkable(map, tx, ty)) continue;
      const ground = map.ground[ty * map.width + tx] ?? 0;
      if (isRampartTile(ground) || isParapetTile(ground) || isLadderTile(ground) || elevatedTile(ground)) continue;
      if (!gateSeal(map, tx, ty)) continue;
      const nearSafe = safeAt(map, tx, ty) || safeAt(map, tx + 1, ty) || safeAt(map, tx - 1, ty) || safeAt(map, tx, ty + 1) || safeAt(map, tx, ty - 1);
      const nearWild = !safeAt(map, tx, ty) || !safeAt(map, tx + 1, ty) || !safeAt(map, tx - 1, ty) || !safeAt(map, tx, ty + 1) || !safeAt(map, tx, ty - 1);
      if (!nearSafe || !nearWild) continue;
      mouths.push({ tx, ty });
    }
  }
  const gates: CityGate[] = [];
  for (const group of clusterMouths(mouths)) {
    if (group.length < 1 || group.length > 18) continue;
    const cx = group.reduce((sum, tile) => sum + tile.tx, 0) / group.length;
    const cy = group.reduce((sum, tile) => sum + tile.ty, 0) / group.length;
    const inner = nearestWalk(map, Math.round(cx), Math.round(cy), true);
    const outer = nearestWalk(map, Math.round(cx), Math.round(cy), false);
    if (!inner || !outer) continue;
    gates.push({
      id: `${map.zoneId}-gate-${gates.length + 1}`,
      mouths: group,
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
        const gap = Math.hypot(tx - main.mouths[0]!.tx, ty - main.mouths[0]!.ty);
        if (gap < 10) continue;
        const nearOtherGate = gates.some((gate) => Math.hypot(tx - gate.mouths[0]!.tx, ty - gate.mouths[0]!.ty) < 8);
        if (nearOtherGate) continue;
        const score = gap;
        if (!best || score > best.score) {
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

export function prepareCityGates(map: MapData): void {
  if (PREPARED.has(map)) return;
  PREPARED.add(map);
  if (!isWalledCity(map)) {
    map.cityGates = [];
    map.cityPostern = null;
    return;
  }
  const gates = detectGates(map);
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
