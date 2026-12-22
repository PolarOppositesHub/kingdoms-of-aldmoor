import { readdirSync, readFileSync } from 'node:fs';
import { join } from 'node:path';
import { describe, expect, it } from 'vitest';
import { parseTiledMap, type TiledJson } from './map';
import { tileColor } from './mapColors';
import bounds from '../assets/chart-bounds.json';
import type { MapData } from './types';

const zoneDir = join(process.cwd(), 'src', 'assets', 'zones');

function loadMaps(): MapData[] {
  const maps = [parseTiledMap(JSON.parse(readFileSync(join(process.cwd(), 'src', 'assets', 'hoffender.tmj'), 'utf8')) as TiledJson)];
  for (const file of readdirSync(zoneDir).filter((name) => name.endsWith('.tmj'))) {
    maps.push(parseTiledMap(JSON.parse(readFileSync(join(zoneDir, file), 'utf8')) as TiledJson));
  }
  return maps;
}

const CURTAIN = new Set([
  250, 251, 252, 253, 254, 255, 256, 257, 258, 259, 260, 261, 262, 263, 264, 265, 266, 267, 268, 269, 270,
  271, 272, 273, 274, 275, 276, 277, 278, 279, 280, 281, 282, 283, 284, 285, 286, 287, 288,
]);

const HOMES = ['hoffender', 'thornhaven', 'brightforge', 'eldenmoor', 'canipure', 'grokthul', 'bramblebrook', 'illindral', 'gloomreach', 'zasar'];

describe('walled city redesign', () => {
  it('gives home cities cultural curtains, round towers, and a footprint that is not a clean box', () => {
    const maps = loadMaps();
    for (const zone of HOMES) {
      const map = maps.find((entry) => entry.zoneId === zone);
      expect(map, zone).toBeTruthy();
      const walls: Array<[number, number]> = [];
      let towers = 0;
      for (let y = 0; y < map!.height; y++) {
        for (let x = 0; x < map!.width; x++) {
          const tile = map!.ground[y * map!.width + x];
          if (!CURTAIN.has(tile)) continue;
          walls.push([x, y]);
          if (tile % 3 !== 1) towers += 1; // tower and cap ids are 251,252,254,...
        }
      }
      expect(walls.length, `${zone} curtain`).toBeGreaterThan(20);
      expect(towers, `${zone} towers`).toBeGreaterThan(4);
      const xs = walls.map(([x]) => x);
      const ys = walls.map(([, y]) => y);
      const minX = Math.min(...xs);
      const maxX = Math.max(...xs);
      const minY = Math.min(...ys);
      const maxY = Math.max(...ys);
      const north = walls.filter(([, y]) => y === minY).length;
      const south = walls.filter(([, y]) => y === maxY).length;
      const west = walls.filter(([x]) => x === minX).length;
      const east = walls.filter(([x]) => x === maxX).length;
      const box = (maxX - minX + 1) * 2 + (maxY - minY + 1) * 2 - 4;
      const rim = north + south + west + east;
      expect(rim, `${zone} is still a clean rectangle`).toBeLessThan(box * 0.72);
    }
  });

  it('keeps every door, npc, bind, and spawn on open ground', () => {
    for (const map of loadMaps()) {
      for (const spawn of map.spawns) {
        if (!['door', 'npc', 'bind', 'spawn'].includes(spawn.kind)) continue;
        const tx = Math.floor(spawn.x / map.tileWidth);
        const ty = Math.floor(spawn.y / map.tileWidth);
        expect(map.collision[ty * map.width + tx], `${map.zoneId} ${spawn.kind} ${spawn.name}`).toBe(0);
      }
    }
  });

  it('paints redesigned walls on the zone map and keeps them inside the town charts', () => {
    const charts = bounds as Record<string, { zone: string; x: number; y: number; w: number; h: number }>;
    const townCharts = ['hoffender', 'graymoor', 'blackpine', 'eldenmoor', 'brightforge', 'canipure', 'grokthul', 'bramblebrook', 'illindral', 'zasar'];
    const maps = loadMaps();
    for (const id of [250, 251, 253, 256, 262, 271, 277, 286]) {
      expect(tileColor(id), `tile ${id}`).not.toBe('#e6eef4');
    }
    expect(tileColor(252), 'snow tower cap').toBe('#d5e6f0');
    expect(tileColor(143), 'cobble').not.toBe('#e6eef4');
    expect(tileColor(69), 'human roof').not.toBe('#e6eef4');
    for (const chartId of townCharts) {
      const box = charts[chartId];
      const map = maps.find((entry) => entry.zoneId === box.zone)!;
      let walls = 0;
      for (let y = 0; y < map.height; y++) {
        for (let x = 0; x < map.width; x++) {
          const tile = map.ground[y * map.width + x];
          if (tile < 250 || tile > 288) continue;
          if (x < box.x - 2 || y < box.y - 2 || x > box.x + box.w + 1 || y > box.y + box.h + 1) continue;
          walls += 1;
          expect(x >= box.x && y >= box.y && x < box.x + box.w && y < box.y + box.h, `${chartId} wall ${x},${y}`).toBe(true);
          expect(tileColor(tile), `${chartId} color ${tile}`).not.toBe('#e6eef4');
        }
      }
      expect(walls, chartId).toBeGreaterThan(20);
    }
  });
});
