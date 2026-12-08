import { describe, expect, it } from 'vitest';
import { addItem, findStack } from './bags';
import { loadContent } from './content';
import { applyIntent } from './intents';
import { configurePlayer, createWorld } from './state';
import { inspectGear, wearRefusal } from './wear';
import type { ItemDef, MapData } from './types';

const content = loadContent();

function arena(): MapData {
  const width = 12;
  const height = 12;
  const collision = new Uint8Array(width * height);
  return {
    width,
    height,
    tileWidth: 16,
    collision,
    swim: new Uint8Array(width * height),
    safe: new Uint8Array(width * height),
    ground: new Uint16Array(width * height).fill(1),
    scenery: new Uint8Array(width * height),
    spawns: [],
    bind: { x: 40, y: 40 },
    zoneId: 'test',
    townName: 'Hoffender',
    wildsName: 'Frostmere Wilds',
  };
}

function hero(classId = 'warrior', raceId = 'barbarian') {
  const state = createWorld(content, arena(), 7);
  configurePlayer(state, content, classId);
  state.raceId = raceId;
  return state;
}

describe('can equip', () => {
  it('lets a warrior wear plate and names the classes, races, and level', () => {
    const state = hero();
    const helm = content.items.iron_helm;
    expect(wearRefusal(state, helm)).toBeNull();
    const view = inspectGear(state, helm, null, false);
    expect(view.canEquip).toBe(true);
    expect(view.banner).toBe('You can equip this.');
    expect(view.lines.find((line) => line.label === 'Slot')?.value).toBe('Head');
    expect(view.lines.find((line) => line.label === 'Armor')?.value).toBe('Plate');
    expect(view.lines.find((line) => line.label === 'AC')?.value).toBe(String(helm.ac));
    expect(view.lines.find((line) => line.label === 'Classes')?.value).toBe('Warrior, Cleric, Paladin');
    expect(view.lines.find((line) => line.label === 'Races')?.value).toBe('All races');
    expect(view.lines.find((line) => line.label === 'Level')?.value).toBe('None');
    expect(view.lines.map((line) => line.label)).toEqual(
      expect.arrayContaining(['Damage', 'Delay', 'Attributes', 'Resists', 'HP', 'Mana', 'Effects']),
    );
  });

  it('refuses plate on a wizard and says why', () => {
    const state = hero('wizard');
    const refusal = wearRefusal(state, content.items.iron_helm);
    expect(refusal).toMatch(/Wizard cannot wear plate/);
    expect(refusal).toMatch(/Warrior, Cleric, Paladin/);
    const view = inspectGear(state, content.items.iron_helm, null, false);
    expect(view.canEquip).toBe(false);
    expect(view.banner).toBe(`You cannot equip this. ${refusal}`);
  });

  it('refuses a warden any weapon that is not a fist or a staff', () => {
    const state = hero('warden');
    expect(wearRefusal(state, content.items.hand_wraps)).toBeNull();
    expect(wearRefusal(state, content.items.bone_staff)).toBeNull();
    expect(wearRefusal(state, content.items.worn_axe)).toBe('A warden fights with fists, hand-wraps, or a staff.');
    expect(wearRefusal(state, content.items.iron_helm)).toMatch(/Warden cannot wear plate/);
    addItem(state, content, 'worn_axe', 1);
    const held = findStack(state, 'worn_axe');
    applyIntent(state, { type: 'equip', bag: held!.bag, slot: held!.slot }, content, arena());
    expect(state.equipment.primary).toBe('hand_wraps');
    expect(state.log.at(-1)).toBe('A warden fights with fists, hand-wraps, or a staff.');
  });

  it('gates faction, race, and level, and still equips once each is met', () => {
    const state = hero();
    const scale: ItemDef = {
      ...content.items.iron_breastplate,
      id: 'scale_gate',
      armorType: 'scale',
      wearers: ['warrior', 'berserker'],
      faction: { id: 'zasariz', rank: 2 },
    };
    expect(wearRefusal(state, scale)).toMatch(/zasariz standing 2 is required/);
    state.factions.zasariz = 2;
    expect(wearRefusal(state, scale)).toBeNull();

    const raced: ItemDef = { ...content.items.iron_helm, id: 'race_helm', races: ['dwarf'] };
    expect(wearRefusal(state, raced)).toMatch(/Barbarian cannot wear this/);
    expect(wearRefusal(state, raced)).toMatch(/Dwarf/);
    state.raceId = 'dwarf';
    expect(wearRefusal(state, raced)).toBeNull();
    state.raceId = 'barbarian';

    content.items.level_helm = { ...content.items.iron_helm, id: 'level_helm', reqLevel: 4 };
    try {
      addItem(state, content, 'level_helm', 1);
      const held = findStack(state, 'level_helm');
      const map = arena();
      applyIntent(state, { type: 'equip', bag: held!.bag, slot: held!.slot }, content, map);
      expect(state.equipment.head).toBeNull();
      expect(state.log.at(-1)).toMatch(/Requires level 4/);
      state.level = 4;
      const again = findStack(state, 'level_helm');
      applyIntent(state, { type: 'equip', bag: again!.bag, slot: again!.slot }, content, map);
      expect(state.equipment.head).toBe('level_helm');
    } finally {
      delete content.items.level_helm;
    }
  });

  it('refuses items that are not worn gear', () => {
    const state = hero();
    expect(wearRefusal(state, content.items.wool_bandage)).toBe('It is not worn gear.');
    const view = inspectGear(state, content.items.wool_bandage, null, false);
    expect(view.canEquip).toBe(false);
    expect(view.banner).toMatch(/not worn gear/);
  });

  it('compares a handaxe with the axe in hand', () => {
    const state = hero();
    const worn = content.items.worn_axe;
    const next = content.items.bearded_handaxe;
    expect(state.equipment.primary).toBe('worn_axe');
    const view = inspectGear(state, next, worn, false);
    expect(view.canEquip).toBe(true);
    expect(view.kicker).toBe('Primary · Axe');
    expect(view.lines.find((line) => line.label === 'Weapon')?.value).toBe('Axe');
    expect(view.lines.find((line) => line.label === 'Damage')?.value).toBe('1d6+3');
    expect(view.lines.find((line) => line.label === 'Delay')?.value).toBe('2.1s');
    expect(view.lines.find((line) => line.label === 'Attributes')?.value).toBe('STR +1');
    expect(view.lines.find((line) => line.label === 'Classes')?.value).toBe('All classes except Warden');
    expect(view.compareTitle).toBe('Compared with worn woodsman\'s axe');
    const damage = view.compare.find((row) => row.label === 'Damage');
    const delay = view.compare.find((row) => row.label === 'Delay');
    const str = view.compare.find((row) => row.label === 'STR');
    expect(damage).toMatchObject({ change: '1d6+1 → 1d6+3', delta: '+2 avg', tone: 'up' });
    expect(delay).toMatchObject({ change: '2.6s → 2.1s', delta: '0.5s faster', tone: 'up' });
    expect(str).toMatchObject({ change: '— → +1', delta: '+1', tone: 'up' });
    const wornView = inspectGear(state, worn, worn, true);
    expect(wornView.banner).toBe('Equipped. You can wear this.');
    expect(wornView.compareTitle).toBe('This is what you have equipped in Primary.');
    expect(wornView.compare).toEqual([]);
  });

  it('shows resists and a cold cloak against empty hands on the chest', () => {
    const state = hero();
    const cloak: ItemDef = {
      ...content.items.greymaw_pelt_cloak,
      resists: { cold: 8, magic: 2 },
    };
    const view = inspectGear(state, cloak, content.items.iron_breastplate, false);
    expect(view.lines.find((line) => line.label === 'Resists')?.value).toBe('Magic +2, Cold +8');
    expect(view.lines.find((line) => line.label === 'HP')?.value).toBe('+10');
    expect(view.compare.find((row) => row.label === 'Cold')).toMatchObject({ tone: 'up', delta: '+8' });
    expect(view.compare.find((row) => row.label === 'AC')?.tone).toBe('down');
  });
});
