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
  { zone: 'veilspire', culture: 'mistbrune', style: 'mistbrune', floor: T.PATH, boxes: [[88, 40, 168, 112]] },
  { zone: 'bramblebrook', culture: 'halfling', style: 'halfling', floor: T.PATH, boxes: [[96, 56, 168, 124]] },
  { zone: 'saltmere', culture: 'human', style: 'human', floor: T.COBBLE, boxes: [[80, 36, 176, 112]] },
  { zone: 'badlands', culture: 'ogre', style: 'ogre', floor: T.MUD, boxes: [[88, 28, 168, 96]] },
  { zone: 'elden_outskirts', culture: 'elf', style: 'elf', floor: T.PATH, boxes: [[96, 188, 160, 236]] },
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
  { zone: 'spires', culture: 'human', style: 'human', floor: T.PATH, boxes: [[108, 210, 148, 244]] },
  { zone: 'frostfang', culture: 'barb', style: 'barb', floor: T.PATH, boxes: [[112, 186, 138, 212]] },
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

function sideJog(along, len, seed, nearGate) {
  if (nearGate || along < 4 || along > len - 4) return 0;
  const a = 6 + Math.floor(hash(seed, 1, 3) * 4);
  const b = a + 7 + Math.floor(hash(seed, 2, 4) * 5);
  if (along >= a && along <= b) return 3;
  const c = Math.max(b + 3, len - 16);
  const d = c + 5;
  if (along >= c && along <= Math.min(d, len - 5)) return 2;
  return 0;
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

function stampTower(map, cx, cy, tiles, reserved, gates) {
  for (let dy = -2; dy <= 2; dy++) {
    for (let dx = -2; dx <= 2; dx++) {
      if (dx * dx + dy * dy > 5) continue;
      const x = cx + dx;
      const y = cy + dy;
      if (!canOccupy(map, x, y, reserved)) continue;
      if (gates.has(`${x},${y}`) || nearGate(gates, x, y, 2)) continue;
      const cap = dx === 0 && dy === 0;
      map.ground[y][x] = cap ? tiles.cap : tiles.tower;
      map.solid[y][x] = 1;
      if (map.safe?.[y]) map.safe[y][x] = 0;
      if (map.scenery?.[y]) map.scenery[y][x] = 0;
    }
  }
}

function collectGates(map, x0, y0, x1, y1) {
  const gates = new Set();
  const mark = (x, y) => {
    if (!map.solid[y]?.[x] && inMap(map, x, y)) gates.add(`${x},${y}`);
  };
  for (let x = x0; x <= x1; x++) {
    mark(x, y0);
    mark(x, y1);
  }
  for (let y = y0; y <= y1; y++) {
    mark(x0, y);
    mark(x1, y);
  }
  return gates;
}

function reshapeBox(map, box, culture, floor, reserved) {
  const [x0, y0, x1, y1] = box;
  const tiles = cityTiles(culture);
  const gates = collectGates(map, x0, y0, x1, y1);
  const seed = x0 * 17 + y0 * 31 + culture.length;
  const nextWalls = new Set();

  const nearGate = (x, y) => {
    for (const key of gates) {
      const [gx, gy] = key.split(',').map(Number);
      if (Math.abs(gx - x) + Math.abs(gy - y) <= 3) return true;
    }
    return false;
  };

  const addWall = (x, y) => {
    if (!canOccupy(map, x, y, reserved)) return false;
    if (gates.has(`${x},${y}`)) return false;
    nextWalls.add(`${x},${y}`);
    return true;
  };

  // North and south curtains, jogged outward, skipping gate mouths.
  for (let x = x0; x <= x1; x++) {
    if (gates.has(`${x},${y0}`) || gates.has(`${x},${y1}`)) continue;
    const nOff = sideJog(x - x0, x1 - x0, seed, nearGate(x, y0));
    const sOff = sideJog(x - x0, x1 - x0, seed + 9, nearGate(x, y1));
    let ny = y0 - nOff;
    let sy = y1 + sOff;
    if (WET.has(map.ground[ny]?.[x]) || !inMap(map, x, ny)) ny = y0;
    if (WET.has(map.ground[sy]?.[x]) || !inMap(map, x, sy)) sy = y1;
    addWall(x, ny);
    addWall(x, sy);
    // Keep a solid curtain even if the jog could not land.
    if (!nextWalls.has(`${x},${ny}`)) addWall(x, y0);
    if (!nextWalls.has(`${x},${sy}`)) addWall(x, y1);
    // Fill the jog so the old wall line does not leave a hole.
    if (ny < y0) for (let y = ny; y <= y0; y++) addWall(x, y);
    if (sy > y1) for (let y = y1; y <= sy; y++) addWall(x, y);
  }
  for (let y = y0; y <= y1; y++) {
    if (gates.has(`${x0},${y}`) || gates.has(`${x1},${y}`)) continue;
    const wOff = sideJog(y - y0, y1 - y0, seed + 3, nearGate(x0, y));
    const eOff = sideJog(y - y0, y1 - y0, seed + 6, nearGate(x1, y));
    let wx = x0 - wOff;
    let ex = x1 + eOff;
    if (WET.has(map.ground[y]?.[wx]) || !inMap(map, wx, y)) wx = x0;
    if (WET.has(map.ground[y]?.[ex]) || !inMap(map, ex, y)) ex = x1;
    addWall(wx, y);
    addWall(ex, y);
    if (!nextWalls.has(`${wx},${y}`)) addWall(x0, y);
    if (!nextWalls.has(`${ex},${y}`)) addWall(x1, y);
    if (wx < x0) for (let x = wx; x <= x0; x++) addWall(x, y);
    if (ex > x1) for (let x = x1; x <= ex; x++) addWall(x, y);
  }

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

  for (const key of nextWalls) {
    const [x, y] = key.split(',').map(Number);
    map.ground[y][x] = tiles.curtain;
    map.solid[y][x] = 1;
    if (map.safe?.[y]) map.safe[y][x] = 0;
    if (map.scenery?.[y]) map.scenery[y][x] = 0;
  }

  // Round bastions on the four corners, nudged with the jog.
  const corners = [
    [x0, y0],
    [x1, y0],
    [x0, y1],
    [x1, y1],
  ];
  for (const [cx, cy] of corners) stampTower(map, cx, cy, tiles, reserved, gates);

  // Gatehouse towers sit beside the opening, never in the mouth or the road through it.
  const gateList = [...gates].map((key) => key.split(',').map(Number));
  const gateEdge = (gx, gy) => {
    const mates = gateList.filter(([x, y]) => (gy === y0 || gy === y1 ? y === gy : x === gx));
    const along = mates.map(([x, y]) => (gy === y0 || gy === y1 ? x : y));
    return { min: Math.min(...along), max: Math.max(...along) };
  };
  const seenMouth = new Set();
  for (const [gx, gy] of gateList) {
    const horiz = gy === y0 || gy === y1;
    const mouth = horiz ? `h${gy}` : `v${gx}`;
    if (!seenMouth.has(mouth)) {
      seenMouth.add(mouth);
      const edge = gateEdge(gx, gy);
      if (horiz) {
        stampTower(map, edge.min - 3, gy, tiles, reserved, gates);
        stampTower(map, edge.max + 3, gy, tiles, reserved, gates);
      } else {
        stampTower(map, gx, edge.min - 3, tiles, reserved, gates);
        stampTower(map, gx, edge.max + 3, tiles, reserved, gates);
      }
    }
    for (let d = -3; d <= 3; d++) {
      const x = horiz ? gx : gx + d;
      const y = horiz ? gy + d : gy;
      if (!inMap(map, x, y) || WET.has(map.ground[y][x])) continue;
      if (isWallTile(map.ground[y][x]) && d !== 0) continue;
      map.solid[y][x] = 0;
      const inside = x > x0 && x < x1 && y > y0 && y < y1;
      if (map.safe?.[y] && inside) map.safe[y][x] = 1;
      if (!PATHS.has(map.ground[y][x])) map.ground[y][x] = T.STEP;
    }
  }

  // New pockets between the old rectangle and the jogged curtain become yard.
  const minX = x0 - 4;
  const maxX = x1 + 4;
  const minY = y0 - 4;
  const maxY = y1 + 4;
  for (let y = minY; y <= maxY; y++) {
    for (let x = minX; x <= maxX; x++) {
      if (!inMap(map, x, y) || map.solid[y][x] || WET.has(map.ground[y][x])) continue;
      const insideOld = x > x0 && x < x1 && y > y0 && y < y1;
      if (insideOld) continue;
      if (x >= x0 && x <= x1 && y >= y0 && y <= y1) continue;
      // Only pave tiles that now sit inside the new curtain.
      if (!enclosedBy(map, x, y, nextWalls, gates, minX, minY, maxX, maxY)) continue;
      map.ground[y][x] = floor;
      map.solid[y][x] = 0;
      if (map.safe?.[y]) map.safe[y][x] = 1;
      if (map.scenery?.[y]) map.scenery[y][x] = 0;
    }
  }
}

function enclosedBy(map, x, y, walls, gates, minX, minY, maxX, maxY) {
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
  return !seen.has(`${x},${y}`) && !walls.has(`${x},${y}`);
}

function stampTimber(map, x, y, w, h) {
  for (let yy = 0; yy < h; yy++) {
    for (let xx = 0; xx < w; xx++) {
      const X = x + xx;
      const Y = y + yy;
      map.solid[Y][X] = 1;
      if (map.scenery?.[Y]) map.scenery[Y][X] = 0;
      if (yy < 3) map.ground[Y][X] = yy === 0 ? T.ROOF_N : T.ROOF;
      else map.ground[Y][X] = yy === h - 1 ? T.WALL_FRONT : T.WALL;
    }
  }
}

function roomClear(map, x, y, w, h, reserved) {
  for (let yy = y; yy < y + h; yy++) {
    for (let xx = x; xx < x + w; xx++) {
      if (!inMap(map, xx, yy) || map.solid[yy][xx] || reserved.has(`${xx},${yy}`)) return false;
      if (WET.has(map.ground[yy][xx]) || isWallTile(map.ground[yy][xx])) return false;
      if (!map.safe?.[yy]?.[xx]) return false;
    }
  }
  // Keep a walkable strip south of the door.
  for (let xx = x; xx < x + w; xx++) {
    if (!inMap(map, xx, y + h) || map.solid[y + h][xx]) return false;
  }
  return true;
}

function paveJog(map, x0, y0, x1, y1, reserved) {
  let x = x0;
  let y = y0;
  const stepX = x1 >= x0 ? 1 : -1;
  const stepY = y1 >= y0 ? 1 : -1;
  while (x !== x1 || y !== y1) {
    if (x !== x1 && (y === y1 || hash(x, y, 8) > 0.45)) x += stepX;
    else if (y !== y1) y += stepY;
    if (!inMap(map, x, y) || reserved.has(`${x},${y}`) || map.solid[y][x] || WET.has(map.ground[y][x])) continue;
    if (!map.safe?.[y]?.[x] || DOOR_FACE.has(map.ground[y][x])) continue;
    map.ground[y][x] = hash(x, y, 2) > 0.5 ? T.PATH : T.PATH_B;
    if (map.scenery?.[y]) map.scenery[y][x] = 0;
  }
}

function addProp(map, name, sprite, x, y, block, reserved) {
  if (!inMap(map, x, y) || reserved.has(`${x},${y}`) || map.solid[y][x] || WET.has(map.ground[y][x])) return false;
  if (!map.safe?.[y]?.[x]) return false;
  if (PATHS.has(map.ground[y][x]) && block) return false;
  if (block) map.solid[y][x] = 1;
  const p = feet(x, y);
  map.objects.push({ kind: 'prop', name, sprite, x: p.x, y: p.y });
  reserved.add(`${x},${y}`);
  return true;
}

function enlivenBox(map, box, spec, reserved) {
  const [x0, y0, x1, y1] = box;
  const spots = [];
  for (let y = y0 + 2; y <= y1 - 2; y++) {
    for (let x = x0 + 2; x <= x1 - 2; x++) {
      if (!map.safe?.[y]?.[x] || map.solid[y][x] || reserved.has(`${x},${y}`)) continue;
      if (PATHS.has(map.ground[y][x])) continue;
      spots.push([x, y]);
    }
  }
  spots.sort((a, b) => hash(a[0], a[1], 11) - hash(b[0], b[1], 11));

  // Market plaza near the middle, shifted so it is not a perfect crossroads.
  const px = Math.floor((x0 + x1) / 2) + (hash(x0, y0, 5) > 0.5 ? 3 : -4);
  const py = Math.floor((y0 + y1) / 2) + (hash(x1, y1, 6) > 0.5 ? 2 : -3);
  for (let y = py; y < py + 4; y++) {
    for (let x = px; x < px + 6; x++) {
      if (!inMap(map, x, y) || map.solid[y][x] || reserved.has(`${x},${y}`) || !map.safe?.[y]?.[x]) continue;
      map.ground[y][x] = spec.floor === T.WHITE ? T.WHITE : T.COBBLE;
    }
  }
  addProp(map, 'well', 'well', px + 2, py + 1, true, reserved);
  addProp(map, 'stall', 'stall', px, py, true, reserved);
  addProp(map, 'stall', 'stall', px + 4, py, true, reserved);
  addProp(map, 'banner', 'banner', px + 5, py + 3, false, reserved);

  // Extra houses, staggered off the old grid.
  let placed = 0;
  const want = Math.max(2, Math.floor(((x1 - x0) * (y1 - y0)) / 280));
  for (const [x, y] of spots) {
    if (placed >= want) break;
    const w = hash(x, y, 4) > 0.5 ? 6 : 7;
    const h = 6;
    const ox = x + (hash(x, y, 7) > 0.5 ? 1 : 0);
    const oy = y;
    if (!roomClear(map, ox, oy, w, h, reserved)) continue;
    if (spec.style === 'barb') stampTimber(map, ox, oy, w, h);
    else {
      stampBuilding(map.ground, map.solid, map.scenery, ox, oy, w, h, spec.style, { enter: false });
      maskHouseDoors(map, ox, oy, w, h);
    }
    for (let yy = oy; yy < oy + h; yy++) {
      for (let xx = ox; xx < ox + w; xx++) reserved.add(`${xx},${yy}`);
    }
    paveJog(map, ox + 2, oy + h, Math.floor((x0 + x1) / 2), Math.floor((y0 + y1) / 2), reserved);
    placed += 1;
  }

  const kit = propsFor(spec.culture);
  let props = 0;
  for (const [x, y] of spots) {
    if (props >= 10) break;
    const pick = kit[props % kit.length];
    if (addProp(map, pick.name, pick.sprite, x, y, pick.block, reserved)) props += 1;
  }

  // Lanterns and braziers beside the curtain, off the gate road.
  for (let x = x0 + 3; x < x1 - 2; x += 7) {
    const y = y0 + 2;
    if (!map.solid[y]?.[x] && map.safe?.[y]?.[x] && !reserved.has(`${x},${y}`) && !PATHS.has(map.ground[y][x])) {
      map.ground[y][x] = T.LANTERN;
      map.solid[y][x] = 1;
    }
  }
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

function maskHouseDoors(map, x, y, w, h) {
  for (let yy = y; yy < y + h; yy++) {
    for (let xx = x; xx < x + w; xx++) {
      if (!DOOR_FACE.has(map.ground[yy]?.[xx])) continue;
      map.ground[yy][xx] = yy === y + h - 1 ? T.WALL_FRONT : T.WALL;
      map.solid[yy][xx] = 1;
    }
  }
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
          if (DOOR_FACE.has(dest.ground[y][x])) continue;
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
      if (WET.has(map.ground[ty][tx]) || isWallTile(map.ground[ty][tx])) map.ground[ty][tx] = T.PATH;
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
        if (isWallTile(map.ground[y][x])) map.ground[y][x] = T.PATH;
      }
    }
    if (inMap(map, tx, ty)) {
      map.solid[ty][tx] = 0;
      if (map.safe?.[ty]) map.safe[ty][tx] = 0;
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

export function enlivenWalledCities(maps) {
  const byId = Object.fromEntries(maps.map((map) => [map.id, map]));
  let shaped = 0;
  for (const spec of CITIES) {
    const map = byId[spec.zone];
    if (!map || !spec.boxes.length) continue;
    const reserved = reservedSet(map);
    for (const box of spec.boxes) reshapeBox(map, box, spec.culture, spec.floor, reserved);
    for (const box of spec.boxes) enlivenBox(map, box, spec, reserved);
    keepOpen(map);
    nudgeMobs(map);
    sealUnreachable(map);
    keepOpen(map);
    shaped += spec.boxes.length;
  }
  clearLandings(maps);
  console.log(`walled cities reshaped ${shaped}`);
}

export { CITIES };
