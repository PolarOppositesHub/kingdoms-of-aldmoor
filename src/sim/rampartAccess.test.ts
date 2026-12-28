import { readdirSync, readFileSync } from 'node:fs';
import { join } from 'node:path';
import { describe, expect, it } from 'vitest';
import { loadContent } from './content';
import { bodyBlocked, parseTiledMap, tryMove, type TiledJson } from './map';
import { createWorld, getPlayer } from './state';
import { step } from './step';
import { applyIntent } from './intents';
import { climbLadder, isLadderTile, isLadderTopTile, isRampartTile, ladderAt } from './ramparts';
import { applyTownFringe } from './townFringe';
import { CITY_MOB_CLEARANCE, pushCityMobs } from './cityMobs';
import { GATE_WATCH_PX, gateCenter } from './gateWatch';
import { isHarmlessWildlife } from './wildlife';
import { SAVE_VERSION } from './save';
import type { MapData } from './types';

const zoneDir = join(process.cwd(), 'src', 'assets', 'zones');
const CITIES = [
  'hoffender', 'thornhaven', 'valdoria', 'eldenmoor', 'brightforge', 'wyrmrest', 'ironhollow', 'canipure',
  'grokthul', 'grokthul_peaks', 'ashdeep', 'veilspire', 'bramblebrook', 'saltmere', 'badlands',
  'elden_outskirts', 'mistwood', 'ashen_fields', 'kharn_dolum', 'dark_lands', 'illindral', 'gloomreach',
  'zasar', 'sunder_landing', 'morzul', 'ashfall', 'scalded', 'spires', 'frostfang', 'dread_march',
];

function load(name: string): MapData {
  const file = name === 'hoffender' ? join(process.cwd(), 'src', 'assets', 'hoffender.tmj') : join(zoneDir, `${name}.tmj`);
  return parseTiledMap(JSON.parse(readFileSync(file, 'utf8')) as TiledJson);
}

function walkable(map: MapData, tx: number, ty: number): boolean {
  if (tx < 0 || ty < 0 || tx >= map.width || ty >= map.height) return false;
  return map.collision[ty * map.width + tx] === 0;
}

function rampWalk(map: MapData, tx: number, ty: number, roofLadders?: Set<string>): boolean {
  if (!walkable(map, tx, ty)) return false;
  if (roofLadders?.has(`${tx},${ty}`)) return false;
  const tile = map.ground[ty * map.width + tx] ?? 0;
  return isRampartTile(tile) || isLadderTile(tile) || (tile >= 289 && tile <= 405);
}

function roofLadderTiles(map: MapData): Set<string> {
  const tiles = new Set<string>();
  for (const spawn of map.spawns) {
    if (spawn.kind !== 'ladder' || !/roof/.test(spawn.name)) continue;
    tiles.add(`${Math.floor(spawn.x / map.tileWidth)},${Math.floor(spawn.y / map.tileWidth)}`);
  }
  return tiles;
}

function downLadders(map: MapData) {
  return map.spawns.filter((spawn) => spawn.kind === 'ladder' && spawn.name.endsWith('down'));
}

function upLadders(map: MapData) {
  return map.spawns.filter((spawn) => spawn.kind === 'ladder' && !spawn.name.endsWith('down'));
}

describe('rampart access, city packs, and gate chases', () => {
  it('climbs every walled-city ladder up and back down onto walkable ground', () => {
    const content = loadContent();
    expect(SAVE_VERSION).toBe(3);
    for (const zone of CITIES) {
      const map = load(zone);
      const ups = upLadders(map);
      expect(ups.length, `${zone} ladders`).toBeGreaterThan(0);
      for (const up of ups) {
        const state = createWorld(content, map, 3, true);
        const player = getPlayer(state);
        player.x = up.x;
        player.y = up.y;
        state.portalLockMs = 0;
        state.ladderHold = false;
        step(state, content, map);
        const topTx = Math.floor(player.x / map.tileWidth);
        const topTy = Math.floor(player.y / map.tileWidth);
        expect(walkable(map, topTx, topTy), `${zone} ${up.name} top`).toBe(true);
        expect(bodyBlocked(map, player.x, player.y, 5, 3, false), `${zone} ${up.name} top body`).toBe(false);
        const down = downLadders(map).find((spawn) => spawn.name === `${up.name} down`) ?? ladderAt(map, player.x, player.y);
        expect(down, `${zone} ${up.name} down trigger`).toBeTruthy();
        player.x = down!.x;
        player.y = down!.y;
        state.portalLockMs = 0;
        state.ladderHold = false;
        climbLadder(player, map, down!);
        const landTx = Math.floor(player.x / map.tileWidth);
        const landTy = Math.floor(player.y / map.tileWidth);
        expect(walkable(map, landTx, landTy), `${zone} ${up.name} land ${landTx},${landTy}`).toBe(true);
        expect(bodyBlocked(map, player.x, player.y, 5, 3, false), `${zone} ${up.name} land body`).toBe(false);
        expect(isRampartTile(map.ground[landTy * map.width + landTx] ?? 0) || isLadderTopTile(map.ground[landTy * map.width + landTx] ?? 0), `${zone} ${up.name} landed on rampart at ${landTx},${landTy} id ${map.ground[landTy * map.width + landTx]} from ${player.x},${player.y}`).toBe(false);
        const steps = [[0, 6], [0, -6], [6, 0], [-6, 0]] as const;
        const escaped = steps.some(([dx, dy]) => {
          const moved = tryMove(map, player.x, player.y, dx, dy, 5, 3, false);
          return moved.x !== player.x || moved.y !== player.y;
        });
        expect(escaped, `${zone} ${up.name} stuck on landing`).toBe(true);
      }
    }
  }, 60000);

  it('lets Interact climb a nearby ladder and keeps every rampart tile escapable', () => {
    const content = loadContent();
    for (const zone of CITIES) {
      const map = load(zone);
      const up = upLadders(map)[0]!;
      const state = createWorld(content, map, 5, true);
      const player = getPlayer(state);
      player.x = up.x + 10;
      player.y = up.y;
      applyIntent(state, { type: 'interact' }, content, map);
      expect(Math.hypot(player.x - (up.toX ?? 0), player.y - (up.toY ?? 0)), `${zone} interact climb`).toBeLessThan(20);

      const downs = downLadders(map);
      const roofLadders = roofLadderTiles(map);
      const seen = new Set<string>();
      const queue: Array<[number, number]> = [];
      for (const down of downs) {
        const tx = Math.floor(down.x / map.tileWidth);
        const ty = Math.floor(down.y / map.tileWidth);
        if (!rampWalk(map, tx, ty, roofLadders)) continue;
        const key = `${tx},${ty}`;
        if (seen.has(key)) continue;
        seen.add(key);
        queue.push([tx, ty]);
      }
      for (let i = 0; i < queue.length; i++) {
        const [x, y] = queue[i]!;
        for (const [nx, ny] of [[x + 1, y], [x - 1, y], [x, y + 1], [x, y - 1]] as const) {
          const key = `${nx},${ny}`;
          if (seen.has(key) || !rampWalk(map, nx, ny, roofLadders)) continue;
          seen.add(key);
          queue.push([nx, ny]);
        }
      }
      for (let y = 0; y < map.height; y++) {
        for (let x = 0; x < map.width; x++) {
          if (!rampWalk(map, x, y, roofLadders)) continue;
          expect(seen.has(`${x},${y}`), `${zone} trapped rampart ${x},${y}`).toBe(true);
        }
      }
    }
  }, 60000);

  it('walks north past the Hoffender west bastion jog', () => {
    const map = load('hoffender');
    let start: { x: number; y: number } | null = null;
    for (let y = 147; y >= 143; y--) {
      for (let x = 89; x <= 93; x++) {
        if (rampWalk(map, x, y)) {
          start = { x: x * 16 + 8, y: y * 16 + 14 };
          break;
        }
      }
      if (start) break;
    }
    expect(start, 'west rampart south of the bastion').toBeTruthy();
    let x = start!.x;
    let y = start!.y;
    const startTy = Math.floor(y / 16);
    for (let i = 0; i < 220; i++) {
      const moved = tryMove(map, x, y, 0, -2, 5, 3, false);
      if (moved.x === x && moved.y === y) {
        const left = tryMove(map, x, y, -2, 0, 5, 3, false);
        if (left.x !== x || left.y !== y) {
          x = left.x;
          y = left.y;
          continue;
        }
        const right = tryMove(map, x, y, 2, 0, 5, 3, false);
        x = right.x;
        y = right.y;
      } else {
        x = moved.x;
        y = moved.y;
      }
    }
    expect(Math.floor(y / 16), `walked north from ${startTy} to ${Math.floor(y / 16)}`).toBeLessThan(startTy - 4);
    expect(Math.floor(y / 16)).toBeLessThanOrEqual(139);
  });

  it('keeps hostile city-edge spawns outside guard and wall-archer range', () => {
    const content = loadContent();
    const offenders: string[] = [];
    for (const zone of CITIES) {
      const map = load(zone);
      applyTownFringe(map, content);
      pushCityMobs(map, content);
      const threats = map.spawns.filter((spawn) => spawn.defId === 'wall_archer' || spawn.defId === 'wall_guard' || spawn.defId === 'town_guard');
      const gate = gateCenter(map);
      for (const spawn of map.spawns) {
        if (spawn.kind !== 'mob') continue;
        if (spawn.defId === 'wall_archer' || spawn.defId === 'wall_guard' || spawn.defId === 'town_guard') continue;
        const def = content.mobs[spawn.defId];
        if (!def || def.aggroRange <= 0 || isHarmlessWildlife(def)) continue;
        if (spawn.defId === 'raid_goblin') continue;
        for (const threat of threats) {
          const gap = Math.hypot(spawn.x - threat.x, spawn.y - threat.y);
          if (gap < CITY_MOB_CLEARANCE) offenders.push(`${zone} ${spawn.defId} ${gap.toFixed(0)}px from ${threat.defId}`);
        }
        if (gate && Math.hypot(spawn.x - gate.x, spawn.y - gate.y) < GATE_WATCH_PX) {
          offenders.push(`${zone} ${spawn.defId} inside gate watch`);
        }
      }
    }
    expect(offenders).toEqual([]);
  }, 40000);

  it('does not drop a chase just because the player stepped through the gate', () => {
    const content = loadContent();
    const map = load('hoffender');
    const state = createWorld(content, map, 9, true);
    state.prologue = 'done';
    const player = getPlayer(state);
    const gate = gateCenter(map)!;
    let outside: { x: number; y: number } | null = null;
    let inside: { x: number; y: number } | null = null;
    for (let ty = Math.floor(gate.y / 16) - 8; ty <= Math.floor(gate.y / 16) + 10; ty++) {
      for (let tx = Math.floor(gate.x / 16) - 8; tx <= Math.floor(gate.x / 16) + 8; tx++) {
        if (!walkable(map, tx, ty)) continue;
        const x = tx * 16 + 8;
        const y = ty * 16 + 14;
        if (!outside && !map.safe[ty * map.width + tx]) outside = { x, y };
        if (!inside && map.safe[ty * map.width + tx]) inside = { x, y };
      }
    }
    expect(outside && inside).toBeTruthy();
    const wolf = state.actors.find((actor) => actor.kind === 'mob' && !actor.ally && actor.defId.includes('wolf'))!;
    expect(wolf).toBeTruthy();
    wolf.x = outside!.x;
    wolf.y = outside!.y;
    wolf.homeX = outside!.x;
    wolf.homeY = outside!.y;
    wolf.hate = [{ id: player.id, amount: 12 }];
    player.x = inside!.x;
    player.y = inside!.y;
    for (let i = 0; i < 8; i++) step(state, content, map);
    expect(wolf.hate.some((hate) => hate.id === player.id)).toBe(true);

    wolf.x = gate.x;
    wolf.y = gate.y;
    wolf.hate = [{ id: player.id, amount: 12 }];
    for (let i = 0; i < 6; i++) step(state, content, map);
    const guard = state.actors.find((actor) => actor.ally && (actor.defId === 'town_guard' || actor.defId === 'wall_archer' || actor.defId === 'wall_guard'));
    expect(guard).toBeTruthy();
    const engaged = state.actors.some((actor) => actor.ally && actor.hate.some((hate) => hate.id === wolf.id));
    expect(engaged || guard!.hate.length > 0).toBe(true);
  });
});
