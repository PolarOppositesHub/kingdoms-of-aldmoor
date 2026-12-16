import type { Actor, ContentDb, GameState, MapData } from './types';
import { prologuePlace, PROLOGUE_PLACES } from './prologuePlaces';
import { isHarmlessWildlife } from './wildlife';

/** Map tiles are 16px. Guards run at hostiles inside this radius of the gate. */
export const GATE_WATCH_TILES = 12;
export const GATE_WATCH_PX = GATE_WATCH_TILES * 16;
const DEN_QUEST = 'whitepine_den';

export function gateCenter(map: MapData): { x: number; y: number } | null {
  const place = prologuePlace(map.zoneId);
  if (!place) return null;
  const tile = map.tileWidth || 16;
  return { x: place.gate.tx * tile + tile / 2, y: place.gate.ty * tile + tile / 2 };
}

export function raidAtGate(state: GameState, zoneId: string): boolean {
  const raid = state.raid;
  return state.prologue === 'due' && Boolean(raid) && !raid?.rewarded && raid?.zoneId === zoneId;
}

/** Intro raiders and an unfinished den stay the player's fight. */
export function gateWatchSpared(state: GameState, content: ContentDb): Set<string> {
  const spared = new Set<string>();
  const raid = state.raid;
  if (state.prologue === 'due' && raid && !raid.rewarded) {
    spared.add(prologuePlace(raid.zoneId)?.raiderId ?? 'raid_goblin');
  }
  const den = state.quests[DEN_QUEST];
  const need = content.quests.find((quest) => quest.id === DEN_QUEST)?.need ?? 4;
  if (den?.stage === 'active' && den.progress < need) {
    for (const place of PROLOGUE_PLACES) spared.add(place.denId);
    spared.add('den_wolf');
  }
  return spared;
}

/** Closest hostile inside the gate radius, skipping wildlife and the intro fights. */
export function gateWatchFoe(state: GameState, content: ContentDb, gate: { x: number; y: number }): Actor | null {
  const spared = gateWatchSpared(state, content);
  let best: Actor | null = null;
  let bestD = GATE_WATCH_PX;
  for (const actor of state.actors) {
    if (actor.kind !== 'mob' || !actor.alive || actor.ally || actor.pet) continue;
    if (spared.has(actor.defId)) continue;
    if (isHarmlessWildlife({ id: actor.defId, name: actor.name, social: actor.social })) continue;
    const gap = Math.hypot(actor.x - gate.x, actor.y - gate.y);
    if (gap <= bestD) {
      best = actor;
      bestD = gap;
    }
  }
  return best;
}
