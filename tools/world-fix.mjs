/**
 * After the zone generators run:
 * overland doors land on the opposite edge, unreachable pockets become cliff,
 * every starter gate has level 1–5 quarry, and no outdoor walkable tile
 * sits more than about one phone screen from an attackable mob.
 *
 * One phone screen at the outdoor zoom is about 6 by 13 tiles.
 * Chebyshev 12 keeps a mob inside that view.
 */
import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { T, TILE } from './frostmere-map.mjs';

export const PHONE_GAP = 12;

const root = join(import.meta.dirname, '..');

function loadMobs() {
  const files = ['mobs.json', 'south-mobs.json', 'canon-mobs.json', 'phase2-mobs.json', 'phase3-mobs.json', 'phase4-mobs.json', 'phase5-mobs.json'];
  const all = {};
  for (const file of files) {
    for (const row of JSON.parse(readFileSync(join(root, 'src/content', file), 'utf8'))) all[row.id] = row;
  }
  return all;
}

const OPEN = new Set([
  T.SNOW, T.SNOW_B, T.SNOW_C, T.GRASS, T.GRASS_B, T.MUD, T.SLUSH, T.FARM,
  T.PINE_GROUND, T.DEEP_SNOW, T.ROCK_GROUND, T.SAND, T.ICE, T.DUNGEON, T.GLOW, T.PATH, T.PATH_B,
]);
for (let id = T.SAND_SHORE; id < T.ROCK_SHORE + 16; id++) OPEN.add(id);

function sizeOf(map) {
  return { w: map.ground[0].length, h: map.ground.length };
}

function overland(map) {
  if (!map?.ground) return false;
  const { w, h } = sizeOf(map);
  return w >= 200 && h >= 200;
}

function hash(x, y, salt = 0) {
  let n = Math.imul(x + 1 + salt * 131, 0x9e3779b1) ^ Math.imul(y + 1, 0x85ebca6b);
  n = Math.imul(n ^ (n >>> 16), 0xc2b2ae35);
  return ((n >>> 0) % 10000) / 10000;
}

function walkable(map, x, y) {
  if (!map.ground[y] || map.ground[y][x] === undefined) return false;
  if (map.solid[y][x]) return false;
  const tile = map.ground[y][x];
  if (tile === T.WATER || tile === T.WATER_B || tile === T.CLIFF) return false;
  return true;
}

function nearestEdge(tx, ty, w, h) {
  const dist = { w: tx, e: w - 1 - tx, n: ty, s: h - 1 - ty };
  return Object.entries(dist).sort((a, b) => a[1] - b[1])[0][0];
}

function opposite(edge) {
  return { w: 'e', e: 'w', n: 's', s: 'n' }[edge];
}

function inBand(edge, x, y, w, h, band = 20) {
  if (edge === 'w') return x >= 2 && x <= band;
  if (edge === 'e') return x >= w - 1 - band && x <= w - 3;
  if (edge === 'n') return y >= 2 && y <= band;
  return y >= h - 1 - band && y <= h - 3;
}

function clearTile(map, x, y) {
  if (!map.ground[y] || map.ground[y][x] === undefined) return;
  const tile = map.ground[y][x];
  if (tile === T.WATER || tile === T.WATER_B || tile === T.CLIFF || tile === T.CAVE || map.solid[y][x]) {
    map.ground[y][x] = T.PATH;
  }
  map.solid[y][x] = 0;
  if (map.safe?.[y]) map.safe[y][x] = 0;
  if (map.scenery?.[y]) map.scenery[y][x] = 0;
}

function entranceReach(map) {
  const { w, h } = sizeOf(map);
  const seen = new Uint8Array(w * h);
  const q = [];
  const push = (x, y) => {
    if (!walkable(map, x, y)) return;
    const i = y * w + x;
    if (seen[i]) return;
    seen[i] = 1;
    q.push(x, y);
  };
  for (const obj of map.objects) {
    if (obj.kind !== 'door' && obj.kind !== 'spawn' && obj.kind !== 'bind') continue;
    push(Math.floor(obj.x / TILE), Math.floor(obj.y / TILE));
  }
  for (let i = 0; i < q.length; i += 2) {
    const x = q[i];
    const y = q[i + 1];
    push(x + 1, y);
    push(x - 1, y);
    push(x, y + 1);
    push(x, y - 1);
  }
  return seen;
}

function carveToReachable(map, tx, ty, seen) {
  const { w, h } = sizeOf(map);
  clearTile(map, tx, ty);
  if (seen && seen[ty * w + tx]) return;
  const prev = new Int32Array(w * h);
  prev.fill(-1);
  const q = [tx, ty];
  prev[ty * w + tx] = -2;
  let hit = -1;
  for (let i = 0; i < q.length && hit < 0; i += 2) {
    const x = q[i];
    const y = q[i + 1];
    for (const [dx, dy] of [[1, 0], [-1, 0], [0, 1], [0, -1]]) {
      const nx = x + dx;
      const ny = y + dy;
      if (nx < 1 || ny < 1 || nx >= w - 1 || ny >= h - 1) continue;
      const idx = ny * w + nx;
      if (prev[idx] !== -1) continue;
      prev[idx] = y * w + x;
      if (seen && seen[idx] && walkable(map, nx, ny)) {
        hit = idx;
        break;
      }
      q.push(nx, ny);
      if (q.length > 8000) break;
    }
  }
  if (hit < 0) return;
  let cur = hit;
  const start = ty * w + tx;
  while (cur !== start && cur >= 0) {
    clearTile(map, cur % w, Math.floor(cur / w));
    cur = prev[cur];
  }
  clearTile(map, tx, ty);
}

function pickLanding(map, edge, cross) {
  const { w, h } = sizeOf(map);
  const seen = entranceReach(map);
  const doors = map.objects
    .filter((obj) => obj.kind === 'door')
    .map((obj) => ({ tx: Math.floor(obj.x / TILE), ty: Math.floor(obj.y / TILE), x: obj.x, y: obj.y }));
  const forward = { n: [0, 1], s: [0, -1], w: [1, 0], e: [-1, 0] }[edge];
  let best = null;
  let bestScore = Infinity;
  for (let y = 2; y < h - 2; y++) {
    for (let x = 2; x < w - 2; x++) {
      if (!inBand(edge, x, y, w, h, 18)) continue;
      if (!walkable(map, x, y) || !seen[y * w + x]) continue;
      const feetX = x * TILE + 8;
      const feetY = y * TILE + 14;
      if (doors.some((door) => Math.hypot(door.x - feetX, door.y - feetY) < 22)) continue;
      const ahead = doors.some((door) => {
        const dx = door.x - feetX;
        const dy = door.y - feetY;
        const dist = dx * forward[0] + dy * forward[1];
        const side = Math.abs(dx * forward[1] - dy * forward[0]);
        return dist >= -8 && dist < 170 && side < 24;
      });
      if (ahead) continue;
      const along = edge === 'w' || edge === 'e' ? Math.abs(y - cross) : Math.abs(x - cross);
      const inset = edge === 'w' ? x : edge === 'e' ? w - 1 - x : edge === 'n' ? y : h - 1 - y;
      const road = map.ground[y][x] === T.PATH || map.ground[y][x] === T.PATH_B;
      const score = along * 30 + Math.abs(inset - 8) + (road ? 0 : 40);
      if (score < bestScore) {
        bestScore = score;
        best = [x, y];
      }
    }
  }
  if (best) return best;
  const tx = edge === 'w' ? 6 : edge === 'e' ? w - 7 : Math.max(6, Math.min(w - 7, cross));
  const ty = edge === 'n' ? 6 : edge === 's' ? h - 7 : Math.max(6, Math.min(h - 7, cross));
  carveToReachable(map, tx, ty, seen);
  return [tx, ty];
}

function snapLandings(maps) {
  const byId = Object.fromEntries(maps.map((map) => [map.id, map]));
  for (const map of maps) {
    if (!overland(map)) continue;
    const { w, h } = sizeOf(map);
    for (const obj of map.objects) {
      if (obj.kind !== 'door' || !obj.toZone || !byId[obj.toZone] || !overland(byId[obj.toZone])) continue;
      const dest = byId[obj.toZone];
      const tx = Math.floor(obj.x / TILE);
      const ty = Math.floor(obj.y / TILE);
      const edge = opposite(nearestEdge(tx, ty, w, h));
      const cross = edge === 'w' || edge === 'e' ? ty : tx;
      const [lx, ly] = pickLanding(dest, edge, cross);
      obj.toX = lx * TILE + 8;
      obj.toY = ly * TILE + 14;
      for (let dy = -1; dy <= 1; dy++) {
        for (let dx = -1; dx <= 1; dx++) clearTile(dest, lx + dx, ly + dy);
      }
    }
  }
}

function sealUnreachable(map) {
  if (!overland(map)) return 0;
  const { w, h } = sizeOf(map);
  const seen = entranceReach(map);
  let sealed = 0;
  for (let y = 0; y < h; y++) {
    for (let x = 0; x < w; x++) {
      if (map.solid[y][x] || seen[y * w + x]) continue;
      if (!walkable(map, x, y) && map.solid[y][x]) continue;
      if (walkable(map, x, y) || OPEN.has(map.ground[y][x])) {
        if (OPEN.has(map.ground[y][x])) map.ground[y][x] = T.CLIFF;
        map.solid[y][x] = 1;
        sealed += 1;
      }
    }
  }
  return sealed;
}

/** Level allowed at a tile. False means the tile is town and gets no mob. */
export function levelOk(zone, tx, ty, level) {
  if (zone === 'thornhaven') {
    const lane = Math.abs(tx - 128) < 24 && ty > 98 && ty < 230;
    const haven = tx >= 22 && tx <= 86 && ty >= 102 && ty <= 176;
    if (lane || haven) return level >= 1 && level <= 10;
    return level >= 10 && level <= 18;
  }
  if (zone === 'eldenmoor') {
    const inCity = tx >= 65 && tx <= 191 && ty >= 157 && ty <= 245;
    if (inCity) return false;
    return level >= 1 && level <= 10;
  }
  if (zone === 'frostfang') {
    if (ty > 210) return level >= 1 && level <= 12;
    if (ty < 40) return level >= 18 && level <= 20;
    return level >= 10 && level <= 20;
  }
  if (zone === 'badlands') {
    if (ty < 110) return level >= 8 && level <= 14;
    return level >= 14 && level <= 26;
  }
  if (zone === 'bramblebrook') {
    if (ty < 150 && tx > 40 && tx < 220) return level >= 1 && level <= 8;
    return level >= 6 && level <= 16;
  }
  if (zone === 'deeproad') return level >= 8 && level <= 18;
  if (zone === 'ashdeep') return level >= 12 && level <= 22;
  if (zone === 'veilspire') return level >= 22 && level <= 32;
  if (zone === 'saltmere') return level >= 22 && level <= 32;
  if (zone === 'wyrmrest') return level >= 30 && level <= 37;
  if (zone === 'elden_outskirts') {
    if (ty > 160) return level >= 6 && level <= 12;
    return level >= 10 && level <= 18;
  }
  if (zone === 'mistwood') {
    if (tx < 120) return level >= 14 && level <= 22;
    return level >= 20 && level <= 28;
  }
  if (zone === 'ashen_fields') {
    if (tx < 100) return level >= 22 && level <= 30;
    return level >= 28 && level <= 36;
  }
  if (zone === 'kharn_dolum') {
    if (ty > 150) return level >= 32 && level <= 42;
    return level >= 42 && level <= 50;
  }
  if (zone === 'dark_lands') {
    if (ty > 170) return level >= 10 && level <= 18;
    return level >= 16 && level <= 26;
  }
  if (zone === 'illindral') {
    if (ty < 70) return level >= 6 && level <= 14;
    return level >= 1 && level <= 8;
  }
  if (zone === 'gloomreach') {
    if (tx < 150) return level >= 1 && level <= 10;
    return level >= 10 && level <= 20;
  }
  if (zone === 'zasar') {
    if (ty > 150) return level >= 1 && level <= 8;
    return level >= 6 && level <= 12;
  }
  if (zone === 'scalebreak') return level >= 8 && level <= 18;
  if (zone === 'sunder_landing') return level >= 16 && level <= 28;
  if (zone === 'dread_march') return level >= 24 && level <= 40;
  if (zone === 'morzul') {
    if (ty > 170) return level >= 36 && level <= 44;
    return level >= 42 && level <= 50;
  }
  const band = {
    hoffender: [1, 10],
    brightforge: [1, 10],
    canipure: [1, 10],
    grokthul: [1, 10],
    ironhollow: [18, 28],
    valdoria: [16, 26],
    ashfall: [30, 37],
    scalded: [36, 43],
    spires: [42, 50],
    grokthul_peaks: [28, 35],
  }[zone];
  if (!band) return false;
  return level >= band[0] && level <= band[1];
}

const EXTRA = {
  hoffender: ['snow_rat', 'snow_hare', 'ice_beetle', 'frost_spider', 'young_wolf'],
  thornhaven: ['lane_hare', 'gate_rat', 'gate_spider', 'gate_beetle', 'field_deer'],
  eldenmoor: ['meadow_hare', 'gate_rat', 'gate_spider', 'weald_wolf'],
  brightforge: ['slope_hare', 'gate_beetle', 'cinder_beetle', 'snow_rat'],
  canipure: ['reach_hare', 'gate_beetle', 'reach_beetle', 'brook_rat'],
  grokthul: ['hold_hare', 'gate_beetle', 'hold_beetle', 'brook_rat'],
  bramblebrook: ['brook_hare', 'brook_rat', 'brook_beetle', 'brook_spider', 'brook_fox', 'brook_wolf', 'brook_boar', 'row_bandit'],
  ashdeep: ['ash_beetle', 'mine_beetle', 'ash_bandit', 'deep_wolf', 'field_deer'],
  veilspire: ['mist_wolf', 'rune_spider', 'mist_seer', 'mist_deer'],
  deeproad: ['mine_rat', 'mine_beetle', 'mine_spider', 'deep_wolf'],
  saltmere: ['coast_crab', 'salt_wolf', 'wrecker', 'coast_deer'],
  badlands: ['badland_hare', 'badland_boar', 'badland_wolf', 'zorvath_raider', 'zorvath_brute'],
  wyrmrest: ['moor_deer', 'ash_wolf', 'ash_cultist', 'young_drake'],
  frostfang: ['snow_rat', 'snow_hare', 'high_ram'],
  ironhollow: ['hill_deer'],
  valdoria: ['pine_deer'],
  ashfall: ['moor_deer'],
  scalded: ['vale_ram'],
  spires: ['spire_ram'],
  grokthul_peaks: ['peak_ram'],
  elden_outskirts: ['verge_hare', 'verge_fox', 'verge_deer', 'outskirt_wolf', 'outskirt_poacher'],
  mistwood: ['mist_fox', 'road_deer', 'thorn_wolf', 'mist_spider', 'mist_brigand'],
  ashen_fields: ['cinder_beetle_ash', 'ash_doe', 'ashen_wolf', 'field_wraith'],
  kharn_dolum: ['ruin_rat', 'stone_beetle', 'crypt_spider', 'hold_wight'],
  dark_lands: ['night_deer', 'gloom_wolf', 'house_sentry', 'shadow_spider'],
  illindral: ['dusk_hare', 'dusk_rat', 'veil_moth', 'silk_spider', 'house_hound', 'night_blade'],
  gloomreach: ['fen_toad', 'fen_rat', 'bog_hare', 'fen_leech', 'mire_wolf', 'fen_reaver', 'bog_lurker'],
  zasar: ['dust_lizard', 'scrub_hare', 'scale_newt', 'thorn_beetle', 'bone_jackal', 'scrub_wolf', 'dust_boar', 'scale_scout'],
  scalebreak: ['ridge_stag', 'scale_elk', 'ridge_jackal', 'warband_scout', 'scrub_serpent', 'ridge_reaver'],
  sunder_landing: ['harbor_crab', 'salt_beetle', 'dock_wolf', 'landing_corsair'],
  dread_march: ['ash_stag', 'cinder_fox', 'march_wraith', 'shade_hound'],
  morzul: ['crypt_moth', 'grave_beetle', 'seal_wight', 'shadow_knight'],
};

const NAMED = [
  ['ashdeep', 'grum_ashhand', 70, 190],
  ['veilspire', 'vellum_rune', 70, 170],
  ['deeproad', 'cavegrinder', 40, 128],
  ['bramblebrook', 'bramblejack', 180, 210],
  ['saltmere', 'wrecker_holt', 90, 150],
  ['badlands', 'zorvath', 150, 210],
  ['elden_outskirts', 'vesper_outrider', 128, 40],
  ['mistwood', 'thornmaw', 180, 128],
  ['ashen_fields', 'cindrel', 180, 128],
  ['kharn_dolum', 'rune_wight', 128, 90],
  ['kharn_dolum', 'torvak', 128, 40],
  ['dark_lands', 'vexis', 80, 80],
  ['illindral', 'silkmaw', 128, 40],
  ['gloomreach', 'miregullet', 200, 150],
  ['scalebreak', 'scalemaw', 128, 80],
  ['sunder_landing', 'captain_veth', 160, 70],
  ['dread_march', 'pale_cantor', 128, 140],
  ['morzul', 'seal_warden', 128, 110],
  ['morzul', 'vaelen', 128, 48],
];

function addMob(map, tx, ty, def) {
  map.objects.push({
    kind: 'mob',
    name: def.id,
    x: tx * TILE + 8,
    y: ty * TILE + 14,
    defId: def.id,
    sprite: def.sprite,
  });
  map.solid[ty][tx] = 0;
  if (map.scenery?.[ty]) map.scenery[ty][tx] = 0;
}

function nearSafe(map, x, y, radius = 16) {
  for (let dy = -radius; dy <= radius; dy++) {
    for (let dx = -radius; dx <= radius; dx++) {
      if (map.safe?.[y + dy]?.[x + dx]) return true;
    }
  }
  return false;
}

function pickDef(catalog, zone, tx, ty, pool, passiveBias) {
  const legal = pool.filter((id) => catalog[id] && levelOk(zone, tx, ty, catalog[id].level));
  if (!legal.length) return null;
  const passive = legal.filter((id) => catalog[id].aggroRange === 0);
  const hostile = legal.filter((id) => catalog[id].aggroRange > 0);
  const calm = nearSafe(mapSafe(zone, tx, ty), tx, ty) && passive.length && hash(tx, ty, 5) < passiveBias;
  const bag = calm ? passive : hostile.length ? hostile : passive;
  return bag[Math.floor(hash(tx, ty, 9) * bag.length)];
}

function mapSafe(zone, tx, ty) {
  return { zone, tx, ty };
}

function stand(map, tx, ty, zone, level, radius = 14) {
  if (walkable(map, tx, ty) && !map.safe?.[ty]?.[tx] && levelOk(zone, tx, ty, level)) return [tx, ty];
  for (let r = 1; r <= radius; r++) {
    for (let dy = -r; dy <= r; dy++) {
      for (let dx = -r; dx <= r; dx++) {
        if (Math.max(Math.abs(dx), Math.abs(dy)) !== r) continue;
        const x = tx + dx;
        const y = ty + dy;
        if (walkable(map, x, y) && !map.safe?.[y]?.[x] && levelOk(zone, x, y, level)) return [x, y];
      }
    }
  }
  return null;
}

function starterCamps(map, catalog) {
  const spawn = map.objects.find((obj) => obj.kind === 'spawn');
  if (!spawn) return 0;
  const { w, h } = sizeOf(map);
  const sx = Math.floor(spawn.x / TILE);
  const sy = Math.floor(spawn.y / TILE);
  const seen = new Uint8Array(w * h);
  const gates = [];
  const qq = [[sx, sy]];
  if (map.safe?.[sy]?.[sx]) seen[sy * w + sx] = 1;
  for (let i = 0; i < qq.length; i++) {
    const [x, y] = qq[i];
    for (const [dx, dy] of [[1, 0], [-1, 0], [0, 1], [0, -1]]) {
      const nx = x + dx;
      const ny = y + dy;
      if (ny < 0 || nx < 0 || ny >= h || nx >= w) continue;
      if (map.safe?.[ny]?.[nx]) {
        const idx = ny * w + nx;
        if (!seen[idx]) {
          seen[idx] = 1;
          qq.push([nx, ny]);
        }
      } else if (walkable(map, nx, ny)) gates.push([nx, ny]);
    }
  }
  const ids = EXTRA[map.id] ?? [];
  let placed = 0;
  const used = new Set();
  for (const [gx, gy] of gates) {
    if (placed >= 10) break;
    if (hash(gx, gy, 4) > 0.22) continue;
    const id = ids[placed % ids.length];
    const def = catalog[id];
    if (!def) continue;
    const spot = stand(map, gx, gy, map.id, def.level, 6);
    if (!spot) continue;
    const key = `${spot[0]},${spot[1]}`;
    if (used.has(key)) continue;
    used.add(key);
    addMob(map, spot[0], spot[1], def);
    placed += 1;
  }
  return placed;
}

function placeNamed(map, catalog) {
  for (const [zone, id, tx, ty] of NAMED) {
    if (zone !== map.id) continue;
    const def = catalog[id];
    if (!def) throw new Error(`missing named ${id}`);
    if (map.objects.some((obj) => obj.defId === id)) continue;
    const spot = stand(map, tx, ty, map.id, def.level);
    if (!spot) throw new Error(`${id} has nowhere to stand in ${map.id}`);
    addMob(map, spot[0], spot[1], def);
  }
}

function covered(mobs, x, y, gap) {
  for (const mob of mobs) {
    if (Math.max(Math.abs(mob[0] - x), Math.abs(mob[1] - y)) <= gap) return true;
  }
  return false;
}

function fillCoverage(map, catalog) {
  if (!overland(map)) return 0;
  const { w, h } = sizeOf(map);
  const generic = (id) => {
    const def = catalog[id];
    return Boolean(def) && !def.named && !def.rare;
  };
  const present = map.objects.filter((obj) => obj.kind === 'mob').map((obj) => obj.defId);
  const pool = [...new Set([...(EXTRA[map.id] ?? []), ...present])].filter(generic);
  const mobs = map.objects
    .filter((obj) => obj.kind === 'mob')
    .map((obj) => [Math.floor(obj.x / TILE), Math.floor(obj.y / TILE)]);
  let placed = 0;
  for (let y = 3; y < h - 3; y += 6) {
    for (let x = 3; x < w - 3; x += 6) {
      if (!walkable(map, x, y) || map.safe?.[y]?.[x]) continue;
      if (!levelOk(map.id, x, y, 1) && !pool.some((id) => catalog[id] && levelOk(map.id, x, y, catalog[id].level))) continue;
      if (covered(mobs, x, y, PHONE_GAP)) continue;
      const calm = nearSafe(map, x, y);
      const legal = pool.filter((id) => catalog[id] && levelOk(map.id, x, y, catalog[id].level));
      if (!legal.length) continue;
      const passive = legal.filter((id) => catalog[id].aggroRange === 0);
      const hostile = legal.filter((id) => catalog[id].aggroRange > 0);
      const bag = calm && passive.length && hash(x, y, 6) < 0.72 ? passive : hostile.length ? hostile : passive;
      const id = bag[Math.floor(hash(x, y, 8) * bag.length)];
      const spot = stand(map, x, y, map.id, catalog[id].level);
      if (!spot || covered(mobs, spot[0], spot[1], 2)) continue;
      if (covered(mobs, spot[0], spot[1], PHONE_GAP) && hash(x, y, 2) > 0.15) continue;
      addMob(map, spot[0], spot[1], catalog[id]);
      mobs.push(spot);
      placed += 1;
    }
  }
  const { w: width, h: height } = sizeOf(map);
  const mark = () => {
    const cov = new Uint8Array(width * height);
    for (const [mx, my] of mobs) {
      for (let dy = -PHONE_GAP; dy <= PHONE_GAP; dy++) {
        for (let dx = -PHONE_GAP; dx <= PHONE_GAP; dx++) {
          const x = mx + dx;
          const y = my + dy;
          if (x < 0 || y < 0 || x >= width || y >= height) continue;
          cov[y * width + x] = 1;
        }
      }
    }
    return cov;
  };
  let cov = mark();
  for (let y = 1; y < height - 1; y++) {
    for (let x = 1; x < width - 1; x++) {
      if (cov[y * width + x]) continue;
      if (!walkable(map, x, y) || map.safe?.[y]?.[x]) continue;
      const legal = pool.filter((id) => catalog[id] && levelOk(map.id, x, y, catalog[id].level));
      if (!legal.length) continue;
      const passive = legal.filter((id) => catalog[id].aggroRange === 0);
      const hostile = legal.filter((id) => catalog[id].aggroRange > 0);
      const calm = nearSafe(map, x, y);
      const bag = calm && passive.length && hash(x, y, 7) < 0.72 ? passive : hostile.length ? hostile : passive;
      const id = bag[Math.floor(hash(x, y, 11) * bag.length)];
      addMob(map, x, y, catalog[id]);
      mobs.push([x, y]);
      for (let dy = -PHONE_GAP; dy <= PHONE_GAP; dy++) {
        for (let dx = -PHONE_GAP; dx <= PHONE_GAP; dx++) {
          const xx = x + dx;
          const yy = y + dy;
          if (xx < 0 || yy < 0 || xx >= width || yy >= height) continue;
          cov[yy * width + xx] = 1;
        }
      }
      placed += 1;
    }
  }
  return placed;
}

/** Named and rare mobs are bosses. The filler must not copy them. Keep the lair closest to the planned spot. */
function keepOneBoss(map, catalog) {
  const groups = new Map();
  for (const obj of map.objects) {
    if (obj.kind !== 'mob') continue;
    const def = catalog[obj.defId];
    if (!def?.named && !def?.rare) continue;
    const list = groups.get(obj.defId) ?? [];
    list.push(obj);
    groups.set(obj.defId, list);
  }
  const drop = new Set();
  for (const [id, list] of groups) {
    if (list.length <= 1) continue;
    const want = NAMED.find((row) => row[0] === map.id && row[1] === id);
    let keep = list[0];
    if (want) {
      let best = Infinity;
      for (const obj of list) {
        const tx = Math.floor(obj.x / TILE);
        const ty = Math.floor(obj.y / TILE);
        const dist = Math.abs(tx - want[2]) + Math.abs(ty - want[3]);
        if (dist < best) {
          best = dist;
          keep = obj;
        }
      }
    }
    for (const obj of list) if (obj !== keep) drop.add(obj);
  }
  if (drop.size) map.objects = map.objects.filter((obj) => !drop.has(obj));
  return drop.size;
}

function buryMobs(map) {
  map.objects = map.objects.filter((obj) => {
    if (obj.kind !== 'mob') return true;
    const tx = Math.floor(obj.x / TILE);
    const ty = Math.floor(obj.y / TILE);
    return walkable(map, tx, ty);
  });
}

const LINKS = [
  ['brightforge', 'To Ashdeep', 128, 246, 'ashdeep'],
  ['brightforge', 'The Deeproad', 48, 230, 'deeproad'],
  ['valdoria', 'To Saltmere', 128, 246, 'saltmere'],
  ['ironhollow', 'To Bramblebrook', 136, 246, 'bramblebrook'],
  ['canipure', 'To Bramblebrook', 128, 246, 'bramblebrook'],
  ['grokthul', 'To the Badlands', 128, 246, 'badlands'],
  ['grokthul_peaks', 'To the Badlands', 16, 140, 'badlands'],
  ['ashfall', 'To Veilspire', 16, 128, 'veilspire'],
  ['eldenmoor', 'To the Outskirts', 128, 8, 'elden_outskirts'],
];

function ensureLinks(maps) {
  const byId = Object.fromEntries(maps.map((map) => [map.id, map]));
  for (const [zone, name, tx, ty, toZone] of LINKS) {
    const map = byId[zone];
    const dest = byId[toZone];
    if (!map || !dest) throw new Error(`link ${zone} -> ${toZone} is missing a map`);
    let door = map.objects.find((obj) => obj.kind === 'door' && obj.toZone === toZone && obj.name === name);
    if (!door) {
      const seen = entranceReach(map);
      clearTile(map, tx, ty);
      carveToReachable(map, tx, ty, seen);
      door = {
        kind: 'door',
        name,
        x: tx * TILE + 8,
        y: ty * TILE + 14,
        toZone,
        toX: 8,
        toY: 14,
        sprite: 'sign_wilds',
      };
      map.objects.push(door);
    }
  }
  for (const map of maps) {
    map.objects = map.objects.filter((obj) => !(obj.kind === 'seam' && (obj.name === 'Ashdeep' || obj.name === 'Veilspire')));
  }
}

export function fixWorld(maps) {
  const catalog = loadMobs();
  ensureLinks(maps);
  snapLandings(maps);
  let sealed = 0;
  for (const map of maps) sealed += sealUnreachable(map);
  for (const map of maps) buryMobs(map);
  let bosses = 0;
  for (const map of maps) bosses += keepOneBoss(map, catalog);
  let starters = 0;
  let named = 0;
  let filled = 0;
  for (const map of maps) {
    if (!overland(map)) continue;
    if (EXTRA[map.id] && ['hoffender', 'thornhaven', 'eldenmoor', 'brightforge', 'canipure', 'grokthul', 'bramblebrook', 'illindral', 'gloomreach', 'zasar'].includes(map.id)) {
      starters += starterCamps(map, catalog);
    }
    placeNamed(map, catalog);
    named += 1;
    filled += fillCoverage(map, catalog);
  }
  console.log(`world-fix sealed ${sealed} starter camps ${starters} filled ${filled} bosses trimmed ${bosses}`);
  return { sealed, starters, filled, named };
}
