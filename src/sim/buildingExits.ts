/**
 * Named hall doors. Authored maps stay on disk. After every zone is loaded,
 * a hall exit that lands far from its street door is seated back in front of
 * that door on walkable ground.
 */
import { bodyBlocked } from './map';
import { isHouseTile, isRoofFaceTile } from './rooftops';
import type { MapData, Spawn } from './types';

/** Ten home cities a new hero can bind in. */
export const HOME_CITIES = [
  'hoffender',
  'thornhaven',
  'brightforge',
  'eldenmoor',
  'canipure',
  'grokthul',
  'bramblebrook',
  'illindral',
  'gloomreach',
  'zasar',
] as const;

/** Street exits should land this close to the door the hero walked in. */
export const EXIT_ALIGN_PX = 48;

const HOME = new Set<string>(HOME_CITIES);
const DOOR_CLEAR_PX = 16;
const NPC_CLEAR_PX = 20;
const FOOT_RX = 5;
const FOOT_RY = 3;

function mapsOf(zones: Map<string, MapData> | Record<string, MapData>): Map<string, MapData> {
  if (zones instanceof Map) return zones;
  return new Map(Object.entries(zones));
}

function tileCollision(map: MapData, x: number, y: number): number {
  const tx = Math.floor(x / map.tileWidth);
  const ty = Math.floor(y / map.tileWidth);
  if (tx < 0 || ty < 0 || tx >= map.width || ty >= map.height) return 1;
  return map.collision[ty * map.width + tx] ?? 1;
}

function npcNear(map: MapData, x: number, y: number): boolean {
  return map.spawns.some((spawn) => spawn.kind === 'npc' && Math.hypot(spawn.x - x, spawn.y - y) < NPC_CLEAR_PX);
}

function landingOk(city: MapData, door: Spawn, x: number, y: number): boolean {
  if (tileCollision(city, x, y) !== 0) return false;
  if (bodyBlocked(city, x, y, FOOT_RX, FOOT_RY, false)) return false;
  if (Math.hypot(x - door.x, y - door.y) > EXIT_ALIGN_PX) return false;
  if (Math.hypot(x - door.x, y - door.y) < DOOR_CLEAR_PX) return false;
  if (npcNear(city, x, y)) return false;
  if (roofEdgeNear(city, x, y)) return false;
  return true;
}

function pickLanding(city: MapData, door: Spawn): { x: number; y: number } | null {
  const prefer: Array<[number, number]> = [
    [0, 32],
    [0, 24],
    [0, 40],
    [16, 32],
    [-16, 32],
    [0, 16],
    [16, 16],
    [-16, 16],
    [32, 16],
    [-32, 16],
    [0, 48],
  ];
  for (const [dx, dy] of prefer) {
    const x = door.x + dx;
    const y = door.y + dy;
    if (landingOk(city, door, x, y)) return { x, y };
  }
  let best: { x: number; y: number; d: number } | null = null;
  for (let dy = -EXIT_ALIGN_PX; dy <= EXIT_ALIGN_PX; dy += 8) {
    for (let dx = -EXIT_ALIGN_PX; dx <= EXIT_ALIGN_PX; dx += 8) {
      const x = door.x + dx;
      const y = door.y + dy;
      if (!landingOk(city, door, x, y)) continue;
      const d = Math.hypot(dx, dy) + (dy < 0 ? 24 : 0);
      if (!best || d < best.d) best = { x, y, d };
    }
  }
  return best;
}

function namedHall(map: MapData | undefined): map is MapData {
  if (!map) return false;
  if (map.width >= 80) return false;
  if (map.zoneId === 'house' || map.zoneId === 'barrow') return false;
  return true;
}

function currentLandingOk(city: MapData, door: Spawn, exit: Spawn): boolean {
  if (exit.toZone !== city.zoneId) return false;
  if (exit.toX === undefined || exit.toY === undefined) return false;
  return landingOk(city, door, exit.toX, exit.toY);
}

function roofEdgeNear(city: MapData, x: number, y: number): boolean {
  const tx = Math.floor(x / city.tileWidth);
  const ty = Math.floor(y / city.tileWidth);
  for (let dy = -1; dy <= 2; dy++) {
    for (let dx = -1; dx <= 1; dx++) {
      const nx = tx + dx;
      const ny = ty + dy;
      if (nx < 0 || ny < 0 || nx >= city.width || ny >= city.height) continue;
      const id = city.ground[ny * city.width + nx] ?? 0;
      if (!isRoofFaceTile(id) && !isHouseTile(id)) continue;
      const cx = nx * city.tileWidth + city.tileWidth / 2;
      const cy = ny * city.tileWidth + city.tileWidth / 2;
      // The building just left sits north of the landing. Only a roof ahead of the feet clips the exit.
      if (cy + 4 < y) continue;
      if (Math.hypot(cx - x, cy - y) < 28) return true;
    }
  }
  return false;
}

function landingClipped(city: MapData, x: number, y: number): boolean {
  if (tileCollision(city, x, y) !== 0) return true;
  if (roofEdgeNear(city, x, y)) return true;
  return bodyBlocked(city, x, y, FOOT_RX, FOOT_RY, false);
}

/** Seat every named hall, house, and rented-room exit in the ten home cities in front of its own street door. */
export function alignNamedBuildingExits(zones: Map<string, MapData> | Record<string, MapData>): number {
  const maps = mapsOf(zones);
  let moved = 0;
  for (const cityId of HOME_CITIES) {
    const city = maps.get(cityId);
    if (!city) continue;
    for (const door of city.spawns) {
      if (door.kind !== 'door' || !door.toZone || !HOME.has(cityId)) continue;
      const hall = maps.get(door.toZone);
      if (!namedHall(hall)) continue;
      const exit = hall.spawns.find((spawn) => spawn.kind === 'door' && spawn.toZone === cityId);
      if (!exit) continue;
      const clipped = exit.toX !== undefined && exit.toY !== undefined && landingClipped(city, exit.toX, exit.toY);
      if (!clipped && currentLandingOk(city, door, exit)) continue;
      const spot = pickLanding(city, door);
      if (!spot) continue;
      exit.toZone = cityId;
      exit.toX = spot.x;
      exit.toY = spot.y;
      moved += 1;
    }
  }
  return moved;
}
