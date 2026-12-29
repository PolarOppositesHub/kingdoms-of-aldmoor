import type { ContentDb, Dice, EquipSlot, GameState, ItemDef } from './types';

const CLASS_NAME: Record<string, string> = {
  warrior: 'Warrior',
  berserker: 'Berserker',
  rogue: 'Rogue',
  shaman: 'Shaman',
  warden: 'Warden',
  wizard: 'Wizard',
  cleric: 'Cleric',
  enchanter: 'Enchanter',
  paladin: 'Paladin',
  magician: 'Magician',
  druid: 'Druid',
  ranger: 'Ranger',
};

export function classLabel(id: string): string {
  return CLASS_NAME[id] ?? id;
}

const CLASS_ORDER = ['warrior', 'berserker', 'rogue', 'shaman', 'warden', 'wizard', 'cleric', 'enchanter', 'paladin', 'magician'];

/** Class ids that can use this spell or ability, in a stable order. */
export function classesForAbility(content: ContentDb, abilityId: string): string[] {
  const ability = content.abilities[abilityId];
  const ids = new Set<string>();
  if (ability?.classes?.length) {
    for (const id of ability.classes) if (id) ids.add(id);
  } else if (ability?.classId) ids.add(ability.classId);
  for (const cls of Object.values(content.classes)) {
    if (cls.abilities.includes(abilityId)) ids.add(cls.id);
  }
  return [...ids].sort((a, b) => {
    const ai = CLASS_ORDER.indexOf(a);
    const bi = CLASS_ORDER.indexOf(b);
    return (ai < 0 ? 99 : ai) - (bi < 0 ? 99 : bi);
  });
}

/** Shop and tooltip line, e.g. "Classes: Cleric, Paladin". Empty when the spell is unknown. */
export function classListLabel(content: ContentDb, abilityId: string): string {
  const names = classesForAbility(content, abilityId).map(classLabel);
  return names.length ? `Classes: ${names.join(', ')}` : '';
}

export function armorLabel(type: string): string {
  return type.charAt(0).toUpperCase() + type.slice(1);
}

const RACE_NAME: Record<string, string> = {
  barbarian: 'Barbarian',
  human: 'Human',
  dwarf: 'Dwarf',
  high_elf: 'High Elf',
  wood_elf: 'Wood Elf',
  dark_elf: 'Dark Elf',
  troll: 'Troll',
  ogre: 'Ogre',
  halfling: 'Halfling',
  zasarizian: 'Zasarizian',
};

export function raceLabel(id: string): string {
  return RACE_NAME[id] ?? id.replaceAll('_', ' ').replace(/\b\w/g, (letter) => letter.toUpperCase());
}

const GRIP_LABEL: Record<NonNullable<ItemDef['grip']>, string> = {
  axe: 'Axe',
  blade: 'Blade',
  staff: 'Staff',
  fist: 'Fist',
  bow: 'Bow',
  thrown: 'Thrown',
  sling: 'Sling',
};

export function gripLabel(grip: string): string {
  return GRIP_LABEL[grip as keyof typeof GRIP_LABEL] ?? grip.charAt(0).toUpperCase() + grip.slice(1);
}

export const SLOT_LABEL: Record<EquipSlot, string> = {
  head: 'Head',
  chest: 'Chest',
  hands: 'Hands',
  legs: 'Legs',
  feet: 'Feet',
  primary: 'Primary',
  secondary: 'Off hand',
  light: 'Torch',
  ring: 'Ring',
  charm: 'Charm',
};

export function slotName(slot: EquipSlot | undefined): string {
  return slot ? SLOT_LABEL[slot] : 'None';
}

export function isWornGear(item: ItemDef): boolean {
  return (item.kind === 'weapon' || item.kind === 'armor' || item.kind === 'light') && Boolean(item.slot);
}

/** Classes that may equip this, as a readable list. */
export function classRestrictionLabel(item: ItemDef): string {
  if (item.wearers?.length) return item.wearers.map(classLabel).join(', ');
  if (!isWornGear(item)) return '—';
  if (item.kind === 'weapon' && item.slot === 'primary' && item.grip !== 'fist' && item.grip !== 'staff') {
    return 'All classes except Warden';
  }
  return 'All classes';
}

/** Races that may equip this. Omitted on the item means every race. */
export function raceRestrictionLabel(item: ItemDef): string {
  if (!isWornGear(item) && !item.races?.length) return '—';
  if (!item.races?.length) return 'All races';
  return item.races.map(raceLabel).join(', ');
}

/** Level required to equip. Omitted means none. */
export function levelRequirementLabel(item: ItemDef): string {
  if (!item.reqLevel || item.reqLevel <= 1) return isWornGear(item) ? 'None' : '—';
  return `Level ${item.reqLevel}`;
}

/** Why this character cannot equip the item, or null if they can. */
export function wearRefusal(state: GameState, item: ItemDef): string | null {
  if (item.kind !== 'weapon' && item.kind !== 'armor' && item.kind !== 'light') return 'It is not worn gear.';
  if (!item.slot) return 'This piece has no equipment slot.';
  if (item.reqLevel && item.reqLevel > 1 && state.level < item.reqLevel) {
    return `Requires level ${item.reqLevel}. You are level ${state.level}.`;
  }
  if (item.races?.length && !item.races.includes(state.raceId)) {
    return `A ${raceLabel(state.raceId)} cannot wear this. It is made for ${item.races.map(raceLabel).join(', ')}.`;
  }
  if (item.wearers && !item.wearers.includes(state.classId)) {
    const kind = item.armorType ? armorLabel(item.armorType).toLowerCase() : 'this';
    const who = item.wearers.map(classLabel).join(', ');
    return `A ${classLabel(state.classId)} cannot wear ${kind}. It is made for ${who}.`;
  }
  if (state.classId === 'warden' && item.slot === 'primary' && item.grip !== 'fist' && item.grip !== 'staff') {
    return 'A warden fights with fists, hand-wraps, or a staff.';
  }
  if (item.faction) {
    const have = state.factions[item.faction.id] ?? 0;
    if (have < item.faction.rank) {
      return `${item.faction.id} standing ${item.faction.rank} is required. You have ${have}.`;
    }
  }
  return null;
}

const RESIST_KEYS = ['magic', 'fire', 'cold', 'poison', 'disease'] as const;
const RESIST_LABEL: Record<(typeof RESIST_KEYS)[number], string> = {
  magic: 'Magic',
  fire: 'Fire',
  cold: 'Cold',
  poison: 'Poison',
  disease: 'Disease',
};
const ATTR_KEYS = ['str', 'sta', 'agi', 'dex', 'wis', 'int', 'cha'] as const;

export function diceText(dice: Dice): string {
  const bonus = dice.bonus > 0 ? `+${dice.bonus}` : dice.bonus < 0 ? String(dice.bonus) : '';
  return `${dice.n}d${dice.sides}${bonus}`;
}

export function diceAverage(dice: Dice): number {
  return dice.n * ((dice.sides + 1) / 2) + dice.bonus;
}

function attributeText(item: ItemDef): string {
  const parts = ATTR_KEYS.filter((key) => item.bonuses?.[key]).map((key) => {
    const value = item.bonuses?.[key] ?? 0;
    return `${key.toUpperCase()} ${value > 0 ? '+' : ''}${value}`;
  });
  return parts.length ? parts.join(', ') : 'None';
}

function resistText(item: ItemDef): string {
  const parts = RESIST_KEYS.filter((key) => item.resists?.[key]).map((key) => {
    const value = item.resists?.[key] ?? 0;
    return `${RESIST_LABEL[key]} ${value > 0 ? '+' : ''}${value}`;
  });
  return parts.length ? parts.join(', ') : 'None';
}

function signed(value: number): string {
  if (!value) return 'None';
  return value > 0 ? `+${value}` : String(value);
}

function plain(value: number | undefined): string {
  return value === undefined ? '—' : String(value);
}

function delayText(ms: number | undefined): string {
  return ms ? `${(ms / 1000).toFixed(1)}s` : '—';
}

export interface InspectLine {
  label: string;
  value: string;
}

export interface CompareLine {
  label: string;
  change: string;
  delta: string;
  tone: 'up' | 'down';
}

export interface GearInspect {
  name: string;
  blurb: string;
  kicker: string;
  banner: string;
  canEquip: boolean;
  lines: InspectLine[];
  compareTitle: string;
  compare: CompareLine[];
}

function nearly(a: number, b: number): boolean {
  return Math.abs(a - b) < 0.05;
}

function signedDiff(diff: number, suffix = ''): string {
  const abs = Math.abs(diff);
  const body = Number.isInteger(abs) ? String(abs) : abs.toFixed(1).replace(/\.0$/, '');
  return `${diff > 0 ? '+' : '−'}${body}${suffix}`;
}

function gearType(item: ItemDef): { label: string; value: string } {
  if (item.armorType) return { label: 'Armor', value: armorLabel(item.armorType) };
  if (item.kind === 'armor') return { label: 'Armor', value: 'Armor' };
  if (item.grip) return { label: 'Weapon', value: gripLabel(item.grip) };
  if (item.kind === 'weapon') return { label: 'Weapon', value: 'Weapon' };
  const kind = item.kind.charAt(0).toUpperCase() + item.kind.slice(1);
  return { label: 'Type', value: kind };
}

function compareGear(item: ItemDef, worn: ItemDef): CompareLine[] {
  const rows: CompareLine[] = [];
  const push = (label: string, prev: string, next: string, delta: string, tone: 'up' | 'down') => {
    rows.push({ label, change: `${prev} → ${next}`, delta, tone });
  };
  if (item.ac !== undefined || worn.ac !== undefined) {
    const prev = item.ac === undefined && worn.ac === undefined ? 0 : worn.ac ?? 0;
    const next = item.ac ?? 0;
    if ((item.ac ?? worn.ac) !== undefined && !nearly(prev, next)) {
      const diff = next - prev;
      push('AC', plain(worn.ac), plain(item.ac), signedDiff(diff), diff > 0 ? 'up' : 'down');
    }
  }
  if (item.damage || worn.damage) {
    const prevAvg = worn.damage ? diceAverage(worn.damage) : 0;
    const nextAvg = item.damage ? diceAverage(item.damage) : 0;
    const prevText = worn.damage ? diceText(worn.damage) : '—';
    const nextText = item.damage ? diceText(item.damage) : '—';
    if (!nearly(prevAvg, nextAvg) || prevText !== nextText) {
      const diff = nextAvg - prevAvg;
      if (!nearly(diff, 0)) push('Damage', prevText, nextText, `${signedDiff(diff)} avg`, diff > 0 ? 'up' : 'down');
    }
  }
  if (item.delayMs || worn.delayMs) {
    const prev = worn.delayMs ?? 0;
    const next = item.delayMs ?? 0;
    if (!nearly(prev, next)) {
      const faster = prev > 0 && next > 0 && next < prev;
      const seconds = Math.abs(next - prev) / 1000;
      const body = seconds.toFixed(1).replace(/\.0$/, '');
      push('Delay', delayText(worn.delayMs), delayText(item.delayMs), `${body}s ${faster ? 'faster' : 'slower'}`, faster ? 'up' : 'down');
    }
  }
  for (const key of ATTR_KEYS) {
    const prev = worn.bonuses?.[key] ?? 0;
    const next = item.bonuses?.[key] ?? 0;
    if (nearly(prev, next) || (!prev && !next)) continue;
    const diff = next - prev;
    push(key.toUpperCase(), prev ? signed(prev) : '—', next ? signed(next) : '—', signedDiff(diff), diff > 0 ? 'up' : 'down');
  }
  for (const key of ['hp', 'mana'] as const) {
    const prev = worn.bonuses?.[key] ?? 0;
    const next = item.bonuses?.[key] ?? 0;
    if (nearly(prev, next) || (!prev && !next)) continue;
    const diff = next - prev;
    push(key === 'hp' ? 'HP' : 'Mana', prev ? signed(prev) : '—', next ? signed(next) : '—', signedDiff(diff), diff > 0 ? 'up' : 'down');
  }
  for (const key of RESIST_KEYS) {
    const prev = worn.resists?.[key] ?? 0;
    const next = item.resists?.[key] ?? 0;
    if (nearly(prev, next) || (!prev && !next)) continue;
    const diff = next - prev;
    push(RESIST_LABEL[key], prev ? signed(prev) : '—', next ? signed(next) : '—', signedDiff(diff), diff > 0 ? 'up' : 'down');
  }
  return rows;
}

/** Facts for the item panel, including whether this character can equip it. */
export function inspectGear(state: GameState, item: ItemDef, worn: ItemDef | null, wearing = false): GearInspect {
  const refusal = wearRefusal(state, item);
  const type = gearType(item);
  const banner = !refusal && wearing
    ? 'Equipped. You can wear this.'
    : !refusal
      ? 'You can equip this.'
      : wearing
        ? `Equipped, but you cannot equip this. ${refusal}`
        : `You cannot equip this. ${refusal}`;
  const lines: InspectLine[] = [
    { label: 'Slot', value: slotName(item.slot) },
    type,
    { label: 'AC', value: plain(item.ac) },
    { label: 'Damage', value: item.damage ? diceText(item.damage) : '—' },
    { label: 'Delay', value: delayText(item.delayMs) },
    { label: 'Attributes', value: attributeText(item) },
    { label: 'Resists', value: resistText(item) },
    { label: 'HP', value: signed(item.bonuses?.hp ?? 0) },
    { label: 'Mana', value: signed(item.bonuses?.mana ?? 0) },
    { label: 'Effects', value: item.effects?.trim() ? item.effects : 'None' },
    { label: 'Classes', value: classRestrictionLabel(item) },
    { label: 'Races', value: raceRestrictionLabel(item) },
    { label: 'Level', value: levelRequirementLabel(item) },
  ];
  if (item.faction) lines.push({ label: 'Standing', value: `${item.faction.id} ${item.faction.rank}` });
  if (item.craftedBy) lines.push({ label: 'Craft', value: raceLabel(item.craftedBy) });
  lines.push({ label: 'Weight', value: String(item.weight) });
  lines.push({ label: 'Value', value: String(item.value) });
  let compareTitle = '';
  let compare: CompareLine[] = [];
  if (isWornGear(item) && item.slot) {
    if (!worn) compareTitle = `Nothing is equipped in ${slotName(item.slot)}.`;
    else if (wearing) compareTitle = `This is what you have equipped in ${slotName(item.slot)}.`;
    else if (worn.id === item.id) compareTitle = `Same as your equipped ${worn.name}.`;
    else {
      compare = compareGear(item, worn);
      compareTitle = compare.length ? `Compared with ${worn.name}` : `Same combat stats as ${worn.name}.`;
    }
  }
  const kicker = isWornGear(item)
    ? `${slotName(item.slot)} · ${type.value}`
    : type.value;
  return {
    name: item.name,
    blurb: item.blurb,
    kicker,
    banner,
    canEquip: !refusal,
    lines,
    compareTitle,
    compare,
  };
}
