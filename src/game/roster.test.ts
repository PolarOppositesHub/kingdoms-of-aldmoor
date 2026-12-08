import { describe, expect, it } from 'vitest';
import { buildRoster, MAX_SLOTS, renameInRoster } from './roster';

const legacy = {
  version: 3,
  savedAt: 12,
  zoneId: 'brightforge',
  x: 40,
  y: 80,
  facing: 's',
  raceId: 'dwarf',
  classId: 'warrior',
  sex: 'male',
  level: 9,
  xp: 40,
  hp: 80,
  mana: 0,
  focus: 0,
  copper: 120,
  baseStats: { str: 15, sta: 14, agi: 9, dex: 10, wis: 9, int: 6, cha: 7 },
  bags: [{ itemId: 'threadbare_sack', slots: [null, null, null, null] }],
  equipment: { head: null, chest: 'cracked_leather_tunic', hands: null, legs: null, feet: null, primary: 'worn_axe', secondary: null, ranged: null },
  quests: {},
  learned: ['kick'],
  charts: [],
  petOrder: 'follow',
  factions: {},
};

describe('character roster', () => {
  it('migrates a single-character save without dropping progress', () => {
    const roster = buildRoster(null, legacy);
    expect(roster.slots).toHaveLength(1);
    expect(roster.activeId).toBe('migrated');
    expect(roster.slots[0]?.save.level).toBe(9);
    expect(roster.slots[0]?.save.zoneId).toBe('brightforge');
    expect(roster.slots[0]?.save.copper).toBe(120);
    expect(roster.slots[0]?.save.xp).toBe(40);
    expect(roster.slots[0]?.save.raceId).toBe('dwarf');
    expect(roster.slots[0]?.save.classId).toBe('warrior');
    expect(roster.slots[0]?.save.learned).toContain('kick');
    expect(roster.slots[0]?.save.name).toBe('Dwarf Warrior');
  });

  it('gives two nameless heroes distinct race-and-class names', () => {
    const roster = buildRoster(
      {
        activeId: 'a',
        slots: [
          { id: 'a', save: legacy },
          { id: 'b', save: { ...legacy, copper: 4 } },
        ],
      },
      null,
    );
    expect(roster.slots[0]?.save.name).toBe('Dwarf Warrior');
    expect(roster.slots[1]?.save.name).toBe('Dwarf Warrior II');
    expect(roster.slots[0]?.save.level).toBe(9);
    expect(roster.slots[1]?.save.copper).toBe(4);
  });

  it('renames one hero and refuses a duplicate or a slur', () => {
    const file = buildRoster(
      {
        activeId: 'a',
        slots: [
          { id: 'a', save: { ...legacy, name: 'Brynn' } },
          { id: 'b', save: { ...legacy, name: 'Dagna' } },
        ],
      },
      null,
    );
    expect(file.slots[0]?.save.name).toBe('Brynn');
    const renamed = renameInRoster(file, 'b', "O'Brien");
    expect(renamed.ok).toBe(true);
    if (renamed.ok) {
      expect(renamed.file.slots[1]?.save.name).toBe("O'Brien");
      expect(renamed.file.slots[0]?.save.name).toBe('Brynn');
      expect(renamed.file.slots[1]?.save.level).toBe(9);
    }
    expect(renameInRoster(file, 'b', 'brynn').ok).toBe(false);
    expect(renameInRoster(file, 'b', 'Dagna').ok).toBe(true);
    expect(renameInRoster(file, 'a', 'fuck').ok).toBe(false);
    expect(file.slots[0]?.save.name).toBe('Brynn');
  });

  it('keeps an existing roster and ignores the old key', () => {
    const current = buildRoster(null, legacy);
    const again = buildRoster(current, { ...legacy, level: 1, zoneId: 'hoffender' });
    expect(again.slots).toHaveLength(1);
    expect(again.slots[0]?.save.level).toBe(9);
    expect(again.slots[0]?.save.zoneId).toBe('brightforge');
  });

  it('caps the roster at eight slots', () => {
    const slots = Array.from({ length: 10 }, (_, index) => ({ id: `c${index}`, save: { ...legacy, level: index + 1 } }));
    const roster = buildRoster({ activeId: 'c3', slots }, null);
    expect(roster.slots).toHaveLength(MAX_SLOTS);
    expect(roster.activeId).toBe('c3');
    expect(roster.slots[3]?.save.level).toBe(4);
  });
});
