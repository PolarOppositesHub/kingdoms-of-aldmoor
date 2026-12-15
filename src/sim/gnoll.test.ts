import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { describe, expect, it } from 'vitest';
import { PNG } from 'pngjs';
import atlas from '../assets/atlas.json';
import { loadContent } from './content';
import { applyIntent } from './intents';
import { parseTiledMap, type TiledJson } from './map';
import { PROLOGUE_QUEST } from './prologue';
import { prologuePlace } from './prologuePlaces';
import { applySave } from './save';
import { createWorld } from './state';
import { step } from './step';

const content = loadContent();
const bonus = { str: 0, sta: 0, agi: 0, dex: 0, wis: 0, int: 0, cha: 0 };

const CITIES = [
  { zoneId: 'brightforge', raceId: 'dwarf', classId: 'warrior', raiderId: 'slope_gnoll', name: 'slope gnoll' },
  { zoneId: 'grokthul', raceId: 'ogre', classId: 'warrior', raiderId: 'valley_gnoll', name: 'valley gnoll' },
  { zoneId: 'bramblebrook', raceId: 'halfling', classId: 'warrior', raiderId: 'hedge_gnoll', name: 'hedge gnoll' },
] as const;

function loadMap(zoneId: string) {
  const file = join('src', 'assets', 'zones', `${zoneId}.tmj`);
  return parseTiledMap(JSON.parse(readFileSync(join(process.cwd(), file), 'utf8')) as TiledJson);
}

function midRaidSave(zoneId: string, gateX: number, gateY: number) {
  const city = CITIES.find((entry) => entry.zoneId === zoneId)!;
  return {
    version: 3,
    savedAt: 1710000000000,
    zoneId,
    x: 1600,
    y: 1600,
    facing: 's' as const,
    raceId: city.raceId,
    classId: city.classId,
    sex: 'male' as const,
    name: 'Bram',
    level: 1,
    xp: 0,
    hp: 40,
    mana: 0,
    focus: 0,
    copper: 14,
    baseStats: { str: 12, sta: 12, agi: 10, dex: 10, wis: 8, int: 8, cha: 8 },
    bags: [{ itemId: 'threadbare_sack', slots: [null, null, null, null] }, null, null, null, null, null, null, null],
    equipment: {
      head: null,
      chest: null,
      hands: null,
      legs: null,
      feet: null,
      primary: 'worn_axe',
      secondary: null,
    },
    quests: { wolf_pelts: { stage: 'none' as const, progress: 0 } },
    learned: ['kick'],
    loadout: ['kick', '', '', '', ''],
    charts: [],
    petOrder: 'follow' as const,
    petStance: 'follow' as const,
    factions: {},
    bindZone: zoneId,
    bindX: 1600,
    bindY: 1600,
    prologue: 'due' as const,
    raid: { total: 4, killed: 1, rewarded: false, gateX, gateY, zoneId },
  };
}

describe('gnoll opening raids', () => {
  it('keeps the den quest id', () => {
    expect(PROLOGUE_QUEST).toBe('whitepine_den');
  });

  it('sends a new hero in Brightforge, Grokthul, and Bramblebrook against gnolls', () => {
    for (const city of CITIES) {
      const place = prologuePlace(city.zoneId);
      expect(place?.raiderId, city.zoneId).toBe(city.raiderId);
      expect(place?.raiderSprite, city.zoneId).toBe('gnoll');
      const def = content.mobs[city.raiderId];
      expect(def?.name, city.raiderId).toBe(city.name);
      expect(def?.level, city.raiderId).toBe(1);
      expect(def?.hp, city.raiderId).toBe(14);
      expect(def?.ac, city.raiderId).toBe(2);
      expect(def?.attack, city.raiderId).toBe(7);
      const map = loadMap(city.zoneId);
      const state = createWorld(content, map, 21);
      applyIntent(state, { type: 'createHero', raceId: city.raceId, classId: city.classId, bonus, name: 'Bram' }, content, map);
      step(state, content, map);
      const raiders = state.actors.filter((actor) => actor.defId === city.raiderId && actor.alive);
      expect(raiders.length, city.zoneId).toBeGreaterThan(0);
      expect(raiders.every((actor) => actor.sprite === 'gnoll' && actor.name === city.name && actor.hp === 14 && actor.level === 1), city.zoneId).toBe(true);
      expect(state.prologue, city.zoneId).toBe('due');
      expect(state.quests.whitepine_den?.stage ?? 'none', city.zoneId).not.toBe('done');
    }
  });

  it('resumes a mid-raid save from before gnolls, and the rest come back as gnolls', () => {
    for (const city of CITIES) {
      const place = prologuePlace(city.zoneId)!;
      const map = loadMap(city.zoneId);
      const tw = map.tileWidth;
      const save = midRaidSave(city.zoneId, place.gate.tx * tw + tw / 2, place.gate.ty * tw + tw / 2);
      expect(JSON.stringify(save)).not.toContain('gnoll');
      expect('whitepine_den' in save.quests).toBe(false);
      const state = createWorld(content, map, 22);
      expect(applySave(state, content, map, save)).not.toBeNull();
      expect(state.prologue).toBe('due');
      expect(state.raid?.killed).toBe(1);
      expect(state.quests.whitepine_den.stage).toBe('none');
      for (let i = 0; i < 3; i++) step(state, content, map);
      const living = state.actors.filter((actor) => actor.defId === city.raiderId && actor.alive);
      expect(living.length, city.zoneId).toBe(3);
      expect(living.every((actor) => actor.sprite === 'gnoll'), city.zoneId).toBe(true);
      expect(state.prologue, city.zoneId).toBe('due');
      expect(state.raid?.rewarded, city.zoneId).toBe(false);
    }
  });
});

describe('gnoll atlas frames', () => {
  const actors = atlas.actors;
  const png = PNG.sync.read(readFileSync(join(process.cwd(), 'src', 'assets', 'actors.png')));
  const cols = actors.dirs.length * actors.framesPerDir;

  function origin(dir: string, pose: number): { x: number; y: number } {
    const row = actors.rows.gnoll;
    const index = row * cols + actors.dirs.indexOf(dir) * actors.framesPerDir + pose;
    return { x: (index % cols) * actors.frameW, y: Math.floor(index / cols) * actors.frameH };
  }

  function pixel(dir: string, pose: number, x: number, y: number): { r: number; g: number; b: number; a: number } {
    const at = origin(dir, pose);
    const i = ((at.y + y) * png.width + at.x + x) * 4;
    return { r: png.data[i] ?? 0, g: png.data[i + 1] ?? 0, b: png.data[i + 2] ?? 0, a: png.data[i + 3] ?? 0 };
  }

  function woodX(dir: string, pose: number): number {
    let count = 0;
    let sum = 0;
    for (let y = 0; y < actors.frameH; y++) {
      for (let x = 0; x < actors.frameW; x++) {
        const c = pixel(dir, pose, x, y);
        const wood = (c.r === 141 && c.g === 90 && c.b === 56) || (c.r === 208 && c.g === 154 && c.b === 98);
        if (!wood || c.a < 16) continue;
        count += 1;
        sum += x;
      }
    }
    return count ? sum / count : -1;
  }

  it('packs idle and walk for south, east, north, and west', () => {
    expect(actors.frameW).toBe(16);
    expect(actors.frameH).toBe(24);
    expect(actors.framesPerDir).toBe(2);
    expect(actors.dirs).toEqual(['s', 'e', 'n', 'w']);
    expect(actors.rows.gnoll).toBe(76);
    expect(actors.rows.bandit).toBe(26);
    expect(actors.rows.kobold).toBe(71);
    expect(actors.rows.rat).toBe(75);
    expect(png.width).toBe(cols * actors.frameW);
    expect(png.height).toBe((actors.rows.gnoll + 1) * actors.frameH);
    for (const dir of actors.dirs) {
      for (const pose of [0, 1]) {
        let opaque = 0;
        for (let y = 0; y < actors.frameH; y++) {
          for (let x = 0; x < actors.frameW; x++) {
            if (pixel(dir, pose, x, y).a > 16) opaque += 1;
          }
        }
        expect(opaque, `${dir} pose ${pose}`).toBeGreaterThan(40);
      }
      let differ = 0;
      for (let y = 0; y < actors.frameH; y++) {
        for (let x = 0; x < actors.frameW; x++) {
          const a = pixel(dir, 0, x, y);
          const b = pixel(dir, 1, x, y);
          if (a.r !== b.r || a.g !== b.g || a.b !== b.b || a.a !== b.a) differ += 1;
        }
      }
      expect(differ, `${dir} walk`).toBeGreaterThan(0);
    }
  });

  it('faces east to the right and west to the left, with the club in the leading hand', () => {
    expect(woodX('e', 0)).toBeGreaterThan(10);
    expect(woodX('e', 1)).toBeGreaterThan(10);
    expect(woodX('w', 0)).toBeLessThan(6);
    expect(woodX('w', 1)).toBeLessThan(6);
    expect(woodX('s', 0)).toBeLessThan(8);
    expect(woodX('n', 0)).toBeGreaterThan(8);
    let eye = -1;
    let snout = 0;
    for (let y = 1; y <= 8; y++) {
      for (let x = 0; x < actors.frameW; x++) {
        const c = pixel('e', 0, x, y);
        if (c.a < 16) continue;
        if (c.r === 226 && c.g === 160 && c.b === 58) eye = x;
        if (c.a > 16) snout = Math.max(snout, x);
      }
    }
    expect(eye).toBeGreaterThan(0);
    expect(snout).toBeGreaterThan(eye + 2);
    for (const pose of [0, 1]) {
      for (let y = 0; y < actors.frameH; y++) {
        for (let x = 0; x < actors.frameW; x++) {
          const east = pixel('e', pose, x, y);
          const west = pixel('w', pose, actors.frameW - 1 - x, y);
          expect(west, `mirror ${pose} ${x},${y}`).toEqual(east);
        }
      }
    }
  });
});
