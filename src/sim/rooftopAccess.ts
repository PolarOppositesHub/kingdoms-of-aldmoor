/**
 * Load-time rooftop access for walled cities.
 * Authored maps stay on disk. This opens walkable roof decks, ladders,
 * catwalks, courtyard drops, night-gate shortcuts, caches, and vantage signs.
 */
import type { MapData, Spawn } from './types';
import { hasRamparts } from './rampartRepair';
import {
  isCatwalkTile,
  isElevatedRoofTile,
  isDoorTile,
  isHouseTile,
  isRoofFaceTile,
  isRoofWalkTile,
  isRooftopTile,
  rooftopCultureOf,
  rooftopIds,
} from './rooftops';
import { isCurtainTile, isLadderTile, isLadderTopTile, isParapetTile, isRampartTile } from './ramparts';

const DIRS: Array<[number, number]> = [
  [1, 0],
  [-1, 0],
  [0, 1],
  [0, -1],
];

const APPLIED = new WeakSet<MapData>();
let OCCUPIED = new Set<string>();
let DOOR_NEAR = new Set<string>();
let RAMP_WALKS: Array<[number, number]> = [];

function keyOf(x: number, y: number): string {
  return `${x},${y}`;
}

function indexCity(map: MapData): void {
  OCCUPIED = new Set();
  DOOR_NEAR = new Set();
  RAMP_WALKS = [];
  const tw = map.tileWidth || 16;
  for (const spawn of map.spawns) {
    const x = Math.floor(spawn.x / tw);
    const y = Math.floor(spawn.y / tw);
    if (['door', 'npc', 'bind', 'spawn', 'sign', 'mob'].includes(spawn.kind)) OCCUPIED.add(keyOf(x, y));
    if (spawn.kind !== 'door') continue;
    for (let dy = -1; dy <= 1; dy++) {
      for (let dx = -1; dx <= 1; dx++) {
        if (Math.abs(dx) + Math.abs(dy) <= 1) DOOR_NEAR.add(keyOf(x + dx, y + dy));
      }
    }
  }
  for (let y = 0; y < map.height; y++) {
    for (let x = 0; x < map.width; x++) {
      if (rampWalk(map, x, y)) RAMP_WALKS.push([x, y]);
    }
  }
}

function idx(map: MapData, x: number, y: number): number {
  return y * map.width + x;
}

function inMap(map: MapData, x: number, y: number): boolean {
  return x >= 0 && y >= 0 && x < map.width && y < map.height;
}

function tileAt(map: MapData, x: number, y: number): number {
  return inMap(map, x, y) ? (map.ground[idx(map, x, y)] ?? 0) : 0;
}

function walkable(map: MapData, x: number, y: number): boolean {
  return inMap(map, x, y) && map.collision[idx(map, x, y)] === 0;
}

function feet(map: MapData, x: number, y: number): { x: number; y: number } {
  const tw = map.tileWidth || 16;
  return { x: x * tw + 8, y: y * tw + 14 };
}

function isDrum(id: number): boolean {
  return id >= 289 && id <= 405;
}

function wallMass(id: number): boolean {
  return isCurtainTile(id) || isParapetTile(id) || isRampartTile(id) || isLadderTile(id) || isDrum(id);
}

function rampWalk(map: MapData, x: number, y: number): boolean {
  if (!walkable(map, x, y)) return false;
  const id = tileAt(map, x, y);
  return isRampartTile(id) || isLadderTopTile(id) || isDrum(id);
}

function roofWalk(map: MapData, x: number, y: number): boolean {
  return walkable(map, x, y) && isRoofWalkTile(tileAt(map, x, y));
}

function elevatedWalk(map: MapData, x: number, y: number): boolean {
  return rampWalk(map, x, y) || roofWalk(map, x, y);
}

function occupied(_map: MapData, x: number, y: number): boolean {
  return OCCUPIED.has(keyOf(x, y));
}

function nearDoor(_map: MapData, x: number, y: number): boolean {
  return DOOR_NEAR.has(keyOf(x, y));
}

function waterish(id: number): boolean {
  return id === 6 || id === 7 || id === 8 || id === 54 || id === 53;
}

function isWallFaceTile(id: number): boolean {
  if (id === 10 || id === 11 || id === 12 || id === 28 || id === 29 || id === 31) return true;
  if (id >= 66 && id <= 217) {
    const part = (id - 66) % 12;
    return part <= 2;
  }
  return false;
}

function buildingMass(id: number): boolean {
  return isWallFaceTile(id) || isDoorTile(id) || isRoofFaceTile(id) || id === 25 || id === 26;
}

function wallFillId(map: MapData, x: number, y: number): number {
  for (const [dx, dy] of [[-1, 0], [1, 0], [0, -1], [0, 1]] as const) {
    const id = tileAt(map, x + dx, y + dy);
    if (isWallFaceTile(id)) return id;
  }
  return 10;
}

/** Blocked house wall. Walkable stone that reuses a wall tile is terrain, not a wall. */
function solidWallFace(map: MapData, x: number, y: number): boolean {
  return isWallFaceTile(tileAt(map, x, y)) && !walkable(map, x, y);
}

function wallSide(map: MapData, x: number, y: number): boolean {
  return solidWallFace(map, x, y) || isDoorTile(tileAt(map, x, y));
}

function solidBuilding(map: MapData, x: number, y: number): boolean {
  return inMap(map, x, y) && !walkable(map, x, y) && buildingMass(tileAt(map, x, y));
}

function terrainFill(map: MapData, x: number, y: number): number {
  for (const [dx, dy] of DIRS) {
    const id = tileAt(map, x + dx, y + dy);
    if (id === 1 || id === 2 || id === 3 || id === 4 || id === 5 || id === 46 || id === 47 || id === 48 || id === 50) return id;
  }
  return 1;
}

/** Drop the brown roof-prow tile when an opened deck leaves it sitting in the snow. */
export function clearRoofCornerScraps(map: MapData): void {
  for (let y = 1; y < map.height - 1; y++) {
    for (let x = 1; x < map.width - 1; x++) {
      if (tileAt(map, x, y) !== 138) continue;
      const touchesWalk = DIRS.some(([dx, dy]) => isRoofWalkTile(tileAt(map, x + dx, y + dy)));
      if (!touchesWalk) continue;
      map.ground[idx(map, x, y)] = terrainFill(map, x, y);
      map.collision[idx(map, x, y)] = 0;
    }
  }
}

/** Fill snow or path punched through a house wall, including the tile beside a door. */
export function repairHouseWalls(map: MapData): void {
  for (let y = 1; y < map.height - 1; y++) {
    for (let x = 1; x < map.width - 1; x++) {
      const id = tileAt(map, x, y);
      if (buildingMass(id) || isRoofWalkTile(id) || isLadderTile(id) || wallMass(id)) continue;
      if (!wallSide(map, x - 1, y) || !wallSide(map, x + 1, y)) continue;
      if (!solidWallFace(map, x - 1, y) && !solidWallFace(map, x + 1, y)) continue;
      if (!solidBuilding(map, x, y - 1) && !solidBuilding(map, x, y + 1)) continue;
      map.ground[idx(map, x, y)] = wallFillId(map, x, y);
      map.collision[idx(map, x, y)] = 1;
    }
  }
}

interface Cluster {
  cells: Array<[number, number]>;
  minX: number;
  maxX: number;
  minY: number;
  maxY: number;
}

function roofLike(id: number): boolean {
  return isRoofFaceTile(id);
}

function houseClusters(map: MapData): Cluster[] {
  const seen = new Uint8Array(map.width * map.height);
  const out: Cluster[] = [];
  for (let y = 0; y < map.height; y++) {
    for (let x = 0; x < map.width; x++) {
      const id = tileAt(map, x, y);
      if (!isHouseTile(id) || isRoofFaceTile(id) || seen[idx(map, x, y)]) continue;
      const cells: Array<[number, number]> = [];
      const queue = [x, y];
      seen[idx(map, x, y)] = 1;
      for (let i = 0; i < queue.length; i += 2) {
        const cx = queue[i]!;
        const cy = queue[i + 1]!;
        cells.push([cx, cy]);
        for (const [dx, dy] of DIRS) {
          const nx = cx + dx;
          const ny = cy + dy;
          if (!inMap(map, nx, ny) || seen[idx(map, nx, ny)]) continue;
          const next = tileAt(map, nx, ny);
          if (!isHouseTile(next)) continue;
          seen[idx(map, nx, ny)] = 1;
          queue.push(nx, ny);
        }
      }
      if (cells.length < 10) continue;
      const xs = cells.map((cell) => cell[0]);
      const ys = cells.map((cell) => cell[1]);
      out.push({
        cells,
        minX: Math.min(...xs),
        maxX: Math.max(...xs),
        minY: Math.min(...ys),
        maxY: Math.max(...ys),
      });
    }
  }
  return out;
}

function roofClusters(map: MapData): Cluster[] {
  const seen = new Uint8Array(map.width * map.height);
  const out: Cluster[] = [];
  for (let y = 0; y < map.height; y++) {
    for (let x = 0; x < map.width; x++) {
      if (!roofLike(tileAt(map, x, y)) || seen[idx(map, x, y)]) continue;
      const cells: Array<[number, number]> = [];
      const queue = [x, y];
      seen[idx(map, x, y)] = 1;
      for (let i = 0; i < queue.length; i += 2) {
        const cx = queue[i]!;
        const cy = queue[i + 1]!;
        cells.push([cx, cy]);
        for (const [dx, dy] of DIRS) {
          const nx = cx + dx;
          const ny = cy + dy;
          if (!inMap(map, nx, ny) || seen[idx(map, nx, ny)]) continue;
          if (!roofLike(tileAt(map, nx, ny))) continue;
          seen[idx(map, nx, ny)] = 1;
          queue.push(nx, ny);
        }
      }
      if (cells.length < 6) continue;
      const xs = cells.map((cell) => cell[0]);
      const ys = cells.map((cell) => cell[1]);
      out.push({
        cells,
        minX: Math.min(...xs),
        maxX: Math.max(...xs),
        minY: Math.min(...ys),
        maxY: Math.max(...ys),
      });
    }
  }
  return out;
}

function openDeck(map: MapData, ids: ReturnType<typeof rooftopIds>, x: number, y: number, edge: boolean): void {
  if (!inMap(map, x, y)) return;
  map.ground[idx(map, x, y)] = edge ? ids.edge : ids.deck;
  map.collision[idx(map, x, y)] = 0;
  map.safe[idx(map, x, y)] = 1;
}

function openCatwalk(map: MapData, ids: ReturnType<typeof rooftopIds>, x: number, y: number): void {
  if (!inMap(map, x, y)) return;
  if (rampWalk(map, x, y) || roofWalk(map, x, y)) return;
  if (wallMass(tileAt(map, x, y)) && !isParapetTile(tileAt(map, x, y))) return;
  map.ground[idx(map, x, y)] = ids.catwalk;
  map.collision[idx(map, x, y)] = 0;
  map.safe[idx(map, x, y)] = 1;
}

function canBridge(map: MapData, x: number, y: number): boolean {
  if (!inMap(map, x, y)) return false;
  if (nearDoor(map, x, y) || occupied(map, x, y)) return false;
  const id = tileAt(map, x, y);
  if (waterish(id) || isHouseTile(id) && !isRoofFaceTile(id) && !isRoofWalkTile(id)) return false;
  if (isCurtainTile(id) || isDrum(id) || isRampartTile(id) || isLadderTile(id)) return rampWalk(map, x, y);
  if (isParapetTile(id)) return true;
  if (isRoofWalkTile(id) || isRoofFaceTile(id)) return true;
  if (id === 4 || id === 5) return false;
  if (id === 127 || id === 142 || id === 143) return walkable(map, x, y);
  return walkable(map, x, y) || isCatwalkTile(id);
}

function pathBetween(
  map: MapData,
  starts: Array<[number, number]>,
  goals: (x: number, y: number) => boolean,
  limit: number,
): Array<[number, number]> | null {
  const seen = new Uint8Array(map.width * map.height);
  const prev = new Int32Array(map.width * map.height).fill(-1);
  const dist = new Uint8Array(map.width * map.height);
  const queue: number[] = [];
  for (const [x, y] of starts) {
    if (!inMap(map, x, y)) continue;
    const i = idx(map, x, y);
    if (seen[i]) continue;
    seen[i] = 1;
    queue.push(i);
  }
  let found = -1;
  for (let i = 0; i < queue.length; i++) {
    const cur = queue[i]!;
    const x = cur % map.width;
    const y = Math.floor(cur / map.width);
    if (goals(x, y) && !starts.some(([sx, sy]) => sx === x && sy === y)) {
      found = cur;
      break;
    }
    if (dist[cur]! >= limit) continue;
    for (const [dx, dy] of DIRS) {
      const nx = x + dx;
      const ny = y + dy;
      if (!canBridge(map, nx, ny)) continue;
      const ni = idx(map, nx, ny);
      if (seen[ni]) continue;
      seen[ni] = 1;
      prev[ni] = cur;
      dist[ni] = dist[cur]! + 1;
      queue.push(ni);
    }
  }
  if (found < 0) return null;
  const path: Array<[number, number]> = [];
  let at = found;
  while (at >= 0) {
    path.push([at % map.width, Math.floor(at / map.width)]);
    at = prev[at]!;
  }
  path.reverse();
  return path;
}

function addLadderPair(
  map: MapData,
  ids: { ladder: number; ladderTop: number },
  gx: number,
  gy: number,
  tx: number,
  ty: number,
  tag: string,
): boolean {
  if (!inMap(map, gx, gy) || !inMap(map, tx, ty)) return false;
  if (nearDoor(map, gx, gy) || occupied(map, gx, gy)) return false;
  if (map.spawns.some((spawn) => (spawn.kind === 'cache' || (spawn.kind === 'sign' && /vantage/i.test(spawn.name))) && Math.floor(spawn.x / map.tileWidth) === tx && Math.floor(spawn.y / map.tileWidth) === ty)) {
    return false;
  }
  if (map.spawns.some((spawn) => spawn.kind === 'ladder' && Math.floor(spawn.x / map.tileWidth) === gx && Math.floor(spawn.y / map.tileWidth) === gy)) {
    return false;
  }
  const roofOnly = /roof|shortcut/.test(tag);
  if (ladderNear(map, gx, gy, 2, roofOnly) || ladderNear(map, tx, ty, 2, roofOnly)) return false;
  if (map.safe[idx(map, gx, gy)] === 0) return false;
  const groundId = tileAt(map, gx, gy);
  if (!walkable(map, gx, gy)) return false;
  if (wallMass(groundId) || isWallFaceTile(groundId) || isRoofFaceTile(groundId) || waterish(groundId) || isElevatedRoofTile(groundId)) return false;
  map.ground[idx(map, gx, gy)] = ids.ladder;
  map.collision[idx(map, gx, gy)] = 0;
  if (!isDrum(tileAt(map, tx, ty)) && !isRampartTile(tileAt(map, tx, ty))) {
    map.ground[idx(map, tx, ty)] = ids.ladderTop;
  }
  map.collision[idx(map, tx, ty)] = 0;
  if (map.safe[idx(map, gx, gy)]) map.safe[idx(map, tx, ty)] = 1;
  const ground = feet(map, gx, gy);
  const top = feet(map, tx, ty);
  const n = map.spawns.filter((spawn) => spawn.kind === 'ladder').length + 1;
  const name = `${map.zoneId} ${tag} ${n}`;
  map.spawns.push({
    kind: 'ladder',
    name,
    defId: name,
    sprite: 'signpost',
    x: ground.x,
    y: ground.y,
    toX: top.x,
    toY: top.y,
  });
  map.spawns.push({
    kind: 'ladder',
    name: `${name} down`,
    defId: `${name} down`,
    sprite: 'signpost',
    x: top.x,
    y: top.y,
    toX: ground.x,
    toY: ground.y,
  });
  return true;
}

function ladderNear(map: MapData, x: number, y: number, radius: number, roofOnly = false): boolean {
  const tw = map.tileWidth || 16;
  return map.spawns.some((spawn) => {
    if (spawn.kind !== 'ladder') return false;
    if (roofOnly && !/roof|shortcut/.test(spawn.name)) return false;
    const sx = Math.floor(spawn.x / tw);
    const sy = Math.floor(spawn.y / tw);
    return Math.abs(sx - x) + Math.abs(sy - y) <= radius;
  });
}

function catwalkNear(map: MapData, x: number, y: number): boolean {
  for (let dy = -1; dy <= 1; dy++) {
    for (let dx = -1; dx <= 1; dx++) {
      if (isCatwalkTile(tileAt(map, x + dx, y + dy))) return true;
    }
  }
  return false;
}

function frontStreet(map: MapData, tx: number, ty: number, dir: -1 | 1): number | null {
  for (let step = 1; step <= 6; step++) {
    const gy = ty + dir * step;
    if (!inMap(map, tx, gy)) return null;
    const id = tileAt(map, tx, gy);
    if (isCatwalkTile(id) || isRoofWalkTile(id) || isLadderTile(id)) return null;
    if (walkable(map, tx, gy)) {
      if (map.safe[idx(map, tx, gy)] === 0) return null;
      if (wallMass(id) || isWallFaceTile(id) || isRoofFaceTile(id) || waterish(id)) return null;
      return gy;
    }
    if (!buildingMass(id) && !isWallFaceTile(id)) return null;
  }
  return null;
}

function roofAnchors(map: MapData): Array<[number, number]> {
  const anchors: Array<[number, number]> = [];
  for (const spawn of map.spawns) {
    if (spawn.kind !== 'cache' && !(spawn.kind === 'sign' && /vantage/i.test(spawn.name))) continue;
    anchors.push([Math.floor(spawn.x / map.tileWidth), Math.floor(spawn.y / map.tileWidth)]);
  }
  return anchors;
}

function alleyScore(map: MapData, x: number, y: number): number {
  let open = 0;
  for (const [dx, dy] of DIRS) {
    if (walkable(map, x + dx, y + dy)) open += 1;
  }
  return open <= 2 ? 4 : 0;
}

/** Street tile in front of a building wall, with the ladder top on the eave above it. */
function streetSpot(
  map: MapData,
  roof: Array<[number, number]>,
  _preferOutside: boolean,
  anchors: Array<[number, number]> = [],
): { gx: number; gy: number; tx: number; ty: number } | null {
  const roofSet = new Set(roof.map(([x, y]) => `${x},${y}`));
  const candidates: Array<{ gx: number; gy: number; tx: number; ty: number; score: number }> = [];
  const xs = roof.map(([x]) => x);
  const mid = (Math.min(...xs) + Math.max(...xs)) / 2;
  const scoreOf = (tx: number, ty: number, gy: number) => {
    const edge = Math.abs(tx - mid);
    const anchor = anchors.length
      ? Math.min(...anchors.map(([ax, ay]) => Math.abs(ax - tx) + Math.abs(ay - ty)))
      : 12;
    return edge * 2 + alleyScore(map, tx, gy) + Math.max(0, 16 - anchor);
  };
  for (const [tx, ty] of roof) {
    if (isCatwalkTile(tileAt(map, tx, ty)) || catwalkNear(map, tx, ty)) continue;
    if (roofSet.has(`${tx},${ty + 1}`)) continue;
    const gy = frontStreet(map, tx, ty, 1);
    if (gy === null) continue;
    if (nearDoor(map, tx, gy) || occupied(map, tx, gy) || ladderNear(map, tx, gy, 2, true) || ladderNear(map, tx, ty, 2, true)) continue;
    if (catwalkNear(map, tx, gy)) continue;
    candidates.push({ gx: tx, gy, tx, ty, score: scoreOf(tx, ty, gy) });
  }
  if (!candidates.length) {
    for (const [tx, ty] of roof) {
      if (isCatwalkTile(tileAt(map, tx, ty)) || catwalkNear(map, tx, ty)) continue;
      if (roofSet.has(`${tx},${ty - 1}`)) continue;
      const gy = frontStreet(map, tx, ty, -1);
      if (gy === null) continue;
      if (nearDoor(map, tx, gy) || occupied(map, tx, gy) || ladderNear(map, tx, gy, 2, true) || ladderNear(map, tx, ty, 2, true)) continue;
      candidates.push({ gx: tx, gy, tx, ty, score: scoreOf(tx, ty, gy) });
    }
  }
  candidates.sort((a, b) => b.score - a.score);
  return candidates.find((spot) => !anchors.some(([ax, ay]) => ax === spot.tx && ay === spot.ty)) ?? candidates[0] ?? null;
}

function openCluster(map: MapData, ids: ReturnType<typeof rooftopIds>, cluster: Cluster): Array<[number, number]> {
  const height = cluster.maxY - cluster.minY + 1;
  const walk: Array<[number, number]> = [];
  for (let y = cluster.minY; y <= cluster.maxY; y++) {
    for (let x = cluster.minX; x <= cluster.maxX; x++) {
      const id = tileAt(map, x, y);
      const inCluster = cluster.cells.some(([cx, cy]) => cx === x && cy === y);
      const chimneyInRoof = id === 25 && cluster.cells.some(([cx, cy]) => Math.abs(cx - x) + Math.abs(cy - y) === 1);
      if (!inCluster && !chimneyInRoof && !isRoofWalkTile(id)) continue;
      if (!isRoofFaceTile(id) && id !== 25 && !isHouseTile(id) && !isRoofWalkTile(id)) continue;
      if (nearDoor(map, x, y)) continue;
      const southLip = height >= 3 && y === cluster.maxY;
      openDeck(map, ids, x, y, southLip);
      walk.push([x, y]);
    }
  }
  return walk;
}

function nearestRampart(_map: MapData, cells: Array<[number, number]>, radius: number): Array<[number, number]> {
  const found: Array<[number, number]> = [];
  for (const [rx, ry] of RAMP_WALKS) {
    if (cells.some(([x, y]) => Math.abs(rx - x) <= radius && Math.abs(ry - y) <= radius)) found.push([rx, ry]);
  }
  return found;
}

function layPath(map: MapData, ids: ReturnType<typeof rooftopIds>, path: Array<[number, number]>): void {
  for (let i = 1; i < path.length - 1; i++) {
    const [x, y] = path[i]!;
    if (roofWalk(map, x, y) || rampWalk(map, x, y)) continue;
    if (i === 1 || i === path.length - 2) {
      map.ground[idx(map, x, y)] = ids.stair;
      map.collision[idx(map, x, y)] = 0;
      map.safe[idx(map, x, y)] = 1;
    } else {
      openCatwalk(map, ids, x, y);
    }
  }
}

function connectRoofs(map: MapData, ids: ReturnType<typeof rooftopIds>, walks: Array<Array<[number, number]>>): void {
  for (let i = 0; i < walks.length; i++) {
    const a = walks[i]!;
    const ramparts = nearestRampart(map, a, 8);
    if (ramparts.length) {
      const path = pathBetween(map, a, (x, y) => ramparts.some(([rx, ry]) => rx === x && ry === y), 14);
      if (path) layPath(map, ids, path);
    }
    for (let j = i + 1; j < walks.length; j++) {
      const b = walks[j]!;
      const close = a.some(([ax, ay]) => b.some(([bx, by]) => Math.abs(ax - bx) + Math.abs(ay - by) <= 6));
      if (!close) continue;
      const path = pathBetween(map, a, (x, y) => b.some(([bx, by]) => bx === x && by === y), 12);
      if (path) layPath(map, ids, path);
    }
  }
}

function elevatedNetwork(map: MapData, starts: Array<[number, number]>): Array<[number, number]> {
  const seen = new Set<string>();
  const cells: Array<[number, number]> = [];
  const queue: Array<[number, number]> = [];
  for (const [x, y] of starts) {
    const key = `${x},${y}`;
    if (seen.has(key)) continue;
    seen.add(key);
    queue.push([x, y]);
  }
  for (let i = 0; i < queue.length; i++) {
    const [x, y] = queue[i]!;
    cells.push([x, y]);
    for (const [dx, dy] of DIRS) {
      const nx = x + dx;
      const ny = y + dy;
      const key = `${nx},${ny}`;
      if (seen.has(key) || !inMap(map, nx, ny) || !walkable(map, nx, ny)) continue;
      if (!roofWalk(map, nx, ny) && !rampWalk(map, nx, ny) && !isCatwalkTile(tileAt(map, nx, ny))) continue;
      seen.add(key);
      queue.push([nx, ny]);
    }
  }
  return cells;
}

function networkHasLadder(map: MapData, cells: Array<[number, number]>): boolean {
  return cells.some(([x, y]) =>
    map.spawns.some((spawn) => {
      if (spawn.kind !== 'ladder') return false;
      const sx = Math.floor(spawn.x / map.tileWidth);
      const sy = Math.floor(spawn.y / map.tileWidth);
      const tx = Math.floor((spawn.toX ?? spawn.x) / map.tileWidth);
      const ty = Math.floor((spawn.toY ?? spawn.y) / map.tileWidth);
      return (Math.abs(sx - x) + Math.abs(sy - y) <= 1) || (Math.abs(tx - x) + Math.abs(ty - y) <= 1);
    }),
  );
}

function placeRoofLadders(map: MapData, culture: { ladder: number; ladderTop: number }, walks: Array<Array<[number, number]>>): void {
  const anchors = roofAnchors(map);
  const seen = new Set<string>();
  for (const walk of walks) {
    const start = walk.find(([x, y]) => roofWalk(map, x, y));
    if (!start) continue;
    const key = `${start[0]},${start[1]}`;
    if (seen.has(key)) continue;
    const network = elevatedNetwork(map, walk);
    for (const [x, y] of network) seen.add(`${x},${y}`);
    const roofs = network.filter(([x, y]) => roofWalk(map, x, y));
    if (!roofs.length) continue;
    const marked = anchors.some(([ax, ay]) => roofs.some(([x, y]) => Math.abs(ax - x) + Math.abs(ay - y) <= 2));
    if (networkHasLadder(map, network) && !marked) continue;
    if (networkHasLadder(map, roofs)) continue;
    const street = streetSpot(map, roofs, false, anchors);
    if (street && !addLadderPair(map, culture, street.gx, street.gy, street.tx, street.ty, 'roof ladder')) {
      const retry = streetSpot(map, roofs.filter(([x, y]) => x !== street.tx || y !== street.ty), false, anchors);
      if (retry) addLadderPair(map, culture, retry.gx, retry.gy, retry.tx, retry.ty, 'roof ladder');
    }
  }
}

function connectedRoofDecks(map: MapData, walks: Array<Array<[number, number]>>): Array<[number, number]> {
  const decks = walks.flat().filter(([x, y]) => roofWalk(map, x, y));
  const kept: Array<[number, number]> = [];
  const seen = new Set<string>();
  for (const start of decks) {
    const key = `${start[0]},${start[1]}`;
    if (seen.has(key)) continue;
    const network = elevatedNetwork(map, [start]);
    for (const [x, y] of network) seen.add(`${x},${y}`);
    const roofs = network.filter(([x, y]) => roofWalk(map, x, y));
    const linked = network.some(([x, y]) => isCatwalkTile(tileAt(map, x, y))) || roofTouchesRampart(map, roofs);
    if (linked) kept.push(...roofs);
  }
  return kept.length ? kept : decks;
}

function placeCachesAndViews(map: MapData, ids: ReturnType<typeof rooftopIds>, walks: Array<Array<[number, number]>>): void {
  const decks = connectedRoofDecks(map, walks);
  if (!decks.length) return;
  const used = new Set<string>();
  const pick = (prefer: (x: number, y: number) => number): [number, number] | null => {
    let best: [number, number] | null = null;
    let score = -Infinity;
    for (const [x, y] of decks) {
      const key = `${x},${y}`;
      if (used.has(key) || occupied(map, x, y)) continue;
      if (!roofWalk(map, x, y)) continue;
      const value = prefer(x, y);
      if (value > score) {
        score = value;
        best = [x, y];
      }
    }
    if (best) used.add(`${best[0]},${best[1]}`);
    return best;
  };
  const cacheA = pick((x, y) => -Math.abs(x - map.width / 2) - y);
  const cacheB = pick((x, y) => x + y);
  const view = pick((x, y) => {
    let nearWall = 0;
    for (let dy = -3; dy <= 3; dy++) {
      for (let dx = -3; dx <= 3; dx++) {
        if (rampWalk(map, x + dx, y + dy) || wallMass(tileAt(map, x + dx, y + dy))) nearWall += 1;
      }
    }
    return nearWall * 10 - y;
  });
  const caches = [cacheA, cacheB].filter((cell): cell is [number, number] => !!cell);
  caches.forEach((cell, index) => {
    const [x, y] = cell;
    map.ground[idx(map, x, y)] = ids.cache;
    map.collision[idx(map, x, y)] = 0;
    const spot = feet(map, x, y);
    const name = `${map.zoneId} roof cache ${index + 1}`;
    map.spawns.push({
      kind: 'cache',
      name,
      defId: name,
      sprite: 'pouch',
      x: spot.x,
      y: spot.y,
    });
  });
  if (view) {
    const [x, y] = view;
    const spot = feet(map, x, y);
    const town = map.townName || map.zoneId;
    map.spawns.push({
      kind: 'sign',
      name: `${town} rooftop vantage`,
      defId: `${map.zoneId} roof vantage`,
      sprite: 'signpost',
      x: spot.x,
      y: spot.y,
      text: `From the ${town} roofs you can see the wall walk, the gate road, and the yards below. A quiet way across the district, if you keep your footing.`,
    });
  }
}

function ensureRoofEscapes(map: MapData, culture: { ladder: number; ladderTop: number }): void {
  const seen = new Uint8Array(map.width * map.height);
  for (let y = 0; y < map.height; y++) {
    for (let x = 0; x < map.width; x++) {
      if (!roofWalk(map, x, y) || seen[idx(map, x, y)]) continue;
      const cells: Array<[number, number]> = [];
      const queue = [x, y];
      seen[idx(map, x, y)] = 1;
      let hasLadder = false;
      for (let i = 0; i < queue.length; i += 2) {
        const cx = queue[i]!;
        const cy = queue[i + 1]!;
        cells.push([cx, cy]);
        if (map.spawns.some((spawn) => {
          if (spawn.kind !== 'ladder') return false;
          const sx = Math.floor(spawn.x / map.tileWidth);
          const sy = Math.floor(spawn.y / map.tileWidth);
          return Math.abs(sx - cx) + Math.abs(sy - cy) <= 1;
        })) {
          hasLadder = true;
        }
        for (const [dx, dy] of DIRS) {
          const nx = cx + dx;
          const ny = cy + dy;
          if (!inMap(map, nx, ny) || seen[idx(map, nx, ny)]) continue;
          if (!roofWalk(map, nx, ny) && !rampWalk(map, nx, ny) && !isCatwalkTile(tileAt(map, nx, ny))) continue;
          if (!walkable(map, nx, ny)) continue;
          seen[idx(map, nx, ny)] = 1;
          queue.push(nx, ny);
        }
      }
      const network = elevatedNetwork(map, cells);
      if (hasLadder || networkHasLadder(map, network)) continue;
      const roofs = network.filter(([x, y]) => roofWalk(map, x, y));
      const street = streetSpot(map, roofs.length ? roofs : cells, false, roofAnchors(map)) ?? streetSpot(map, roofs.length ? roofs : cells, true, roofAnchors(map));
      if (street && !addLadderPair(map, culture, street.gx, street.gy, street.tx, street.ty, 'roof ladder')) {
        const retry = streetSpot(map, (roofs.length ? roofs : cells).filter(([x, y]) => x !== street.tx || y !== street.ty), false, roofAnchors(map));
        if (retry) addLadderPair(map, culture, retry.gx, retry.gy, retry.tx, retry.ty, 'roof ladder');
      }
    }
  }
}

function restoreRoofLadder(map: MapData, ids: ReturnType<typeof rooftopIds>, up: Spawn): void {
  const down = map.spawns.find((spawn) => spawn.kind === 'ladder' && spawn.name === `${up.name} down`);
  const gx = Math.floor(up.x / map.tileWidth);
  const gy = Math.floor(up.y / map.tileWidth);
  const tx = Math.floor((up.toX ?? up.x) / map.tileWidth);
  const ty = Math.floor((up.toY ?? up.y) / map.tileWidth);
  map.spawns = map.spawns.filter((spawn) => spawn !== up && spawn !== down);
  if (inMap(map, gx, gy) && isLadderTile(tileAt(map, gx, gy))) {
    map.ground[idx(map, gx, gy)] = terrainFill(map, gx, gy);
    map.collision[idx(map, gx, gy)] = 0;
  }
  if (inMap(map, tx, ty) && isLadderTile(tileAt(map, tx, ty))) {
    const southLip = !roofWalk(map, tx, ty + 1);
    openDeck(map, ids, tx, ty, southLip);
  }
}

function elevatedReach(map: MapData, ignore?: Spawn): Set<string> {
  const seen = new Set<string>();
  const queue: Array<[number, number]> = [];
  for (const spawn of map.spawns) {
    if (spawn.kind !== 'ladder' || spawn === ignore || (ignore && spawn.name === `${ignore.name} down`)) continue;
    for (const [px, py] of [[spawn.x, spawn.y], [spawn.toX ?? spawn.x, spawn.toY ?? spawn.y]] as const) {
      const tx = Math.floor(px / map.tileWidth);
      const ty = Math.floor(py / map.tileWidth);
      if (!walkable(map, tx, ty)) continue;
      if (!roofWalk(map, tx, ty) && !rampWalk(map, tx, ty) && !isCatwalkTile(tileAt(map, tx, ty)) && !isLadderTile(tileAt(map, tx, ty))) continue;
      const key = `${tx},${ty}`;
      if (seen.has(key)) continue;
      seen.add(key);
      queue.push([tx, ty]);
    }
  }
  for (let i = 0; i < queue.length; i++) {
    const [x, y] = queue[i]!;
    for (const [dx, dy] of DIRS) {
      const nx = x + dx;
      const ny = y + dy;
      const key = `${nx},${ny}`;
      if (seen.has(key) || !walkable(map, nx, ny)) continue;
      if (!roofWalk(map, nx, ny) && !rampWalk(map, nx, ny) && !isCatwalkTile(tileAt(map, nx, ny))) continue;
      seen.add(key);
      queue.push([nx, ny]);
    }
  }
  return seen;
}

/** Drop a roof ladder when the same deck is already reached from the wall or another climb. */
function pruneRedundantRoofLadders(map: MapData, ids: ReturnType<typeof rooftopIds>): void {
  const anchors = roofAnchors(map);
  const roofUps = map.spawns.filter((spawn) => spawn.kind === 'ladder' && /roof|shortcut/.test(spawn.name) && !spawn.name.endsWith('down'));
  const ranked = [...roofUps].sort((a, b) => {
    const score = (spawn: Spawn) => {
      const tx = Math.floor((spawn.toX ?? spawn.x) / map.tileWidth);
      const ty = Math.floor((spawn.toY ?? spawn.y) / map.tileWidth);
      return anchors.length ? Math.min(...anchors.map(([ax, ay]) => Math.abs(ax - tx) + Math.abs(ay - ty))) : 0;
    };
    return score(a) - score(b);
  });
  const kept: Spawn[] = [];
  for (const up of ranked) {
    const tx = Math.floor((up.toX ?? up.x) / map.tileWidth);
    const ty = Math.floor((up.toY ?? up.y) / map.tileWidth);
    const without = elevatedReach(map, up);
    const reached = without.has(`${tx},${ty}`);
    const marked = anchors.some(([ax, ay]) => Math.abs(ax - tx) + Math.abs(ay - ty) <= 8);
    const otherRoofClimb = kept.some((other) => {
      const ox = Math.floor((other.toX ?? other.x) / map.tileWidth);
      const oy = Math.floor((other.toY ?? other.y) / map.tileWidth);
      return without.has(`${ox},${oy}`) && Math.abs(ox - tx) + Math.abs(oy - ty) <= 24;
    });
    if (reached && (!marked || otherRoofClimb)) restoreRoofLadder(map, ids, up);
    else kept.push(up);
  }
}

interface TileSnap {
  ground: Uint16Array;
  collision: Uint8Array;
  safe: Uint8Array;
}

function snapshotTiles(map: MapData): TileSnap {
  return {
    ground: map.ground.slice(),
    collision: map.collision.slice(),
    safe: map.safe.slice(),
  };
}

function restoreTile(map: MapData, snap: TileSnap, x: number, y: number): void {
  if (!inMap(map, x, y)) return;
  const i = idx(map, x, y);
  map.ground[i] = snap.ground[i] ?? 0;
  map.collision[i] = snap.collision[i] ?? 0;
  map.safe[i] = snap.safe[i] ?? 0;
}

function streetish(id: number): boolean {
  return id === 1 || id === 2 || id === 3 || id === 4 || id === 5 || id === 46 || id === 47 || id === 48 || id === 50 || id === 127 || id === 142 || id === 143;
}

function wallSpanBelow(map: MapData, x: number, y: number): { minX: number; maxX: number } | null {
  for (let dist = 1; dist <= 6; dist++) {
    const wy = y + dist;
    if (!inMap(map, x, wy)) return null;
    if (!solidWallFace(map, x, wy) && !isDoorTile(tileAt(map, x, wy))) continue;
    let minX = x;
    let maxX = x;
    while (minX > 0 && (solidWallFace(map, minX - 1, wy) || isDoorTile(tileAt(map, minX - 1, wy)))) minX -= 1;
    while (maxX < map.width - 1 && (solidWallFace(map, maxX + 1, wy) || isDoorTile(tileAt(map, maxX + 1, wy)))) maxX += 1;
    return { minX, maxX };
  }
  return null;
}

/** Square opened roof rows to the wall span so eaves do not jag over the street. */
function alignRoofEdges(map: MapData, ids: ReturnType<typeof rooftopIds>, snap: TileSnap): void {
  const roofs: Array<[number, number]> = [];
  for (let y = 1; y < map.height - 1; y++) {
    for (let x = 1; x < map.width - 1; x++) {
      if (roofWalk(map, x, y) && !isCatwalkTile(tileAt(map, x, y))) roofs.push([x, y]);
    }
  }
  for (const [x, y] of roofs) {
    const span = wallSpanBelow(map, x, y);
    if (!span) continue;
    if (x < span.minX || x > span.maxX) {
      const besideRoad = streetish(tileAt(map, x - 1, y)) || streetish(tileAt(map, x + 1, y));
      if (besideRoad && !isCatwalkTile(tileAt(map, x, y))) restoreTile(map, snap, x, y);
    }
  }
  for (const [x, y] of roofs) {
    if (!roofWalk(map, x, y)) continue;
    const span = wallSpanBelow(map, x, y);
    if (!span) continue;
    for (const nx of [span.minX, span.maxX]) {
      if (nx === x || Math.abs(nx - x) > 2) continue;
      if (!inMap(map, nx, y) || roofWalk(map, nx, y) || nearDoor(map, nx, y) || occupied(map, nx, y)) continue;
      if (!streetish(tileAt(map, nx, y)) || !walkable(map, nx, y)) continue;
      if (!wallSpanBelow(map, nx, y)) continue;
      const southLip = !roofWalk(map, nx, y + 1) && (solidWallFace(map, nx, y + 1) || isWallFaceTile(tileAt(map, nx, y + 1)) || streetish(tileAt(map, nx, y + 1)));
      openDeck(map, ids, nx, y, southLip && y >= 0);
    }
  }
}

function roofTouchesRampart(map: MapData, cells: Array<[number, number]>): boolean {
  return cells.some(([x, y]) => DIRS.some(([dx, dy]) => {
    const id = tileAt(map, x + dx, y + dy);
    if (!walkable(map, x + dx, y + dy)) return false;
    return isRampartTile(id) || isDrum(id);
  }));
}

function roofHasMark(map: MapData, cells: Array<[number, number]>): boolean {
  return cells.some(([x, y]) => map.spawns.some((spawn) => {
    if (spawn.kind !== 'cache' && !(spawn.kind === 'sign' && /vantage/i.test(spawn.name))) return false;
    return Math.floor(spawn.x / map.tileWidth) === x && Math.floor(spawn.y / map.tileWidth) === y;
  }));
}

function nearClosedRoof(keys: Set<string>, x: number, y: number): boolean {
  if (keys.has(`${x},${y}`)) return true;
  return DIRS.some(([dx, dy]) => keys.has(`${x + dx},${y + dy}`));
}

function closeRoofComponent(map: MapData, snap: TileSnap, cells: Array<[number, number]>): void {
  const keys = new Set(cells.map(([x, y]) => `${x},${y}`));
  const drop = map.spawns.filter((spawn) => {
    if (spawn.kind !== 'ladder' && spawn.kind !== 'cache' && !(spawn.kind === 'sign' && /vantage/i.test(spawn.name))) return false;
    const sx = Math.floor(spawn.x / map.tileWidth);
    const sy = Math.floor(spawn.y / map.tileWidth);
    const tx = Math.floor((spawn.toX ?? spawn.x) / map.tileWidth);
    const ty = Math.floor((spawn.toY ?? spawn.y) / map.tileWidth);
    if (spawn.kind === 'ladder' && !/roof|shortcut/.test(spawn.name)) return false;
    return nearClosedRoof(keys, sx, sy) || nearClosedRoof(keys, tx, ty);
  });
  const dropNames = new Set(drop.map((spawn) => spawn.name.endsWith(' down') ? spawn.name.slice(0, -5) : spawn.name));
  map.spawns = map.spawns.filter((spawn) => {
    if (spawn.kind !== 'ladder') return !drop.includes(spawn);
    const base = spawn.name.endsWith(' down') ? spawn.name.slice(0, -5) : spawn.name;
    return !dropNames.has(base);
  });
  for (const spawn of drop) {
    restoreTile(map, snap, Math.floor(spawn.x / map.tileWidth), Math.floor(spawn.y / map.tileWidth));
    if (spawn.toX !== undefined && spawn.toY !== undefined) {
      restoreTile(map, snap, Math.floor(spawn.toX / map.tileWidth), Math.floor(spawn.toY / map.tileWidth));
    }
  }
  for (const [x, y] of cells) restoreTile(map, snap, x, y);
}

/** Close walkable roofs that never join a rampart, catwalk, cache, or vantage. */
function closeUnpurposedRoofs(map: MapData, snap: TileSnap): void {
  const seen = new Uint8Array(map.width * map.height);
  for (let y = 0; y < map.height; y++) {
    for (let x = 0; x < map.width; x++) {
      if (seen[idx(map, x, y)] || !walkable(map, x, y)) continue;
      if (!roofWalk(map, x, y) && !isCatwalkTile(tileAt(map, x, y))) continue;
      const cells: Array<[number, number]> = [];
      const queue = [x, y];
      seen[idx(map, x, y)] = 1;
      let catwalk = false;
      for (let i = 0; i < queue.length; i += 2) {
        const cx = queue[i]!;
        const cy = queue[i + 1]!;
        cells.push([cx, cy]);
        if (isCatwalkTile(tileAt(map, cx, cy))) catwalk = true;
        for (const [dx, dy] of DIRS) {
          const nx = cx + dx;
          const ny = cy + dy;
          if (!inMap(map, nx, ny) || seen[idx(map, nx, ny)] || !walkable(map, nx, ny)) continue;
          if (!roofWalk(map, nx, ny) && !isCatwalkTile(tileAt(map, nx, ny))) continue;
          seen[idx(map, nx, ny)] = 1;
          queue.push(nx, ny);
        }
      }
      if (catwalk || roofTouchesRampart(map, cells) || roofHasMark(map, cells)) continue;
      closeRoofComponent(map, snap, cells);
    }
  }
  const leftover = map.spawns.filter((spawn) => spawn.kind === 'ladder' && /roof|shortcut/.test(spawn.name) && !spawn.name.endsWith('down'));
  for (const up of leftover) {
    const tx = Math.floor((up.toX ?? up.x) / map.tileWidth);
    const ty = Math.floor((up.toY ?? up.y) / map.tileWidth);
    const reachesRoof = roofWalk(map, tx, ty) || DIRS.some(([dx, dy]) => roofWalk(map, tx + dx, ty + dy) || isCatwalkTile(tileAt(map, tx + dx, ty + dy)));
    if (reachesRoof) continue;
    const down = map.spawns.find((spawn) => spawn.kind === 'ladder' && spawn.name === `${up.name} down`);
    map.spawns = map.spawns.filter((spawn) => spawn !== up && spawn !== down);
    restoreTile(map, snap, Math.floor(up.x / map.tileWidth), Math.floor(up.y / map.tileWidth));
    restoreTile(map, snap, tx, ty);
  }
}

function cultureLadders(map: MapData): { ladder: number; ladderTop: number } {
  const counts = new Map<number, number>();
  for (const id of map.ground) {
    if (id < 406 || id > 457) continue;
    const rampart = id - ((id - 406) % 4);
    counts.set(rampart, (counts.get(rampart) ?? 0) + 1);
  }
  let best = 406;
  let n = 0;
  for (const [id, count] of counts) {
    if (count > n) {
      best = id;
      n = count;
    }
  }
  return { ladder: best + 2, ladderTop: best + 3 };
}

/** True when this map already has walkable rooftop decks. */
export function hasRooftops(map: MapData): boolean {
  for (const id of map.ground) {
    if (isRoofWalkTile(id)) return true;
  }
  return false;
}

function sealRoofDecks(map: MapData, ids: ReturnType<typeof rooftopIds>): void {
  for (let y = 1; y < map.height - 1; y++) {
    for (let x = 1; x < map.width - 1; x++) {
      const id = tileAt(map, x, y);
      const stoneGap = id === 53 && !walkable(map, x, y);
      if (!isRoofFaceTile(id) && id !== 25 && !stoneGap) continue;
      let decks = 0;
      for (const [dx, dy] of DIRS) {
        if (isRoofWalkTile(tileAt(map, x + dx, y + dy))) decks += 1;
      }
      if (decks < 2) continue;
      openDeck(map, ids, x, y, false);
    }
  }
}

/** Cities whose lore actually wants roof decks, watch walks, or castle catwalks. */
export const ROOF_CITIES = new Set(['hoffender', 'thornhaven', 'brightforge', 'grokthul']);

export function cityKeepsRooftops(zoneId: string): boolean {
  return ROOF_CITIES.has(zoneId);
}

export function applyCityRooftops(map: MapData): void {
  repairHouseWalls(map);
  if (APPLIED.has(map) || hasRooftops(map)) return;
  if (!hasRamparts(map)) return;
  if (!cityKeepsRooftops(map.zoneId)) return;
  APPLIED.add(map);
  indexCity(map);
  const ids = rooftopIds(rooftopCultureOf(map));
  const ladders = cultureLadders(map);
  const clusters = roofClusters(map);
  if (clusters.length < 3) {
    for (const house of houseClusters(map)) {
      const top = house.cells.filter(([, y]) => y <= house.minY + 1);
      if (top.length < 3) continue;
      clusters.push({
        cells: top,
        minX: house.minX,
        maxX: house.maxX,
        minY: house.minY,
        maxY: Math.min(house.maxY, house.minY + 1),
      });
    }
  }
  if (!clusters.length) return;
  const ranked = [...clusters].sort((a, b) => b.cells.length - a.cells.length);
  const chosen = ranked.filter((cluster, index) => {
    if (index < 4) return true;
    return nearestRampart(map, cluster.cells, 7).length > 0;
  }).slice(0, 10);
  const snap = snapshotTiles(map);
  const walks = chosen.map((cluster) => openCluster(map, ids, cluster));
  connectRoofs(map, ids, walks);
  alignRoofEdges(map, ids, snap);
  placeCachesAndViews(map, ids, walks);
  placeRoofLadders(map, ladders, walks);
  ensureRoofEscapes(map, ladders);
  sealRoofDecks(map, ids);
  alignRoofEdges(map, ids, snap);
  ensureRoofEscapes(map, ladders);
  pruneRedundantRoofLadders(map, ids);
  sealRoofDecks(map, ids);
  alignRoofEdges(map, ids, snap);
  pruneRedundantRoofLadders(map, ids);
  ensureRoofEscapes(map, ladders);
  closeUnpurposedRoofs(map, snap);
  alignRoofEdges(map, ids, snap);
  clearRoofCornerScraps(map);
}
