import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { describe, expect, it } from 'vitest';
import { loadContent } from './content';
import { parseTiledMap, type TiledJson } from './map';
import { applySave, migrateSave } from './save';
import { createWorld, getPlayer } from './state';

/**
 * A hero saved on main before Build 2. The shape is version 3: bags, name,
 * camera zoom, and no Build 2 fields. It must still load.
 */
const preBuild2 = {
  version: 3,
  savedAt: 1710000000000,
  zoneId: 'hoffender',
  x: 1600,
  y: 2100,
  facing: 's' as const,
  raceId: 'barbarian',
  classId: 'warrior',
  sex: 'female' as const,
  name: 'Bram',
  level: 4,
  xp: 120,
  hp: 40,
  mana: 0,
  focus: 0,
  copper: 85,
  baseStats: { str: 15, sta: 12, agi: 10, dex: 9, wis: 8, int: 6, cha: 8 },
  bags: [
    {
      itemId: 'threadbare_sack',
      slots: [
        { itemId: 'wolf_pelt', qty: 3 },
        { itemId: 'trail_ration', qty: 1 },
        null,
        null,
      ],
    },
    null,
    null,
    null,
    null,
    null,
    null,
    null,
  ],
  equipment: {
    head: null,
    chest: 'cracked_leather_tunic',
    hands: null,
    legs: null,
    feet: 'cracked_leather_boots',
    primary: 'worn_axe',
    secondary: null,
  },
  quests: { wolf_pelts: { stage: 'active' as const, progress: 1 } },
  learned: ['kick'],
  loadout: ['kick', '', '', '', ''],
  charts: ['hoffender'],
  petOrder: 'follow' as const,
  petStance: 'follow' as const,
  factions: { hoffender: 10 },
  bindZone: 'hoffender',
  bindX: 1500,
  bindY: 2000,
  autoAttackOffOnKill: true,
  cameraZoom: 3.5,
};

describe('pre-Build 2 saves', () => {
  it('loads a version 3 hero from before this build', () => {
    const save = migrateSave(preBuild2);
    expect(save).toBeTruthy();
    expect(save?.name).toBe('Bram');
    expect(save?.zoneId).toBe('hoffender');
    expect(save?.copper).toBe(85);
    expect(save?.bags?.[0]?.slots[0]).toEqual({ itemId: 'wolf_pelt', qty: 3 });
    expect(save?.cameraZoom).toBe(3.5);
    expect(save?.quests.wolf_pelts.stage).toBe('active');

    const content = loadContent();
    const raw = JSON.parse(readFileSync(join(process.cwd(), 'src/assets/hoffender.tmj'), 'utf8')) as TiledJson;
    const map = parseTiledMap(raw);
    const state = createWorld(content, map, 3);
    applySave(state, content, map, save!);
    const player = getPlayer(state);
    expect(player.name).toBe('Bram');
    expect(state.level).toBe(4);
    expect(state.copper).toBe(85);
    expect(state.zoneId).toBe('hoffender');
    expect(player.hp).toBeGreaterThan(0);
  });
});
