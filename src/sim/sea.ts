/**
 * Coastal passages. Map v28 stays put: these routes use docks that are already built.
 * Ferries are the ships already tied at a pier. Charters are paid boats between
 * other coastal docks. Price is distance on the sea chart, in leagues.
 *
 * Story roads are not ports. Nothing here lands in the Dread March, Morzul,
 * Zasar, Kharn Dolum, the Black Ice, or any inland climb.
 */
import type { GameState, MapData, Spawn } from './types';
import { bodyBlocked } from './map';
import { formatCoin } from './formulas';

export const LEVEL_GAP = 8;
export const DOCK_GID = 9;
/** Farther than the door trigger (14px), so a landing cannot cast off again. */
export const DOOR_GAP = 18;

const zones = new Map<string, MapData>();

export function registerSeaZones(maps: Iterable<MapData>): void {
  zones.clear();
  for (const map of maps) zones.set(map.zoneId, map);
}

export function seaZone(id: string): MapData | undefined {
  return zones.get(id);
}

export interface SeaDock {
  id: string;
  name: string;
  anchor:
    | { kind: 'sign'; name: string }
    | { kind: 'door'; name: string; toZone: string };
}

export interface SeaPort {
  id: string;
  zoneId: string;
  name: string;
  /** Outdoor road this harbor opens onto. A shore more than LEVEL_GAP above the hero warns. */
  caution: number;
  blurb: string;
  docks: SeaDock[];
  clerks: string[];
}

export interface SeaRoute {
  id: string;
  fromPort: string;
  toPort: string;
  fromDock: string;
  toDock: string;
  leagues: number;
  kind: 'ferry' | 'charter';
  note: string;
}

export const STORY_CLOSED = [
  'dread_march',
  'morzul',
  'zasar',
  'scalebreak',
  'kharn_dolum',
  'ashen_fields',
  'mistwood',
  'elden_outskirts',
  'dark_lands',
  'illindral',
  'gloomreach',
  'blackice1',
  'blackice2',
  'blackice3',
  'spires',
  'scalded',
  'ashfall',
  'wyrmrest',
  'grokthul',
  'grokthul_peaks',
  'deeproad',
  'badlands',
  'bramblebrook',
  'veilspire',
  'ashdeep',
  'brightforge',
  'ironhollow',
  'frostfang',
] as const;

export const PORTS: SeaPort[] = [
  {
    id: 'hoffender',
    zoneId: 'hoffender',
    name: 'Hoffender Bay',
    caution: 1,
    blurb: 'Hoffender Bay. The west-coast coaster ties at this dock.',
    clerks: ['bram_salt'],
    docks: [{ id: 'bay', name: 'Bay dock', anchor: { kind: 'sign', name: 'Hoffender Bay' } }],
  },
  {
    id: 'thornhaven',
    zoneId: 'thornhaven',
    name: 'Thornhaven',
    caution: 1,
    blurb: 'West quay. This water is not the golden route. It does not cross to Vaelmoor.',
    clerks: ['tova', 'tamsin_quay'],
    docks: [{ id: 'west_quay', name: 'West quay', anchor: { kind: 'sign', name: 'Thornhaven harbor' } }],
  },
  {
    id: 'valdoria',
    zoneId: 'valdoria',
    name: 'Valdoria',
    caution: 16,
    blurb: 'East dock. The golden ferry to Eldenmoor is free. Charters follow the coast and the Sundering Sea.',
    clerks: ['joren', 'joss_keel'],
    docks: [{ id: 'east_dock', name: 'East dock', anchor: { kind: 'door', name: 'Trade ship', toZone: 'eldenmoor' } }],
  },
  {
    id: 'canipure',
    zoneId: 'canipure',
    name: 'Canipure',
    caution: 1,
    blurb: 'The dock faces Vaelmoor. The ship to Eldenmoor is free.',
    clerks: ['fern', 'silo_leaf'],
    docks: [{ id: 'vael_dock', name: 'Vaelmoor dock', anchor: { kind: 'door', name: 'To Eldenmoor', toZone: 'eldenmoor' } }],
  },
  {
    id: 'saltmere',
    zoneId: 'saltmere',
    name: 'Saltmere',
    caution: 22,
    blurb: 'South pier. The Vescara ferry is free. The cape coaster runs to Thornhaven, and charters cross the Sundering Sea.',
    clerks: ['pell', 'maren'],
    docks: [{ id: 'south_pier', name: 'South pier', anchor: { kind: 'door', name: 'Sundering ferry', toZone: 'sunder_landing' } }],
  },
  {
    id: 'eldenmoor',
    zoneId: 'eldenmoor',
    name: 'Eldenmoor',
    caution: 1,
    blurb: 'East dock. The golden berth returns to Maerthun. The next ship is the Sundering ferry to Vescara.',
    clerks: [],
    docks: [
      { id: 'golden', name: 'Golden berth', anchor: { kind: 'door', name: 'Trade ship', toZone: 'valdoria' } },
      { id: 'sundering', name: 'Sundering berth', anchor: { kind: 'door', name: 'Sundering ferry', toZone: 'sunder_landing' } },
    ],
  },
  {
    id: 'sunder_landing',
    zoneId: 'sunder_landing',
    name: 'Sunder Landing',
    caution: 16,
    blurb: 'Two piers. Ferries to Saltmere and Eldenmoor are free. No boat runs the Dread March or into Morzul.',
    clerks: ['isk'],
    docks: [
      { id: 'north_pier', name: 'North pier', anchor: { kind: 'door', name: 'Ferry to Saltmere', toZone: 'saltmere' } },
      { id: 'southwest_pier', name: 'Southwest pier', anchor: { kind: 'door', name: 'Ferry to Eldenmoor', toZone: 'eldenmoor' } },
    ],
  },
];

interface Leg {
  kind: 'ferry' | 'charter';
  leagues: number;
  a: [string, string];
  b: [string, string];
  note: string;
}

/** One line each way. Leagues are sea-chart distance, not steps on land. */
const LEGS: Leg[] = [
  { kind: 'ferry', leagues: 38, a: ['saltmere', 'south_pier'], b: ['sunder_landing', 'north_pier'], note: 'Sundering ferry' },
  { kind: 'ferry', leagues: 49, a: ['eldenmoor', 'sundering'], b: ['sunder_landing', 'southwest_pier'], note: 'Sundering ferry' },
  { kind: 'ferry', leagues: 45, a: ['valdoria', 'east_dock'], b: ['eldenmoor', 'golden'], note: 'Golden trade route' },
  { kind: 'ferry', leagues: 27, a: ['canipure', 'vael_dock'], b: ['eldenmoor', 'golden'], note: 'The ship calls along the Wood Elf coast' },
  { kind: 'charter', leagues: 20, a: ['hoffender', 'bay'], b: ['thornhaven', 'west_quay'], note: 'Down the west coast' },
  { kind: 'charter', leagues: 40, a: ['thornhaven', 'west_quay'], b: ['saltmere', 'south_pier'], note: 'Around the southwest cape. Not the golden route.' },
  { kind: 'charter', leagues: 20, a: ['saltmere', 'south_pier'], b: ['valdoria', 'east_dock'], note: 'Along the south coast to the east dock' },
  { kind: 'charter', leagues: 36, a: ['saltmere', 'south_pier'], b: ['canipure', 'vael_dock'], note: 'Along the Maerthun shore' },
  { kind: 'charter', leagues: 48, a: ['saltmere', 'south_pier'], b: ['eldenmoor', 'sundering'], note: 'A long crossing of the Sundering Sea' },
  { kind: 'charter', leagues: 17, a: ['valdoria', 'east_dock'], b: ['canipure', 'vael_dock'], note: 'Coastal call of the golden route' },
  { kind: 'charter', leagues: 32, a: ['valdoria', 'east_dock'], b: ['sunder_landing', 'north_pier'], note: 'Across the Sundering Sea to Vescara' },
  { kind: 'charter', leagues: 42, a: ['canipure', 'vael_dock'], b: ['sunder_landing', 'north_pier'], note: 'South across the Sundering Sea' },
];

function routeId(fromPort: string, fromDock: string, toPort: string, toDock: string): string {
  return `${fromPort}:${fromDock}|${toPort}:${toDock}`;
}

function makeRoute(leg: Leg, forward: boolean): SeaRoute {
  const from = forward ? leg.a : leg.b;
  const to = forward ? leg.b : leg.a;
  return {
    id: routeId(from[0], from[1], to[0], to[1]),
    fromPort: from[0],
    toPort: to[0],
    fromDock: from[1],
    toDock: to[1],
    leagues: leg.leagues,
    kind: leg.kind,
    note: leg.note,
  };
}

export const SEA_ROUTES: SeaRoute[] = LEGS.flatMap((leg) => [makeRoute(leg, true), makeRoute(leg, false)]);

export const CLERK_IDS = new Set(PORTS.flatMap((port) => port.clerks));

const SEA_DOORS: { zoneId: string; name: string; toZone: string; portId: string; dockId: string }[] = [
  { zoneId: 'saltmere', name: 'Sundering ferry', toZone: 'sunder_landing', portId: 'saltmere', dockId: 'south_pier' },
  { zoneId: 'sunder_landing', name: 'Ferry to Saltmere', toZone: 'saltmere', portId: 'sunder_landing', dockId: 'north_pier' },
  { zoneId: 'sunder_landing', name: 'Ferry to Eldenmoor', toZone: 'eldenmoor', portId: 'sunder_landing', dockId: 'southwest_pier' },
  { zoneId: 'eldenmoor', name: 'Sundering ferry', toZone: 'sunder_landing', portId: 'eldenmoor', dockId: 'sundering' },
  { zoneId: 'eldenmoor', name: 'Trade ship', toZone: 'valdoria', portId: 'eldenmoor', dockId: 'golden' },
  { zoneId: 'eldenmoor', name: 'To Canipure', toZone: 'canipure', portId: 'eldenmoor', dockId: 'golden' },
  { zoneId: 'valdoria', name: 'Trade ship', toZone: 'eldenmoor', portId: 'valdoria', dockId: 'east_dock' },
  { zoneId: 'canipure', name: 'To Eldenmoor', toZone: 'eldenmoor', portId: 'canipure', dockId: 'vael_dock' },
];

const BERTH_SIGNS: { zoneId: string; name: string; portId: string; dockId: string }[] = [
  { zoneId: 'hoffender', name: 'Hoffender Bay', portId: 'hoffender', dockId: 'bay' },
  { zoneId: 'thornhaven', name: 'Thornhaven harbor', portId: 'thornhaven', dockId: 'west_quay' },
  { zoneId: 'saltmere', name: 'Sundering pier', portId: 'saltmere', dockId: 'south_pier' },
  { zoneId: 'eldenmoor', name: 'Vaelmoor dock', portId: 'eldenmoor', dockId: 'golden' },
  { zoneId: 'eldenmoor', name: 'Sundering ferry', portId: 'eldenmoor', dockId: 'sundering' },
  { zoneId: 'canipure', name: 'Vaelmoor dock', portId: 'canipure', dockId: 'vael_dock' },
  { zoneId: 'sunder_landing', name: 'North pier', portId: 'sunder_landing', dockId: 'north_pier' },
  { zoneId: 'sunder_landing', name: 'Southwest pier', portId: 'sunder_landing', dockId: 'southwest_pier' },
  { zoneId: 'valdoria', name: 'Golden route', portId: 'valdoria', dockId: 'east_dock' },
];

export function portById(id: string | null | undefined): SeaPort | undefined {
  return PORTS.find((port) => port.id === id);
}

export function portForClerk(defId: string): SeaPort | undefined {
  return PORTS.find((port) => port.clerks.includes(defId));
}

export function dockById(port: SeaPort, dockId: string): SeaDock | undefined {
  return port.docks.find((dock) => dock.id === dockId);
}

/** Eight copper a league, rounded to the nearest silver, and at least two silver. Ferries stay free. */
export function fareOf(route: SeaRoute): number {
  if (route.kind === 'ferry') return 0;
  return Math.max(2, Math.round(route.leagues * 0.8)) * 10;
}

export function crossingMs(leagues: number): number {
  return Math.min(4200, 2200 + leagues * 28);
}

export function levelWarning(level: number, caution: number): string | null {
  if (caution <= level + LEVEL_GAP) return null;
  return `The shore beyond is meant for level ${caution}. You are level ${level}.`;
}

export function seaDoorInfo(zoneId: string, spawn: { kind: string; name: string; toZone?: string }): { portId: string; dockId: string } | null {
  if (spawn.kind !== 'door' || !spawn.toZone) return null;
  const row = SEA_DOORS.find((door) => door.zoneId === zoneId && door.name === spawn.name && door.toZone === spawn.toZone);
  return row ? { portId: row.portId, dockId: row.dockId } : null;
}

export function isSeaDoor(zoneId: string, spawn: { kind: string; name: string; toZone?: string }): boolean {
  return seaDoorInfo(zoneId, spawn) !== null;
}

export function berthForSign(zoneId: string, name: string): { portId: string; dockId: string } | null {
  const row = BERTH_SIGNS.find((sign) => sign.zoneId === zoneId && sign.name === name);
  return row ? { portId: row.portId, dockId: row.dockId } : null;
}

export function routesFrom(portId: string): SeaRoute[] {
  return SEA_ROUTES.filter((route) => route.fromPort === portId);
}

export function routesForBoard(portId: string, dockId: string | null): SeaRoute[] {
  return routesFrom(portId).slice().sort((a, b) => {
    const af = dockId && a.fromDock === dockId ? 0 : 1;
    const bf = dockId && b.fromDock === dockId ? 0 : 1;
    if (af !== bf) return af - bf;
    if (a.kind !== b.kind) return a.kind === 'ferry' ? -1 : 1;
    return a.leagues - b.leagues || a.id.localeCompare(b.id);
  });
}

export function routeById(id: string): SeaRoute | undefined {
  return SEA_ROUTES.find((route) => route.id === id);
}

function anchorSpawn(map: MapData, dock: SeaDock): Spawn | undefined {
  const anchor = dock.anchor;
  if (anchor.kind === 'sign') return map.spawns.find((spawn) => spawn.kind === 'sign' && spawn.name === anchor.name);
  return map.spawns.find((spawn) => spawn.kind === 'door' && spawn.name === anchor.name && spawn.toZone === anchor.toZone);
}

/** A dock plank beside the berth. Never the door tile, so the ship cannot throw you back. */
export function landingBeside(map: MapData, anchorX: number, anchorY: number): { x: number; y: number } | null {
  const doors = map.spawns.filter((spawn) => spawn.kind === 'door');
  const ax = Math.floor(anchorX / map.tileWidth);
  const ay = Math.floor(anchorY / map.tileWidth);
  let best: { x: number; y: number; score: number } | null = null;
  for (let r = 0; r <= 12; r++) {
    for (let ty = ay - r; ty <= ay + r; ty++) {
      for (let tx = ax - r; tx <= ax + r; tx++) {
        if (Math.max(Math.abs(tx - ax), Math.abs(ty - ay)) !== r) continue;
        if (tx < 0 || ty < 0 || tx >= map.width || ty >= map.height) continue;
        const x = tx * map.tileWidth + map.tileWidth / 2;
        const y = ty * map.tileWidth + map.tileWidth / 2;
        if (map.ground[ty * map.width + tx] !== DOCK_GID) continue;
        if (bodyBlocked(map, x, y, 5, 3, false)) continue;
        let gap = Infinity;
        for (const door of doors) gap = Math.min(gap, Math.hypot(door.x - x, door.y - y));
        if (gap < DOOR_GAP) continue;
        const dist = Math.hypot(x - anchorX, y - anchorY);
        const safe = map.safe[ty * map.width + tx] ? 40 : 0;
        const score = safe - dist;
        if (!best || score > best.score) best = { x, y, score };
      }
    }
  }
  return best ? { x: best.x, y: best.y } : null;
}

export function landingFor(route: SeaRoute): { zoneId: string; x: number; y: number } | null {
  const dest = portById(route.toPort);
  const dock = dest ? dockById(dest, route.toDock) : undefined;
  const map = dest ? zones.get(dest.zoneId) : undefined;
  if (!dest || !dock || !map) return null;
  const anchor = anchorSpawn(map, dock);
  if (!anchor) return null;
  const spot = landingBeside(map, anchor.x, anchor.y);
  if (!spot) return null;
  return { zoneId: dest.zoneId, x: spot.x, y: spot.y };
}

export function openVoyage(state: GameState, portId: string, dockId: string | null): boolean {
  if (state.dead) return false;
  const port = portById(portId);
  if (!port) return false;
  state.ui = { panel: 'voyage', npcId: dockId, nodeId: portId, title: port.name, body: null };
  state.input.dest = null;
  state.input.pendingInteract = null;
  state.input.pendingSign = null;
  state.input.x = 0;
  state.input.y = 0;
  const player = state.actors.find((actor) => actor.id === state.playerId);
  if (player) player.path = [];
  return true;
}

export function stepOffBerth(map: MapData, x: number, y: number): { x: number; y: number } {
  const door = map.spawns.find((spawn) => spawn.kind === 'door' && isSeaDoor(map.zoneId, spawn) && Math.hypot(spawn.x - x, spawn.y - y) < 24);
  if (!door) return { x, y };
  const cx = (map.width * map.tileWidth) / 2;
  const cy = (map.height * map.tileWidth) / 2;
  const inwardX = Math.sign(cx - door.x) || 0;
  const inwardY = Math.sign(cy - door.y) || -1;
  const options: Array<[number, number]> = [
    [inwardX, inwardY],
    [0, inwardY],
    [inwardX, 0],
    [-inwardX || 1, inwardY],
    [inwardX, -inwardY || 1],
  ];
  for (const dist of [40, 56, 72]) {
    for (const [dx, dy] of options) {
      const len = Math.hypot(dx, dy) || 1;
      const nx = door.x + (dx / len) * dist;
      const ny = door.y + (dy / len) * dist;
      if (bodyBlocked(map, nx, ny, 5, 3, false)) continue;
      const clear = map.spawns.every((spawn) => spawn.kind !== 'door' || Math.hypot(spawn.x - nx, spawn.y - ny) >= DOOR_GAP);
      if (clear) return { x: nx, y: ny };
    }
  }
  return { x, y };
}

function inFight(state: GameState): boolean {
  return state.actors.some((actor) => actor.kind === 'mob' && actor.alive && actor.hate.some((row) => row.id === state.playerId));
}

export type SailPlan =
  | { ok: true; fare: number; zoneId: string; x: number; y: number; title: string; detail: string; ms: number; log: string }
  | { ok: false; reason: string };

export function planSail(state: GameState, routeId: string): SailPlan {
  if (state.dead) return { ok: false, reason: 'You cannot sail.' };
  if (state.ui.panel !== 'voyage' || !state.ui.nodeId) return { ok: false, reason: 'That boat is not tied here.' };
  const route = routeById(routeId);
  if (!route || route.fromPort !== state.ui.nodeId) return { ok: false, reason: 'That boat is not tied here.' };
  const dest = portById(route.toPort);
  const from = portById(route.fromPort);
  if (!dest || !from || (STORY_CLOSED as readonly string[]).includes(dest.zoneId)) return { ok: false, reason: 'No boat runs that way.' };
  if (inFight(state)) return { ok: false, reason: 'The boat will not cast off while something is hunting you.' };
  const fare = fareOf(route);
  if (state.copper < fare) return { ok: false, reason: "You don't have the coin." };
  const landing = landingFor(route);
  if (!landing) return { ok: false, reason: 'The chart for that dock is not drawn.' };
  const fromDock = dockById(from, route.fromDock)?.name ?? route.fromDock;
  const toDock = dockById(dest, route.toDock)?.name ?? route.toDock;
  const log = fare === 0
    ? `The ferry casts off for ${dest.name}.`
    : `You pay ${formatCoin(fare)} to charter a boat to ${dest.name}.`;
  return {
    ok: true,
    fare,
    zoneId: landing.zoneId,
    x: landing.x,
    y: landing.y,
    title: `Crossing to ${dest.name}`,
    detail: `${fromDock} to ${toDock}. ${route.note}`,
    ms: crossingMs(route.leagues),
    log,
  };
}
