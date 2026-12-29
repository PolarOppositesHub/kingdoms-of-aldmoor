/**
 * Place discovery for the Maps redesign.
 * A place is a chart id. Interiors record their parent outdoor place.
 * SAVE_VERSION stays 3; `visited` is optional so older heroes still load.
 */

import bounds from '../assets/chart-bounds.json';
import { chartAt, chartPlaceName, formatPlace, locate, regionName } from './places';
import type { GameState, MapData } from './types';

const CHARTS = bounds as Record<string, { zone: string; x: number; y: number; w: number; h: number }>;

export const CHART_IDS = Object.keys(CHARTS);

const ZONE_CHARTS = new Map<string, string[]>();
for (const [id, box] of Object.entries(CHARTS)) {
  const list = ZONE_CHARTS.get(box.zone) ?? [];
  list.push(id);
  ZONE_CHARTS.set(box.zone, list);
}

/** Outdoor or dungeon zone that owns charts, used when a save has no tile hit. */
const ZONE_MAIN_CHART: Record<string, string> = {
  hoffender: 'hoffender',
  barrow: 'barrow',
  blackice1: 'rime_mouth',
  blackice2: 'shatter_gallery',
  blackice3: 'black_vault',
  frostfang: 'hearthpass',
  thornhaven: 'thornhaven_fields',
  valdoria: 'valdoria_road',
  wyrmrest: 'wyrmrest',
  ashfall: 'ashfall',
  scalded: 'scalded',
  spires: 'spires',
  grokthul: 'grokthul',
  grokthul_peaks: 'grokthul_peaks',
  brightforge: 'brightforge',
  ashdeep: 'ashdeep',
  veilspire: 'veilspire',
  deeproad: 'deeproad',
  ironhollow: 'ironhollow',
  canipure: 'canipure',
  bramblebrook: 'bramblebrook',
  saltmere: 'saltmere',
  badlands: 'badlands',
  eldenmoor: 'eldenmoor',
  elden_outskirts: 'elden_outskirts',
  mistwood: 'mistwood',
  ashen_fields: 'ashen_fields',
  kharn_dolum: 'kharn_dolum',
  dark_lands: 'dark_lands',
  illindral: 'illindral',
  gloomreach: 'gloomreach',
  zasar: 'zasar',
  scalebreak: 'scalebreak',
  sunder_landing: 'sunder_landing',
  dread_march: 'dread_march',
  morzul: 'morzul',
};

/**
 * Parent outdoor zone for interiors, halls, rooms, and the Kharn Delve.
 * Dungeon charts keep their own ids; this table is only for uncharted rooms.
 */
const INTERIOR_PARENT_ZONE: Record<string, string> = {
  inn: 'hoffender',
  mead: 'hoffender',
  warrior: 'hoffender',
  shaman: 'hoffender',
  rogue: 'hoffender',
  wizard: 'hoffender',
  warden: 'hoffender',
  berserker: 'hoffender',
  forge: 'hoffender',
  smithy: 'hoffender',
  shop: 'hoffender',
  needles: 'hoffender',
  ash_shop: 'ashdeep',
  salt_shop: 'saltmere',
  sunder_shop: 'sunder_landing',
  morzul_shop: 'morzul',
  kharn_delve: 'kharn_dolum',
  house: 'hoffender',
};

const PREFIX_PARENT: Array<{ prefix: string; zone: string }> = [
  { prefix: 'bram_', zone: 'bramblebrook' },
  { prefix: 'bright_', zone: 'brightforge' },
  { prefix: 'elden_', zone: 'eldenmoor' },
  { prefix: 'can_', zone: 'canipure' },
  { prefix: 'grok_', zone: 'grokthul' },
  { prefix: 'ill_', zone: 'illindral' },
  { prefix: 'rot_', zone: 'gloomreach' },
  { prefix: 'zas_', zone: 'zasar' },
  { prefix: 'room_hoffender_', zone: 'hoffender' },
  { prefix: 'room_thornhaven_', zone: 'thornhaven' },
  { prefix: 'room_valdoria_', zone: 'valdoria' },
  { prefix: 'room_wyrmrest_', zone: 'wyrmrest' },
  { prefix: 'room_ironhollow_', zone: 'ironhollow' },
  { prefix: 'room_brightforge_', zone: 'brightforge' },
  { prefix: 'room_ashdeep_', zone: 'ashdeep' },
  { prefix: 'room_veilspire_', zone: 'veilspire' },
  { prefix: 'room_canipure_', zone: 'canipure' },
  { prefix: 'room_grokthul_', zone: 'grokthul' },
  { prefix: 'room_bramblebrook_', zone: 'bramblebrook' },
  { prefix: 'room_saltmere_', zone: 'saltmere' },
  { prefix: 'room_badlands_', zone: 'badlands' },
  { prefix: 'room_eldenmoor_', zone: 'eldenmoor' },
  { prefix: 'room_elden_outskirts_', zone: 'elden_outskirts' },
  { prefix: 'room_mistwood_', zone: 'mistwood' },
  { prefix: 'room_ashen_fields_', zone: 'ashen_fields' },
  { prefix: 'room_kharn_dolum_', zone: 'kharn_dolum' },
  { prefix: 'room_dark_lands_', zone: 'dark_lands' },
  { prefix: 'room_illindral_', zone: 'illindral' },
  { prefix: 'room_gloomreach_', zone: 'gloomreach' },
  { prefix: 'room_zasar_', zone: 'zasar' },
  { prefix: 'room_sunder_landing_', zone: 'sunder_landing' },
  { prefix: 'room_morzul_', zone: 'morzul' },
  { prefix: 'room_scalded_', zone: 'scalded' },
];

export function isChartId(id: string): boolean {
  return Boolean(CHARTS[id]);
}

export function chartBox(id: string): { zone: string; x: number; y: number; w: number; h: number } | null {
  return CHARTS[id] ?? null;
}

export function chartsInZone(zoneId: string): string[] {
  return ZONE_CHARTS.get(zoneId) ?? [];
}

export function mainChartForZone(zoneId: string): string | null {
  if (ZONE_MAIN_CHART[zoneId]) return ZONE_MAIN_CHART[zoneId];
  const ids = chartsInZone(zoneId);
  return ids[0] ?? null;
}

export function isInteriorZone(zoneId: string): boolean {
  return !ZONE_CHARTS.has(zoneId);
}

/** True when this map has no bought chart covering it. Walking can still reveal tiles. */
export function zoneMapUncharted(state: GameState, zoneId: string): boolean {
  if (state.gm?.on && state.gm.reveal) return false;
  if (isInteriorZone(zoneId)) {
    const parent = parentZoneOf(zoneId);
    return !state.charts.some((id) => chartBox(id)?.zone === parent);
  }
  return !state.charts.some((id) => chartBox(id)?.zone === zoneId);
}

export const UNCHARTED_MAP_HINT = 'Uncharted — buy a zone chart from a cartographer/merchant';

export function parentZoneOf(zoneId: string): string {
  if (ZONE_CHARTS.has(zoneId)) return zoneId;
  if (INTERIOR_PARENT_ZONE[zoneId]) return INTERIOR_PARENT_ZONE[zoneId];
  for (const row of PREFIX_PARENT) {
    if (zoneId.startsWith(row.prefix)) return row.zone;
  }
  return zoneId;
}

const DUNGEON_OUTDOOR: Record<string, string> = {
  barrow: 'hoffender',
  blackice1: 'frostfang',
  blackice2: 'frostfang',
  blackice3: 'frostfang',
  deeproad: 'ashdeep',
  kharn_delve: 'kharn_dolum',
};

const DUNGEON_PARENT_CHART: Record<string, string> = {
  barrow: 'cairns',
  blackice1: 'the_fang',
  blackice2: 'the_fang',
  blackice3: 'the_fang',
  deeproad: 'ashdeep',
  kharn_delve: 'kharn_dolum',
};

/** Walk dungeon chains to the outdoor zone at the top, e.g. Black Ice to Frostfang. */
export function outdoorParentZone(zoneId: string, zones?: Record<string, MapData>): string {
  if (DUNGEON_OUTDOOR[zoneId]) return DUNGEON_OUTDOOR[zoneId];
  const seen = new Set<string>();
  let current = zoneId;
  while (!seen.has(current)) {
    seen.add(current);
    if (!isInteriorZone(current)) return current;
    const parent = parentFromDoors(current, zones) ?? parentZoneOf(current);
    if (!parent || parent === current) break;
    current = parent;
  }
  return parentZoneOf(zoneId);
}

function parentFromDoors(zoneId: string, zones?: Record<string, MapData>): string | null {
  const map = zones?.[zoneId];
  if (!map) return null;
  const exit = map.spawns.find((spawn) => spawn.kind === 'door' && spawn.toZone && spawn.toZone !== zoneId);
  return exit?.toZone ?? null;
}

export function placeIdAt(zoneId: string, tx: number, ty: number): string | null {
  const hit = chartAt(zoneId, tx, ty);
  if (hit) return hit.id;
  if (isChartId(zoneId)) return zoneId;
  const parent = parentZoneOf(zoneId);
  return mainChartForZone(parent);
}

export function parentChartId(zoneId: string): string | null {
  if (DUNGEON_PARENT_CHART[zoneId]) return DUNGEON_PARENT_CHART[zoneId];
  if (!isInteriorZone(zoneId)) return null;
  return mainChartForZone(outdoorParentZone(zoneId));
}

export function worldMarkerPlace(zoneId: string, tx: number, ty: number): string | null {
  const parent = parentChartId(zoneId);
  if (parent) return parent;
  return placeIdAt(zoneId, tx, ty);
}

export function parentPlaceLabel(zoneId: string, zones?: Record<string, MapData>): string {
  const chart = parentChartId(zoneId) ?? mainChartForZone(outdoorParentZone(zoneId, zones));
  const box = chart ? chartBox(chart) : null;
  const place = chart ? chartPlaceName(chart) : chartPlaceName(outdoorParentZone(zoneId, zones));
  const zone = box ? regionName(box.zone) : regionName(outdoorParentZone(zoneId, zones));
  return formatPlace(place, zone);
}

export function parentBreadcrumb(zoneId: string, zones?: Record<string, MapData>): string | null {
  if (!parentChartId(zoneId) && !isInteriorZone(zoneId)) return null;
  return `in ${parentPlaceLabel(zoneId, zones)}`;
}

function tileFromPixels(map: MapData | undefined, x: number, y: number): { tx: number; ty: number } {
  const tw = map?.tileWidth ?? 16;
  return { tx: Math.floor(x / tw), ty: Math.floor(y / tw) };
}

export function visitPlace(state: GameState, chartId: string | null | undefined): boolean {
  if (!chartId || !isChartId(chartId)) return false;
  if (!state.visited) state.visited = [];
  if (state.visited.includes(chartId)) return false;
  state.visited.push(chartId);
  return true;
}

export function recordVisit(state: GameState, map: MapData, zones?: Record<string, MapData>): boolean {
  const player = state.actors.find((actor) => actor.id === state.playerId);
  if (!player) return false;
  const tx = Math.floor(player.x / map.tileWidth);
  const ty = Math.floor(player.y / map.tileWidth);
  let changed = false;
  if (isInteriorZone(map.zoneId) || parentChartId(map.zoneId)) {
    const here = placeIdAt(map.zoneId, tx, ty);
    if (here && !isInteriorZone(map.zoneId)) changed = visitPlace(state, here) || changed;
    changed = visitPlace(state, parentChartId(map.zoneId) ?? mainChartForZone(outdoorParentZone(map.zoneId, zones))) || changed;
    return changed;
  }
  const here = placeIdAt(map.zoneId, tx, ty);
  changed = visitPlace(state, here) || changed;
  return changed;
}

export function knownVisited(raw: unknown): string[] {
  if (!Array.isArray(raw)) return [];
  const seen = new Set<string>();
  const out: string[] = [];
  for (const id of raw) {
    if (typeof id !== 'string' || !isChartId(id) || seen.has(id)) continue;
    seen.add(id);
    out.push(id);
  }
  return out;
}

export interface HydrateInput {
  zoneId: string;
  x: number;
  y: number;
  charts: string[];
  bindZone?: string;
  bindX?: number;
  bindY?: number;
  visited?: string[];
}

/**
 * Old saves have no visited list. Discover only the saved place, the bind
 * place, owned charts, and the parent of a saved interior.
 */
export function hydrateVisited(input: HydrateInput, map?: MapData): string[] {
  if (input.visited) return knownVisited(input.visited);
  const found = new Set<string>();
  const add = (id: string | null | undefined) => {
    if (id && isChartId(id)) found.add(id);
  };
  const here = tileFromPixels(map, input.x, input.y);
  add(placeIdAt(input.zoneId, here.tx, here.ty));
  add(mainChartForZone(input.zoneId));
  if (isInteriorZone(input.zoneId)) add(mainChartForZone(outdoorParentZone(input.zoneId)));
  const bindZone = input.bindZone || 'hoffender';
  if (typeof input.bindX === 'number' && typeof input.bindY === 'number') {
    const bind = tileFromPixels(undefined, input.bindX, input.bindY);
    add(placeIdAt(bindZone, bind.tx, bind.ty));
  }
  add(mainChartForZone(bindZone));
  if (isInteriorZone(bindZone)) add(mainChartForZone(outdoorParentZone(bindZone)));
  for (const id of input.charts) add(id);
  return [...found];
}

export function discoveredIds(state: GameState): Set<string> {
  if (state.gm?.on && state.gm.reveal) return new Set(CHART_IDS);
  const found = new Set<string>();
  for (const id of state.visited ?? []) if (isChartId(id)) found.add(id);
  for (const id of state.charts) if (isChartId(id)) found.add(id);
  return found;
}

export function isDiscovered(state: GameState, chartId: string): boolean {
  return discoveredIds(state).has(chartId);
}

export function chartedOnly(state: GameState, chartId: string): boolean {
  return state.charts.includes(chartId) && !(state.visited ?? []).includes(chartId);
}

export function placeZoneLabel(chartId: string): string {
  const box = chartBox(chartId);
  const place = chartPlaceName(chartId);
  const zone = box ? regionName(box.zone) : 'Aldmoor';
  return formatPlace(place, zone);
}

export function liveHeader(zoneId: string, tx: number, ty: number, mapW: number, mapH: number): { title: string; sub: string } {
  const hit = locate(zoneId, tx, ty, mapW, mapH);
  return { title: formatPlace(hit.place, hit.zone), sub: hit.zone };
}
