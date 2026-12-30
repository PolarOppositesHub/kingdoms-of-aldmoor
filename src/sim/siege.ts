/**
 * Timed siege breaches on walled cities.
 * A designated curtain opens, raiders push the gap, and the watch rallies.
 * SAVE_VERSION stays 3; every siege field is optional on older saves.
 */

import type { Actor, ContentDb, GameState, MapData } from './types';
import type { Emit } from './events';
import { blankActor, getPlayer, nextEntityId } from './state';
import { bodyBlocked, isSafe, nearestStand, tileOf } from './map';
import { elevatedTile, isCurtainTile, isWallMass } from './ramparts';
import { isWalledCity, prepareCityGates } from './cityGates';
import { prologuePlace } from './prologuePlaces';
import { addItem } from './bags';
import { worldHour } from './worldClock';
import { xpToNext, xpYield } from './formulas';
import { refreshGear, syncCompanion } from './state';
import { rollSiegeGear } from './lootPass';

export interface SiegeTile {
  tx: number;
  ty: number;
  ground: number;
  collision: number;
}

export interface SiegeProgress {
  zoneId: string;
  active: boolean;
  tiles: SiegeTile[];
  corridor: Array<{ tx: number; ty: number }>;
  breachX: number;
  breachY: number;
  innerX: number;
  innerY: number;
  outerX: number;
  outerY: number;
  killed: number;
  total: number;
  participated: boolean;
  rewarded: boolean;
  startedAt: number;
  nextAt: number;
  alerted: boolean;
}

const SIEGE_RAIDERS = 6;
const FIRST_DELAY_MS = 75_000;
const COOLDOWN_MS = 8 * 60_000;
const FIGHT_RANGE = 220;
const LOG_RANGE = 180;

function tileCenter(map: MapData, tx: number, ty: number): { x: number; y: number } {
  const tw = map.tileWidth || 16;
  return { x: tx * tw + tw / 2, y: ty * tw + tw / 2 };
}

function inBounds(map: MapData, tx: number, ty: number): boolean {
  return tx >= 0 && ty >= 0 && tx < map.width && ty < map.height;
}

function groundAt(map: MapData, tx: number, ty: number): number {
  if (!inBounds(map, tx, ty)) return 0;
  return map.ground[ty * map.width + tx] ?? 0;
}

function walkable(map: MapData, tx: number, ty: number): boolean {
  if (!inBounds(map, tx, ty)) return false;
  return map.collision[ty * map.width + tx] === 0;
}

function safeAt(map: MapData, tx: number, ty: number): boolean {
  if (!inBounds(map, tx, ty)) return false;
  return map.safe[ty * map.width + tx] !== 0;
}

function gateMouth(map: MapData, tx: number, ty: number): boolean {
  prepareCityGates(map);
  return (map.cityGates ?? []).some((gate) => gate.mouths.some((mouth) => mouth.tx === tx && mouth.ty === ty) || gate.road.some((road) => road.tx === tx && road.ty === ty));
}

export function siegeTileOpen(map: MapData, tx: number, ty: number): boolean {
  if (!map.siegeOpen) return false;
  if (!inBounds(map, tx, ty)) return false;
  return map.siegeOpen[ty * map.width + tx] !== 0;
}

export function siegeActive(state: GameState, zoneId = state.zoneId): boolean {
  return Boolean(state.siege?.active && state.siege.zoneId === zoneId);
}

export function siegeFightAt(state: GameState, map: MapData, x: number, y: number): boolean {
  if (!siegeActive(state, map.zoneId) || !state.siege) return false;
  if (Math.hypot(x - state.siege.breachX, y - state.siege.breachY) <= FIGHT_RANGE) return true;
  const { tx, ty } = tileOf(map, x, y);
  return siegeTileOpen(map, tx, ty);
}

/** Town peace holds unless a siege fight is underway at this spot. */
export function holdsPeace(state: GameState, map: MapData, x: number, y: number): boolean {
  return isSafe(map, x, y) && !siegeFightAt(state, map, x, y);
}

export function playerHelped(source: Actor, target: Actor): boolean {
  return source.kind === 'player' || source.pet === true || target.playerTouched === true;
}

export function combatLogNear(state: GameState, source: Actor, target: Actor): boolean {
  if (source.kind === 'player' || target.kind === 'player' || source.pet || target.pet) return true;
  const player = getPlayer(state);
  return Math.hypot(source.x - player.x, source.y - player.y) <= LOG_RANGE || Math.hypot(target.x - player.x, target.y - player.y) <= LOG_RANGE;
}

function raiderFor(zoneId: string): { id: string; sprite: string; name: string } {
  const place = prologuePlace(zoneId);
  return {
    id: place?.raiderId ?? 'raid_goblin',
    sprite: place?.raiderSprite ?? 'kobold',
    name: place ? place.raiderId.replace(/_/g, ' ') : 'siege raider',
  };
}

function nearestGateDist(map: MapData, tx: number, ty: number): number {
  const gates = map.cityGates ?? [];
  if (!gates.length) return Math.hypot(tx - map.width / 2, ty - map.height / 2);
  let best = Infinity;
  for (const gate of gates) {
    best = Math.min(best, Math.hypot(tx - gate.cx / (map.tileWidth || 16), ty - gate.cy / (map.tileWidth || 16)));
  }
  return best;
}

function findBreach(map: MapData): { tiles: SiegeTile[]; inner: { x: number; y: number }; outer: { x: number; y: number }; breach: { x: number; y: number } } | null {
  prepareCityGates(map);
  type Cand = {
    tx: number;
    ty: number;
    score: number;
    inner: { tx: number; ty: number };
    outer: { tx: number; ty: number };
  };
  const cands: Cand[] = [];
  for (let ty = 2; ty < map.height - 2; ty++) {
    for (let tx = 2; tx < map.width - 2; tx++) {
      const id = groundAt(map, tx, ty);
      if (!isCurtainTile(id) || elevatedTile(id)) continue;
      if (walkable(map, tx, ty)) continue;
      if (gateMouth(map, tx, ty)) continue;
      let innerStreet: { tx: number; ty: number } | null = null;
      let innerRamp: { tx: number; ty: number } | null = null;
      let outer: { tx: number; ty: number } | null = null;
      for (const [dx, dy] of [[1, 0], [-1, 0], [0, 1], [0, -1]] as const) {
        const nx = tx + dx;
        const ny = ty + dy;
        if (!walkable(map, nx, ny)) continue;
        const nid = groundAt(map, nx, ny);
        if (!safeAt(map, nx, ny) && !elevatedTile(nid) && !isWallMass(nid) && !outer) outer = { tx: nx, ty: ny };
        if (safeAt(map, nx, ny) && !elevatedTile(nid) && !innerStreet) innerStreet = { tx: nx, ty: ny };
        if (elevatedTile(nid) && !innerRamp) innerRamp = { tx: nx, ty: ny };
      }
      const inner = innerStreet ?? innerRamp;
      if (!inner || !outer) continue;
      const distGate = nearestGateDist(map, tx, ty);
      if (distGate < 18) continue;
      const southFace = !isWallMass(groundAt(map, tx, ty + 1));
      const score = (southFace ? 800 : 0) + (innerStreet ? 300 : 0) + distGate;
      cands.push({ tx, ty, score, inner, outer });
    }
  }
  cands.sort((a, b) => b.score - a.score);
  const pick = cands[0];
  if (!pick) return null;
  const cluster: Array<{ tx: number; ty: number }> = [{ tx: pick.tx, ty: pick.ty }];
  const axisEw = Math.abs(pick.inner.ty - pick.outer.ty) >= Math.abs(pick.inner.tx - pick.outer.tx);
  for (const step of [-1, 1, -2, 2]) {
    const tx = axisEw ? pick.tx + step : pick.tx;
    const ty = axisEw ? pick.ty : pick.ty + step;
    const id = groundAt(map, tx, ty);
    if (!isCurtainTile(id) || elevatedTile(id) || walkable(map, tx, ty) || gateMouth(map, tx, ty)) continue;
    cluster.push({ tx, ty });
    if (cluster.length >= 3) break;
  }
  const tiles: SiegeTile[] = cluster.map((tile) => ({
    tx: tile.tx,
    ty: tile.ty,
    ground: groundAt(map, tile.tx, tile.ty),
    collision: map.collision[tile.ty * map.width + tile.tx] ?? 1,
  }));
  return {
    tiles,
    inner: tileCenter(map, pick.inner.tx, pick.inner.ty),
    outer: tileCenter(map, pick.outer.tx, pick.outer.ty),
    breach: tileCenter(map, pick.tx, pick.ty),
  };
}

function markOpen(map: MapData, siege: SiegeProgress): void {
  if (!map.siegeOpen || map.siegeOpen.length !== map.width * map.height) {
    map.siegeOpen = new Uint8Array(map.width * map.height);
  } else {
    map.siegeOpen.fill(0);
  }
  for (const tile of siege.tiles) {
    const i = tile.ty * map.width + tile.tx;
    map.collision[i] = 0;
    map.siegeOpen[i] = 1;
  }
  for (const tile of siege.corridor) {
    if (!inBounds(map, tile.tx, tile.ty)) continue;
    map.siegeOpen[tile.ty * map.width + tile.tx] = 1;
  }
}

function corridorAround(map: MapData, tiles: SiegeTile[]): Array<{ tx: number; ty: number }> {
  const seen = new Set<string>();
  const out: Array<{ tx: number; ty: number }> = [];
  const add = (tx: number, ty: number) => {
    const key = `${tx},${ty}`;
    if (seen.has(key) || !inBounds(map, tx, ty)) return;
    seen.add(key);
    out.push({ tx, ty });
  };
  for (const tile of tiles) {
    add(tile.tx, tile.ty);
    for (let dy = -3; dy <= 3; dy++) {
      for (let dx = -3; dx <= 3; dx++) {
        if (Math.max(Math.abs(dx), Math.abs(dy)) > 3) continue;
        const tx = tile.tx + dx;
        const ty = tile.ty + dy;
        if (walkable(map, tx, ty) || tiles.some((entry) => entry.tx === tx && entry.ty === ty)) add(tx, ty);
      }
    }
  }
  return out;
}

function nudgeOffBreach(state: GameState, map: MapData, siege: SiegeProgress): void {
  const blocked = new Set(siege.tiles.map((tile) => `${tile.tx},${tile.ty}`));
  for (const actor of state.actors) {
    if (!actor.alive) continue;
    const { tx, ty } = tileOf(map, actor.x, actor.y);
    if (!blocked.has(`${tx},${ty}`) && !bodyBlocked(map, actor.x, actor.y, 5, 3, actor.kind === 'mob' && !actor.pet)) continue;
    const stand = nearestStand(map, actor.x, actor.y);
    if (stand) {
      actor.x = stand.x;
      actor.y = stand.y;
      actor.path = [];
    } else {
      actor.x = siege.innerX;
      actor.y = siege.innerY;
    }
  }
}

export function applySiegeBreach(map: MapData, siege: SiegeProgress): void {
  if (!siege.active || siege.zoneId !== map.zoneId) return;
  markOpen(map, siege);
}

export function sealSiegeBreach(state: GameState, map: MapData): void {
  const siege = state.siege;
  if (!siege || siege.zoneId !== map.zoneId) {
    if (map.siegeOpen) map.siegeOpen.fill(0);
    return;
  }
  for (const tile of siege.tiles) {
    if (!inBounds(map, tile.tx, tile.ty)) continue;
    const i = tile.ty * map.width + tile.tx;
    map.ground[i] = tile.ground;
    map.collision[i] = tile.collision;
  }
  if (map.siegeOpen) map.siegeOpen.fill(0);
  nudgeOffBreach(state, map, siege);
}

function spawnRaider(state: GameState, content: ContentDb, map: MapData, x: number, y: number): Actor | null {
  const pack = raiderFor(map.zoneId);
  const def = content.mobs[pack.id] ?? content.mobs.raid_goblin;
  if (!def) return null;
  const actor = blankActor({
    id: nextEntityId(state, pack.id),
    kind: 'mob',
    defId: def.id,
    name: content.mobs[pack.id]?.name ?? 'siege raider',
    sprite: pack.sprite,
    x,
    y,
    hp: def.hp,
    maxHp: def.hp,
    level: def.level,
    social: def.social,
    scale: def.scale ?? 1,
    attackMs: def.delayMs,
    scripted: true,
    siegeRaider: true,
  });
  state.actors.push(actor);
  return actor;
}

function spawnWave(state: GameState, content: ContentDb, map: MapData, siege: SiegeProgress): number {
  const spots: Array<{ x: number; y: number }> = [];
  const origin = tileOf(map, siege.outerX, siege.outerY);
  for (let r = 0; r <= 8; r++) {
    for (let ty = origin.ty - r; ty <= origin.ty + r; ty++) {
      for (let tx = origin.tx - r; tx <= origin.tx + r; tx++) {
        if (Math.max(Math.abs(tx - origin.tx), Math.abs(ty - origin.ty)) !== r) continue;
        if (!walkable(map, tx, ty) && !siege.tiles.some((tile) => tile.tx === tx && tile.ty === ty)) continue;
        const spot = tileCenter(map, tx, ty);
        if (bodyBlocked(map, spot.x, spot.y, 5, 3, true) && !siegeTileOpen(map, tx, ty)) continue;
        spots.push(spot);
      }
    }
  }
  let spawned = 0;
  const placed: Array<{ x: number; y: number }> = [];
  for (const spot of spots) {
    if (spawned >= SIEGE_RAIDERS) break;
    if (placed.some((other) => Math.hypot(other.x - spot.x, other.y - spot.y) < 36)) continue;
    if (spawnRaider(state, content, map, spot.x, spot.y)) {
      placed.push(spot);
      spawned += 1;
    }
  }
  return spawned;
}

function livingRaiders(state: GameState): Actor[] {
  return state.actors.filter((actor) => actor.siegeRaider && actor.alive);
}

function rampartNear(map: MapData, x: number, y: number): { x: number; y: number } | null {
  const origin = tileOf(map, x, y);
  let best: { x: number; y: number; d: number } | null = null;
  for (let dy = -6; dy <= 6; dy++) {
    for (let dx = -6; dx <= 6; dx++) {
      const tx = origin.tx + dx;
      const ty = origin.ty + dy;
      if (!inBounds(map, tx, ty) || !walkable(map, tx, ty)) continue;
      if (!elevatedTile(groundAt(map, tx, ty))) continue;
      const spot = tileCenter(map, tx, ty);
      const d = Math.hypot(spot.x - x, spot.y - y);
      if (!best || d < best.d) best = { ...spot, d };
    }
  }
  return best;
}

function spawnTownGuard(state: GameState, content: ContentDb, x: number, y: number): Actor | null {
  const def = content.mobs.town_guard;
  if (!def) return null;
  const actor = blankActor({
    id: nextEntityId(state, 'town_guard'),
    kind: 'mob',
    defId: 'town_guard',
    name: 'gate guard',
    sprite: 'folk_barb_guard',
    x,
    y,
    hp: def.hp,
    maxHp: def.hp,
    level: def.level,
    social: def.social,
    scale: def.scale ?? 1,
    attackMs: def.delayMs,
    ally: true,
    scripted: true,
  });
  state.actors.push(actor);
  return actor;
}

function rallyGuards(state: GameState, content: ContentDb, map: MapData, siege: SiegeProgress): void {
  const foes = livingRaiders(state);
  if (!foes.length) return;
  if (!state.actors.some((actor) => actor.ally && actor.alive && actor.defId === 'town_guard')) {
    spawnTownGuard(state, content, siege.innerX, siege.innerY);
  }
  const wallPost = rampartNear(map, siege.breachX, siege.breachY) ?? { x: siege.innerX, y: siege.innerY };
  const pull = (defId: string, x: number, y: number) => {
    const guard = state.actors
      .filter((actor) => actor.ally && actor.alive && actor.defId === defId)
      .sort((a, b) => Math.hypot(a.x - siege.breachX, a.y - siege.breachY) - Math.hypot(b.x - siege.breachX, b.y - siege.breachY))[0];
    if (!guard) return;
    if (Math.hypot(guard.x - siege.breachX, guard.y - siege.breachY) > 90) {
      guard.x = x;
      guard.y = y;
      guard.path = [];
    }
    guard.homeX = x;
    guard.homeY = y;
  };
  pull('town_guard', siege.innerX, siege.innerY);
  pull('wall_guard', wallPost.x, wallPost.y);
  pull('wall_archer', wallPost.x, wallPost.y - 16);
  for (const actor of state.actors) {
    if (!actor.alive || actor.pet) continue;
    const guard = actor.ally && (actor.defId === 'town_guard' || actor.defId === 'wall_guard' || actor.defId === 'wall_archer');
    if (!guard) continue;
    const foe = foes.slice().sort((a, b) => Math.hypot(a.x - actor.x, a.y - actor.y) - Math.hypot(b.x - actor.x, b.y - actor.y))[0];
    if (!foe) continue;
    actor.hate = [{ id: foe.id, amount: 12 }];
  }
  for (const raider of foes) {
    const guard = state.actors.find((actor) => actor.ally && actor.alive && actor.defId === 'town_guard');
    if (guard && !raider.hate.some((hate) => hate.id === guard.id)) raider.hate.push({ id: guard.id, amount: 6 });
    const player = getPlayer(state);
    if (Math.hypot(raider.x - player.x, raider.y - player.y) < 160 && !raider.hate.some((hate) => hate.id === player.id)) {
      raider.hate.push({ id: player.id, amount: 4 });
    }
    if (!raider.wander) raider.wander = { x: siege.innerX, y: siege.innerY };
  }
}

function grantSiegeReward(state: GameState, content: ContentDb, emit: Emit): void {
  const siege = state.siege;
  if (!siege || siege.rewarded || !siege.participated) return;
  siege.rewarded = true;
  const xp = 28 + state.level * 8;
  const copper = 18 + state.level * 4;
  state.copper += copper;
  grantSiegeXp(state, content, xp, emit);
  const lootId = content.items.trail_ration ? 'trail_ration' : content.items.bandage ? 'bandage' : null;
  if (lootId) addItem(state, content, lootId, 1);
  const gearId = rollSiegeGear(state, content, emit);
  emit({ type: 'coin', copper });
  emit({ type: 'siege', text: `The breach is held. ${copper} copper and ${xp} experience.`, tone: 'reward' });
  emit({ type: 'log', text: gearId ? `You helped hold the breach. The watch pays ${copper} copper and a piece of gear.` : `You helped hold the breach. The watch pays ${copper} copper.` });
}

export function noteSiegeHit(state: GameState, source: Actor, target: Actor): void {
  if (!state.siege?.active) return;
  if (!target.siegeRaider && !source.siegeRaider) return;
  if (source.kind === 'player' || source.pet || target.kind === 'player' || target.pet) {
    state.siege.participated = true;
  }
}

export function creditSiegeKill(state: GameState, target: Actor): void {
  const siege = state.siege;
  if (!siege?.active || !target.siegeRaider) return;
  siege.killed = Math.min(siege.total, siege.killed + 1);
  if (target.playerTouched) siege.participated = true;
}

export function startSiege(state: GameState, content: ContentDb, map: MapData, emit: Emit, force = false): boolean {
  if (!isWalledCity(map)) return false;
  if (!force && state.prologue === 'due' && state.raid && !state.raid.rewarded) return false;
  if (state.siege?.active) return false;
  const found = findBreach(map);
  if (!found) return false;
  const siege: SiegeProgress = {
    zoneId: map.zoneId,
    active: true,
    tiles: found.tiles,
    corridor: corridorAround(map, found.tiles),
    breachX: found.breach.x,
    breachY: found.breach.y,
    innerX: found.inner.x,
    innerY: found.inner.y,
    outerX: found.outer.x,
    outerY: found.outer.y,
    killed: 0,
    total: 0,
    participated: false,
    rewarded: false,
    startedAt: state.timeMs,
    nextAt: state.timeMs + COOLDOWN_MS,
    alerted: false,
  };
  state.siege = siege;
  applySiegeBreach(map, siege);
  const spawned = spawnWave(state, content, map, siege);
  siege.total = spawned;
  if (spawned < 1) {
    sealSiegeBreach(state, map);
    siege.active = false;
    return false;
  }
  rallyGuards(state, content, map, siege);
  siege.alerted = true;
  const town = map.townName || 'the city';
  emit({ type: 'siege', text: `Siege breach! Raiders split the wall at ${town}.`, tone: 'alert' });
  emit({ type: 'log', text: `Raiders breach the wall at ${town}. Guards rally to the gap.` });
  emit({ type: 'bark', actorId: state.actors.find((actor) => actor.ally && actor.defId === 'town_guard')?.id ?? state.playerId, text: 'Hold the breach!' });
  return true;
}

function concludeSiege(state: GameState, content: ContentDb, map: MapData, emit: Emit): void {
  const siege = state.siege;
  if (!siege?.active) return;
  sealSiegeBreach(state, map);
  siege.active = false;
  siege.nextAt = state.timeMs + COOLDOWN_MS;
  for (const actor of state.actors) {
    if (actor.siegeRaider && !actor.alive) actor.respawnMs = 86_400_000;
  }
  if (siege.participated) grantSiegeReward(state, content, emit);
  else {
    emit({ type: 'siege', text: 'The watch seals the breach.', tone: 'alert' });
    emit({ type: 'log', text: 'The watch drives the raiders off and seals the wall.' });
  }
}

export function tendSiege(state: GameState, content: ContentDb, map: MapData, emit: Emit): void {
  if (state.siege?.active && state.siege.zoneId === map.zoneId) {
    applySiegeBreach(map, state.siege);
    const living = livingRaiders(state);
    if (living.length < state.siege.total - state.siege.killed) {
      const missing = state.siege.total - state.siege.killed - living.length;
      if (missing > 0) spawnWave(state, content, map, state.siege);
    }
    rallyGuards(state, content, map, state.siege);
    if (livingRaiders(state).length === 0) concludeSiege(state, content, map, emit);
    return;
  }
  if (state.siege?.active && state.siege.zoneId !== map.zoneId) return;
  if (!isWalledCity(map)) return;
  if (state.forceSiege) {
    state.forceSiege = false;
    if (startSiege(state, content, map, emit, true)) {
      state.actors = state.actors.filter((actor) => actor.siegeRaider || actor.kind === 'player' || actor.pet || actor.ally || actor.kind === 'npc');
      if (state.raid) state.raid = { ...state.raid, rewarded: true, killed: state.raid.total };
      state.prologue = 'done';
    }
    return;
  }
  if (state.prologue === 'due') return;
  const hour = worldHour(state);
  const duskPush = hour >= 18 && hour < 21;
  const readyAt = state.siege?.nextAt ?? FIRST_DELAY_MS;
  if (state.timeMs < readyAt && !duskPush) return;
  if (state.timeMs < (state.siege?.nextAt ?? 0)) return;
  if (!duskPush && state.timeMs < FIRST_DELAY_MS) return;
  startSiege(state, content, map, emit);
}

export function applySiegeQuery(state: GameState, search: string | null | undefined): boolean {
  if (!search) return false;
  const params = new URLSearchParams(search.startsWith('?') ? search.slice(1) : search);
  if (params.get('siege') !== '1') return false;
  state.forceSiege = true;
  state.prologue = 'done';
  if (state.raid) state.raid = { ...state.raid, rewarded: true, killed: state.raid.total };
  return true;
}

export function readSiege(raw: unknown): SiegeProgress | undefined {
  if (!raw || typeof raw !== 'object') return undefined;
  const row = raw as Partial<SiegeProgress>;
  if (typeof row.zoneId !== 'string' || !row.zoneId) return undefined;
  if (!Array.isArray(row.tiles)) return undefined;
  const tiles: SiegeTile[] = [];
  for (const tile of row.tiles) {
    if (!tile || typeof tile !== 'object') continue;
    const entry = tile as Partial<SiegeTile>;
    if (typeof entry.tx !== 'number' || typeof entry.ty !== 'number') continue;
    tiles.push({
      tx: Math.floor(entry.tx),
      ty: Math.floor(entry.ty),
      ground: typeof entry.ground === 'number' ? entry.ground : 0,
      collision: typeof entry.collision === 'number' ? entry.collision : 1,
    });
  }
  const corridor: Array<{ tx: number; ty: number }> = [];
  if (Array.isArray(row.corridor)) {
    for (const tile of row.corridor) {
      if (!tile || typeof tile !== 'object') continue;
      const entry = tile as { tx?: number; ty?: number };
      if (typeof entry.tx !== 'number' || typeof entry.ty !== 'number') continue;
      corridor.push({ tx: Math.floor(entry.tx), ty: Math.floor(entry.ty) });
    }
  }
  return {
    zoneId: row.zoneId,
    active: row.active === true,
    tiles,
    corridor,
    breachX: typeof row.breachX === 'number' ? row.breachX : 0,
    breachY: typeof row.breachY === 'number' ? row.breachY : 0,
    innerX: typeof row.innerX === 'number' ? row.innerX : 0,
    innerY: typeof row.innerY === 'number' ? row.innerY : 0,
    outerX: typeof row.outerX === 'number' ? row.outerX : 0,
    outerY: typeof row.outerY === 'number' ? row.outerY : 0,
    killed: typeof row.killed === 'number' ? Math.max(0, Math.floor(row.killed)) : 0,
    total: typeof row.total === 'number' ? Math.max(0, Math.floor(row.total)) : 0,
    participated: row.participated === true,
    rewarded: row.rewarded === true,
    startedAt: typeof row.startedAt === 'number' ? row.startedAt : 0,
    nextAt: typeof row.nextAt === 'number' ? row.nextAt : 0,
    alerted: row.alerted === true,
  };
}

export function isSiegeRaider(actor: { siegeRaider?: boolean }): boolean {
  return actor.siegeRaider === true;
}

function grantSiegeXp(state: GameState, content: ContentDb, amount: number, emit: Emit): void {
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

void xpYield;
