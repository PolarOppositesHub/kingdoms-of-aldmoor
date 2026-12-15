import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { describe, expect, it } from 'vitest';
import { loadContent } from './content';
import { rarityOf } from './gear';
import { parseTiledMap, type TiledJson } from './map';
import { applyIntent } from './intents';
import { resolveStrike } from './systems';
import { applySave, captureSave, migrateSave } from './save';
import { step } from './step';
import { createWorld, getPlayer } from './state';
import { offerJunk, barterLines, clearTray } from '../ui/barter';
import type { GameApi } from '../game/api';

/**
 * A hero saved on main before the Fun build. Version 3, plain stacks, no rarity,
 * no prologue field. It must still load. Junk reads as gray. Other gear reads as white.
 */
const preFun = {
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
        { itemId: 'iron_ore', qty: 4 },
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

describe('pre-Fun build saves', () => {
  it('loads a version 3 hero and defaults item rarity', () => {
    const save = migrateSave(preFun);
    expect(save).toBeTruthy();
    expect(save?.prologue).toBe('done');
    expect(save?.raid).toBeUndefined();
    expect(save?.name).toBe('Bram');
    expect(save?.bags?.[0]?.slots[0]).toEqual({ itemId: 'wolf_pelt', qty: 3 });
    expect(save?.bags?.[0]?.slots[1]).toEqual({ itemId: 'iron_ore', qty: 4 });
    expect(save?.worn).toEqual({});

    const content = loadContent();
    expect(content.items.iron_ore.kind).toBe('material');
    expect(content.items.wolf_pelt.kind).toBe('junk');
    expect(rarityOf(content.items.wolf_pelt)).toBe('gray');
    expect(rarityOf(content.items.iron_ore)).toBe('white');
    expect(rarityOf(content.items.worn_axe)).toBe('white');
    expect(rarityOf(content.items.cracked_leather_tunic)).toBe('white');

    const raw = JSON.parse(readFileSync(join(process.cwd(), 'src/assets/hoffender.tmj'), 'utf8')) as TiledJson;
    const map = parseTiledMap(raw);
    const state = createWorld(content, map, 3);
    applySave(state, content, map, save!);
    const player = getPlayer(state);
    expect(player.name).toBe('Bram');
    expect(state.level).toBe(4);
    expect(state.copper).toBe(85);
    expect(state.prologue).toBe('done');
    expect(state.quests.wolf_pelts.stage).toBe('active');
    expect(player.hp).toBeGreaterThan(0);
  });

  it('round-trips a green affix and does not send an old hero through the raid', () => {
    const content = loadContent();
    const raw = JSON.parse(readFileSync(join(process.cwd(), 'src/assets/hoffender.tmj'), 'utf8')) as TiledJson;
    const map = parseTiledMap(raw);
    const state = createWorld(content, map, 9);
    applySave(state, content, map, preFun);
    state.bags[0]!.slots[3] = {
      itemId: 'worn_axe',
      qty: 1,
      rarity: 'green',
      affixes: [{ id: 'crit5', label: '+5% crit', crit: 0.05 }],
    };
    const again = migrateSave(captureSave(state, 5));
    expect(again?.prologue).toBe('done');
    expect(again?.bags?.[0]?.slots[3]).toMatchObject({
      itemId: 'worn_axe',
      qty: 1,
      rarity: 'green',
      affixes: [{ id: 'crit5', label: '+5% crit', crit: 0.05 }],
    });
  });

  it('stages junk on the tray instead of selling it', () => {
    const content = loadContent();
    const raw = JSON.parse(readFileSync(join(process.cwd(), 'src/assets/hoffender.tmj'), 'utf8')) as TiledJson;
    const map = parseTiledMap(raw);
    const state = createWorld(content, map, 4);
    applySave(state, content, map, preFun);
    const copper = state.copper;
    clearTray();
    const api = { content } as GameApi;
    expect(offerJunk(state, api)).toBeGreaterThan(0);
    const lines = barterLines();
    expect(lines.some((line) => line.itemId === 'wolf_pelt' && line.side === 'give' && line.qty === 3)).toBe(true);
    expect(lines.some((line) => line.itemId === 'iron_ore')).toBe(false);
    expect(state.copper).toBe(copper);
  });

  it('starts a new hero in the goblin raid and levels them when it breaks', () => {
    const content = loadContent();
    const raw = JSON.parse(readFileSync(join(process.cwd(), 'src/assets/hoffender.tmj'), 'utf8')) as TiledJson;
    const map = parseTiledMap(raw);
    const state = createWorld(content, map, 11);
    applyIntent(
      state,
      { type: 'createHero', raceId: 'barbarian', classId: 'warrior', bonus: { str: 0, sta: 0, agi: 0, dex: 0, wis: 0, int: 0, cha: 0 }, name: 'Bram' },
      content,
      map,
    );
    expect(state.prologue).toBe('due');
    for (let i = 0; i < 5; i++) step(state, content, map);
    const goblins = state.actors.filter((actor) => actor.defId === 'raid_goblin');
    expect(goblins.length).toBeGreaterThan(0);
    expect(state.actors.some((actor) => actor.ally)).toBe(true);
    for (const goblin of goblins) {
      goblin.hp = 0;
      goblin.alive = false;
    }
    step(state, content, map);
    expect(state.prologue).toBe('done');
    expect(state.level).toBeGreaterThanOrEqual(2);
    expect(state.quests.whitepine_den?.stage).toBe('active');
    expect(state.raid?.rewarded).toBe(true);
    const greens = greenAxes(state);
    step(state, content, map);
    expect(greenAxes(state)).toBe(greens);
  });

  it('saves goblins already killed and resumes the rest, granting the reward once', () => {
    const content = loadContent();
    const raw = JSON.parse(readFileSync(join(process.cwd(), 'src/assets/hoffender.tmj'), 'utf8')) as TiledJson;
    const map = parseTiledMap(raw);
    const bonus = { str: 0, sta: 0, agi: 0, dex: 0, wis: 0, int: 0, cha: 0 };
    const state = createWorld(content, map, 12);
    applyIntent(state, { type: 'createHero', raceId: 'barbarian', classId: 'warrior', bonus, name: 'Bram' }, content, map);
    const before = captureSave(state);
    expect(before.raid).toBeUndefined();
    for (let i = 0; i < 5; i++) step(state, content, map);
    const total = state.raid?.total ?? 0;
    expect(total).toBeGreaterThan(1);
    const goblin = state.actors.find((actor) => actor.defId === 'raid_goblin' && actor.alive);
    expect(goblin).toBeTruthy();
    const player = getPlayer(state);
    player.x = goblin!.x;
    player.y = goblin!.y;
    resolveStrike(state, content, map, player, goblin!, { n: 1, sides: 1, bonus: 80 }, 40, true, 'strike', () => undefined);
    step(state, content, map);
    expect(state.raid?.killed).toBe(1);
    expect(state.prologue).toBe('due');
    expect(greenAxes(state)).toBe(0);
    const mid = captureSave(state);
    expect(mid.raid).toMatchObject({ total, killed: 1, rewarded: false });

    const resumed = createWorld(content, map, 13);
    applySave(resumed, content, map, mid);
    expect(resumed.raid?.killed).toBe(1);
    expect(resumed.prologue).toBe('due');
    for (let i = 0; i < 3; i++) step(resumed, content, map);
    const living = resumed.actors.filter((actor) => actor.defId === 'raid_goblin' && actor.alive);
    expect(living.length).toBe(total - 1);
    expect(greenAxes(resumed)).toBe(0);

    const hero = getPlayer(resumed);
    for (const foe of living) {
      hero.x = foe.x;
      hero.y = foe.y;
      resolveStrike(resumed, content, map, hero, foe, { n: 1, sides: 1, bonus: 80 }, 40, true, 'strike', () => undefined);
    }
    step(resumed, content, map);
    expect(resumed.prologue).toBe('done');
    expect(resumed.level).toBeGreaterThanOrEqual(2);
    expect(greenAxes(resumed)).toBe(1);
    const after = greenAxes(resumed);
    step(resumed, content, map);
    expect(greenAxes(resumed)).toBe(after);
    const saved = captureSave(resumed);
    const again = createWorld(content, map, 14);
    applySave(again, content, map, saved);
    for (let i = 0; i < 3; i++) step(again, content, map);
    expect(again.prologue).toBe('done');
    expect(greenAxes(again)).toBe(1);
    expect(again.level).toBe(resumed.level);
  });

  it('calls the hero back to the gate without repeating every tick', () => {
    const content = loadContent();
    const raw = JSON.parse(readFileSync(join(process.cwd(), 'src/assets/hoffender.tmj'), 'utf8')) as TiledJson;
    const map = parseTiledMap(raw);
    const state = createWorld(content, map, 15);
    applyIntent(
      state,
      { type: 'createHero', raceId: 'barbarian', classId: 'warrior', bonus: { str: 0, sta: 0, agi: 0, dex: 0, wis: 0, int: 0, cha: 0 }, name: 'Bram' },
      content,
      map,
    );
    for (let i = 0; i < 5; i++) step(state, content, map);
    const gate = state.raid;
    expect(gate).toBeTruthy();
    const player = getPlayer(state);
    player.x = gate!.gateX;
    player.y = gate!.gateY;
    state.raidBarkAt = 0;
    const atGate = step(state, content, map);
    expect(atGate.filter((event) => event.type === 'log' && event.text === 'Hold the gate!')).toHaveLength(0);
    player.x = gate!.gateX + 900;
    player.y = gate!.gateY;
    const calls = () => {
      let n = 0;
      for (let i = 0; i < 12; i++) {
        const events = step(state, content, map);
        n += events.filter((event) => event.type === 'log' && event.text === 'Hold the gate!').length;
      }
      return n;
    };
    expect(calls()).toBe(1);
    expect(calls()).toBe(0);
  });
});

function greenAxes(state: { bags: ({ slots: ({ itemId: string; rarity?: string } | null)[] } | null)[] }): number {
  let n = 0;
  for (const bag of state.bags) {
    for (const slot of bag?.slots ?? []) {
      if (slot?.itemId === 'worn_axe' && slot.rarity === 'green') n += 1;
    }
  }
  return n;
}
