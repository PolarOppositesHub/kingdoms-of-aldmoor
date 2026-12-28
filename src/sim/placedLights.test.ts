import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { describe, expect, it } from 'vitest';
import { loadContent } from './content';
import { applyIntent } from './intents';
import { parseTiledMap, type TiledJson } from './map';
import { applySave, captureSave, migrateSave, SAVE_VERSION } from './save';
import { createWorld, getPlayer } from './state';
import { ensureStarterTorches, placeTorch, pickupTorch, torchCount } from './placedLights';
import { zoneTorchPosts } from './zoneLights';

const content = loadContent();

function load(zone = 'hoffender') {
  const path = zone === 'hoffender' ? join(process.cwd(), 'src', 'assets', 'hoffender.tmj') : join(process.cwd(), 'src', 'assets', 'zones', `${zone}.tmj`);
  return parseTiledMap(JSON.parse(readFileSync(path, 'utf8')) as TiledJson);
}

describe('torches and placed lights', () => {
  it('gives a new hero torches and keeps SAVE_VERSION 3', () => {
    const map = load();
    const state = createWorld(content, map, 21, true);
    expect(SAVE_VERSION).toBe(3);
    expect(content.items.torch?.slot).toBe('light');
    expect(torchCount(state)).toBeGreaterThanOrEqual(3);
    expect(state.equipment.light ?? null).toBeNull();
  });

  it('loads an older save with no light slot and no planted torches', () => {
    const map = load();
    const state = createWorld(content, map, 22, true);
    const save = captureSave(state, 1);
    const older = { ...save, equipment: { ...save.equipment }, placedLights: undefined };
    delete (older.equipment as { light?: string | null }).light;
    const migrated = migrateSave(older);
    expect(migrated?.version).toBe(3);
    expect(migrated?.equipment.light ?? null).toBeNull();
    expect(migrated?.placedLights ?? []).toEqual([]);
    const loaded = createWorld(content, map, 23, true);
    expect(applySave(loaded, content, map, older)).not.toBeNull();
    expect(loaded.placedLights).toEqual([]);
    expect(torchCount(loaded)).toBeGreaterThan(0);
  });

  it('plants a torch, saves it, and picks it back up', () => {
    const map = load();
    const state = createWorld(content, map, 24, true);
    state.prologue = 'done';
    const before = torchCount(state);
    expect(placeTorch(state, content, map)).toBe(true);
    expect(state.placedLights).toHaveLength(1);
    expect(state.placedLights[0]?.kind).toBe('torch');
    expect(torchCount(state)).toBe(before - 1);
    const saved = captureSave(state, 2);
    expect(saved.placedLights).toHaveLength(1);
    const again = createWorld(content, map, 25, true);
    expect(applySave(again, content, map, saved)).not.toBeNull();
    expect(again.placedLights).toHaveLength(1);
    const player = getPlayer(again);
    const light = again.placedLights[0]!;
    player.x = light.x;
    player.y = light.y;
    expect(pickupTorch(again, content, light.id)).toBe(true);
    expect(again.placedLights).toHaveLength(0);
  });

  it('equips a torch into the light slot', () => {
    const map = load();
    const state = createWorld(content, map, 26, true);
    state.prologue = 'done';
    let bag = -1;
    let slot = -1;
    for (let b = 0; b < state.bags.length; b++) {
      const held = state.bags[b];
      if (!held) continue;
      const index = held.slots.findIndex((entry) => entry?.itemId === 'torch');
      if (index >= 0) {
        bag = b;
        slot = index;
        break;
      }
    }
    expect(bag).toBeGreaterThanOrEqual(0);
    applyIntent(state, { type: 'equip', bag, slot }, content, map);
    expect(state.equipment.light).toBe('torch');
  });

  it('marks torch posts in Hoffender and on the Frostmere road', () => {
    expect(zoneTorchPosts(load('hoffender')).length).toBeGreaterThan(4);
    expect(zoneTorchPosts(load('thornhaven')).length).toBeGreaterThan(0);
    expect(zoneTorchPosts(load('frostfang')).length).toBeGreaterThan(0);
  });

  it('does not restock torches a hero already planted', () => {
    const map = load();
    const state = createWorld(content, map, 27, true);
    state.placedLights = [{ id: 'light-1', kind: 'torch', zoneId: 'hoffender', x: 10, y: 10 }];
    for (const bag of state.bags) {
      if (!bag) continue;
      for (let slot = 0; slot < bag.slots.length; slot++) {
        if (bag.slots[slot]?.itemId === 'torch') bag.slots[slot] = null;
      }
    }
    state.equipment.light = null;
    ensureStarterTorches(state, content);
    expect(torchCount(state)).toBe(0);
  });
});
