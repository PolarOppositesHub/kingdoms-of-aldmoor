/**
 * Post-PR #56 pass: widen house doors, open them, raise walkable ramparts,
 * ladders, and wall guards. Does not redraw the curtain walls.
 */
import { readdirSync, readFileSync, writeFileSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { PNG } from 'pngjs';
import { blit, createImage } from './pixel.mjs';
import { T, TILE } from './frostmere-map.mjs';
import { CITIES } from './walled-city.mjs';
import {
  LADDER_IDS,
  LADDER_TOP_IDS,
  PARAPET_IDS,
  RAMPART_IDS,
  paintRampartTiles,
  rampartIds,
} from './rampart-tiles.mjs';

const root = join(dirname(fileURLToPath(import.meta.url)), '..');
const assetDir = join(root, 'src', 'assets');
const zoneDir = join(assetDir, 'zones');
const COLS = 8;
const MARGIN = 1;
const SPACING = 2;

const CULTURE_DOOR = {
  barb: [T.DOOR_TL, T.DOOR_TR, T.DOOR_ML, T.DOOR_MR, T.DOOR_BL, T.DOOR_BR],
  human: [T.HUMAN_DTL, T.HUMAN_DTR, T.HUMAN_DML, T.HUMAN_DMR, T.HUMAN_DBL, T.HUMAN_DBR],
  elf: [T.ELF_DTL, T.ELF_DTR, T.ELF_DML, T.ELF_DMR, T.ELF_DBL, T.ELF_DBR],
  wood: [T.WOOD_DTL, T.WOOD_DTR, T.WOOD_DML, T.WOOD_DMR, T.WOOD_DBL, T.WOOD_DBR],
  dwarf: [T.DWARF_DTL, T.DWARF_DTR, T.DWARF_DML, T.DWARF_DMR, T.DWARF_DBL, T.DWARF_DBR],
  ogre: [T.OGRE_DTL, T.OGRE_DTR, T.OGRE_DML, T.OGRE_DMR, T.OGRE_DBL, T.OGRE_DBR],
  halfling: [T.HALFLING_DTL, T.HALFLING_DTR, T.HALFLING_DML, T.HALFLING_DMR, T.HALFLING_DBL, T.HALFLING_DBR],
  darkbrune: [T.DARKBRUNE_DTL, T.DARKBRUNE_DTR, T.DARKBRUNE_DML, T.DARKBRUNE_DMR, T.DARKBRUNE_DBL, T.DARKBRUNE_DBR],
  mistbrune: [T.MISTBRUNE_DTL, T.MISTBRUNE_DTR, T.MISTBRUNE_DML, T.MISTBRUNE_DMR, T.MISTBRUNE_DBL, T.MISTBRUNE_DBR],
  darkelf: [T.DARKELF_DTL, T.DARKELF_DTR, T.DARKELF_DML, T.DARKELF_DMR, T.DARKELF_DBL, T.DARKELF_DBR],
  troll: [T.TROLL_DTL, T.TROLL_DTR, T.TROLL_DML, T.TROLL_DMR, T.TROLL_DBL, T.TROLL_DBR],
  kharn: [T.KHARN_DTL, T.KHARN_DTR, T.KHARN_DML, T.KHARN_DMR, T.KHARN_DBL, T.KHARN_DBR],
  zasar: [T.HUMAN_DTL, T.HUMAN_DTR, T.HUMAN_DML, T.HUMAN_DMR, T.HUMAN_DBL, T.HUMAN_DBR],
};

const GUARD_SPRITE = {
  barb: 'folk_barb_guard',
  human: 'folk_human_guard',
  elf: 'folk_elf_guard',
  wood: 'folk_wood_guard',
  dwarf: 'folk_dwarf_guard',
  darkbrune: 'folk_dwarf_guard',
  mistbrune: 'folk_dwarf_guard',
  ogre: 'folk_ogre_guard',
  halfling: 'folk_halfling_guard',
  darkelf: 'folk_dark_elf_guard',
  troll: 'folk_troll_guard',
  kharn: 'folk_dwarf_guard',
  zasar: 'folk_zasarizian_guard',
};

const DOOR_BOTTOMS = new Set([
  T.DOOR, T.DOOR_SHOP, T.STONE_DOOR, T.DOOR_BL, T.DOOR_BR, T.SDOOR_BL, T.SDOOR_BR,
  T.HUMAN_DBL, T.HUMAN_DBR, T.ELF_DBL, T.ELF_DBR, T.WOOD_DBL, T.WOOD_DBR,
  T.DWARF_DBL, T.DWARF_DBR, T.OGRE_DBL, T.OGRE_DBR, T.HALFLING_DBL, T.HALFLING_DBR,
  T.DARKBRUNE_DBL, T.DARKBRUNE_DBR, T.MISTBRUNE_DBL, T.MISTBRUNE_DBR,
  T.DARKELF_DBL, T.DARKELF_DBR, T.TROLL_DBL, T.TROLL_DBR, T.KHARN_DBL, T.KHARN_DBR,
]);

const HOUSE = new Set();
for (let id = 10; id <= 44; id++) HOUSE.add(id);
for (let id = 66; id <= 217; id++) HOUSE.add(id);
HOUSE.add(9);
HOUSE.add(45);

function isWall(tile) {
  return tile === T.PALISADE || tile === T.POST || (tile >= 250 && tile <= 405);
}
function isDrum(tile) {
  return tile >= 289 && tile <= 405;
}
function isRampart(tile) {
  return RAMPART_IDS.has(tile) || LADDER_TOP_IDS.has(tile);
}
function isParapet(tile) {
  return PARAPET_IDS.has(tile);
}
function isLadder(tile) {
  return LADDER_IDS.has(tile) || LADDER_TOP_IDS.has(tile);
}
function isCurtainMass(tile) {
  return isWall(tile) || isDrum(tile) || isRampart(tile) || isParapet(tile) || isLadder(tile);
}

function gridFrom(data, w, h) {
  const rows = [];
  for (let y = 0; y < h; y++) rows.push(data.slice(y * w, y * w + w));
  return rows;
}
function flatten(rows) {
  const out = [];
  for (const row of rows) for (const cell of row) out.push(cell);
  return out;
}

function readMap(file, id) {
  const raw = JSON.parse(readFileSync(file, 'utf8'));
  const layer = (name) => raw.layers.find((entry) => entry.name === name);
  const ground = layer('ground');
  const collision = layer('collision');
  const safe = layer('safe');
  const scenery = layer('scenery');
  const objects = (layer('objects')?.objects ?? []).map((obj) => {
    const props = Object.fromEntries((obj.properties ?? []).map((prop) => [prop.name, prop.value]));
    return { kind: obj.type || obj.class || '', name: obj.name, x: obj.x, y: obj.y, ...props };
  });
  return {
    raw,
    map: {
      id,
      ground: gridFrom(ground.data, raw.width, raw.height),
      solid: gridFrom(collision.data, raw.width, raw.height),
      safe: gridFrom(safe.data, raw.width, raw.height),
      scenery: scenery?.data ? gridFrom(scenery.data, raw.width, raw.height) : null,
      objects,
    },
  };
}

function writeMap(file, packed) {
  const { raw, map } = packed;
  const layer = (name) => raw.layers.find((entry) => entry.name === name);
  layer('ground').data = flatten(map.ground);
  layer('collision').data = flatten(map.solid);
  layer('safe').data = flatten(map.safe);
  if (map.scenery && layer('scenery')) layer('scenery').data = flatten(map.scenery);
  let oid = 1;
  layer('objects').objects = map.objects.map((obj) => {
    const properties = [];
    if (obj.defId) properties.push({ name: 'defId', type: 'string', value: obj.defId });
    if (obj.sprite) properties.push({ name: 'sprite', type: 'string', value: obj.sprite });
    if (obj.text) properties.push({ name: 'text', type: 'string', value: obj.text });
    if (obj.toZone) properties.push({ name: 'toZone', type: 'string', value: obj.toZone });
    if (obj.toX !== undefined) properties.push({ name: 'toX', type: 'float', value: obj.toX });
    if (obj.toY !== undefined) properties.push({ name: 'toY', type: 'float', value: obj.toY });
    if (obj.ambient) properties.push({ name: 'ambient', type: 'bool', value: true });
    return {
      id: oid++,
      name: obj.name,
      type: obj.kind,
      x: obj.x,
      y: obj.y,
      width: 0,
      height: 0,
      rotation: 0,
      visible: true,
      point: true,
      properties,
    };
  });
  raw.nextobjectid = oid;
  writeFileSync(file, JSON.stringify(raw));
}

function inMap(map, x, y) {
  return y >= 0 && x >= 0 && y < map.ground.length && x < map.ground[0].length;
}

function feet(tx, ty) {
  return { x: tx * TILE + 8, y: ty * TILE + 14 };
}

function nearDoorSpawn(map, tx, ty) {
  return map.objects.some((obj) => {
    if (obj.kind !== 'door' || !obj.toZone) return false;
    const dx = Math.abs(Math.floor(obj.x / TILE) - tx);
    const dy = Math.abs(Math.floor(obj.y / TILE) - ty);
    return dx <= 1 && dy <= 1;
  });
}

function houseTile(tile) {
  return HOUSE.has(tile);
}

function stampWideDoor(map, doorX, doorY, culture) {
  const tiles = CULTURE_DOOR[culture] ?? CULTURE_DOOR.human;
  const left = doorX;
  const right = doorX + 1;
  if (!inMap(map, right, doorY)) return false;
  for (let row = 0; row < 3; row++) {
    const y = doorY - 2 + row;
    if (!inMap(map, left, y) || !inMap(map, right, y)) return false;
  }
  for (let row = 0; row < 3; row++) {
    const y = doorY - 2 + row;
    map.ground[y][left] = tiles[row * 2];
    map.ground[y][right] = tiles[row * 2 + 1];
    const walk = row === 2;
    map.solid[y][left] = walk ? 0 : 1;
    map.solid[y][right] = walk ? 0 : 1;
  }
  const south = doorY + 1;
  if (inMap(map, left, south) && !isCurtainMass(map.ground[south][left]) && !houseTile(map.ground[south][left])) {
    map.solid[south][left] = 0;
  }
  if (inMap(map, right, south) && !isCurtainMass(map.ground[south][right]) && !houseTile(map.ground[south][right])) {
    map.solid[south][right] = 0;
  }
  return true;
}

function widenDoors(map, spec) {
  const culture = spec.culture;
  const h = map.ground.length;
  const w = map.ground[0].length;
  const seen = new Set();
  for (let y = 2; y < h - 1; y++) {
    for (let x = 1; x < w - 2; x++) {
      const tile = map.ground[y][x];
      // Only the leftover one-tile doors. Authored double doors stay as painted.
      if (tile !== T.DOOR && tile !== T.DOOR_SHOP && tile !== T.STONE_DOOR) continue;
      const key = `${x},${y}`;
      if (seen.has(key)) continue;
      let left = x;
      if (houseTile(map.ground[y][x + 1]) || map.ground[y][x + 1] === T.WALL_FRONT || map.ground[y][x + 1] === T.STONE_FRONT) {
        left = x;
      } else if (x > 0 && houseTile(map.ground[y][x - 1])) {
        left = x - 1;
      }
      if (!inMap(map, left + 1, y)) continue;
      if (!stampWideDoor(map, left, y, culture)) continue;
      seen.add(`${left},${y}`);
      seen.add(`${left + 1},${y}`);
    }
  }
  // Every house threshold stays walkable, and a door with no interior gets one.
  for (let y = 1; y < h - 1; y++) {
    for (let x = 1; x < w - 1; x++) {
      if (!DOOR_BOTTOMS.has(map.ground[y][x])) continue;
      map.solid[y][x] = 0;
      const left = DOOR_BOTTOMS.has(map.ground[y][x - 1]) ? x - 1 : x;
      if (x !== left && DOOR_BOTTOMS.has(map.ground[y][x - 1])) continue;
      if (nearDoorSpawn(map, left, y) || nearDoorSpawn(map, left + 1, y)) continue;
      // Zone-edge roads are not house doors.
      if (x < 8 || y < 8 || x > w - 9 || y > h - 9) continue;
      const stand = feet(left, y);
      map.objects.push({
        kind: 'door',
        name: `${spec.zone} house`,
        sprite: 'sign_hall',
        toZone: 'house',
        toX: 120,
          toY: 126,
        x: stand.x,
        y: stand.y,
      });
    }
  }
}

function gateSeal(map, x, y) {
  const tile = map.ground[y][x];
  if (isCurtainMass(tile) || houseTile(tile)) return false;
  const wall = (nx, ny) => inMap(map, nx, ny) && (isWall(map.ground[ny][nx]) || isDrum(map.ground[ny][nx]));
  for (let dist = 1; dist <= 8; dist++) {
    if (wall(x - dist, y) && wall(x + dist, y)) return true;
    if (wall(x, y - dist) && wall(x, y + dist)) return true;
  }
  return false;
}

function cityInterior(map, boxes) {
  const h = map.ground.length;
  const w = map.ground[0].length;
  const blocked = (x, y) => !inMap(map, x, y) || isCurtainMass(map.ground[y][x]) || gateSeal(map, x, y);
  const outside = new Set();
  const queue = [];
  const push = (x, y) => {
    const key = `${x},${y}`;
    if (outside.has(key) || blocked(x, y)) return;
    outside.add(key);
    queue.push([x, y]);
  };
  for (let x = 0; x < w; x++) {
    push(x, 0);
    push(x, h - 1);
  }
  for (let y = 0; y < h; y++) {
    push(0, y);
    push(w - 1, y);
  }
  for (let i = 0; i < queue.length; i++) {
    const [x, y] = queue[i];
    for (const [nx, ny] of neighbors4(x, y)) push(nx, ny);
  }
  const inside = new Set();
  for (const [x0, y0, x1, y1] of boxes) {
    for (let y = y0 - 6; y <= y1 + 6; y++) {
      for (let x = x0 - 6; x <= x1 + 6; x++) {
        if (!inMap(map, x, y) || blocked(x, y) || outside.has(`${x},${y}`)) continue;
        inside.add(`${x},${y}`);
      }
    }
  }
  return inside;
}

function neighbors4(x, y) {
  return [[x + 1, y], [x - 1, y], [x, y + 1], [x, y - 1]];
}

function raiseRamparts(map, spec) {
  if (!spec.boxes.length) return { ladders: 0, guards: 0 };
  const ids = rampartIds(spec.culture);
  const inside = cityInterior(map, spec.boxes);
  const h = map.ground.length;
  const w = map.ground[0].length;
  const wall = [];
  for (let y = 1; y < h - 1; y++) {
    for (let x = 1; x < w - 1; x++) {
      if (isWall(map.ground[y][x]) || isDrum(map.ground[y][x])) wall.push([x, y]);
    }
  }
  const wallSet = new Set(wall.map(([x, y]) => `${x},${y}`));
  const outer = new Set();
  const inner = new Set();
  for (const [x, y] of wall) {
    if (isDrum(map.ground[y][x])) continue;
    let touchesOut = false;
    let touchesIn = false;
    for (const [nx, ny] of neighbors4(x, y)) {
      if (!inMap(map, nx, ny) || wallSet.has(`${nx},${ny}`) || isDrum(map.ground[ny][nx])) continue;
      if (inside.has(`${nx},${ny}`)) touchesIn = true;
      else touchesOut = true;
    }
    if (touchesOut) outer.add(`${x},${y}`);
    if (touchesIn) inner.add(`${x},${y}`);
  }

  const ramparts = [];
  const outside = new Set();
  {
    const blocked = (x, y) => !inMap(map, x, y) || isWall(map.ground[y][x]) || isDrum(map.ground[y][x]) || gateSeal(map, x, y);
    const queue = [];
    const push = (x, y) => {
      const key = `${x},${y}`;
      if (outside.has(key) || blocked(x, y)) return;
      outside.add(key);
      queue.push([x, y]);
    };
    for (let x = 0; x < map.ground[0].length; x++) {
      push(x, 0);
      push(x, map.ground.length - 1);
    }
    for (let y = 0; y < map.ground.length; y++) {
      push(0, y);
      push(map.ground[0].length - 1, y);
    }
    for (let i = 0; i < queue.length; i++) {
      const [x, y] = queue[i];
      for (const [nx, ny] of neighbors4(x, y)) push(nx, ny);
    }
  }
  for (const [x, y] of wall) {
    if (isDrum(map.ground[y][x])) continue;
    const key = `${x},${y}`;
    const isOuter = outer.has(key);
    const isInner = inner.has(key);
    if (isOuter && !isInner) {
      map.solid[y][x] = 1;
      continue;
    }
    if (isInner && !isOuter) {
      map.ground[y][x] = ids.rampart;
      map.solid[y][x] = 0;
      map.safe[y][x] = 0;
      ramparts.push([x, y]);
      continue;
    }
    if (!isOuter && !isInner) {
      map.ground[y][x] = ids.rampart;
      map.solid[y][x] = 0;
      map.safe[y][x] = 0;
      ramparts.push([x, y]);
      continue;
    }
    // Inner curtain tiles that also touch the wilds stay a face only when a
    // second wall tile already holds the outside. Otherwise open the walk.
    const touchesOut = neighbors4(x, y).some(([nx, ny]) => outside.has(`${nx},${ny}`));
    if (!touchesOut) {
      map.ground[y][x] = ids.rampart;
      map.solid[y][x] = 0;
      map.safe[y][x] = 0;
      ramparts.push([x, y]);
      continue;
    }
    // One-tile curtain: keep the outer face and lay a rampart on the city side.
    map.solid[y][x] = 1;
    for (const [nx, ny] of neighbors4(x, y)) {
      if (!inside.has(`${nx},${ny}`)) continue;
      if (map.solid[ny][nx] || houseTile(map.ground[ny][nx]) || isCurtainMass(map.ground[ny][nx])) continue;
      map.ground[ny][nx] = ids.rampart;
      map.solid[ny][nx] = 0;
      map.safe[ny][nx] = 0;
      ramparts.push([nx, ny]);
      break;
    }
  }

  // Close one-tile gaps so the wall walk stays continuous.
  for (let pass = 0; pass < 3; pass++) {
    for (const [x, y] of wall) {
      if (!isWall(map.ground[y][x]) || isDrum(map.ground[y][x])) continue;
      const rampNear = neighbors4(x, y).filter(([nx, ny]) => inMap(map, nx, ny) && isRampart(map.ground[ny][nx])).length;
      const touchesOut = neighbors4(x, y).some(([nx, ny]) => outside.has(`${nx},${ny}`));
      if (rampNear >= 1 && !touchesOut) {
        map.ground[y][x] = ids.rampart;
        map.solid[y][x] = 0;
        map.safe[y][x] = 0;
        ramparts.push([x, y]);
      }
    }
  }

  // The outer face stays a solid curtain. A rampart never opens onto the wilds.
  for (let y = 1; y < map.ground.length - 1; y++) {
    for (let x = 1; x < map.ground[0].length - 1; x++) {
      if (!isRampart(map.ground[y][x])) continue;
      const opensWilds = neighbors4(x, y).some(([nx, ny]) => {
        if (!inMap(map, nx, ny)) return true;
        if (inside.has(`${nx},${ny}`)) return false;
        if (isCurtainMass(map.ground[ny][nx])) return false;
        return true;
      });
      if (!opensWilds) continue;
      const cultureCurtain = 250 + Math.max(0, ['barb', 'human', 'elf', 'wood', 'dwarf', 'darkbrune', 'mistbrune', 'ogre', 'halfling', 'darkelf', 'troll', 'kharn', 'zasar'].indexOf(spec.culture)) * 3;
      map.ground[y][x] = cultureCurtain;
      map.solid[y][x] = 1;
    }
  }
  for (let y = 1; y < map.ground.length - 1; y++) {
    for (let x = 1; x < map.ground[0].length - 1; x++) {
      if (!isRampart(map.ground[y][x]) || map.solid[y][x]) continue;
      ramparts.push([x, y]);
    }
  }

  // Inner parapet so a walker cannot step off the wall into the yard.
  for (const [x, y] of ramparts) {
    for (const [nx, ny] of neighbors4(x, y)) {
      if (!inside.has(`${nx},${ny}`)) continue;
      if (!inMap(map, nx, ny) || map.solid[ny][nx]) continue;
      if (houseTile(map.ground[ny][nx]) || isCurtainMass(map.ground[ny][nx])) continue;
      if (map.objects.some((obj) => ['npc', 'door', 'bind', 'spawn'].includes(obj.kind) && Math.floor(obj.x / TILE) === nx && Math.floor(obj.y / TILE) === ny)) continue;
      map.ground[ny][nx] = ids.parapet;
      map.solid[ny][nx] = 1;
      map.safe[ny][nx] = 1;
    }
  }

  // Outer lip stays a solid parapet face.
  for (const key of outer) {
    const [x, y] = key.split(',').map(Number);
    if (isRampart(map.ground[y][x])) continue;
    map.solid[y][x] = 1;
  }

  const ladders = placeLadders(map, spec, ids, ramparts, inside);
  const guards = placeGuards(map, spec, ramparts);
  return { ladders, guards };
}

function placeLadders(map, spec, ids, ramparts, inside) {
  const rampSet = new Set(ramparts.map(([x, y]) => `${x},${y}`));
  const placed = [];
  const candidates = [];
  for (const [x, y] of ramparts) {
    for (const [nx, ny] of neighbors4(x, y)) {
      if (!inside.has(`${nx},${ny}`)) continue;
      if (!inMap(map, nx, ny)) continue;
      const footTile = map.ground[ny][nx];
      if (isCurtainMass(footTile) && !isParapet(footTile)) continue;
      // Prefer a gap in the inner parapet, or carve one.
      candidates.push({ rx: x, ry: y, lx: nx, ly: ny });
    }
  }
  const step = Math.max(8, Math.floor(candidates.length / 10) || 8);
  for (let i = 0; i < candidates.length; i += step) {
    const spot = candidates[i];
    if (!spot) continue;
    if (placed.some((row) => Math.hypot(row.lx - spot.lx, row.ly - spot.ly) < 8)) continue;
    if (map.objects.some((obj) => ['npc', 'door', 'bind', 'spawn'].includes(obj.kind) && Math.floor(obj.x / TILE) === spot.lx && Math.floor(obj.y / TILE) === spot.ly)) continue;
    map.ground[spot.ly][spot.lx] = ids.ladder;
    map.solid[spot.ly][spot.lx] = 0;
    map.safe[spot.ly][spot.lx] = 1;
    map.ground[spot.ry][spot.rx] = ids.ladderTop;
    map.solid[spot.ry][spot.rx] = 0;
    map.safe[spot.ry][spot.rx] = 0;
    const ground = feet(spot.lx, spot.ly);
    const top = feet(spot.rx, spot.ry);
    map.objects.push({
      kind: 'ladder',
      name: `${spec.zone} ladder ${placed.length + 1}`,
      sprite: 'signpost',
      x: ground.x,
      y: ground.y,
      toX: top.x,
      toY: top.y,
    });
    map.objects.push({
      kind: 'ladder',
      name: `${spec.zone} ladder ${placed.length + 1} down`,
      sprite: 'signpost',
      x: top.x,
      y: top.y,
      toX: ground.x,
      toY: ground.y + 10,
    });
    placed.push(spot);
    if (placed.length >= 8) break;
  }
  // Any rampart pocket still cut off from a ladder gets its own climb.
  const reached = new Set();
  const queue = [];
  for (const spot of placed) {
    const key = `${spot.rx},${spot.ry}`;
    reached.add(key);
    queue.push([spot.rx, spot.ry]);
  }
  for (let i = 0; i < queue.length; i++) {
    const [x, y] = queue[i];
    for (const [nx, ny] of neighbors4(x, y)) {
      const key = `${nx},${ny}`;
      if (reached.has(key) || !inMap(map, nx, ny) || map.solid[ny][nx]) continue;
      if (!isRampart(map.ground[ny][nx])) continue;
      reached.add(key);
      queue.push([nx, ny]);
    }
  }
  for (const [x, y] of ramparts) {
    if (reached.has(`${x},${y}`) || map.solid[y][x]) continue;
    const side = neighbors4(x, y).find(([nx, ny]) => {
      if (!inside.has(`${nx},${ny}`) || !inMap(map, nx, ny)) return false;
      const footTile = map.ground[ny][nx];
      return !isCurtainMass(footTile) || isParapet(footTile);
    });
    if (!side) continue;
    const [lx, ly] = side;
    map.ground[ly][lx] = ids.ladder;
    map.solid[ly][lx] = 0;
    map.ground[y][x] = ids.ladderTop;
    map.solid[y][x] = 0;
    const ground = feet(lx, ly);
    const top = feet(x, y);
    map.objects.push({ kind: 'ladder', name: `${spec.zone} ladder ${placed.length + 1}`, sprite: 'signpost', x: ground.x, y: ground.y, toX: top.x, toY: top.y });
    map.objects.push({ kind: 'ladder', name: `${spec.zone} ladder ${placed.length + 1} down`, sprite: 'signpost', x: top.x, y: top.y, toX: ground.x, toY: ground.y + 10 });
    placed.push({ rx: x, ry: y, lx, ly });
    const grow = [[x, y]];
    reached.add(`${x},${y}`);
    for (let i = 0; i < grow.length; i++) {
      const [cx, cy] = grow[i];
      for (const [nx, ny] of neighbors4(cx, cy)) {
        const key = `${nx},${ny}`;
        if (reached.has(key) || !inMap(map, nx, ny) || map.solid[ny][nx]) continue;
        if (!isRampart(map.ground[ny][nx])) continue;
        reached.add(key);
        grow.push([nx, ny]);
      }
    }
  }
  void rampSet;
  return placed.length;
}

function placeGuards(map, spec, ramparts) {
  if (ramparts.length < 4) return 0;
  const sprite = GUARD_SPRITE[spec.culture] ?? 'folk_human_guard';
  const used = new Set();
  let placed = 0;
  const stride = Math.max(6, Math.floor(ramparts.length / 8));
  for (let i = 0; i < ramparts.length && placed < 8; i += stride) {
    const [x, y] = ramparts[i];
    const key = `${x},${y}`;
    if (used.has(key) || map.solid[y][x]) continue;
    used.add(key);
    const at = feet(x, y);
    const archer = placed % 2 === 1;
    map.objects.push({
      kind: 'mob',
      name: archer ? 'wall archer' : 'wall guard',
      defId: archer ? 'wall_archer' : 'wall_guard',
      sprite: archer ? 'archer' : sprite,
      x: at.x,
      y: at.y,
    });
    placed += 1;
  }
  return placed;
}

function paintTiles() {
  const tilesPath = join(assetDir, 'tiles.png');
  const png = PNG.sync.read(readFileSync(tilesPath));
  const painted = paintRampartTiles();
  const maxId = Math.max(...painted.keys());
  const rows = Math.ceil(maxId / COLS);
  const width = MARGIN * 2 + COLS * 16 + (COLS - 1) * SPACING;
  const height = MARGIN * 2 + rows * 16 + (rows - 1) * SPACING;
  const sheet = createImage(width, height);
  const old = createImage(png.width, png.height);
  old.data.set(png.data);
  blit(sheet, old, 0, 0);
  for (const [id, tile] of painted) {
    const index = id - 1;
    const col = index % COLS;
    const row = Math.floor(index / COLS);
    const ox = MARGIN + col * (16 + SPACING);
    const oy = MARGIN + row * (16 + SPACING);
    blit(sheet, tile, ox, oy);
    for (let y = 0; y < 16; y++) {
      sheet.set(ox - 1, oy + y, tile.get(0, y));
      sheet.set(ox + 16, oy + y, tile.get(15, y));
    }
    for (let x = 0; x < 16; x++) {
      sheet.set(ox + x, oy - 1, tile.get(x, 0));
      sheet.set(ox + x, oy + 16, tile.get(x, 15));
    }
  }
  const out = new PNG({ width: sheet.w, height: sheet.h });
  out.data.set(sheet.data);
  writeFileSync(tilesPath, PNG.sync.write(out));
  return { width: sheet.w, height: sheet.h, tilecount: COLS * rows };
}

function patchTileset(file, sheet) {
  const raw = JSON.parse(readFileSync(file, 'utf8'));
  const tileset = raw.tilesets?.[0];
  if (!tileset) return;
  tileset.imagewidth = sheet.width;
  tileset.imageheight = sheet.height;
  tileset.tilecount = sheet.tilecount;
  tileset.columns = COLS;
  writeFileSync(file, JSON.stringify(raw));
}

function writeHouse(sheet) {
  const width = 14;
  const height = 11;
  const ground = [];
  const solid = [];
  const safe = [];
  for (let y = 0; y < height; y++) {
    for (let x = 0; x < width; x++) {
      const edge = x === 0 || y === 0 || x === width - 1 || y === height - 1;
      const door = y >= height - 3 && (x === 6 || x === 7);
      if (door) {
        const row = y - (height - 3);
        const tiles = CULTURE_DOOR.barb;
        ground.push(tiles[row * 2 + (x === 7 ? 1 : 0)]);
        solid.push(row === 2 ? 0 : 1);
        safe.push(1);
      } else if (edge) {
        ground.push(T.WALL);
        solid.push(1);
        safe.push(0);
      } else {
        ground.push(T.FLOOR);
        solid.push(0);
        safe.push(1);
      }
    }
  }
  const tileset = {
    columns: 8,
    firstgid: 1,
    image: 'tiles.png',
    imageheight: sheet.height,
    imagewidth: sheet.width,
    margin: 1,
    spacing: 2,
    name: 'hoffender',
    tilecount: sheet.tilecount,
    tilewidth: 16,
    tileheight: 16,
    tiles: [],
  };
  const raw = {
    compressionlevel: -1,
    width,
    height,
    tilewidth: 16,
    tileheight: 16,
    infinite: false,
    orientation: 'orthogonal',
    renderorder: 'right-down',
    type: 'map',
    tiledversion: '1.10.2',
    version: '1.10',
    nextlayerid: 5,
    nextobjectid: 8,
    properties: [
      { name: 'zoneId', type: 'string', value: 'house' },
      { name: 'townName', type: 'string', value: 'A Town House' },
      { name: 'wildsName', type: 'string', value: 'A Town House' },
    ],
    tilesets: [tileset],
    layers: [
      { id: 1, name: 'ground', type: 'tilelayer', opacity: 1, visible: true, x: 0, y: 0, width, height, data: ground },
      { id: 2, name: 'collision', type: 'tilelayer', opacity: 1, visible: false, x: 0, y: 0, width, height, data: solid },
      { id: 3, name: 'safe', type: 'tilelayer', opacity: 1, visible: false, x: 0, y: 0, width, height, data: safe },
      {
        id: 4,
        name: 'objects',
        type: 'objectgroup',
        opacity: 1,
        visible: true,
        x: 0,
        y: 0,
        draworder: 'topdown',
        objects: [
          {
            id: 1, name: 'exit', type: 'door', x: 120, y: 174, width: 0, height: 0, rotation: 0, visible: true, point: true,
            properties: [
              { name: 'sprite', type: 'string', value: 'sign_hall' },
              { name: 'toZone', type: 'string', value: 'hoffender' },
              { name: 'toX', type: 'float', value: 1608 },
              { name: 'toY', type: 'float', value: 2350 },
            ],
          },
          { id: 2, name: 'entry', type: 'spawn', x: 120, y: 126, width: 0, height: 0, rotation: 0, visible: true, point: true, properties: [] },
          {
            id: 3, name: 'hearth', type: 'prop', x: 56, y: 62, width: 0, height: 0, rotation: 0, visible: true, point: true,
            properties: [{ name: 'sprite', type: 'string', value: 'firepit' }],
          },
          {
            id: 4, name: 'table', type: 'prop', x: 152, y: 62, width: 0, height: 0, rotation: 0, visible: true, point: true,
            properties: [{ name: 'sprite', type: 'string', value: 'table' }],
          },
          {
            id: 5, name: 'chair', type: 'prop', x: 136, y: 78, width: 0, height: 0, rotation: 0, visible: true, point: true,
            properties: [{ name: 'sprite', type: 'string', value: 'chair' }],
          },
          {
            id: 6, name: 'crate', type: 'prop', x: 56, y: 94, width: 0, height: 0, rotation: 0, visible: true, point: true,
            properties: [{ name: 'sprite', type: 'string', value: 'crate' }],
          },
          {
            id: 7, name: 'A Town House', type: 'sign', x: 184, y: 62, width: 0, height: 0, rotation: 0, visible: true, point: true,
            properties: [
              { name: 'sprite', type: 'string', value: 'sign_hall' },
              { name: 'text', type: 'string', value: 'A town house. The door south returns to the street you entered from.' },
            ],
          },
        ],
      },
    ],
  };
  writeFileSync(join(zoneDir, 'house.tmj'), JSON.stringify(raw));
}

function linkRamparts(map) {
  const h = map.ground.length;
  const w = map.ground[0].length;
  const walk = (x, y) => inMap(map, x, y) && !map.solid[y][x];
  const flood = () => {
    const seen = new Set();
    const queue = [];
    for (const obj of map.objects) {
      if (!['door', 'spawn', 'bind'].includes(obj.kind)) continue;
      const tx = Math.floor(obj.x / TILE);
      const ty = Math.floor(obj.y / TILE);
      if (!walk(tx, ty)) continue;
      const key = `${tx},${ty}`;
      if (seen.has(key)) continue;
      seen.add(key);
      queue.push([tx, ty]);
    }
    for (let i = 0; i < queue.length; i++) {
      const [x, y] = queue[i];
      for (const [nx, ny] of neighbors4(x, y)) {
        const key = `${nx},${ny}`;
        if (seen.has(key) || !walk(nx, ny)) continue;
        seen.add(key);
        queue.push([nx, ny]);
      }
    }
    return seen;
  };
  for (let guard = 0; guard < 80; guard++) {
    const seen = flood();
    let opened = false;
    for (let y = 1; y < h - 1 && !opened; y++) {
      for (let x = 1; x < w - 1 && !opened; x++) {
        if (!walk(x, y) || seen.has(`${x},${y}`)) continue;
        if (!isRampart(map.ground[y][x]) && !isLadder(map.ground[y][x])) continue;
        for (const [nx, ny] of neighbors4(x, y)) {
          if (!inMap(map, nx, ny) || walk(nx, ny)) continue;
          const links = neighbors4(nx, ny).some(([ax, ay]) => seen.has(`${ax},${ay}`));
          if (!links) continue;
          if (isDrum(map.ground[ny][nx])) continue;
          map.solid[ny][nx] = 0;
          if (isWall(map.ground[ny][nx]) || isParapet(map.ground[ny][nx])) {
            map.ground[ny][nx] = map.ground[y][x] >= 406 ? map.ground[y][x] - ((map.ground[y][x] - 406) % 4) + 2 : map.ground[ny][nx];
          }
          opened = true;
          break;
        }
      }
    }
    if (!opened) break;
  }
  const seen = flood();
  const jumps = new Map();
  for (const obj of map.objects) {
    if (obj.kind !== 'ladder' || obj.toX === undefined || obj.toY === undefined) continue;
    jumps.set(`${Math.floor(obj.x / TILE)},${Math.floor(obj.y / TILE)}`, [Math.floor(obj.toX / TILE), Math.floor(obj.toY / TILE)]);
  }
  const queue = [...seen].map((key) => key.split(',').map(Number));
  for (let i = 0; i < queue.length; i++) {
    const [x, y] = queue[i];
    const jump = jumps.get(`${x},${y}`);
    const next = neighbors4(x, y);
    if (jump) next.push(jump);
    for (const [nx, ny] of next) {
      const key = `${nx},${ny}`;
      if (seen.has(key) || !walk(nx, ny)) continue;
      seen.add(key);
      queue.push([nx, ny]);
    }
  }
  for (let y = 0; y < h; y++) {
    for (let x = 0; x < w; x++) {
      if (!walk(x, y) || seen.has(`${x},${y}`)) continue;
      map.solid[y][x] = 1;
    }
  }
}

function keepSpawnsOpen(map) {
  for (const obj of map.objects) {
    if (!['npc', 'door', 'bind', 'spawn', 'ladder'].includes(obj.kind)) continue;
    const tx = Math.floor(obj.x / TILE);
    const ty = Math.floor(obj.y / TILE);
    if (!inMap(map, tx, ty)) continue;
    if (map.solid[ty][tx]) {
      map.solid[ty][tx] = 0;
    }
  }
}

const sheet = paintTiles();
writeHouse(sheet);

const files = [
  ['hoffender', join(assetDir, 'hoffender.tmj')],
  ...readdirSync(zoneDir).filter((name) => name.endsWith('.tmj')).map((name) => [name.replace(/\.tmj$/, ''), join(zoneDir, name)]),
];

let doors = 0;
let ladders = 0;
let guards = 0;
for (const spec of CITIES) {
  const file = spec.zone === 'hoffender' ? join(assetDir, 'hoffender.tmj') : join(zoneDir, `${spec.zone}.tmj`);
  let packed;
  try {
    packed = readMap(file, spec.zone);
  } catch {
    continue;
  }
  const before = packed.map.objects.filter((obj) => obj.kind === 'door').length;
  widenDoors(packed.map, spec);
  const raised = raiseRamparts(packed.map, spec);
  keepSpawnsOpen(packed.map);
  linkRamparts(packed.map);
  keepSpawnsOpen(packed.map);
  writeMap(file, packed);
  doors += packed.map.objects.filter((obj) => obj.kind === 'door').length - before;
  ladders += raised.ladders;
  guards += raised.guards;
  console.log(`${spec.zone}: doors+${packed.map.objects.filter((obj) => obj.kind === 'door').length - before} ladders ${raised.ladders} guards ${raised.guards}`);
}

for (const [, file] of files) patchTileset(file, sheet);
console.log(`rampart pass doors ${doors} ladders ${ladders} guards ${guards} tiles ${sheet.width}x${sheet.height}`);
