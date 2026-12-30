import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { describe, expect, it } from 'vitest';
import { loadContent } from './content';
import { applyIntent } from './intents';
import { bodyBlocked, parseTiledMap, tryMove, type TiledJson } from './map';
import { createWorld, getPlayer } from './state';
import { step } from './step';
import { setWorldHour } from './worldClock';
import {
  nearPostern,
  nearestCityGate,
  passThroughGate,
  passThroughPostern,
  prepareCityGates,
  syncCityNight,
} from './cityGates';
import { tendGuardShifts } from './guardShifts';
import { gateGuardSpeech } from './prologue';

const content = loadContent();

function load(zone: string) {
  const path = zone === 'hoffender' ? join(process.cwd(), 'src', 'assets', 'hoffender.tmj') : join(process.cwd(), 'src', 'assets', 'zones', `${zone}.tmj`);
  return parseTiledMap(JSON.parse(readFileSync(path, 'utf8')) as TiledJson);
}

describe('city gates and guard shifts', () => {
  it('finds Hoffender gates and a postern', () => {
    const map = load('hoffender');
    prepareCityGates(map);
    expect(map.cityGates?.length ?? 0).toBeGreaterThan(0);
    expect(map.cityGates?.length ?? 0).toBeLessThan(8);
    for (const gate of map.cityGates ?? []) {
      expect(gate.road.length).toBeGreaterThan(0);
      expect(gate.road.length).toBeLessThanOrEqual(8);
      const xs = gate.road.map((tile) => tile.tx);
      const ys = gate.road.map((tile) => tile.ty);
      const span = Math.max(Math.max(...xs) - Math.min(...xs), Math.max(...ys) - Math.min(...ys)) + 1;
      expect(span).toBeLessThanOrEqual(8);
      for (const mouth of gate.mouths) {
        const id = map.ground[mouth.ty * map.width + mouth.tx] ?? 0;
        expect(id < 406 || id > 457).toBe(true);
        expect(map.collision[mouth.ty * map.width + mouth.tx]).toBe(0);
      }
      const mouthXs = gate.mouths.map((tile) => tile.tx);
      const mouthYs = gate.mouths.map((tile) => tile.ty);
      const mouthSpan = Math.max(Math.max(...mouthXs) - Math.min(...mouthXs), Math.max(...mouthYs) - Math.min(...mouthYs)) + 1;
      expect(mouthSpan).toBeLessThanOrEqual(8);
      expect(gate.mouths.length).toBeLessThanOrEqual(12);
    }
    expect(map.cityPostern).toBeTruthy();
    expect(map.spawns.some((spawn) => spawn.kind === 'postern')).toBe(true);
    const north = map.cityGates!.find((gate) => gate.axis === 'ns' && gate.road.some((tile) => tile.ty < 140));
    expect(north).toBeTruthy();
    const northXs = north!.road.map((tile) => tile.tx);
    expect(Math.max(...northXs) - Math.min(...northXs) + 1).toBe(2);
    expect(Math.min(...northXs)).toBe(123);
    expect(Math.max(...northXs)).toBe(124);
  });

  it('leaves daytime gates open and closes them at night', () => {
    const map = load('hoffender');
    const state = createWorld(content, map, 11, true);
    state.prologue = 'done';
    const gate = map.cityGates![0]!;
    const mouth = gate.mouths[0]!;
    const x = mouth.tx * 16 + 8;
    const y = mouth.ty * 16 + 8;
    setWorldHour(state, 12);
    syncCityNight(state, map);
    expect(bodyBlocked(map, x, y, 2, 2, false)).toBe(false);
    const unsafeMouth = gate.mouths.find((tile) => map.safe[tile.ty * map.width + tile.tx] === 0);
    if (unsafeMouth) {
      expect(bodyBlocked(map, unsafeMouth.tx * 16 + 8, unsafeMouth.ty * 16 + 8, 2, 2, true)).toBe(false);
    }

    setWorldHour(state, 20);
    syncCityNight(state, map);
    expect(bodyBlocked(map, x, y, 2, 2, false)).toBe(false);

    setWorldHour(state, 21);
    syncCityNight(state, map);
    const rampart = (() => {
      for (let ty = 0; ty < map.height; ty++) {
        for (let tx = 0; tx < map.width; tx++) {
          const id = map.ground[ty * map.width + tx] ?? 0;
          if (id >= 406 && id <= 457 && (id - 406) % 4 === 0 && map.collision[ty * map.width + tx] === 0) {
            return { x: tx * 16 + 8, y: ty * 16 + 8 };
          }
        }
      }
      return null;
    })();
    expect(rampart).toBeTruthy();
    expect(bodyBlocked(map, rampart!.x, rampart!.y, 2, 2, false)).toBe(false);
    expect(bodyBlocked(map, x, y, 2, 2, false)).toBe(true);
    expect(bodyBlocked(map, x, y, 2, 2, true)).toBe(true);
    const blocked = tryMove(map, gate.outer.x, gate.outer.y, gate.inner.x - gate.outer.x, gate.inner.y - gate.outer.y, 4, 3, true);
    expect(Math.hypot(blocked.x - gate.inner.x, blocked.y - gate.inner.y)).toBeGreaterThan(8);
  });

  it('lets a daytime chase keep the open gate mouth', () => {
    const map = load('hoffender');
    const state = createWorld(content, map, 12, true);
    state.prologue = 'done';
    setWorldHour(state, 12);
    const player = getPlayer(state);
    const gate = nearestCityGate(map, 122 * 16, 119 * 16, 80) ?? map.cityGates![0]!;
    const wolf = state.actors.find((actor) => actor.kind === 'mob' && !actor.ally && actor.defId.includes('wolf'))!;
    wolf.x = gate.outer.x;
    wolf.y = gate.outer.y;
    wolf.homeX = wolf.x;
    wolf.homeY = wolf.y;
    wolf.hate = [{ id: player.id, amount: 12 }];
    player.x = gate.inner.x;
    player.y = gate.inner.y;
    for (let i = 0; i < 8; i++) step(state, content, map);
    expect(wolf.hate.some((hate) => hate.id === player.id)).toBe(true);
    const mouth = gate.mouths.find((tile) => map.safe[tile.ty * map.width + tile.tx] === 0) ?? gate.mouths[0]!;
    expect(bodyBlocked(map, mouth.tx * 16 + 8, mouth.ty * 16 + 8, 2, 2, false)).toBe(false);
  });

  it('never traps the player: gatekeeper pass and postern both work at night', () => {
    const map = load('hoffender');
    const state = createWorld(content, map, 13, true);
    state.prologue = 'done';
    setWorldHour(state, 21);
    syncCityNight(state, map);
    const player = getPlayer(state);
    const gate = map.cityGates![0]!;
    player.x = gate.inner.x;
    player.y = gate.inner.y;
    expect(passThroughGate(state, map)).toBe(true);
    expect(Math.hypot(player.x - gate.outer.x, player.y - gate.outer.y)).toBeLessThan(4);

    player.x = gate.outer.x;
    player.y = gate.outer.y;
    applyIntent(state, { type: 'gatePass' }, content, map);
    expect(Math.hypot(player.x - gate.inner.x, player.y - gate.inner.y)).toBeLessThan(4);

    const postern = map.cityPostern!;
    player.x = postern.inner.x;
    player.y = postern.inner.y;
    expect(nearPostern(map, player.x, player.y)).toBe(true);
    expect(passThroughPostern(state, map)).toBe(true);
    expect(Math.hypot(player.x - postern.outer.x, player.y - postern.outer.y)).toBeLessThan(4);
    applyIntent(state, { type: 'posternPass' }, content, map);
    expect(Math.hypot(player.x - postern.inner.x, player.y - postern.inner.y)).toBeLessThan(8);
  });

  it('moves town guards to night posts and speaks the shift', () => {
    const map = load('hoffender');
    const state = createWorld(content, map, 14, true);
    state.prologue = 'done';
    step(state, content, map);
    const guard = state.actors.find((actor) => actor.ally && actor.defId === 'town_guard');
    expect(guard).toBeTruthy();
    setWorldHour(state, 12);
    tendGuardShifts(state, map, () => undefined);
    const dayHome = { x: guard!.homeX, y: guard!.homeY };
    setWorldHour(state, 21);
    tendGuardShifts(state, map, () => undefined);
    expect(guard!.homeX !== dayHome.x || guard!.homeY !== dayHome.y).toBe(true);
    expect(gateGuardSpeech(state, content)).toMatch(/barred|postern|night/i);
    setWorldHour(state, 12);
    expect(gateGuardSpeech(state, content)).toMatch(/Day watch|open/i);
  });

  it('prepares gates on the other home cities too', () => {
    for (const zone of ['thornhaven', 'brightforge', 'eldenmoor']) {
      const map = load(zone);
      prepareCityGates(map);
      expect(map.cityGates?.length ?? 0, zone).toBeGreaterThan(0);
      expect(map.cityPostern, zone).toBeTruthy();
    }
  }, 20000);
});
