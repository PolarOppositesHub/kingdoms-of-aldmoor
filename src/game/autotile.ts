/**
 * Neighbor-aware rounded autotiling for the ground layer.
 * Collision stays on the 16px grid. Edges are pixel-snapped, never blurred.
 */

export const TILE = 16;
const COLS = 8;
const MARGIN = 1;
const SPACING = 2;
const RADIUS = 7;

export type TerrainGroup =
  | 'water'
  | 'path'
  | 'shore'
  | 'snow'
  | 'grass'
  | 'dirt'
  | 'sand'
  | 'stone'
  | 'wall'
  | 'building'
  | 'other';

const WATER = new Set([6, 7, 8, 54]);
const PATH = new Set([4, 5, 127, 143, 142]);
const SNOW = new Set([1, 2, 3, 49, 55, 63]);
const GRASS = new Set([46, 47, 56, 57, 58, 60]);
const DIRT = new Set([48, 50]);
const SAND = new Set([52]);
const STONE = new Set([51, 53, 59, 62]);
const BUILDING = new Set<number>();
for (let id = 10; id <= 44; id++) BUILDING.add(id);
for (let id = 66; id <= 217; id++) BUILDING.add(id);
BUILDING.add(9);
BUILDING.add(45);
BUILDING.add(61);
BUILDING.add(64);
BUILDING.add(65);

export function terrainGroup(id: number): TerrainGroup {
  if (WATER.has(id)) return 'water';
  if (PATH.has(id)) return 'path';
  if (id >= 218 && id <= 249) return 'shore';
  if (SNOW.has(id)) return 'snow';
  if (GRASS.has(id)) return 'grass';
  if (DIRT.has(id)) return 'dirt';
  if (SAND.has(id)) return 'sand';
  if (STONE.has(id)) return 'stone';
  if (id === 23 || id === 24 || (id >= 250 && id <= 405)) return 'wall';
  if (BUILDING.has(id)) return 'building';
  return 'other';
}

export function blendsTerrain(id: number): boolean {
  const group = terrainGroup(id);
  return group !== 'building' && group !== 'other';
}

/** True when this local pixel should show a neighbor instead of the tile itself. */
export function roundedCut(
  lx: number,
  ly: number,
  openN: boolean,
  openE: boolean,
  openS: boolean,
  openW: boolean,
  innerNE: boolean,
  innerNW: boolean,
  innerSE: boolean,
  innerSW: boolean,
): 'n' | 'e' | 's' | 'w' | 'ne' | 'nw' | 'se' | 'sw' | null {
  const r = RADIUS;
  if (innerNW && lx < r && ly < r && lx * lx + ly * ly < r * r) return 'nw';
  if (innerNE && lx >= TILE - r && ly < r) {
    const dx = lx - (TILE - 1 - r);
    if (dx * dx + ly * ly < r * r) return 'ne';
  }
  if (innerSW && lx < r && ly >= TILE - r) {
    const dy = ly - (TILE - 1 - r);
    if (lx * lx + dy * dy < r * r) return 'sw';
  }
  if (innerSE && lx >= TILE - r && ly >= TILE - r) {
    const dx = lx - (TILE - 1 - r);
    const dy = ly - (TILE - 1 - r);
    if (dx * dx + dy * dy < r * r) return 'se';
  }

  if (openN && openW && lx < r && ly < r) {
    const dx = r - lx;
    const dy = r - ly;
    if (dx * dx + dy * dy > r * r) return ly <= lx ? 'n' : 'w';
  }
  if (openN && openE && lx >= TILE - r && ly < r) {
    const dx = lx - (TILE - r);
    const dy = r - ly;
    if (dx * dx + dy * dy > r * r) return ly <= TILE - 1 - lx ? 'n' : 'e';
  }
  if (openS && openW && lx < r && ly >= TILE - r) {
    const dx = r - lx;
    const dy = ly - (TILE - r);
    if (dx * dx + dy * dy > r * r) return TILE - 1 - ly <= lx ? 's' : 'w';
  }
  if (openS && openE && lx >= TILE - r && ly >= TILE - r) {
    const dx = lx - (TILE - r);
    const dy = ly - (TILE - r);
    if (dx * dx + dy * dy > r * r) return TILE - 1 - ly <= TILE - 1 - lx ? 's' : 'e';
  }

  if (openN && ly <= 1) return 'n';
  if (openN && ly === 2 && (lx & 1) === 0) return 'n';
  if (openS && ly >= TILE - 2) return 's';
  if (openS && ly === TILE - 3 && (lx & 1) === 1) return 's';
  if (openW && lx <= 1) return 'w';
  if (openW && lx === 2 && (ly & 1) === 0) return 'w';
  if (openE && lx >= TILE - 2) return 'e';
  if (openE && lx === TILE - 3 && (ly & 1) === 1) return 'e';
  return null;
}

function tileOrigin(id: number): { sx: number; sy: number } {
  const index = Math.max(0, id - 1);
  return {
    sx: MARGIN + (index % COLS) * (TILE + SPACING),
    sy: MARGIN + Math.floor(index / COLS) * (TILE + SPACING),
  };
}

function displayId(id: number, waterFrame: number): number {
  if (id === 7 || id === 8) return waterFrame;
  return id;
}

interface WallLook {
  wall: [number, number, number];
  dk: [number, number, number];
  hi: [number, number, number];
  timber: boolean;
}

const WALL_LOOKS: Array<[number, WallLook]> = [
  [250, { wall: [141, 90, 56], dk: [58, 36, 24], hi: [208, 154, 98], timber: true }],
  [253, { wall: [138, 125, 114], dk: [78, 70, 63], hi: [210, 195, 178], timber: false }],
  [256, { wall: [207, 198, 180], dk: [106, 115, 128], hi: [244, 241, 234], timber: false }],
  [259, { wall: [106, 74, 48], dk: [46, 32, 22], hi: [160, 120, 80], timber: true }],
  [262, { wall: [90, 80, 72], dk: [42, 36, 32], hi: [138, 128, 120], timber: false }],
  [265, { wall: [42, 36, 40], dk: [16, 12, 16], hi: [90, 64, 56], timber: false }],
  [268, { wall: [183, 195, 208], dk: [90, 106, 122], hi: [232, 238, 244], timber: false }],
  [271, { wall: [106, 100, 88], dk: [46, 42, 36], hi: [160, 152, 136], timber: false }],
  [274, { wall: [196, 165, 116], dk: [106, 74, 40], hi: [240, 221, 176], timber: false }],
  [277, { wall: [36, 24, 46], dk: [16, 8, 20], hi: [106, 80, 128], timber: false }],
  [280, { wall: [62, 82, 52], dk: [28, 40, 24], hi: [122, 148, 96], timber: false }],
  [283, { wall: [90, 83, 76], dk: [42, 38, 34], hi: [138, 128, 120], timber: false }],
  [286, { wall: [196, 160, 96], dk: [106, 74, 40], hi: [240, 221, 176], timber: false }],
];

function wallLook(id: number): WallLook | null {
  if (id >= 250 && id <= 288) {
    const start = 250 + Math.floor((id - 250) / 3) * 3;
    return WALL_LOOKS.find(([key]) => key === start)?.[1] ?? null;
  }
  if (id >= 289 && id <= 405) {
    const culture = Math.floor((id - 289) / 9);
    return WALL_LOOKS[culture]?.[1] ?? null;
  }
  if (id === 23 || id === 24) return WALL_LOOKS[0][1];
  return null;
}

function put(data: Uint8ClampedArray, width: number, x: number, y: number, rgb: [number, number, number], alpha = 255): void {
  if (x < 0 || y < 0 || x >= width) return;
  const i = (y * width + x) * 4;
  if (i < 0 || i + 3 >= data.length) return;
  data[i] = rgb[0];
  data[i + 1] = rgb[1];
  data[i + 2] = rgb[2];
  data[i + 3] = alpha;
}

function shade(data: Uint8ClampedArray, width: number, x: number, y: number, amount: number): void {
  if (x < 0 || y < 0 || x >= width) return;
  const i = (y * width + x) * 4;
  if (i < 0 || i + 3 >= data.length) return;
  data[i] = Math.max(0, Math.round(data[i] * amount));
  data[i + 1] = Math.max(0, Math.round(data[i + 1] * amount));
  data[i + 2] = Math.max(0, Math.round(data[i + 2] * amount));
}

function faceColor(look: WallLook, lx: number, ly: number, faceH: number): [number, number, number] {
  const t = ly / Math.max(1, faceH - 1);
  if (look.timber) {
    const log = ((lx % 4) + 4) % 4;
    if (ly <= 1) return look.hi;
    if (log === 0) return look.dk;
    if (log === 1) return t > 0.78 ? look.wall : look.hi;
    if (t > 0.82) return look.dk;
    return look.wall;
  }
  const course = Math.floor(ly / 3);
  const row = ly % 3;
  const shift = (course % 2) * 3;
  if (ly === 0) return look.hi;
  if (row === 0) return look.dk;
  if (((lx + shift) % 6) === 0) return look.dk;
  if (t > 0.8) return look.dk;
  if (row === 1 && ((lx + shift) % 6) === 2) return look.hi;
  return look.wall;
}

function drawParapet(data: Uint8ClampedArray, width: number, ox: number, oy: number, look: WallLook): void {
  for (let x = 0; x < TILE; x++) put(data, width, ox + x, oy, look.hi);
  for (let x = 0; x < TILE; x++) put(data, width, ox + x, oy + 1, look.wall);
  if (look.timber) {
    for (let x = 1; x < TILE; x += 4) {
      put(data, width, ox + x, oy, look.hi);
      put(data, width, ox + x + 1, oy, look.wall);
      put(data, width, ox + x, oy + 1, look.dk);
      put(data, width, ox + x + 1, oy + 2, look.hi);
    }
  } else {
    for (let x = 1; x < TILE - 1; x += 4) {
      put(data, width, ox + x, oy, look.hi);
      put(data, width, ox + x + 1, oy, look.hi);
      put(data, width, ox + x, oy + 1, look.wall);
      put(data, width, ox + x + 1, oy + 1, look.wall);
      put(data, width, ox + x + 2, oy + 1, look.dk);
      put(data, width, ox + x + 2, oy + 2, look.dk);
    }
  }
}

function drawFace(data: Uint8ClampedArray, width: number, ox: number, oy: number, look: WallLook, top: number): void {
  const faceH = TILE - top;
  for (let ly = 0; ly < faceH; ly++) {
    for (let lx = 0; lx < TILE; lx++) {
      put(data, width, ox + lx, oy + top + ly, faceColor(look, lx, ly, faceH));
    }
  }
  for (let lx = 0; lx < TILE; lx++) put(data, width, ox + lx, oy + TILE - 1, look.dk);
}

function drawGateArch(
  data: Uint8ClampedArray,
  width: number,
  ox: number,
  oy: number,
  look: WallLook,
): void {
  for (let lx = 0; lx < TILE; lx++) {
    const rise = Math.abs(lx - 7.5);
    const arch = rise < 2 ? 2 : rise < 4 ? 3 : rise < 6 ? 5 : 7;
    for (let ly = 0; ly < arch; ly++) {
      const edge = ly === arch - 1 || lx === 0 || lx === TILE - 1;
      put(data, width, ox + lx, oy + ly, edge ? look.dk : look.hi);
    }
  }
  put(data, width, ox + 1, oy + 8, look.dk);
  put(data, width, ox + 14, oy + 8, look.dk);
}

export interface AutotileSource {
  width: number;
  height: number;
  data: Uint8ClampedArray;
}

/** Paint the ground with rounded transitions, shoreline trim, and 3/4 walls. */
export interface GroundView {
  x: number;
  y: number;
  w: number;
  h: number;
}

export function paintAutotiledGround(
  ctx: CanvasRenderingContext2D,
  ground: Uint16Array,
  mapW: number,
  mapH: number,
  tiles: CanvasImageSource,
  waterFrame = 7,
  view?: GroundView,
): void {
  const originX = view?.x ?? 0;
  const originY = view?.y ?? 0;
  const width = view?.w ?? mapW * TILE;
  const height = view?.h ?? mapH * TILE;
  ctx.imageSmoothingEnabled = false;
  ctx.clearRect(0, 0, width, height);

  const idAt = (x: number, y: number): number => {
    if (x < 0 || y < 0 || x >= mapW || y >= mapH) return 0;
    return ground[y * mapW + x] ?? 0;
  };
  const groupAt = (x: number, y: number): TerrainGroup => terrainGroup(idAt(x, y));

  const tileX0 = Math.max(0, Math.floor(originX / TILE) - 1);
  const tileY0 = Math.max(0, Math.floor(originY / TILE) - 1);
  const tileX1 = Math.min(mapW - 1, Math.ceil((originX + width) / TILE) + 1);
  const tileY1 = Math.min(mapH - 1, Math.ceil((originY + height) / TILE) + 1);

  for (let y = tileY0; y <= tileY1; y++) {
    for (let x = tileX0; x <= tileX1; x++) {
      const id = displayId(idAt(x, y), waterFrame);
      if (!id) continue;
      const { sx, sy } = tileOrigin(id);
      ctx.drawImage(tiles, sx, sy, TILE, TILE, x * TILE - originX, y * TILE - originY, TILE, TILE);
    }
  }

  const image = ctx.getImageData(0, 0, width, height);
  const base = new Uint8ClampedArray(image.data);
  const out = image.data;

  const sample = (tx: number, ty: number, lx: number, ly: number): [number, number, number] | null => {
    if (tx < 0 || ty < 0 || tx >= mapW || ty >= mapH) return null;
    const px = tx * TILE + lx - originX;
    const py = ty * TILE + ly - originY;
    if (px < 0 || py < 0 || px >= width || py >= height) return null;
    const i = (py * width + px) * 4;
    return [base[i], base[i + 1], base[i + 2]];
  };

  const plot = (x: number, y: number, rgb: [number, number, number]) => put(out, width, x - originX, y - originY, rgb);
  const dim = (x: number, y: number, amount: number) => shade(out, width, x - originX, y - originY, amount);

  for (let y = tileY0; y <= tileY1; y++) {
    for (let x = tileX0; x <= tileX1; x++) {
      const id = idAt(x, y);
      if (!blendsTerrain(id)) continue;
      const group = terrainGroup(id);
      const same = (nx: number, ny: number) => {
        const other = groupAt(nx, ny);
        if (group === 'wall') return other === 'wall';
        if (group === 'water' || group === 'shore') return other === 'water' || other === 'shore';
        if (group === 'path') return other === 'path';
        return other === group;
      };
      const openN = !same(x, y - 1);
      const openE = !same(x + 1, y);
      const openS = !same(x, y + 1);
      const openW = !same(x - 1, y);
      const innerNE = same(x, y - 1) && same(x + 1, y) && !same(x + 1, y - 1);
      const innerNW = same(x, y - 1) && same(x - 1, y) && !same(x - 1, y - 1);
      const innerSE = same(x, y + 1) && same(x + 1, y) && !same(x + 1, y + 1);
      const innerSW = same(x, y + 1) && same(x - 1, y) && !same(x - 1, y + 1);
      if (!openN && !openE && !openS && !openW && !innerNE && !innerNW && !innerSE && !innerSW) continue;

      for (let ly = 0; ly < TILE; ly++) {
        for (let lx = 0; lx < TILE; lx++) {
          const cut = roundedCut(lx, ly, openN, openE, openS, openW, innerNE, innerNW, innerSE, innerSW);
          if (!cut) continue;
          const nx = cut.includes('e') ? x + 1 : cut.includes('w') ? x - 1 : x;
          const ny = cut.includes('s') ? y + 1 : cut.includes('n') ? y - 1 : y;
          const pixel = sample(nx, ny, lx, ly);
          if (!pixel) continue;
          // Walls stay a solid mass. Corner rounding is painted later as a continuous face.
          if (group === 'wall') continue;
          plot(x * TILE + lx, y * TILE + ly, pixel);
        }
      }

      if (group === 'water' || group === 'shore') {
        for (let ly = 0; ly < TILE; ly++) {
          for (let lx = 0; lx < TILE; lx++) {
            const cut = roundedCut(lx, ly, openN, openE, openS, openW, innerNE, innerNW, innerSE, innerSW);
            if (!cut) continue;
            const fx = x * TILE + lx + (cut.includes('w') ? 1 : cut.includes('e') ? -1 : 0);
            const fy = y * TILE + ly + (cut.includes('n') ? 1 : cut.includes('s') ? -1 : 0);
            plot(fx, fy, [213, 230, 240]);
            const bx = x * TILE + lx + (cut.includes('w') ? -1 : cut.includes('e') ? 1 : 0);
            const by = y * TILE + ly + (cut.includes('n') ? -1 : cut.includes('s') ? 1 : 0);
            plot(bx, by, [196, 168, 122]);
          }
        }
      }
    }
  }

  // Land banks beside water, one crisp pixel of wet earth.
  for (let y = tileY0; y <= tileY1; y++) {
    for (let x = tileX0; x <= tileX1; x++) {
      const group = groupAt(x, y);
      if (group === 'water' || group === 'shore' || group === 'wall' || group === 'building') continue;
      const waterN = groupAt(x, y - 1) === 'water' || groupAt(x, y - 1) === 'shore';
      const waterS = groupAt(x, y + 1) === 'water' || groupAt(x, y + 1) === 'shore';
      const waterW = groupAt(x - 1, y) === 'water' || groupAt(x - 1, y) === 'shore';
      const waterE = groupAt(x + 1, y) === 'water' || groupAt(x + 1, y) === 'shore';
      if (!waterN && !waterS && !waterW && !waterE) continue;
      const waterAt = (nx: number, ny: number) => groupAt(nx, ny) === 'water' || groupAt(nx, ny) === 'shore';
      for (let ly = 0; ly < TILE; ly++) {
        for (let lx = 0; lx < TILE; lx++) {
          const cut = roundedCut(lx, ly, waterN, waterE, waterS, waterW, waterAt(x + 1, y - 1) && !waterN && !waterE, waterAt(x - 1, y - 1) && !waterN && !waterW, waterAt(x + 1, y + 1) && !waterS && !waterE, waterAt(x - 1, y + 1) && !waterS && !waterW);
          if (!cut || cut.length === 1) continue;
          const nx = cut.includes('e') ? x + 1 : x - 1;
          const ny = cut.includes('s') ? y + 1 : y - 1;
          const pixel = sample(nx, ny, lx, ly);
          if (pixel) plot(x * TILE + lx, y * TILE + ly, pixel);
        }
      }
      for (let i = 0; i < TILE; i++) {
        if (waterN) dim(x * TILE + i, y * TILE, 0.72);
        if (waterS) dim(x * TILE + i, y * TILE + TILE - 1, 0.72);
        if (waterW) dim(x * TILE, y * TILE + i, 0.72);
        if (waterE) dim(x * TILE + TILE - 1, y * TILE + i, 0.72);
      }
    }
  }

  // 3/4 walls: one continuous mass, parapet on the north lip, tall face on the south lip.
  for (let y = tileY0; y <= tileY1; y++) {
    for (let x = tileX0; x <= tileX1; x++) {
      const id = idAt(x, y);
      const look = wallLook(id);
      if (!look || terrainGroup(id) !== 'wall') continue;
      const wallN = terrainGroup(idAt(x, y - 1)) === 'wall';
      const wallS = terrainGroup(idAt(x, y + 1)) === 'wall';
      const ox = x * TILE;
      const oy = y * TILE;
      for (let ly = 0; ly < TILE; ly++) {
        for (let lx = 0; lx < TILE; lx++) {
          const worldX = ox + lx;
          if (!wallS) plot(ox + lx, oy + ly, faceColor(look, worldX, ly + (wallN ? 0 : 4), TILE + 4));
          else plot(ox + lx, oy + ly, faceColor(look, worldX, ly, TILE));
        }
      }
      if (!wallN) {
        for (let lx = 0; lx < TILE; lx++) {
          plot(ox + lx, oy, look.hi);
          plot(ox + lx, oy + 1, look.wall);
          const merlon = look.timber ? (ox + lx) % 4 !== 3 : (ox + lx) % 5 < 3;
          if (merlon) plot(ox + lx, oy, look.hi);
          else plot(ox + lx, oy, look.dk);
        }
      }
      if (!wallS) {
        for (let lx = 0; lx < TILE; lx++) {
          plot(ox + lx, oy + TILE - 1, look.dk);
          // Tall front face drops below the wall tile so the curtain reads in 3/4.
          for (let drop = 0; drop < 8; drop++) {
            plot(ox + lx, oy + TILE + drop, faceColor(look, ox + lx, 8 + drop, 16));
          }
          dim(ox + lx, oy + TILE + 8, 0.48);
          dim(ox + lx, oy + TILE + 9, 0.64);
          dim(ox + lx, oy + TILE + 10, 0.8);
        }
      }
    }
  }

  // Tall framed doorways on short timber houses. The door tile stays the authored id.
  for (let y = 1; y < mapH; y++) {
    for (let x = 0; x < mapW; x++) {
      if (idAt(x, y) !== 13) continue;
      const look = { wall: [92, 58, 36] as [number, number, number], dk: [42, 26, 16] as [number, number, number], hi: [196, 146, 90] as [number, number, number] };
      for (let row = 0; row < 3; row++) {
        const ty = y - 2 + row;
        if (ty < 0) continue;
        const tile = idAt(x, ty);
        if (tile !== 10 && tile !== 11 && tile !== 12 && tile !== 13) continue;
        const ox = x * TILE;
        const oy = ty * TILE;
        for (let ly = 0; ly < TILE; ly++) {
          for (let lx = 2; lx < 14; lx++) {
            const frame = lx <= 3 || lx >= 12 || (row === 0 && ly < 3);
            const plank = !frame && lx === 8;
            plot(ox + lx, oy + ly, frame ? look.dk : plank ? look.hi : look.wall);
          }
        }
        if (row === 2) {
          plot(ox + 10, oy + 9, look.hi);
          plot(ox + 11, oy + 9, look.hi);
        }
      }
    }
  }

  // Gate arches sit on the road that runs between curtain walls.
  for (let y = 0; y < mapH; y++) {
    for (let x = 0; x < mapW; x++) {
      if (terrainGroup(idAt(x, y)) !== 'path') continue;
      const wallW = terrainGroup(idAt(x - 1, y)) === 'wall';
      const wallE = terrainGroup(idAt(x + 1, y)) === 'wall';
      const wallN = terrainGroup(idAt(x, y - 1)) === 'wall';
      const wallS = terrainGroup(idAt(x, y + 1)) === 'wall';
      const ewGate = wallW && wallE;
      const nsGate = wallN && wallS;
      if (!ewGate && !nsGate) continue;
      const look = wallLook(idAt(wallW ? x - 1 : wallE ? x + 1 : wallN ? x : x, wallW || wallE ? y : wallN ? y - 1 : y + 1))
        ?? WALL_LOOKS[1][1];
      drawGateArch(out, width, x * TILE - originX, y * TILE - originY, look);
    }
  }

  ctx.putImageData(image, 0, 0);
}

/** Repaint water tiles and their shore neighbors after a wave frame change. */
export function refreshAutotileWater(
  ctx: CanvasRenderingContext2D,
  ground: Uint16Array,
  mapW: number,
  mapH: number,
  tiles: CanvasImageSource,
  waterFrame: number,
): void {
  paintAutotiledGround(ctx, ground, mapW, mapH, tiles, waterFrame);
}
