import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { describe, expect, it } from 'vitest';
import { loadContent } from './content';
import { parseTiledMap, type TiledJson } from './map';
import { applySave, migrateSave } from './save';
import { createWorld, getPlayer } from './state';
import { restoreSave } from '../game/storage';

/**
 * A hero saved on main before the Phone loop. Version 3, no phone field.
 * It must load with progress intact and an empty camp board.
 */
const prePhone = {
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
  level: 6,
  xp: 40,
  hp: 52,
  mana: 0,
  focus: 0,
  copper: 140,
  baseStats: { str: 16, sta: 13, agi: 10, dex: 9, wis: 8, int: 6, cha: 8 },
  bags: [
    {
      itemId: 'threadbare_sack',
      slots: [
        { itemId: 'wolf_pelt', qty: 4 },
        { itemId: 'iron_ore', qty: 2 },
        { itemId: 'trail_ration', qty: 1 },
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
  quests: { wolf_pelts: { stage: 'done' as const, progress: 4 } },
  learned: ['kick', 'taunt'],
  loadout: ['kick', 'taunt', '', '', ''],
  charts: ['hoffender'],
  petOrder: 'follow' as const,
  petStance: 'follow' as const,
  factions: { hoffender: 12 },
  bindZone: 'hoffender',
  bindX: 1500,
  bindY: 2000,
  autoAttackOffOnKill: true,
  prologue: 'done' as const,
};

describe('pre-Phone-loop saves', () => {
  it('loads a main save with no phone field and keeps the hero', () => {
    const save = migrateSave(prePhone);
    expect(save).toBeTruthy();
    expect(save?.name).toBe('Bram');
    expect(save?.level).toBe(6);
    expect(save?.copper).toBe(140);
    expect(save?.phone?.bounties ?? []).toEqual([]);
    expect(save?.phone?.lots ?? []).toEqual([]);
    expect(JSON.stringify(save)).not.toMatch(/streak/i);

    const content = loadContent();
    const map = parseTiledMap(JSON.parse(readFileSync(join(process.cwd(), 'src/assets/hoffender.tmj'), 'utf8')) as TiledJson);
    const state = createWorld(content, map, 4);
    const note = applySave(state, content, map, prePhone);
    expect(note).not.toBeNull();
    const player = getPlayer(state);
    expect(player.name).toBe('Bram');
    expect(state.level).toBe(6);
    expect(state.copper).toBe(140);
    expect(state.quests.wolf_pelts.stage).toBe('done');
    expect(state.bags[0]?.slots[0]).toEqual({ itemId: 'wolf_pelt', qty: 4 });
    expect(state.phone.bounties).toEqual([]);
    expect(state.ui.panel).toBe('none');
  });

  it('does not open a welcome sheet when an old save had nothing resolve', () => {
    const content = loadContent();
    const map = parseTiledMap(JSON.parse(readFileSync(join(process.cwd(), 'src/assets/hoffender.tmj'), 'utf8')) as TiledJson);
    const state = createWorld(content, map, 5);
    restoreSave(state, content, map, migrateSave(prePhone)!);
    expect(state.ui.panel).not.toBe('welcome');
    expect(getPlayer(state).name).toBe('Bram');
  });
});
