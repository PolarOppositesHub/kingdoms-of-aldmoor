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

export const PROLOGUE_QUEST = 'whitepine_den';
export const RAID_MOB = 'raid_goblin';
export const DEN_MOB = 'den_wolf';

const DIRECTIONS: Record<string, string> = {
  hoffender: 'The wolf den? Head out the north gate and follow the road east into Whitepine. The den sits in the pines past the frozen creek.',
  thornhaven: 'The camp? Head out the east gate and follow the south lane. The den is just past the first bend.',
  brightforge: 'The camp? Leave by the south gate and follow the slope road. The den is in the rocks past the first switchback.',
  eldenmoor: 'The den? Go out the north gate into the Eldenweald. It sits in the first stand of trees.',
  canipure: 'The den? Step west through the boughs into the Greenreach. The camp is under the first big limbs.',
  grokthul: 'The camp? Leave the hold to the north. The beasts den in the valley just past the fire.',
  bramblebrook: 'The den? Leave the green and follow the rows. The camp is past the first hedge.',
  illindral: 'The den? Head out the north gate. The camp is just beyond the wall.',
  gloomreach: 'The camp? Step outside the gate. The den is past the first toads.',
  zasar: 'The den? Head out the north gate. It sits on the road past the dust lizards, toward the sea.',
};

const RAID_LINE = 'The goblins? They are at the gate, just outside the palisade. Step out and the guard will stand with you.';

export function isGuide(title: string, id: string): boolean {
  if (id === 'soren' || id === 'sigrun' || id === 'brand') return true;
  return /guard|warden|gate|captain|scout/i.test(title);
}

export function directionLine(state: GameState): string {
  if (state.prologue === 'due') return RAID_LINE;
  const den = state.quests[PROLOGUE_QUEST];
  if (den?.stage === 'active') return DIRECTIONS[state.zoneId] ?? DIRECTIONS.hoffender;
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
export function denAnchor(map: MapData): { x: number; y: number } | null {
  if (map.zoneId === 'test') return null;
  if (map.zoneId === 'hoffender') {
    for (let ty = 110; ty <= 155; ty++) {
      for (let tx = 185; tx <= 220; tx++) {
        const spot = openTile(map, tx, ty);
        if (spot) return spot;
      }
    }
  }
  const spawn = map.spawns.find((entry) => entry.kind === 'spawn') ?? map.bind;
  const ring = ringTiles(map, spawn.x, spawn.y, 8, 16);
  return ring[0] ?? null;
}

export function goalPoint(state: GameState, map: MapData): { x: number; y: number; zoneId: string } | null {
  if (state.prologue === 'due') {
    const goblin = state.actors.find((actor) => actor.defId === RAID_MOB && actor.alive);
    if (goblin) return { x: goblin.x, y: goblin.y, zoneId: state.zoneId };
    const guard = state.actors.find((actor) => actor.ally && actor.alive);
    if (guard) return { x: guard.x, y: guard.y, zoneId: state.zoneId };
  }
  const den = state.quests[PROLOGUE_QUEST];
  if (den?.stage === 'active') {
    const wolf = state.actors.find((actor) => actor.defId === DEN_MOB && actor.alive);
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

function spawnGuard(state: GameState, content: ContentDb, x: number, y: number): void {
  if (state.actors.some((actor) => actor.ally && actor.alive)) return;
  spawnMob(state, content, 'town_guard', x, y, { ally: true, sprite: 'folk_barb_guard', name: 'gate guard' });
}

function spawnGoblins(state: GameState, content: ContentDb, map: MapData, x: number, y: number, count: number): number {
  const spots = ringTiles(map, x, y, 2, 14);
  let spawned = 0;
  for (const spot of spots) {
    if (spawned >= count) break;
    spawnMob(state, content, RAID_MOB, spot.x, spot.y, { sprite: 'kobold', name: 'goblin raider' });
    spawned += 1;
  }
  return spawned;
}

function spawnRaid(state: GameState, content: ContentDb, map: MapData, emit: Emit): void {
  if (map.zoneId === 'test') return;
  const player = getPlayer(state);
  const spots = ringTiles(map, player.x, player.y, 4, 14);
  if (spots.length < 2) return;
  const guardAt = spots[0];
  const spawned = spawnGoblins(state, content, map, guardAt.x, guardAt.y, 4);
  if (!spawned) return;
  spawnGuard(state, content, guardAt.x, guardAt.y);
  state.raid = { total: spawned, killed: 0, rewarded: false, gateX: guardAt.x, gateY: guardAt.y, zoneId: map.zoneId };
  emit({ type: 'log', text: 'Goblins hit the gate. A guard is already outside. Step out and stand with them.' });
}

function spawnRemaining(state: GameState, content: ContentDb, map: MapData): void {
  const raid = state.raid;
  if (!raid || raid.rewarded || raid.zoneId !== map.zoneId) return;
  spawnGuard(state, content, raid.gateX, raid.gateY);
  const living = state.actors.filter((actor) => actor.defId === RAID_MOB && actor.alive).length;
  const left = raid.total - raid.killed;
  if (left > living) spawnGoblins(state, content, map, raid.gateX, raid.gateY, left - living);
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
  const guard = state.actors.find((actor) => actor.ally && actor.alive);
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
  emit({ type: 'log', text: `You take up ${def.name}.` });
}

function finishPrologue(state: GameState, content: ContentDb, emit: Emit): void {
  if (state.prologue === 'done' || state.raid?.rewarded) return;
  state.prologue = 'done';
  if (state.raid) state.raid = { ...state.raid, killed: state.raid.total, rewarded: true };
  if (state.level < 2) grantXp(state, content, 80, emit);
  giftWeapon(state, content, emit);
  takeUp(state, content, PROLOGUE_QUEST, emit);
  emit({
    type: 'log',
    text: 'The guard points east. Clear the wolf den. In Hoffender, leave by the north gate and follow the road into Whitepine, past the frozen creek. A chest waits when the den is quiet.',
  });
}

function spawnDen(state: GameState, content: ContentDb, map: MapData): void {
  const anchor = denAnchor(map);
  if (!anchor) return;
  const have = state.actors.filter((actor) => actor.defId === DEN_MOB).length;
  const need = 4 - have;
  for (let i = 0; i < need; i++) {
    const angle = (i / 4) * Math.PI * 2;
    const x = anchor.x + Math.cos(angle) * 28;
    const y = anchor.y + Math.sin(angle) * 28;
    const spot = bodyBlocked(map, x, y, 5, 3, true) ? anchor : { x, y };
    spawnMob(state, content, DEN_MOB, spot.x, spot.y, { sprite: 'wolf', name: 'den wolf' });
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
      const goblins = state.actors.filter((actor) => actor.defId === RAID_MOB);
      if (!goblins.length && !state.actors.some((actor) => actor.ally)) spawnRaid(state, content, map, emit);
    } else if (state.raid.zoneId !== map.zoneId && state.raid.killed === 0) {
      state.raid = null;
      spawnRaid(state, content, map, emit);
    } else {
      const goblins = state.actors.filter((actor) => actor.defId === RAID_MOB);
      let killed = state.raid.killed;
      for (const goblin of goblins) {
        if (goblin.alive || goblin.raidCounted) continue;
        goblin.raidCounted = true;
        killed += 1;
      }
      state.raid = { ...state.raid, killed: Math.min(state.raid.total, killed) };
      if (map.zoneId === state.raid.zoneId) spawnRemaining(state, content, map);
      const living = state.actors.filter((actor) => actor.defId === RAID_MOB && actor.alive);
      const wiped = goblins.length > 0 && living.length === 0;
      if (state.raid.killed >= state.raid.total && state.raid.total > 0 && (wiped || living.length === 0)) finishPrologue(state, content, emit);
      else holdTheGate(state, emit);
    }
  }
  const den = state.quests[PROLOGUE_QUEST];
  if (!den || den.stage !== 'active') return;
  const living = state.actors.filter((actor) => actor.defId === DEN_MOB && actor.alive).length;
  const spawned = state.actors.some((actor) => actor.defId === DEN_MOB);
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

export function trackerGoals(state: GameState, content: ContentDb): { main: string; sides: string[] } {
  if (state.prologue === 'due') {
    return { main: 'Break the goblin raid', sides: sideLines(state, content, '') };
  }
  const active = content.quests.filter((quest) => state.quests[quest.id]?.stage === 'active');
  const den = active.find((quest) => quest.id === PROLOGUE_QUEST);
  const mainQuest = den ?? active[0];
  if (!mainQuest) return { main: '', sides: [] };
  const main = mainQuest.objective || mainQuest.name;
  const sides = active
    .filter((quest) => quest.id !== mainQuest.id)
    .slice(0, 2)
    .map((quest) => quest.objective || quest.name);
  return { main, sides };
}
