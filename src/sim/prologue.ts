/**
 * The opening raid and the first hunt. New heroes only.
 * A save with no prologue field already lived in the world and skips this.
 */
import type { ContentDb, GameState, MapData, QuestDef } from './types';
import type { Emit } from './events';
import { grantXp } from './systems';
import { rewardPhrase } from './copy';
import { blankActor, getPlayer, nextEntityId } from './state';
import { addItem, countItem } from './bags';
import { bodyBlocked } from './map';
import { forcedStack, type ItemMods } from './gear';
import { prologuePlace, prologueZone, type ProloguePlace } from './prologuePlaces';
import { raidAtGate } from './gateWatch';
import { dayPhase, worldHour } from './worldClock';

export const PROLOGUE_QUEST = 'whitepine_den';
export const RAID_MOB = 'raid_goblin';
export const DEN_MOB = 'den_wolf';

function placeFor(zoneId: string, bindZone = ''): ProloguePlace {
  return prologuePlace(prologueZone(zoneId, bindZone)) ?? prologuePlace('hoffender')!;
}

export function isGuide(title: string, id: string): boolean {
  if (id === 'soren' || id === 'sigrun' || id === 'brand') return true;
  return /guard|warden|gate|captain|scout/i.test(title);
}

export function directionLine(state: GameState): string {
  const place = placeFor(state.zoneId, state.bindZone);
  if (state.prologue === 'due') return place.raidAsk;
  const den = state.quests[PROLOGUE_QUEST];
  if (den?.stage === 'active') return place.directions;
  const active = Object.entries(state.quests).find(([, quest]) => quest.stage === 'active');
  if (active) return 'Follow the landmarks in your journal. The roads out of town are the ones the guards mean.';
  return 'The roads are quiet for the moment. The gate opens on the wilds when you are ready.';
}

function openTile(map: MapData, tx: number, ty: number): { x: number; y: number } | null {
  if (tx < 1 || ty < 1 || tx >= map.width - 1 || ty >= map.height - 1) return null;
  const x = tx * map.tileWidth + map.tileWidth / 2;
  const y = ty * map.tileWidth + map.tileWidth / 2;
  if (bodyBlocked(map, x, y, 5, 3, true)) return null;
  return { x, y };
}

function ringTiles(map: MapData, x: number, y: number, minR: number, maxR: number): { x: number; y: number }[] {
  const tw = map.tileWidth || 16;
  const cx = Math.floor(x / tw);
  const cy = Math.floor(y / tw);
  const found: { x: number; y: number }[] = [];
  for (let r = minR; r <= maxR; r++) {
    for (let ty = cy - r; ty <= cy + r; ty++) {
      for (let tx = cx - r; tx <= cx + r; tx++) {
        if (Math.max(Math.abs(tx - cx), Math.abs(ty - cy)) !== r) continue;
        const spot = openTile(map, tx, ty);
        if (spot) found.push(spot);
      }
    }
  }
  return found;
}

/** Stable den tile. Hoffender uses Whitepine, east of the north gate. Other towns use ground outside their yard. */
function tileCenter(map: MapData, tx: number, ty: number): { x: number; y: number } {
  return { x: tx * map.tileWidth + map.tileWidth / 2, y: ty * map.tileWidth + map.tileWidth / 2 };
}

export function denAnchor(map: MapData): { x: number; y: number } | null {
  if (map.zoneId === 'test') return null;
  const place = prologuePlace(map.zoneId);
  if (place) {
    const picked = openTile(map, place.den.tx, place.den.ty);
    if (picked) return picked;
  }
  const spawn = map.spawns.find((entry) => entry.kind === 'spawn') ?? map.bind;
  const ring = ringTiles(map, spawn.x, spawn.y, 8, 16);
  return ring[0] ?? null;
}

export interface GuidePoint {
  x: number;
  y: number;
  zoneId: string;
}

/**
 * Clockwise degrees from north. 0 is up.
 * The arrow glyph is drawn pointing up, so this value is the CSS rotation.
 * A previous chevron pointed east at rest, which put a north goal 90 degrees off.
 */
export const ARROW_BASE_DEG = 0;

export function compassDegrees(fromX: number, fromY: number, toX: number, toY: number): number {
  const bearing = (Math.atan2(toX - fromX, fromY - toY) * 180) / Math.PI;
  return (bearing + ARROW_BASE_DEG + 360) % 360;
}

/** True when the drawn arrow, including its base direction, points up. */
export function arrowPointsUp(fromX: number, fromY: number, toX: number, toY: number): boolean {
  const deg = compassDegrees(fromX, fromY, toX, toY);
  return deg <= 0.5 || deg >= 359.5;
}

function prologueAim(state: GameState, map: MapData): GuidePoint | null {
  if (state.prologue === 'due') {
    const raiderId = placeFor(state.zoneId, state.bindZone).raiderId;
    const goblin = state.actors.find((actor) => actor.defId === raiderId && actor.alive);
    if (goblin) return { x: goblin.x, y: goblin.y, zoneId: state.zoneId };
    const guard = state.actors.find((actor) => actor.ally && actor.alive && !actor.pet && actor.defId === 'town_guard');
    if (guard) return { x: guard.x, y: guard.y, zoneId: state.zoneId };
  }
  const den = state.quests[PROLOGUE_QUEST];
  if (den?.stage === 'active') {
    const denId = placeFor(state.zoneId, state.bindZone).denId;
    const wolf = state.actors.find((actor) => actor.defId === denId && actor.alive);
    if (wolf) return { x: wolf.x, y: wolf.y, zoneId: state.zoneId };
    const chest = state.ground.find((pile) => pile.chest);
    if (chest) return { x: chest.x, y: chest.y, zoneId: state.zoneId };
    const anchor = denAnchor(map);
    if (anchor && map.zoneId === state.zoneId) return { ...anchor, zoneId: state.zoneId };
  }
  return null;
}

function zoneMaps(map: MapData, zones?: Record<string, MapData>): MapData[] {
  const all = zones ? Object.values(zones) : [];
  if (!all.some((entry) => entry.zoneId === map.zoneId)) all.push(map);
  return all;
}

function doorsOf(map: MapData): { x: number; y: number; toZone: string }[] {
  const found: { x: number; y: number; toZone: string }[] = [];
  for (const spawn of map.spawns) {
    if ((spawn.kind === 'door' || spawn.kind === 'zone') && spawn.toZone) found.push({ x: spawn.x, y: spawn.y, toZone: spawn.toZone });
  }
  return found;
}

/** The door in `fromZone` that starts the shortest walk to `toZone`. */
export function exitToward(fromZone: string, toZone: string, zones: MapData[]): GuidePoint | null {
  if (fromZone === toZone) return null;
  const byId = new Map(zones.map((entry) => [entry.zoneId, entry]));
  const prev = new Map<string, { zone: string; x: number; y: number } | null>();
  const queue = [fromZone];
  prev.set(fromZone, null);
  while (queue.length) {
    const id = queue.shift();
    if (!id) break;
    const here = byId.get(id);
    if (!here) continue;
    for (const door of doorsOf(here)) {
      if (prev.has(door.toZone)) continue;
      prev.set(door.toZone, { zone: id, x: door.x, y: door.y });
      queue.push(door.toZone);
    }
  }
  if (!prev.has(toZone)) return null;
  let hop = prev.get(toZone) ?? null;
  let first: { zone: string; x: number; y: number } | null = null;
  while (hop) {
    first = hop;
    if (hop.zone === fromZone) break;
    hop = prev.get(hop.zone) ?? null;
  }
  if (!first || first.zone !== fromZone) return null;
  return { x: first.x, y: first.y, zoneId: fromZone };
}

function giverMatches(spawnName: string, defName: string, giver: string): boolean {
  const wanted = giver.trim().toLowerCase();
  if (!wanted) return false;
  const names = [spawnName, defName].map((name) => name.trim().toLowerCase()).filter((name) => name.length > 2);
  return names.some((name) => name === wanted || wanted.startsWith(name));
}

function findNpc(giver: string, content: ContentDb, zones: MapData[]): GuidePoint | null {
  for (const map of zones) {
    for (const spawn of map.spawns) {
      if (spawn.kind !== 'npc') continue;
      const def = content.npcs[spawn.defId];
      if (giverMatches(spawn.name, def?.name ?? '', giver)) return { x: spawn.x, y: spawn.y, zoneId: map.zoneId };
    }
  }
  return null;
}

function findMobSpawn(defId: string, zones: MapData[], prefer: string): GuidePoint | null {
  let fallback: GuidePoint | null = null;
  for (const map of zones) {
    for (const spawn of map.spawns) {
      if (spawn.kind !== 'mob' || spawn.defId !== defId) continue;
      const point = { x: spawn.x, y: spawn.y, zoneId: map.zoneId };
      if (map.zoneId === prefer) return point;
      if (!fallback) fallback = point;
    }
  }
  return fallback;
}

function findDropper(itemId: string, content: ContentDb, zones: MapData[], prefer: string): GuidePoint | null {
  if (!itemId) return null;
  for (const mob of Object.values(content.mobs)) {
    if (!mob.loot.some((entry) => entry.itemId === itemId)) continue;
    const spot = findMobSpawn(mob.id, zones, prefer);
    if (spot) return spot;
  }
  return null;
}

function livingMob(state: GameState, defId: string): GuidePoint | null {
  const mob = state.actors.find((actor) => actor.kind === 'mob' && actor.alive && actor.defId === defId);
  if (!mob) return null;
  return { x: mob.x, y: mob.y, zoneId: state.zoneId };
}

function mainQuest(state: GameState, content: ContentDb): QuestDef | null {
  const active = content.quests.filter((quest) => state.quests[quest.id]?.stage === 'active');
  return active.find((quest) => quest.id === PROLOGUE_QUEST) ?? active[0] ?? null;
}

function questTarget(state: GameState, content: ContentDb, quest: QuestDef, zones: MapData[]): GuidePoint | null {
  const progress = state.quests[quest.id];
  if (!progress || progress.stage !== 'active') return null;
  const prefer = state.zoneId;
  if (quest.killId && progress.progress < quest.need) {
    const killId = quest.killId === 'den_wolf' ? placeFor(state.zoneId, state.bindZone).denId : quest.killId;
    return livingMob(state, killId) ?? findMobSpawn(killId, zones, prefer) ?? findMobSpawn(quest.killId, zones, prefer);
  }
  if (quest.itemId && countItem(state, quest.itemId) < quest.need) {
    return findDropper(quest.itemId, content, zones, prefer) ?? findNpc(quest.giver, content, zones);
  }
  return findNpc(quest.giver, content, zones);
}

/**
 * Where the easy-mode arrow should point.
 * A target in this zone is used directly. A target elsewhere becomes the
 * zone exit that leads toward it.
 */
export function goalPoint(state: GameState, map: MapData, zones?: Record<string, MapData>, content?: ContentDb): GuidePoint | null {
  const opening = prologueAim(state, map);
  if (opening) return opening;
  if (!content) return null;
  const quest = mainQuest(state, content);
  if (!quest || quest.id === PROLOGUE_QUEST) return null;
  const all = zoneMaps(map, zones);
  const target = questTarget(state, content, quest, all);
  if (!target) return null;
  if (target.zoneId === map.zoneId) return target;
  return exitToward(map.zoneId, target.zoneId, all);
}

/** Pins for the current aim and, when it differs, the real target in its own zone. */
export function guideMarks(state: GameState, map: MapData, zones?: Record<string, MapData>, content?: ContentDb): GuidePoint[] {
  const aim = goalPoint(state, map, zones, content);
  const marks: GuidePoint[] = [];
  if (aim) marks.push(aim);
  if (!content) return marks;
  const quest = mainQuest(state, content);
  if (!quest || quest.id === PROLOGUE_QUEST) return marks;
  const target = questTarget(state, content, quest, zoneMaps(map, zones));
  if (!target) return marks;
  const same = marks.some((mark) => mark.zoneId === target.zoneId && Math.hypot(mark.x - target.x, mark.y - target.y) < 8);
  if (!same) marks.push(target);
  return marks;
}

function spawnMob(
  state: GameState,
  content: ContentDb,
  defId: string,
  x: number,
  y: number,
  extra: { ally?: boolean; sprite?: string; name?: string },
): void {
  const def = content.mobs[defId];
  if (!def) return;
  state.actors.push(
    blankActor({
      id: nextEntityId(state, defId),
      kind: 'mob',
      defId,
      name: extra.name ?? def.name,
      sprite: extra.sprite ?? defId,
      x,
      y,
      hp: def.hp,
      maxHp: def.hp,
      level: def.level,
      social: def.social,
      scale: def.scale ?? 1,
      attackMs: def.delayMs,
      ally: extra.ally === true,
      scripted: true,
      dormant: false,
    }),
  );
}

const GATE_LEASH = 320;
const GATE_BARK_MS = 8000;

function spawnGuard(state: GameState, content: ContentDb, x: number, y: number, sprite = 'folk_barb_guard'): void {
  if (state.actors.some((actor) => actor.ally && actor.alive && !actor.pet && actor.defId === 'town_guard')) return;
  spawnMob(state, content, 'town_guard', x, y, { ally: true, sprite, name: 'gate guard' });
}

function spawnPack(state: GameState, content: ContentDb, map: MapData, defId: string, sprite: string, name: string, x: number, y: number, count: number): number {
  const spots = ringTiles(map, x, y, 2, 14);
  let spawned = 0;
  for (const spot of spots) {
    if (spawned >= count) break;
    spawnMob(state, content, defId, spot.x, spot.y, { sprite, name });
    spawned += 1;
  }
  return spawned;
}

function raiderIdFor(zoneId: string): string {
  return prologuePlace(zoneId)?.raiderId ?? RAID_MOB;
}

function denIdFor(zoneId: string): string {
  return prologuePlace(zoneId)?.denId ?? DEN_MOB;
}

function configuredGate(map: MapData, place: ProloguePlace): { gate: { x: number; y: number }; guard: { x: number; y: number } } | null {
  const gate = tileCenter(map, place.gate.tx, place.gate.ty);
  const guard = tileCenter(map, place.guard.tx, place.guard.ty);
  if (bodyBlocked(map, gate.x, gate.y, 5, 3, true)) return null;
  if (bodyBlocked(map, guard.x, guard.y, 5, 3, true)) return null;
  return { gate, guard };
}

function spawnRaid(state: GameState, content: ContentDb, map: MapData, emit: Emit): void {
  if (map.zoneId === 'test') return;
  const place = prologuePlace(map.zoneId);
  const raiderId = content.mobs[place?.raiderId ?? ''] ? place!.raiderId : RAID_MOB;
  const sprite = place?.raiderSprite ?? 'kobold';
  const name = content.mobs[raiderId]?.name ?? 'raider';
  const guardSprite = place?.guardSprite ?? 'folk_barb_guard';
  const picked = place ? configuredGate(map, place) : null;
  if (picked) {
    const spawned = spawnPack(state, content, map, raiderId, sprite, name, picked.gate.x, picked.gate.y, 4);
    if (spawned) {
      spawnGuard(state, content, picked.guard.x, picked.guard.y, guardSprite);
      state.raid = { total: spawned, killed: 0, rewarded: false, gateX: picked.gate.x, gateY: picked.gate.y, zoneId: map.zoneId };
      emit({ type: 'log', text: place?.raidCall ?? 'Raiders hit the gate. A guard is already outside.' });
      return;
    }
  }
  const player = getPlayer(state);
  const spots = ringTiles(map, player.x, player.y, 4, 14);
  if (spots.length < 2) return;
  const guardAt = spots[0];
  const spawned = spawnPack(state, content, map, raiderId, sprite, name, guardAt.x, guardAt.y, 4);
  if (!spawned) return;
  spawnGuard(state, content, guardAt.x, guardAt.y, guardSprite);
  state.raid = { total: spawned, killed: 0, rewarded: false, gateX: guardAt.x, gateY: guardAt.y, zoneId: map.zoneId };
  emit({ type: 'log', text: place?.raidCall ?? 'Raiders hit the gate. A guard is already outside.' });
}

function spawnRemaining(state: GameState, content: ContentDb, map: MapData): void {
  const raid = state.raid;
  if (!raid || raid.rewarded || raid.zoneId !== map.zoneId) return;
  const place = prologuePlace(raid.zoneId);
  const raiderId = content.mobs[place?.raiderId ?? ''] ? place!.raiderId : RAID_MOB;
  spawnGuard(state, content, raid.gateX, raid.gateY, place?.guardSprite ?? 'folk_barb_guard');
  const living = state.actors.filter((actor) => actor.defId === raiderId && actor.alive).length;
  const left = raid.total - raid.killed;
  if (left > living) {
    spawnPack(state, content, map, raiderId, place?.raiderSprite ?? 'kobold', content.mobs[raiderId]?.name ?? 'raider', raid.gateX, raid.gateY, left - living);
  }
}

export function pluralMob(name: string): string {
  const trimmed = name.trim();
  if (!trimmed) return 'raiders';
  return /s$/i.test(trimmed) ? trimmed : `${trimmed}s`;
}

export function raidCountLine(state: GameState, content: ContentDb): string | null {
  const raid = state.raid;
  if (!raid || state.prologue !== 'due') return null;
  const place = prologuePlace(raid.zoneId) ?? placeFor(state.zoneId, state.bindZone);
  const name = content.mobs[place.raiderId]?.name ?? 'raider';
  const label = pluralMob(name);
  const titled = label.charAt(0).toUpperCase() + label.slice(1);
  return `${titled} ${raid.killed}/${raid.total}`;
}

export function isGateGuard(actor: { ally?: boolean; defId: string; pet?: boolean }): boolean {
  return actor.ally === true && actor.pet !== true && actor.defId === 'town_guard';
}

export function gateGuardSpeech(state: GameState, content: ContentDb): string {
  const place = placeFor(state.zoneId, state.bindZone);
  const raid = state.raid;
  if (state.prologue === 'due' && raid && !raid.rewarded) {
    const name = content.mobs[place.raiderId]?.name ?? 'raiders';
    return `${place.raidAsk} ${raid.killed} of ${raid.total} ${pluralMob(name)} are down.`;
  }
  const phase = dayPhase(worldHour(state));
  if (phase === 'night') return `${place.doneLine} The gates are barred for the night. Hail me and I will let you through, or use the marked postern.`;
  if (phase === 'dusk') return `${place.doneLine} Lamps are going up. The gates close after dark.`;
  if (phase === 'dawn') return `${place.doneLine} Dawn watch. The bars come up as the sky lightens.`;
  return `${place.doneLine} Day watch. The gates stand open.`;
}

/** The guard keeps asking for help while the raid is up, and calls you back if you wander. */
function holdTheGate(state: GameState, content: ContentDb, emit: Emit): void {
  const raid = state.raid;
  if (!raid || raid.rewarded || state.prologue !== 'due') return;
  if (state.raidBarkAt > 0 && state.timeMs - state.raidBarkAt < GATE_BARK_MS) return;
  const player = getPlayer(state);
  const inZone = state.zoneId === raid.zoneId;
  const away = !inZone || Math.hypot(player.x - raid.gateX, player.y - raid.gateY) > GATE_LEASH;
  const guard = state.actors.find((actor) => isGateGuard(actor) && actor.alive);
  const place = prologuePlace(raid.zoneId) ?? placeFor(state.zoneId, state.bindZone);
  const name = content.mobs[place.raiderId]?.name ?? 'raiders';
  const help = `Help me! The ${pluralMob(name)} are at the gate!`;
  const helpAt = state.raidHelpAt ?? 0;
  if (guard && inZone && (helpAt <= 0 || state.timeMs - helpAt >= GATE_BARK_MS)) {
    state.raidHelpAt = state.timeMs;
    emit({ type: 'bark', actorId: guard.id, text: away ? 'Hold the gate!' : help });
  }
  if (!away) return;
  if (state.raidBarkAt > 0 && state.timeMs - state.raidBarkAt < GATE_BARK_MS) return;
  state.raidBarkAt = state.timeMs;
  emit({ type: 'log', text: 'Hold the gate!' });
}

function giftWeapon(state: GameState, content: ContentDb, emit: Emit): void {
  const weapon = content.classes[state.classId]?.weapon;
  if (!weapon || !content.items[weapon]) return;
  const rolled = forcedStack(state, content, weapon, 'green');
  const mods: ItemMods = {
    rarity: 'green',
    affixes: rolled.affixes ?? [{ id: 'crit5', label: '+5% crit', crit: 0.05 }],
  };
  const left = addItem(state, content, weapon, 1, mods);
  const name = content.items[weapon]?.name ?? 'weapon';
  if (left > 0) {
    emit({ type: 'log', text: `The guard holds out ${rewardPhrase(name)}, but your bags are full.` });
    return;
  }
  const found = findGreenGift(state, weapon);
  if (found) state.rewardPrompt = { itemId: weapon, bag: found.bag, slot: found.slot };
  emit({ type: 'log', text: `The guard presses ${rewardPhrase(name)} into your hands. It is better than the one you woke with.` });
  const guard = state.actors.find((actor) => isGateGuard(actor) && actor.alive);
  if (guard) emit({ type: 'bark', actorId: guard.id, text: `Take this ${name}. It is better than the one you woke with.` });
}

function findGreenGift(state: GameState, itemId: string): { bag: number; slot: number } | null {
  for (let bag = 0; bag < state.bags.length; bag++) {
    const held = state.bags[bag];
    if (!held) continue;
    for (let slot = 0; slot < held.slots.length; slot++) {
      const stack = held.slots[slot];
      if (stack?.itemId === itemId && stack.rarity === 'green') return { bag, slot };
    }
  }
  return null;
}

function takeUp(state: GameState, content: ContentDb, questId: string, emit: Emit): void {
  const quest = state.quests[questId];
  const def = content.quests.find((entry) => entry.id === questId);
  if (!quest || !def || quest.stage === 'done' || quest.stage === 'active') return;
  quest.stage = 'active';
  quest.progress = 0;
  const title = questId === PROLOGUE_QUEST ? placeFor(state.zoneId, state.bindZone).questName : def.name;
  emit({ type: 'log', text: `You take up ${title}.` });
}

function finishPrologue(state: GameState, content: ContentDb, emit: Emit): void {
  if (state.prologue === 'done' || state.raid?.rewarded) return;
  state.prologue = 'done';
  if (state.raid) state.raid = { ...state.raid, killed: state.raid.total, rewarded: true };
  if (state.level < 2) grantXp(state, content, 80, emit);
  giftWeapon(state, content, emit);
  takeUp(state, content, PROLOGUE_QUEST, emit);
  emit({ type: 'log', text: placeFor(state.zoneId, state.bindZone).doneLine });
}

function spawnDen(state: GameState, content: ContentDb, map: MapData): void {
  const anchor = denAnchor(map);
  if (!anchor) return;
  const place = prologuePlace(map.zoneId);
  const denId = content.mobs[place?.denId ?? ''] ? place!.denId : DEN_MOB;
  const have = state.actors.filter((actor) => actor.defId === denId).length;
  const need = 4 - have;
  for (let i = 0; i < need; i++) {
    const angle = (i / 4) * Math.PI * 2;
    const x = anchor.x + Math.cos(angle) * 28;
    const y = anchor.y + Math.sin(angle) * 28;
    const spot = bodyBlocked(map, x, y, 5, 3, true) ? anchor : { x, y };
    spawnMob(state, content, denId, spot.x, spot.y, { sprite: place?.denSprite ?? 'wolf', name: content.mobs[denId]?.name ?? 'den beast' });
  }
}

function spawnChest(state: GameState, map: MapData): void {
  if (state.ground.some((pile) => pile.chest)) return;
  const anchor = denAnchor(map);
  if (!anchor) return;
  state.ground.push({
    id: nextEntityId(state, 'chest'),
    x: anchor.x,
    y: anchor.y,
    itemId: null,
    qty: 0,
    copper: 0,
    ageMs: 0,
    notifiedFull: false,
    chest: true,
  });
}

export function tendStory(state: GameState, content: ContentDb, map: MapData, emit: Emit): void {
  if (map.zoneId === 'test') return;
  if (state.prologue === 'due') {
    if (state.raid?.rewarded) {
      state.prologue = 'done';
    } else if (!state.raid) {
      const raiderId = raiderIdFor(map.zoneId);
      const goblins = state.actors.filter((actor) => actor.defId === raiderId);
      const guardAlready = state.actors.some((actor) => actor.ally && actor.alive && !actor.pet && actor.defId === 'town_guard');
      if (!goblins.length && !guardAlready) spawnRaid(state, content, map, emit);
    } else if (state.raid.zoneId !== map.zoneId && state.raid.killed === 0) {
      state.raid = null;
      spawnRaid(state, content, map, emit);
    } else {
      const raiderId = raiderIdFor(state.raid.zoneId);
      const goblins = state.actors.filter((actor) => actor.defId === raiderId);
      let killed = state.raid.killed;
      for (const goblin of goblins) {
        if (goblin.alive || goblin.raidCounted) continue;
        goblin.raidCounted = true;
        killed += 1;
      }
      state.raid = { ...state.raid, killed: Math.min(state.raid.total, killed) };
      if (map.zoneId === state.raid.zoneId) spawnRemaining(state, content, map);
      const living = state.actors.filter((actor) => actor.defId === raiderId && actor.alive);
      const wiped = goblins.length > 0 && living.length === 0;
      if (state.raid.killed >= state.raid.total && state.raid.total > 0 && (wiped || living.length === 0)) finishPrologue(state, content, emit);
      else holdTheGate(state, content, emit);
    }
  }
  ensureGateGuard(state, content, map);
  const den = state.quests[PROLOGUE_QUEST];
  if (!den || den.stage !== 'active') return;
  const denId = denIdFor(map.zoneId);
  const living = state.actors.filter((actor) => actor.defId === denId && actor.alive).length;
  const spawned = state.actors.some((actor) => actor.defId === denId);
  if (!spawned && den.progress < denNeed(content)) spawnDen(state, content, map);
  if (den.progress >= denNeed(content) || (spawned && living === 0 && den.progress >= denNeed(content))) spawnChest(state, map);
  if (den.progress >= denNeed(content)) spawnChest(state, map);
}

/** One gate guard after the opening raid. The raid itself keeps the single guard already outside. */
function ensureGateGuard(state: GameState, content: ContentDb, map: MapData): void {
  if (raidAtGate(state, map.zoneId)) return;
  const place = prologuePlace(map.zoneId);
  if (!place) return;
  const spot = tileCenter(map, place.guard.tx, place.guard.ty);
  spawnGuard(state, content, spot.x, spot.y, place.guardSprite);
}

function denNeed(content: ContentDb): number {
  return content.quests.find((quest) => quest.id === PROLOGUE_QUEST)?.need ?? 4;
}

export function nearestChest(state: GameState, x: number, y: number): { id: string; x: number; y: number; d: number } | null {
  let best: { id: string; x: number; y: number; d: number } | null = null;
  for (const pile of state.ground) {
    if (!pile.chest) continue;
    const d = Math.hypot(pile.x - x, pile.y - y);
    if (!best || d < best.d) best = { id: pile.id, x: pile.x, y: pile.y, d };
  }
  return best;
}

/** True when a strapped chest is in reach. The caller grants the reward. */
export function chestInReach(state: GameState, content: ContentDb): { id: string; ready: boolean } | null {
  const player = getPlayer(state);
  const chest = nearestChest(state, player.x, player.y);
  if (!chest || chest.d > content.tuning.interactRange) return null;
  const den = state.quests[PROLOGUE_QUEST];
  const ready = Boolean(den && den.stage === 'active' && den.progress >= denNeed(content));
  return { id: chest.id, ready };
}

function sideLines(state: GameState, content: ContentDb, skip: string): string[] {
  return content.quests
    .filter((quest) => quest.id !== skip && state.quests[quest.id]?.stage === 'active')
    .slice(0, 2)
    .map((quest) => quest.objective || quest.name);
}

export function prologueQuestCopy(state: GameState): { name: string; giver: string; description: string; objective: string } {
  const place = placeFor(state.zoneId, state.bindZone);
  return { name: place.questName, giver: place.giver, description: place.description, objective: place.objective };
}

export function trackerGoals(state: GameState, content: ContentDb): { main: string; sides: string[] } {
  const place = placeFor(state.zoneId, state.bindZone);
  if (state.prologue === 'due') {
    return { main: raidCountLine(state, content) ?? place.raidTitle, sides: sideLines(state, content, '') };
  }
  const active = content.quests.filter((quest) => state.quests[quest.id]?.stage === 'active');
  const den = active.find((quest) => quest.id === PROLOGUE_QUEST);
  const mainQuest = den ?? active[0];
  if (!mainQuest) return { main: '', sides: [] };
  const main = mainQuest.id === PROLOGUE_QUEST ? place.objective : mainQuest.objective || mainQuest.name;
  const sides = active
    .filter((quest) => quest.id !== mainQuest.id)
    .slice(0, 2)
    .map((quest) => (quest.id === PROLOGUE_QUEST ? place.objective : quest.objective || quest.name));
  return { main, sides };
}
