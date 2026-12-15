import { describe, expect, it } from 'vitest';
import { loadContent } from './content';
import { applyIntent } from './intents';
import { applySave, captureSave } from './save';
import { blankActor, configurePlayer, createWorld, getPlayer } from './state';
import { step } from './step';
import type { MapData } from './types';

const content = loadContent();

function arena(): MapData {
  const width = 20;
  const height = 20;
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
    zoneId: 'test',
    townName: 'Test',
    wildsName: 'Test',
  };
}

function rogue() {
  const map = arena();
  const state = createWorld(content, map, 2);
  configurePlayer(state, content, 'rogue');
  state.prologue = 'done';
  state.focus = state.focusMax;
  return { state, map };
}

function foe(state: ReturnType<typeof rogue>['state'], x: number, y: number, facing: 'n' | 's' | 'e' | 'w' = 'n') {
  const mob = blankActor({
    id: 'mob-1',
    kind: 'mob',
    defId: 'night_spider',
    name: 'night spider',
    sprite: 'spider',
    x,
    y,
    hp: 40,
    maxHp: 40,
    level: 1,
    facing,
  });
  state.actors.push(mob);
  return mob;
}

describe('rogue sneak and stun', () => {
  it('keeps sneak while moving, fades the notice range to a bump, and ends it on a swing', () => {
    const { state, map } = rogue();
    const player = getPlayer(state);
    applyIntent(state, { type: 'ability', id: 'sneak' }, content, map);
    expect(state.sneakMs).toBeGreaterThan(0);
    state.input.x = 1;
    step(state, content, map);
    expect(state.sneakMs).toBeGreaterThan(0);

    const far = foe(state, player.x + 24, player.y);
    step(state, content, map);
    expect(far.hate).toEqual([]);

    far.x = player.x + 6;
    step(state, content, map);
    expect(far.hate.some((hate) => hate.id === player.id)).toBe(true);

    state.sneakMs = 8000;
    far.hate = [];
    state.targetId = far.id;
    state.autoAttack = true;
    player.attackMs = 0;
    far.x = player.x + 10;
    step(state, content, map);
    expect(state.sneakMs).toBe(0);
  });

  it('saps only from sneak, and a stunned mob does not turn', () => {
    const { state, map } = rogue();
    const player = getPlayer(state);
    const mob = foe(state, player.x + 12, player.y, 'n');
    state.targetId = mob.id;
    applyIntent(state, { type: 'ability', id: 'sap' }, content, map);
    expect(mob.stunMs).toBe(0);
    expect(state.log.at(-1)).toMatch(/sneak/);

    state.sneakMs = 5000;
    state.focus = state.focusMax;
    state.cooldowns.sap = 0;
    const facing = mob.facing;
    applyIntent(state, { type: 'ability', id: 'sap' }, content, map);
    expect(mob.stunMs).toBeGreaterThanOrEqual(4000);
    expect(mob.facing).toBe(facing);
    expect(state.sneakMs).toBe(0);

    player.x = mob.x - 20;
    mob.hate = [{ id: player.id, amount: 10 }];
    const hp = player.hp;
    for (let i = 0; i < 20; i++) step(state, content, map);
    expect(mob.facing).toBe(facing);
    expect(player.hp).toBe(hp);
    expect(mob.stunMs).toBeGreaterThan(0);
  });

  it('stuns mid-fight with hamstring and gives old rogues Sap', () => {
    const { state, map } = rogue();
    const player = getPlayer(state);
    state.level = 12;
    state.learned.push('hamstring');
    state.loadout[4] = 'hamstring';
    state.focus = 100;
    const mob = foe(state, player.x + 12, player.y, 'w');
    state.targetId = mob.id;
    applyIntent(state, { type: 'ability', id: 'hamstring' }, content, map);
    expect(mob.stunMs).toBeGreaterThanOrEqual(2000);
    expect(mob.facing).toBe('w');

    state.learned = state.learned.filter((id) => id !== 'sap');
    state.loadout = ['sneak', 'backstab', 'evade', '', ''];
    const save = captureSave(state);
    save.learned = save.learned.filter((id) => id !== 'sap');
    const again = createWorld(content, map, 9);
    applySave(again, content, map, save);
    expect(again.learned).toContain('sap');
    expect(again.loadout).toContain('sap');
  });
});
