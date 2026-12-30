/**
 * Headless geared solo fights for the v0.4.2 TTK check.
 * Uses the live sim tick, auto-attack, and the hero's trained loadout.
 */
import { addItem } from './bags';
import { maxFocus, maxHp, maxMana } from './formulas';
import { knownAbilities } from './systems';
import { applyIntent } from './intents';
import { blankActor, configurePlayer, createWorld, getPlayer, refreshGear, syncCompanion } from './state';
import { step } from './step';
import { lootBand } from './lootPass';
import { TICK_MS, type ContentDb, type EquipSlot, type GameState, type ItemDef, type MapData, type MobDef } from './types';

export interface FightResult {
  classId: string;
  level: number;
  mobId: string;
  won: boolean;
  seconds: number;
  playerHp: number;
  mobHp: number;
  oom: boolean;
}

const CLASS_WEAPON: Record<string, Partial<Record<1 | 2 | 3 | 4 | 5, string>>> = {
  warrior: { 1: 'worn_axe', 2: 'chase_t2_edge', 3: 'chase_t3_edge', 4: 'chase_t4_edge', 5: 'chase_t5_edge' },
  berserker: { 1: 'paired_hatchets', 2: 'chase_t2_edge', 3: 'chase_t3_edge', 4: 'chase_t4_edge', 5: 'chase_t5_edge' },
  paladin: { 1: 'oath_blade', 2: 'chase_t2_edge', 3: 'chase_t3_edge', 4: 'chase_t4_edge', 5: 'chase_t5_edge' },
  rogue: { 1: 'skinning_knife', 2: 'chase_t2_swift', 3: 'chase_t3_swift', 4: 'chase_t4_swift', 5: 'chase_t5_swift' },
  ranger: { 1: 'wood_bow', 2: 'greenreach_longbow', 3: 'mistwood_recurve', 4: 'ashfall_warbow', 5: 'elder_horn_bow' },
  warden: { 1: 'hand_wraps', 2: 'oak_knuckles', 3: 'bronze_cestus', 4: 'ash_cestus', 5: 'ash_cestus' },

  wizard: { 1: 'ash_staff', 2: 'chase_t2_spark', 3: 'chase_t3_spark', 4: 'chase_t4_spark', 5: 'chase_t5_spark' },
  cleric: { 1: 'chapel_staff', 2: 'chase_t2_spark', 3: 'chase_t3_spark', 4: 'chase_t4_spark', 5: 'chase_t5_spark' },
  enchanter: { 1: 'hush_rod', 2: 'chase_t2_spark', 3: 'chase_t3_spark', 4: 'chase_t4_spark', 5: 'chase_t5_spark' },
  magician: { 1: 'ember_staff', 2: 'chase_t2_spark', 3: 'chase_t3_spark', 4: 'chase_t4_spark', 5: 'chase_t5_spark' },
  druid: { 1: 'grove_staff', 2: 'chase_t2_spark', 3: 'chase_t3_spark', 4: 'chase_t4_spark', 5: 'chase_t5_spark' },
  shaman: { 1: 'bone_staff', 2: 'chase_t2_spark', 3: 'chase_t3_spark', 4: 'chase_t4_spark', 5: 'chase_t5_spark' },
};

function arena(): MapData {
  const width = 24;
  const height = 24;
  return {
    width,
    height,
    tileWidth: 16,
    collision: new Uint8Array(width * height),
    swim: new Uint8Array(width * height),
    safe: new Uint8Array(width * height),
    ground: new Uint16Array(width * height).fill(1),
    scenery: new Uint8Array(width * height),
    spawns: [],
    bind: { x: 80, y: 80 },
    zoneId: 'test',
    townName: 'Test',
    wildsName: 'Test',
  };
}

function armorFor(classId: string, content: ContentDb, level: number): Partial<Record<EquipSlot, string>> {
  const cls = content.classes[classId];
  const band = lootBand(level);
  const wearers = Object.values(content.items).filter((item) => item.kind === 'armor' && item.slot && (!item.wearers || item.wearers.includes(classId)));
  const pick = (slot: EquipSlot): string | undefined => {
    const rows = wearers
      .filter((item) => item.slot === slot && (item.reqLevel ?? 1) <= level)
      .sort((a, b) => (b.reqLevel ?? b.tier ?? 1) - (a.reqLevel ?? a.tier ?? 1) || (b.ac ?? 0) - (a.ac ?? 0));
    return rows[0]?.id ?? cls?.kit?.[slot] ?? undefined;
  };
  void band;
  return {
    head: pick('head'),
    chest: pick('chest'),
    hands: pick('hands'),
    legs: pick('legs'),
    feet: pick('feet'),
  };
}

function weaponFor(classId: string, content: ContentDb, level: number): string {
  const band = lootBand(level);
  const wanted = CLASS_WEAPON[classId]?.[band];
  if (wanted && content.items[wanted]) return wanted;
  return content.classes[classId]?.weapon ?? 'worn_axe';
}

export type LoadoutMode = 'dps' | 'defend';

function setLevel(state: GameState, content: ContentDb, classId: string, level: number, mode: LoadoutMode = 'dps'): void {
  configurePlayer(state, content, classId);
  state.level = level;
  const player = getPlayer(state);
  player.level = level;
  const learned = Object.values(content.abilities)
    .filter((ability) => {
      if (ability.level > level) return false;
      if (ability.classId && ability.classId !== classId) return false;
      if (ability.classes && !ability.classes.includes(classId)) return false;
      return !ability.classId && !ability.classes ? (content.classes[classId]?.abilities ?? []).includes(ability.id) || ability.classId === classId : true;
    })
    .filter((ability) => ability.classId === classId || (content.classes[classId]?.abilities ?? []).includes(ability.id) || ability.classes?.includes(classId));
  state.learned = [...new Set([...(content.classes[classId]?.abilities ?? []), ...learned.map((ability) => ability.id)])];
  const offense = knownAbilities(state, content)
    .map((id) => content.abilities[id])
    .filter((ability) => ability && ability.level <= level)
    .sort((a, b) => {
      const score = (ability: typeof a) => {
        const avg = ability.damage.n * (ability.damage.sides + 1) / 2 + ability.damage.bonus;
        return avg / Math.max(1, ability.cooldownMs / 1000) + ability.level / 20;
      };
      return score(b) - score(a);
    });
  const loadout: string[] = [];
  if (mode === 'defend') {
    const support = knownAbilities(state, content)
      .map((id) => content.abilities[id])
      .filter((ability) => ability && ability.level <= level)
      .filter((ability) => {
        const kind = ability.kind ?? 'strike';
        return kind === 'heal' || kind === 'ward';
      })
      .sort((a, b) => b.level - a.level);
    for (const ability of support) {
      if (loadout.length >= 3) break;
      loadout.push(ability.id);
    }
  }
  for (const ability of offense) {
    if (loadout.length >= 5) break;
    const kind = ability.kind ?? 'strike';
    if (kind === 'heal' || kind === 'ward' || kind === 'summon' || kind === 'conjure' || kind === 'charm') continue;
    const avg = ability.damage.n * (ability.damage.sides + 1) / 2 + ability.damage.bonus;
    if (avg <= 0 && ability.buff !== 'sneak' && ability.buff !== 'evade') continue;
    if (loadout.includes(ability.id)) continue;
    loadout.push(ability.id);
  }
  while (loadout.length < 5) loadout.push('');
  state.loadout = loadout;
  const weapon = weaponFor(classId, content, level);
  state.equipment.primary = weapon;
  const armor = armorFor(classId, content, level);
  for (const slot of ['head', 'chest', 'hands', 'legs', 'feet'] as const) {
    if (armor[slot]) state.equipment[slot] = armor[slot]!;
  }
  refreshGear(state, content);
  player.maxHp = maxHp(content, classId, level, state.stats);
  player.hp = player.maxHp;
  state.maxMana = maxMana(content, classId, level, state.stats);
  state.mana = state.maxMana;
  state.focusMax = maxFocus(content, classId, level);
  state.focus = content.classes[classId]?.resource === 'rage' ? Math.min(50, state.focusMax) : state.focusMax;
  syncCompanion(state, content);
}

export function pickRegularMob(content: ContentDb, level: number): MobDef {
  const rows = Object.values(content.mobs).filter((mob) => !mob.named && !mob.rare && !mob.id.startsWith('fringe_') && mob.level === level);
  if (rows.length) return rows.sort((a, b) => a.hp - b.hp)[Math.floor(rows.length / 2)]!;
  const near = Object.values(content.mobs)
    .filter((mob) => !mob.named && !mob.rare && !mob.id.startsWith('fringe_'))
    .sort((a, b) => Math.abs(a.level - level) - Math.abs(b.level - level) || a.hp - b.hp);
  return near[0]!;
}

function castReady(state: GameState, content: ContentDb, map: MapData, sneak = true): void {
  const player = getPlayer(state);
  const target = state.actors.find((actor) => actor.id === state.targetId);
  if (!target?.alive) return;
  if (state.classId === 'rogue' && sneak) {
    if (state.sneakMs <= 0 && (state.cooldowns.sneak ?? 0) <= 0 && state.loadout.includes('sneak')) {
      applyIntent(state, { type: 'ability', id: 'sneak' }, content, map);
    }
    if (target.stunMs <= 0 && state.sneakMs > 0 && state.loadout.includes('sap') && (state.cooldowns.sap ?? 0) <= 0) {
      applyIntent(state, { type: 'ability', id: 'sap' }, content, map);
    }
  }
  for (const id of state.loadout) {
    if (!id) continue;
    const ability = content.abilities[id];
    if (!ability) continue;
    if ((state.cooldowns[id] ?? 0) > 0) continue;
    const kind = ability.kind ?? 'strike';
    if (kind === 'heal' && player.hp > player.maxHp * 0.45) continue;
    applyIntent(state, { type: 'ability', id }, content, map);
  }
}

export function simulateSoloFight(
  content: ContentDb,
  classId: string,
  level: number,
  mob: MobDef,
  seed = 7,
  limitSec = 45,
  opts: { mode?: LoadoutMode; sneak?: boolean } = {},
): FightResult {
  const map = arena();
  const state = createWorld(content, map, seed, true);
  state.prologue = 'done';
  setLevel(state, content, classId, level, opts.mode ?? 'dps');
  const player = getPlayer(state);
  player.x = 120;
  player.y = 120;
  const grip = content.items[state.equipment.primary ?? '']?.grip;
  const ranged = grip === 'bow' || grip === 'thrown' || grip === 'sling';
  const foe = blankActor({
    id: 'foe',
    kind: 'mob',
    defId: mob.id,
    name: mob.name,
    sprite: 'wolf',
    x: ranged ? 188 : 136,
    y: 120,
    hp: mob.hp,
    maxHp: mob.hp,
    level: mob.level,
    social: mob.social,
    attackMs: mob.delayMs,
  });
  foe.facing = 's';
  foe.homeX = foe.x;
  foe.homeY = foe.y;
  state.actors.push(foe);
  state.targetId = foe.id;
  state.autoAttack = true;
  state.petOrder = 'attack';
  state.petStance = 'guard';
  state.petFocus = foe.id;
  addItem(state, content, 'wool_bandage', 4);
  const startMana = state.mana;
  let ticks = 0;
  const maxTicks = Math.ceil((limitSec * 1000) / TICK_MS);
  while (ticks < maxTicks && foe.alive && player.alive && !state.dead) {
    if (ticks % 4 === 0) castReady(state, content, map, opts.sneak !== false);
    foe.x = foe.homeX;
    foe.y = foe.homeY;
    step(state, content, map);
    ticks += 1;
  }
  const seconds = (ticks * TICK_MS) / 1000;
  const oom = content.classes[classId]?.resource === 'mana' && state.mana <= 0 && foe.alive;
  return {
    classId,
    level,
    mobId: mob.id,
    won: !foe.alive && player.alive && !state.dead,
    seconds,
    playerHp: player.hp,
    mobHp: Math.max(0, foe.hp),
    oom: oom || (startMana > 0 && state.mana <= 0 && foe.alive),
  };
}

export function weaponById(content: ContentDb, id: string): ItemDef | undefined {
  return content.items[id];
}

export function simulateCharmFight(content: ContentDb, level: number, seed = 11, limitSec = 45): FightResult {
  const map = arena();
  const state = createWorld(content, map, seed, true);
  state.prologue = 'done';
  setLevel(state, content, 'enchanter', level, 'dps');
  const charm = knownAbilities(state, content).find((id) => content.abilities[id]?.kind === 'charm');
  if (charm) {
    state.loadout = [charm, ...state.loadout.filter((id) => id && id !== charm)].slice(0, 5);
    while (state.loadout.length < 5) state.loadout.push('');
  }
  const player = getPlayer(state);
  player.x = 120;
  player.y = 120;
  const mob = pickRegularMob(content, level);
  const makeFoe = (id: string, x: number, y: number) => {
    const foe = blankActor({
      id,
      kind: 'mob',
      defId: mob.id,
      name: mob.name,
      sprite: 'wolf',
      x,
      y,
      hp: mob.hp,
      maxHp: mob.hp,
      level: mob.level,
      social: mob.social,
      attackMs: mob.delayMs,
    });
    foe.facing = 's';
    foe.homeX = foe.x;
    foe.homeY = foe.y;
    state.actors.push(foe);
    return foe;
  };
  const held = makeFoe('held', 148, 120);
  const prey = makeFoe('prey', 176, 120);
  state.targetId = held.id;
  state.autoAttack = true;
  addItem(state, content, 'wool_bandage', 4);
  let ticks = 0;
  const maxTicks = Math.ceil((limitSec * 1000) / TICK_MS);
  let charmed = false;
  while (ticks < maxTicks && prey.alive && player.alive && !state.dead) {
    if (!charmed && charm && (state.cooldowns[charm] ?? 0) <= 0) {
      applyIntent(state, { type: 'ability', id: charm }, content, map);
      charmed = held.pet && held.charmMs > 0;
      state.petOrder = 'attack';
      state.petStance = 'guard';
      state.petFocus = prey.id;
      state.targetId = prey.id;
    }
    if (ticks % 4 === 0) {
      if (held.charmMs > 0 && held.charmMs <= 5000 && charm && (state.cooldowns[charm] ?? 0) <= 0) {
        state.targetId = held.id;
        applyIntent(state, { type: 'ability', id: charm }, content, map);
        state.petOrder = 'attack';
        state.petFocus = prey.id;
        state.targetId = prey.id;
      }
      castReady(state, content, map, false);
    }
    prey.x = prey.homeX;
    prey.y = prey.homeY;
    step(state, content, map);
    ticks += 1;
  }
  const seconds = (ticks * TICK_MS) / 1000;
  return {
    classId: 'enchanter',
    level,
    mobId: mob.id,
    won: !prey.alive && player.alive && !state.dead,
    seconds,
    playerHp: player.hp,
    mobHp: Math.max(0, prey.hp),
    oom: state.mana <= 0 && prey.alive,
  };
}
