/**
 * Append walled-city tiles and street props onto the existing sheets.
 * Does not redraw the rest of the art.
 */
import { readFileSync, writeFileSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { PNG } from 'pngjs';
import { blit, createImage, hex } from './pixel.mjs';
import { paintCityTiles } from './city-tiles.mjs';

const root = join(dirname(fileURLToPath(import.meta.url)), '..');
const TILE = 16;
const COLS = 8;
const MARGIN = 1;
const SPACING = 2;

function loadPng(file) {
  const png = PNG.sync.read(readFileSync(file));
  const img = createImage(png.width, png.height);
  img.data.set(png.data);
  return img;
}

async function savePng(file, img) {
  const png = new PNG({ width: img.w, height: img.h });
  png.data.set(img.data);
  writeFileSync(file, PNG.sync.write(png));
}

function sheetSize(maxId) {
  const rows = Math.ceil(maxId / COLS);
  return {
    rows,
    w: MARGIN * 2 + COLS * TILE + (COLS - 1) * SPACING,
    h: MARGIN * 2 + rows * TILE + (rows - 1) * SPACING,
  };
}

function stampTile(sheet, id, tile) {
  const index = id - 1;
  const col = index % COLS;
  const row = Math.floor(index / COLS);
  const ox = MARGIN + col * (TILE + SPACING);
  const oy = MARGIN + row * (TILE + SPACING);
  blit(sheet, tile, ox, oy);
  for (let y = 0; y < TILE; y++) {
    sheet.set(ox - 1, oy + y, tile.get(0, y));
    sheet.set(ox + TILE, oy + y, tile.get(TILE - 1, y));
  }
  for (let x = 0; x < TILE; x++) {
    sheet.set(ox + x, oy - 1, tile.get(x, 0));
    sheet.set(ox + x, oy + TILE, tile.get(x, TILE - 1));
  }
  sheet.set(ox - 1, oy - 1, tile.get(0, 0));
  sheet.set(ox + TILE, oy - 1, tile.get(TILE - 1, 0));
  sheet.set(ox - 1, oy + TILE, tile.get(0, TILE - 1));
  sheet.set(ox + TILE, oy + TILE, tile.get(TILE - 1, TILE - 1));
}

function drawBench() {
  const img = createImage(16, 12);
  const wood = hex('#8d5a38');
  const hi = hex('#d09a62');
  const dk = hex('#3a2418');
  for (let x = 1; x < 15; x++) {
    img.set(x, 4, hi);
    img.set(x, 5, wood);
    img.set(x, 6, dk);
  }
  for (const x of [2, 13]) {
    img.set(x, 7, wood);
    img.set(x, 8, dk);
    img.set(x, 9, dk);
  }
  return img;
}

function drawPlanter() {
  const img = createImage(14, 12);
  const pot = hex('#8a5a3c');
  const leaf = hex('#3e6b40');
  const hi = hex('#7aa85a');
  for (let y = 6; y < 12; y++) for (let x = 2; x < 12; x++) img.set(x, y, pot);
  for (let x = 1; x < 13; x++) img.set(x, 6, hex('#5c3a28'));
  img.set(6, 2, hi);
  img.set(7, 2, leaf);
  img.set(5, 3, leaf);
  img.set(8, 3, hi);
  img.set(4, 4, leaf);
  img.set(9, 4, leaf);
  img.set(6, 5, leaf);
  img.set(7, 5, hi);
  return img;
}

function drawBrazier() {
  const img = createImage(12, 16);
  const iron = hex('#556068');
  const hi = hex('#d7dee6');
  const fire = hex('#e07030');
  const glow = hex('#f0c56a');
  for (let y = 8; y < 15; y++) {
    img.set(3, y, iron);
    img.set(8, y, iron);
  }
  for (let x = 2; x < 10; x++) img.set(x, 8, hi);
  for (let x = 3; x < 9; x++) img.set(x, 7, iron);
  img.set(5, 4, glow);
  img.set(6, 4, fire);
  img.set(5, 5, fire);
  img.set(6, 5, glow);
  img.set(4, 6, fire);
  img.set(7, 6, fire);
  img.set(5, 15, iron);
  img.set(6, 15, iron);
  return img;
}

function drawSignpost() {
  const img = createImage(14, 20);
  const wood = hex('#8d5a38');
  const hi = hex('#d09a62');
  const ink = hex('#1c1418');
  for (let y = 2; y < 20; y++) {
    img.set(6, y, wood);
    img.set(7, y, hi);
  }
  for (let x = 2; x < 13; x++) {
    img.set(x, 4, hi);
    img.set(x, 5, wood);
    img.set(x, 6, wood);
  }
  img.set(4, 5, ink);
  img.set(8, 5, ink);
  return img;
}

function appendProps(sheet, atlas) {
  const extras = {
    bench: drawBench(),
    planter: drawPlanter(),
    brazier: drawBrazier(),
    signpost: drawSignpost(),
  };
  const already = Object.keys(extras).every((name) => atlas.props[name]);
  if (already && sheet.h >= 370) {
    // Still redraw extras onto a taller sheet if the names exist from a prior run.
  }
  let y = sheet.h;
  let x = 0;
  let rowH = 0;
  const next = [];
  for (const [name, img] of Object.entries(extras)) {
    if (atlas.props[name] && atlas.props[name].y < sheet.h) continue;
    if (x + img.w > sheet.w) {
      x = 0;
      y += rowH;
      rowH = 0;
    }
    next.push({ name, img, x, y });
    atlas.props[name] = {
      x,
      y,
      w: img.w,
      h: img.h,
      anchorX: Math.floor(img.w / 2),
      anchorY: img.h - 1,
    };
    x += img.w;
    rowH = Math.max(rowH, img.h);
  }
  if (!next.length) return sheet;
  const grown = createImage(sheet.w, y + rowH);
  blit(grown, sheet, 0, 0);
  for (const p of next) blit(grown, p.img, p.x, p.y);
  return grown;
}

const tilesPath = join(root, 'src/assets/tiles.png');
const propsPath = join(root, 'src/assets/props.png');
const atlasPath = join(root, 'src/assets/atlas.json');
const painted = paintCityTiles();
const maxId = Math.max(...painted.keys());
const size = sheetSize(maxId);
const oldTiles = loadPng(tilesPath);
const tiles = createImage(size.w, size.h);
blit(tiles, oldTiles, 0, 0);
for (const [id, tile] of painted) stampTile(tiles, id, tile);
await savePng(tilesPath, tiles);

const atlas = JSON.parse(readFileSync(atlasPath, 'utf8'));
const props = appendProps(loadPng(propsPath), atlas);
await savePng(propsPath, props);
writeFileSync(atlasPath, `${JSON.stringify(atlas, null, 2)}\n`);
console.log(`city art tiles ${tiles.w}x${tiles.h} props ${props.w}x${props.h}`);
