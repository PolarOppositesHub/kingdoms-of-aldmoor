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
const GRASS = new Set([46, 47, 56]);
const DIRT = new Set([48, 50]);
const SAND = new Set([52]);
const STONE = new Set([51, 53]);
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
  if (id >= 406 && id <= 457 && (id - 406) % 4 !== 2) return 'wall';
  if (id >= 406 && id <= 457) return 'building';
  if (id >= 458 && id <= 522) return 'building';
  if (BUILDING.has(id)) return 'building';
  return 'other';
}

function isLadderId(id: number): boolean {
  return id >= 406 && id <= 457 && ((id - 406) % 4 === 2 || (id - 406) % 4 === 3);
}

function isRampartDeck(id: number): boolean {
  return id >= 406 && id <= 457 && ((id - 406) % 4 === 0 || (id - 406) % 4 === 3);
}

/** Ladder top on the same column, with a building wall between the street and the eave. */
function frontLadderTop(idAt: (x: number, y: number) => number, x: number, y: number): number | null {
  if (!isGroundLadderId(idAt(x, y))) return null;
  for (let ty = y - 1; ty >= y - 6; ty--) {
    const id = idAt(x, ty);
    if (isLadderTopId(id)) return ty;
    if (isGroundLadderId(id)) return null;
    const group = terrainGroup(id);
    if (group !== 'building' && group !== 'wall') return null;
  }
  return null;
}

interface ClimbLook {
  outline: [number, number, number];
  wood: [number, number, number];
  hi: [number, number, number];
  shade: [number, number, number];
}

const TIMBER_CLIMB: ClimbLook = {
  outline: [42, 26, 16],
  wood: [141, 90, 56],
  hi: [196, 142, 88],
  shade: [74, 46, 28],
};

function climbLook(idAt: (x: number, y: number) => number, x: number, y: number): ClimbLook {
  for (const [dx, dy] of [[0, 0], [1, 0], [-1, 0], [0, 1], [0, -1], [1, -1], [-1, -1]] as const) {
    const look = wallLook(idAt(x + dx, y + dy));
    if (!look) continue;
    return { outline: look.dk, wood: look.wall, hi: look.hi, shade: look.dk };
  }
  return TIMBER_CLIMB;
}

function drawFrontLadder(
  plot: (x: number, y: number, rgb: [number, number, number]) => void,
  dim: (x: number, y: number, amount: number) => void,
  x: number,
  groundY: number,
  topY: number,
  look: ClimbLook,
): void {
  const left = x * TILE + 3;
  const right = x * TILE + 12;
  const yBottom = groundY * TILE + 14;
  const yTop = topY * TILE + 2;
  for (let py = yTop; py <= yBottom; py++) {
    dim(left - 1, py, 0.62);
    dim(right + 1, py, 0.7);
    plot(left, py, look.outline);
    plot(left + 1, py, look.wood);
    plot(left + 2, py, look.hi);
    plot(right - 2, py, look.hi);
    plot(right - 1, py, look.wood);
    plot(right, py, look.outline);
  }
  for (let py = yBottom - 2; py >= yTop + 2; py -= 4) {
    for (let px = left + 2; px <= right - 2; px++) {
      plot(px, py, look.wood);
      plot(px, py + 1, look.shade);
    }
    plot(left + 1, py, look.outline);
    plot(right - 1, py, look.outline);
  }
  for (let px = left - 1; px <= right + 2; px++) dim(px, yBottom + 1, 0.55);
}

function shortRampartStair(
  idAt: (x: number, y: number) => number,
  x: number,
  y: number,
): { gx: number; gy: number; tx: number; ty: number } | null {
  const id = idAt(x, y);
  if (!isGroundLadderId(id) && !isLadderTopId(id)) return null;
  let gx = x;
  let gy = y;
  let tx = x;
  let ty = y;
  let paired = false;
  if (isGroundLadderId(id)) {
    for (const [dx, dy] of [[1, 0], [-1, 0], [0, 1], [0, -1]] as const) {
      const next = idAt(x + dx, y + dy);
      if (!isLadderTopId(next) && !isRampartDeck(next) && !(next >= 289 && next <= 405)) continue;
      tx = x + dx;
      ty = y + dy;
      paired = true;
      break;
    }
  } else {
    for (const [dx, dy] of [[1, 0], [-1, 0], [0, 1], [0, -1]] as const) {
      if (!isGroundLadderId(idAt(x + dx, y + dy))) continue;
      gx = x + dx;
      gy = y + dy;
      paired = true;
      break;
    }
  }
  if (!paired || Math.abs(gx - tx) + Math.abs(gy - ty) !== 1) return null;
  if (frontLadderTop(idAt, gx, gy) !== null) return null;
  const top = idAt(tx, ty);
  if (!isLadderTopId(top) && !isRampartDeck(top) && !(top >= 289 && top <= 405)) return null;
  const foot = terrainGroup(idAt(gx, gy));
  if (foot === 'wall') return null;
  return { gx, gy, tx, ty };
}

function drawRampartStairs(
  plot: (x: number, y: number, rgb: [number, number, number]) => void,
  dim: (x: number, y: number, amount: number) => void,
  stair: { gx: number; gy: number; tx: number; ty: number },
  look: ClimbLook,
): void {
  const riseX = Math.sign(stair.tx - stair.gx);
  const riseY = Math.sign(stair.ty - stair.gy);
  const ox = stair.gx * TILE;
  const oy = stair.gy * TILE;
  for (let step = 0; step < 4; step++) {
    const y0 = oy + 12 - step * 3;
    const shift = riseX > 0 ? step * 2 : riseX < 0 ? -step * 2 : 0;
    for (let row = 0; row < 3; row++) {
      for (let col = 0; col < 10; col++) {
        const px = ox + 3 + shift + col;
        const py = y0 + row;
        const edge = row === 0 || row === 2 || col === 0 || col === 9;
        plot(px, py, edge ? look.outline : row === 1 ? look.hi : look.wood);
      }
    }
  }
  for (let i = 2; i < 14; i++) dim(ox + i, oy + 14, 0.58);
}

function isRooftopWalk(id: number): boolean {
  return id >= 458 && id <= 522;
}

/** `ew` is a sideways climb on a north-south wall. `ns` is a vertical climb on an east-west wall. */
export function ladderAxis(idAt: (x: number, y: number) => number, x: number, y: number): 'ns' | 'ew' {
  if (isLadderId(idAt(x - 1, y)) || isLadderId(idAt(x + 1, y))) return 'ew';
  if (isLadderId(idAt(x, y - 1)) || isLadderId(idAt(x, y + 1))) return 'ns';
  if (isRampartDeck(idAt(x - 1, y)) || isRampartDeck(idAt(x + 1, y))) return 'ew';
  if (isRampartDeck(idAt(x, y - 1)) || isRampartDeck(idAt(x, y + 1))) return 'ns';
  return 'ns';
}

function isGroundLadderId(id: number): boolean {
  return id >= 406 && id <= 457 && (id - 406) % 4 === 2;
}

function isLadderTopId(id: number): boolean {
  return id >= 406 && id <= 457 && (id - 406) % 4 === 3;
}

/** `-1` climbs west onto a west wall. `1` climbs east onto an east wall. */
export function ladderRise(idAt: (x: number, y: number) => number, x: number, y: number): -1 | 1 {
  const id = idAt(x, y);
  if (isGroundLadderId(id)) {
    if (isLadderTopId(idAt(x - 1, y)) || isRampartDeck(idAt(x - 1, y))) return -1;
    if (isLadderTopId(idAt(x + 1, y)) || isRampartDeck(idAt(x + 1, y))) return 1;
  }
  if (isLadderTopId(id)) {
    if (isGroundLadderId(idAt(x + 1, y))) return -1;
    if (isGroundLadderId(idAt(x - 1, y))) return 1;
  }
  if (isRampartDeck(idAt(x - 1, y)) || isLadderId(idAt(x - 1, y))) return -1;
  return 1;
}

export function blendsTerrain(id: number): boolean {
  const group = terrainGroup(id);
  return group !== 'building' && group !== 'other' && group !== 'wall';
}

/**
 * Corner-only mask. Straight edges stay flush so tiles never grow a rectangular frame
 * or a protruding corner tab. Outer corners round off; inner corners take a concave fillet.
 */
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
  // Concave joins come from the neighboring tile's rounded outer corner.
  // Painting a separate quarter-circle on the diagonal left square sand tabs in the water.

  if (openN && openW && lx < r && ly < r) {
    const dx = r - lx;
    const dy = r - ly;
    if (dx * dx + dy * dy > r * r) return ly <= lx ? 'n' : 'w';
  }
  if (openN && openE && lx >= TILE - r && ly < r) {
    const dx = lx - (TILE - 1 - r);
    const dy = r - ly;
    if (dx * dx + dy * dy > r * r) return ly <= TILE - 1 - lx ? 'n' : 'e';
  }
  if (openS && openW && lx < r && ly >= TILE - r) {
    const dx = r - lx;
    const dy = ly - (TILE - 1 - r);
    if (dx * dx + dy * dy > r * r) return TILE - 1 - ly <= lx ? 's' : 'w';
  }
  if (openS && openE && lx >= TILE - r && ly >= TILE - r) {
    const dx = lx - (TILE - 1 - r);
    const dy = ly - (TILE - 1 - r);
    if (dx * dx + dy * dy > r * r) return TILE - 1 - ly <= TILE - 1 - lx ? 's' : 'e';
  }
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
  // Authored shore tiles carry rectangular sand frames. Draw plain sand and round the coast in code.
  if (id >= 218 && id <= 249) return 52;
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

export function wallLook(id: number): WallLook | null {
  if (id >= 250 && id <= 288) {
    const start = 250 + Math.floor((id - 250) / 3) * 3;
    return WALL_LOOKS.find(([key]) => key === start)?.[1] ?? null;
  }
  if (id >= 289 && id <= 405) {
    const culture = Math.floor((id - 289) / 9);
    return WALL_LOOKS[culture]?.[1] ?? null;
  }
  if (id === 23 || id === 24) return WALL_LOOKS[0][1];
  if (id >= 406 && id <= 457 && (id - 406) % 4 !== 2) {
    return WALL_LOOKS[Math.floor((id - 406) / 4)]?.[1] ?? null;
  }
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

function deckColor(look: WallLook, lx: number, ly: number, vertical: boolean): [number, number, number] {
  if (look.timber) {
    const plank = vertical ? ((lx % 4) + 4) % 4 : ((ly % 4) + 4) % 4;
    if (plank === 0) return look.dk;
    if (plank === 1) return look.hi;
    return look.wall;
  }
  if ((lx + ly * 3) % 8 === 0) return look.hi;
  if ((lx * 2 + ly) % 9 === 0) return look.dk;
  return look.wall;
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
  under?: Uint16Array,
): void {
  const originX = view?.x ?? 0;
  const originY = view?.y ?? 0;
  const width = view?.w ?? mapW * TILE;
  const height = view?.h ?? mapH * TILE;
  ctx.imageSmoothingEnabled = false;
  ctx.clearRect(0, 0, width, height);

  const deckAt = (x: number, y: number): number => {
    if (x < 0 || y < 0 || x >= mapW || y >= mapH) return 0;
    return ground[y * mapW + x] ?? 0;
  };
  const underAt = (x: number, y: number): number => {
    if (!under || x < 0 || y < 0 || x >= mapW || y >= mapH) return 0;
    return under[y * mapW + x] ?? 0;
  };
  const idAt = (x: number, y: number): number => underAt(x, y) || deckAt(x, y);
  const rawGroups = new Array<TerrainGroup>(mapW * mapH);
  for (let i = 0; i < rawGroups.length; i++) rawGroups[i] = terrainGroup((under?.[i] || ground[i]) ?? 0);
  const rawGroup = (x: number, y: number): TerrainGroup => {
    if (x < 0 || y < 0 || x >= mapW || y >= mapH) return 'other';
    return rawGroups[y * mapW + x] ?? 'other';
  };
  const waterId = (id: number) => id === 6 || id === 7 || id === 8 || id === 54;
  // One-tile shore specks sitting in open water read as framed boxes. Draw them as water.
  const specks = new Uint8Array(mapW * mapH);
  for (let y = 0; y < mapH; y++) {
    for (let x = 0; x < mapW; x++) {
      const group = rawGroup(x, y);
      if (group !== 'shore' && group !== 'sand') continue;
      let land = 0;
      for (const [nx, ny] of [[x, y - 1], [x + 1, y], [x, y + 1], [x - 1, y]]) {
        const other = rawGroup(nx, ny);
        if (other !== 'water' && other !== 'other') land += 1;
      }
      // A shore fleck with at most one land neighbor is a tab, not a coast.
      if (land <= 1) specks[y * mapW + x] = 1;
    }
  }
  const shoreSpeck = (x: number, y: number) => x >= 0 && y >= 0 && x < mapW && y < mapH && specks[y * mapW + x] === 1;
  const groupAt = (x: number, y: number): TerrainGroup => (shoreSpeck(x, y) ? 'water' : rawGroup(x, y));

  const tileX0 = Math.max(0, Math.floor(originX / TILE) - 1);
  const tileY0 = Math.max(0, Math.floor(originY / TILE) - 1);
  const tileX1 = Math.min(mapW - 1, Math.ceil((originX + width) / TILE) + 1);
  const tileY1 = Math.min(mapH - 1, Math.ceil((originY + height) / TILE) + 1);

  for (let y = tileY0; y <= tileY1; y++) {
    for (let x = tileX0; x <= tileX1; x++) {
      const id = displayId(shoreSpeck(x, y) ? 7 : idAt(x, y), waterFrame);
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
        if (group === 'water') return other === 'water';
        if (group === 'shore' || group === 'sand') return other === 'shore' || other === 'sand' || other === 'water';
        if (group === 'path') return other === 'path';
        return other === group;
      };
      const linked = Number(same(x, y - 1)) + Number(same(x + 1, y)) + Number(same(x, y + 1)) + Number(same(x - 1, y));
      // A lone 1×1 speck keeps its own tile. Framing it reads as a picture box.
      if (linked === 0) continue;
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
          // Sample the neighbor's interior so a tile border cannot stamp a square tab into the curve.
          const pixel = sample(nx, ny, cut.length === 2 ? 8 : lx, cut.length === 2 ? 8 : ly);
          if (!pixel) continue;
          plot(x * TILE + lx, y * TILE + ly, pixel);
        }
      }
    }
  }

  // Land corners that stick into the water get the same quarter-circle, so the coast
  // does not keep square sand tabs beside a rounded bay.
  for (let y = tileY0; y <= tileY1; y++) {
    for (let x = tileX0; x <= tileX1; x++) {
      const group = groupAt(x, y);
      if (group === 'water' || group === 'wall' || group === 'building' || group === 'other') continue;
      const waterN = groupAt(x, y - 1) === 'water';
      const waterE = groupAt(x + 1, y) === 'water';
      const waterS = groupAt(x, y + 1) === 'water';
      const waterW = groupAt(x - 1, y) === 'water';
      // Only round land corners that stick into the water. Concave shore fillets are painted on the water tile.
      const innerNE = false;
      const innerNW = false;
      const innerSE = false;
      const innerSW = false;
      if (!waterN && !waterE && !waterS && !waterW) continue;
      for (let ly = 0; ly < TILE; ly++) {
        for (let lx = 0; lx < TILE; lx++) {
          const cut = roundedCut(lx, ly, waterN, waterE, waterS, waterW, innerNE, innerNW, innerSE, innerSW);
          if (!cut) continue;
          const nx = cut.includes('e') ? x + 1 : cut.includes('w') ? x - 1 : x;
          const ny = cut.includes('s') ? y + 1 : cut.includes('n') ? y - 1 : y;
          const pixel = sample(groupAt(nx, ny) === 'water' ? nx : x, groupAt(nx, ny) === 'water' ? ny : y, 8, 8)
            ?? sample(x, y - 1, 8, 8);
          if (pixel && groupAt(nx, ny) === 'water') plot(x * TILE + lx, y * TILE + ly, pixel);
          else {
            const waterPixel = sample(x + (waterE ? 1 : waterW ? -1 : 0), y + (waterS ? 1 : waterN ? -1 : 0), lx, ly);
            if (waterPixel) plot(x * TILE + lx, y * TILE + ly, waterPixel);
          }
        }
      }
    }
  }

  // Shore foam hugs the rounded water edge, two pixels wide, with no rectangular frames.
  // The wet mask is built once. Rechecking neighbors for every foam pixel stalls the frame.
  const maskCache = new Map<string, ReturnType<typeof buildMask>>();
  function buildMask(x: number, y: number) {
    const id = idAt(x, y);
    if (!blendsTerrain(id)) return null;
    const group = terrainGroup(id);
    const same = (nx: number, ny: number) => {
      const other = groupAt(nx, ny);
      if (group === 'water') return other === 'water';
      if (group === 'shore' || group === 'sand') return other === 'shore' || other === 'sand' || other === 'water';
      if (group === 'path') return other === 'path';
      return other === group;
    };
    const linked = Number(same(x, y - 1)) + Number(same(x + 1, y)) + Number(same(x, y + 1)) + Number(same(x - 1, y));
    if (linked === 0) return null;
    return {
      openN: !same(x, y - 1),
      openE: !same(x + 1, y),
      openS: !same(x, y + 1),
      openW: !same(x - 1, y),
      innerNE: same(x, y - 1) && same(x + 1, y) && !same(x + 1, y - 1),
      innerNW: same(x, y - 1) && same(x - 1, y) && !same(x - 1, y - 1),
      innerSE: same(x, y + 1) && same(x + 1, y) && !same(x + 1, y + 1),
      innerSW: same(x, y + 1) && same(x - 1, y) && !same(x - 1, y + 1),
    };
  }
  const maskFor = (x: number, y: number) => {
    const key = `${x},${y}`;
    if (!maskCache.has(key)) maskCache.set(key, buildMask(x, y));
    return maskCache.get(key) ?? null;
  };
  const pixelIsWater = (px: number, py: number) => {
    const tx = Math.floor(px / TILE);
    const ty = Math.floor(py / TILE);
    const lx = ((px % TILE) + TILE) % TILE;
    const ly = ((py % TILE) + TILE) % TILE;
    if (groupAt(tx, ty) === 'water') {
      const mask = maskFor(tx, ty);
      if (!mask) return true;
      return !roundedCut(lx, ly, mask.openN, mask.openE, mask.openS, mask.openW, mask.innerNE, mask.innerNW, mask.innerSE, mask.innerSW);
    }
    const group = groupAt(tx, ty);
    if (group === 'wall' || group === 'building' || group === 'other') return false;
    const waterN = groupAt(tx, ty - 1) === 'water';
    const waterE = groupAt(tx + 1, ty) === 'water';
    const waterS = groupAt(tx, ty + 1) === 'water';
    const waterW = groupAt(tx - 1, ty) === 'water';
    const innerNE = !waterN && !waterE && groupAt(tx + 1, ty - 1) === 'water';
    const innerNW = !waterN && !waterW && groupAt(tx - 1, ty - 1) === 'water';
    const innerSE = !waterS && !waterE && groupAt(tx + 1, ty + 1) === 'water';
    const innerSW = !waterS && !waterW && groupAt(tx - 1, ty + 1) === 'water';
    return Boolean(roundedCut(lx, ly, waterN, waterE, waterS, waterW, innerNE, innerNW, innerSE, innerSW));
  };
  const wet = new Uint8Array(width * height);
  const wetAt = (px: number, py: number) => {
    const x = px - originX;
    const y = py - originY;
    if (x < 0 || y < 0 || x >= width || y >= height) return pixelIsWater(px, py);
    return wet[y * width + x] === 1;
  };
  const openWater = (x: number, y: number) => {
    if (groupAt(x, y) !== 'water') return false;
    for (let oy = -1; oy <= 1; oy++) {
      for (let ox = -1; ox <= 1; ox++) {
        if (groupAt(x + ox, y + oy) !== 'water') return false;
      }
    }
    return true;
  };
  for (let y = tileY0; y <= tileY1; y++) {
    for (let x = tileX0; x <= tileX1; x++) {
      const filled = openWater(x, y);
      for (let ly = 0; ly < TILE; ly++) {
        for (let lx = 0; lx < TILE; lx++) {
          const px = x * TILE + lx;
          const py = y * TILE + ly;
          const sx = px - originX;
          const sy = py - originY;
          if (sx < 0 || sy < 0 || sx >= width || sy >= height) continue;
          if (filled || pixelIsWater(px, py)) wet[sy * width + sx] = 1;
        }
      }
    }
  }
  for (let y = tileY0; y <= tileY1; y++) {
    for (let x = tileX0; x <= tileX1; x++) {
      const nearWater = groupAt(x, y) === 'water' || groupAt(x, y - 1) === 'water' || groupAt(x + 1, y) === 'water' || groupAt(x, y + 1) === 'water' || groupAt(x - 1, y) === 'water'
        || groupAt(x - 1, y - 1) === 'water' || groupAt(x + 1, y - 1) === 'water' || groupAt(x - 1, y + 1) === 'water' || groupAt(x + 1, y + 1) === 'water';
      if (!nearWater) continue;
      for (let ly = 0; ly < TILE; ly++) {
        for (let lx = 0; lx < TILE; lx++) {
          const px = x * TILE + lx;
          const py = y * TILE + ly;
          const isWet = wetAt(px, py);
          let landNear = false;
          for (let dy = -2; dy <= 2 && !landNear; dy++) {
            for (let dx = -2; dx <= 2; dx++) {
              if (dx === 0 && dy === 0) continue;
              if (!wetAt(px + dx, py + dy)) landNear = true;
            }
          }
          if (isWet && landNear) plot(px, py, [213, 230, 240]);
          else if (!isWet && (wetAt(px - 1, py) || wetAt(px + 1, py) || wetAt(px, py - 1) || wetAt(px, py + 1))) {
            dim(px, py, 0.8);
          }
        }
      }
    }
  }

  // Orientation-aware 3/4 walls. East-west runs keep a north parapet and a south face.
  // North-south runs are a continuous wall-walk; the tall south face appears only at the south end.
  const isWall = (x: number, y: number) => {
    const id = idAt(x, y);
    return terrainGroup(id) === 'wall' || (id >= 406 && id <= 457);
  };
  for (let y = tileY0; y <= tileY1; y++) {
    for (let x = tileX0; x <= tileX1; x++) {
      const id = idAt(x, y);
      const look = wallLook(id);
      if (!look || terrainGroup(id) !== 'wall') continue;
      const wallN = isWall(x, y - 1);
      const wallS = isWall(x, y + 1);
      const wallE = isWall(x + 1, y);
      const wallW = isWall(x - 1, y);
      const ox = x * TILE;
      const oy = y * TILE;
      const southFace = !wallS;
      const northSouth = (wallN || wallS) && !(wallE && wallW);
      const walkDeck = isRampartDeck(id);
      // A north-south walk stays a plank deck even when one side opens onto the yard.
      // The open inner tile was drawing as vertical parapet logs, so feet landed on that edge.
      const nsWalk = walkDeck && (wallN || wallS) && !southFace;
      for (let ly = 0; ly < TILE; ly++) {
        for (let lx = 0; lx < TILE; lx++) {
          if (southFace) plot(ox + lx, oy + ly, faceColor(look, ox + lx, ly + (wallN ? 0 : 4), TILE + 4));
          else plot(ox + lx, oy + ly, deckColor(look, lx, ly, nsWalk ? false : northSouth || (wallN && wallS && !wallE && !wallW)));
        }
      }
      if (!southFace) {
        if (!wallW) {
          for (let ly = 0; ly < TILE; ly++) {
            plot(ox, oy + ly, look.dk);
            plot(ox + 1, oy + ly, look.wall);
            if (nsWalk) plot(ox + 2, oy + ly, look.hi);
          }
        }
        if (!wallE) {
          for (let ly = 0; ly < TILE; ly++) {
            plot(ox + TILE - 1, oy + ly, look.dk);
            plot(ox + TILE - 2, oy + ly, nsWalk ? look.wall : look.hi);
            if (nsWalk) plot(ox + TILE - 3, oy + ly, look.hi);
          }
        }
        // North parapet belongs on an east-west lip, not on every north-south tile.
        if (!wallN && (wallE || wallW)) {
          for (let lx = 0; lx < TILE; lx++) {
            const merlon = look.timber ? (ox + lx) % 4 !== 3 : (ox + lx) % 5 < 3;
            plot(ox + lx, oy, merlon ? look.hi : look.dk);
            plot(ox + lx, oy + 1, look.wall);
          }
        } else if (!wallN) {
          for (let lx = 2; lx < TILE - 2; lx++) plot(ox + lx, oy, look.hi);
        }
      } else if (!wallN && (wallE || wallW)) {
        for (let lx = 0; lx < TILE; lx++) {
          const merlon = look.timber ? (ox + lx) % 4 !== 3 : (ox + lx) % 5 < 3;
          plot(ox + lx, oy, merlon ? look.hi : look.dk);
        }
      }
      if (southFace) {
        for (let lx = 0; lx < TILE; lx++) {
          plot(ox + lx, oy + TILE - 1, look.dk);
          if (isWall(x, y + 1)) continue;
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
  const doorY0 = Math.max(1, tileY0 - 2);
  const doorY1 = Math.min(mapH - 1, tileY1 + 2);
  const doorX0 = Math.max(0, tileX0);
  const doorX1 = Math.min(mapW - 1, tileX1);
  for (let y = doorY0; y <= doorY1; y++) {
    for (let x = doorX0; x <= doorX1; x++) {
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

  const peek = (x: number, y: number): [number, number, number] | null => {
    const sx = x - originX;
    const sy = y - originY;
    if (sx < 0 || sy < 0 || sx >= width || sy >= height) return null;
    const i = (sy * width + sx) * 4;
    return [out[i], out[i + 1], out[i + 2]];
  };
  const stroke = (x0: number, y0: number, x1: number, y1: number, rgb: [number, number, number]) => {
    let x = Math.round(x0);
    let y = Math.round(y0);
    const tx = Math.round(x1);
    const ty = Math.round(y1);
    const dx = Math.abs(tx - x);
    const sx = x < tx ? 1 : -1;
    const dy = -Math.abs(ty - y);
    const sy = y < ty ? 1 : -1;
    let err = dx + dy;
    for (;;) {
      plot(x, y, rgb);
      if (x === tx && y === ty) break;
      const e2 = 2 * err;
      if (e2 >= dy) {
        err += dy;
        x += sx;
      }
      if (e2 <= dx) {
        err += dx;
        y += sy;
      }
    }
  };

  // Rooftop walks keep a plank ridge and a dark lip so the high path reads apart from the roof face.
  for (let y = tileY0; y <= tileY1; y++) {
    for (let x = tileX0; x <= tileX1; x++) {
      const id = idAt(x, y);
      if (!isRooftopWalk(id)) continue;
      const ox = x * TILE;
      const oy = y * TILE;
      const part = (id - 458) % 5;
      const openN = !isRooftopWalk(idAt(x, y - 1)) && !isRampartDeck(idAt(x, y - 1));
      const openS = !isRooftopWalk(idAt(x, y + 1)) && !isRampartDeck(idAt(x, y + 1));
      const openE = !isRooftopWalk(idAt(x + 1, y)) && !isRampartDeck(idAt(x + 1, y));
      const openW = !isRooftopWalk(idAt(x - 1, y)) && !isRampartDeck(idAt(x - 1, y));
      if (part === 2) {
        for (let ly = 0; ly < TILE; ly++) {
          plot(ox + 1, oy + ly, [74, 44, 24]);
          plot(ox + 2, oy + ly, [208, 160, 96]);
          plot(ox + 13, oy + ly, [208, 160, 96]);
          plot(ox + 14, oy + ly, [74, 44, 24]);
        }
      }
      if (openS) {
        for (let lx = 0; lx < TILE; lx++) {
          plot(ox + lx, oy + TILE - 2, [58, 36, 24]);
          plot(ox + lx, oy + TILE - 1, [42, 26, 16]);
        }
      }
      if (openN) {
        for (let lx = 1; lx < TILE - 1; lx++) plot(ox + lx, oy, [232, 208, 160]);
      }
      if (openW) {
        for (let ly = 0; ly < TILE; ly++) plot(ox, oy + ly, [58, 36, 24]);
      }
      if (openE) {
        for (let ly = 0; ly < TILE; ly++) plot(ox + TILE - 1, oy + ly, [58, 36, 24]);
      }
    }
  }

  // Ladders are painted after the wall faces so the inner climb stays readable.
  // East-west walls keep a vertical climb. North-south walls get one 3/4 ladder
  // rising from the city ground onto the rampart deck.
  for (let y = tileY0; y <= tileY1; y++) {
    for (let x = tileX0; x <= tileX1; x++) {
      const id = idAt(x, y);
      if (id < 406 || id > 457) continue;
      const part = (id - 406) % 4;
      if (part !== 2 && part !== 3) continue;
      const ox = x * TILE;
      const oy = y * TILE;
      const look = climbLook(idAt, x, y);
      const stair = shortRampartStair(idAt, x, y);
      if (stair) {
        if (part === 3) continue;
        drawRampartStairs(plot, dim, stair, look);
        continue;
      }
      const frontTop = frontLadderTop(idAt, x, y);
      if (frontTop !== null) {
        drawFrontLadder(plot, dim, x, y, frontTop, look);
        continue;
      }
      if (ladderAxis(idAt, x, y) === 'ew') {
        const rise = ladderRise(idAt, x, y);
        if (part === 3 && (isGroundLadderId(idAt(x + (rise < 0 ? 1 : -1), y)))) continue;
        const groundX = part === 2 ? x : x + (rise < 0 ? 1 : -1);
        const cityX = groundX + (rise < 0 ? 1 : -1);
        const cityId = idAt(cityX, y);
        const cityIsGround = cityId > 0 && terrainGroup(cityId) !== 'wall' && !isLadderId(cityId);
        if (part === 2 && cityIsGround) {
          for (let ly = 0; ly < TILE; ly++) {
            for (let lx = 0; lx < TILE; lx++) {
              const pixel = peek(cityX * TILE + lx, y * TILE + ly);
              if (pixel) plot(ox + lx, oy + ly, pixel);
            }
          }
        }
        // Side-wall climbs stay on the inner tile so the ladder does not lean past the outer rampart.
        const face = groundX * TILE;
        const top = y * TILE - 10;
        const bottom = y * TILE + 14;
        for (let py = top; py <= bottom; py++) {
          dim(face + 2, py, 0.64);
          dim(face + 13, py, 0.72);
          plot(face + 3, py, look.outline);
          plot(face + 4, py, look.wood);
          plot(face + 5, py, look.hi);
          plot(face + 10, py, look.hi);
          plot(face + 11, py, look.wood);
          plot(face + 12, py, look.outline);
        }
        for (let py = bottom - 2; py >= top + 2; py -= 4) {
          for (let px = face + 5; px < face + 11; px++) {
            plot(px, py, look.wood);
            plot(px, py + 1, look.shade);
          }
        }
        for (let px = face + 2; px <= face + 13; px++) dim(px, bottom + 1, 0.55);
      } else {
        for (let ly = 0; ly < TILE; ly++) {
          plot(ox + 3, oy + ly, look.outline);
          plot(ox + 4, oy + ly, look.wood);
          plot(ox + 5, oy + ly, look.hi);
          plot(ox + 10, oy + ly, look.hi);
          plot(ox + 11, oy + ly, look.wood);
          plot(ox + 12, oy + ly, look.outline);
        }
        for (const ly of [2, 6, 10, 14]) {
          for (let lx = 5; lx < 11; lx++) {
            plot(ox + lx, oy + ly, look.wood);
            if (ly + 1 < TILE) plot(ox + lx, oy + ly + 1, look.shade);
          }
        }
      }
    }
  }

  // Gate arches sit on the road that runs between curtain walls.
  for (let y = tileY0; y <= tileY1; y++) {
    for (let x = tileX0; x <= tileX1; x++) {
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

  // Overhead decks sit on the street they span, so the road still reads underneath.
  if (under) {
    for (let y = tileY0; y <= tileY1; y++) {
      for (let x = tileX0; x <= tileX1; x++) {
        if (!underAt(x, y)) continue;
        drawUnderpassDeck(plot, dim, deckAt, x, y);
      }
    }
  }

  ctx.putImageData(image, 0, 0);
}

function drawUnderpassDeck(
  plot: (x: number, y: number, rgb: [number, number, number]) => void,
  dim: (x: number, y: number, amount: number) => void,
  deckAt: (x: number, y: number) => number,
  x: number,
  y: number,
): void {
  const id = deckAt(x, y);
  const ox = x * TILE;
  const oy = y * TILE;
  const rampart = id >= 406 && id <= 457 && ((id - 406) % 4 === 0 || (id - 406) % 4 === 3);
  const look = rampart ? wallLook(id) : null;
  const wood: [number, number, number] = look?.timber ? look.wall : look ? look.wall : [141, 90, 56];
  const hi: [number, number, number] = look?.timber ? look.hi : look ? look.hi : [196, 142, 88];
  const dk: [number, number, number] = look ? look.dk : [42, 26, 16];
  for (let ly = 1; ly <= 11; ly++) {
    for (let lx = 1; lx < TILE - 1; lx++) {
      plot(ox + lx, oy + ly, ly === 1 || ly === 11 ? dk : lx % 4 === 0 ? hi : wood);
    }
  }
  for (let ly = 0; ly < TILE; ly++) {
    plot(ox, oy + ly, dk);
    plot(ox + TILE - 1, oy + ly, dk);
    dim(ox + 1, oy + ly, 0.72);
    dim(ox + TILE - 2, oy + ly, 0.72);
  }
  for (let lx = 0; lx < TILE; lx++) dim(ox + lx, oy + 13, 0.45);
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
