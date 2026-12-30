import type { MapData, Spawn } from './types';
import { deriveSwim } from './swim';
import { locationLabel } from './places';
import { clearOrphanLadderTiles, relocateCrowdedWallClimbs, repairCityRamparts } from './rampartRepair';
import { clearDoorApproaches } from './doorApproach';
import { nightMouthClosed, openCityGateRoads, prepareCityGates } from './cityGates';
import { applyCityRooftops, clearRoofCornerScraps, repairHouseWalls } from './rooftopAccess';
import { elevatedTile, isLadderTile } from './ramparts';
import { isRooftopTile } from './rooftops';
import { markUnderpasses, underpassAt, walkerHigh } from './underpass';

export type { SwimSource } from './swim';
export { SHOAL, SWIM_SPEED, WATER_IDS, deriveSwim } from './swim';

/** Who is moving. Foot is a townsfolk or a saved hero on land. Swim is the player or a pet. */
export type Passage = 'foot' | 'mob' | 'swim' | 'wall';

interface TiledProp {
  name: string;
  type?: string;
  value?: unknown;
}

interface TiledObject {
  name: string;
  type?: string;
  class?: string;
  x: number;
  y: number;
  properties?: TiledProp[];
}

interface TiledLayer {
  name: string;
  type: string;
  data?: number[];
  objects?: TiledObject[];
}

export interface TiledJson {
  width: number;
  height: number;
  tilewidth: number;
  layers: TiledLayer[];
  properties?: TiledProp[];
}

export function parseTiledMap(raw: TiledJson): MapData {
  const collisionLayer = raw.layers.find((layer) => layer.name === 'collision');
  const safeLayer = raw.layers.find((layer) => layer.name === 'safe');
  const groundLayer = raw.layers.find((layer) => layer.name === 'ground');
  const objectLayer = raw.layers.find((layer) => layer.name === 'objects');
  if (!collisionLayer?.data || !safeLayer?.data || !groundLayer?.data) {
    throw new Error('Hoffender map is missing collision, safe, or ground data');
  }
  const cells = raw.width * raw.height;
  const collision = new Uint8Array(cells);
  const safe = new Uint8Array(cells);
  const ground = new Uint16Array(cells);
  for (let i = 0; i < cells; i++) {
    collision[i] = collisionLayer.data[i] ? 1 : 0;
    safe[i] = safeLayer.data[i] ? 1 : 0;
    ground[i] = groundLayer.data[i] ?? 0;
  }
  const rawGround = ground.slice();
  const rawCollision = collision.slice();
  const swim = deriveSwim({ width: raw.width, height: raw.height, collision, ground });
  const sceneryLayer = raw.layers.find((layer) => layer.name === 'scenery');
  const scenery = new Uint8Array(cells);
  if (sceneryLayer?.data) {
    for (let i = 0; i < cells; i++) scenery[i] = (sceneryLayer.data[i] ?? 0) & 255;
  }
  const spawns: Spawn[] = [];
  let bind = { x: raw.tilewidth * 2, y: raw.tilewidth * 2 };
  for (const obj of objectLayer?.objects ?? []) {
    const props = Object.fromEntries((obj.properties ?? []).map((prop) => [prop.name, prop.value]));
    const kind = obj.type || obj.class || '';
    const spawn: Spawn = {
      kind,
      name: obj.name,
      x: obj.x,
      y: obj.y,
      defId: typeof props.defId === 'string' ? props.defId : obj.name,
      sprite: typeof props.sprite === 'string' ? props.sprite : obj.name,
      text: typeof props.text === 'string' ? props.text : undefined,
      toZone: typeof props.toZone === 'string' ? props.toZone : undefined,
      toX: typeof props.toX === 'number' ? props.toX : undefined,
      toY: typeof props.toY === 'number' ? props.toY : undefined,
      ambient: props.ambient === true,
    };
    if (kind === 'bind') bind = { x: obj.x, y: obj.y };
    spawns.push(spawn);
  }
  const propValue = (name: string) => (raw.properties ?? []).find((prop) => prop.name === name);
  const zone = propValue('zoneId');
  const town = propValue('townName');
  const wilds = propValue('wildsName');
  const map: MapData = {
    width: raw.width,
    height: raw.height,
    tileWidth: raw.tilewidth,
    collision,
    swim,
    safe,
    ground,
    scenery,
    spawns,
    bind,
    zoneId: typeof zone?.value === 'string' ? zone.value : 'hoffender',
    townName: typeof town?.value === 'string' ? town.value : 'Hoffender',
    wildsName: typeof wilds?.value === 'string' ? wilds.value : 'Frostmere Wilds',
  };
  repairCityRamparts(map);
  prepareCityGates(map);
  repairHouseWalls(map);
  applyCityRooftops(map);
  clearRoofCornerScraps(map);
  clearOrphanLadderTiles(map);
  relocateCrowdedWallClimbs(map);
  openHouseDoorway(map);
  markUnderpasses(map, rawGround, rawCollision);
  openCityGateRoads(map);
  clearDoorApproaches(map);
  return map;
}

/**
 * Shared town-house interiors draw a double door on the south wall. The upper
 * door tiles were solid, so a hero who stepped in could not reach the exit.
 */
export function openHouseDoorway(map: MapData): void {
  if (map.zoneId !== 'house') return;
  const tiles: Array<[number, number]> = [
    [6, 8],
    [7, 8],
    [6, 9],
    [7, 9],
    [6, 10],
    [7, 10],
  ];
  for (const [tx, ty] of tiles) {
    if (tx < 0 || ty < 0 || tx >= map.width || ty >= map.height) continue;
    map.collision[ty * map.width + tx] = 0;
  }
}

/** "Hoffender - Frostmere Wilds". The chart under the hero names the place. */
export function placeName(map: MapData, x: number, y: number): string {
  const tx = Math.floor(x / map.tileWidth);
  const ty = Math.floor(y / map.tileWidth);
  return locationLabel(map.zoneId, tx, ty, map.width, map.height);
}

export function inBounds(map: MapData, tx: number, ty: number): boolean {
  return tx >= 0 && ty >= 0 && tx < map.width && ty < map.height;
}

export function tileOf(map: MapData, x: number, y: number): { tx: number; ty: number } {
  return { tx: Math.floor(x / map.tileWidth), ty: Math.floor(y / map.tileWidth) };
}

export function solidTile(map: MapData, tx: number, ty: number): boolean {
  if (!inBounds(map, tx, ty)) return true;
  return map.collision[ty * map.width + tx] !== 0;
}

export function swimTile(map: MapData, tx: number, ty: number): boolean {
  if (!map.swim || !inBounds(map, tx, ty)) return false;
  return map.swim[ty * map.width + tx] !== 0;
}

/** The hero or a pet is in the water when their feet stand on a swim tile. */
export function isSwimming(map: MapData, x: number, y: number): boolean {
  const { tx, ty } = tileOf(map, x, y);
  return swimTile(map, tx, ty);
}

function passageOf(forMob: boolean, passage?: Passage): Passage {
  return passage ?? (forMob ? 'mob' : 'foot');
}

function tileClosed(map: MapData, tx: number, ty: number, passage: Passage): boolean {
  if (!inBounds(map, tx, ty)) return true;
  if (passage === 'swim' && swimTile(map, tx, ty)) return false;
  if (solidTile(map, tx, ty)) return true;
  if (nightMouthClosed(map, tx, ty)) return true;
  if (passage === 'mob' && safeTile(map, tx, ty) && !(map.siegeOpen && map.siegeOpen[ty * map.width + tx])) return true;
  if (passage === 'mob') {
    const tile = map.ground[ty * map.width + tx] ?? 0;
    if (underpassAt(map, tx, ty)) return false;
    if (tile >= 406 && tile <= 457 && ((tile - 406) % 4 === 0 || (tile - 406) % 4 === 3)) return true;
    if (isRooftopTile(tile)) return true;
  }
  return false;
}

function tileElevated(map: MapData, tx: number, ty: number, high: boolean): boolean {
  if (!inBounds(map, tx, ty)) return false;
  if (underpassAt(map, tx, ty)) return high;
  return elevatedTile(map.ground[ty * map.width + tx] ?? 0);
}

function destHigh(map: MapData, tx: number, ty: number, high: boolean): boolean {
  if (!inBounds(map, tx, ty)) return high;
  if (underpassAt(map, tx, ty)) return high;
  return elevatedTile(map.ground[ty * map.width + tx] ?? 0);
}

function heightCrossBlocked(map: MapData, fromX: number, fromY: number, toX: number, toY: number, high: boolean): boolean {
  const from = tileOf(map, fromX, fromY);
  const to = tileOf(map, toX, toY);
  if (tileElevated(map, from.tx, from.ty, high) === destHigh(map, to.tx, to.ty, high)) return false;
  // Overhead ladder tops still span a street. Walking off them is a climb, not a step.
  if (underpassAt(map, from.tx, from.ty)) return true;
  const tile = inBounds(map, from.tx, from.ty) ? (map.ground[from.ty * map.width + from.tx] ?? 0) : 0;
  return !isLadderTile(tile);
}

export function safeTile(map: MapData, tx: number, ty: number): boolean {
  if (!inBounds(map, tx, ty)) return false;
  return map.safe[ty * map.width + tx] !== 0;
}

export function isSafe(map: MapData, x: number, y: number): boolean {
  const { tx, ty } = tileOf(map, x, y);
  return safeTile(map, tx, ty);
}

/**
 * A saved hero standing on a tile this map no longer has walks to the nearest
 * open ground, preferring a safe yard when one is close.
 */
export function nearestStand(map: MapData, x: number, y: number): { x: number; y: number } | null {
  const startTx = Math.max(0, Math.min(map.width - 1, Math.floor(x / map.tileWidth)));
  const startTy = Math.max(0, Math.min(map.height - 1, Math.floor(y / map.tileWidth)));
  let bestX = 0;
  let bestY = 0;
  let bestD = Number.POSITIVE_INFINITY;
  let safeX = 0;
  let safeY = 0;
  let safeD = Number.POSITIVE_INFINITY;
  let have = false;
  let haveSafe = false;
  for (let r = 0; r <= 48; r++) {
    for (let ty = startTy - r; ty <= startTy + r; ty++) {
      for (let tx = startTx - r; tx <= startTx + r; tx++) {
        if (Math.max(Math.abs(tx - startTx), Math.abs(ty - startTy)) !== r) continue;
        const px = tx * map.tileWidth + map.tileWidth / 2;
        const py = ty * map.tileWidth + map.tileWidth / 2;
        if (bodyBlocked(map, px, py, 5, 3, false)) continue;
        const d = (tx - startTx) ** 2 + (ty - startTy) ** 2;
        if (d < bestD) {
          bestD = d;
          bestX = px;
          bestY = py;
          have = true;
        }
        if (safeTile(map, tx, ty) && d < safeD) {
          safeD = d;
          safeX = px;
          safeY = py;
          haveSafe = true;
        }
      }
    }
    if (haveSafe && r >= 8) return { x: safeX, y: safeY };
  }
  if (haveSafe) return { x: safeX, y: safeY };
  if (have) return { x: bestX, y: bestY };
  return null;
}

export function bodyBlocked(map: MapData, x: number, y: number, rx: number, ry: number, forMob: boolean, passage?: Passage): boolean {
  const mode = passageOf(forMob, passage);
  const points: Array<[number, number]> = [
    [x - rx, y - ry],
    [x + rx, y - ry],
    [x - rx, y],
    [x + rx, y],
    [x, y],
  ];
  for (const [px, py] of points) {
    const { tx, ty } = tileOf(map, px, py);
    if (tileClosed(map, tx, ty, mode)) return true;
  }
  return false;
}

export function tryMove(
  map: MapData,
  x: number,
  y: number,
  dx: number,
  dy: number,
  rx: number,
  ry: number,
  forMob: boolean,
  passage?: Passage,
  high?: boolean,
): { x: number; y: number } {
  const mode = passageOf(forMob, passage);
  const level = walkerHigh(map, x, y, high);
  // A wide body catches the cliff beside a shore and cannot step back out.
  // In the water the feet only care about the tile under them.
  let useRx = rx;
  let useRy = ry;
  if (mode === 'swim' && (isSwimming(map, x, y) || isSwimming(map, x + dx, y + dy))) {
    useRx = Math.min(rx, 2);
    useRy = Math.min(ry, 1);
  }
  const blocked = (px: number, py: number) => bodyBlocked(map, px, py, useRx, useRy, forMob, mode) || heightCrossBlocked(map, x, y, px, py, level);
  if (!blocked(x + dx, y + dy)) return { x: x + dx, y: y + dy };
  if (!blocked(x + dx, y)) return { x: x + dx, y };
  if (!blocked(x, y + dy)) return { x, y: y + dy };
  return { x, y };
}

export function lineOfSight(map: MapData, x0: number, y0: number, x1: number, y1: number): boolean {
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
    if (solidTile(map, tx, ty)) return false;
  }
  return true;
}

interface PathNode {
  tx: number;
  ty: number;
  g: number;
  f: number;
  parent: number;
}

/** 8-connected A*. Goal tile is nudged to a nearby open tile if the point itself is blocked. */
export function findPath(
  map: MapData,
  fromX: number,
  fromY: number,
  toX: number,
  toY: number,
  forMob: boolean,
  passage?: Passage,
  high?: boolean,
): { x: number; y: number }[] {
  const mode = passageOf(forMob, passage);
  const level = walkerHigh(map, fromX, fromY, high);
  const start = tileOf(map, fromX, fromY);
  let goal = tileOf(map, toX, toY);
  const openTile = (tx: number, ty: number) => !tileClosed(map, tx, ty, mode);
  if (!openTile(goal.tx, goal.ty)) {
    let best: { tx: number; ty: number; d: number } | null = null;
    for (let ty = goal.ty - 2; ty <= goal.ty + 2; ty++) {
      for (let tx = goal.tx - 2; tx <= goal.tx + 2; tx++) {
        if (!openTile(tx, ty)) continue;
        const d = Math.abs(tx - goal.tx) + Math.abs(ty - goal.ty);
        if (!best || d < best.d) best = { tx, ty, d };
      }
    }
    if (!best) return [];
    goal = best;
  }
  if (start.tx === goal.tx && start.ty === goal.ty) return [];

  const key = (tx: number, ty: number) => ty * map.width + tx;
  const nodes: PathNode[] = [];
  const open: number[] = [];
  const closed = new Uint8Array(map.width * map.height);
  const seen = new Int32Array(map.width * map.height);
  seen.fill(-1);

  const push = (tx: number, ty: number, g: number, parent: number) => {
    const k = key(tx, ty);
    const h = Math.max(Math.abs(goal.tx - tx), Math.abs(goal.ty - ty));
    const existing = seen[k];
    if (existing >= 0 && nodes[existing].g <= g) return;
    const node: PathNode = { tx, ty, g, f: g + h, parent };
    seen[k] = nodes.length;
    nodes.push(node);
    open.push(nodes.length - 1);
  };
  push(start.tx, start.ty, 0, -1);

  const dirs = [
    [1, 0, 1],
    [-1, 0, 1],
    [0, 1, 1],
    [0, -1, 1],
    [1, 1, 1.41],
    [1, -1, 1.41],
    [-1, 1, 1.41],
    [-1, -1, 1.41],
  ] as const;

  let guard = 0;
  let found = -1;
  while (open.length && guard < 2500) {
    guard += 1;
    let bestIndex = 0;
    for (let i = 1; i < open.length; i++) {
      if (nodes[open[i]].f < nodes[open[bestIndex]].f) bestIndex = i;
    }
    const currentIndex = open.splice(bestIndex, 1)[0];
    const current = nodes[currentIndex];
    const ck = key(current.tx, current.ty);
    if (closed[ck]) continue;
    closed[ck] = 1;
    if (current.tx === goal.tx && current.ty === goal.ty) {
      found = currentIndex;
      break;
    }
    for (const [dx, dy, cost] of dirs) {
      const nx = current.tx + dx;
      const ny = current.ty + dy;
      if (!openTile(nx, ny)) continue;
      if (tileElevated(map, current.tx, current.ty, level) !== destHigh(map, nx, ny, level)) continue;
      const nextTile = map.ground[ny * map.width + nx] ?? 0;
      const goalTile = map.ground[goal.ty * map.width + goal.tx] ?? 0;
      if (isLadderTile(nextTile) && !isLadderTile(goalTile) && (nx !== goal.tx || ny !== goal.ty)) continue;
      if (dx !== 0 && dy !== 0 && (!openTile(current.tx + dx, current.ty) || !openTile(current.tx, current.ty + dy))) {
        continue;
      }
      push(nx, ny, current.g + cost, currentIndex);
    }
  }
  if (found < 0) return [];
  const tiles: Array<{ tx: number; ty: number }> = [];
  let cursor = found;
  while (cursor >= 0) {
    tiles.push({ tx: nodes[cursor].tx, ty: nodes[cursor].ty });
    cursor = nodes[cursor].parent;
  }
  tiles.reverse();
  if (tiles.length && tiles[0].tx === start.tx && tiles[0].ty === start.ty) tiles.shift();
  const half = map.tileWidth / 2;
  return tiles.map((tile) => ({ x: tile.tx * map.tileWidth + half, y: tile.ty * map.tileWidth + half }));
}
