/**
 * Vescara content: Zasarizians, scale armor, ferries, Morzul, Vaelen.
 * Idempotent. Run: node tools/phase5-content.mjs
 */
import { readFileSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { feet } from './canon-map.mjs';
import { HOMES } from './phase5-map.mjs';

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
  mob({ id: 'dust_lizard', name: 'dust lizard', level: 1, social: 'lizard', verb: 'nips', sprite: 'beetle', loot: meat, aggro: 0, speed: 42 }),
  mob({ id: 'scrub_hare', name: 'scrub hare', level: 2, social: 'hare', verb: 'kicks', sprite: 'hare', loot: meat, aggro: 0, speed: 48 }),
  mob({ id: 'scale_newt', name: 'scale newt', level: 3, social: 'lizard', verb: 'nips', sprite: 'beetle', loot: [coal('green_sap', 0.25)], aggro: 0 }),
  mob({ id: 'thorn_beetle', name: 'thorn beetle', level: 4, social: 'beetle', verb: 'nips', sprite: 'beetle', loot: [coal('cinder_chip', 0.3)] }),
  mob({ id: 'bone_jackal', name: 'bone jackal', level: 5, social: 'jackal', verb: 'bites', sprite: 'fox', loot: [coal('stringy_meat', 0.4)] }),
  mob({ id: 'scrub_wolf', name: 'scrub wolf', level: 7, social: 'wolf', verb: 'bites', sprite: 'wolf', loot: [coal('green_pelt', 0.35)] }),
  mob({ id: 'dust_boar', name: 'dust boar', level: 9, social: 'boar', verb: 'gores', sprite: 'boar', loot: meat }),
  mob({ id: 'scale_scout', name: 'scale scout', level: 11, social: 'bandit', verb: 'cuts', sprite: 'bandit', loot: [coal('hill_token', 0.3)] }),
  mob({ id: 'ridge_stag', name: 'ridge stag', level: 8, social: 'deer', verb: 'kicks', sprite: 'stag', loot: meat, aggro: 0 }),
  mob({ id: 'scale_elk', name: 'scale elk', level: 10, social: 'deer', verb: 'kicks', sprite: 'stag', loot: meat, aggro: 0 }),
  mob({ id: 'ridge_jackal', name: 'ridge jackal', level: 12, social: 'jackal', verb: 'bites', sprite: 'wolf', loot: [coal('green_pelt', 0.35)] }),
  mob({ id: 'warband_scout', name: 'warband scout', level: 14, social: 'bandit', verb: 'cuts', sprite: 'bandit', loot: [coal('hill_token', 0.3)] }),
  mob({ id: 'scrub_serpent', name: 'scrub serpent', level: 16, social: 'serpent', verb: 'bites', sprite: 'spider', loot: [coal('green_sap', 0.4)] }),
  mob({ id: 'ridge_reaver', name: 'ridge reaver', level: 18, social: 'bandit', verb: 'cuts', sprite: 'bandit', loot: [coal('hill_token', 0.35)] }),
  mob({ id: 'scalemaw', name: 'Scalemaw', level: 16, named: true, mult: 2.2, verb: 'bites', sprite: 'spider', scale: 1.3, loot: [coal('green_sap', 1), coal('stringy_meat', 1)] }),
  mob({ id: 'harbor_crab', name: 'harbor crab', level: 16, social: 'crab', verb: 'nips', sprite: 'beetle', loot: meat, aggro: 0 }),
  mob({ id: 'salt_beetle', name: 'salt beetle', level: 18, social: 'beetle', verb: 'nips', sprite: 'beetle', loot: [coal('cinder_chip', 0.3)], aggro: 0 }),
  mob({ id: 'dock_wolf', name: 'dock wolf', level: 22, social: 'wolf', verb: 'bites', sprite: 'wolf', loot: [coal('hill_pelt', 0.4)] }),
  mob({ id: 'landing_corsair', name: 'landing corsair', level: 24, social: 'bandit', verb: 'cuts', sprite: 'bandit', loot: [coal('hill_token', 0.35)] }),
  mob({ id: 'captain_veth', name: 'Captain Veth', level: 26, named: true, mult: 2.2, verb: 'cuts', sprite: 'leader', loot: [coal('hill_token', 1)] }),
  mob({ id: 'ash_stag', name: 'ash stag', level: 24, social: 'deer', verb: 'kicks', sprite: 'stag', loot: meat, aggro: 0 }),
  mob({ id: 'cinder_fox', name: 'cinder fox', level: 26, social: 'fox', verb: 'nips', sprite: 'fox', loot: [coal('green_sap', 0.3)], aggro: 0 }),
  mob({ id: 'march_wraith', name: 'march wraith', level: 32, social: 'wraith', verb: 'cuts', sprite: 'cultist', loot: [coal('cult_token', 0.35)] }),
  mob({ id: 'shade_hound', name: 'shade hound', level: 36, social: 'hound', verb: 'bites', sprite: 'wolf', loot: [coal('hill_pelt', 0.4)] }),
  mob({ id: 'pale_cantor', name: 'The Pale Cantor', level: 38, named: true, mult: 2.3, verb: 'cuts', sprite: 'witch', loot: [coal('cult_token', 1)] }),
  mob({ id: 'crypt_moth', name: 'crypt moth', level: 36, social: 'moth', verb: 'flutters', sprite: 'beetle', loot: [coal('green_sap', 0.25)], aggro: 0 }),
  mob({ id: 'grave_beetle', name: 'grave beetle', level: 40, social: 'beetle', verb: 'nips', sprite: 'beetle', loot: [coal('tusk_chip', 0.35)], aggro: 0 }),
  mob({ id: 'seal_wight', name: 'seal wight', level: 44, social: 'bones', verb: 'claws', sprite: 'cultist', loot: [coal('cult_token', 0.4)] }),
  mob({ id: 'shadow_knight', name: 'shadow knight', level: 48, social: 'knight', verb: 'cuts', sprite: 'leader', loot: [coal('cult_token', 0.45)] }),
  mob({ id: 'seal_warden', name: 'The Seal Warden', level: 46, named: true, mult: 2.3, verb: 'clubs', sprite: 'leader', scale: 1.1, loot: [coal('cult_token', 1)] }),
  mob({ id: 'vaelen', name: 'King Vaelen the Undying', level: 50, named: true, rare: true, mult: 2.8, verb: 'cuts', sprite: 'leader', scale: 1.35, loot: [coal('cult_token', 1), coal('tusk_chip', 1)] }),
];

const npcRows = [
  ['vessk', 'Chieftain Vessk', 'chieftain of Zasar', 'vessk', 'zasarizian'],
  ['sszar', 'Sszar', 'warrior trainer', 'sszar', 'zasarizian'],
  ['rassk', 'Rassk', 'berserker trainer', 'rassk', 'zasarizian'],
  ['issha', 'Issha', 'shaman trainer', 'issha', 'zasarizian'],
  ['caliss', 'Caliss', 'cleric trainer', 'caliss', 'zasarizian'],
  ['syla', 'Syla Thornscale', 'warden trainer', 'syla', 'zasarizian'],
  ['kesh', 'Kesh', 'provisioner', 'kesh', 'zasarizian'],
  ['skarn', 'Skarn', 'scale armorer', 'skarn', 'zasarizian'],
  ['isk', 'Captain Isk', 'harbormaster', 'isk', 'zasarizian'],
  ['brask', 'Brask', 'harbor provisioner', 'brask', 'zasarizian'],
  ['cinder', 'Cinder', 'keeper of the rest', 'cinder', 'zasarizian'],
  ['vel', 'Archivist Vel', 'reader of the stones', 'vel', 'zasarizian'],
  ['nim', 'Nim', 'camp provisioner', 'nim', 'zasarizian'],
].map(([id, name, title, dialogue, race]) => ({ id, name, title, dialogue, race }));

function quest(id, name, giver, description, objective, need, killId, rewardCopper, rewardXp) {
  return { id, name, giver, description, objective, itemId: '', need, killId, rewardCopper, rewardXp, reward: `${rewardCopper} copper and ${rewardXp} experience` };
}

const quests = [
  quest('dust_lizards', 'Lizards at the gate', 'Chieftain Vessk', 'Dust lizards nose the north gate of Zasar. Vessk wants eight of them moved off.', 'Dust lizards', 8, 'dust_lizard', 12, 40),
  quest('scalemaw', 'Scalemaw', 'Chieftain Vessk', 'Scalemaw dens in the Scalebreak and stays down longer than the other serpents. Vessk wants it met.', 'Scalemaw', 1, 'scalemaw', 50, 140),
  quest('vaelen', 'The Shadow King', 'Archivist Vel', 'King Vaelen the Undying sits the throne of Morzul. He is not the sleeper under the vault. Vel wants him met, and the seal left shut.', 'King Vaelen the Undying', 1, 'vaelen', 400, 1200),
];

const say = (text, choices) => ({ text, choices });
const close = { label: 'Another time.', action: 'close' };
const drills = (who, what) => say(`${who}. ${what} You buy them. The list says Requires level N until you are that old. Leveling does not hand them over.`, [
  { label: 'Show me the drills.', action: 'merchant' },
  close,
]);

const dialogue = {
  vessk: {
    start: say('Chieftain Vessk. Zasar is the circle of the Zasarizians. We are scale, and we are not the Shadow King\'s. North of the gate the work is young: dust lizards, scrub hares, then the Scalebreak. Drills are bought in the halls. Scale armor is Skarn\'s forge, and he does not sell it to outsiders. The ferry east is Sunder Landing, if the sea is your road. Morzul is further, and it is not a neighbor.', [
      { label: 'I will clear the lizards.', action: 'acceptQuest', quest: 'dust_lizards' },
      { label: 'The lizards are done.', action: 'turnIn', quest: 'dust_lizards' },
      { label: 'I will look for Scalemaw.', action: 'acceptQuest', quest: 'scalemaw' },
      { label: 'Scalemaw is met.', action: 'turnIn', quest: 'scalemaw' },
      { label: 'Bind me here.', action: 'bind' },
      close,
    ]),
  },
  sszar: { start: drills('Sszar. Warrior.', 'An axe, a kick, a heavy swing. Zasarizians buy them here.') },
  rassk: { start: drills('Rassk. Berserker.', 'Rage from the blows you land. Two hatchets. Bought, not gifted.') },
  issha: { start: drills('Issha. Shaman.', 'A slow, a mend, and a burn that stays. Mana. You buy the rites.') },
  caliss: { start: drills('Caliss. Cleric.', 'A quiet mend and a harder word for bones. The pages are for sale.') },
  syla: { start: drills('Syla Thornscale. Warden.', 'A staff or fists, a wolf, a light mend. The level on the line is the lock.') },
  kesh: {
    start: say('Kesh. Rations, bandages, and the charts of Zasar, the Scalebreak, the landing, the march, and Morzul.', [
      { label: 'Show me your goods.', action: 'merchant' },
      { label: 'Bind me to this circle.', action: 'bind' },
      close,
    ]),
  },
  skarn: {
    start: say('Skarn. I forge scale. Plate-thick, and ours. Warriors and berserkers can wear it. I do not sell it off the island, and I do not sell it to a people who did not hatch here.', [
      { label: 'Show me the scale.', action: 'merchant' },
      close,
    ]),
  },
  isk: {
    start: say('Captain Isk. Two ships. North pier, Saltmere, on the south coast of Maerthun. Southwest pier, Eldenmoor, on Vaelmoor. Both come back to the pier they left. I charter farther, to Valdoria and Canipure, for coin. Not to Morzul. That road is the march. The west road is the Scalebreak. South of the fort is the Dread March.', [
      { label: 'Charter a boat.', action: 'charter' },
      { label: 'Bind me in the fort.', action: 'bind' },
      close,
    ]),
  },
  brask: {
    start: say('Brask. Rations, bandages, and the charts of the landing and the roads inland. Isk has the ships. I have the counter.', [
      { label: 'Show me your goods.', action: 'merchant' },
      { label: 'Bind me here.', action: 'bind' },
      close,
    ]),
  },
  cinder: {
    start: say('Cinder. This fire is Cinder Rest, the one safe yard on the Dread March. North returns to Sunder Landing. South is Morzul. The Pale Cantor walks the ash and stays down a long while. Sit if you mean to wake here.', [
      { label: 'Bind me to this fire.', action: 'bind' },
      close,
    ]),
  },
  vel: {
    start: say('Archivist Vel. I read what the Kharn already feared. Under Morzul a dragon-serpent older than the gods sleeps, bound, not dead. King Vaelen the Undying sits the throne above that seal. He is the Shadow King. He is not the sleeper. The vault has no door a sword can open. Meet him if you must. Leave the chasm shut.', [
      { label: 'I will meet Vaelen.', action: 'acceptQuest', quest: 'vaelen' },
      { label: 'Vaelen is met.', action: 'turnIn', quest: 'vaelen' },
      { label: 'Bind me in the camp.', action: 'bind' },
      close,
    ]),
  },
  nim: {
    start: say('Nim. Rations and the Morzul chart. The camp is as far as bread goes. The throne is north, and the seal is east of that road.', [
      { label: 'Show me your goods.', action: 'merchant' },
      close,
    ]),
  },
};

const chart = (id, price) => ({ itemId: id, price });
const basics = [
  { itemId: 'trail_ration', price: 1 },
  { itemId: 'wool_bandage', price: 4 },
];

const slotName = { head: 'helm', chest: 'hauberk', hands: 'gauntlets', legs: 'leggings', feet: 'boots' };
const rank = { 1: 'pitted', 2: 'riveted', 3: 'bright', 4: 'royal' };
const wearers = ['warrior', 'berserker'];
const plate = read('src/content/armor.json').filter((item) => item.armorType === 'plate' && slotName[item.slot]);
const scale = plate.map((item) => ({
  id: `scale_t${item.tier}_${item.slot}`,
  name: `${rank[item.tier] ?? 'worked'} scale ${slotName[item.slot]}`,
  kind: 'armor',
  armorType: 'scale',
  tier: item.tier,
  slot: item.slot,
  ac: item.ac,
  weight: item.weight,
  value: item.value,
  stack: 1,
  wearers,
  craftedBy: 'zasarizian',
  blurb: `${rank[item.tier] ?? 'Worked'} scale ${slotName[item.slot]}. Overlapping bronze scales, as thick as plate. Forged in Zasar.`,
  effects: `Scale armor, worn on the ${item.slot}.`,
}));

const maps = [
  { id: 'zasar', name: 'Zasar', blurb: 'The Zasarizian circle. The ink stops at the wall.' },
  { id: 'tribal_lands', name: 'the Tribal Lands', blurb: 'The scrub outside Zasar\'s north gate.' },
  { id: 'scalebreak', name: 'the Scalebreak', blurb: 'The hunting ridges between Zasar and the sea.' },
  { id: 'sunder_landing', name: 'Sunder Landing', blurb: 'The fortified port. Ferries to Saltmere and Eldenmoor.' },
  { id: 'sunder_fort', name: 'the Landing Fort', blurb: 'The safe yard of Sunder Landing.' },
  { id: 'dread_march', name: 'the Dread March', blurb: 'The ash road from the landing to Morzul.' },
  { id: 'cinder_rest', name: 'Cinder Rest', blurb: 'The safe fire on the Dread March.' },
  { id: 'morzul', name: 'Morzul', blurb: 'City of the Shadow King. The throne is north. The vault is sealed.' },
  { id: 'morzul_camp', name: 'the Morzul camp', blurb: 'The safe yard under the walls of Morzul.' },
];

const items = [
  ...scale,
  ...maps.map((row) => ({
    id: `chart_${row.id}`,
    name: `chart of ${row.name}`,
    kind: 'chart',
    chart: row.id,
    value: 20,
    weight: 0.1,
    stack: 1,
    blurb: `Ink of ${row.name}. ${row.blurb}`,
    effects: `Adds ${row.name} to your map case.`,
  })),
];

const vendors = [
  { npcId: 'sszar', title: 'Scale Drills', copyFrom: 'eirik', races: ['zasarizian'], stock: [] },
  { npcId: 'rassk', title: 'Rage Drills', copyFrom: 'hroth', races: ['zasarizian'], stock: [] },
  { npcId: 'issha', title: 'Circle Rites', copyFrom: 'torunn', races: ['zasarizian'], stock: [] },
  { npcId: 'caliss', title: 'Amber Pages', copyFrom: 'selne', races: ['zasarizian'], stock: [] },
  { npcId: 'syla', title: 'Thorn Drills', copyFrom: 'burr', races: ['zasarizian'], stock: [] },
  {
    npcId: 'skarn',
    title: 'Scale Forge',
    races: ['zasarizian'],
    stock: scale.map((item) => ({ itemId: item.id, price: item.value })),
  },
  {
    npcId: 'kesh',
    title: 'Circle Stores',
    stock: [
      ...basics,
      chart('chart_zasar', 40),
      chart('chart_tribal_lands', 40),
      chart('chart_scalebreak', 50),
      chart('chart_sunder_landing', 55),
      chart('chart_dread_march', 65),
      chart('chart_morzul', 80),
    ],
  },
  {
    npcId: 'brask',
    title: 'Harbor Stores',
    stock: [
      ...basics,
      chart('chart_sunder_landing', 45),
      chart('chart_sunder_fort', 40),
      chart('chart_scalebreak', 50),
      chart('chart_dread_march', 60),
    ],
  },
  {
    npcId: 'nim',
    title: 'Camp Stores',
    stock: [...basics, chart('chart_morzul', 70), chart('chart_morzul_camp', 40), chart('chart_dread_march', 55)],
  },
];

write('src/content/phase5-mobs.json', mobs);
write('src/content/phase5-npcs.json', npcRows);
write('src/content/phase5-quests.json', quests);
write('src/content/phase5-dialogue.json', dialogue);
write('src/content/phase5-maps.json', maps);
write('src/content/phase5-vendors.json', vendors);
write('src/content/phase5-items.json', items);

const roster = read('src/content/roster.json');
const home = feet(HOMES.zasarizian.tx, HOMES.zasarizian.ty);
const race = {
  id: 'zasarizian',
  name: 'Zasarizian',
  playable: true,
  blurb: 'Zasar\'s own. Scaled, crested, and tailed. Hard to mistake on a small screen.',
  homeZone: 'zasar',
  homeX: home.x,
  homeY: home.y,
  mods: { str: 2, sta: 1, agi: 1, dex: 0, wis: 1, int: -1, cha: -2 },
  scale: 1.15,
};
const existing = roster.races.find((entry) => entry.id === 'zasarizian');
if (existing) Object.assign(existing, race);
else roster.races.push(race);
for (const classId of ['warrior', 'berserker', 'shaman', 'cleric', 'warden']) {
  const row = roster.classes.find((entry) => entry.id === classId);
  if (row && !row.races.includes('zasarizian')) row.races.push('zasarizian');
}
write('src/content/roster.json', roster);

const rules = read('src/content/armor-rules.json');
rules.scale.stocked = true;
write('src/content/armor-rules.json', rules);
console.log(`phase5 mobs ${mobs.length} scale ${scale.length} home ${home.x},${home.y}`);
