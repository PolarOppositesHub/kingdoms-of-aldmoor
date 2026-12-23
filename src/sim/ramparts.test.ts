import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { describe, expect, it } from 'vitest';
import { loadContent } from './content';
import { parseTiledMap, type TiledJson } from './map';
import { createWorld, getPlayer } from './state';
import { step } from './step';
import { applyIntent } from './intents';
import { SAVE_VERSION, captureSave, migrateSave } from './save';
import { ladderAt, rampartLaneCenter, shotLine } from './ramparts';

function load(name: string) {
  const file = name === 'hoffender' ? join(process.cwd(), 'src', 'assets', 'hoffender.tmj') : join(process.cwd(), 'src', 'assets', 'zones', `${name}.tmj`);
  return parseTiledMap(JSON.parse(readFileSync(file, 'utf8')) as TiledJson);
}

describe('ramparts and house doors', () => {
  it('lets a shot from the wall ignore the parapet', () => {
    const map = load('hoffender');
    const guard = map.spawns.find((spawn) => spawn.defId === 'wall_archer');
    expect(guard).toBeTruthy();
    expect(shotLine(map, guard!.x, guard!.y, guard!.x, guard!.y - 48)).toBe(true);
  });

  it('centers a west-wall walker on the plank lane', () => {
    const map = load('hoffender');
    const inner = rampartLaneCenter(map, 92 * 16 + 8, 150 * 16 + 14);
    const outer = rampartLaneCenter(map, 91 * 16 + 8, 150 * 16 + 14);
    expect(inner).toBe(92 * 16);
    expect(outer).toBe(92 * 16);
  });

  it('climbs a Hoffender ladder onto the rampart and back down', () => {
    const content = loadContent();
    const map = load('hoffender');
    const state = createWorld(content, map, 7, true);
    const player = getPlayer(state);
    const ladder = map.spawns.find((spawn) => spawn.kind === 'ladder' && !spawn.name.endsWith('down'));
    expect(ladder).toBeTruthy();
    player.x = ladder!.x;
    player.y = ladder!.y;
    state.portalLockMs = 0;
    state.ladderHold = false;
    step(state, content, map);
    expect(Math.hypot(player.x - (ladder!.toX ?? 0), player.y - (ladder!.toY ?? 0))).toBeLessThan(4);
    const down = ladderAt(map, player.x, player.y);
    expect(down).toBeTruthy();
    player.x = down!.x;
    player.y = down!.y;
    state.portalLockMs = 0;
    state.ladderHold = false;
    step(state, content, map);
    expect(player.y).toBeGreaterThan(ladder!.y - 2);
  });

  it('keeps a ground wolf from biting a wall archer on the rampart', () => {
    const content = loadContent();
    const map = load('hoffender');
    const state = createWorld(content, map, 11, true);
    const archer = state.actors.find((actor) => actor.defId === 'wall_archer');
    expect(archer).toBeTruthy();
    const wolf = state.actors.find((actor) => actor.kind === 'mob' && !actor.ally && actor.defId.includes('wolf'));
    expect(wolf).toBeTruthy();
    wolf!.x = archer!.x;
    wolf!.y = archer!.y + 18;
    wolf!.hate = [{ id: archer!.id, amount: 20 }];
    const hp = archer!.hp;
    for (let i = 0; i < 90; i++) step(state, content, map);
    expect(archer!.hp).toBe(hp);
  });

  it('enters a widened Hoffender house and keeps SAVE_VERSION 3', () => {
    const content = loadContent();
    const map = load('hoffender');
    const house = load('house');
    const state = createWorld(content, map, 3, true);
    const player = getPlayer(state);
    const door = map.spawns.find((spawn) => spawn.kind === 'door' && spawn.toZone === 'house');
    expect(door).toBeTruthy();
    player.x = door!.x;
    player.y = door!.y;
    state.portalLockMs = 0;
    const events = step(state, content, map);
    expect(events.some((event) => event.type === 'zone' && event.zoneId === 'house')).toBe(true);
    expect(state.houseReturn?.zoneId).toBe('hoffender');
    expect(SAVE_VERSION).toBe(3);
    const saved = captureSave(state);
    expect(saved.version).toBe(3);
    expect(migrateSave(saved)?.houseReturn?.zoneId).toBe('hoffender');
    void house;
    void applyIntent;
  });
});
