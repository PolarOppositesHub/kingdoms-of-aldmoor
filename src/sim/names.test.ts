import { describe, expect, it } from 'vitest';
import { loadContent } from './content';
import { applyIntent } from './intents';
import {
  defaultCharacterName,
  namesForRace,
  randomFantasyName,
  validateCharacterName,
} from './names';
import { applySave, captureSave, migrateSave } from './save';
import { createWorld, getPlayer } from './state';
import type { MapData, Stats } from './types';

const content = loadContent();
const bonus: Stats = { str: 0, sta: 0, agi: 0, dex: 0, wis: 0, int: 0, cha: 0 };
const races = ['barbarian', 'human', 'dwarf', 'high_elf', 'wood_elf', 'dark_elf', 'troll', 'ogre', 'halfling', 'zasarizian'] as const;

function arena(): MapData {
  const width = 8;
  const height = 8;
  return {
    width,
    height,
    tileWidth: 16,
    collision: new Uint8Array(width * height),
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

describe('character name validation', () => {
  it('accepts letters with an apostrophe or a hyphen', () => {
    expect(validateCharacterName('Brynn', []).ok).toBe(true);
    expect(validateCharacterName("O'Brien", [])).toEqual({ ok: true, name: "O'Brien" });
    expect(validateCharacterName('Anne-Marie', [])).toEqual({ ok: true, name: 'Anne-Marie' });
    expect(validateCharacterName('Éowyn', [])).toEqual({ ok: true, name: 'Éowyn' });
    expect(validateCharacterName("  O’Brien  ", [])).toEqual({ ok: true, name: "O'Brien" });
    expect(validateCharacterName('Anne–Marie', [])).toEqual({ ok: true, name: 'Anne-Marie' });
    expect(validateCharacterName('A-B', []).ok).toBe(true);
    expect(validateCharacterName('Abcdefghijklmno', []).ok).toBe(true);
  });

  it('rejects length, symbols, digits, and loose punctuation', () => {
    expect(validateCharacterName('', []).ok).toBe(false);
    expect(validateCharacterName('   ', []).ok).toBe(false);
    expect(validateCharacterName('Al', []).ok).toBe(false);
    expect(validateCharacterName('Abcdefghijklmnop', []).ok).toBe(false);
    expect(validateCharacterName('Bob2', []).ok).toBe(false);
    expect(validateCharacterName('Bob!', []).ok).toBe(false);
    expect(validateCharacterName('Bob Bob', []).ok).toBe(false);
    expect(validateCharacterName("'Brien", []).ok).toBe(false);
    expect(validateCharacterName('Anne-', []).ok).toBe(false);
    expect(validateCharacterName('A--B', []).ok).toBe(false);
    expect(validateCharacterName('-Ann', []).ok).toBe(false);
  });

  it('rejects duplicates on this device without caring about case', () => {
    const taken = ['Brynn', "O'Brien"];
    expect(validateCharacterName('brynn', taken).ok).toBe(false);
    expect(validateCharacterName("o'brien", taken).ok).toBe(false);
    expect(validateCharacterName('Brynn', taken, 'Brynn')).toEqual({ ok: true, name: 'Brynn' });
    expect(validateCharacterName('Maude', taken).ok).toBe(true);
  });

  it('blocks profanity and slurs, including split or stretched spellings', () => {
    for (const bad of ['fuck', 'shit', 'ass', 'bitch', 'Fu-ck', 'fuuuck', 'fück', 'A-s-s', 'f-u-c-k', 'nigger', 'faggot']) {
      const verdict = validateCharacterName(bad, []);
      expect(verdict.ok, bad).toBe(false);
      if (!verdict.ok) expect(verdict.error).toBe('Choose another name.');
    }
  });

  it('allows ordinary names that only look a little like a banned word', () => {
    for (const fine of ['Cassian', 'Dickon', 'Bass', 'Passion', 'Peacock', 'Assassin', 'Spice', 'Hello', 'Shift', 'Bishop', 'Classic']) {
      expect(validateCharacterName(fine, []).ok, fine).toBe(true);
    }
  });
});

describe('race names and defaults', () => {
  it('offers a different pool for each race and sex, and every offered name is legal', () => {
    const seen = new Set<string>();
    for (const race of races) {
      for (const sex of ['male', 'female'] as const) {
        const pool = namesForRace(race, sex);
        expect(pool.length).toBeGreaterThan(3);
        for (const name of pool) {
          expect(validateCharacterName(name, []).ok, `${race} ${sex} ${name}`).toBe(true);
          seen.add(`${race}:${name}`);
        }
      }
    }
    expect(namesForRace('dwarf', 'female')[0]).not.toBe(namesForRace('high_elf', 'female')[0]);
    expect(namesForRace('ogre', 'male')[0]).not.toBe(namesForRace('halfling', 'male')[0]);
    expect(seen.size).toBeGreaterThan(40);
  });

  it('rolls a name for the chosen race and skips one this device already has', () => {
    const dwarf = randomFantasyName('dwarf', 'female', () => 0);
    const elf = randomFantasyName('high_elf', 'female', () => 0);
    expect(dwarf).not.toBe(elf);
    expect(namesForRace('dwarf', 'female')).toContain(dwarf);
    expect(namesForRace('high_elf', 'female')).toContain(elf);
    const next = randomFantasyName('ogre', 'male', () => 0, [randomFantasyName('ogre', 'male', () => 0)]);
    expect(next).not.toBe(namesForRace('ogre', 'male')[0]);
    expect(validateCharacterName(next, []).ok).toBe(true);
  });

  it('fills a missing name from race and class, then keeps the next hero apart', () => {
    expect(defaultCharacterName('dwarf', 'warrior', [])).toBe('Dwarf Warrior');
    expect(defaultCharacterName('barbarian', 'berserker', [])).toBe('Barbarian Berserker');
    expect(defaultCharacterName('high_elf', 'wizard', [])).toBe('High Elf Wizard');
    expect(defaultCharacterName('dwarf', 'warrior', ['Dwarf Warrior'])).toBe('Dwarf Warrior II');
    expect(defaultCharacterName('zasarizian', 'shaman', [])).toBe('Zasarizian Shaman');
  });
});

describe('name save migration', () => {
  it('keeps a typed name, and an old save still loads with race and class', () => {
    const map = arena();
    const state = createWorld(content, map, 3);
    applyIntent(state, { type: 'createHero', raceId: 'dwarf', classId: 'warrior', bonus, name: "O'Brien" }, content, map);
    expect(getPlayer(state).name).toBe("O'Brien");
    state.level = 9;
    state.xp = 40;
    state.copper = 120;
    const raw = captureSave(state);
    expect(raw.name).toBe("O'Brien");

    const kept = migrateSave(raw);
    expect(kept?.name).toBe("O'Brien");
    expect(kept?.level).toBe(9);
    expect(kept?.copper).toBe(120);
    expect(kept?.xp).toBe(40);
    expect(kept?.classId).toBe('warrior');

    const legacy = { ...raw, version: 3 as const };
    delete (legacy as { name?: string }).name;
    const migrated = migrateSave(legacy);
    expect(migrated?.name).toBe('Dwarf Warrior');
    expect(migrated?.level).toBe(9);
    expect(migrated?.copper).toBe(120);
    expect(migrated?.xp).toBe(40);
    expect(migrated?.zoneId).toBe(raw.zoneId);
    expect(migrated?.relocated).toBe(false);

    const resumed = createWorld(content, map, 4);
    applySave(resumed, content, map, legacy);
    expect(getPlayer(resumed).name).toBe('Dwarf Warrior');
    expect(resumed.level).toBe(9);
    expect(resumed.copper).toBe(120);
    expect(resumed.classId).toBe('warrior');
  });

  it('still loads a version 1 save and replaces a stored slur', () => {
    const map = arena();
    const state = createWorld(content, map, 8);
    applyIntent(state, { type: 'createHero', raceId: 'barbarian', classId: 'shaman', bonus, name: 'Svea' }, content, map);
    state.level = 4;
    state.copper = 15;
    const current = captureSave(state);
    const v1 = {
      ...current,
      version: 1,
      bags: undefined,
      inventory: [{ itemId: 'wolf_pelt', qty: 2 }],
      name: undefined,
    };
    const migrated = migrateSave(v1);
    expect(migrated).not.toBeNull();
    expect(migrated?.name).toBe('Barbarian Shaman');
    expect(migrated?.level).toBe(4);
    expect(migrated?.copper).toBe(15);
    expect(migrated?.relocated).toBe(true);
    expect(migrated?.bags?.[0]?.slots.some((slot) => slot?.itemId === 'wolf_pelt' && slot.qty === 2)).toBe(true);

    const rude = migrateSave({ ...current, name: 'fuck' });
    expect(rude?.name).toBe('Barbarian Shaman');
    expect(rude?.level).toBe(4);
    expect(rude?.learned.length).toBeGreaterThan(0);
  });

  it('does not keep a rejected name from character creation', () => {
    const map = arena();
    const state = createWorld(content, map, 11);
    applyIntent(state, { type: 'createHero', raceId: 'ogre', classId: 'warrior', bonus, name: 'shit' }, content, map);
    expect(getPlayer(state).name).toBe('Ogre Warrior');
    expect(state.classId).toBe('warrior');
    expect(state.raceId).toBe('ogre');
  });
});
