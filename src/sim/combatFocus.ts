/**
 * Combat log and kill credit stay with the hero, their pet, and nearby fights.
 * Distant guard-versus-raider swings do not fill the log or grant experience.
 */

import { dist } from './formulas';
import { getPlayer } from './state';
import type { Actor, GameState } from './types';

/** About fifteen tiles. Farther NPC fights stay out of the combat log. */
export const NEARBY_COMBAT_PX = 240;

export function isPlayerSide(actor: Actor): boolean {
  return actor.kind === 'player' || actor.pet === true;
}

export function partyIds(state: GameState): Set<string> {
  const ids = new Set<string>([state.playerId]);
  for (const actor of state.actors) {
    if (actor.pet) ids.add(actor.id);
  }
  return ids;
}

/** True when the hero or pet damaged this foe, or landed the killing blow. */
export function playerParticipated(state: GameState, source: Actor, target: Actor): boolean {
  if (isPlayerSide(source)) return true;
  const ids = partyIds(state);
  return target.hate.some((hate) => ids.has(hate.id));
}

/** Player, pet, or a fight close enough to watch. */
export function combatLogVisible(state: GameState, source: Actor, target: Actor): boolean {
  if (isPlayerSide(source) || isPlayerSide(target)) return true;
  const player = getPlayer(state);
  return dist(player, source) <= NEARBY_COMBAT_PX || dist(player, target) <= NEARBY_COMBAT_PX;
}

export function killLogVisible(state: GameState, target: Actor): boolean {
  if (target.kind === 'player' || target.pet) return true;
  const player = getPlayer(state);
  return dist(player, target) <= NEARBY_COMBAT_PX;
}
