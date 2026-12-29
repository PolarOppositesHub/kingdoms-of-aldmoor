import { describe, expect, it } from 'vitest';
import { loadContent } from './content';
import { resolveStrike } from './systems';
import { blankActor, createWorld, getPlayer } from './state';
import { combatLogVisible, playerParticipated } from './combatFocus';
import type { MapData } from './types';

const content = loadContent();

function arena(): MapData {
  const width = 48;
  const height = 48;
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
    bind: { x: 64, y: 64 },
    zoneId: 'hoffender',
    townName: 'Hoffender',
    wildsName: 'Frostmere Wilds',
  };
}

describe('combat credit and distant logs', () => {
  it('hides distant guard fights and refuses experience without a player or pet blow', () => {
    const map = arena();
    const state = createWorld(content, map, 3);
    const player = getPlayer(state);
    player.x = 64;
    player.y = 64;
    const guard = blankActor({
      id: 'guard_far',
      kind: 'mob',
      defId: 'town_guard',
      name: 'gate guard',
      sprite: 'guard',
      x: 640,
      y: 640,
      hp: 80,
      maxHp: 80,
      alive: true,
      level: 5,
      ally: true,
    });
    const wolf = blankActor({
      id: 'wolf_far',
      kind: 'mob',
      defId: 'young_wolf',
      name: 'young wolf',
      sprite: 'young_wolf',
      x: 656,
      y: 640,
      hp: 8,
      maxHp: 40,
      alive: true,
      level: 1,
    });
    state.actors.push(guard, wolf);
    expect(combatLogVisible(state, guard, wolf)).toBe(false);
    const xp = state.xp;
    const lines: string[] = [];
    resolveStrike(state, content, map, guard, wolf, { n: 1, sides: 1, bonus: 40 }, 40, true, 'strike', (event) => {
      if (event.type === 'log') lines.push(event.text);
    });
    expect(wolf.alive).toBe(false);
    expect(state.xp).toBe(xp);
    expect(lines.join(' ')).not.toMatch(/young wolf|gate guard|falls|experience/i);
    expect(playerParticipated(state, guard, wolf)).toBe(false);
  });

  it('grants experience when the hero already struck the foe', () => {
    const map = arena();
    const state = createWorld(content, map, 4);
    const player = getPlayer(state);
    player.x = 80;
    player.y = 80;
    player.hp = 200;
    player.maxHp = 200;
    const wolf = blankActor({
      id: 'wolf_near',
      kind: 'mob',
      defId: 'young_wolf',
      name: 'young wolf',
      sprite: 'young_wolf',
      x: 96,
      y: 80,
      hp: 40,
      maxHp: 40,
      alive: true,
      level: 1,
    });
    const guard = blankActor({
      id: 'guard_near',
      kind: 'mob',
      defId: 'town_guard',
      name: 'gate guard',
      sprite: 'guard',
      x: 100,
      y: 84,
      hp: 80,
      maxHp: 80,
      alive: true,
      level: 5,
      ally: true,
    });
    state.actors.push(wolf, guard);
    resolveStrike(state, content, map, player, wolf, { n: 1, sides: 1, bonus: 4 }, 40, true, 'strike', () => undefined);
    expect(wolf.hate.some((hate) => hate.id === player.id)).toBe(true);
    const xp = state.xp;
    wolf.hp = 4;
    resolveStrike(state, content, map, guard, wolf, { n: 1, sides: 1, bonus: 40 }, 40, true, 'strike', () => undefined);
    expect(wolf.alive).toBe(false);
    expect(state.xp).toBeGreaterThan(xp);
  });
});
