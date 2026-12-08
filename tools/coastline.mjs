/**
 * Organic shorelines for every sea that touches a map edge.
 * The same noise runs every build, so the coast does not drift between saves.
 * Docks, roads, yards, and doors stay put. A cove that would cut a town off
 * is opened again. Players who saved on a tile the tide took are moved by
 * nearestStand when the save loads.
 */
import { T, TILE } from './frostmere-map.mjs';

const SOFT = new Set([
  T.SNOW, T.SNOW_B, T.SNOW_C, T.GRASS, T.GRASS_B, T.MUD, T.SLUSH, T.FARM,
  T.PINE_GROUND, T.DEEP_SNOW, T.ROCK_GROUND, T.SAND, T.CLIFF,
]);

/** Water this close to the map edge stays water, so ferries still find the pier. */
const EDGE_KEEP = 20;

const PROFILE = {
  hoffender: { amp: 4, salt: 21 },
  thornhaven: { amp: 10, salt: 14 },
  valdoria: { amp: 7, salt: 18 },
  eldenmoor: { amp: 8, salt: 22 },
  canipure: { amp: 11, salt: 31 },
  saltmere: { amp: 14, salt: 44 },
  sunder_landing: { amp: 10, salt: 55, cove: true },
};

function hash(x, y, salt = 0) {
  let n = Math.imul((x | 0) + 1 + salt * 131, 0x9e3779b1) ^ Math.imul((y | 0) + 1, 0x85ebca6b);
  n = Math.imul(n ^ (n >>> 16), 0xc2b2ae35);
  return ((n >>> 0) % 10000) / 10000;
}

function fade(t) {
  return t * t * (3 - 2 * t);
}

function valueNoise(x, y, salt) {
  const x0 = Math.floor(x);
  const y0 = Math.floor(y);
  const sx = fade(x - x0);
  const sy = fade(y - y0);
  const n00 = hash(x0, y0, salt);
  const n10 = hash(x0 + 1, y0, salt);
  const n01 = hash(x0, y0 + 1, salt);
  const n11 = hash(x0 + 1, y0 + 1, salt);
  return n00 + (n10 - n00) * sx + (n01 - n00) * sy + (n00 - n10 - n01 + n11) * sx * sy;
}

function field(x, y, salt) {
  const low = valueNoise(x / 26, y / 26, salt) * 2 - 1;
  const mid = valueNoise(x / 10, y / 10, salt + 4) * 2 - 1;
  const jag = valueNoise(x / 4.2, y / 4.2, salt + 11) * 2 - 1;
  return { curve: low * 0.72 + mid * 0.28, jag };
}

function isWater(tile) {
  return tile === T.WATER || tile === T.WATER_B;
}

function kindAt(x, y, salt, zone) {
  const n = valueNoise(x / 16, y / 16, salt + 9);
  if (zone === 'hoffender') return y < 96 || n > 0.58 ? 'rock' : 'sand';
  if (zone === 'valdoria') return n > 0.42 ? 'rock' : 'sand';
  if (zone === 'canipure') return n > 0.68 ? 'rock' : 'sand';
  if (zone === 'eldenmoor') return n > 0.72 ? 'rock' : 'sand';
  return n > 0.8 ? 'rock' : 'sand';
}

function shoreId(kind, mask) {
  return (kind === 'rock' ? T.ROCK_SHORE : T.SAND_SHORE) + mask;
}

function overland(map) {
  return map?.ground && map.ground.length >= 200 && map.ground[0].length >= 200;
}

function setWater(map, x, y) {
  map.ground[y][x] = (x + y) % 2 === 0 ? T.WATER : T.WATER_B;
  map.solid[y][x] = 1;
  if (map.scenery?.[y]) map.scenery[y][x] = 0;
}

function setLand(map, x, y, kind) {
  map.ground[y][x] = kind === 'rock' ? T.ROCK_GROUND : T.SAND;
  map.solid[y][x] = 0;
  if (map.safe?.[y]) map.safe[y][x] = 0;
  if (map.scenery?.[y]) map.scenery[y][x] = 0;
}

function markSea(ground) {
  const h = ground.length;
  const w = ground[0].length;
  const sea = Array.from({ length: h }, () => new Uint8Array(w));
  const q = [];
  const push = (x, y) => {
    if (y < 0 || x < 0 || y >= h || x >= w || sea[y][x] || !isWater(ground[y][x])) return;
    sea[y][x] = 1;
    q.push(x, y);
  };
  for (let x = 0; x < w; x++) {
    for (const y of [0, 1, 2, h - 1, h - 2, h - 3]) push(x, y);
  }
  for (let y = 0; y < h; y++) {
    for (const x of [0, 1, 2, w - 1, w - 2, w - 3]) push(x, y);
  }
  for (let i = 0; i < q.length; i += 2) {
    const x = q[i];
    const y = q[i + 1];
    push(x + 1, y);
    push(x - 1, y);
    push(x, y + 1);
    push(x, y - 1);
  }
  let count = 0;
  for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) if (sea[y][x]) count++;
  return { sea, count };
}

function buildLocked(map) {
  const h = map.ground.length;
  const w = map.ground[0].length;
  const locked = Array.from({ length: h }, () => new Uint8Array(w));
  const lock = (x, y) => {
    if (y >= 0 && x >= 0 && y < h && x < w) locked[y][x] = 1;
  };
  for (let y = 0; y < h; y++) {
    for (let x = 0; x < w; x++) {
      if (x === 0 || y === 0 || x === w - 1 || y === h - 1) lock(x, y);
      if (map.safe?.[y]?.[x]) lock(x, y);
      const tile = map.ground[y][x];
      if (!isWater(tile) && !SOFT.has(tile)) lock(x, y);
    }
  }
  for (const obj of map.objects ?? []) {
    if (obj.kind === 'mob' || obj.kind === 'label') continue;
    const tx = Math.floor(obj.x / TILE);
    const ty = Math.floor(obj.y / TILE);
    const radius = obj.kind === 'prop' ? 1 : 2;
    for (let dy = -radius; dy <= radius; dy++) {
      for (let dx = -radius; dx <= radius; dx++) lock(tx + dx, ty + dy);
    }
  }
  return locked;
}

function walkable(map, x, y) {
  if (!map.ground[y] || map.ground[y][x] === undefined) return false;
  if (map.solid[y][x]) return false;
  const tile = map.ground[y][x];
  if (isWater(tile) || tile === T.CLIFF) return false;
  return true;
}

function reachFrom(map) {
  const h = map.ground.length;
  const w = map.ground[0].length;
  const seen = new Uint8Array(w * h);
  const q = [];
  const push = (x, y) => {
    if (!walkable(map, x, y)) return;
    const i = y * w + x;
    if (seen[i]) return;
    seen[i] = 1;
    q.push(x, y);
  };
  for (const obj of map.objects ?? []) {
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

function distances(ground, sea) {
  const h = ground.length;
  const w = ground[0].length;
  const distSea = Array.from({ length: h }, () => new Uint8Array(w).fill(255));
  const distLand = Array.from({ length: h }, () => new Uint8Array(w).fill(255));
  const qSea = [];
  const qLand = [];
  const seaAt = (x, y) => sea[y]?.[x] === 1;
  for (let y = 1; y < h - 1; y++) {
    for (let x = 1; x < w - 1; x++) {
      const beside = seaAt(x - 1, y) || seaAt(x + 1, y) || seaAt(x, y - 1) || seaAt(x, y + 1);
      if (sea[y][x]) {
        if (!seaAt(x - 1, y) || !seaAt(x + 1, y) || !seaAt(x, y - 1) || !seaAt(x, y + 1)) {
          distLand[y][x] = 1;
          qLand.push(x, y);
        }
      } else if (beside) {
        distSea[y][x] = 1;
        qSea.push(x, y);
      }
    }
  }
  const grow = (q, dist, intoSea) => {
    for (let i = 0; i < q.length; i += 2) {
      const x = q[i];
      const y = q[i + 1];
      const next = dist[y][x] + 1;
      if (next > 40) continue;
      for (const [dx, dy] of [[1, 0], [-1, 0], [0, 1], [0, -1]]) {
        const nx = x + dx;
        const ny = y + dy;
        if (ny < 0 || nx < 0 || ny >= h || nx >= w || dist[ny][nx] <= next) continue;
        if (seaAt(nx, ny) !== intoSea) continue;
        dist[ny][nx] = next;
        q.push(nx, ny);
      }
    }
  };
  grow(qSea, distSea, false);
  grow(qLand, distLand, true);
  return { distSea, distLand };
}

function digSouthwestCove(map, locked) {
  const h = map.ground.length;
  const w = map.ground[0].length;
  const pour = (x, y) => {
    if (x < 1 || y < 1 || x >= w - 1 || y >= h - 1) return;
    if (locked[y][x] || !SOFT.has(map.ground[y][x])) return;
    setWater(map, x, y);
  };
  for (let y = 168; y <= 246; y++) {
    const n = valueNoise(y / 9, 2.2, 77);
    const edge = 7 + Math.round((n * 2 - 0.2) * 8);
    for (let x = 1; x < edge && x < 34; x++) pour(x, y);
  }
  for (let y = 223; y <= 238; y++) {
    const n = valueNoise(y / 6, 1.4, 81);
    const edge = 12 + Math.round(n * 12);
    for (let x = 4; x < edge && x < 32; x++) pour(x, y);
  }
}

function applyNoise(map, locked, sea, dist, profile) {
  const h = map.ground.length;
  const w = map.ground[0].length;
  const { amp, salt } = profile;
  const points = [];
  for (let y = 1; y < h - 1; y++) {
    for (let x = 1; x < w - 1; x++) {
      if (locked[y][x]) continue;
      const { curve, jag } = field(x, y, salt);
      if (!sea[y][x]) {
        if (!SOFT.has(map.ground[y][x])) continue;
        const d = dist.distSea[y][x];
        if (d === 255) continue;
        const reach = Math.max(0, curve) * amp + (jag > 0.32 ? 1 : 0);
        if (d <= reach && d <= amp + 1) setWater(map, x, y);
        continue;
      }
      const inset = Math.min(x, y, w - 1 - x, h - 1 - y);
      if (inset <= EDGE_KEEP) continue;
      const d = dist.distLand[y][x];
      if (d === 255) continue;
      const reach = Math.max(0, -curve) * amp * 0.7 + (jag < -0.42 ? 1 : 0);
      if (d <= reach && d <= amp) points.push([x, y, d]);
    }
  }
  points.sort((a, b) => a[2] - b[2]);
  for (const [x, y] of points) {
    if (!isWater(map.ground[y][x]) || locked[y][x]) continue;
    const landNeighbor = [[1, 0], [-1, 0], [0, 1], [0, -1]].some(([dx, dy]) => {
      const tile = map.ground[y + dy]?.[x + dx];
      return tile !== undefined && !isWater(tile);
    });
    if (!landNeighbor) continue;
    setLand(map, x, y, kindAt(x, y, salt, map.id));
  }
}

function carveInlets(map, locked, sea, salt) {
  const h = map.ground.length;
  const w = map.ground[0].length;
  const used = [];
  const near = (x, y) => used.some(([ux, uy]) => Math.max(Math.abs(ux - x), Math.abs(uy - y)) < 18);
  const seaAt = (x, y) => sea[y]?.[x] === 1;
  for (let y = 2; y < h - 2; y++) {
    for (let x = 2; x < w - 2; x++) {
      if (locked[y][x] || isWater(map.ground[y][x]) || !SOFT.has(map.ground[y][x])) continue;
      let inland = null;
      if (seaAt(x - 1, y)) inland = [1, 0];
      else if (seaAt(x + 1, y)) inland = [-1, 0];
      else if (seaAt(x, y - 1)) inland = [0, 1];
      else if (seaAt(x, y + 1)) inland = [0, -1];
      if (!inland || hash(x, y, salt + 2) < 0.978 || near(x, y)) continue;
      used.push([x, y]);
      const [ix, iy] = inland;
      const len = 3 + Math.floor(hash(x, y, salt + 3) * 3);
      for (let s = 0; s < len; s++) {
        const width = s < 2 ? 1 : s < 4 ? 1 : 0;
        const cx = x + ix * (s + 1);
        const cy = y + iy * (s + 1);
        for (let woff = -width; woff <= width; woff++) {
          const tx = cx + iy * woff;
          const ty = cy + ix * woff;
          if (tx < 1 || ty < 1 || tx >= w - 1 || ty >= h - 1) continue;
          if (locked[ty][tx] || !SOFT.has(map.ground[ty][tx])) continue;
          setWater(map, tx, ty);
        }
      }
    }
  }
}

function breakStraights(map, locked) {
  const h = map.ground.length;
  const w = map.ground[0].length;
  const { sea } = markSea(map.ground);
  const soft = (x, y) => y > 0 && x > 0 && y < h - 1 && x < w - 1 && !locked[y][x] && SOFT.has(map.ground[y][x]) && !isWater(map.ground[y][x]);
  const wet = (x, y) => sea[y]?.[x] === 1;
  const nick = (x, y, dx, dy, depth) => {
    for (let d = 0; d < depth; d++) {
      const tx = x + dx * d;
      const ty = y + dy * d;
      if (!soft(tx, ty)) return;
      setWater(map, tx, ty);
    }
  };
  for (let x = 1; x < w - 1; x++) {
      let y = 1;
      while (y < h - 1) {
        const west = wet(x - 1, y) && soft(x, y);
        const east = wet(x + 1, y) && soft(x, y);
        if (!west && !east) {
          y++;
          continue;
        }
        const waterWest = west;
        let y2 = y + 1;
        while (y2 < h - 1 && soft(x, y2) && (waterWest ? wet(x - 1, y2) : wet(x + 1, y2))) y2++;
        if (y2 - y >= 6) {
          const dx = waterWest ? 1 : -1;
          for (let i = y + 1; i < y2 - 1; i += 3) {
            const depth = hash(x, i, 19) > 0.45 ? 2 : 1;
            nick(x, i, dx, 0, depth);
            if (hash(x, i, 23) > 0.55) nick(x, i - 1, dx, 0, 1);
          }
        }
        y = Math.max(y + 1, y2);
      }
    }
    for (let y = 1; y < h - 1; y++) {
      let x = 1;
      while (x < w - 1) {
        const north = wet(x, y - 1) && soft(x, y);
        const south = wet(x, y + 1) && soft(x, y);
        if (!north && !south) {
          x++;
          continue;
        }
        const waterNorth = north;
        let x2 = x + 1;
        while (x2 < w - 1 && soft(x2, y) && (waterNorth ? wet(x2, y - 1) : wet(x2, y + 1))) x2++;
        if (x2 - x >= 6) {
          const dy = waterNorth ? 1 : -1;
          for (let i = x + 1; i < x2 - 1; i += 3) {
            const depth = hash(i, y, 19) > 0.45 ? 2 : 1;
            nick(i, y, 0, dy, depth);
            if (hash(i, y, 23) > 0.55) nick(i - 1, y, 0, dy, 1);
          }
        }
        x = Math.max(x + 1, x2);
      }
    }
}

function repairCuts(map, before, origG) {
  const h = map.ground.length;
  const w = map.ground[0].length;
  const changedWater = (x, y) => {
    const tile = map.ground[y][x];
    const was = origG[y][x];
    return isWater(tile) && !isWater(was);
  };
  const restore = (x, y) => {
    if (!changedWater(x, y)) return;
    map.ground[y][x] = origG[y][x];
    map.solid[y][x] = 0;
    if (map.ground[y][x] === T.CLIFF) map.solid[y][x] = 1;
    if (map.scenery?.[y]) map.scenery[y][x] = 0;
  };
  for (let pass = 0; pass < 24; pass++) {
    const after = reachFrom(map);
    const lost = new Uint8Array(w * h);
    let any = false;
    for (let i = 0; i < before.length; i++) {
      if (!before[i]) continue;
      const x = i % w;
      const y = (i / w) | 0;
      if (!walkable(map, x, y) || after[i]) continue;
      lost[i] = 1;
      any = true;
    }
    if (!any) break;
    const prev = new Int32Array(w * h);
    prev.fill(-1);
    const q = [];
    for (let i = 0; i < after.length; i++) {
      if (!after[i]) continue;
      prev[i] = -2;
      q.push(i);
    }
    let hit = -1;
    for (let qi = 0; qi < q.length && hit < 0; qi++) {
      const i = q[qi];
      const x = i % w;
      const y = (i / w) | 0;
      for (const [dx, dy] of [[1, 0], [-1, 0], [0, 1], [0, -1]]) {
        const nx = x + dx;
        const ny = y + dy;
        if (nx < 1 || ny < 1 || nx >= w - 1 || ny >= h - 1) continue;
        const ni = ny * w + nx;
        if (prev[ni] !== -1) continue;
        if (!walkable(map, nx, ny) && !changedWater(nx, ny)) continue;
        prev[ni] = i;
        if (lost[ni]) {
          hit = ni;
          break;
        }
        q.push(ni);
      }
    }
    if (hit < 0) break;
    let cur = hit;
    while (cur >= 0 && prev[cur] !== -2) {
      restore(cur % w, (cur / w) | 0);
      cur = prev[cur];
    }
  }
  const after = reachFrom(map);
  for (let y = 1; y < h - 1; y++) {
    for (let x = 1; x < w - 1; x++) {
      if (!walkable(map, x, y) || after[y * w + x]) continue;
      if (!isWater(origG[y][x])) continue;
      setWater(map, x, y);
    }
  }
}

function dryFooting(map, origG) {
  const h = map.ground.length;
  const w = map.ground[0].length;
  for (const obj of map.objects ?? []) {
    if (obj.kind === 'mob' || obj.kind === 'label') continue;
    const tx = Math.floor(obj.x / TILE);
    const ty = Math.floor(obj.y / TILE);
    for (let dy = -1; dy <= 1; dy++) {
      for (let dx = -1; dx <= 1; dx++) {
        const x = tx + dx;
        const y = ty + dy;
        if (!map.ground[y] || !isWater(map.ground[y][x]) || isWater(origG[y][x])) continue;
        map.ground[y][x] = SOFT.has(origG[y][x]) ? origG[y][x] : T.PATH;
        map.solid[y][x] = 0;
        if (map.scenery?.[y]) map.scenery[y][x] = 0;
      }
    }
    if (isWater(map.ground[ty]?.[tx])) {
      throw new Error(`${map.id} ${obj.kind} ${obj.name} is still in the water at ${tx},${ty}`);
    }
  }
}

function paintEdges(map, locked, salt) {
  const h = map.ground.length;
  const w = map.ground[0].length;
  const { sea } = markSea(map.ground);
  const maskAt = (x, y) => {
    let mask = 0;
    if (sea[y - 1]?.[x]) mask |= 1;
    if (sea[y]?.[x + 1]) mask |= 2;
    if (sea[y + 1]?.[x]) mask |= 4;
    if (sea[y]?.[x - 1]) mask |= 8;
    return mask;
  };
  for (let y = 1; y < h - 1; y++) {
    for (let x = 1; x < w - 1; x++) {
      if (sea[y][x] || map.safe?.[y]?.[x]) continue;
      const tile = map.ground[y][x];
      if (!SOFT.has(tile) || tile === T.CLIFF) continue;
      const mask = maskAt(x, y);
      const kind = kindAt(x, y, salt, map.id);
      if (mask) {
        map.ground[y][x] = shoreId(kind, mask);
        if (map.scenery?.[y]?.[x]) {
          map.scenery[y][x] = 0;
          map.solid[y][x] = 0;
        }
        const waters = [mask & 1, mask & 2, mask & 4, mask & 8].filter(Boolean).length;
        if (kind === 'rock' && waters >= 3 && !locked[y][x] && map.solid[y][x] === 0) {
          const landNeighbors = [[1, 0], [-1, 0], [0, 1], [0, -1]].filter(([dx, dy]) => walkable(map, x + dx, y + dy)).length;
          if (landNeighbors <= 1) map.solid[y][x] = 1;
        }
        continue;
      }
      const beside = maskAt(x - 1, y) || maskAt(x + 1, y) || maskAt(x, y - 1) || maskAt(x, y + 1);
      if (!beside) continue;
      if (map.solid[y][x]) continue;
      map.ground[y][x] = kind === 'rock' ? T.ROCK_GROUND : T.SAND;
    }
  }
  let stacks = 0;
  for (let y = 3; y < h - 3; y++) {
    for (let x = 3; x < w - 3; x++) {
      if (!sea[y][x] || hash(x, y, salt + 6) < 0.9975) continue;
      const clear = [[0, 0], [1, 0], [-1, 0], [0, 1], [0, -1], [2, 0], [-2, 0], [0, 2], [0, -2]].every(([dx, dy]) => sea[y + dy]?.[x + dx]);
      if (!clear) continue;
      map.ground[y][x] = T.STACK;
      map.solid[y][x] = 1;
      stacks++;
    }
  }
  return stacks;
}

function sculptMap(map) {
  const profile = PROFILE[map.id] ?? { amp: 8, salt: 17 };
  const locked = buildLocked(map);
  const beforeSea = markSea(map.ground);
  if (beforeSea.count < 80) return null;
  const origG = map.ground.map((row) => row.slice());
  const before = reachFrom(map);
  if (profile.cove) digSouthwestCove(map, locked);
  const seaNow = markSea(map.ground);
  const dist = distances(map.ground, seaNow.sea);
  applyNoise(map, locked, seaNow.sea, dist, profile);
  if (profile.amp > 4) carveInlets(map, locked, markSea(map.ground).sea, profile.salt);
  repairCuts(map, before, origG);
  // Shallow nicks only. A second repair would lay the straight beach back.
  breakStraights(map, locked);
  breakStraights(map, locked);
  dryFooting(map, origG);
  const stacks = paintEdges(map, locked, profile.salt);
  dryFooting(map, origG);
  return { sea: beforeSea.count, stacks };
}

export function sculptCoasts(maps) {
  const lines = [];
  for (const map of maps) {
    if (!overland(map)) continue;
    const shaped = sculptMap(map);
    if (!shaped) continue;
    lines.push(`${map.id} sea ${shaped.sea} stacks ${shaped.stacks}`);
  }
  if (lines.length) console.log(`coasts ${lines.join('; ')}`);
  return lines;
}
