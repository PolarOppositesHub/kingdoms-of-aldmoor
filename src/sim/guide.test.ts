import { describe, expect, it } from 'vitest';
import { loadContent } from './content';
import { arrowPointsUp, compassDegrees, exitToward, goalPoint, type GuidePoint } from './prologue';
import { createWorld } from './state';
import type { MapData } from './types';

const content = loadContent();

function plot(zoneId: string, spawns: MapData['spawns'] = []): MapData {
  const width = 12;
  const height = 12;
  return {
    width,
    height,
    tileWidth: 16,
    collision: new Uint8Array(width * height),
    swim: new Uint8Array(width * height),
    safe: new Uint8Array(width * height),
    ground: new Uint16Array(width * height).fill(1),
    scenery: new Uint8Array(width * height),
    spawns,
    bind: { x: 96, y: 96 },
    zoneId,
    townName: zoneId,
    wildsName: zoneId,
  };
}

describe('easy mode arrow', () => {
  it('points up when the goal is due north', () => {
    expect(arrowPointsUp(100, 200, 100, 40)).toBe(true);
    expect(compassDegrees(100, 200, 100, 40)).toBe(0);
    expect(compassDegrees(0, 0, 80, 0)).toBeCloseTo(90);
    expect(compassDegrees(0, 0, 0, 80)).toBeCloseTo(180);
  });

  it('points at a mob in this zone and at the exit when the target is elsewhere', () => {
    const here = plot('town', [{ kind: 'door', name: 'East road', x: 160, y: 96, defId: 'east', sprite: 'door', toZone: 'wilds' }]);
    const wilds = plot('wilds', [{ kind: 'mob', name: 'wolf', x: 40, y: 40, defId: 'highland_wolf', sprite: 'wolf' }]);
    const state = createWorld(content, here, 4);
    state.prologue = 'done';
    const quest = content.quests.find((entry) => entry.killId === 'highland_wolf');
    expect(quest).toBeTruthy();
    state.quests[quest!.id] = { stage: 'active', progress: 0 };
    const zones = { town: here, wilds };
    const exit = goalPoint(state, here, zones, content);
    expect(exit).toEqual({ x: 160, y: 96, zoneId: 'town' });

    state.actors.push({
      ...state.actors[0],
      id: 'wolf-1',
      kind: 'mob',
      defId: 'highland_wolf',
      name: 'wolf',
      x: 48,
      y: 64,
      alive: true,
      hate: [],
    });
    const local = goalPoint(state, here, zones, content);
    expect(local).toEqual({ x: 48, y: 64, zoneId: 'town' });
  });

  it('walks the first door of a longer route', () => {
    const a = plot('a', [{ kind: 'door', name: 'to b', x: 10, y: 20, defId: 'ab', sprite: 'door', toZone: 'b' }]);
    const b = plot('b', [{ kind: 'zone', name: 'to c', x: 30, y: 40, defId: 'bc', sprite: 'door', toZone: 'c' }]);
    const c = plot('c');
    const hop = exitToward('a', 'c', [a, b, c]);
    const want: GuidePoint = { x: 10, y: 20, zoneId: 'a' };
    expect(hop).toEqual(want);
  });
});
