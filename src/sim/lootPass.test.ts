import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { describe, expect, it } from 'vitest';
import { loadContent } from './content';
import { isGearItem, lootBand, ORPHAN_CHARTS, PITY_DRY_KILLS, rewriteFringeLoot, STARTING_CITY_VENDORS } from './lootPass';
import { applyTownFringe, fringeStandIn } from './townFringe';
import { isSafe, parseTiledMap, type TiledJson } from './map';
import { applySave, captureSave, migrateSave, SAVE_VERSION } from './save';
import { blankActor, createWorld, getPlayer } from './state';
import { resolveStrike } from './systems';
import { wearRefusal } from './wear';
import type { ItemDef, MapData } from './types';

const content = loadContent();
const HOFFENDER_RAW = JSON.parse(readFileSync(join(process.cwd(), 'src/assets/hoffender.tmj'), 'utf8')) as TiledJson;
let hoffenderMap: MapData | null = null;

function hoffender(): MapData {
  if (!hoffenderMap) hoffenderMap = parseTiledMap(HOFFENDER_RAW);
  return hoffenderMap;
}

function freshHoffender(): MapData {
  return parseTiledMap(HOFFENDER_RAW);
}

function gearLoot(mobId: string) {
  const mob = content.mobs[mobId];
  return mob.loot.filter((entry) => isGearItem(content.items[entry.itemId]));
}

function obtainableIds(): Set<string> {
  const ids = new Set<string>();
  for (const mob of Object.values(content.mobs)) {
    if (mob.id.startsWith('fringe_')) continue;
    for (const entry of mob.loot) ids.add(entry.itemId);
  }
  for (const vendor of content.merchant.vendors) {
    for (const row of vendor.stock) ids.add(row.itemId);
  }
  for (const quest of content.quests) {
    if (quest.rewardItem) ids.add(quest.rewardItem);
  }
  return ids;
}

function bandOf(item: ItemDef): 1 | 2 | 3 | 4 | 5 {
  if (item.reqLevel) return lootBand(item.reqLevel);
  if (item.tier === 1) return 1;
  if (item.tier === 2) return 2;
  if (item.tier === 3) return 3;
  if (item.tier === 4) return 4;
  return 1;
}

describe('v0.4.0 loot pass', () => {
  it('gives every authored regular monster a 3–6% gear drop', () => {
    const regular = Object.values(content.mobs).filter((mob) => !mob.named && !mob.rare && !mob.id.startsWith('fringe_'));
    expect(regular).toHaveLength(211);
    for (const mob of regular) {
      const gear = gearLoot(mob.id);
      expect(gear.length, mob.id).toBeGreaterThan(0);
      for (const entry of gear) {
        expect(entry.chance, `${mob.id} ${entry.itemId}`).toBeGreaterThanOrEqual(0.03);
        expect(entry.chance, `${mob.id} ${entry.itemId}`).toBeLessThanOrEqual(0.06);
        const item = content.items[entry.itemId];
        expect((item.reqLevel ?? 1) <= Math.max(5, mob.level + 2), `${mob.id} leaked ${entry.itemId}`).toBe(true);
      }
    }
  });

  it('gives all 49 named and rare bosses multi-drop gear tables', () => {
    const bosses = Object.values(content.mobs).filter((mob) => mob.named);
    expect(bosses).toHaveLength(49);
    for (const mob of bosses) {
      const gear = gearLoot(mob.id);
      const distinct = new Set(gear.map((entry) => entry.itemId));
      expect(distinct.size, mob.id).toBeGreaterThanOrEqual(2);
      expect(distinct.size, mob.id).toBeLessThanOrEqual(4);
    }
    for (const id of ['bramblejack', 'grum_ashhand', 'wrecker_holt', 'zorvath', 'scalemaw', 'captain_veth', 'pale_cantor', 'seal_warden', 'torvak', 'vaelen']) {
      expect(gearLoot(id).length, id).toBeGreaterThanOrEqual(2);
    }
  });

  it('stocks gear in all 10 starting cities and the 7 orphan charts', () => {
    for (const [city, npcId] of Object.entries(STARTING_CITY_VENDORS)) {
      const vendor = content.merchant.vendors.find((entry) => entry.npcId === npcId);
      expect(vendor, city).toBeTruthy();
      const gear = vendor!.stock.filter((row) => isGearItem(content.items[row.itemId]));
      expect(gear.length, city).toBeGreaterThan(0);
    }
    const sold = new Set(content.merchant.vendors.flatMap((vendor) => vendor.stock.map((row) => row.itemId)));
    const charts = Object.values(content.items).filter((item) => item.kind === 'chart');
    expect(charts).toHaveLength(67);
    for (const chart of charts) expect(sold.has(chart.id), chart.id).toBe(true);
    for (const row of ORPHAN_CHARTS) expect(sold.has(row.itemId), row.itemId).toBe(true);
  });

  it('offers 3–5 viable gear choices in every level tier and archetype', () => {
    const have = obtainableIds();
    const archetypes: { id: string; classId: string; match: (item: ItemDef) => boolean }[] = [
      { id: 'melee', classId: 'warrior', match: (item) => item.slot === 'primary' && (item.grip === 'axe' || item.grip === 'blade') },
      { id: 'tank', classId: 'paladin', match: (item) => (item.armorType === 'plate' || item.armorType === 'scale') && (item.ac ?? 0) > 0 },
      { id: 'ranged', classId: 'ranger', match: (item) => item.grip === 'bow' || (item.armorType === 'leather' && Boolean(item.bonuses?.dex || item.bonuses?.agi)) },
      { id: 'monk', classId: 'warden', match: (item) => item.grip === 'fist' || item.grip === 'staff' },
      { id: 'caster', classId: 'wizard', match: (item) => item.armorType === 'cloth' || item.grip === 'staff' || Boolean(item.bonuses?.int || item.bonuses?.mana) },
      { id: 'healer', classId: 'cleric', match: (item) => item.armorType === 'cloth' || item.armorType === 'plate' || Boolean(item.bonuses?.wis || item.bonuses?.mana) },
    ];
    const state = createWorld(content, hoffender(), 7);
    for (const band of [1, 2, 3, 4, 5] as const) {
      for (const archetype of archetypes) {
        state.classId = archetype.classId;
        state.level = band * 10;
        const options = Object.values(content.items).filter((item) => {
          if (!have.has(item.id) || !isGearItem(item)) return false;
          const itemBand = bandOf(item);
          if (itemBand !== band && !(band === 5 && item.tier === 4) && !(band === 1 && (item.reqLevel ?? 1) <= 10 && !item.tier)) return false;
          if (wearRefusal(state, item)) return false;
          return archetype.match(item);
        });
        const distinct = new Set(options.map((item) => item.id));
        expect(distinct.size, `${archetype.id} band ${band}`).toBeGreaterThanOrEqual(3);
      }
    }
  });

  it('keeps town-edge stand-ins on level-appropriate loot', () => {
    const king = content.mobs.vaelen;
    const stand = fringeStandIn(king);
    rewriteFringeLoot(stand, content.items);
    expect(stand.named).toBe(false);
    expect(stand.level).toBeLessThanOrEqual(5);
    for (const entry of stand.loot) {
      const item = content.items[entry.itemId];
      if (!isGearItem(item)) continue;
      expect(item.reqLevel ?? 1).toBeLessThanOrEqual(5);
      expect(item.id.startsWith('chase_t5') || item.id.startsWith('named_t5')).toBe(false);
    }
    const map = freshHoffender();
    applyTownFringe(map, content);
    for (const mob of Object.values(content.mobs)) {
      if (!mob.id.startsWith('fringe_')) continue;
      for (const entry of mob.loot) {
        const item = content.items[entry.itemId];
        if (!isGearItem(item)) continue;
        expect((item.reqLevel ?? 1) <= 8, `${mob.id} ${item.id}`).toBe(true);
      }
    }
  });

  it('forces a named gear drop after a dry streak and loads legacy v3 saves', () => {
    expect(SAVE_VERSION).toBe(3);
    const map = hoffender();
    const state = createWorld(content, map, 11);
    const player = getPlayer(state);
    for (let y = 16; y < map.height * map.tileWidth; y += 16) {
      for (let x = 16; x < map.width * map.tileWidth; x += 16) {
        if (isSafe(map, x, y)) continue;
        player.x = x;
        player.y = y;
        y = map.height * map.tileWidth;
        break;
      }
    }
    const boss = blankActor({
      id: 'boss-1',
      kind: 'mob',
      defId: 'greymaw',
      name: 'Greymaw',
      sprite: 'wolf',
      x: player.x + 12,
      y: player.y,
      hp: 1,
      maxHp: 1,
      level: 6,
      social: 'wolf',
    });
    state.actors.push(boss);
    state.bossPity = { greymaw: PITY_DRY_KILLS };
    resolveStrike(state, content, map, player, boss, { n: 1, sides: 1, bonus: 40 }, 80, true, 'strike', () => undefined);
    const gearDrop = state.ground.some((pile) => pile.itemId && isGearItem(content.items[pile.itemId]));
    expect(gearDrop).toBe(true);
    expect(state.bossPity?.greymaw ?? 0).toBe(0);

    const legacy = {
      version: 3,
      savedAt: 1,
      zoneId: 'hoffender',
      x: 1600,
      y: 2100,
      facing: 's' as const,
      raceId: 'barbarian',
      classId: 'warrior',
      sex: 'female' as const,
      name: 'Bram',
      level: 4,
      xp: 12,
      hp: 40,
      mana: 0,
      focus: 0,
      copper: 20,
      baseStats: { str: 14, sta: 12, agi: 10, dex: 10, wis: 8, int: 6, cha: 8 },
      bags: [{ itemId: 'threadbare_sack', slots: [null, null, null, null] }, null, null, null, null, null, null, null],
      equipment: { head: null, chest: 'cracked_leather_tunic', hands: null, legs: null, feet: 'cracked_leather_boots', primary: 'worn_axe', secondary: null },
      quests: { wolf_pelts: { stage: 'active' as const, progress: 1 } },
      learned: ['kick'],
      loadout: ['kick', '', '', '', ''],
      charts: ['hoffender'],
      petOrder: 'follow' as const,
      factions: {},
    };
    const migrated = migrateSave(legacy);
    expect(migrated?.equipment.ring ?? null).toBeNull();
    expect(migrated?.equipment.charm ?? null).toBeNull();
    expect(migrated?.equipment.light ?? null).toBeNull();
    const loaded = createWorld(content, map, 3);
    applySave(loaded, content, map, legacy);
    expect(loaded.equipment.ring ?? null).toBeNull();
    expect(loaded.equipment.charm ?? null).toBeNull();
    loaded.equipment.ring = 'ring_t1_band';
    loaded.equipment.charm = 'charm_t1_heart';
    loaded.bossPity = { greymaw: 2 };
    const captured = captureSave(loaded, 2);
    expect(captured.equipment.ring).toBe('ring_t1_band');
    expect(captured.equipment.charm).toBe('charm_t1_heart');
    expect(captured.bossPity?.greymaw).toBe(2);
    expect(SAVE_VERSION).toBe(3);
  });

  it('adds bows, fists, scale off-hands, lights, rings, charms, and named slot pieces', () => {
    const bows = Object.values(content.items).filter((item) => item.grip === 'bow');
    const fists = Object.values(content.items).filter((item) => item.grip === 'fist');
    expect(bows.length).toBeGreaterThanOrEqual(6);
    expect(fists.length).toBeGreaterThanOrEqual(6);
    expect(content.items.scale_t1_secondary.slot).toBe('secondary');
    expect(content.items.scale_t4_secondary.armorType).toBe('scale');
    expect(Object.values(content.items).filter((item) => item.slot === 'light').length).toBeGreaterThan(1);
    expect(Object.values(content.items).filter((item) => item.slot === 'ring').length).toBeGreaterThanOrEqual(15);
    expect(Object.values(content.items).filter((item) => item.slot === 'charm').length).toBeGreaterThanOrEqual(15);
    for (const slot of ['hands', 'legs', 'feet', 'secondary'] as const) {
      expect(Object.values(content.items).some((item) => item.id.startsWith('named_') && item.slot === slot), slot).toBe(true);
    }
    expect(content.items.iron_breastplate.bonuses?.str).toBeGreaterThan(0);
    expect(content.items.leather_tunic.bonuses?.dex).toBeGreaterThan(0);
    expect(content.items.wool_robe.bonuses?.mana).toBeGreaterThan(0);
    expect(content.items.scale_t2_chest.resists?.fire).toBeGreaterThan(0);
  });
});
