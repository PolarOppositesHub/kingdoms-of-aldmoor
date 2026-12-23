import { readdirSync, readFileSync } from 'node:fs';
import { join } from 'node:path';
import { describe, expect, it } from 'vitest';
import { parseTiledMap, type TiledJson } from './map';
import { tileColor } from './mapColors';
import bounds from '../assets/chart-bounds.json';
import type { MapData } from './types';

const zoneDir = join(process.cwd(), 'src', 'assets', 'zones');

let cachedMaps: MapData[] | null = null;

function loadMaps(): MapData[] {
  if (cachedMaps) return cachedMaps;
  const maps = [parseTiledMap(JSON.parse(readFileSync(join(process.cwd(), 'src', 'assets', 'hoffender.tmj'), 'utf8')) as TiledJson)];
  for (const file of readdirSync(zoneDir).filter((name) => name.endsWith('.tmj'))) {
    maps.push(parseTiledMap(JSON.parse(readFileSync(join(zoneDir, file), 'utf8')) as TiledJson));
  }
  cachedMaps = maps;
  return maps;
}

const CURTAIN = new Set<number>();
for (let id = 250; id <= 405; id++) CURTAIN.add(id);

const HOMES = [
  'hoffender', 'thornhaven', 'valdoria', 'eldenmoor', 'brightforge', 'wyrmrest', 'ironhollow', 'canipure',
  'grokthul', 'grokthul_peaks', 'ashdeep', 'veilspire', 'bramblebrook', 'saltmere', 'badlands',
  'elden_outskirts', 'mistwood', 'ashen_fields', 'kharn_dolum', 'dark_lands', 'illindral', 'gloomreach',
  'zasar', 'sunder_landing', 'morzul', 'ashfall', 'scalded', 'spires', 'frostfang', 'dread_march',
];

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
          if (tile >= 289) towers += 1;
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

      const seen = new Set<string>();
      let drums = 0;
      for (const [x, y] of walls) {
        const tile = map!.ground[y * map!.width + x];
        if (tile < 289 || seen.has(`${x},${y}`)) continue;
        const stack = [[x, y]];
        seen.add(`${x},${y}`);
        let size = 0;
        while (stack.length) {
          const [cx, cy] = stack.pop()!;
          size += 1;
          for (const [nx, ny] of [[cx + 1, cy], [cx - 1, cy], [cx, cy + 1], [cx, cy - 1]]) {
            const key = `${nx},${ny}`;
            if (seen.has(key)) continue;
            if (nx < 0 || ny < 0 || nx >= map!.width || ny >= map!.height) continue;
            const next = map!.ground[ny * map!.width + nx];
            if (next < 289 || next > 405) continue;
            seen.add(key);
            stack.push([nx, ny]);
          }
        }
        expect(size, `${zone} drum cluster at ${x},${y}`).toBe(9);
        drums += 1;
      }
      expect(drums, `${zone} drum towers`).toBeGreaterThan(3);

      const wallSet = new Set(walls.map(([x, y]) => `${x},${y}`));
      let linked = 0;
      for (const [x, y] of walls) {
        const neighbors = [[x + 1, y], [x - 1, y], [x, y + 1], [x, y - 1]]
          .filter(([nx, ny]) => wallSet.has(`${nx},${ny}`)).length;
        if (neighbors >= 1) linked += 1;
      }
      expect(linked, `${zone} connected curtain`).toBeGreaterThan(walls.length * 0.92);
    }
  }, 20000);

  it('lets a walker reach every walled city from the wilds', () => {
    const maps = loadMaps();
    const centers: Record<string, [number, number]> = {
      hoffender: [122, 152], thornhaven: [136, 54], valdoria: [185, 123], eldenmoor: [128, 200],
      brightforge: [128, 74], wyrmrest: [128, 130], ironhollow: [136, 98], canipure: [181, 123],
      grokthul: [128, 74], grokthul_peaks: [132, 185], ashdeep: [128, 78], veilspire: [128, 76],
      bramblebrook: [132, 90], saltmere: [128, 74], badlands: [128, 62], elden_outskirts: [128, 212],
      mistwood: [56, 220], ashen_fields: [44, 128], kharn_dolum: [128, 206], dark_lands: [128, 214],
      illindral: [124, 198], gloomreach: [68, 128], zasar: [128, 202], sunder_landing: [132, 144],
      morzul: [128, 212], ashfall: [128, 212], scalded: [132, 202], spires: [128, 227],
      frostfang: [125, 199], dread_march: [128, 64],
    };
    for (const zone of HOMES) {
      const map = maps.find((entry) => entry.zoneId === zone)!;
      const walk = (x: number, y: number) => x >= 0 && y >= 0 && x < map.width && y < map.height && map.collision[y * map.width + x] === 0;
      let start: [number, number] | null = null;
      // Frostfang's northwest corner is cliff, so start from the first walkable wilds tile.
      for (let y = 1; y < map.height - 1 && !start; y++) {
        for (let x = 1; x < map.width - 1; x++) {
          if (!walk(x, y)) continue;
          if (x > 36 && y > 36 && x < map.width - 36 && y < map.height - 36) continue;
          start = [x, y];
          break;
        }
      }
      expect(start, `${zone} wilds`).toBeTruthy();
      const seen = new Set<string>([`${start![0]},${start![1]}`]);
      const queue = [start!];
      for (let i = 0; i < queue.length; i++) {
        const [x, y] = queue[i];
        for (const [nx, ny] of [[x + 1, y], [x - 1, y], [x, y + 1], [x, y - 1]] as const) {
          const key = `${nx},${ny}`;
          if (seen.has(key) || !walk(nx, ny)) continue;
          seen.add(key);
          queue.push([nx, ny]);
        }
      }
      const [cx, cy] = centers[zone];
      let reached = false;
      for (let r = 0; r < 16 && !reached; r++) {
        for (let dy = -r; dy <= r && !reached; dy++) {
          for (let dx = -r; dx <= r; dx++) {
            if (seen.has(`${cx + dx},${cy + dy}`)) reached = true;
          }
        }
      }
      expect(reached, `${zone} is sealed shut`).toBe(true);
    }
  }, 20000);

  it('keeps every door, npc, bind, and spawn on open ground', () => {
    for (const map of loadMaps()) {
      for (const spawn of map.spawns) {
        if (!['door', 'npc', 'bind', 'spawn'].includes(spawn.kind)) continue;
        const tx = Math.floor(spawn.x / map.tileWidth);
        const ty = Math.floor(spawn.y / map.tileWidth);
        expect(map.collision[ty * map.width + tx], `${map.zoneId} ${spawn.kind} ${spawn.name}`).toBe(0);
      }
    }
  }, 20000);

  it('widens leftover one-tile doors and opens a way into those houses', () => {
    const maps = loadMaps();
    const home = maps.find((entry) => entry.zoneId === 'hoffender')!;
    let narrow = 0;
    let wide = 0;
    for (let i = 0; i < home.ground.length; i++) {
      if (home.ground[i] === 13) narrow += 1;
      if (home.ground[i] === 37 || home.ground[i] === 38) wide += 1;
    }
    expect(narrow).toBe(0);
    expect(wide).toBeGreaterThan(8);
    const houseDoors = home.spawns.filter((spawn) => spawn.kind === 'door' && spawn.toZone === 'house');
    expect(houseDoors.length).toBeGreaterThan(4);
    for (const door of houseDoors) {
      const tx = Math.floor(door.x / home.tileWidth);
      const ty = Math.floor(door.y / home.tileWidth);
      expect(home.collision[ty * home.width + tx], door.name).toBe(0);
    }
    const house = maps.find((entry) => entry.zoneId === 'house');
    expect(house).toBeTruthy();
    expect(house!.spawns.some((spawn) => spawn.kind === 'door' && spawn.toZone)).toBe(true);
  }, 20000);

  it('lays walkable ramparts, ladders, and wall guards on the redesigned curtains', () => {
    const maps = loadMaps();
    for (const zone of ['hoffender', 'thornhaven', 'brightforge']) {
      const map = maps.find((entry) => entry.zoneId === zone)!;
      let ramparts = 0;
      let ladders = 0;
      for (let i = 0; i < map.ground.length; i++) {
        const tile = map.ground[i]!;
        if (tile >= 406 && tile <= 457 && (tile - 406) % 4 === 0 && map.collision[i] === 0) ramparts += 1;
        if (tile >= 406 && tile <= 457 && (tile - 406) % 4 >= 2) ladders += 1;
      }
      expect(ramparts, `${zone} ramparts`).toBeGreaterThan(20);
      expect(ladders, `${zone} ladders`).toBeGreaterThan(2);
      expect(map.spawns.filter((spawn) => spawn.kind === 'ladder').length, `${zone} ladder triggers`).toBeGreaterThan(2);
      expect(map.spawns.some((spawn) => spawn.kind === 'mob' && spawn.defId === 'wall_archer'), `${zone} archers`).toBe(true);
      expect(map.spawns.some((spawn) => spawn.kind === 'mob' && spawn.defId === 'wall_guard'), `${zone} guards`).toBe(true);
      expect(tileColor(406)).not.toBe('#e6eef4');
      expect(tileColor(407)).not.toBe('#e6eef4');
    }
  }, 20000);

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
          if (tile < 250 || tile > 405) continue;
          if (x < box.x - 2 || y < box.y - 2 || x > box.x + box.w + 1 || y > box.y + box.h + 1) continue;
          walls += 1;
          expect(x >= box.x && y >= box.y && x < box.x + box.w && y < box.y + box.h, `${chartId} wall ${x},${y}`).toBe(true);
          expect(tileColor(tile), `${chartId} color ${tile}`).not.toBe('#e6eef4');
        }
      }
      expect(walls, chartId).toBeGreaterThan(20);
    }
  }, 20000);
});
