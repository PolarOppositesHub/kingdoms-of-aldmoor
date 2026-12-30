import type { AbilityDef, Actor, ContentDb, Dice, GameState, MapData, QuestDef } from './types';
import { pushLog, type Emit } from './events';
import { emptyDpsMeter, notePlayerDamage } from './dps';
import { conColor, dist, facingOf, hitChance, petStrike, roll, rollDice, xpLossFraction, xpToNext, xpYield } from './formulas';
import { exitFacing } from './crossings';
import { doorHop, edgeCross, passHop } from './edges';
import { bodyBlocked, findPath, isSafe, isSwimming, lineOfSight, tileOf, tryMove, type Passage } from './map';
import { isHarmlessWildlife } from './wildlife';
import { berthForSign, openVoyage, seaDoorInfo } from './sea';
import { SWIM_SPEED } from './swim';
import { findActor, getPlayer, nextEntityId, refreshGear, refreshMobActivity, syncCompanion } from './state';
import { addItem, countItem, takeItems } from './bags';
import { EQUIP_SLOTS, TICK_MS, type PeltReward } from './types';
import { hasUnique, rarityOf, rollDropStack } from './gear';
import { isGearItem, noteBossPity, pityBonus, pityForcesGear } from './lootPass';
import { countsAsDenKill, prologuePlace } from './prologuePlaces';
import { gateCenter, gateWatchFoe, raidAtGate } from './gateWatch';
import { climbLadder, houseDoor, ladderAt, meleeHeightBlocked, nearestRampart, shotLine, wallFoe, wallGuard } from './ramparts';
import { actorHigh, settleActorHeight } from './underpass';
import { activeClassIds, trainerRefusal } from './classTrainer';
import { notePhoneGather, notePhoneKill } from './phoneLoop';
import { gateHailText, nearPostern, nearestCityGate, posternText } from './cityGates';
import { combatLogNear, creditSiegeKill, holdsPeace, noteSiegeHit, playerHelped, siegeActive } from './siege';
import { gatesClosedAt, worldHour } from './worldClock';
import { rewardPhrase, titledName } from './copy';

export { rewardPhrase };

export { addItem };

export function subject(actor: Actor): string {
  if (actor.kind === 'player') return 'You';
  if (actor.kind === 'npc') return actor.name;
  return titledName(actor.name, 'the');
}

export function objectName(actor: Actor): string {
  if (actor.kind === 'player') return 'you';
  if (actor.kind === 'npc') return actor.name;
  return titledName(actor.name, 'the');
}

export function isRangedGrip(grip: string | undefined): boolean {
  return grip === 'bow' || grip === 'thrown' || grip === 'sling';
}

/** "trail ration" stays singular; a stack of two reads "trail rations". */
export function pluralItem(name: string): string {
  if (!name || name.endsWith('s')) return name;
  return `${name}s`;
}

function diceAverage(dice: Dice): number {
  return dice.n * (dice.sides + 1) / 2 + dice.bonus;
}

function scaleDiceAvg(dice: Dice, mult: number): Dice {
  const target = diceAverage(dice) * mult;
  const per = (dice.sides + 1) / 2;
  const bonus = Math.max(0, Math.round(target - dice.n * per));
  return { n: dice.n, sides: dice.sides, bonus };
}

export function weaponProfile(state: GameState, content: ContentDb): { dice: Dice; delayMs: number; attack: number; ranged: boolean; reach: number } {
  const item = state.equipment.primary ? content.items[state.equipment.primary] : undefined;
  const dice = item?.damage ?? { n: 1, sides: 4, bonus: 0 };
  const ranged = isRangedGrip(item?.grip);
  const stat = ranged ? state.stats.dex : state.stats.str;
  const statBonus = Math.floor((stat - 10) / content.tuning.strBonusDiv);
  return {
    dice: { n: dice.n, sides: dice.sides, bonus: dice.bonus + statBonus },
    delayMs: item?.delayMs ?? 2800,
    attack: 8 + state.level * 2 + Math.floor(stat / 2),
    ranged,
    reach: ranged ? content.tuning.rangedRange : content.tuning.meleeRange,
  };
}

function spellDice(state: GameState, ability: AbilityDef): Dice {
  const intellect = Math.floor((state.stats.int - 10) / 4);
  const trained = ability.level >= 24 ? Math.floor(Math.max(0, state.level - 20) / 5) : 0;
  return { n: ability.damage.n, sides: ability.damage.sides, bonus: ability.damage.bonus + intellect + trained };
}

function undeadDice(state: GameState, ability: AbilityDef, target: Actor): Dice {
  const dice = spellDice(state, ability);
  if (ability.vsUndead && target.social === 'bones') dice.bonus += ability.vsUndead;
  return dice;
}

function spellAttack(state: GameState): number {
  return 8 + state.level * 2 + Math.floor(state.stats.int / 2);
}

/** Movement, a swing, a cast, or a landed hit drops you out of the sit. */
export function standUp(state: GameState, emit?: Emit): void {
  if (!state.sitting) return;
  state.sitting = false;
  emit?.({ type: 'log', text: 'You stand.' });
}

export function knownAbilities(state: GameState, content: ContentDb): string[] {
  const starters = content.classes[state.classId]?.abilities ?? [];
  const extra = state.learned.filter((id) => content.abilities[id] && !starters.includes(id));
  return [...starters, ...extra];
}

export function learnAbility(state: GameState, content: ContentDb, abilityId: string, emit: Emit): boolean {
  const ability = content.abilities[abilityId];
  if (!ability) return false;
  if (ability.classId && ability.classId !== state.classId) {
    emit({ type: 'log', text: 'That is not your training.' });
    return false;
  }
  if (state.level < ability.level) {
    emit({ type: 'log', text: `${ability.name} asks for level ${ability.level}.` });
    return false;
  }
  if (knownAbilities(state, content).includes(abilityId)) {
    emit({ type: 'log', text: `You already know ${ability.name}.` });
    return false;
  }
  state.learned.push(abilityId);
  emit({ type: 'log', text: `You learn ${ability.name}.` });
  return true;
}

function resourceKind(content: ContentDb, state: GameState): 'none' | 'mana' | 'guile' | 'rage' {
  return content.classes[state.classId]?.resource ?? 'none';
}

function payCost(state: GameState, content: ContentDb, cost: number, emit: Emit): boolean {
  const kind = resourceKind(content, state);
  if (cost <= 0 || kind === 'none') return true;
  if (kind === 'mana') {
    if (state.mana < cost) {
      emit({ type: 'log', text: "You don't have the mana." });
      return false;
    }
    state.mana -= cost;
    return true;
  }
  if (state.focus < cost) {
    emit({ type: 'log', text: kind === 'rage' ? "You don't have the rage." : "You don't have the guile." });
    return false;
  }
  state.focus -= cost;
  return true;
}

function frostTrail(state: GameState, attacker: Actor, emit: Emit): void {
  if (!hasUnique(state, 'frost_trail') || attacker.kind === 'player') return;
  attacker.slowMs = Math.max(attacker.slowMs, 2500);
  attacker.slowRate = Math.min(attacker.slowRate, 0.55);
  emit({ type: 'field', x: attacker.x, y: attacker.y, radius: 28 });
}

function emitFlourish(ability: AbilityDef, x: number, y: number, x2: number, y2: number, emit: Emit): void {
  if (!ability.signature || !ability.flourish) return;
  emit({ type: 'flourish', style: ability.flourish, x, y, x2, y2 });
}

function splitCast(state: GameState, content: ContentDb, map: MapData, player: Actor, origin: Actor, skip: string[], dice: Dice, emit: Emit): void {
  if (!hasUnique(state, 'split_cast')) return;
  const extras = state.actors
    .filter((actor) => actor.kind === 'mob' && actor.alive && !actor.pet && !actor.ally && !skip.includes(actor.id) && dist(actor, origin) <= 120)
    .slice(0, 2);
  for (const mob of extras) {
    emit({ type: 'bolt', fromX: origin.x, fromY: origin.y - 8, toX: mob.x, toY: mob.y - 8 });
    resolveStrike(state, content, map, player, mob, { n: 1, sides: Math.max(2, dice.sides), bonus: Math.floor(dice.bonus / 2) }, spellAttack(state), false, 'split', emit);
  }
}

function pierceShot(state: GameState, content: ContentDb, map: MapData, player: Actor, target: Actor, emit: Emit): void {
  if (!hasUnique(state, 'pierce_shot')) return;
  const dx = target.x - player.x;
  const dy = target.y - player.y;
  const behind = state.actors
    .filter((actor) => actor.kind === 'mob' && actor.alive && !actor.pet && !actor.ally && actor.id !== target.id)
    .map((actor) => {
      const along = dx * (actor.x - target.x) + dy * (actor.y - target.y);
      return { actor, along, gap: dist(actor, target) };
    })
    .filter((row) => row.along > 0 && row.gap < 90)
    .sort((a, b) => a.gap - b.gap)[0];
  if (!behind) return;
  const profile = weaponProfile(state, content);
  emit({ type: 'shot', fromX: target.x, fromY: target.y - 8, toX: behind.actor.x, toY: behind.actor.y - 8 });
  resolveStrike(state, content, map, player, behind.actor, profile.dice, profile.attack, false, 'pierce', emit);
}

function fromBehind(player: Actor, mob: Actor): boolean {
  if (mob.facing === 's') return player.y + 6 < mob.y;
  if (mob.facing === 'n') return player.y - 6 > mob.y;
  if (mob.facing === 'e') return player.x + 6 < mob.x;
  return player.x - 6 > mob.x;
}

export function performAbility(state: GameState, content: ContentDb, map: MapData, abilityId: string, emit: Emit): void {
  const ability = content.abilities[abilityId];
  const known = knownAbilities(state, content).includes(abilityId) && state.loadout.includes(abilityId);
  if (!ability || !known || state.level < ability.level) return;
  if ((state.cooldowns[ability.id] ?? 0) > 0) return;
  if (isSwimming(map, getPlayer(state).x, getPlayer(state).y)) {
    emit({ type: 'log', text: "You can't fight in the water." });
    return;
  }
  standUp(state, emit);
  const player = getPlayer(state);
  const kind = ability.kind ?? 'strike';
  const self = kind === 'heal' || kind === 'ward' || kind === 'summon' || kind === 'conjure';
  if (!self && holdsPeace(state, map, player.x, player.y)) {
    emit({ type: 'log', text: "You can't start a fight inside the palisade." });
    return;
  }
  const cost = ability.mana ?? 0;
  if (self) {
    if (!payCost(state, content, cost, emit)) return;
    state.cooldowns[ability.id] = ability.cooldownMs;
    if (kind === 'summon') {
      for (const actor of state.actors) {
        if (actor.charmMs > 0) {
          actor.pet = false;
          actor.charmMs = 0;
        }
      }
      state.petAway = false;
      state.petOrder = 'follow';
      state.petStance = 'follow';
      state.petYield = false;
      state.petHold = null;
      state.petFocus = null;
      syncCompanion(state, content);
      emit({ type: 'log', text: `${ability.name}. The ember takes shape beside you.` });
      return;
    }
    if (kind === 'conjure') {
      const itemId = ability.conjure?.itemId ?? 'trail_ration';
      const qty = ability.conjure?.qty ?? 1;
      addItem(state, content, itemId, qty);
      const name = content.items[itemId]?.name ?? 'rations';
      emit({ type: 'log', text: `${ability.name} leaves ${qty} ${name} in your pack.` });
      return;
    }
    if (kind === 'heal') {
      const amount = Math.min(ability.heal ?? 8, player.maxHp - player.hp);
      player.hp += Math.max(0, amount);
      if (ability.hotMs) {
        player.hotMs = Math.max(player.hotMs, ability.hotMs);
        player.hotAmount = ability.hotAmount ?? 2;
        player.hotBank = 0;
      }
      if (ability.buff === 'anchor') state.anchorMs = Math.max(state.anchorMs, ability.buffMs ?? 60000);
      emit({ type: 'heal', targetId: player.id, amount: Math.max(0, amount) });
      emit({ type: 'log', text: `${ability.name} restores ${Math.max(0, amount)} health.` });
      return;
    }
    const ms = ability.buffMs ?? 6000;
    if (ability.buff === 'sneak') {
      state.sneakMs = ms;
      for (const actor of state.actors) {
        if (actor.kind === 'mob') actor.hate = actor.hate.filter((hate) => hate.id !== player.id);
      }
      emit({ type: 'log', text: 'You drop into the snow and go quiet.' });
    } else if (ability.buff === 'evade') {
      state.evadeMs = ms;
      emit({ type: 'log', text: 'You loosen your stance and watch the next blow.' });
    } else if (ability.buff === 'aegis') {
      state.aegisMs = ms;
      emit({ type: 'log', text: 'A pale ward settles over you.' });
    } else if (ability.buff === 'anchor') {
      state.anchorMs = ms;
      emit({ type: 'log', text: 'A last light waits, if you fall.' });
    } else if (ability.buff === 'flow') {
      state.flowMs = ms;
      emit({ type: 'log', text: 'Mana comes easier for a while.' });
    } else {
      state.powerMs = ms;
      emit({ type: 'log', text: 'A hard warmth sits in your arms.' });
    }
    return;
  }
  const target = findActor(state, state.targetId);
  if (!target || !target.alive || target.kind !== 'mob' || target.pet || target.ally) {
    emit({ type: 'log', text: 'You have nothing in your sights.' });
    return;
  }
  if (dist(player, target) > ability.range) {
    emit({ type: 'log', text: 'You are too far away.' });
    return;
  }
  if ((kind === 'bolt' || kind === 'field') && !lineOfSight(map, player.x, player.y, target.x, target.y)) {
    emit({ type: 'log', text: 'You have no clear line.' });
    return;
  }
  const backstabOpen =
    kind === 'backstab' &&
    (fromBehind(player, target) || state.sneakMs > 0 || state.evadeMs > 0 || target.stunMs > 0);
  const backstabFront = kind === 'backstab' && !backstabOpen;
  if (ability.fromSneak && state.sneakMs <= 0) {
    emit({ type: 'log', text: `${ability.name} only lands from sneak.` });
    return;
  }
  if (kind === 'charm') {
    const def = content.mobs[target.defId];
    const named = Boolean(def?.named || def?.rare);
    if (named) {
      emit({ type: 'log', text: `${subject(target)} is named, and will not be charmed.` });
      return;
    }
    if (target.level > state.level) {
      emit({ type: 'log', text: `${subject(target)} is too high a level to charm.` });
      return;
    }
    if (!payCost(state, content, cost, emit)) return;
    state.cooldowns[ability.id] = ability.cooldownMs;
    for (const actor of state.actors) {
      if (actor.pet && actor.charmMs > 0 && actor.id !== target.id) {
        actor.pet = false;
        actor.charmMs = 0;
      }
    }
    target.pet = true;
    target.charmMs = ability.buffMs ?? 16000;
    target.hate = [];
    target.stunMs = 0;
    state.petOrder = 'follow';
    state.petStance = 'follow';
    state.petYield = false;
    state.petHold = null;
    state.petFocus = null;
    state.petAway = false;
    emit({ type: 'log', text: `${target.name} listens, for a while.` });
    return;
  }
  if (!payCost(state, content, cost, emit)) return;
  if (ability.stunMs || kind === 'stun') {
    target.stunMs = Math.max(target.stunMs, ability.stunMs ?? ability.buffMs ?? 3000);
  }
  state.cooldowns[ability.id] = ability.cooldownMs;
  state.sneakMs = 0;
  player.facing = target.x < player.x ? 'w' : target.x > player.x ? 'e' : player.facing;
  if (kind === 'field') {
    const radius = ability.radius ?? 48;
    const victims = state.actors.filter(
      (actor) =>
        actor.kind === 'mob' &&
        !actor.pet &&
        actor.alive &&
        dist(actor, target) <= radius &&
        lineOfSight(map, player.x, player.y, actor.x, actor.y),
    );
    if (!victims.length) {
      emit({ type: 'log', text: 'The spell finds nothing to cling to.' });
      return;
    }
    emit({ type: 'field', x: target.x, y: target.y, radius });
    emitFlourish(ability, player.x, player.y, target.x, target.y, emit);
    for (const mob of victims) {
      if (ability.slowMs) {
        mob.slowMs = Math.max(mob.slowMs, ability.slowMs);
        mob.slowRate = ability.slowFactor ?? 0.5;
      }
      if (ability.stunMs) mob.stunMs = Math.max(mob.stunMs, ability.stunMs);
      resolveStrike(state, content, map, player, mob, undeadDice(state, ability, mob), spellAttack(state), false, ability.verb ?? 'chill', emit, { signature: ability.signature === true });
      if (mob.alive) addHate(state, content, map, mob, player.id, ability.hate, emit);
    }
    splitCast(state, content, map, player, target, victims.map((mob) => mob.id), undeadDice(state, ability, target), emit);
    emit({ type: 'log', text: `${ability.name} catches ${victims.length === 1 ? 'one foe' : `${victims.length} foes`}.` });
    return;
  }
  if (kind === 'bolt') {
    emit({ type: 'bolt', fromX: player.x, fromY: player.y - 12, toX: target.x, toY: target.y - 8 });
    emitFlourish(ability, player.x, player.y, target.x, target.y, emit);
    if (ability.slowMs) {
      target.slowMs = Math.max(target.slowMs, ability.slowMs);
      target.slowRate = ability.slowFactor ?? 0.5;
    }
    resolveStrike(state, content, map, player, target, undeadDice(state, ability, target), spellAttack(state), false, ability.verb ?? 'pierce', emit, { signature: ability.signature === true });
    splitCast(state, content, map, player, target, [target.id], undeadDice(state, ability, target), emit);
    if (ability.flourish === 'shot') pierceShot(state, content, map, player, target, emit);
  } else if (kind === 'dot') {
    target.dotMs = Math.max(target.dotMs, ability.dotMs ?? 5000);
    target.dotAmount = ability.dotAmount ?? 2;
    resolveStrike(state, content, map, player, target, ability.damage, spellAttack(state), false, ability.verb ?? 'burns', emit);
  } else {
    const profile = weaponProfile(state, content);
    let dice = kind === 'backstab' ? ability.damage : ability.damage.bonus || ability.damage.sides > 4 ? ability.damage : ability.damage;
    if (ability.level >= 24) {
      dice = { ...dice, bonus: dice.bonus + Math.floor(Math.max(0, state.level - 20) / 5) };
    }
    if (kind === 'backstab' && backstabOpen) {
      dice = scaleDiceAvg(dice, 1.25);
      emit({ type: 'log', text: 'You strike from the flank. The knife bites deeper.' });
    } else if (backstabFront) {
      emit({ type: 'log', text: 'You cut from the front. Alone, the knife still lands clean.' });
    }
    resolveStrike(state, content, map, player, target, dice, profile.attack, true, ability.verb ?? 'strike', emit, { signature: ability.signature === true });
    emitFlourish(ability, player.x, player.y, target.x, target.y, emit);
  }
  if (target.alive && target.kind === 'mob') {
    const hate = target.hate.find((entry) => entry.id === player.id);
    if (hate) hate.amount += ability.hate;
  }
}

function takeQuestItems(state: GameState, content: ContentDb, itemId: string, qty: number): number {
  if (!itemId || qty <= 0) return 0;
  let left = qty;
  let wore = false;
  for (const slot of EQUIP_SLOTS) {
    if (left <= 0) break;
    if (state.equipment[slot] !== itemId) continue;
    state.equipment[slot] = null;
    left -= 1;
    wore = true;
  }
  if (wore) refreshGear(state, content);
  if (left > 0) {
    const have = countItem(state, itemId);
    const take = Math.min(have, left);
    if (take > 0 && takeItems(state, itemId, take)) left -= take;
  }
  return qty - left;
}

function heldQuestItems(state: GameState, itemId: string): number {
  let total = countItem(state, itemId);
  for (const slot of EQUIP_SLOTS) if (state.equipment[slot] === itemId) total += 1;
  return total;
}

/** An objective item with no other source. Hunted pelts and shop goods are not this. */
function objectiveIsQuestOnly(content: ContentDb, def: QuestDef): boolean {
  const itemId = def.itemId;
  if (!itemId) return false;
  if (content.player.items.some((stack) => stack.itemId === itemId)) return false;
  for (const mob of Object.values(content.mobs)) {
    if (mob.loot.some((entry) => entry.itemId === itemId)) return false;
  }
  for (const vendor of content.merchant.vendors) {
    if (vendor.stock.some((row) => row.itemId === itemId)) return false;
  }
  for (const quest of content.quests) {
    if (quest.id === def.id) continue;
    if (quest.itemId === itemId || quest.rewardItem === itemId) return false;
    if (quest.grants?.some((grant) => grant.itemId === itemId)) return false;
  }
  return true;
}

export function abandonQuest(state: GameState, content: ContentDb, questId: string, emit: Emit): void {
  const quest = state.quests[questId];
  if (!quest || quest.stage !== 'active') return;
  const def = content.quests.find((entry) => entry.id === questId);
  const granted = quest.granted;
  quest.stage = 'none';
  quest.progress = 0;
  delete quest.granted;
  let taken = 0;
  if (granted) {
    for (const [itemId, qty] of Object.entries(granted)) taken += takeQuestItems(state, content, itemId, qty);
  }
  if (def && objectiveIsQuestOnly(content, def)) taken += takeQuestItems(state, content, def.itemId, heldQuestItems(state, def.itemId));
  const name = def?.name ?? 'That task';
  emit({
    type: 'log',
    text: taken > 0 ? `You set aside ${name}. What it gave you is taken back.` : `You set aside ${name}.`,
  });
}

export function acceptQuest(state: GameState, content: ContentDb, questId: string, emit: Emit): void {
  const quest = state.quests[questId];
  const def = content.quests.find((entry) => entry.id === questId);
  if (!quest || !def || quest.stage === 'done' || quest.stage === 'active') return;
  quest.stage = 'active';
  quest.progress = 0;
  delete quest.granted;
  const granted: Record<string, number> = {};
  let short = false;
  for (const grant of def.grants ?? []) {
    if (!grant.itemId || grant.qty <= 0) continue;
    const left = addItem(state, content, grant.itemId, grant.qty);
    const given = grant.qty - left;
    if (given > 0) granted[grant.itemId] = (granted[grant.itemId] ?? 0) + given;
    if (left > 0) short = true;
  }
  if (Object.keys(granted).length) quest.granted = granted;
  if (short) emit({ type: 'log', text: 'Your bags are full, so part of what the task offers stays behind.' });
  emit({ type: 'log', text: questId === 'wolf_pelts' ? 'Eirik wants four wolf pelts from the Frostmere Wilds.' : `You take up ${def.name}.` });
}

export function turnInPelts(state: GameState, content: ContentDb, emit: Emit, reward: PeltReward = 'helm'): void {
  const quest = state.quests.wolf_pelts;
  if (quest.stage !== 'active') return;
  const need = 4;
  const have = countItem(state, 'wolf_pelt');
  if (have < need) {
    emit({ type: 'log', text: `You have ${have} wolf pelts. Eirik asked for ${need}.` });
    return;
  }
  takeItems(state, 'wolf_pelt', need);
  quest.stage = 'done';
  quest.progress = need;
  state.copper += 15;
  emit({ type: 'coin', copper: 15 });
  grantXp(state, content, 40, emit);
  const itemId = reward === 'jerkin' ? 'wolf_jerkin' : 'wolf_helm';
  const slot = reward === 'jerkin' ? 'chest' : 'head';
  const name = reward === 'jerkin' ? 'wolf-hide jerkin' : 'wolf-head helm';
  if (!state.equipment[slot]) {
    state.equipment[slot] = itemId;
    refreshGear(state, content);
    emit({ type: 'log', text: `Eirik pays you and sets ${rewardPhrase(name)} on you.` });
  } else {
    const left = addItem(state, content, itemId, 1);
    refreshGear(state, content);
    emit({
      type: 'log',
      text: left > 0 ? `Eirik pays you. Your bags are full, so he holds the ${name}.` : `Eirik pays you and puts ${rewardPhrase(name)} in your bag.`,
    });
  }
}

export function turnInQuest(state: GameState, content: ContentDb, questId: string, emit: Emit): void {
  const def = content.quests.find((entry) => entry.id === questId);
  const quest = state.quests[questId];
  if (!def || !quest || quest.stage !== 'active') return;
  if (def.killId) {
    if (quest.progress < def.need) {
      emit({ type: 'log', text: `Not yet. ${quest.progress} of ${def.need}.` });
      return;
    }
  } else if (def.itemId) {
    const have = countItem(state, def.itemId);
    if (have < def.need) {
      emit({ type: 'log', text: `You have ${have}. The task asks for ${def.need}.` });
      return;
    }
    if (def.consume) takeItems(state, def.itemId, def.need);
  } else if (quest.progress < def.need) {
    emit({ type: 'log', text: 'You do not have what was asked for yet.' });
    return;
  }
  quest.stage = 'done';
  quest.progress = Math.max(quest.progress, def.need);
  if (def.rewardCopper) {
    state.copper += def.rewardCopper;
    emit({ type: 'coin', copper: def.rewardCopper });
  }
  if (def.rewardXp) grantXp(state, content, def.rewardXp, emit);
  if (def.rewardItem) {
    const left = addItem(state, content, def.rewardItem, 1);
    const name = content.items[def.rewardItem]?.name ?? def.rewardItem;
    emit({ type: 'log', text: left > 0 ? `Your bags are full, so the ${name} stays behind.` : `You receive the ${name}.` });
  } else {
    emit({ type: 'log', text: `${def.name} is done.` });
  }
}

export function sellAllOf(state: GameState, content: ContentDb, itemId: string, emit: Emit): void {
  const have = countItem(state, itemId);
  const item = content.items[itemId];
  if (!have || !item) {
    emit({ type: 'log', text: 'You have none to sell.' });
    return;
  }
  takeItems(state, itemId, have);
  const paid = item.value * have;
  state.copper += paid;
  emit({ type: 'coin', copper: paid });
  emit({ type: 'log', text: `You sell ${have} ${item.name}${have === 1 ? '' : 's'} for ${paid} copper.` });
}

/** Rage holds still for two minutes after combat, then fades gently. */
export const RAGE_GRACE_MS = 120_000;
export const RAGE_DECAY_PER_SEC = 1;

/** The smith is at the anvil about two talks in five, and then he will not haggle. */
export function ivarIsBusy(state: GameState): boolean {
  const bucket = Math.floor(state.timeMs / 20000);
  const n = Math.imul((bucket + 1) ^ state.seed, 0x9e3779b1) >>> 0;
  return n % 5 < 2;
}

/** Ivar shaves the slate when he is the one selling. Marta and everyone else take the listed price. */
export function askPrice(npcId: string, list: number): number {
  if (npcId !== 'ivar') return list;
  return Math.max(1, Math.round(list * 0.8));
}

export function mobRespawnDelay(state: GameState, content: ContentDb, named: boolean, rare = false): number {
  const base = rare ? content.tuning.rareRespawnMs : named ? content.tuning.namedRespawnMs : content.tuning.mobRespawnMs;
  const jitter = rare ? content.tuning.rareRespawnJitterMs : named ? content.tuning.namedRespawnJitterMs : content.tuning.mobRespawnJitterMs;
  return base + Math.floor(roll(state) * Math.max(0, jitter));
}

export function openInspect(state: GameState, title: string, body: string): void {
  state.ui = { panel: 'inspect', npcId: null, nodeId: null, title, body };
  state.input.dest = null;
  state.input.pendingInteract = null;
  state.input.pendingSign = null;
  state.input.x = 0;
  state.input.y = 0;
  getPlayer(state).path = [];
}

function defenseOf(state: GameState, content: ContentDb, actor: Actor): number {
  if (actor.kind === 'player') return state.ac + state.level * 2;
  const mob = content.mobs[actor.defId];
  return (mob?.ac ?? 0) + actor.level * 2;
}

function acOf(state: GameState, content: ContentDb, actor: Actor): number {
  if (actor.kind === 'player') return state.ac;
  return content.mobs[actor.defId]?.ac ?? 0;
}

export function addHate(state: GameState, content: ContentDb, map: MapData, mob: Actor, targetId: string, amount: number, emit: Emit): void {
  const fresh = mob.hate.length === 0;
  let entry = mob.hate.find((hate) => hate.id === targetId);
  if (!entry) {
    entry = { id: targetId, amount: 0 };
    mob.hate.push(entry);
  }
  entry.amount += amount;
  if (!fresh) return;
  emit({ type: 'aggro', actorId: mob.id });
  const def = content.mobs[mob.defId];
  if (!def?.social || isHarmlessWildlife(def)) return;
  for (const other of state.actors) {
    if (other === mob || other.kind !== 'mob' || !other.alive) continue;
    if (other.social !== def.social || other.hate.length > 0) continue;
    if (dist(other, mob) > def.assistRange) continue;
    if (conColor(state.level, other.level) === 'gray') continue;
    if (!lineOfSight(map, other.x, other.y, mob.x, mob.y)) continue;
    other.hate.push({ id: targetId, amount: content.tuning.assistHate });
    other.ai = 'chase';
    emit({ type: 'aggro', actorId: other.id });
  }
}

export function topHateTarget(state: GameState, mob: Actor): Actor | null {
  let best: { actor: Actor; amount: number } | null = null;
  for (const hate of mob.hate) {
    const actor = findActor(state, hate.id);
    if (!actor || !actor.alive) continue;
    if (!best || hate.amount > best.amount) best = { actor, amount: hate.amount };
  }
  return best?.actor ?? null;
}

export function resolveStrike(
  state: GameState,
  content: ContentDb,
  map: MapData,
  source: Actor,
  target: Actor,
  dice: Dice,
  attack: number,
  alwaysHit: boolean,
  verb: string,
  emit: Emit,
  flags?: { signature?: boolean },
): void {
  if (!target.alive || state.dead) return;
  if (target.kind === 'player' && (state.invulnMs > 0 || (state.gm?.on && state.gm.invulnerable) || holdsPeace(state, map, target.x, target.y))) return;
  if (source.kind === 'player' && holdsPeace(state, map, source.x, source.y)) return;
  emit({ type: 'swing', actorId: source.id });
  const chance = alwaysHit
    ? 1
    : hitChance(attack, source.level, defenseOf(state, content, target), target.level, content.tuning);
  if (target.ally && (source.kind === 'player' || source.ally)) return;
  if (source.ally && target.kind === 'player') return;
  if (target.kind === 'player' && state.evadeMs > 0 && roll(state) < 0.45) {
    emit({ type: 'miss', targetId: target.id, sourceId: source.id });
    emit({ type: 'log', text: 'You slip the blow.' });
    frostTrail(state, source, emit);
    return;
  }
  if (roll(state) > chance) {
    emit({ type: 'miss', targetId: target.id, sourceId: source.id });
    const line =
      source.kind === 'player'
        ? `You miss ${objectName(target)}.`
        : `${cap(subject(source))} misses ${objectName(target)}.`;
    if (combatLogNear(state, source, target)) emit({ type: 'log', text: line });
    if (target.kind === 'player') frostTrail(state, source, emit);
    return;
  }
  let damage = rollDice(state, dice) - Math.floor(acOf(state, content, target) / content.tuning.acMitigate);
  if (source.kind === 'player' && state.powerMs > 0) damage += 3;
  if (damage < 1) damage = 1;
  if (target.kind === 'player' && state.aegisMs > 0) damage = Math.max(1, Math.floor(damage * 0.7));
  const critChance =
    source.kind === 'player'
      ? content.tuning.critBase + state.stats.dex * content.tuning.critPerDex + (state.gear?.crit ?? 0)
      : (content.mobs[source.defId]?.crit ?? 0.04);
  const crit = roll(state) < critChance;
  if (crit) damage = Math.max(1, Math.floor(damage * content.tuning.critMult));
  target.hp -= damage;
  if (source.kind === 'player') state.dps = notePlayerDamage(state.dps, state.timeMs, damage);
  if (target.kind === 'player') standUp(state, emit);
  emit({ type: 'damage', targetId: target.id, sourceId: source.id, amount: damage, crit });
  if (source.kind === 'player' || source.pet) target.playerTouched = true;
  noteSiegeHit(state, source, target);
  const how = crit ? ' hard' : '';
  const line =
    source.kind === 'player'
      ? `You ${verb} ${objectName(target)}${how} for ${damage}.`
      : `${cap(subject(source))} ${verb} ${objectName(target)}${how} for ${damage}.`;
  if (combatLogNear(state, source, target)) emit({ type: 'log', text: line });
  state.outOfCombatMs = 0;
  if (source.kind === 'player' && (state.gear?.lifesteal ?? 0) > 0 && target.kind === 'mob') {
    const leech = Math.floor(damage * state.gear.lifesteal);
    if (leech > 0) {
      const player = getPlayer(state);
      const gained = Math.min(leech, player.maxHp - player.hp);
      if (gained > 0) {
        player.hp += gained;
        emit({ type: 'heal', targetId: player.id, amount: gained });
      }
    }
  }
  if (source.kind === 'player' && flags?.signature && hasUnique(state, 'smite_leech')) {
    const player = getPlayer(state);
    const gained = Math.min(Math.max(1, Math.floor(damage * 0.3)), player.maxHp - player.hp);
    if (gained > 0) {
      player.hp += gained;
      emit({ type: 'heal', targetId: player.id, amount: gained });
    }
  }
  if (source.kind === 'player' && content.classes[state.classId]?.resource === 'rage') {
    state.focus = Math.min(state.focusMax, state.focus + Math.max(2, Math.floor(damage / 2)));
  }
  if (target.kind === 'mob') addHate(state, content, map, target, source.id, damage, emit);
  if (target.hp <= 0) finishKill(state, content, map, source, target, emit);
}

/** The raider this city's gate guard is fighting. Null once the raid is over. */
function activeRaiderId(state: GameState): string | null {
  const raid = state.raid;
  if (!raid || raid.rewarded) return null;
  return prologuePlace(raid.zoneId)?.raiderId ?? 'raid_goblin';
}

/** A dead opening raider counts once, whoever landed the blow. */
function creditRaidKill(state: GameState, target: Actor): void {
  const raid = state.raid;
  if (!raid || raid.rewarded || target.raidCounted) return;
  if (target.defId !== activeRaiderId(state)) return;
  target.raidCounted = true;
  state.raid = { ...raid, killed: Math.min(raid.total, raid.killed + 1) };
}

function noteQuestKill(state: GameState, content: ContentDb, defId: string, emit: Emit): void {
  for (const def of content.quests) {
    if (!def.killId || (def.killId !== defId && !(def.killId === 'den_wolf' && countsAsDenKill(defId)))) continue;
    const quest = state.quests[def.id];
    if (!quest || quest.stage !== 'active' || quest.progress >= def.need) continue;
    quest.progress += 1;
    if (quest.progress >= def.need) emit({ type: 'log', text: `${def.name}: the count is met.` });
  }
}

function cap(text: string): string {
  return text.charAt(0).toUpperCase() + text.slice(1);
}

function finishKill(state: GameState, content: ContentDb, map: MapData, source: Actor, target: Actor, emit: Emit): void {
  target.hp = 0;
  target.alive = false;
  target.hate = [];
  target.path = [];
  emit({ type: 'death', actorId: target.id });
  if (target.kind === 'player') {
    if (state.anchorMs > 0) {
      state.anchorMs = 0;
      target.alive = true;
      target.hp = Math.max(1, Math.floor(target.maxHp * 0.4));
      target.hate = [];
      emit({ type: 'heal', targetId: target.id, amount: target.hp });
      emit({ type: 'log', text: 'The last light pulls you back.' });
      return;
    }
    state.dead = true;
    state.deathMs = content.tuning.respawnDelayMs;
    state.autoAttack = false;
    state.petFocus = null;
    state.petYield = false;
    if (state.petOrder === 'attack') state.petOrder = state.petStance;
    state.dps = emptyDpsMeter();
    state.sitting = false;
    state.input.dest = null;
    state.input.pendingInteract = null;
    emit({ type: 'playerDeath' });
    emit({ type: 'log', text: 'The cold takes you.' });
    return;
  }
  target.corpseMs = content.tuning.corpseFadeMs;
  target.respawnMs = target.pet ? 20000 : content.tuning.mobRespawnMs;
  creditRaidKill(state, target);
  creditSiegeKill(state, target);
  const helped = playerHelped(source, target);
  if (helped) noteQuestKill(state, content, target.defId, emit);
  if (helped) notePhoneKill(state, content, target.defId, emit);
  const player = getPlayer(state);
  if (helped || Math.hypot(target.x - player.x, target.y - player.y) <= 180) {
    emit({ type: 'log', text: `${cap(subject(target))} falls.` });
  }
  if (state.targetId === target.id) {
    state.targetId = null;
    if (state.autoAttackOffOnKill) state.autoAttack = false;
  }
  if (state.petFocus === target.id) {
    state.petFocus = null;
    if (state.petOrder === 'attack') state.petOrder = state.petStance;
  }
  for (const actor of state.actors) {
    if (actor.kind === 'mob') actor.hate = actor.hate.filter((hate) => hate.id !== target.id);
  }
  if (!helped) return;
  if (content.classes[state.classId]?.resource === 'rage') {
    const player = getPlayer(state);
    const healed = Math.min(4 + state.level, player.maxHp - player.hp);
    if (healed > 0) {
      player.hp += healed;
      emit({ type: 'heal', targetId: player.id, amount: healed });
      emit({ type: 'log', text: `The kill puts ${healed} health back in you.` });
    }
  }
  const def = content.mobs[target.defId];
  if (!def) return;
  grantXp(state, content, xpYield(state.level, def.level, def.xp), emit);
  dropLoot(state, content, map, target, emit);
  if (target.scripted) target.respawnMs = 86_400_000;
  else if (!target.pet) target.respawnMs = mobRespawnDelay(state, content, def.named === true, def.rare === true);
}

/** Drop the current target. Used by the game master panel. */
export function slayTarget(state: GameState, content: ContentDb, map: MapData, emit: Emit): boolean {
  const target = findActor(state, state.targetId);
  if (!target || !target.alive || target.kind === 'player') return false;
  finishKill(state, content, map, getPlayer(state), target, emit);
  return true;
}

export function grantXp(state: GameState, content: ContentDb, amount: number, emit: Emit): void {
  if (amount <= 0 || state.level >= content.tuning.levelCap) return;
  state.xp += amount;
  emit({ type: 'log', text: `You gain ${amount} experience.` });
  while (state.level < content.tuning.levelCap && state.xp >= xpToNext(content, state.level)) {
    state.xp -= xpToNext(content, state.level);
    state.level += 1;
    const player = getPlayer(state);
    player.level = state.level;
    refreshGear(state, content);
    player.hp = player.maxHp;
    state.mana = state.maxMana;
    if (content.classes[state.classId]?.resource === 'guile') state.focus = state.focusMax;
    syncCompanion(state, content);
    emit({ type: 'level', level: state.level });
    emit({ type: 'log', text: `You reach level ${state.level}. The cold feels a little thinner.` });
  }
}

function dropLoot(state: GameState, content: ContentDb, map: MapData, mob: Actor, emit: Emit): void {
  const def = content.mobs[mob.defId];
  if (!def) return;
  let droppedGear = false;
  const bonus = pityBonus(state, def.id);
  const forceGear = pityForcesGear(state, def);
  const pushDrop = (itemId: string, qty: number) => {
    const spot = scatter(state, map, mob.x, mob.y);
    const dropped = rollDropStack(state, content, itemId, qty, def);
    const rarity = rarityOf(content.items[itemId], dropped.rarity);
    state.ground.push({
      id: nextEntityId(state, 'ground'),
      x: spot.x,
      y: spot.y,
      itemId,
      qty,
      copper: 0,
      ageMs: 0,
      notifiedFull: false,
      rarity: dropped.rarity,
      affixes: dropped.affixes,
      unique: dropped.unique,
    });
    const name = content.items[itemId]?.name ?? itemId;
    emit({ type: 'drop', x: spot.x, y: spot.y, rarity, itemId, name });
    if (isGearItem(content.items[itemId])) droppedGear = true;
  };
  for (const entry of def.loot) {
    const gear = isGearItem(content.items[entry.itemId]);
    const chance = gear && (def.named || def.rare) ? Math.min(1, entry.chance + bonus) : entry.chance;
    if (roll(state) > chance) continue;
    const span = entry.max - entry.min + 1;
    const qty = entry.min + Math.floor(roll(state) * span);
    if (qty <= 0) continue;
    pushDrop(entry.itemId, qty);
  }
  if (forceGear && !droppedGear) {
    const gear = def.loot.find((entry) => isGearItem(content.items[entry.itemId]));
    if (gear) pushDrop(gear.itemId, 1);
  }
  noteBossPity(state, def, droppedGear);
  if (def.coinMax > 0) {
    const span = def.coinMax - def.coinMin + 1;
    const copper = def.coinMin + Math.floor(roll(state) * span);
    if (copper > 0) {
      const spot = scatter(state, map, mob.x, mob.y);
      state.ground.push({
        id: nextEntityId(state, 'ground'),
        x: spot.x,
        y: spot.y,
        itemId: null,
        qty: 0,
        copper,
        ageMs: 0,
        notifiedFull: false,
      });
    }
  }
  void emit;
}

function scatter(state: GameState, map: MapData, x: number, y: number): { x: number; y: number } {
  const angle = roll(state) * Math.PI * 2;
  const mag = 4 + roll(state) * 8;
  return tryMove(map, x, y, Math.cos(angle) * mag, Math.sin(angle) * mag, 2, 2, false, undefined, false);
}


function unstickPet(map: MapData, mob: Actor, rx: number, ry: number): void {
  // A pet in the water is not stuck. Pulling them ashore would leave them behind the swimmer.
  if (isSwimming(map, mob.x, mob.y)) return;
  if (!bodyBlocked(map, mob.x, mob.y, rx, ry, false, 'swim')) return;
  for (let radius = 8; radius <= 48; radius += 8) {
    for (let step = 0; step < 8; step++) {
      const angle = (step / 8) * Math.PI * 2;
      const x = mob.x + Math.cos(angle) * radius;
      const y = mob.y + Math.sin(angle) * radius;
      if (bodyBlocked(map, x, y, rx, ry, false, 'swim')) continue;
      mob.x = x;
      mob.y = y;
      mob.path = [];
      mob.pathTx = -999;
      return;
    }
  }
}

function followPath(
  map: MapData,
  actor: Actor,
  goal: { x: number; y: number },
  speed: number,
  forMob: boolean,
  rx: number,
  ry: number,
  passage?: Passage,
): void {
  const goalTile = tileOf(map, goal.x, goal.y);
  if (actor.pathTx !== goalTile.tx || actor.pathTy !== goalTile.ty) {
    actor.path = findPath(map, actor.x, actor.y, goal.x, goal.y, forMob, passage, actorHigh(map, actor));
    actor.pathTx = goalTile.tx;
    actor.pathTy = goalTile.ty;
    actor.stuck = 0;
  }
  const waypoint = actor.path[0] ?? goal;
  let dx = waypoint.x - actor.x;
  let dy = waypoint.y - actor.y;
  let distance = Math.hypot(dx, dy);
  if (distance < 5 && actor.path.length) {
    actor.path.shift();
    const next = actor.path[0] ?? goal;
    dx = next.x - actor.x;
    dy = next.y - actor.y;
    distance = Math.hypot(dx, dy);
  }
  if (distance < 0.5) return;
  const step = Math.min(speed, distance);
  const beforeX = actor.x;
  const beforeY = actor.y;
  const moved = tryMove(map, actor.x, actor.y, (dx / distance) * step, (dy / distance) * step, rx, ry, forMob, passage, actorHigh(map, actor));
  actor.facing = facingOf(moved.x - actor.x, moved.y - actor.y, actor.facing);
  actor.x = moved.x;
  actor.y = moved.y;
  settleActorHeight(map, actor);
  if (actor.x === beforeX && actor.y === beforeY) {
    actor.stuck += 1;
    if (actor.stuck > 8) {
      actor.path.shift();
      actor.stuck = 0;
      actor.pathTx = -999;
    }
  } else {
    actor.stuck = 0;
  }
}

function approachPoint(from: Actor, target: Actor, range: number): { x: number; y: number } {
  const dx = from.x - target.x;
  const dy = from.y - target.y;
  const distance = Math.hypot(dx, dy) || 1;
  return { x: target.x + (dx / distance) * range, y: target.y + (dy / distance) * range };
}

function clampFeet(map: MapData, actor: { x: number; y: number }): void {
  const maxX = map.width * map.tileWidth;
  const maxY = map.height * map.tileWidth;
  actor.x = Math.max(0, Math.min(maxX, actor.x));
  actor.y = Math.max(0, Math.min(maxY, actor.y));
}

export function movement(state: GameState, content: ContentDb, map: MapData, emit: Emit): void {
  const player = getPlayer(state);
  const tuning = content.tuning;
  const pace = state.gm?.on ? Math.min(8, Math.max(0.25, state.gm.speed || 1)) : 1;
  const ghost = state.gm?.on === true && state.gm.noclip;
  const wet = !ghost && isSwimming(map, player.x, player.y);
  const speed = tuning.playerSpeed * pace * (wet ? SWIM_SPEED : 1) * (TICK_MS / 1000);
  const steering = state.input.x !== 0 || state.input.y !== 0;
  if (wet && state.sitting) standUp(state, emit);
  if (state.sitting && (steering || state.input.dest)) standUp(state, emit);
  if (steering) {
    state.input.dest = null;
    state.input.pendingInteract = null;
    player.path = [];
    player.pathTx = -999;
    const length = Math.hypot(state.input.x, state.input.y);
    if (ghost) {
      player.x += (state.input.x / length) * speed;
      player.y += (state.input.y / length) * speed;
      player.facing = facingOf(state.input.x, state.input.y, player.facing);
      clampFeet(map, player);
      return;
    }
    const moved = tryMove(
      map,
      player.x,
      player.y,
      (state.input.x / length) * speed,
      (state.input.y / length) * speed,
      tuning.footRx,
      tuning.footRy,
      false,
      'swim',
      actorHigh(map, player),
    );
    player.facing = facingOf(moved.x - player.x, moved.y - player.y, player.facing);
    player.x = moved.x;
    player.y = moved.y;
    settleActorHeight(map, player);
    return;
  }

  if (state.autoMoveTarget && state.autoAttack && !wet && state.targetId && !state.input.dest && !holdsPeace(state, map, player.x, player.y)) {
    const target = findActor(state, state.targetId);
    if (target?.alive && target.kind === 'mob') {
      const profile = weaponProfile(state, content);
      const gap = dist(player, target);
      const los = !profile.ranged || lineOfSight(map, player.x, player.y, target.x, target.y);
      if (gap > profile.reach || (profile.ranged && !los && gap > tuning.meleeRange)) {
        const stop = profile.ranged && los ? Math.max(tuning.meleeRange, profile.reach - 12) : Math.max(8, tuning.meleeRange - 4);
        state.input.dest = approachPoint(player, target, stop);
        standUp(state, emit);
      } else {
        player.path = [];
        player.facing = facingOf(target.x - player.x, target.y - player.y, player.facing);
      }
    }
  }

  if (state.input.pendingInteract) {
    const npc = findActor(state, state.input.pendingInteract);
    if (npc && dist(player, npc) <= tuning.interactRange) {
      if (npc.ally && !npc.pet && npc.defId === 'town_guard') {
        state.input.pendingInteract = null;
        state.input.dest = null;
        player.path = [];
        state.ui = { panel: 'dialogue', npcId: npc.id, nodeId: 'gate-guard', title: 'Gate guard', body: null };
        return;
      }
      openDialogue(state, content, npc, emit);
      return;
    }
  }
  if (state.input.pendingInteract && !findActor(state, state.input.pendingInteract)) {
    const ladder = ladderAt(map, player.x, player.y, actorHigh(map, player));
    if (ladder && ladder.toX !== undefined && ladder.toY !== undefined && Math.hypot(player.x - ladder.x, player.y - ladder.y) <= 28) {
      climbLadder(player, map, ladder);
      state.input.dest = null;
      state.input.pendingInteract = null;
      state.portalLockMs = 900;
      state.ladderHold = true;
      emit({ type: 'log', text: 'You climb the ladder.' });
      return;
    }
    if (nearPostern(map, player.x, player.y, 36)) {
      state.input.pendingInteract = null;
      state.ui = { panel: 'dialogue', npcId: null, nodeId: 'city-postern', title: 'Postern door', body: posternText() };
      return;
    }
    if (gatesClosedAt(worldHour(state)) && nearestCityGate(map, player.x, player.y, 52)) {
      state.input.pendingInteract = null;
      state.ui = { panel: 'dialogue', npcId: null, nodeId: 'city-gate', title: 'Night gate', body: gateHailText(state, map) };
      return;
    }
  }
  if (state.input.pendingSign) {
    const sign = map.spawns.find((spawn) => spawn.kind === 'sign' && spawn.name === state.input.pendingSign);
    if (sign && dist(player, sign) <= 36) {
      const berth = berthForSign(map.zoneId, sign.name);
      if (berth) {
        openVoyage(state, berth.portId, berth.dockId);
        return;
      }
      if (sign.name === 'Frozen journal') {
        const quest = state.quests.missing_scout;
        if (quest && quest.stage === 'active' && quest.progress < 1) {
          quest.progress = 1;
          emit({ type: 'log', text: 'The journal is in your hands. Sigrun should hear what it says.' });
        }
      }
      openInspect(state, sign.name, sign.text ?? sign.name);
      return;
    }
  }

  if (!state.input.dest) return;
  if (ghost) {
    const dx = state.input.dest.x - player.x;
    const dy = state.input.dest.y - player.y;
    const gap = Math.hypot(dx, dy) || 1;
    const step = Math.min(speed, gap);
    player.x += (dx / gap) * step;
    player.y += (dy / gap) * step;
    player.facing = facingOf(dx, dy, player.facing);
    clampFeet(map, player);
    if (gap <= speed + 1) state.input.dest = null;
    return;
  }
  followPath(map, player, state.input.dest, speed, false, tuning.footRx, tuning.footRy, 'swim');
  if (dist(player, state.input.dest) < 6) {
    state.input.dest = null;
    player.path = [];
  }
}

function sigrunNode(state: GameState, content: ContentDb): string {
  const teeth = state.quests.teeth_at_the_gate;
  const scout = state.quests.missing_scout;
  const cairns = state.quests.icebound_cairns;
  const rime = state.quests.rimeheart;
  const need = (id: string) => content.quests.find((quest) => quest.id === id)?.need ?? 1;
  if (!teeth || teeth.stage === 'none') return 'start';
  if (teeth.stage === 'active') return 'teeth_active';
  if (!scout || scout.stage === 'none') return 'after_teeth';
  if (scout.stage === 'active') return scout.progress >= need('missing_scout') ? 'scout_ready' : 'scout_active';
  if (!cairns || cairns.stage === 'none') return 'after_scout';
  if (cairns.stage === 'active') return 'cairns_active';
  if (!rime || rime.stage === 'none') return 'after_cairns';
  if (rime.stage === 'active') return rime.progress >= need('rimeheart') ? 'rime_ready' : 'rime_active';
  const road = state.quests.the_open_road;
  if (!road || road.stage === 'none') return 'after_rime';
  if (road.stage === 'active') return 'road_active';
  return 'done';
}

function karaNode(state: GameState, content: ContentDb): string {
  const need = (id: string) => content.quests.find((quest) => quest.id === id)?.need ?? 1;
  const quest = (id: string) => state.quests[id];
  const road = quest('the_open_road');
  if (road?.stage === 'active') return road.progress >= 1 ? 'road_ready' : 'start';
  const wolves = quest('pass_wolves');
  if (!wolves || wolves.stage === 'none') return 'start';
  if (wolves.stage === 'active') return wolves.progress >= need('pass_wolves') ? 'wolves_ready' : 'wolves_active';
  const scouts = quest('ogre_scouts');
  if (!scouts || scouts.stage === 'none') return 'after_wolves';
  if (scouts.stage === 'active') return scouts.progress >= need('ogre_scouts') ? 'scouts_ready' : 'scouts_active';
  const toll = quest('grimhilds_toll');
  if (!toll || toll.stage === 'none') return 'after_scouts';
  if (toll.stage === 'active') return toll.progress >= need('grimhilds_toll') ? 'toll_ready' : 'toll_active';
  const tarn = quest('tarn_shards');
  if (!tarn || tarn.stage !== 'done') return 'after_toll';
  const skarn = quest('one_tusk');
  if (!skarn || skarn.stage === 'none') return 'after_tarn';
  if (skarn.stage === 'active') return skarn.progress >= need('one_tusk') ? 'skarn_ready' : 'skarn_active';
  const fang = quest('the_fang');
  if (!fang || fang.stage === 'none') return 'after_skarn';
  if (fang.stage === 'active') return fang.progress >= need('the_fang') ? 'fang_ready' : 'fang_active';
  const mouth = quest('cold_mouth');
  if (!mouth || mouth.stage === 'none') return 'after_fang';
  if (mouth.stage === 'active') return 'mouth_active';
  const vault = quest('the_black_vault');
  if (vault?.stage === 'active' && vault.progress >= need('the_black_vault')) return 'vault_ready';
  if (vault?.stage === 'done') return 'done';
  return 'after_mouth';
}

function steppedNode(
  state: GameState,
  content: ContentDb,
  steps: { id: string; active: string; ready: string; next: string }[],
  done: string,
): string {
  const need = (id: string) => content.quests.find((quest) => quest.id === id)?.need ?? 1;
  for (let i = 0; i < steps.length; i++) {
    const step = steps[i];
    const quest = state.quests[step.id];
    if (!quest || quest.stage === 'none') return i === 0 ? 'start' : step.next;
    if (quest.stage === 'active') return quest.progress >= need(step.id) ? step.ready : step.active;
  }
  return done;
}

function ormNode(state: GameState, content: ContentDb): string {
  const toll = state.quests.grimhilds_toll;
  const tarn = state.quests.tarn_shards;
  const need = content.quests.find((quest) => quest.id === 'tarn_shards')?.need ?? 6;
  if (!toll || toll.stage !== 'done') return 'start';
  if (!tarn || tarn.stage === 'none') return 'offer';
  if (tarn.stage === 'active') return tarn.progress >= need ? 'tarn_ready' : 'tarn_active';
  return 'after';
}

function yrsaNode(state: GameState, content: ContentDb): string {
  const cairns = state.quests.icebound_cairns;
  const need = content.quests.find((quest) => quest.id === 'icebound_cairns')?.need ?? 8;
  if (cairns?.stage === 'active' && cairns.progress >= need) return 'reward';
  if (cairns?.stage === 'done') return 'after';
  return 'start';
}

export function openDialogue(state: GameState, content: ContentDb, npc: Actor, _emit: Emit): void {
  const def = content.npcs[npc.defId];
  if (!def) return;
  const refused = trainerRefusal(content, def, activeClassIds(state));
  if (refused) {
    const player = getPlayer(state);
    state.input.dest = null;
    state.input.pendingInteract = null;
    state.input.x = 0;
    state.input.y = 0;
    player.path = [];
    player.facing = facingOf(npc.x - player.x, npc.y - player.y, player.facing);
    return;
  }
  let nodeId = 'start';
  if (npc.defId === 'sigrun') nodeId = sigrunNode(state, content);
  else if (npc.defId === 'kara') {
    const road = state.quests.the_open_road;
    if (road?.stage === 'active' && road.progress < 1) {
      road.progress = 1;
      _emit({ type: 'log', text: 'Kara has Sigrun\'s count. The pass is walked.' });
    }
    nodeId = karaNode(state, content);
  } else if (npc.defId === 'orm') nodeId = ormNode(state, content);
  else if (npc.defId === 'brand') nodeId = state.quests.teeth_at_the_gate?.stage === 'active' ? 'quest' : 'start';
  else if (npc.defId === 'yrsa') nodeId = yrsaNode(state, content);
  else if (npc.defId === 'eirik') {
    const quest = state.quests.wolf_pelts;
    if (quest.stage === 'done') nodeId = 'done';
    else if (quest.stage === 'active') nodeId = 'active';
  }   else if (npc.defId === 'ivar' && ivarIsBusy(state)) {
    nodeId = 'busy';
  } else if (npc.defId === 'aldric') {
    nodeId = steppedNode(state, content, [
      { id: 'lane_hares', active: 'hares_active', ready: 'hares_ready', next: 'after_hares' },
      { id: 'lane_wolves', active: 'wolves_active', ready: 'wolves_ready', next: 'after_hares' },
    ], 'done');
  } else if (npc.defId === 'odda') {
    nodeId = steppedNode(state, content, [
      { id: 'graymoor_boars', active: 'boars_active', ready: 'boars_ready', next: 'after_boars' },
      { id: 'hask_the_reeve', active: 'hask_active', ready: 'hask_ready', next: 'after_boars' },
    ], 'done');
  } else if (npc.defId === 'osric') {
    nodeId = steppedNode(state, content, [
      { id: 'pine_road', active: 'road_active', ready: 'road_ready', next: 'after_road' },
      { id: 'captain_malrek', active: 'malrek_active', ready: 'malrek_ready', next: 'after_road' },
    ], 'done');
  } else if (npc.defId === 'sere') {
    nodeId = steppedNode(state, content, [
      { id: 'weald_wolves', active: 'wolves_active', ready: 'wolves_ready', next: 'after_wolves' },
      { id: 'lark_the_poacher', active: 'lark_active', ready: 'lark_ready', next: 'after_wolves' },
    ], 'done');
  } else if (npc.defId === 'halden') {
    nodeId = steppedNode(state, content, [
      { id: 'amber_hart', active: 'hart_active', ready: 'hart_ready', next: 'start' },
    ], 'done');
  } else if (npc.defId === 'anwen') {
    nodeId = steppedNode(state, content, [
      { id: 'cold_mouth', active: 'mouth_active', ready: 'mouth_ready', next: 'start' },
      { id: 'gallery_magister', active: 'gallery_active', ready: 'gallery_ready', next: 'offer_gallery' },
      { id: 'the_black_vault', active: 'vault_active', ready: 'after', next: 'offer_vault' },
    ], 'after');
  } else if (npc.defId === 'sella') {
    nodeId = steppedNode(state, content, [
      { id: 'slope_wolves', active: 'wolves_active', ready: 'wolves_ready', next: 'start' },
      { id: 'kragg_ashhand', active: 'kragg_active', ready: 'kragg_ready', next: 'after_wolves' },
    ], 'done');
  } else if (npc.defId === 'durgan') {
    nodeId = steppedNode(state, content, [
      { id: 'old_slate', active: 'slate_active', ready: 'slate_ready', next: 'start' },
    ], 'done');
  } else if (npc.defId === 'brynn') {
    nodeId = steppedNode(state, content, [
      { id: 'ash_pack', active: 'ash_active', ready: 'ash_ready', next: 'start' },
      { id: 'korrag_scorched', active: 'korrag_active', ready: 'korrag_ready', next: 'after_ash' },
      { id: 'skreeva_matriarch', active: 'skreeva_active', ready: 'skreeva_ready', next: 'after_korrag' },
      { id: 'vyrmathax_elder', active: 'elder_active', ready: 'elder_ready', next: 'after_skreeva' },
    ], 'done');
  } else if (npc.defId === 'sylven') {
    nodeId = steppedNode(state, content, [
      { id: 'green_wolves', active: 'wolves_active', ready: 'wolves_ready', next: 'start' },
      { id: 'puck_snare', active: 'puck_active', ready: 'puck_ready', next: 'after_wolves' },
    ], 'done');
  } else if (npc.defId === 'vaela') {
    nodeId = steppedNode(state, content, [
      { id: 'mossantler', active: 'hart_active', ready: 'hart_ready', next: 'start' },
    ], 'done');
  } else if (npc.defId === 'oswin') {
    nodeId = steppedNode(state, content, [
      { id: 'hill_pack', active: 'wolves_active', ready: 'wolves_ready', next: 'start' },
      { id: 'rusk_hollow', active: 'rusk_active', ready: 'rusk_ready', next: 'after_wolves' },
    ], 'done');
  } else if (npc.defId === 'edric') {
    nodeId = steppedNode(state, content, [
      { id: 'old_marrow', active: 'marrow_active', ready: 'marrow_ready', next: 'start' },
    ], 'done');
  } else if (npc.defId === 'grukka') {
    nodeId = steppedNode(state, content, [
      { id: 'valley_wolves', active: 'wolves_active', ready: 'wolves_ready', next: 'start' },
      { id: 'brug_toll', active: 'brug_active', ready: 'brug_ready', next: 'after_wolves' },
    ], 'done');
  } else if (npc.defId === 'skaal') {
    nodeId = steppedNode(state, content, [
      { id: 'ash_drakes', active: 'drakes_active', ready: 'drakes_ready', next: 'start' },
      { id: 'cindermaw', active: 'maw_active', ready: 'maw_ready', next: 'after_drakes' },
    ], 'done');
  }
  const tree = content.dialogue[def.dialogue];
  const elf = state.raceId === 'wood_elf' || state.raceId === 'high_elf';
  if (tree?.outsider && !elf && nodeId === 'start') nodeId = 'outsider';
  state.ui = { panel: 'dialogue', npcId: npc.id, nodeId, title: null, body: null };
  state.input.dest = null;
  state.input.pendingInteract = null;
  state.input.x = 0;
  state.input.y = 0;
  const player = getPlayer(state);
  player.path = [];
  player.facing = facingOf(npc.x - player.x, npc.y - player.y, player.facing);
}

function liveFoe(actor: Actor | null | undefined): actor is Actor {
  return !!actor && actor.alive && actor.kind === 'mob' && !actor.pet;
}

function foeHates(actor: Actor, ids: string[]): boolean {
  return actor.hate.some((hate) => ids.includes(hate.id));
}

/** Auto-attack is an engagement. A selected target, with no swing, is not. */
function playerEngagedFoe(state: GameState, map: MapData): Actor | null {
  const player = getPlayer(state);
  if (state.dead || !player.alive || holdsPeace(state, map, player.x, player.y) || isSwimming(map, player.x, player.y)) return null;
  if (!state.autoAttack) return null;
  const target = findActor(state, state.targetId);
  return liveFoe(target) ? target : null;
}

function nearestAttacker(state: GameState, pet: Actor): Actor | null {
  const player = getPlayer(state);
  const ids = [player.id, pet.id];
  let best: Actor | null = null;
  let bestDist = Infinity;
  for (const actor of state.actors) {
    if (!liveFoe(actor)) continue;
    if (!foeHates(actor, ids)) continue;
    const gap = dist(pet, actor);
    if (gap < bestDist) {
      best = actor;
      bestDist = gap;
    }
  }
  return best;
}

function petDefends(state: GameState): boolean {
  return state.petStance !== 'hold' && !state.petYield;
}

function calmForPet(state: GameState, map: MapData, pet: Actor): boolean {
  return !playerEngagedFoe(state, map) && !nearestAttacker(state, pet);
}

function releasePetAttack(state: GameState): void {
  if (state.petOrder === 'attack') state.petOrder = state.petStance;
  state.petFocus = null;
}

/** Follow and guard defend. Hold never does. Attack is one target, then the stance. */
function steerPet(state: GameState, content: ContentDb, map: MapData, mob: Actor, player: Actor, emit: Emit): void {
  const tuning = content.tuning;
  const def = content.mobs[mob.defId];
  if (!def) return;
  const petWet = isSwimming(map, mob.x, mob.y);
  const masterWet = isSwimming(map, player.x, player.y);
  const speed = Math.max(def.speed ?? 60, tuning.playerSpeed + 8) * (petWet ? SWIM_SPEED : 1) * (TICK_MS / 1000);
  mob.homeX = player.x;
  mob.homeY = player.y;
  mob.dormant = false;
  unstickPet(map, mob, tuning.footRx, tuning.footRy);
  const stepTo = (goal: { x: number; y: number }) => followPath(map, mob, goal, speed, false, tuning.footRx, tuning.footRy, 'swim');

  if (state.petOrder === 'attack' && !liveFoe(findActor(state, state.petFocus))) releasePetAttack(state);
  if (state.petYield && calmForPet(state, map, mob)) state.petYield = false;

  const parked = state.petStance === 'guard' || state.petStance === 'sit';
  if (parked && !state.petHold) state.petHold = { x: mob.x, y: mob.y };
  if (!parked) state.petHold = null;

  if (masterWet || state.dead || !player.alive) {
    if (parked && state.petHold) {
      if (dist(mob, state.petHold) > 8) stepTo(state.petHold);
      else mob.path = [];
      return;
    }
    if (dist(mob, player) > 26) stepTo(approachPoint(mob, player, 18));
    else mob.path = [];
    return;
  }

  let foe: Actor | null = null;
  if (state.petOrder === 'attack') {
    const commanded = findActor(state, state.petFocus);
    foe = liveFoe(commanded) ? commanded : null;
  } else if (petDefends(state)) {
    const engaged = playerEngagedFoe(state, map);
    if (engaged) foe = engaged;
    else {
      const current = findActor(state, state.petFocus);
      if (liveFoe(current) && foeHates(current, [player.id, mob.id])) foe = current;
      else foe = nearestAttacker(state, mob);
    }
    state.petFocus = foe?.id ?? null;
  } else {
    state.petFocus = null;
  }

  if (foe) {
    if (petWet || dist(mob, foe) > tuning.meleeRange) {
      stepTo(foe);
    } else {
      mob.path = [];
      mob.attackMs -= TICK_MS;
      mob.facing = facingOf(foe.x - mob.x, foe.y - mob.y, mob.facing);
      if (mob.attackMs <= 0) {
        mob.attackMs = def.delayMs;
        const swing = petStrike(def.damage, def.attack, mob.level);
        resolveStrike(state, content, map, mob, foe, swing.damage, swing.attack, false, def.verb, emit);
        if (!foe.alive && state.petFocus === foe.id) releasePetAttack(state);
      }
    }
    return;
  }

  if (parked && state.petHold) {
    if (dist(mob, state.petHold) > 8) stepTo(state.petHold);
    else mob.path = [];
    return;
  }
  if (dist(mob, player) > 26) stepTo(approachPoint(mob, player, 18));
  else mob.path = [];
}

export function ai(state: GameState, content: ContentDb, map: MapData, emit: Emit): void {
  refreshMobActivity(state, map);
  const player = getPlayer(state);
  const tuning = content.tuning;
  const playerHidden = state.dead || !player.alive || holdsPeace(state, map, player.x, player.y);
  // Crossing a gate hides the hero from new aggro, but a chase already underway
  // keeps going under the usual leash so the pack can be trained back to the guards.
  if (state.dead || !player.alive) {
    for (const actor of state.actors) {
      if (actor.kind !== 'mob') continue;
      const before = actor.hate.length;
      actor.hate = actor.hate.filter((hate) => hate.id !== player.id);
      if (before && actor.hate.length === 0 && dist(actor, { x: actor.homeX, y: actor.homeY }) > 8) actor.ai = 'return';
    }
  }

  for (const mob of state.actors) {
    if (mob.kind !== 'mob') continue;
    const def = content.mobs[mob.defId];
    if (!def) continue;
    if (!mob.alive) {
      mob.corpseMs -= TICK_MS;
      mob.respawnMs -= TICK_MS;
      continue;
    }
    if (mob.stunMs > 0) mob.stunMs = Math.max(0, mob.stunMs - TICK_MS);
    if (mob.charmMs > 0) {
      const before = mob.charmMs;
      mob.charmMs = Math.max(0, mob.charmMs - TICK_MS);
      if (before > 4000 && mob.charmMs <= 4000 && mob.pet) {
        emit({ type: 'log', text: `Your hold on ${objectName(mob)} is slipping!` });
      }
      if (mob.charmMs === 0 && mob.pet) {
        mob.pet = false;
        if (!mob.hate.some((hate) => hate.id === player.id)) mob.hate.push({ id: player.id, amount: 6 });
      }
    }
    if (mob.stunMs > 0) {
      mob.path = [];
      continue;
    }
    if (mob.pet) {
      // Pets are not hostiles. Safe tiles block mobs, which left the wolf stuck in the yard and unable to follow anyone out of Hoffender.
      steerPet(state, content, map, mob, player, emit);
      continue;
    }
    if (mob.ally) {
      const raider = activeRaiderId(state);
      const helpingRaid = Boolean(raider) && raidAtGate(state, state.zoneId);
      if (siegeActive(state, state.zoneId)) {
        const foe = state.actors.filter((actor) => actor.siegeRaider && actor.alive).sort((a, b) => dist(a, mob) - dist(b, mob))[0];
        if (foe && dist(mob, foe) < 320) mob.hate = [{ id: foe.id, amount: 10 }];
      } else if (helpingRaid) {
        const foe = state.actors.filter((actor) => actor.defId === raider && actor.alive).sort((a, b) => dist(a, mob) - dist(b, mob))[0];
        if (foe && dist(mob, foe) < 280) mob.hate = [{ id: foe.id, amount: 8 }];
        else mob.hate = mob.hate.filter((hate) => hate.id !== player.id);
      } else if (mob.defId === 'town_guard' && !mob.pet) {
        const gate = gateCenter(map);
        const foe = gate ? gateWatchFoe(state, content, gate) : null;
        if (foe) mob.hate = [{ id: foe.id, amount: 8 }];
        else mob.hate = [];
      } else if (wallGuard(mob.defId) && !mob.pet) {
        const foe = wallFoe(state, map, mob, mob.defId === 'wall_archer' ? 168 : 28);
        if (foe) mob.hate = [{ id: foe.id, amount: 8 }];
        else mob.hate = [];
      } else {
        mob.hate = mob.hate.filter((hate) => hate.id !== player.id);
      }
    } else if (activeRaiderId(state) && mob.defId === activeRaiderId(state)) {
      const guard = state.actors.find((actor) => actor.ally && actor.alive && actor.defId === 'town_guard');
      if (guard && dist(mob, guard) <= def.aggroRange && !mob.hate.some((hate) => hate.id === guard.id)) {
        mob.hate.push({ id: guard.id, amount: 3 });
      }
    } else if (mob.siegeRaider) {
      const guard = state.actors.find((actor) => actor.ally && actor.alive && actor.defId === 'town_guard');
      if (guard && !mob.hate.some((hate) => hate.id === guard.id)) mob.hate.push({ id: guard.id, amount: 5 });
    }
    if (state.gm?.on) mob.hate = [];
    if (mob.dormant) continue;
    if (mob.slowMs > 0) mob.slowMs = Math.max(0, mob.slowMs - TICK_MS);
    const pace = mob.slowMs > 0 ? mob.slowRate : 1;
    const home = { x: mob.homeX, y: mob.homeY };
    const target = topHateTarget(state, mob);
    if (target && dist(mob, home) > def.leash) {
      mob.hate = [];
      mob.ai = 'return';
    }
    const liveTarget = topHateTarget(state, mob);
    if (liveTarget && wallGuard(mob.defId)) {
      const gap = dist(mob, liveTarget);
      if (siegeActive(state, state.zoneId) && gap > (mob.defId === 'wall_archer' ? 72 : 26)) {
        mob.ai = 'chase';
        followPath(map, mob, liveTarget, def.speed * pace * (TICK_MS / 1000), true, tuning.footRx, tuning.footRy, 'wall');
      } else {
        mob.facing = facingOf(liveTarget.x - mob.x, liveTarget.y - mob.y, mob.facing);
        mob.path = [];
      }
      continue;
    }
    if (liveTarget) {
      mob.ai = 'chase';
      const gap = dist(mob, liveTarget);
      if (gap > tuning.meleeRange * 0.9) {
        followPath(map, mob, liveTarget, def.speed * pace * (TICK_MS / 1000), true, tuning.footRx, tuning.footRy);
      } else {
        mob.path = [];
        mob.facing = facingOf(liveTarget.x - mob.x, liveTarget.y - mob.y, mob.facing);
      }
      continue;
    }
    if (mob.ai === 'return') {
      if (dist(mob, home) > 6) {
        followPath(map, mob, home, def.wanderSpeed * pace * (TICK_MS / 1000), true, tuning.footRx, tuning.footRy, wallGuard(mob.defId) ? 'wall' : undefined);
        continue;
      }
      mob.ai = 'idle';
      mob.path = [];
    }
    const gray = conColor(state.level, mob.level) === 'gray';
    const wildlife = isHarmlessWildlife(def);
    const notice = state.sneakMs > 0 ? Math.min(def.aggroRange, 8) : def.aggroRange;
    if (!mob.ally && !state.gm?.on && !wildlife && notice > 0 && !gray && !playerHidden && dist(mob, player) <= notice && lineOfSight(map, mob.x, mob.y, player.x, player.y)) {
      addHate(state, content, map, mob, player.id, 1, emit);
      continue;
    }
    mob.wanderMs -= TICK_MS;
    if (mob.wander && dist(mob, mob.wander) < 6) mob.wander = null;
    if (!mob.wander && mob.wanderMs <= 0) {
      mob.wanderMs = 1400 + roll(state) * 2200;
      if (roll(state) < 0.55) {
        const tx = mob.homeX + (roll(state) - 0.5) * 64;
        const ty = mob.homeY + (roll(state) - 0.5) * 64;
        const moved = tryMove(map, mob.homeX, mob.homeY, tx - mob.homeX, ty - mob.homeY, 4, 4, true, undefined, actorHigh(map, mob));
        if (moved.x !== mob.homeX || moved.y !== mob.homeY) mob.wander = moved;
      }
    }
    if (mob.wander) {
      mob.ai = 'wander';
      followPath(map, mob, mob.wander, def.wanderSpeed * pace * (TICK_MS / 1000), true, tuning.footRx, tuning.footRy, wallGuard(mob.defId) ? 'wall' : undefined);
    } else {
      mob.ai = 'idle';
    }
    if (wallGuard(mob.defId) && !mob.wander) {
      const beat = nearestRampart(map, mob.homeX + (roll(state) - 0.5) * 96, mob.homeY + (roll(state) - 0.5) * 96, 8);
      if (beat) mob.wander = beat;
    }
  }
}

export function combat(state: GameState, content: ContentDb, map: MapData, emit: Emit): void {
  const player = getPlayer(state);
  const tuning = content.tuning;
  if (state.autoAttack && state.targetId && !state.dead && !isSwimming(map, player.x, player.y)) {
    const target = findActor(state, state.targetId);
    const profile = weaponProfile(state, content);
    const los = !profile.ranged || lineOfSight(map, player.x, player.y, target?.x ?? 0, target?.y ?? 0);
    const heightOk = profile.ranged || !target || !meleeHeightBlocked(map, player.x, player.y, target.x, target.y, actorHigh(map, player), actorHigh(map, target));
    if (target?.alive && target.kind === 'mob' && !target.ally && !holdsPeace(state, map, player.x, player.y) && dist(player, target) <= profile.reach && los && heightOk) {
      player.attackMs -= TICK_MS;
      if (player.attackMs <= 0) {
        player.facing = facingOf(target.x - player.x, target.y - player.y, player.facing);
        state.sneakMs = 0;
        standUp(state, emit);
        if (profile.ranged) {
          emit({ type: 'shot', fromX: player.x, fromY: player.y - 10, toX: target.x, toY: target.y - 8 });
          pierceShot(state, content, map, player, target, emit);
        }
        resolveStrike(state, content, map, player, target, profile.dice, profile.attack, false, profile.ranged ? 'shoot' : 'strike', emit);
        player.attackMs = profile.delayMs;
      }
    }
  }
  if (state.dead) return;
  for (const mob of state.actors) {
    if (state.dead) return;
    if (mob.kind !== 'mob' || !mob.alive || mob.pet || state.gm?.on) continue;
    if (mob.stunMs > 0) continue;
    const target = topHateTarget(state, mob);
    if (!target) continue;
    const def = content.mobs[mob.defId];
    if (!def) continue;
    const reach = mob.defId === 'wall_archer' ? 168 : tuning.meleeRange;
    if (dist(mob, target) > reach) continue;
    if (mob.defId === 'wall_archer' && !shotLine(map, mob.x, mob.y, target.x, target.y)) continue;
    if (mob.defId !== 'wall_archer' && meleeHeightBlocked(map, mob.x, mob.y, target.x, target.y, actorHigh(map, mob), actorHigh(map, target))) continue;
    mob.attackMs -= TICK_MS;
    if (mob.attackMs <= 0) {
      mob.facing = facingOf(target.x - mob.x, target.y - mob.y, mob.facing);
      if (mob.defId === 'wall_archer') {
        emit({ type: 'shot', fromX: mob.x, fromY: mob.y - 10, toX: target.x, toY: target.y - 8 });
      }
      resolveStrike(state, content, map, mob, target, def.damage, def.attack, false, def.verb, emit);
      mob.attackMs = def.delayMs;
    }
  }
}

export function pickups(state: GameState, content: ContentDb, emit: Emit): void {
  if (state.dead) return;
  const player = getPlayer(state);
  const tuning = content.tuning;
  const kept: GameState['ground'] = [];
  for (const pile of state.ground) {
    pile.ageMs += TICK_MS;
    const near = dist(player, pile) <= tuning.pickupRange && pile.ageMs >= tuning.pickupDelayMs;
    if (!near) {
      if (pile.chest || pile.cache || pile.ageMs < tuning.groundTtlMs) kept.push(pile);
      continue;
    }
    if (pile.chest) {
      kept.push(pile);
      continue;
    }
    if (pile.cache) {
      if (!near) {
        kept.push(pile);
        continue;
      }
      if (pile.copper > 0) {
        state.copper += pile.copper;
        emit({ type: 'coin', copper: pile.copper, x: pile.x, y: pile.y });
        pile.copper = 0;
      }
      if (pile.itemId && pile.qty > 0) {
        const left = addItem(state, content, pile.itemId, pile.qty);
        const gained = pile.qty - left;
        if (gained > 0) {
          const name = content.items[pile.itemId]?.name ?? 'something';
          emit({ type: 'loot', itemId: pile.itemId, qty: gained });
          emit({ type: 'log', text: gained === 1 ? `You open a rooftop cache and take ${rewardPhrase(name)}.` : `You open a rooftop cache and take ${gained} ${pluralItem(name)}.` });
        }
        pile.qty = left;
        if (left > 0) {
          kept.push(pile);
          continue;
        }
      } else {
        emit({ type: 'log', text: 'You open a rooftop cache.' });
      }
      if (pile.cacheId) {
        if (!state.openedCaches) state.openedCaches = [];
        if (!state.openedCaches.includes(pile.cacheId)) state.openedCaches.push(pile.cacheId);
      }
      continue;
    }
    if (pile.copper > 0) {
      state.copper += pile.copper;
      emit({ type: 'coin', copper: pile.copper, x: pile.x, y: pile.y });
      emit({ type: 'log', text: `You find ${pile.copper} copper.` });
      pile.copper = 0;
    }
    if (pile.itemId && pile.qty > 0) {
      const mods = pile.rarity ? { rarity: pile.rarity, affixes: pile.affixes ?? [], ...(pile.unique ? { unique: pile.unique } : {}) } : undefined;
      const left = addItem(state, content, pile.itemId, pile.qty, mods);
      const gained = pile.qty - left;
      if (gained > 0) {
        const name = content.items[pile.itemId]?.name ?? 'something';
        emit({ type: 'loot', itemId: pile.itemId, qty: gained });
        emit({ type: 'log', text: gained === 1 ? `You pick up ${rewardPhrase(name)}.` : `You pick up ${gained} ${name}.` });
      }
      pile.qty = left;
      if (left > 0) {
        if (!pile.notifiedFull) {
          pile.notifiedFull = true;
          emit({ type: 'log', text: 'Your pack is full.' });
        }
        kept.push(pile);
        continue;
      }
    }
    if ((pile.qty > 0 && pile.itemId) || pile.copper > 0) kept.push(pile);
  }
  state.ground = kept;
}

function postureRate(
  state: GameState,
  content: ContentDb,
  map: MapData,
  sittingRate: number,
  standingRate: number,
  level = state.level,
  sitting = state.sitting,
): number {
  const player = getPlayer(state);
  const growth = 1 + Math.max(0, level - 1) * content.tuning.regenLevelGrowth;
  const town = isSafe(map, player.x, player.y) ? content.tuning.townPostureMult : 1;
  const base = sitting ? sittingRate : standingRate;
  return base * growth * town;
}

function ownerInCombat(state: GameState): boolean {
  const player = getPlayer(state);
  if (state.autoAttack) {
    const marked = findActor(state, state.targetId);
    if (marked && marked.alive && marked.kind === 'mob' && !marked.pet) return true;
  }
  return state.actors.some((actor) => actor.kind === 'mob' && !actor.pet && actor.alive && actor.hate.some((hate) => hate.id === player.id));
}

/** A commanded attack, a defensive fight, or something hitting the pet. A marked target alone is not a fight. */
function petInCombat(state: GameState, map: MapData, pet: Actor): boolean {
  const hunted = state.actors.some(
    (actor) => actor !== pet && actor.kind === 'mob' && !actor.pet && actor.alive && actor.hate.some((hate) => hate.id === pet.id),
  );
  if (hunted) return true;
  if (state.petOrder === 'attack' && liveFoe(findActor(state, state.petFocus))) return true;
  if (!petDefends(state)) return false;
  if (playerEngagedFoe(state, map)) return true;
  return nearestAttacker(state, pet) !== null;
}

/** Same sit, stand, level, and town curve as the hero, scaled to this pet's pool against its level-1 body. */
function petHpPerSec(state: GameState, content: ContentDb, map: MapData, pet: Actor): number {
  const resting = state.sitting || state.petStance === 'sit';
  const rate = postureRate(state, content, map, content.tuning.sitHpPerSec, content.tuning.standHpPerSec, pet.level, resting);
  const body = Math.max(1, content.mobs[pet.defId]?.hp ?? pet.maxHp);
  return rate * (Math.max(1, pet.maxHp) / body);
}

function regenPets(state: GameState, content: ContentDb, map: MapData): void {
  const pet = state.actors.find((actor) => actor.pet && actor.alive && actor.hp < actor.maxHp);
  if (!pet || ownerInCombat(state) || petInCombat(state, map, pet)) {
    state.petRegenBank = 0;
    return;
  }
  state.petRegenBank += (petHpPerSec(state, content, map, pet) * TICK_MS) / 1000;
  if (state.petRegenBank < 1) return;
  const heal = Math.floor(state.petRegenBank);
  state.petRegenBank -= heal;
  pet.hp = Math.min(pet.maxHp, pet.hp + heal);
}

export function regen(state: GameState, content: ContentDb, map: MapData): void {
  if (state.dead) return;
  const player = getPlayer(state);
  const fighting = state.actors.some((actor) => actor.kind === 'mob' && !actor.pet && actor.alive && actor.hate.some((hate) => hate.id === player.id));
  if (fighting) state.outOfCombatMs = 0;
  else state.outOfCombatMs += TICK_MS;
  const wizardRegen = state.classId === 'wizard' ? 1.55 : 1;
  const manaRate = postureRate(state, content, map, content.tuning.sitManaPerSec, content.tuning.standManaPerSec) * (state.flowMs > 0 ? 1.5 : 1) * wizardRegen;
  tickResources(state, content, map, fighting, manaRate);
  regenPool(state, manaRate, () => state.mana, (value) => {
    state.mana = value;
  }, state.maxMana, 'manaRegenBank');
  if (player.hotMs > 0) {
    player.hotBank += TICK_MS;
    if (player.hotBank >= 1000) {
      player.hotBank -= 1000;
      player.hotMs = Math.max(0, player.hotMs - 1000);
      const amount = Math.min(player.hotAmount, player.maxHp - player.hp);
      if (amount > 0) player.hp += amount;
    }
  }
  regenPets(state, content, map);
  if (player.hp >= player.maxHp) return;
  const hpRate = postureRate(state, content, map, content.tuning.sitHpPerSec, content.tuning.standHpPerSec);
  state.regenBank += (hpRate * TICK_MS) / 1000;
  if (state.regenBank >= 1) {
    const heal = Math.floor(state.regenBank);
    state.regenBank -= heal;
    player.hp = Math.min(player.maxHp, player.hp + heal);
  }
}

function tickResources(state: GameState, content: ContentDb, map: MapData, fighting: boolean, manaRate: number): void {
  const player = getPlayer(state);
  if (state.sneakMs > 0) state.sneakMs = Math.max(0, state.sneakMs - TICK_MS);
  if (state.evadeMs > 0) state.evadeMs = Math.max(0, state.evadeMs - TICK_MS);
  if (state.powerMs > 0) state.powerMs = Math.max(0, state.powerMs - TICK_MS);
  if (state.aegisMs > 0) state.aegisMs = Math.max(0, state.aegisMs - TICK_MS);
  if (state.anchorMs > 0) state.anchorMs = Math.max(0, state.anchorMs - TICK_MS);
  if (state.flowMs > 0) state.flowMs = Math.max(0, state.flowMs - TICK_MS);
  const kind = content.classes[state.classId]?.resource;
  if (kind === 'guile' && state.focus < state.focusMax) {
    state.manaRegenBank += (manaRate * TICK_MS) / 1000;
    if (state.manaRegenBank >= 1) {
      const gain = Math.floor(state.manaRegenBank);
      state.manaRegenBank -= gain;
      state.focus = Math.min(state.focusMax, state.focus + gain);
    }
  } else if (kind === 'rage') {
    if (fighting || state.outOfCombatMs < RAGE_GRACE_MS || state.focus <= 0) {
      state.manaRegenBank = 0;
    } else {
      state.manaRegenBank += (RAGE_DECAY_PER_SEC * TICK_MS) / 1000;
      if (state.manaRegenBank >= 1) {
        const loss = Math.floor(state.manaRegenBank);
        state.manaRegenBank -= loss;
        state.focus = Math.max(0, state.focus - loss);
      }
    }
  }
  for (const actor of state.actors) {
    if (!actor.alive || actor.dotMs <= 0) continue;
    actor.dotBank += TICK_MS;
    if (actor.dotBank < 1000) continue;
    actor.dotBank -= 1000;
    actor.dotMs = Math.max(0, actor.dotMs - 1000);
    const amount = actor.dotAmount;
    actor.hp -= amount;
    if (actor.kind !== 'player') state.dps = notePlayerDamage(state.dps, state.timeMs, amount);
    emitDot(state, actor, amount);
    if (actor.hp <= 0) {
      finishKill(state, content, map, player, actor, (event) => {
        if (event.type === 'log') pushLog(state, event.text);
      });
    }
  }
}

function emitDot(state: GameState, actor: Actor, amount: number): void {
  pushLog(state, `The burn takes ${amount} from ${actor.kind === 'player' ? 'you' : actor.name}.`);
}

function regenPool(
  state: GameState,
  rate: number,
  read: () => number,
  write: (value: number) => void,
  max: number,
  bank: 'manaRegenBank',
): void {
  if (max <= 0 || read() >= max) return;
  state[bank] += (rate * TICK_MS) / 1000;
  if (state[bank] >= 1) {
    const gain = Math.floor(state[bank]);
    state[bank] -= gain;
    write(Math.min(max, read() + gain));
  }
}

export function respawnMobs(state: GameState, content: ContentDb): void {
  const player = getPlayer(state);
  state.actors = state.actors.filter((actor) => !(actor.scripted && !actor.alive && actor.corpseMs <= 0));
  for (const mob of state.actors) {
    if (mob.scripted) continue;
    if (mob.kind !== 'mob' || mob.alive || mob.respawnMs > 0) continue;
    if (!mob.pet && dist(mob, player) < 28) {
      mob.respawnMs = 1000;
      continue;
    }
    const def = content.mobs[mob.defId];
    mob.alive = true;
    mob.hp = def?.hp ?? mob.maxHp;
    mob.maxHp = mob.hp;
    mob.x = mob.homeX;
    mob.y = mob.homeY;
    mob.hate = [];
    mob.path = [];
    mob.pathTx = -999;
    mob.ai = 'idle';
    mob.wander = null;
    mob.corpseMs = 0;
    mob.attackMs = def?.delayMs ?? 2000;
    mob.slowMs = 0;
    mob.slowRate = 1;
  }
}

export function respawnPlayer(state: GameState, content: ContentDb, emit: Emit): void {
  const player = getPlayer(state);
  const fraction = xpLossFraction(state.level);
  if (fraction > 0) {
    const loss = Math.min(state.xp, Math.floor(xpToNext(content, state.level) * fraction));
    if (loss > 0) {
      state.xp -= loss;
      emit({ type: 'log', text: `You lose ${loss} experience.` });
    }
  }
  player.alive = true;
  player.hp = player.maxHp;
  state.mana = state.maxMana;
  player.x = state.bind.x;
  player.y = state.bind.y;
  player.path = [];
  player.pathTx = -999;
  player.hate = [];
  state.dead = false;
  state.deathMs = 0;
  state.autoAttack = false;
  state.sitting = false;
  state.targetId = null;
  state.input = { x: 0, y: 0, dest: null, pendingInteract: null, pendingSign: null };
  state.invulnMs = content.tuning.invulnMs;
  state.outOfCombatMs = 0;
  for (const mob of state.actors) {
    if (mob.kind !== 'mob') continue;
    mob.hate = mob.hate.filter((hate) => hate.id !== player.id);
    if (mob.alive && dist(mob, { x: mob.homeX, y: mob.homeY }) > 8) mob.ai = 'return';
  }
  const home = state.bindZone || 'hoffender';
  if (state.zoneId !== home) {
    emit({ type: 'zone', zoneId: home, x: state.bind.x, y: state.bind.y });
  }
  const wakeText: Record<string, string> = {
    hoffender: 'You wake in the yard of the Frosthearth Inn.',
    frostfang: 'You wake at the fire in Hearth Pass.',
    eldenmoor: 'You wake in the yard of the Silver Stair.',
    thornhaven: 'You wake in the yard of Thornhaven.',
    valdoria: 'You wake in the yard of Blackpine Tower.',
    brightforge: 'You wake in the yard of Brightforge.',
    wyrmrest: 'You wake in the court of Wyrmrest.',
    ashfall: 'You wake in the yard of Emberwatch.',
    scalded: "You wake in the yard of Thane's Rest.",
    spires: 'You wake on the Last Step.',
  };
  emit({ type: 'log', text: wakeText[home] ?? 'You wake where you last bound.' });
}

const DOOR_FACE = new Set([37, 38, 43, 44, 76, 77, 88, 89, 100, 101, 112, 113, 124, 125]);

/** Townsfolk stroll the safe streets. They stay off doors and off the people who have jobs. */
export function civilians(state: GameState, content: ContentDb, map: MapData, emit: Emit): void {
  const player = getPlayer(state);
  const speed = 26 * (TICK_MS / 1000);
  let spoke = false;
  const doorAt = (x: number, y: number) => {
    const { tx, ty } = tileOf(map, x, y);
    return DOOR_FACE.has(map.ground[ty * map.width + tx] ?? 0);
  };
  const crowded = (x: number, y: number) => {
    if (Math.hypot(x - player.x, y - player.y) < 18) return true;
    return state.actors.some((other) => other !== undefined && other.kind === 'npc' && !other.ambient && other.alive && Math.hypot(other.x - x, other.y - y) < 22);
  };
  for (const npc of state.actors) {
    if (npc.kind !== 'npc' || !npc.ambient || !npc.alive) continue;
    if (doorAt(npc.x, npc.y)) {
      const away = tryMove(map, npc.x, npc.y, 0, 12, 4, 3, false, undefined, actorHigh(map, npc));
      npc.x = away.x;
      npc.y = away.y;
      settleActorHeight(map, npc);
      npc.wander = null;
    }
    npc.wanderMs -= TICK_MS;
    if (!npc.wander || Math.hypot(npc.x - npc.wander.x, npc.y - npc.wander.y) < 8) {
      if (npc.wanderMs <= 0) {
        npc.wanderMs = 2400 + Math.floor(roll(state) * 3200);
        const goalX = npc.homeX + (roll(state) - 0.5) * 70;
        const goalY = npc.homeY + (roll(state) - 0.5) * 46;
        const far = Math.hypot(goalX - npc.homeX, goalY - npc.homeY) > 78;
        if (!far && !bodyBlocked(map, goalX, goalY, 4, 3, false) && !doorAt(goalX, goalY) && !crowded(goalX, goalY)) {
          npc.wander = { x: goalX, y: goalY };
        } else npc.wander = null;
      }
    }
    if (npc.wander) {
      const dx = npc.wander.x - npc.x;
      const dy = npc.wander.y - npc.y;
      const gap = Math.hypot(dx, dy) || 1;
      const step = Math.min(speed, gap);
      const moved = tryMove(map, npc.x, npc.y, (dx / gap) * step, (dy / gap) * step, 4, 3, false, undefined, actorHigh(map, npc));
      if (doorAt(moved.x, moved.y) || crowded(moved.x, moved.y)) npc.wander = null;
      else {
        npc.facing = facingOf(moved.x - npc.x, moved.y - npc.y, npc.facing);
        npc.x = moved.x;
        npc.y = moved.y;
        settleActorHeight(map, npc);
      }
    }
    if (npc.barkMs > 0) npc.barkMs -= TICK_MS;
    const barks = content.npcs[npc.defId]?.barks;
    if (!spoke && barks && barks.length > 0 && npc.barkMs <= 0 && Math.hypot(npc.x - player.x, npc.y - player.y) < 140) {
      const line = barks[Math.floor(roll(state) * barks.length)] ?? barks[0];
      npc.barkMs = 16000 + Math.floor(roll(state) * 10000);
      emit({ type: 'bark', actorId: npc.id, text: line });
      spoke = true;
    }
  }
}

export function portals(state: GameState, content: ContentDb, map: MapData, emit: Emit): void {
  if (state.portalLockMs > 0) {
    state.portalLockMs = Math.max(0, state.portalLockMs - TICK_MS);
    return;
  }
  const player = getPlayer(state);
  const hop = edgeCross(map, player.x, player.y) ?? passHop(map, player.x, player.y);
  if (hop && !state.input.pendingInteract && !state.input.pendingSign) {
    emit({ type: 'zone', zoneId: hop.zoneId, x: hop.x, y: hop.y, facing: hop.facing });
    state.portalLockMs = 800;
    player.path = [];
    state.input.dest = null;
    state.input.x = 0;
    state.input.y = 0;
    return;
  }
  const standingLadder = ladderAt(map, player.x, player.y, actorHigh(map, player));
  if (state.ladderHold && (!standingLadder || Math.hypot(player.x - standingLadder.x, player.y - standingLadder.y) >= 14)) {
    state.ladderHold = false;
  }
  if (state.portalLockMs <= 0 && !state.ladderHold) {
    const ladder = standingLadder;
    const dest = state.input.dest;
    const walkingPast = !!ladder && !!dest && Math.hypot(dest.x - ladder.x, dest.y - ladder.y) > 22;
    if (ladder && !walkingPast && ladder.toX !== undefined && ladder.toY !== undefined && Math.hypot(player.x - ladder.x, player.y - ladder.y) < 14) {
      climbLadder(player, map, ladder);
      state.input.dest = null;
      state.portalLockMs = 900;
      state.ladderHold = true;
      emit({ type: 'log', text: Math.abs((ladder.toY ?? ladder.y) - ladder.y) > 8 || Math.abs((ladder.toX ?? ladder.x) - ladder.x) > 8 ? 'You climb the ladder.' : 'You step along the wall.' });
      return;
    }
  }
  for (const spawn of map.spawns) {
    const gap = Math.hypot(player.x - spawn.x, player.y - spawn.y);
    if (spawn.kind === 'door' && spawn.toZone && gap < 14 && !state.input.pendingInteract && !state.input.pendingSign) {
      const sea = seaDoorInfo(map.zoneId, spawn);
      if (sea) {
        if (state.ui.panel === 'none' && !state.dead) openVoyage(state, sea.portId, sea.dockId);
        return;
      }
      const hop = doorHop(map, spawn, player.x, player.y);
      if (houseDoor(spawn)) {
        state.houseReturn = { zoneId: map.zoneId, x: player.x, y: player.y + 18 };
      }
      const back = map.zoneId === 'house' && state.houseReturn ? state.houseReturn : null;
      emit({
        type: 'zone',
        zoneId: back?.zoneId ?? spawn.toZone,
        x: back?.x ?? hop?.x ?? spawn.toX ?? spawn.x,
        y: back?.y ?? hop?.y ?? spawn.toY ?? spawn.y,
        facing: hop?.facing ?? exitFacing(map, spawn.x, spawn.y),
      });
      state.portalLockMs = 800;
      player.path = [];
      state.input.dest = null;
      state.input.x = 0;
      state.input.y = 0;
      return;
    }
    if (spawn.kind === 'seam' && gap < 20) {
      openInspect(state, spawn.name, spawn.text ?? 'The road is not yet open.');
      emit({ type: 'seam', title: spawn.name });
      const margin = 64;
      if (player.y < margin) player.y = margin;
      else if (player.y > map.height * map.tileWidth - margin) player.y = map.height * map.tileWidth - margin;
      if (player.x < margin) player.x = margin;
      else if (player.x > map.width * map.tileWidth - margin) player.x = map.width * map.tileWidth - margin;
      state.portalLockMs = 800;
      return;
    }
    if (spawn.kind === 'node' && spawn.defId && gap < 16) {
      const ready = state.nodeReady[spawn.name] ?? 0;
      if (state.timeMs < ready) continue;
      const left = addItem(state, content, spawn.defId, 1);
      if (left > 0) {
        state.nodeReady[spawn.name] = state.timeMs + 2000;
        emit({ type: 'log', text: 'Your bags are full.' });
      } else {
        state.nodeReady[spawn.name] = state.timeMs + 45000;
        const name = content.items[spawn.defId]?.name ?? 'ore';
        emit({ type: 'log', text: `You break off some ${name}.` });
        emit({ type: 'loot', itemId: spawn.defId, qty: 1 });
        notePhoneGather(state, spawn.defId, 1, emit);
      }
      return;
    }
  }
}

export function nearestMob(state: GameState, x: number, y: number, maxDist: number, exclude: string | null): Actor | null {
  let best: Actor | null = null;
  let bestDist = maxDist;
  for (const actor of state.actors) {
    if (actor.kind !== 'mob' || !actor.alive || actor.pet || actor.id === exclude) continue;
    const gap = Math.hypot(actor.x - x, actor.y - y);
    if (gap < bestDist) {
      best = actor;
      bestDist = gap;
    }
  }
  return best;
}
