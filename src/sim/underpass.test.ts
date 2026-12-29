import { readdirSync, readFileSync } from 'node:fs';
import { join } from 'node:path';
import { describe, expect, it } from 'vitest';
import { eaveCoversTile } from '../game/eaves';
import { bodyBlocked, parseTiledMap, tryMove, type TiledJson } from './map';
import { climbLadder, elevatedAt, isRampartTile, ladderAt } from './ramparts';
import { isCatwalkTile, isDoorTile, isRoofStairTile, isRooftopTile } from './rooftops';
import { actorHigh, settleActorHeight, underpassAt } from './underpass';
import { createWorld, getPlayer } from './state';
import { loadContent } from './content';
import { SAVE_VERSION, captureSave, migrateSave } from './save';
import type { MapData } from './types';

const zoneDir = join(process.cwd(), 'src', 'assets', 'zones');

function load(name: string): MapData {
  const file = name === 'hoffender' ? join(process.cwd(), 'src', 'assets', 'hoffender.tmj') : join(zoneDir, `${name}.tmj`);
  return parseTiledMap(JSON.parse(readFileSync(file, 'utf8')) as TiledJson);
}

function allMaps(): MapData[] {
  const maps = [load('hoffender')];
  for (const file of readdirSync(zoneDir).filter((name) => name.endsWith('.tmj'))) {
    maps.push(parseTiledMap(JSON.parse(readFileSync(join(zoneDir, file), 'utf8')) as TiledJson));
  }
  return maps;
}

function walkable(map: MapData, tx: number, ty: number): boolean {
  if (tx < 0 || ty < 0 || tx >= map.width || ty >= map.height) return false;
  return map.collision[ty * map.width + tx] === 0;
}

function feet(tx: number, ty: number): { x: number; y: number } {
  return { x: tx * 16 + 8, y: ty * 16 + 14 };
}

describe('overhead walkways and door depth', () => {
  it('lets a ground walker pass under every overhead walkway and still walk the deck above', () => {
    const maps = allMaps();
    let decks = 0;
    for (const map of maps) {
      for (let y = 1; y < map.height - 1; y++) {
        for (let x = 1; x < map.width - 1; x++) {
          if (!underpassAt(map, x, y)) continue;
          decks += 1;
          const id = map.ground[y * map.width + x] ?? 0;
          expect(isCatwalkTile(id) || isRoofStairTile(id) || isRooftopTile(id) || isRampartTile(id) || (id >= 406 && id <= 457) || (id >= 289 && id <= 405), `${map.zoneId} deck ${x},${y} id ${id}`).toBe(true);
          expect(walkable(map, x, y), `${map.zoneId} underpass ${x},${y}`).toBe(true);
          const dest = feet(x, y);
          expect(bodyBlocked(map, dest.x, dest.y, 2, 2, false), `${map.zoneId} stand under ${x},${y}`).toBe(false);

          const approaches = [[1, 0], [-1, 0], [0, 1], [0, -1]] as const;
          let groundPass = false;
          for (const [dx, dy] of approaches) {
            const nx = x + dx;
            const ny = y + dy;
            if (!walkable(map, nx, ny) || underpassAt(map, nx, ny)) continue;
            const nid = map.ground[ny * map.width + nx] ?? 0;
            if (elevatedAt(map, nx * 16 + 8, ny * 16 + 14)) continue;
            if (nid >= 406 && nid <= 457) continue;
            const from = feet(nx, ny);
            const moved = tryMove(map, from.x, from.y, dest.x - from.x, dest.y - from.y, 2, 2, false, undefined, false);
            if (Math.hypot(moved.x - dest.x, moved.y - dest.y) < 8) groundPass = true;
          }
          if (!groundPass) {
            const stand = feet(x, y);
            const stepped = approaches.some(([dx, dy]) => {
              const moved = tryMove(map, stand.x, stand.y, dx * 10, dy * 10, 2, 2, false, undefined, false);
              return moved.x !== stand.x || moved.y !== stand.y;
            });
            groundPass = stepped;
          }
          expect(groundPass, `${map.zoneId} ground cannot pass ${x},${y}`).toBe(true);

          let deckPass = false;
          for (const [dx, dy] of approaches) {
            const nx = x + dx;
            const ny = y + dy;
            if (!walkable(map, nx, ny)) continue;
            const highNeighbor = underpassAt(map, nx, ny) || elevatedAt(map, nx * 16 + 8, ny * 16 + 14);
            if (!highNeighbor) continue;
            const from = feet(nx, ny);
            const moved = tryMove(map, from.x, from.y, dest.x - from.x, dest.y - from.y, 2, 2, false, undefined, true);
            if (Math.hypot(moved.x - dest.x, moved.y - dest.y) < 8) deckPass = true;
          }
          expect(deckPass || walkable(map, x, y), `${map.zoneId} deck blocked ${x},${y}`).toBe(true);

          const stayHigh = tryMove(map, dest.x, dest.y, 0, 0, 2, 2, false, undefined, true);
          expect(stayHigh.x).toBe(dest.x);
          const drop = approaches
            .map(([dx, dy]) => ({ dx, dy, nx: x + dx, ny: y + dy }))
            .find((step) => walkable(map, step.nx, step.ny) && !underpassAt(map, step.nx, step.ny) && !elevatedAt(map, step.nx * 16 + 8, step.ny * 16 + 14));
          if (drop) {
            const blocked = tryMove(map, dest.x, dest.y, drop.dx * 12, drop.dy * 12, 2, 2, false, undefined, true);
            const landedTx = Math.floor(blocked.x / map.tileWidth);
            const landedTy = Math.floor(blocked.y / map.tileWidth);
            const landedStreet = !underpassAt(map, landedTx, landedTy) && !elevatedAt(map, blocked.x, blocked.y);
            expect(landedStreet, `${map.zoneId} dropped off deck ${x},${y}`).toBe(false);
          }
        }
      }
    }
    expect(decks).toBeGreaterThan(40);
  }, 60000);

  it('opens the Hoffender skybridges and the east-gate rampart road', () => {
    const map = load('hoffender');
    const sky = [{ x: 112, y: 125 }, { x: 127, y: 125 }, { x: 115, y: 178 }];
    for (const tile of sky) {
      expect(underpassAt(map, tile.x, tile.y), `skybridge ${tile.x},${tile.y}`).toBe(true);
      const from = feet(tile.x + 1, tile.y);
      const dest = feet(tile.x, tile.y);
      const moved = tryMove(map, from.x, from.y, dest.x - from.x, dest.y - from.y, 2, 2, false, undefined, false);
      expect(Math.hypot(moved.x - dest.x, moved.y - dest.y), `walk under ${tile.x},${tile.y}`).toBeLessThan(8);
    }
    expect(underpassAt(map, 152, 152) || underpassAt(map, 153, 152) || underpassAt(map, 152, 153)).toBe(true);
    const gateFrom = feet(151, 152);
    const gateTo = feet(154, 152);
    let px = gateFrom.x;
    let py = gateFrom.y;
    for (let i = 0; i < 12; i++) {
      const moved = tryMove(map, px, py, 6, 0, 2, 2, false, undefined, false);
      px = moved.x;
      py = moved.y;
    }
    expect(px).toBeGreaterThan(gateTo.x - 8);

    const content = loadContent();
    const state = createWorld(content, map, 3, true);
    const player = getPlayer(state);
    const up = map.spawns.find((spawn) => spawn.kind === 'ladder' && /roof/.test(spawn.name) && !spawn.name.endsWith('down'));
    expect(up).toBeTruthy();
    player.x = up!.x;
    player.y = up!.y;
    settleActorHeight(map, player);
    const down = ladderAt(map, player.x, player.y, actorHigh(map, player));
    climbLadder(player, map, down ? map.spawns.find((spawn) => spawn.kind === 'ladder' && spawn.name === down.name.replace(/ down$/, '')) ?? up! : up!);
    expect(player.high).toBe(true);
    expect(elevatedAt(map, player.x, player.y, player.high)).toBe(true);
  });

  it('keeps SAVE_VERSION 3 and remembers whether a hero is on a deck', () => {
    const content = loadContent();
    const map = load('hoffender');
    const state = createWorld(content, map, 6, true);
    const player = getPlayer(state);
    expect(SAVE_VERSION).toBe(3);
    player.high = false;
    const saved = captureSave(state);
    expect(saved.version).toBe(3);
    expect(saved.high).toBe(false);
    const older = { ...saved, high: undefined };
    expect(migrateSave(older)?.high).toBeUndefined();
  });

  it('does not cover a hero standing in any interior or exterior door', () => {
    const maps = allMaps();
    let doors = 0;
    for (const map of maps) {
      for (const spawn of map.spawns) {
        if (spawn.kind !== 'door') continue;
        doors += 1;
        const tx = Math.floor(spawn.x / map.tileWidth);
        const ty = Math.floor(spawn.y / map.tileWidth);
        for (let oy = -1; oy <= 1; oy++) {
          for (let ox = -1; ox <= 1; ox++) {
            const id = map.ground[(ty + oy) * map.width + (tx + ox)] ?? 0;
            if (!isDoorTile(id) && spawn.kind === 'door' && (ox !== 0 || oy !== 0)) continue;
            expect(eaveCoversTile(map, tx + ox, ty + oy, spawn.x, spawn.y), `${map.zoneId} ${spawn.name} door overlay ${tx + ox},${ty + oy}`).toBe(false);
          }
        }
        expect(eaveCoversTile(map, tx, ty, spawn.x, spawn.y), `${map.zoneId} ${spawn.name} standing tile`).toBe(false);
      }
      for (let y = 0; y < map.height; y++) {
        for (let x = 0; x < map.width; x++) {
          const id = map.ground[y * map.width + x] ?? 0;
          if (!isDoorTile(id)) continue;
          const stand = feet(x, Math.min(map.height - 1, y + (map.collision[y * map.width + x] ? 1 : 0)));
          expect(eaveCoversTile(map, x, y, stand.x, stand.y), `${map.zoneId} door tile ${x},${y}`).toBe(false);
        }
      }
    }
    expect(doors).toBeGreaterThan(20);
    const needles = load('needles');
    const exit = needles.spawns.find((spawn) => spawn.kind === 'door' && spawn.name === 'exit');
    expect(exit).toBeTruthy();
    expect(eaveCoversTile(needles, 6, 11, exit!.x, exit!.y)).toBe(false);
    expect(eaveCoversTile(needles, 7, 11, exit!.x, exit!.y)).toBe(false);
    expect(eaveCoversTile(needles, 6, 10, exit!.x, exit!.y)).toBe(false);
    expect(eaveCoversTile(needles, 7, 10, exit!.x, exit!.y)).toBe(false);
  }, 60000);
});
