import type {
  AbilityDef,
  ClassDef,
  ContentDb,
  ItemDef,
  MobDef,
  NpcDef,
  MapChart,
  DialogueChoice,
  QuestDef,
  Roster,
  VendorDef,
} from './types';
import { CLERK_IDS } from './sea';
import itemsJson from '../content/items.json';
import mobsJson from '../content/mobs.json';
import npcsJson from '../content/npcs.json';
import dialogueJson from '../content/dialogue.json';
import abilitiesJson from '../content/abilities.json';
import classesJson from '../content/classes.json';
import tuningJson from '../content/tuning.json';
import merchantJson from '../content/merchant.json';
import economyJson from '../content/economy.json';
import playerJson from '../content/player.json';
import rosterJson from '../content/roster.json';
import questsJson from '../content/quests.json';
import mapsJson from '../content/maps.json';
import armorJson from '../content/armor.json';
import armorRules from '../content/armor-rules.json';
import chartBounds from '../assets/chart-bounds.json';
import southMobs from '../content/south-mobs.json';
import southNpcs from '../content/south-npcs.json';
import southQuests from '../content/south-quests.json';
import southDialogue from '../content/south-dialogue.json';
import canonMobs from '../content/canon-mobs.json';
import canonNpcs from '../content/canon-npcs.json';
import canonQuests from '../content/canon-quests.json';
import canonDialogue from '../content/canon-dialogue.json';
import canonMaps from '../content/canon-maps.json';
import canonVendors from '../content/canon-vendors.json';
import phase2Mobs from '../content/phase2-mobs.json';
import phase2Npcs from '../content/phase2-npcs.json';
import phase2Quests from '../content/phase2-quests.json';
import phase2Dialogue from '../content/phase2-dialogue.json';
import phase2Maps from '../content/phase2-maps.json';
import phase2Vendors from '../content/phase2-vendors.json';
import phase3Mobs from '../content/phase3-mobs.json';
import phase3Npcs from '../content/phase3-npcs.json';
import phase3Quests from '../content/phase3-quests.json';
import phase3Dialogue from '../content/phase3-dialogue.json';
import phase3Maps from '../content/phase3-maps.json';
import phase3Vendors from '../content/phase3-vendors.json';
import phase3Items from '../content/phase3-items.json';
import phase4Mobs from '../content/phase4-mobs.json';
import phase4Npcs from '../content/phase4-npcs.json';
import phase4Quests from '../content/phase4-quests.json';
import phase4Dialogue from '../content/phase4-dialogue.json';
import phase4Maps from '../content/phase4-maps.json';
import phase4Vendors from '../content/phase4-vendors.json';
import phase4Items from '../content/phase4-items.json';
import phase5Mobs from '../content/phase5-mobs.json';
import phase5Npcs from '../content/phase5-npcs.json';
import phase5Quests from '../content/phase5-quests.json';
import phase5Dialogue from '../content/phase5-dialogue.json';
import phase5Maps from '../content/phase5-maps.json';
import phase5Vendors from '../content/phase5-vendors.json';
import phase5Items from '../content/phase5-items.json';
import lootPassItems from '../content/loot-pass-items.json';
import { applyLootPass, applyQuestGear } from './lootPass';
import { applyBalancePass } from './balancePass';
import { TOWN_FOLK } from '../../tools/town-folk.mjs';
import { applyServiceTopics, cloneDialogue, folkDialogue } from './dialogueTopics';

function buildDialogue(): ContentDb['dialogue'] {
  const dialogue = cloneDialogue({
    ...(dialogueJson as ContentDb['dialogue']),
    ...(southDialogue as ContentDb['dialogue']),
    ...(canonDialogue as ContentDb['dialogue']),
    ...(phase2Dialogue as ContentDb['dialogue']),
    ...(phase3Dialogue as ContentDb['dialogue']),
    ...(phase4Dialogue as ContentDb['dialogue']),
    ...(phase5Dialogue as ContentDb['dialogue']),
  });
  applyServiceTopics(dialogue);
  for (const folk of TOWN_FOLK) {
    const tree = folkDialogue(folk);
    if (CLERK_IDS.has(folk.id)) tree.start.choices.unshift({ label: 'Charter a boat.', action: 'charter' });
    dialogue[folk.id] = tree;
  }
  return dialogue;
}

function indexById<T extends { id: string }>(rows: T[]): Record<string, T> {
  const out: Record<string, T> = {};
  for (const row of rows) out[row.id] = row;
  return out;
}

export function loadContent(): ContentDb {
  const items = indexById([...(itemsJson as ItemDef[]), ...(armorJson as ItemDef[]), ...(phase3Items as ItemDef[]), ...(phase4Items as ItemDef[]), ...(phase5Items as ItemDef[]), ...(lootPassItems as ItemDef[])]);
  if (Object.keys(items).length !== (itemsJson as ItemDef[]).length + (armorJson as ItemDef[]).length + (phase3Items as ItemDef[]).length + (phase4Items as ItemDef[]).length + (phase5Items as ItemDef[]).length + (lootPassItems as ItemDef[]).length) {
    throw new Error('armor ids collide with other items');
  }
  const rules = armorRules as {
    types: string[];
    wearers: Record<string, string[]>;
  };
  if (JSON.stringify(rules.wearers.scale) !== JSON.stringify(rules.wearers.chain)) {
    throw new Error('scale armor must be wearable by every chain-capable class');
  }
  for (const item of armorJson as ItemDef[]) {
    if (!item.armorType || !rules.types.includes(item.armorType)) throw new Error(`${item.id} has no armor type`);
    if (item.armorType === 'scale') throw new Error('scale armor is not stocked yet');
    if (JSON.stringify(item.wearers) !== JSON.stringify(rules.wearers[item.armorType])) {
      throw new Error(`${item.id} wearers do not match the ${item.armorType} rule`);
    }
  }
  const scalePieces = [...(phase5Items as ItemDef[]), ...(lootPassItems as ItemDef[])].filter((item) => item.armorType === 'scale');
  if (scalePieces.length < 24) throw new Error('scale armor is not stocked');
  for (const item of scalePieces) {
    if (JSON.stringify(item.wearers) !== JSON.stringify(rules.wearers.scale)) {
      throw new Error(`${item.id} wearers do not match the scale rule`);
    }
    const plate = (armorJson as ItemDef[]).find((piece) => piece.armorType === 'plate' && piece.slot === item.slot && piece.tier === item.tier);
    if (!plate || (item.ac ?? 0) < (plate.ac ?? 0)) throw new Error(`${item.id} is below plate AC`);
  }
  const mapRows = [...(mapsJson as MapChart[]), ...(canonMaps as MapChart[]), ...(phase2Maps as MapChart[]), ...(phase3Maps as MapChart[]), ...(phase4Maps as MapChart[]), ...(phase5Maps as MapChart[])];
  const maps = indexById(mapRows);
  if (Object.keys(maps).length !== mapRows.length) {
    throw new Error('chart ids collide');
  }
  const bounds = chartBounds as Record<string, { zone: string; x: number; y: number; w: number; h: number }>;
  for (const chart of Object.values(maps)) {
    const box = bounds[chart.id];
    if (!box) throw new Error(`${chart.id} has no chart bounds`);
    chart.zone = box.zone;
    chart.x = box.x;
    chart.y = box.y;
    chart.w = box.w;
    chart.h = box.h;
  }
  const vendorRows = [...(merchantJson.vendors as VendorDef[]), ...(canonVendors as VendorDef[]), ...(phase2Vendors as VendorDef[]), ...(phase3Vendors as VendorDef[]), ...(phase4Vendors as VendorDef[]), ...(phase5Vendors as VendorDef[])];
  const vendorByNpc = new Map(vendorRows.map((vendor) => [vendor.npcId, vendor]));
  const resolveStock = (vendor: VendorDef, seen: Set<string>): VendorDef['stock'] => {
    if (!vendor.copyFrom) return vendor.stock;
    if (seen.has(vendor.npcId)) return vendor.stock;
    seen.add(vendor.npcId);
    const source = vendorByNpc.get(vendor.copyFrom);
    if (!source) throw new Error(`${vendor.npcId} copies missing vendor ${vendor.copyFrom}`);
    return resolveStock(source, seen).map((row) => ({ ...row }));
  };
  const vendors: VendorDef[] = vendorRows.map((vendor) => {
    if (!vendor.copyFrom) return vendor;
    return { ...vendor, stock: resolveStock(vendor, new Set()) };
  }).map((vendor) => {
    if (!vendor.stock.some((row) => row.itemId === 'trail_ration')) return vendor;
    if (vendor.stock.some((row) => row.itemId === 'torch')) return vendor;
    return { ...vendor, stock: [...vendor.stock, { itemId: 'torch', price: 6 }] };
  });
  const mobRows = [...(mobsJson as MobDef[]), ...(southMobs as MobDef[]), ...(canonMobs as MobDef[]), ...(phase2Mobs as MobDef[]), ...(phase3Mobs as MobDef[]), ...(phase4Mobs as MobDef[]), ...(phase5Mobs as MobDef[])];
  const mobs = indexById(mobRows);
  if (Object.keys(mobs).length !== mobRows.length) throw new Error('mob ids collide');
  applyLootPass({ items, mobs, merchant: { vendors }, maps, npcs: {}, dialogue: {}, abilities: {}, classes: {}, tuning: tuningJson as ContentDb['tuning'], economy: economyJson, player: playerJson, roster: rosterJson as Roster, quests: [] });
  const abilities = indexById(abilitiesJson as AbilityDef[]);
  applyBalancePass({ items, abilities, mobs });
  const folkNpcs: NpcDef[] = TOWN_FOLK.map((folk) => ({
    id: folk.id,
    name: folk.name,
    title: folk.title,
    dialogue: folk.id,
    race: folk.race,
    barks: folk.barks,
  }));
  const npcRows = [...(npcsJson as NpcDef[]), ...(southNpcs as NpcDef[]), ...(canonNpcs as NpcDef[]), ...(phase2Npcs as NpcDef[]), ...(phase3Npcs as NpcDef[]), ...(phase4Npcs as NpcDef[]), ...(phase5Npcs as NpcDef[]), ...folkNpcs];
  const npcs = indexById(npcRows);
  if (Object.keys(npcs).length !== npcRows.length) throw new Error('npc ids collide');
  const classes = indexById(classesJson as ClassDef[]);
  for (const vendor of vendors) {
    for (const stock of vendor.stock) {
      if (!items[stock.itemId]) throw new Error(`${vendor.npcId} stock missing item ${stock.itemId}`);
      const chart = items[stock.itemId]?.chart;
      if (chart && !maps[chart]) throw new Error(`${stock.itemId} charts an unknown region ${chart}`);
      if (items[stock.itemId]?.armorType === 'scale' && JSON.stringify(vendor.races) !== JSON.stringify(['zasarizian'])) {
        throw new Error(`${vendor.npcId} sells scale armor outside Zasar`);
      }
    }
  }
  for (const mob of Object.values(mobs)) {
    for (const loot of mob.loot) {
      if (!items[loot.itemId]) throw new Error(`${mob.id} loot missing ${loot.itemId}`);
    }
  }
  const loaded: ContentDb = {
    items,
    mobs,
    npcs,
    dialogue: buildDialogue(),
    abilities,
    classes,
    tuning: tuningJson as ContentDb['tuning'],
    merchant: { vendors },
    economy: economyJson,
    player: playerJson,
    roster: rosterJson as Roster,
    quests: [...(questsJson as QuestDef[]), ...(southQuests as QuestDef[]), ...(canonQuests as QuestDef[]), ...(phase2Quests as QuestDef[]), ...(phase3Quests as QuestDef[]), ...(phase4Quests as QuestDef[]), ...(phase5Quests as QuestDef[])],
    maps,
  };
  applyQuestGear(loaded.quests, loaded.items);
  return loaded;
}
