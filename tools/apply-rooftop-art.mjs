/**
 * Append rooftop tiles to the existing tileset.
 * Does not redraw maps, actors, or the rest of the sheet.
 */
import { readFileSync, writeFileSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { PNG } from 'pngjs';
import { paintRooftopTiles, ROOFTOP_END } from './rooftop-tiles.mjs';

const root = join(dirname(fileURLToPath(import.meta.url)), '..');
const file = join(root, 'src', 'assets', 'tiles.png');
const COLS = 8;
const TILE = 16;
const MARGIN = 1;
const SPACING = 2;

function origin(id) {
  const index = id - 1;
  return {
    x: MARGIN + (index % COLS) * (TILE + SPACING),
    y: MARGIN + Math.floor(index / COLS) * (TILE + SPACING),
  };
}

function setPx(png, x, y, c) {
  if (x < 0 || y < 0 || x >= png.width || y >= png.height) return;
  const i = (y * png.width + x) * 4;
  png.data[i] = c[0];
  png.data[i + 1] = c[1];
  png.data[i + 2] = c[2];
  png.data[i + 3] = c[3];
}

function blitTile(png, tile, id) {
  const { x: ox, y: oy } = origin(id);
  for (let y = 0; y < TILE; y++) {
    for (let x = 0; x < TILE; x++) setPx(png, ox + x, oy + y, tile.get(x, y));
  }
  for (let y = 0; y < TILE; y++) {
    setPx(png, ox - 1, oy + y, tile.get(0, y));
    setPx(png, ox + TILE, oy + y, tile.get(TILE - 1, y));
  }
  for (let x = 0; x < TILE; x++) {
    setPx(png, ox + x, oy - 1, tile.get(x, 0));
    setPx(png, ox + x, oy + TILE, tile.get(x, TILE - 1));
  }
  setPx(png, ox - 1, oy - 1, tile.get(0, 0));
  setPx(png, ox + TILE, oy - 1, tile.get(TILE - 1, 0));
  setPx(png, ox - 1, oy + TILE, tile.get(0, TILE - 1));
  setPx(png, ox + TILE, oy + TILE, tile.get(TILE - 1, TILE - 1));
}

const src = PNG.sync.read(readFileSync(file));
const rows = Math.ceil(ROOFTOP_END / COLS);
const width = MARGIN * 2 + COLS * TILE + (COLS - 1) * SPACING;
const height = MARGIN * 2 + rows * TILE + (rows - 1) * SPACING;
const out = new PNG({ width, height });
out.data.fill(0);
for (let y = 0; y < src.height; y++) {
  for (let x = 0; x < src.width; x++) {
    const si = (y * src.width + x) * 4;
    const di = (y * width + x) * 4;
    out.data[di] = src.data[si];
    out.data[di + 1] = src.data[si + 1];
    out.data[di + 2] = src.data[si + 2];
    out.data[di + 3] = src.data[si + 3];
  }
}
for (const [id, tile] of paintRooftopTiles()) blitTile(out, tile, id);
writeFileSync(file, PNG.sync.write(out));
console.log(`Wrote rooftop tiles ${458}-${ROOFTOP_END} into ${file} (${width}x${height})`);
