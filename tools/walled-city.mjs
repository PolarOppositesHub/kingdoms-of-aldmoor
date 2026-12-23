/**
 * Walled-city visual pass.
 * Breaks rectangular curtains into jogged, terrain-hugging walls with round
 * bastions, then fills the yards with districts, offset streets, and props.
 * Does not add ramparts, ladders, roofs you can walk, or night gates.
 */
import { T, TILE } from './frostmere-map.mjs';
import { stampBuilding } from './buildings.mjs';
import { cityTiles, CITY_WALL_IDS } from './city-tiles.mjs';

const WET = new Set([T.WATER, T.WATER_B, T.DOCK, T.CLIFF]);
const PATHS = new Set([T.PATH, T.PATH_B, T.COBBLE, T.STEP, T.WHITE]);
const STREETS = new Set([T.PATH, T.PATH_B, T.STEP]);

/** Hand-picked opening tiles from prologuePlaces. Walls and towers must leave these open. */
const OPENING = {
  hoffender: [[122, 119], [123, 119], [172, 146]],
  thornhaven: [[79, 131], [80, 132], [96, 164]],
  brightforge: [[128, 113], [127, 114], [122, 136]],
  eldenmoor: [[128, 155], [129, 155], [128, 140]],
  canipure: [[147, 120], [146, 120], [132, 118]],
  grokthul: [[128, 113], [128, 114], [128, 132]],
  bramblebrook: [[128, 125], [127, 126], [120, 148]],
  illindral: [[120, 155], [121, 155], [120, 146]],
  gloomreach: [[27, 124], [26, 124], [16, 124]],
  zasar: [[128, 167], [127, 167], [128, 152]],
};

/** Race homes that must stay open even when the spawn object sits on a gate. */
const HOME_TILES = {
  hoffender: [[99, 136]],
  thornhaven: [[54, 148]],
  brightforge: [[120, 70]],
  eldenmoor: [[78, 204]],
  canipure: [[176, 118]],
  illindral: [[120, 162]],
  gloomreach: [[64, 124]],
  grokthul: [[128, 72]],
  bramblebrook: [[128, 88]],
  zasar: [[128, 200]],
};

const CITIES = [
  { zone: 'hoffender', culture: 'barb', style: 'barb', floor: T.PATH, boxes: [[90, 120, 154, 184]] },
  { zone: 'thornhaven', culture: 'human', style: 'human', floor: T.COBBLE, boxes: [[88, 16, 184, 92], [30, 108, 78, 168]] },
  { zone: 'valdoria', culture: 'human', style: 'human', floor: T.COBBLE, boxes: [[150, 78, 220, 168]] },
  { zone: 'eldenmoor', culture: 'elf', style: 'elf', floor: T.WHITE, boxes: [[108, 190, 148, 218], [86, 176, 170, 230], [64, 156, 192, 246]] },
  { zone: 'brightforge', culture: 'dwarf', style: 'dwarf', floor: T.ROCK_GROUND, boxes: [[80, 36, 176, 112]] },
  { zone: 'wyrmrest', culture: 'human', style: 'human', floor: T.COBBLE, boxes: [[70, 70, 186, 190]] },
  { zone: 'ironhollow', culture: 'human', style: 'human', floor: T.COBBLE, boxes: [[96, 56, 176, 140]] },
  { zone: 'canipure', culture: 'wood', style: 'wood', floor: T.GRASS, boxes: [[148, 78, 214, 168]] },
  { zone: 'grokthul', culture: 'ogre', style: 'ogre', floor: T.MUD, boxes: [[80, 36, 176, 112]] },
  { zone: 'grokthul_peaks', culture: 'ogre', style: 'ogre', floor: T.MUD, boxes: [[96, 156, 168, 214]] },
  { zone: 'ashdeep', culture: 'darkbrune', style: 'darkbrune', floor: T.ROCK_GROUND, boxes: [[80, 36, 176, 120]] },
  { zone: 'veilspire', culture: 'mistbrune', style: 'mistbrune', floor: T.COBBLE, boxes: [[88, 40, 168, 112]] },
  { zone: 'bramblebrook', culture: 'halfling', style: 'halfling', floor: T.PATH, boxes: [[96, 56, 168, 124]] },
  { zone: 'saltmere', culture: 'human', style: 'human', floor: T.COBBLE, boxes: [[80, 36, 176, 112]] },
  { zone: 'badlands', culture: 'ogre', style: 'ogre', floor: T.MUD, boxes: [[88, 28, 168, 96]] },
  { zone: 'elden_outskirts', culture: 'elf', style: 'elf', floor: T.WHITE, boxes: [[96, 188, 160, 236]] },
  { zone: 'mistwood', culture: 'wood', style: 'wood', floor: T.PATH, boxes: [[24, 200, 88, 240]] },
  { zone: 'ashen_fields', culture: 'dwarf', style: 'dwarf', floor: T.PATH, boxes: [[16, 96, 72, 160]] },
  { zone: 'kharn_dolum', culture: 'kharn', style: 'kharn', floor: T.PATH, boxes: [[96, 176, 160, 236]] },
  { zone: 'dark_lands', culture: 'darkelf', style: 'darkelf', floor: T.PATH, boxes: [[96, 188, 160, 240]] },
  { zone: 'illindral', culture: 'darkelf', style: 'darkelf', floor: T.PATH, boxes: [[48, 156, 200, 240]] },
  { zone: 'gloomreach', culture: 'troll', style: 'troll', floor: T.MUD, boxes: [[28, 88, 108, 168]] },
  { zone: 'zasar', culture: 'zasar', style: 'human', floor: T.COBBLE, boxes: [[72, 168, 184, 236]] },
  { zone: 'sunder_landing', culture: 'human', style: 'human', floor: T.COBBLE, boxes: [[88, 112, 176, 176]] },
  { zone: 'morzul', culture: 'kharn', style: 'kharn', floor: T.COBBLE, boxes: [[72, 184, 184, 240]] },
  { zone: 'ashfall', culture: 'dwarf', style: 'dwarf', floor: T.PATH, boxes: [[100, 188, 156, 236]] },
  { zone: 'scalded', culture: 'dwarf', style: 'dwarf', floor: T.PATH, boxes: [[96, 176, 168, 228]] },
  { zone: 'spires', culture: 'human', style: 'human', floor: T.PATH, boxes: [[96, 198, 160, 246]] },
  { zone: 'frostfang', culture: 'barb', style: 'barb', floor: T.PATH, boxes: [[100, 174, 150, 224]] },
  { zone: 'dread_march', culture: 'kharn', style: 'kharn', floor: T.MUD, boxes: [[96, 40, 160, 88]] },
  { zone: 'scalebreak', culture: 'zasar', style: 'human', floor: T.PATH, boxes: [] },
];

function hash(x, y, salt = 0) {
  let n = Math.imul(x + 1 + salt * 131, 0x9e3779b1) ^ Math.imul(y + 1, 0x85ebca6b);
  n = Math.imul(n ^ (n >>> 16), 0xc2b2ae35);
  return ((n >>> 0) % 10000) / 10000;
}

function feet(tx, ty) {
  return { x: tx * TILE + 8, y: ty * TILE + 14 };
}

function tileOf(obj) {
  return { tx: Math.floor(obj.x / TILE), ty: Math.floor(obj.y / TILE) };
}

function inMap(map, x, y) {
  return y >= 1 && x >= 1 && y < map.ground.length - 1 && x < map.ground[0].length - 1;
}

function hardReservedSet(map) {
  const reserved = new Set();
  for (const obj of map.objects) {
    if (!['npc', 'door', 'bind', 'spawn', 'sign', 'seam'].includes(obj.kind)) continue;
    const { tx, ty } = tileOf(obj);
    reserved.add(`${tx},${ty}`);
    if (obj.kind === 'door') reserved.add(`${tx},${ty + 1}`);
  }
  for (const [tx, ty] of OPENING[map.id] ?? []) reserved.add(`${tx},${ty}`);
  return reserved;
}

function occupyReserved(map) {
  const reserved = new Set();
  for (const obj of map.objects) {
    if (!['npc', 'door', 'bind', 'spawn', 'sign', 'seam'].includes(obj.kind)) continue;
    const { tx, ty } = tileOf(obj);
    reserved.add(`${tx},${ty}`);
    if (obj.kind === 'door') reserved.add(`${tx},${ty + 1}`);
  }
  const bottoms = new Set([37, 38, 43, 44, 76, 77, 88, 89, 100, 101, 112, 113, 124, 125, 156, 157, 168, 169, 180, 181, 192, 193, 204, 205, 216, 217]);
  for (let y = 0; y < map.ground.length; y++) {
    for (let x = 0; x < map.ground[0].length; x++) {
      if (!bottoms.has(map.ground[y][x])) continue;
      for (let dy = -2; dy <= 2; dy++) {
        for (let dx = -2; dx <= 2; dx++) reserved.add(`${x + dx},${y + dy}`);
      }
    }
  }
  for (const [tx, ty] of OPENING[map.id] ?? []) {
    for (let dy = -1; dy <= 1; dy++) {
      for (let dx = -1; dx <= 1; dx++) reserved.add(`${tx + dx},${ty + dy}`);
    }
  }
  return reserved;
}

function reservedSet(map) {
  const reserved = new Set();
  for (const obj of map.objects) {
    if (!['npc', 'door', 'bind', 'spawn', 'sign', 'seam'].includes(obj.kind)) continue;
    const { tx, ty } = tileOf(obj);
    const reach = obj.kind === 'door' ? 2 : 1;
    for (let dy = -reach; dy <= reach; dy++) {
      for (let dx = -reach; dx <= reach; dx++) reserved.add(`${tx + dx},${ty + dy}`);
    }
  }
  const bottoms = new Set([37, 38, 43, 44, 76, 77, 88, 89, 100, 101, 112, 113, 124, 125, 156, 157, 168, 169, 180, 181, 192, 193, 204, 205, 216, 217]);
  for (let y = 0; y < map.ground.length; y++) {
    for (let x = 0; x < map.ground[0].length; x++) {
      if (!bottoms.has(map.ground[y][x])) continue;
      for (let dy = -2; dy <= 2; dy++) {
        for (let dx = -2; dx <= 2; dx++) reserved.add(`${x + dx},${y + dy}`);
      }
    }
  }
  for (const [tx, ty] of OPENING[map.id] ?? []) {
    for (let dy = -1; dy <= 1; dy++) {
      for (let dx = -1; dx <= 1; dx++) reserved.add(`${tx + dx},${ty + dy}`);
    }
  }
  return reserved;
}

function isWallTile(tile) {
  return CITY_WALL_IDS.has(tile);
}

function isCurtainTile(tile) {
  return (tile >= 250 && tile <= 405) || tile === T.PALISADE || tile === T.STONE || tile === T.FENCE || tile === T.POST || tile === T.STONE_FRONT || tile === T.GATE;
}

function isDrumTile(tile) {
  return tile >= 289 && tile <= 405;
}

function limitSteps(values) {
  if (!values.length) return values;
  for (let i = 1; i < values.length; i++) {
    if (values[i] > values[i - 1] + 1) values[i] = values[i - 1] + 1;
    if (values[i] < values[i - 1] - 1) values[i] = values[i - 1] - 1;
  }
  for (let i = values.length - 2; i >= 0; i--) {
    if (values[i] > values[i + 1] + 1) values[i] = values[i + 1] + 1;
    if (values[i] < values[i + 1] - 1) values[i] = values[i + 1] - 1;
  }
  return values;
}

function sideProfile(len, seed) {
  const target = new Array(len + 1).fill(0);
  if (len < 10) return target;
  // Straight curtain runs. Only the four outer corners chamfer, at 45 degrees.
  const chamfer = Math.min(8, Math.max(5, Math.floor(len / 10)));
  for (let i = 0; i <= chamfer; i++) {
    target[i] = -(chamfer - i);
    target[len - i] = -(chamfer - i);
  }
  return limitSteps(target);
}

function sideJog(along, len, seed, nearGate) {
  if (nearGate || along < 4 || along > len - 4) return 0;
  return sideProfile(len, seed)[along] ?? 0;
}

function canOccupy(map, x, y, reserved) {
  if (!inMap(map, x, y)) return false;
  if (reserved.has(`${x},${y}`)) return false;
  const tile = map.ground[y][x];
  if (WET.has(tile)) return false;
  if (PATHS.has(tile) && !map.solid[y][x]) return false;
  return true;
}

function nearGate(gates, x, y, reach = 2) {
  for (const key of gates) {
    const [gx, gy] = key.split(',').map(Number);
    if (Math.abs(gx - x) <= reach && Math.abs(gy - y) <= reach) return true;
  }
  return false;
}

function drumFits(map, cx, cy, reserved, gates, placed, allowGateFlank = false) {
  if (placed.some(([px, py]) => Math.abs(px - cx) < 7 && Math.abs(py - cy) < 7)) return false;
  let onCurtain = false;
  for (let row = 0; row < 3; row++) {
    for (let col = 0; col < 3; col++) {
      const x = cx + col - 1;
      const y = cy + row - 1;
      if (!inMap(map, x, y)) return false;
      if (!allowGateFlank && reserved.has(`${x},${y}`)) return false;
      if (gates.has(`${x},${y}`)) return false;
      if (!allowGateFlank && nearGate(gates, x, y, 1)) return false;
      if (WET.has(map.ground[y][x])) return false;
      if (isDrumTile(map.ground[y][x])) return false;
      const tile = map.ground[y][x];
      if (map.solid[y][x] && !isWallTile(tile) && tile !== T.STEP) return false;
      if (isWallTile(tile) || isDrumTile(tile)) onCurtain = true;
    }
  }
  return onCurtain;
}

function stampTower(map, cx, cy, tiles, reserved, gates, placed, allowGateFlank = false) {
  const drum = tiles.drum;
  if (!drum) return false;
  const tries = [
    [cx, cy], [cx + 1, cy], [cx - 1, cy], [cx, cy + 1], [cx, cy - 1],
    [cx + 1, cy + 1], [cx - 1, cy - 1], [cx + 1, cy - 1], [cx - 1, cy + 1],
  ];
  let chosen = null;
  for (const [tx, ty] of tries) {
    if (drumFits(map, tx, ty, reserved, gates, placed, allowGateFlank)) {
      chosen = [tx, ty];
      break;
    }
  }
  if (!chosen) return false;
  const [px, py] = chosen;
  for (let row = 0; row < 3; row++) {
    for (let col = 0; col < 3; col++) {
      const x = px + col - 1;
      const y = py + row - 1;
      map.ground[y][x] = drum[row * 3 + col];
      map.solid[y][x] = 1;
      if (map.safe?.[y]) map.safe[y][x] = 0;
      if (map.scenery?.[y]) map.scenery[y][x] = 0;
    }
  }
  placed.push([px, py]);
  return true;
}

function collectGates(map, x0, y0, x1, y1) {
  const gates = new Set();
  const road = (x, y) => {
    if (!inMap(map, x, y) || map.solid[y][x]) return false;
    const tile = map.ground[y][x];
    return PATHS.has(tile) || tile === T.STEP || tile === T.COBBLE;
  };
  const mark = (x, y, ix, iy, ox, oy) => {
    if (!inMap(map, x, y) || map.solid[y][x]) return;
    // A gate is a road mouth through the curtain, not every open tile on the old box.
    if (road(x, y) && (road(ix, iy) || road(ox, oy))) gates.add(`${x},${y}`);
    else if (road(ix, iy) && road(ox, oy)) gates.add(`${x},${y}`);
  };
  for (let x = x0; x <= x1; x++) {
    mark(x, y0, x, y0 + 1, x, y0 - 1);
    mark(x, y1, x, y1 - 1, x, y1 + 1);
  }
  for (let y = y0; y <= y1; y++) {
    mark(x0, y, x0 + 1, y, x0 - 1, y);
    mark(x1, y, x1 - 1, y, x1 + 1, y);
  }
  return narrowGates(gates, [x0, y0, x1, y1]);
}

function narrowGates(gates, box) {
  const [x0, y0, x1, y1] = box;
  const sides = [
    [...gates].filter((key) => key.endsWith(`,${y0}`)).map((key) => key.split(',').map(Number)).sort((a, b) => a[0] - b[0]),
    [...gates].filter((key) => key.endsWith(`,${y1}`)).map((key) => key.split(',').map(Number)).sort((a, b) => a[0] - b[0]),
    [...gates].filter((key) => key.startsWith(`${x0},`)).map((key) => key.split(',').map(Number)).sort((a, b) => a[1] - b[1]),
    [...gates].filter((key) => key.startsWith(`${x1},`)).map((key) => key.split(',').map(Number)).sort((a, b) => a[1] - b[1]),
  ];
  const kept = new Set();
  for (const side of sides) {
    let cluster = [];
    const flush = () => {
      if (!cluster.length) return;
      const mid = cluster[Math.floor(cluster.length / 2)];
      const horiz = mid[1] === y0 || mid[1] === y1;
      for (const [x, y] of cluster) {
        const dist = horiz ? Math.abs(x - mid[0]) : Math.abs(y - mid[1]);
        if (dist <= 1) kept.add(`${x},${y}`);
      }
      cluster = [];
    };
    for (const point of side) {
      if (cluster.length) {
        const prev = cluster[cluster.length - 1];
        const gap = (point[1] === y0 || point[1] === y1) ? point[0] - prev[0] : point[1] - prev[1];
        if (gap > 1) flush();
      }
      cluster.push(point);
    }
    flush();
  }
  return kept;
}

function nearAnyGate(gates, x, y, reach = 3) {
  for (const key of gates) {
    const [gx, gy] = key.split(',').map(Number);
    if (Math.abs(gx - x) + Math.abs(gy - y) <= reach) return true;
  }
  return false;
}

function landPoint(map, x, y, fallbackX, fallbackY) {
  let px = x;
  let py = y;
  const sx = Math.sign(fallbackX - x) || 0;
  const sy = Math.sign(fallbackY - y) || 0;
  if (inMap(map, px, py) && !WET.has(map.ground[py][px])) return [px, py];
  while (px !== fallbackX || py !== fallbackY) {
    px += sx;
    py += sy;
    if (inMap(map, px, py) && !WET.has(map.ground[py][px])) return [px, py];
  }
  return [fallbackX, fallbackY];
}

function walkOrtho(x0, y0, x1, y1, visit) {
  let x = x0;
  let y = y0;
  visit(x, y);
  while (x !== x1) {
    x += Math.sign(x1 - x);
    visit(x, y);
  }
  while (y !== y1) {
    y += Math.sign(y1 - y);
    visit(x, y);
  }
}

function flattenGates(profile, origin, gates, horizontal, fixed) {
  for (let i = 0; i < profile.length; i++) {
    const along = origin + i;
    const x = horizontal ? along : fixed;
    const y = horizontal ? fixed : along;
    if (nearAnyGate(gates, x, y, 2)) profile[i] = 0;
  }
  return limitSteps(profile);
}

function buildRing(map, box, gates, hard = new Set()) {
  const [x0, y0, x1, y1] = box;
  const seed = x0 * 17 + y0 * 31 + (x1 - x0) + (y1 - y0);
  const north = flattenGates(sideProfile(x1 - x0, seed), x0, gates, true, y0);
  const south = flattenGates(sideProfile(x1 - x0, seed + 9), x0, gates, true, y1);
  const west = flattenGates(sideProfile(y1 - y0, seed + 3), y0, gates, false, x0);
  const east = flattenGates(sideProfile(y1 - y0, seed + 6), y0, gates, false, x1);
  const wallY = { n: [], s: [] };
  const wallX = { w: [], e: [] };
  const nudge = (x, y, dx, dy) => {
    if (!hard.has(`${x},${y}`)) return [x, y];
    for (let dist = 1; dist <= 3; dist++) {
      const nx = x + dx * dist;
      const ny = y + dy * dist;
      if (!inMap(map, nx, ny) || hard.has(`${nx},${ny}`) || WET.has(map.ground[ny][nx])) continue;
      return [nx, ny];
    }
    return [x, y];
  };
  for (let x = x0; x <= x1; x++) {
    const along = x - x0;
    wallY.n[along] = landPoint(map, x, y0 - (north[along] ?? 0), x, y0)[1];
    wallY.s[along] = landPoint(map, x, y1 + (south[along] ?? 0), x, y1)[1];
    [wallY.n[along]] = nudge(x, wallY.n[along], 0, -1).slice(1);
    [wallY.s[along]] = nudge(x, wallY.s[along], 0, 1).slice(1);
  }
  for (let y = y0; y <= y1; y++) {
    const along = y - y0;
    wallX.w[along] = landPoint(map, x0 - (west[along] ?? 0), y, x0, y)[0];
    wallX.e[along] = landPoint(map, x1 + (east[along] ?? 0), y, x1, y)[0];
    [wallX.w[along]] = nudge(wallX.w[along], y, -1, 0).slice(0, 1);
    [wallX.e[along]] = nudge(wallX.e[along], y, 1, 0).slice(0, 1);
  }
  const clampY = (y) => Math.max(2, Math.min(map.ground.length - 3, y));
  const clampX = (x) => Math.max(2, Math.min(map.ground[0].length - 3, x));
  for (let i = 0; i < wallY.n.length; i++) wallY.n[i] = clampY(wallY.n[i]);
  for (let i = 0; i < wallY.s.length; i++) wallY.s[i] = clampY(wallY.s[i]);
  for (let i = 0; i < wallX.w.length; i++) wallX.w[i] = clampX(wallX.w[i]);
  for (let i = 0; i < wallX.e.length; i++) wallX.e[i] = clampX(wallX.e[i]);
  limitSteps(wallY.n);
  limitSteps(wallY.s);
  limitSteps(wallX.w);
  limitSteps(wallX.e);

  const ring = [];
  const seen = new Set();
  const add = (x, y) => {
    const key = `${x},${y}`;
    if (seen.has(key) || !inMap(map, x, y)) return;
    seen.add(key);
    ring.push([x, y]);
  };
  const northY = (x) => wallY.n[Math.max(0, Math.min(wallY.n.length - 1, x - x0))] ?? y0;
  const southY = (x) => wallY.s[Math.max(0, Math.min(wallY.s.length - 1, x - x0))] ?? y1;
  const westX = (y) => wallX.w[Math.max(0, Math.min(wallX.w.length - 1, y - y0))] ?? x0;
  const eastX = (y) => wallX.e[Math.max(0, Math.min(wallX.e.length - 1, y - y0))] ?? x1;

  const nw = [westX(y0), northY(x0)];
  const ne = [eastX(y0), northY(x1)];
  const se = [eastX(y1), southY(x1)];
  const sw = [westX(y1), southY(x0)];

  let prev = nw;
  add(prev[0], prev[1]);
  const left = Math.min(nw[0], x0);
  const right = Math.max(ne[0], x1);
  for (let x = left; x <= right; x++) {
    const next = [x, northY(x)];
    walkOrtho(prev[0], prev[1], next[0], next[1], add);
    prev = next;
  }
  walkOrtho(prev[0], prev[1], ne[0], ne[1], add);
  prev = ne;
  const top = Math.min(ne[1], y0);
  const bottom = Math.max(se[1], y1);
  for (let y = top; y <= bottom; y++) {
    const next = [eastX(y), y];
    walkOrtho(prev[0], prev[1], next[0], next[1], add);
    prev = next;
  }
  walkOrtho(prev[0], prev[1], se[0], se[1], add);
  prev = se;
  for (let x = Math.max(se[0], x1); x >= Math.min(sw[0], x0); x--) {
    const next = [x, southY(x)];
    walkOrtho(prev[0], prev[1], next[0], next[1], add);
    prev = next;
  }
  walkOrtho(prev[0], prev[1], sw[0], sw[1], add);
  prev = sw;
  for (let y = Math.max(sw[1], y1); y >= Math.min(nw[1], y0); y--) {
    const next = [westX(y), y];
    walkOrtho(prev[0], prev[1], next[0], next[1], add);
    prev = next;
  }
  walkOrtho(prev[0], prev[1], nw[0], nw[1], add);
  return { ring, wallY, wallX };
}

function paintCurtainTile(map, x, y, curtain, cityWalls) {
  if (!inMap(map, x, y)) return false;
  const tile = map.ground[y][x];
  if (WET.has(tile) || DOOR_FACE.has(tile) || isHouseTile(tile) || isDrumTile(tile)) return false;
  map.ground[y][x] = curtain;
  map.solid[y][x] = 1;
  if (map.safe?.[y]) map.safe[y][x] = 0;
  if (map.scenery?.[y]) map.scenery[y][x] = 0;
  cityWalls.add(`${x},${y}`);
  return true;
}

function reshapeBox(map, box, culture, floor, reserved, cityWalls, hardReserved, rings) {
  const [x0, y0, x1, y1] = box;
  const tiles = cityTiles(culture);
  const gates = collectGates(map, x0, y0, x1, y1);
  const nextWalls = cityWalls ?? new Set();
  const hard = hardReserved ?? reserved;
  const built = buildRing(map, box, gates, hard);
  const { ring, wallY, wallX } = built;
  if (rings) rings.push({ box, gates, ring, culture, floor });

  const addWall = (x, y) => {
    if (!inMap(map, x, y) || hard.has(`${x},${y}`) || WET.has(map.ground[y][x])) return false;
    if (gates.has(`${x},${y}`)) return false;
    nextWalls.add(`${x},${y}`);
    return true;
  };

  for (const [x, y] of ring) addWall(x, y);

  // Clear the old rectangle walls that are no longer on the curtain, unless reserved.
  for (let x = x0; x <= x1; x++) {
    for (const y of [y0, y1]) {
      if (gates.has(`${x},${y}`)) continue;
      if (nextWalls.has(`${x},${y}`)) continue;
      if (reserved.has(`${x},${y}`)) continue;
      if (!isWallTile(map.ground[y][x]) && map.ground[y][x] !== T.STEP) continue;
      map.ground[y][x] = floor;
      map.solid[y][x] = 0;
      if (map.safe?.[y]) map.safe[y][x] = 1;
    }
  }
  for (let y = y0; y <= y1; y++) {
    for (const x of [x0, x1]) {
      if (gates.has(`${x},${y}`)) continue;
      if (nextWalls.has(`${x},${y}`)) continue;
      if (reserved.has(`${x},${y}`)) continue;
      if (!isWallTile(map.ground[y][x]) && map.ground[y][x] !== T.STEP) continue;
      map.ground[y][x] = floor;
      map.solid[y][x] = 0;
      if (map.safe?.[y]) map.safe[y][x] = 1;
    }
  }

  for (const [x, y] of ring) {
    if (!nextWalls.has(`${x},${y}`)) continue;
    if (isDrumTile(map.ground[y][x])) continue;
    paintCurtainTile(map, x, y, tiles.curtain, nextWalls);
  }

  // Corner bastions only. Gate towers are stamped later, once the curtain and road are final.
  const placed = [];
  const corners = [
    [wallX.w[0] ?? x0, wallY.n[0] ?? y0],
    [wallX.e[0] ?? x1, wallY.n[x1 - x0] ?? y0],
    [wallX.w[y1 - y0] ?? x0, wallY.s[0] ?? y1],
    [wallX.e[y1 - y0] ?? x1, wallY.s[x1 - x0] ?? y1],
  ];
  for (const [cx, cy] of corners) stampTower(map, cx, cy, tiles, reserved, gates, placed);

  const gateList = [...gates].map((key) => key.split(',').map(Number));
  for (const [gx, gy] of gateList) {
    const horiz = gy === y0 || gy === y1;
    for (let d = -1; d <= 1; d++) {
      const x = horiz ? gx : gx + d;
      const y = horiz ? gy + d : gy;
      if (!inMap(map, x, y) || WET.has(map.ground[y][x])) continue;
      if (isDrumTile(map.ground[y][x])) continue;
      if (isWallTile(map.ground[y][x]) && Math.abs(d) > 1) continue;
      map.solid[y][x] = 0;
      const inside = x > x0 && x < x1 && y > y0 && y < y1;
      if (map.safe?.[y] && inside) map.safe[y][x] = 1;
      if (!PATHS.has(map.ground[y][x])) map.ground[y][x] = T.PATH;
    }
  }

  // Reconnect any curtain tiles the drums did not swallow, so the wall stays a continuous run.
  for (const [x, y] of ring) {
    if (!inMap(map, x, y) || isDrumTile(map.ground[y][x])) continue;
    if (gates.has(`${x},${y}`) || hard.has(`${x},${y}`)) continue;
    paintCurtainTile(map, x, y, tiles.curtain, nextWalls);
  }
  for (const [cx, cy] of placed) {
    for (let row = 0; row < 3; row++) {
      for (let col = 0; col < 3; col++) nextWalls.add(`${cx + col - 1},${cy + row - 1}`);
    }
  }

  // New pockets between the old rectangle and the jogged curtain become yard.
  const minX = x0 - 36;
  const maxX = x1 + 36;
  const minY = y0 - 36;
  const maxY = y1 + 36;
  const outside = outsideMask(nextWalls, minX, minY, maxX, maxY);
  for (let y = minY; y <= maxY; y++) {
    for (let x = minX; x <= maxX; x++) {
      if (!inMap(map, x, y) || map.solid[y][x] || WET.has(map.ground[y][x])) continue;
      const insideOld = x > x0 && x < x1 && y > y0 && y < y1;
      if (insideOld) continue;
      if (x >= x0 && x <= x1 && y >= y0 && y <= y1) continue;
      // Only pave tiles that now sit inside the new curtain.
      if (outside.has(`${x},${y}`) || nextWalls.has(`${x},${y}`)) continue;
      map.ground[y][x] = floor;
      map.solid[y][x] = 0;
      if (map.safe?.[y]) map.safe[y][x] = 1;
      if (map.scenery?.[y]) map.scenery[y][x] = 0;
    }
  }
}

function outsideMask(walls, minX, minY, maxX, maxY) {
  const seen = new Set();
  const queue = [];
  const push = (px, py) => {
    if (px < minX - 1 || py < minY - 1 || px > maxX + 1 || py > maxY + 1) return;
    const key = `${px},${py}`;
    if (seen.has(key) || walls.has(key)) return;
    seen.add(key);
    queue.push([px, py]);
  };
  for (let px = minX - 1; px <= maxX + 1; px++) {
    push(px, minY - 1);
    push(px, maxY + 1);
  }
  for (let py = minY - 1; py <= maxY + 1; py++) {
    push(minX - 1, py);
    push(maxX + 1, py);
  }
  for (let i = 0; i < queue.length; i++) {
    const [px, py] = queue[i];
    push(px + 1, py);
    push(px - 1, py);
    push(px, py + 1);
    push(px, py - 1);
  }
  return seen;
}

function scrapCity(map, boxes, floor, reserved, cityWalls) {
  const scrap = new Set([T.PALISADE, T.STONE, T.FENCE, T.POST, T.STONE_FRONT, T.GATE]);
  for (let id = 250; id <= 405; id++) scrap.add(id);
  let minX = Infinity;
  let minY = Infinity;
  let maxX = -Infinity;
  let maxY = -Infinity;
  for (const [x0, y0, x1, y1] of boxes) {
    minX = Math.min(minX, x0);
    minY = Math.min(minY, y0);
    maxX = Math.max(maxX, x1);
    maxY = Math.max(maxY, y1);
  }
  for (let y = minY - 72; y <= maxY + 72; y++) {
    for (let x = minX - 72; x <= maxX + 72; x++) {
      if (!inMap(map, x, y)) continue;
      if (cityWalls.has(`${x},${y}`)) continue;
      if (!scrap.has(map.ground[y][x]) && !isDrumTile(map.ground[y][x])) continue;
      map.ground[y][x] = reserved.has(`${x},${y}`) ? T.PATH : floor;
      map.solid[y][x] = 0;
      if (map.safe?.[y]) map.safe[y][x] = 1;
    }
  }
}

function mendCurtain(map, culture, cityWalls, reserved) {
  const curtain = cityTiles(culture).curtain;
  const gapOpen = (x, y) => {
    if (!inMap(map, x, y) || reserved.has(`${x},${y}`)) return false;
    if (WET.has(map.ground[y][x]) || DOOR_FACE.has(map.ground[y][x])) return false;
    if (PATHS.has(map.ground[y][x]) || map.ground[y][x] === T.STEP || map.ground[y][x] === T.COBBLE) return false;
    return !isWallTile(map.ground[y][x]) && !isDrumTile(map.ground[y][x]);
  };
  const fill = (x, y) => {
    map.ground[y][x] = curtain;
    map.solid[y][x] = 1;
    if (map.safe?.[y]) map.safe[y][x] = 0;
    if (map.scenery?.[y]) map.scenery[y][x] = 0;
    cityWalls.add(`${x},${y}`);
  };
  for (const key of [...cityWalls]) {
    const [x, y] = key.split(',').map(Number);
    for (const [dx, dy] of [[1, 0], [0, 1]]) {
      for (const gap of [2, 3]) {
        const nx = x + dx * gap;
        const ny = y + dy * gap;
        if (!cityWalls.has(`${nx},${ny}`)) continue;
        let clear = true;
        for (let step = 1; step < gap; step++) {
          if (!gapOpen(x + dx * step, y + dy * step)) clear = false;
        }
        if (!clear) continue;
        for (let step = 1; step < gap; step++) fill(x + dx * step, y + dy * step);
      }
    }
  }
}

function dropOrphanWalls(map, boxes, floor, reserved, cityWalls) {
  const scrap = new Set([T.PALISADE, T.STONE, T.FENCE, T.POST, T.STONE_FRONT, T.GATE]);
  for (let id = 250; id <= 405; id++) scrap.add(id);
  const nearBox = (x, y) => boxes.some(([x0, y0, x1, y1]) => x >= x0 - 72 && x <= x1 + 72 && y >= y0 - 72 && y <= y1 + 72);
  for (let y = 0; y < map.ground.length; y++) {
    for (let x = 0; x < map.ground[0].length; x++) {
      if (!nearBox(x, y) || cityWalls.has(`${x},${y}`)) continue;
      if (!scrap.has(map.ground[y][x]) && !isDrumTile(map.ground[y][x])) continue;
      map.ground[y][x] = reserved.has(`${x},${y}`) ? T.PATH : floor;
      map.solid[y][x] = 0;
      if (map.safe?.[y]) map.safe[y][x] = 1;
    }
  }
  // Curtain crumbs that never joined the ring still read as stray wall tiles.
  for (let y = 0; y < map.ground.length; y++) {
    for (let x = 0; x < map.ground[0].length; x++) {
      if (!nearBox(x, y)) continue;
      const tile = map.ground[y][x];
      if (!scrap.has(tile) && !isDrumTile(tile)) continue;
      const linked = [[x + 1, y], [x - 1, y], [x, y + 1], [x, y - 1]].some(([nx, ny]) => {
        if (!inMap(map, nx, ny)) return false;
        const next = map.ground[ny][nx];
        return scrap.has(next) || isDrumTile(next);
      });
      if (linked) continue;
      cityWalls.delete(`${x},${y}`);
      map.ground[y][x] = reserved.has(`${x},${y}`) ? T.PATH : floor;
      map.solid[y][x] = 0;
      if (map.safe?.[y]) map.safe[y][x] = 1;
    }
  }
}

function stampTimber(map, x, y, w, h) {
  const height = h;
  const doorX = x + Math.max(1, Math.floor((w - 2) / 2));
  const doorY = y + height - 1;
  for (let yy = 0; yy < height; yy++) {
    for (let xx = 0; xx < w; xx++) {
      const X = x + xx;
      const Y = y + yy;
      if (!map.ground[Y] || map.ground[Y][X] === undefined) continue;
      map.solid[Y][X] = 1;
      if (map.scenery?.[Y]) map.scenery[Y][X] = 0;
      if (yy < 3) map.ground[Y][X] = yy === 0 ? T.ROOF_N : yy === 2 ? T.ROOF_EAVES : T.ROOF;
      else if (yy === height - 2 && (xx === 1 || xx === w - 2) && X !== doorX && X !== doorX + 1) map.ground[Y][X] = T.WINDOW;
      else map.ground[Y][X] = yy === height - 1 ? T.WALL_FRONT : T.WALL;
    }
  }
  // Wide double doors, two tiles across and three tall, matching the authored halls.
  if (map.ground[doorY] && doorX + 1 < x + w) {
    const bands = [
      [T.DOOR_TL, T.DOOR_TR],
      [T.DOOR_ML, T.DOOR_MR],
      [T.DOOR_BL, T.DOOR_BR],
    ];
    bands.forEach((pair, index) => {
      const y = doorY - 2 + index;
      if (!map.ground[y]) return;
      map.ground[y][doorX] = pair[0];
      map.ground[y][doorX + 1] = pair[1];
      const walk = index === 2;
      map.solid[y][doorX] = walk ? 0 : 1;
      map.solid[y][doorX + 1] = walk ? 0 : 1;
    });
  }
  if (height > 3 && map.ground[y + 1]) map.ground[y + 1][x + 2] = T.CHIMNEY;
}

function roomClear(map, x, y, w, h, reserved) {
  const margin = 1;
  for (let yy = y - margin; yy < y + h + margin; yy++) {
    for (let xx = x - margin; xx < x + w + margin; xx++) {
      if (!inMap(map, xx, yy)) return false;
      const inside = xx >= x && xx < x + w && yy >= y && yy < y + h;
      if (!inside) {
        if (WET.has(map.ground[yy][xx])) return false;
        if (isWallTile(map.ground[yy][xx]) || isDrumTile(map.ground[yy][xx])) return false;
        if (isHouseTile(map.ground[yy][xx]) || DOOR_FACE.has(map.ground[yy][xx])) return false;
        if (map.solid[yy][xx] && !STREETS.has(map.ground[yy][xx]) && map.ground[yy][xx] !== T.COBBLE) return false;
        continue;
      }
      if (map.solid[yy][xx] || reserved.has(`${xx},${yy}`)) return false;
      if (WET.has(map.ground[yy][xx]) || isWallTile(map.ground[yy][xx]) || isHouseTile(map.ground[yy][xx])) return false;
      if (!map.safe?.[yy]?.[xx]) return false;
    }
  }
  // Keep a walkable tile in front of the door.
  const doorX = x + Math.floor(w / 2);
  const doorY = y + h;
  if (!inMap(map, doorX, doorY) || map.solid[doorY][doorX] || WET.has(map.ground[doorY][doorX])) return false;
  if (isHouseTile(map.ground[doorY][doorX]) || isWallTile(map.ground[doorY][doorX])) return false;
  return true;
}

function reserveStreets(map, box, reserved, street) {
  const [x0, y0, x1, y1] = box;
  const mx = Math.round((x0 + x1) / 2) + (hash(x0, y0, 21) > 0.5 ? 3 : -3);
  const my = Math.round((y0 + y1) / 2) + (hash(x1, y1, 22) > 0.5 ? 2 : -2);
  const mark = (x, y) => {
    if (!inMap(map, x, y) || map.solid[y][x] || !map.safe?.[y]?.[x]) return;
    if (reserved.has(`${x},${y}`)) return;
    if (WET.has(map.ground[y][x]) || isWallTile(map.ground[y][x]) || DOOR_FACE.has(map.ground[y][x])) return;
    reserved.add(`${x},${y}`);
    map.ground[y][x] = street;
    if (map.scenery?.[y]) map.scenery[y][x] = 0;
  };
  for (let y = y0 + 1; y < y1; y++) {
    mark(mx, y);
    mark(mx + 1, y);
  }
  for (let x = x0 + 1; x < x1; x++) {
    mark(x, my);
    mark(x, my + 1);
  }
  if (x1 - x0 > 36 && y1 - y0 > 36) {
    // A clean inset rectangle still reads as the old box. Wander the ring street.
    let north = y0 + 3;
    let south = y1 - 3;
    let west = x0 + 3;
    let east = x1 - 3;
    for (let x = x0 + 3; x <= x1 - 3; x++) {
      if (hash(x, y0, 41) > 0.62) north += hash(x, y0, 43) > 0.5 ? 1 : -1;
      if (hash(x, y1, 42) > 0.62) south += hash(x, y1, 44) > 0.5 ? 1 : -1;
      north = Math.max(y0 + 2, Math.min(y0 + 6, north));
      south = Math.max(y1 - 6, Math.min(y1 - 2, south));
      mark(x, north);
      mark(x, north + 1);
      mark(x, south);
      mark(x, south - 1);
    }
    for (let y = y0 + 3; y <= y1 - 3; y++) {
      if (hash(x0, y, 45) > 0.62) west += hash(x0, y, 47) > 0.5 ? 1 : -1;
      if (hash(x1, y, 46) > 0.62) east += hash(x1, y, 48) > 0.5 ? 1 : -1;
      west = Math.max(x0 + 2, Math.min(x0 + 6, west));
      east = Math.max(x1 - 6, Math.min(x1 - 2, east));
      mark(west, y);
      mark(west + 1, y);
      mark(east, y);
      mark(east - 1, y);
    }
  }
}

function paveJog(map, x0, y0, x1, y1, reserved) {
  const paint = (x, y) => {
    if (!inMap(map, x, y) || reserved.has(`${x},${y}`) || map.solid[y][x] || WET.has(map.ground[y][x])) return;
    if (!map.safe?.[y]?.[x] || DOOR_FACE.has(map.ground[y][x])) return;
    if (STREETS.has(map.ground[y][x]) || map.ground[y][x] === T.COBBLE) return;
    map.ground[y][x] = T.PATH;
    if (map.scenery?.[y]) map.scenery[y][x] = 0;
  };
  let x = x0;
  let y = y0;
  const stepX = x1 >= x0 ? 1 : -1;
  const stepY = y1 >= y0 ? 1 : -1;
  while (x !== x1) {
    x += stepX;
    paint(x, y);
  }
  while (y !== y1) {
    y += stepY;
    paint(x, y);
  }
}

function addProp(map, name, sprite, x, y, block, reserved) {
  if (!inMap(map, x, y) || reserved.has(`${x},${y}`) || map.solid[y][x] || WET.has(map.ground[y][x])) return false;
  if (!map.safe?.[y]?.[x]) return false;
  if (reserved.has(`${x},${y}`) && STREETS.has(map.ground[y][x]) && block) return false;
  if (block) map.solid[y][x] = 1;
  const p = feet(x, y);
  map.objects.push({ kind: 'prop', name, sprite, x: p.x, y: p.y });
  reserved.add(`${x},${y}`);
  return true;
}

function addCuratedProp(map, name, sprite, x, y, block, reserved) {
  if (!addProp(map, name, sprite, x, y, block, reserved)) return false;
  const obj = map.objects[map.objects.length - 1];
  if (obj) obj.curated = true;
  return true;
}

function yardTile(spec) {
  if (spec.culture === 'barb') return T.SNOW;
  if (spec.culture === 'dwarf' || spec.culture === 'darkbrune') return T.ROCK_GROUND;
  if (spec.culture === 'mistbrune') return T.GRASS;
  if (spec.culture === 'ogre' || spec.culture === 'troll' || spec.culture === 'kharn') return T.MUD;
  return T.GRASS;
}

function paintYards(map, box, spec, reserved) {
  const [x0, y0, x1, y1] = box;
  const yard = yardTile(spec);
  for (let y = y0 - 12; y <= y1 + 12; y++) {
    for (let x = x0 - 12; x <= x1 + 12; x++) {
      if (!inMap(map, x, y) || map.solid[y][x] || reserved.has(`${x},${y}`)) continue;
      if (!map.safe?.[y]?.[x] || WET.has(map.ground[y][x]) || isWallTile(map.ground[y][x])) continue;
      const inside = x > x0 && x < x1 && y > y0 && y < y1;
      // Jog pockets were paved with the city floor. Do not repaint the approach roads.
      if (!inside && map.ground[y][x] !== spec.floor) continue;
      // Reserved streets stay packed earth or cobble. Open path yards become the culture floor.
      if (reserved.has(`${x},${y}`) && (STREETS.has(map.ground[y][x]) || map.ground[y][x] === T.STEP || map.ground[y][x] === T.COBBLE)) continue;
      if (map.ground[y][x] === T.STEP) continue;
      if (DOOR_FACE.has(map.ground[y][x])) continue;
      map.ground[y][x] = yard;
    }
  }
}

function houseInside(interior, ox, oy, w, h) {
  if (!interior) return true;
  for (let yy = oy; yy < oy + h; yy++) {
    for (let xx = ox; xx < ox + w; xx++) {
      if (!interior.has(`${xx},${yy}`)) return false;
    }
  }
  return interior.has(`${ox + Math.floor(w / 2)},${oy + h}`);
}

function placeHouse(map, spec, reserved, ox, oy, w, h, interior) {
  if (!houseInside(interior, ox, oy, w, h)) return false;
  if (!roomClear(map, ox, oy, w, h, reserved)) return false;
  if (spec.style === 'barb') stampTimber(map, ox, oy, w, h);
  else {
    stampBuilding(map.ground, map.solid, map.scenery, ox, oy, w, h, spec.style, { enter: true });
    maskHouseDoors(map, ox, oy, w, h, spec.style);
  }
  for (let yy = oy - 1; yy <= oy + h; yy++) {
    for (let xx = ox - 1; xx <= ox + w; xx++) reserved.add(`${xx},${yy}`);
  }
  return true;
}

function enlivenBox(map, box, spec, reserved, density = 1) {
  const [x0, y0, x1, y1] = box;
  const interior = cityInterior(map, box);
  const spots = [];
  for (const key of interior) {
    const [x, y] = key.split(',').map(Number);
    if (!inMap(map, x, y) || map.solid[y][x] || reserved.has(`${x},${y}`)) continue;
    if (!map.safe?.[y]?.[x]) continue;
    spots.push([x, y]);
  }
  spots.sort((a, b) => hash(a[0], a[1], 11) - hash(b[0], b[1], 11));

  // Market plaza near the middle, shifted so it is not a perfect crossroads.
  const px = Math.floor((x0 + x1) / 2) + (hash(x0, y0, 5) > 0.5 ? 3 : -4);
  const py = Math.floor((y0 + y1) / 2) + (hash(x1, y1, 6) > 0.5 ? 2 : -3);
  for (let y = py; y < py + 5; y++) {
    for (let x = px; x < px + 7; x++) {
      if (!inMap(map, x, y) || map.solid[y][x] || reserved.has(`${x},${y}`) || !map.safe?.[y]?.[x]) continue;
      map.ground[y][x] = spec.floor === T.WHITE ? T.WHITE : T.COBBLE;
      reserved.add(`${x},${y}`);
    }
  }
  addCuratedProp(map, 'well', 'well', px + 3, py + 2, true, reserved);
  addCuratedProp(map, 'stall', 'stall', px, py + 1, true, reserved);
  addCuratedProp(map, 'stall', 'stall', px + 5, py + 1, true, reserved);
  addCuratedProp(map, 'banner', 'banner', px + 6, py + 4, false, reserved);
  const street = spec.floor === T.COBBLE || spec.floor === T.WHITE ? T.PATH : T.PATH;
  reserveStreets(map, box, reserved, street);
  paintYards(map, box, spec, reserved);

  // Extra houses, staggered off the old grid.
  let placed = 0;
  const area = (x1 - x0) * (y1 - y0);
  const small = x1 - x0 < 36 || y1 - y0 < 36;
  const castle = spec.zone === 'thornhaven' && y0 >= 100;
  const want = Math.max(small ? 24 : castle ? 44 : 32, Math.floor((area / (castle ? 14 : 18)) * density));
  const houseReserved = reserved;
  if (small) {
    for (const key of reserved) {
      const [x, y] = key.split(',').map(Number);
      if (STREETS.has(map.ground[y]?.[x]) || map.ground[y]?.[x] === T.COBBLE || map.ground[y]?.[x] === T.STEP) houseReserved.add(key);
    }
    spots.length = 0;
    for (const key of interior) {
      const [x, y] = key.split(',').map(Number);
      if (!inMap(map, x, y) || !map.safe?.[y]?.[x] || map.solid[y][x] || houseReserved.has(`${x},${y}`)) continue;
      spots.push([x, y]);
    }
    spots.sort((a, b) => hash(a[0], a[1], 11) - hash(b[0], b[1], 11));
  }
  const tryPlace = (w, h) => {
    for (const [x, y] of spots) {
      if (placed >= want) return;
      const ox = x + (hash(x, y, 7) > 0.5 ? 1 : 0);
      const oy = y;
      if (!placeHouse(map, spec, houseReserved, ox, oy, w, h, interior)) continue;
      for (let yy = oy; yy < oy + h; yy++) {
        for (let xx = ox; xx < ox + w; xx++) reserved.add(`${xx},${yy}`);
      }
      paveJog(map, ox + Math.floor(w / 2), oy + h, Math.floor((x0 + x1) / 2), Math.floor((y0 + y1) / 2), reserved);
      placed += 1;
    }
  };
  if (!small) tryPlace(7, 7);
  tryPlace(6, 7);
  if (spec.style === 'barb') tryPlace(6, 7);
  if (process.env.WALLED_CITY_DEBUG) console.log(map.id, 'houses', placed, 'of', want);

  dressBiome(map, box, spec, reserved);
}

function dressBiome(map, box, spec, reserved) {
  const [x0, y0, x1, y1] = box;
  const snow = spec.culture === 'barb';
  const snowy = (tile) => tile === T.SNOW || tile === T.SNOW_B || tile === T.SNOW_C || tile === T.DEEP_SNOW || tile === T.SLUSH || tile === T.SHELF;
  const yard = yardTile(spec);
  for (let y = y0 - 80; y <= y1 + 80; y++) {
    for (let x = x0 - 80; x <= x1 + 80; x++) {
      if (!inMap(map, x, y)) continue;
      if (isWallTile(map.ground[y][x]) || DOOR_FACE.has(map.ground[y][x])) continue;
      const tile = map.ground[y][x];
      const icy = tile === T.ICE || tile === T.ICE_FLOE;
      const inside = Boolean(map.safe?.[y]?.[x]);
      const warmYard = spec.culture === 'human' || spec.culture === 'zasar' || spec.culture === 'elf' || spec.culture === 'wood' || spec.culture === 'halfling' || spec.culture === 'mistbrune';
      if (!snow && (snowy(tile) || icy)) {
        map.solid[y][x] = 0;
        map.ground[y][x] = inside ? (warmYard ? T.GRASS : yard) : (spec.culture === 'dwarf' || spec.culture === 'darkbrune' || spec.culture === 'ogre' ? T.ROCK_GROUND : T.GRASS);
      }
      if (tile === T.FARM) {
        map.solid[y][x] = 0;
        map.ground[y][x] = snow ? T.SNOW : (warmYard ? T.GRASS : yard);
      }
      if (!snow && tile === T.GLOW) {
        map.solid[y][x] = 0;
        map.ground[y][x] = inside ? (warmYard ? T.GRASS : yard) : (spec.culture === 'dwarf' || spec.culture === 'darkbrune' || spec.culture === 'ogre' ? T.ROCK_GROUND : T.GRASS);
      }
      const pineWrong = tile === T.PINE_GROUND && spec.culture !== 'wood' && spec.culture !== 'barb';
      if (!map.solid[y][x] && (pineWrong || tile === T.SLUSH || (tile === T.WHITE && spec.floor !== T.WHITE))) {
        map.ground[y][x] = snow ? T.SNOW : (inside ? (warmYard ? T.GRASS : yard) : (spec.culture === 'dwarf' || spec.culture === 'darkbrune' || spec.culture === 'ogre' ? T.ROCK_GROUND : T.GRASS));
      }
      if (!snow && !map.solid[y][x] && tile === T.MUD && (warmYard || inside)) {
        map.ground[y][x] = warmYard ? T.GRASS : yard;
      }
      // Rock ground reads as ice beside grass. Warm holds keep a grass yard.
      if (warmYard && !map.solid[y][x] && (tile === T.ROCK_GROUND || tile === T.PINE_GROUND)) {
        map.ground[y][x] = T.GRASS;
      }
      if (snow && !map.solid[y][x] && (tile === T.PINE_GROUND || tile === T.FARM || tile === T.GRASS || tile === T.GRASS_B || tile === T.MUD || tile === T.ROCK_GROUND || tile === T.DEEP_SNOW || tile === T.SLUSH || tile === T.SHELF)) {
        map.ground[y][x] = T.SNOW;
      }
      // Leftover wilderness grit inside a hold reads as unfinished ground.
      if (inside && !map.solid[y][x] && (tile === T.GRASS_B || tile === T.ROCK_GROUND || tile === T.DEEP_SNOW || tile === T.SHELF || tile === T.SLUSH) && !snow) {
        map.ground[y][x] = warmYard ? T.GRASS : yard;
      }
      // Sand and shore grit belong on the coast, not inside a hold.
      if (!map.solid[y][x] && (tile === T.SAND || tile === T.SAND_SHORE) && (inside || warmYard || snow)) {
        map.ground[y][x] = snow ? T.SNOW : (warmYard ? T.GRASS : yard);
      }
      if (!snow && map.scenery?.[y]) {
        const scenery = map.scenery[y][x];
        if (scenery === 1) map.scenery[y][x] = 5;
        else if (scenery === 2) map.scenery[y][x] = 6;
        else if (scenery === 10) map.scenery[y][x] = 11;
      }
    }
  }
  // Courtyard trees, kept off streets and doors.
  const tree = spec.culture === 'barb' ? 1 : spec.culture === 'dwarf' || spec.culture === 'darkbrune' || spec.culture === 'ogre' ? 3 : 5;
  const wantTrees = Math.max(10, Math.floor(((x1 - x0) * (y1 - y0)) / 80));
  const treeInterior = cityInterior(map, box);
  let trees = 0;
  for (let y = y0 + 3; y < y1 - 2 && trees < wantTrees; y += 2) {
    for (let x = x0 + 3; x < x1 - 2 && trees < wantTrees; x += 2) {
      if (hash(x, y, 14) < 0.62) continue;
      if (!map.safe?.[y]?.[x] || map.solid[y][x] || reserved.has(`${x},${y}`)) continue;
      if (!treeInterior.has(`${x},${y}`)) continue;
      if (STREETS.has(map.ground[y][x]) || map.ground[y][x] === T.COBBLE || map.ground[y][x] === T.STEP) continue;
      if (!map.scenery?.[y]) continue;
      // Keep canopy sprites off roofs, doors, and the curtain. Trees south of a
      // wall still overlap it, so the clearance reaches farther downward.
      let crowded = false;
      for (let dy = -8; dy <= 7 && !crowded; dy++) {
        for (let dx = -5; dx <= 5; dx++) {
          const nx = x + dx;
          const ny = y + dy;
          if (!inMap(map, nx, ny)) continue;
          if (DOOR_FACE.has(map.ground[ny][nx]) || isWallTile(map.ground[ny][nx]) || isDrumTile(map.ground[ny][nx])) crowded = true;
          else if (map.solid[ny][nx] && Math.abs(dx) <= 2 && dy >= -2 && dy <= 2) crowded = true;
        }
      }
      if (crowded) continue;
      map.scenery[y][x] = tree;
      map.solid[y][x] = 1;
      reserved.add(`${x},${y}`);
      trees += 1;
    }
  }
}

function plazaFloor(tile) {
  return tile === T.COBBLE || tile === T.WHITE || tile === T.GRASS || tile === T.SNOW
    || tile === T.MUD || tile === T.ROCK_GROUND || tile === T.PATH || tile === T.PINE_GROUND;
}

function nearCurtainTile(map, x, y, reach = 2) {
  for (let dy = -reach; dy <= reach; dy++) {
    for (let dx = -reach; dx <= reach; dx++) {
      const nx = x + dx;
      const ny = y + dy;
      if (!inMap(map, nx, ny)) continue;
      const tile = map.ground[ny][nx];
      if (isWallTile(tile) || isDrumTile(tile)) return true;
    }
  }
  return false;
}

function wallBlocked(map, x, y) {
  if (!inMap(map, x, y)) return true;
  const tile = map.ground[y][x];
  return isWallTile(tile) || isDrumTile(tile);
}

function wallWithin(map, x, y, dx, dy, reach) {
  for (let i = 1; i <= reach; i++) {
    const nx = x + dx * i;
    const ny = y + dy * i;
    if (!inMap(map, nx, ny)) return false;
    if (wallBlocked(map, nx, ny)) return true;
  }
  return false;
}

/** Close gate mouths and thin curtain gaps so interior floods stay inside the hold. */
function gatePlug(map, x, y) {
  if (wallBlocked(map, x, y) || !nearCurtainTile(map, x, y, 4)) return false;
  const horiz = wallWithin(map, x, y, -1, 0, 6) && wallWithin(map, x, y, 1, 0, 6);
  const vert = wallWithin(map, x, y, 0, -1, 6) && wallWithin(map, x, y, 0, 1, 6);
  return horiz || vert;
}

function curtainSealed(map, x, y) {
  return wallBlocked(map, x, y) || gatePlug(map, x, y);
}

function floodFrom(map, starts, blocked) {
  const seen = new Set();
  const queue = [];
  for (const [x, y] of starts) {
    if (!inMap(map, x, y) || blocked(x, y)) continue;
    const key = `${x},${y}`;
    if (seen.has(key)) continue;
    seen.add(key);
    queue.push([x, y]);
  }
  for (let i = 0; i < queue.length; i++) {
    const [x, y] = queue[i];
    for (const [nx, ny] of [[x + 1, y], [x - 1, y], [x, y + 1], [x, y - 1]]) {
      const key = `${nx},${ny}`;
      if (seen.has(key) || blocked(nx, ny)) continue;
      seen.add(key);
      queue.push([nx, ny]);
    }
  }
  return seen;
}

function cityInterior(map, box) {
  const [x0, y0, x1, y1] = box;
  const inside = new Set();
  const sealed = (x, y) => curtainSealed(map, x, y) || nearCurtainTile(map, x, y, 1);
  const cx = Math.floor((x0 + x1) / 2);
  const cy = Math.floor((y0 + y1) / 2);
  let start = null;
  for (let r = 0; r < 16 && !start; r++) {
    for (let dy = -r; dy <= r && !start; dy++) {
      for (let dx = -r; dx <= r; dx++) {
        const x = cx + dx;
        const y = cy + dy;
        if (!sealed(x, y) && inMap(map, x, y)) {
          start = [x, y];
          break;
        }
      }
    }
  }
  if (!start) return inside;
  const flooded = floodFrom(map, [start], sealed);
  const leaked = flooded.has('2,2') || flooded.size > map.ground.length * map.ground[0].length * 0.28;
  if (leaked) {
    // Gate plugs can miss a wide mouth. A tile inside the hold still sees curtain
    // in every cardinal direction, which keeps packing off the wilds.
    for (let y = y0 - 8; y <= y1 + 8; y++) {
      for (let x = x0 - 8; x <= x1 + 8; x++) {
        if (!inMap(map, x, y) || wallBlocked(map, x, y)) continue;
        if (!wallWithin(map, x, y, 1, 0, 120) || !wallWithin(map, x, y, -1, 0, 120)) continue;
        if (!wallWithin(map, x, y, 0, 1, 120) || !wallWithin(map, x, y, 0, -1, 120)) continue;
        inside.add(`${x},${y}`);
      }
    }
    return inside;
  }
  const outside = floodFrom(map, [[1, 1], [map.ground[0].length - 2, 1], [1, map.ground.length - 2], [map.ground[0].length - 2, map.ground.length - 2]], (x, y) => curtainSealed(map, x, y));
  for (const key of flooded) inside.add(key);
  // Grow one tile toward the inner curtain, but never across a gate plug or onto the wilds.
  for (const key of [...inside]) {
    const [x, y] = key.split(',').map(Number);
    for (let dy = -2; dy <= 2; dy++) {
      for (let dx = -2; dx <= 2; dx++) {
        const nx = x + dx;
        const ny = y + dy;
        if (!inMap(map, nx, ny) || wallBlocked(map, nx, ny) || gatePlug(map, nx, ny)) continue;
        if (outside.has(`${nx},${ny}`)) continue;
        inside.add(`${nx},${ny}`);
      }
    }
  }
  return inside;
}

function isHouseTile(tile) {
  if (tile === T.DOOR || tile === T.DOOR_SHOP || tile === T.STONE_DOOR) return true;
  if (tile === T.WALL || tile === T.WALL_FRONT || tile === T.WINDOW || tile === T.CHIMNEY) return true;
  if (tile >= T.ROOF && tile <= T.ROOF_EAVES) return true;
  if (tile >= T.DOOR_TL && tile <= T.SDOOR_BR) return true;
  if (tile >= T.HUMAN_WALL && tile <= T.OGRE_DBR) return true;
  if (tile >= T.HALFLING_WALL && tile <= 217) return true;
  return DOOR_FACE.has(tile);
}

function isBuildingTile(tile) {
  return isHouseTile(tile) || tile === T.STONE || tile === T.STONE_FRONT || tile === T.STONE_WIN;
}

function scrapOutsideHouses(map, box, spec) {
  const [x0, y0, x1, y1] = box;
  const outside = floodFrom(
    map,
    [[1, 1], [map.ground[0].length - 2, 1], [1, map.ground.length - 2], [map.ground[0].length - 2, map.ground.length - 2]],
    (x, y) => curtainSealed(map, x, y),
  );
  const cx = Math.floor((x0 + x1) / 2);
  const cy = Math.floor((y0 + y1) / 2);
  const leaked = outside.has(`${cx},${cy}`);
  if (leaked && process.env.WALLED_CITY_DEBUG) console.log(map.id, 'scrap with enclosure; curtain leak at', cx, cy);
  const protectedTiles = new Set();
  for (const obj of map.objects) {
    if (!['door', 'npc', 'bind', 'spawn'].includes(obj.kind)) continue;
    const { tx, ty } = tileOf(obj);
    if (outside.has(`${tx},${ty}`)) continue;
    for (let dy = -2; dy <= 2; dy++) {
      for (let dx = -2; dx <= 2; dx++) protectedTiles.add(`${tx + dx},${ty + dy}`);
    }
  }
  const yard = yardTile(spec);
  let scraped = 0;
  for (let y = y0 - 18; y <= y1 + 18; y++) {
    for (let x = x0 - 18; x <= x1 + 18; x++) {
      if (!inMap(map, x, y)) continue;
      const enclosed = wallWithin(map, x, y, 1, 0, 120) && wallWithin(map, x, y, -1, 0, 120)
        && wallWithin(map, x, y, 0, 1, 120) && wallWithin(map, x, y, 0, -1, 120);
      if (leaked ? enclosed : !outside.has(`${x},${y}`)) continue;
      if (!isHouseTile(map.ground[y][x])) continue;
      if (protectedTiles.has(`${x},${y}`)) continue;
      map.ground[y][x] = yard;
      map.solid[y][x] = 0;
      if (map.safe?.[y]) map.safe[y][x] = 0;
      if (map.scenery?.[y]) map.scenery[y][x] = 0;
      scraped += 1;
    }
  }
  if (process.env.WALLED_CITY_DEBUG && scraped) console.log(map.id, 'scraped outside house tiles', scraped);
}

function sealCurtainGaps(map, box, spec, cityWalls) {
  const curtain = cityTiles(spec.culture).curtain;
  const [x0, y0, x1, y1] = box;
  for (let y = y0 - 20; y <= y1 + 20; y++) {
    for (let x = x0 - 20; x <= x1 + 20; x++) {
      if (!inMap(map, x, y) || wallBlocked(map, x, y)) continue;
      // Only close a one-tile nick in the curtain. Broad gatePlug fills turned yards into wall fields.
      const gapH = wallBlocked(map, x - 1, y) && wallBlocked(map, x + 1, y);
      const gapV = wallBlocked(map, x, y - 1) && wallBlocked(map, x, y + 1);
      if (!gapH && !gapV) continue;
      const tile = map.ground[y][x];
      const road = PATHS.has(tile) || tile === T.STEP || tile === T.COBBLE;
      if (road) {
        const through = (gapH && (PATHS.has(map.ground[y][x - 1]) || PATHS.has(map.ground[y][x - 2]) || PATHS.has(map.ground[y][x + 1]) || PATHS.has(map.ground[y][x + 2])))
          || (gapV && (PATHS.has(map.ground[y - 1]?.[x]) || PATHS.has(map.ground[y - 2]?.[x]) || PATHS.has(map.ground[y + 1]?.[x]) || PATHS.has(map.ground[y + 2]?.[x])));
        if (through) continue;
        if (gatePlug(map, x, y) && road) continue;
      }
      if (WET.has(tile) || DOOR_FACE.has(tile) || isHouseTile(tile)) continue;
      paintCurtainTile(map, x, y, curtain, cityWalls);
    }
  }
}

function thinCurtain(map, boxes, spec, cityWalls, rings) {
  const yard = yardTile(spec);
  const wallAt = (x, y) => inMap(map, x, y) && (isWallTile(map.ground[y][x]) || isDrumTile(map.ground[y][x]));
  const drumAt = (x, y) => inMap(map, x, y) && isDrumTile(map.ground[y][x]);
  const ring = new Set();
  for (const entry of rings ?? []) {
    for (const [x, y] of entry.ring) ring.add(`${x},${y}`);
  }
  let minX = Infinity;
  let minY = Infinity;
  let maxX = -Infinity;
  let maxY = -Infinity;
  for (const [x0, y0, x1, y1] of boxes) {
    minX = Math.min(minX, x0);
    minY = Math.min(minY, y0);
    maxX = Math.max(maxX, x1);
    maxY = Math.max(maxY, y1);
  }
  const keep = new Set();
  const nearRing = (x, y) => {
    for (let dy = -1; dy <= 1; dy++) {
      for (let dx = -1; dx <= 1; dx++) {
        if (ring.has(`${x + dx},${y + dy}`)) return true;
      }
    }
    return false;
  };
  for (let y = minY - 36; y <= maxY + 36; y++) {
    for (let x = minX - 36; x <= maxX + 36; x++) {
      if (!wallAt(x, y)) continue;
      if (drumAt(x, y) || ring.has(`${x},${y}`) || nearRing(x, y)) keep.add(`${x},${y}`);
    }
  }
  for (let y = minY - 36; y <= maxY + 36; y++) {
    for (let x = minX - 36; x <= maxX + 36; x++) {
      if (!drumAt(x, y)) continue;
      for (let dy = -1; dy <= 1; dy++) {
        for (let dx = -1; dx <= 1; dx++) {
          if (wallAt(x + dx, y + dy)) keep.add(`${x + dx},${y + dy}`);
        }
      }
    }
  }
  let scraped = 0;
  for (let y = minY - 36; y <= maxY + 36; y++) {
    for (let x = minX - 36; x <= maxX + 36; x++) {
      if (!wallAt(x, y) || drumAt(x, y) || keep.has(`${x},${y}`)) continue;
      cityWalls.delete(`${x},${y}`);
      map.ground[y][x] = yard;
      map.solid[y][x] = 0;
      if (map.safe?.[y]) map.safe[y][x] = 1;
      scraped += 1;
    }
  }
  if (process.env.WALLED_CITY_DEBUG && scraped) console.log(map.id, 'thinned curtain tiles', scraped);
}

function holdLeaked(map, box) {
  const [x0, y0, x1, y1] = box;
  const cx = Math.floor((x0 + x1) / 2);
  const cy = Math.floor((y0 + y1) / 2);
  const outside = floodFrom(
    map,
    [[1, 1], [map.ground[0].length - 2, 1], [1, map.ground.length - 2], [map.ground[0].length - 2, map.ground.length - 2]],
    (x, y) => curtainSealed(map, x, y),
  );
  return outside.has(`${cx},${cy}`);
}

function snapshotCurtain(map, boxes) {
  const snap = [];
  for (let y = 1; y < map.ground.length - 1; y++) {
    for (let x = 1; x < map.ground[0].length - 1; x++) {
      const near = boxes.some(([x0, y0, x1, y1]) => x >= x0 - 40 && x <= x1 + 40 && y >= y0 - 40 && y <= y1 + 40);
      if (!near) continue;
      const tile = map.ground[y][x];
      if (!isWallTile(tile) && !isDrumTile(tile)) continue;
      snap.push({ x, y, tile, solid: map.solid[y][x], safe: map.safe?.[y]?.[x] ?? 0 });
    }
  }
  return snap;
}

function restoreCurtain(map, snap, cityWalls, boxes, floor) {
  const kept = new Set(snap.map((cell) => `${cell.x},${cell.y}`));
  for (let y = 1; y < map.ground.length - 1; y++) {
    for (let x = 1; x < map.ground[0].length - 1; x++) {
      const near = boxes.some(([x0, y0, x1, y1]) => x >= x0 - 40 && x <= x1 + 40 && y >= y0 - 40 && y <= y1 + 40);
      if (!near || kept.has(`${x},${y}`)) continue;
      if (!isWallTile(map.ground[y][x]) && !isDrumTile(map.ground[y][x])) continue;
      map.ground[y][x] = floor;
      map.solid[y][x] = 0;
    }
  }
  cityWalls.clear();
  for (const cell of snap) {
    map.ground[cell.y][cell.x] = cell.tile;
    map.solid[cell.y][cell.x] = cell.solid;
    if (map.safe?.[cell.y]) map.safe[cell.y][cell.x] = cell.safe;
    cityWalls.add(`${cell.x},${cell.y}`);
  }
}

function pluggedLeak(map, rings) {
  const plugs = new Set();
  for (const entry of rings) {
    for (const key of entry.gates) plugs.add(key);
  }
  const blocked = (x, y) => {
    if (curtainSealed(map, x, y)) return true;
    if (plugs.has(`${x},${y}`)) return true;
    for (const key of plugs) {
      const [gx, gy] = key.split(',').map(Number);
      if (Math.abs(gx - x) <= 2 && Math.abs(gy - y) <= 2) return true;
    }
    return false;
  };
  const outside = floodFrom(
    map,
    [[1, 1], [map.ground[0].length - 2, 1], [1, map.ground.length - 2], [map.ground[0].length - 2, map.ground.length - 2]],
    blocked,
  );
  return rings.some((entry) => {
    const [x0, y0, x1, y1] = entry.box;
    return outside.has(`${Math.floor((x0 + x1) / 2)},${Math.floor((y0 + y1) / 2)}`);
  });
}

function closeWideGaps(map, rings, cityWalls) {
  for (const entry of rings) {
    const curtain = cityTiles(entry.culture).curtain;
    const [x0, y0, x1, y1] = entry.box;
    for (let y = y0 - 28; y <= y1 + 28; y++) {
      for (let x = x0 - 28; x <= x1 + 28; x++) {
        if (!inMap(map, x, y) || entry.gates.has(`${x},${y}`)) continue;
        if (isWallTile(map.ground[y][x]) || isDrumTile(map.ground[y][x])) continue;
        if (WET.has(map.ground[y][x]) || DOOR_FACE.has(map.ground[y][x]) || isHouseTile(map.ground[y][x])) continue;
        const wallNear = (dx, dy, reach) => {
          for (let i = 1; i <= reach; i++) {
            const nx = x + dx * i;
            const ny = y + dy * i;
            if (!inMap(map, nx, ny)) return false;
            if (isWallTile(map.ground[ny][nx]) || isDrumTile(map.ground[ny][nx])) return true;
          }
          return false;
        };
        const gapH = wallNear(-1, 0, 3) && wallNear(1, 0, 3);
        const gapV = wallNear(0, -1, 3) && wallNear(0, 1, 3);
        if (!gapH && !gapV) continue;
        const road = PATHS.has(map.ground[y][x]) || map.ground[y][x] === T.STEP || map.ground[y][x] === T.COBBLE;
        if (road) {
          const through = (gapH && (PATHS.has(map.ground[y][x - 2]) || PATHS.has(map.ground[y][x + 2])))
            || (gapV && (PATHS.has(map.ground[y - 2]?.[x]) || PATHS.has(map.ground[y + 2]?.[x])));
          if (through) continue;
        }
        paintCurtainTile(map, x, y, curtain, cityWalls);
      }
    }
    openGateRoad(map, entry, cityWalls);
  }
}

function leakSafeThin(map, rings, spec, cityWalls) {
  const yard = yardTile(spec);
  const plugs = new Set();
  for (const entry of rings) for (const key of entry.gates) plugs.add(key);
  const blocked = (x, y) => {
    if (!inMap(map, x, y)) return true;
    if (isWallTile(map.ground[y][x]) || isDrumTile(map.ground[y][x]) || curtainSealed(map, x, y)) return true;
    for (const key of plugs) {
      const [gx, gy] = key.split(',').map(Number);
      if (Math.abs(gx - x) <= 2 && Math.abs(gy - y) <= 2) return true;
    }
    return false;
  };
  const outside = floodFrom(
    map,
    [[1, 1], [map.ground[0].length - 2, 1], [1, map.ground.length - 2], [map.ground[0].length - 2, map.ground.length - 2]],
    blocked,
  );
  const touchesOutside = (x, y) => {
    for (let dy = -1; dy <= 1; dy++) {
      for (let dx = -1; dx <= 1; dx++) {
        if (outside.has(`${x + dx},${y + dy}`)) return true;
      }
    }
    return false;
  };
  const snap = snapshotCurtain(map, spec.boxes);
  let scraped = 0;
  for (const [x0, y0, x1, y1] of spec.boxes) {
    for (let y = y0 - 36; y <= y1 + 36; y++) {
      for (let x = x0 - 36; x <= x1 + 36; x++) {
        if (!inMap(map, x, y)) continue;
        const tile = map.ground[y][x];
        if (!isWallTile(tile) || isDrumTile(tile)) continue;
        if (touchesOutside(x, y)) continue;
        // Keep the inner face too, so a diagonal shell does not fall apart.
        let besideShell = false;
        for (const [dx, dy] of [[1, 0], [-1, 0], [0, 1], [0, -1]]) {
          if (touchesOutside(x + dx, y + dy) && inMap(map, x + dx, y + dy) && (isWallTile(map.ground[y + dy][x + dx]) || isDrumTile(map.ground[y + dy][x + dx]))) besideShell = true;
        }
        if (besideShell) continue;
        cityWalls.delete(`${x},${y}`);
        map.ground[y][x] = yard;
        map.solid[y][x] = 0;
        if (map.safe?.[y]) map.safe[y][x] = 1;
        scraped += 1;
      }
    }
  }
  if (pluggedLeak(map, rings)) {
    restoreCurtain(map, snap, cityWalls, spec.boxes, spec.floor);
    // The one-tile shell leaked. Keep the shell plus any wall that touches it.
    const shell = new Set();
    for (const cell of snap) {
      if (touchesOutside(cell.x, cell.y) || isDrumTile(cell.tile)) shell.add(`${cell.x},${cell.y}`);
    }
    scraped = 0;
    for (const cell of snap) {
      if (isDrumTile(cell.tile) || shell.has(`${cell.x},${cell.y}`)) continue;
      let nearShell = false;
      for (let dy = -1; dy <= 1 && !nearShell; dy++) {
        for (let dx = -1; dx <= 1; dx++) {
          if (shell.has(`${cell.x + dx},${cell.y + dy}`)) nearShell = true;
        }
      }
      if (nearShell) continue;
      cityWalls.delete(`${cell.x},${cell.y}`);
      map.ground[cell.y][cell.x] = yard;
      map.solid[cell.y][cell.x] = 0;
      if (map.safe?.[cell.y]) map.safe[cell.y][cell.x] = 1;
      scraped += 1;
    }
    if (pluggedLeak(map, rings)) {
      restoreCurtain(map, snap, cityWalls, spec.boxes, spec.floor);
      scraped = 0;
    }
  }
  if (process.env.WALLED_CITY_DEBUG && scraped) console.log(map.id, 'leak-safe thinned', scraped);
}

function settleCurtain(map, rings, spec, hard, cityWalls, reserved) {
  const snap = snapshotCurtain(map, spec.boxes);
  leakSafeThin(map, rings, spec, cityWalls);
  for (const entry of rings) {
    closeCurtainLeaks(map, entry, hard, cityWalls);
    sealCurtainGaps(map, entry.box, spec, cityWalls);
    openGateRoad(map, entry, cityWalls);
  }
  dropOrphanWalls(map, spec.boxes, spec.floor, reserved, cityWalls);
  if (pluggedLeak(map, rings)) {
    restoreCurtain(map, snap, cityWalls, spec.boxes, spec.floor);
    if (process.env.WALLED_CITY_DEBUG) console.log(map.id, 'kept thick curtain; thin opened a leak');
  }
}

function closeCurtainLeaks(map, entry, hard, cityWalls) {
  const curtain = cityTiles(entry.culture).curtain;
  const [x0, y0, x1, y1] = entry.box;
  const cx = Math.floor((x0 + x1) / 2);
  const cy = Math.floor((y0 + y1) / 2);
  for (let pass = 0; pass < 8; pass++) {
    const interior = cityInterior(map, entry.box);
    const leaked = interior.has('2,2') || interior.size > (map.ground.length * map.ground[0].length) * 0.35;
    if (!leaked && (interior.has(`${cx},${cy}`) || interior.size > 80)) return;
    // The hold leaked. Repaint missing curtain tiles on the stored ring, leaving the gate mouth open.
    let painted = 0;
    for (const [x, y] of entry.ring) {
      if (!inMap(map, x, y) || entry.gates.has(`${x},${y}`) || hard.has(`${x},${y}`)) continue;
      if (isWallTile(map.ground[y][x]) || isDrumTile(map.ground[y][x])) continue;
      if (WET.has(map.ground[y][x])) continue;
      paintCurtainTile(map, x, y, curtain, cityWalls);
      painted += 1;
    }
    if (!painted) return;
    mendCurtain(map, entry.culture, cityWalls, hard);
  }
}

function widePaving(map, x, y) {
  const tile = map.ground[y]?.[x];
  if (tile !== T.PATH && tile !== T.PATH_B && tile !== T.COBBLE && tile !== T.WHITE) return false;
  let open = 0;
  for (let dy = -2; dy <= 2; dy++) {
    for (let dx = -2; dx <= 2; dx++) {
      if (!dx && !dy) continue;
      const nx = x + dx;
      const ny = y + dy;
      if (!inMap(map, nx, ny) || map.solid[ny][nx]) continue;
      if (isWallTile(map.ground[ny][nx]) || isDrumTile(map.ground[ny][nx])) continue;
      open += 1;
    }
  }
  return open >= 16;
}

function occupyProps(map) {
  const taken = new Set();
  for (const obj of map.objects) {
    const { tx, ty } = tileOf(obj);
    taken.add(`${tx},${ty}`);
  }
  return taken;
}

function besideHouse(map, x, y) {
  for (const [dx, dy] of [[1, 0], [-1, 0], [0, 1], [0, -1]]) {
    const tile = map.ground[y + dy]?.[x + dx];
    if (tile !== undefined && (isHouseTile(tile) || DOOR_FACE.has(tile))) return true;
  }
  return false;
}

function gateMouths(map, box) {
  const [x0, y0, x1, y1] = box;
  const mouths = [];
  const scan = (horiz, edge, dir) => {
    let run = [];
    let runEdge = edge;
    const flush = () => {
      if (run.length >= 2) {
        const mid = run[Math.floor(run.length / 2)];
        mouths.push({ x: horiz ? mid : runEdge, y: horiz ? runEdge : mid, horiz, dir, width: run.length });
      }
      run = [];
    };
    const start = (horiz ? x0 : y0) - 6;
    const end = (horiz ? x1 : y1) + 6;
    for (let i = start; i <= end; i++) {
      let openAt = null;
      for (let reach = -8; reach <= 8; reach++) {
        const x = horiz ? i : edge + reach;
        const y = horiz ? edge + reach : i;
        if (!inMap(map, x, y) || map.solid[y][x]) continue;
        if (isWallTile(map.ground[y][x]) || isDrumTile(map.ground[y][x])) continue;
        const inwardX = horiz ? x : x + dir;
        const inwardY = horiz ? y + dir : y;
        const outwardX = horiz ? x : x - dir;
        const outwardY = horiz ? y - dir : y;
        const through = nearCurtainTile(map, x, y, 3)
          && inMap(map, inwardX, inwardY) && !map.solid[inwardY][inwardX]
          && inMap(map, outwardX, outwardY) && !map.solid[outwardY][outwardX];
        if (!through) continue;
        openAt = horiz ? y : x;
        break;
      }
      if (openAt !== null) {
        run.push(i);
        runEdge = openAt;
      } else flush();
    }
    flush();
  };
  scan(true, y0, 1);
  scan(true, y1, -1);
  scan(false, x0, 1);
  scan(false, x1, -1);
  return mouths;
}

function dressHoldProps(map, box, spec, reserved) {
  const taken = occupyProps(map);
  const [x0, y0, x1, y1] = box;
  const place = (name, sprite, x, y, block) => {
    if (taken.has(`${x},${y}`)) return false;
    const spot = reserved.has(`${x},${y}`) ? new Set([...reserved].filter((key) => key !== `${x},${y}`)) : reserved;
    if (!addCuratedProp(map, name, sprite, x, y, block, spot)) return false;
    reserved.add(`${x},${y}`);
    taken.add(`${x},${y}`);
    return true;
  };

  // A pair of braziers framing each gate mouth, just inside the curtain.
  for (const mouth of gateMouths(map, box)) {
    const ix = mouth.horiz ? 0 : mouth.dir;
    const iy = mouth.horiz ? mouth.dir : 0;
    const mx = mouth.x + ix * 2;
    const my = mouth.y + iy * 2;
    if (mouth.horiz) {
      place('brazier', 'brazier', mx - 2, my, true);
      place('brazier', 'brazier', mx + 3, my, true);
    } else {
      place('brazier', 'brazier', mx, my - 2, true);
      place('brazier', 'brazier', mx, my + 3, true);
    }
  }

  // Keep the town square readable: well plus two stalls if the plaza is open.
  const well = map.objects.find((obj) => obj.kind === 'prop' && (obj.sprite === 'well' || obj.name === 'well') && (() => {
    const { tx, ty } = tileOf(obj);
    return tx >= x0 && tx <= x1 && ty >= y0 && ty <= y1;
  })());
  const px = well ? tileOf(well).tx : Math.floor((x0 + x1) / 2);
  const py = well ? tileOf(well).ty : Math.floor((y0 + y1) / 2);
  if (!well) place('well', 'well', px, py, true);
  const stallCount = map.objects.filter((obj) => obj.kind === 'prop' && (obj.sprite === 'stall' || obj.name === 'stall')).length;
  if (stallCount < 2) {
    place('stall', 'stall', px - 3, py, true) || place('stall', 'stall', px - 3, py + 1, true) || place('stall', 'stall', px - 2, py - 1, true);
    place('stall', 'stall', px + 3, py, true) || place('stall', 'stall', px + 3, py + 1, true) || place('stall', 'stall', px + 2, py - 1, true);
  }

  // One crate or barrel tucked against a few house walls, never in the street.
  let tucked = 0;
  const wantTuck = Math.max(3, Math.min(6, Math.floor(((x1 - x0) * (y1 - y0)) / 520)));
  const usedHouse = new Set();
  for (let y = y0 + 2; y <= y1 - 2 && tucked < wantTuck; y++) {
    for (let x = x0 + 2; x <= x1 - 2 && tucked < wantTuck; x++) {
      if (!inMap(map, x, y) || map.solid[y][x] || taken.has(`${x},${y}`)) continue;
      if (!map.safe?.[y]?.[x] || reserved.has(`${x},${y}`)) continue;
      if (STREETS.has(map.ground[y][x]) || map.ground[y][x] === T.COBBLE || map.ground[y][x] === T.STEP) continue;
      if (!besideHouse(map, x, y)) continue;
      const houseKey = `${Math.floor(x / 6)},${Math.floor(y / 6)}`;
      if (usedHouse.has(houseKey)) continue;
      if (hash(x, y, 61) < 0.55) continue;
      const sprite = tucked % 2 === 0 ? 'crate' : 'barrel';
      if (place(sprite, sprite, x, y, true)) {
        tucked += 1;
        usedHouse.add(houseKey);
      }
    }
  }

  // A banner by a named hall door, not on every stoop.
  let banners = 0;
  for (const obj of map.objects) {
    if (banners >= 3) break;
    if (obj.kind !== 'door' || !obj.name) continue;
    const { tx, ty } = tileOf(obj);
    if (tx < x0 || ty < y0 || tx > x1 || ty > y1) continue;
    if (place('banner', 'banner', tx + 2, ty, false) || place('banner', 'banner', tx - 2, ty, false)) banners += 1;
  }
}

function pruneGeneratedProps(map, before) {
  const keep = new Set(before.props ?? []);
  map.objects = map.objects.filter((obj) => {
    if (obj.kind !== 'prop') return true;
    if (obj.curated) return true;
    if (keep.has(`${obj.name}|${obj.x}|${obj.y}`)) return true;
    const { tx, ty } = tileOf(obj);
    if (inMap(map, tx, ty) && !DOOR_FACE.has(map.ground[ty][tx]) && !isHouseTile(map.ground[ty][tx])) {
      map.solid[ty][tx] = 0;
    }
    return false;
  });
}

function houseRoofTile(tile) {
  if (tile >= T.ROOF && tile <= T.ROOF_EAVES) return true;
  if (tile === T.ROOF_SHOP) return true;
  const starts = [66, 78, 90, 102, 114, 146, 158, 170, 182, 194, 206];
  return starts.some((start) => tile >= start + 3 && tile <= start + 5);
}

function fillWallBandHoles(map, rings, cityWalls) {
  const mouths = new Set();
  for (const entry of rings) {
    for (const key of entry.mouths ?? []) mouths.add(key);
    for (const key of entry.gates) mouths.add(key);
  }
  for (const entry of rings) {
    const curtain = cityTiles(entry.culture).curtain;
    const [x0, y0, x1, y1] = entry.box;
    for (let y = y0 - 30; y <= y1 + 30; y++) {
      for (let x = x0 - 30; x <= x1 + 30; x++) {
        if (!inMap(map, x, y) || mouths.has(`${x},${y}`)) continue;
        const tile = map.ground[y][x];
        if (isWallTile(tile) || isDrumTile(tile) || isHouseTile(tile) || DOOR_FACE.has(tile)) continue;
        if (PATHS.has(tile) || tile === T.COBBLE || tile === T.STEP || tile === T.WHITE) continue;
        if (WET.has(tile)) continue;
        let walls = 0;
        for (const [nx, ny] of [[x + 1, y], [x - 1, y], [x, y + 1], [x, y - 1], [x + 1, y + 1], [x + 1, y - 1], [x - 1, y + 1], [x - 1, y - 1]]) {
          if (!inMap(map, nx, ny)) continue;
          if (isWallTile(map.ground[ny][nx]) || isDrumTile(map.ground[ny][nx])) walls += 1;
        }
        const wall = (nx, ny) => inMap(map, nx, ny) && (isWallTile(map.ground[ny][nx]) || isDrumTile(map.ground[ny][nx]));
        const pinched = (wall(x - 1, y) && wall(x + 1, y)) || (wall(x, y - 1) && wall(x, y + 1));
        if (walls < 4 && !pinched) continue;
        paintCurtainTile(map, x, y, curtain, cityWalls);
      }
    }
  }
}

function raiseShortHouses(map, spec) {
  const seen = new Set();
  for (let y = 1; y < map.ground.length - 2; y++) {
    for (let x = 1; x < map.ground[0].length - 2; x++) {
      if (seen.has(`${x},${y}`) || !isHouseTile(map.ground[y][x])) continue;
      const stack = [[x, y]];
      const cells = [];
      seen.add(`${x},${y}`);
      while (stack.length) {
        const [cx, cy] = stack.pop();
        cells.push([cx, cy]);
        for (const [nx, ny] of [[cx + 1, cy], [cx - 1, cy], [cx, cy + 1], [cx, cy - 1]]) {
          const key = `${nx},${ny}`;
          if (seen.has(key) || !inMap(map, nx, ny) || !isHouseTile(map.ground[ny][nx])) continue;
          seen.add(key);
          stack.push([nx, ny]);
        }
      }
      const xs = cells.map(([cx]) => cx);
      const ys = cells.map(([, cy]) => cy);
      const minX = Math.min(...xs);
      const minY = Math.min(...ys);
      const width = Math.max(...xs) - minX + 1;
      const height = Math.max(...ys) - minY + 1;
      const shortDoor = cells.some(([cx, cy]) => map.ground[cy][cx] === T.DOOR);
      const timber = cells.every(([cx, cy]) => {
        const tile = map.ground[cy][cx];
        return tile === T.WALL || tile === T.WALL_FRONT || tile === T.WINDOW || tile === T.DOOR || tile === T.CHIMNEY || (tile >= T.ROOF && tile <= T.ROOF_EAVES);
      });
      if (width < 5 || height >= 7 || !shortDoor || !timber) continue;
      const door = cells.find(([cx, cy]) => map.ground[cy][cx] === T.DOOR);
      if (!door) continue;
      const extra = 7 - height;
      let clear = true;
      for (let yy = minY + height; yy < minY + height + extra + 1 && clear; yy++) {
        for (let xx = minX - 1; xx <= minX + width; xx++) {
          if (!inMap(map, xx, yy) || map.solid[yy][xx] || isWallTile(map.ground[yy][xx]) || isHouseTile(map.ground[yy][xx])) clear = false;
        }
      }
      if (!clear) continue;
      stampTimber(map, minX, minY, width, 7);
      void spec;
    }
  }
}

function scrubBrokenHouses(map, before, spec) {
  const yard = yardTile(spec);
  const protectedTiles = new Set();
  for (const obj of map.objects) {
    if (obj.kind !== 'door') continue;
    const { tx, ty } = tileOf(obj);
    for (let dy = -5; dy <= 1; dy++) {
      for (let dx = -4; dx <= 4; dx++) protectedTiles.add(`${tx + dx},${ty + dy}`);
    }
  }
  const seen = new Set();
  const h = map.ground.length;
  const w = map.ground[0].length;
  for (let y = 1; y < h - 1; y++) {
    for (let x = 1; x < w - 1; x++) {
      if (seen.has(`${x},${y}`) || !isBuildingTile(map.ground[y][x])) continue;
      const stack = [[x, y]];
      const cells = [];
      seen.add(`${x},${y}`);
      while (stack.length) {
        const [cx, cy] = stack.pop();
        cells.push([cx, cy]);
        for (const [nx, ny] of [[cx + 1, cy], [cx - 1, cy], [cx, cy + 1], [cx, cy - 1]]) {
          const key = `${nx},${ny}`;
          if (seen.has(key) || !inMap(map, nx, ny) || !isBuildingTile(map.ground[ny][nx])) continue;
          seen.add(key);
          stack.push([nx, ny]);
        }
      }
      if (cells.some(([cx, cy]) => protectedTiles.has(`${cx},${cy}`))) continue;
      const xs = cells.map(([cx]) => cx);
      const ys = cells.map(([, cy]) => cy);
      const minX = Math.min(...xs);
      const minY = Math.min(...ys);
      const width = Math.max(...xs) - minX + 1;
      const height = Math.max(...ys) - minY + 1;
      const hasDoor = cells.some(([cx, cy]) => map.ground[cy][cx] === T.DOOR || map.ground[cy][cx] === T.DOOR_SHOP || DOOR_FACE.has(map.ground[cy][cx]));
      const roofs = cells.filter(([cx, cy]) => houseRoofTile(map.ground[cy][cx])).length;
      const fill = cells.length / (width * height);
      const intact = width >= 5 && height >= 5 && hasDoor && roofs >= width && fill >= 0.82 && cells.length >= 20;
      if (intact) continue;
      for (const [cx, cy] of cells) {
        if (isCurtainTile(map.ground[cy][cx]) || isDrumTile(map.ground[cy][cx])) continue;
        map.ground[cy][cx] = yard;
        map.solid[cy][cx] = 0;
        if (map.scenery?.[cy]) map.scenery[cy][cx] = 0;
      }
    }
  }
  void before;
}

function curtainMouth(map, gx, gy, horiz) {
  let best = null;
  for (let shift = -10; shift <= 10; shift++) {
    const sx = horiz ? gx + shift : gx;
    const sy = horiz ? gy : gy + shift;
    let wallHits = 0;
    let openHits = 0;
    for (let step = -6; step <= 6; step++) {
      const x = horiz ? sx : sx + step;
      const y = horiz ? sy + step : sy;
      if (!inMap(map, x, y)) continue;
      if (isWallTile(map.ground[y][x]) || isDrumTile(map.ground[y][x])) wallHits += 1;
      else if (!map.solid[y][x]) openHits += 1;
    }
    if (openHits < 2) continue;
    const score = Math.abs(shift) * 3 + wallHits;
    if (!best || score < best.score) best = { x: sx, y: sy, score };
  }
  return best;
}

function alignGateRoads(map, rings, spec) {
  const yard = yardTile(spec);
  for (const entry of rings) {
    const mouths = gateMouths(map, entry.box);
    const [x0, y0, x1, y1] = entry.box;
    const sides = [
      { horiz: true, edge: y0, dir: -1 },
      { horiz: true, edge: y1, dir: 1 },
      { horiz: false, edge: x0, dir: -1 },
      { horiz: false, edge: x1, dir: 1 },
    ];
    for (const side of sides) {
      const found = mouths.filter((mouth) => mouth.horiz === side.horiz && (side.horiz ? Math.abs(mouth.y - side.edge) <= 4 : Math.abs(mouth.x - side.edge) <= 4));
      const gates = [...entry.gates]
        .map((key) => key.split(',').map(Number))
        .filter(([gx, gy]) => (side.horiz ? Math.abs(gy - side.edge) <= 2 : Math.abs(gx - side.edge) <= 2));
      if (!found.length && !gates.length) continue;
      let mid;
      let edge;
      if (found.length) {
        const inwardScore = (mouth) => {
          let score = mouth.width;
          for (let step = 1; step <= 10; step++) {
            const x = mouth.horiz ? mouth.x : mouth.x + mouth.dir * step;
            const y = mouth.horiz ? mouth.y + mouth.dir * step : mouth.y;
            if (!inMap(map, x, y) || map.solid[y][x]) break;
            if (PATHS.has(map.ground[y][x]) || map.ground[y][x] === T.STEP) score += 3;
            else score += 1;
          }
          return score;
        };
        found.sort((a, b) => inwardScore(b) - inwardScore(a));
        mid = side.horiz ? found[0].x : found[0].y;
        edge = side.horiz ? found[0].y : found[0].x;
      } else {
        gates.sort((a, b) => (side.horiz ? a[0] - b[0] : a[1] - b[1]));
        const seed = gates[Math.floor(gates.length / 2)];
        const mouth = curtainMouth(map, seed[0], seed[1], side.horiz) ?? { x: seed[0], y: seed[1] };
        mid = side.horiz ? mouth.x : mouth.y;
        edge = side.horiz ? mouth.y : mouth.x;
      }
      // One continuous two-tile road, centered on the mouth, through the opening.
      for (let step = -18; step <= 14; step++) {
        for (let lane = 0; lane <= 1; lane++) {
          const x = side.horiz ? mid + lane : edge + side.dir * step;
          const y = side.horiz ? edge + side.dir * step : mid + lane;
          if (!inMap(map, x, y) || WET.has(map.ground[y][x])) continue;
          if (isDrumTile(map.ground[y][x]) || DOOR_FACE.has(map.ground[y][x]) || isHouseTile(map.ground[y][x])) continue;
          if (isWallTile(map.ground[y][x]) && Math.abs(step) > 5) continue;
          map.solid[y][x] = 0;
          if (map.scenery?.[y]) map.scenery[y][x] = 0;
          map.ground[y][x] = T.PATH;
        }
      }
      // Seal any second mouth on this side and clear offset approach strips.
      const curtain = cityTiles(entry.culture).curtain;
      for (const extra of found) {
        const extraMid = side.horiz ? extra.x : extra.y;
        if (Math.abs(extraMid - mid) <= 2 || Math.abs(extraMid - mid) > 12) continue;
        for (let step = -4; step <= 4; step++) {
          for (let lane = 0; lane <= 1; lane++) {
            const x = side.horiz ? extraMid + lane : extra.x + side.dir * step;
            const y = side.horiz ? extra.y + side.dir * step : extraMid + lane;
            if (!inMap(map, x, y) || WET.has(map.ground[y][x])) continue;
            if (DOOR_FACE.has(map.ground[y][x]) || isHouseTile(map.ground[y][x]) || isDrumTile(map.ground[y][x])) continue;
            map.ground[y][x] = curtain;
            map.solid[y][x] = 1;
            if (map.scenery?.[y]) map.scenery[y][x] = 0;
          }
        }
      }
      for (let step = -18; step <= 12; step++) {
        for (let lane = -10; lane <= 11; lane++) {
          if (lane === 0 || lane === 1) continue;
          const x = side.horiz ? mid + lane : edge + side.dir * step;
          const y = side.horiz ? edge + side.dir * step : mid + lane;
          if (!inMap(map, x, y) || map.solid[y][x]) continue;
          if (!PATHS.has(map.ground[y][x]) && map.ground[y][x] !== T.STEP) continue;
          if (isHouseTile(map.ground[y][x]) || DOOR_FACE.has(map.ground[y][x])) continue;
          map.ground[y][x] = yard;
          if (map.scenery?.[y]) map.scenery[y][x] = 0;
        }
      }
    }
  }
}

function furnishCourtyards(map, box, spec, reserved) {
  void map;
  void box;
  void spec;
  void reserved;
}

function openInterior(map, box) {
  const interior = cityInterior(map, box);
  for (const key of interior) {
    const [x, y] = key.split(',').map(Number);
    if (!inMap(map, x, y) || map.solid[y][x] || WET.has(map.ground[y][x])) continue;
    if (isWallTile(map.ground[y][x]) || isDrumTile(map.ground[y][x]) || DOOR_FACE.has(map.ground[y][x])) continue;
    if (map.safe?.[y]) map.safe[y][x] = 1;
  }
}

function cleanCrumbs(map, box, spec) {
  const yard = yardTile(spec);
  const [x0, y0, x1, y1] = box;
  for (let y = y0 - 16; y <= y1 + 16; y++) {
    for (let x = x0 - 16; x <= x1 + 16; x++) {
      if (!inMap(map, x, y) || map.solid[y][x]) continue;
      const tile = map.ground[y][x];
      if (tile !== T.COBBLE && tile !== T.PATH && tile !== T.PATH_B) continue;
      let paved = 0;
      for (const [dx, dy] of [[1, 0], [-1, 0], [0, 1], [0, -1]]) {
        const next = map.ground[y + dy]?.[x + dx];
        if (next === T.COBBLE || next === T.PATH || next === T.PATH_B || next === T.STEP) paved += 1;
      }
      if (paved > 0) continue;
      map.ground[y][x] = yard;
    }
  }
}

function packSparseHold(map, box, spec, reserved) {
  const interior = cityInterior(map, box);
  if (interior.has('2,2') || interior.size > map.ground.length * map.ground[0].length * 0.28) return;
  let doors = 0;
  let safeCount = 0;
  for (const key of interior) {
    const [x, y] = key.split(',').map(Number);
    if (!map.safe?.[y]?.[x]) continue;
    safeCount += 1;
    const tile = map.ground[y]?.[x];
    if (tile === T.DOOR || tile === T.DOOR_SHOP || tile === T.STONE_DOOR || tile === T.DOOR_BL || tile === T.SDOOR_BL) doors += 1;
  }
  let emptyYards = 0;
  for (const key of interior) {
    const [x, y] = key.split(',').map(Number);
    if (!map.safe?.[y]?.[x] || map.solid[y][x]) continue;
    const tile = map.ground[y][x];
    if ((STREETS.has(tile) || tile === T.COBBLE || tile === T.STEP) && !widePaving(map, x, y)) continue;
    emptyYards += 1;
  }
  const wantDoors = Math.min(96, Math.max(32, Math.floor(safeCount / 14)));
  const sparse = emptyYards > Math.max(48, Math.floor(safeCount * 0.18));
  if (doors >= wantDoors && !sparse) return;
  const spots = [];
  const packReserved = occupyReserved(map);
  for (const key of reserved) {
    const [x, y] = key.split(',').map(Number);
    const paved = map.ground[y]?.[x];
    if ((STREETS.has(paved) || paved === T.COBBLE || paved === T.STEP) && !widePaving(map, x, y)) packReserved.add(key);
  }
  for (const key of interior) {
    const [x, y] = key.split(',').map(Number);
    if (!map.safe?.[y]?.[x] || map.solid[y][x] || packReserved.has(`${x},${y}`)) continue;
    const tile = map.ground[y][x];
    if ((STREETS.has(tile) || tile === T.COBBLE || tile === T.STEP) && !widePaving(map, x, y)) continue;
    spots.push([x, y]);
  }
  spots.sort((a, b) => hash(a[0], a[1], 31) - hash(b[0], b[1], 31));
  let placed = 0;
  const target = Math.max(sparse ? 48 : 8, wantDoors - doors, Math.floor(emptyYards / 12));
  const tryPack = (w, h) => {
    for (const [x, y] of spots) {
      if (placed >= target) return;
      if (!placeHouse(map, spec, packReserved, x, y, w, h, interior)) continue;
      for (let yy = y; yy < y + h; yy++) {
        for (let xx = x; xx < x + w; xx++) reserved.add(`${xx},${yy}`);
      }
      paveJog(map, x + Math.floor(w / 2), y + h, Math.floor((box[0] + box[2]) / 2), Math.floor((box[1] + box[3]) / 2), reserved);
      placed += 1;
    }
  };
  tryPack(6, 7);
  if (spec.style === 'barb') tryPack(6, 7);
  if (process.env.WALLED_CITY_DEBUG) console.log(map.id, 'packed', placed, 'doors', doors, 'safe', safeCount, 'want', wantDoors, 'empty', emptyYards);
}

function nearCurtain(map, x, y) {
  // Keep props off the masonry itself. A 9×10 halo wiped whole courtyards in the small holds.
  for (let dy = -1; dy <= 2; dy++) {
    for (let dx = -1; dx <= 1; dx++) {
      const nx = x + dx;
      const ny = y + dy;
      if (!inMap(map, nx, ny)) continue;
      if (isWallTile(map.ground[ny][nx]) || isDrumTile(map.ground[ny][nx])) return true;
    }
  }
  return false;
}

function canopyHitsCurtain(map, x, y) {
  // Tree sprites rise several tiles and spill sideways, so a one-tile halo still clips the wall.
  for (let dy = -8; dy <= 8; dy++) {
    for (let dx = -5; dx <= 5; dx++) {
      const nx = x + dx;
      const ny = y + dy;
      if (!inMap(map, nx, ny)) continue;
      if (isWallTile(map.ground[ny][nx]) || isDrumTile(map.ground[ny][nx])) return true;
    }
  }
  return false;
}

function clearWallClutter(map) {
  if (map.scenery) {
    for (let y = 1; y < map.ground.length - 1; y++) {
      for (let x = 1; x < map.ground[0].length - 1; x++) {
        if (!canopyHitsCurtain(map, x, y)) continue;
        map.scenery[y][x] = 0;
        if (map.solid[y][x] && !isWallTile(map.ground[y][x]) && !isDrumTile(map.ground[y][x]) && !DOOR_FACE.has(map.ground[y][x]) && !isHouseTile(map.ground[y][x])) {
          map.solid[y][x] = 0;
        }
      }
    }
  }
  map.objects = map.objects.filter((obj) => {
    if (obj.kind !== 'prop') return true;
    const { tx, ty } = tileOf(obj);
    if (!nearCurtain(map, tx, ty)) return true;
    if (inMap(map, tx, ty) && !DOOR_FACE.has(map.ground[ty][tx])) map.solid[ty][tx] = 0;
    return false;
  });
}

function propsFor(culture) {
  if (culture === 'barb') {
    return [
      { name: 'crate', sprite: 'crate', block: true },
      { name: 'barrel', sprite: 'barrel', block: true },
      { name: 'cart', sprite: 'cart', block: true },
      { name: 'brazier', sprite: 'brazier', block: true },
      { name: 'bench', sprite: 'bench', block: false },
      { name: 'signpost', sprite: 'signpost', block: true },
    ];
  }
  if (culture === 'elf' || culture === 'wood') {
    return [
      { name: 'planter', sprite: 'planter', block: false },
      { name: 'bench', sprite: 'bench', block: false },
      { name: 'banner', sprite: 'banner', block: false },
      { name: 'crate', sprite: 'crate', block: true },
      { name: 'signpost', sprite: 'signpost', block: true },
    ];
  }
  if (culture === 'dwarf' || culture === 'darkbrune' || culture === 'mistbrune') {
    return [
      { name: 'crate', sprite: 'crate', block: true },
      { name: 'barrel', sprite: 'barrel', block: true },
      { name: 'rack', sprite: 'rack', block: true },
      { name: 'anvil', sprite: 'anvil', block: true },
      { name: 'brazier', sprite: 'brazier', block: true },
      { name: 'bench', sprite: 'bench', block: false },
      { name: 'banner', sprite: 'banner', block: false },
    ];
  }
  if (culture === 'ogre' || culture === 'troll') {
    return [
      { name: 'crate', sprite: 'crate', block: true },
      { name: 'barrel', sprite: 'barrel', block: true },
      { name: 'cart', sprite: 'cart', block: true },
      { name: 'brazier', sprite: 'brazier', block: true },
      { name: 'rack', sprite: 'rack', block: true },
    ];
  }
  return [
    { name: 'crate', sprite: 'crate', block: true },
    { name: 'barrel', sprite: 'barrel', block: true },
    { name: 'cart', sprite: 'cart', block: true },
    { name: 'stall', sprite: 'stall', block: true },
    { name: 'bench', sprite: 'bench', block: false },
    { name: 'planter', sprite: 'planter', block: false },
    { name: 'brazier', sprite: 'brazier', block: true },
    { name: 'signpost', sprite: 'signpost', block: true },
    { name: 'rack', sprite: 'rack', block: true },
    { name: 'banner', sprite: 'banner', block: false },
  ];
}

const DOOR_FACE = new Set([
  33, 34, 35, 36, 37, 38, 39, 40, 41, 42, 43, 44,
  72, 73, 74, 75, 76, 77, 84, 85, 86, 87, 88, 89,
  96, 97, 98, 99, 100, 101, 108, 109, 110, 111, 112, 113,
  120, 121, 122, 123, 124, 125, 152, 153, 154, 155, 156, 157,
  164, 165, 166, 167, 168, 169, 176, 177, 178, 179, 180, 181,
  188, 189, 190, 191, 192, 193, 200, 201, 202, 203, 204, 205,
  212, 213, 214, 215, 216, 217,
]);

const HOUSE_LOOK = {
  human: [T.HUMAN_WIN, T.HUMAN_FRONT, T.HUMAN_WALL],
  elf: [T.ELF_WIN, T.ELF_FRONT, T.ELF_WALL],
  wood: [T.WOOD_WIN, T.WOOD_FRONT, T.WOOD_WALL],
  dwarf: [T.DWARF_WIN, T.DWARF_FRONT, T.DWARF_WALL],
  ogre: [T.OGRE_WIN, T.OGRE_FRONT, T.OGRE_WALL],
  halfling: [T.HALFLING_WIN, T.HALFLING_FRONT, T.HALFLING_WALL],
  darkbrune: [T.DARKBRUNE_WIN, T.DARKBRUNE_FRONT, T.DARKBRUNE_WALL],
  mistbrune: [T.MISTBRUNE_WIN, T.MISTBRUNE_FRONT, T.MISTBRUNE_WALL],
  darkelf: [T.DARKELF_WIN, T.DARKELF_FRONT, T.DARKELF_WALL],
  troll: [T.TROLL_WIN, T.TROLL_FRONT, T.TROLL_WALL],
  kharn: [T.KHARN_WIN, T.KHARN_FRONT, T.KHARN_WALL],
  barb: [T.WINDOW, T.WALL_FRONT, T.WALL],
};

function maskHouseDoors(map, x, y, w, h, style) {
  const [win] = HOUSE_LOOK[style] ?? HOUSE_LOOK.human;
  // Keep the two-tile door faces. Only the threshold is walkable.
  for (let yy = y; yy < y + h; yy++) {
    for (let xx = x; xx < x + w; xx++) {
      if (!DOOR_FACE.has(map.ground[yy]?.[xx])) continue;
      map.solid[yy][xx] = yy === y + h - 1 ? 0 : 1;
    }
  }
  if (map.ground[y + h - 2]?.[x + 1] !== undefined && !DOOR_FACE.has(map.ground[y + h - 2][x + 1])) {
    map.ground[y + h - 2][x + 1] = win;
  }
  if (map.ground[y + h - 2]?.[x + w - 2] !== undefined && !DOOR_FACE.has(map.ground[y + h - 2][x + w - 2])) {
    map.ground[y + h - 2][x + w - 2] = win;
  }
  if (map.ground[y + 1]?.[x + 2] !== undefined) map.ground[y + 1][x + 2] = T.CHIMNEY;
}

function clearLandings(maps) {
  const byId = Object.fromEntries(maps.map((map) => [map.id, map]));
  for (const map of maps) {
    for (const obj of map.objects) {
      if (obj.kind !== 'door' || obj.toX === undefined || obj.toY === undefined || !obj.toZone) continue;
      const dest = byId[obj.toZone];
      if (!dest) continue;
      const tx = Math.floor(obj.toX / TILE);
      const ty = Math.floor(obj.toY / TILE);
      for (let dy = -1; dy <= 1; dy++) {
        for (let dx = -1; dx <= 1; dx++) {
          const x = tx + dx;
          const y = ty + dy;
          if (!inMap(dest, x, y) || WET.has(dest.ground[y][x])) continue;
          if (DOOR_FACE.has(dest.ground[y][x]) || isDrumTile(dest.ground[y][x])) continue;
          dest.solid[y][x] = 0;
          if (isWallTile(dest.ground[y][x])) dest.ground[y][x] = T.PATH;
        }
      }
    }
  }
}

function keepOpen(map) {
  for (const obj of map.objects) {
    if (!['npc', 'door', 'bind', 'spawn'].includes(obj.kind)) continue;
    const { tx, ty } = tileOf(obj);
    if (!inMap(map, tx, ty)) continue;
    if (map.solid[ty][tx] || WET.has(map.ground[ty][tx])) {
      map.solid[ty][tx] = 0;
      if (WET.has(map.ground[ty][tx]) || (isWallTile(map.ground[ty][tx]) && !isDrumTile(map.ground[ty][tx]))) map.ground[ty][tx] = T.PATH;
    }
  }
  for (const [tx, ty] of OPENING[map.id] ?? []) {
    for (let dy = -1; dy <= 1; dy++) {
      for (let dx = -1; dx <= 1; dx++) {
        const x = tx + dx;
        const y = ty + dy;
        if (!inMap(map, x, y) || WET.has(map.ground[y][x])) continue;
        map.solid[y][x] = 0;
        if (map.safe?.[y]) map.safe[y][x] = 0;
        if (isWallTile(map.ground[y][x]) && !isDrumTile(map.ground[y][x])) map.ground[y][x] = T.PATH;
      }
    }
    if (inMap(map, tx, ty)) {
      map.solid[ty][tx] = 0;
      if (map.safe?.[ty]) map.safe[ty][tx] = 0;
    }
  }
}

function snapshotMap(map) {
  return {
    ground: map.ground.map((row) => row.slice()),
    solid: map.solid.map((row) => row.slice()),
    safe: map.safe.map((row) => row.slice()),
    scenery: map.scenery ? map.scenery.map((row) => row.slice()) : null,
    mobs: map.objects.filter((obj) => obj.kind === 'mob').map((obj) => ({ name: obj.name, x: obj.x, y: obj.y })),
    props: map.objects.filter((obj) => obj.kind === 'prop').map((obj) => `${obj.name}|${obj.x}|${obj.y}`),
  };
}

function restoreMobs(map, before) {
  const byName = new Map();
  for (const mob of before.mobs ?? []) {
    const list = byName.get(mob.name) ?? [];
    list.push(mob);
    byName.set(mob.name, list);
  }
  for (const obj of map.objects) {
    if (obj.kind !== 'mob') continue;
    const list = byName.get(obj.name);
    const original = list?.shift();
    if (!original) continue;
    const tx = Math.floor(original.x / TILE);
    const ty = Math.floor(original.y / TILE);
    if (!inMap(map, tx, ty) || WET.has(map.ground[ty][tx])) continue;
    if (map.solid[ty][tx]) {
      if (isWallTile(map.ground[ty][tx]) || isDrumTile(map.ground[ty][tx]) || isHouseTile(map.ground[ty][tx])) continue;
      if (WET.has(map.ground[ty][tx])) continue;
      map.solid[ty][tx] = 0;
      if (map.scenery?.[ty]) map.scenery[ty][tx] = 0;
    }
    obj.x = original.x;
    obj.y = original.y;
  }
}

function restoreCell(map, before, x, y) {
  if (!inMap(map, x, y)) return;
  map.ground[y][x] = before.ground[y][x];
  map.solid[y][x] = before.solid[y][x];
  if (map.safe?.[y] && before.safe?.[y]) map.safe[y][x] = before.safe[y][x];
  if (map.scenery?.[y] && before.scenery?.[y]) map.scenery[y][x] = before.scenery[y][x];
}

function restoreDoorsAndHomes(map, before) {
  for (const obj of map.objects) {
    if (obj.kind !== 'door') continue;
    const { tx, ty } = tileOf(obj);
    for (let dy = -3; dy <= 2; dy++) {
      for (let dx = -2; dx <= 2; dx++) {
        const x = tx + dx;
        const y = ty + dy;
        if (!inMap(map, x, y)) continue;
        if (!DOOR_FACE.has(before.ground[y][x]) && !(dx === 0 && dy === 0)) continue;
        if (isDrumTile(map.ground[y][x]) && !DOOR_FACE.has(before.ground[y][x])) continue;
        restoreCell(map, before, x, y);
      }
    }
    restoreCell(map, before, tx, ty);
    if (inMap(map, tx, ty + 1) && before.solid[ty + 1][tx] === 0) restoreCell(map, before, tx, ty + 1);
  }
  const homes = [...(HOME_TILES[map.id] ?? [])];
  for (const obj of map.objects) {
    if (!['spawn', 'bind', 'npc'].includes(obj.kind)) continue;
    const { tx, ty } = tileOf(obj);
    homes.push([tx, ty]);
  }
  for (const [tx, ty] of homes) {
    if (!inMap(map, tx, ty)) continue;
    const covered = map.solid[ty][tx] || isHouseTile(map.ground[ty][tx]) || isWallTile(map.ground[ty][tx]) || isDrumTile(map.ground[ty][tx]);
    if (covered || before.solid[ty][tx] === 0) {
      if (covered) restoreCell(map, before, tx, ty);
      map.solid[ty][tx] = 0;
      if (map.safe?.[ty] && before.safe?.[ty]?.[tx]) map.safe[ty][tx] = 1;
    }
  }
}

function restoreTrunks(map) {
  if (!map.scenery) return;
  for (let y = 1; y < map.ground.length - 1; y++) {
    for (let x = 1; x < map.ground[0].length - 1; x++) {
      const kind = map.scenery[y][x];
      if (!kind || kind > 9) continue;
      if (PATHS.has(map.ground[y][x]) || map.ground[y][x] === T.COBBLE || map.ground[y][x] === T.STEP) {
        map.scenery[y][x] = 0;
        continue;
      }
      map.solid[y][x] = 1;
    }
  }
}

function restoreSafeYards(map, before) {
  if (!map.safe || !before.safe) return;
  for (let y = 1; y < map.ground.length - 1; y++) {
    for (let x = 1; x < map.ground[0].length - 1; x++) {
      if (!before.safe[y][x]) continue;
      if (map.solid[y][x] || isWallTile(map.ground[y][x]) || isDrumTile(map.ground[y][x])) continue;
      map.safe[y][x] = 1;
    }
  }
}

function restoreWildSolids(map, before, boxes) {
  for (let y = 1; y < map.ground.length - 1; y++) {
    for (let x = 1; x < map.ground[0].length - 1; x++) {
      const nearCity = boxes.some(([x0, y0, x1, y1]) => x >= x0 - 10 && y >= y0 - 10 && x <= x1 + 10 && y <= y1 + 10);
      if (nearCity) continue;
      if (before.solid[y][x]) {
        map.solid[y][x] = 1;
        map.ground[y][x] = before.ground[y][x];
        if (map.scenery?.[y] && before.scenery?.[y]) map.scenery[y][x] = before.scenery[y][x];
      }
    }
  }
}

function walkComponent(map, starts) {
  const seen = new Set();
  const queue = [];
  const push = (x, y) => {
    if (!inMap(map, x, y) || map.solid[y][x] || WET.has(map.ground[y][x])) return;
    const key = `${x},${y}`;
    if (seen.has(key)) return;
    seen.add(key);
    queue.push([x, y]);
  };
  for (const [x, y] of starts) push(x, y);
  for (let i = 0; i < queue.length; i++) {
    const [x, y] = queue[i];
    push(x + 1, y);
    push(x - 1, y);
    push(x, y + 1);
    push(x, y - 1);
  }
  return seen;
}

function carveHomeCorridors(map, before) {
  const doors = [];
  for (const obj of map.objects) {
    if (!['door', 'bind'].includes(obj.kind)) continue;
    const { tx, ty } = tileOf(obj);
    doors.push([tx, ty]);
  }
  const open = walkComponent(map, doors);
  const starts = [...(HOME_TILES[map.id] ?? [])];
  for (const obj of map.objects) {
    if (obj.kind !== 'spawn' && obj.kind !== 'npc') continue;
    const { tx, ty } = tileOf(obj);
    starts.push([tx, ty]);
  }
  for (const [sx, sy] of starts) {
    if (open.has(`${sx},${sy}`)) continue;
    const prev = new Map();
    const queue = [[sx, sy]];
    prev.set(`${sx},${sy}`, null);
    let goal = null;
    for (let i = 0; i < queue.length && !goal; i++) {
      const [x, y] = queue[i];
      if ((x !== sx || y !== sy) && open.has(`${x},${y}`)) {
        goal = [x, y];
        break;
      }
      for (const [nx, ny] of [[x + 1, y], [x - 1, y], [x, y + 1], [x, y - 1]]) {
        const key = `${nx},${ny}`;
        if (prev.has(key) || !inMap(map, nx, ny)) continue;
        if (before.solid[ny][nx] || WET.has(before.ground[ny][nx])) continue;
        prev.set(key, [x, y]);
        queue.push([nx, ny]);
      }
    }
    if (!goal) continue;
    let cursor = goal;
    while (cursor) {
      const [x, y] = cursor;
      for (let dy = -1; dy <= 1; dy++) {
        for (let dx = -1; dx <= 0; dx++) {
          const px = x + dx;
          const py = y + dy;
          if (!inMap(map, px, py) || before.solid[py][px] || WET.has(before.ground[py][px])) continue;
          if (DOOR_FACE.has(before.ground[py][px])) continue;
          restoreCell(map, before, px, py);
          map.solid[py][px] = 0;
          if (map.scenery?.[py]) map.scenery[py][px] = 0;
        }
      }
      cursor = prev.get(`${x},${y}`);
    }
  }
}

function sealLoosePockets(map, before) {
  const starts = [];
  for (const obj of map.objects) {
    if (!['door', 'spawn', 'bind'].includes(obj.kind)) continue;
    const { tx, ty } = tileOf(obj);
    starts.push([tx, ty]);
  }
  for (const tile of HOME_TILES[map.id] ?? []) starts.push(tile);
  const seen = walkComponent(map, starts);
  const occupied = new Set(starts.map(([x, y]) => `${x},${y}`));
  for (const obj of map.objects) {
    if (!['npc', 'door', 'spawn', 'bind'].includes(obj.kind)) continue;
    const { tx, ty } = tileOf(obj);
    occupied.add(`${tx},${ty}`);
  }
  for (let y = 1; y < map.ground.length - 1; y++) {
    for (let x = 1; x < map.ground[0].length - 1; x++) {
      if (map.solid[y][x] || WET.has(map.ground[y][x]) || seen.has(`${x},${y}`) || occupied.has(`${x},${y}`)) continue;
      map.solid[y][x] = 1;
      if (!before.solid[y][x] && before.ground[y][x] !== map.ground[y][x]) map.ground[y][x] = before.ground[y][x];
    }
  }
}

function restoreHomeStreets(map, before) {
  const goals = [...(OPENING[map.id] ?? [])];
  for (const obj of map.objects) {
    if (obj.kind === 'door' && !obj.toZone) {
      const { tx, ty } = tileOf(obj);
      goals.push([tx, ty + 1]);
    }
    if (obj.kind === 'mob') {
      const { tx, ty } = tileOf(obj);
      goals.push([tx, ty]);
    }
  }
  const starts = [...(HOME_TILES[map.id] ?? [])];
  for (const obj of map.objects) {
    if (obj.kind !== 'spawn') continue;
    const { tx, ty } = tileOf(obj);
    starts.push([tx, ty]);
  }
  const baseWalk = (x, y) => inMap(map, x, y) && !before.solid[y][x] && !WET.has(before.ground[y][x]);
  for (const [sx, sy] of starts) {
    const prev = new Map([[`${sx},${sy}`, null]]);
    const queue = [[sx, sy]];
    let goal = null;
    for (let i = 0; i < queue.length && !goal; i++) {
      const [x, y] = queue[i];
      if ((x !== sx || y !== sy) && goals.some(([gx, gy]) => gx === x && gy === y)) {
        goal = [x, y];
        break;
      }
      for (const [nx, ny] of [[x + 1, y], [x - 1, y], [x, y + 1], [x, y - 1]]) {
        const key = `${nx},${ny}`;
        if (prev.has(key) || !baseWalk(nx, ny)) continue;
        prev.set(key, [x, y]);
        queue.push([nx, ny]);
      }
    }
    if (!goal) {
      for (const obj of map.objects) {
        if (obj.kind !== 'door') continue;
        const { tx, ty } = tileOf(obj);
        if (prev.has(`${tx},${ty}`)) {
          goal = [tx, ty];
          break;
        }
      }
    }
    if (!goal) continue;
    let cursor = goal;
    while (cursor) {
      const [x, y] = cursor;
      for (let dy = -1; dy <= 1; dy++) {
        for (let dx = -1; dx <= 1; dx++) {
          const px = x + dx;
          const py = y + dy;
          if (!baseWalk(px, py) || DOOR_FACE.has(before.ground[py][px])) continue;
          restoreCell(map, before, px, py);
          map.solid[py][px] = 0;
          if (map.scenery?.[py]) map.scenery[py][px] = 0;
        }
      }
      cursor = prev.get(`${x},${y}`);
    }
  }
}

function markHoldSafe(map, spec) {
  if (!map.safe) return;
  for (const [x0, y0, x1, y1] of spec.boxes) {
    for (let y = y0; y <= y1; y++) {
      for (let x = x0; x <= x1; x++) {
        if (!inMap(map, x, y) || map.solid[y][x] || WET.has(map.ground[y][x])) continue;
        if (isWallTile(map.ground[y][x]) || isDrumTile(map.ground[y][x])) continue;
        map.safe[y][x] = 1;
      }
    }
  }
}

function restoreHouseMass(map, before) {
  for (let y = 1; y < map.ground.length - 1; y++) {
    for (let x = 1; x < map.ground[0].length - 1; x++) {
      if (!before.solid[y][x]) continue;
      if (curtainMass(map.ground[y][x]) || isDrumTile(map.ground[y][x])) continue;
      const building = isBuildingTile(before.ground[y][x]) || before.ground[y][x] === T.RUNE || before.ground[y][x] === T.CHIMNEY || before.ground[y][x] === T.BANNER;
      if (!building) continue;
      const occupied = map.objects.some((obj) => {
        if (!['door', 'npc', 'spawn', 'bind'].includes(obj.kind)) return false;
        const { tx, ty } = tileOf(obj);
        return tx === x && ty === y;
      });
      if (occupied) continue;
      restoreCell(map, before, x, y);
      map.solid[y][x] = 1;
    }
  }
}

function restoreNamedHallMass(map, before) {
  for (const obj of map.objects) {
    if (obj.kind !== 'door') continue;
    const { tx, ty } = tileOf(obj);
    for (let dy = -5; dy <= 1; dy++) {
      for (let dx = -4; dx <= 4; dx++) {
        const x = tx + dx;
        const y = ty + dy;
        if (!inMap(map, x, y)) continue;
        if (!isBuildingTile(before.ground[y][x])) continue;
        if (isDrumTile(map.ground[y][x])) continue;
        restoreCell(map, before, x, y);
        map.solid[y][x] = before.solid[y][x];
      }
    }
  }
}

function restorePlayable(map, before, spec) {
  restoreHouseMass(map, before);
  restoreDoorsAndHomes(map, before);
  restoreWildSolids(map, before, spec.boxes);
  restoreTrunks(map);
  carveHomeCorridors(map, before);
  restoreDoorsAndHomes(map, before);
  restoreSafeYards(map, before);
  restoreHomeStreets(map, before);
  restoreTrunks(map);
  carveHomeCorridors(map, before);
  restoreDoorsAndHomes(map, before);
  restoreSafeYards(map, before);
  markHoldSafe(map, spec);
  restoreMobs(map, before);
  for (let y = 1; y < map.ground.length - 1; y++) {
    for (let x = 1; x < map.ground[0].length - 1; x++) {
      const tile = map.ground[y][x];
      if (tile < 250 || tile > 405 || map.solid[y][x]) continue;
      const occupied = map.objects.some((obj) => {
        if (!['door', 'npc', 'spawn', 'bind'].includes(obj.kind)) return false;
        const { tx, ty } = tileOf(obj);
        return tx === x && ty === y;
      });
      if (!occupied) map.solid[y][x] = 1;
    }
  }
  for (let y = 1; y < map.ground.length - 1; y++) {
    for (let x = 1; x < map.ground[0].length - 1; x++) {
      if (!before.safe?.[y]?.[x] || map.solid[y][x]) continue;
      if (map.ground[y][x] >= 250 && map.ground[y][x] <= 405) continue;
      map.safe[y][x] = 1;
    }
  }
  sealLoosePockets(map, before);
}

function releaseWildCollision(map) {
  const blockedProp = new Set();
  for (const obj of map.objects) {
    if (obj.kind !== 'prop' || obj.block === false) continue;
    const { tx, ty } = tileOf(obj);
    blockedProp.add(`${tx},${ty}`);
  }
  for (let y = 1; y < map.ground.length - 1; y++) {
    for (let x = 1; x < map.ground[0].length - 1; x++) {
      if (map.safe?.[y]?.[x]) continue;
      if (!map.solid[y][x] || WET.has(map.ground[y][x])) continue;
      const tile = map.ground[y][x];
      const openGround = tile === T.GRASS || tile === T.GRASS_B || tile === T.PATH || tile === T.PATH_B
        || tile === T.SNOW || tile === T.SNOW_B || tile === T.SNOW_C || tile === T.MUD
        || tile === T.ROCK_GROUND || tile === T.COBBLE || tile === T.STEP || tile === T.WHITE
        || tile === T.PINE_GROUND;
      if (!openGround) continue;
      if (curtainMass(tile) || isWallTile(tile) || isDrumTile(tile) || DOOR_FACE.has(tile) || isHouseTile(tile)) continue;
      if (map.scenery?.[y]?.[x]) continue;
      if (blockedProp.has(`${x},${y}`)) continue;
      map.solid[y][x] = 0;
    }
  }
}

function sealLoosePocketsAfter(map) {
  const w = map.ground[0].length;
  const h = map.ground.length;
  const seen = new Uint8Array(w * h);
  const queue = [];
  const walk = (x, y) => inMap(map, x, y) && !map.solid[y][x] && !WET.has(map.ground[y][x]);
  const push = (x, y) => {
    if (!walk(x, y)) return;
    const i = y * w + x;
    if (seen[i]) return;
    seen[i] = 1;
    queue.push([x, y]);
  };
  for (const obj of map.objects) {
    if (!['door', 'spawn', 'bind'].includes(obj.kind)) continue;
    const { tx, ty } = tileOf(obj);
    push(tx, ty);
  }
  for (let i = 0; i < queue.length; i++) {
    const [x, y] = queue[i];
    push(x + 1, y);
    push(x - 1, y);
    push(x, y + 1);
    push(x, y - 1);
  }
  const visited = new Uint8Array(w * h);
  for (let y = 1; y < h - 1; y++) {
    for (let x = 1; x < w - 1; x++) {
      if (!walk(x, y) || seen[y * w + x] || visited[y * w + x]) continue;
      const cells = [];
      const stack = [[x, y]];
      visited[y * w + x] = 1;
      while (stack.length) {
        const [cx, cy] = stack.pop();
        cells.push([cx, cy]);
        for (const [nx, ny] of [[cx + 1, cy], [cx - 1, cy], [cx, cy + 1], [cx, cy - 1]]) {
          if (!walk(nx, ny) || seen[ny * w + nx] || visited[ny * w + nx]) continue;
          visited[ny * w + nx] = 1;
          stack.push([nx, ny]);
        }
      }
      if (cells.length > 8) continue;
      for (const [cx, cy] of cells) map.solid[cy][cx] = 1;
    }
  }
}

function sealUnreachable(map) {
  const w = map.ground[0].length;
  const h = map.ground.length;
  const seen = new Uint8Array(w * h);
  const queue = [];
  const walk = (x, y) => inMap(map, x, y) && !map.solid[y][x] && !WET.has(map.ground[y][x]);
  const push = (x, y) => {
    if (!walk(x, y)) return;
    const i = y * w + x;
    if (seen[i]) return;
    seen[i] = 1;
    queue.push([x, y]);
  };
  const occupied = new Set();
  for (const obj of map.objects) {
    if (!['door', 'spawn', 'bind', 'npc'].includes(obj.kind)) continue;
    const { tx, ty } = tileOf(obj);
    occupied.add(`${tx},${ty}`);
    push(tx, ty);
  }
  for (let i = 0; i < queue.length; i++) {
    const [x, y] = queue[i];
    push(x + 1, y);
    push(x - 1, y);
    push(x, y + 1);
    push(x, y - 1);
  }
  for (let y = 1; y < h - 1; y++) {
    for (let x = 1; x < w - 1; x++) {
      if (!walk(x, y) || seen[y * w + x] || occupied.has(`${x},${y}`)) continue;
      // Only close unreachable pockets inside the hold. Sealing the wilds here
      // left whole approach roads solid after the curtain was rebuilt.
      if (!map.safe?.[y]?.[x]) continue;
      map.solid[y][x] = 1;
    }
  }
}

function nudgeMobs(map) {
  for (const obj of map.objects) {
    if (obj.kind !== 'mob') continue;
    const { tx, ty } = tileOf(obj);
    if (inMap(map, tx, ty) && !map.solid[ty][tx] && !map.safe?.[ty]?.[tx]) continue;
    let placed = false;
    for (let r = 1; r <= 8 && !placed; r++) {
      for (let dy = -r; dy <= r && !placed; dy++) {
        for (let dx = -r; dx <= r && !placed; dx++) {
          const x = tx + dx;
          const y = ty + dy;
          if (!inMap(map, x, y) || map.solid[y][x] || map.safe?.[y]?.[x] || WET.has(map.ground[y][x])) continue;
          const p = feet(x, y);
          obj.x = p.x;
          obj.y = p.y;
          placed = true;
        }
      }
    }
  }
}

function openGateRoad(map, entry, cityWalls) {
  const [x0, y0, x1, y1] = entry.box;
  for (const key of entry.gates) {
    const [gx, gy] = key.split(',').map(Number);
    const horiz = gy === y0 || gy === y1;
    const cells = horiz ? [[gx, gy - 1], [gx, gy], [gx, gy + 1]] : [[gx - 1, gy], [gx, gy], [gx + 1, gy]];
    for (const [x, y] of cells) {
      if (!inMap(map, x, y) || WET.has(map.ground[y][x])) continue;
      if (isDrumTile(map.ground[y][x])) continue;
      const tile = map.ground[y][x];
      const wallish = cityWalls.has(`${x},${y}`) || (tile >= 250 && tile <= 288) || tile === T.STONE || tile === T.PALISADE || tile === T.GATE;
      if (!wallish) continue;
      cityWalls.delete(`${x},${y}`);
      map.solid[y][x] = 0;
      if (map.safe?.[y] && x > x0 && x < x1 && y > y0 && y < y1) map.safe[y][x] = 1;
      if (!PATHS.has(map.ground[y][x])) map.ground[y][x] = T.PATH;
    }
  }
}

function clearGateCell(map, x, y, cityWalls) {
  if (!inMap(map, x, y) || WET.has(map.ground[y][x])) return false;
  if (DOOR_FACE.has(map.ground[y][x]) || isHouseTile(map.ground[y][x])) return false;
  cityWalls?.delete(`${x},${y}`);
  map.solid[y][x] = 0;
  if (!PATHS.has(map.ground[y][x]) && map.ground[y][x] !== T.STEP && map.ground[y][x] !== T.COBBLE) {
    map.ground[y][x] = T.PATH;
  }
  if (isWallTile(map.ground[y][x]) || isDrumTile(map.ground[y][x])) map.ground[y][x] = T.PATH;
  if (map.scenery?.[y]) map.scenery[y][x] = 0;
  return true;
}

function walkableAt(map, x, y) {
  return inMap(map, x, y) && !map.solid[y][x] && !WET.has(map.ground[y][x]);
}

function walkFlood(map, starts) {
  const seen = new Set();
  const queue = [];
  for (const [x, y] of starts) {
    if (!walkableAt(map, x, y)) continue;
    const key = `${x},${y}`;
    if (seen.has(key)) continue;
    seen.add(key);
    queue.push([x, y]);
  }
  for (let i = 0; i < queue.length; i++) {
    const [x, y] = queue[i];
    for (const [nx, ny] of [[x + 1, y], [x - 1, y], [x, y + 1], [x, y - 1]]) {
      const key = `${nx},${ny}`;
      if (seen.has(key) || !walkableAt(map, nx, ny)) continue;
      seen.add(key);
      queue.push([nx, ny]);
    }
  }
  return seen;
}

function nearestWalkable(map, sx, sy) {
  for (let r = 0; r < 24; r++) {
    for (let dy = -r; dy <= r; dy++) {
      for (let dx = -r; dx <= r; dx++) {
        if (walkableAt(map, sx + dx, sy + dy)) return [sx + dx, sy + dy];
      }
    }
  }
  return null;
}

function wildernessStarts(map) {
  const starts = [];
  const w = map.ground[0].length;
  const h = map.ground.length;
  for (const [x, y] of [[2, 2], [w - 3, 2], [2, h - 3], [w - 3, h - 3], [Math.floor(w / 2), 2], [2, Math.floor(h / 2)]]) {
    const open = nearestWalkable(map, x, y);
    if (open) starts.push(open);
  }
  return starts;
}

function cityReached(map, box) {
  const outside = walkFlood(map, wildernessStarts(map));
  const cx = Math.floor((box[0] + box[2]) / 2);
  const cy = Math.floor((box[1] + box[3]) / 2);
  for (let radius = 0; radius < 16; radius++) {
    for (let dy = -radius; dy <= radius; dy++) {
      for (let dx = -radius; dx <= radius; dx++) {
        const x = cx + dx;
        const y = cy + dy;
        if (x < box[0] || y < box[1] || x > box[2] || y > box[3]) continue;
        if (walkableAt(map, x, y) && outside.has(`${x},${y}`)) return true;
      }
    }
  }
  return false;
}

function punchApproach(map, entry, cityWalls, gx, gy, ox, oy) {
  const horiz = oy !== 0;
  let best = null;
  for (let shift = -4; shift <= 4; shift++) {
    const ax = horiz ? gx + shift : gx;
    const ay = horiz ? gy : gy + shift;
    let drums = 0;
    let walls = 0;
    let paths = 0;
    for (let step = -22; step <= 22; step++) {
      const x = ax + (horiz ? 0 : ox * step);
      const y = ay + (horiz ? oy * step : 0);
      if (!inMap(map, x, y)) continue;
      if (isDrumTile(map.ground[y][x])) drums += 1;
      else if (isWallTile(map.ground[y][x]) || cityWalls?.has(`${x},${y}`)) walls += 1;
      if (PATHS.has(map.ground[y][x]) || map.ground[y][x] === T.STEP || map.ground[y][x] === T.COBBLE) paths += 1;
    }
    const score = (walls === 0 ? 400 : 0) + drums * 10 - paths + Math.abs(shift) * 2;
    if (!best || score < best.score) best = { ax, ay, score };
  }
  if (!best) return;
  const px = horiz ? 1 : 0;
  const py = horiz ? 0 : 1;
  for (let lane = 0; lane <= 1; lane++) {
    for (let step = -22; step <= 22; step++) {
      const x = best.ax + (horiz ? 0 : ox * step) + px * lane;
      const y = best.ay + (horiz ? oy * step : 0) + py * lane;
      if (!inMap(map, x, y)) continue;
      const tile = map.ground[y][x];
      if (isWallTile(tile) || isDrumTile(tile) || cityWalls?.has(`${x},${y}`)) {
        if (DOOR_FACE.has(tile) || isHouseTile(tile)) continue;
        clearGateCell(map, x, y, cityWalls);
      } else if (!DOOR_FACE.has(tile) && !isHouseTile(tile) && (PATHS.has(tile) || tile === T.STEP || tile === T.COBBLE || !map.solid[y][x])) {
        map.solid[y][x] = 0;
        if (!PATHS.has(tile) && tile !== T.STEP && tile !== T.COBBLE && Math.abs(step) <= 8) map.ground[y][x] = T.PATH;
      }
    }
  }
}

function carveCityCut(map, box, cityWalls) {
  const outside = walkFlood(map, wildernessStarts(map));
  const cx = Math.floor((box[0] + box[2]) / 2);
  const cy = Math.floor((box[1] + box[3]) / 2);
  const goal = nearestWalkable(map, cx, cy);
  if (!goal || outside.has(`${goal[0]},${goal[1]}`)) return;
  const w = map.ground[0].length;
  const prev = new Map();
  const queue = [];
  for (const key of outside) {
    queue.push(key);
    prev.set(key, null);
  }
  let found = null;
  for (let i = 0; i < queue.length && !found; i++) {
    const [x, y] = queue[i].split(',').map(Number);
    for (const [nx, ny] of [[x + 1, y], [x - 1, y], [x, y + 1], [x, y - 1]]) {
      if (!inMap(map, nx, ny) || WET.has(map.ground[ny][nx])) continue;
      if (DOOR_FACE.has(map.ground[ny][nx]) || isHouseTile(map.ground[ny][nx])) continue;
      const key = `${nx},${ny}`;
      if (prev.has(key)) continue;
      prev.set(key, `${x},${y}`);
      queue.push(key);
      if (nx === goal[0] && ny === goal[1]) found = key;
    }
  }
  if (!found) return;
  let cursor = found;
  while (cursor) {
    const [x, y] = cursor.split(',').map(Number);
    if (isWallTile(map.ground[y][x]) || isDrumTile(map.ground[y][x]) || map.solid[y][x]) {
      clearGateCell(map, x, y, cityWalls);
      clearGateCell(map, x + 1, y, cityWalls);
    }
    cursor = prev.get(cursor);
  }
}

function reopenApproachRoads(map, rings, cityWalls) {
  for (const entry of rings) {
    const [x0, y0, x1, y1] = entry.box;
    const sides = [
      { tiles: [], ox: 0, oy: -1, edge: y0, horiz: true },
      { tiles: [], ox: 0, oy: 1, edge: y1, horiz: true },
      { tiles: [], ox: -1, oy: 0, edge: x0, horiz: false },
      { tiles: [], ox: 1, oy: 0, edge: x1, horiz: false },
    ];
    for (const key of entry.gates) {
      const [gx, gy] = key.split(',').map(Number);
      if (gy === y0) sides[0].tiles.push(gx);
      else if (gy === y1) sides[1].tiles.push(gx);
      else if (gx === x0) sides[2].tiles.push(gy);
      else if (gx === x1) sides[3].tiles.push(gy);
    }
    for (const side of sides) {
      if (!side.tiles.length) continue;
      side.tiles.sort((a, b) => a - b);
      const mid = side.tiles[Math.floor(side.tiles.length / 2)];
      const gx = side.horiz ? mid : side.edge;
      const gy = side.horiz ? side.edge : mid;
      punchApproach(map, entry, cityWalls, gx, gy, side.ox, side.oy);
    }
    if (!cityReached(map, entry.box)) carveCityCut(map, entry.box, cityWalls);
  }
}

function thickenCurtain(map, entry, hard, cityWalls) {
  const curtain = cityTiles(entry.culture).curtain;
  const [x0, y0, x1, y1] = entry.box;
  const cx = (x0 + x1) / 2;
  const cy = (y0 + y1) / 2;
  const extras = [];
  const consider = (x, y) => {
    if (!inMap(map, x, y) || cityWalls.has(`${x},${y}`)) return;
    if (entry.gates.has(`${x},${y}`) || hard.has(`${x},${y}`)) return;
    if (WET.has(map.ground[y][x]) || DOOR_FACE.has(map.ground[y][x])) return;
    if (isDrumTile(map.ground[y][x])) return;
    extras.push([x, y]);
  };
  for (const key of [...cityWalls]) {
    const [x, y] = key.split(',').map(Number);
    if (!inMap(map, x, y) || isDrumTile(map.ground[y][x])) continue;
    const dx = cx - x;
    const dy = cy - y;
    if (Math.abs(dy) >= Math.abs(dx)) {
      consider(x, y + Math.sign(dy || 1));
    } else {
      consider(x + Math.sign(dx || 1), y);
    }
  }
  // Fill stair elbows so a jog reads as a solid wall instead of a broken diagonal.
  for (const key of [...cityWalls]) {
    const [x, y] = key.split(',').map(Number);
    for (const [ox, oy] of [[1, 1], [1, -1], [-1, 1], [-1, -1]]) {
      if (!cityWalls.has(`${x + ox},${y + oy}`)) continue;
      if (!cityWalls.has(`${x + ox},${y}`) && !cityWalls.has(`${x},${y + oy}`)) {
        consider(x + ox, y);
      }
    }
  }
  for (const [x, y] of extras) paintCurtainTile(map, x, y, curtain, cityWalls);
}

function joinDrums(map, entry, hard, cityWalls) {
  const curtain = cityTiles(entry.culture).curtain;
  const [bx0, by0, bx1, by1] = entry.box;
  const drums = [];
  for (let y = Math.max(1, by0 - 36); y <= Math.min(map.ground.length - 2, by1 + 36); y++) {
    for (let x = Math.max(1, bx0 - 36); x <= Math.min(map.ground[0].length - 2, bx1 + 36); x++) {
      if (isDrumTile(map.ground[y][x])) drums.push([x, y]);
    }
  }
  const paintJoin = (x, y) => {
    if (!inMap(map, x, y) || WET.has(map.ground[y][x])) return false;
    if (entry.gates.has(`${x},${y}`) || hard.has(`${x},${y}`)) return false;
    if (DOOR_FACE.has(map.ground[y][x]) || isDrumTile(map.ground[y][x])) return false;
    paintCurtainTile(map, x, y, curtain, cityWalls);
    return true;
  };
  for (const [x, y] of drums) {
    cityWalls.add(`${x},${y}`);
    map.solid[y][x] = 1;
    for (const [nx, ny] of [[x + 1, y], [x - 1, y], [x, y + 1], [x, y - 1]]) {
      if (cityWalls.has(`${nx},${ny}`) || isDrumTile(map.ground[ny]?.[nx])) continue;
      const nearCurtain = [[nx + 1, ny], [nx - 1, ny], [nx, ny + 1], [nx, ny - 1]]
        .some(([ax, ay]) => cityWalls.has(`${ax},${ay}`) && !isDrumTile(map.ground[ay]?.[ax]));
      if (nearCurtain) paintJoin(nx, ny);
    }
  }
  for (const [x, y] of drums) {
    const touches = [[x + 1, y], [x - 1, y], [x, y + 1], [x, y - 1]]
      .some(([nx, ny]) => cityWalls.has(`${nx},${ny}`) && !isDrumTile(map.ground[ny]?.[nx]));
    if (touches) continue;
    let best = null;
    for (const key of cityWalls) {
      const [wx, wy] = key.split(',').map(Number);
      if (isDrumTile(map.ground[wy]?.[wx])) continue;
      const dist = Math.abs(wx - x) + Math.abs(wy - y);
      if (dist === 0 || dist > 8) continue;
      if (!best || dist < best.dist) best = { wx, wy, dist };
    }
    if (!best) continue;
    let px = x;
    let py = y;
    while (px !== best.wx) {
      px += Math.sign(best.wx - px);
      if (px === best.wx && py === best.wy) break;
      paintJoin(px, py);
    }
    while (py !== best.wy) {
      py += Math.sign(best.wy - py);
      if (px === best.wx && py === best.wy) break;
      paintJoin(px, py);
    }
  }
}

function sealRings(map, rings, hard, cityWalls) {
  cityWalls.clear();
  for (const entry of rings) {
    const curtain = cityTiles(entry.culture).curtain;
    for (const [x, y] of entry.ring) {
      if (!inMap(map, x, y) || WET.has(map.ground[y][x])) continue;
      if (entry.gates.has(`${x},${y}`)) continue;
      if (hard.has(`${x},${y}`) && !isDrumTile(map.ground[y][x])) continue;
      if (isDrumTile(map.ground[y][x])) {
        cityWalls.add(`${x},${y}`);
        map.solid[y][x] = 1;
        continue;
      }
      paintCurtainTile(map, x, y, curtain, cityWalls);
    }
    thickenCurtain(map, entry, hard, cityWalls);
    joinDrums(map, entry, hard, cityWalls);
    mendCurtain(map, entry.culture, cityWalls, hard);
    sealDrumRing(map, entry, hard, cityWalls);
    openGateRoad(map, entry, cityWalls);
    joinDrums(map, entry, hard, cityWalls);
    mendCurtain(map, entry.culture, cityWalls, hard);
    sealDrumRing(map, entry, hard, cityWalls);
    joinDrums(map, entry, hard, cityWalls);
    mendCurtain(map, entry.culture, cityWalls, hard);
    trimDrumPads(map, entry, cityWalls, entry.floor);
    joinDrums(map, entry, hard, cityWalls);
    mendCurtain(map, entry.culture, cityWalls, hard);
    trimDrumPads(map, entry, cityWalls, entry.floor);
    closeCurtainLeaks(map, entry, hard, cityWalls);
  }
}

function trimDrumPads(map, entry, cityWalls, floor) {
  const [bx0, by0, bx1, by1] = entry.box;
  const drums = [];
  for (let y = Math.max(1, by0 - 36); y <= Math.min(map.ground.length - 2, by1 + 36); y++) {
    for (let x = Math.max(1, bx0 - 36); x <= Math.min(map.ground[0].length - 2, bx1 + 36); x++) {
      if (isDrumTile(map.ground[y][x])) drums.push([x, y]);
    }
  }
  const drumSet = new Set(drums.map(([x, y]) => `${x},${y}`));
  for (const [x, y] of drums) {
    for (let dy = -2; dy <= 2; dy++) {
      for (let dx = -2; dx <= 2; dx++) {
        const nx = x + dx;
        const ny = y + dy;
        if (!inMap(map, nx, ny) || drumSet.has(`${nx},${ny}`)) continue;
        if (!cityWalls.has(`${nx},${ny}`) || isDrumTile(map.ground[ny][nx])) continue;
        const wallNeighbors = [[1, 0], [-1, 0], [0, 1], [0, -1]].filter(([ox, oy]) => {
          const ax = nx + ox;
          const ay = ny + oy;
          return cityWalls.has(`${ax},${ay}`) && !drumSet.has(`${ax},${ay}`);
        }).length;
        const drumNeighbors = [[1, 0], [-1, 0], [0, 1], [0, -1], [1, 1], [1, -1], [-1, 1], [-1, -1]]
          .filter(([ox, oy]) => drumSet.has(`${nx + ox},${ny + oy}`)).length;
        // A pad tile hugs the drum and does not continue the curtain run.
        if (drumNeighbors >= 1 && wallNeighbors <= 1) {
          cityWalls.delete(`${nx},${ny}`);
          map.ground[ny][nx] = floor;
          map.solid[ny][nx] = 0;
          if (map.safe?.[ny]) map.safe[ny][nx] = 1;
        }
      }
    }
  }
}

function sealDrumRing(map, entry, hard, cityWalls) {
  const curtain = cityTiles(entry.culture).curtain;
  const [bx0, by0, bx1, by1] = entry.box;
  for (let y = Math.max(1, by0 - 36); y <= Math.min(map.ground.length - 2, by1 + 36); y++) {
    for (let x = Math.max(1, bx0 - 36); x <= Math.min(map.ground[0].length - 2, bx1 + 36); x++) {
      if (!isDrumTile(map.ground[y][x])) continue;
      for (let dy = -1; dy <= 1; dy++) {
        for (let dx = -1; dx <= 1; dx++) {
          if (!dx && !dy) continue;
          const nx = x + dx;
          const ny = y + dy;
          if (!inMap(map, nx, ny) || WET.has(map.ground[ny][nx])) continue;
          if (entry.gates.has(`${nx},${ny}`) || hard.has(`${nx},${ny}`)) continue;
          if (DOOR_FACE.has(map.ground[ny][nx]) || isDrumTile(map.ground[ny][nx])) continue;
          if (PATHS.has(map.ground[ny][nx]) && !isWallTile(map.ground[ny][nx])) continue;
          if (map.solid[ny][nx] && !isWallTile(map.ground[ny][nx])) continue;
          if (isWallTile(map.ground[ny][nx])) {
            cityWalls.add(`${nx},${ny}`);
            continue;
          }
          // Join the drum to a nearby curtain. Do not wrap the tower in a square pad.
          const joinsCurtain = [[nx + 1, ny], [nx - 1, ny], [nx, ny + 1], [nx, ny - 1]]
            .some(([ax, ay]) => inMap(map, ax, ay) && cityWalls.has(`${ax},${ay}`) && !isDrumTile(map.ground[ay][ax]));
          if (!joinsCurtain) continue;
          paintCurtainTile(map, nx, ny, curtain, cityWalls);
        }
      }
    }
  }
}

function nearCityBox(boxes, x, y, pad = 40) {
  return boxes.some(([x0, y0, x1, y1]) => x >= x0 - pad && x <= x1 + pad && y >= y0 - pad && y <= y1 + pad);
}

function clearCurtainMass(map, boxes, spec, cityWalls) {
  const yard = yardTile(spec);
  for (let y = 1; y < map.ground.length - 1; y++) {
    for (let x = 1; x < map.ground[0].length - 1; x++) {
      if (!nearCityBox(boxes, x, y, 44)) continue;
      const tile = map.ground[y][x];
      if (isDrumTile(tile)) {
        cityWalls.add(`${x},${y}`);
        map.solid[y][x] = 1;
        continue;
      }
      if (!isWallTile(tile) && !(tile >= 250 && tile <= 288)) continue;
      if (DOOR_FACE.has(tile) || isHouseTile(tile)) continue;
      cityWalls.delete(`${x},${y}`);
      map.ground[y][x] = yard;
      map.solid[y][x] = 0;
      if (map.safe?.[y]) map.safe[y][x] = 1;
      if (map.scenery?.[y]) map.scenery[y][x] = 0;
    }
  }
}

function paintRingCurtain(map, entry, cityWalls) {
  const curtain = cityTiles(entry.culture).curtain;
  const [x0, y0, x1, y1] = entry.box;
  const cx = (x0 + x1) / 2;
  const cy = (y0 + y1) / 2;
  for (const [x, y] of entry.ring) {
    if (!inMap(map, x, y) || entry.gates.has(`${x},${y}`)) continue;
    if (isDrumTile(map.ground[y][x])) {
      cityWalls.add(`${x},${y}`);
      continue;
    }
    paintCurtainTile(map, x, y, curtain, cityWalls);
    const dx = cx - x;
    const dy = cy - y;
    const ix = Math.abs(dx) >= Math.abs(dy) ? x + Math.sign(dx || 1) : x;
    const iy = Math.abs(dy) > Math.abs(dx) ? y + Math.sign(dy || 1) : y;
    if (!inMap(map, ix, iy) || entry.gates.has(`${ix},${iy}`)) continue;
    if (isDrumTile(map.ground[iy][ix])) continue;
    paintCurtainTile(map, ix, iy, curtain, cityWalls);
  }
}

function joinDrumCluster(map, entry, cityWalls) {
  const curtain = cityTiles(entry.culture).curtain;
  const [bx0, by0, bx1, by1] = entry.box;
  const drums = [];
  for (let y = Math.max(1, by0 - 36); y <= Math.min(map.ground.length - 2, by1 + 36); y++) {
    for (let x = Math.max(1, bx0 - 36); x <= Math.min(map.ground[0].length - 2, bx1 + 36); x++) {
      if (isDrumTile(map.ground[y][x])) drums.push([x, y]);
    }
  }
  for (const [x, y] of drums) {
    cityWalls.add(`${x},${y}`);
    map.solid[y][x] = 1;
    const touches = [[x + 1, y], [x - 1, y], [x, y + 1], [x, y - 1]]
      .some(([nx, ny]) => inMap(map, nx, ny) && (cityWalls.has(`${nx},${ny}`) || isWallTile(map.ground[ny][nx]) || isDrumTile(map.ground[ny][nx])));
    if (touches) continue;
    let best = null;
    for (const key of cityWalls) {
      const [wx, wy] = key.split(',').map(Number);
      if (isDrumTile(map.ground[wy]?.[wx])) continue;
      const dist = Math.abs(wx - x) + Math.abs(wy - y);
      if (dist === 0 || dist > 7) continue;
      if (!best || dist < best.dist) best = { wx, wy, dist };
    }
    if (!best) continue;
    let px = x;
    let py = y;
    while (px !== best.wx) {
      px += Math.sign(best.wx - px);
      if (px === best.wx && py === best.wy) break;
      paintCurtainTile(map, px, py, curtain, cityWalls);
    }
    while (py !== best.wy) {
      py += Math.sign(best.wy - py);
      if (px === best.wx && py === best.wy) break;
      paintCurtainTile(map, px, py, curtain, cityWalls);
    }
  }
}

function curtainMass(tile) {
  return tile >= 250 && tile <= 405;
}

function drumCenters(map, box) {
  const [x0, y0, x1, y1] = box;
  const centers = [];
  const seen = new Set();
  for (let y = y0 - 36; y <= y1 + 36; y++) {
    for (let x = x0 - 36; x <= x1 + 36; x++) {
      if (!inMap(map, x, y) || !isDrumTile(map.ground[y][x]) || seen.has(`${x},${y}`)) continue;
      const drum = [];
      // A finished bastion is a 3×3. Record its center so new towers keep their spacing.
      let ox = x;
      let oy = y;
      while (ox > 0 && isDrumTile(map.ground[y][ox - 1])) ox--;
      while (oy > 0 && isDrumTile(map.ground[oy - 1][x])) oy--;
      for (let row = 0; row < 3; row++) {
        for (let col = 0; col < 3; col++) {
          if (inMap(map, ox + col, oy + row) && isDrumTile(map.ground[oy + row][ox + col])) {
            seen.add(`${ox + col},${oy + row}`);
            drum.push(1);
          }
        }
      }
      if (drum.length === 9) centers.push([ox + 1, oy + 1]);
    }
  }
  return centers;
}

function clampCurtainWidth(map, rings, spec, cityWalls) {
  const floor = spec.floor;
  for (const entry of rings) {
    const [x0, y0, x1, y1] = entry.box;
    const walls = [];
    for (let y = y0 - 36; y <= y1 + 36; y++) {
      for (let x = x0 - 36; x <= x1 + 36; x++) {
        if (!inMap(map, x, y)) continue;
        const tile = map.ground[y][x];
        if (!isWallTile(tile) && !isDrumTile(tile)) continue;
        walls.push([x, y]);
      }
    }
    const wallAt = (x, y) => inMap(map, x, y) && (isWallTile(map.ground[y][x]) || isDrumTile(map.ground[y][x]));
    const outer = new Set();
    for (const [x, y] of walls) {
      if (isDrumTile(map.ground[y][x])) {
        outer.add(`${x},${y}`);
        continue;
      }
      if (!wallAt(x, y - 1) || !wallAt(x + 1, y) || !wallAt(x, y + 1) || !wallAt(x - 1, y)) outer.add(`${x},${y}`);
    }
    const keep = new Set(outer);
    for (const [x, y] of entry.ring) keep.add(`${x},${y}`);
    for (const [x, y] of walls) {
      if (keep.has(`${x},${y}`)) continue;
      if (outer.has(`${x},${y - 1}`) || outer.has(`${x + 1},${y}`) || outer.has(`${x},${y + 1}`) || outer.has(`${x - 1},${y}`)) {
        keep.add(`${x},${y}`);
      }
    }
    for (const [x, y] of walls) {
      if (keep.has(`${x},${y}`) || isDrumTile(map.ground[y][x])) continue;
      if (entry.mouths?.has(`${x},${y}`) || entry.gates?.has(`${x},${y}`)) continue;
      map.ground[y][x] = floor;
      map.solid[y][x] = 0;
      cityWalls.delete(`${x},${y}`);
      if (map.safe?.[y]) map.safe[y][x] = 1;
    }
  }
}

function stampRunBastions(map, rings, cityWalls) {
  for (const entry of rings) {
    const tiles = cityTiles(entry.culture);
    const placed = drumCenters(map, entry.box);
    const gates = entry.gates ?? new Set();
    const [x0, y0, x1, y1] = entry.box;
    const spots = [];
    for (const [x, y] of entry.ring) {
      if (nearAnyGate(gates, x, y, 6)) continue;
      spots.push([x, y]);
    }
    let since = 0;
    for (const [x, y] of spots) {
      since += 1;
      if (since < 16) continue;
      if (stampTower(map, x, y, tiles, new Set(), gates, placed, true)) since = 0;
    }
    for (const [cx, cy] of placed) {
      for (let row = -1; row <= 1; row++) {
        for (let col = -1; col <= 1; col++) cityWalls.add(`${cx + col},${cy + row}`);
      }
    }
  }
}

function stampGateBastions(map, rings, cityWalls) {
  for (const entry of rings) {
    const tiles = cityTiles(entry.culture);
    const placed = drumCenters(map, entry.box);
    const gates = entry.gates ?? new Set();
    const mouths = [];
    const [x0, y0, x1, y1] = entry.box;
    for (let y = y0 - 16; y <= y1 + 16; y++) {
      for (let x = x0 - 16; x <= x1 + 16; x++) {
        if (!inMap(map, x, y) || map.solid[y][x]) continue;
        if (!PATHS.has(map.ground[y][x]) && map.ground[y][x] !== T.STEP) continue;
        const wallW = curtainMass(map.ground[y][x - 1] ?? 0);
        const wallE = curtainMass(map.ground[y][x + 1] ?? 0);
        const wallN = curtainMass(map.ground[y - 1]?.[x] ?? 0);
        const wallS = curtainMass(map.ground[y + 1]?.[x] ?? 0);
        const pathN = PATHS.has(map.ground[y - 1]?.[x]) || map.ground[y - 1]?.[x] === T.STEP;
        const pathS = PATHS.has(map.ground[y + 1]?.[x]) || map.ground[y + 1]?.[x] === T.STEP;
        const pathW = PATHS.has(map.ground[y][x - 1]) || map.ground[y][x - 1] === T.STEP;
        const pathE = PATHS.has(map.ground[y][x + 1]) || map.ground[y][x + 1] === T.STEP;
        if ((wallW || wallE) && pathN && pathS) mouths.push({ x, y, horiz: true });
        else if ((wallN || wallS) && pathW && pathE) mouths.push({ x, y, horiz: false });
      }
    }
    const used = new Set();
    for (const mouth of mouths) {
      const key = mouth.horiz ? `h${mouth.y < (y0 + y1) / 2 ? "n" : "s"}` : `v${mouth.x < (x0 + x1) / 2 ? "w" : "e"}`;
      if (used.has(key)) continue;
      used.add(key);
      const mates = mouths.filter((other) => other.horiz === mouth.horiz && (mouth.horiz ? other.y === mouth.y : other.x === mouth.x));
      const along = mates.map((other) => (mouth.horiz ? other.x : other.y));
      const lo = Math.min(...along);
      const hi = Math.max(...along);
      const wallY = (x, y) => {
        for (let dy = -2; dy <= 2; dy++) {
          if (inMap(map, x, y + dy) && curtainMass(map.ground[y + dy][x])) return y + dy;
        }
        return y;
      };
      const wallX = (x, y) => {
        for (let dx = -2; dx <= 2; dx++) {
          if (inMap(map, x + dx, y) && curtainMass(map.ground[y][x + dx])) return x + dx;
        }
        return x;
      };
      if (mouth.horiz) {
        let left = lo - 1;
        while (left > lo - 6 && inMap(map, left, mouth.y) && !curtainMass(map.ground[mouth.y][left]) && !curtainMass(map.ground[wallY(left, mouth.y)][left])) left -= 1;
        let right = hi + 1;
        while (right < hi + 6 && inMap(map, right, mouth.y) && !curtainMass(map.ground[mouth.y][right]) && !curtainMass(map.ground[wallY(right, mouth.y)][right])) right += 1;
        stampTower(map, left - 1, wallY(left, mouth.y), tiles, new Set(), gates, placed, true);
        stampTower(map, right + 1, wallY(right, mouth.y), tiles, new Set(), gates, placed, true);
      } else {
        let top = lo - 1;
        while (top > lo - 6 && inMap(map, mouth.x, top) && !curtainMass(map.ground[top][mouth.x])) top -= 1;
        let bot = hi + 1;
        while (bot < hi + 6 && inMap(map, mouth.x, bot) && !curtainMass(map.ground[bot][mouth.x])) bot += 1;
        stampTower(map, wallX(mouth.x, top), top - 1, tiles, new Set(), gates, placed, true);
        stampTower(map, wallX(mouth.x, bot), bot + 1, tiles, new Set(), gates, placed, true);
      }
    }
    for (const [cx, cy] of placed) {
      for (let row = -1; row <= 1; row++) {
        for (let col = -1; col <= 1; col++) cityWalls.add(`${cx + col},${cy + row}`);
      }
    }
  }
}

function carveRebuiltGate(map, entry, cityWalls) {
  const mouths = entry.mouths ?? (entry.mouths = new Set());
  mouths.clear();
  const [x0, y0, x1, y1] = entry.box;
  const sides = [
    { horiz: true, edge: y0, dir: -1 },
    { horiz: true, edge: y1, dir: 1 },
    { horiz: false, edge: x0, dir: -1 },
    { horiz: false, edge: x1, dir: 1 },
  ];
  const openCell = (x, y) => {
    if (!inMap(map, x, y) || WET.has(map.ground[y][x])) return;
    if (DOOR_FACE.has(map.ground[y][x]) || isHouseTile(map.ground[y][x])) return;
    cityWalls.delete(`${x},${y}`);
    map.solid[y][x] = 0;
    if (map.scenery?.[y]) map.scenery[y][x] = 0;
    if (!PATHS.has(map.ground[y][x]) && map.ground[y][x] !== T.STEP && map.ground[y][x] !== T.COBBLE) map.ground[y][x] = T.PATH;
    mouths.add(`${x},${y}`);
  };
  for (const side of sides) {
    const gates = [...entry.gates]
      .map((key) => key.split(',').map(Number))
      .filter(([gx, gy]) => (side.horiz ? gy === side.edge : gx === side.edge));
    if (!gates.length) continue;
    gates.sort((a, b) => (side.horiz ? a[0] - b[0] : a[1] - b[1]));
    const mid = gates[Math.floor(gates.length / 2)];
    let best = null;
    for (let shift = -6; shift <= 6; shift++) {
      let hit = -1;
      let drums = 0;
      let walls = 0;
      for (let step = 28; step >= -16; step--) {
        const x = side.horiz ? mid[0] + shift : mid[0] + side.dir * step;
        const y = side.horiz ? mid[1] + side.dir * step : mid[1] + shift;
        if (!inMap(map, x, y)) continue;
        if (isDrumTile(map.ground[y][x])) drums += 1;
        if (curtainMass(map.ground[y][x]) || cityWalls.has(`${x},${y}`)) {
          walls += 1;
          if (hit < 0) hit = step;
        }
      }
      if (hit < 0) continue;
      const score = drums * 20 + Math.abs(shift) * 2 + (walls > 6 ? walls : 0);
      if (!best || score < best.score) best = { shift, hit, score };
    }
    if (!best) continue;
    // Open only the curtain band on a two-tile road. A long punch clipped
    // neighboring wall jogs and left dirt holes beside the gate.
    let last = best.hit;
    for (let step = best.hit; step >= best.hit - 8; step--) {
      for (let lane = 0; lane <= 1; lane++) {
        const x = side.horiz ? mid[0] + best.shift + lane : mid[0] + side.dir * step;
        const y = side.horiz ? mid[1] + side.dir * step : mid[1] + best.shift + lane;
        if (!inMap(map, x, y)) continue;
        if (curtainMass(map.ground[y][x]) || cityWalls.has(`${x},${y}`)) last = Math.min(last, step);
      }
    }
    // Punch the whole curtain thickness, plus a walkable tile on each face.
    for (let step = best.hit + 1; step >= last - 2; step--) {
      for (let lane = 0; lane <= 1; lane++) {
        const x = side.horiz ? mid[0] + best.shift + lane : mid[0] + side.dir * step;
        const y = side.horiz ? mid[1] + side.dir * step : mid[1] + best.shift + lane;
        if (!inMap(map, x, y)) continue;
        const tile = map.ground[y][x];
        if (DOOR_FACE.has(tile) || isHouseTile(tile)) continue;
        if (curtainMass(tile) || cityWalls.has(`${x},${y}`) || map.solid[y][x] || (step <= best.hit && step >= last)) openCell(x, y);
        else {
          map.solid[y][x] = 0;
          mouths.add(`${x},${y}`);
        }
      }
    }
    for (let step = 28; step >= -14; step--) {
      for (let lane = 0; lane <= 1; lane++) {
        const x = side.horiz ? mid[0] + best.shift + lane : mid[0] + side.dir * step;
        const y = side.horiz ? mid[1] + side.dir * step : mid[1] + best.shift + lane;
        if (!inMap(map, x, y) || WET.has(map.ground[y][x])) continue;
        if (isDrumTile(map.ground[y][x]) || DOOR_FACE.has(map.ground[y][x]) || isHouseTile(map.ground[y][x])) continue;
        if (isWallTile(map.ground[y][x])) continue;
        map.solid[y][x] = 0;
        const nearMouth = Math.abs(step - best.hit) <= 6;
        if (nearMouth && !PATHS.has(map.ground[y][x]) && map.ground[y][x] !== T.STEP && map.ground[y][x] !== T.COBBLE) {
          map.ground[y][x] = T.PATH;
        }
      }
    }
    // Pull the dirt apron back to a two-tile road beside the curtain.
    const yard = yardTile({ culture: entry.culture });
    for (let step = best.hit + 5; step >= best.hit - 8; step--) {
      for (let lane = -3; lane <= 4; lane++) {
        if (lane === 0 || lane === 1) continue;
        const x = side.horiz ? mid[0] + best.shift + lane : mid[0] + side.dir * step;
        const y = side.horiz ? mid[1] + side.dir * step : mid[1] + best.shift + lane;
        if (!inMap(map, x, y) || WET.has(map.ground[y][x])) continue;
        if (isWallTile(map.ground[y][x]) || isDrumTile(map.ground[y][x])) continue;
        if (DOOR_FACE.has(map.ground[y][x]) || isHouseTile(map.ground[y][x])) continue;
        if (map.ground[y][x] !== T.PATH && map.ground[y][x] !== T.PATH_B) continue;
        if (!nearCurtainTile(map, x, y, 3) && map.safe?.[y]?.[x]) continue;
        map.ground[y][x] = yard;
        map.solid[y][x] = 0;
      }
    }
  }
}

function restoreRingCurtain(map, rings, cityWalls) {
  for (const entry of rings) {
    const curtain = cityTiles(entry.culture).curtain;
    const mouths = entry.mouths ?? new Set();
    for (const [x, y] of entry.ring) {
      if (!inMap(map, x, y) || mouths.has(`${x},${y}`)) continue;
      if (isWallTile(map.ground[y][x]) || isDrumTile(map.ground[y][x])) continue;
      if (WET.has(map.ground[y][x]) || DOOR_FACE.has(map.ground[y][x]) || isHouseTile(map.ground[y][x])) continue;
      paintCurtainTile(map, x, y, curtain, cityWalls);
      const [x0, y0, x1, y1] = entry.box;
      const cx = (x0 + x1) / 2;
      const cy = (y0 + y1) / 2;
      const dx = cx - x;
      const dy = cy - y;
      const ix = Math.abs(dx) >= Math.abs(dy) ? x + Math.sign(dx || 1) : x;
      const iy = Math.abs(dy) > Math.abs(dx) ? y + Math.sign(dy || 1) : y;
      if (!inMap(map, ix, iy) || mouths.has(`${ix},${iy}`)) continue;
      if (isDrumTile(map.ground[iy][ix]) || DOOR_FACE.has(map.ground[iy][ix]) || isHouseTile(map.ground[iy][ix])) continue;
      paintCurtainTile(map, ix, iy, curtain, cityWalls);
    }
  }
}

function spawnTiles(map) {
  const tiles = new Set();
  for (const obj of map.objects) {
    if (!['npc', 'door', 'bind', 'spawn'].includes(obj.kind)) continue;
    const { tx, ty } = tileOf(obj);
    tiles.add(`${tx},${ty}`);
  }
  for (const [tx, ty] of OPENING[map.id] ?? []) tiles.add(`${tx},${ty}`);
  return tiles;
}

function curtainBreach(map, x, y) {
  const near = (dx, dy) => {
    for (let step = 1; step <= 2; step++) {
      const nx = x + dx * step;
      const ny = y + dy * step;
      if (!inMap(map, nx, ny)) return false;
      if (curtainMass(map.ground[ny][nx])) return true;
    }
    return false;
  };
  return (near(-1, 0) && near(1, 0)) || (near(0, -1) && near(0, 1));
}

function sealFalseCurtainGaps(map, rings, cityWalls) {
  const mouths = new Set();
  for (const entry of rings) for (const key of entry.mouths ?? []) mouths.add(key);
  const locked = spawnTiles(map);
  let sealed = 0;
  for (let pass = 0; pass < 6; pass++) {
    let painted = 0;
    for (const entry of rings) {
      const curtain = cityTiles(entry.culture).curtain;
      const [x0, y0, x1, y1] = entry.box;
      for (let y = y0 - 32; y <= y1 + 32; y++) {
        for (let x = x0 - 32; x <= x1 + 32; x++) {
          if (!inMap(map, x, y) || mouths.has(`${x},${y}`) || locked.has(`${x},${y}`)) continue;
          const tile = map.ground[y][x];
          if (curtainMass(tile) || WET.has(tile) || DOOR_FACE.has(tile) || isHouseTile(tile)) continue;
          if (!curtainBreach(map, x, y)) continue;
          if (paintCurtainTile(map, x, y, curtain, cityWalls)) painted += 1;
        }
      }
    }
    sealed += painted;
    if (!painted) break;
  }
  if (process.env.WALLED_CITY_DEBUG && sealed) console.log(map.id, 'sealed curtain breaches', sealed);
}

function sweepBrokenDrums(map) {
  const curtainFor = (tile) => {
    if (tile < 289 || tile > 405) return 250;
    const culture = Math.floor((tile - 289) / 9);
    return 250 + culture * 3;
  };
  const seen = new Set();
  for (let y = 0; y < map.ground.length; y++) {
    for (let x = 0; x < map.ground[y].length; x++) {
      if (!isDrumTile(map.ground[y][x]) || seen.has(`${x},${y}`)) continue;
      const stack = [[x, y]];
      const cells = [];
      seen.add(`${x},${y}`);
      while (stack.length) {
        const [cx, cy] = stack.pop();
        cells.push([cx, cy]);
        for (const [nx, ny] of [[cx + 1, cy], [cx - 1, cy], [cx, cy + 1], [cx, cy - 1]]) {
          const key = `${nx},${ny}`;
          if (seen.has(key) || !inMap(map, nx, ny) || !isDrumTile(map.ground[ny][nx])) continue;
          seen.add(key);
          stack.push([nx, ny]);
        }
      }
      if (cells.length === 9) continue;
      for (const [cx, cy] of cells) {
        map.ground[cy][cx] = curtainFor(map.ground[cy][cx]);
        map.solid[cy][cx] = 1;
      }
    }
  }
}

function dismantleBrokenDrums(map, rings, cityWalls) {
  for (const entry of rings) {
    const curtain = cityTiles(entry.culture).curtain;
    const mouths = entry.mouths ?? new Set();
    const [x0, y0, x1, y1] = entry.box;
    const seen = new Set();
    for (let y = y0 - 36; y <= y1 + 36; y++) {
      for (let x = x0 - 36; x <= x1 + 36; x++) {
        if (!inMap(map, x, y) || !isDrumTile(map.ground[y][x]) || seen.has(`${x},${y}`)) continue;
        const stack = [[x, y]];
        const cells = [];
        seen.add(`${x},${y}`);
        let hitsMouth = false;
        while (stack.length) {
          const [cx, cy] = stack.pop();
          cells.push([cx, cy]);
          if (mouths.has(`${cx},${cy}`)) hitsMouth = true;
          for (const [nx, ny] of [[cx + 1, cy], [cx - 1, cy], [cx, cy + 1], [cx, cy - 1]]) {
            const key = `${nx},${ny}`;
            if (seen.has(key) || !inMap(map, nx, ny) || !isDrumTile(map.ground[ny][nx])) continue;
            seen.add(key);
            stack.push([nx, ny]);
          }
        }
        if (cells.length === 9 && !hitsMouth) continue;
        for (const [cx, cy] of cells) {
          if (mouths.has(`${cx},${cy}`) || !inMap(map, cx, cy)) continue;
          map.ground[cy][cx] = curtain;
          map.solid[cy][cx] = 1;
          if (map.safe?.[cy]) map.safe[cy][cx] = 0;
          cityWalls.add(`${cx},${cy}`);
        }
      }
    }
  }
}

function repairBrokenDrums(map, rings, cityWalls) {
  for (const entry of rings) {
    const drum = cityTiles(entry.culture).drum;
    const [x0, y0, x1, y1] = entry.box;
    const seen = new Set();
    for (let y = y0 - 32; y <= y1 + 32; y++) {
      for (let x = x0 - 32; x <= x1 + 32; x++) {
        if (!inMap(map, x, y) || !isDrumTile(map.ground[y][x]) || seen.has(`${x},${y}`)) continue;
        const index = drum.indexOf(map.ground[y][x]);
        if (index < 0) continue;
        const ox = x - (index % 3);
        const oy = y - Math.floor(index / 3);
        let intact = true;
        for (let row = 0; row < 3; row++) {
          for (let col = 0; col < 3; col++) {
            const tx = ox + col;
            const ty = oy + row;
            seen.add(`${tx},${ty}`);
            if (!inMap(map, tx, ty) || map.ground[ty][tx] !== drum[row * 3 + col]) intact = false;
          }
        }
        if (intact) continue;
        const mouths = entry.mouths ?? new Set();
        let blocksGate = false;
        for (let row = 0; row < 3 && !blocksGate; row++) {
          for (let col = 0; col < 3; col++) {
            const tx = ox + col;
            const ty = oy + row;
            if (!inMap(map, tx, ty)) continue;
            if (mouths.has(`${tx},${ty}`) || PATHS.has(map.ground[ty][tx])) blocksGate = true;
          }
        }
        // A restamped bastion must not sit on a gate road.
        if (blocksGate) {
          const curtain = cityTiles(entry.culture).curtain;
          for (let row = 0; row < 3; row++) {
            for (let col = 0; col < 3; col++) {
              const tx = ox + col;
              const ty = oy + row;
              if (!inMap(map, tx, ty) || !isDrumTile(map.ground[ty][tx])) continue;
              if (mouths.has(`${tx},${ty}`) || PATHS.has(map.ground[ty][tx])) continue;
              paintCurtainTile(map, tx, ty, curtain, cityWalls);
            }
          }
          continue;
        }
        for (let row = 0; row < 3; row++) {
          for (let col = 0; col < 3; col++) {
            const tx = ox + col;
            const ty = oy + row;
            if (!inMap(map, tx, ty) || WET.has(map.ground[ty][tx]) || DOOR_FACE.has(map.ground[ty][tx]) || isHouseTile(map.ground[ty][tx])) continue;
            map.ground[ty][tx] = drum[row * 3 + col];
            map.solid[ty][tx] = 1;
            if (map.safe?.[ty]) map.safe[ty][tx] = 0;
            cityWalls.add(`${tx},${ty}`);
          }
        }
      }
    }
  }
}

function repairCurtainHoles(map, rings, spec, cityWalls) {
  const mouths = new Set();
  for (const entry of rings) for (const key of entry.mouths ?? []) mouths.add(key);
  for (const entry of rings) {
    const curtain = cityTiles(entry.culture).curtain;
    const [x0, y0, x1, y1] = entry.box;
    for (let y = y0 - 28; y <= y1 + 28; y++) {
      for (let x = x0 - 28; x <= x1 + 28; x++) {
        if (!inMap(map, x, y) || mouths.has(`${x},${y}`)) continue;
        if (isWallTile(map.ground[y][x]) || isDrumTile(map.ground[y][x])) continue;
        if (WET.has(map.ground[y][x]) || DOOR_FACE.has(map.ground[y][x]) || isHouseTile(map.ground[y][x])) continue;
        const wall = (nx, ny) => inMap(map, nx, ny) && (isWallTile(map.ground[ny][nx]) || isDrumTile(map.ground[ny][nx]));
        const holeH = wall(x - 1, y) && wall(x + 1, y);
        const holeV = wall(x, y - 1) && wall(x, y + 1);
        if (!holeH && !holeV) continue;
        paintCurtainTile(map, x, y, curtain, cityWalls);
      }
    }
  }
}

function dropLooseWalls(map, boxes, spec, cityWalls) {
  const yard = yardTile(spec);
  const wallAt = (x, y) => inMap(map, x, y) && !isHouseTile(map.ground[y][x]) && (isWallTile(map.ground[y][x]) || isDrumTile(map.ground[y][x]));
  const seen = new Set();
  const clusters = [];
  for (let y = 1; y < map.ground.length - 1; y++) {
    for (let x = 1; x < map.ground[0].length - 1; x++) {
      if (!nearCityBox(boxes, x, y, 44) || !wallAt(x, y) || seen.has(`${x},${y}`)) continue;
      const stack = [[x, y]];
      const cells = [];
      seen.add(`${x},${y}`);
      let drums = 0;
      while (stack.length) {
        const [cx, cy] = stack.pop();
        cells.push([cx, cy]);
        if (isDrumTile(map.ground[cy][cx])) drums += 1;
        for (const [nx, ny] of [[cx + 1, cy], [cx - 1, cy], [cx, cy + 1], [cx, cy - 1]]) {
          const key = `${nx},${ny}`;
          if (seen.has(key) || !wallAt(nx, ny)) continue;
          seen.add(key);
          stack.push([nx, ny]);
        }
      }
      clusters.push({ cells, drums });
    }
  }
  // Thornhaven keeps two separate holds, so every substantial curtain stays.
  for (const cluster of clusters) {
    if (cluster.drums > 0 || cluster.cells.length >= 24) continue;
    for (const [x, y] of cluster.cells) {
      if (isDrumTile(map.ground[y][x])) continue;
      cityWalls.delete(`${x},${y}`);
      map.ground[y][x] = yard;
      map.solid[y][x] = 0;
      if (map.safe?.[y]) map.safe[y][x] = 1;
    }
  }
}

function mouthLeak(map, rings) {
  const mouths = new Set();
  for (const entry of rings) {
    for (const key of entry.mouths ?? []) mouths.add(key);
    for (const key of entry.gates) mouths.add(key);
  }
  const blocked = (x, y) => {
    if (!inMap(map, x, y)) return true;
    if (wallBlocked(map, x, y)) return true;
    if (mouths.has(`${x},${y}`)) return true;
    for (const key of mouths) {
      const [gx, gy] = key.split(',').map(Number);
      if (Math.abs(gx - x) <= 1 && Math.abs(gy - y) <= 1) return true;
    }
    return false;
  };
  const outside = floodFrom(
    map,
    [[1, 1], [map.ground[0].length - 2, 1], [1, map.ground.length - 2], [map.ground[0].length - 2, map.ground.length - 2]],
    blocked,
  );
  return rings.some((entry) => {
    const [x0, y0, x1, y1] = entry.box;
    return outside.has(`${Math.floor((x0 + x1) / 2)},${Math.floor((y0 + y1) / 2)}`);
  });
}

function rebuildCleanCurtain(map, rings, spec, hard, cityWalls) {
  cityWalls.clear();
  clearCurtainMass(map, spec.boxes, spec, cityWalls);
  for (const entry of rings) {
    entry.mouths = new Set();
    paintRingCurtain(map, entry, cityWalls);
  }
  for (const entry of rings) joinDrumCluster(map, entry, cityWalls);
  for (const entry of rings) sealCurtainGaps(map, entry.box, spec, cityWalls);
  for (const entry of rings) entry.mouths = new Set();
  restoreRingCurtain(map, rings, cityWalls);
  for (const entry of rings) carveRebuiltGate(map, entry, cityWalls);
  repairCurtainHoles(map, rings, spec, cityWalls);
  dropLooseWalls(map, spec.boxes, spec, cityWalls);
  if (mouthLeak(map, rings)) {
    for (const entry of rings) {
      const curtain = cityTiles(entry.culture).curtain;
      for (const [x, y] of entry.ring) {
        if (!inMap(map, x, y) || entry.mouths?.has(`${x},${y}`)) continue;
        if (isWallTile(map.ground[y][x]) || isDrumTile(map.ground[y][x])) continue;
        paintCurtainTile(map, x, y, curtain, cityWalls);
      }
      sealCurtainGaps(map, entry.box, spec, cityWalls);
      carveRebuiltGate(map, entry, cityWalls);
    }
    repairCurtainHoles(map, rings, spec, cityWalls);
  }
  for (const entry of rings) {
    if (!cityReached(map, entry.box)) carveRebuiltGate(map, entry, cityWalls);
  }
  dropLooseWalls(map, spec.boxes, spec, cityWalls);
  if (process.env.WALLED_CITY_DEBUG) {
    console.log(map.id, 'rebuilt curtain', cityWalls.size, mouthLeak(map, rings) ? 'LEAK' : 'sealed');
  }
}

export function enlivenWalledCities(maps) {
  const byId = Object.fromEntries(maps.map((map) => [map.id, map]));
  let shaped = 0;
  for (const spec of CITIES) {
    const map = byId[spec.zone];
    if (!map || !spec.boxes.length) continue;
    const before = snapshotMap(map);
    const reserved = reservedSet(map);
    const hard = hardReservedSet(map);
    const cityWalls = new Set();
    const rings = [];
    // Eldenmoor keeps one outer curtain. Nested rings left broken inner walls.
    const wallBoxes = spec.zone === 'eldenmoor' ? [spec.boxes[spec.boxes.length - 1]] : spec.boxes;
    for (const box of wallBoxes) reshapeBox(map, box, spec.culture, spec.floor, reserved, cityWalls, hard, rings);
    scrapCity(map, spec.boxes, spec.floor, reserved, cityWalls);
    sealRings(map, rings, hard, cityWalls);
    scrapCity(map, spec.boxes, spec.floor, reserved, cityWalls);
    dropOrphanWalls(map, spec.boxes, spec.floor, reserved, cityWalls);
    spec.boxes.forEach((box, index) => {
      const nested = spec.boxes.length > 1 && spec.zone === 'eldenmoor';
      const density = nested && index < spec.boxes.length - 1 ? 0.7 : spec.zone === 'thornhaven' && box[1] >= 100 ? 1.35 : 1;
      enlivenBox(map, box, spec, reserved, density);
    });
    keepOpen(map);
    sealRings(map, rings, hard, cityWalls);
    scrapCity(map, spec.boxes, spec.floor, reserved, cityWalls);
    dropOrphanWalls(map, spec.boxes, spec.floor, reserved, cityWalls);
    nudgeMobs(map);
    sealUnreachable(map);
    keepOpen(map);
    sealRings(map, rings, hard, cityWalls);
    dropOrphanWalls(map, spec.boxes, spec.floor, reserved, cityWalls);
    keepOpen(map);
    sealRings(map, rings, hard, cityWalls);
    dropOrphanWalls(map, spec.boxes, spec.floor, reserved, cityWalls);
    keepOpen(map);
    sealRings(map, rings, hard, cityWalls);
    dropOrphanWalls(map, spec.boxes, spec.floor, reserved, cityWalls);
    for (const box of spec.boxes) {
      openInterior(map, box);
      dressBiome(map, box, spec, reserved);
      packSparseHold(map, box, spec, reserved);
      scrapOutsideHouses(map, box, spec);
      furnishCourtyards(map, box, spec, reserved);
      cleanCrumbs(map, box, spec);
    }
    sealUnreachable(map);
    keepOpen(map);
    sealRings(map, rings, hard, cityWalls);
    dropOrphanWalls(map, spec.boxes, spec.floor, reserved, cityWalls);
    for (const box of spec.boxes) {
      sealCurtainGaps(map, box, spec, cityWalls);
      scrapOutsideHouses(map, box, spec);
    }
    reopenApproachRoads(map, rings, cityWalls);
    dropOrphanWalls(map, spec.boxes, spec.floor, reserved, cityWalls);
    keepOpen(map);
    rebuildCleanCurtain(map, rings, spec, hard, cityWalls);
    for (const entry of rings) carveRebuiltGate(map, entry, cityWalls);
    keepOpen(map);
    for (const box of spec.boxes) {
      if (mouthLeak(map, rings) && process.env.WALLED_CITY_DEBUG) console.log(map.id, 'refill despite curtain leak');
      openInterior(map, box);
      paintYards(map, box, spec, reserved);
      dressBiome(map, box, spec, reserved);
      packSparseHold(map, box, spec, reserved);
      scrapOutsideHouses(map, box, spec);
      furnishCourtyards(map, box, spec, reserved);
      furnishCourtyards(map, box, spec, reserved);
    }
    keepOpen(map);
    for (const entry of rings) {
      carveRebuiltGate(map, entry, cityWalls);
      if (!cityReached(map, entry.box)) carveRebuiltGate(map, entry, cityWalls);
    }
    for (const entry of rings) entry.mouths = new Set();
    restoreRingCurtain(map, rings, cityWalls);
    for (const entry of rings) carveRebuiltGate(map, entry, cityWalls);
    for (const entry of rings) {
      if (!cityReached(map, entry.box)) carveRebuiltGate(map, entry, cityWalls);
    }
    repairCurtainHoles(map, rings, spec, cityWalls);
    sealFalseCurtainGaps(map, rings, cityWalls);
    for (const entry of rings) {
      if (!cityReached(map, entry.box)) carveRebuiltGate(map, entry, cityWalls);
    }
    sealFalseCurtainGaps(map, rings, cityWalls);
    fillWallBandHoles(map, rings, cityWalls);
    dropLooseWalls(map, spec.boxes, spec, cityWalls);
    for (const box of spec.boxes) scrapOutsideHouses(map, box, spec);
    clearWallClutter(map);
    keepOpen(map);
    sealFalseCurtainGaps(map, rings, cityWalls);
    for (const entry of rings) carveRebuiltGate(map, entry, cityWalls);
    sealFalseCurtainGaps(map, rings, cityWalls);
    repairBrokenDrums(map, rings, cityWalls);
    for (const entry of rings) carveRebuiltGate(map, entry, cityWalls);
    dismantleBrokenDrums(map, rings, cityWalls);
    sealFalseCurtainGaps(map, rings, cityWalls);
    for (const entry of rings) {
      if (!cityReached(map, entry.box)) {
        carveRebuiltGate(map, entry, cityWalls);
        dismantleBrokenDrums(map, rings, cityWalls);
        sealFalseCurtainGaps(map, rings, cityWalls);
      }
    }
    dismantleBrokenDrums(map, rings, cityWalls);
    releaseWildCollision(map);
    restorePlayable(map, before, spec);
    dismantleBrokenDrums(map, rings, cityWalls);
    restorePlayable(map, before, spec);
    scrubBrokenHouses(map, before, spec);
    pruneGeneratedProps(map, before);
    alignGateRoads(map, rings, spec);
    restorePlayable(map, before, spec);
    alignGateRoads(map, rings, spec);
    restoreHouseMass(map, before);
    restoreDoorsAndHomes(map, before);
    restoreNamedHallMass(map, before);
    raiseShortHouses(map, spec);
    scrubBrokenHouses(map, before, spec);
    repairBrokenDrums(map, rings, cityWalls);
    dismantleBrokenDrums(map, rings, cityWalls);
    restoreMobs(map, before);
    pruneGeneratedProps(map, before);
    for (const box of spec.boxes) dressHoldProps(map, box, spec, reserved);
    markHoldSafe(map, spec);
    restoreSafeYards(map, before);
    sealUnreachable(map);
    keepOpen(map);
    clampCurtainWidth(map, rings, spec, cityWalls);
    stampGateBastions(map, rings, cityWalls);
    stampRunBastions(map, rings, cityWalls);
    for (const entry of rings) carveRebuiltGate(map, entry, cityWalls);
    alignGateRoads(map, rings, spec);
    clampCurtainWidth(map, rings, spec, cityWalls);
    repairBrokenDrums(map, rings, cityWalls);
    dismantleBrokenDrums(map, rings, cityWalls);
    for (let y = 0; y < map.ground.length; y++) {
      for (let x = 0; x < map.ground[y].length; x++) {
        const kind = map.scenery?.[y]?.[x] ?? 0;
        if (kind > 0 && kind <= 9) map.solid[y][x] = 1;
      }
    }
    sealUnreachable(map);
    keepOpen(map);
    markHoldSafe(map, spec);
    shaped += spec.boxes.length;
  }
  clearLandings(maps);
  for (const spec of CITIES) {
    const map = byId[spec.zone];
    if (!map) continue;
    markHoldSafe(map, spec);
    sealLoosePocketsAfter(map);
    keepOpen(map);
    sweepBrokenDrums(map);
    markHoldSafe(map, spec);
  }
  console.log(`walled cities reshaped ${shaped}`);
}

export { CITIES };
