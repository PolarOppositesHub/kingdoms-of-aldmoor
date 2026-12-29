import type { ContentDb, GameState, MapData } from './types';
import { TICK_MS } from './types';
import { collect } from './events';
import { ai, civilians, combat, movement, pickups, portals, regen, respawnMobs, respawnPlayer } from './systems';
import { tendStory } from './prologue';
import { settleRampartLane, wallGuard } from './ramparts';
import { getPlayer } from './state';
import { advanceClock } from './worldClock';
import { syncCityNight } from './cityGates';
import { tendGuardShifts } from './guardShifts';
import { tendSiege } from './siege';

/**
 * One fixed simulation tick.
 * UI panels pause the world (single-player policy). A future server can ignore that
 * and keep ticking while a client has a menu open.
 */
export function step(state: GameState, content: ContentDb, map: MapData) {
  return collect(state, (emit) => {
    if (state.ui.panel !== 'none') {
      if (state.itemLockMs > 0) state.itemLockMs = Math.max(0, state.itemLockMs - TICK_MS);
      return;
    }
    syncCityNight(state, map);
    if (state.dead) {
      state.deathMs -= TICK_MS;
      if (state.deathMs <= 0) respawnPlayer(state, content, emit);
      advanceClock(state, TICK_MS);
      state.timeMs += TICK_MS;
      state.tick += 1;
      return;
    }
    for (const id of Object.keys(state.cooldowns)) {
      state.cooldowns[id] = Math.max(0, state.cooldowns[id] - TICK_MS);
    }
    if (state.itemLockMs > 0) state.itemLockMs = Math.max(0, state.itemLockMs - TICK_MS);
    if (state.invulnMs > 0) state.invulnMs = Math.max(0, state.invulnMs - TICK_MS);

    movement(state, content, map, emit);
    const player = getPlayer(state);
    const sideways = state.input.x !== 0 || (state.input.dest != null && Math.abs(state.input.dest.x - player.x) > Math.abs(state.input.dest.y - player.y));
    settleRampartLane(map, player, sideways);
    portals(state, content, map, emit);
    if (state.ui.panel !== 'none') {
      advanceClock(state, TICK_MS);
      state.timeMs += TICK_MS;
      state.tick += 1;
      return;
    }
    ai(state, content, map, emit);
    for (const actor of state.actors) {
      if (actor.kind === 'mob' && actor.alive && wallGuard(actor.defId)) settleRampartLane(map, actor);
    }
    civilians(state, content, map, emit);
    combat(state, content, map, emit);
    pickups(state, content, emit);
    regen(state, content, map);
    tendStory(state, content, map, emit);
    tendSiege(state, content, map, emit);
    tendGuardShifts(state, map, emit);
    respawnMobs(state, content);
    advanceClock(state, TICK_MS);
    state.timeMs += TICK_MS;
    state.tick += 1;
  });
}
