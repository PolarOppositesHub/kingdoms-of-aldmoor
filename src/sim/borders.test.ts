import { readdirSync, readFileSync } from 'node:fs';
import { join } from 'node:path';
import { describe, expect, it } from 'vitest';
import { settleCrossings } from './crossings';
import { isSeaDoor } from './sea';
import { edgeCross, inBorderPass, nearestEdge, openBorderRoads, passHop, PASS_ALONG } from './edges';
import { parseTiledMap, type TiledJson } from './map';
import { loadContent } from './content';
import { createWorld, getPlayer } from './state';
import { applyIntent } from './intents';
import { step } from './step';
import type { MapData, Spawn } from './types';

const PATH = new Set([4, 5, 9]);

function loadMaps(): Map<string, MapData> {
  const maps = new Map<string, MapData>();
  const root = process.cwd();
  maps.set('hoffender', parseTiledMap(JSON.parse(readFileSync(join(root, 'src/assets/hoffender.tmj'), 'utf8')) as TiledJson));
  for (const file of readdirSync(join(root, 'src/assets/zones')).filter((name) => name.endsWith('.tmj'))) {
    const map = parseTiledMap(JSON.parse(readFileSync(join(root, 'src/assets/zones', file), 'utf8')) as TiledJson);
    maps.set(map.zoneId, map);
  }
  settleCrossings(maps);
  openBorderRoads(maps);
  return maps;
}

function zoneAt(map: MapData, doors: Spawn[], tx: number, ty: number): string | undefined {
  let best: Spawn | undefined;
  let bestGap = Infinity;
  let bestInset = Infinity;
  const here = nearestEdge(tx, ty, map.width, map.height);
  const along = here.edge === 'w' || here.edge === 'e' ? ty : tx;
  for (const candidate of doors) {
    if (!inBorderPass(map, candidate, tx, ty)) continue;
    const place = tileOf(map, candidate);
    const at = nearestEdge(place.tx, place.ty, map.width, map.height);
    if (at.edge !== here.edge) continue;
    const doorAlong = at.edge === 'w' || at.edge === 'e' ? place.ty : place.tx;
    const gap = Math.abs(doorAlong - along);
    if (gap < bestGap || (gap === bestGap && at.inset < bestInset)) {
      bestGap = gap;
      bestInset = at.inset;
      best = candidate;
    }
  }
  return best?.toZone;
}

function crossed(map: MapData, tx: number, ty: number) {
  const spot = feet(map, tx, ty);
  return edgeCross(map, spot.x, spot.y) ?? passHop(map, spot.x, spot.y);
}

function outdoor(map: MapData | undefined): map is MapData {
  return Boolean(map && map.width >= 200 && map.height >= 200);
}

function tileOf(map: MapData, spawn: Spawn): { tx: number; ty: number } {
  return { tx: Math.floor(spawn.x / map.tileWidth), ty: Math.floor(spawn.y / map.tileWidth) };
}

function feet(map: MapData, tx: number, ty: number): { x: number; y: number } {
  return { x: tx * map.tileWidth + 8, y: ty * map.tileWidth + 14 };
}

/** Tiles the road actually uses at a border. Independent of inBorderPass. */
function roadSpots(map: MapData, door: Spawn): Array<{ tx: number; ty: number; kind: 'road' | 'shoulder' | 'door' }> {
  const spot = tileOf(map, door);
  const edge = nearestEdge(spot.tx, spot.ty, map.width, map.height);
  const doorAlong = edge.edge === 'w' || edge.edge === 'e' ? spot.ty : spot.tx;
  const maxInset = edge.inset + 8;
  const band = new Map<string, { tx: number; ty: number; inset: number; along: number }>();
  for (let inset = 0; inset <= maxInset; inset += 1) {
    for (let delta = -PASS_ALONG; delta <= PASS_ALONG; delta += 1) {
      const along = doorAlong + delta;
      let tx = spot.tx;
      let ty = spot.ty;
      if (edge.edge === 'n') {
        tx = along;
        ty = inset;
      } else if (edge.edge === 's') {
        tx = along;
        ty = map.height - 1 - inset;
      } else if (edge.edge === 'w') {
        tx = inset;
        ty = along;
      } else {
        tx = map.width - 1 - inset;
        ty = along;
      }
      if (tx < 0 || ty < 0 || tx >= map.width || ty >= map.height) continue;
      const ground = map.ground[ty * map.width + tx];
      if (!PATH.has(ground) || map.swim[ty * map.width + tx] !== 0) continue;
      band.set(`${tx},${ty}`, { tx, ty, inset, along });
    }
  }
  const seen = new Set<string>();
  const spots: Array<{ tx: number; ty: number; kind: 'road' | 'shoulder' | 'door' }> = [];
  const push = (tx: number, ty: number, kind: 'road' | 'shoulder' | 'door') => {
    const key = `${tx},${ty},${kind}`;
    if (seen.has(key)) return;
    seen.add(key);
    spots.push({ tx, ty, kind });
  };
  for (const start of band.values()) {
    const id = `${start.tx},${start.ty}`;
    if (seen.has(id) || Math.abs(start.along - doorAlong) > 2) continue;
    const component: Array<{ tx: number; ty: number; inset: number; along: number }> = [];
    const queue = [start];
    seen.add(id);
    for (let index = 0; index < queue.length; index += 1) {
      const tile = queue[index];
      component.push(tile);
      for (const [dx, dy] of [[1, 0], [-1, 0], [0, 1], [0, -1]] as const) {
        const next = band.get(`${tile.tx + dx},${tile.ty + dy}`);
        if (!next || seen.has(`${next.tx},${next.ty}`)) continue;
        seen.add(`${next.tx},${next.ty}`);
        queue.push(next);
      }
    }
    let outer = component[0].inset;
    for (const tile of component) if (tile.inset < outer) outer = tile.inset;
    for (const tile of component) {
      if (tile.inset !== outer) continue;
      push(tile.tx, tile.ty, 'road');
      const shoulder = edge.edge === 'n' || edge.edge === 's' ? [[1, 0], [-1, 0]] : [[0, 1], [0, -1]];
      for (const [dx, dy] of shoulder) {
        const tx = tile.tx + dx;
        const ty = tile.ty + dy;
        if (tx < 0 || ty < 0 || tx >= map.width || ty >= map.height) continue;
        const index = ty * map.width + tx;
        if (map.collision[index] !== 0 || map.swim[index] !== 0) continue;
        if (PATH.has(map.ground[index])) continue;
        push(tx, ty, 'shoulder');
      }
    }
  }
  return spots;
}

function edgeDoors(map: MapData, maps: Map<string, MapData>): Spawn[] {
  return map.spawns.filter((spawn) => {
    if (spawn.kind !== 'door' || !spawn.toZone || isSeaDoor(map.zoneId, spawn)) return false;
    const dest = maps.get(spawn.toZone);
    if (!outdoor(dest)) return false;
    const spot = tileOf(map, spawn);
    return nearestEdge(spot.tx, spot.ty, map.width, map.height).inset <= 16;
  });
}

describe('zone borders', () => {
  const maps = loadMaps();
  const zones = [...maps.values()].filter(outdoor);

  it('sends every border pass, including the side of the road, into the zone beside it', () => {
    const problems: string[] = [];
    for (const map of zones) {
      for (const door of edgeDoors(map, maps)) {
        const dest = maps.get(door.toZone ?? '');
        if (!outdoor(dest)) continue;
        const back = dest.spawns.some((spawn) => spawn.kind === 'door' && spawn.toZone === map.zoneId && outdoor(maps.get(spawn.toZone)));
        if (!back) problems.push(`${map.zoneId} -> ${door.toZone} (${door.name}) has no road back`);
        const spot = tileOf(map, door);
        const edge = nearestEdge(spot.tx, spot.ty, map.width, map.height);
        const along = edge.edge === 'w' || edge.edge === 'e' ? spot.ty : spot.tx;
        const samples: Array<{ tx: number; ty: number; why: string }> = [];
        for (let delta = -PASS_ALONG; delta <= PASS_ALONG; delta += 1) {
          for (let inset = 0; inset <= edge.inset + 12; inset += 1) {
            let tx = spot.tx;
            let ty = spot.ty;
            if (edge.edge === 'n') {
              tx = along + delta;
              ty = inset;
            } else if (edge.edge === 's') {
              tx = along + delta;
              ty = map.height - 1 - inset;
            } else if (edge.edge === 'w') {
              tx = inset;
              ty = along + delta;
            } else {
              tx = map.width - 1 - inset;
              ty = along + delta;
            }
            if (tx < 0 || ty < 0 || tx >= map.width || ty >= map.height) continue;
            if (!inBorderPass(map, door, tx, ty)) continue;
            const index = ty * map.width + tx;
            const ground = map.ground[index];
            const solid = map.collision[index] !== 0;
            const wet = map.swim[index] !== 0;
            if (PATH.has(ground) && solid && !wet) problems.push(`${map.zoneId} ${edge.edge} ${door.toZone} path at ${tx},${ty} is an invisible wall`);
            if (solid || wet) continue;
            const why = delta === 0 && inset === edge.inset ? 'door' : PATH.has(ground) ? 'road' : 'ground';
            samples.push({ tx, ty, why });
          }
        }
        const doors = edgeDoors(map, maps).filter((candidate) => {
          const place = tileOf(map, candidate);
          return nearestEdge(place.tx, place.ty, map.width, map.height).edge === edge.edge;
        });
        if (!samples.length) problems.push(`${map.zoneId} ${edge.edge} -> ${door.toZone} (${door.name}) has no walkable path`);
        for (const sample of samples) {
          const hop = crossed(map, sample.tx, sample.ty);
          const expected = zoneAt(map, doors, sample.tx, sample.ty) ?? door.toZone;
          if (hop?.zoneId !== expected) {
            problems.push(`${map.zoneId} ${sample.why} ${sample.tx},${sample.ty} on ${edge.edge} -> ${hop?.zoneId ?? 'nowhere'}, expected ${expected}`);
          }
        }
        for (const sample of roadSpots(map, door)) {
          const index = sample.ty * map.width + sample.tx;
          const ground = map.ground[index];
          const solid = map.collision[index] !== 0;
          const wet = map.swim[index] !== 0;
          const expected = zoneAt(map, doors, sample.tx, sample.ty) ?? door.toZone;
          if (PATH.has(ground) && solid && !wet) {
            problems.push(`${map.zoneId} ${edge.edge} ${expected} path at ${sample.tx},${sample.ty} is an invisible wall`);
            continue;
          }
          if (solid || wet) continue;
          const hop = crossed(map, sample.tx, sample.ty);
          if (hop?.zoneId !== expected) {
            problems.push(`${map.zoneId} ${sample.kind} ${sample.tx},${sample.ty} on ${edge.edge} -> ${hop?.zoneId ?? 'nowhere'}, expected ${expected}`);
          }
        }
        if (typeof door.toX === 'number' && typeof door.toY === 'number' && dest) {
          const ax = Math.floor(door.toX / dest.tileWidth);
          const ay = Math.floor(door.toY / dest.tileWidth);
          const landed = edgeCross(dest, door.toX, door.toY) ?? passHop(dest, door.toX, door.toY);
          if (landed) problems.push(`${door.toZone} arrival ${ax},${ay} from ${map.zoneId} zones straight back to ${landed.zoneId}`);
        }
      }
    }
    expect(problems, problems.slice(0, 12).join('\n')).toEqual([]);
  });

  it('returns the dwarf mountains to the halfling shire along the whole east pass, not one pixel', () => {
    const ash = maps.get('ashdeep')!;
    const shire = maps.get('bramblebrook')!;
    const toShire = ash.spawns.find((spawn) => spawn.kind === 'door' && spawn.toZone === 'bramblebrook')!;
    const back = shire.spawns.find((spawn) => spawn.kind === 'door' && spawn.toZone === 'ashdeep')!;
    expect(toShire, 'Ashdeep east door to Bramblebrook').toBeTruthy();
    expect(back, 'Bramblebrook west door to Ashdeep').toBeTruthy();
    const east = tileOf(ash, toShire);
    const west = tileOf(shire, back);
    const hops = [
      crossed(ash, east.tx, east.ty),
      crossed(ash, east.tx, east.ty - 1),
      crossed(ash, east.tx, east.ty + 1),
      crossed(shire, west.tx + 5, west.ty),
      crossed(shire, west.tx + 5, west.ty - 2),
    ];
    expect(hops.map((hop) => hop?.zoneId)).toEqual(['bramblebrook', 'bramblebrook', 'bramblebrook', 'ashdeep', 'ashdeep']);
  });

  it('does not zone a city street just because a building door sits near the map edge', () => {
    const problems: string[] = [];
    for (const map of maps.values()) {
      if (!outdoor(map)) continue;
      for (const spawn of map.spawns) {
        if (spawn.kind !== 'door' || !spawn.toZone) continue;
        const dest = maps.get(spawn.toZone);
        if (outdoor(dest)) continue;
        const tx = Math.floor(spawn.x / map.tileWidth);
        const ty = Math.floor(spawn.y / map.tileWidth);
        for (let dy = -2; dy <= 8; dy += 1) {
          for (let dx = -3; dx <= 3; dx += 1) {
            const px = tx + dx;
            const py = ty + dy;
            if (px < 0 || py < 0 || px >= map.width || py >= map.height) continue;
            if (inBorderPass(map, spawn, px, py)) {
              problems.push(`${map.zoneId} ${spawn.name} treats ${px},${py} as a border pass`);
            }
            const hop = passHop(map, px * map.tileWidth + 8, py * map.tileWidth + 14);
            if (hop && !outdoor(maps.get(hop.zoneId))) {
              problems.push(`${map.zoneId} ${px},${py} passHop -> ${hop.zoneId}`);
            }
          }
        }
      }
    }
    expect(problems).toEqual([]);

    const elden = maps.get('eldenmoor')!;
    const shop = elden.spawns.find((spawn) => spawn.name === 'Linden Goods')!;
    expect(passHop(elden, shop.x, shop.y + 48)).toBeNull();
    expect(passHop(elden, 1640, 3934)).toBeNull();

    const content = loadContent();
    const state = createWorld(content, elden, 4, true);
    const player = getPlayer(state);
    player.x = shop.x;
    player.y = shop.y + 20;
    state.portalLockMs = 0;
    state.zoneId = 'eldenmoor';
    for (let i = 0; i < 24; i += 1) {
      applyIntent(state, { type: 'move', x: 0, y: 1 }, content, elden);
      const events = step(state, content, elden);
      expect(events.some((event) => event.type === 'zone'), `south step ${i} at ${player.y.toFixed(1)}`).toBe(false);
    }
    expect(player.y).toBeGreaterThan(shop.y + 20);

    player.x = shop.x;
    player.y = shop.y + 20;
    state.portalLockMs = 0;
    let entered = false;
    for (let i = 0; i < 16; i += 1) {
      applyIntent(state, { type: 'move', x: 0, y: -1 }, content, elden);
      const events = step(state, content, elden);
      if (events.some((event) => event.type === 'zone' && event.zoneId === 'elden_shop')) entered = true;
    }
    expect(entered).toBe(true);
  });

  it('leaves a stone cliff shut when that border is not a road', () => {
    const forge = maps.get('brightforge')!;
    const index = 49 * forge.width + 0;
    expect(forge.collision[index]).not.toBe(0);
    expect(edgeCross(forge, 8, 49 * 16 + 14)).toBeNull();
    expect(passHop(forge, 8, 49 * 16 + 14)).toBeNull();
  });

  it('opens a path tile that blocks the border road, and leaves the stone beside it shut', () => {
    const ash = maps.get('ashdeep')!;
    const door = ash.spawns.find((spawn) => spawn.kind === 'door' && spawn.toZone === 'bramblebrook')!;
    const road = roadSpots(ash, door).find((spot) => spot.kind === 'road')!;
    const index = road.ty * ash.width + road.tx;
    expect(PATH.has(ash.ground[index]), 'east pass has a road tile').toBe(true);
    let stone = -1;
    for (const [dx, dy] of [[0, 3], [0, -3], [3, 0], [-3, 0]] as const) {
      const tx = road.tx + dx;
      const ty = road.ty + dy;
      if (tx < 0 || ty < 0 || tx >= ash.width || ty >= ash.height) continue;
      const candidate = ty * ash.width + tx;
      if (PATH.has(ash.ground[candidate])) continue;
      stone = candidate;
      break;
    }
    expect(stone, 'a non-road tile stands near the pass').toBeGreaterThanOrEqual(0);
    ash.collision[index] = 1;
    ash.collision[stone] = 1;
    openBorderRoads(maps);
    expect(ash.collision[index], 'a solid path on the border road is an invisible wall').toBe(0);
    expect(ash.collision[stone], 'ground that is not the road stays shut').toBe(1);
    expect(crossed(ash, road.tx, road.ty)?.zoneId).toBe('bramblebrook');
  });
});
