import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { describe, expect, it } from 'vitest';
import { loadContent } from './content';
import { parseTiledMap, bodyBlocked, tileOf, type TiledJson } from './map';
import { createWorld, getPlayer } from './state';
import { SAVE_VERSION, applySave, captureSave, migrateSave } from './save';
import { startSiege, tendSiege, holdsPeace, combatLogNear } from './siege';
import { resolveStrike } from './systems';
import { step } from './step';
import { isWalledCity, prepareCityGates } from './cityGates';

const content = loadContent();

function hoffender() {
  const raw = JSON.parse(readFileSync(join(process.cwd(), 'src/assets/hoffender.tmj'), 'utf8')) as TiledJson;
  return parseTiledMap(raw);
}

describe('siege breaches', () => {
  it('opens a Hoffender curtain, lets feet through, then seals and keeps SAVE_VERSION 3', () => {
    const map = hoffender();
    prepareCityGates(map);
    expect(isWalledCity(map)).toBe(true);
    const state = createWorld(content, map, 11);
    state.prologue = 'done';
    const events: string[] = [];
    const opened = startSiege(state, content, map, (event) => {
      if (event.type === 'log' || event.type === 'siege') events.push(event.text);
    });
    expect(opened).toBe(true);
    expect(state.siege?.active).toBe(true);
    expect(state.siege?.tiles.length).toBeGreaterThan(0);
    const tile = state.siege!.tiles[0]!;
    expect(map.collision[tile.ty * map.width + tile.tx]).toBe(0);
    const mid = { x: tile.tx * 16 + 8, y: tile.ty * 16 + 8 };
    expect(bodyBlocked(map, mid.x, mid.y, 2, 2, false)).toBe(false);
    expect(holdsPeace(state, map, state.siege!.innerX, state.siege!.innerY)).toBe(false);
    expect(events.some((line) => /breach/i.test(line))).toBe(true);

    const player = getPlayer(state);
    player.x = mid.x;
    player.y = mid.y;
    for (const raider of state.actors.filter((actor) => actor.siegeRaider)) {
      raider.alive = false;
      raider.hp = 0;
    }
    if (state.siege) state.siege.killed = state.siege.total;
    tendSiege(state, content, map, () => undefined);
    expect(state.siege?.active).toBe(false);
    expect(map.collision[tile.ty * map.width + tile.tx]).toBe(tile.collision);
    expect(bodyBlocked(map, player.x, player.y, 5, 3, false)).toBe(false);
    expect(SAVE_VERSION).toBe(3);
  });

  it('loads an older v3 save with no siege field', () => {
    const map = hoffender();
    const state = createWorld(content, map, 3);
    const save = captureSave(state, 1);
    delete (save as { siege?: unknown }).siege;
    const migrated = migrateSave(save);
    expect(migrated?.version).toBe(3);
    expect(migrated?.siege).toBeUndefined();
    const again = createWorld(content, map, 4);
    expect(applySave(again, content, map, save)).toBe('');
    expect(again.siege).toBeNull();
  });

  it('withholds kill experience when only a distant guard struck the foe', () => {
    const map = hoffender();
    const state = createWorld(content, map, 9);
    const player = getPlayer(state);
    const guard = state.actors.find((actor) => actor.ally && actor.defId === 'town_guard') ?? {
      ...player,
      id: 'guard_test',
      kind: 'mob' as const,
      defId: 'town_guard',
      ally: true,
      name: 'gate guard',
    };
    if (!state.actors.includes(guard as typeof player)) state.actors.push(guard as typeof player);
    const wolf = state.actors.find((actor) => actor.kind === 'mob' && !actor.ally && !actor.pet);
    expect(wolf).toBeTruthy();
    wolf!.x = player.x + 400;
    wolf!.y = player.y + 400;
    (guard as typeof player).x = player.x + 420;
    (guard as typeof player).y = player.y + 420;
    const before = state.xp;
    resolveStrike(state, content, map, guard as typeof player, wolf!, { n: 1, sides: 1, bonus: 400 }, 40, true, 'strike', () => undefined);
    expect(wolf!.alive).toBe(false);
    expect(state.xp).toBe(before);
    expect(combatLogNear(state, guard as typeof player, wolf!)).toBe(false);
  });

  it('starts from ?siege=1 on the next ticks', () => {
    const map = hoffender();
    const state = createWorld(content, map, 5, true);
    state.forceSiege = true;
    state.prologue = 'done';
    for (let i = 0; i < 3; i++) step(state, content, map);
    expect(state.siege?.active).toBe(true);
    const tile = state.siege!.tiles[0]!;
    const at = tileOf(map, tile.tx * 16 + 8, tile.ty * 16 + 8);
    expect(at.tx).toBe(tile.tx);
  });
});
