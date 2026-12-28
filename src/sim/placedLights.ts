/**
 * Placeable lights. Torches are the first kind. Campfires can reuse the same
 * list later. Older saves omit placedLights and load with none planted.
 */

import { addItem, countItem, takeItems } from './bags';
import { bodyBlocked } from './map';
import { getPlayer } from './state';
import type { ContentDb, GameState, MapData, PlacedLight } from './types';

export const TORCH_ITEM = 'torch';
export const STARTER_TORCHES = 3;

export type { PlacedLight };
export type PlacedLightKind = PlacedLight['kind'];

export function readPlacedLights(raw: unknown): PlacedLight[] {
  if (!Array.isArray(raw)) return [];
  const lights: PlacedLight[] = [];
  for (const entry of raw) {
    if (!entry || typeof entry !== 'object') continue;
    const row = entry as Partial<PlacedLight>;
    if (row.kind !== 'torch' && row.kind !== 'campfire') continue;
    if (typeof row.zoneId !== 'string' || !row.zoneId) continue;
    if (typeof row.x !== 'number' || typeof row.y !== 'number') continue;
    if (!Number.isFinite(row.x) || !Number.isFinite(row.y)) continue;
    const id = typeof row.id === 'string' && row.id ? row.id : `light-${lights.length + 1}`;
    lights.push({ id, kind: row.kind, zoneId: row.zoneId, x: row.x, y: row.y });
  }
  return lights;
}

export function torchCount(state: GameState): number {
  return countItem(state, TORCH_ITEM) + (state.equipment.light === TORCH_ITEM ? 1 : 0);
}

/** New heroes, and older saves with no torch at all, receive a small starter stack. */
export function ensureStarterTorches(state: GameState, content: ContentDb): void {
  if (!content.items[TORCH_ITEM]) return;
  if (torchCount(state) > 0) return;
  if ((state.placedLights ?? []).some((light) => light.kind === 'torch')) return;
  addItem(state, content, TORCH_ITEM, STARTER_TORCHES);
}

function consumeTorch(state: GameState): boolean {
  if (countItem(state, TORCH_ITEM) > 0) return takeItems(state, TORCH_ITEM, 1);
  if (state.equipment.light === TORCH_ITEM) {
    state.equipment.light = null;
    return true;
  }
  return false;
}

export function nearestPlacedLight(state: GameState, x: number, y: number, maxDist = 28): PlacedLight | null {
  let best: PlacedLight | null = null;
  let bestD = maxDist;
  for (const light of state.placedLights ?? []) {
    if (light.zoneId !== state.zoneId) continue;
    const gap = Math.hypot(light.x - x, light.y - y);
    if (gap <= bestD) {
      best = light;
      bestD = gap;
    }
  }
  return best;
}

export function placeTorch(state: GameState, content: ContentDb, map: MapData): boolean {
  const player = getPlayer(state);
  if (torchCount(state) <= 0) return false;
  const spots = [
    { x: player.x, y: player.y + 10 },
    { x: player.x + 12, y: player.y + 8 },
    { x: player.x - 12, y: player.y + 8 },
    { x: player.x, y: player.y + 18 },
    { x: player.x, y: player.y - 8 },
  ];
  const spot = spots.find((entry) => !bodyBlocked(map, entry.x, entry.y, 4, 3, false) && !nearestPlacedLight(state, entry.x, entry.y, 16));
  if (!spot) return false;
  const x = spot.x;
  const y = spot.y;
  if (!consumeTorch(state)) return false;
  if (!state.placedLights) state.placedLights = [];
  state.nextId += 1;
  state.placedLights.push({
    id: `light-${state.nextId}`,
    kind: 'torch',
    zoneId: state.zoneId,
    x,
    y,
  });
  return true;
}

export function pickupTorch(state: GameState, content: ContentDb, lightId?: string): boolean {
  const player = getPlayer(state);
  const light = lightId
    ? (state.placedLights ?? []).find((entry) => entry.id === lightId && entry.zoneId === state.zoneId)
    : nearestPlacedLight(state, player.x, player.y, 32);
  if (!light || light.kind !== 'torch') return false;
  const left = addItem(state, content, TORCH_ITEM, 1);
  if (left > 0) return false;
  state.placedLights = (state.placedLights ?? []).filter((entry) => entry.id !== light.id);
  return true;
}
