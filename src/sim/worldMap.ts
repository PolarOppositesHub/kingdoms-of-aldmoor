/**
 * World-map nodes, discovery look, and route gating.
 * Easy Mode is a device setting and is read live by the Maps sheet.
 */

import world from '../content/world-map.json';
import { SEA_ROUTES } from './sea';
import { CHART_IDS, isChartId } from './discovery';

export interface WorldNode {
  id: string;
  x: number;
  y: number;
}

export interface WorldGroup {
  continent: string;
  regions: Array<{ region: string; charts: string[] }>;
}

export type NodeLook = 'current' | 'discovered' | 'easy-undiscovered' | 'regular-hidden';

const NODES = world.nodes as Record<string, { x: number; y: number }>;
const PORTS = world.ports as Record<string, string>;
const LAND = world.landLinks as Array<[string, string]>;

export const WORLD_MAP_GROUPS = world.groups as WorldGroup[];
export const WORLD_MAP_SIZE = { width: world.width, height: world.height };

export function worldNodes(): WorldNode[] {
  return CHART_IDS.filter((id) => NODES[id]).map((id) => ({ id, x: NODES[id].x, y: NODES[id].y }));
}

export function worldNode(id: string): WorldNode | null {
  const node = NODES[id];
  return node ? { id, x: node.x, y: node.y } : null;
}

export function nodeLook(chartId: string, discovered: Set<string>, currentId: string | null, easy: boolean): NodeLook {
  if (currentId && chartId === currentId) return 'current';
  if (discovered.has(chartId)) return 'discovered';
  return easy ? 'easy-undiscovered' : 'regular-hidden';
}

export function landLinks(): Array<[string, string]> {
  return LAND.filter(([a, b]) => isChartId(a) && isChartId(b));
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

export function visibleLandLinks(discovered: Set<string>): Array<[string, string]> {
  return landLinks().filter(([a, b]) => discovered.has(a) && discovered.has(b));
}

export function visibleSeaLinks(discovered: Set<string>): Array<{ a: string; b: string; kind: 'ferry' | 'charter' }> {
  return seaLinks().filter((link) => discovered.has(link.a) && discovered.has(link.b));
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
