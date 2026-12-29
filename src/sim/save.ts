import { EQUIP_SLOTS, LOADOUT_CAP, type ContentDb, type Equipment, type GameState, type HeldBag, type ItemStack, type MapData, type PetOrder, type PetStance, type RaidProgress } from './types';
import { emptyQuests, grantLevelOne, levelOneAbilityIds, refreshGear, syncCompanion } from './state';
import { bodySprite, raceScale } from './appearance';
import { bagsFromLegacy, normalizeBags } from './bags';
import { shiftArrival } from './crossings';
import { bodyBlocked, isSwimming, nearestStand } from './map';
import { clampZoom } from '../game/camera';
import { normalizeUi, type UiPrefs } from '../ui/theme';
import { emptyDpsMeter } from './dps';
import { defaultCharacterName, validateCharacterName } from './names';
import type { GmSnapshot } from './gm';
import { readMods } from './gear';
import { emptyPhone, readPhone, type PhoneState } from './phoneLoop';
import { hydrateVisited, knownVisited, recordVisit } from './discovery';
import { hydrateWalked, readWalked, recordWalk } from './fog';
import { defaultClockMs, readClockMs } from './worldClock';
import { ensureStarterTorches, readPlacedLights } from './placedLights';
import { placeRooftopCaches } from './rooftops';
import { applySiegeBreach, readSiege, type SiegeProgress } from './siege';
import { inferSavedHeight, settleActorHeight } from './underpass';

export const SAVE_VERSION = 3;

export interface CharacterSave {
  version: number;
  savedAt: number;
  zoneId: string;
  x: number;
  y: number;
  facing: GameState['actors'][number]['facing'];
  raceId: string;
  classId: string;
  sex: 'male' | 'female';
  /**
   * Absent on saves from before names. Those heroes receive race and class,
   * for example "Dwarf Warrior", and can be renamed.
   */
  name: string;
  level: number;
  xp: number;
  hp: number;
  mana: number;
  focus: number;
  copper: number;
  baseStats: GameState['baseStats'];
  inventory?: ItemStack[];
  bags?: (HeldBag | null)[];
  equipment: Equipment;
  quests: GameState['quests'];
  learned: string[];
  /** Absent on saves from before slotted hotbars. Those heroes get their known spells. */
  loadout?: string[];
  charts: string[];
  /**
   * Places this hero has stood in. Absent on saves from before the map redesign.
   * Those heroes hydrate from the current place, bind, owned charts, and interior parents.
   */
  visited?: string[];
  /**
   * Walked zone-map chunks. Absent on older saves, which reveal the current tile,
   * the bind point, and every owned chart.
   */
  walked?: Record<string, string>;
  petOrder: PetOrder;
  /**
   * Resting stance. Absent on older saves: follow, unless petOrder was stay (now guard).
   * An in-progress Attack is not kept, because the target is not saved.
   */
  petStance?: PetStance;
  /** Absent on saves from before the pet window. Those heroes still have their wolf. */
  petAway?: boolean;
  factions: Record<string, number>;
  nodeReady?: Record<string, number>;
  /** Set when an older map layout cannot be trusted. Not written back out. */
  relocated?: boolean;
  note?: string;
  /** Absent on saves from before Hearthpass. Those heroes still wake in Hoffender. */
  bindZone?: string;
  bindX?: number;
  bindY?: number;
  /** Absent on saves from before window themes. Those heroes get their race default. */
  ui?: UiPrefs;
  /** Absent until the player chooses a zoom. Old saves keep the device zoom, or the default. */
  cameraZoom?: number;
  /** Absent on older saves. Those heroes still turn auto-attack off when the target dies. */
  autoAttackOffOnKill?: boolean;
  /**
   * The real hero, taken before game master changes. Absent on older saves.
   * While those tools are on, the fields above are this snapshot, not the boosted hero.
   */
  gmSnapshot?: GmSnapshot;
  /**
   * Opening raid. Absent on heroes saved before the Fun build. Those heroes are done
   * and are not sent back through the gate fight.
   */
  prologue?: 'due' | 'done';
  /** Affixes on worn pieces. Absent on older saves, which keep the plain item. */
  worn?: GameState['worn'];
  /**
   * Opening-raid kills. Absent on every save from before this field, and on heroes
   * who are not in the raid. Those saves load with no raid progress.
   */
  raid?: RaidProgress;
  /**
   * Phone-loop board. Absent on saves from before camp runs, bounties, jobs, and the auction.
   * Those heroes load with an empty board and lose no progress.
   */
  phone?: PhoneState;
  /** Street tile outside a town house. Absent on older saves. */
  houseReturn?: { zoneId: string; x: number; y: number };
  /**
   * World clock, in cycle milliseconds. Absent on older saves, which wake at noon.
   * SAVE_VERSION stays 3.
   */
  clockMs?: number;
  /**
   * Planted torches. Absent on older saves, which load with none.
   * SAVE_VERSION stays 3.
   */
  placedLights?: import('./placedLights').PlacedLight[];
  /**
   * Rooftop caches already opened. Absent on older saves, which find every cache still shut.
   * SAVE_VERSION stays 3.
   */
  openedCaches?: string[];
  /**
   * Siege breach progress. Absent on older saves, which load with no open breach.
   * SAVE_VERSION stays 3.
   */
  siege?: SiegeProgress;
  /**
   * True when the hero is on a roof, rampart, or overhead deck.
   * Absent on older saves, which infer height from the tile underfoot.
   * SAVE_VERSION stays 3.
   */
  high?: boolean;
  /**
   * Dry named/rare kills since the last gear drop from that boss.
   * Absent on older saves, which start with no pity.
   * SAVE_VERSION stays 3.
   */
  bossPity?: Record<string, number>;
}

function normalizeEquipment(raw: Equipment | undefined): Equipment {
  return {
    head: raw?.head ?? null,
    chest: raw?.chest ?? null,
    hands: raw?.hands ?? null,
    legs: raw?.legs ?? null,
    feet: raw?.feet ?? null,
    primary: raw?.primary ?? null,
    secondary: raw?.secondary ?? null,
    light: raw?.light ?? null,
    ring: raw?.ring ?? null,
    charm: raw?.charm ?? null,
  };
}

function readBossPity(raw: unknown): Record<string, number> {
  const pity: Record<string, number> = {};
  if (!raw || typeof raw !== 'object') return pity;
  for (const [id, value] of Object.entries(raw as Record<string, unknown>)) {
    if (!id || typeof value !== 'number' || !Number.isFinite(value) || value <= 0) continue;
    pity[id] = Math.min(20, Math.floor(value));
  }
  return pity;
}

function readRaid(raw: unknown): RaidProgress | undefined {
  if (!raw || typeof raw !== 'object') return undefined;
  const row = raw as Partial<RaidProgress>;
  if (typeof row.total !== 'number' || typeof row.killed !== 'number') return undefined;
  if (!Number.isFinite(row.total) || !Number.isFinite(row.killed)) return undefined;
  const total = Math.max(0, Math.floor(row.total));
  const killed = Math.max(0, Math.min(total, Math.floor(row.killed)));
  if (typeof row.gateX !== 'number' || typeof row.gateY !== 'number' || typeof row.zoneId !== 'string' || !row.zoneId) return undefined;
  return {
    total,
    killed,
    rewarded: row.rewarded === true,
    gateX: row.gateX,
    gateY: row.gateY,
    zoneId: row.zoneId,
  };
}

function readWorn(raw: unknown): GameState['worn'] {
  const worn: GameState['worn'] = {};
  if (!raw || typeof raw !== 'object') return worn;
  const row = raw as Record<string, unknown>;
  for (const slot of EQUIP_SLOTS) {
    const mods = readMods(row[slot]);
    if (mods) worn[slot] = mods;
  }
  return worn;
}

function cloneSnapshot(snap: GmSnapshot): GmSnapshot {
  return {
    level: snap.level,
    xp: snap.xp,
    hp: snap.hp,
    mana: snap.mana,
    focus: snap.focus,
    copper: snap.copper,
    equipment: normalizeEquipment(snap.equipment),
    bags: snap.bags.map((bag) => (bag ? { itemId: bag.itemId, slots: bag.slots.map((slot) => (slot ? { ...slot } : null)) } : null)),
    learned: [...snap.learned],
    loadout: [...snap.loadout],
    quests: Object.fromEntries(Object.entries(snap.quests).map(([id, quest]) => [id, quest.granted ? { ...quest, granted: { ...quest.granted } } : { ...quest }])),
    zoneId: snap.zoneId,
    x: snap.x,
    y: snap.y,
    facing: snap.facing,
    ...(snap.worn ? { worn: readWorn(snap.worn) } : {}),
  };
}

export function captureSave(state: GameState, savedAt = 0): CharacterSave {
  const player = state.actors.find((actor) => actor.id === state.playerId);
  const snap = state.gm?.on && state.gm.snapshot ? cloneSnapshot(state.gm.snapshot) : null;
  return {
    version: SAVE_VERSION,
    savedAt,
    zoneId: snap?.zoneId ?? state.zoneId,
    x: snap?.x ?? player?.x ?? state.bind.x,
    y: snap?.y ?? player?.y ?? state.bind.y,
    facing: snap?.facing ?? player?.facing ?? 's',
    raceId: state.raceId,
    classId: state.classId,
    sex: state.sex,
    name: player?.name?.trim() || defaultCharacterName(state.raceId, state.classId),
    level: snap?.level ?? state.level,
    xp: snap?.xp ?? state.xp,
    hp: snap?.hp ?? player?.hp ?? 1,
    mana: snap?.mana ?? state.mana,
    focus: snap?.focus ?? state.focus,
    copper: snap?.copper ?? state.copper,
    baseStats: { ...state.baseStats },
    bags: snap?.bags ?? state.bags.map((bag) => (bag ? { itemId: bag.itemId, slots: bag.slots.map((slot) => (slot ? { ...slot } : null)) } : null)),
    equipment: normalizeEquipment(snap?.equipment ?? state.equipment),
    bossPity: { ...(state.bossPity ?? {}) },
    placedLights: (state.placedLights ?? []).map((light) => ({ ...light })),
    openedCaches: [...(state.openedCaches ?? [])],
    quests: snap?.quests ?? Object.fromEntries(Object.entries(state.quests).map(([id, quest]) => [id, { ...quest }])),
    nodeReady: { ...state.nodeReady },
    learned: snap?.learned ? [...snap.learned] : [...state.learned],
    loadout: snap?.loadout ? [...snap.loadout] : [...state.loadout],
    charts: [...state.charts],
    visited: [...(state.visited ?? [])],
    walked: { ...(state.walked ?? {}) },
    petOrder: state.petStance,
    petStance: state.petStance,
    petAway: state.petAway,
    factions: { ...state.factions },
    bindZone: state.bindZone,
    bindX: state.bind.x,
    bindY: state.bind.y,
    ui: state.uiPrefs,
    autoAttackOffOnKill: state.autoAttackOffOnKill,
    ...(state.cameraZoom != null ? { cameraZoom: state.cameraZoom } : {}),
    ...(snap ? { gmSnapshot: snap } : {}),
    prologue: state.prologue === 'due' ? 'due' : 'done',
    worn: snap?.worn ? { ...snap.worn } : { ...state.worn },
    ...(state.raid ? { raid: { ...state.raid } } : {}),
    ...(state.siege ? { siege: { ...state.siege, tiles: state.siege.tiles.map((tile) => ({ ...tile })), corridor: state.siege.corridor.map((tile) => ({ ...tile })) } } : {}),
    phone: state.phone ? { ...state.phone, bounties: state.phone.bounties.map((row) => ({ ...row })), lots: state.phone.lots.map((row) => ({ ...row })), job: state.phone.job ? { ...state.phone.job } : null, run: state.phone.run ? { ...state.phone.run, mobIds: [...state.phone.run.mobIds] } : null, welcome: null } : emptyPhone(),
    ...(state.houseReturn ? { houseReturn: { ...state.houseReturn } } : {}),
    clockMs: readClockMs(state.clockMs ?? defaultClockMs()),
    ...(player?.high !== undefined ? { high: player.high } : {}),
  };
}

function savedZoom(raw: unknown): number | undefined {
  if (typeof raw !== 'number' || !Number.isFinite(raw)) return undefined;
  return clampZoom(raw);
}

function readGranted(raw: unknown): Record<string, number> | undefined {
  if (!raw || typeof raw !== 'object') return undefined;
  const granted: Record<string, number> = {};
  for (const [itemId, qty] of Object.entries(raw as Record<string, unknown>)) {
    if (!itemId || typeof qty !== 'number' || !Number.isFinite(qty) || qty <= 0) continue;
    granted[itemId] = Math.floor(qty);
  }
  return Object.keys(granted).length ? granted : undefined;
}

function migrateQuests(raw: CharacterSave['quests'] | undefined): CharacterSave['quests'] {
  const quests: CharacterSave['quests'] = {};
  if (raw && typeof raw === 'object') {
    for (const [id, quest] of Object.entries(raw)) {
      if (!quest || typeof quest !== 'object') continue;
      const stage = quest.stage === 'active' || quest.stage === 'done' ? quest.stage : 'none';
      const progress = typeof quest.progress === 'number' && Number.isFinite(quest.progress) ? quest.progress : 0;
      const granted = readGranted(quest.granted);
      quests[id] = granted ? { stage, progress, granted } : { stage, progress };
    }
  }
  if (!quests.wolf_pelts) quests.wolf_pelts = { stage: 'none', progress: 0 };
  return quests;
}

const PET_STANCES: PetStance[] = ['follow', 'guard', 'sit', 'hold'];
const FACINGS = ['s', 'n', 'e', 'w'] as const;

/** A snapshot from a game-master session. Malformed rows are ignored so an old save still loads. */
function readGmSnapshot(raw: unknown): GmSnapshot | undefined {
  if (!raw || typeof raw !== 'object') return undefined;
  const row = raw as Partial<GmSnapshot>;
  if (typeof row.level !== 'number' || !Number.isFinite(row.level) || !row.equipment || !row.bags) return undefined;
  const facing = FACINGS.includes(row.facing as (typeof FACINGS)[number]) ? (row.facing as GmSnapshot['facing']) : 's';
  return {
    level: Math.max(1, Math.floor(row.level)),
    xp: typeof row.xp === 'number' && Number.isFinite(row.xp) ? row.xp : 0,
    hp: typeof row.hp === 'number' && Number.isFinite(row.hp) ? row.hp : 1,
    mana: typeof row.mana === 'number' && Number.isFinite(row.mana) ? row.mana : 0,
    focus: typeof row.focus === 'number' && Number.isFinite(row.focus) ? row.focus : 0,
    copper: typeof row.copper === 'number' && Number.isFinite(row.copper) ? row.copper : 0,
    equipment: normalizeEquipment(row.equipment),
    bags: normalizeBags(row.bags),
    learned: Array.isArray(row.learned) ? row.learned.filter((id): id is string => typeof id === 'string') : [],
    loadout: Array.isArray(row.loadout) ? row.loadout.filter((id): id is string => typeof id === 'string') : [],
    quests: migrateQuests(row.quests),
    zoneId: typeof row.zoneId === 'string' && row.zoneId ? row.zoneId : 'hoffender',
    x: typeof row.x === 'number' && Number.isFinite(row.x) ? row.x : 0,
    y: typeof row.y === 'number' && Number.isFinite(row.y) ? row.y : 0,
    facing,
    ...(row.worn ? { worn: readWorn(row.worn) } : {}),
  };
}

/** Old saves say stay for guard, and attack or backoff when no target was stored. Those resume on follow unless a stance was saved. */
function readPetStance(row: Partial<CharacterSave>): PetStance {
  if (row.petStance && PET_STANCES.includes(row.petStance)) return row.petStance;
  const order = row.petOrder as string | undefined;
  if (order === 'stay' || order === 'guard') return 'guard';
  if (order === 'sit' || order === 'hold' || order === 'follow') return order;
  return 'follow';
}

/** Barbarian wizards become warriors. Wizard spells are dropped. Gear and progress stay. */
export function migrateSave(raw: unknown): CharacterSave | null {
  if (!raw || typeof raw !== 'object') return null;
  const row = raw as Partial<CharacterSave>;
  if (row.version !== undefined && row.version !== 1 && row.version !== 2 && row.version !== 3) return null;
  if (!row.raceId || !row.classId || !row.baseStats || !row.equipment) return null;
  if (!row.bags && !row.inventory) return null;
  const petStance = readPetStance(row);
  const cameraZoom = savedZoom(row.cameraZoom);
  const save: CharacterSave = {
    version: SAVE_VERSION,
    savedAt: row.savedAt ?? 0,
    zoneId: row.zoneId ?? 'hoffender',
    x: row.x ?? 0,
    y: row.y ?? 0,
    facing: row.facing ?? 's',
    raceId: row.raceId,
    classId: row.classId,
    sex: row.sex === 'female' ? 'female' : 'male',
    name: '',
    level: row.level ?? 1,
    xp: row.xp ?? 0,
    hp: row.hp ?? 1,
    mana: row.mana ?? 0,
    focus: row.focus ?? 0,
    copper: row.copper ?? 0,
    baseStats: { ...row.baseStats },
    bags: row.bags ? normalizeBags(row.bags) : bagsFromLegacy(row.inventory ?? []),
    equipment: normalizeEquipment(row.equipment),
    quests: migrateQuests(row.quests),
    nodeReady: { ...(row.nodeReady ?? {}) },
    relocated: (row.version ?? 1) < SAVE_VERSION,
    learned: [...(row.learned ?? [])],
    loadout: Array.isArray(row.loadout) ? row.loadout.filter((id): id is string => typeof id === 'string').slice(0, LOADOUT_CAP) : undefined,
    charts: [...(row.charts ?? [])],
    visited: Array.isArray(row.visited) ? knownVisited(row.visited) : undefined,
    walked: row.walked ? readWalked(row.walked) : undefined,
    petOrder: petStance,
    petStance,
    petAway: row.petAway === true,
    factions: { ...(row.factions ?? {}) },
    bindZone: typeof row.bindZone === 'string' ? row.bindZone : undefined,
    bindX: typeof row.bindX === 'number' ? row.bindX : undefined,
    bindY: typeof row.bindY === 'number' ? row.bindY : undefined,
    ui: normalizeUi(row.ui, row.raceId),
    autoAttackOffOnKill: row.autoAttackOffOnKill !== false,
    ...(cameraZoom != null ? { cameraZoom } : {}),
    prologue: row.prologue === 'due' ? 'due' : 'done',
    worn: readWorn(row.worn),
    ...(readRaid(row.raid) ? { raid: readRaid(row.raid) } : {}),
    ...(readSiege(row.siege) ? { siege: readSiege(row.siege) } : {}),
    phone: readPhone(row.phone),
    ...(row.houseReturn && typeof row.houseReturn.zoneId === 'string' && typeof row.houseReturn.x === 'number' && typeof row.houseReturn.y === 'number'
      ? { houseReturn: { zoneId: row.houseReturn.zoneId, x: row.houseReturn.x, y: row.houseReturn.y } }
      : {}),
    clockMs: readClockMs(row.clockMs),
    placedLights: readPlacedLights(row.placedLights),
    openedCaches: Array.isArray(row.openedCaches) ? row.openedCaches.filter((id): id is string => typeof id === 'string') : [],
    ...(typeof row.high === 'boolean' ? { high: row.high } : {}),
    bossPity: readBossPity(row.bossPity),
  };
  const gmSnapshot = readGmSnapshot(row.gmSnapshot);
  if (gmSnapshot) save.gmSnapshot = gmSnapshot;
  if (save.raceId === 'barbarian' && save.classId === 'wizard') {
    save.classId = 'warrior';
    save.learned = [];
    save.loadout = ['kick', 'heavy_swing'];
    save.note = 'Barbarians cannot walk the wizard path. This hero continues as a Warrior. Wizard spells were set aside.';
  }
  const elfOnly = ['wizard', 'cleric', 'enchanter', 'paladin', 'magician'];
  if (save.raceId === 'high_elf' && !elfOnly.includes(save.classId)) {
    save.classId = 'wizard';
    save.learned = [];
    save.loadout = ['shardbolt', 'rimefield'];
    save.petAway = false;
    for (const slot of ['head', 'chest', 'hands', 'legs', 'feet', 'secondary'] as const) {
      const worn = save.equipment[slot];
      if (!worn) continue;
      save.equipment[slot] = null;
    }
    save.note = 'High elves do not walk that path. This hero continues as a Wizard. The other drills, and armor that was not a wizard\'s, were set aside.';
  }
  const typed = typeof row.name === 'string' ? validateCharacterName(row.name, []) : null;
  save.name = typed?.ok ? typed.name : defaultCharacterName(save.raceId, save.classId);
  return save;
}

/** Keep a saved bar. A save with no loadout field is filled from spells the hero already knows. */
export function normalizeLoadout(raw: string[] | undefined, content: ContentDb, classId: string, learned: string[]): string[] {
  const starters = content.classes[classId]?.abilities ?? [];
  const extras = learned.filter((id) => content.abilities[id] && !starters.includes(id));
  const source = raw ?? [...starters, ...extras].slice(0, LOADOUT_CAP);
  const slots: string[] = [];
  const seen = new Set<string>();
  for (const id of source.slice(0, LOADOUT_CAP)) {
    if (!id || !content.abilities[id] || seen.has(id)) {
      slots.push('');
      continue;
    }
    seen.add(id);
    slots.push(id);
  }
  while (slots.length < LOADOUT_CAP) slots.push('');
  return slots;
}

export function applySave(state: GameState, content: ContentDb, map: MapData, raw: unknown): string | null {
  const save = migrateSave(raw);
  if (!save) return null;
  if (save.gmSnapshot) {
    const snap = save.gmSnapshot;
    save.level = snap.level;
    save.xp = snap.xp;
    save.hp = snap.hp;
    save.mana = snap.mana;
    save.focus = snap.focus;
    save.copper = snap.copper;
    save.equipment = { ...snap.equipment };
    save.bags = snap.bags;
    save.learned = [...snap.learned];
    save.loadout = [...snap.loadout];
    save.quests = snap.quests;
    save.zoneId = snap.zoneId;
    save.x = snap.x;
    save.y = snap.y;
    save.facing = snap.facing;
  }
  if (!content.classes[save.classId]) return null;
  const player = state.actors.find((actor) => actor.id === state.playerId);
  if (!player) return null;
  state.raceId = save.raceId;
  state.classId = save.classId;
  state.sex = save.sex;
  state.level = save.level;
  state.xp = save.xp;
  state.copper = save.copper;
  state.baseStats = { ...save.baseStats };
  state.bags = normalizeBags(save.bags);
  state.equipment = normalizeEquipment(save.equipment);
  state.bossPity = readBossPity(save.bossPity);
  state.placedLights = readPlacedLights(save.placedLights);
  state.openedCaches = Array.isArray(save.openedCaches) ? [...save.openedCaches] : [];
  state.quests = emptyQuests(content);
  for (const [id, quest] of Object.entries(save.quests)) state.quests[id] = { ...quest };
  state.nodeReady = { ...(save.nodeReady ?? {}) };
  state.learned = [...save.learned];
  grantLevelOne(state, content);
  const blankBar = !save.loadout || save.loadout.every((id) => !id);
  if (blankBar) {
    const ones = levelOneAbilityIds(content, save.classId).slice(0, LOADOUT_CAP);
    while (ones.length < LOADOUT_CAP) ones.push('');
    state.loadout = ones;
  } else {
    state.loadout = normalizeLoadout(save.loadout, content, save.classId, state.learned);
    const already = new Set(save.learned);
    for (const id of levelOneAbilityIds(content, save.classId)) {
      if (already.has(id) || !state.learned.includes(id) || state.loadout.includes(id)) continue;
      const empty = state.loadout.indexOf('');
      if (empty < 0) break;
      state.loadout[empty] = id;
    }
  }
  state.charts = [...save.charts];
  state.visited = hydrateVisited({
    zoneId: save.zoneId,
    x: save.x,
    y: save.y,
    charts: save.charts,
    bindZone: save.bindZone,
    bindX: save.bindX,
    bindY: save.bindY,
    visited: save.visited,
  }, map);
  state.walked = hydrateWalked({
    zoneId: save.zoneId,
    x: save.x,
    y: save.y,
    bindZone: save.bindZone,
    bindX: save.bindX,
    bindY: save.bindY,
    walked: save.walked,
  }, map);
  state.petStance = save.petStance ?? 'follow';
  state.petOrder = state.petStance;
  state.petYield = false;
  state.petFocus = null;
  state.petHold = null;
  state.petAway = save.petAway === true;
  state.factions = { ...save.factions };
  state.uiPrefs = normalizeUi(save.ui, save.raceId);
  state.autoAttackOffOnKill = save.autoAttackOffOnKill !== false;
  state.prologue = save.prologue === 'due' ? 'due' : 'done';
  state.raid = save.raid ? { ...save.raid } : null;
  state.siege = save.siege ? { ...save.siege, tiles: save.siege.tiles.map((tile) => ({ ...tile })), corridor: save.siege.corridor.map((tile) => ({ ...tile })) } : null;
  state.forceSiege = false;
  if (state.siege?.active && state.siege.zoneId === map.zoneId) applySiegeBreach(map, state.siege);
  state.raidBarkAt = 0;
  state.worn = save.worn ? { ...save.worn } : {};
  state.phone = readPhone(save.phone);
  state.houseReturn = save.houseReturn ? { ...save.houseReturn } : null;
  state.clockMs = readClockMs(save.clockMs);
  state.clockFrozen = false;
  ensureStarterTorches(state, content);
  if (save.cameraZoom != null) state.cameraZoom = save.cameraZoom;
  state.dps = emptyDpsMeter();
  if (save.bindZone && typeof save.bindX === 'number' && typeof save.bindY === 'number') {
    state.bindZone = save.bindZone;
    state.bind = { x: save.bindX, y: save.bindY };
  }
  player.level = save.level;
  player.name = save.name?.trim() || defaultCharacterName(save.raceId, save.classId);
  player.defId = save.classId;
  player.sprite = bodySprite(save.raceId, save.sex === 'female' ? 'female' : 'male');
  player.scale = raceScale(content, save.raceId);
  player.facing = save.facing;
  refreshGear(state, content);
  player.hp = Math.max(1, Math.min(player.maxHp, save.hp));
  state.mana = Math.max(0, Math.min(state.maxMana, save.mana));
  state.focus = Math.max(0, Math.min(state.focusMax, save.focus));
  const spawn = map.spawns.find((entry) => entry.kind === 'spawn');
  const fallback = spawn ? { x: spawn.x, y: spawn.y } : state.bind;
  const outOfBounds = save.x < 0 || save.y < 0 || save.x > map.width * map.tileWidth || save.y > map.height * map.tileWidth;
  const blocked = outOfBounds || (!isSwimming(map, save.x, save.y) && bodyBlocked(map, save.x, save.y, 5, 3, false));
  const wrongZone = save.zoneId !== map.zoneId && map.zoneId !== 'test';
  const shifted = !save.relocated && !wrongZone ? shiftArrival(map.zoneId, save.x, save.y) : null;
  if (save.relocated || wrongZone) {
    player.x = fallback.x;
    player.y = fallback.y;
  } else if (shifted) {
    player.x = shifted.x;
    player.y = shifted.y;
    player.facing = shifted.facing;
  } else if (blocked) {
    const near = nearestStand(map, save.x, save.y);
    player.x = near?.x ?? fallback.x;
    player.y = near?.y ?? fallback.y;
  } else {
    player.x = save.x;
    player.y = save.y;
  }
  player.high = inferSavedHeight(map, player.x, player.y, save.high);
  settleActorHeight(map, player);
  syncCompanion(state, content);
  state.sitting = false;
  recordVisit(state, map);
  recordWalk(state, map);
  placeRooftopCaches(state, map);
  if (save.note) state.log.push(save.note);
  return save.note ?? '';
}
