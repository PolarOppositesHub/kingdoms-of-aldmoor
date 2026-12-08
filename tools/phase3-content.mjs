/**
 * Southern Maerthun content: Darkbrune, Mistbrune, the Deeproad,
 * Bramblebrook halflings, Saltmere, and the Zorvath badlands.
 * Idempotent. Run: node tools/phase3-content.mjs
 */
import { readFileSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { feet } from './canon-map.mjs';
import { HOMES } from './phase3-map.mjs';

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
  mob({ id: 'snow_rat', name: 'snow rat', level: 1, social: 'rat', verb: 'nips', sprite: 'rat', loot: meat, aggro: 0, speed: 46 }),
  mob({ id: 'gate_rat', name: 'hedge rat', level: 1, social: 'rat', verb: 'nips', sprite: 'rat', loot: meat, aggro: 0, speed: 46 }),
  mob({ id: 'brook_rat', name: 'brook rat', level: 1, social: 'rat', verb: 'nips', sprite: 'rat', loot: meat, aggro: 0, speed: 44 }),
  mob({ id: 'gate_beetle', name: 'gate beetle', level: 2, social: 'beetle', verb: 'nips', sprite: 'beetle', loot: [coal('green_sap', 0.4)] }),
  mob({ id: 'brook_beetle', name: 'row beetle', level: 2, social: 'beetle', verb: 'nips', sprite: 'beetle', loot: [coal('green_sap', 0.4)] }),
  mob({ id: 'gate_spider', name: 'hedge spider', level: 3, social: 'spider', verb: 'bites', sprite: 'spider', loot: [coal('green_sap', 0.35)] }),
  mob({ id: 'brook_spider', name: 'brook spider', level: 4, social: 'spider', verb: 'bites', sprite: 'spider', loot: [coal('green_sap', 0.35)] }),
  mob({ id: 'brook_hare', name: 'brook hare', level: 1, social: 'hare', verb: 'kicks', sprite: 'hare', loot: meat, aggro: 0, speed: 48 }),
  mob({ id: 'field_deer', name: 'field deer', level: 12, social: 'deer', verb: 'kicks', sprite: 'stag', loot: meat, aggro: 0, speed: 56 }),
  mob({ id: 'pine_deer', name: 'pine deer', level: 16, social: 'deer', verb: 'kicks', sprite: 'stag', loot: meat, aggro: 0, speed: 56 }),
  mob({ id: 'mist_deer', name: 'mist deer', level: 22, social: 'deer', verb: 'kicks', sprite: 'stag', loot: meat, aggro: 0, speed: 54 }),
  mob({ id: 'coast_deer', name: 'coast deer', level: 22, social: 'deer', verb: 'kicks', sprite: 'stag', loot: meat, aggro: 0, speed: 54 }),
  mob({ id: 'hill_deer', name: 'hill deer', level: 18, social: 'deer', verb: 'kicks', sprite: 'stag', loot: meat, aggro: 0, speed: 54 }),
  mob({ id: 'moor_deer', name: 'moor deer', level: 31, social: 'deer', verb: 'kicks', sprite: 'stag', loot: [coal('stringy_meat', 0.4), coal('cinder_chip', 0.2)], aggro: 0, speed: 54 }),
  mob({ id: 'vale_ram', name: 'vale ram', level: 36, social: 'ram', verb: 'butts', sprite: 'ram', loot: meat, aggro: 0, speed: 50 }),
  mob({ id: 'spire_ram', name: 'spire ram', level: 42, social: 'ram', verb: 'butts', sprite: 'ram', loot: meat, aggro: 0, speed: 50 }),
  mob({ id: 'peak_ram', name: 'peak ram', level: 28, social: 'ram', verb: 'butts', sprite: 'ram', loot: meat, aggro: 0, speed: 50 }),
  mob({ id: 'high_ram', name: 'high ram', level: 18, social: 'ram', verb: 'butts', sprite: 'ram', loot: meat, aggro: 0, speed: 50 }),
  mob({ id: 'ash_beetle', name: 'ash beetle', level: 2, social: 'beetle', verb: 'nips', sprite: 'beetle', loot: [coal('tusk_chip', 0.35)] }),
  mob({ id: 'mine_beetle', name: 'mine beetle', level: 9, social: 'beetle', verb: 'nips', sprite: 'beetle', loot: [coal('tusk_chip', 0.45)] }),
  mob({ id: 'mine_spider', name: 'mine spider', level: 12, social: 'spider', verb: 'bites', sprite: 'spider', loot: [coal('green_sap', 0.3)] }),
  mob({ id: 'mine_rat', name: 'mine rat', level: 8, social: 'rat', verb: 'nips', sprite: 'rat', loot: meat, aggro: 0 }),
  mob({ id: 'deep_wolf', name: 'deep wolf', level: 16, social: 'wolf', verb: 'bites', sprite: 'wolf', loot: [coal('hill_pelt', 0.4)] }),
  mob({ id: 'ash_bandit', name: 'ash bandit', level: 18, social: 'bandit', verb: 'cuts', sprite: 'bandit', loot: [coal('hill_token', 0.35)] }),
  mob({ id: 'grum_ashhand', name: 'Grum Ashhand', level: 22, named: true, mult: 2.2, verb: 'clubs', sprite: 'leader', loot: [coal('hill_token', 1), coal('stringy_meat', 1)] }),
  mob({ id: 'mist_wolf', name: 'mist wolf', level: 24, social: 'wolf', verb: 'bites', sprite: 'wolf', loot: [coal('hill_pelt', 0.45)] }),
  mob({ id: 'rune_spider', name: 'rune spider', level: 26, social: 'spider', verb: 'bites', sprite: 'spider', loot: [coal('green_sap', 0.4)] }),
  mob({ id: 'mist_seer', name: 'mist seer', level: 28, social: 'cult', verb: 'cuts', sprite: 'cultist', loot: [coal('cult_token', 0.4)] }),
  mob({ id: 'vellum_rune', name: 'Vellum the Rune', level: 31, named: true, rare: true, mult: 2.4, verb: 'burns', sprite: 'witch', loot: [coal('cult_token', 1)] }),
  mob({ id: 'cavegrinder', name: 'Cavegrinder', level: 17, named: true, mult: 2.2, verb: 'clubs', sprite: 'bear', scale: 1.15, loot: [coal('tusk_chip', 1), coal('stringy_meat', 1)] }),
  mob({ id: 'brook_boar', name: 'brook boar', level: 8, social: 'boar', verb: 'gores', sprite: 'boar', loot: meat, aggro: 0 }),
  mob({ id: 'brook_wolf', name: 'brook wolf', level: 6, social: 'wolf', verb: 'bites', sprite: 'wolf', loot: [coal('green_pelt', 0.4)] }),
  mob({ id: 'brook_fox', name: 'brook fox', level: 3, social: 'fox', verb: 'nips', sprite: 'fox', loot: [coal('green_sap', 0.25)], aggro: 60 }),
  mob({ id: 'row_bandit', name: 'row bandit', level: 14, social: 'bandit', verb: 'cuts', sprite: 'bandit', loot: [coal('hill_token', 0.3)] }),
  mob({ id: 'bramblejack', name: 'Bramblejack', level: 15, named: true, mult: 2.1, verb: 'gores', sprite: 'boar', scale: 1.2, loot: [coal('stringy_meat', 1)] }),
  mob({ id: 'coast_crab', name: 'coast crab', level: 22, social: 'crab', verb: 'pinches', sprite: 'beetle', scale: 1.15, loot: meat }),
  mob({ id: 'wrecker', name: 'wrecker', level: 26, social: 'bandit', verb: 'cuts', sprite: 'bandit', loot: [coal('hill_token', 0.4)] }),
  mob({ id: 'salt_wolf', name: 'salt wolf', level: 24, social: 'wolf', verb: 'bites', sprite: 'wolf', loot: [coal('hill_pelt', 0.4)] }),
  mob({ id: 'wrecker_holt', name: 'Wrecker Holt', level: 30, named: true, mult: 2.3, verb: 'cuts', sprite: 'leader', loot: [coal('hill_token', 1)] }),
  mob({ id: 'badland_hare', name: 'badland hare', level: 8, social: 'hare', verb: 'kicks', sprite: 'hare', loot: meat, aggro: 0 }),
  mob({ id: 'badland_boar', name: 'badland boar', level: 12, social: 'boar', verb: 'gores', sprite: 'boar', loot: meat }),
  mob({ id: 'badland_wolf', name: 'badland wolf', level: 16, social: 'wolf', verb: 'bites', sprite: 'wolf', loot: [coal('tusk_chip', 0.4)] }),
  mob({ id: 'zorvath_raider', name: 'Zorvath raider', level: 20, social: 'ogre', verb: 'clubs', sprite: 'ogre', loot: [coal('tusk_chip', 0.5)] }),
  mob({ id: 'zorvath_brute', name: 'Zorvath brute', level: 24, social: 'ogre', verb: 'clubs', sprite: 'ogre_brute', scale: 1.15, loot: [coal('tusk_chip', 0.55)] }),
  mob({ id: 'zorvath', name: 'Warlord Zorvath', level: 26, named: true, rare: true, mult: 2.6, verb: 'clubs', sprite: 'ogre_brute', scale: 1.45, loot: [coal('toll_tooth', 1), coal('tusk_chip', 1)] }),
];

const npcRows = [
  ['posy', 'Mayor Posy Bramble', 'mayor of Bramblebrook', 'posy', 'halfling'],
  ['hob', 'Hob Underbough', 'warrior trainer', 'hob', 'halfling'],
  ['pip', 'Pip Quickhedge', 'rogue trainer', 'pip', 'halfling'],
  ['burr', 'Burr Greenrow', 'warden trainer', 'burr', 'halfling'],
  ['daisy', 'Daisy Millfen', 'druid trainer', 'daisy', 'halfling'],
  ['milo', 'Milo Lamplow', 'cleric trainer', 'milo', 'halfling'],
  ['berry', 'Berry Cooper', 'provisioner', 'berry', 'halfling'],
  ['maren', 'Lady Maren Saltmere', 'lady of Saltmere', 'maren', 'human'],
  ['pell', 'Captain Pell', 'harbor master', 'pell', 'human'],
  ['brom', 'King Brom Darkbrune', 'king of Ashdeep', 'brom', 'dwarf'],
  ['kell', 'Kell Ashpan', 'forge provisioner', 'kell', 'dwarf'],
  ['mistra', 'Seer Mistra', 'seer of Veilspire', 'mistra', 'dwarf'],
  ['dorr', 'Foreman Dorr', 'keeper of the Deeproad', 'dorr', 'dwarf'],
  ['rukka', 'Rukka Watch', 'Grokthul scout', 'rukka', 'ogre'],
].map(([id, name, title, dialogue, race]) => ({ id, name, title, dialogue, race }));

function quest(id, name, giver, description, objective, need, killId, rewardCopper, rewardXp) {
  return {
    id,
    name,
    giver,
    description,
    objective,
    itemId: '',
    need,
    killId,
    rewardCopper,
    rewardXp,
    reward: `${rewardCopper} copper and ${rewardXp} experience`,
  };
}

const quests = [
  quest('brook_rats', 'Rats in the rows', 'Mayor Posy Bramble', 'Brook rats are in the bean rows outside the south gate. Posy wants eight of them cleared.', 'Brook rats', 8, 'brook_rat', 12, 40),
  quest('bramblejack', 'Bramblejack', 'Mayor Posy Bramble', 'Bramblejack is the boar that tears the south fences. Posy wants it met.', 'Bramblejack', 1, 'bramblejack', 40, 120),
  quest('ash_bandits', 'Ash bandits', 'King Brom Darkbrune', 'Ash bandits work the south slope of Ashdeep. Brom wants eight of them down.', 'Ash bandits', 8, 'ash_bandit', 45, 140),
  quest('grum_ashhand', 'Grum Ashhand', 'King Brom Darkbrune', 'Grum Ashhand leads the bandits and stays down longer than the rest. Brom wants him met.', 'Grum Ashhand', 1, 'grum_ashhand', 80, 220),
  quest('wreckers', 'Wreckers on the coast', 'Lady Maren Saltmere', 'Wreckers work the south beach. Maren wants eight of them off her shore.', 'Wreckers', 8, 'wrecker', 60, 180),
  quest('wrecker_holt', 'Wrecker Holt', 'Lady Maren Saltmere', 'Wrecker Holt captains the beach camp. Maren wants the name ended. She answers to King Aldric, and the coast does too.', 'Wrecker Holt', 1, 'wrecker_holt', 100, 260),
  quest('zorvath_raiders', 'Zorvath raiders', 'Rukka Watch', 'The Zorvath clan raids the badlands. They are not Grokthul. Rukka wants eight raiders down.', 'Zorvath raiders', 8, 'zorvath_raider', 55, 170),
  quest('warlord_zorvath', 'Warlord Zorvath', 'Rukka Watch', 'Warlord Zorvath keeps the south camp. Rukka wants the warlord met. He does not come back quickly.', 'Warlord Zorvath', 1, 'zorvath', 120, 300),
];

const say = (text, choices) => ({ text, choices });
const close = { label: 'Another time.', action: 'close' };
const back = { label: 'Back.', next: 'start' };

const dialogue = {
  posy: {
    start: say('Mayor Posy Bramble. Bramblebrook is a farming town in the river valleys under Ironhollow Keep. We answer to King Aldric Valdor, the same as the keep and Saltmere. The rows outside the gate are young work: rats, spiders, then wolves. Bramblejack is the boar. Drills are bought in the burrows. Nothing arrives because you grew.', [
      { label: 'I will clear the rats.', action: 'acceptQuest', quest: 'brook_rats' },
      { label: 'The rats are done.', action: 'turnIn', quest: 'brook_rats' },
      { label: 'I will look for Bramblejack.', action: 'acceptQuest', quest: 'bramblejack' },
      { label: 'Bramblejack is met.', action: 'turnIn', quest: 'bramblejack' },
      { label: 'Bind me here.', action: 'bind' },
      close,
    ]),
  },
  hob: {
    start: say('Hob Underbough. Warrior. The axe, the kick, the heavy swing. You buy them. The list says Requires level N until you are that old. Leveling does not hand them over.', [
      { label: 'Show me the drills.', action: 'merchant' },
      close,
    ]),
  },
  pip: {
    start: say('Pip Quickhedge. Rogue. Sneak, a knife, a step aside. Bought, not gifted. Through level fifty.', [
      { label: 'Show me the drills.', action: 'merchant' },
      close,
    ]),
  },
  burr: {
    start: say('Burr Greenrow. Warden. Fists or a staff, a wolf, a light mend. You buy the drills. The level on the line is the lock.', [
      { label: 'Show me the drills.', action: 'merchant' },
      close,
    ]),
  },
  daisy: {
    start: say('Daisy Millfen. Druid. A mend, a root, a rot, and bark you wear. Nothing is learned by growing. Buy it when the level says you may.', [
      { label: 'Show me the drills.', action: 'merchant' },
      close,
    ]),
  },
  milo: {
    start: say('Milo Lamplow. Cleric. Plate and a quiet mend. The dead take it worse. The list is for sale, and it runs to fifty.', [
      { label: 'Show me the drills.', action: 'merchant' },
      close,
    ]),
  },
  berry: {
    start: say('Berry Cooper. Bread, bandages, and the charts of the valleys, the coast, and the holds south of here. The burrows teach. I feed.', [
      { label: 'Show me the stores.', action: 'merchant' },
      close,
    ]),
  },
  maren: {
    start: say('Lady Maren Saltmere. This castle is the south coast of the Kingdom of Valdoria. I keep the harbor. I answer to King Aldric Valdor, as Lord Edric does at Ironhollow. The south pier is the Sundering ferry, to Sunder Landing on Vescara. The beach below the wall belongs to wreckers until someone ends them. Wrecker Holt is their captain.', [
      { label: 'I will clear the wreckers.', action: 'acceptQuest', quest: 'wreckers' },
      { label: 'The wreckers are down.', action: 'turnIn', quest: 'wreckers' },
      { label: 'I will look for Holt.', action: 'acceptQuest', quest: 'wrecker_holt' },
      { label: 'Holt is met.', action: 'turnIn', quest: 'wrecker_holt' },
      { label: 'Bind me here.', action: 'bind' },
      { label: 'Who rules the coast?', next: 'king' },
      { label: 'Charter a boat.', action: 'charter' },
      close,
    ]),
    king: say('King Aldric Valdor, from Thornhaven. Ironhollow Keep and this castle are his. The halflings in Bramblebrook farm his river valleys. The Zorvath ogres in the badlands are not his, and they are not the Grokthul.', [back]),
  },
  pell: {
    start: say('Captain Pell. I keep the harbor books and the coast charts. Lady Maren keeps the castle. The south pier ship crosses to Vescara. The book also lists charters, priced by the distance. Bread and bandages are on the counter. The wreckers are not.', [
      { label: 'Charter a boat.', action: 'charter' },
      { label: 'Show me the stores.', action: 'merchant' },
      close,
    ]),
  },
  brom: {
    start: say('King Brom Darkbrune. Ashdeep is the deep forge, south of Brightforge. We are proud miners and friendly rivals of the Lightbrune. The Deeproad is open. Veilspire is further, in the mist. Ash bandits work our south slope. Grum Ashhand leads them.', [
      { label: 'I will deal with the bandits.', action: 'acceptQuest', quest: 'ash_bandits' },
      { label: 'The bandits are down.', action: 'turnIn', quest: 'ash_bandits' },
      { label: 'I will look for Grum.', action: 'acceptQuest', quest: 'grum_ashhand' },
      { label: 'Grum is met.', action: 'turnIn', quest: 'grum_ashhand' },
      { label: 'Bind me here.', action: 'bind' },
      close,
    ]),
  },
  kell: {
    start: say('Kell Ashpan. Rations, bandages, and the charts of Ashdeep, the slopes, and the Deeproad. The forge is hot. The counter is not.', [
      { label: 'Show me the stores.', action: 'merchant' },
      close,
    ]),
  },
  mistra: {
    start: say('Seer Mistra. Veilspire sits on the high peak of the Mistbrune. We cut runes and we watch. Vellum the Rune walks the mist and does not answer the hold. The road east climbs toward the Ashfall Moors. The Deeproad is the mine under us.', [
      { label: 'Bind me here.', action: 'bind' },
      close,
    ]),
  },
  dorr: {
    start: say('Foreman Dorr. The Deeproad joins Brightforge, Ashdeep, and Veilspire under the mountains. The waystation is safe. The tunnels are not. Cavegrinder is the bear that took a side shaft.', [
      { label: 'Show me the stores.', action: 'merchant' },
      { label: 'Bind me here.', action: 'bind' },
      close,
    ]),
  },
  rukka: {
    start: say('Rukka Watch. This yard is Grokthul, set on the edge of the badlands so the young have somewhere to fall. The Zorvath clan rules the dry ground south of here. They are enemies of the Grokthul. They are not Vargan\'s highland ogres. Warlord Zorvath keeps the far camp and stays down a long while.', [
      { label: 'I will hunt the raiders.', action: 'acceptQuest', quest: 'zorvath_raiders' },
      { label: 'The raiders are down.', action: 'turnIn', quest: 'zorvath_raiders' },
      { label: 'I will look for Zorvath.', action: 'acceptQuest', quest: 'warlord_zorvath' },
      { label: 'Zorvath is met.', action: 'turnIn', quest: 'warlord_zorvath' },
      { label: 'Bind me here.', action: 'bind' },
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
  { npcId: 'hob', title: 'Burrow Drills', copyFrom: 'eirik', stock: [] },
  { npcId: 'pip', title: 'Hedge Drills', copyFrom: 'sable', stock: [] },
  { npcId: 'burr', title: 'Row Drills', copyFrom: 'bjorn', stock: [] },
  { npcId: 'daisy', title: 'Mill Drills', copyFrom: 'briar', stock: [] },
  { npcId: 'milo', title: 'Lamp Drills', copyFrom: 'selne', stock: [] },
  {
    npcId: 'berry',
    title: 'Bramble Stores',
    stock: [
      ...basics,
      chart('chart_bramblebrook', 40),
      chart('chart_brook_fields', 45),
      chart('chart_saltmere', 50),
      chart('chart_salt_coast', 55),
    ],
  },
  {
    npcId: 'pell',
    title: 'Harbor Stores',
    stock: [...basics, chart('chart_saltmere', 50), chart('chart_salt_coast', 55), chart('chart_bramblebrook', 40)],
  },
  {
    npcId: 'kell',
    title: 'Ash Stores',
    stock: [
      ...basics,
      chart('chart_ashdeep', 40),
      chart('chart_ashdeep_slopes', 45),
      chart('chart_deeproad', 50),
      chart('chart_veilspire', 55),
    ],
  },
  {
    npcId: 'dorr',
    title: 'Deeproad Stores',
    stock: [...basics, chart('chart_deeproad', 50), chart('chart_ashdeep', 40), chart('chart_veilspire', 55)],
  },
  {
    npcId: 'rukka',
    title: 'Watch Stores',
    stock: [...basics, chart('chart_badlands', 45), chart('chart_zorvath_watch', 40)],
  },
];

const maps = [
  { id: 'ashdeep', name: 'Ashdeep', blurb: 'The Darkbrune forge city. The ink stops at the wall.' },
  { id: 'ashdeep_slopes', name: 'Ashdeep Slopes', blurb: 'The rock south of Ashdeep, from the gate to Grum Ashhand.' },
  { id: 'veilspire', name: 'Veilspire', blurb: 'The Mistbrune peak. The ink stops at the mist wall.' },
  { id: 'mist_peak', name: 'The Mist Peak', blurb: 'The high ground outside Veilspire, runes and wolves.' },
  { id: 'deeproad', name: 'The Deeproad', blurb: 'The mine tunnels under the Dwarven Mountains.' },
  { id: 'bramblebrook', name: 'Bramblebrook', blurb: 'The halfling town. The ink stops at the hedge.' },
  { id: 'brook_fields', name: 'The Brook Fields', blurb: 'The river rows outside Bramblebrook.' },
  { id: 'saltmere', name: 'Saltmere', blurb: 'Lady Maren\'s castle. The ink stops at the wall.' },
  { id: 'salt_coast', name: 'The Salt Coast', blurb: 'The south shore below Saltmere, and the wreckers.' },
  { id: 'badlands', name: 'The Ogre Badlands', blurb: 'Dry ground ruled by the Zorvath. Not the Grokthul.' },
  { id: 'zorvath_watch', name: 'Grokthul Watch', blurb: 'The safe yard the Grokthul keep on the badland edge.' },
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

write('src/content/phase3-mobs.json', mobs);
write('src/content/phase3-npcs.json', npcRows);
write('src/content/phase3-quests.json', quests);
write('src/content/phase3-dialogue.json', dialogue);
write('src/content/phase3-maps.json', maps);
write('src/content/phase3-vendors.json', vendors);
write('src/content/phase3-items.json', items);

const roster = read('src/content/roster.json');
const half = roster.races.find((race) => race.id === 'halfling');
const home = feet(HOMES.halfling.tx, HOMES.halfling.ty);
Object.assign(half, {
  playable: true,
  blurb: 'Bramblebrook\'s own. Small, round-eared, and hard to miss in a bean row.',
  homeZone: 'bramblebrook',
  homeX: home.x,
  homeY: home.y,
  scale: 0.72,
});
for (const id of ['rogue', 'warden', 'druid', 'cleric', 'warrior']) {
  const row = roster.classes.find((entry) => entry.id === id);
  if (row && !row.races.includes('halfling')) row.races.push('halfling');
}
write('src/content/roster.json', roster);
console.log(`phase3 mobs ${mobs.length} npcs ${npcRows.length} home ${home.x},${home.y}`);
