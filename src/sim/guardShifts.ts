/**
 * Day and night posts for city watch.
 * Daytime guards keep the streets and gates. After dark they tighten the
 * gatehouse and rampart watch. Wall archers keep their existing beats.
 */

import type { Actor, GameState, MapData } from './types';
import type { Emit } from './events';
import { dayPhase, worldHour } from './worldClock';
import { prepareCityGates } from './cityGates';
import { wallGuard } from './ramparts';
import { isGateGuard } from './prologue';

const BARK_MS = 14000;

function townGuards(state: GameState): Actor[] {
  return state.actors.filter((actor) => isGateGuard(actor) && actor.alive);
}

export function guardShiftSpeech(state: GameState): string {
  const phase = dayPhase(worldHour(state));
  if (phase === 'night') return 'Gates are barred. Keep to the torches, and hail me if you need the gate.';
  if (phase === 'dusk') return 'Lamps are going up. The gates close after dark.';
  if (phase === 'dawn') return 'Dawn watch. The bars come up as soon as the sky lightens.';
  return 'Day watch. Streets, market, and the open gates.';
}

export function tendGuardShifts(state: GameState, map: MapData, emit: Emit): void {
  prepareCityGates(map);
  const phase = dayPhase(worldHour(state));
  const night = phase === 'night' || phase === 'dusk';
  const gates = map.cityGates ?? [];
  const guards = townGuards(state);
  guards.forEach((guard, index) => {
    const gate = gates[index % Math.max(1, gates.length)] ?? gates[0];
    if (!gate) return;
    if (night) {
      guard.homeX = gate.inner.x;
      guard.homeY = gate.inner.y;
    } else {
      guard.homeX = gate.outer.x;
      guard.homeY = gate.outer.y;
    }
  });
  for (const actor of state.actors) {
    if (!actor.alive || !wallGuard(actor.defId)) continue;
    if (night) actor.wanderMs = Math.min(actor.wanderMs, 600);
  }
  const speaker = guards[0];
  if (!speaker) return;
  if (state.timeMs - (state.shiftBarkAt ?? 0) < BARK_MS) return;
  const player = state.actors.find((actor) => actor.id === state.playerId);
  if (!player || Math.hypot(player.x - speaker.x, player.y - speaker.y) > 140) return;
  state.shiftBarkAt = state.timeMs;
  const line =
    phase === 'night'
      ? 'Night watch. Gates are shut.'
      : phase === 'dusk'
        ? 'Torches up. Gates close at dark.'
        : phase === 'dawn'
          ? 'Dawn. Bars coming up.'
          : 'Day watch on the street.';
  emit({ type: 'bark', actorId: speaker.id, text: line });
}
