import { readFileSync, readdirSync } from 'node:fs';
import { join } from 'node:path';
import { describe, expect, it } from 'vitest';
import { loadContent } from './content';
import { PNG } from 'pngjs';
import atlas from '../assets/atlas.json';
import { conColor, formatCoin, maxFocus, maxHp, petStrike, xpLossFraction, xpToNext, xpYield } from './formulas';
import { TARGET_GRACE_MS, applyIntent } from './intents';
import { askPrice, ivarIsBusy, mobRespawnDelay, RAGE_DECAY_PER_SEC, RAGE_GRACE_MS, regen, resolveStrike, turnInPelts } from './systems';
import { addItem, countItem, findStack, moveItem } from './bags';
import { applySave, captureSave, migrateSave, normalizeLoadout } from './save';
import { classListLabel, classesForAbility } from './wear';
import { itemIconKey } from './icons';
import { bodyBlocked, isSwimming, nearestStand, placeName } from './map';
import { gearRowForSex, raceGearRow } from './appearance';
import { applyHero, blankActor, commitZone, configurePlayer, createWorld, getPlayer, refreshGear, refreshMobActivity } from './state';
import abilitiesJson from '../content/abilities.json';
import iconMeta from '../assets/icons.json';
import { step } from './step';
import type { MapData } from './types';
import hoffenderRaw from '../assets/hoffender.tmj?raw';
import innRaw from '../assets/zones/inn.tmj?raw';
import warriorRaw from '../assets/zones/warrior.tmj?raw';
import wizardRaw from '../assets/zones/wizard.tmj?raw';
import barrowRaw from '../assets/zones/barrow.tmj?raw';
import frostfangRaw from '../assets/zones/frostfang.tmj?raw';
import { parseTiledMap, type TiledJson } from './map';

const content = loadContent();

function arena(): MapData {
  const width = 24;
  const height = 24;
  const collision = new Uint8Array(width * height);
  const safe = new Uint8Array(width * height);
  for (let y = 0; y < height; y++) {
    for (let x = 0; x < width; x++) {
      if (x === 0 || y === 0 || x === width - 1 || y === height - 1) collision[y * width + x] = 1;
      if (x >= 1 && x <= 5 && y >= 1 && y <= 5) safe[y * width + x] = 1;
      if (x === 12 && y >= 8 && y <= 16) collision[y * width + x] = 1;
    }
  }
  return {
    width,
    height,
    tileWidth: 16,
    collision,
    safe,
    ground: new Uint16Array(width * height).fill(1),
    scenery: new Uint8Array(width * height),
    swim: new Uint8Array(width * height),
    spawns: [],
    bind: { x: 40, y: 40 },
    zoneId: 'test',
    townName: 'Hoffender',
    wildsName: 'Frostmere Wilds',
  };
}

describe('formulas', () => {
  it('formats coin in tens', () => {
    expect(formatCoin(0)).toBe('0c');
    expect(formatCoin(14)).toBe('1s 4c');
    expect(formatCoin(50)).toBe('5s');
    expect(formatCoin(1234)).toBe('1p 2g 3s 4c');
  });

  it('uses the locked experience-loss table', () => {
    expect(xpLossFraction(1)).toBe(0);
    expect(xpLossFraction(4)).toBe(0);
    expect(xpLossFraction(5)).toBe(0.025);
    expect(xpLossFraction(9)).toBe(0.025);
    expect(xpLossFraction(10)).toBe(0.05);
  });

  it('colors relative level', () => {
    expect(conColor(1, 1)).toBe('white');
    expect(conColor(1, 2)).toBe('yellow');
    expect(conColor(1, 4)).toBe('red');
    expect(conColor(6, 2)).toBe('gray');
  });
});

describe('simulation', () => {
  it('stays serializable', () => {
    const state = createWorld(content, arena(), 1);
    expect(structuredClone(state).playerId).toBe('player');
  });

  it('slides along walls instead of entering them', () => {
    const map = arena();
    const state = createWorld(content, map, 2);
    const player = getPlayer(state);
    player.x = 24;
    player.y = 40;
    applyIntent(state, { type: 'move', x: -1, y: 0 }, content, map);
    for (let i = 0; i < 30; i++) step(state, content, map);
    expect(player.x).toBeGreaterThan(10);
    expect(bodyBlocked(map, player.x, player.y, 5, 3, false)).toBe(false);
  });

  it('paths around a wall', () => {
    const map = arena();
    const state = createWorld(content, map, 3);
    const player = getPlayer(state);
    player.x = 40;
    player.y = 12 * 16 + 8;
    state.tapToMove = true;
    applyIntent(state, { type: 'moveTo', x: 18 * 16 + 8, y: 12 * 16 + 8 }, content, map);
    for (let i = 0; i < 240; i++) step(state, content, map);
    expect(player.x).toBeGreaterThan(16 * 14);
  });

  it('buys, sells, and equips through intents', () => {
    const map = arena();
    map.spawns.push({ kind: 'npc', name: 'Brenna', x: 80, y: 80, defId: 'brenna', sprite: 'brenna' });
    const state = createWorld(content, map, 4);
    state.copper = 100;
    const brenna = state.actors.find((actor) => actor.defId === 'brenna');
    expect(brenna).toBeTruthy();
    state.ui = { panel: 'merchant', npcId: brenna!.id, nodeId: null, title: null, body: null };
    applyIntent(state, { type: 'buy', itemId: 'bearded_handaxe' }, content, map);
    expect(state.copper).toBe(57);
    const slot = findStack(state, 'bearded_handaxe');
    expect(slot).toBeTruthy();
    applyIntent(state, { type: 'equip', bag: slot!.bag, slot: slot!.slot }, content, map);
    expect(state.equipment.primary).toBe('bearded_handaxe');
    const old = findStack(state, 'worn_axe');
    expect(old).toBeTruthy();
    const before = state.copper;
    applyIntent(state, { type: 'sell', bag: old!.bag, slot: old!.slot }, content, map);
    expect(state.copper).toBe(before + content.items.worn_axe.value);
    applyIntent(state, { type: 'buy', itemId: 'trail_ration' }, content, map);
    state.ui.panel = 'none';
    const ration = findStack(state, 'trail_ration');
    expect(ration).toBeTruthy();
    getPlayer(state).hp = 10;
    applyIntent(state, { type: 'use', bag: ration!.bag, slot: ration!.slot }, content, map);
    expect(getPlayer(state).hp).toBe(28);
  });

  it('fights, loots, and socially pulls a second wolf', () => {
    const map = arena();
    map.spawns.push(
      { kind: 'mob', name: 'a', x: 160, y: 160, defId: 'young_wolf', sprite: 'young_wolf' },
      { kind: 'mob', name: 'b', x: 190, y: 170, defId: 'young_wolf', sprite: 'young_wolf' },
    );
    const first = createWorld(content, map, 11);
    const second = createWorld(content, map, 11);
    const wolf = first.actors.find((actor) => actor.kind === 'mob')!;
    const other = first.actors.filter((actor) => actor.kind === 'mob')[1];
    const player = getPlayer(first);
    player.hp = 200;
    player.maxHp = 200;
    player.x = wolf.x + 16;
    player.y = wolf.y;
    first.targetId = wolf.id;
    first.autoAttack = true;
    const events = applyIntent(first, { type: 'ability', id: 'kick' }, content, map);
    expect(events.some((event) => event.type === 'damage')).toBe(true);
    expect(wolf.hate.some((hate) => hate.id === 'player')).toBe(true);
    expect(other.hate.some((hate) => hate.id === 'player')).toBe(true);

    for (let i = 0; i < 500 && wolf.alive; i++) step(first, content, map);
    expect(wolf.alive).toBe(false);
    expect(first.xp).toBeGreaterThan(0);
    expect(first.ground.length + countItem(first, 'wolf_pelt') + countItem(first, 'wolf_tooth') + countItem(first, 'stringy_meat')).toBeGreaterThan(0);

    // Same seed and same opening kick produce the same remaining health.
    const firstWolfHpAfterKick = createWorld(content, map, 11);
    const a = firstWolfHpAfterKick.actors.find((actor) => actor.kind === 'mob')!;
    const p = getPlayer(firstWolfHpAfterKick);
    p.x = a.x + 16;
    p.y = a.y;
    firstWolfHpAfterKick.targetId = a.id;
    applyIntent(firstWolfHpAfterKick, { type: 'ability', id: 'kick' }, content, map);
    const mirror = createWorld(content, map, 11);
    const b = mirror.actors.find((actor) => actor.kind === 'mob')!;
    const q = getPlayer(mirror);
    q.x = b.x + 16;
    q.y = b.y;
    mirror.targetId = b.id;
    applyIntent(mirror, { type: 'ability', id: 'kick' }, content, map);
    expect(b.hp).toBe(a.hp);
  });

  it('does not aggro from inside the safe yard', () => {
    const map = arena();
    map.spawns.push({ kind: 'mob', name: 'a', x: 48, y: 48, defId: 'young_wolf', sprite: 'young_wolf' });
    const state = createWorld(content, map, 5);
    const player = getPlayer(state);
    player.x = 40;
    player.y = 40;
    expect(bodyBlocked(map, player.x, player.y, 5, 3, false)).toBe(false);
    for (let i = 0; i < 20; i++) step(state, content, map);
    const wolf = state.actors.find((actor) => actor.kind === 'mob')!;
    expect(wolf.hate).toEqual([]);
  });

  it('rejects a teleport unless debug is enabled', () => {
    const map = arena();
    const state = createWorld(content, map, 6);
    const player = getPlayer(state);
    const start = player.x;
    applyIntent(state, { type: 'debugTeleport', x: 200, y: 200 }, content, map);
    expect(player.x).toBe(start);
    state.debug = true;
    applyIntent(state, { type: 'debugTeleport', x: 200, y: 200 }, content, map);
    expect(player.x).toBe(200);
  });

  it('loads Hoffender with a warrior, a merchant, and wolves', () => {
    const map = parseTiledMap(JSON.parse(hoffenderRaw) as TiledJson);
    const state = createWorld(content, map, 7);
    const player = getPlayer(state);
    expect(bodyBlocked(map, player.x, player.y, 5, 3, false)).toBe(false);
    expect(map.width).toBe(256);
    expect(map.height).toBe(256);
    let trunks = 0;
    let bushes = 0;
    for (let i = 0; i < map.scenery.length; i++) {
      const kind = map.scenery[i];
      if (!kind) continue;
      expect(map.ground[i]).not.toBe(57);
      if (kind <= 9) {
        expect(map.collision[i]).toBe(1);
        trunks++;
      } else bushes++;
    }
    expect(trunks).toBeGreaterThan(800);
    expect(bushes).toBeGreaterThan(200);
    expect(state.actors.filter((actor) => actor.kind === 'npc').length).toBeGreaterThanOrEqual(7);
    expect(state.actors.some((actor) => actor.defId === 'brenna')).toBe(false);
    expect(state.actors.some((actor) => actor.defId === 'sigrun')).toBe(true);
    expect(state.actors.filter((actor) => actor.kind === 'mob' && !actor.dormant && actor.defId !== 'wall_guard' && actor.defId !== 'wall_archer').length).toBeLessThanOrEqual(40);
    expect(state.actors.filter((actor) => actor.kind === 'mob').length).toBeGreaterThanOrEqual(8);
    for (let i = 0; i < 30; i++) step(state, content, map);
    expect(player.alive).toBe(true);
  });
});

describe('Hoffender and the Frostmere Wilds', () => {
  it('names the ground outside the gate and seats Jarl Freya where she can be reached', () => {
    const map = parseTiledMap(JSON.parse(hoffenderRaw) as TiledJson);
    expect(map.townName).toBe('Hoffender');
    expect(map.wildsName).toBe('Frostmere Wilds');
    expect(map.spawns.some((spawn) => spawn.kind === 'label' && spawn.name === 'Frostmere Wilds')).toBe(true);
    expect(map.spawns.some((spawn) => spawn.kind === 'label' && spawn.name === 'Hoffender')).toBe(true);
    expect(map.spawns.some((spawn) => spawn.kind === 'label' && spawn.name === 'Mead Hall')).toBe(true);

    const state = createWorld(content, map, 21);
    const player = getPlayer(state);
    expect(placeName(map, player.x, player.y)).toBe('Hoffender - Frostmere Wilds');

    const wildsLabel = map.spawns.find((spawn) => spawn.kind === 'label' && spawn.name === 'Frostmere Wilds');
    expect(wildsLabel).toBeTruthy();
    expect(placeName(map, wildsLabel!.x, wildsLabel!.y)).toMatch(/ - Frostmere Wilds$/);

    const freya = state.actors.find((actor) => actor.defId === 'freya');
    expect(freya?.name).toBe('Jarl Freya Halvarddottir');
    expect(bodyBlocked(map, freya!.x, freya!.y, 5, 3, false)).toBe(false);
    expect(placeName(map, freya!.x, freya!.y)).toBe('Hoffender - Frostmere Wilds');

    applyIntent(state, { type: 'talkTo', id: freya!.id }, content, map);
    for (let i = 0; i < 1200 && state.ui.panel !== 'dialogue'; i++) step(state, content, map);
    expect(state.ui.panel).toBe('dialogue');
    expect(state.ui.npcId).toBe(freya!.id);
    expect(state.ui.nodeId).toBe('start');
    expect(content.dialogue.freya.start.text).toMatch(/mead hall/i);
    expect(content.dialogue.freya.wilds.text).toMatch(/Frostmere Wilds/);
    expect(content.dialogue.soren.rule.text).toMatch(/Jarl Freya Halvarddottir/);
    expect(content.dialogue.soren.rule.text).toMatch(/guards answer to her word/i);

    applyIntent(state, { type: 'choice', index: 2 }, content, map);
    expect(state.ui.nodeId).toBe('wilds');
  });

  it('does not keep placeholder names for this wilds zone', () => {
    const files = ['src/content/dialogue.json', 'README.md', 'docs/design-doc-v0.2.md', 'index.html', 'src/ui/hud.ts', 'src/sim/state.ts'];
    for (const file of files) {
      const text = readFileSync(join(process.cwd(), file), 'utf8');
      expect(text, file).not.toMatch(/Hoffender Tundra|Grey Barrens|gathered families/);
    }
  });
});

describe('wizard and the pelt quest', () => {
  it('lets a barbarian wizard spend mana on a bolt and slow a pack', () => {
    const map = arena();
    map.spawns.push(
      { kind: 'mob', name: 'a', x: 16 * 16 + 8, y: 12 * 16 + 8, defId: 'young_wolf', sprite: 'young_wolf' },
      { kind: 'mob', name: 'b', x: 18 * 16 + 8, y: 12 * 16 + 8, defId: 'young_wolf', sprite: 'young_wolf' },
      { kind: 'mob', name: 'c', x: 40, y: 40, defId: 'young_wolf', sprite: 'young_wolf' },
    );
    const state = createWorld(content, map, 9);
    const bonus = { str: 0, sta: 0, agi: 0, dex: 0, wis: 0, int: 2, cha: 0 };
    expect(applyHero(state, content, 'barbarian', 'wizard', bonus)).toBe(false);
    expect(applyHero(createWorld(content, arena(), 3), content, 'human', 'wizard', bonus)).toBe(true);
    expect(applyHero(createWorld(content, arena(), 4), content, 'human', 'shaman', bonus)).toBe(false);
    expect(applyHero(createWorld(content, arena(), 5), content, 'human', 'enchanter', bonus)).toBe(false);
    expect(applyHero(createWorld(content, arena(), 6), content, 'human', 'warden', bonus)).toBe(false);
    configurePlayer(state, content, 'wizard');
    state.baseStats.int += bonus.int + (content.roster.races.find((race) => race.id === 'barbarian')?.mods.int ?? 0);
    state.stats = { ...state.baseStats };
    refreshGear(state, content);
    const player = getPlayer(state);
    expect(player.sprite).toBe('body_m');
    expect(state.maxMana).toBeGreaterThan(20);
    expect(state.stats.int).toBe(content.classes.wizard.stats.int + content.roster.races[0].mods.int + 2 + (content.items.ash_staff.bonuses?.int ?? 0) + (content.items.tattered_robe.bonuses?.int ?? 0));
    const mana = state.mana;
    const near = state.actors.filter((actor) => actor.kind === 'mob' && actor.x > 100);
    player.x = 14 * 16 + 8;
    player.y = near[0].y;
    state.targetId = near[0].id;
    const before = near[0].hp;
    applyIntent(state, { type: 'ability', id: 'shardbolt' }, content, map);
    expect(state.mana).toBe(mana - 6);
    expect(near[0].hp).toBeLessThan(before);
    state.targetId = near[0].id;
    applyIntent(state, { type: 'ability', id: 'rimefield' }, content, map);
    expect(near[0].slowMs).toBeGreaterThan(0);
    expect(near[1].slowMs).toBeGreaterThan(0);
    expect(state.actors.find((actor) => actor.x === 40)?.slowMs).toBe(0);
    const blocked = state.mana;
    player.x = 8 * 16;
    player.y = 12 * 16;
    const far = near[0];
    far.x = 16 * 16;
    far.y = 12 * 16;
    state.targetId = far.id;
    applyIntent(state, { type: 'ability', id: 'shardbolt' }, content, map);
    expect(state.mana).toBe(blocked);
  });

  it('turns four pelts into a wolf helm', () => {
    const map = arena();
    const state = createWorld(content, map, 4);
    state.quests.wolf_pelts.stage = 'active';
    addItem(state, content, 'wolf_pelt', 4);
    const xp = state.xp;
    turnInPelts(state, content, () => undefined, 'helm');
    expect(state.quests.wolf_pelts.stage).toBe('done');
    expect(state.equipment.head).toBe('wolf_helm');
    expect(state.xp).toBeGreaterThan(xp);
    expect(countItem(state, 'wolf_pelt')).toBe(0);
  });
});

describe('gear and quests', () => {
  it('equips, describes, and can abandon the pelt quest without losing pelts', () => {
    for (const item of Object.values(content.items)) {
      expect(item.weight).toBeGreaterThan(0);
      expect(item.blurb.length).toBeGreaterThan(8);
    }
    const map = arena();
    const state = createWorld(content, map, 8);
    state.bags[1] = { itemId: 'threadbare_sack', slots: [null, null, null, null] };
    addItem(state, content, 'bearded_handaxe', 1);
    const slot = findStack(state, 'bearded_handaxe');
    expect(slot).toBeTruthy();
    applyIntent(state, { type: 'equip', bag: slot!.bag, slot: slot!.slot }, content, map);
    expect(state.equipment.primary).toBe('bearded_handaxe');
    expect(state.stats.str).toBe(state.baseStats.str + 1);
    applyIntent(state, { type: 'unequip', slot: 'primary' }, content, map);
    expect(state.equipment.primary).toBeNull();
    expect(findStack(state, 'bearded_handaxe')).toBeTruthy();

    state.quests.wolf_pelts.stage = 'active';
    addItem(state, content, 'wolf_pelt', 2);
    applyIntent(state, { type: 'abandonQuest', id: 'wolf_pelts' }, content, map);
    expect(state.quests.wolf_pelts.stage).toBe('none');
    expect(countItem(state, 'wolf_pelt')).toBe(2);
    expect(content.quests[0]?.reward).toMatch(/wolf-head helm/);
    expect(content.quests[0]?.reward).toMatch(/wolf-hide jerkin/);
  });
});

describe('armor shops', () => {
  const armor = Object.values(content.items).filter((item) => item.armorType);
  const slots = ['head', 'chest', 'hands', 'legs', 'feet', 'secondary'];

  it('stocks four tiers of plate, chain, leather, and cloth, and Zasar scale', () => {
    const scale = armor.filter((item) => item.armorType === 'scale');
    expect(scale.length).toBeGreaterThanOrEqual(20);
    for (const item of scale) expect(item.wearers).toEqual(['warrior', 'berserker']);
    for (const type of ['plate', 'chain', 'leather', 'cloth'] as const) {
      for (const slot of slots) {
        const line = armor.filter((item) => item.armorType === type && item.slot === slot && !item.id.startsWith('chase_') && !item.id.startsWith('named_')).sort((a, b) => (a.tier ?? 0) - (b.tier ?? 0));
        expect(line.map((item) => item.tier)).toEqual([1, 2, 3, 4]);
        for (let i = 1; i < line.length; i++) {
          expect(line[i].ac ?? 0).toBeGreaterThanOrEqual(line[i - 1].ac ?? 0);
          expect(line[i].weight).toBeGreaterThan(line[i - 1].weight);
          expect(line[i].value).toBeGreaterThan(line[i - 1].value);
        }
      }
    }
    const ivar = content.merchant.vendors.find((vendor) => vendor.npcId === 'ivar');
    const signe = content.merchant.vendors.find((vendor) => vendor.npcId === 'signe');
    const marta = content.merchant.vendors.find((vendor) => vendor.npcId === 'marta');
    expect(ivar?.stock).toHaveLength(36);
    expect(marta?.stock).toHaveLength(36);
    expect(signe?.stock.filter((row) => content.items[row.itemId].armorType)).toHaveLength(36);
    expect(signe?.stock.some((row) => content.items[row.itemId].kind === 'bag')).toBe(true);
    for (const row of ivar?.stock ?? []) {
      const item = content.items[row.itemId];
      expect(['plate', 'chain']).toContain(item.armorType);
      expect(row.price).toBe(item.value);
    }
    for (const row of signe?.stock ?? []) {
      const item = content.items[row.itemId];
      if (item.kind === 'bag') continue;
      expect(['cloth', 'leather']).toContain(item.armorType);
      expect(row.price).toBe(item.value);
    }
    expect(content.items.bronze_breastplate.value).toBeGreaterThan(content.items.bronze_chain_hauberk.value);
    expect(content.items.tattered_gloves.value).toBeLessThan(content.items.wool_robe.value);
  });

  it('lets a warrior wear plate and refuses it on a wizard', () => {
    const map = arena();
    const warrior = createWorld(content, map, 3);
    addItem(warrior, content, 'iron_helm', 1);
    const warriorHelm = findStack(warrior, 'iron_helm');
    applyIntent(warrior, { type: 'equip', bag: warriorHelm!.bag, slot: warriorHelm!.slot }, content, map);
    expect(warrior.equipment.head).toBe('iron_helm');

    const wizard = createWorld(content, map, 4);
    expect(applyHero(wizard, content, 'barbarian', 'wizard', { str: 0, sta: 0, agi: 0, dex: 0, wis: 0, int: 0, cha: 0 })).toBe(false);
    configurePlayer(wizard, content, 'wizard');
    addItem(wizard, content, 'iron_helm', 1);
    const wizardHelm = findStack(wizard, 'iron_helm');
    applyIntent(wizard, { type: 'equip', bag: wizardHelm!.bag, slot: wizardHelm!.slot }, content, map);
    expect(wizard.equipment.head).toBeNull();
    expect(wizard.log.at(-1)).toMatch(/Wizard cannot wear plate/);
    expect(findStack(wizard, 'iron_helm')).toBeTruthy();
  });

  it('gates a scale piece behind faction standing', () => {
    const map = arena();
    const state = createWorld(content, map, 5);
    content.items.scale_test = {
      id: 'scale_test',
      name: 'scale test',
      kind: 'armor',
      value: 10,
      stack: 1,
      blurb: 'test',
      weight: 1,
      slot: 'chest',
      ac: 18,
      armorType: 'scale',
      wearers: ['warrior', 'berserker'],
      faction: { id: 'zasariz', rank: 2 },
    };
    try {
      addItem(state, content, 'scale_test', 1);
      const held = findStack(state, 'scale_test');
      const slot = held!.slot;
      const bag = held!.bag;
      applyIntent(state, { type: 'equip', bag, slot }, content, map);
      expect(state.equipment.chest).toBe('cracked_leather_tunic');
      expect(state.log.at(-1)).toMatch(/zasariz standing 2/);
      state.factions.zasariz = 2;
      applyIntent(state, { type: 'equip', bag, slot }, content, map);
      expect(state.equipment.chest).toBe('scale_test');
    } finally {
      delete content.items.scale_test;
    }
  });
});

describe('save and classes', () => {
  it('rejects a barbarian wizard and migrates that save to a warrior', async () => {
    const { captureSave, migrateSave, applySave } = await import('./save');
    const map = arena();
    const state = createWorld(content, map, 11);
    expect(applyHero(state, content, 'barbarian', 'shaman', { str: 0, sta: 0, agi: 0, dex: 0, wis: 0, int: 0, cha: 0 })).toBe(true);
    expect(getPlayer(state).sprite).toBe('body_m');
    expect(state.maxMana).toBeGreaterThan(0);
    const raw = captureSave(state);
    raw.classId = 'wizard';
    raw.raceId = 'barbarian';
    raw.learned = ['shardbolt'];
    const migrated = migrateSave(raw);
    expect(migrated?.classId).toBe('warrior');
    expect(migrated?.learned).toEqual([]);
    expect(migrated?.note).toMatch(/Warrior/);
    const next = createWorld(content, map, 12);
    applySave(next, content, map, migrated);
    expect(next.classId).toBe('warrior');
  });
});

describe('hotbar, journal classes, and old saves', () => {
  it('names every class that can use a spell for sale', () => {
    expect(classesForAbility(content, 'quiet_mend')).toEqual(['cleric']);
    expect(classListLabel(content, 'quiet_mend')).toBe('Classes: Cleric');
    expect(classListLabel(content, 'small_grace')).toBe('Classes: Paladin');
    const ability = content.abilities.quiet_mend;
    const saved = ability.classes;
    ability.classes = ['cleric', 'paladin'];
    try {
      expect(classListLabel(content, 'quiet_mend')).toBe('Classes: Cleric, Paladin');
    } finally {
      ability.classes = saved;
    }
  });

  it('keeps a saved bar, clears a slot, and fills a bar the save never stored', () => {
    const map = arena();
    const state = createWorld(content, map, 21);
    applyIntent(state, { type: 'setLoadout', slots: ['heavy_swing', 'kick', '', '', ''] }, content, map);
    expect(state.loadout).toEqual(['heavy_swing', 'kick', '', '', '']);
    applyIntent(state, { type: 'setLoadout', slots: ['', 'kick', 'kick', 'missing', ''] }, content, map);
    expect(state.loadout).toEqual(['', 'kick', '', '', '']);

    const raw = captureSave(state);
    delete raw.loadout;
    const restored = createWorld(content, map, 22);
    applySave(restored, content, map, raw);
    expect(restored.loadout.slice(0, 2)).toEqual(['kick', 'heavy_swing']);
    expect(restored.loadout).toHaveLength(5);

    const kept = captureSave(state);
    kept.loadout = ['heavy_swing'];
    applySave(restored, content, map, kept);
    expect(restored.loadout).toEqual(['heavy_swing', '', '', '', '']);
    expect(normalizeLoadout(undefined, content, 'warrior', ['shoulder_rush'])[2]).toBe('shoulder_rush');
  });
});

describe('bags, charts, pets, and respawn', () => {
  it('starts with one sack, five ability slots, and no charts', () => {
    const state = createWorld(content, arena(), 1);
    expect(state.bags.filter(Boolean)).toHaveLength(1);
    expect(state.bags[0]?.slots).toHaveLength(4);
    expect(state.loadout.length).toBe(5);
    expect(state.loadout[0]).toBe('kick');
    expect(state.loadout.filter(Boolean).length).toBeGreaterThan(0);
    expect(state.charts).toEqual([]);
    expect(getPlayer(state).scale).toBeGreaterThan(1);
  });

  it('drags items between bag slots and keeps a flat save readable', () => {
    const map = arena();
    const state = createWorld(content, arena(), 2);
    addItem(state, content, 'canvas_haversack', 1);
    expect(state.bags[1]?.slots).toHaveLength(6);
    addItem(state, content, 'wolf_pelt', 3);
    const from = findStack(state, 'wolf_pelt');
    expect(from).toBeTruthy();
    const destBag = from!.bag === 0 ? 1 : 0;
    expect(moveItem(state, content, from!.bag, from!.slot, destBag, 0)).toBe(true);
    expect(state.bags[destBag]?.slots[0]?.itemId).toBe('wolf_pelt');
    const legacy = captureSave(state) as ReturnType<typeof captureSave> & { inventory?: { itemId: string; qty: number }[] };
    delete legacy.bags;
    legacy.version = 1;
    legacy.inventory = [{ itemId: 'trail_ration', qty: 2 }];
    const migrated = migrateSave(legacy);
    expect(migrated?.bags?.[0]?.slots.some((slot) => slot?.itemId === 'trail_ration' && slot.qty === 2)).toBe(true);
  });

  it('sells each region from a different mapmaker and discounts the smith', () => {
    const charts = content.merchant.vendors.filter((vendor) => vendor.stock.some((row) => content.items[row.itemId]?.kind === 'chart'));
    expect(charts.length).toBeGreaterThan(1);
    const all = Object.keys(content.maps);
    for (const vendor of charts) {
      const sold = vendor.stock.map((row) => content.items[row.itemId]?.chart).filter(Boolean);
      expect(sold.length).toBeGreaterThan(0);
      expect(sold.length).toBeLessThan(all.length);
    }
    const breast = content.merchant.vendors.find((vendor) => vendor.npcId === 'ivar')?.stock[0];
    expect(breast).toBeTruthy();
    expect(askPrice('ivar', breast!.price)).toBeLessThan(breast!.price);
    expect(askPrice('marta', breast!.price)).toBe(breast!.price);
    const state = createWorld(content, arena(), 9);
    state.timeMs = 0;
    const first = ivarIsBusy(state);
    let flipped = first;
    for (let bucket = 1; bucket < 12; bucket++) {
      state.timeMs = bucket * 20000;
      if (ivarIsBusy(state) !== first) flipped = !first;
    }
    expect(flipped).not.toBe(first);
    const common = mobRespawnDelay(state, content, false);
    const named = mobRespawnDelay(state, content, true);
    expect(common).toBeGreaterThanOrEqual(5 * 60 * 1000);
    expect(named).toBeGreaterThan(common - content.tuning.mobRespawnJitterMs);
    expect(content.tuning.namedRespawnMs).toBeGreaterThan(content.tuning.mobRespawnMs);
    expect(content.tuning.mobRespawnMs).toBe(5 * 60 * 1000);
    expect(content.tuning.mobRespawnMs + content.tuning.mobRespawnJitterMs).toBe(8 * 60 * 1000);
    expect(content.tuning.namedRespawnMs).toBeGreaterThanOrEqual(8 * 60 * 1000);
    expect(content.tuning.namedRespawnMs + content.tuning.namedRespawnJitterMs).toBeLessThanOrEqual(12 * 60 * 1000);
    expect(content.tuning.rareRespawnMs).toBeGreaterThanOrEqual(15 * 60 * 1000);
    expect(content.tuning.rareRespawnMs + content.tuning.rareRespawnJitterMs).toBeLessThanOrEqual(25 * 60 * 1000);
  });

  it('puts guild folk indoors, the smith at the forge, and named wolves in the wilds', () => {
    const raw = JSON.parse(hoffenderRaw) as TiledJson & { layers: { name: string; data?: number[] }[] };
    const map = parseTiledMap(raw);
    const warrior = parseTiledMap(JSON.parse(warriorRaw) as TiledJson);
    const wizard = parseTiledMap(JSON.parse(wizardRaw) as TiledJson);
    const inn = parseTiledMap(JSON.parse(innRaw) as TiledJson);
    const barrow = parseTiledMap(JSON.parse(barrowRaw) as TiledJson);
    const tileAt = (zone: ReturnType<typeof parseTiledMap>, x: number, y: number) => zone.ground[Math.floor(y / 16) * zone.width + Math.floor(x / 16)];
    const outdoors = createWorld(content, map, 4);
    expect(outdoors.actors.some((actor) => actor.defId === 'eirik')).toBe(false);
    expect(outdoors.actors.some((actor) => actor.defId === 'brenna')).toBe(false);
    const inside = createWorld(content, warrior, 4);
    const eirik = inside.actors.find((actor) => actor.defId === 'eirik');
    const ivar = outdoors.actors.find((actor) => actor.defId === 'ivar');
    const ingrid = createWorld(content, wizard, 4).actors.find((actor) => actor.defId === 'ingrid');
    const freya = outdoors.actors.find((actor) => actor.defId === 'freya');
    expect(tileAt(warrior, eirik!.x, eirik!.y)).toBe(45);
    expect(tileAt(inn, inn.spawns.find((spawn) => spawn.defId === 'hilda')!.x, inn.spawns.find((spawn) => spawn.defId === 'hilda')!.y)).toBe(45);
    expect(tileAt(map, ivar!.x, ivar!.y)).not.toBe(45);
    expect(map.ground.includes(45)).toBe(false);
    expect(ingrid!.scale).toBeLessThan(freya!.scale);
    expect(ingrid!.name).toBe('Ingrid Mire');
    expect(map.spawns.some((spawn) => spawn.defId === 'greymaw')).toBe(true);
    expect(map.spawns.some((spawn) => spawn.defId === 'mira_palehand')).toBe(true);
    expect(map.spawns.some((spawn) => spawn.kind === 'door' && spawn.toZone === 'inn')).toBe(true);
    expect(barrow.spawns.some((spawn) => spawn.defId === 'camp_leader')).toBe(true);
    expect(content.mobs.greymaw.named).toBe(true);
    expect(content.mobs.greymaw.loot.some((loot) => loot.itemId === 'greymaw_pelt_cloak' && loot.chance === 0.25)).toBe(true);
    expect(content.mobs.mira_palehand.named).toBe(true);
    expect(content.maps.hoffender.w).toBeGreaterThan(16);
    expect(content.maps.barrow.zone).toBe('barrow');
    const warden = createWorld(content, arena(), 6);
    configurePlayer(warden, content, 'warden');
    const pet = warden.actors.find((actor) => actor.pet);
    expect(pet).toBeTruthy();
    warden.targetId = 'nobody';
    applyIntent(warden, { type: 'pet', order: 'attack' }, content, arena());
    expect(warden.petOrder).toBe('follow');
    applyIntent(warden, { type: 'pet', order: 'guard' }, content, arena());
    expect(warden.petOrder).toBe('guard');
    expect(warden.petStance).toBe('guard');
    expect(warden.petHold).toBeTruthy();

    const follower = createWorld(content, arena(), 8);
    configurePlayer(follower, content, 'warden');
    const hero = getPlayer(follower);
    const wolf = follower.actors.find((actor) => actor.pet);
    expect(wolf).toBeTruthy();
    const start = wolf!.x;
    for (let i = 0; i < 80; i++) {
      follower.input.x = 1;
      follower.input.y = 0;
      step(follower, content, arena());
    }
    expect(hero.x).toBeGreaterThan(start + 24);
    expect(wolf!.x).toBeGreaterThan(start + 12);
    expect(Math.abs(wolf!.x - hero.x)).toBeLessThan(80);

    const home = parseTiledMap(JSON.parse(hoffenderRaw) as TiledJson);
    const saved = createWorld(content, home, 9);
    const stale = captureSave(saved);
    stale.version = 2;
    stale.x = 8;
    stale.y = 8;
    applySave(saved, content, home, stale);
    const moved = getPlayer(saved);
    const spawn = home.spawns.find((entry) => entry.kind === 'spawn');
    expect(moved.x).toBe(spawn!.x);
    expect(moved.y).toBe(spawn!.y);
    const door = home.spawns.find((entry) => entry.kind === 'door' && entry.toZone === 'warrior');
    expect(door?.toX).toBeTypeOf('number');
    commitZone(saved, content, warrior, door!.toX!, door!.toY!);
    expect(saved.zoneId).toBe('warrior');
    expect(saved.actors.some((actor) => actor.defId === 'eirik')).toBe(true);
    expect(getPlayer(saved).pet === undefined || saved.actors.some((actor) => actor.id === 'player')).toBe(true);
  });
});

const bonus = { str: 0, sta: 0, agi: 0, dex: 0, wis: 0, int: 0, cha: 0 };

describe('levels, rest, and ability icons', () => {
  it('keeps the 1–9 curve and extends it through level 50', () => {
    expect(content.tuning.levelCap).toBe(50);
    expect(content.tuning.xpTable[9]).toBe(750);
    expect(xpToNext(content, 1)).toBe(70);
    expect(xpToNext(content, 10)).toBe(880);
    expect(xpToNext(content, 24)).toBe(3750);
    expect(xpToNext(content, 29)).toBe(5250);
    expect(xpToNext(content, 49)).toBe(13750);
    expect(xpToNext(content, 49)).toBeGreaterThan(xpToNext(content, 29));
    expect(content.tuning.xpTable).toHaveLength(50);
    const stats = content.classes.warrior.stats;
    expect(maxHp(content, 'warrior', 10, stats)).toBe(28 + 12 + 9 * 8);
    expect(maxHp(content, 'warrior', 11, stats)).toBe(28 + 12 + 10 * 8 + 4);
    expect(maxHp(content, 'warrior', 25, stats)).toBeGreaterThan(maxHp(content, 'warrior', 10, stats) + 14 * 8);
    expect(maxFocus(content, 'rogue', 1)).toBe(84);
    expect(maxFocus(content, 'rogue', 25)).toBe(80 + 4 * 25);
    expect(maxFocus(content, 'warrior', 10)).toBe(0);
  });

  it('pays nothing for gray quarry and keeps Frostmere at levels 1–10', () => {
    expect(xpYield(1, 1, 38)).toBe(38);
    expect(xpYield(10, 7, 100)).toBe(50);
    expect(xpYield(20, 10, 280)).toBe(0);
    const wilds = parseTiledMap(JSON.parse(hoffenderRaw) as TiledJson);
    for (const spawn of wilds.spawns) {
      if (spawn.kind !== 'mob') continue;
      const level = content.mobs[spawn.defId].level;
      expect(level).toBeGreaterThanOrEqual(1);
      expect(level).toBeLessThanOrEqual(10);
    }
    expect(content.mobs.vargan_frostfang.level).toBe(20);
  });

  it('levels past 10 without handing out drills, and still reads an old save', () => {
    const map = arena();
    const blocked = createWorld(content, map, 4);
    applyIntent(blocked, { type: 'debugGrantXp', amount: 20000 }, content, map);
    expect(blocked.level).toBe(1);

    const state = createWorld(content, map, 4);
    state.debug = true;
    applyIntent(state, { type: 'debugGrantXp', amount: 20000 }, content, map);
    expect(state.level).toBeGreaterThan(10);
    expect(state.level).toBeLessThan(25);
    expect(state.xp).toBeGreaterThan(0);
    expect(state.learned).not.toContain('shoulder_rush');
    expect(state.loadout).not.toContain('shoulder_rush');
    expect(getPlayer(state).maxHp).toBe(maxHp(content, 'warrior', state.level, state.stats));

    const capped = createWorld(content, map, 9);
    capped.level = 10;
    capped.xp = 40;
    capped.learned = ['sundering_chop', 'shoulder_rush'];
    getPlayer(capped).level = 10;
    const save = captureSave(capped);
    expect(save).not.toHaveProperty('sitting');
    const restored = createWorld(content, map, 9);
    applySave(restored, content, map, save);
    expect(restored.level).toBe(10);
    expect(restored.xp).toBe(40);
    expect(restored.sitting).toBe(false);
    expect(restored.learned).toEqual(['sundering_chop', 'shoulder_rush', 'kick', 'heavy_swing']);
  });

  it('sells later drills from the guild trainer at their value, locked until that level', () => {
    const trainers: [string, string, string[]][] = [
      ['eirik', 'warrior', ['shoulder_rush', 'second_wind', 'oath_axe']],
      ['torunn', 'shaman', ['peat_bind', 'cinder_mend', 'ashen_circle']],
      ['sable', 'rogue', ['hamstring', 'night_step', 'kingsbane']],
      ['hroth', 'berserker', ['red_sweep', 'war_blood', 'last_howl']],
      ['bjorn', 'warden', ['pack_call', 'deep_root', 'elder_mend']],
      ['ingrid', 'wizard', ['ice_needle', 'rime_wall', 'starfall']],
    ];
    for (const [npcId, classId, abilityIds] of trainers) {
      const vendor = content.merchant.vendors.find((entry) => entry.npcId === npcId);
      expect(vendor, npcId).toBeTruthy();
      const priced = abilityIds.map((id) => {
        const ability = content.abilities[id];
        expect(ability?.classId).toBe(classId);
        expect(ability.level).toBeGreaterThanOrEqual(12);
        const item = Object.values(content.items).find((entry) => entry.teaches === id);
        expect(item, id).toBeTruthy();
        const row = vendor?.stock.find((entry) => entry.itemId === item?.id);
        expect(row?.price).toBe(item?.value);
        expect(row?.price ?? 0).toBeGreaterThan(100);
        return row?.price ?? 0;
      });
      expect(priced[0]).toBeLessThan(priced[1]);
      expect(priced[1]).toBeLessThan(priced[2]);
    }

    const hall = parseTiledMap(JSON.parse(warriorRaw) as TiledJson);
    const state = createWorld(content, hall, 6);
    const eirik = state.actors.find((actor) => actor.defId === 'eirik');
    expect(eirik).toBeTruthy();
    const player = getPlayer(state);
    player.x = eirik!.x;
    player.y = eirik!.y + 10;
    applyIntent(state, { type: 'talkTo', id: eirik!.id }, content, hall);
    applyIntent(state, { type: 'choice', index: 1 }, content, hall);
    expect(state.ui.panel).toBe('merchant');
    state.copper = 5000;
    applyIntent(state, { type: 'buy', itemId: 'scroll_rush' }, content, hall);
    expect(state.learned).not.toContain('shoulder_rush');
    expect(state.copper).toBe(5000);
    expect(state.log.at(-1)).toMatch(/level 12/);
    state.level = 12;
    player.level = 12;
    applyIntent(state, { type: 'buy', itemId: 'scroll_rush' }, content, hall);
    expect(state.learned).toContain('shoulder_rush');
    expect(state.copper).toBe(5000 - 220);
    applyIntent(state, { type: 'buy', itemId: 'scroll_wind' }, content, hall);
    expect(state.learned).not.toContain('second_wind');
    expect(state.copper).toBe(5000 - 220);
    state.level = 18;
    player.level = 18;
    applyIntent(state, { type: 'buy', itemId: 'scroll_wind' }, content, hall);
    expect(state.learned).toContain('second_wind');
    expect(state.copper).toBe(5000 - 220 - 352);
    expect(content.abilities.second_wind.level).toBe(18);
    expect(content.abilities.shoulder_rush.level).toBe(12);
  });

  it('regens a trickle while standing and much faster while sitting', () => {
    const map = arena();
    const state = createWorld(content, map, 11);
    expect(applyHero(state, content, 'barbarian', 'shaman', bonus)).toBe(true);
    const player = getPlayer(state);
    const run = (sitting: boolean) => {
      player.hp = 10;
      state.mana = 0;
      state.regenBank = 0;
      state.manaRegenBank = 0;
      state.sitting = sitting;
      for (let i = 0; i < 90; i++) step(state, content, map);
      return { hp: player.hp, mana: state.mana };
    };
    const sitting = run(true);
    const standing = run(false);
    expect(sitting.mana).toBeGreaterThan(standing.mana + 3);
    expect(sitting.hp).toBeGreaterThan(standing.hp + 4);
    expect(standing.mana).toBeLessThan(2);
  });

  it('stands up when moving, casting, swinging, or being hit', () => {
    const map = arena();
    const state = createWorld(content, map, 12);
    expect(applyHero(state, content, 'barbarian', 'shaman', bonus)).toBe(true);
    const player = getPlayer(state);
    state.sitting = true;
    applyIntent(state, { type: 'move', x: 1, y: 0 }, content, map);
    expect(state.sitting).toBe(false);

    state.sitting = true;
    state.input.x = 0;
    applyIntent(state, { type: 'ability', id: 'frostbind' }, content, map);
    expect(state.sitting).toBe(false);

    player.x = 200;
    player.y = 200;
    const wolf = blankActor({
      id: 'mob_hit',
      kind: 'mob',
      defId: 'wolf',
      name: 'wolf',
      sprite: 'wolf',
      x: 208,
      y: 200,
      hp: 40,
      maxHp: 40,
      level: 2,
    });
    state.actors.push(wolf);
    state.sitting = true;
    resolveStrike(state, content, map, wolf, player, { n: 1, sides: 1, bonus: 4 }, 40, true, 'bites', () => undefined);
    expect(state.sitting).toBe(false);
    expect(player.hp).toBeLessThan(player.maxHp);

    state.sitting = true;
    state.autoAttack = true;
    state.targetId = wolf.id;
    player.attackMs = 1;
    step(state, content, map);
    expect(state.sitting).toBe(false);
  });

  it('mends a pet out of combat, faster while sitting, and not during a fight', () => {
    const wardenAt = (seed: number) => {
      const map = arena();
      const state = createWorld(content, map, seed);
      expect(applyHero(state, content, 'barbarian', 'warden', bonus)).toBe(true);
      const pet = state.actors.find((actor) => actor.pet);
      expect(pet).toBeTruthy();
      return { map, state, pet: pet! };
    };
    const mend = (sitting: boolean, ticks: number, tune?: (pet: ReturnType<typeof wardenAt>['pet'], state: ReturnType<typeof createWorld>) => void) => {
      const { map, state, pet } = wardenAt(sitting ? 41 : 42);
      pet.hp = 8;
      state.petRegenBank = 0;
      state.sitting = sitting;
      tune?.(pet, state);
      const start = pet.hp;
      for (let i = 0; i < ticks; i++) step(state, content, map);
      return { gained: pet.hp - start, hp: pet.hp, maxHp: pet.maxHp };
    };

    const standing = mend(false, 120);
    const sitting = mend(true, 120);
    expect(standing.gained).toBeGreaterThan(0);
    expect(sitting.gained).toBeGreaterThan(standing.gained + 3);

    const grown = mend(false, 300, (pet) => {
      pet.level = 30;
    });
    const young = mend(false, 300);
    expect(grown.gained).toBeGreaterThan(young.gained);

    const large = mend(false, 120, (pet) => {
      pet.maxHp = 180;
    });
    expect(large.gained).toBeGreaterThan(standing.gained);
    expect(large.hp).toBeLessThanOrEqual(large.maxHp);

    const capped = mend(true, 400, (pet) => {
      pet.hp = pet.maxHp - 1;
    });
    expect(capped.hp).toBe(capped.maxHp);

    const downed = wardenAt(43);
    downed.pet.alive = false;
    downed.pet.hp = 4;
    downed.pet.respawnMs = 60_000;
    for (let i = 0; i < 180; i++) step(downed.state, content, downed.map);
    expect(downed.pet.alive).toBe(false);
    expect(downed.pet.hp).toBe(4);

    const ownerFight = wardenAt(44);
    const player = getPlayer(ownerFight.state);
    player.x = 160;
    player.y = 200;
    ownerFight.pet.hp = 8;
    ownerFight.state.petRegenBank = 0;
    ownerFight.state.actors.push(
      blankActor({
        id: 'foe_owner',
        kind: 'mob',
        defId: 'young_wolf',
        name: 'young wolf',
        sprite: 'young_wolf',
        x: 300,
        y: 300,
        hp: 40,
        maxHp: 40,
        alive: true,
        level: 2,
        stunMs: 60_000,
        hate: [{ id: player.id, amount: 8 }],
      }),
    );
    for (let i = 0; i < 180; i++) step(ownerFight.state, content, ownerFight.map);
    expect(ownerFight.pet.hp).toBe(8);

    const petFight = wardenAt(45);
    petFight.pet.hp = 8;
    petFight.state.petRegenBank = 0;
    petFight.state.actors.push(
      blankActor({
        id: 'foe_pet',
        kind: 'mob',
        defId: 'young_wolf',
        name: 'young wolf',
        sprite: 'young_wolf',
        x: 300,
        y: 300,
        hp: 40,
        maxHp: 40,
        alive: true,
        level: 2,
        stunMs: 60_000,
        hate: [{ id: petFight.pet.id, amount: 8 }],
      }),
    );
    for (let i = 0; i < 180; i++) step(petFight.state, content, petFight.map);
    expect(petFight.pet.hp).toBeLessThanOrEqual(8);
    const bitten = petFight.pet.hp;
    petFight.state.actors = petFight.state.actors.filter((actor) => actor.id !== 'foe_pet');
    for (let i = 0; i < 120; i++) step(petFight.state, content, petFight.map);
    expect(petFight.pet.hp).toBeGreaterThan(bitten);

    const ordered = wardenAt(46);
    ordered.pet.hp = 8;
    ordered.state.petRegenBank = 0;
    const quarry = blankActor({
      id: 'foe_order',
      kind: 'mob',
      defId: 'young_wolf',
      name: 'young wolf',
      sprite: 'young_wolf',
      x: 300,
      y: 300,
      hp: 40,
      maxHp: 40,
      alive: true,
      level: 2,
    });
    ordered.state.actors.push(quarry);
    ordered.state.petOrder = 'attack';
    ordered.state.petFocus = quarry.id;
    for (let i = 0; i < 120; i++) regen(ordered.state, content, ordered.map);
    expect(ordered.pet.hp).toBe(8);

    ordered.state.petOrder = 'follow';
    ordered.state.petFocus = null;
    ordered.state.autoAttack = true;
    ordered.state.targetId = quarry.id;
    getPlayer(ordered.state).x = 160;
    getPlayer(ordered.state).y = 200;
    for (let i = 0; i < 120; i++) regen(ordered.state, content, ordered.map);
    expect(ordered.pet.hp).toBe(8);

    ordered.state.autoAttack = false;
    ordered.state.targetId = quarry.id;
    for (let i = 0; i < 120; i++) regen(ordered.state, content, ordered.map);
    expect(ordered.pet.hp).toBeGreaterThan(8);

    getPlayer(ordered.state).x = 40;
    getPlayer(ordered.state).y = 40;
    ordered.state.targetId = quarry.id;
    for (let i = 0; i < 120; i++) regen(ordered.state, content, ordered.map);
    expect(ordered.pet.hp).toBeGreaterThan(8);

    const legacy = {
      version: 1,
      savedAt: 1,
      zoneId: 'test',
      x: 40,
      y: 40,
      facing: 's' as const,
      raceId: 'barbarian',
      classId: 'warden',
      sex: 'male' as const,
      level: 4,
      xp: 10,
      hp: 40,
      mana: 5,
      focus: 0,
      copper: 15,
      baseStats: { str: 12, sta: 12, agi: 11, dex: 10, wis: 12, int: 8, cha: 8 },
      inventory: [{ itemId: 'threadbare_sack', qty: 1 }],
      equipment: {
        head: null,
        chest: null,
        hands: null,
        legs: null,
        feet: null,
        primary: 'hand_wraps',
        secondary: null,
      },
      quests: { wolf_pelts: { stage: 'none' as const, progress: 0 } },
      learned: ['fist', 'mend', 'snare'],
      charts: [],
      petOrder: 'follow' as const,
      factions: {},
    };
    const resumed = createWorld(content, arena(), 47);
    expect(applySave(resumed, content, arena(), legacy)).not.toBeNull();
    expect(resumed.petRegenBank).toBe(0);
    const saved = captureSave(resumed);
    expect(saved).not.toHaveProperty('petRegenBank');
    const wolf = resumed.actors.find((actor) => actor.pet);
    expect(wolf?.level).toBe(4);
    expect(wolf!.hp).toBe(wolf!.maxHp);
    wolf!.hp = 6;
    for (let i = 0; i < 180; i++) step(resumed, content, arena());
    expect(wolf!.hp).toBeGreaterThan(6);
  });

  it('draws a distinct icon for every ability', () => {
    const png = PNG.sync.read(readFileSync(join(process.cwd(), 'src', 'assets', 'icons.png')));
    const frames = iconMeta.frames as Record<string, { x: number; y: number; w: number; h: number }>;
    const seen = new Set<string>();
    const hashOf = (id: string) => {
      const frame = frames[id];
      expect(frame, id).toBeTruthy();
      const bytes: number[] = [];
      for (let y = 0; y < frame.h; y++) {
        for (let x = 0; x < frame.w; x++) {
          const i = ((frame.y + y) * png.width + (frame.x + x)) * 4;
          bytes.push(png.data[i], png.data[i + 1], png.data[i + 2], png.data[i + 3]);
        }
      }
      return bytes.join(',');
    };
    for (const ability of abilitiesJson as { id: string }[]) {
      const hash = hashOf(ability.id);
      expect(seen.has(hash), ability.id).toBe(false);
      seen.add(hash);
    }
    const scrolls = Object.values(content.items).filter((item) => item.teaches);
    expect(scrolls.length).toBeGreaterThan(4);
    const scrollHashes = new Set<string>();
    for (const item of scrolls) {
      const hash = hashOf(item.id);
      expect(scrollHashes.has(hash), item.id).toBe(false);
      scrollHashes.add(hash);
      expect(seen.has(hash), item.id).toBe(false);
    }
  });
});

describe('pet window commands', () => {
  it('dismisses and calls the wolf without breaking an old save', () => {
    const map = arena();
    const warden = createWorld(content, map, 6);
    configurePlayer(warden, content, 'warden');
    const foe = blankActor({
      id: 'foe',
      kind: 'mob',
      defId: 'young_wolf',
      name: 'young wolf',
      sprite: 'wolf',
      x: 80,
      y: 80,
      hp: 20,
      maxHp: 20,
      level: 1,
      social: 'wolf',
      pet: false,
    });
    warden.actors.push(foe);
    warden.targetId = foe.id;
    applyIntent(warden, { type: 'pet', order: 'attack' }, content, map);
    expect(warden.petOrder).toBe('attack');
    applyIntent(warden, { type: 'pet', order: 'guard' }, content, map);
    expect(warden.petOrder).toBe('guard');
    expect(warden.petStance).toBe('guard');
    applyIntent(warden, { type: 'pet', order: 'backoff' }, content, map);
    expect(warden.petOrder).toBe('guard');
    expect(warden.petFocus).toBeNull();
    expect(warden.petYield).toBe(true);
    applyIntent(warden, { type: 'pet', order: 'follow' }, content, map);
    expect(warden.petOrder).toBe('follow');
    applyIntent(warden, { type: 'pet', order: 'taunt' }, content, map);
    expect(warden.petOrder).toBe('follow');
    expect(foe!.hate.some((hate) => hate.id === 'pet_wolf')).toBe(false);

    applyIntent(warden, { type: 'pet', order: 'dismiss' }, content, map);
    expect(warden.petAway).toBe(true);
    expect(warden.actors.some((actor) => actor.pet)).toBe(false);
    expect(warden.petOrder).toBe('follow');
    const saved = captureSave(warden);
    expect(saved.petAway).toBe(true);
    const resumed = createWorld(content, map, 6);
    applySave(resumed, content, map, saved);
    expect(resumed.petAway).toBe(true);
    expect(resumed.actors.some((actor) => actor.pet)).toBe(false);

    applyIntent(resumed, { type: 'pet', order: 'call' }, content, map);
    const wolf = resumed.actors.find((actor) => actor.pet);
    expect(wolf?.alive).toBe(true);
    expect(resumed.petAway).toBe(false);
    expect(resumed.petOrder).toBe('follow');

    const legacy = captureSave(resumed);
    delete legacy.petAway;
    legacy.version = 2;
    const migrated = migrateSave(legacy);
    expect(migrated?.petAway).toBe(false);
    const restored = createWorld(content, map, 4);
    applySave(restored, content, map, legacy);
    expect(restored.petAway).toBe(false);
    expect(restored.actors.some((actor) => actor.pet)).toBe(true);

    content.mobs.warden_wolf.petTaunt = true;
    try {
      const taunter = createWorld(content, map, 3);
      configurePlayer(taunter, content, 'warden');
      const mob = blankActor({
        id: 'foe',
        kind: 'mob',
        defId: 'young_wolf',
        name: 'young wolf',
        sprite: 'wolf',
        x: 90,
        y: 90,
        hp: 20,
        maxHp: 20,
        level: 2,
        social: '',
        pet: false,
      });
      taunter.actors.push(mob);
      taunter.targetId = mob.id;
      applyIntent(taunter, { type: 'pet', order: 'taunt' }, content, map);
      expect(mob!.hate.some((hate) => hate.id === 'pet_wolf')).toBe(true);
    } finally {
      delete content.mobs.warden_wolf.petTaunt;
    }
  });
});

describe('old save item pictures', () => {
  it('resolves every worn and bagged item from a version 1 pack to an icon', () => {
    const map = arena();
    const state = createWorld(content, map, 4);
    const stats = { str: 14, sta: 12, agi: 10, dex: 10, wis: 8, int: 8, cha: 8 };
    const legacy = {
      version: 1,
      savedAt: 1,
      zoneId: 'hoffender',
      x: 8,
      y: 8,
      facing: 's' as const,
      raceId: 'barbarian',
      classId: 'warrior',
      sex: 'male' as const,
      level: 3,
      xp: 12,
      hp: 40,
      mana: 0,
      focus: 0,
      copper: 30,
      baseStats: stats,
      inventory: [
        { itemId: 'wolf_pelt', qty: 4 },
        { itemId: 'wool_bandage', qty: 2 },
        { itemId: 'bearded_handaxe', qty: 1 },
        { itemId: 'wolf_helm', qty: 1 },
      ],
      equipment: {
        head: null,
        chest: 'cracked_leather_tunic',
        hands: null,
        legs: 'cracked_leather_pants',
        feet: 'cracked_leather_boots',
        primary: 'worn_axe',
        secondary: 'rusty_iron_shield',
      },
      quests: { wolf_pelts: { stage: 'active' as const, progress: 1 } },
      learned: ['kick'],
      loadout: ['kick'],
      factions: {},
    };
    applySave(state, content, map, legacy);
    expect(state.equipment.primary).toBe('worn_axe');
    expect(state.equipment.chest).toBe('cracked_leather_tunic');
    expect(state.bags[0]?.itemId).toBe('threadbare_sack');
    const held = state.bags[0]?.slots.map((slot) => slot?.itemId).filter((id): id is string => Boolean(id)) ?? [];
    expect(held).toEqual(['wolf_pelt', 'wool_bandage', 'bearded_handaxe', 'wolf_helm']);
    const shown = [state.bags[0]!.itemId, ...held, ...Object.values(state.equipment).filter((id): id is string => Boolean(id))];
    const frames = iconMeta.frames as Record<string, { w: number; h: number }>;
    for (const id of shown) {
      const key = itemIconKey(id, frames);
      expect(key, id).toBe(id);
      expect(frames[key!].w).toBeGreaterThan(0);
      expect(frames[key!].h).toBeGreaterThan(0);
    }
    const fresh = captureSave(state);
    applySave(createWorld(content, map, 5), content, map, fresh);
  });
});

describe('Frostfang Reach', () => {
  const home = parseTiledMap(JSON.parse(hoffenderRaw) as TiledJson);
  const fang = parseTiledMap(JSON.parse(frostfangRaw) as TiledJson);

  it('is a full zone on the far side of the Frostmere ridge, with a road back', () => {
    expect(fang.width).toBeGreaterThanOrEqual(256);
    expect(fang.height).toBeGreaterThanOrEqual(256);
    expect(fang.zoneId).toBe('frostfang');
    expect(fang.wildsName).toBe('Frostfang Reach');
    expect(fang.townName).toBe('Hearthpass');
    const outbound = home.spawns.find((spawn) => spawn.kind === 'door' && spawn.toZone === 'frostfang');
    const inbound = fang.spawns.find((spawn) => spawn.kind === 'door' && spawn.toZone === 'hoffender');
    expect(outbound?.toX).toBeTypeOf('number');
    expect(inbound?.toX).toBeTypeOf('number');
    expect(Math.hypot(outbound!.toX! - inbound!.x, outbound!.toY! - inbound!.y)).toBeGreaterThan(14);
    expect(Math.hypot(inbound!.toX! - outbound!.x, inbound!.toY! - outbound!.y)).toBeGreaterThan(14);
    expect(fang.spawns.some((spawn) => spawn.defId === 'kara')).toBe(true);
    expect(fang.spawns.some((spawn) => spawn.defId === 'orm')).toBe(true);
    expect(fang.spawns.some((spawn) => spawn.defId === 'vargan_frostfang')).toBe(true);
    expect(content.mobs.vargan_frostfang.level).toBe(20);
    expect(content.mobs.vargan_frostfang.named).toBe(true);
    for (const id of ['grimhild', 'ashjaw', 'skarn']) {
      expect(content.mobs[id].named, id).toBe(true);
      expect(content.mobs[id].rare, id).toBe(true);
    }
    expect(content.tuning.rareRespawnMs).toBeGreaterThan(content.tuning.namedRespawnMs + content.tuning.namedRespawnJitterMs);

    const tileY = (spawn: { y: number }) => Math.floor(spawn.y / fang.tileWidth);
    const mobsAt = (pred: (y: number) => boolean) =>
      fang.spawns.filter((spawn) => spawn.kind === 'mob' && pred(tileY(spawn)));
    for (const spawn of mobsAt((y) => y > 210)) expect(content.mobs[spawn.defId].level).toBeLessThanOrEqual(12);
    for (const spawn of mobsAt((y) => y < 40)) expect(content.mobs[spawn.defId].level).toBeGreaterThanOrEqual(18);
    expect(conColor(10, content.mobs.highland_wolf.level)).toBe('white');
    expect(conColor(10, content.mobs.ogre_scout.level)).toBe('yellow');
    expect(conColor(10, content.mobs.ogre_raider.level)).toBe('red');
    expect(conColor(15, content.mobs.ogre_clubber.level)).toBe('white');
    expect(conColor(15, content.mobs.highland_wolf.level)).toBe('gray');
    expect(conColor(18, content.mobs.rime_ogre.level)).toBe('white');
    expect(conColor(18, content.mobs.fang_guard.level)).toBe('yellow');
    expect(conColor(20, content.mobs.vargan_frostfang.level)).toBe('white');

    const camp = fang.spawns.find((spawn) => spawn.defId === 'kara');
    expect(placeName(fang, camp!.x, camp!.y)).toBe('Hearth Pass - Frostfang Reach');
    const gate = fang.spawns.find((spawn) => spawn.kind === 'spawn');
    expect(placeName(fang, gate!.x, gate!.y)).toMatch(/ - Frostfang Reach$/);

    let xp = 0;
    for (const spawn of fang.spawns) {
      if (spawn.kind === 'mob') xp += content.mobs[spawn.defId].xp;
    }
    for (const quest of content.quests) {
      if (['the_open_road', 'pass_wolves', 'ogre_scouts', 'grimhilds_toll', 'tarn_shards', 'one_tusk', 'the_fang'].includes(quest.id)) {
        xp += quest.rewardXp ?? 0;
      }
    }
    let need = 0;
    for (let level = 10; level < 20; level++) need += xpToNext(content, level);
    expect(xp).toBeGreaterThan(need);
    expect(content.maps.hearthpass.zone).toBe('frostfang');
    expect(content.maps.the_fang.w).toBeGreaterThan(16);
    expect(content.merchant.vendors.find((vendor) => vendor.npcId === 'kara')?.stock.some((row) => row.itemId === 'chart_fang')).toBe(true);
  });

  it('walks an old save through the ridge and back', () => {
    const outbound = home.spawns.find((spawn) => spawn.kind === 'door' && spawn.toZone === 'frostfang');
    const inbound = fang.spawns.find((spawn) => spawn.kind === 'door' && spawn.toZone === 'hoffender');
    expect(outbound && inbound).toBeTruthy();

    const legacy = {
      version: 1,
      savedAt: 1,
      zoneId: 'hoffender',
      x: 200,
      y: 200,
      facing: 's' as const,
      raceId: 'barbarian',
      classId: 'warrior',
      sex: 'male' as const,
      level: 10,
      xp: 40,
      hp: 80,
      mana: 0,
      focus: 0,
      copper: 30,
      baseStats: { str: 14, sta: 12, agi: 10, dex: 10, wis: 8, int: 6, cha: 8 },
      inventory: [{ itemId: 'wolf_pelt', qty: 2 }],
      equipment: {
        head: null,
        chest: 'cracked_leather_tunic',
        hands: null,
        legs: null,
        feet: 'cracked_leather_boots',
        primary: 'worn_axe',
        secondary: null,
      },
      quests: { wolf_pelts: { stage: 'active' as const, progress: 2 } },
      learned: ['kick'],
      loadout: ['kick', 'heavy_swing'],
      factions: {},
    };
    const arrived = createWorld(content, home, 4);
    applySave(arrived, content, home, legacy);
    expect(arrived.quests.wolf_pelts.stage).toBe('active');
    expect(arrived.quests.the_open_road.stage).toBe('none');
    expect(arrived.bindZone).toBe('hoffender');
    expect(arrived.level).toBe(10);
    const spawn = home.spawns.find((entry) => entry.kind === 'spawn');
    expect(getPlayer(arrived).x).toBe(spawn!.x);

    const state = createWorld(content, home, 5);
    const current = captureSave(state);
    current.version = 3;
    current.level = 10;
    current.x = outbound!.x;
    current.y = outbound!.y + 48;
    delete current.bindZone;
    delete current.bindX;
    delete current.bindY;
    applySave(state, content, home, current);
    const player = getPlayer(state);
    expect(player.x).toBe(outbound!.x);
    expect(player.y).toBe(outbound!.y + 48);
    expect(state.bindZone).toBe('hoffender');

    player.x = outbound!.x;
    player.y = outbound!.y;
    state.portalLockMs = 0;
    const leaving = step(state, content, home);
    const gone = leaving.find((event) => event.type === 'zone');
    expect(gone).toMatchObject({ type: 'zone', zoneId: 'frostfang' });
    if (gone?.type !== 'zone') return;
    commitZone(state, content, fang, gone.x, gone.y);
    expect(state.zoneId).toBe('frostfang');
    expect(state.actors.some((actor) => actor.defId === 'kara')).toBe(true);
    expect(placeName(fang, getPlayer(state).x, getPlayer(state).y)).toMatch(/ - Frostfang Reach$/);

    const hero = getPlayer(state);
    hero.x = inbound!.x;
    hero.y = inbound!.y;
    state.portalLockMs = 0;
    state.ui.panel = 'none';
    const returning = step(state, content, fang);
    expect(returning.find((event) => event.type === 'zone')).toMatchObject({ type: 'zone', zoneId: 'hoffender' });
  });

  it('lets Kara bind the fire, and a level 15 still stands up to a clubber', () => {
    const state = createWorld(content, fang, 8);
    const kara = state.actors.find((actor) => actor.defId === 'kara');
    const player = getPlayer(state);
    expect(kara).toBeTruthy();
    player.x = kara!.x;
    player.y = kara!.y + 12;
    applyIntent(state, { type: 'talkTo', id: kara!.id }, content, fang);
    const index = content.dialogue.kara.start.choices.findIndex((choice) => choice.action === 'bind');
    expect(index).toBeGreaterThanOrEqual(0);
    applyIntent(state, { type: 'choice', index }, content, fang);
    expect(state.bindZone).toBe('frostfang');
    expect(state.log.at(-1)).toMatch(/Hearth Pass/);

    state.zoneId = 'hoffender';
    state.dead = true;
    state.deathMs = 0;
    const events = step(state, content, fang);
    expect(events.find((event) => event.type === 'zone')).toMatchObject({ type: 'zone', zoneId: 'frostfang' });
    expect(state.log.at(-1)).toMatch(/Hearth Pass/);

    const pit = arena();
    const fight = createWorld(content, pit, 3);
    fight.level = 15;
    const hero = getPlayer(fight);
    hero.level = 15;
    refreshGear(fight, content);
    hero.hp = hero.maxHp;
    hero.x = 160;
    hero.y = 176;
    const def = content.mobs.ogre_clubber;
    const mob = blankActor({
      id: 'clubber',
      kind: 'mob',
      defId: 'ogre_clubber',
      name: def.name,
      sprite: 'ogre_brute',
      x: 176,
      y: 176,
      hp: def.hp,
      maxHp: def.hp,
      level: def.level,
      social: 'ogre',
    });
    fight.actors.push(mob);
    fight.targetId = mob.id;
    fight.autoAttack = true;
    mob.hate = [{ id: hero.id, amount: 20 }];
    hero.attackMs = 0;
    for (let i = 0; i < 30 * 40; i++) step(fight, content, pit);
    expect(mob.hp).toBeLessThan(def.hp);
    expect(hero.alive).toBe(true);
    expect(hero.hp).toBeGreaterThan(0);
  });
});

describe('Eldenmoor, the road south, and the Black Ice', () => {
  const zoneDir = join(process.cwd(), 'src', 'assets', 'zones');
  const maps = new Map<string, ReturnType<typeof parseTiledMap>>();
  maps.set('hoffender', parseTiledMap(JSON.parse(hoffenderRaw) as TiledJson));
  for (const file of readdirSync(zoneDir).filter((name) => name.endsWith('.tmj'))) {
    const map = parseTiledMap(JSON.parse(readFileSync(join(zoneDir, file), 'utf8')) as TiledJson);
    maps.set(map.zoneId, map);
  }

  function reachable(start: string): Set<string> {
    const seen = new Set<string>();
    const queue = [start];
    while (queue.length) {
      const id = queue.pop();
      if (!id || seen.has(id)) continue;
      seen.add(id);
      const map = maps.get(id);
      if (!map) continue;
      for (const spawn of map.spawns) {
        if (spawn.kind === 'door' && spawn.toZone && maps.has(spawn.toZone)) queue.push(spawn.toZone);
      }
    }
    return seen;
  }

  it('can be walked from Hoffender and from Eldenmoor, both ways', () => {
    expect(maps.has('eldenmoor')).toBe(true);
    expect(maps.has('thornhaven')).toBe(true);
    expect(maps.has('valdoria')).toBe(true);
    expect(maps.has('blackice1')).toBe(true);
    expect(maps.has('blackice3')).toBe(true);
    const fromHoffender = reachable('hoffender');
    const fromElden = reachable('eldenmoor');
    for (const id of maps.keys()) {
      expect(fromHoffender.has(id), id).toBe(true);
      expect(fromElden.has(id), id).toBe(true);
    }
    for (const map of maps.values()) {
      for (const door of map.spawns) {
        if (door.kind !== 'door' || !door.toZone || door.toX === undefined || door.toY === undefined) continue;
        const dest = maps.get(door.toZone);
        expect(dest, `${map.zoneId} -> ${door.toZone}`).toBeTruthy();
        expect(bodyBlocked(dest!, door.toX, door.toY, 5, 3, false), `${door.name} lands blocked`).toBe(false);
        for (const back of dest!.spawns) {
          if (back.kind !== 'door' || back.toZone !== map.zoneId) continue;
          expect(Math.hypot(back.x - door.toX, back.y - door.toY)).toBeGreaterThan(14);
        }
      }
    }
  });

  it('keeps level bands that follow the roads', () => {
    const levels = (zoneId: string, pred: (spawn: { y: number }) => boolean = () => true) =>
      maps.get(zoneId)!.spawns.filter((spawn) => spawn.kind === 'mob' && spawn.defId !== 'wall_guard' && spawn.defId !== 'wall_archer' && pred(spawn)).map((spawn) => content.mobs[spawn.defId].level);
    const elden = maps.get('eldenmoor')!;
    for (const level of levels('eldenmoor', (spawn) => spawn.y < 150 * 16)) {
      expect(level).toBeGreaterThanOrEqual(1);
      expect(level).toBeLessThanOrEqual(10);
    }
    const inEldenCity = (spawn: { x: number; y: number }) => {
      const tx = Math.floor(spawn.x / 16);
      const ty = Math.floor(spawn.y / 16);
      return tx >= 65 && tx <= 191 && ty >= 157 && ty <= 245;
    };
    expect(maps.get('eldenmoor')!.spawns.filter((spawn) => spawn.kind === 'mob' && spawn.defId !== 'wall_guard' && spawn.defId !== 'wall_archer' && inEldenCity(spawn))).toHaveLength(0);
    for (const level of levels('eldenmoor', (spawn) => spawn.y > 160 * 16)) {
      expect(level).toBeGreaterThanOrEqual(1);
      expect(level).toBeLessThanOrEqual(10);
    }
    const lane = maps.get('thornhaven')!.spawns.filter((spawn) => spawn.kind === 'mob' && Math.abs(spawn.x / 16 - 128) < 24 && spawn.y / 16 > 98 && spawn.y / 16 < 230);
    expect(lane.length).toBeGreaterThanOrEqual(8);
    for (const spawn of maps.get('thornhaven')!.spawns.filter((entry) => entry.kind === 'mob' && entry.defId !== 'wall_guard' && entry.defId !== 'wall_archer')) {
      const level = content.mobs[spawn.defId].level;
      const tx = spawn.x / 16;
      const ty = spawn.y / 16;
      const onLane = Math.abs(tx - 128) < 24 && ty > 98 && ty < 230;
      const nearHaven = tx >= 22 && tx <= 86 && ty >= 102 && ty <= 176;
      if (onLane || nearHaven) {
        expect(level).toBeGreaterThanOrEqual(1);
        expect(level).toBeLessThanOrEqual(10);
      } else {
        expect(level).toBeGreaterThanOrEqual(10);
        expect(level).toBeLessThanOrEqual(18);
      }
    }
    for (const level of levels('valdoria')) {
      expect(level).toBeGreaterThanOrEqual(16);
      expect(level).toBeLessThanOrEqual(26);
    }
    for (const level of levels('blackice1')) expect(level).toBeGreaterThanOrEqual(21);
    for (const level of levels('blackice3')) expect(level).toBeGreaterThanOrEqual(23);
    expect(content.mobs.ysolde.level).toBe(28);
    expect(content.mobs.ysolde.name).toBe('Ysolde of the Black Ice');
    expect(content.mobs.ysolde_black_ice.name).toBe('Rimeheart Shade');
    expect(elden.zoneId).toBe('eldenmoor');
    expect(elden.width).toBeGreaterThanOrEqual(256);
    expect(maps.get('thornhaven')!.width).toBeGreaterThanOrEqual(256);
    expect(maps.get('valdoria')!.width).toBeGreaterThanOrEqual(256);
    expect(maps.get('blackice1')!.spawns.some((spawn) => spawn.defId === 'anwen')).toBe(true);
    expect(maps.get('blackice3')!.spawns.some((spawn) => spawn.defId === 'ysolde')).toBe(true);
    const race = content.roster.races.find((entry) => entry.id === 'high_elf');
    expect(race?.playable).toBe(true);
    expect(content.roster.classes.find((entry) => entry.id === 'wizard')?.races).toContain('high_elf');
    const spawn = elden.spawns.find((entry) => entry.kind === 'spawn');
    expect(spawn?.x).toBe(race?.homeX);
    expect(spawn?.y).toBe(race?.homeY);
  });

  it('raises the cap to 50 without teaching the new drills, and keeps an old save', () => {
    expect(xpLossFraction(10)).toBe(0.05);
    expect(xpLossFraction(19)).toBe(0.05);
    expect(xpLossFraction(20)).toBe(0.075);
    expect(xpLossFraction(29)).toBe(0.075);
    expect(xpLossFraction(30)).toBe(0.1);
    expect(xpLossFraction(39)).toBe(0.1);
    expect(xpLossFraction(40)).toBe(0.125);
    expect(xpLossFraction(49)).toBe(0.125);
    expect(xpLossFraction(50)).toBe(0.15);
    expect(conColor(30, 30)).toBe('white');
    expect(conColor(30, 26)).toBe('gray');
    expect(conColor(30, 27)).toBe('green');
    expect(conColor(30, 33)).toBe('red');
    expect(maxHp(content, 'warrior', 30, content.classes.warrior.stats)).toBeGreaterThan(maxHp(content, 'warrior', 25, content.classes.warrior.stats));
    expect(maxFocus(content, 'rogue', 30)).toBe(80 + 4 * 30);

    const map = arena();
    const state = createWorld(content, map, 4);
    state.debug = true;
    applyIntent(state, { type: 'debugGrantXp', amount: 500000 }, content, map);
    expect(state.level).toBe(50);
    expect(state.learned).not.toContain('cleaving_oath');
    expect(state.learned).not.toContain('black_rime');
    expect(state.learned).not.toContain('last_wall');
    expect(state.learned).not.toContain('last_winter');

    const legacy = {
      version: 3,
      savedAt: 4,
      zoneId: 'hoffender',
      x: 400,
      y: 400,
      facing: 's' as const,
      raceId: 'barbarian',
      classId: 'warrior',
      sex: 'male' as const,
      level: 12,
      xp: 40,
      hp: 90,
      mana: 0,
      focus: 0,
      copper: 80,
      baseStats: { str: 14, sta: 12, agi: 10, dex: 10, wis: 8, int: 6, cha: 8 },
      bags: [{ itemId: 'bag_small', slots: [{ itemId: 'wolf_pelt', qty: 2 }, null, null, null] }],
      equipment: {
        head: null,
        chest: 'cracked_leather_tunic',
        hands: null,
        legs: null,
        feet: 'cracked_leather_boots',
        primary: 'worn_axe',
        secondary: null,
        ranged: null,
      },
      quests: { wolf_pelts: { stage: 'done' as const, progress: 4 }, the_fang: { stage: 'active' as const, progress: 0 } },
      learned: ['kick', 'shoulder_rush'],
      loadout: ['kick', 'shoulder_rush'],
      charts: ['hoffender'],
      petOrder: 'follow' as const,
      factions: {},
      bindZone: 'hoffender',
      bindX: 320,
      bindY: 480,
    };
    const restored = createWorld(content, map, 8);
    applySave(restored, content, map, legacy);
    expect(restored.level).toBe(12);
    expect(restored.xp).toBe(40);
    expect(restored.bindZone).toBe('hoffender');
    expect(restored.bind).toEqual({ x: 320, y: 480 });
    expect(restored.learned).toEqual(['kick', 'shoulder_rush', 'heavy_swing']);
    expect(restored.quests.wolf_pelts.stage).toBe('done');
    expect(restored.quests.the_fang.stage).toBe('active');
    expect(restored.quests.cold_mouth.stage).toBe('none');
    expect(restored.quests.weald_wolves.stage).toBe('none');
    expect(restored.raceId).toBe('barbarian');

    const born = createWorld(content, map, 3);
    const events = applyIntent(born, {
      type: 'createHero',
      raceId: 'high_elf',
      classId: 'wizard',
      bonus: { str: 0, sta: 0, agi: 0, dex: 0, wis: 0, int: 0, cha: 0 },
    }, content, map);
    expect(born.raceId).toBe('high_elf');
    expect(born.classId).toBe('wizard');
    expect(born.bindZone).toBe('eldenmoor');
    expect(events.find((event) => event.type === 'zone')).toMatchObject({ type: 'zone', zoneId: 'eldenmoor', x: 1256, y: 3278 });
    expect(applyHero(createWorld(content, map, 1), content, 'barbarian', 'wizard', { str: 0, sta: 0, agi: 0, dex: 0, wis: 0, int: 0, cha: 0 })).toBe(false);

    const hall = parseTiledMap(JSON.parse(warriorRaw) as TiledJson);
    const buyer = createWorld(content, hall, 6);
    const eirik = buyer.actors.find((actor) => actor.defId === 'eirik');
    const player = getPlayer(buyer);
    player.x = eirik!.x;
    player.y = eirik!.y + 10;
    buyer.level = 29;
    player.level = 29;
    buyer.copper = 5000;
    applyIntent(buyer, { type: 'talkTo', id: eirik!.id }, content, hall);
    applyIntent(buyer, { type: 'choice', index: 1 }, content, hall);
    applyIntent(buyer, { type: 'buy', itemId: 'scroll_cleave' }, content, hall);
    expect(buyer.learned).not.toContain('cleaving_oath');
    expect(buyer.log.at(-1)).toMatch(/level 30/);
    buyer.level = 30;
    player.level = 30;
    applyIntent(buyer, { type: 'buy', itemId: 'scroll_cleave' }, content, hall);
    expect(buyer.learned).toContain('cleaving_oath');
    expect(content.abilities.cleaving_oath.level).toBe(30);
    expect(content.abilities.black_rime.level).toBe(30);
    expect(content.abilities.iron_guard.classId).toBe('warrior');
  });

  it('lets a high elf of each open class be created, reach an Eldenmoor trainer, and keep the save', () => {
    const bonus = { str: 0, sta: 0, agi: 0, dex: 0, wis: 0, int: 0, cha: 0 };
    const open = [
      ['wizard', 'maeriel', '', 'scroll_lance'],
      ['cleric', 'selne', 'scroll_quiet_mend', 'scroll_grave_lamp'],
      ['enchanter', 'miris', 'scroll_hush', 'scroll_borrowed_will'],
      ['paladin', 'adel', 'scroll_small_grace', 'scroll_vow_mend'],
      ['magician', 'quen', 'scroll_cinder_bolt', 'scroll_ember_star'],
    ] as const;
    expect(content.roster.classes.find((entry) => entry.id === 'shaman')?.races).toEqual(['barbarian', 'ogre', 'troll', 'zasarizian']);
    expect(content.roster.classes.find((entry) => entry.id === 'warden')?.races).toEqual(['barbarian', 'wood_elf', 'halfling', 'zasarizian']);
    expect(content.roster.classes.find((entry) => entry.id === 'warrior')?.races).toEqual(['barbarian', 'dwarf', 'ogre', 'human', 'halfling', 'dark_elf', 'troll', 'zasarizian']);
    expect(content.roster.classes.find((entry) => entry.id === 'berserker')?.races).toEqual(['barbarian', 'dwarf', 'ogre', 'human', 'troll', 'zasarizian']);
    expect(content.roster.classes.find((entry) => entry.id === 'rogue')?.races).toEqual(['barbarian', 'dwarf', 'wood_elf', 'human', 'halfling', 'dark_elf', 'troll']);
    for (const closed of ['warrior', 'shaman', 'rogue', 'warden', 'berserker']) {
      expect(applyHero(createWorld(content, arena(), 1), content, 'high_elf', closed, bonus)).toBe(false);
    }
    expect(applyHero(createWorld(content, arena(), 1), content, 'barbarian', 'warrior', bonus)).toBe(true);

    const migrated = migrateSave({
      version: 3,
      savedAt: 1,
      zoneId: 'eldenmoor',
      x: 100,
      y: 100,
      facing: 's',
      raceId: 'high_elf',
      classId: 'warrior',
      sex: 'female',
      level: 4,
      xp: 10,
      hp: 40,
      mana: 0,
      focus: 0,
      copper: 20,
      baseStats: { str: 13, sta: 11, agi: 11, dex: 11, wis: 9, int: 8, cha: 8 },
      bags: [{ itemId: 'threadbare_sack', slots: [null, null, null, null] }],
      equipment: {
        head: null,
        chest: 'rusty_iron_breastplate',
        hands: null,
        legs: null,
        feet: null,
        primary: 'worn_axe',
        secondary: null,
      },
      quests: { wolf_pelts: { stage: 'none', progress: 0 } },
      learned: ['kick'],
      loadout: ['kick'],
      charts: [],
      petOrder: 'follow',
      factions: {},
      bindZone: 'eldenmoor',
      bindX: 1256,
      bindY: 3278,
    });
    expect(migrated?.classId).toBe('wizard');
    expect(migrated?.loadout).toEqual(['shardbolt', 'rimefield']);
    expect(migrated?.learned).toEqual([]);
    expect(migrated?.equipment.chest).toBeNull();
    expect(migrated?.note).toMatch(/Wizard/);
    expect(migrated?.bindZone).toBe('eldenmoor');

    const city = maps.get('eldenmoor');
    expect(city).toBeTruthy();
    for (const [classId, trainerId, starterScroll, laterScroll] of open) {
      const races = classId === 'enchanter' ? ['high_elf', 'dark_elf'] : classId === 'cleric' ? ['high_elf', 'dwarf', 'human', 'halfling', 'dark_elf', 'zasarizian'] : classId === 'paladin' ? ['high_elf', 'dwarf', 'human'] : classId === 'wizard' ? ['high_elf', 'human', 'dark_elf'] : ['high_elf', 'human'];
      expect(content.roster.classes.find((entry) => entry.id === classId)?.races).toEqual(races);
      const door = city!.spawns.find((spawn) => spawn.kind === 'door' && spawn.toZone === `elden_${classId}`);
      expect(door?.toX, classId).toBeTypeOf('number');
      const hall = maps.get(`elden_${classId}`);
      expect(hall, classId).toBeTruthy();
      const state = createWorld(content, arena(), 4);
      const events = applyIntent(state, { type: 'createHero', raceId: 'high_elf', classId, bonus }, content, arena());
      expect(events.find((event) => event.type === 'zone')).toMatchObject({ type: 'zone', zoneId: 'eldenmoor' });
      expect(state.raceId).toBe('high_elf');
      expect(state.classId).toBe(classId);
      expect(state.bindZone).toBe('eldenmoor');
      expect(state.bind).toEqual({ x: 1256, y: 3278 });
      const later = content.items[laterScroll];
      expect(content.abilities[later.teaches!].level).toBeGreaterThan(1);
      if (starterScroll) {
        expect(content.abilities[content.items[starterScroll].teaches!].level).toBe(1);
        expect(state.learned).toContain(content.items[starterScroll].teaches);
      } else {
        expect(state.learned).toContain('shardbolt');
        expect(content.classes.wizard.abilities).toContain('shardbolt');
      }
      commitZone(state, content, hall!, door!.toX!, door!.toY!);
      const trainer = state.actors.find((actor) => actor.defId === trainerId);
      expect(trainer, trainerId).toBeTruthy();
      const player = getPlayer(state);
      player.x = trainer!.x;
      player.y = trainer!.y + 8;
      state.copper = 8000;
      applyIntent(state, { type: 'talkTo', id: trainer!.id }, content, hall!);
      applyIntent(state, { type: 'choice', index: 0 }, content, hall!);
      expect(state.ui.panel).toBe('merchant');
      applyIntent(state, { type: 'buy', itemId: laterScroll }, content, hall!);
      expect(state.learned).not.toContain(later.teaches);
      expect(state.log.at(-1)).toMatch(/level/);
      if (starterScroll) {
        applyIntent(state, { type: 'buy', itemId: starterScroll }, content, hall!);
        expect(state.learned).toContain(content.items[starterScroll].teaches);
      }
      const save = captureSave(state);
      const restored = createWorld(content, hall!, 9);
      applySave(restored, content, hall!, save);
      expect(restored.raceId).toBe('high_elf');
      expect(restored.classId).toBe(classId);
      expect(restored.bindZone).toBe('eldenmoor');
      expect(restored.bind).toEqual({ x: 1256, y: 3278 });
      if (starterScroll) expect(restored.learned).toContain(content.items[starterScroll].teaches);
      else expect(restored.classId).toBe('wizard');
    }
  });

  it('calls an ember for a magician and mends a cleric', () => {
    const bonus = { str: 0, sta: 0, agi: 0, dex: 0, wis: 0, int: 0, cha: 0 };
    const map = arena();
    const mage = createWorld(content, map, 5);
    applyIntent(mage, { type: 'createHero', raceId: 'high_elf', classId: 'magician', bonus }, content, map);
    expect(mage.actors.some((actor) => actor.pet)).toBe(false);
    mage.learned = ['call_ember', 'cinder_bolt'];
    mage.loadout = ['call_ember', 'cinder_bolt'];
    mage.mana = mage.maxMana;
    applyIntent(mage, { type: 'ability', id: 'call_ember' }, content, map);
    const ember = mage.actors.find((actor) => actor.pet);
    expect(ember?.defId).toBe('ember_wisp');
    expect(ember?.alive).toBe(true);
    const foe = blankActor({
      id: 'foe',
      kind: 'mob',
      defId: 'young_wolf',
      name: 'young wolf',
      sprite: 'wolf',
      x: ember!.x + 20,
      y: ember!.y,
      hp: 30,
      maxHp: 30,
      level: 1,
      social: 'wolf',
    });
    mage.actors.push(foe);
    mage.targetId = foe.id;
    applyIntent(mage, { type: 'pet', order: 'attack' }, content, map);
    expect(mage.petOrder).toBe('attack');
    expect(mage.petFocus).toBe(foe.id);
    const saved = captureSave(mage);
    const loaded = createWorld(content, map, 6);
    applySave(loaded, content, map, saved);
    expect(loaded.classId).toBe('magician');
    expect(loaded.actors.some((actor) => actor.pet && actor.defId === 'ember_wisp')).toBe(true);

    const cleric = createWorld(content, map, 7);
    applyIntent(cleric, { type: 'createHero', raceId: 'high_elf', classId: 'cleric', bonus }, content, map);
    cleric.learned = ['quiet_mend'];
    cleric.loadout = ['quiet_mend'];
    cleric.mana = cleric.maxMana;
    const body = getPlayer(cleric);
    body.hp = 5;
    applyIntent(cleric, { type: 'ability', id: 'quiet_mend' }, content, map);
    expect(body.hp).toBeGreaterThan(5);
    expect(cleric.equipment.chest).toBe('rusty_iron_breastplate');
  });
});

describe('Brightforge, Wyrmrest, and the cap at 50', () => {
  const zoneDir = join(process.cwd(), 'src', 'assets', 'zones');
  const maps = new Map<string, ReturnType<typeof parseTiledMap>>();
  maps.set('hoffender', parseTiledMap(JSON.parse(hoffenderRaw) as TiledJson));
  for (const file of readdirSync(zoneDir).filter((name) => name.endsWith('.tmj'))) {
    const map = parseTiledMap(JSON.parse(readFileSync(join(zoneDir, file), 'utf8')) as TiledJson);
    maps.set(map.zoneId, map);
  }
  const bonus = { str: 0, sta: 0, agi: 0, dex: 0, wis: 0, int: 0, cha: 0 };

  it('starts humans in Thornhaven, and keeps Graymoor Hold as its own castle', () => {
    const map = maps.get('thornhaven')!;
    expect(map.townName).toBe('Thornhaven');
    const human = content.roster.races.find((entry) => entry.id === 'human')!;
    expect(human.homeZone).toBe('thornhaven');
    expect(placeName(map, human.homeX!, human.homeY!)).toMatch(/^Thornhaven( West Dock)? - Kingdom of Valdoria$/);
    expect(bodyBlocked(map, human.homeX!, human.homeY!, 5, 3, false)).toBe(false);
    const aldric = map.spawns.find((spawn) => spawn.defId === 'aldric')!;
    const wren = map.spawns.find((spawn) => spawn.defId === 'wren')!;
    const odda = map.spawns.find((spawn) => spawn.defId === 'odda')!;
    expect(placeName(map, aldric.x, aldric.y)).toMatch(/ - Kingdom of Valdoria$/);
    expect(placeName(map, wren.x, wren.y)).toMatch(/ - Kingdom of Valdoria$/);
    expect(placeName(map, odda.x, odda.y)).toBe('Graymoor Hold - Kingdom of Valdoria');
    expect(Math.hypot(aldric.x - human.homeX!, aldric.y - human.homeY!)).toBeLessThan(200);
    const born = createWorld(content, maps.get('hoffender')!, 21);
    applyIntent(born, { type: 'createHero', raceId: 'human', classId: 'warrior', bonus }, content, maps.get('hoffender')!);
    expect(born.bindZone).toBe('thornhaven');
    expect(born.bind.x).toBe(human.homeX);
    expect(born.log.join(' ')).toMatch(/Thornhaven/);
    expect(born.log.join(' ')).not.toMatch(/Graymoor|Frostmere/);
    const hares = content.quests.find((quest) => quest.id === 'lane_hares');
    expect(hares?.description).toMatch(/Thornhaven/);
    expect(hares?.description).not.toMatch(/Graymoor/);
    expect(content.dialogue.aldric.start.text).toMatch(/east gate/);
    expect(content.dialogue.aldric.start.text).not.toMatch(/Frostmere/);
  });

  it('opens Brightforge to dwarves and keeps the other race rules', () => {
    const race = content.roster.races.find((entry) => entry.id === 'dwarf');
    expect(race?.playable).toBe(true);
    expect(race?.homeZone).toBe('brightforge');
    const city = maps.get('brightforge');
    expect(city?.width).toBeGreaterThanOrEqual(256);
    const spawn = city?.spawns.find((entry) => entry.kind === 'spawn');
    expect(spawn?.x).toBe(race?.homeX);
    expect(spawn?.y).toBe(race?.homeY);
    for (const id of ['warrior', 'cleric', 'paladin', 'rogue', 'berserker']) {
      expect(applyHero(createWorld(content, arena(), 2), content, 'dwarf', id, bonus)).toBe(true);
    }
    for (const id of ['shaman', 'warden', 'wizard', 'enchanter', 'magician']) {
      expect(applyHero(createWorld(content, arena(), 3), content, 'dwarf', id, bonus)).toBe(false);
    }
    expect(applyHero(createWorld(content, arena(), 4), content, 'barbarian', 'cleric', bonus)).toBe(false);
    expect(applyHero(createWorld(content, arena(), 5), content, 'barbarian', 'paladin', bonus)).toBe(false);
    const born = createWorld(content, arena(), 6);
    const events = applyIntent(born, { type: 'createHero', raceId: 'dwarf', classId: 'warrior', bonus }, content, arena());
    expect(born.bindZone).toBe('brightforge');
    expect(events.find((event) => event.type === 'zone')).toMatchObject({ type: 'zone', zoneId: 'brightforge' });
    const slopes = city!.spawns.filter((spawn) => spawn.kind === 'mob' && spawn.defId !== 'wall_guard' && spawn.defId !== 'wall_archer').map((spawn) => content.mobs[spawn.defId].level);
    expect(slopes.length).toBeGreaterThan(10);
    for (const level of slopes) {
      expect(level).toBeGreaterThanOrEqual(1);
      expect(level).toBeLessThanOrEqual(10);
    }
    expect(content.mobs.kragg.named).toBe(true);
    expect(content.mobs.old_slate.rare).toBe(true);
    expect(maps.get('brightforge')!.spawns.some((spawn) => spawn.kind === 'door' && spawn.toZone === 'ashdeep')).toBe(true);
    expect(maps.get('brightforge')!.spawns.some((spawn) => spawn.kind === 'door' && spawn.toZone === 'deeproad')).toBe(true);
  });

  it('sails to Eldenmoor and climbs from Wyrmrest to Vyrmathax', () => {
    const valdoria = maps.get('valdoria')!;
    const elden = maps.get('eldenmoor')!;
    expect(valdoria.spawns.some((spawn) => spawn.kind === 'door' && spawn.toZone === 'eldenmoor')).toBe(true);
    expect(elden.spawns.some((spawn) => spawn.kind === 'door' && spawn.toZone === 'valdoria')).toBe(true);
    expect(valdoria.spawns.some((spawn) => spawn.kind === 'door' && spawn.toZone === 'eldenmoor' && spawn.y < 140 * 16)).toBe(true);
    expect(elden.spawns.some((spawn) => spawn.toZone === 'valdoria' && spawn.y < 40 * 16)).toBe(false);
    const hoffender = maps.get('hoffender')!;
    expect(hoffender.spawns.some((spawn) => spawn.kind === 'door' && spawn.toZone === 'wyrmrest')).toBe(true);
    expect(hoffender.spawns.some((spawn) => spawn.kind === 'seam' && spawn.name === 'Wyrmrest')).toBe(false);
    for (const [zone, lo, hi] of [
      ['ashfall', 30, 37],
      ['scalded', 36, 43],
      ['spires', 42, 50],
    ] as const) {
      const levels = maps.get(zone)!.spawns.filter((spawn) => spawn.kind === 'mob' && spawn.defId !== 'wall_guard' && spawn.defId !== 'wall_archer').map((spawn) => content.mobs[spawn.defId].level);
      expect(levels.length, zone).toBeGreaterThan(8);
      for (const level of levels) {
        expect(level, zone).toBeGreaterThanOrEqual(lo);
        expect(level, zone).toBeLessThanOrEqual(hi);
      }
      expect(maps.get(zone)!.width).toBeGreaterThanOrEqual(256);
    }
    expect(content.mobs.korrag.name).toBe('Korrag the Scorched');
    expect(content.mobs.skreeva.name).toBe('Skreeva');
    expect(content.mobs.vyrmathax.level).toBe(50);
    expect(content.mobs.vyrmathax.name).toBe('Vyrmathax the Elder');
    expect(maps.get('spires')!.spawns.some((spawn) => spawn.kind === 'seam' && spawn.name === 'Deeper Lair')).toBe(true);
    expect(maps.get('wyrmrest')!.width).toBeGreaterThanOrEqual(256);
    expect(maps.get('ashfall')!.spawns.some((spawn) => spawn.kind === 'door' && spawn.toZone === 'scalded')).toBe(true);
    expect(maps.get('scalded')!.spawns.some((spawn) => spawn.kind === 'door' && spawn.toZone === 'spires')).toBe(true);
    const safe = (zone: string) => maps.get(zone)!.safe.some((cell) => cell !== 0);
    expect(safe('wyrmrest')).toBe(true);
    expect(safe('ashfall')).toBe(true);
    expect(safe('scalded')).toBe(true);
    expect(safe('thornhaven')).toBe(true);
    expect(safe('valdoria')).toBe(true);
  });

  it('sells a level 50 drill only after the level, and scales a pet', () => {
    const hall = maps.get('bright_warrior');
    expect(hall).toBeTruthy();
    const buyer = createWorld(content, hall!, 6);
    applyIntent(buyer, { type: 'createHero', raceId: 'dwarf', classId: 'warrior', bonus }, content, hall!);
    commitZone(buyer, content, hall!, hall!.spawns.find((spawn) => spawn.kind === 'spawn')!.x, hall!.spawns.find((spawn) => spawn.kind === 'spawn')!.y);
    const trainer = buyer.actors.find((actor) => actor.defId === 'brim');
    expect(trainer).toBeTruthy();
    const player = getPlayer(buyer);
    player.x = trainer!.x;
    player.y = trainer!.y + 8;
    buyer.level = 49;
    player.level = 49;
    buyer.copper = 5000;
    applyIntent(buyer, { type: 'talkTo', id: trainer!.id }, content, hall!);
    applyIntent(buyer, { type: 'choice', index: 0 }, content, hall!);
    expect(buyer.ui.panel).toBe('merchant');
    applyIntent(buyer, { type: 'buy', itemId: 'scroll_last_wall' }, content, hall!);
    expect(buyer.learned).not.toContain('last_wall');
    expect(buyer.log.at(-1)).toMatch(/level 50/);
    buyer.level = 50;
    player.level = 50;
    applyIntent(buyer, { type: 'buy', itemId: 'scroll_last_wall' }, content, hall!);
    expect(buyer.learned).toContain('last_wall');
    expect(content.abilities.last_wall.level).toBe(50);
    for (const classId of ['warrior', 'shaman', 'rogue', 'berserker', 'warden', 'wizard', 'cleric', 'enchanter', 'paladin', 'magician']) {
      const top = Object.values(content.abilities).filter((ability) => ability.classId === classId).map((ability) => ability.level);
      expect(Math.max(...top), classId).toBe(50);
    }
    const wolf = content.mobs.warden_wolf;
    const young = petStrike(wolf.damage, wolf.attack, 1);
    const grown = petStrike(wolf.damage, wolf.attack, 50);
    expect(grown.attack).toBeGreaterThan(young.attack);
    expect(grown.damage.bonus).toBeGreaterThan(young.damage.bonus);
    const warden = createWorld(content, arena(), 8);
    applyIntent(warden, { type: 'createHero', raceId: 'barbarian', classId: 'warden', bonus }, content, arena());
    const cub = warden.actors.find((actor) => actor.pet);
    expect(cub?.level).toBe(1);
    warden.level = 20;
    getPlayer(warden).level = 20;
    warden.xp = 0;
    // Level-up from 20 is not how the pet hears it; grant the rest of the climb.
    warden.debug = true;
    applyIntent(warden, { type: 'debugGrantXp', amount: 500000 }, content, arena());
    const elder = warden.actors.find((actor) => actor.pet);
    expect(elder?.level).toBe(50);
    expect(elder!.maxHp).toBeGreaterThan(cub!.maxHp);
  });

  it('moves a hero off a removed tile and keeps old saves', () => {
    const map = maps.get('thornhaven')!;
    let blockedX = 0;
    let blockedY = 0;
    for (let ty = 2; ty < map.height - 2 && blockedX === 0; ty++) {
      for (let tx = 2; tx < map.width - 2; tx++) {
        const x = tx * map.tileWidth + 8;
        const y = ty * map.tileWidth + 14;
        if (bodyBlocked(map, x, y, 5, 3, false)) {
          blockedX = x;
          blockedY = y;
          break;
        }
      }
    }
    expect(blockedX).toBeGreaterThan(0);
    const legacy = {
      version: 3,
      savedAt: 9,
      zoneId: 'thornhaven',
      x: blockedX,
      y: blockedY,
      facing: 's' as const,
      raceId: 'barbarian',
      classId: 'warrior',
      sex: 'male' as const,
      level: 14,
      xp: 12,
      hp: 80,
      mana: 0,
      focus: 0,
      copper: 40,
      baseStats: { str: 14, sta: 12, agi: 10, dex: 10, wis: 8, int: 6, cha: 8 },
      bags: [{ itemId: 'threadbare_sack', slots: [null, null, null, null] }],
      equipment: {
        head: null,
        chest: 'cracked_leather_tunic',
        hands: null,
        legs: null,
        feet: null,
        primary: 'worn_axe',
        secondary: null,
      },
      quests: { wolf_pelts: { stage: 'done' as const, progress: 4 } },
      learned: ['kick'],
      loadout: ['kick'],
      charts: ['hoffender'],
      petOrder: 'follow' as const,
      factions: {},
      bindZone: 'thornhaven',
      bindX: 320,
      bindY: 480,
    };
    const moved = createWorld(content, map, 11);
    applySave(moved, content, map, legacy);
    const body = getPlayer(moved);
    expect(bodyBlocked(map, body.x, body.y, 5, 3, false)).toBe(false);
    expect(nearestStand(map, blockedX, blockedY)).toEqual({ x: body.x, y: body.y });
    expect(moved.level).toBe(14);
    expect(moved.raceId).toBe('barbarian');
    expect(moved.bindZone).toBe('thornhaven');

    const v1 = migrateSave({
      version: 1,
      savedAt: 1,
      zoneId: 'hoffender',
      x: 100,
      y: 100,
      facing: 's',
      raceId: 'barbarian',
      classId: 'warrior',
      sex: 'male',
      level: 3,
      xp: 5,
      hp: 40,
      mana: 0,
      focus: 0,
      copper: 10,
      baseStats: { str: 14, sta: 12, agi: 10, dex: 10, wis: 8, int: 6, cha: 8 },
      inventory: [{ itemId: 'wolf_pelt', qty: 1 }],
      equipment: {
        head: null,
        chest: null,
        hands: null,
        legs: null,
        feet: null,
        primary: 'worn_axe',
        secondary: null,
      },
      quests: {},
      learned: [],
      loadout: ['kick'],
      charts: [],
      factions: {},
    });
    expect(v1?.classId).toBe('warrior');
    expect(v1?.raceId).toBe('barbarian');
    expect(v1?.level).toBe(3);
  });

  it('walks a hero off a shore tile the new coast covered', () => {
    const map = maps.get('saltmere')!;
    let waterX = 0;
    let waterY = 0;
    for (let ty = 150; ty < map.height - 4 && waterX === 0; ty++) {
      for (let tx = 4; tx < map.width - 4; tx++) {
        const id = map.ground[ty * map.width + tx];
        if (id !== 7 && id !== 8) continue;
        const dry = [[1, 0], [-1, 0], [0, 1], [0, -1]].some(([dx, dy]) => map.collision[(ty + dy) * map.width + tx + dx] === 0);
        if (!dry) continue;
        waterX = tx * map.tileWidth + 8;
        waterY = ty * map.tileWidth + 14;
        break;
      }
    }
    expect(waterX).toBeGreaterThan(0);
    const legacy = {
      version: 3,
      savedAt: 9,
      zoneId: 'saltmere',
      x: waterX,
      y: waterY,
      facing: 'n' as const,
      raceId: 'human',
      classId: 'warrior',
      sex: 'female' as const,
      level: 24,
      xp: 40,
      hp: 90,
      mana: 0,
      focus: 0,
      copper: 80,
      baseStats: { str: 14, sta: 12, agi: 10, dex: 10, wis: 8, int: 6, cha: 8 },
      bags: [{ itemId: 'threadbare_sack', slots: [null, null, null, null] }],
      equipment: {
        head: null,
        chest: 'cracked_leather_tunic',
        hands: null,
        legs: null,
        feet: null,
        primary: 'worn_axe',
        secondary: null,
      },
      quests: {},
      learned: ['kick'],
      loadout: ['kick'],
      charts: ['saltmere'],
      petOrder: 'follow' as const,
      factions: {},
      bindZone: 'saltmere',
      bindX: 128 * 16,
      bindY: 80 * 16,
    };
    const moved = createWorld(content, map, 19);
    applySave(moved, content, map, legacy);
    const body = getPlayer(moved);
    // A save in shallow water keeps swimming (swimming PR); anywhere else it is moved to open ground.
    expect(isSwimming(map, body.x, body.y) || !bodyBlocked(map, body.x, body.y, 5, 3, false)).toBe(true);
    const stood = Math.max(Math.abs(body.x - waterX), Math.abs(body.y - waterY));
    expect(stood).toBeLessThanOrEqual(16 * 8);
    expect(moved.level).toBe(24);
    expect(moved.zoneId).toBe('saltmere');
    expect(moved.charts).toContain('saltmere');
  });
});

describe('Wood elves, Grokthul ogres, and Ironhollow', () => {
  const zoneDir = join(process.cwd(), 'src', 'assets', 'zones');
  const maps = new Map<string, ReturnType<typeof parseTiledMap>>();
  for (const file of readdirSync(zoneDir).filter((name) => name.endsWith('.tmj'))) {
    const map = parseTiledMap(JSON.parse(readFileSync(join(zoneDir, file), 'utf8')) as TiledJson);
    maps.set(map.zoneId, map);
  }
  const bonus = { str: 0, sta: 0, agi: 0, dex: 0, wis: 0, int: 0, cha: 0 };
  const levels = (zone: string) =>
    maps.get(zone)!.spawns.filter((spawn) => spawn.kind === 'mob' && spawn.defId !== 'wall_guard' && spawn.defId !== 'wall_archer').map((spawn) => content.mobs[spawn.defId].level);

  it('opens Canipure to wood elves and Grokthul Hold to ogres', () => {
    const wood = content.roster.races.find((entry) => entry.id === 'wood_elf');
    const ogre = content.roster.races.find((entry) => entry.id === 'ogre');
    expect(wood?.playable).toBe(true);
    expect(ogre?.playable).toBe(true);
    expect(wood?.homeZone).toBe('canipure');
    expect(ogre?.homeZone).toBe('grokthul');
    const city = maps.get('canipure')!;
    const hold = maps.get('grokthul')!;
    expect(city.width).toBeGreaterThanOrEqual(256);
    expect(hold.width).toBeGreaterThanOrEqual(256);
    const woodSpawn = city.spawns.find((entry) => entry.kind === 'spawn');
    const ogreSpawn = hold.spawns.find((entry) => entry.kind === 'spawn');
    expect(woodSpawn?.x).toBe(wood?.homeX);
    expect(woodSpawn?.y).toBe(wood?.homeY);
    expect(ogreSpawn?.x).toBe(ogre?.homeX);
    expect(ogreSpawn?.y).toBe(ogre?.homeY);
    for (const id of ['warden', 'rogue', 'druid', 'ranger']) {
      expect(applyHero(createWorld(content, arena(), 2), content, 'wood_elf', id, bonus)).toBe(true);
    }
    for (const id of ['warrior', 'wizard', 'berserker']) {
      expect(applyHero(createWorld(content, arena(), 3), content, 'wood_elf', id, bonus)).toBe(false);
    }
    for (const id of ['warrior', 'shaman', 'berserker']) {
      expect(applyHero(createWorld(content, arena(), 4), content, 'ogre', id, bonus)).toBe(true);
    }
    expect(applyHero(createWorld(content, arena(), 5), content, 'ogre', 'druid', bonus)).toBe(false);
    expect(applyHero(createWorld(content, arena(), 6), content, 'barbarian', 'druid', bonus)).toBe(false);
    expect(applyHero(createWorld(content, arena(), 7), content, 'high_elf', 'ranger', bonus)).toBe(false);
    const born = createWorld(content, arena(), 8);
    const events = applyIntent(born, { type: 'createHero', raceId: 'wood_elf', classId: 'druid', bonus }, content, arena());
    expect(born.bindZone).toBe('canipure');
    expect(events.find((event) => event.type === 'zone')).toMatchObject({ type: 'zone', zoneId: 'canipure' });
    expect(born.learned).toContain('briar_mend');
    expect(born.learned).not.toContain('quick_shot');
    expect(content.classes.druid.abilities).toEqual([]);
    expect(content.classes.ranger.abilities).toEqual([]);
    const ogreBorn = createWorld(content, arena(), 9);
    applyIntent(ogreBorn, { type: 'createHero', raceId: 'ogre', classId: 'warrior', bonus }, content, arena());
    expect(ogreBorn.bindZone).toBe('grokthul');
    expect(getPlayer(ogreBorn).scale).toBeGreaterThan(1.3);
    expect(getPlayer(born).sprite).toBe('body_wood_elf_m');
    expect(getPlayer(ogreBorn).sprite).toBe('body_ogre_m');
  });

  it('connects the forest, the hills, and the Grokthul peaks', () => {
    expect(maps.get('valdoria')!.spawns.some((spawn) => spawn.kind === 'door' && spawn.toZone === 'ironhollow')).toBe(true);
    expect(maps.get('ironhollow')!.spawns.some((spawn) => spawn.kind === 'door' && spawn.toZone === 'valdoria')).toBe(true);
    expect(maps.get('ironhollow')!.spawns.some((spawn) => spawn.kind === 'door' && spawn.toZone === 'canipure')).toBe(true);
    expect(maps.get('canipure')!.spawns.some((spawn) => spawn.kind === 'door' && spawn.toZone === 'ironhollow')).toBe(true);
    expect(maps.get('canipure')!.spawns.some((spawn) => spawn.kind === 'door' && spawn.toZone === 'eldenmoor')).toBe(true);
    expect(maps.get('wyrmrest')!.spawns.some((spawn) => spawn.kind === 'door' && spawn.toZone === 'grokthul_peaks')).toBe(true);
    expect(maps.get('grokthul_peaks')!.spawns.some((spawn) => spawn.kind === 'door' && spawn.toZone === 'wyrmrest')).toBe(true);
    expect(maps.get('grokthul_peaks')!.spawns.some((spawn) => spawn.kind === 'door' && spawn.toZone === 'grokthul')).toBe(true);
    expect(maps.get('grokthul')!.spawns.some((spawn) => spawn.kind === 'door' && spawn.toZone === 'grokthul_peaks')).toBe(true);
    for (const [zone, lo, hi] of [
      ['canipure', 1, 10],
      ['ironhollow', 18, 28],
      ['grokthul', 1, 10],
      ['grokthul_peaks', 28, 35],
    ] as const) {
      const found = levels(zone);
      expect(found.length, zone).toBeGreaterThan(8);
      for (const level of found) {
        expect(level, zone).toBeGreaterThanOrEqual(lo);
        expect(level, zone).toBeLessThanOrEqual(hi);
      }
      expect(maps.get(zone)!.width, zone).toBeGreaterThanOrEqual(256);
      expect(maps.get(zone)!.safe.some((cell) => cell !== 0), zone).toBe(true);
    }
    expect(content.mobs.mossantler.rare).toBe(true);
    expect(content.mobs.old_marrow.rare).toBe(true);
    expect(content.mobs.old_marrow.name).toBe('Old Marrow');
    expect(content.mobs.cindermaw.rare).toBe(true);
    expect(content.mobs.cindermaw.level).toBe(35);
    expect(content.mobs.puck.named).toBe(true);
    expect(content.mobs.rusk.named).toBe(true);
    expect(content.dialogue.edric.start.text).toMatch(/King Aldric Valdor/);
    expect(content.dialogue.grukka.start.text).toMatch(/not Vargan/);
    for (const id of ['canipure', 'greenreach', 'ironhollow', 'ironhollow_hills', 'grokthul', 'grokthul_valley', 'grokthul_peaks']) {
      expect(content.maps[id], id).toBeTruthy();
    }
  });

  it('sells druid and ranger drills only after the level, and keeps Canipure cold to other races', () => {
    for (const classId of ['druid', 'ranger'] as const) {
      const top = Object.values(content.abilities).filter((ability) => ability.classId === classId).map((ability) => ability.level);
      expect(Math.max(...top), classId).toBe(50);
      expect(top.filter((level) => level === 1).length, classId).toBeGreaterThan(0);
    }
    const hall = maps.get('can_druid')!;
    const buyer = createWorld(content, hall, 4);
    applyHero(buyer, content, 'wood_elf', 'druid', bonus);
    const trainer = buyer.actors.find((actor) => actor.defId === 'briar')!;
    const player = getPlayer(buyer);
    player.x = trainer.x;
    player.y = trainer.y + 8;
    buyer.copper = 8000;
    applyIntent(buyer, { type: 'talkTo', id: trainer.id }, content, hall);
    expect(buyer.ui.nodeId).toBe('start');
    applyIntent(buyer, { type: 'choice', index: 0 }, content, hall);
    expect(buyer.ui.panel).toBe('merchant');
    applyIntent(buyer, { type: 'buy', itemId: 'scroll_green_crown' }, content, hall);
    expect(buyer.learned).not.toContain('green_crown');
    expect(buyer.log.at(-1)).toMatch(/level 50/);
    buyer.level = 50;
    player.level = 50;
    applyIntent(buyer, { type: 'buy', itemId: 'scroll_green_crown' }, content, hall);
    expect(buyer.learned).toContain('green_crown');

    const outsider = createWorld(content, hall, 5);
    applyHero(outsider, content, 'human', 'druid', bonus);
    getPlayer(outsider).x = trainer.x;
    getPlayer(outsider).y = trainer.y + 8;
    applyIntent(outsider, { type: 'talkTo', id: trainer.id }, content, hall);
    expect(outsider.ui.nodeId).toBe('outsider');
    const otherClass = createWorld(content, hall, 51);
    applyHero(otherClass, content, 'wood_elf', 'warrior', bonus);
    getPlayer(otherClass).x = trainer.x;
    getPlayer(otherClass).y = trainer.y + 8;
    applyIntent(otherClass, { type: 'talkTo', id: trainer.id }, content, hall);
    expect(otherClass.ui.panel).toBe('none');
    expect(otherClass.ui.nodeId).toBeNull();
    expect(otherClass.log.some((line) => /trains/.test(line))).toBe(false);
    applyIntent(outsider, { type: 'choice', index: 0 }, content, hall);
    expect(outsider.ui.panel).not.toBe('merchant');

    const shop = maps.get('can_shop')!;
    const guest = createWorld(content, shop, 6);
    applyHero(guest, content, 'ogre', 'warrior', bonus);
    const moss = guest.actors.find((actor) => actor.defId === 'moss')!;
    getPlayer(guest).x = moss.x;
    getPlayer(guest).y = moss.y + 8;
    guest.copper = 500;
    applyIntent(guest, { type: 'talkTo', id: moss.id }, content, shop);
    expect(guest.ui.nodeId).toBe('outsider');
    applyIntent(guest, { type: 'choice', index: 0 }, content, shop);
    expect(guest.ui.panel).toBe('merchant');
    applyIntent(guest, { type: 'buy', itemId: 'grove_staff' }, content, shop);
    expect(guest.equipment.primary).not.toBe('grove_staff');
    expect(guest.bags.some((bag) => bag?.slots.some((slot) => slot?.itemId === 'grove_staff'))).toBe(false);
    applyIntent(guest, { type: 'buy', itemId: 'trail_ration' }, content, shop);
    expect(countItem(guest, 'trail_ration')).toBeGreaterThan(0);
    const elf = createWorld(content, shop, 7);
    applyHero(elf, content, 'high_elf', 'wizard', bonus);
    const mossAgain = elf.actors.find((actor) => actor.defId === 'moss')!;
    getPlayer(elf).x = mossAgain.x;
    getPlayer(elf).y = mossAgain.y + 8;
    applyIntent(elf, { type: 'talkTo', id: mossAgain.id }, content, shop);
    expect(elf.ui.nodeId).toBe('start');
  });

  it('sets every hall door on the tile the player walks through', () => {
    const doorSteps = new Set([37, 38, 43, 44, 76, 77, 88, 89, 100, 101, 112, 113, 124, 125, 156, 157, 168, 169, 180, 181, 192, 193, 204, 205, 216, 217]);
    const halls = new Set([
      'inn', 'shop', 'needles', 'forge', 'smithy', 'mead', 'warrior', 'warden', 'wizard', 'shaman', 'rogue', 'berserker',
      'elden_inn', 'elden_wizard', 'elden_cleric', 'elden_enchanter', 'elden_paladin', 'elden_magician', 'elden_shop',
      'bright_warrior', 'bright_cleric', 'bright_paladin', 'bright_rogue', 'bright_berserker', 'bright_shop',
      'can_warden', 'can_rogue', 'can_druid', 'can_ranger', 'can_shop',
      'grok_warrior', 'grok_shaman', 'grok_berserker', 'grok_shop',
      'bram_warrior', 'bram_rogue', 'bram_warden', 'bram_druid', 'bram_cleric', 'bram_shop',
      'ash_shop', 'salt_shop',
      'ill_wizard', 'ill_rogue', 'ill_cleric', 'ill_enchanter', 'ill_warrior', 'ill_shop', 'ill_quarter_warrior', 'ill_quarter_rogue',
      'rot_warrior', 'rot_shaman', 'rot_berserker', 'rot_rogue', 'rot_shop', 'kharn_delve',
    ]);
    const hoffender = parseTiledMap(JSON.parse(hoffenderRaw) as TiledJson);
    const all = new Map(maps);
    all.set('hoffender', hoffender);
    for (const map of all.values()) {
      for (const spawn of map.spawns) {
        if (spawn.kind !== 'door' || !spawn.toZone || !halls.has(spawn.toZone)) continue;
        const tx = Math.floor(spawn.x / map.tileWidth);
        const ty = Math.floor(spawn.y / map.tileWidth);
        const index = ty * map.width + tx;
        expect(doorSteps.has(map.ground[index]), `${map.zoneId} ${spawn.name}`).toBe(true);
        expect(map.collision[index], `${map.zoneId} ${spawn.name}`).toBe(0);
      }
    }
  });

  it('builds every door at least as tall and as wide as the hero', () => {
    const heroH = atlas.hero.frameH;
    const heroW = atlas.hero.frameW;
    const faces = new Set([
      33, 34, 35, 36, 37, 38, 39, 40, 41, 42, 43, 44,
      72, 73, 74, 75, 76, 77, 84, 85, 86, 87, 88, 89,
      96, 97, 98, 99, 100, 101, 108, 109, 110, 111, 112, 113,
      120, 121, 122, 123, 124, 125, 132, 133, 135, 136,
      152, 153, 154, 155, 156, 157, 164, 165, 166, 167, 168, 169, 176, 177, 178, 179, 180, 181,
      188, 189, 190, 191, 192, 193, 200, 201, 202, 203, 204, 205, 212, 213, 214, 215, 216, 217,
    ]);
    const bottoms = new Set([37, 38, 43, 44, 76, 77, 88, 89, 100, 101, 112, 113, 124, 125, 132, 133, 156, 157, 168, 169, 180, 181, 192, 193, 204, 205, 216, 217]);
    const hoffender = parseTiledMap(JSON.parse(hoffenderRaw) as TiledJson);
    const all = new Map(maps);
    all.set('hoffender', hoffender);
    let doors = 0;
    for (const map of all.values()) {
      for (let ty = 0; ty < map.height; ty++) {
        for (let tx = 0; tx < map.width; tx++) {
          const gid = map.ground[ty * map.width + tx];
          if (!bottoms.has(gid)) continue;
          const below = ty + 1 < map.height ? map.ground[(ty + 1) * map.width + tx] : 0;
          if (faces.has(below)) continue;
          let height = 1;
          for (let y = ty - 1; y >= 0 && faces.has(map.ground[y * map.width + tx]); y--) height += 1;
          const beside = tx + 1 < map.width && bottoms.has(map.ground[ty * map.width + tx + 1]);
          const other = tx > 0 && bottoms.has(map.ground[ty * map.width + tx - 1]);
          expect(height * map.tileWidth, `${map.zoneId} ${tx},${ty}`).toBeGreaterThanOrEqual(heroH);
          expect((beside || other ? 2 : 1) * map.tileWidth, `${map.zoneId} ${tx},${ty}`).toBeGreaterThanOrEqual(heroW);
          doors += 1;
        }
      }
    }
    expect(doors).toBeGreaterThan(20);
  });

  it('paints pointed elf ears and a wider ogre than a human', () => {
    const png = PNG.sync.read(readFileSync(join(process.cwd(), 'src', 'assets', 'portrait.png')));
    const frameH = atlas.portrait.frameH;
    const opaque = (rowName: string, x: number, y: number) => {
      const row = atlas.portrait.rows[rowName as keyof typeof atlas.portrait.rows];
      const i = ((row * frameH + y) * png.width + x) * 4;
      return png.data[i + 3] > 10;
    };
    expect(opaque('body_high_elf_m', 36, 8)).toBe(true);
    expect(opaque('body_wood_elf_f', 36, 10)).toBe(true);
    expect(opaque('body_human_m', 36, 8)).toBe(false);
    expect(opaque('body_ogre_m', 6, 36)).toBe(true);
    expect(opaque('body_human_m', 6, 36)).toBe(false);
    expect(atlas.people.rows.grukka).toBeGreaterThanOrEqual(0);
    expect(atlas.people.rows.vaela).toBeGreaterThanOrEqual(0);
    expect(atlas.people.rows.durgan).toBeGreaterThanOrEqual(0);
  });

  it('gives women a cut of chest and leg armor without touching the male rows', () => {
    expect(gearRowForSex('chest_cloth', 'female')).toBe('chest_cloth_f');
    expect(gearRowForSex('legs_plate', 'male')).toBe('legs_plate');
    expect(gearRowForSex('weapon_axe', 'female')).toBe('weapon_axe');
    expect(raceGearRow('high_elf', gearRowForSex('chest_plate', 'female'))).toBe('high_elf_chest_plate_f');
    expect(raceGearRow('barbarian', 'body_f')).toBe('body_f');
    const png = PNG.sync.read(readFileSync(join(process.cwd(), 'src', 'assets', 'hero.png')));
    expect(png.width).toBeLessThanOrEqual(4096);
    expect(png.height).toBeLessThanOrEqual(4096);
    const parts = ['chest_leather', 'chest_cloth', 'chest_chain', 'chest_plate', 'chest_fur', 'legs_leather', 'legs_cloth', 'legs_chain', 'legs_plate'];
    for (const race of ['barbarian', 'human', 'dwarf', 'high_elf', 'wood_elf', 'ogre', 'halfling', 'dark_elf', 'troll', 'zasarizian']) {
      for (const part of parts) {
        const row = race === 'barbarian' ? `${part}_f` : `${race}_${part}_f`;
        expect(atlas.hero.rows[row as keyof typeof atlas.hero.rows], row).toBeGreaterThanOrEqual(0);
        expect(atlas.portrait.rows[row as keyof typeof atlas.portrait.rows], row).toBeGreaterThanOrEqual(0);
      }
    }
    const portrait = PNG.sync.read(readFileSync(join(process.cwd(), 'src', 'assets', 'portrait.png')));
    const frameW = atlas.portrait.frameW;
    const frameH = atlas.portrait.frameH;
    const changed = (maleName: string, femaleName: string) => {
      const male = atlas.portrait.rows[maleName as keyof typeof atlas.portrait.rows];
      const female = atlas.portrait.rows[femaleName as keyof typeof atlas.portrait.rows];
      let n = 0;
      for (let y = 0; y < frameH; y++) {
        for (let x = 0; x < frameW; x++) {
          const im = ((male * frameH + y) * portrait.width + x) * 4;
          const iff = ((female * frameH + y) * portrait.width + x) * 4;
          if (portrait.data[im] !== portrait.data[iff] || portrait.data[im + 3] !== portrait.data[iff + 3]) n += 1;
        }
      }
      return n;
    };
    expect(changed('body_m', 'body_f')).toBeGreaterThan(40);
    expect(changed('body_human_m', 'body_human_f')).toBeGreaterThan(40);
    expect(changed('body_dwarf_m', 'body_dwarf_f')).toBeGreaterThan(20);
    expect(changed('body_ogre_m', 'body_ogre_f')).toBeGreaterThan(20);
    expect(changed('body_zasarizian_m', 'body_zasarizian_f')).toBeGreaterThan(20);
  });

  it('gives every playable body a crouch, a seat, a fall, and a death', () => {
    const hero = atlas.hero as { poses?: string[]; rows: Record<string, number>; framesPerDir: number };
    expect(hero.poses).toEqual(['idle0', 'idle1', 'walk0', 'walk1', 'crouch', 'sit', 'fall', 'dead', 'swim0', 'swim1']);
    expect(hero.framesPerDir).toBe(10);
    for (const race of ['barbarian', 'human', 'dwarf', 'high_elf', 'wood_elf', 'ogre', 'halfling', 'dark_elf', 'troll', 'zasarizian']) {
      const male = race === 'barbarian' ? 'body_m' : `body_${race}_m`;
      const female = race === 'barbarian' ? 'body_f' : `body_${race}_f`;
      expect(hero.rows[male], male).toBeGreaterThanOrEqual(0);
      expect(hero.rows[female], female).toBeGreaterThanOrEqual(0);
    }
  });

  it('shoots a bow from outside melee', () => {
    const map = arena();
    const state = createWorld(content, map, 9);
    applyHero(state, content, 'wood_elf', 'ranger', { str: 0, sta: 0, agi: 0, dex: 0, wis: 0, int: 0, cha: 0 });
    const player = getPlayer(state);
    player.x = 120;
    player.y = 40;
    state.equipment.primary = 'wood_bow';
    state.autoAttack = true;
    state.targetId = 'mob_far';
    state.actors.push(blankActor({ id: 'mob_far', kind: 'mob', defId: 'young_wolf', name: 'young wolf', sprite: 'young_wolf', x: 240, y: 40, hp: 80, maxHp: 80, alive: true, level: 1 }));
    let shot = false;
    for (let i = 0; i < 40; i++) {
      const events = step(state, content, map);
      if (events.some((event) => event.type === 'shot')) shot = true;
    }
    expect(shot).toBe(true);
    expect(Math.hypot(player.x - 240, player.y - 40)).toBeGreaterThan(content.tuning.meleeRange);
  });
});

describe('town doors, wanderers, and stable horses', () => {
    const bottoms = new Set([37, 38, 43, 44, 76, 77, 88, 89, 100, 101, 112, 113, 124, 125, 156, 157, 168, 169, 180, 181, 192, 193, 204, 205, 216, 217]);
  const towns = ['hoffender', 'thornhaven', 'valdoria', 'wyrmrest', 'ironhollow', 'eldenmoor', 'brightforge', 'canipure', 'grokthul', 'ashfall', 'scalded', 'spires', 'grokthul_peaks', 'frostfang', 'ashdeep', 'veilspire', 'bramblebrook', 'saltmere', 'badlands', 'deeproad', 'illindral', 'gloomreach', 'zasar', 'sunder_landing', 'morzul'];
  const maps = new Map<string, ReturnType<typeof parseTiledMap>>();
  maps.set('hoffender', parseTiledMap(JSON.parse(hoffenderRaw) as TiledJson));
  for (const file of readdirSync(join(process.cwd(), 'src', 'assets', 'zones')).filter((name) => name.endsWith('.tmj'))) {
    const map = parseTiledMap(JSON.parse(readFileSync(join(process.cwd(), 'src', 'assets', 'zones', file), 'utf8')) as TiledJson);
    maps.set(map.zoneId, map);
  }

  it('sends every visible town door into a room with a way back', () => {
    let doors = 0;
    for (const id of towns) {
      const map = maps.get(id);
      expect(map, id).toBeTruthy();
      for (let ty = 0; ty < map!.height; ty++) {
        for (let tx = 0; tx < map!.width; tx++) {
          const gid = map!.ground[ty * map!.width + tx];
          const right = tx + 1 < map!.width ? map!.ground[ty * map!.width + tx + 1] : 0;
          const pair = (gid === 37 && right === 38) || (gid === 43 && right === 44) || (gid === 76 && right === 77) || (gid === 88 && right === 89) || (gid === 100 && right === 101) || (gid === 112 && right === 113) || (gid === 124 && right === 125) || (gid === 156 && right === 157) || (gid === 168 && right === 169) || (gid === 180 && right === 181) || (gid === 192 && right === 193) || (gid === 204 && right === 205) || (gid === 216 && right === 217);
          if (!pair || !bottoms.has(gid)) continue;
          const spawn = map!.spawns.find((entry) => entry.kind === 'door' && entry.toZone && Math.hypot(entry.x - (tx * 16 + 8), entry.y - (ty * 16 + 8)) < 28);
          expect(spawn, `${id} door ${tx},${ty}`).toBeTruthy();
          const dest = maps.get(spawn!.toZone!);
          expect(dest, `${id} -> ${spawn!.toZone}`).toBeTruthy();
          expect(bodyBlocked(dest!, spawn!.toX ?? 0, spawn!.toY ?? 0, 5, 3, false), `${spawn!.name} lands blocked`).toBe(false);
          const back = dest!.spawns.find((entry) => entry.kind === 'door' && (entry.toZone === id || spawn!.toZone === 'house'));
          expect(back, `${spawn!.toZone} returns to ${id}`).toBeTruthy();
          doors += 1;
        }
      }
    }
    expect(doors).toBeGreaterThan(20);
  });

  it('names each interior for the town its door belongs to', () => {
    for (const id of towns) {
      const map = maps.get(id)!;
      for (const door of map.spawns) {
        if (door.kind !== 'door' || !door.toZone?.startsWith('room_')) continue;
        const room = maps.get(door.toZone);
        expect(room, door.toZone).toBeTruthy();
        expect(room!.townName, door.name).not.toMatch(/room \d+$/);
        const tx = Math.floor(door.x / 16);
        const ty = Math.floor(door.y / 16);
        const inGraymoor = id === 'thornhaven' && tx >= 88 && tx <= 184 && ty >= 16 && ty <= 92;
        expect(room!.townName, `${id} ${tx},${ty}`).toBe(inGraymoor ? 'Graymoor Hold' : map.townName);
      }
    }
    const haven = [...maps.values()].find((map) => map.townName === 'Thornhaven' && map.zoneId.startsWith('room_'));
    const forge = [...maps.values()].find((map) => map.townName === 'Brightforge' && map.zoneId.startsWith('room_'));
    expect(haven?.townName).toBe('Thornhaven');
    expect(forge?.townName).toBe('Brightforge');
  });

  it('gives every town at least four named wanderers', () => {
    for (const id of towns) {
      const folk = maps.get(id)!.spawns.filter((spawn) => spawn.kind === 'npc' && spawn.ambient);
      expect(folk.length, id).toBeGreaterThanOrEqual(4);
      for (const spawn of folk) expect(content.npcs[spawn.defId]?.barks?.length).toBeGreaterThan(0);
    }
    const hold = maps.get('thornhaven')!.spawns.filter((spawn) => spawn.ambient && spawn.y < 100 * 16);
    const harbor = maps.get('thornhaven')!.spawns.filter((spawn) => spawn.ambient && spawn.x < 70 * 16);
    expect(hold.length).toBeGreaterThanOrEqual(3);
    expect(harbor.length).toBeGreaterThanOrEqual(3);
  });

  it('furnishes a tavern, a smith, and a stable, and keeps horses as future mounts', () => {
    const props = [...maps.values()].flatMap((map) => map.spawns.filter((spawn) => spawn.kind === 'prop'));
    expect(props.some((spawn) => spawn.sprite === 'bar')).toBe(true);
    expect(props.some((spawn) => spawn.sprite === 'forge' || spawn.sprite === 'anvil')).toBe(true);
    expect(props.some((spawn) => spawn.sprite?.startsWith('horse_'))).toBe(true);
    const mounts = JSON.parse(readFileSync(join(process.cwd(), 'src', 'content', 'mounts.json'), 'utf8')) as { mounts: { rideable: boolean; sprite: string }[] };
    expect(mounts.mounts.every((mount) => mount.rideable === false)).toBe(true);
    for (const mount of mounts.mounts) expect(props.some((spawn) => spawn.sprite === mount.sprite)).toBe(true);
  });
});

describe('hostile spawns on the leveling roads', () => {
  const zoneDir = join(process.cwd(), 'src', 'assets', 'zones');
  const maps = new Map<string, ReturnType<typeof parseTiledMap>>();
  maps.set('hoffender', parseTiledMap(JSON.parse(hoffenderRaw) as TiledJson));
  for (const file of readdirSync(zoneDir).filter((name) => name.endsWith('.tmj'))) {
    const map = parseTiledMap(JSON.parse(readFileSync(join(zoneDir, file), 'utf8')) as TiledJson);
    maps.set(map.zoneId, map);
  }

  function mobs(zone: string) {
    return maps.get(zone)!.spawns.filter((spawn) => spawn.kind === 'mob');
  }

  it('keeps a camp in every starter city and dungeon road', () => {
    const least: Record<string, number> = {
      hoffender: 40,
      thornhaven: 20,
      eldenmoor: 24,
      brightforge: 15,
      canipure: 15,
      grokthul: 12,
      ironhollow: 12,
      blackice1: 8,
      blackice2: 8,
      blackice3: 6,
      frostfang: 30,
    };
    for (const [zone, count] of Object.entries(least)) {
      expect(mobs(zone).length, zone).toBeGreaterThanOrEqual(count);
      for (const spawn of mobs(zone)) expect(content.mobs[spawn.defId], `${zone} ${spawn.defId}`).toBeTruthy();
    }
  });

  it('puts Eldenweald hostiles on the north trail, where a walk out of the gate can see them', () => {
    const map = maps.get('eldenmoor')!;
    const wildPath: Array<[number, number]> = [];
    for (let ty = 0; ty < map.height; ty++) {
      for (let tx = 0; tx < map.width; tx++) {
        const tile = map.ground[ty * map.width + tx];
        if ((tile === 4 || tile === 5) && !map.safe[ty * map.width + tx]) wildPath.push([tx, ty]);
      }
    }
    const near = mobs('eldenmoor').filter((spawn) => {
      const x = spawn.x / map.tileWidth;
      const y = spawn.y / map.tileWidth;
      return wildPath.some(([tx, ty]) => Math.max(Math.abs(tx - x), Math.abs(ty - y)) <= 4);
    });
    expect(near.length).toBeGreaterThanOrEqual(12);
    expect(near.some((spawn) => spawn.defId === 'meadow_hare' && spawn.y / map.tileWidth > 130)).toBe(true);
  });

  it('lets Next target a weald wolf and an attack land', () => {
    const map = maps.get('eldenmoor')!;
    const state = createWorld(content, map, 3);
    const wolf = state.actors.find((actor) => actor.defId === 'weald_wolf');
    expect(wolf).toBeTruthy();
    const player = getPlayer(state);
    player.x = wolf!.x;
    player.y = wolf!.y + 10;
    player.level = 12;
    state.level = 12;
    player.attackMs = 0;
    refreshMobActivity(state, map);
    applyIntent(state, { type: 'cycleTarget' }, content, map);
    const target = state.actors.find((actor) => actor.id === state.targetId);
    expect(target?.kind).toBe('mob');
    expect(target?.alive).toBe(true);
    state.autoAttack = true;
    target!.hate = [{ id: player.id, amount: 8 }];
    const before = target!.hp;
    for (let i = 0; i < 200; i++) step(state, content, map);
    expect(target!.hp).toBeLessThan(before);
  });
});

describe('quality of life combat rules', () => {
  it('holds berserker rage for two minutes out of combat, then decays slowly', () => {
    expect(RAGE_GRACE_MS).toBe(120_000);
    expect(RAGE_DECAY_PER_SEC).toBeLessThan(6);
    const map = arena();
    const state = createWorld(content, map, 31);
    configurePlayer(state, content, 'berserker');
    state.focus = 40;
    state.manaRegenBank = 0;
    for (let i = 0; i < 90 * 30; i++) step(state, content, map);
    expect(state.focus).toBe(40);
    expect(state.outOfCombatMs).toBeGreaterThan(80_000);
    expect(state.outOfCombatMs).toBeLessThan(RAGE_GRACE_MS);

    state.outOfCombatMs = RAGE_GRACE_MS - 1_000;
    state.manaRegenBank = 0;
    for (let i = 0; i < 20; i++) step(state, content, map);
    expect(state.outOfCombatMs).toBeLessThan(RAGE_GRACE_MS);
    expect(state.focus).toBe(40);

    state.outOfCombatMs = RAGE_GRACE_MS;
    state.manaRegenBank = 0;
    for (let i = 0; i < 90; i++) step(state, content, map);
    expect(state.focus).toBeLessThan(40);
    expect(state.focus).toBeGreaterThan(40 - 8);

    const wolf = state.actors.find((actor) => actor.kind === 'mob');
    expect(wolf).toBeUndefined();
    map.spawns.push({ kind: 'mob', name: 'a', x: 200, y: 200, defId: 'young_wolf', sprite: 'young_wolf' });
    const fighting = createWorld(content, map, 32);
    configurePlayer(fighting, content, 'berserker');
    fighting.focus = 40;
    fighting.outOfCombatMs = RAGE_GRACE_MS + 10_000;
    const foe = fighting.actors.find((actor) => actor.kind === 'mob' && !actor.pet)!;
    const engaged = getPlayer(fighting);
    engaged.x = 200;
    engaged.y = 220;
    foe.hate = [{ id: engaged.id, amount: 6 }];
    for (let i = 0; i < 45; i++) step(fighting, content, map);
    expect(fighting.outOfCombatMs).toBe(0);
    expect(fighting.focus).toBeGreaterThanOrEqual(40);
  });

  it('does not let a gray-con mob aggro on sight, and still lets the player strike it', () => {
    const map = arena();
    map.spawns.push({ kind: 'mob', name: 'a', x: 96, y: 200, defId: 'young_wolf', sprite: 'young_wolf' });
    const state = createWorld(content, map, 33);
    state.level = 10;
    const player = getPlayer(state);
    player.level = 10;
    player.x = 80;
    player.y = 200;
    refreshMobActivity(state, map);
    expect(conColor(state.level, 1)).toBe('gray');
    for (let i = 0; i < 40; i++) step(state, content, map);
    const wolf = state.actors.find((actor) => actor.kind === 'mob' && !actor.pet)!;
    expect(wolf.hate).toEqual([]);

    const matched = createWorld(content, map, 34);
    const hero = getPlayer(matched);
    hero.x = 80;
    hero.y = 200;
    refreshMobActivity(matched, map);
    for (let i = 0; i < 40; i++) step(matched, content, map);
    const peer = matched.actors.find((actor) => actor.kind === 'mob' && !actor.pet)!;
    expect(peer.hate.length).toBeGreaterThan(0);

    const before = wolf.hp;
    resolveStrike(state, content, map, player, wolf, { n: 1, sides: 4, bonus: 6 }, 40, true, 'strike', () => undefined);
    expect(wolf.hp).toBeLessThan(before);
    expect(wolf.hate.some((hate) => hate.id === player.id)).toBe(true);
  });

  it('turns auto-attack off when the target dies, unless the setting says otherwise', () => {
    const map = arena();
    map.spawns.push({ kind: 'mob', name: 'a', x: 96, y: 200, defId: 'young_wolf', sprite: 'young_wolf' });
    map.spawns.push({ kind: 'mob', name: 'b', x: 220, y: 200, defId: 'young_wolf', sprite: 'young_wolf' });
    const state = createWorld(content, map, 35);
    expect(state.autoAttackOffOnKill).toBe(true);
    const player = getPlayer(state);
    player.x = 200;
    player.y = 200;
    const wolves = state.actors.filter((actor) => actor.kind === 'mob' && !actor.pet);
    const first = wolves[0]!;
    const second = wolves[1]!;
    state.targetId = first.id;
    state.autoAttack = true;
    resolveStrike(state, content, map, player, first, { n: 1, sides: 6, bonus: 40 }, 80, true, 'strike', () => undefined);
    expect(first.alive).toBe(false);
    expect(state.autoAttack).toBe(false);
    expect(state.targetId).toBeNull();

    state.autoAttackOffOnKill = false;
    state.targetId = second.id;
    state.autoAttack = true;
    resolveStrike(state, content, map, player, second, { n: 1, sides: 6, bonus: 40 }, 80, true, 'strike', () => undefined);
    expect(second.alive).toBe(false);
    expect(state.autoAttack).toBe(true);

    applyIntent(state, { type: 'setAutoOffOnKill', on: true }, content, map);
    expect(state.autoAttackOffOnKill).toBe(true);
    const saved = captureSave(state);
    delete saved.autoAttackOffOnKill;
    const loaded = createWorld(content, map, 36);
    applySave(loaded, content, map, saved);
    expect(loaded.autoAttackOffOnKill).toBe(true);
    const opted = captureSave(state);
    opted.autoAttackOffOnKill = false;
    applySave(loaded, content, map, opted);
    expect(loaded.autoAttackOffOnKill).toBe(false);
  });

  it('sells a chosen quantity of an item, defaulting a bare sell to one', () => {
    const map = arena();
    map.spawns.push({ kind: 'npc', name: 'Brenna', x: 80, y: 80, defId: 'brenna', sprite: 'brenna' });
    const state = createWorld(content, map, 37);
    addItem(state, content, 'wolf_pelt', 25);
    expect(countItem(state, 'wolf_pelt')).toBe(25);
    const brenna = state.actors.find((actor) => actor.defId === 'brenna')!;
    state.ui = { panel: 'merchant', npcId: brenna.id, nodeId: null, title: null, body: null };
    const slot = findStack(state, 'wolf_pelt')!;
    const before = state.copper;
    applyIntent(state, { type: 'sell', bag: slot.bag, slot: slot.slot, qty: 4 }, content, map);
    expect(countItem(state, 'wolf_pelt')).toBe(21);
    expect(state.copper).toBe(before + content.items.wolf_pelt.value * 4);
    const again = findStack(state, 'wolf_pelt')!;
    applyIntent(state, { type: 'sell', bag: again.bag, slot: again.slot, qty: 25 }, content, map);
    expect(countItem(state, 'wolf_pelt')).toBe(0);
    expect(state.copper).toBe(before + content.items.wolf_pelt.value * 25);
    addItem(state, content, 'wolf_pelt', 3);
    const one = findStack(state, 'wolf_pelt')!;
    const mid = state.copper;
    applyIntent(state, { type: 'sell', bag: one.bag, slot: one.slot }, content, map);
    expect(countItem(state, 'wolf_pelt')).toBe(2);
    expect(state.copper).toBe(mid + content.items.wolf_pelt.value);
  });
});

describe('camera zoom save', () => {
  it('round-trips a chosen zoom and still loads a save that never stored one', () => {
    const map = arena();
    const state = createWorld(content, map, 41);
    expect(state.cameraZoom).toBeNull();
    expect(captureSave(state).cameraZoom).toBeUndefined();

    state.cameraZoom = 4.25;
    const saved = captureSave(state);
    expect(saved.cameraZoom).toBe(4.25);
    const loaded = createWorld(content, map, 42);
    applySave(loaded, content, map, saved);
    expect(loaded.cameraZoom).toBe(4.25);
    expect(loaded.level).toBe(state.level);
    expect(loaded.zoneId).toBe(state.zoneId);

    const legacy = captureSave(state);
    delete legacy.cameraZoom;
    legacy.version = 1;
    const migrated = migrateSave(legacy);
    expect(migrated).not.toBeNull();
    expect(migrated?.cameraZoom).toBeUndefined();
    expect(migrated?.classId).toBe(state.classId);
    const kept = createWorld(content, map, 43);
    kept.cameraZoom = 3.5;
    applySave(kept, content, map, migrated);
    expect(kept.cameraZoom).toBe(3.5);
    expect(kept.classId).toBe(state.classId);

    const junk = captureSave(state);
    const wide = { ...junk, cameraZoom: 'wide' };
    expect(migrateSave(wide)?.cameraZoom).toBeUndefined();
    expect(migrateSave(wide)?.level).toBe(state.level);
    expect(migrateSave({ ...junk, cameraZoom: 99 })?.cameraZoom).toBe(5);
    expect(migrateSave({ ...junk, cameraZoom: 0.2 })?.cameraZoom).toBe(1.75);
  });
});

describe('pet orders and movement assists', () => {
  const placeWarden = (seed = 5) => {
    const map = arena();
    const state = createWorld(content, map, seed);
    expect(applyHero(state, content, 'barbarian', 'warden', bonus)).toBe(true);
    const player = getPlayer(state);
    const pet = state.actors.find((actor) => actor.pet);
    expect(pet).toBeTruthy();
    player.x = 220;
    player.y = 200;
    pet!.x = 210;
    pet!.y = 210;
    pet!.attackMs = 0;
    return { map, state, player, pet: pet! };
  };
  const addFoe = (state: ReturnType<typeof createWorld>, id: string, x: number, y: number, hp = 80) => {
    const mob = blankActor({
      id,
      kind: 'mob',
      defId: 'young_wolf',
      name: 'young wolf',
      sprite: 'young_wolf',
      x,
      y,
      hp,
      maxHp: hp,
      alive: true,
      level: 2,
      social: '',
    });
    state.actors.push(mob);
    return mob;
  };

  it('does not send the pet when a target is only selected', () => {
    const { map, state, pet } = placeWarden(11);
    const foe = addFoe(state, 'marked', 360, 210);
    foe.stunMs = 60_000;
    applyIntent(state, { type: 'pet', order: 'guard' }, content, map);
    state.targetId = foe.id;
    state.autoAttack = false;
    const spot = pet.x;
    for (let i = 0; i < 40; i++) step(state, content, map);
    expect(state.petFocus).toBeNull();
    expect(state.petOrder).toBe('guard');
    expect(foe.hp).toBe(foe.maxHp);
    expect(Math.abs(pet.x - spot)).toBeLessThan(12);
  });

  it('attacks once, stops when that foe dies, and does not take the next target', () => {
    const { map, state, pet } = placeWarden(12);
    applyIntent(state, { type: 'pet', order: 'guard' }, content, map);
    const foe = addFoe(state, 'first', 224, 210, 40);
    const next = addFoe(state, 'second', 360, 80, 40);
    next.stunMs = 60_000;
    state.targetId = foe.id;
    applyIntent(state, { type: 'pet', order: 'attack' }, content, map);
    expect(state.petOrder).toBe('attack');
    expect(state.petStance).toBe('guard');
    expect(state.petFocus).toBe(foe.id);
    foe.alive = false;
    foe.hp = 0;
    step(state, content, map);
    expect(state.petOrder).toBe('guard');
    expect(state.petFocus).toBeNull();
    state.targetId = next.id;
    const hp = next.hp;
    for (let i = 0; i < 30; i++) step(state, content, map);
    expect(state.petOrder).toBe('guard');
    expect(state.petFocus).toBeNull();
    expect(next.hp).toBe(hp);
    expect(pet.alive).toBe(true);
  });

  it('guards in place and engages only when the player fights or something attacks', () => {
    const { map, state, player, pet } = placeWarden(13);
    applyIntent(state, { type: 'pet', order: 'guard' }, content, map);
    const hold = { ...state.petHold! };
    const foe = addFoe(state, 'quarry', 300, 210, 200);
    state.targetId = foe.id;
    state.autoAttack = true;
    for (let i = 0; i < 50; i++) step(state, content, map);
    expect(state.petFocus).toBe(foe.id);
    expect(pet.x).toBeGreaterThan(hold.x + 12);
    foe.alive = false;
    foe.hp = 0;
    foe.hate = [];
    state.autoAttack = false;
    state.targetId = null;
    state.petFocus = null;
    for (let i = 0; i < 80; i++) step(state, content, map);
    expect(state.petOrder).toBe('guard');
    expect(Math.abs(pet.x - hold.x)).toBeLessThan(18);
    expect(Math.abs(pet.y - hold.y)).toBeLessThan(18);

    const incoming = addFoe(state, 'bites', 230, 210, 80);
    state.autoAttack = false;
    state.targetId = null;
    incoming.hate = [{ id: player.id, amount: 6 }];
    step(state, content, map);
    expect(state.petFocus).toBe(incoming.id);

    incoming.alive = false;
    incoming.hate = [];
    state.petFocus = null;
    step(state, content, map);
    expect(state.petFocus).toBeNull();

    const struck = addFoe(state, 'struck', 360, 80, 80);
    struck.stunMs = 60_000;
    resolveStrike(state, content, map, player, struck, { n: 1, sides: 1, bonus: 2 }, 40, true, 'shoots', () => undefined);
    step(state, content, map);
    expect(state.petFocus).toBe(struck.id);
  });

  it('backs off immediately and will not rejoin that fight', () => {
    const { map, state } = placeWarden(14);
    const foe = addFoe(state, 'foe', 360, 210, 80);
    foe.stunMs = 60_000;
    state.targetId = foe.id;
    applyIntent(state, { type: 'pet', order: 'attack' }, content, map);
    expect(state.petOrder).toBe('attack');
    applyIntent(state, { type: 'pet', order: 'backoff' }, content, map);
    expect(state.petOrder).toBe('follow');
    expect(state.petFocus).toBeNull();
    expect(state.petYield).toBe(true);
    state.autoAttack = true;
    const hp = foe.hp;
    for (let i = 0; i < 25; i++) step(state, content, map);
    expect(state.petFocus).toBeNull();
    expect(foe.hp).toBe(hp);
    state.autoAttack = false;
    foe.hate = [];
    step(state, content, map);
    expect(state.petYield).toBe(false);
    state.autoAttack = true;
    step(state, content, map);
    expect(state.petFocus).toBe(foe.id);
  });

  it('holds without engaging, and sits for a faster mend', () => {
    const { map, state, player, pet } = placeWarden(15);
    const foe = addFoe(state, 'foe', 360, 210, 80);
    foe.stunMs = 60_000;
    applyIntent(state, { type: 'pet', order: 'hold' }, content, map);
    state.autoAttack = true;
    state.targetId = foe.id;
    foe.hate = [{ id: player.id, amount: 8 }];
    for (let i = 0; i < 20; i++) step(state, content, map);
    expect(state.petOrder).toBe('hold');
    expect(state.petFocus).toBeNull();
    expect(foe.hp).toBe(foe.maxHp);
    applyIntent(state, { type: 'pet', order: 'attack' }, content, map);
    expect(state.petOrder).toBe('attack');
    expect(state.petFocus).toBe(foe.id);
    expect(state.petStance).toBe('hold');

    const resting = placeWarden(16);
    resting.pet.hp = 10;
    resting.state.petRegenBank = 0;
    resting.state.sitting = false;
    const followGain = (() => {
      const start = resting.pet.hp;
      for (let i = 0; i < 120; i++) regen(resting.state, content, resting.map);
      return resting.pet.hp - start;
    })();
    resting.pet.hp = 10;
    resting.state.petRegenBank = 0;
    applyIntent(resting.state, { type: 'pet', order: 'sit' }, content, resting.map);
    for (let i = 0; i < 120; i++) regen(resting.state, content, resting.map);
    expect(resting.pet.hp - 10).toBeGreaterThan(followGain + 3);
    expect(resting.state.petStance).toBe('sit');
  });

  it('uses the same orders for a charmed foe', () => {
    const map = arena();
    const state = createWorld(content, map, 17);
    expect(applyHero(state, content, 'high_elf', 'enchanter', bonus)).toBe(true);
    const player = getPlayer(state);
    player.x = 220;
    player.y = 200;
    const charmed = addFoe(state, 'thrall', 230, 200, 40);
    charmed.pet = true;
    charmed.charmMs = 20_000;
    const foe = addFoe(state, 'other', 360, 80, 40);
    foe.stunMs = 60_000;
    state.targetId = foe.id;
    for (let i = 0; i < 15; i++) step(state, content, map);
    expect(state.petFocus).toBeNull();
    expect(foe.hp).toBe(foe.maxHp);
    applyIntent(state, { type: 'pet', order: 'attack' }, content, map);
    expect(state.petOrder).toBe('attack');
    expect(state.petFocus).toBe(foe.id);
  });

  it('keeps ground taps and target approaches off until asked, and leaves them out of the save', () => {
    const map = arena();
    const state = createWorld(content, map, 18);
    expect(state.tapToMove).toBe(false);
    expect(state.autoMoveTarget).toBe(false);
    const player = getPlayer(state);
    player.x = 220;
    player.y = 200;
    applyIntent(state, { type: 'moveTo', x: 300, y: 200 }, content, map);
    expect(state.input.dest).toBeNull();
    for (let i = 0; i < 20; i++) step(state, content, map);
    expect(player.x).toBe(220);
    applyIntent(state, { type: 'move', x: 1, y: 0 }, content, map);
    for (let i = 0; i < 20; i++) step(state, content, map);
    expect(player.x).toBeGreaterThan(230);
    state.input.x = 0;
    state.input.y = 0;

    const foe = addFoe(state, 'far', 340, 200, 80);
    state.targetId = foe.id;
    state.targetAt = state.timeMs;
    applyIntent(state, { type: 'target', id: foe.id }, content, map);
    expect(state.targetId).toBe(foe.id);
    state.autoAttack = true;
    player.attackMs = 40;
    const x = player.x;
    for (let i = 0; i < 25; i++) step(state, content, map);
    expect(state.input.dest).toBeNull();
    expect(player.x).toBeCloseTo(x, 0);
    expect(foe.hp).toBe(foe.maxHp);

    foe.x = player.x + 16;
    foe.y = player.y;
    player.attackMs = 1;
    const swung = step(state, content, map);
    expect(player.attackMs).toBeGreaterThan(1);
    expect(swung.some((event) => event.type === 'swing' || event.type === 'damage' || event.type === 'miss')).toBe(true);

    const caster = createWorld(content, map, 19);
    expect(applyHero(caster, content, 'high_elf', 'wizard', bonus)).toBe(true);
    const mage = getPlayer(caster);
    mage.x = 220;
    mage.y = 80;
    caster.learned = ['shardbolt'];
    caster.loadout = ['shardbolt', '', '', '', ''];
    caster.mana = caster.maxMana;
    const bolt = addFoe(caster, 'bolt', 300, 80, 80);
    caster.targetId = bolt.id;
    const castAt = mage.x;
    applyIntent(caster, { type: 'ability', id: 'shardbolt' }, content, map);
    expect(bolt.hp).toBeLessThan(bolt.maxHp);
    expect(mage.x).toBe(castAt);
    const far = addFoe(caster, 'farbolt', 16, 80, 80);
    caster.targetId = far.id;
    caster.cooldowns.shardbolt = 0;
    caster.mana = caster.maxMana;
    applyIntent(caster, { type: 'ability', id: 'shardbolt' }, content, map);
    expect(far.hp).toBe(far.maxHp);
    expect(mage.x).toBe(castAt);
    expect(caster.log.at(-1)).toMatch(/too far/);

    state.autoMoveTarget = true;
    state.autoAttack = true;
    state.targetId = foe.id;
    foe.x = 360;
    foe.y = player.y;
    foe.alive = true;
    foe.hp = foe.maxHp;
    state.input.dest = null;
    player.path = [];
    const chase = player.x;
    for (let i = 0; i < 40; i++) step(state, content, map);
    expect(player.x).toBeGreaterThan(chase + 20);

    state.tapToMove = true;
    state.autoMoveTarget = true;
    const saved = captureSave(state);
    expect(saved).not.toHaveProperty('tapToMove');
    expect(saved).not.toHaveProperty('autoMoveTarget');
    const resumed = createWorld(content, map, 20);
    resumed.tapToMove = true;
    resumed.autoMoveTarget = false;
    applySave(resumed, content, map, saved);
    expect(resumed.tapToMove).toBe(true);
    expect(resumed.autoMoveTarget).toBe(false);

    const legacy = captureSave(resumed);
    legacy.petOrder = 'stay' as typeof legacy.petOrder;
    delete legacy.petStance;
    const migrated = migrateSave(legacy);
    expect(migrated?.petStance).toBe('guard');
    expect(migrated?.petOrder).toBe('guard');
    const attackSave = captureSave(resumed);
    attackSave.petOrder = 'attack';
    delete attackSave.petStance;
    expect(migrateSave(attackSave)?.petStance).toBe('follow');
    const loaded = createWorld(content, map, 21);
    expect(applySave(loaded, content, map, legacy)).not.toBeNull();
    expect(loaded.petStance).toBe('guard');
    expect(loaded.petOrder).toBe('guard');
    expect(loaded.tapToMove).toBe(false);
    expect(loaded.autoMoveTarget).toBe(false);
  });
});

describe('tap again to clear a target', () => {
  const foeOf = (id: string, x: number, y: number) =>
    blankActor({
      id,
      kind: 'mob',
      defId: 'young_wolf',
      name: 'young wolf',
      sprite: 'young_wolf',
      x,
      y,
      hp: 20,
      maxHp: 20,
      alive: true,
      level: 1,
      social: '',
      stunMs: 60_000,
    });

  it('ignores a second tap inside the grace window and clears once it ends', () => {
    const map = arena();
    const state = createWorld(content, map, 3);
    const foe = foeOf('wolf', 220, 200);
    const other = foeOf('other', 280, 200);
    state.actors.push(foe, other);
    state.timeMs = 0;
    state.autoAttack = true;
    state.petOrder = 'attack';
    state.petStance = 'guard';
    state.petFocus = foe.id;
    state.petYield = false;
    state.tapToMove = false;

    applyIntent(state, { type: 'target', id: foe.id }, content, map);
    expect(state.targetId).toBe(foe.id);
    expect(state.targetAt).toBe(0);
    expect(state.autoAttack).toBe(true);

    state.timeMs = TARGET_GRACE_MS - 1;
    applyIntent(state, { type: 'target', id: foe.id }, content, map);
    expect(state.targetId).toBe(foe.id);
    expect(state.autoAttack).toBe(true);
    expect(state.petOrder).toBe('attack');
    expect(state.petStance).toBe('guard');
    expect(state.petFocus).toBe(foe.id);

    state.timeMs = TARGET_GRACE_MS;
    applyIntent(state, { type: 'target', id: foe.id }, content, map);
    expect(state.targetId).toBeNull();
    expect(state.autoAttack).toBe(false);
    expect(state.petOrder).toBe('attack');
    expect(state.petStance).toBe('guard');
    expect(state.petFocus).toBe(foe.id);
    expect(state.petYield).toBe(false);
    expect(state.tapToMove).toBe(false);

    applyIntent(state, { type: 'target', id: other.id }, content, map);
    expect(state.targetId).toBe(other.id);
    expect(state.targetAt).toBe(TARGET_GRACE_MS);
    state.timeMs = TARGET_GRACE_MS;
    applyIntent(state, { type: 'target', id: foe.id }, content, map);
    expect(state.targetId).toBe(foe.id);
    expect(state.targetAt).toBe(TARGET_GRACE_MS);
  });

  it('keeps the stick and both tap-to-move settings from selecting or clearing', () => {
    const map = arena();
    const state = createWorld(content, map, 4);
    const player = getPlayer(state);
    player.x = 80;
    player.y = 200;
    const foe = foeOf('wolf', 220, 200);
    state.actors.push(foe);
    state.timeMs = 5_000;
    state.tapToMove = false;
    state.autoMoveTarget = false;

    applyIntent(state, { type: 'move', x: 1, y: 0 }, content, map);
    applyIntent(state, { type: 'target', id: foe.id }, content, map);
    expect(state.targetId).toBe(foe.id);
    expect(state.input.x).toBe(1);
    expect(state.input.dest).toBeNull();
    for (let i = 0; i < 8; i++) step(state, content, map);
    expect(player.x).toBeGreaterThan(80);
    expect(state.targetId).toBe(foe.id);

    state.tapToMove = true;
    state.autoAttack = true;
    state.input.dest = { x: 300, y: 200 };
    state.timeMs = 5_000 + TARGET_GRACE_MS;
    applyIntent(state, { type: 'target', id: foe.id }, content, map);
    expect(state.targetId).toBeNull();
    expect(state.autoAttack).toBe(false);
    expect(state.input.dest).toBeNull();
    expect(state.input.x).toBe(1);
    expect(state.tapToMove).toBe(true);

    applyIntent(state, { type: 'moveTo', x: 160, y: 200 }, content, map);
    expect(state.input.dest).toEqual({ x: 160, y: 200 });
    expect(state.targetId).toBeNull();
  });

  it('selects an NPC on the first tap and clears them after the grace window', () => {
    const map = arena();
    const state = createWorld(content, map, 5);
    const player = getPlayer(state);
    player.x = 40;
    player.y = 40;
    const npc = blankActor({
      id: 'greeter',
      kind: 'npc',
      defId: 'freya',
      name: 'Freya',
      sprite: 'freya',
      x: 300,
      y: 200,
    });
    state.actors.push(npc);
    state.timeMs = 0;
    state.autoAttack = true;
    state.petOrder = 'follow';

    applyIntent(state, { type: 'talkTo', id: npc.id }, content, map);
    expect(state.targetId).toBe(npc.id);
    expect(state.input.dest).toEqual({ x: npc.x, y: npc.y });
    expect(state.ui.panel).toBe('none');

    state.timeMs = 400;
    applyIntent(state, { type: 'talkTo', id: npc.id }, content, map);
    expect(state.targetId).toBe(npc.id);
    expect(state.autoAttack).toBe(true);
    expect(state.petOrder).toBe('follow');

    state.timeMs = TARGET_GRACE_MS;
    applyIntent(state, { type: 'talkTo', id: npc.id }, content, map);
    expect(state.targetId).toBeNull();
    expect(state.autoAttack).toBe(false);
    expect(state.petOrder).toBe('follow');
    expect(captureSave(state)).not.toHaveProperty('targetAt');
  });
});

describe('sim boundary', () => {
  it('does not reach for Phaser, wall-clock time, or Math.random', () => {
    const dir = join(process.cwd(), 'src', 'sim');
    const files = readdirSync(dir).filter((file) => file.endsWith('.ts') && !file.endsWith('.test.ts'));
    for (const file of files) {
      const text = readFileSync(join(dir, file), 'utf8');
      expect(text).not.toMatch(/phaser/i);
      expect(text).not.toMatch(/Math\.random/);
      expect(text).not.toMatch(/Date\.now/);
    }
  });
});
