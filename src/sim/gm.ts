/**
 * Game master tools. The unlock secret is stored only as a SHA-256 hex digest.
 * Turning the tools on snapshots the hero. Saves write that snapshot, so the
 * boosted hero never becomes the saved one. Old saves omit these fields.
 */
import type { ContentDb, Dir, Equipment, GameState, HeldBag, ItemDef, MapData } from './types';
import { EQUIP_SLOTS, LOADOUT_CAP } from './types';
import { addItem } from './bags';
import { maxFocus } from './formulas';
import { classesForAbility, diceAverage, wearRefusal } from './wear';
import { emptyQuests, getPlayer, refreshGear, syncCompanion } from './state';
import { forcedStack, type Rarity } from './gear';
import { setWorldHour } from './worldClock';

/** SHA-256 of the unlock secret. The secret itself is not stored. */
export const GM_PASSWORD_SHA256 = '8e0053c9b8317fa144b6b5da87d0c780a00a7fa66ba8956d803d60da2e694a8a';

/**
 * Dev and test builds can point the check at a fixture digest.
 * Production ignores the call, so the built-in digest stays in force.
 */
let testDigest: string | null = null;

export function useGmPasswordHashForTests(hash: string | null): void {
  if (!import.meta.env.DEV) return;
  testDigest = hash && /^[0-9a-f]{64}$/i.test(hash) ? hash.toLowerCase() : null;
}

/** 9999 platinum. Copper is the base unit, at 10 copper per silver, 10 silver per gold, 10 gold per platinum. */
export const GM_MAX_COPPER = 9999 * 10 * 10 * 10;

export const GM_AUTH_KEY = 'aldmoor-gm-auth';
export const GM_ON_KEY = 'aldmoor-gm-on';
export const GM_POWERS_KEY = 'aldmoor-gm-powers';

/** How close a hero must stand to a door before it changes zones. Matches portals(). */
export const ZONE_TRIGGER_RADIUS = 14;

export interface GmSnapshot {
  level: number;
  xp: number;
  hp: number;
  mana: number;
  focus: number;
  copper: number;
  equipment: Equipment;
  bags: (HeldBag | null)[];
  learned: string[];
  loadout: string[];
  quests: GameState['quests'];
  zoneId: string;
  x: number;
  y: number;
  facing: Dir;
  /** Worn affixes. Absent on snapshots taken before the Fun build. */
  worn?: GameState['worn'];
}

export interface GmPowers {
  invulnerable: boolean;
  speed: number;
  noclip: boolean;
  reveal: boolean;
  overlay: boolean;
}

export interface GmState extends GmPowers {
  on: boolean;
  snapshot: GmSnapshot | null;
}

export interface ZoneTile {
  tx: number;
  ty: number;
}

type StorageLike = Pick<Storage, 'getItem' | 'setItem'>;

export function freshGm(): GmState {
  return { on: false, invulnerable: false, speed: 1, noclip: false, reveal: false, overlay: false, snapshot: null };
}

export function defaultGmPowers(): GmPowers {
  return { invulnerable: false, speed: 1, noclip: false, reveal: false, overlay: false };
}

export function clampGmSpeed(value: number): number {
  if (!Number.isFinite(value)) return 1;
  return Math.min(8, Math.max(0.25, value));
}

export async function sha256Hex(text: string): Promise<string> {
  const digest = await crypto.subtle.digest('SHA-256', new TextEncoder().encode(text));
  return [...new Uint8Array(digest)].map((byte) => byte.toString(16).padStart(2, '0')).join('');
}

/** True only when the text hashes to the stored digest. */
export async function gmPasswordMatches(password: string): Promise<boolean> {
  const expected = testDigest ?? GM_PASSWORD_SHA256;
  const hex = await sha256Hex(password);
  if (hex.length !== expected.length) return false;
  let diff = 0;
  for (let i = 0; i < hex.length; i++) diff |= hex.charCodeAt(i) ^ expected.charCodeAt(i);
  return diff === 0;
}

function browserStorage(): StorageLike | null {
  try {
    if (typeof localStorage === 'undefined') return null;
    return localStorage;
  } catch {
    return null;
  }
}

export function readGmAuth(storage: StorageLike | null = browserStorage()): boolean {
  try {
    return storage?.getItem(GM_AUTH_KEY) === '1';
  } catch {
    return false;
  }
}

export function writeGmAuth(on: boolean, storage: StorageLike | null = browserStorage()): void {
  try {
    storage?.setItem(GM_AUTH_KEY, on ? '1' : '0');
  } catch {
    /* private mode */
  }
}

export function readGmOn(storage: StorageLike | null = browserStorage()): boolean {
  try {
    return storage?.getItem(GM_ON_KEY) === '1';
  } catch {
    return false;
  }
}

export function writeGmOn(on: boolean, storage: StorageLike | null = browserStorage()): void {
  try {
    storage?.setItem(GM_ON_KEY, on ? '1' : '0');
  } catch {
    /* private mode */
  }
}

export function readGmPowers(storage: StorageLike | null = browserStorage()): GmPowers {
  const base = defaultGmPowers();
  try {
    const raw = storage?.getItem(GM_POWERS_KEY);
    if (!raw) return base;
    const parsed = JSON.parse(raw) as Partial<GmPowers>;
    return {
      invulnerable: parsed.invulnerable === true,
      speed: clampGmSpeed(typeof parsed.speed === 'number' ? parsed.speed : 1),
      noclip: parsed.noclip === true,
      reveal: parsed.reveal === true,
      overlay: parsed.overlay === true,
    };
  } catch {
    return base;
  }
}

export function writeGmPowers(powers: GmPowers, storage: StorageLike | null = browserStorage()): void {
  try {
    storage?.setItem(GM_POWERS_KEY, JSON.stringify({ ...powers, speed: clampGmSpeed(powers.speed) }));
  } catch {
    /* private mode */
  }
}

function cloneBags(bags: (HeldBag | null)[]): (HeldBag | null)[] {
  return bags.map((bag) => (bag ? { itemId: bag.itemId, slots: bag.slots.map((slot) => (slot ? { ...slot } : null)) } : null));
}

function cloneQuests(quests: GameState['quests']): GameState['quests'] {
  const copy: GameState['quests'] = {};
  for (const [id, quest] of Object.entries(quests)) {
    copy[id] = quest.granted ? { stage: quest.stage, progress: quest.progress, granted: { ...quest.granted } } : { stage: quest.stage, progress: quest.progress };
  }
  return copy;
}

export function takeGmSnapshot(state: GameState): GmSnapshot {
  const player = getPlayer(state);
  return {
    level: state.level,
    xp: state.xp,
    hp: player.hp,
    mana: state.mana,
    focus: state.focus,
    copper: state.copper,
    equipment: { ...state.equipment },
    bags: cloneBags(state.bags),
    learned: [...state.learned],
    loadout: [...state.loadout],
    quests: cloneQuests(state.quests),
    zoneId: state.zoneId,
    x: player.x,
    y: player.y,
    facing: player.facing,
    worn: { ...state.worn },
  };
}

/** Higher is better. Tier dominates, then armor and weapon power, then bonuses. */
export function gearScore(item: ItemDef): number {
  const tier = (item.tier ?? 1) * 1_000_000;
  const ac = (item.ac ?? 0) * 10_000;
  const delay = item.delayMs && item.delayMs > 0 ? item.delayMs / 1000 : 0;
  const dps = item.damage && delay > 0 ? (diceAverage(item.damage) / delay) * 1000 : 0;
  const bonus = item.bonuses;
  const stats = bonus ? (bonus.str ?? 0) + (bonus.sta ?? 0) + (bonus.agi ?? 0) + (bonus.dex ?? 0) + (bonus.wis ?? 0) + (bonus.int ?? 0) + (bonus.cha ?? 0) : 0;
  const pools = (bonus?.hp ?? 0) + (bonus?.mana ?? 0);
  const resists = item.resists ? Object.values(item.resists).reduce((sum, value) => sum + (value ?? 0), 0) : 0;
  return tier + ac + dps + stats * 100 + pools + resists + (item.value ?? 0) / 1000;
}

export function bestGearId(state: GameState, content: ContentDb, slot: (typeof EQUIP_SLOTS)[number]): string | null {
  let best: ItemDef | null = null;
  let bestScore = Number.NEGATIVE_INFINITY;
  for (const item of Object.values(content.items)) {
    if (item.slot !== slot) continue;
    if (item.kind !== 'weapon' && item.kind !== 'armor' && item.kind !== 'light') continue;
    if (wearRefusal(state, item)) continue;
    const score = gearScore(item);
    if (!best || score > bestScore || (score === bestScore && item.id < best.id)) {
      best = item;
      bestScore = score;
    }
  }
  return best?.id ?? null;
}

function classSpells(content: ContentDb, classId: string): string[] {
  return Object.values(content.abilities)
    .filter((ability) => classesForAbility(content, ability.id).includes(classId))
    .sort((a, b) => b.level - a.level || a.name.localeCompare(b.name))
    .map((ability) => ability.id);
}

function applyBlessing(state: GameState, content: ContentDb): void {
  const cap = content.tuning.levelCap;
  state.level = cap;
  state.xp = 0;
  const player = getPlayer(state);
  player.level = cap;
  for (const slot of EQUIP_SLOTS) state.equipment[slot] = bestGearId(state, content, slot);
  state.worn = {};
  refreshGear(state, content);
  player.hp = player.maxHp;
  state.mana = state.maxMana;
  state.focus = content.classes[state.classId]?.resource === 'rage' ? 0 : state.focusMax || maxFocus(content, state.classId, cap);
  const spells = classSpells(content, state.classId);
  state.learned = spells;
  state.loadout = Array.from({ length: LOADOUT_CAP }, (_, index) => spells[index] ?? '');
  state.copper = GM_MAX_COPPER;
  syncCompanion(state, content);
}

/** Snapshot, then raise the hero. A second call does not take a new snapshot. */
export function enableGm(state: GameState, content: ContentDb): GmSnapshot {
  if (!state.gm) state.gm = freshGm();
  if (!state.gm.on || !state.gm.snapshot) state.gm.snapshot = takeGmSnapshot(state);
  state.gm.on = true;
  applyBlessing(state, content);
  return state.gm.snapshot;
}

export function applyGmPowers(state: GameState, powers: Partial<GmPowers>): void {
  if (!state.gm?.on) return;
  if (powers.invulnerable != null) state.gm.invulnerable = powers.invulnerable;
  if (powers.speed != null) state.gm.speed = clampGmSpeed(powers.speed);
  if (powers.noclip != null) state.gm.noclip = powers.noclip;
  if (powers.reveal != null) state.gm.reveal = powers.reveal;
  if (powers.overlay != null) state.gm.overlay = powers.overlay;
}

/** Put the snapshotted hero back. Returns a zone hop when they had moved to another map. */
export function disableGm(state: GameState, content: ContentDb): { zoneId: string; x: number; y: number; facing: Dir } | null {
  const snap = state.gm?.snapshot;
  if (!state.gm) state.gm = freshGm();
  state.gm.on = false;
  state.gm.invulnerable = false;
  state.gm.noclip = false;
  state.gm.reveal = false;
  state.gm.overlay = false;
  state.gm.speed = 1;
  if (!snap) {
    state.gm.snapshot = null;
    return null;
  }
  state.level = snap.level;
  state.xp = snap.xp;
  state.copper = snap.copper;
  state.equipment = { ...snap.equipment };
  state.worn = snap.worn ? { ...snap.worn } : {};
  state.bags = cloneBags(snap.bags);
  state.learned = [...snap.learned];
  state.loadout = [...snap.loadout];
  while (state.loadout.length < LOADOUT_CAP) state.loadout.push('');
  state.loadout = state.loadout.slice(0, LOADOUT_CAP);
  state.quests = cloneQuests(snap.quests);
  const player = getPlayer(state);
  player.level = snap.level;
  player.facing = snap.facing;
  refreshGear(state, content);
  player.hp = Math.max(1, Math.min(player.maxHp, snap.hp));
  state.mana = Math.max(0, Math.min(state.maxMana, snap.mana));
  state.focus = Math.max(0, Math.min(state.focusMax, snap.focus));
  syncCompanion(state, content);
  const hop = state.zoneId !== snap.zoneId;
  state.zoneId = snap.zoneId;
  player.x = snap.x;
  player.y = snap.y;
  state.gm.snapshot = null;
  return hop ? { zoneId: snap.zoneId, x: snap.x, y: snap.y, facing: snap.facing } : null;
}

export function gmSetLevel(state: GameState, content: ContentDb, level: number): void {
  if (!state.gm?.on) return;
  const cap = content.tuning.levelCap;
  const next = Math.max(1, Math.min(cap, Math.floor(level)));
  if (!Number.isFinite(next)) return;
  state.level = next;
  state.xp = 0;
  const player = getPlayer(state);
  player.level = next;
  refreshGear(state, content);
  player.hp = player.maxHp;
  state.mana = state.maxMana;
  if (content.classes[state.classId]?.resource === 'guile') state.focus = state.focusMax;
  if (content.classes[state.classId]?.resource === 'rage') state.focus = 0;
  syncCompanion(state, content);
}

export function gmResetQuests(state: GameState, content: ContentDb): void {
  if (!state.gm?.on) return;
  state.quests = emptyQuests(content);
}

/** Puts one item in the bags, opening a satchel when nothing else has room. Returns how many did not fit. */
export function gmGiveItem(state: GameState, content: ContentDb, itemId: string, rarity?: Rarity): number {
  if (!state.gm?.on || !content.items[itemId]) return 1;
  const rolled = rarity ? forcedStack(state, content, itemId, rarity) : undefined;
  const mods = rolled?.rarity
    ? { rarity: rolled.rarity, affixes: rolled.affixes ?? [], ...(rolled.unique ? { unique: rolled.unique } : {}) }
    : undefined;
  let left = addItem(state, content, itemId, 1, mods);
  if (left > 0 && content.items.hide_satchel) {
    addItem(state, content, 'hide_satchel', 1);
    left = addItem(state, content, itemId, left, mods);
  }
  return left;
}

/**
 * Tiles that fire a zone change: every tile whose square comes within the door
 * trigger of a door or zone spawn, including outdoor edge crossings.
 */
export function zoneLineTiles(map: MapData): ZoneTile[] {
  const tw = map.tileWidth || 16;
  const radius = ZONE_TRIGGER_RADIUS;
  const seen = new Set<number>();
  const tiles: ZoneTile[] = [];
  for (const spawn of map.spawns) {
    if ((spawn.kind !== 'door' && spawn.kind !== 'zone') || !spawn.toZone) continue;
    const x0 = Math.max(0, Math.floor((spawn.x - radius) / tw));
    const x1 = Math.min(map.width - 1, Math.floor((spawn.x + radius) / tw));
    const y0 = Math.max(0, Math.floor((spawn.y - radius) / tw));
    const y1 = Math.min(map.height - 1, Math.floor((spawn.y + radius) / tw));
    for (let ty = y0; ty <= y1; ty++) {
      for (let tx = x0; tx <= x1; tx++) {
        const left = tx * tw;
        const top = ty * tw;
        const nearestX = Math.max(left, Math.min(spawn.x, left + tw));
        const nearestY = Math.max(top, Math.min(spawn.y, top + tw));
        if (Math.hypot(spawn.x - nearestX, spawn.y - nearestY) > radius) continue;
        const index = ty * map.width + tx;
        if (seen.has(index)) continue;
        seen.add(index);
        tiles.push({ tx, ty });
      }
    }
  }
  return tiles;
}

export function tileUnder(map: MapData, x: number, y: number): { tx: number; ty: number; id: number } {
  const tw = map.tileWidth || 16;
  const tx = Math.max(0, Math.min(map.width - 1, Math.floor(x / tw)));
  const ty = Math.max(0, Math.min(map.height - 1, Math.floor(y / tw)));
  const id = map.ground[ty * map.width + tx] ?? 0;
  return { tx, ty, id };
}

/** TODO: skip boat timer. Crossings play themselves out; there is no timer to skip yet. */
export function skipBoatTimer(_state: GameState): void {
  // TODO: skip boat timer — no voyage clock exists yet.
}

/** Set the world clock hour. Does not freeze the clock. */
export function setTimeOfDay(state: GameState, hour: number): void {
  setWorldHour(state, hour, false);
  state.clockFrozen = false;
}
