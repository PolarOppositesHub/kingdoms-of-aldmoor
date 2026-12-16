import { describe, expect, it } from 'vitest';
import { loadContent } from './content';
import { GATE_WATCH_PX, gateWatchFoe, gateWatchSpared, raidAtGate } from './gateWatch';
import { blankActor, createWorld } from './state';
import { step } from './step';
import type { MapData } from './types';

const content = loadContent();

function field(zoneId: string): MapData {
  const width = 220;
  const height = 220;
  return {
    width,
    height,
    tileWidth: 16,
    collision: new Uint8Array(width * height),
    swim: new Uint8Array(width * height),
    safe: new Uint8Array(width * height),
    ground: new Uint16Array(width * height).fill(1),
    scenery: new Uint8Array(width * height),
    spawns: [],
    bind: { x: 160, y: 160 },
    zoneId,
    townName: zoneId,
    wildsName: zoneId,
  };
}

function mob(id: string, defId: string, x: number, y: number) {
  return blankActor({
    id,
    kind: 'mob',
    defId,
    name: defId.replaceAll('_', ' '),
    sprite: 'wolf',
    x,
    y,
    hp: 40,
    maxHp: 40,
    alive: true,
    level: 2,
  });
}

describe('gate watch', () => {
  it('picks a hostile inside 12 tiles and skips the den while that quest is open', () => {
    const map = field('hoffender');
    const state = createWorld(content, map, 4);
    state.prologue = 'done';
    state.quests.whitepine_den = { stage: 'active', progress: 0 };
    const gate = { x: 1000, y: 1000 };
    const near = mob('near', 'young_wolf', gate.x + 40, gate.y);
    const far = mob('far', 'young_wolf', gate.x + GATE_WATCH_PX + 32, gate.y);
    const den = mob('den', 'den_wolf', gate.x + 20, gate.y);
    const hare = mob('hare', 'hare', gate.x + 16, gate.y + 16);
    hare.name = 'hare';
    state.actors.push(near, far, den, hare);
    expect(gateWatchSpared(state, content).has('den_wolf')).toBe(true);
    expect(gateWatchFoe(state, content, gate)?.id).toBe('near');
    state.quests.whitepine_den = { stage: 'active', progress: 99 };
    expect(gateWatchFoe(state, content, gate)?.id).toBe('den');
  });

  it('does not add a second guard during the opening raid, and chases after it', () => {
    const map = field('hoffender');
    const state = createWorld(content, map, 8);
    state.prologue = 'due';
    step(state, content, map);
    const guards = () => state.actors.filter((actor) => actor.ally && actor.alive && !actor.pet && actor.defId === 'town_guard');
    expect(raidAtGate(state, 'hoffender')).toBe(true);
    expect(guards()).toHaveLength(1);
    const raider = state.actors.find((actor) => actor.defId !== 'town_guard' && actor.kind === 'mob' && actor.alive);
    expect(raider).toBeTruthy();
    step(state, content, map);
    expect(guards()).toHaveLength(1);

    state.prologue = 'done';
    if (state.raid) state.raid = { ...state.raid, rewarded: true, killed: state.raid.total };
    for (const actor of state.actors) {
      if (actor.kind === 'mob' && !actor.ally) actor.alive = false;
    }
    const gateMob = mob('stray', 'young_wolf', 0, 0);
    state.actors.push(gateMob);
    step(state, content, map);
    const guard = guards()[0];
    expect(guard).toBeTruthy();
    gateMob.x = guard.x + 48;
    gateMob.y = guard.y;
    step(state, content, map);
    expect(guard.hate.some((hate) => hate.id === 'stray')).toBe(true);
    const outside = mob('outside', 'young_wolf', guard.x + GATE_WATCH_PX + 80, guard.y);
    state.actors.push(outside);
    gateMob.alive = false;
    step(state, content, map);
    expect(guard.hate.some((hate) => hate.id === 'outside')).toBe(false);
  });
});
