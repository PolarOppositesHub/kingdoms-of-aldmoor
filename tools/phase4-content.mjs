/**
 * Vaelmoor content: outskirts, Mistwood, Ashen Fields, Kharn Dolum,
 * Dark Elf Lands, Illindral, Gloomreach, dark elves, and trolls.
 * Idempotent. Run: node tools/phase4-content.mjs
 */
import { readFileSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { feet } from './canon-map.mjs';
import { HOMES } from './phase4-map.mjs';

const root = join(import.meta.dirname, '..');
const read = (path) => JSON.parse(readFileSync(join(root, path), 'utf8'));
const write = (path, data) => writeFileSync(join(root, path), `${JSON.stringify(data, null, 2)}\n`);

function body(level, mult = 1) {
  const hp = Math.round((24 + level * 16 + Math.max(0, level - 15) * 8) * mult);
  const ac = Math.round(4 + level * 0.65 + (mult > 1.8 ? 5 : 0));
  const attack = Math.round(6 + level * 1.1 + (mult > 1.8 ? 6 : 0));
  const n = level >= 24 ? 2 : 1;
  const sides = level >= 20 ? 8 : 6;
  const bonus = 1 + Math.floor(level / 6) + (mult > 2.2 ? 4 : 0);
  const xp = Math.round((18 + level * 14) * Math.min(mult, 2.2));
  return { hp, ac, attack, damage: { n, sides, bonus }, xp, coinMin: Math.max(1, level * 2), coinMax: level * 10 };
}

function mob(spec) {
  const stats = body(spec.level, spec.mult ?? 1);
  return {
    id: spec.id,
    name: spec.name,
    level: spec.level,
    ...stats,
    delayMs: spec.delayMs ?? 2000,
    aggroRange: spec.aggro ?? 100,
    assistRange: spec.aggro === 0 ? 0 : 120,
    leash: 190,
    social: spec.social ?? '',
    speed: spec.speed ?? 52,
    wanderSpeed: 22,
    crit: spec.named || spec.rare ? 0.07 : 0.04,
    verb: spec.verb,
    loot: spec.loot,
    ...(spec.named ? { named: true } : {}),
    ...(spec.rare ? { rare: true } : {}),
    ...(spec.scale ? { scale: spec.scale } : {}),
    sprite: spec.sprite,
  };
}

const coal = (itemId, chance = 0.55) => ({ itemId, chance, min: 1, max: 1 });
const meat = [coal('stringy_meat', 0.45)];

const mobs = [
  mob({ id: 'verge_hare', name: 'verge hare', level: 6, social: 'hare', verb: 'kicks', sprite: 'hare', loot: meat, aggro: 0, speed: 48 }),
  mob({ id: 'verge_deer', name: 'verge deer', level: 10, social: 'deer', verb: 'kicks', sprite: 'stag', loot: meat, aggro: 0, speed: 54 }),
  mob({ id: 'verge_fox', name: 'verge fox', level: 8, social: 'fox', verb: 'nips', sprite: 'fox', loot: [coal('green_sap', 0.25)], aggro: 0, speed: 56 }),
  mob({ id: 'outskirt_wolf', name: 'outskirt wolf', level: 12, social: 'wolf', verb: 'bites', sprite: 'wolf', loot: [coal('green_pelt', 0.4)] }),
  mob({ id: 'outskirt_poacher', name: 'outskirt poacher', level: 14, social: 'bandit', verb: 'cuts', sprite: 'bandit', loot: [coal('hill_token', 0.3)] }),
  mob({ id: 'vesper_outrider', name: 'Vesper the Outrider', level: 16, named: true, mult: 2.1, verb: 'cuts', sprite: 'leader', loot: [coal('hill_token', 1), coal('stringy_meat', 1)] }),
  mob({ id: 'road_deer', name: 'road deer', level: 16, social: 'deer', verb: 'kicks', sprite: 'stag', loot: meat, aggro: 0 }),
  mob({ id: 'mist_fox', name: 'mist fox', level: 14, social: 'fox', verb: 'nips', sprite: 'fox', loot: [coal('green_sap', 0.3)], aggro: 0 }),
  mob({ id: 'thorn_wolf', name: 'thorn wolf', level: 20, social: 'wolf', verb: 'bites', sprite: 'wolf', loot: [coal('hill_pelt', 0.4)] }),
  mob({ id: 'mist_spider', name: 'mist spider', level: 22, social: 'spider', verb: 'bites', sprite: 'spider', loot: [coal('green_sap', 0.35)] }),
  mob({ id: 'mist_brigand', name: 'mist brigand', level: 24, social: 'bandit', verb: 'cuts', sprite: 'bandit', loot: [coal('hill_token', 0.35)] }),
  mob({ id: 'thornmaw', name: 'Thornmaw', level: 26, named: true, rare: true, mult: 2.3, verb: 'bites', sprite: 'spider', scale: 1.35, loot: [coal('green_sap', 1), coal('hill_pelt', 1)] }),
  mob({ id: 'ash_doe', name: 'ash doe', level: 24, social: 'deer', verb: 'kicks', sprite: 'stag', loot: meat, aggro: 0 }),
  mob({ id: 'cinder_beetle_ash', name: 'cinder beetle', level: 22, social: 'beetle', verb: 'nips', sprite: 'beetle', loot: [coal('cinder_chip', 0.3)], aggro: 0 }),
  mob({ id: 'ashen_wolf', name: 'ashen wolf', level: 28, social: 'wolf', verb: 'bites', sprite: 'wolf', loot: [coal('hill_pelt', 0.45)] }),
  mob({ id: 'field_wraith', name: 'field wraith', level: 30, social: 'cult', verb: 'cuts', sprite: 'cultist', loot: [coal('cult_token', 0.35)] }),
  mob({ id: 'cindrel', name: 'Lady Cindrel', level: 34, named: true, mult: 2.3, verb: 'burns', sprite: 'witch', loot: [coal('cult_token', 1)] }),
  mob({ id: 'ruin_rat', name: 'ruin rat', level: 32, social: 'rat', verb: 'nips', sprite: 'rat', loot: meat, aggro: 0 }),
  mob({ id: 'stone_beetle', name: 'stone beetle', level: 36, social: 'beetle', verb: 'nips', sprite: 'beetle', loot: [coal('tusk_chip', 0.4)] }),
  mob({ id: 'crypt_spider', name: 'crypt spider', level: 40, social: 'spider', verb: 'bites', sprite: 'spider', loot: [coal('green_sap', 0.3)] }),
  mob({ id: 'hold_wight', name: 'hold wight', level: 44, social: 'bones', verb: 'claws', sprite: 'cultist', loot: [coal('cult_token', 0.4)] }),
  mob({ id: 'rune_wight', name: 'The Rune Wight', level: 42, named: true, mult: 2.2, verb: 'claws', sprite: 'cultist', scale: 1.15, loot: [coal('cult_token', 1)] }),
  mob({ id: 'torvak', name: 'Torvak Stoneking', level: 50, named: true, rare: true, mult: 2.6, verb: 'clubs', sprite: 'leader', scale: 1.2, loot: [coal('cult_token', 1), coal('tusk_chip', 1)] }),
  mob({ id: 'dusk_hare', name: 'dusk hare', level: 1, social: 'hare', verb: 'kicks', sprite: 'hare', loot: meat, aggro: 0, speed: 48 }),
  mob({ id: 'veil_moth', name: 'veil moth', level: 2, social: 'moth', verb: 'flutters', sprite: 'beetle', loot: [coal('green_sap', 0.25)], aggro: 0 }),
  mob({ id: 'silk_spider', name: 'silk spider', level: 3, social: 'spider', verb: 'bites', sprite: 'spider', loot: [coal('green_sap', 0.35)] }),
  mob({ id: 'dusk_rat', name: 'dusk rat', level: 1, social: 'rat', verb: 'nips', sprite: 'rat', loot: meat, aggro: 0 }),
  mob({ id: 'house_hound', name: 'house hound', level: 5, social: 'wolf', verb: 'bites', sprite: 'wolf', loot: [coal('green_pelt', 0.3)] }),
  mob({ id: 'night_blade', name: 'night blade', level: 8, social: 'bandit', verb: 'cuts', sprite: 'bandit', loot: [coal('hill_token', 0.25)] }),
  mob({ id: 'silkmaw', name: 'Silkmaw', level: 8, named: true, mult: 2.1, verb: 'bites', sprite: 'spider', scale: 1.25, loot: [coal('green_sap', 1)] }),
  mob({ id: 'night_deer', name: 'night deer', level: 12, social: 'deer', verb: 'kicks', sprite: 'stag', loot: meat, aggro: 0 }),
  mob({ id: 'gloom_wolf', name: 'gloom wolf', level: 16, social: 'wolf', verb: 'bites', sprite: 'wolf', loot: [coal('hill_pelt', 0.4)] }),
  mob({ id: 'house_sentry', name: 'house sentry', level: 18, social: 'bandit', verb: 'cuts', sprite: 'bandit', loot: [coal('hill_token', 0.35)] }),
  mob({ id: 'shadow_spider', name: 'shadow spider', level: 20, social: 'spider', verb: 'bites', sprite: 'spider', loot: [coal('green_sap', 0.3)] }),
  mob({ id: 'vexis', name: 'Vexis of House Sable', level: 24, named: true, mult: 2.2, verb: 'cuts', sprite: 'leader', loot: [coal('hill_token', 1)] }),
  mob({ id: 'fen_toad', name: 'fen toad', level: 1, social: 'toad', verb: 'bites', sprite: 'beetle', loot: meat, aggro: 0 }),
  mob({ id: 'fen_rat', name: 'fen rat', level: 1, social: 'rat', verb: 'nips', sprite: 'rat', loot: meat, aggro: 0 }),
  mob({ id: 'bog_hare', name: 'bog hare', level: 2, social: 'hare', verb: 'kicks', sprite: 'hare', loot: meat, aggro: 0 }),
  mob({ id: 'fen_leech', name: 'fen leech', level: 4, social: 'leech', verb: 'bites', sprite: 'spider', loot: [coal('green_sap', 0.3)] }),
  mob({ id: 'mire_wolf', name: 'mire wolf', level: 8, social: 'wolf', verb: 'bites', sprite: 'wolf', loot: [coal('green_pelt', 0.35)] }),
  mob({ id: 'fen_reaver', name: 'fen reaver', level: 12, social: 'troll', verb: 'clubs', sprite: 'ogre', loot: [coal('tusk_chip', 0.4)] }),
  mob({ id: 'bog_lurker', name: 'bog lurker', level: 16, social: 'troll', verb: 'clubs', sprite: 'ogre_brute', scale: 1.1, loot: [coal('tusk_chip', 0.5)] }),
  mob({ id: 'miregullet', name: 'Miregullet', level: 18, named: true, rare: true, mult: 2.4, verb: 'bites', sprite: 'bear', scale: 1.3, loot: [coal('stringy_meat', 1), coal('tusk_chip', 1)] }),
];

const npcRows = [
  ['veyra', 'Speaker Veyra Nocturne', 'speaker of the council', 'veyra', 'dark_elf'],
  ['nyx', 'Nyx Vire', 'wizard trainer', 'nyx', 'dark_elf'],
  ['quill', 'Quill Sable', 'rogue trainer', 'quill', 'dark_elf'],
  ['cala', 'Cala Nocturne', 'cleric trainer', 'cala', 'dark_elf'],
  ['whisper', 'Whisper Vire', 'enchanter trainer', 'whisper', 'dark_elf'],
  ['kael', 'Kael Dusk', 'warrior trainer', 'kael', 'dark_elf'],
  ['vell', 'Vell Lantern', 'provisioner', 'vell', 'dark_elf'],
  ['bog', 'Bog', 'mercenary trainer', 'bog', 'troll'],
  ['yawk', 'Yawk', 'mercenary trainer', 'yawk', 'troll'],
  ['gruk', 'Gruk', 'warrior trainer', 'gruk', 'troll'],
  ['mudd', 'Mudd', 'shaman trainer', 'mudd', 'troll'],
  ['ragg', 'Ragg', 'berserker trainer', 'ragg', 'troll'],
  ['snik', 'Snik', 'rogue trainer', 'snik', 'troll'],
  ['gnat', 'Gnat', 'camp provisioner', 'gnat', 'troll'],
  ['gul', 'Chief Gul', 'chief of Rotmaw', 'gul', 'troll'],
  ['brann', 'Brann Kharn', 'delver of Kharn Dolum', 'brann', 'dwarf'],
].map(([id, name, title, dialogue, race]) => ({ id, name, title, dialogue, race }));

function quest(id, name, giver, description, objective, need, killId, rewardCopper, rewardXp) {
  return { id, name, giver, description, objective, itemId: '', need, killId, rewardCopper, rewardXp, reward: `${rewardCopper} copper and ${rewardXp} experience` };
}

const quests = [
  quest('dusk_hares', 'Hares at the gate', 'Speaker Veyra Nocturne', 'Dusk hares nose the north gate of Illindral. Veyra wants eight of them moved off.', 'Dusk hares', 8, 'dusk_hare', 12, 40),
  quest('silkmaw', 'Silkmaw', 'Speaker Veyra Nocturne', 'Silkmaw nests just north of the gate and stays down longer than the other spiders. Veyra wants it met.', 'Silkmaw', 1, 'silkmaw', 40, 120),
  quest('fen_toads', 'Toads at Rotmaw', 'Chief Gul', 'Fen toads sit on the south road out of Rotmaw. Gul wants eight of them cleared.', 'Fen toads', 8, 'fen_toad', 12, 40),
  quest('miregullet', 'Miregullet', 'Chief Gul', 'Miregullet keeps a pool in the deep fen and does not come back quickly. Gul wants it met.', 'Miregullet', 1, 'miregullet', 80, 200),
  quest('rune_wight', 'The Rune Wight', 'Brann Kharn', 'The Rune Wight walks the north of Kharn Dolum. Brann wants the carving left alone and the wight met.', 'The Rune Wight', 1, 'rune_wight', 120, 320),
];

const say = (text, choices) => ({ text, choices });
const close = { label: 'Another time.', action: 'close' };
const drills = (who, what) => say(`${who}. ${what} You buy them. The list says Requires level N until you are that old. Leveling does not hand them over.`, [
  { label: 'Show me the drills.', action: 'merchant' },
  close,
]);

const dialogue = {
  veyra: {
    start: say('Speaker Veyra Nocturne. Illindral is not a queen\'s city. The noble Houses sit a council, and I speak for the sitting. Nocturne, Vire, and Sable keep the old names. North of the gate the work is young: hares, moths, then Silkmaw. Drills are bought in the Houses. Nothing arrives because you grew. The east quarter is trolls. We hire them. We do not crown them.', [
      { label: 'I will clear the hares.', action: 'acceptQuest', quest: 'dusk_hares' },
      { label: 'The hares are done.', action: 'turnIn', quest: 'dusk_hares' },
      { label: 'I will look for Silkmaw.', action: 'acceptQuest', quest: 'silkmaw' },
      { label: 'Silkmaw is met.', action: 'turnIn', quest: 'silkmaw' },
      { label: 'Bind me here.', action: 'bind' },
      close,
    ]),
  },
  nyx: { start: drills('Nyx Vire. Wizard.', 'A staff and a pool of mana. The same pages Eldenmoor teaches, bought here if you are a dark elf and a wizard.') },
  quill: { start: drills('Quill Sable. Rogue.', 'Sneak, a knife, a step aside. Bought, not gifted. Through level fifty.') },
  cala: { start: drills('Cala Nocturne. Cleric.', 'A quiet mend and a harder word for bones. You buy the pages.') },
  whisper: { start: drills('Whisper Vire. Enchanter.', 'A hush, a slow, and a voice that borrows a foe. The level on the line is the lock.') },
  kael: { start: drills('Kael Dusk. Warrior.', 'A blade, a kick, a heavy swing. Dark elves buy them here.') },
  vell: {
    start: say('Vell Lantern. Rations, bandages, and the charts of Vaelmoor. Illindral, the night gate, the dark lands, Kharn Dolum, the fens, and the roads back toward Eldenmoor.', [
      { label: 'Show me your goods.', action: 'merchant' },
      { label: 'Bind me to this court.', action: 'bind' },
      close,
    ]),
  },
  bog: { start: drills('Bog. Warrior, for trolls who take the quarter\'s coin.', 'The axe drills. A dark elf does not buy them from me.') },
  yawk: { start: drills('Yawk. Rogue, in the mercenary quarter.', 'Knives. Bought. The road west of here is Rotmaw if you want the fen instead of the street.') },
  gruk: { start: drills('Gruk. Warrior.', 'The same axe drills, sold at the Rotmaw fire.') },
  mudd: { start: drills('Mudd. Shaman.', 'A slow, a mend, and a burn that stays. Mana. You buy the rites.') },
  ragg: { start: drills('Ragg. Berserker.', 'Rage from the blows you land. Two hatchets. Bought, not gifted.') },
  snik: { start: drills('Snik. Rogue.', 'Sneak and a knife. The fen does not hand them to you.') },
  gnat: {
    start: say('Gnat. Rations, bandages, and the charts of Rotmaw and the fens. Illindral is west, if you want a street.', [
      { label: 'Show me your goods.', action: 'merchant' },
      { label: 'Bind me to this fire.', action: 'bind' },
      close,
    ]),
  },
  gul: {
    start: say('Chief Gul. Rotmaw is a camp, not a city. The fen is ours to hunt. Illindral hires us and does not rule the fire. West is their troll quarter. North climbs into the dark elf woods. Toads at the gate. Miregullet in the deep water, and it stays down a long while. Drills are bought in the pits.', [
      { label: 'I will clear the toads.', action: 'acceptQuest', quest: 'fen_toads' },
      { label: 'The toads are done.', action: 'turnIn', quest: 'fen_toads' },
      { label: 'I will look for Miregullet.', action: 'acceptQuest', quest: 'miregullet' },
      { label: 'Miregullet is met.', action: 'turnIn', quest: 'miregullet' },
      { label: 'Bind me here.', action: 'bind' },
      close,
    ]),
  },
  brann: {
    start: say('Brann Kharn. I am what is left of the fourth clan that can still read. Brightforge, Ashdeep, and Veilspire kept their doors. The Kharn did not. Dark elves drove us out, with trolls behind them. The stones name what sleeps under Morzul: a dragon-serpent older than the gods. The ferry from Saltmere and from Eldenmoor can take you across the Sundering Sea. The vault under the city is still sealed. The Rune Wight walks the deep of this hold. Torvak Stoneking is rarer still.', [
      { label: 'I will meet the Rune Wight.', action: 'acceptQuest', quest: 'rune_wight' },
      { label: 'The Rune Wight is met.', action: 'turnIn', quest: 'rune_wight' },
      { label: 'Bind me in the yard.', action: 'bind' },
      close,
    ]),
  },
};

const chart = (id, price) => ({ itemId: id, price });
const basics = [
  { itemId: 'trail_ration', price: 1 },
  { itemId: 'wool_bandage', price: 4 },
];

const vendors = [
  { npcId: 'nyx', title: 'Violet Pages', copyFrom: 'maeriel', races: ['dark_elf'], stock: [] },
  { npcId: 'quill', title: 'Sable Drills', copyFrom: 'sable', races: ['dark_elf'], stock: [] },
  { npcId: 'cala', title: 'Quiet Pages', copyFrom: 'selne', races: ['dark_elf'], stock: [] },
  { npcId: 'whisper', title: 'Hush Pages', copyFrom: 'miris', races: ['dark_elf'], stock: [] },
  { npcId: 'kael', title: 'Dusk Drills', copyFrom: 'eirik', races: ['dark_elf'], stock: [] },
  { npcId: 'bog', title: 'Quarter Axes', copyFrom: 'eirik', races: ['troll'], stock: [] },
  { npcId: 'yawk', title: 'Quarter Knives', copyFrom: 'sable', races: ['troll'], stock: [] },
  { npcId: 'gruk', title: 'Fen Axes', copyFrom: 'eirik', races: ['troll'], stock: [] },
  { npcId: 'mudd', title: 'Fen Rites', copyFrom: 'torunn', races: ['troll'], stock: [] },
  { npcId: 'ragg', title: 'Fen Rage', copyFrom: 'hroth', races: ['troll'], stock: [] },
  { npcId: 'snik', title: 'Fen Knives', copyFrom: 'sable', races: ['troll'], stock: [] },
  {
    npcId: 'vell',
    title: 'Night Stores',
    stock: [
      ...basics,
      chart('chart_illindral', 40),
      chart('chart_night_gate', 45),
      chart('chart_dark_lands', 50),
      chart('chart_kharn_dolum', 70),
      chart('chart_gloomreach', 55),
    ],
  },
  {
    npcId: 'gnat',
    title: 'Rot Stores',
    stock: [
      ...basics,
      chart('chart_rotmaw', 40),
      chart('chart_gloomreach', 45),
      chart('chart_illindral', 50),
      chart('chart_dark_lands', 55),
    ],
  },
];

const maps = [
  { id: 'waystation', name: 'the Waystation', blurb: 'The safe yard on the north edge of Eldenmoor.' },
  { id: 'elden_outskirts', name: 'Eldenmoor Outskirts', blurb: 'The grass between Eldenmoor and Mistwood Road.' },
  { id: 'mistwood', name: 'Mistwood Road', blurb: 'The pine track from the outskirts to the Ashen Fields.' },
  { id: 'ashen_fields', name: 'the Ashen Fields', blurb: 'Ash between Mistwood, Kharn Dolum, and the Dark Elf Lands.' },
  { id: 'kharn_dolum', name: 'Kharn Dolum', blurb: 'The broken hold of the Kharn, the lost fourth dwarf clan.' },
  { id: 'broken_hold', name: 'the Broken Hold', blurb: 'The safe yard at the south gate of Kharn Dolum.' },
  { id: 'dark_lands', name: 'the Dark Elf Lands', blurb: 'The night country between Illindral, the ash, and the fens.' },
  { id: 'illindral', name: 'Illindral', blurb: 'The dark elf city. The ink stops at the wall.' },
  { id: 'night_gate', name: 'the Night Gate', blurb: 'The country outside Illindral\'s north gate.' },
  { id: 'gloomreach', name: 'Gloomreach Fens', blurb: 'The troll fens. Rotmaw keeps a fire on the west side.' },
  { id: 'rotmaw', name: 'Rotmaw', blurb: 'The troll camp. The ink stops at the palisade.' },
];

const items = maps.map((row) => ({
  id: `chart_${row.id}`,
  name: `chart of ${row.name}`,
  kind: 'chart',
  chart: row.id,
  value: 20,
  weight: 0.1,
  stack: 1,
  blurb: `Ink of ${row.name}. ${row.blurb}`,
  effects: `Adds ${row.name} to your map case.`,
}));

write('src/content/phase4-mobs.json', mobs);
write('src/content/phase4-npcs.json', npcRows);
write('src/content/phase4-quests.json', quests);
write('src/content/phase4-dialogue.json', dialogue);
write('src/content/phase4-maps.json', maps);
write('src/content/phase4-vendors.json', vendors);
write('src/content/phase4-items.json', items);

const roster = read('src/content/roster.json');
const dark = roster.races.find((race) => race.id === 'dark_elf');
const troll = roster.races.find((race) => race.id === 'troll');
const darkHome = feet(HOMES.dark_elf.tx, HOMES.dark_elf.ty);
const trollHome = feet(HOMES.troll.tx, HOMES.troll.ty);
Object.assign(dark, {
  playable: true,
  blurb: 'Illindral\'s own. Dusky, sharp-eared, and violet at the brow.',
  homeZone: 'illindral',
  homeX: darkHome.x,
  homeY: darkHome.y,
  scale: 1.06,
});
Object.assign(troll, {
  playable: true,
  blurb: 'Rotmaw\'s own. Big, hunched, and hard to mistake for anything polite.',
  homeZone: 'gloomreach',
  homeX: trollHome.x,
  homeY: trollHome.y,
  scale: 1.32,
});
const allow = {
  wizard: ['dark_elf'],
  rogue: ['dark_elf', 'troll'],
  cleric: ['dark_elf'],
  enchanter: ['dark_elf'],
  warrior: ['dark_elf', 'troll'],
  shaman: ['troll'],
  berserker: ['troll'],
};
for (const [classId, races] of Object.entries(allow)) {
  const row = roster.classes.find((entry) => entry.id === classId);
  for (const raceId of races) if (row && !row.races.includes(raceId)) row.races.push(raceId);
}
write('src/content/roster.json', roster);
console.log(`phase4 mobs ${mobs.length} npcs ${npcRows.length} dark ${darkHome.x},${darkHome.y} troll ${trollHome.x},${trollHome.y}`);
