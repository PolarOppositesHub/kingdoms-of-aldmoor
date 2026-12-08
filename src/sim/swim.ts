/**
 * Swimmable water, derived from the canon maps. Tile art and collision stay
 * as authored: rivers, lakes, and coastal shallows open for the player and
 * pets; deep ocean and the map border stay closed.
 */

/** Ground ids for open water. Ice, docks, and cliffs are not water. */
export const WATER_IDS = [7, 8];

/**
 * How many tiles of ocean, measured in Chebyshev steps from shore, can be
 * swum. Farther water is deep and blocks movement. Inland lakes and rivers
 * that do not touch the map border are swimmable all the way across.
 */
export const SHOAL = 5;

/** Swim pace relative to walking. */
export const SWIM_SPEED = 0.45;

export interface SwimSource {
  width: number;
  height: number;
  collision: Uint8Array;
  ground: Uint16Array;
}

function isWaterId(id: number): boolean {
  return id === 7 || id === 8;
}

/**
 * Build the swim mask. A 1 means a player or pet may occupy that tile.
 * Mobs and townsfolk keep using the collision layer, where water stays solid.
 */
export function deriveSwim(map: SwimSource): Uint8Array {
  const w = map.width;
  const h = map.height;
  const n = w * h;
  const swim = new Uint8Array(n);
  if (w < 3 || h < 3) return swim;

  const water = new Uint8Array(n);
  for (let i = 0; i < n; i++) {
    if (isWaterId(map.ground[i] ?? 0)) water[i] = 1;
  }

  // Chebyshev distance to the nearest non-water tile. Expansion stops once
  // a tile is past the shoal; anything still unset is deep.
  const dist = new Int16Array(n);
  dist.fill(-1);
  const queue: number[] = [];
  for (let i = 0; i < n; i++) {
    if (water[i]) continue;
    dist[i] = 0;
    queue.push(i);
  }
  for (let qi = 0; qi < queue.length; qi++) {
    const i = queue[qi] ?? 0;
    const d = dist[i] ?? 0;
    if (d >= SHOAL) continue;
    const x = i % w;
    const y = (i / w) | 0;
    for (let dy = -1; dy <= 1; dy++) {
      for (let dx = -1; dx <= 1; dx++) {
        if (dx === 0 && dy === 0) continue;
        const nx = x + dx;
        const ny = y + dy;
        if (nx < 0 || ny < 0 || nx >= w || ny >= h) continue;
        const ni = ny * w + nx;
        if (dist[ni] !== -1) continue;
        dist[ni] = d + 1;
        queue.push(ni);
      }
    }
  }

  // Coastal sea is any water body that reaches the map edge. The authored
  // coast often ends in a cliff on the border row, so "reaches the edge"
  // includes water inset by a tile or two. Inland lakes and rivers do not,
  // and those stay swimmable across their whole width.
  const ocean = new Uint8Array(n);
  const seen = new Uint8Array(n);
  const stack: number[] = [];
  const comp: number[] = [];
  for (let i = 0; i < n; i++) {
    if (!water[i] || seen[i]) continue;
    stack.length = 0;
    comp.length = 0;
    stack.push(i);
    seen[i] = 1;
    let coastal = false;
    while (stack.length) {
      const c = stack.pop() ?? 0;
      comp.push(c);
      const x = c % w;
      const y = (c / w) | 0;
      if (Math.min(x, y, w - 1 - x, h - 1 - y) <= 2) coastal = true;
      if (x > 0 && water[c - 1] && !seen[c - 1]) {
        seen[c - 1] = 1;
        stack.push(c - 1);
      }
      if (x + 1 < w && water[c + 1] && !seen[c + 1]) {
        seen[c + 1] = 1;
        stack.push(c + 1);
      }
      if (y > 0 && water[c - w] && !seen[c - w]) {
        seen[c - w] = 1;
        stack.push(c - w);
      }
      if (y + 1 < h && water[c + w] && !seen[c + w]) {
        seen[c + w] = 1;
        stack.push(c + w);
      }
    }
    if (!coastal) continue;
    for (const c of comp) ocean[c] = 1;
  }

  const candidate = new Uint8Array(n);
  for (let y = 1; y < h - 1; y++) {
    for (let x = 1; x < w - 1; x++) {
      const i = y * w + x;
      if (!water[i]) continue;
      if (ocean[i] && ((dist[i] ?? -1) < 1 || (dist[i] ?? -1) > SHOAL)) continue;
      candidate[i] = 1;
    }
  }

  // Only water a walker can actually enter, 4-connected from open ground.
  // Diagonal pockets beside a wall are left solid so nobody gets wedged.
  const reach: number[] = [];
  for (let i = 0; i < n; i++) {
    if (map.collision[i] === 0) reach.push(i);
  }
  const visited = new Uint8Array(n);
  for (const i of reach) visited[i] = 1;
  for (let qi = 0; qi < reach.length; qi++) {
    const i = reach[qi] ?? 0;
    const x = i % w;
    const y = (i / w) | 0;
    const next = [x > 0 ? i - 1 : -1, x + 1 < w ? i + 1 : -1, y > 0 ? i - w : -1, y + 1 < h ? i + w : -1];
    for (const ni of next) {
      if (ni < 0 || visited[ni] || !candidate[ni]) continue;
      visited[ni] = 1;
      swim[ni] = 1;
      reach.push(ni);
    }
  }
  return swim;
}

/**
 * Chebyshev distance in tiles to the nearest ocean water. Inland lakes and
 * rivers stay far (32767) so gulls do not play beside a pond.
 */
export function coastDistance(map: SwimSource): Int16Array {
  const w = map.width;
  const h = map.height;
  const n = w * h;
  const dist = new Int16Array(n);
  dist.fill(32767);
  if (w < 3 || h < 3) return dist;
  const water = new Uint8Array(n);
  for (let i = 0; i < n; i++) {
    const id = map.ground[i] ?? 0;
    if (id === 7 || id === 8) water[i] = 1;
  }
  const ocean = new Uint8Array(n);
  const seen = new Uint8Array(n);
  const stack: number[] = [];
  const comp: number[] = [];
  for (let i = 0; i < n; i++) {
    if (!water[i] || seen[i]) continue;
    stack.length = 0;
    comp.length = 0;
    stack.push(i);
    seen[i] = 1;
    let coastal = false;
    while (stack.length) {
      const c = stack.pop() ?? 0;
      comp.push(c);
      const x = c % w;
      const y = (c / w) | 0;
      if (Math.min(x, y, w - 1 - x, h - 1 - y) <= 2) coastal = true;
      if (x > 0 && water[c - 1] && !seen[c - 1]) {
        seen[c - 1] = 1;
        stack.push(c - 1);
      }
      if (x + 1 < w && water[c + 1] && !seen[c + 1]) {
        seen[c + 1] = 1;
        stack.push(c + 1);
      }
      if (y > 0 && water[c - w] && !seen[c - w]) {
        seen[c - w] = 1;
        stack.push(c - w);
      }
      if (y + 1 < h && water[c + w] && !seen[c + w]) {
        seen[c + w] = 1;
        stack.push(c + w);
      }
    }
    if (!coastal) continue;
    for (const c of comp) ocean[c] = 1;
  }
  const queue: number[] = [];
  for (let i = 0; i < n; i++) {
    if (!ocean[i]) continue;
    dist[i] = 0;
    queue.push(i);
  }
  for (let qi = 0; qi < queue.length; qi++) {
    const i = queue[qi] ?? 0;
    const d = dist[i] ?? 0;
    const x = i % w;
    const y = (i / w) | 0;
    for (let dy = -1; dy <= 1; dy++) {
      for (let dx = -1; dx <= 1; dx++) {
        if (dx === 0 && dy === 0) continue;
        const nx = x + dx;
        const ny = y + dy;
        if (nx < 0 || ny < 0 || nx >= w || ny >= h) continue;
        const ni = ny * w + nx;
        if ((dist[ni] ?? 32767) <= d + 1) continue;
        dist[ni] = d + 1;
        queue.push(ni);
      }
    }
  }
  return dist;
}
