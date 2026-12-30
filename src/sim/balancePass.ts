/**
 * v0.4.2 combat overlay. Applied when content loads so authored JSON stays readable.
 * Weapon DPS, mid/high abilities, regular mob HP, and a few class kits move together
 * so a geared same-level solo fight lands in a short, readable window.
 */
import type { AbilityDef, ContentDb, Dice, ItemDef, MobDef } from './types';

export const WEAPON_BAND_SCALE: Record<2 | 3 | 4 | 5, number> = {
  2: 1.4,
  3: 1.8,
  4: 2.3,
  5: 2.8,
};

const BOW_BAND_SCALE: Record<2 | 3 | 4 | 5, number> = {
  2: 1.85,
  3: 1.55,
  4: 1.4,
  5: 1.12,
};

export const REGULAR_HP_TRIM = 0.62;

const BERSERKER_COSTS: Record<string, number> = {
  frenzy: 16,
  execution: 28,
  last_howl: 31,
  red_line: 19,
  gut_howl: 26,
  red_end: 34,
  blood_howl: 32,
};

const CASTER_MANA_CLASSES = new Set(['enchanter', 'druid', 'shaman', 'cleric']);

export function diceAverage(dice: Dice): number {
  return dice.n * (dice.sides + 1) / 2 + dice.bonus;
}

export function weaponDps(item: ItemDef): number {
  if (!item.damage || !item.delayMs) return 0;
  return diceAverage(item.damage) / (item.delayMs / 1000);
}

export function weaponBand(item: ItemDef): 1 | 2 | 3 | 4 | 5 {
  const chase = /^chase_t([1-5])_/.exec(item.id);
  if (chase) return Number(chase[1]) as 1 | 2 | 3 | 4 | 5;
  if (item.reqLevel && item.reqLevel > 1) {
    if (item.reqLevel < 8) return 1;
    if (item.reqLevel <= 20) return 2;
    if (item.reqLevel <= 30) return 3;
    if (item.reqLevel <= 40) return 4;
    return 5;
  }
  if (item.tier === 2) return 2;
  if (item.tier === 3) return 3;
  if (item.tier === 4) return 5;
  const value = item.value ?? 0;
  if (value >= 400) return 5;
  if (value >= 220) return 4;
  if (value >= 90) return 3;
  if (value >= 28) return 2;
  return 1;
}

function scaleDice(dice: Dice, mult: number): Dice {
  if (mult === 1) return { ...dice };
  const target = diceAverage(dice) * mult;
  let n = Math.max(1, Math.round(dice.n * Math.sqrt(mult)));
  const per = (dice.sides + 1) / 2;
  let bonus = Math.round(target - n * per);
  while (bonus < 0 && n > 1) {
    n -= 1;
    bonus = Math.round(target - n * per);
  }
  if (bonus < 0) bonus = 0;
  const now = n * per + bonus;
  if (Math.abs(now - target) >= 1) bonus += Math.round(target - now);
  return { n, sides: dice.sides, bonus: Math.max(0, bonus) };
}

function diceText(dice: Dice): string {
  return dice.bonus ? `${dice.n}d${dice.sides}+${dice.bonus}` : `${dice.n}d${dice.sides}`;
}

function cooldownText(ms: number): string {
  const seconds = ms / 1000;
  return Number.isInteger(seconds) ? `${seconds}s` : `${seconds.toFixed(1)}s`;
}

function rewriteAbilityBlurb(ability: AbilityDef): void {
  if (!ability.blurb) return;
  let blurb = ability.blurb;
  blurb = blurb.replace(/[Dd]eals \d+d\d+(?:\+\d+)?/, `Deals ${diceText(ability.damage)}`);
  if (ability.kind === 'backstab') {
    blurb = blurb.replace(/From behind only, [Dd]eals/, 'From the front when alone, or from a flank, Deals');
    if (!/flank/i.test(blurb)) {
      blurb = `Solo from the front, or +25% from behind, sneak, evade, or a stun. ${blurb}`;
    }
  }
  if (ability.mana) blurb = blurb.replace(/Costs \d+ (mana|rage|guile)/, `Costs ${ability.mana} $1`);
  blurb = blurb.replace(/Cooldown [\d.]+s/, `Cooldown ${cooldownText(ability.cooldownMs)}`);
  ability.blurb = blurb;
}

function abilityDamageScale(level: number): number {
  if (level < 24) return 1;
  if (level >= 40) {
    const t = Math.min(1, (level - 40) / 10);
    return 1.52 + t * 0.18;
  }
  const t = Math.min(1, (level - 24) / 16);
  return 2.2 + t * 0.25;
}

function trimCooldown(ability: AbilityDef): void {
  if (ability.level < 24) return;
  const kind = ability.kind ?? 'strike';
  if (kind === 'heal' || kind === 'ward' || kind === 'summon' || kind === 'conjure' || kind === 'charm') return;
  if (ability.cooldownMs < 8000) return;
  if (ability.cooldownMs >= 16000) ability.cooldownMs = 7000;
  else if (ability.cooldownMs >= 11000) ability.cooldownMs = 6500;
  else ability.cooldownMs = 6000;
}

function offensive(ability: AbilityDef): boolean {
  const kind = ability.kind ?? 'strike';
  return kind === 'strike' || kind === 'bolt' || kind === 'field' || kind === 'dot' || kind === 'backstab' || kind === 'stun';
}

function scaleWeapon(item: ItemDef): void {
  if (item.kind !== 'weapon' || !item.damage) return;
  const band = weaponBand(item);
  if (band < 2) return;
  let mult = WEAPON_BAND_SCALE[band as 2 | 3 | 4 | 5];
  if (item.grip === 'bow') mult *= BOW_BAND_SCALE[band as 2 | 3 | 4 | 5];
  item.damage = scaleDice(item.damage, mult);
  if (item.effects && /\d+d\d+/.test(item.effects)) {
    item.effects = item.effects.replace(/\d+d\d+(?:\+\d+)?/, diceText(item.damage));
  }
}

function scaleAbility(ability: AbilityDef): void {
  if (ability.id === 'creeping_rot' || ability.verb === 'rots') ability.verb = 'rot';
  if (BERSERKER_COSTS[ability.id] !== undefined) ability.mana = BERSERKER_COSTS[ability.id];
  if (ability.level >= 24 && offensive(ability) && (ability.damage.n > 0 || ability.damage.bonus > 0)) {
    let mult = abilityDamageScale(ability.level) * 1.1;
    if (ability.classId && CASTER_MANA_CLASSES.has(ability.classId)) mult *= 1.1;
    if (ability.classId === 'berserker') mult *= ability.level >= 40 ? 1.08 : 1.2;
    if (ability.classId === 'shaman' || ability.classId === 'rogue') mult *= 1.18;
    if (ability.classId === 'ranger' || ability.classId === 'warden' || ability.classId === 'rogue' || ability.classId === 'cleric' || ability.classId === 'paladin' || ability.classId === 'druid' || ability.classId === 'magician') mult *= 1.28;
    if (ability.level >= 40 && ability.classId && ['warrior', 'berserker', 'paladin', 'wizard', 'enchanter', 'shaman', 'rogue'].includes(ability.classId)) {
      mult *= 0.8;
    }
    ability.damage = scaleDice(ability.damage, mult);
    if (ability.dotAmount) ability.dotAmount = Math.max(ability.dotAmount, Math.round(ability.dotAmount * Math.min(2.0, mult * 0.7)));
  } else if (ability.classId && CASTER_MANA_CLASSES.has(ability.classId) && offensive(ability)) {
    ability.damage = scaleDice(ability.damage, ability.level >= 8 ? 1.85 : 1.5);
  }
  if (ability.id === 'glass_needle') {
    ability.damage = scaleDice(ability.damage, 1.7);
    ability.cooldownMs = Math.min(ability.cooldownMs, 1800);
  }
  if (ability.id === 'drift_slow') ability.damage = scaleDice(ability.damage, 1.5);
  if (ability.id === 'bog_bolt' || ability.id === 'peat_bind' || ability.id === 'ashen_circle') {
    ability.damage = scaleDice(ability.damage, 1.22);
    if (ability.cooldownMs > 5000) ability.cooldownMs = 5000;
  }
  if (ability.classId === 'enchanter' && offensive(ability) && ability.level < 34) {
    ability.damage = scaleDice(ability.damage, 1.22);
  }
  if (ability.classId === 'cleric' && offensive(ability)) {
    ability.damage = scaleDice(ability.damage, ability.level < 46 ? 2.35 : 1.55);
  }
  if (ability.classId === 'paladin' && offensive(ability)) {
    ability.damage = scaleDice(ability.damage, ability.level < 34 ? 1.55 : 1.22);
  }
  if ((ability.classId === 'ranger' || ability.classId === 'warden' || ability.classId === 'berserker') && offensive(ability) && ability.level < 24) {
    ability.damage = scaleDice(ability.damage, ability.classId === 'ranger' ? 1.55 : ability.classId === 'berserker' ? 1.42 : 1.28);
  }
  if (ability.classId === 'shaman' && offensive(ability) && ability.level < 46) {
    ability.damage = scaleDice(ability.damage, 1.38);
  }
  if (ability.classId === 'enchanter' && offensive(ability) && ability.level >= 24 && ability.level < 42) {
    ability.damage = scaleDice(ability.damage, 1.62);
  }
  if (ability.classId === 'druid' && offensive(ability)) {
    ability.damage = scaleDice(ability.damage, ability.level < 34 ? 1.28 : 1.18);
  }
  if ((ability.classId === 'druid' || ability.classId === 'magician' || ability.classId === 'ranger') && offensive(ability) && ability.level >= 34 && ability.level < 46) {
    ability.damage = scaleDice(ability.damage, ability.classId === 'ranger' ? 1.75 : 1.32);
  }
  if (ability.classId === 'wizard' && offensive(ability) && ability.level >= 12 && (ability.mana ?? 0) > 4) {
    ability.mana = Math.max(4, Math.round((ability.mana ?? 0) * 0.82));
  }
  trimCooldown(ability);
  if (ability.classId && CASTER_MANA_CLASSES.has(ability.classId) && offensive(ability) && (ability.mana ?? 0) > 4) {
    ability.mana = Math.max(4, Math.round((ability.mana ?? 0) * 0.72));
  }
  rewriteAbilityBlurb(ability);
}

function trimMob(mob: MobDef): void {
  if (mob.named || mob.rare) return;
  if (mob.level <= 15) return;
  mob.hp = Math.max(24, Math.round(mob.hp * REGULAR_HP_TRIM));
}

export function applyBalancePass(content: Pick<ContentDb, 'items' | 'abilities' | 'mobs'>): void {
  for (const item of Object.values(content.items)) scaleWeapon(item);
  for (const ability of Object.values(content.abilities)) scaleAbility(ability);
  for (const mob of Object.values(content.mobs)) trimMob(mob);
}
