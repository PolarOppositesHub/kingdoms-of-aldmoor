/**
 * Rarity, affixes, unique effects, and small armor sets.
 * Old stacks omit these fields and still load: junk reads as gray, everything else as white.
 */
import type { ContentDb, EquipSlot, GameState, ItemBonus, ItemDef, ItemStack, MobDef } from './types';
import { EQUIP_SLOTS } from './types';
import { roll } from './formulas';

export type Rarity = 'gray' | 'white' | 'green' | 'blue' | 'purple' | 'orange';

export const RARITY_ORDER: Rarity[] = ['gray', 'white', 'green', 'blue', 'purple', 'orange'];

export interface Affix {
  id: string;
  label: string;
  crit?: number;
  lifesteal?: number;
  ac?: number;
  str?: number;
  sta?: number;
  agi?: number;
  dex?: number;
  wis?: number;
  int?: number;
  cha?: number;
  hp?: number;
  mana?: number;
}

export interface ItemMods {
  rarity: Rarity;
  affixes: Affix[];
  unique?: string;
}

export interface GearBuild {
  crit: number;
  lifesteal: number;
  ac: number;
  uniques: string[];
  bonus: ItemBonus;
}

export interface UniqueDef {
  id: string;
  name: string;
  blurb: string;
  classes: string[];
}

export const UNIQUES: UniqueDef[] = [
  {
    id: 'split_cast',
    name: 'Ember Split',
    blurb: 'Bolts and fields also strike two nearby foes.',
    classes: ['wizard', 'magician', 'shaman'],
  },
  {
    id: 'frost_trail',
    name: 'Frost Trail',
    blurb: 'A blow that misses you slows the attacker.',
    classes: ['druid', 'warden', 'enchanter'],
  },
  {
    id: 'smite_leech',
    name: 'Judging Light',
    blurb: 'Your signature strike heals you for part of its damage.',
    classes: ['paladin', 'cleric', 'warrior', 'berserker'],
  },
  {
    id: 'pierce_shot',
    name: 'Piercing Shot',
    blurb: 'Shots also strike a foe behind the target.',
    classes: ['ranger', 'rogue'],
  },
];

interface SetDef {
  id: string;
  name: string;
  pieces: string[];
  two: string;
  four: string;
  twoAgi?: number;
  twoSta?: number;
  twoAc?: number;
  fourCrit?: number;
  fourLeech?: number;
}

const SETS: SetDef[] = [
  {
    id: 'iron_vigil',
    name: 'Iron Vigil',
    pieces: ['iron_helm', 'iron_breastplate', 'iron_gauntlets', 'iron_greaves'],
    two: '+4 armor class',
    four: '+5% critical chance',
    twoAc: 4,
    fourCrit: 0.05,
  },
  {
    id: 'trail_leather',
    name: 'Trail Leather',
    pieces: ['leather_cap', 'leather_tunic', 'leather_gloves', 'leather_boots'],
    two: '+2 agility',
    four: '4% lifesteal',
    twoAgi: 2,
    fourLeech: 0.04,
  },
  {
    id: 'wolfhide',
    name: 'Wolfhide',
    pieces: ['wolf_helm', 'wolf_jerkin'],
    two: '+2 stamina',
    four: '',
    twoSta: 2,
  },
];

const AFFIX_POOL: Affix[] = [
  { id: 'crit5', label: '+5% crit', crit: 0.05 },
  { id: 'crit8', label: '+8% crit', crit: 0.08 },
  { id: 'leech', label: 'lifesteal', lifesteal: 0.04 },
  { id: 'str2', label: '+2 strength', str: 2 },
  { id: 'sta2', label: '+2 stamina', sta: 2 },
  { id: 'agi2', label: '+2 agility', agi: 2 },
  { id: 'dex2', label: '+2 dexterity', dex: 2 },
  { id: 'wis2', label: '+2 wisdom', wis: 2 },
  { id: 'int2', label: '+2 intellect', int: 2 },
  { id: 'hp8', label: '+8 health', hp: 8 },
  { id: 'mana6', label: '+6 mana', mana: 6 },
  { id: 'ac3', label: '+3 armor', ac: 3 },
];

const RARITY_MULT: Record<Rarity, number> = {
  gray: 1,
  white: 1,
  green: 1.25,
  blue: 1.8,
  purple: 3,
  orange: 5,
};

export function emptyGear(): GearBuild {
  return { crit: 0, lifesteal: 0, ac: 0, uniques: [], bonus: {} };
}

export function isRarity(value: unknown): value is Rarity {
  return value === 'gray' || value === 'white' || value === 'green' || value === 'blue' || value === 'purple' || value === 'orange';
}

/** Junk with no saved rarity is gray. Everything else with no saved rarity is white. */
export function rarityOf(def: ItemDef | undefined, rarity?: Rarity | null): Rarity {
  if (rarity && isRarity(rarity)) return rarity;
  if (def?.kind === 'junk') return 'gray';
  return 'white';
}

export function rarityRank(rarity: Rarity): number {
  return RARITY_ORDER.indexOf(rarity);
}

export function rarityAtLeast(rarity: Rarity, floor: Rarity): boolean {
  return rarityRank(rarity) >= rarityRank(floor);
}

/** Vendor list price for one item. Callers still pass the result through tradePrice. */
export function rarityValue(list: number, rarity: Rarity): number {
  return Math.max(0, Math.round(list * RARITY_MULT[rarity]));
}

export function uniqueDef(id: string | undefined): UniqueDef | undefined {
  return UNIQUES.find((entry) => entry.id === id);
}

export function readMods(raw: unknown): ItemMods | undefined {
  if (!raw || typeof raw !== 'object') return undefined;
  const row = raw as { rarity?: unknown; affixes?: unknown; unique?: unknown };
  if (!isRarity(row.rarity)) return undefined;
  const affixes: Affix[] = [];
  if (Array.isArray(row.affixes)) {
    for (const entry of row.affixes) {
      if (!entry || typeof entry !== 'object') continue;
      const affix = entry as Partial<Affix>;
      if (typeof affix.id !== 'string' || typeof affix.label !== 'string') continue;
      affixes.push({
        id: affix.id,
        label: affix.label,
        ...(typeof affix.crit === 'number' ? { crit: affix.crit } : {}),
        ...(typeof affix.lifesteal === 'number' ? { lifesteal: affix.lifesteal } : {}),
        ...(typeof affix.ac === 'number' ? { ac: affix.ac } : {}),
        ...(typeof affix.str === 'number' ? { str: affix.str } : {}),
        ...(typeof affix.sta === 'number' ? { sta: affix.sta } : {}),
        ...(typeof affix.agi === 'number' ? { agi: affix.agi } : {}),
        ...(typeof affix.dex === 'number' ? { dex: affix.dex } : {}),
        ...(typeof affix.wis === 'number' ? { wis: affix.wis } : {}),
        ...(typeof affix.int === 'number' ? { int: affix.int } : {}),
        ...(typeof affix.cha === 'number' ? { cha: affix.cha } : {}),
        ...(typeof affix.hp === 'number' ? { hp: affix.hp } : {}),
        ...(typeof affix.mana === 'number' ? { mana: affix.mana } : {}),
      });
    }
  }
  const unique = typeof row.unique === 'string' && uniqueDef(row.unique) ? row.unique : undefined;
  return { rarity: row.rarity, affixes, ...(unique ? { unique } : {}) };
}

export function modsOfStack(stack: ItemStack | null | undefined): ItemMods | undefined {
  if (!stack?.rarity || !isRarity(stack.rarity)) return undefined;
  return readMods(stack);
}

export function applyMods(stack: ItemStack, mods: ItemMods | undefined): ItemStack {
  if (!mods) return { itemId: stack.itemId, qty: stack.qty };
  return {
    itemId: stack.itemId,
    qty: stack.qty,
    rarity: mods.rarity,
    affixes: mods.affixes.map((affix) => ({ ...affix })),
    ...(mods.unique ? { unique: mods.unique } : {}),
  };
}

/** Same item and same bonuses can share a stack. A green sword does not stack onto a white one. */
export function sameStack(a: ItemStack, b: ItemStack): boolean {
  if (a.itemId !== b.itemId) return false;
  const left = modsOfStack(a);
  const right = modsOfStack(b);
  if (!left && !right) return true;
  if (!left || !right) return false;
  if (left.rarity !== right.rarity || left.unique !== right.unique) return false;
  if (left.affixes.length !== right.affixes.length) return false;
  return left.affixes.every((affix, index) => affix.id === right.affixes[index]?.id);
}

function addBonus(bonus: ItemBonus, affix: Affix, ac: { n: number }): void {
  bonus.str = (bonus.str ?? 0) + (affix.str ?? 0);
  bonus.sta = (bonus.sta ?? 0) + (affix.sta ?? 0);
  bonus.agi = (bonus.agi ?? 0) + (affix.agi ?? 0);
  bonus.dex = (bonus.dex ?? 0) + (affix.dex ?? 0);
  bonus.wis = (bonus.wis ?? 0) + (affix.wis ?? 0);
  bonus.int = (bonus.int ?? 0) + (affix.int ?? 0);
  bonus.cha = (bonus.cha ?? 0) + (affix.cha ?? 0);
  bonus.hp = (bonus.hp ?? 0) + (affix.hp ?? 0);
  bonus.mana = (bonus.mana ?? 0) + (affix.mana ?? 0);
  ac.n += affix.ac ?? 0;
}

export function collectGear(state: GameState, content: ContentDb): GearBuild {
  const bonus: ItemBonus = {};
  const ac = { n: 0 };
  let crit = 0;
  let lifesteal = 0;
  const uniques: string[] = [];
  const wornIds: string[] = [];
  for (const slot of EQUIP_SLOTS) {
    const id = state.equipment[slot];
    if (!id || !content.items[id]) continue;
    wornIds.push(id);
    const mods = state.worn?.[slot];
    if (!mods) continue;
    for (const affix of mods.affixes) {
      addBonus(bonus, affix, ac);
      crit += affix.crit ?? 0;
      lifesteal += affix.lifesteal ?? 0;
    }
    if (mods.unique && !uniques.includes(mods.unique)) uniques.push(mods.unique);
  }
  for (const set of SETS) {
    const count = set.pieces.filter((id) => wornIds.includes(id)).length;
    if (count >= 2) {
      if (set.twoAc) ac.n += set.twoAc;
      if (set.twoAgi) bonus.agi = (bonus.agi ?? 0) + set.twoAgi;
      if (set.twoSta) bonus.sta = (bonus.sta ?? 0) + set.twoSta;
    }
    if (count >= 4) {
      crit += set.fourCrit ?? 0;
      lifesteal += set.fourLeech ?? 0;
    }
  }
  return { crit, lifesteal, ac: ac.n, uniques, bonus };
}

export function setLines(equipment: GameState['equipment'], itemId: string): string[] {
  const lines: string[] = [];
  const worn = new Set(Object.values(equipment).filter((id): id is string => Boolean(id)));
  for (const set of SETS) {
    if (!set.pieces.includes(itemId)) continue;
    const count = set.pieces.filter((id) => worn.has(id)).length;
    lines.push(`${set.name} (${count}/${set.pieces.length})`);
    lines.push(`2 pieces: ${set.two}${count >= 2 ? ' — worn' : ''}`);
    if (set.four) lines.push(`4 pieces: ${set.four}${count >= 4 ? ' — worn' : ''}`);
  }
  return lines;
}

function pickAffix(state: GameState, used: Set<string>): Affix {
  const open = AFFIX_POOL.filter((affix) => !used.has(affix.id));
  const pool = open.length ? open : AFFIX_POOL;
  const affix = pool[Math.floor(roll(state) * pool.length)] ?? AFFIX_POOL[0];
  used.add(affix.id);
  return { ...affix };
}

function pickUnique(state: GameState, classId: string): string | undefined {
  const favored = UNIQUES.filter((entry) => entry.classes.includes(classId));
  const pool = favored.length ? favored : UNIQUES;
  return pool[Math.floor(roll(state) * pool.length)]?.id;
}

function rollRarity(state: GameState, mob?: MobDef): Rarity {
  let green = 0.22;
  let blue = 0.06;
  let purple = 0.012;
  let orange = 0.003;
  if (mob?.named) {
    green = 0.34;
    blue = 0.14;
    purple = 0.04;
    orange = 0.012;
  }
  if (mob?.rare) {
    green = 0.2;
    blue = 0.28;
    purple = 0.1;
    orange = 0.035;
  }
  const rollN = roll(state);
  if (rollN < orange) return 'orange';
  if (rollN < orange + purple) return 'purple';
  if (rollN < orange + purple + blue) return 'blue';
  if (rollN < orange + purple + blue + green) return 'green';
  return 'white';
}

function affixCount(rarity: Rarity): number {
  if (rarity === 'green') return 1;
  if (rarity === 'blue') return 2;
  if (rarity === 'purple') return 2;
  if (rarity === 'orange') return 3;
  return 0;
}

/** A dropped weapon or armor can come up green or better. Other kinds stay plain. */
export function rollDropStack(state: GameState, content: ContentDb, itemId: string, qty: number, mob?: MobDef): ItemStack {
  const def = content.items[itemId];
  const plain = { itemId, qty };
  if (!def || (def.kind !== 'weapon' && def.kind !== 'armor' && def.kind !== 'light')) return plain;
  const rarity = rollRarity(state, mob);
  if (rarity === 'white') return plain;
  const used = new Set<string>();
  const affixes: Affix[] = [];
  for (let i = 0; i < affixCount(rarity); i++) affixes.push(pickAffix(state, used));
  let unique: string | undefined;
  if (rarity === 'orange' || (rarity === 'purple' && roll(state) < 0.4)) unique = pickUnique(state, state.classId);
  return { itemId, qty, rarity, affixes, ...(unique ? { unique } : {}) };
}

/** Game master spawn. A chosen tier rolls affixes the same way a drop would. */
export function forcedStack(state: GameState, content: ContentDb, itemId: string, rarity: Rarity): ItemStack {
  const def = content.items[itemId];
  if (!def) return { itemId, qty: 1 };
  if (rarity === 'gray' || rarity === 'white') return { itemId, qty: 1, rarity };
  const used = new Set<string>();
  const affixes: Affix[] = [];
  for (let i = 0; i < affixCount(rarity); i++) affixes.push(pickAffix(state, used));
  const unique = rarity === 'orange' || rarity === 'purple' ? pickUnique(state, state.classId) : undefined;
  return { itemId, qty: 1, rarity, affixes, ...(unique ? { unique } : {}) };
}

export function modsFromStack(stack: ItemStack | undefined): ItemMods | undefined {
  return modsOfStack(stack ?? null);
}

export function hasUnique(state: GameState, id: string): boolean {
  return Boolean(state.gear?.uniques.includes(id));
}

export function affixLabels(mods: ItemMods | undefined): string[] {
  if (!mods) return [];
  const lines = mods.affixes.map((affix) => affix.label);
  const unique = uniqueDef(mods.unique);
  if (unique) lines.push(`${unique.name}: ${unique.blurb}`);
  return lines;
}

export function wornMods(state: GameState, slot: EquipSlot): ItemMods | undefined {
  return state.worn?.[slot];
}
