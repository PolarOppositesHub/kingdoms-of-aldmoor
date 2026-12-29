import type { AbilityDef, Actor, ContentDb, Dir, Equipment, GameState, MapData, Stats } from './types';
import { LOADOUT_CAP } from './types';
import { maxFocus, maxHp, maxMana } from './formulas';
import { addItem, emptyBags } from './bags';
import { bodySprite, raceScale } from './appearance';
import { defaultUi } from '../ui/theme';
import { emptyDpsMeter } from './dps';
import { freshGm } from './gm';
import { collectGear, emptyGear } from './gear';
import { emptyPhone } from './phoneLoop';
import { bodyBlocked, nearestStand } from './map';
import { recordVisit } from './discovery';
import { recordWalk } from './fog';
import { defaultClockMs } from './worldClock';
import { ensureStarterTorches } from './placedLights';
import { placeRooftopCaches } from './rooftops';
import { applySiegeBreach } from './siege';
import { inferSavedHeight, settleActorHeight } from './underpass';

function classesOf(ability: AbilityDef): string[] {
  if (ability.classes?.length) return ability.classes;
  return ability.classId ? [ability.classId] : [];
}

/** Level 1 spells and drills for a class, starters first. Higher levels stay with the trainer. */
export function levelOneAbilityIds(content: ContentDb, classId: string): string[] {
  const ids = Object.values(content.abilities)
    .filter((ability) => ability.level === 1 && classesOf(ability).includes(classId))
    .map((ability) => ability.id);
  const starters = content.classes[classId]?.abilities ?? [];
  return [...starters.filter((id) => ids.includes(id)), ...ids.filter((id) => !starters.includes(id))];
}

export function grantLevelOne(state: GameState, content: ContentDb): void {
  for (const id of levelOneAbilityIds(content, state.classId)) {
    if (!state.learned.includes(id)) state.learned.push(id);
  }
}

export function getPlayer(state: GameState): Actor {
  const player = state.actors.find((actor) => actor.id === state.playerId);
  if (!player) throw new Error('player missing from state');
  return player;
}

export function findActor(state: GameState, id: string | null): Actor | null {
  if (!id) return null;
  return state.actors.find((actor) => actor.id === id) ?? null;
}

export function blankActor(partial: Pick<Actor, 'id' | 'kind' | 'defId' | 'name' | 'sprite' | 'x' | 'y'> & Partial<Actor>): Actor {
  return {
    facing: 's',
    hp: 1,
    maxHp: 1,
    level: 1,
    alive: true,
    homeX: partial.x,
    homeY: partial.y,
    hate: [],
    attackMs: 0,
    ai: 'idle',
    wander: null,
    wanderMs: 0,
    respawnMs: 0,
    corpseMs: 0,
    social: '',
    path: [],
    pathTx: -999,
    pathTy: -999,
    stuck: 0,
    slowMs: 0,
    slowRate: 1,
    dotMs: 0,
    dotAmount: 0,
    dotBank: 0,
    stunMs: 0,
    hotMs: 0,
    hotAmount: 0,
    hotBank: 0,
    charmMs: 0,
    pet: false,
    dormant: false,
    scale: 1,
    barkMs: 0,
    ally: false,
    scripted: false,
    ...partial,
  };
}

/** Starting loadout. Used at world creation and by the gate's class choice, before the first tick. */
export function configurePlayer(state: GameState, content: ContentDb, classId: string): void {
  const cls = content.classes[classId];
  if (!cls) return;
  const player = getPlayer(state);
  const level = 1;
  state.classId = cls.id;
  state.baseStats = { ...cls.stats };
  state.stats = { ...cls.stats };
  state.ac = cls.ac;
  state.level = level;
  state.xp = 0;
  state.equipment = emptyEquipment(cls.weapon);
  state.bags = emptyBags();
  state.copper = content.player.copper;
  state.autoAttack = false;
  state.targetId = null;
  state.targetAt = 0;
  player.defId = cls.id;
  player.sprite = cls.sprite;
  player.level = level;
  player.maxHp = maxHp(content, cls.id, level, state.stats);
  player.hp = player.maxHp;
  player.attackMs = content.tuning.swingWindupMs;
  state.maxMana = maxMana(content, cls.id, level, state.stats);
  state.mana = state.maxMana;
  state.manaRegenBank = 0;
  state.cooldowns = {};
  const ones = levelOneAbilityIds(content, cls.id);
  for (const abilityId of ones) state.cooldowns[abilityId] = 0;
  state.learned = [...ones];
  state.loadout = ones.slice(0, LOADOUT_CAP);
  while (state.loadout.length < LOADOUT_CAP) state.loadout.push('');
  state.charts = [];
  state.visited = [];
  state.walked = {};
  state.petOrder = 'follow';
  state.petStance = 'follow';
  state.petYield = false;
  state.petAway = classId === 'magician';
  state.petHold = null;
  state.petFocus = null;
  state.sneakMs = 0;
  state.evadeMs = 0;
  state.powerMs = 0;
  state.aegisMs = 0;
  state.anchorMs = 0;
  state.flowMs = 0;
  const focusMax = maxFocus(content, cls.id, level);
  state.focusMax = focusMax;
  state.focus = cls.resource === 'rage' ? 0 : focusMax;
  if (cls.kit) {
    for (const slot of ['head', 'chest', 'hands', 'legs', 'feet', 'secondary'] as const) {
      const piece = cls.kit[slot];
      if (piece) state.equipment[slot] = piece;
    }
  }
  player.sprite = bodySprite(state.raceId, state.sex);
  player.scale = raceScale(content, state.raceId);
  addItem(state, content, 'threadbare_sack', 1);
  for (const stack of content.player.items) addItem(state, content, stack.itemId, stack.qty);
  ensureStarterTorches(state, content);
  refreshGear(state, content);
  syncCompanion(state, content);
}

export function companionMobId(state: GameState): string | null {
  if (state.classId === 'warden') return 'warden_wolf';
  if (state.classId === 'magician') return 'ember_wisp';
  return null;
}

export function syncCompanion(state: GameState, content: ContentDb): void {
  state.petRegenBank = 0;
  const charmed = state.actors.filter((actor) => actor.pet && actor.charmMs > 0);
  state.actors = state.actors.filter((actor) => !actor.pet);
  state.actors.push(...charmed);
  const mobId = companionMobId(state);
  if (!mobId || state.petAway || charmed.length > 0) return;
  const player = getPlayer(state);
  const def = content.mobs[mobId];
  const level = Math.max(1, state.level);
  const hp = (def?.hp ?? 36) + (level - 1) * 8;
  state.actors.push(
    blankActor({
      id: mobId === 'warden_wolf' ? 'pet_wolf' : 'pet_ember',
      kind: 'mob',
      defId: mobId,
      name: def?.name ?? 'companion',
      sprite: mobId === 'warden_wolf' ? 'frost_wolf' : 'ember',
      x: player.x - 18,
      y: player.y + 8,
      hp,
      maxHp: hp,
      level,
      social: '',
      pet: true,
      attackMs: def?.delayMs ?? 1800,
    }),
  );
}

export function emptyEquipment(primary: string | null): Equipment {
  return {
    head: null,
    chest: null,
    hands: null,
    legs: null,
    feet: null,
    primary,
    secondary: null,
    light: null,
    ring: null,
    charm: null,
  };
}

const STAT_KEYS = ['str', 'sta', 'agi', 'dex', 'wis', 'int', 'cha'] as const;

export function armorAc(content: ContentDb, state: GameState): number {
  let ac = content.classes[state.classId]?.ac ?? 0;
  for (const id of Object.values(state.equipment)) {
    if (!id) continue;
    ac += content.items[id]?.ac ?? 0;
  }
  return ac;
}

/** Worn items add their bonuses on top of the hero chosen at the gate. */
export function refreshGear(state: GameState, content: ContentDb): void {
  const stats = { ...state.baseStats };
  let bonusHp = 0;
  let bonusMana = 0;
  for (const id of Object.values(state.equipment)) {
    const bonus = id ? content.items[id]?.bonuses : undefined;
    if (!bonus) continue;
    stats.str += bonus.str ?? 0;
    stats.sta += bonus.sta ?? 0;
    stats.agi += bonus.agi ?? 0;
    stats.dex += bonus.dex ?? 0;
    stats.wis += bonus.wis ?? 0;
    stats.int += bonus.int ?? 0;
    stats.cha += bonus.cha ?? 0;
    bonusHp += bonus.hp ?? 0;
    bonusMana += bonus.mana ?? 0;
  }
  const extra = collectGear(state, content);
  stats.str += extra.bonus.str ?? 0;
  stats.sta += extra.bonus.sta ?? 0;
  stats.agi += extra.bonus.agi ?? 0;
  stats.dex += extra.bonus.dex ?? 0;
  stats.wis += extra.bonus.wis ?? 0;
  stats.int += extra.bonus.int ?? 0;
  stats.cha += extra.bonus.cha ?? 0;
  bonusHp += extra.bonus.hp ?? 0;
  bonusMana += extra.bonus.mana ?? 0;
  state.gear = extra;
  state.stats = stats;
  state.ac = armorAc(content, state) + extra.ac;
  const player = getPlayer(state);
  player.maxHp = maxHp(content, state.classId, state.level, stats) + bonusHp;
  if (player.hp > player.maxHp) player.hp = player.maxHp;
  state.maxMana = maxMana(content, state.classId, state.level, stats) + bonusMana;
  if (state.mana > state.maxMana) state.mana = state.maxMana;
  state.focusMax = maxFocus(content, state.classId, state.level);
  if (state.focus > state.focusMax) state.focus = state.focusMax;
}

/** Gate creation. Only before the first tick. Race mods and bonus points land on the class base. */
export function applyHero(
  state: GameState,
  content: ContentDb,
  raceId: string,
  classId: string,
  bonus: Stats,
  sex: 'male' | 'female' = 'male',
): boolean {
  if (state.tick > 0) return false;
  const race = content.roster.races.find((entry) => entry.id === raceId);
  const rosterClass = content.roster.classes.find((entry) => entry.id === classId);
  const cls = content.classes[classId];
  if (!race?.playable || !rosterClass?.playable || !cls) return false;
  if (!rosterClass.races.includes(race.id)) return false;
  let spent = 0;
  for (const key of STAT_KEYS) {
    const add = bonus[key] ?? 0;
    if (add < 0 || !Number.isInteger(add)) return false;
    spent += add;
  }
  if (spent > content.roster.points) return false;
  state.sex = sex;
  state.raceId = race.id;
  configurePlayer(state, content, classId);
  const stats = { ...cls.stats };
  for (const key of STAT_KEYS) {
    stats[key] = Math.max(1, cls.stats[key] + (race.mods[key] ?? 0) + (bonus[key] ?? 0));
  }
  state.baseStats = { ...stats };
  state.stats = { ...stats };
  state.sex = state.sex === 'female' ? 'female' : 'male';
  refreshGear(state, content);
  const player = getPlayer(state);
  player.scale = raceScale(content, state.raceId);
  player.sprite = bodySprite(state.raceId, state.sex);
  player.hp = player.maxHp;
  state.mana = state.maxMana;
  return true;
}

export function emptyQuests(content: ContentDb): GameState['quests'] {
  const quests: GameState['quests'] = {};
  for (const quest of content.quests) quests[quest.id] = { stage: 'none', progress: 0 };
  if (!quests.wolf_pelts) quests.wolf_pelts = { stage: 'none', progress: 0 };
  return quests;
}

export function actorsFromMap(content: ContentDb, map: MapData): Actor[] {
  const actors: Actor[] = [];
  let mobIndex = 0;
  for (const spawn of map.spawns) {
    if (spawn.kind === 'npc') {
      const def = content.npcs[spawn.defId];
      if (!def) throw new Error(`map npc ${spawn.defId} has no definition`);
      let npcId = `npc_${def.id}`;
      let suffix = 2;
      while (actors.some((actor) => actor.id === npcId)) {
        npcId = `npc_${def.id}_${suffix}`;
        suffix += 1;
      }
      const npc = blankActor({
          id: npcId,
          kind: 'npc',
          defId: def.id,
          name: def.name,
          sprite: spawn.sprite || def.id,
          x: spawn.x,
          y: spawn.y,
          scale: raceScale(content, def.race ?? 'barbarian'),
          ambient: spawn.ambient === true,
          barkMs: spawn.ambient ? 600 + actors.length * 280 : 0,
        });
      settleActorHeight(map, npc);
      actors.push(npc);
    } else if (spawn.kind === 'mob') {
      const def = content.mobs[spawn.defId];
      if (!def) throw new Error(`map mob ${spawn.defId} has no definition`);
      mobIndex += 1;
      const mob = blankActor({
          id: `mob_${map.zoneId}_${mobIndex}`,
          kind: 'mob',
          defId: def.id,
          name: def.name,
          sprite: spawn.sprite || def.id,
          x: spawn.x,
          y: spawn.y,
          hp: def.hp,
          maxHp: def.hp,
          level: def.level,
          social: def.social,
          scale: def.scale ?? 1,
          attackMs: def.delayMs,
          wanderMs: 400 + mobIndex * 180,
          ally: spawn.defId === 'wall_guard' || spawn.defId === 'wall_archer',
        });
      settleActorHeight(map, mob);
      actors.push(mob);
    }
  }
  return actors;
}

export function createWorld(content: ContentDb, map: MapData, seed: number, debug = false): GameState {
  const cls = content.classes[content.player.classId];
  if (!cls) throw new Error(`missing class ${content.player.classId}`);
  const playerSpawn = map.spawns.find((spawn) => spawn.kind === 'spawn');
  const origin = playerSpawn ?? { x: map.bind.x, y: map.bind.y };
  const player = blankActor({
    id: 'player',
    kind: 'player',
    defId: cls.id,
    name: content.player.name,
    sprite: cls.sprite,
    x: origin.x,
    y: origin.y,
  });
  settleActorHeight(map, player);

  const actors: Actor[] = [player, ...actorsFromMap(content, map)];

  const world: GameState = {
    version: 1,
    seed: seed >>> 0,
    rng: seed >>> 0,
    tick: 0,
    timeMs: 0,
    clockMs: defaultClockMs(),
    clockFrozen: false,
    shiftBarkAt: 0,
    nextId: 1,
    zoneId: map.zoneId,
    debug,
    playerId: player.id,
    actors,
    ground: [],
    bags: emptyBags(),
    equipment: emptyEquipment(cls.weapon),
    baseStats: { ...cls.stats },
    copper: 0,
    factions: {},
    xp: 0,
    level: 1,
    stats: { ...cls.stats },
    ac: cls.ac,
    classId: cls.id,
    raceId: 'barbarian',
    uiPrefs: defaultUi('barbarian'),
    cameraZoom: null,
    mana: 0,
    maxMana: 0,
    manaRegenBank: 0,
    focus: 0,
    focusMax: 0,
    learned: [],
    loadout: [],
    charts: [],
    visited: [],
    walked: {},
    petOrder: 'follow',
    petStance: 'follow',
    petYield: false,
    petAway: false,
    petHold: null,
    petFocus: null,
    tapToMove: false,
    autoMoveTarget: false,
    portalLockMs: 0,
    nodeReady: {},
    sneakMs: 0,
    evadeMs: 0,
    powerMs: 0,
    aegisMs: 0,
    anchorMs: 0,
    flowMs: 0,
    sex: 'male',
    autoAttack: false,
    autoAttackOffOnKill: true,
    dps: emptyDpsMeter(),
    sitting: false,
    targetId: null,
    targetAt: 0,
    cooldowns: {},
    itemLockMs: 0,
    outOfCombatMs: 0,
    regenBank: 0,
    petRegenBank: 0,
    invulnMs: 0,
    houseReturn: null,
    placedLights: [],
    openedCaches: [],
    input: { x: 0, y: 0, dest: null, pendingInteract: null, pendingSign: null },
    ui: { panel: 'none', npcId: null, nodeId: null, title: null, body: null },
    quests: emptyQuests(content),
    log: ['You wake.'],
    bind: { ...map.bind },
    bindZone: 'hoffender',
    dead: false,
    deathMs: 0,
    events: [],
    gm: freshGm(),
    prologue: 'done',
    raid: null,
    siege: null,
    forceSiege: false,
    raidBarkAt: 0,
    worn: {},
    bossPity: {},
    gear: emptyGear(),
    phone: emptyPhone(),
  };
  configurePlayer(world, content, cls.id);
  recordVisit(world, map);
  recordWalk(world, map);
  refreshMobActivity(world, map);
  placeRooftopCaches(world, map);
  if (world.siege?.active) applySiegeBreach(map, world.siege);
  return world;
}

const CELL_TILES = 32;
const CELL_RANGE = 2;
const ACTIVE_CAP = 40;

/** Simulate mobs only in cells near the player, and keep about 40 of them awake. */
export function refreshMobActivity(state: GameState, map: MapData): void {
  const player = getPlayer(state);
  const cell = map.tileWidth * CELL_TILES;
  const pcx = Math.floor(player.x / cell);
  const pcy = Math.floor(player.y / cell);
  const ranked = state.actors
    .filter((actor) => actor.kind === 'mob' && !actor.pet && !actor.scripted && !actor.ally)
    .map((mob) => {
      const cx = Math.floor(mob.homeX / cell);
      const cy = Math.floor(mob.homeY / cell);
      const cheb = Math.max(Math.abs(cx - pcx), Math.abs(cy - pcy));
      const engaged = mob.hate.length > 0 || state.targetId === mob.id || state.petFocus === mob.id;
      const dx = mob.x - player.x;
      const dy = mob.y - player.y;
      return { mob, cheb, engaged, d: dx * dx + dy * dy };
    });
  for (const actor of state.actors) {
    if (actor.kind === 'mob' && (actor.scripted || actor.ally)) actor.dormant = false;
  }
  ranked.sort((a, b) => Number(b.engaged) - Number(a.engaged) || a.cheb - b.cheb || a.d - b.d);
  let active = 0;
  for (const row of ranked) {
    const wake = row.engaged || (row.cheb <= CELL_RANGE && active < ACTIVE_CAP);
    row.mob.dormant = !wake;
    if (wake) active += 1;
  }
}

/** Swap the living cast for another map. The player, the wolf, and the inn bind stay. */
export function commitZone(state: GameState, content: ContentDb, map: MapData, x: number, y: number, facing?: Dir): void {
  const player = getPlayer(state);
  const pet = state.actors.find((actor) => actor.pet);
  const spawned = actorsFromMap(content, map);
  state.actors = pet ? [player, pet, ...spawned] : [player, ...spawned];
  const stand = bodyBlocked(map, x, y, 5, 3, false) ? nearestStand(map, x, y) : null;
  player.x = stand?.x ?? x;
  player.y = stand?.y ?? y;
  player.high = inferSavedHeight(map, player.x, player.y);
  settleActorHeight(map, player);
  if (facing) player.facing = facing;
  player.path = [];
  player.pathTx = -999;
  player.pathTy = -999;
  if (pet) {
    pet.x = x - 16;
    pet.y = y + 10;
    pet.homeX = pet.x;
    pet.homeY = pet.y;
    pet.high = false;
    settleActorHeight(map, pet);
    pet.path = [];
    pet.pathTx = -999;
    pet.dormant = false;
  }
  state.zoneId = map.zoneId;
  state.ground = [];
  state.targetId = null;
  state.autoAttack = false;
  state.petFocus = null;
  state.petYield = false;
  if (state.petOrder === 'attack') state.petOrder = state.petStance;
  if (pet && (state.petStance === 'guard' || state.petStance === 'sit')) state.petHold = { x: pet.x, y: pet.y };
  else state.petHold = null;
  state.input.dest = null;
  state.input.pendingInteract = null;
  state.input.pendingSign = null;
  state.portalLockMs = 800;
  recordVisit(state, map);
  recordWalk(state, map);
  refreshMobActivity(state, map);
  placeRooftopCaches(state, map);
  if (state.siege?.active && state.siege.zoneId === map.zoneId) applySiegeBreach(map, state.siege);
}

export function nextEntityId(state: GameState, prefix: string): string {
  state.nextId += 1;
  return `${prefix}_${state.nextId}`;
}
