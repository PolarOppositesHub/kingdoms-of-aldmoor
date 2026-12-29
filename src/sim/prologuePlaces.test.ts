import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { describe, expect, it } from 'vitest';
import { loadContent } from './content';
import { applyIntent } from './intents';
import { bodyBlocked, parseTiledMap, type TiledJson } from './map';
import { denAnchor } from './prologue';
import { PROLOGUE_PLACES } from './prologuePlaces';
import { createWorld } from './state';
import { step } from './step';

const content = loadContent();
const bonus = { str: 0, sta: 0, agi: 0, dex: 0, wis: 0, int: 0, cha: 0 };
const CLASS_FOR: Record<string, string> = {
  barbarian: 'warrior',
  human: 'warrior',
  dwarf: 'warrior',
  high_elf: 'wizard',
  wood_elf: 'ranger',
  ogre: 'warrior',
  halfling: 'warrior',
  dark_elf: 'warrior',
  troll: 'warrior',
  zasarizian: 'warrior',
};

function loadMap(zoneId: string) {
  const file = zoneId === 'hoffender' ? join('src', 'assets', 'hoffender.tmj') : join('src', 'assets', 'zones', `${zoneId}.tmj`);
  return parseTiledMap(JSON.parse(readFileSync(join(process.cwd(), file), 'utf8')) as TiledJson);
}

/** Same four-way walk the outdoor maps use: open ground, including the town yard. */
function reachable(map: ReturnType<typeof loadMap>, fromX: number, fromY: number, toX: number, toY: number): boolean {
  const tw = map.tileWidth;
  const goalX = Math.floor(toX / tw);
  const goalY = Math.floor(toY / tw);
  const open = (tx: number, ty: number) => {
    if (tx < 0 || ty < 0 || tx >= map.width || ty >= map.height) return false;
    return !bodyBlocked(map, tx * tw + tw / 2, ty * tw + tw / 2, 5, 3, false);
  };
  const seen = new Uint8Array(map.width * map.height);
  const queue = [Math.floor(fromX / tw), Math.floor(fromY / tw)];
  seen[queue[1] * map.width + queue[0]] = 1;
  for (let i = 0; i < queue.length; i += 2) {
    const tx = queue[i];
    const ty = queue[i + 1];
    if (tx === goalX && ty === goalY) return true;
    for (const [dx, dy] of [[1, 0], [-1, 0], [0, 1], [0, -1]] as const) {
      const nx = tx + dx;
      const ny = ty + dy;
      if (!open(nx, ny)) continue;
      const index = ny * map.width + nx;
      if (seen[index]) continue;
      seen[index] = 1;
      queue.push(nx, ny);
    }
  }
  return false;
}

describe('each home city has its own opening', () => {
  it('keeps every gate, guard, and den tile open, and the den on a walk from home', () => {
    for (const place of PROLOGUE_PLACES) {
      const map = loadMap(place.zoneId);
      const race = content.roster.races.find((entry) => entry.id === place.raceId);
      const spawn = map.spawns.find((entry) => entry.kind === 'spawn') ?? map.bind;
      const homeX = race?.homeX ?? spawn.x;
      const homeY = race?.homeY ?? spawn.y;
      for (const tile of [place.gate, place.guard, place.den]) {
        const x = tile.tx * map.tileWidth + map.tileWidth / 2;
        const y = tile.ty * map.tileWidth + map.tileWidth / 2;
        expect(bodyBlocked(map, x, y, 5, 3, true), `${place.zoneId} ${tile.tx},${tile.ty}`).toBe(false);
      }
      const den = denAnchor(map);
      expect(den, place.zoneId).toBeTruthy();
      expect(Math.floor(den!.x / map.tileWidth), place.zoneId).toBe(place.den.tx);
      expect(Math.floor(den!.y / map.tileWidth), place.zoneId).toBe(place.den.ty);
      expect(reachable(map, homeX, homeY, den!.x, den!.y), `${place.zoneId} den from home`).toBe(true);
      const raider = content.mobs[place.raiderId];
      const beast = content.mobs[place.denId];
      expect(raider?.level, place.raiderId).toBe(1);
      expect(raider?.hp, place.raiderId).toBe(14);
      expect(beast?.level, place.denId).toBe(1);
      expect(beast?.hp, place.denId).toBe(16);
    }
  }, 20000);

  it('sends each home race into that city\'s raid', () => {
    for (const place of PROLOGUE_PLACES) {
      const map = loadMap(place.zoneId);
      const state = createWorld(content, map, 4);
      applyIntent(state, { type: 'createHero', raceId: place.raceId, classId: CLASS_FOR[place.raceId], bonus, name: 'Bram' }, content, map);
      step(state, content, map);
      const raiders = state.actors.filter((actor) => actor.defId === place.raiderId && actor.alive);
      expect(raiders.length, place.zoneId).toBeGreaterThan(0);
      expect(raiders.length, place.zoneId).toBeLessThanOrEqual(4);
      expect(raiders[0]?.sprite, place.zoneId).toBe(place.raiderSprite);
      expect(raiders[0]?.name, place.zoneId).toBe(content.mobs[place.raiderId].name);
      const guard = state.actors.find((actor) => actor.ally && actor.alive && !actor.pet);
      expect(guard?.sprite, place.zoneId).toBe(place.guardSprite);
      expect(state.raid?.zoneId, place.zoneId).toBe(place.zoneId);
      expect(state.raid?.gateX, place.zoneId).toBe(place.gate.tx * map.tileWidth + map.tileWidth / 2);
      expect(state.raid?.gateY, place.zoneId).toBe(place.gate.ty * map.tileWidth + map.tileWidth / 2);
      expect(state.prologue, place.zoneId).toBe('due');
    }
  }, 20000);
});
