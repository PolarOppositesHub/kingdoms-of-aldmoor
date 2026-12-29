/**
 * Writes src/content/loot-pass-items.json for the v0.4.0 loot pass.
 * Original Aldmoor names only. Run: node tools/gen-loot-pass.mjs
 */
import { writeFileSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';

const root = join(dirname(fileURLToPath(import.meta.url)), '..');

const SCALE_WEARERS = ['warrior', 'berserker'];
const PLATE_WEARERS = ['warrior', 'cleric', 'paladin'];
const CHAIN_WEARERS = ['warrior', 'berserker'];
const LEATHER_WEARERS = ['warrior', 'berserker', 'rogue', 'shaman', 'warden', 'ranger'];
const CLOTH_WEARERS = ['shaman', 'rogue', 'warden', 'wizard', 'enchanter', 'magician', 'druid', 'cleric'];

const items = [];

function add(item) {
  items.push({ stack: 1, ...item });
}

const bows = [
  ['ash_shortbow', 'ash shortbow', 8, 1, 6, 1, 2100, 42, 2.8, 'A short ash bow. Quicker than the Greenreach wood bow, and a little meaner.'],
  ['greenreach_longbow', 'Greenreach longbow', 16, 1, 7, 2, 2300, 96, 3.4, 'A tall yew bow from the grove roads. The string sings when the draw is honest.'],
  ['mistwood_recurve', 'Mistwood recurve', 26, 2, 6, 2, 2000, 210, 3.1, 'Horn and mistwood, bent twice. Rangers on the pine track favor the fast second shot.'],
  ['ashfall_warbow', 'Ashfall warbow', 36, 2, 7, 3, 2200, 420, 3.8, 'A heavy bow from the cinder camps. Each shaft hits like a thrown axe.'],
  ['elder_horn_bow', 'elder horn bow', 46, 2, 8, 4, 2100, 780, 3.6, 'Layered horn from an old wyrm. The draw is long, and the shot does not wander.'],
];
for (const [id, name, req, n, sides, bonus, delayMs, value, weight, blurb] of bows) {
  add({
    id, name, kind: 'weapon', slot: 'primary', grip: 'bow', reqLevel: req,
    damage: { n, sides, bonus }, delayMs, value, weight,
    bonuses: req >= 26 ? { dex: req >= 46 ? 4 : 2 } : { dex: 1 },
    blurb, effects: 'Ranged bow. Worn in the hand.', look: 'weapon_bow',
  });
}

const fists = [
  ['corded_wraps', 'corded wraps', 8, 1, 5, 1, 1350, 36, 0.4, 'Hemp cord over the old linen. A warden can keep the beat of a fight.'],
  ['iron_knuckles', 'iron knuckles', 16, 1, 6, 2, 1450, 88, 1.1, 'Iron bands across the knuckles. Slow for fists, heavy for anyone who blocks.'],
  ['bronze_cestus', 'bronze cestus', 26, 2, 5, 2, 1300, 198, 1.2, 'Bronze cups laced to the wrist. Fast, and they ring when they land.'],
  ['ash_cestus', 'ash cestus', 36, 2, 6, 3, 1350, 390, 1.4, 'Ash-blackened bronze. The wraps underneath still smell of the forge.'],
  ['elder_cestus', 'elder cestus', 46, 2, 7, 4, 1280, 740, 1.5, 'Old scale-plate over the fist. A warden at the peak of the climb wears these.'],
];
for (const [id, name, req, n, sides, bonus, delayMs, value, weight, blurb] of fists) {
  add({
    id, name, kind: 'weapon', slot: 'primary', grip: 'fist', reqLevel: req,
    damage: { n, sides, bonus }, delayMs, value, weight,
    bonuses: { agi: req >= 26 ? 2 : 1, dex: req >= 36 ? 2 : 1 },
    blurb, effects: 'Melee. Fists. Fast and light.',
  });
}

const lights = [
  ['brass_lantern', 'brass lantern', 5, 28, 0.9, { sta: 1 }, 'A shuttered brass lamp. It throws a wider ring than a pitch torch.'],
  ['hooded_lantern', 'hooded lantern', 15, 64, 1.0, { sta: 1, hp: 6 }, 'A hooded lamp from the night roads. The flame stays put in a fen wind.'],
  ['everburning_torch', 'everburning torch', 20, 120, 0.7, { hp: 8 }, 'The pitch never quite burns down. Warm light, and a little stubborn life.'],
  ['frost_runestone', 'frost runestone', 25, 160, 0.5, { wis: 1, mana: 8 }, 'A cold stone that lights without flame. Casters keep one on the belt.'],
  ['ember_runestone', 'ember runestone', 35, 280, 0.5, { int: 2, mana: 10 }, 'A coal that never goes dark. The light is red and close.'],
  ['wyrm_lantern', 'wyrm-glass lantern', 45, 520, 0.8, { sta: 2, hp: 12, mana: 8 }, 'Glass blown from wyrm-sand. It lights a camp and steadies the hand that holds it.'],
];
for (const [id, name, req, value, weight, bonuses, blurb] of lights) {
  add({
    id, name, kind: 'light', slot: 'light', reqLevel: req, value, weight, bonuses,
    blurb, effects: 'Equip in the Torch slot to carry light.',
  });
}

const scaleOff = [
  ['scale_t1_secondary', 'pitted scale buckler', 1, 4, 4.5, 66],
  ['scale_t2_secondary', 'riveted scale buckler', 2, 7, 6.4, 186],
  ['scale_t3_secondary', 'bronze scale shield', 3, 10, 7.8, 402],
  ['scale_t4_secondary', 'ashforged scale shield', 4, 12, 8.4, 965],
];
for (const [id, name, tier, ac, weight, value] of scaleOff) {
  add({
    id, name, kind: 'armor', armorType: 'scale', tier, slot: 'secondary', ac, weight, value,
    wearers: SCALE_WEARERS, craftedBy: 'zasarizian',
    resists: { fire: tier, poison: tier },
    bonuses: { sta: tier },
    blurb: `${name}. Overlapping bronze scales, as thick as plate. Forged in Zasar.`,
    effects: 'Scale armor, worn on the off hand.',
  });
}

const TIERS = [
  { n: 1, req: 1, ac: 2, value: 22 },
  { n: 2, req: 11, ac: 4, value: 70 },
  { n: 3, req: 21, ac: 6, value: 160 },
  { n: 4, req: 31, ac: 8, value: 320 },
  { n: 5, req: 41, ac: 10, value: 560 },
];

const ringKinds = [
  ['band', 'band', (t) => ({ ac: t.ac, bonuses: { sta: t.n } }), 'A plain band. It turns a little of what would have landed.'],
  ['might', 'might ring', (t) => ({ bonuses: { str: t.n + 1, sta: 1 } }), 'A heavy ring. The arm that wears it hits harder.'],
  ['hunt', 'hunt ring', (t) => ({ bonuses: { dex: t.n + 1, agi: t.n } }), 'A thin ring nicked by bowstrings. Shots and cuts come quicker.'],
  ['seer', 'seer ring', (t) => ({ bonuses: { int: t.n + 1, mana: 4 * t.n } }), 'A ring with a dull stone. Spells sit closer to the hand.'],
];
const charmKinds = [
  ['heart', 'heart charm', (t) => ({ bonuses: { sta: t.n + 1, hp: 6 * t.n } }), 'A charm worn at the throat. Breath lasts longer in a fight.'],
  ['ward', 'ward charm', (t) => ({ resists: { magic: t.n + 1, cold: t.n, fire: t.n }, bonuses: { wis: t.n } }), 'A knotted charm. Old wards against fire, cold, and stray magic.'],
  ['focus', 'focus charm', (t) => ({ bonuses: { wis: t.n + 1, int: 1, mana: 5 * t.n } }), 'A carved charm. Hymns and bolts come back sooner.'],
  ['fang', 'fang charm', (t) => ({ bonuses: { dex: t.n, agi: t.n, str: 1 } }), 'A tooth on a cord. The wearer finds the gap in a guard.'],
];

for (const tier of TIERS) {
  for (const [key, label, stats, blurb] of ringKinds) {
    const extra = stats(tier);
    add({
      id: `ring_t${tier.n}_${key}`,
      name: `${tier.n === 1 ? 'copper' : tier.n === 2 ? 'iron' : tier.n === 3 ? 'bronze' : tier.n === 4 ? 'ash' : 'elder'} ${label}`,
      kind: 'armor', slot: 'ring', reqLevel: tier.req, value: tier.value, weight: 0.1,
      ac: extra.ac, bonuses: extra.bonuses, resists: extra.resists,
      blurb, effects: 'Worn on the Ring slot.',
    });
  }
  for (const [key, label, stats, blurb] of charmKinds) {
    const extra = stats(tier);
    add({
      id: `charm_t${tier.n}_${key}`,
      name: `${tier.n === 1 ? 'cord' : tier.n === 2 ? 'bone' : tier.n === 3 ? 'bronze' : tier.n === 4 ? 'ash' : 'elder'} ${label}`,
      kind: 'armor', slot: 'charm', reqLevel: tier.req, value: tier.value + 4, weight: 0.2,
      ac: extra.ac, bonuses: extra.bonuses, resists: extra.resists,
      blurb, effects: 'Worn on the Charm slot.',
    });
  }
}

const namedSlots = [
  ['hands', 'grips', LEATHER_WEARERS, 'leather'],
  ['legs', 'leggings', LEATHER_WEARERS, 'leather'],
  ['feet', 'boots', LEATHER_WEARERS, 'leather'],
  ['secondary', 'guard', CHAIN_WEARERS, 'chain'],
];
const namedSlotNames = {
  1: { hands: 'camp-worn grips', legs: 'camp-worn leggings', feet: 'camp-worn boots', secondary: 'camp buckler' },
  2: { hands: 'roadward grips', legs: 'roadward leggings', feet: 'roadward boots', secondary: 'roadward guard' },
  3: { hands: 'hollow grips', legs: 'hollow greaves', feet: 'hollow treads', secondary: 'hollow kite' },
  4: { hands: 'cinder grips', legs: 'cinder greaves', feet: 'cinder treads', secondary: 'cinder wall' },
  5: { hands: 'kingshold grips', legs: 'kingshold greaves', feet: 'kingshold treads', secondary: 'kingshold aegis' },
};
for (const tier of TIERS) {
  for (const [slot, , wearers, armorType] of namedSlots) {
    add({
      id: `named_t${tier.n}_${slot}`,
      name: namedSlotNames[tier.n][slot],
      kind: 'armor', armorType, slot, tier: Math.min(4, tier.n), reqLevel: tier.req,
      ac: tier.ac + (slot === 'secondary' ? 2 : 1),
      weight: slot === 'secondary' ? 3.2 : 1.6,
      value: tier.value + 18,
      wearers,
      bonuses: slot === 'hands' ? { dex: tier.n, agi: 1 } : slot === 'legs' ? { sta: tier.n, hp: 4 * tier.n } : slot === 'feet' ? { agi: tier.n, dex: 1 } : { sta: tier.n, ac: 0 },
      blurb: `${namedSlotNames[tier.n][slot]}. Taken from a named camp, not a shop peg.`,
      effects: `Worn on the ${slot === 'secondary' ? 'off hand' : slot}.`,
    });
  }
}

const chase = [
  // melee
  ['edge', 'primary', 'weapon', 'blade', { n: 1, sides: 8, bonus: 1 }, 2400, { str: 2 }, 'A heavy edge. Slow, and it ends an argument.'],
  ['swift', 'primary', 'weapon', 'blade', { n: 1, sides: 6, bonus: 1 }, 1700, { dex: 2, agi: 1 }, 'A light edge. The second cut comes before the first is forgotten.'],
  ['hook', 'primary', 'weapon', 'axe', { n: 1, sides: 7, bonus: 2 }, 2100, { str: 1, sta: 1 }, 'A hooked axe. It bites, and it does not slip the hand.'],
  // tank
  ['wall', 'chest', 'armor', null, null, null, { sta: 2, hp: 8 }, 'A thick chestpiece. Armor first, comfort later.', 'plate', PLATE_WEARERS, 6],
  ['heart', 'chest', 'armor', null, null, null, { sta: 3, hp: 14 }, 'A lined chestpiece. Less iron, more breath.', 'chain', CHAIN_WEARERS, 4],
  ['bastion', 'secondary', 'armor', null, null, null, { sta: 2 }, 'A named guard. It covers the body the weapon leaves open.', 'plate', PLATE_WEARERS, 5],
  // ranged / fists already covered by bow/fist lines; add leather chase
  ['trail', 'hands', 'armor', null, null, null, { dex: 2, agi: 2 }, 'Trail gloves. The string and the fist both like them.', 'leather', LEATHER_WEARERS, 2],
  ['stride', 'feet', 'armor', null, null, null, { agi: 3, dex: 1 }, 'Light boots. Ground is covered, not planted.', 'leather', LEATHER_WEARERS, 2],
  // caster / healer
  ['well', 'head', 'armor', null, null, null, { int: 2, mana: 10 }, 'A circlet that holds a little extra mana.', 'cloth', CLOTH_WEARERS, 1],
  ['hymn', 'chest', 'armor', null, null, null, { wis: 2, mana: 8, hp: 6 }, 'A hymn robe. Healing sits closer to the cloth.', 'cloth', CLOTH_WEARERS, 2],
  ['spark', 'primary', 'weapon', 'staff', { n: 1, sides: 5, bonus: 1 }, 2800, { int: 2, wis: 1, mana: 6 }, 'A focus staff. The bolt hits harder than the wood should allow.'],
];

const chaseNames = {
  1: { edge: 'wolf-road cleaver', swift: 'fox-tooth knife', hook: 'briar hook', wall: 'palisade jerkin', heart: 'watch hauberk', bastion: 'gate buckler', trail: 'snare gloves', stride: 'path shoes', well: 'candle circlet', hymn: 'hearth robe', spark: 'kindling staff' },
  2: { edge: 'toll-road cleaver', swift: 'reeve knife', hook: 'slate hook', wall: 'tollhouse plate', heart: 'ridge mail', bastion: 'ridge guard', trail: 'ridge gloves', stride: 'ridge boots', well: 'rune circlet', hymn: 'chapel robe', spark: 'ridge staff' },
  3: { edge: 'hollow cleaver', swift: 'sable knife', hook: 'ash hook', wall: 'keep plate', heart: 'keep mail', bastion: 'keep guard', trail: 'keep gloves', stride: 'keep boots', well: 'keep circlet', hymn: 'keep robe', spark: 'keep staff' },
  4: { edge: 'cinder cleaver', swift: 'cantor knife', hook: 'cinder hook', wall: 'cinder plate', heart: 'cinder mail', bastion: 'cinder guard', trail: 'cinder gloves', stride: 'cinder boots', well: 'cinder circlet', hymn: 'cinder robe', spark: 'cinder staff' },
  5: { edge: 'undying cleaver', swift: 'seal knife', hook: 'stoneking hook', wall: 'undying plate', heart: 'undying mail', bastion: 'undying guard', trail: 'undying gloves', stride: 'undying boots', well: 'undying circlet', hymn: 'undying robe', spark: 'undying staff' },
};

for (const tier of TIERS) {
  for (const row of chase) {
    const [key, slot, kind, grip, damage, delayMs, bonuses, blurb, armorType, wearers, ac] = row;
    const name = chaseNames[tier.n][key];
    const item = {
      id: `chase_t${tier.n}_${key}`,
      name,
      kind,
      slot,
      reqLevel: tier.req,
      value: tier.value + 30,
      weight: kind === 'weapon' ? 3.0 : 2.4,
      bonuses: Object.fromEntries(Object.entries(bonuses).map(([k, v]) => [k, v + (tier.n - 1)])),
      blurb: `${name}. ${blurb}`,
      effects: kind === 'weapon' ? 'Worn in the hand.' : `Worn on the ${slot}.`,
    };
    if (kind === 'weapon') {
      item.grip = grip;
      item.damage = { n: damage.n + (tier.n >= 4 ? 1 : 0), sides: damage.sides, bonus: damage.bonus + tier.n };
      item.delayMs = delayMs;
      if (grip === 'staff') item.look = 'weapon_staff';
    } else {
      item.armorType = armorType;
      item.wearers = wearers;
      item.ac = ac + tier.n * 2;
      item.tier = Math.min(4, tier.n);
    }
    add(item);
  }
}

writeFileSync(join(root, 'src/content/loot-pass-items.json'), `${JSON.stringify(items, null, 2)}\n`);
console.log(`wrote ${items.length} loot-pass items`);
