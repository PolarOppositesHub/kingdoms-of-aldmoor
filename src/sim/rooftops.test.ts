import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { describe, expect, it } from 'vitest';
import { loadContent } from './content';
import { bodyBlocked, parseTiledMap, tryMove, type TiledJson } from './map';
import { createWorld, getPlayer } from './state';
import { step } from './step';
import { applyIntent } from './intents';
import { climbLadder, elevatedAt, ladderAt, meleeHeightBlocked } from './ramparts';
import { SAVE_VERSION, captureSave, migrateSave } from './save';
import { hasRooftops } from './rooftopAccess';
import { isCatwalkTile, isRoofWalkTile, isRooftopTile, placeRooftopCaches } from './rooftops';
import { pluralItem } from './systems';
import { tileColor } from './mapColors';
import type { MapData } from './types';

const zoneDir = join(process.cwd(), 'src', 'assets', 'zones');
const CITIES = ['hoffender', 'thornhaven', 'brightforge'];
const WALKED_BACK = ['eldenmoor', 'canipure', 'bramblebrook', 'illindral', 'gloomreach', 'zasar'];

function load(name: string): MapData {
  const file = name === 'hoffender' ? join(process.cwd(), 'src', 'assets', 'hoffender.tmj') : join(zoneDir, `${name}.tmj`);
  return parseTiledMap(JSON.parse(readFileSync(file, 'utf8')) as TiledJson);
}

function walkable(map: MapData, tx: number, ty: number): boolean {
  if (tx < 0 || ty < 0 || tx >= map.width || ty >= map.height) return false;
  return map.collision[ty * map.width + tx] === 0;
}

function roofWalk(map: MapData, tx: number, ty: number): boolean {
  if (!walkable(map, tx, ty)) return false;
  return isRoofWalkTile(map.ground[ty * map.width + tx] ?? 0);
}

describe('city rooftops and shortcuts', () => {
  it('opens walkable Hoffender roofs, ladders, caches, and a vantage sign', () => {
    const map = load('hoffender');
    expect(hasRooftops(map)).toBe(true);
    let decks = 0;
    let catwalks = 0;
    for (const id of map.ground) {
      if (isRoofWalkTile(id)) decks += 1;
      if (isRooftopTile(id) && (id - 458) % 5 === 2) catwalks += 1;
    }
    expect(decks).toBeGreaterThan(20);
    expect(catwalks).toBeGreaterThan(0);
    expect(map.spawns.some((spawn) => spawn.kind === 'ladder' && spawn.name.includes('roof'))).toBe(true);
    expect(map.spawns.filter((spawn) => spawn.kind === 'cache').length).toBeGreaterThan(0);
    expect(map.spawns.some((spawn) => spawn.kind === 'sign' && /rooftop vantage/i.test(spawn.name))).toBe(true);
    expect(tileColor(458)).not.toBe('#e6eef4');
    expect(tileColor(460)).not.toBe('#e6eef4');
    expect(map.ground[132 * map.width + 109]).toBe(10);
    expect(map.collision[132 * map.width + 109]).toBe(1);
    expect(map.ground[162 * map.width + 101]).not.toBe(25);
  });

  it('leaves walkable Wyrmrest stone alone when sealing house walls', () => {
    const map = load('spires');
    expect(map.ground[9 * map.width + 16]).toBe(28);
    expect(map.collision[9 * map.width + 16]).toBe(0);
    expect(map.ground[9 * map.width + 15]).toBe(3);
    expect(map.collision[9 * map.width + 15]).toBe(0);
    expect(map.collision[9 * map.width + 17]).toBe(0);
  });

  it('climbs Hoffender roofs from a vertical front-wall ladder and clears corner scraps', () => {
    const map = load('hoffender');
    const ups = map.spawns.filter((spawn) => spawn.kind === 'ladder' && /roof/.test(spawn.name) && !spawn.name.endsWith('down'));
    expect(ups.length).toBeGreaterThan(0);
    for (const ladder of ups) {
      const gx = Math.floor(ladder.x / map.tileWidth);
      const gy = Math.floor(ladder.y / map.tileWidth);
      const tx = Math.floor((ladder.toX ?? ladder.x) / map.tileWidth);
      const ty = Math.floor((ladder.toY ?? ladder.y) / map.tileWidth);
      expect(gx, ladder.name).toBe(tx);
      expect(gy, ladder.name).not.toBe(ty);
      expect(map.collision[gy * map.width + gx], `${ladder.name} street`).toBe(0);
      const y0 = Math.min(ty, gy);
      const y1 = Math.max(ty, gy);
      for (let y = y0; y <= y1; y++) {
        const id = map.ground[y * map.width + gx] ?? 0;
        expect(isCatwalkTile(id), `${ladder.name} catwalk ${gx},${y}`).toBe(false);
      }
    }
    for (let y = 1; y < map.height - 1; y++) {
      for (let x = 1; x < map.width - 1; x++) {
        if ((map.ground[y * map.width + x] ?? 0) !== 138) continue;
        const touchesWalk = [[1, 0], [-1, 0], [0, 1], [0, -1]].some(([dx, dy]) => isRoofWalkTile(map.ground[(y + dy) * map.width + x + dx] ?? 0));
        expect(touchesWalk, `scrap ${x},${y}`).toBe(false);
      }
    }
  });

  it('keeps roof ladders grounded inside the walls and off other ladders', () => {
    for (const zone of CITIES) {
      const map = load(zone);
      const ladders = map.spawns.filter((spawn) => spawn.kind === 'ladder');
      for (const ladder of ladders) {
        const tx = Math.floor(ladder.x / map.tileWidth);
        const ty = Math.floor(ladder.y / map.tileWidth);
        if (!/roof|shortcut/.test(ladder.name) || ladder.name.endsWith('down')) continue;
        expect(map.safe[ty * map.width + tx], `${zone} ${ladder.name} outside`).toBe(1);
        const nearby = ladders.filter((other) => other.name !== `${ladder.name} down` && other !== ladder && /roof|shortcut/.test(other.name) && Math.hypot(other.x - ladder.x, other.y - ladder.y) < 28);
        expect(nearby, `${zone} ${ladder.name} crowded by ${nearby.map((other) => other.name).join(',')}`).toEqual([]);
      }
    }
  }, 20000);

  it('climbs a Hoffender roof ladder up and back down onto the street', () => {
    const content = loadContent();
    const map = load('hoffender');
    const up = map.spawns.find((spawn) => spawn.kind === 'ladder' && spawn.name.includes('roof ladder') && !spawn.name.endsWith('down'));
    expect(up).toBeTruthy();
    const state = createWorld(content, map, 4, true);
    const player = getPlayer(state);
    player.x = up!.x;
    player.y = up!.y;
    state.portalLockMs = 0;
    state.ladderHold = false;
    step(state, content, map);
    expect(elevatedAt(map, player.x, player.y)).toBe(true);
    const topTx = Math.floor(player.x / map.tileWidth);
    const topTy = Math.floor(player.y / map.tileWidth);
    expect(walkable(map, topTx, topTy)).toBe(true);
    expect(bodyBlocked(map, player.x, player.y, 5, 3, false)).toBe(false);
    const down = ladderAt(map, player.x, player.y);
    expect(down).toBeTruthy();
    player.x = down!.x;
    player.y = down!.y;
    state.portalLockMs = 0;
    state.ladderHold = false;
    climbLadder(player, map, down!);
    expect(elevatedAt(map, player.x, player.y)).toBe(false);
    const landTx = Math.floor(player.x / map.tileWidth);
    const landTy = Math.floor(player.y / map.tileWidth);
    expect(walkable(map, landTx, landTy)).toBe(true);
    const escaped = ([[0, 6], [0, -6], [6, 0], [-6, 0]] as const).some(([dx, dy]) => {
      const moved = tryMove(map, player.x, player.y, dx, dy, 5, 3, false);
      return moved.x !== player.x || moved.y !== player.y;
    });
    expect(escaped).toBe(true);
  });

  it('lets Interact climb a nearby roof ladder', () => {
    const content = loadContent();
    const map = load('hoffender');
    const state = createWorld(content, map, 5, true);
    const player = getPlayer(state);
    const up = map.spawns.find((spawn) => {
      if (spawn.kind !== 'ladder' || !spawn.name.includes('roof ladder') || spawn.name.endsWith('down')) return false;
      return !state.actors.some((actor) => actor.kind === 'npc' && Math.hypot(actor.x - spawn.x, actor.y - spawn.y) < 36);
    })!;
    expect(up).toBeTruthy();
    player.x = up.x;
    player.y = up.y;
    applyIntent(state, { type: 'interact' }, content, map);
    expect(elevatedAt(map, player.x, player.y)).toBe(true);
  });

  it('keeps every opened roof reachable from a ladder', () => {
    for (const zone of CITIES) {
      const map = load(zone);
      if (!hasRooftops(map)) continue;
      const seen = new Set<string>();
      const queue: Array<[number, number]> = [];
      const elevated = (tx: number, ty: number) => {
        if (!walkable(map, tx, ty)) return false;
        const id = map.ground[ty * map.width + tx] ?? 0;
        return isRoofWalkTile(id) || (id >= 406 && id <= 457) || (id >= 289 && id <= 405);
      };
      for (const spawn of map.spawns) {
        if (spawn.kind !== 'ladder') continue;
        for (const [px, py] of [[spawn.x, spawn.y], [spawn.toX ?? spawn.x, spawn.toY ?? spawn.y]] as const) {
          const tx = Math.floor(px / map.tileWidth);
          const ty = Math.floor(py / map.tileWidth);
          if (!elevated(tx, ty)) continue;
          const key = `${tx},${ty}`;
          if (seen.has(key)) continue;
          seen.add(key);
          queue.push([tx, ty]);
        }
      }
      for (let i = 0; i < queue.length; i++) {
        const [x, y] = queue[i]!;
        for (const [nx, ny] of [[x + 1, y], [x - 1, y], [x, y + 1], [x, y - 1]] as const) {
          const key = `${nx},${ny}`;
          if (seen.has(key) || !elevated(nx, ny)) continue;
          seen.add(key);
          queue.push([nx, ny]);
        }
      }
      for (let y = 0; y < map.height; y++) {
        for (let x = 0; x < map.width; x++) {
          if (!roofWalk(map, x, y)) continue;
          expect(seen.has(`${x},${y}`), `${zone} trapped roof ${x},${y}`).toBe(true);
        }
      }
    }
  }, 20000);

  it('keeps a ground wolf from biting a hero on a Hoffender roof', () => {
    const content = loadContent();
    const map = load('hoffender');
    const state = createWorld(content, map, 11, true);
    const player = getPlayer(state);
    let roof: { x: number; y: number } | null = null;
    for (let y = 0; y < map.height && !roof; y++) {
      for (let x = 0; x < map.width; x++) {
        if (!roofWalk(map, x, y)) continue;
        roof = { x: x * 16 + 8, y: y * 16 + 14 };
        break;
      }
    }
    expect(roof).toBeTruthy();
    player.x = roof!.x;
    player.y = roof!.y;
    const wolf = state.actors.find((actor) => actor.kind === 'mob' && !actor.ally && actor.defId.includes('wolf'));
    expect(wolf).toBeTruthy();
    let street: { x: number; y: number } | null = null;
    for (let ty = Math.floor(player.y / 16) + 1; ty < map.height && !street; ty++) {
      for (let tx = Math.floor(player.x / 16) - 2; tx <= Math.floor(player.x / 16) + 2; tx++) {
        if (!walkable(map, tx, ty) || roofWalk(map, tx, ty) || elevatedAt(map, tx * 16 + 8, ty * 16 + 14)) continue;
        street = { x: tx * 16 + 8, y: ty * 16 + 14 };
        break;
      }
    }
    expect(street).toBeTruthy();
    wolf!.x = street!.x;
    wolf!.y = street!.y;
    wolf!.hate = [{ id: player.id, amount: 20 }];
    expect(meleeHeightBlocked(map, wolf!.x, wolf!.y, player.x, player.y)).toBe(true);
    const hp = player.hp;
    for (let i = 0; i < 90; i++) step(state, content, map);
    expect(player.hp).toBe(hp);
  });

  it('places rooftop caches, remembers opened ones, and keeps SAVE_VERSION 3', () => {
    const content = loadContent();
    const map = load('hoffender');
    const state = createWorld(content, map, 8, true);
    expect(state.ground.some((pile) => pile.cache)).toBe(true);
    const cache = state.ground.find((pile) => pile.cache)!;
    const player = getPlayer(state);
    player.x = cache.x;
    player.y = cache.y;
    for (let i = 0; i < 20; i++) step(state, content, map);
    expect(state.openedCaches.length).toBeGreaterThan(0);
    expect(pluralItem('trail ration')).toBe('trail rations');
    expect(pluralItem('wool bandage')).toBe('wool bandages');
    expect(SAVE_VERSION).toBe(3);
    const saved = captureSave(state);
    expect(saved.version).toBe(3);
    expect(saved.openedCaches?.length).toBeGreaterThan(0);
    const older = { ...saved, openedCaches: undefined };
    expect(migrateSave(older)?.openedCaches).toEqual([]);
    const again = createWorld(content, map, 9, true);
    again.openedCaches = [...(saved.openedCaches ?? [])];
    again.ground = [];
    placeRooftopCaches(again, map);
    expect(again.ground.some((pile) => pile.cacheId && saved.openedCaches?.includes(pile.cacheId))).toBe(false);
  });

  it('walks back wooden skybridges in towns that are not watch holds or keeps', () => {
    for (const zone of WALKED_BACK) {
      const map = load(zone);
      expect(hasRooftops(map), zone).toBe(false);
      expect(map.spawns.some((spawn) => spawn.kind === 'ladder' && /roof|shortcut/.test(spawn.name)), zone).toBe(false);
    }
  }, 20000);

  it('opens rooftops in the watch holds and keeps that still use them', () => {
    for (const zone of ['thornhaven', 'brightforge', 'grokthul']) {
      const map = load(zone);
      expect(hasRooftops(map), zone).toBe(true);
      const roofLadder = map.spawns.some((spawn) => spawn.kind === 'ladder' && /roof|shortcut/.test(spawn.name));
      let rampToRoof = false;
      for (let y = 1; y < map.height - 1 && !rampToRoof; y++) {
        for (let x = 1; x < map.width - 1; x++) {
          if (!isRoofWalkTile(map.ground[y * map.width + x] ?? 0) && !isCatwalkTile(map.ground[y * map.width + x] ?? 0)) continue;
          const beside = [[1, 0], [-1, 0], [0, 1], [0, -1]].some(([dx, dy]) => {
            const id = map.ground[(y + dy) * map.width + x + dx] ?? 0;
            return map.collision[(y + dy) * map.width + x + dx] === 0 && ((id >= 406 && id <= 457 && (id - 406) % 4 === 0) || (id >= 289 && id <= 405));
          });
          if (beside) {
            rampToRoof = true;
            break;
          }
        }
      }
      expect(roofLadder || rampToRoof, `${zone} roof access`).toBe(true);
    }
  }, 20000);

  it('keeps one purposeful ladder on a building and thins stacked wall climbs', () => {
    for (const zone of CITIES) {
      const map = load(zone);
      if (!hasRooftops(map)) continue;
      const ups = map.spawns.filter((spawn) => spawn.kind === 'ladder' && !spawn.name.endsWith('down'));
      const roofUps = ups.filter((spawn) => /roof|shortcut/.test(spawn.name));
      const wallUps = ups.filter((spawn) => !/roof|shortcut/.test(spawn.name));
      expect(roofUps.some((spawn) => /roof drop/.test(spawn.name)), `${zone} roof drops`).toBe(false);
      expect(wallUps.length, `${zone} wall ladders`).toBeLessThanOrEqual(8);
      expect(roofUps.length, `${zone} roof ladders`).toBeLessThanOrEqual(10);
      expect(ups.length, `${zone} climbs`).toBeLessThan(16);
      const roofSeen = new Uint8Array(map.width * map.height);
      const roofRoot = new Int32Array(map.width * map.height).fill(-1);
      let roofId = 0;
      for (let y = 0; y < map.height; y++) {
        for (let x = 0; x < map.width; x++) {
          if (!roofWalk(map, x, y) || roofSeen[y * map.width + x]) continue;
          const queue = [x, y];
          roofSeen[y * map.width + x] = 1;
          for (let i = 0; i < queue.length; i += 2) {
            const cx = queue[i]!;
            const cy = queue[i + 1]!;
            roofRoot[cy * map.width + cx] = roofId;
            for (const [nx, ny] of [[cx + 1, cy], [cx - 1, cy], [cx, cy + 1], [cx, cy - 1]] as const) {
              if (nx < 0 || ny < 0 || nx >= map.width || ny >= map.height || roofSeen[ny * map.width + nx] || !roofWalk(map, nx, ny)) continue;
              roofSeen[ny * map.width + nx] = 1;
              queue.push(nx, ny);
            }
          }
          roofId += 1;
        }
      }
      const claimed = new Map<number, string>();
      for (const ladder of roofUps) {
        const tx = Math.floor((ladder.toX ?? ladder.x) / map.tileWidth);
        const ty = Math.floor((ladder.toY ?? ladder.y) / map.tileWidth);
        let root = roofRoot[ty * map.width + tx] ?? -1;
        if (root < 0) {
          for (const [nx, ny] of [[tx + 1, ty], [tx - 1, ty], [tx, ty + 1], [tx, ty - 1]] as const) {
            if (nx < 0 || ny < 0 || nx >= map.width || ny >= map.height) continue;
            if ((roofRoot[ny * map.width + nx] ?? -1) >= 0) root = roofRoot[ny * map.width + nx]!;
          }
        }
        if (root < 0) continue;
        const prior = claimed.get(root);
        expect(prior, `${zone} ${ladder.name} shares a roof with ${prior}`).toBeUndefined();
        claimed.set(root, ladder.name);
      }
    }
    const hoffender = load('hoffender');
    const westOuter = hoffender.spawns.filter((spawn) => {
      if (spawn.kind !== 'ladder' || spawn.name.endsWith('down') || /roof|shortcut/.test(spawn.name)) return false;
      const tx = Math.floor((spawn.toX ?? spawn.x) / hoffender.tileWidth);
      const ty = Math.floor((spawn.toY ?? spawn.y) / hoffender.tileWidth);
      return tx <= 91 && ty >= 128 && ty <= 176;
    });
    expect(westOuter, 'Hoffender outer west ladders').toEqual([]);
    expect(hoffender.ground[126 * hoffender.width + 90], 'outer west ladder tile').not.toBe(408);
    for (let y = 0; y < hoffender.height; y++) {
      for (let x = 0; x < hoffender.width; x++) {
        const id = hoffender.ground[y * hoffender.width + x] ?? 0;
        if (id < 406 || id > 457) continue;
        const part = (id - 406) % 4;
        if (part !== 2 && part !== 3) continue;
        const used = hoffender.spawns.some((spawn) => spawn.kind === 'ladder' && Math.floor(spawn.x / hoffender.tileWidth) === x && Math.floor(spawn.y / hoffender.tileWidth) === y);
        expect(used, `orphan ladder ${x},${y}`).toBe(true);
      }
    }
    const left = [128, 129, 130].map((y) => {
      for (let x = 120; x <= 132; x++) {
        if (isRoofWalkTile(hoffender.ground[y * hoffender.width + x] ?? 0)) return x;
      }
      return -1;
    });
    expect(left[0], 'Hoffender center roof left edge').toBe(left[1]);
    expect(left[1], 'Hoffender center roof left edge').toBe(left[2]);
    expect(hoffender.ground[128 * hoffender.width + 124], 'center roof covers the wall line').toBeGreaterThanOrEqual(458);
  }, 20000);

  it('closes standalone city roofs that do not join a rampart, catwalk, cache, or vantage', () => {
    const eldenmoor = load('eldenmoor');
    expect(hasRooftops(eldenmoor), 'Eldenmoor rooftops walked back').toBe(false);
    expect(eldenmoor.spawns.some((spawn) => spawn.kind === 'ladder' && Math.floor(spawn.x / eldenmoor.tileWidth) === 91 && Math.floor(spawn.y / eldenmoor.tileWidth) === 167)).toBe(false);
    const hoff = load('hoffender');
    const cacheClimb = hoff.spawns.find((spawn) => {
      if (spawn.kind !== 'ladder' || spawn.name.endsWith('down') || /roof|shortcut/.test(spawn.name)) return false;
      const gx = Math.floor(spawn.x / hoff.tileWidth);
      const gy = Math.floor(spawn.y / hoff.tileWidth);
      return gx >= 146 && gx <= 154 && gy >= 180 && gy <= 186;
    });
    expect(cacheClimb, 'Hoffender night-cache rampart climb').toBeTruthy();
    const climbX = Math.floor(cacheClimb!.x / hoff.tileWidth);
    const climbY = Math.floor(cacheClimb!.y / hoff.tileWidth);
    const besideHouse = [[1, 0], [-1, 0], [0, 1], [0, -1]].some(([dx, dy]) => {
      const id = hoff.ground[(climbY + dy) * hoff.width + climbX + dx] ?? 0;
      return (id >= 10 && id <= 44) || (id >= 66 && id <= 217);
    });
    expect(besideHouse, `night-cache climb ${climbX},${climbY} beside a house`).toBe(false);
    expect(hoff.spawns.some((spawn) => spawn.kind === 'cache' && Math.floor(spawn.x / hoff.tileWidth) === 147 && Math.floor(spawn.y / hoff.tileWidth) === 176)).toBe(true);
  });
});
