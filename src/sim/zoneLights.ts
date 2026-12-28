/**
 * Environmental torch posts. Each post is a world point where a torch prop is
 * drawn, so dusk and night glows stay on a visible light.
 */

import { terrainGroup } from '../game/autotile';
import { prepareCityGates } from './cityGates';
import type { MapData } from './types';

export interface TorchPost {
  x: number;
  y: number;
}

function walkable(map: MapData, tx: number, ty: number): boolean {
  if (tx < 0 || ty < 0 || tx >= map.width || ty >= map.height) return false;
  return map.collision[ty * map.width + tx] === 0;
}

function wallAt(map: MapData, tx: number, ty: number): boolean {
  if (tx < 0 || ty < 0 || tx >= map.width || ty >= map.height) return false;
  const id = map.ground[ty * map.width + tx] ?? 0;
  return id === 23 || id === 24 || (id >= 250 && id <= 457);
}

function pathAt(map: MapData, tx: number, ty: number): boolean {
  if (tx < 0 || ty < 0 || tx >= map.width || ty >= map.height) return false;
  return terrainGroup(map.ground[ty * map.width + tx] ?? 0) === 'path';
}

export function zoneTorchPosts(map: MapData): TorchPost[] {
  prepareCityGates(map);
  const tw = map.tileWidth || 16;
  const posts: TorchPost[] = [];
  const add = (x: number, y: number) => {
    if (posts.some((post) => Math.hypot(post.x - x, post.y - y) < 64)) return;
    if (posts.length >= 36) return;
    posts.push({ x, y });
  };

  for (const gate of map.cityGates ?? []) {
    const road = gate.road.length ? gate.road : gate.mouths;
    if (!road.length) continue;
    const minTx = Math.min(...road.map((tile) => tile.tx));
    const maxTx = Math.max(...road.map((tile) => tile.tx));
    const minTy = Math.min(...road.map((tile) => tile.ty));
    const maxTy = Math.max(...road.map((tile) => tile.ty));
    if (gate.axis === 'ns') {
      if (wallAt(map, minTx - 1, maxTy)) add((minTx - 1) * tw + 12, maxTy * tw + 10);
      if (wallAt(map, maxTx + 1, maxTy)) add((maxTx + 1) * tw + 4, maxTy * tw + 10);
    } else {
      if (wallAt(map, maxTx, minTy - 1)) add(maxTx * tw + 8, (minTy - 1) * tw + 12);
      if (wallAt(map, maxTx, maxTy + 1)) add(maxTx * tw + 8, (maxTy + 1) * tw + 4);
    }
  }

  if (map.cityPostern) add(map.cityPostern.x + 14, map.cityPostern.y + 8);

  let ramparts = 0;
  for (let ty = 1; ty < map.height - 1; ty++) {
    for (let tx = 1; tx < map.width - 1; tx++) {
      const id = map.ground[ty * map.width + tx] ?? 0;
      if (id >= 406 && id <= 457 && (id - 406) % 4 === 0) {
        const nearGate = (map.cityGates ?? []).some((gate) => gate.road.some((tile) => Math.abs(tile.tx - tx) <= 2 && Math.abs(tile.ty - ty) <= 2));
        if (nearGate) continue;
        ramparts += 1;
        if (ramparts % 8 === 0) add(tx * tw + 8, ty * tw + 6);
      }
    }
  }

  for (let ty = 2; ty < map.height - 2; ty++) {
    for (let tx = 2; tx < map.width - 2; tx++) {
      if (!pathAt(map, tx, ty)) continue;
      const links = Number(pathAt(map, tx - 1, ty)) + Number(pathAt(map, tx + 1, ty)) + Number(pathAt(map, tx, ty - 1)) + Number(pathAt(map, tx, ty + 1));
      if (links < 3) continue;
      const sides: Array<[number, number]> = [[1, 0], [-1, 0], [0, 1], [0, -1]];
      for (const [dx, dy] of sides) {
        const sx = tx + dx;
        const sy = ty + dy;
        if (!walkable(map, sx, sy) || pathAt(map, sx, sy) || wallAt(map, sx, sy)) continue;
        add(sx * tw + 8, sy * tw + 10);
        break;
      }
    }
  }

  for (const spawn of map.spawns) {
    if (spawn.kind !== 'sign' && spawn.sprite !== 'signpost' && spawn.kind !== 'portal') continue;
    add(spawn.x + 12, spawn.y + 4);
  }

  add(map.bind.x + 14, map.bind.y + 6);
  return posts;
}
