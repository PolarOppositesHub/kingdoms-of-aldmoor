import { readdirSync, readFileSync } from 'node:fs';
import { join } from 'node:path';
import { describe, expect, it } from 'vitest';
import { forwardStays, settleCrossings, shiftArrival } from './crossings';
import { loadContent } from './content';
import { bodyBlocked, parseTiledMap, type TiledJson } from './map';
import { applySave, captureSave } from './save';
import { commitZone, createWorld, getPlayer } from './state';
import { step } from './step';
import { TICK_MS, type Dir, type MapData } from './types';

const content = loadContent();
const zoneDir = join(process.cwd(), 'src', 'assets', 'zones');
const maps = new Map<string, MapData>();
maps.set('hoffender', parseTiledMap(JSON.parse(readFileSync(join(process.cwd(), 'src', 'assets', 'hoffender.tmj'), 'utf8')) as TiledJson));
for (const file of readdirSync(zoneDir).filter((name) => name.endsWith('.tmj'))) {
  const map = parseTiledMap(JSON.parse(readFileSync(join(zoneDir, file), 'utf8')) as TiledJson);
  maps.set(map.zoneId, map);
}

const BLOCK_STAND = new Set([
  7, 8, 10, 11, 12, 13, 14, 15, 16, 17, 18, 19, 20, 21, 22, 23, 24, 25, 27, 28, 29, 30, 31, 32, 33, 34, 35, 36, 37, 38,
  39, 40, 41, 42, 43, 44, 53, 54, 61, 62,
]);
const FENCE = new Set([10, 11, 23, 24, 28, 29, 30, 31, 32]);

function outdoor(map: MapData): boolean {
  return map.width >= 200 && map.height >= 200;
}

function ground(map: MapData, tx: number, ty: number): number {
  if (tx < 0 || ty < 0 || tx >= map.width || ty >= map.height) return 0;
  return map.ground[ty * map.width + tx];
}

function edgeOf(tx: number, ty: number, w: number, h: number): { edge: 'n' | 's' | 'e' | 'w'; inset: number } {
  const dist = { w: tx, e: w - 1 - tx, n: ty, s: h - 1 - ty };
  let edge: 'n' | 's' | 'e' | 'w' = 'n';
  let inset = dist.n;
  for (const key of ['w', 'e', 's'] as const) {
    if (dist[key] < inset) {
      inset = dist[key];
      edge = key;
    }
  }
  return { edge, inset };
}

describe('outdoor zone crossings', () => {
  const home = maps.get('hoffender')!;
  const fang = maps.get('frostfang')!;
  const outbound = home.spawns.find((spawn) => spawn.kind === 'door' && spawn.name === 'Frostfang Reach')!;
  const inbound = fang.spawns.find((spawn) => spawn.kind === 'door' && spawn.toZone === 'hoffender')!;
  const oldFangArrival = { x: outbound.toX ?? 0, y: outbound.toY ?? 0 };
  const oldHomeArrival = { x: inbound.toX ?? 0, y: inbound.toY ?? 0 };

  const changes = settleCrossings(maps);

  it('moves the Hoffender north line off the fence and onto the open road', () => {
    const tx = Math.floor(outbound.x / 16);
    const ty = Math.floor(outbound.y / 16);
    expect(ty, 'door sits on the open road north of the fence').toBe(2);
    expect(tx).toBe(106);
    expect(ground(home, tx, ty)).toBeGreaterThanOrEqual(4);
    expect(ground(home, tx, ty)).toBeLessThanOrEqual(5);
    expect(home.collision[6 * home.width + 104]).toBe(1);
    expect(home.collision[6 * home.width + 108]).toBe(1);
    expect(ground(home, 104, 6)).toBe(24);
    expect(ground(home, 108, 6)).toBe(24);
    expect(changes.some((change) => change.kind === 'door' && change.name === 'Frostfang Reach')).toBe(true);
  });

  it('checks every outdoor transition for a blocked door, a blocked arrival, and a ping-pong', () => {
    const problems: string[] = [];
    for (const map of maps.values()) {
      if (!outdoor(map)) continue;
      for (const door of map.spawns) {
        if (door.kind !== 'door' || !door.toZone || door.toX === undefined || door.toY === undefined) continue;
        const dest = maps.get(door.toZone);
        if (!dest || !outdoor(dest)) continue;
        const label = `${map.zoneId} ${door.name} -> ${door.toZone}`;
        const tx = Math.floor(door.x / map.tileWidth);
        const ty = Math.floor(door.y / map.tileWidth);
        const tile = ground(map, tx, ty);
        const solid = map.collision[ty * map.width + tx] !== 0;
        if (solid || BLOCK_STAND.has(tile)) problems.push(`${label} door on ${tile}${solid ? ' solid' : ''}`);
        const { edge, inset } = edgeOf(tx, ty, map.width, map.height);
        if (inset <= 24) {
          const along: [number, number] = edge === 'n' || edge === 's' ? [1, 0] : [0, 1];
          const toward = { n: [0, -1], s: [0, 1], w: [-1, 0], e: [1, 0] }[edge];
          let neg = false;
          let pos = false;
          for (let d = 1; d <= 3; d++) {
            if (FENCE.has(ground(map, tx - along[0] * d, ty - along[1] * d))) neg = true;
            if (FENCE.has(ground(map, tx + along[0] * d, ty + along[1] * d))) pos = true;
          }
          let roadBeyond = false;
          if (neg && pos) {
            for (let step = 1; step <= 12 && !roadBeyond; step++) {
              for (let a = -4; a <= 4; a++) {
                const x = tx + toward[0] * step + along[0] * a;
                const y = ty + toward[1] * step + along[1] * a;
                const g = ground(map, x, y);
                const open = x >= 0 && y >= 0 && x < map.width && y < map.height && map.collision[y * map.width + x] === 0 && !BLOCK_STAND.has(g);
                if ((g === 4 || g === 5 || g === 9) && open) roadBeyond = true;
              }
            }
          }
          if (roadBeyond) problems.push(`${label} still gates through a fence`);
        }
        const lx = Math.floor(door.toX / dest.tileWidth);
        const ly = Math.floor(door.toY / dest.tileWidth);
        const land = ground(dest, lx, ly);
        if (BLOCK_STAND.has(land) || dest.collision[ly * dest.width + lx] !== 0) problems.push(`${label} arrival on ${land}`);
        if (bodyBlocked(dest, door.toX, door.toY, 5, 3, false)) problems.push(`${label} arrival blocked`);
        const arrived = edgeOf(lx, ly, dest.width, dest.height);
        const want = { n: 's', s: 'n', e: 'w', w: 'e' }[edge];
        const backDoor = dest.spawns.find((spawn) => spawn.kind === 'door' && spawn.toZone === map.zoneId);
        const backEdge = backDoor ? edgeOf(Math.floor(backDoor.x / dest.tileWidth), Math.floor(backDoor.y / dest.tileWidth), dest.width, dest.height) : null;
        const edgeOk = arrived.edge === want || (backEdge !== null && arrived.edge === backEdge.edge);
        const mouthOk = backEdge !== null && backEdge.inset > 16 && Math.hypot(door.toX - backDoor!.x, door.toY - backDoor!.y) < 180;
        if ((!edgeOk || arrived.inset > 20) && !mouthOk) problems.push(`${label} arrival edge ${arrived.edge} inset ${arrived.inset}`);
        const facing = edge as Dir;
        if (!forwardStays(dest, door.toX, door.toY, facing)) problems.push(`${label} ping-pongs or sticks`);
        const dir = facing === 'n' ? -1 : facing === 's' ? 1 : 0;
        const dirX = facing === 'w' ? -1 : facing === 'e' ? 1 : 0;
        for (const back of dest.spawns) {
          if (back.kind !== 'door' || back.toZone !== map.zoneId) continue;
          const backEdge = edgeOf(Math.floor(back.x / dest.tileWidth), Math.floor(back.y / dest.tileWidth), dest.width, dest.height);
          if (backEdge.edge !== arrived.edge) continue;
          const ahead = (back.x - door.toX) * dirX + (back.y - door.toY) * dir;
          const side = Math.abs((back.x - door.toX) * dir - (back.y - door.toY) * dirX);
          if (ahead > -16 && ahead < 120 && side < 24) problems.push(`${label} arrival is not inside ${back.name}`);
        }
      }
    }
    expect(problems, problems.join('\n')).toEqual([]);
  });

  it('lands inside Frostfang facing north, and walking north does not zone back', () => {
    expect(outbound.toY ?? 0).toBeLessThan(inbound.y - 16);
    const state = createWorld(content, home, 3);
    const player = getPlayer(state);
    player.x = outbound.x;
    player.y = outbound.y + 24;
    player.facing = 'n';
    state.input.x = 0;
    state.input.y = -1;
    state.portalLockMs = 0;
    let arrived: { x: number; y: number; facing?: Dir } | null = null;
    for (let i = 0; i < 80 && !arrived; i++) {
      const events = step(state, content, home);
      const zone = events.find((event) => event.type === 'zone');
      if (zone && zone.type === 'zone') arrived = zone;
    }
    expect(arrived?.facing).toBe('n');
    if (!arrived) return;
    commitZone(state, content, fang, arrived.x, arrived.y, arrived.facing);
    expect(state.zoneId).toBe('frostfang');
    expect(getPlayer(state).facing).toBe('n');
    expect(getPlayer(state).y).toBeLessThan(inbound.y - 16);
    state.input.y = -1;
    state.input.x = 0;
    for (let i = 0; i < 90; i++) {
      const events = step(state, content, fang);
      expect(events.some((event) => event.type === 'zone'), `tick ${i} lock ${state.portalLockMs}`).toBe(false);
    }
    expect(getPlayer(state).y).toBeLessThan(inbound.y - 40);
  });

  it('returns through the open road and keeps walking south', () => {
    const state = createWorld(content, fang, 4);
    const player = getPlayer(state);
    player.x = inbound.x;
    player.y = inbound.y - 24;
    player.facing = 's';
    state.input.x = 0;
    state.input.y = 1;
    state.portalLockMs = 0;
    let arrived: { x: number; y: number; facing?: Dir } | null = null;
    for (let i = 0; i < 80 && !arrived; i++) {
      const events = step(state, content, fang);
      const zone = events.find((event) => event.type === 'zone');
      if (zone && zone.type === 'zone') arrived = zone;
    }
    expect(arrived?.facing).toBe('s');
    if (!arrived) return;
    commitZone(state, content, home, arrived.x, arrived.y, arrived.facing);
    expect(getPlayer(state).y).toBeGreaterThan(outbound.y + 16);
    state.input.y = 1;
    for (let i = 0; i < 90; i++) {
      const events = step(state, content, home);
      expect(events.some((event) => event.type === 'zone')).toBe(false);
    }
  });

  it('migrates a save that still stands on a moved arrival', () => {
    const intoFang = shiftArrival('frostfang', oldFangArrival.x, oldFangArrival.y);
    const intoHome = shiftArrival('hoffender', oldHomeArrival.x, oldHomeArrival.y);
    expect(intoFang?.facing).toBe('n');
    expect(intoFang && intoFang.y).toBeLessThan(oldFangArrival.y);
    expect(intoHome?.facing).toBe('s');
    expect(intoHome && intoHome.y).toBeGreaterThan(oldHomeArrival.y);

    const state = createWorld(content, fang, 6);
    const save = captureSave(state);
    save.zoneId = 'frostfang';
    save.x = oldFangArrival.x;
    save.y = oldFangArrival.y;
    save.facing = 's';
    save.relocated = false;
    applySave(state, content, fang, save);
    const player = getPlayer(state);
    expect(player.x).toBe(intoFang?.x);
    expect(player.y).toBe(intoFang?.y);
    expect(player.facing).toBe('n');
    expect(bodyBlocked(fang, player.x, player.y, 5, 3, false)).toBe(false);

    const homeSave = captureSave(createWorld(content, home, 7));
    homeSave.zoneId = 'hoffender';
    homeSave.x = oldHomeArrival.x;
    homeSave.y = oldHomeArrival.y;
    homeSave.relocated = false;
    const woke = createWorld(content, home, 8);
    applySave(woke, content, home, homeSave);
    expect(getPlayer(woke).y).toBe(intoHome?.y);
    expect(getPlayer(woke).facing).toBe('s');
  });

  it('does not move a crossing a second time', () => {
    const before = maps.get('hoffender')!.spawns.find((spawn) => spawn.name === 'Frostfang Reach');
    const spot = { x: before?.x, y: before?.y, toX: before?.toX, toY: before?.toY };
    const again = settleCrossings(maps);
    expect(again).toBe(changes);
    expect(before?.x).toBe(spot.x);
    expect(before?.toY).toBe(spot.toY);
    expect(TICK_MS).toBeGreaterThan(0);
  });
});
