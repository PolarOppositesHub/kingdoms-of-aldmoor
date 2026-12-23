/** Camera shake is a player-combat cue. Guards, archers, pets, and mobs never shake the view. */
export function playerCombatShake(
  event: { type: string; crit?: boolean; sourceId?: string; targetId?: string },
  playerId: string,
): boolean {
  if (event.type !== 'damage' || !event.crit) return false;
  if (event.sourceId !== playerId) return false;
  if (event.targetId === playerId) return false;
  return true;
}
