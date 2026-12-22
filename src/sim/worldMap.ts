/**
 * Schematic world-map zones, discovery look, and route gating.
 * One node stands for one charted zone. Sub-places stay on the Zone View and switcher.
 * Easy Mode is a device setting and is read live by the Maps sheet.
 */

import world from '../content/world-map.json';
import { SEA_ROUTES } from './sea';
import { chartsInZone } from './discovery';

export interface WorldNode {
  id: string;
  x: number;
  y: number;
  name: string;
  region: string;
  port: boolean;
}

export interface WorldGroup {
  continent: string;
  regions: Array<{ region: string; charts: string[] }>;
}

export type NodeLook = 'current' | 'discovered' | 'easy-undiscovered' | 'regular-hidden';

interface ZoneRecord {
  x: number;
  y: number;
  name: string;
  region: string;
  port?: boolean;
}

const ZONES = world.zones as Record<string, ZoneRecord>;
const PORTS = world.ports as Record<string, string>;
const LAND = world.landLinks as Array<[string, string]>;

export const WORLD_MAP_GROUPS = world.groups as WorldGroup[];
export const WORLD_MAP_SIZE = { width: world.width, height: world.height };
export const WORLD_CONTINENTS = world.continents as Array<{ id: string; fill: string; points: number[][] }>;
export const WORLD_REGIONS = world.regions as Array<{ name: string; x: number; y: number }>;

export function worldNodes(): WorldNode[] {
  return Object.entries(ZONES).map(([id, zone]) => ({
    id,
    x: zone.x,
    y: zone.y,
    name: zone.name,
    region: zone.region,
    port: zone.port === true,
  }));
}

export function worldNode(id: string): WorldNode | null {
  const zone = ZONES[id];
  return zone ? { id, x: zone.x, y: zone.y, name: zone.name, region: zone.region, port: zone.port === true } : null;
}

export function zoneIsDiscovered(zoneId: string, discoveredCharts: Set<string>): boolean {
  return chartsInZone(zoneId).some((chartId) => discoveredCharts.has(chartId));
}

export function discoveredZones(discoveredCharts: Set<string>): Set<string> {
  const zones = new Set<string>();
  for (const node of worldNodes()) {
    if (zoneIsDiscovered(node.id, discoveredCharts)) zones.add(node.id);
  }
  return zones;
}

export function nodeLook(zoneId: string, discoveredCharts: Set<string>, currentZone: string | null, easy: boolean): NodeLook {
  if (currentZone && zoneId === currentZone) return 'current';
  if (zoneIsDiscovered(zoneId, discoveredCharts)) return 'discovered';
  return easy ? 'easy-undiscovered' : 'regular-hidden';
}

export function landLinks(): Array<[string, string]> {
  return LAND.filter(([a, b]) => Boolean(ZONES[a] && ZONES[b]));
}

export function seaLinks(): Array<{ a: string; b: string; kind: 'ferry' | 'charter' }> {
  const seen = new Set<string>();
  const out: Array<{ a: string; b: string; kind: 'ferry' | 'charter' }> = [];
  for (const route of SEA_ROUTES) {
    const a = PORTS[route.fromPort];
    const b = PORTS[route.toPort];
    if (!a || !b) continue;
    const key = [a, b].sort().join('|') + '|' + route.kind;
    if (seen.has(key)) continue;
    seen.add(key);
    out.push({ a, b, kind: route.kind });
  }
  return out;
}

export function visibleLandLinks(discoveredCharts: Set<string>): Array<[string, string]> {
  const zones = discoveredZones(discoveredCharts);
  return landLinks().filter(([a, b]) => zones.has(a) && zones.has(b));
}

export function visibleSeaLinks(discoveredCharts: Set<string>): Array<{ a: string; b: string; kind: 'ferry' | 'charter' }> {
  const zones = discoveredZones(discoveredCharts);
  return seaLinks().filter((link) => zones.has(link.a) && zones.has(link.b));
}

export function selectorCharts(discovered: Set<string>): string[] {
  const out: string[] = [];
  for (const continent of WORLD_MAP_GROUPS) {
    for (const region of continent.regions) {
      for (const id of region.charts) {
        if (discovered.has(id)) out.push(id);
      }
    }
  }
  return out;
}

export function debugWorldMap(search = ''): boolean {
  try {
    const query = search || (typeof window !== 'undefined' ? window.location.search : '');
    return new URLSearchParams(query).has('worldmap');
  } catch {
    return false;
  }
}
