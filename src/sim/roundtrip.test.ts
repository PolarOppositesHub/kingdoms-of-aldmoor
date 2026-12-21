import { readdirSync, readFileSync } from 'node:fs';
import { join } from 'node:path';
import { describe, expect, it } from 'vitest';
import { settleCrossings } from './crossings';
import { isSeaDoor } from './sea';
import { doorHop, edgeCross, nearestEdge, openBorderRoads, passHop } from './edges';
import { parseTiledMap, type TiledJson } from './map';
import type { MapData, Spawn } from './types';

function loadMaps(): Map<string, MapData> {
  const maps = new Map<string, MapData>();
  maps.set('hoffender', parseTiledMap(JSON.parse(readFileSync(join(process.cwd(), 'src/assets/hoffender.tmj'), 'utf8')) as TiledJson));
  for (const file of readdirSync(join(process.cwd(), 'src/assets/zones')).filter((name) => name.endsWith('.tmj'))) {
    const map = parseTiledMap(JSON.parse(readFileSync(join(process.cwd(), 'src/assets/zones', file), 'utf8')) as TiledJson);
    maps.set(map.zoneId, map);
  }
  settleCrossings(maps);
  openBorderRoads(maps);
  return maps;
}

function outdoor(map: MapData | undefined): map is MapData {
  return Boolean(map && map.width >= 200 && map.height >= 200);
}

function hop(map: MapData, x: number, y: number, door?: Spawn) {
  return edgeCross(map, x, y) ?? passHop(map, x, y) ?? (door ? doorHop(map, door, x, y) : null);
}

function open(map: MapData, tx: number, ty: number): boolean {
  if (tx < 0 || ty < 0 || tx >= map.width || ty >= map.height) return false;
  const i = ty * map.width + tx;
  return map.collision[i] === 0 && map.swim[i] === 0;
}

function startHop(map: MapData, door: Spawn) {
  const tries = [{ x: door.x, y: door.y }];
  const tx = Math.floor(door.x / 16);
  const ty = Math.floor(door.y / 16);
  for (let d = 1; d <= 6; d += 1) {
    tries.push({ x: door.x + d * 16, y: door.y }, { x: door.x - d * 16, y: door.y }, { x: door.x, y: door.y + d * 16 }, { x: door.x, y: door.y - d * 16 });
  }
  for (const spot of tries) {
    const sx = Math.floor(spot.x / 16);
    const sy = Math.floor(spot.y / 16);
    if (!open(map, sx, sy) && !(sx === tx && sy === ty)) continue;
    const found = hop(map, spot.x, spot.y, door);
    if (found) return { spot, found };
  }
  return null;
}

function walkBack(map: MapData, fromZone: string, x: number, y: number) {
  const back = map.spawns.find((spawn) => spawn.kind === 'door' && spawn.toZone === fromZone && !isSeaDoor(map.zoneId, spawn));
  if (back) {
    const near = hop(map, back.x, back.y, back);
    if (near) return near;
    for (let d = 1; d <= 8; d += 1) {
      for (const [dx, dy] of [[d, 0], [-d, 0], [0, d], [0, -d]] as const) {
        const found = hop(map, back.x + dx * 16, back.y + dy * 16, back);
        if (found) return found;
      }
    }
  }
  const at = nearestEdge(Math.floor(x / 16), Math.floor(y / 16), map.width, map.height);
  const along0 = at.edge === 'w' || at.edge === 'e' ? Math.floor(y / 16) : Math.floor(x / 16);
  for (let inset = Math.min(at.inset, 12); inset >= 0; inset -= 1) {
    for (let d = 0; d <= 10; d += 1) {
      for (const sign of d === 0 ? [0] : [-d, d]) {
        const along = along0 + sign;
        let tx = 0;
        let ty = 0;
        if (at.edge === 'n') {
          tx = along;
          ty = inset;
        } else if (at.edge === 's') {
          tx = along;
          ty = map.height - 1 - inset;
        } else if (at.edge === 'w') {
          tx = inset;
          ty = along;
        } else {
          tx = map.width - 1 - inset;
          ty = along;
        }
        if (!open(map, tx, ty)) continue;
        const found = hop(map, tx * 16 + 8, ty * 16 + 14);
        if (found) return found;
      }
    }
  }
  return null;
}

describe('zoneline round trips', () => {
  const maps = loadMaps();

  it('returns to the zone just left from every land border, including Bramblebrook and Canipure', () => {
    const problems: string[] = [];
    let checked = 0;
    for (const map of maps.values()) {
      if (!outdoor(map)) continue;
      for (const door of map.spawns) {
        if (door.kind !== 'door' || !door.toZone || isSeaDoor(map.zoneId, door)) continue;
        const dest = maps.get(door.toZone);
        if (!outdoor(dest)) continue;
        const started = startHop(map, door);
        if (!started) {
          problems.push(`${map.zoneId} ${door.name} never zones`);
          continue;
        }
        if (started.found.zoneId !== door.toZone) {
          problems.push(`${map.zoneId} ${door.name} went to ${started.found.zoneId}`);
          continue;
        }
        const destMap = maps.get(started.found.zoneId)!;
        const back = walkBack(destMap, map.zoneId, started.found.x, started.found.y);
        if (back?.zoneId !== map.zoneId) {
          problems.push(`${map.zoneId} -> ${door.toZone} walked back to ${back?.zoneId ?? 'nowhere'}`);
          continue;
        }
        checked += 1;
      }
    }
    expect(problems, problems.join('\n')).toEqual([]);
    expect(checked).toBeGreaterThan(60);
  });

  it('sends Bramblebrook east into Canipure and west back to Bramblebrook', () => {
    const shire = maps.get('bramblebrook')!;
    const grove = maps.get('canipure')!;
    const east = shire.spawns.find((spawn) => spawn.kind === 'door' && spawn.toZone === 'canipure')!;
    const out = hop(shire, east.x, east.y, east);
    expect(out?.zoneId).toBe('canipure');
    const arrived = nearestEdge(Math.floor((out?.x ?? 0) / 16), Math.floor((out?.y ?? 0) / 16), grove.width, grove.height);
    expect(arrived.edge).toBe('w');
    const back = walkBack(grove, 'bramblebrook', out!.x, out!.y);
    expect(back?.zoneId).toBe('bramblebrook');
  });

  it('keeps the crossing offset on an edge hop and a pass hop', () => {
    const home = maps.get('hoffender')!;
    const fang = maps.get('frostfang')!;
    const north = home.spawns.find((spawn) => spawn.kind === 'door' && spawn.toZone === 'frostfang')!;
    const south = fang.spawns.find((spawn) => spawn.kind === 'door' && spawn.toZone === 'hoffender')!;
    const doorAlong = Math.floor(north.y / 16) === 0 || nearestEdge(Math.floor(north.x / 16), Math.floor(north.y / 16), home.width, home.height).edge === 'n'
      ? Math.floor(north.x / 16)
      : Math.floor(north.y / 16);
    const offset = 2;
    const start = { x: (doorAlong + offset) * 16 + 8, y: north.y };
    const out = hop(home, start.x, start.y, north) ?? hop(home, north.x, north.y, north);
    expect(out?.zoneId).toBe('frostfang');
    const fangDoorAlong = Math.floor(south.x / 16);
    const landedAlong = Math.floor((out?.x ?? 0) / 16);
    expect(Math.abs(landedAlong - (fangDoorAlong + offset))).toBeLessThanOrEqual(4);
    const back = walkBack(fang, 'hoffender', out!.x, out!.y);
    expect(back?.zoneId).toBe('hoffender');
    const backAlong = Math.floor((back?.x ?? 0) / 16);
    expect(Math.abs(backAlong - (doorAlong + offset))).toBeLessThanOrEqual(6);

    const passStart = { x: north.x + offset * 16, y: north.y };
    const pass = passHop(home, passStart.x, passStart.y) ?? edgeCross(home, passStart.x, passStart.y);
    if (pass) {
      const passAlong = Math.floor(pass.x / 16);
      expect(Math.abs(passAlong - (fangDoorAlong + offset))).toBeLessThanOrEqual(4);
    }
  });
});
