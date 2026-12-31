import { readdirSync, readFileSync } from 'node:fs';
import { join } from 'node:path';
import { alignNamedBuildingExits } from '../sim/buildingExits';
import { settleCrossings } from '../sim/crossings';
import { openBorderRoads } from '../sim/edges';
import { parseTiledMap, type TiledJson } from '../sim/map';
import type { MapData, Spawn } from '../sim/types';

export function loadPlaytestMaps(): Map<string, MapData> {
  const maps = new Map<string, MapData>();
  maps.set('hoffender', parseTiledMap(JSON.parse(readFileSync(join(process.cwd(), 'src/assets/hoffender.tmj'), 'utf8')) as TiledJson));
  for (const file of readdirSync(join(process.cwd(), 'src/assets/zones')).filter((name) => name.endsWith('.tmj'))) {
    const map = parseTiledMap(JSON.parse(readFileSync(join(process.cwd(), 'src/assets/zones', file), 'utf8')) as TiledJson);
    maps.set(map.zoneId, map);
  }
  alignNamedBuildingExits(maps);
  settleCrossings(maps);
  openBorderRoads(maps);
  return maps;
}

export function isInteriorMap(map: MapData): boolean {
  return map.width < 80;
}

export function isOutdoorMap(map: MapData): boolean {
  return map.width >= 80;
}

export function doorsOf(map: MapData): Spawn[] {
  return map.spawns.filter((spawn) => spawn.kind === 'door' && spawn.toZone);
}

export function uniqueInteriorIds(maps: Map<string, MapData>): string[] {
  return [...maps.values()].filter(isInteriorMap).map((map) => map.zoneId).sort();
}

export function parentDoorFor(maps: Map<string, MapData>, interiorId: string): { parentId: string; door: Spawn } | null {
  for (const map of maps.values()) {
    const door = map.spawns.find((spawn) => spawn.kind === 'door' && spawn.toZone === interiorId);
    if (door) return { parentId: map.zoneId, door };
  }
  return null;
}

export function exitDoorOf(map: MapData): Spawn | undefined {
  return map.spawns.find((spawn) => spawn.kind === 'door' && spawn.toZone);
}
