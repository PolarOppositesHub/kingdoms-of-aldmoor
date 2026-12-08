import { readFileSync, readdirSync } from 'node:fs';
import { join } from 'node:path';
import { describe, expect, it } from 'vitest';
import { PNG } from 'pngjs';
import atlas from '../assets/atlas.json';
import { loadContent } from './content';
import { applyIntent } from './intents';
import { findPath, isSwimming, parseTiledMap, tryMove, type TiledJson } from './map';
import { SWIM_SPEED } from './swim';
import { applySave, captureSave, migrateSave } from './save';
import { applyHero, createWorld, getPlayer } from './state';
import { step } from './step';

const content = loadContent();
const zoneDir = join(process.cwd(), 'src', 'assets', 'zones');
const maps = new Map<string, ReturnType<typeof parseTiledMap>>();
maps.set('hoffender', parseTiledMap(JSON.parse(readFileSync(join(process.cwd(), 'src', 'assets', 'hoffender.tmj'), 'utf8')) as TiledJson));
for (const file of readdirSync(zoneDir).filter((name) => name.endsWith('.tmj'))) {
  const map = parseTiledMap(JSON.parse(readFileSync(join(zoneDir, file), 'utf8')) as TiledJson);
  maps.set(map.zoneId, map);
}

const SEA = [
  ['valdoria', 'eldenmoor'],
  ['eldenmoor', 'valdoria'],
  ['canipure', 'eldenmoor'],
  ['eldenmoor', 'canipure'],
  ['saltmere', 'sunder_landing'],
  ['sunder_landing', 'saltmere'],
  ['eldenmoor', 'sunder_landing'],
  ['sunder_landing', 'eldenmoor'],
] as const;

function walkable(map: ReturnType<typeof parseTiledMap>, tx: number, ty: number): boolean {
  if (tx < 0 || ty < 0 || tx >= map.width || ty >= map.height) return false;
  return map.collision[ty * map.width + tx] === 0;
}

function swim(map: ReturnType<typeof parseTiledMap>, tx: number, ty: number): boolean {
  if (tx < 0 || ty < 0 || tx >= map.width || ty >= map.height) return false;
  return map.swim[ty * map.width + tx] !== 0;
}

function water(map: ReturnType<typeof parseTiledMap>, tx: number, ty: number): boolean {
  const id = map.ground[ty * map.width + tx] ?? 0;
  return id === 7 || id === 8;
}

function center(map: ReturnType<typeof parseTiledMap>, tx: number, ty: number): { x: number; y: number } {
  return { x: tx * map.tileWidth + map.tileWidth / 2, y: ty * map.tileWidth + map.tileWidth / 2 };
}

let heroColumns = 1;

function heroOrigin(rowName: string, poseName: string, dir = 0): { x: number; y: number } {
  const hero = atlas.hero;
  const row = hero.rows[rowName as keyof typeof hero.rows];
  const pose = hero.poses.indexOf(poseName);
  const per = hero.dirs.length * hero.framesPerDir;
  // The field sheet is packed with no gaps. Column count follows the PNG so a
  // taller pose list still addresses the same frame index the game uses.
  const columns = heroColumns;
  const index = row * per + dir * hero.framesPerDir + pose;
  return { x: (index % columns) * hero.frameW, y: Math.floor(index / columns) * hero.frameH };
}

describe('swimming', () => {
  it('keeps swim tiles reachable, deep water and the map edge closed, and the shore from trapping anyone', () => {
    let swimTiles = 0;
    let oceanMaps = 0;
    const shoreZones = ['hoffender', 'frostfang', 'thornhaven', 'valdoria', 'eldenmoor', 'saltmere', 'canipure', 'bramblebrook', 'gloomreach', 'sunder_landing'];
    for (const id of shoreZones) expect(maps.has(id), id).toBe(true);

    for (const map of maps.values()) {
      let zoneSwim = 0;
      let coastal = false;
      let deep = 0;
      for (let ty = 0; ty < map.height; ty++) {
        for (let tx = 0; tx < map.width; tx++) {
          const edge = tx === 0 || ty === 0 || tx === map.width - 1 || ty === map.height - 1;
          if (edge) expect(swim(map, tx, ty), `${map.zoneId} edge ${tx},${ty}`).toBe(false);
          if (!water(map, tx, ty)) continue;
          if (Math.min(tx, ty, map.width - 1 - tx, map.height - 1 - ty) <= 2) coastal = true;
          if (!edge && !swim(map, tx, ty)) deep += 1;
        }
      }
      if (coastal) {
        oceanMaps += 1;
        expect(deep, `${map.zoneId} deep water`).toBeGreaterThan(0);
      }

      const seen = new Uint8Array(map.width * map.height);
      const queue: number[] = [];
      const push = (tx: number, ty: number) => {
        if (tx < 0 || ty < 0 || tx >= map.width || ty >= map.height) return;
        const index = ty * map.width + tx;
        if (seen[index]) return;
        if (!walkable(map, tx, ty) && !swim(map, tx, ty)) return;
        seen[index] = 1;
        queue.push(index);
      };
      for (const spawn of map.spawns) {
        if (spawn.kind !== 'door' && spawn.kind !== 'spawn' && spawn.kind !== 'bind') continue;
        push(Math.floor(spawn.x / map.tileWidth), Math.floor(spawn.y / map.tileWidth));
      }
      for (let i = 0; i < queue.length; i++) {
        const index = queue[i] ?? 0;
        const tx = index % map.width;
        const ty = (index / map.width) | 0;
        push(tx + 1, ty);
        push(tx - 1, ty);
        push(tx, ty + 1);
        push(tx, ty - 1);
      }

      const parent = new Int32Array(map.width * map.height);
      parent.fill(-1);
      const landQueue: number[] = [];
      for (let i = 0; i < map.width * map.height; i++) {
        const tx = i % map.width;
        const ty = (i / map.width) | 0;
        if (!walkable(map, tx, ty)) continue;
        parent[i] = i;
        landQueue.push(i);
      }
      for (let i = 0; i < landQueue.length; i++) {
        const index = landQueue[i] ?? 0;
        const tx = index % map.width;
        const ty = (index / map.width) | 0;
        for (const [dx, dy] of [[1, 0], [-1, 0], [0, 1], [0, -1]] as const) {
          const nx = tx + dx;
          const ny = ty + dy;
          if (!swim(map, nx, ny)) continue;
          const ni = ny * map.width + nx;
          if (parent[ni] !== -1) continue;
          parent[ni] = index;
          landQueue.push(ni);
        }
      }

      for (let ty = 0; ty < map.height; ty++) {
        for (let tx = 0; tx < map.width; tx++) {
          if (!swim(map, tx, ty)) continue;
          zoneSwim += 1;
          const index = ty * map.width + tx;
          expect(seen[index], `${map.zoneId} swim ${tx},${ty} unreachable`).toBe(1);
          expect(parent[index], `${map.zoneId} swim ${tx},${ty} has no way out`).toBeGreaterThanOrEqual(0);
          const spot = center(map, tx, ty);
          const pi = parent[index] ?? index;
          const ptx = pi % map.width;
          const pty = (pi / map.width) | 0;
          const goal = center(map, ptx, pty);
          if (pi !== index) {
            const stepped = tryMove(map, spot.x, spot.y, goal.x - spot.x, goal.y - spot.y, 5, 3, false, 'swim');
            expect(Math.hypot(stepped.x - goal.x, stepped.y - goal.y), `${map.zoneId} stuck leaving ${tx},${ty}`).toBeLessThan(1);
            expect(isSwimming(map, stepped.x, stepped.y) || walkable(map, ptx, pty), `${map.zoneId} exit ${tx},${ty}`).toBe(true);
          }
          for (const [dx, dy] of [[1, 0], [-1, 0], [0, 1], [0, -1]] as const) {
            const nx = tx + dx;
            const ny = ty + dy;
            const open = walkable(map, nx, ny) || swim(map, nx, ny);
            const toward = tryMove(map, spot.x, spot.y, dx * map.tileWidth, dy * map.tileWidth, 5, 3, false, 'swim');
            const ttx = Math.floor(toward.x / map.tileWidth);
            const tty = Math.floor(toward.y / map.tileWidth);
            expect(walkable(map, ttx, tty) || swim(map, ttx, tty), `${map.zoneId} entered a wall at ${tx},${ty}`).toBe(true);
            if (open) continue;
            const ox = dx * 6;
            const oy = dy * 6;
            const back = tryMove(map, spot.x + ox, spot.y + oy, -ox * 1.5, -oy * 1.5, 5, 3, false, 'swim');
            const before = Math.abs(ox) + Math.abs(oy);
            const after = Math.abs(back.x - spot.x) + Math.abs(back.y - spot.y);
            expect(after, `${map.zoneId} wedged at ${tx},${ty} beside ${nx},${ny}`).toBeLessThan(before);
          }
          for (const [dx, dy] of [[1, 0], [-1, 0], [0, 1], [0, -1]] as const) {
            if (!walkable(map, tx + dx, ty + dy)) continue;
            const land = center(map, tx + dx, ty + dy);
            const foot = tryMove(map, land.x, land.y, spot.x - land.x, spot.y - land.y, 5, 3, false);
            expect(isSwimming(map, foot.x, foot.y), `${map.zoneId} townsfolk swam at ${tx},${ty}`).toBe(false);
            const into = tryMove(map, land.x, land.y, spot.x - land.x, spot.y - land.y, 5, 3, false, 'swim');
            expect(isSwimming(map, into.x, into.y), `${map.zoneId} could not enter ${tx},${ty}`).toBe(true);
            const out = tryMove(map, into.x, into.y, land.x - into.x, land.y - into.y, 5, 3, false, 'swim');
            expect(isSwimming(map, out.x, out.y), `${map.zoneId} could not leave ${tx},${ty}`).toBe(false);
            expect(walkable(map, Math.floor(out.x / map.tileWidth), Math.floor(out.y / map.tileWidth)), `${map.zoneId} shore return ${tx},${ty}`).toBe(true);
          }
        }
      }
      if (shoreZones.includes(map.zoneId)) expect(zoneSwim, map.zoneId).toBeGreaterThan(20);
      swimTiles += zoneSwim;
    }

    expect(swimTiles).toBeGreaterThan(100);
    expect(oceanMaps).toBeGreaterThan(3);

    for (const [from, to] of SEA) {
      const map = maps.get(from);
      const door = map?.spawns.find((spawn) => spawn.kind === 'door' && spawn.toZone === to);
      expect(door, `${from} ferry to ${to}`).toBeTruthy();
      const tx = Math.floor((door?.x ?? 0) / (map?.tileWidth ?? 16));
      const ty = Math.floor((door?.y ?? 0) / (map?.tileWidth ?? 16));
      expect(swim(map!, tx, ty), `${from} ferry sits in the water`).toBe(false);
      expect(walkable(map!, tx, ty), `${from} ferry deck`).toBe(true);
    }
  }, 30000);

  it('swims slower, refuses a fight and a seat, and still lets a pet follow', () => {
    const map = maps.get('hoffender')!;
    let land: { x: number; y: number } | null = null;
    let pool: { x: number; y: number } | null = null;
    let shore: { x: number; y: number } | null = null;
    const lines = [[1, 0], [-1, 0], [0, 1], [0, -1]] as const;
    for (let ty = 2; ty < map.height - 2 && !pool; ty++) {
      for (let tx = 2; tx < map.width - 2 && !pool; tx++) {
        if (walkable(map, tx, ty) && !land) land = center(map, tx, ty);
        for (const [dx, dy] of lines) {
          if (!walkable(map, tx, ty)) continue;
          if (!swim(map, tx + dx, ty + dy) || !swim(map, tx + dx * 2, ty + dy * 2) || !swim(map, tx + dx * 3, ty + dy * 3)) continue;
          shore = center(map, tx, ty);
          pool = center(map, tx + dx * 3, ty + dy * 3);
          break;
        }
      }
    }
    expect(land && pool && shore).toBeTruthy();

    const walking = createWorld(content, map, 4);
    const walker = getPlayer(walking);
    walker.x = land!.x;
    walker.y = land!.y;
    walking.input.x = 1;
    step(walking, content, map);
    const landDx = walker.x - land!.x;

    const swimming = createWorld(content, map, 4);
    const swimmer = getPlayer(swimming);
    swimmer.x = pool!.x;
    swimmer.y = pool!.y;
    swimming.input.x = 1;
    step(swimming, content, map);
    const swimDx = swimmer.x - pool!.x;
    expect(landDx).toBeGreaterThan(1);
    expect(swimDx).toBeGreaterThan(0);
    expect(isSwimming(map, land!.x, land!.y)).toBe(false);
    expect(isSwimming(map, pool!.x, pool!.y)).toBe(true);
    expect(swimDx / landDx).toBeCloseTo(SWIM_SPEED, 1);

    swimmer.x = pool!.x;
    swimmer.y = pool!.y;
    swimming.input.x = 0;
    swimming.sitting = true;
    applyIntent(swimming, { type: 'toggleSit' }, content, map);
    expect(swimming.sitting).toBe(false);
    expect(swimming.log.some((line) => line.includes("can't sit"))).toBe(true);
    applyIntent(swimming, { type: 'ability', id: 'kick' }, content, map);
    expect(swimming.log.some((line) => line.includes("can't fight"))).toBe(true);
    swimming.autoAttack = true;
    const wolf = swimming.actors.find((actor) => actor.kind === 'mob' && !actor.pet);
    expect(wolf).toBeTruthy();
    const hp = wolf!.hp;
    wolf!.x = shore!.x;
    wolf!.y = shore!.y;
    swimming.targetId = wolf!.id;
    for (let i = 0; i < 40; i++) step(swimming, content, map);
    expect(wolf!.hp).toBe(hp);
    expect(isSwimming(map, swimmer.x, swimmer.y)).toBe(true);

    const warden = createWorld(content, map, 8);
    expect(applyHero(warden, content, 'barbarian', 'warden', { str: 0, sta: 0, agi: 0, dex: 0, wis: 0, int: 0, cha: 0 })).toBe(true);
    const hero = getPlayer(warden);
    const pet = warden.actors.find((actor) => actor.pet);
    expect(pet?.sprite).toBe('frost_wolf');
    hero.x = pool!.x;
    hero.y = pool!.y;
    pet!.x = shore!.x;
    pet!.y = shore!.y;
    pet!.pathTx = -999;
    for (let i = 0; i < 180; i++) step(warden, content, map);
    expect(isSwimming(map, pet!.x, pet!.y), `${pet!.x},${pet!.y}`).toBe(true);

    const mobPath = findPath(map, shore!.x, shore!.y, pool!.x, pool!.y, true);
    expect(mobPath.some((point) => isSwimming(map, point.x, point.y))).toBe(false);
  });

  it('keeps an old land save and a hero who logged out in the water', () => {
    const map = maps.get('hoffender')!;
    const spawn = map.spawns.find((entry) => entry.kind === 'spawn')!;
    const standing = createWorld(content, map, 2);
    const body = getPlayer(standing);
    body.x = spawn.x;
    body.y = spawn.y;
    const current = captureSave(standing, 20);
    const resumed = createWorld(content, map, 3);
    applySave(resumed, content, map, current);
    expect(getPlayer(resumed).x).toBe(spawn.x);
    expect(getPlayer(resumed).y).toBe(spawn.y);

    let pool: { x: number; y: number } | null = null;
    for (let ty = 2; ty < map.height - 2 && !pool; ty++) {
      for (let tx = 2; tx < map.width - 2; tx++) {
        if (swim(map, tx, ty) && swim(map, tx + 1, ty) && swim(map, tx, ty + 1)) {
          pool = center(map, tx, ty);
          break;
        }
      }
    }
    expect(pool).toBeTruthy();
    body.x = pool!.x;
    body.y = pool!.y;
    const wetSave = captureSave(standing, 21);
    const wet = createWorld(content, map, 4);
    applySave(wet, content, map, wetSave);
    expect(getPlayer(wet).x).toBe(pool!.x);
    expect(isSwimming(map, getPlayer(wet).x, getPlayer(wet).y)).toBe(true);

    const legacy = migrateSave({
      version: 1,
      savedAt: 1,
      zoneId: 'hoffender',
      x: spawn.x,
      y: spawn.y,
      facing: 's',
      raceId: 'barbarian',
      classId: 'warrior',
      sex: 'male',
      level: 2,
      xp: 4,
      hp: 30,
      mana: 0,
      focus: 0,
      copper: 12,
      baseStats: { str: 12, sta: 10, agi: 8, dex: 8, wis: 6, int: 5, cha: 6 },
      inventory: [],
      equipment: { head: null, chest: null, hands: null, legs: null, feet: null, primary: 'worn_axe', secondary: null },
      quests: {},
    });
    expect(legacy).toBeTruthy();
    const loaded = createWorld(content, map, 5);
    applySave(loaded, content, map, legacy);
    expect(loaded.raceId).toBe('barbarian');
    expect(loaded.classId).toBe('warrior');
    expect(getPlayer(loaded).alive).toBe(true);
    expect(Number.isFinite(getPlayer(loaded).x)).toBe(true);
  });

  it('paints a swim stroke and a waterline for every race, sex, and pet', () => {
    const hero = atlas.hero;
    expect(hero.poses).toContain('swim0');
    expect(hero.poses).toContain('swim1');
    const png = PNG.sync.read(readFileSync(join(process.cwd(), 'src', 'assets', 'hero.png')));
    heroColumns = png.width / atlas.hero.frameW;
    const alpha = (x: number, y: number) => png.data[(y * png.width + x) * 4 + 3] ?? 0;
    const races = ['barbarian', 'human', 'dwarf', 'high_elf', 'wood_elf', 'ogre', 'halfling', 'dark_elf', 'troll', 'zasarizian'];
    for (const race of races) {
      for (const sex of ['m', 'f'] as const) {
        const row = race === 'barbarian' ? `body_${sex}` : `body_${race}_${sex}`;
        const a = heroOrigin(row, 'swim0');
        const b = heroOrigin(row, 'swim1');
        let top = 0;
        let low = 0;
        let line = 0;
        let differ = 0;
        for (let y = 0; y < hero.frameH; y++) {
          for (let x = 0; x < hero.frameW; x++) {
            const pa = alpha(a.x + x, a.y + y);
            const pb = alpha(b.x + x, b.y + y);
            if (pa !== pb) differ += 1;
            if (y < 20 && pa > 10) top += 1;
            if (y >= 28 && pa > 10) low += 1;
            if ((y === 25 || y === 26) && pa > 10) {
              const i = ((a.y + y) * png.width + (a.x + x)) * 4;
              if ((png.data[i + 2] ?? 0) > (png.data[i] ?? 0)) line += 1;
            }
          }
        }
        expect(top, row).toBeGreaterThan(8);
        expect(low, row).toBe(0);
        expect(line, row).toBeGreaterThan(4);
        expect(differ, row).toBeGreaterThan(0);
      }
    }

    const pets = PNG.sync.read(readFileSync(join(process.cwd(), 'src', 'assets', 'actors-swim.png')));
    const petAlpha = (x: number, y: number) => pets.data[(y * pets.width + x) * 4 + 3] ?? 0;
    for (const sprite of ['frost_wolf', 'ember'] as const) {
      const row = atlas.actors.rows[sprite];
      const y0 = row * atlas.actors.frameH;
      let differ = 0;
      let low = 0;
      let line = 0;
      for (let y = 0; y < atlas.actors.frameH; y++) {
        for (let x = 0; x < atlas.actors.frameW; x++) {
          const pa = petAlpha(x, y0 + y);
          const pb = petAlpha(atlas.actors.frameW + x, y0 + y);
          if (pa !== pb) differ += 1;
          if (y >= 16 && pa > 10) low += 1;
          if ((y === 14 || y === 15) && pa > 10) line += 1;
        }
      }
      expect(differ, sprite).toBeGreaterThan(0);
      expect(low, sprite).toBe(0);
      expect(line, sprite).toBeGreaterThan(2);
    }
  });
});
