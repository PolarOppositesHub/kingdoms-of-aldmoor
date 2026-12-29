/**
 * Load-time repair for walkable city ramparts.
 * Authored maps stay on disk; this opens bastion plugs, reconnects 1-tile jogs,
 * and lands every ladder on a walkable tile so a climb down cannot trap the hero.
 */
import type { MapData, Spawn } from './types';
import { isCurtainTile, isLadderTile, isLadderTopTile, isParapetTile, isRampartTile } from './ramparts';

const DIRS: Array<[number, number]> = [
  [1, 0],
  [-1, 0],
  [0, 1],
  [0, -1],
];

function idx(map: MapData, x: number, y: number): number {
  return y * map.width + x;
}

function inMap(map: MapData, x: number, y: number): boolean {
  return x >= 0 && y >= 0 && x < map.width && y < map.height;
}

function tileAt(map: MapData, x: number, y: number): number {
  return inMap(map, x, y) ? (map.ground[idx(map, x, y)] ?? 0) : 0;
}

function walkable(map: MapData, x: number, y: number): boolean {
  return inMap(map, x, y) && map.collision[idx(map, x, y)] === 0;
}

function isDrum(id: number): boolean {
  return id >= 289 && id <= 405;
}

function isHouse(id: number): boolean {
  return (id >= 10 && id <= 44) || (id >= 66 && id <= 217) || id === 9 || id === 45;
}

function wallMass(id: number): boolean {
  return isCurtainTile(id) || isParapetTile(id) || isRampartTile(id) || isLadderTile(id) || isDrum(id);
}

function rampWalk(map: MapData, x: number, y: number): boolean {
  if (!walkable(map, x, y)) return false;
  const id = tileAt(map, x, y);
  return isRampartTile(id) || isLadderTile(id) || isDrum(id);
}

function cultureIds(map: MapData): { rampart: number; parapet: number; ladder: number; ladderTop: number } {
  const counts = new Map<number, number>();
  for (const id of map.ground) {
    if (!isRampartTile(id) && !isParapetTile(id) && !isLadderTile(id)) continue;
    const rampart = id - ((id - 406) % 4);
    counts.set(rampart, (counts.get(rampart) ?? 0) + 1);
  }
  let best = 406;
  let n = 0;
  for (const [id, count] of counts) {
    if (count > n) {
      best = id;
      n = count;
    }
  }
  return { rampart: best, parapet: best + 1, ladder: best + 2, ladderTop: best + 3 };
}

function openRampart(map: MapData, ids: { rampart: number }, x: number, y: number): void {
  if (!inMap(map, x, y)) return;
  if (isLadderTile(tileAt(map, x, y))) {
    map.collision[idx(map, x, y)] = 0;
    return;
  }
  if (isDrum(tileAt(map, x, y))) {
    map.collision[idx(map, x, y)] = 0;
    map.safe[idx(map, x, y)] = 0;
    return;
  }
  map.ground[idx(map, x, y)] = ids.rampart;
  map.collision[idx(map, x, y)] = 0;
  map.safe[idx(map, x, y)] = 0;
}

function feet(map: MapData, x: number, y: number): { x: number; y: number } {
  const tw = map.tileWidth || 16;
  return { x: x * tw + 8, y: y * tw + 14 };
}

function standable(map: MapData, x: number, y: number): boolean {
  if (!walkable(map, x, y)) return false;
  const spot = feet(map, x, y);
  const tw = map.tileWidth || 16;
  const points: Array<[number, number]> = [
    [spot.x - 5, spot.y - 3],
    [spot.x + 5, spot.y - 3],
    [spot.x - 5, spot.y],
    [spot.x + 5, spot.y],
    [spot.x, spot.y],
  ];
  for (const [px, py] of points) {
    const tx = Math.floor(px / tw);
    const ty = Math.floor(py / tw);
    if (!walkable(map, tx, ty)) return false;
  }
  return true;
}

function touchesWilds(map: MapData, x: number, y: number): boolean {
  for (const [dx, dy] of DIRS) {
    const nx = x + dx;
    const ny = y + dy;
    if (!inMap(map, nx, ny)) return true;
    if (!walkable(map, nx, ny)) continue;
    if (map.safe[idx(map, nx, ny)]) continue;
    const id = tileAt(map, nx, ny);
    if (wallMass(id) || isRampartTile(id) || isLadderTile(id)) continue;
    return true;
  }
  return false;
}

function growWallWalks(map: MapData, ids: { rampart: number }): void {
  for (let pass = 0; pass < 16; pass++) {
    let opened = false;
    for (let y = 1; y < map.height - 1; y++) {
      for (let x = 1; x < map.width - 1; x++) {
        if (rampWalk(map, x, y) || isHouse(tileAt(map, x, y))) continue;
        if (!wallMass(tileAt(map, x, y))) continue;
        if (touchesWilds(map, x, y)) continue;
        const nearWalk = DIRS.some(([dx, dy]) => rampWalk(map, x + dx, y + dy));
        if (!nearWalk) continue;
        openRampart(map, ids, x, y);
        opened = true;
      }
    }
    if (!opened) break;
  }
}

function fillWalkGaps(map: MapData, ids: { rampart: number }): void {
  for (let y = 1; y < map.height - 1; y++) {
    for (let x = 1; x < map.width - 1; x++) {
      if (!rampWalk(map, x, y)) continue;
      for (const [dx, dy] of DIRS) {
        for (let dist = 2; dist <= 12; dist++) {
          const tx = x + dx * dist;
          const ty = y + dy * dist;
          if (!rampWalk(map, tx, ty)) continue;
          let gate = false;
          let useful = false;
          for (let step = 1; step < dist; step++) {
            const px = x + dx * step;
            const py = y + dy * step;
            if (!inMap(map, px, py) || isHouse(tileAt(map, px, py))) {
              gate = true;
              break;
            }
            if (touchesWilds(map, px, py) && walkable(map, px, py) && !wallMass(tileAt(map, px, py))) {
              gate = true;
              break;
            }
            if (wallMass(tileAt(map, px, py)) || isParapetTile(tileAt(map, px, py))) useful = true;
          }
          if (gate || !useful) continue;
          for (let step = 1; step < dist; step++) {
            const px = x + dx * step;
            const py = y + dy * step;
            if (rampWalk(map, px, py) || touchesWilds(map, px, py)) continue;
            if (isHouse(tileAt(map, px, py))) continue;
            const id = tileAt(map, px, py);
            const besideWall = DIRS.some(([ox, oy]) => wallMass(tileAt(map, px + ox, py + oy)));
            if (!wallMass(id) && !(walkable(map, px, py) && besideWall)) continue;
            openRampart(map, ids, px, py);
          }
          break;
        }
      }
    }
  }
}

function bridgeAlignedGaps(map: MapData, ids: { rampart: number }): void {
  for (let pass = 0; pass < 4; pass++) {
    for (let y = 1; y < map.height - 1; y++) {
      for (let x = 1; x < map.width - 1; x++) {
        if (!rampWalk(map, x, y)) continue;
        for (const [dx, dy] of DIRS) {
          for (let dist = 2; dist <= 12; dist++) {
            const tx = x + dx * dist;
            const ty = y + dy * dist;
            if (!rampWalk(map, tx, ty)) continue;
            let plug = true;
            for (let step = 1; step < dist; step++) {
              const px = x + dx * step;
              const py = y + dy * step;
              const id = tileAt(map, px, py);
              if (!inMap(map, px, py) || isHouse(id) || (!wallMass(id) && walkable(map, px, py))) {
                plug = false;
                break;
              }
              if (!wallMass(id) && !map.collision[idx(map, px, py)]) {
                plug = false;
                break;
              }
            }
            if (!plug) continue;
            for (let step = 1; step < dist; step++) {
              const px = x + dx * step;
              const py = y + dy * step;
              if (rampWalk(map, px, py)) continue;
              if (isHouse(tileAt(map, px, py))) continue;
              openRampart(map, ids, px, py);
            }
            break;
          }
        }
      }
    }
  }
}

function bridgeJogs(map: MapData, ids: { rampart: number }): void {
  for (let y = 1; y < map.height - 1; y++) {
    for (let x = 1; x < map.width - 1; x++) {
      if (!rampWalk(map, x, y)) continue;
      for (const dx of [-2, -1, 1, 2]) {
        for (const dy of [-2, -1, 1, 2]) {
          if (dx === 0 || dy === 0) continue;
          const nx = x + dx;
          const ny = y + dy;
          if (!rampWalk(map, nx, ny)) continue;
          if (rampWalk(map, x + Math.sign(dx), y) || rampWalk(map, x, y + Math.sign(dy))) continue;
          const elbows: Array<[number, number]> = [
            [x + Math.sign(dx), y],
            [x, y + Math.sign(dy)],
          ];
          for (const [ex, ey] of elbows) {
            if (!inMap(map, ex, ey) || rampWalk(map, ex, ey) || isHouse(tileAt(map, ex, ey))) continue;
            if (!wallMass(tileAt(map, ex, ey)) && walkable(map, ex, ey)) continue;
            openRampart(map, ids, ex, ey);
            if (Math.abs(dx) === 2 && wallMass(tileAt(map, x + dx, y)) && !rampWalk(map, x + dx, y)) {
              openRampart(map, ids, x + dx, y);
            }
            if (Math.abs(dy) === 2 && wallMass(tileAt(map, x, y + dy)) && !rampWalk(map, x, y + dy)) {
              openRampart(map, ids, x, y + dy);
            }
            break;
          }
        }
      }
    }
  }
}

function walkOffTile(map: MapData, gx: number, gy: number, topX: number, topY: number): { x: number; y: number } {
  const awayX = gx + Math.sign(gx - topX);
  const awayY = gy + Math.sign(gy - topY);
  const candidates: Array<[number, number]> = [
    [gx, gy],
    [awayX, awayY],
    [gx + 1, gy],
    [gx - 1, gy],
    [gx, gy + 1],
    [gx, gy - 1],
    [awayX + 1, awayY],
    [awayX - 1, awayY],
    [awayX, awayY + 1],
    [awayX, awayY - 1],
  ];
  for (const [x, y] of candidates) {
    if (!standable(map, x, y)) continue;
    const id = tileAt(map, x, y);
    if (isRampartTile(id) || isLadderTopTile(id)) continue;
    return { x, y };
  }
  for (let radius = 1; radius <= 4; radius++) {
    for (let y = gy - radius; y <= gy + radius; y++) {
      for (let x = gx - radius; x <= gx + radius; x++) {
        if (!standable(map, x, y)) continue;
        const id = tileAt(map, x, y);
        if (isRampartTile(id) || isLadderTopTile(id)) continue;
        return { x, y };
      }
    }
  }
  const carveX = gx + Math.sign(gx - topX || 1);
  const carveY = gy + Math.sign(gy - topY);
  if (inMap(map, carveX, carveY) && !isHouse(tileAt(map, carveX, carveY)) && !isCurtainTile(tileAt(map, carveX, carveY)) && !isDrum(tileAt(map, carveX, carveY))) {
    map.collision[idx(map, carveX, carveY)] = 0;
    return { x: carveX, y: carveY };
  }
  return { x: gx, y: gy };
}

function pairDown(map: MapData, up: Spawn): Spawn | undefined {
  const downs = map.spawns.filter((spawn) => spawn.kind === 'ladder' && spawn.name.endsWith('down'));
  return (
    downs.find((spawn) => spawn.name === `${up.name} down`) ??
    downs.find((spawn) => Math.hypot(spawn.x - (up.toX ?? 0), spawn.y - (up.toY ?? 0)) < 20)
  );
}

function repairLadders(map: MapData, ids: { rampart: number; ladder: number; ladderTop: number }): void {
  const ups = map.spawns.filter((spawn) => spawn.kind === 'ladder' && !spawn.name.endsWith('down'));
  for (const up of ups) {
    const down = pairDown(map, up);
    const gx = Math.floor(up.x / map.tileWidth);
    const gy = Math.floor(up.y / map.tileWidth);
    const topX = Math.floor((down?.x ?? up.toX ?? up.x) / map.tileWidth);
    const topY = Math.floor((down?.y ?? up.toY ?? up.y) / map.tileWidth);
    if (inMap(map, gx, gy)) {
      map.collision[idx(map, gx, gy)] = 0;
      map.safe[idx(map, gx, gy)] = 1;
      if (!isLadderTile(tileAt(map, gx, gy))) map.ground[idx(map, gx, gy)] = ids.ladder;
    }
    if (inMap(map, topX, topY)) {
      map.collision[idx(map, topX, topY)] = 0;
      map.safe[idx(map, topX, topY)] = 0;
      if (!isDrum(tileAt(map, topX, topY))) map.ground[idx(map, topX, topY)] = ids.ladderTop;
    }
    const awayX = gx + Math.sign(gx - topX);
    const awayY = gy + Math.sign(gy - topY);
    const exits = [
      [awayX, awayY],
      [gx + 1, gy],
      [gx - 1, gy],
      [gx, gy + 1],
      [gx, gy - 1],
    ];
    let openedExit = standable(map, gx, gy) && exits.some(([x, y]) => standable(map, x, y) && !(isRampartTile(tileAt(map, x, y)) || isLadderTopTile(tileAt(map, x, y))));
    for (const [x, y] of exits) {
      if (openedExit) break;
      if (!inMap(map, x, y) || isHouse(tileAt(map, x, y))) continue;
      if (isCurtainTile(tileAt(map, x, y)) || isDrum(tileAt(map, x, y))) continue;
      if (x === topX && y === topY) continue;
      map.collision[idx(map, x, y)] = 0;
      if (isParapetTile(tileAt(map, x, y))) map.safe[idx(map, x, y)] = 1;
      openedExit = standable(map, x, y);
    }
    let land = walkOffTile(map, gx, gy, topX, topY);
    if (isRampartTile(tileAt(map, land.x, land.y)) || isLadderTopTile(tileAt(map, land.x, land.y))) {
      land = walkOffTile(map, gx + Math.sign(gx - topX), gy + Math.sign(gy - topY), topX, topY);
    }
    const top = feet(map, topX, topY);
    const ground = feet(map, land.x, land.y);
    up.x = gx * map.tileWidth + 8;
    up.y = gy * map.tileWidth + 14;
    up.toX = top.x;
    up.toY = top.y;
    if (down) {
      down.x = top.x;
      down.y = top.y;
      down.toX = ground.x;
      down.toY = ground.y;
    }
  }
}

function components(map: MapData): Array<Array<[number, number]>> {
  const seen = new Uint8Array(map.width * map.height);
  const out: Array<Array<[number, number]>> = [];
  for (let y = 0; y < map.height; y++) {
    for (let x = 0; x < map.width; x++) {
      if (!rampWalk(map, x, y) || seen[idx(map, x, y)]) continue;
      const cells: Array<[number, number]> = [];
      const queue = [x, y];
      seen[idx(map, x, y)] = 1;
      for (let i = 0; i < queue.length; i += 2) {
        const cx = queue[i]!;
        const cy = queue[i + 1]!;
        cells.push([cx, cy]);
        for (const [dx, dy] of DIRS) {
          const nx = cx + dx;
          const ny = cy + dy;
          if (!rampWalk(map, nx, ny) || seen[idx(map, nx, ny)]) continue;
          seen[idx(map, nx, ny)] = 1;
          queue.push(nx, ny);
        }
      }
      out.push(cells);
    }
  }
  return out;
}

function ensureLadders(map: MapData, ids: { rampart: number; ladder: number; ladderTop: number }): void {
  for (const cells of components(map)) {
    const hasLadder = cells.some(([x, y]) =>
      map.spawns.some((spawn) => spawn.kind === 'ladder' && Math.floor(spawn.x / map.tileWidth) === x && Math.floor(spawn.y / map.tileWidth) === y),
    );
    if (hasLadder) continue;
    let placed = false;
    for (const [x, y] of cells) {
      for (const [dx, dy] of DIRS) {
        const lx = x + dx;
        const ly = y + dy;
        if (!inMap(map, lx, ly) || isHouse(tileAt(map, lx, ly))) continue;
        if (isCurtainTile(tileAt(map, lx, ly)) || isDrum(tileAt(map, lx, ly))) continue;
        if (rampWalk(map, lx, ly)) continue;
        if (map.spawns.some((spawn) => spawn.kind === 'ladder' && Math.floor(spawn.x / map.tileWidth) === lx && Math.floor(spawn.y / map.tileWidth) === ly)) continue;
        if (map.spawns.some((spawn) => spawn.kind === 'ladder' && Math.floor(spawn.x / map.tileWidth) === x && Math.floor(spawn.y / map.tileWidth) === y)) continue;
        map.ground[idx(map, lx, ly)] = ids.ladder;
        map.collision[idx(map, lx, ly)] = 0;
        map.safe[idx(map, lx, ly)] = 1;
        if (!isDrum(tileAt(map, x, y))) map.ground[idx(map, x, y)] = ids.ladderTop;
        map.collision[idx(map, x, y)] = 0;
        map.safe[idx(map, x, y)] = 0;
        const ground = feet(map, lx, ly);
        const top = feet(map, x, y);
        const n = map.spawns.filter((spawn) => spawn.kind === 'ladder').length + 1;
        map.spawns.push({
          kind: 'ladder',
          name: `${map.zoneId} ladder ${n}`,
          defId: `${map.zoneId} ladder ${n}`,
          sprite: 'signpost',
          x: ground.x,
          y: ground.y,
          toX: top.x,
          toY: top.y,
        });
        map.spawns.push({
          kind: 'ladder',
          name: `${map.zoneId} ladder ${n} down`,
          defId: `${map.zoneId} ladder ${n} down`,
          sprite: 'signpost',
          x: top.x,
          y: top.y,
          toX: ground.x,
          toY: ground.y,
        });
        placed = true;
        break;
      }
      if (placed) break;
    }
  }
}

function streetGround(map: MapData, x: number, y: number): boolean {
  if (!walkable(map, x, y) || map.safe[idx(map, x, y)] === 0) return false;
  const id = tileAt(map, x, y);
  if (wallMass(id) || isHouse(id) || isLadderTile(id) || isRampartTile(id)) return false;
  if (id >= 458 && id <= 522) return false;
  return true;
}

function curtainBeside(map: MapData, x: number, y: number): boolean {
  for (const [dx, dy] of DIRS) {
    const id = tileAt(map, x + dx, y + dy);
    if (isCurtainTile(id) || isDrum(id)) return true;
  }
  return false;
}

function wallLadder(spawn: Spawn): boolean {
  return spawn.kind === 'ladder' && !spawn.name.endsWith('down') && !/roof|shortcut/.test(spawn.name);
}

function ladderEnds(map: MapData, up: Spawn): { gx: number; gy: number; tx: number; ty: number } {
  return {
    gx: Math.floor(up.x / map.tileWidth),
    gy: Math.floor(up.y / map.tileWidth),
    tx: Math.floor((up.toX ?? up.x) / map.tileWidth),
    ty: Math.floor((up.toY ?? up.y) / map.tileWidth),
  };
}

function footOnWall(map: MapData, gx: number, gy: number, tx: number, ty: number): boolean {
  let wall = 0;
  let street = 0;
  for (const [dx, dy] of DIRS) {
    const nx = gx + dx;
    const ny = gy + dy;
    if (nx === tx && ny === ty) continue;
    const id = tileAt(map, nx, ny);
    if (wallMass(id) || isRampartTile(id) || isLadderTile(id) || isDrum(id)) wall += 1;
    else if (streetGround(map, nx, ny)) street += 1;
  }
  return wall >= 2 && street <= 1;
}

function outerOverhang(map: MapData, gx: number, gy: number, tx: number, ty: number): boolean {
  return curtainBeside(map, tx, ty) && footOnWall(map, gx, gy, tx, ty);
}

function streetApproach(map: MapData, x: number, y: number): boolean {
  if (streetGround(map, x, y)) return true;
  return DIRS.some(([dx, dy]) => streetGround(map, x + dx, y + dy));
}

function componentOf(map: MapData, x: number, y: number): Array<[number, number]> | null {
  if (!rampWalk(map, x, y)) {
    for (const [dx, dy] of DIRS) {
      if (rampWalk(map, x + dx, y + dy)) return componentOf(map, x + dx, y + dy);
    }
    return null;
  }
  const cells: Array<[number, number]> = [];
  const seen = new Set<string>();
  const queue = [x, y];
  seen.add(`${x},${y}`);
  for (let i = 0; i < queue.length; i += 2) {
    const cx = queue[i]!;
    const cy = queue[i + 1]!;
    cells.push([cx, cy]);
    for (const [dx, dy] of DIRS) {
      const nx = cx + dx;
      const ny = cy + dy;
      const key = `${nx},${ny}`;
      if (seen.has(key) || !rampWalk(map, nx, ny)) continue;
      seen.add(key);
      queue.push(nx, ny);
    }
  }
  return cells;
}

function restoreWallTile(map: MapData, ids: { rampart: number; parapet: number }, x: number, y: number, preferRampart: boolean): void {
  if (!inMap(map, x, y) || isDrum(tileAt(map, x, y))) return;
  if (map.spawns.some((spawn) => spawn.kind === 'ladder' && Math.floor(spawn.x / map.tileWidth) === x && Math.floor(spawn.y / map.tileWidth) === y)) return;
  let ramparts = 0;
  let street: number | null = null;
  for (const [dx, dy] of DIRS) {
    const id = tileAt(map, x + dx, y + dy);
    if (isRampartTile(id) || isLadderTopTile(id) || isDrum(id)) ramparts += 1;
    if (street === null && streetGround(map, x + dx, y + dy)) street = id;
  }
  if (preferRampart || ramparts >= 2) {
    map.ground[idx(map, x, y)] = ids.rampart;
    map.collision[idx(map, x, y)] = 0;
    map.safe[idx(map, x, y)] = 0;
    return;
  }
  if (street !== null) {
    map.ground[idx(map, x, y)] = street;
    map.collision[idx(map, x, y)] = 0;
    map.safe[idx(map, x, y)] = 1;
    return;
  }
  map.ground[idx(map, x, y)] = ids.parapet;
  map.collision[idx(map, x, y)] = 1;
  map.safe[idx(map, x, y)] = 1;
}

function removeWallLadder(map: MapData, ids: { rampart: number; parapet: number }, up: Spawn): void {
  const down = pairDown(map, up);
  const { gx, gy, tx, ty } = ladderEnds(map, up);
  map.spawns = map.spawns.filter((spawn) => spawn !== up && spawn !== down);
  restoreWallTile(map, ids, tx, ty, true);
  restoreWallTile(map, ids, gx, gy, false);
}

function placeInnerLadder(map: MapData, ids: { rampart: number; ladder: number; ladderTop: number }, cells: Array<[number, number]>): boolean {
  const ranked = [...cells].sort((a, b) => {
    const aInner = curtainBeside(map, a[0], a[1]) ? 1 : 0;
    const bInner = curtainBeside(map, b[0], b[1]) ? 1 : 0;
    return aInner - bInner;
  });
  for (const [x, y] of ranked) {
    for (const [dx, dy] of DIRS) {
      const lx = x + dx;
      const ly = y + dy;
      if (!streetGround(map, lx, ly) || isHouse(tileAt(map, lx, ly))) continue;
      if (map.spawns.some((spawn) => spawn.kind === 'ladder' && Math.floor(spawn.x / map.tileWidth) === lx && Math.floor(spawn.y / map.tileWidth) === ly)) continue;
      map.ground[idx(map, lx, ly)] = ids.ladder;
      map.collision[idx(map, lx, ly)] = 0;
      map.safe[idx(map, lx, ly)] = 1;
      if (!isDrum(tileAt(map, x, y))) map.ground[idx(map, x, y)] = ids.ladderTop;
      map.collision[idx(map, x, y)] = 0;
      map.safe[idx(map, x, y)] = 0;
      const ground = feet(map, lx, ly);
      const top = feet(map, x, y);
      const n = map.spawns.filter((spawn) => spawn.kind === 'ladder').length + 1;
      map.spawns.push({
        kind: 'ladder',
        name: `${map.zoneId} ladder ${n}`,
        defId: `${map.zoneId} ladder ${n}`,
        sprite: 'signpost',
        x: ground.x,
        y: ground.y,
        toX: top.x,
        toY: top.y,
      });
      map.spawns.push({
        kind: 'ladder',
        name: `${map.zoneId} ladder ${n} down`,
        defId: `${map.zoneId} ladder ${n} down`,
        sprite: 'signpost',
        x: top.x,
        y: top.y,
        toX: ground.x,
        toY: ground.y,
      });
      return true;
    }
  }
  return false;
}

/** Keep one or two inner wall climbs per walk, and drop outer or stacked ladders. */
function ladderSpawnAt(map: MapData, x: number, y: number): boolean {
  return map.spawns.some((spawn) => spawn.kind === 'ladder' && Math.floor(spawn.x / map.tileWidth) === x && Math.floor(spawn.y / map.tileWidth) === y);
}

/** Clear ladder tiles that no climb uses, including authored leftovers on the outer wall. */
export function clearOrphanLadderTiles(map: MapData): void {
  if (!hasRamparts(map)) return;
  const ids = cultureIds(map);
  for (let y = 0; y < map.height; y++) {
    for (let x = 0; x < map.width; x++) {
      const id = tileAt(map, x, y);
      if (!isLadderTile(id) && !isLadderTopTile(id)) continue;
      if (ladderSpawnAt(map, x, y)) continue;
      restoreWallTile(map, ids, x, y, isLadderTopTile(id));
    }
  }
}

function thinRampartLadders(map: MapData, ids: { rampart: number; parapet: number; ladder: number; ladderTop: number }): void {
  const ups = map.spawns.filter(wallLadder);
  const drop = new Set<Spawn>();
  const feetUsed = new Set<string>();
  for (const up of ups) {
    const { gx, gy, tx, ty } = ladderEnds(map, up);
    const foot = `${gx},${gy}`;
    if (feetUsed.has(foot) || !streetApproach(map, gx, gy) || outerOverhang(map, gx, gy, tx, ty)) drop.add(up);
    else feetUsed.add(foot);
  }
  const kept = ups.filter((up) => !drop.has(up));
  const groups = new Map<string, Spawn[]>();
  for (const up of kept) {
    const { tx, ty } = ladderEnds(map, up);
    const cells = componentOf(map, tx, ty);
    const key = cells?.length
      ? cells.map(([cx, cy]) => `${cx},${cy}`).sort()[0]!
      : `${tx},${ty}`;
    const list = groups.get(key) ?? [];
    list.push(up);
    groups.set(key, list);
  }
  for (const list of groups.values()) {
    const { tx, ty } = ladderEnds(map, list[0]!);
    const size = componentOf(map, tx, ty)?.length ?? 0;
    const ranked = [...list].sort((a, b) => {
      const ae = ladderEnds(map, a);
      const be = ladderEnds(map, b);
      const aStreet = streetGround(map, ae.gx, ae.gy) ? 0 : 1;
      const bStreet = streetGround(map, be.gx, be.gy) ? 0 : 1;
      if (aStreet !== bStreet) return aStreet - bStreet;
      return (ae.gx + ae.gy) - (be.gx + be.gy);
    });
    const chosen: Spawn[] = [];
    for (const up of ranked) {
      if (chosen.length >= (size >= 180 ? 2 : 1)) break;
      const here = ladderEnds(map, up);
      if (chosen.some((other) => {
        const there = ladderEnds(map, other);
        return Math.abs(here.gx - there.gx) + Math.abs(here.gy - there.gy) < 18;
      })) continue;
      chosen.push(up);
    }
    if (!chosen.length && ranked[0]) chosen.push(ranked[0]);
    for (const up of list) {
      if (!chosen.includes(up)) drop.add(up);
    }
  }
  for (const up of drop) removeWallLadder(map, ids, up);

  for (const cells of components(map)) {
    if (cells.length < 4) continue;
    const hasLadder = cells.some(([x, y]) =>
      map.spawns.some((spawn) => spawn.kind === 'ladder' && Math.floor(spawn.x / map.tileWidth) === x && Math.floor(spawn.y / map.tileWidth) === y),
    );
    if (!hasLadder) placeInnerLadder(map, ids, cells);
  }
}

function openSnags(map: MapData, ids: { rampart: number }): void {
  for (let y = 1; y < map.height - 1; y++) {
    for (let x = 1; x < map.width - 1; x++) {
      if (!rampWalk(map, x, y)) continue;
      const spot = feet(map, x, y);
      if (standable(map, x, y)) continue;
      for (const [dx, dy] of DIRS) {
        const nx = x + dx;
        const ny = y + dy;
        if (!inMap(map, nx, ny) || isHouse(tileAt(map, nx, ny))) continue;
        if (!wallMass(tileAt(map, nx, ny))) continue;
        openRampart(map, ids, nx, ny);
        break;
      }
    }
  }
}

function houseBeside(map: MapData, x: number, y: number): boolean {
  return DIRS.some(([dx, dy]) => isHouse(tileAt(map, x + dx, y + dy)));
}

function rampartBeside(map: MapData, x: number, y: number): Array<[number, number]> {
  const found: Array<[number, number]> = [];
  for (const [dx, dy] of DIRS) {
    const nx = x + dx;
    const ny = y + dy;
    if (!rampWalk(map, nx, ny)) continue;
    const id = tileAt(map, nx, ny);
    if (isRampartTile(id) || isDrum(id) || isLadderTopTile(id)) found.push([nx, ny]);
  }
  return found;
}

/** Move a short wall climb off a house wall or window onto open ground against the rampart. */
export function relocateCrowdedWallClimbs(map: MapData): void {
  if (!hasRamparts(map)) return;
  const ids = cultureIds(map);
  const ups = map.spawns.filter(wallLadder);
  for (const up of ups) {
    const { gx, gy, tx, ty } = ladderEnds(map, up);
    if (Math.abs(gx - tx) + Math.abs(gy - ty) !== 1) continue;
    if (!houseBeside(map, gx, gy)) continue;
    let best: { gx: number; gy: number; tx: number; ty: number; score: number } | null = null;
    for (let y = gy - 6; y <= gy + 6; y++) {
      for (let x = gx - 6; x <= gx + 6; x++) {
        if (!streetGround(map, x, y) || houseBeside(map, x, y)) continue;
        if (map.spawns.some((spawn) => spawn.kind === 'ladder' && spawn !== up && Math.floor(spawn.x / map.tileWidth) === x && Math.floor(spawn.y / map.tileWidth) === y)) continue;
        const tops = rampartBeside(map, x, y);
        if (!tops.length) continue;
        const [nx, ny] = tops[0]!;
        const score = Math.abs(x - gx) + Math.abs(y - gy) + (houseBeside(map, x, y) ? 20 : 0);
        if (!best || score < best.score) best = { gx: x, gy: y, tx: nx, ty: ny, score };
      }
    }
    if (!best || (best.gx === gx && best.gy === gy)) continue;
    const down = pairDown(map, up);
    const ground = feet(map, best.gx, best.gy);
    const top = feet(map, best.tx, best.ty);
    up.x = ground.x;
    up.y = ground.y;
    up.toX = top.x;
    up.toY = top.y;
    if (down) {
      down.x = top.x;
      down.y = top.y;
      down.toX = ground.x;
      down.toY = ground.y;
    }
    restoreWallTile(map, ids, gx, gy, false);
    restoreWallTile(map, ids, tx, ty, true);
    map.ground[idx(map, best.gx, best.gy)] = ids.ladder;
    map.collision[idx(map, best.gx, best.gy)] = 0;
    map.safe[idx(map, best.gx, best.gy)] = 1;
    if (!isDrum(tileAt(map, best.tx, best.ty))) map.ground[idx(map, best.tx, best.ty)] = ids.ladderTop;
    map.collision[idx(map, best.tx, best.ty)] = 0;
    map.safe[idx(map, best.tx, best.ty)] = 0;
  }
}

/** True when this outdoor map already has a walkable rampart ring. */
export function hasRamparts(map: MapData): boolean {
  let count = 0;
  for (const id of map.ground) {
    if (isRampartTile(id) || isLadderTile(id)) count += 1;
    if (count >= 8) return true;
  }
  return false;
}

export function repairCityRamparts(map: MapData): void {
  if (!hasRamparts(map)) return;
  const ids = cultureIds(map);
  bridgeAlignedGaps(map, ids);
  bridgeJogs(map, ids);
  growWallWalks(map, ids);
  fillWalkGaps(map, ids);
  growWallWalks(map, ids);
  bridgeAlignedGaps(map, ids);
  openSnags(map, ids);
  repairLadders(map, ids);
  ensureLadders(map, ids);
  repairLadders(map, ids);
  thinRampartLadders(map, ids);
  repairLadders(map, ids);
  clearOrphanLadderTiles(map);
}
