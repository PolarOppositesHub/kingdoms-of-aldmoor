/**
 * v0.4.0 loot overlay. Applied when content loads so authored JSON stays readable.
 * Regular monsters gain a small gear chance. Named and rare bosses gain 2–3 gear rows.
 * Town-edge stand-ins keep only level-appropriate common gear.
 */
import type { ContentDb, EquipSlot, GameState, ItemDef, LootEntry, MobDef, VendorDef } from './types';
import { addItem } from './bags';
import { roll } from './formulas';
import { rollDropStack, rarityOf } from './gear';
import type { Emit } from './events';
import { nextEntityId } from './state';
import { rewardPhrase } from './copy';

export const PITY_DRY_KILLS = 5;
export const STARTING_CITY_VENDORS: Record<string, string> = {
  hoffender: 'ivar',
  thornhaven: 'marta',
  brightforge: 'henge',
  eldenmoor: 'tael',
  canipure: 'moss',
  illindral: 'vell',
  gloomreach: 'gnat',
  grokthul: 'ugga',
  bramblebrook: 'berry',
  zasar: 'skarn',
};

export const ORPHAN_CHARTS: { itemId: string; npcId: string; price: number }[] = [
  { itemId: 'chart_mist_peak', npcId: 'kell', price: 60 },
  { itemId: 'chart_waystation', npcId: 'tael', price: 28 },
  { itemId: 'chart_elden_outskirts', npcId: 'tael', price: 32 },
  { itemId: 'chart_mistwood', npcId: 'tael', price: 36 },
  { itemId: 'chart_ashen_fields', npcId: 'vell', price: 48 },
  { itemId: 'chart_broken_hold', npcId: 'ugga', price: 52 },
  { itemId: 'chart_cinder_rest', npcId: 'kesh', price: 70 },
];

const CITY_STOCK: Record<string, { itemId: string; price: number }[]> = {
  tael: [
    { itemId: 'ash_staff', price: 7 },
    { itemId: 'tattered_hood', price: 18 },
    { itemId: 'tattered_robe', price: 36 },
    { itemId: 'tattered_gloves', price: 12 },
    { itemId: 'tattered_trousers', price: 24 },
    { itemId: 'tattered_shoes', price: 16 },
    { itemId: 'wool_hood', price: 48 },
    { itemId: 'wool_robe', price: 92 },
    { itemId: 'chase_t2_spark', price: 100 },
    { itemId: 'chase_t3_spark', price: 190 },
    { itemId: 'chase_t4_spark', price: 350 },
    { itemId: 'chase_t5_spark', price: 590 },
    { itemId: 'chase_t2_well', price: 100 },
    { itemId: 'chase_t2_hymn', price: 100 },
    { itemId: 'chase_t3_well', price: 190 },
    { itemId: 'chase_t3_hymn', price: 190 },
    { itemId: 'chase_t4_well', price: 350 },
    { itemId: 'chase_t4_hymn', price: 350 },
    { itemId: 'chase_t5_well', price: 590 },
    { itemId: 'chase_t5_hymn', price: 590 },
    { itemId: 'brass_lantern', price: 28 },
    { itemId: 'ring_t1_seer', price: 22 },
    { itemId: 'charm_t1_focus', price: 26 },
  ],
  ugga: [
    { itemId: 'worn_axe', price: 6 },
    { itemId: 'cracked_leather_cap', price: 16 },
    { itemId: 'cracked_leather_tunic', price: 32 },
    { itemId: 'cracked_leather_gloves', price: 12 },
    { itemId: 'cracked_leather_pants', price: 22 },
    { itemId: 'cracked_leather_boots', price: 14 },
    { itemId: 'rusty_chain_coif', price: 40 },
    { itemId: 'rusty_chain_hauberk', price: 78 },
    { itemId: 'hand_wraps', price: 8 },
    { itemId: 'brass_lantern', price: 28 },
    { itemId: 'ring_t1_might', price: 22 },
    { itemId: 'chase_t2_edge', price: 100 },
    { itemId: 'chase_t2_swift', price: 100 },
    { itemId: 'chase_t2_hook', price: 100 },
    { itemId: 'chase_t3_edge', price: 190 },
    { itemId: 'chase_t3_swift', price: 190 },
    { itemId: 'chase_t3_hook', price: 190 },
    { itemId: 'chase_t4_edge', price: 350 },
    { itemId: 'chase_t4_swift', price: 350 },
    { itemId: 'chase_t4_hook', price: 350 },
    { itemId: 'chase_t5_edge', price: 590 },
    { itemId: 'chase_t5_swift', price: 590 },
    { itemId: 'chase_t5_hook', price: 590 },
  ],
  berry: [
    { itemId: 'worn_axe', price: 6 },
    { itemId: 'wood_bow', price: 18 },
    { itemId: 'cracked_leather_cap', price: 16 },
    { itemId: 'cracked_leather_tunic', price: 32 },
    { itemId: 'cracked_leather_gloves', price: 12 },
    { itemId: 'cracked_leather_pants', price: 22 },
    { itemId: 'cracked_leather_boots', price: 14 },
    { itemId: 'tattered_robe', price: 36 },
    { itemId: 'corded_wraps', price: 36 },
    { itemId: 'oak_knuckles', price: 58 },
    { itemId: 'pine_shortbow', price: 64 },
    { itemId: 'brass_lantern', price: 28 },
    { itemId: 'charm_t1_heart', price: 26 },
  ],
  vell: [
    { itemId: 'ash_staff', price: 7 },
    { itemId: 'wood_bow', price: 18 },
    { itemId: 'cracked_leather_tunic', price: 32 },
    { itemId: 'cracked_leather_boots', price: 14 },
    { itemId: 'tattered_hood', price: 18 },
    { itemId: 'tattered_robe', price: 36 },
    { itemId: 'wool_robe', price: 92 },
    { itemId: 'ash_shortbow', price: 42 },
    { itemId: 'hooded_lantern', price: 64 },
    { itemId: 'ring_t1_hunt', price: 22 },
    { itemId: 'charm_t1_fang', price: 26 },
  ],
  gnat: [
    { itemId: 'worn_axe', price: 6 },
    { itemId: 'hand_wraps', price: 8 },
    { itemId: 'cracked_leather_cap', price: 16 },
    { itemId: 'cracked_leather_tunic', price: 32 },
    { itemId: 'cracked_leather_gloves', price: 12 },
    { itemId: 'cracked_leather_pants', price: 22 },
    { itemId: 'cracked_leather_boots', price: 14 },
    { itemId: 'corded_wraps', price: 36 },
    { itemId: 'brass_lantern', price: 28 },
    { itemId: 'ring_t1_band', price: 22 },
    { itemId: 'charm_t1_ward', price: 26 },
  ],
  moss: [
    { itemId: 'cracked_leather_cap', price: 16 },
    { itemId: 'cracked_leather_tunic', price: 32 },
    { itemId: 'cracked_leather_gloves', price: 12 },
    { itemId: 'cracked_leather_pants', price: 22 },
    { itemId: 'cracked_leather_boots', price: 14 },
    { itemId: 'ash_shortbow', price: 42 },
    { itemId: 'pine_shortbow', price: 64 },
    { itemId: 'greenreach_longbow', price: 96 },
    { itemId: 'dusk_recurve', price: 180 },
    { itemId: 'mistwood_recurve', price: 210 },
    { itemId: 'ashfall_warbow', price: 420 },
    { itemId: 'march_warbow', price: 540 },
    { itemId: 'elder_horn_bow', price: 780 },
    { itemId: 'iron_knuckles', price: 88 },
    { itemId: 'ridge_cestus', price: 110 },
    { itemId: 'brass_lantern', price: 28 },
    { itemId: 'ring_t1_hunt', price: 22 },
  ],
  henge: [
    { itemId: 'rusty_iron_helm', price: 58 },
    { itemId: 'rusty_iron_breastplate', price: 112 },
    { itemId: 'rusty_iron_gauntlets', price: 36 },
    { itemId: 'rusty_iron_greaves', price: 74 },
    { itemId: 'rusty_iron_sabatons', price: 44 },
    { itemId: 'rusty_iron_shield', price: 66 },
    { itemId: 'iron_helm', price: 164 },
    { itemId: 'iron_breastplate', price: 318 },
    { itemId: 'bearded_handaxe', price: 43 },
    { itemId: 'brass_lantern', price: 28 },
    { itemId: 'bronze_cestus', price: 198 },
    { itemId: 'hollow_cestus', price: 230 },
    { itemId: 'fen_cestus', price: 310 },
    { itemId: 'ash_cestus', price: 390 },
    { itemId: 'seal_cestus', price: 560 },
    { itemId: 'elder_cestus', price: 740 },
    { itemId: 'chase_t2_wall', price: 100 },
    { itemId: 'chase_t2_heart', price: 100 },
    { itemId: 'chase_t2_bastion', price: 100 },
    { itemId: 'chase_t3_wall', price: 190 },
    { itemId: 'chase_t3_heart', price: 190 },
    { itemId: 'chase_t3_bastion', price: 190 },
    { itemId: 'chase_t4_wall', price: 350 },
    { itemId: 'chase_t4_heart', price: 350 },
    { itemId: 'chase_t4_bastion', price: 350 },
    { itemId: 'chase_t5_wall', price: 590 },
    { itemId: 'chase_t5_heart', price: 590 },
    { itemId: 'chase_t5_bastion', price: 590 },
  ],
};

const SHOP_ARMOR_IDS = /^(rusty_|iron_|bronze_|plate_t4_|cracked_|leather_|trail_|hardened_|chain_|bronze_chain_|tattered_|wool_|cloth_|scale_t)/;

export function isGearItem(item: ItemDef | undefined): boolean {
  return Boolean(item && (item.kind === 'weapon' || item.kind === 'armor' || item.kind === 'light') && item.slot);
}

export function gearDropChance(level: number): number {
  const t = Math.max(0, Math.min(1, (Math.max(1, level) - 1) / 49));
  return 0.03 + 0.03 * t;
}

export function lootBand(level: number): 1 | 2 | 3 | 4 | 5 {
  if (level <= 10) return 1;
  if (level <= 20) return 2;
  if (level <= 30) return 3;
  if (level <= 40) return 4;
  return 5;
}

function hashId(id: string): number {
  let hash = 0;
  for (let i = 0; i < id.length; i++) hash = (hash * 33 + id.charCodeAt(i)) >>> 0;
  return hash;
}

function pick<T>(rows: T[], seed: number): T {
  return rows[seed % rows.length] ?? rows[0];
}

function armorTierForLevel(level: number): 1 | 2 | 3 | 4 {
  if (level <= 8) return 1;
  if (level <= 18) return 2;
  if (level <= 32) return 3;
  return 4;
}

function shopArmorId(type: string, slot: string, tier: number): string {
  if (type === 'scale') return `scale_t${tier}_${slot}`;
  if (tier === 4) return `${type}_t4_${slot}`;
  const names: Record<string, Record<number, Record<string, string>>> = {
    plate: {
      1: { head: 'rusty_iron_helm', chest: 'rusty_iron_breastplate', hands: 'rusty_iron_gauntlets', legs: 'rusty_iron_greaves', feet: 'rusty_iron_sabatons', secondary: 'rusty_iron_shield' },
      2: { head: 'iron_helm', chest: 'iron_breastplate', hands: 'iron_gauntlets', legs: 'iron_greaves', feet: 'iron_sabatons', secondary: 'iron_shield' },
      3: { head: 'bronze_helm', chest: 'bronze_breastplate', hands: 'bronze_gauntlets', legs: 'bronze_greaves', feet: 'bronze_sabatons', secondary: 'bronze_shield' },
    },
    chain: {
      1: { head: 'rusty_chain_coif', chest: 'rusty_chain_hauberk', hands: 'rusty_chain_mittens', legs: 'rusty_chain_leggings', feet: 'rusty_chain_boots', secondary: 'rusty_chain_buckler' },
      2: { head: 'iron_chain_coif', chest: 'iron_chain_hauberk', hands: 'iron_chain_mittens', legs: 'iron_chain_leggings', feet: 'iron_chain_boots', secondary: 'iron_chain_buckler' },
      3: { head: 'bronze_chain_coif', chest: 'bronze_chain_hauberk', hands: 'bronze_chain_mittens', legs: 'bronze_chain_leggings', feet: 'bronze_chain_boots', secondary: 'bronze_chain_buckler' },
    },
    leather: {
      1: { head: 'cracked_leather_cap', chest: 'cracked_leather_tunic', hands: 'cracked_leather_gloves', legs: 'cracked_leather_pants', feet: 'cracked_leather_boots', secondary: 'cracked_leather_buckler' },
      2: { head: 'leather_cap', chest: 'leather_tunic', hands: 'leather_gloves', legs: 'leather_pants', feet: 'leather_boots', secondary: 'leather_buckler' },
      3: { head: 'hardened_leather_cap', chest: 'hardened_leather_tunic', hands: 'hardened_leather_gloves', legs: 'hardened_leather_pants', feet: 'hardened_leather_boots', secondary: 'hardened_leather_buckler' },
    },
    cloth: {
      1: { head: 'tattered_hood', chest: 'tattered_robe', hands: 'tattered_gloves', legs: 'tattered_trousers', feet: 'tattered_shoes', secondary: 'tattered_sash' },
      2: { head: 'wool_hood', chest: 'wool_robe', hands: 'wool_gloves', legs: 'wool_trousers', feet: 'wool_shoes', secondary: 'wool_sash' },
      3: { head: 'linen_hood', chest: 'linen_robe', hands: 'linen_gloves', legs: 'linen_trousers', feet: 'linen_shoes', secondary: 'linen_sash' },
    },
  };
  return names[type]?.[tier]?.[slot] ?? `${type}_t${tier}_${slot}`;
}

const ARMOR_SLOTS: EquipSlot[] = ['head', 'chest', 'hands', 'legs', 'feet', 'secondary'];
const ARMOR_TYPES = ['plate', 'chain', 'leather', 'cloth'] as const;

export function regularGearId(mob: MobDef, items: Record<string, ItemDef>): string {
  const seed = hashId(mob.id);
  const tier = armorTierForLevel(mob.level);
  const band = lootBand(mob.level);
  const rollKind = seed % 10;
  let id: string;
  if (rollKind === 0) id = band === 1 ? 'wood_bow' : band === 2 ? 'ash_shortbow' : band === 3 ? 'greenreach_longbow' : band === 4 ? 'mistwood_recurve' : 'ashfall_warbow';
  else if (rollKind === 1) id = band === 1 ? 'hand_wraps' : band === 2 ? 'oak_knuckles' : band === 3 ? 'iron_knuckles' : band === 4 ? 'bronze_cestus' : 'ash_cestus';
  else if (rollKind === 2) id = `ring_t${band}_band`;
  else if (rollKind === 3) id = `charm_t${band}_heart`;
  else {
    const type = ARMOR_TYPES[seed % ARMOR_TYPES.length];
    const slot = ARMOR_SLOTS[seed % ARMOR_SLOTS.length];
    id = shopArmorId(type, slot, tier);
  }
  return items[id] ? id : 'cracked_leather_tunic';
}

function bossGearIds(mob: MobDef): [string, string, string] {
  const band = lootBand(mob.level);
  const seed = hashId(mob.id);
  const commons = [`named_t${band}_hands`, `named_t${band}_legs`, `named_t${band}_feet`, `chase_t${band}_trail`, `chase_t${band}_stride`];
  const uncommons = [`chase_t${band}_swift`, `chase_t${band}_hook`, `chase_t${band}_heart`, `chase_t${band}_hymn`, `ring_t${band}_hunt`, `charm_t${band}_ward`];
  const rares = [`chase_t${band}_edge`, `chase_t${band}_wall`, `chase_t${band}_bastion`, `chase_t${band}_spark`, `chase_t${band}_well`, `ring_t${band}_seer`, `charm_t${band}_focus`, `named_t${band}_secondary`];
  if (band >= 2) {
    commons.push(band === 2 ? 'ash_shortbow' : band === 3 ? 'greenreach_longbow' : band === 4 ? 'mistwood_recurve' : 'ashfall_warbow');
    uncommons.push(band === 2 ? 'ridge_cestus' : band === 3 ? 'hollow_cestus' : band === 4 ? 'fen_cestus' : 'seal_cestus');
  }
  if (band >= 3) rares.push(band === 3 ? 'everburning_torch' : band === 4 ? 'ember_runestone' : 'wyrm_lantern');
  return [pick(commons, seed), pick(uncommons, seed >> 3), pick(rares, seed >> 6)];
}

function hasLoot(mob: MobDef, itemId: string): boolean {
  return mob.loot.some((entry) => entry.itemId === itemId);
}

function gearEntries(mob: MobDef, items: Record<string, ItemDef>): LootEntry[] {
  return mob.loot.filter((entry) => isGearItem(items[entry.itemId]));
}

function addStock(vendor: VendorDef, itemId: string, price: number, items: Record<string, ItemDef>): void {
  if (!items[itemId]) return;
  if (vendor.stock.some((row) => row.itemId === itemId)) return;
  vendor.stock.push({ itemId, price });
}

function applyArmorIdentity(items: Record<string, ItemDef>): void {
  for (const item of Object.values(items)) {
    if (!item.armorType || !item.tier) continue;
    if (!SHOP_ARMOR_IDS.test(item.id) && !item.id.startsWith('scale_t')) continue;
    const tier = item.tier;
    const bonuses = { ...(item.bonuses ?? {}) };
    const resists = { ...(item.resists ?? {}) };
    if (item.armorType === 'plate') {
      bonuses.str = (bonuses.str ?? 0) + tier;
      bonuses.sta = (bonuses.sta ?? 0) + tier;
      bonuses.hp = (bonuses.hp ?? 0) + tier * 4;
    } else if (item.armorType === 'chain') {
      bonuses.dex = (bonuses.dex ?? 0) + Math.max(1, tier - 1);
      bonuses.sta = (bonuses.sta ?? 0) + tier;
      bonuses.agi = (bonuses.agi ?? 0) + 1;
    } else if (item.armorType === 'leather') {
      bonuses.dex = (bonuses.dex ?? 0) + tier;
      bonuses.agi = (bonuses.agi ?? 0) + tier;
    } else if (item.armorType === 'cloth') {
      bonuses.int = (bonuses.int ?? 0) + tier;
      bonuses.wis = (bonuses.wis ?? 0) + tier;
      bonuses.mana = (bonuses.mana ?? 0) + tier * 4;
    } else if (item.armorType === 'scale') {
      bonuses.sta = (bonuses.sta ?? 0) + tier;
      resists.fire = (resists.fire ?? 0) + tier;
      resists.cold = (resists.cold ?? 0) + tier;
      resists.poison = (resists.poison ?? 0) + Math.max(1, tier - 1);
    }
    item.bonuses = bonuses;
    if (Object.keys(resists).length) item.resists = resists;
  }
}

const QUEST_GEAR: Record<string, string> = {
  mossantler: 'named_t1_hands',
  hill_pack: 'chase_t1_trail',
};

export function applyQuestGear(quests: ContentDb['quests'], items: Record<string, ItemDef>): void {
  for (const quest of quests) {
    const itemId = QUEST_GEAR[quest.id];
    if (!itemId || !items[itemId]) continue;
    quest.rewardItem = itemId;
    if (!quest.reward.includes(items[itemId].name)) quest.reward = `${quest.reward}, and ${items[itemId].name}`;
  }
}

export function applyLootPass(content: ContentDb): void {
  applyArmorIdentity(content.items);
  for (const vendor of content.merchant.vendors) {
    const extra = CITY_STOCK[vendor.npcId];
    if (extra) {
      for (const row of extra) addStock(vendor, row.itemId, row.price, content.items);
    }
  }
  const skarn = content.merchant.vendors.find((vendor) => vendor.npcId === 'skarn');
  if (skarn) {
    for (const tier of [1, 2, 3, 4]) addStock(skarn, `scale_t${tier}_secondary`, content.items[`scale_t${tier}_secondary`]?.value ?? 66, content.items);
  }
  for (const chart of ORPHAN_CHARTS) {
    const vendor = content.merchant.vendors.find((entry) => entry.npcId === chart.npcId);
    if (vendor) addStock(vendor, chart.itemId, chart.price, content.items);
  }
  for (const mob of Object.values(content.mobs)) {
    if (mob.id.startsWith('fringe_')) continue;
    if (mob.named || mob.rare) {
      const existing = gearEntries(mob, content.items);
      const [common, uncommon, rare] = bossGearIds(mob);
      const wanted = [common, uncommon, rare].filter((id, index, rows) => content.items[id] && rows.indexOf(id) === index);
      for (const id of existing.map((entry) => entry.itemId)) {
        if (!wanted.includes(id) && wanted.length < 3) wanted.push(id);
      }
      const chances = [0.45, 0.35, 0.2];
      wanted.slice(0, 3).forEach((itemId, index) => {
        if (hasLoot(mob, itemId)) {
          const row = mob.loot.find((entry) => entry.itemId === itemId);
          if (row && row.chance < chances[index]) row.chance = chances[index];
          return;
        }
        mob.loot.push({ itemId, chance: chances[index] ?? 0.2, min: 1, max: 1 });
      });
      if (gearEntries(mob, content.items).length < 2) {
        const fallback = [`chase_t${lootBand(mob.level)}_hook`, `ring_t${lootBand(mob.level)}_might`];
        for (const itemId of fallback) {
          if (gearEntries(mob, content.items).length >= 2) break;
          if (!content.items[itemId] || hasLoot(mob, itemId)) continue;
          mob.loot.push({ itemId, chance: 0.35, min: 1, max: 1 });
        }
      }
      continue;
    }
    if (gearEntries(mob, content.items).length) continue;
    const itemId = regularGearId(mob, content.items);
    mob.loot.push({ itemId, chance: gearDropChance(mob.level), min: 1, max: 1 });
  }
}

export function rewriteFringeLoot(stand: MobDef, items: Record<string, ItemDef>): void {
  const keep = stand.loot.filter((entry) => {
    const item = items[entry.itemId];
    if (!item) return false;
    if (!isGearItem(item)) return true;
    if ((item.reqLevel ?? 1) > 5) return false;
    if (item.id.startsWith('chase_') || item.id.startsWith('named_') || item.id.startsWith('ring_t') || item.id.startsWith('charm_t')) return false;
    return (item.tier ?? 1) <= 1;
  });
  const gearId = regularGearId({ ...stand, named: false, rare: false }, items);
  if (!keep.some((entry) => entry.itemId === gearId) && items[gearId]) {
    keep.push({ itemId: gearId, chance: gearDropChance(stand.level), min: 1, max: 1 });
  }
  stand.loot = keep;
}

export function pityBonus(state: GameState, mobId: string): number {
  const dry = state.bossPity?.[mobId] ?? 0;
  return Math.min(0.6, dry * 0.12);
}

export function noteBossPity(state: GameState, mob: MobDef, droppedGear: boolean): void {
  if (!mob.named && !mob.rare) return;
  if (!state.bossPity) state.bossPity = {};
  if (droppedGear) {
    delete state.bossPity[mob.id];
    return;
  }
  state.bossPity[mob.id] = (state.bossPity[mob.id] ?? 0) + 1;
}

export function pityForcesGear(state: GameState, mob: MobDef): boolean {
  if (!mob.named && !mob.rare) return false;
  return (state.bossPity?.[mob.id] ?? 0) >= PITY_DRY_KILLS;
}

export function siegeGearChance(level: number): number {
  const t = Math.max(0, Math.min(1, (Math.max(1, level) - 1) / 49));
  return 0.15 + 0.1 * t;
}

export function rollSiegeGear(state: GameState, content: ContentDb, emit: Emit): string | null {
  if (roll(state) > siegeGearChance(state.level)) return null;
  const band = lootBand(state.level);
  const pool = [
    `chase_t${band}_heart`,
    `chase_t${band}_trail`,
    `ring_t${band}_band`,
    `charm_t${band}_ward`,
    `named_t${band}_feet`,
    band === 1 ? 'wood_bow' : band === 2 ? 'greenreach_longbow' : band === 3 ? 'mistwood_recurve' : band === 4 ? 'ashfall_warbow' : 'elder_horn_bow',
  ].filter((id) => content.items[id]);
  const itemId = pool[Math.floor(roll(state) * pool.length)] ?? pool[0];
  if (!itemId) return null;
  const fake: MobDef = {
    id: 'siege_watch',
    name: 'watch',
    level: state.level,
    hp: 1,
    ac: 0,
    attack: 1,
    damage: { n: 1, sides: 2, bonus: 0 },
    delayMs: 2000,
    aggroRange: 0,
    assistRange: 0,
    leash: 0,
    social: '',
    xp: 0,
    speed: 0,
    wanderSpeed: 0,
    crit: 0,
    verb: 'hit',
    loot: [],
    coinMin: 0,
    coinMax: 0,
    named: true,
  };
  const stack = rollDropStack(state, content, itemId, 1, fake);
  const leftover = addItem(state, content, itemId, 1, stack.rarity ? { rarity: stack.rarity, affixes: stack.affixes ?? [], unique: stack.unique } : undefined);
  if (leftover > 0) {
    state.ground.push({
      id: nextEntityId(state, 'ground'),
      x: state.actors.find((actor) => actor.id === state.playerId)?.x ?? 0,
      y: state.actors.find((actor) => actor.id === state.playerId)?.y ?? 0,
      itemId,
      qty: 1,
      copper: 0,
      ageMs: 0,
      notifiedFull: false,
      rarity: stack.rarity,
      affixes: stack.affixes,
      unique: stack.unique,
    });
  }
  const name = content.items[itemId]?.name ?? itemId;
  emit({ type: 'log', text: `The watch presses ${rewardPhrase(name)} into your hands.` });
  emit({ type: 'drop', x: 0, y: 0, rarity: rarityOf(content.items[itemId], stack.rarity), itemId, name });
  return itemId;
}

export function lightRadius(itemId: string | null | undefined): number {
  if (!itemId) return 0;
  if (itemId === 'wyrm_lantern') return 52;
  if (itemId === 'everburning_torch' || itemId === 'ember_runestone') return 46;
  if (itemId === 'hooded_lantern' || itemId === 'frost_runestone') return 42;
  if (itemId === 'brass_lantern') return 40;
  if (itemId === 'torch') return 36;
  return 36;
}
