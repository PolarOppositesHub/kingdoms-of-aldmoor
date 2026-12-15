/**
 * The opening raid and the first hunt. New heroes only.
 * A save with no prologue field already lived in the world and skips this.
 */
import type { ContentDb, GameState, MapData } from './types';
import type { Emit } from './events';
import { grantXp } from './systems';
import { blankActor, getPlayer, nextEntityId } from './state';
import { addItem } from './bags';
import { bodyBlocked } from './map';
import { forcedStack, type ItemMods } from './gear';
import { prologuePlace, prologueZone, type ProloguePlace } from './prologuePlaces';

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

export function goalPoint(state: GameState, map: MapData): { x: number; y: number; zoneId: string } | null {
  if (state.prologue === 'due') {
    const raiderId = placeFor(state.zoneId, state.bindZone).raiderId;
    const goblin = state.actors.find((actor) => actor.defId === raiderId && actor.alive);
    if (goblin) return { x: goblin.x, y: goblin.y, zoneId: state.zoneId };
    const guard = state.actors.find((actor) => actor.ally && actor.alive && !actor.pet);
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
  if (state.actors.some((actor) => actor.ally && actor.alive && !actor.pet)) return;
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

/** The guard calls the hero back. At most once every few seconds. */
function holdTheGate(state: GameState, emit: Emit): void {
  const raid = state.raid;
  if (!raid || raid.rewarded || state.prologue !== 'due') return;
  const player = getPlayer(state);
  const away = state.zoneId !== raid.zoneId || Math.hypot(player.x - raid.gateX, player.y - raid.gateY) > GATE_LEASH;
  if (!away) return;
  if (state.raidBarkAt > 0 && state.timeMs - state.raidBarkAt < GATE_BARK_MS) return;
  state.raidBarkAt = state.timeMs;
  const guard = state.actors.find((actor) => actor.ally && actor.alive && !actor.pet);
  if (guard) emit({ type: 'bark', actorId: guard.id, text: 'Hold the gate!' });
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
  if (left > 0) emit({ type: 'log', text: `The guard holds out a ${name}, but your bags are full.` });
  else emit({ type: 'log', text: `The guard presses a ${name} into your hands. It is better than the one you woke with.` });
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
      const guardAlready = state.actors.some((actor) => actor.ally && actor.alive && !actor.pet);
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
      else holdTheGate(state, emit);
    }
  }
  const den = state.quests[PROLOGUE_QUEST];
  if (!den || den.stage !== 'active') return;
  const denId = denIdFor(map.zoneId);
  const living = state.actors.filter((actor) => actor.defId === denId && actor.alive).length;
  const spawned = state.actors.some((actor) => actor.defId === denId);
  if (!spawned && den.progress < denNeed(content)) spawnDen(state, content, map);
  if (den.progress >= denNeed(content) || (spawned && living === 0 && den.progress >= denNeed(content))) spawnChest(state, map);
  if (den.progress >= denNeed(content)) spawnChest(state, map);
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
    return { main: place.raidTitle, sides: sideLines(state, content, '') };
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
