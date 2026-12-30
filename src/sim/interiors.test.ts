import { readdirSync, readFileSync } from 'node:fs';
import { join } from 'node:path';
import { describe, expect, it } from 'vitest';
import { alignNamedBuildingExits, EXIT_ALIGN_PX, HOME_CITIES } from './buildingExits';
import { bodyBlocked, parseTiledMap, type TiledJson } from './map';
import { commitZone, createWorld, getPlayer } from './state';
import { loadContent } from './content';
import { step } from './step';
import type { MapData } from './types';

function loadMaps(): Map<string, MapData> {
  const maps = new Map<string, MapData>();
  maps.set('hoffender', parseTiledMap(JSON.parse(readFileSync(join(process.cwd(), 'src/assets/hoffender.tmj'), 'utf8')) as TiledJson));
  for (const file of readdirSync(join(process.cwd(), 'src/assets/zones')).filter((name) => name.endsWith('.tmj'))) {
    const map = parseTiledMap(JSON.parse(readFileSync(join(process.cwd(), 'src/assets/zones', file), 'utf8')) as TiledJson);
    maps.set(map.zoneId, map);
  }
  alignNamedBuildingExits(maps);
  return maps;
}

function interior(map: MapData): boolean {
  return map.width < 80;
}

function walkable(map: MapData, tx: number, ty: number): boolean {
  if (tx < 0 || ty < 0 || tx >= map.width || ty >= map.height) return false;
  return map.collision[ty * map.width + tx] === 0;
}

function reachable(map: MapData, sx: number, sy: number): Set<number> {
  const startTx = Math.floor(sx / map.tileWidth);
  const startTy = Math.floor(sy / map.tileWidth);
  const seen = new Set<number>();
  if (!walkable(map, startTx, startTy)) return seen;
  const queue = [startTx, startTy];
  seen.add(startTy * map.width + startTx);
  for (let i = 0; i < queue.length; i += 2) {
    const x = queue[i]!;
    const y = queue[i + 1]!;
    for (const [dx, dy] of [[1, 0], [-1, 0], [0, 1], [0, -1]] as const) {
      const nx = x + dx;
      const ny = y + dy;
      if (!walkable(map, nx, ny)) continue;
      const key = ny * map.width + nx;
      if (seen.has(key)) continue;
      seen.add(key);
      queue.push(nx, ny);
    }
  }
  return seen;
}

describe('interior walkthroughs', () => {
  it('lets a hero walk from the entry spawn to every interior exit door', () => {
    const maps = loadMaps();
    const house = maps.get('house');
    expect(house).toBeTruthy();
    expect(house!.width).toBe(14);
    expect(house!.height).toBe(11);
    for (const [tx, ty] of [[6, 8], [7, 8], [6, 9], [7, 9], [6, 10], [7, 10]] as const) {
      expect(house!.collision[ty * house!.width + tx], `house door ${tx},${ty}`).toBe(0);
    }

    let interiors = 0;
    for (const map of maps.values()) {
      if (!interior(map)) continue;
      interiors += 1;
      const spawn = map.spawns.find((entry) => entry.kind === 'spawn') ?? { x: map.bind.x, y: map.bind.y };
      const open = reachable(map, spawn.x, spawn.y);
      expect(open.size, `${map.zoneId} spawn`).toBeGreaterThan(0);
      const doors = map.spawns.filter((entry) => entry.kind === 'door');
      expect(doors.length, `${map.zoneId} doors`).toBeGreaterThan(0);
      for (const door of doors) {
        const tx = Math.floor(door.x / map.tileWidth);
        const ty = Math.floor(door.y / map.tileWidth);
        expect(walkable(map, tx, ty), `${map.zoneId} ${door.name} solid`).toBe(true);
        expect(open.has(ty * map.width + tx), `${map.zoneId} ${door.name} unreachable`).toBe(true);
      }
    }
    expect(interiors).toBeGreaterThan(20);
    expect([...maps.values()].some((map) => map.zoneId.startsWith('room_'))).toBe(true);
  }, 40000);

  it('returns a town-house exit to the street door the hero entered', () => {
    const content = loadContent();
    const maps = loadMaps();
    const city = maps.get('hoffender')!;
    const house = maps.get('house')!;
    const door = city.spawns.find((spawn) => spawn.kind === 'door' && spawn.toZone === 'house');
    expect(door).toBeTruthy();
    const state = createWorld(content, city, 3, true);
    const player = getPlayer(state);
    player.x = door!.x;
    player.y = door!.y;
    state.portalLockMs = 0;
    const entered = step(state, content, city);
    const hop = entered.find((event) => event.type === 'zone' && event.zoneId === 'house');
    expect(hop?.type).toBe('zone');
    if (hop?.type !== 'zone') return;
    expect(state.houseReturn?.zoneId).toBe('hoffender');
    commitZone(state, content, house, hop.x, hop.y, hop.facing);
    const exit = house.spawns.find((spawn) => spawn.kind === 'door')!;
    player.x = exit.x;
    player.y = exit.y;
    state.portalLockMs = 0;
    const left = step(state, content, house);
    const back = left.find((event) => event.type === 'zone');
    expect(back?.type).toBe('zone');
    if (back?.type !== 'zone') return;
    expect(back.zoneId).toBe('hoffender');
    expect(Math.hypot(back.x - door!.x, back.y - door!.y)).toBeLessThan(48);
    const tx = Math.floor(back.x / city.tileWidth);
    const ty = Math.floor(back.y / city.tileWidth);
    expect(city.collision[ty * city.width + tx]).toBe(0);
    expect(bodyBlocked(city, back.x, back.y, 5, 3, false)).toBe(false);
  }, 40000);

  it('lands every named hall exit in the ten home cities in front of its own door', () => {
    const maps = loadMaps();
    let checked = 0;
    for (const cityId of HOME_CITIES) {
      const city = maps.get(cityId);
      expect(city, cityId).toBeTruthy();
      for (const door of city!.spawns) {
        if (door.kind !== 'door' || !door.toZone) continue;
        if (door.toZone === 'house') continue;
        const hall = maps.get(door.toZone);
        if (!hall || hall.width >= 80) continue;
        const exit = hall.spawns.find((spawn) => spawn.kind === 'door' && spawn.toZone === cityId);
        expect(exit, `${cityId} ${door.toZone} exit`).toBeTruthy();
        expect(exit!.toZone).toBe(cityId);
        expect(exit!.toX).toBeTypeOf('number');
        expect(exit!.toY).toBeTypeOf('number');
        const dist = Math.hypot(exit!.toX! - door.x, exit!.toY! - door.y);
        expect(dist, `${cityId} ${door.name} dist`).toBeLessThanOrEqual(EXIT_ALIGN_PX);
        const tx = Math.floor(exit!.toX! / city!.tileWidth);
        const ty = Math.floor(exit!.toY! / city!.tileWidth);
        expect(city!.collision[ty * city!.width + tx], `${cityId} ${door.name} ground`).toBe(0);
        expect(bodyBlocked(city!, exit!.toX!, exit!.toY!, 5, 3, false), `${cityId} ${door.name} blocked`).toBe(false);
        const npc = city!.spawns.find((spawn) => spawn.kind === 'npc' && Math.hypot(spawn.x - exit!.toX!, spawn.y - exit!.toY!) < 20);
        expect(npc, `${cityId} ${door.name} npc ${npc?.name ?? ''}`).toBeUndefined();
        checked += 1;
      }
    }
    expect(checked).toBeGreaterThan(40);
  }, 40000);

  it('lands the three clipped rented-room and tavern exits on open ground', () => {
    const maps = loadMaps();
    const spots = [
      { city: 'thornhaven', x: 1496, y: 686 },
      { city: 'thornhaven', x: 1080, y: 1902 },
      { city: 'gloomreach', x: 1384, y: 2462 },
    ];
    for (const spot of spots) {
      const city = maps.get(spot.city)!;
      const door = city.spawns.find((spawn) => spawn.kind === 'door' && Math.hypot(spawn.x - spot.x, spawn.y - spot.y) < 8);
      expect(door, `${spot.city} ${spot.x},${spot.y}`).toBeTruthy();
      const room = maps.get(door!.toZone!);
      expect(room, door!.toZone).toBeTruthy();
      const exit = room!.spawns.find((spawn) => spawn.kind === 'door' && spawn.toZone === spot.city);
      expect(exit?.toX).toBeTypeOf('number');
      expect(exit?.toY).toBeTypeOf('number');
      expect(bodyBlocked(city, exit!.toX!, exit!.toY!, 5, 3, false), `${spot.city} ${door!.name}`).toBe(false);
    }
  }, 40000);
});
