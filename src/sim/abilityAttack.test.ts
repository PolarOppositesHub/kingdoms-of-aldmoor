import { describe, expect, it } from 'vitest';
import { loadContent } from './content';
import { applyIntent } from './intents';
import { blankActor, configurePlayer, createWorld, getPlayer } from './state';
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

describe('abilities and auto attack', () => {
  it('keeps auto attack and the target when a strike does not kill', () => {
    const map = arena();
    const state = createWorld(content, map, 3);
    configurePlayer(state, content, 'warrior');
    state.prologue = 'done';
    const player = getPlayer(state);
    player.x = 80;
    player.y = 80;
    const foe = blankActor({
      id: 'wolf',
      kind: 'mob',
      defId: 'young_wolf',
      name: 'young wolf',
      sprite: 'young_wolf',
      x: 96,
      y: 80,
      hp: 500,
      maxHp: 500,
      alive: true,
      level: 1,
    });
    state.actors.push(foe);
    state.targetId = foe.id;
    state.autoAttack = true;
    applyIntent(state, { type: 'ability', id: 'kick' }, content, map);
    expect(foe.alive).toBe(true);
    expect(foe.hp).toBeLessThan(500);
    expect(state.targetId).toBe(foe.id);
    expect(state.autoAttack).toBe(true);
  });
});
