/** Shared simulation types. Serializable: no functions, no class instances. */
import type { UiPrefs } from '../ui/theme';
import type { GmState } from './gm';

/** One landed hit on the session DPS meter. Not part of the character save. */
export type DpsSample = { t: number; amount: number };
export type DpsMeter = {
  fightStart: number | null;
  lastHit: number;
  total: number;
  samples: DpsSample[];
};

export const TICK_MS = 1000 / 30;

export type Dir = 's' | 'n' | 'e' | 'w';
export type ConColor = 'gray' | 'green' | 'lightblue' | 'blue' | 'white' | 'yellow' | 'red';
export type Panel = 'none' | 'dialogue' | 'merchant' | 'pack' | 'help' | 'inspect' | 'journal' | 'book' | 'maps' | 'settings' | 'controls' | 'voyage' | 'gm' | 'camp' | 'welcome' | 'runend';

export const BAG_HOLDERS = 8;
export const LOADOUT_CAP = 5;
/** Resting order. Attack is a one-shot command, not a stance. */
export type PetStance = 'follow' | 'guard' | 'sit' | 'hold';
export type PetOrder = PetStance | 'attack';
/** Back off cancels the current attack. Dismiss, call, and taunt are not stances. */
export type PetCommand = PetOrder | 'backoff' | 'dismiss' | 'call' | 'taunt';
export type PeltReward = 'helm' | 'jerkin';

export type EquipSlot = 'head' | 'chest' | 'hands' | 'legs' | 'feet' | 'primary' | 'secondary' | 'light' | 'ring' | 'charm';

export const EQUIP_SLOTS: EquipSlot[] = ['head', 'chest', 'hands', 'legs', 'feet', 'primary', 'secondary', 'light', 'ring', 'charm'];

export interface Equipment {
  head: string | null;
  chest: string | null;
  hands: string | null;
  legs: string | null;
  feet: string | null;
  primary: string | null;
  secondary: string | null;
  /** Torch slot. Older saves omit it and load empty. */
  light?: string | null;
  /** Ring slot. Older saves omit it and load empty. */
  ring?: string | null;
  /** Charm / trinket slot. Older saves omit it and load empty. */
  charm?: string | null;
}

export interface ItemBonus {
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

export interface Dice {
  n: number;
  sides: number;
  bonus: number;
}

export interface Stats {
  str: number;
  sta: number;
  agi: number;
  dex: number;
  wis: number;
  int: number;
  cha: number;
}

export type ArmorType = 'plate' | 'chain' | 'leather' | 'cloth' | 'scale';

/** Standing required before a piece can be equipped. Scale armor will use this. */
export interface FactionNeed {
  id: string;
  rank: number;
}

export interface ItemDef {
  id: string;
  name: string;
  kind: 'junk' | 'material' | 'consumable' | 'weapon' | 'armor' | 'scroll' | 'bag' | 'chart' | 'light';
  value: number;
  stack: number;
  blurb: string;
  heal?: number;
  slot?: EquipSlot;
  ac?: number;
  weight: number;
  bonuses?: ItemBonus;
  effects?: string;
  delayMs?: number;
  damage?: Dice;
  /** What a scroll teaches. Buying it spends the coin and adds the ability. */
  teaches?: string;
  /** Warden may equip fist or staff only. */
  grip?: 'axe' | 'blade' | 'staff' | 'fist' | 'bow' | 'thrown' | 'sling';
  /** Plate, chain, leather, cloth, or scale. Scale is plate-thick and sold only in Zasar. */
  armorType?: ArmorType;
  /** 1 rusty/tattered, 2 worked, 3 bronze/hardened/wool, 4 ashforged and the peak sets. */
  tier?: 1 | 2 | 3 | 4;
  /** Class ids allowed to equip this. Omitted means no class limit. */
  wearers?: string[];
  /** Race ids allowed to equip this. Omitted means every race. */
  races?: string[];
  /** Minimum level to equip. Omitted means no level requirement. */
  reqLevel?: number;
  /** Resist bonuses shown on the item panel. Combat does not read these yet. */
  resists?: Partial<Record<'magic' | 'fire' | 'cold' | 'poison' | 'disease', number>>;
  /** Faction standing required to equip. No current item sets this. */
  faction?: FactionNeed;
  /** Race id of a later, better craft (dwarf, high_elf, human). Hoffender stock leaves this unset. */
  craftedBy?: string;
  /** How many item slots a bag opens. Bags are 4, 6, or 8. */
  slots?: number;
  /** Region chart this purchase adds to the map case. */
  chart?: string;
  /** Gear-layer row drawn on the hero. Overrides the material guess. */
  look?: string;
}

export interface QuestDef {
  id: string;
  name: string;
  giver: string;
  description: string;
  objective: string;
  itemId: string;
  need: number;
  reward: string;
  /** When set, progress counts kills of this mob. */
  killId?: string;
  /** Take the objective items out of the bags on turn-in. */
  consume?: boolean;
  rewardCopper?: number;
  rewardXp?: number;
  rewardItem?: string;
  /** Items the giver hands over on accept. Abandon takes back however many actually fit. */
  grants?: { itemId: string; qty: number }[];
}

export interface LootEntry {
  itemId: string;
  chance: number;
  min: number;
  max: number;
}

export interface MobDef {
  id: string;
  name: string;
  level: number;
  hp: number;
  ac: number;
  attack: number;
  damage: Dice;
  delayMs: number;
  aggroRange: number;
  assistRange: number;
  leash: number;
  social: string;
  xp: number;
  speed: number;
  wanderSpeed: number;
  crit: number;
  verb: string;
  loot: LootEntry[];
  coinMin: number;
  coinMax: number;
  /** Unique creatures wait longer than the common packs. */
  named?: boolean;
  /** Named outcasts. They stay down longer than a camp boss. */
  rare?: boolean;
  /** Drawn size. 1 is the sprite as painted. */
  scale?: number;
  /** Future pets can bark a foe onto themselves. The snow wolf does not. */
  petTaunt?: boolean;
}

export interface NpcDef {
  id: string;
  name: string;
  title: string;
  dialogue: string;
  /** Body scale. Barbarians stand taller than humans. */
  race?: string;
  /** Short lines a walking townsfolk may say on their own. */
  barks?: string[];
}

export interface DialogueChoice {
  label: string;
  next?: string;
  action?: 'close' | 'merchant' | 'acceptQuest' | 'turnIn' | 'sellAll' | 'bind' | 'charter';
  quest?: string;
  reward?: PeltReward;
  /** Item sold in bulk by a sellAll choice. */
  itemId?: string;
}

export interface DialogueNode {
  text: string;
  choices: DialogueChoice[];
}

export interface AbilityDef {
  id: string;
  name: string;
  short?: string;
  level: number;
  cooldownMs: number;
  range: number;
  damage: Dice;
  hate: number;
  kind?: 'strike' | 'bolt' | 'field' | 'heal' | 'ward' | 'dot' | 'backstab' | 'stun' | 'charm' | 'summon' | 'conjure';
  verb?: string;
  mana?: number;
  radius?: number;
  slowMs?: number;
  slowFactor?: number;
  heal?: number;
  /** The class signature. Shown with a glow on the hotbar and a flourish when cast. */
  signature?: boolean;
  flourish?: 'smite' | 'fire' | 'shot' | 'frost' | 'cleave' | 'arc';
  buff?: 'evade' | 'sneak' | 'power' | 'aegis' | 'anchor' | 'flow';
  buffMs?: number;
  dotMs?: number;
  dotAmount?: number;
  /** Extra damage against bones and other undead. */
  vsUndead?: number;
  /** How long a stun holds, when this spell stuns. */
  stunMs?: number;
  /** The cast only lands while sneak is up. Sap is the rogue opener. */
  fromSneak?: boolean;
  /** Heal over time, in addition to any instant heal. */
  hotMs?: number;
  hotAmount?: number;
  /** Item placed in the bags by a conjure. */
  conjure?: { itemId: string; qty: number };
  blurb?: string;
  classId?: string;
  /** Every class that can use this. When omitted, classId is the only one. */
  classes?: string[];
}

export interface ClassDef {
  id: string;
  name: string;
  race: string;
  stats: Stats;
  ac: number;
  baseHp: number;
  hpPerLevel: number;
  hpPerSta: number;
  weapon: string;
  sprite: string;
  baseMana: number;
  manaPerLevel: number;
  manaPerInt: number;
  blurb: string;
  abilities: string[];
  resource: 'none' | 'mana' | 'guile' | 'rage';
  baseFocus: number;
  focusPerLevel: number;
  kit?: Partial<Equipment>;
  /** Companion mob id. Wardens bring theirs. Magicians call theirs. */
  petMob?: string;
}

export interface Tuning {
  meleeRange: number;
  /** Bow, thrown, and sling auto-attacks. About nine tiles. */
  rangedRange: number;
  interactRange: number;
  pickupRange: number;
  pickupDelayMs: number;
  playerSpeed: number;
  footRx: number;
  footRy: number;
  hitBase: number;
  hitPerAttack: number;
  hitPerLevel: number;
  minHit: number;
  maxHit: number;
  critBase: number;
  critPerDex: number;
  critMult: number;
  strBonusDiv: number;
  acMitigate: number;
  standHpPerSec: number;
  sitHpPerSec: number;
  standManaPerSec: number;
  sitManaPerSec: number;
  townPostureMult: number;
  /** Multiplier added per level above 1 on top of the standing and sitting rates. */
  regenLevelGrowth: number;
  swingWindupMs: number;
  itemLockMs: number;
  respawnDelayMs: number;
  corpseFadeMs: number;
  mobRespawnMs: number;
  mobRespawnJitterMs: number;
  namedRespawnMs: number;
  namedRespawnJitterMs: number;
  rareRespawnMs: number;
  rareRespawnJitterMs: number;
  invulnMs: number;
  levelCap: number;
  bagSlots: number;
  assistHate: number;
  groundTtlMs: number;
  xpTable: number[];
}

export interface MerchantStock {
  itemId: string;
  price: number;
  /** When set, only these races are offered the row. */
  races?: string[];
}

export interface VendorDef {
  npcId: string;
  title: string;
  stock: MerchantStock[];
  /** Copy another vendor's list. Prices stay listed; the counter can still discount. */
  copyFrom?: string;
  /** When set, the whole counter refuses other races. */
  races?: string[];
}

export interface ContentDb {
  items: Record<string, ItemDef>;
  mobs: Record<string, MobDef>;
  npcs: Record<string, NpcDef>;
  dialogue: Record<string, Record<string, DialogueNode>>;
  abilities: Record<string, AbilityDef>;
  classes: Record<string, ClassDef>;
  tuning: Tuning;
  merchant: { vendors: VendorDef[] };
  economy: { copperPerSilver: number; silverPerGold: number; goldPerPlatinum: number };
  player: { name: string; classId: string; copper: number; items: { itemId: string; qty: number }[] };
  roster: Roster;
  quests: QuestDef[];
  maps: Record<string, MapChart>;
}

export interface MapChart {
  id: string;
  name: string;
  blurb: string;
  /** Zone this chart draws. */
  zone: string;
  /** Tile rectangle inside that zone. */
  x: number;
  y: number;
  w: number;
  h: number;
}

export interface RaceDef {
  id: string;
  name: string;
  playable: boolean;
  blurb: string;
  mods: Stats;
  /** 1 is a human. Barbarians are larger. */
  scale: number;
  /** Where a new hero of this race wakes. Absent means Hoffender. */
  homeZone?: string;
  homeX?: number;
  homeY?: number;
}

export interface RosterClass {
  id: string;
  name: string;
  playable: boolean;
  races: string[];
  blurb: string;
}

export interface Roster {
  points: number;
  races: RaceDef[];
  classes: RosterClass[];
}

export interface ItemStack {
  itemId: string;
  qty: number;
  /** Absent on saves from before the Fun build. Junk then reads as gray, and every other item as white. */
  rarity?: 'gray' | 'white' | 'green' | 'blue' | 'purple' | 'orange';
  affixes?: { id: string; label: string; crit?: number; lifesteal?: number; ac?: number; str?: number; sta?: number; agi?: number; dex?: number; wis?: number; int?: number; cha?: number; hp?: number; mana?: number }[];
  unique?: string;
}

/** One of the eight bag holders. Null means the holder is empty. */
export interface HeldBag {
  itemId: string;
  slots: (ItemStack | null)[];
}

export interface HateEntry {
  id: string;
  amount: number;
}

export interface Actor {
  id: string;
  kind: 'player' | 'npc' | 'mob';
  defId: string;
  name: string;
  sprite: string;
  x: number;
  y: number;
  facing: Dir;
  hp: number;
  maxHp: number;
  level: number;
  alive: boolean;
  homeX: number;
  homeY: number;
  hate: HateEntry[];
  attackMs: number;
  ai: 'idle' | 'wander' | 'chase' | 'return';
  wander: { x: number; y: number } | null;
  wanderMs: number;
  respawnMs: number;
  corpseMs: number;
  social: string;
  path: { x: number; y: number }[];
  pathTx: number;
  pathTy: number;
  stuck: number;
  slowMs: number;
  slowRate: number;
  dotMs: number;
  dotAmount: number;
  dotBank: number;
  stunMs: number;
  hotMs: number;
  hotAmount: number;
  hotBank: number;
  /** While this is running, a charmed foe counts as the pet. */
  charmMs: number;
  pet: boolean;
  /** Far from the player. Skipped by AI and hidden by the renderer. */
  dormant: boolean;
  /** Drawn size. Feet stay put; the body grows up from them. */
  scale: number;
  /** Townsfolk who walk the streets. Quest givers stay put. */
  ambient?: boolean;
  /** Fights beside the player. The opening guard. Not written to the save. */
  ally?: boolean;
  /** Spawned for a scene. Does not respawn with the camp. */
  scripted?: boolean;
  /** This raid corpse has already been added to the saved kill count. */
  raidCounted?: boolean;
  /**
   * True on a roof, rampart, or overhead deck. Underpass tiles can be walked
   * at street level or on the deck, so height cannot be read from the tile alone.
   */
  high?: boolean;
  /** Spawned for a siege breach. Not written to the save. */
  siegeRaider?: boolean;
  /** The player or their pet dealt damage to this actor. Not written to the save. */
  playerTouched?: boolean;
  /** Milliseconds until the next unprompted line. */
  barkMs: number;
}

export interface GroundItem {
  id: string;
  x: number;
  y: number;
  itemId: string | null;
  qty: number;
  copper: number;
  ageMs: number;
  notifiedFull: boolean;
  /** Rolled when the pile dropped. Absent on coin piles and on older ground. */
  rarity?: 'gray' | 'white' | 'green' | 'blue' | 'purple' | 'orange';
  affixes?: ItemStack['affixes'];
  unique?: string;
  /** A strapped reward chest. It stays until the player opens it. */
  chest?: boolean;
  /** A rooftop cache. It stays until the hero walks over it. */
  cache?: boolean;
  cacheId?: string;
}

export interface GameState {
  version: 1;
  seed: number;
  rng: number;
  tick: number;
  timeMs: number;
  /**
   * Position in the 24-hour world clock, in cycle milliseconds.
   * Older saves omit this and wake at noon. SAVE_VERSION stays 3.
   */
  clockMs: number;
  /** Set by `?hour=` so screenshots stay on one hour. Not saved. */
  clockFrozen?: boolean;
  /** Last time a watch guard barked the shift. Not saved. */
  shiftBarkAt?: number;
  nextId: number;
  zoneId: string;
  debug: boolean;
  playerId: string;
  actors: Actor[];
  ground: GroundItem[];
  bags: (HeldBag | null)[];
  equipment: Equipment;
  baseStats: Stats;
  copper: number;
  /** Faction id to standing. Empty until a later story grants it. Scale armor will read this. */
  factions: Record<string, number>;
  xp: number;
  level: number;
  stats: Stats;
  ac: number;
  classId: string;
  raceId: string;
  /** Window colors and scale. Old saves omit it and receive the race default. */
  uiPrefs: UiPrefs;
  /** Camera zoom the player chose. Null until they pinch or use the wheel. Old saves omit it. */
  cameraZoom: number | null;
  mana: number;
  maxMana: number;
  manaRegenBank: number;
  focus: number;
  focusMax: number;
  learned: string[];
  loadout: string[];
  charts: string[];
  /**
   * Chart ids the hero has stood in. Optional on older saves; those heroes
   * hydrate from the current place, bind, owned charts, and interior parents.
   */
  visited: string[];
  /**
   * Walked fog chunks, keyed by zone. Optional on older saves.
   * Owning a chart still clears that chart's bounds even when a chunk was never walked.
   */
  walked: Record<string, string>;
  petOrder: PetOrder;
  /** Where the pet returns after Attack, Back Off, or a defensive fight. */
  petStance: PetStance;
  /** Back Off. Defense stays off until this fight ends or a new order is given. Not saved. */
  petYield: boolean;
  /** The companion was sent away. Missing on old saves, which still bring the wolf. */
  petAway: boolean;
  petHold: { x: number; y: number } | null;
  petFocus: string | null;
  /**
   * Ground taps walk the hero. Device setting, not part of the character save.
   * Off until this device stores an explicit choice.
   */
  tapToMove: boolean;
  /**
   * Auto-attack paths toward the target. Device setting, not part of the character save.
   * Off until this device stores an explicit choice.
   */
  autoMoveTarget: boolean;
  /** Blocks a door from firing again the moment a zone loads. */
  portalLockMs: number;
  /** Node name to the timeMs when it can be gathered again. */
  nodeReady: Record<string, number>;
  sneakMs: number;
  /**
   * Green weapon the gate guard just handed over, waiting on Equip or Later.
   * Not written to the character save. The item is already in the bags.
   */
  rewardPrompt?: { itemId: string; bag: number; slot: number } | null;
  evadeMs: number;
  powerMs: number;
  aegisMs: number;
  anchorMs: number;
  flowMs: number;
  sex: 'male' | 'female';
  autoAttack: boolean;
  /** Killing the current target turns auto-attack off. Defaults on for old saves. */
  autoAttackOffOnKill: boolean;
  /** Session fight damage. Not written to the character save. */
  dps: DpsMeter;
  /** Resting. Standing is the trickle; sitting is the fast regen. Not written to the save. */
  sitting: boolean;
  targetId: string | null;
  /**
   * Sim time when the current target was chosen. A second tap on that same
   * actor before one second does nothing. Not written to the character save.
   */
  targetAt: number;
  cooldowns: Record<string, number>;
  itemLockMs: number;
  outOfCombatMs: number;
  regenBank: number;
  /** Fractional companion health. Same idea as regenBank. Not written to the save. */
  petRegenBank: number;
  invulnMs: number;
  /**
   * Street tile to return to after a town-house door. Optional so older heroes
   * still load; SAVE_VERSION stays 3.
   */
  houseReturn?: { zoneId: string; x: number; y: number } | null;
  /**
   * Planted torches and, later, campfires. Older saves omit this and load empty.
   * SAVE_VERSION stays 3.
   */
  placedLights: PlacedLight[];
  /**
   * Rooftop caches already opened. Older saves omit this and find every cache still shut.
   * SAVE_VERSION stays 3.
   */
  openedCaches: string[];
  /** Set after a ladder climb until the hero steps off the ladder. Not saved. */
  ladderHold?: boolean;
  input: {
    x: number;
    y: number;
    dest: { x: number; y: number } | null;
    pendingInteract: string | null;
    pendingSign: string | null;
  };
  ui: {
    panel: Panel;
    npcId: string | null;
    nodeId: string | null;
    title: string | null;
    body: string | null;
  };
  quests: Record<string, { stage: 'none' | 'active' | 'done'; progress: number; /** How many of each granted item this acceptance put on the hero. Old saves omit it. */ granted?: Record<string, number> }>;
  log: string[];
  bind: { x: number; y: number };
  /** Zone the bind point belongs to. Old saves leave this unset and wake in Hoffender. */
  bindZone: string;
  dead: boolean;
  deathMs: number;
  events: SimEvent[];
  /** Session tools. Absent on heroes created before game master mode. Never written as the saved hero. */
  gm: GmState;
  /**
   * Opening raid. Absent or done on heroes saved before the Fun build.
   * Only a brand-new character starts at due.
   */
  prologue: 'due' | 'done';
  /**
   * Goblins still standing in the opening raid. Absent on old saves and on heroes
   * who are not in the raid. Missing means "no progress recorded", not "zero killed".
   */
  raid: RaidProgress | null;
  /** Last sim time the guard called the hero back to the gate. Not written to the save. */
  raidBarkAt: number;
  /** Last time the gate guard asked for help. Not written to the save. */
  raidHelpAt?: number;
  /** Affixes on the piece currently worn in each slot. Old saves leave this empty. */
  worn: Partial<Record<EquipSlot, { rarity: 'gray' | 'white' | 'green' | 'blue' | 'purple' | 'orange'; affixes: NonNullable<ItemStack['affixes']>; unique?: string }>>;
  /**
   * Dry named/rare kills since the last gear drop from that boss.
   * Older saves omit this and start with no pity.
   * SAVE_VERSION stays 3.
   */
  bossPity?: Record<string, number>;
  /** Recomputed from worn gear. Not written to the save. */
  gear: { crit: number; lifesteal: number; ac: number; uniques: string[]; bonus: ItemBonus };
  /** Camp runs, daily bounties, offline jobs, and the auction. Old saves receive an empty board. */
  phone: import('./phoneLoop').PhoneState;
  /**
   * Active or cooling-down siege breach. Older saves omit this and load with none.
   * SAVE_VERSION stays 3.
   */
  siege: import('./siege').SiegeProgress | null;
  /** `?siege=1` starts a breach on the next tick. Not saved. */
  forceSiege?: boolean;
}

export interface RaidProgress {
  total: number;
  killed: number;
  rewarded: boolean;
  gateX: number;
  gateY: number;
  zoneId: string;
}

export type SimEvent =
  | { type: 'log'; text: string }
  | { type: 'damage'; targetId: string; sourceId: string; amount: number; crit: boolean }
  | { type: 'miss'; targetId: string; sourceId: string }
  | { type: 'heal'; targetId: string; amount: number }
  | { type: 'loot'; itemId: string; qty: number }
  | { type: 'coin'; copper: number; x?: number; y?: number }
  | { type: 'drop'; x: number; y: number; rarity?: string; itemId: string | null; name?: string }
  | { type: 'flourish'; style: string; x: number; y: number; x2: number; y2: number }
  | { type: 'death'; actorId: string }
  | { type: 'playerDeath' }
  | { type: 'level'; level: number }
  | { type: 'swing'; actorId: string }
  | { type: 'aggro'; actorId: string }
  | { type: 'bolt'; fromX: number; fromY: number; toX: number; toY: number }
  | { type: 'shot'; fromX: number; fromY: number; toX: number; toY: number }
  | { type: 'field'; x: number; y: number; radius: number }
  | { type: 'zone'; zoneId: string; x: number; y: number; facing?: Dir }
  | { type: 'voyage'; zoneId: string; x: number; y: number; title: string; detail: string; ms: number }
  | { type: 'seam'; title: string }
  | { type: 'bark'; actorId: string; text: string }
  | { type: 'siege'; text: string; tone: 'alert' | 'reward' };

export type Intent =
  | { type: 'move'; x: number; y: number }
  | { type: 'moveTo'; x: number; y: number }
  | { type: 'target'; id: string }
  | { type: 'clearTarget' }
  | { type: 'cycleTarget' }
  | { type: 'toggleAutoAttack' }
  | { type: 'toggleSit' }
  | { type: 'ability'; id: string }
  | { type: 'selectClass'; classId: string }
  | { type: 'createHero'; raceId: string; classId: string; bonus: Stats; sex?: 'male' | 'female'; name?: string }
  | { type: 'openBook' }
  | { type: 'setLoadout'; slots: string[] }
  | { type: 'pet'; order: PetCommand }
  | { type: 'openMaps' }
  | { type: 'moveItem'; fromBag: number; fromSlot: number; toBag: number; toSlot: number }
  | { type: 'moveBag'; from: number; to: number }
  | { type: 'talkTo'; id: string }
  | { type: 'interact' }
  | { type: 'gatePass' }
  | { type: 'posternPass' }
  | { type: 'placeTorch' }
  | { type: 'pickupTorch'; id?: string }
  | { type: 'choice'; index: number }
  | { type: 'sail'; routeId: string }
  | { type: 'buy'; itemId: string; buyback?: boolean }
  | { type: 'sell'; bag: number; slot: number; qty?: number }
  | { type: 'setAutoOffOnKill'; on: boolean }
  | { type: 'setTapMove'; on: boolean }
  | { type: 'setAutoMove'; on: boolean }
  | { type: 'sellBag'; holder: number }
  | { type: 'use'; bag: number; slot: number }
  | { type: 'equip'; bag: number; slot: number }
  | { type: 'unequip'; slot: EquipSlot }
  | { type: 'openPack'; quiet?: boolean }
  | { type: 'openJournal' }
  | { type: 'abandonQuest'; id: string }
  | { type: 'openHelp' }
  | { type: 'openControls' }
  | { type: 'openSettings' }
  | { type: 'setZoom'; zoom: number }
  | { type: 'setUi'; prefs: UiPrefs }
  | { type: 'close' }
  | { type: 'debugTeleport'; x: number; y: number }
  | { type: 'debugZone'; zoneId: string; x: number; y: number }
  | { type: 'debugGrantXp'; amount: number }
  | { type: 'openGm' }
  | { type: 'gmOn' }
  | { type: 'gmOff' }
  | { type: 'gmPowers'; invulnerable?: boolean; speed?: number; noclip?: boolean; reveal?: boolean; overlay?: boolean }
  | { type: 'gmTeleport'; zoneId: string; x: number; y: number }
  | { type: 'gmLevel'; level: number }
  | { type: 'gmKill' }
  | { type: 'gmResetQuests' }
  | { type: 'gmSpawnItem'; itemId: string; rarity?: 'gray' | 'white' | 'green' | 'blue' | 'purple' | 'orange' }
  | { type: 'askDirections' }
  | { type: 'openCamp'; now: number }
  | { type: 'startRun'; id: string; now: number }
  | { type: 'leaveRun' }
  | { type: 'claimBounty'; id: string }
  | { type: 'startJob'; kind: 'gather' | 'scout' | 'craft'; now: number }
  | { type: 'cancelJob' }
  | { type: 'listAuction'; bag: number; slot: number; price: number; now: number }
  | { type: 'cancelListing'; id: string }
  | { type: 'buyLot'; id: string }
  | { type: 'dismissWelcome' };

export interface Spawn {
  kind: string;
  name: string;
  x: number;
  y: number;
  defId: string;
  sprite: string;
  text?: string;
  toZone?: string;
  toX?: number;
  toY?: number;
  /** Walking townsfolk. Vendors and quest givers omit this. */
  ambient?: boolean;
}

export interface MapData {
  width: number;
  height: number;
  tileWidth: number;
  collision: Uint8Array;
  /** 1 where a player or pet may swim. Water stays set in collision, so mobs and townsfolk still walk around it. */
  swim: Uint8Array;
  safe: Uint8Array;
  /** Ground tile ids, row-major. Used to draw purchased charts. */
  ground: Uint16Array;
  /**
   * Street tile under an overhead walkway, rampart gate deck, or skybridge.
   * 0 means the ground tile is the only surface.
   */
  under?: Uint16Array;
  /** Standing scenery ids, row-major. 0 is empty. Trunks and rocks also set collision. */
  scenery: Uint8Array;
  spawns: Spawn[];
  bind: { x: number; y: number };
  zoneId: string;
  townName: string;
  wildsName: string;
  /** Runtime city gates. Absent until a walled city is prepared. */
  cityGates?: import('./cityGates').CityGate[];
  cityPostern?: import('./cityGates').CityPostern | null;
  /** 1 on main-gate mouth tiles while the night bars are down. */
  nightClosed?: Uint8Array;
  /** 1 on breach tiles and the fight corridor while a siege is open. */
  siegeOpen?: Uint8Array;
}

/** A planted light. `campfire` is reserved for a later wood-gathering build. */
export interface PlacedLight {
  id: string;
  kind: 'torch' | 'campfire';
  zoneId: string;
  x: number;
  y: number;
}
