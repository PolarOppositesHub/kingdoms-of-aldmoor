/**
 * Hand-painted 16-bit breach tiles. Colors follow the city's wall palette so
 * Hoffender timber and stone cities keep their own masonry.
 */

import { wallLook } from './autotile';
import { isWallMass } from '../sim/ramparts';
import type { MapData } from '../sim/types';

type Rgb = [number, number, number];
type WallLook = { wall: Rgb; dk: Rgb; hi: Rgb; timber: boolean };

function put(data: Uint8ClampedArray, w: number, x: number, y: number, rgb: Rgb, a = 255): void {
  if (x < 0 || y < 0 || x >= w) return;
  const i = (y * w + x) * 4;
  if (i < 0 || i + 3 >= data.length) return;
  data[i] = rgb[0];
  data[i + 1] = rgb[1];
  data[i + 2] = rgb[2];
  data[i + 3] = a;
}

function shade(rgb: Rgb, delta: number): Rgb {
  return [
    Math.max(0, Math.min(255, rgb[0] + delta)),
    Math.max(0, Math.min(255, rgb[1] + delta)),
    Math.max(0, Math.min(255, rgb[2] + delta)),
  ];
}

function lookFor(groundId: number): WallLook {
  return wallLook(groundId) ?? { wall: [141, 90, 56], dk: [58, 36, 24], hi: [208, 154, 98], timber: true };
}

function floorTone(map: MapData | undefined, tx: number, ty: number): Rgb {
  if (!map) return [214, 222, 230];
  const ids = [
    map.ground[(ty + 1) * map.width + tx],
    map.ground[(ty - 1) * map.width + tx],
    map.ground[ty * map.width + tx - 1],
    map.ground[ty * map.width + tx + 1],
  ];
  if (ids.some((id) => id === 1 || id === 2 || id === 3 || id === 4)) return [92, 104, 118];
  if (ids.some((id) => id === 5 || id === 6 || (id !== undefined && id >= 40 && id <= 60))) return [92, 118, 62];
  return [118, 96, 68];
}

/** Paint one breached wall tile, plus the south facade drop when the curtain faces south. */
export function paintBreachTile(
  data: Uint8ClampedArray,
  stride: number,
  ox: number,
  oy: number,
  groundId: number,
  variant: number,
  floor: Rgb = [226, 234, 240],
  southFace = true,
): void {
  const look = lookFor(groundId);
  const rubble: Rgb = shade(look.wall, -22);
  const chip: Rgb = look.hi;
  const crack: Rgb = look.dk;
  const ember: Rgb = [232, 146, 58];
  const spark: Rgb = [255, 214, 120];
  const dust: Rgb = look.timber ? [214, 196, 160] : [196, 196, 188];
  const timber: Rgb = look.timber ? shade(look.wall, -10) : [120, 78, 42];
  const gapL = 3 + (variant % 2);
  const gapR = 13 - (variant % 3 === 0 ? 1 : 0);

  for (let y = 0; y < 16; y++) {
    for (let x = 0; x < 16; x++) {
      const jamb = x < gapL || x >= gapR;
      if (jamb) {
        const plank = look.timber && x % 3 === 1 ? shade(look.wall, 10) : look.wall;
        put(data, stride, ox + x, oy + y, y > 12 ? look.dk : plank);
      } else {
        const shadeY = y < 6 ? shade(floor, -18) : floor;
        put(data, stride, ox + x, oy + y, shadeY);
      }
    }
  }

  // Jagged missing crown.
  for (let x = gapL; x < gapR; x++) {
    const jag = 1 + ((x + variant) % 3);
    for (let y = 0; y < jag; y++) put(data, stride, ox + x, oy + y, floor);
    put(data, stride, ox + x, oy + jag, chip);
    put(data, stride, ox + gapL - 1, oy + 2 + ((x + variant) % 4), crack);
    put(data, stride, ox + gapR, oy + 3 + ((x + variant) % 3), crack);
  }

  // Splintered timber braces leaning into the gap.
  for (let i = 0; i < 8; i++) {
    put(data, stride, ox + gapL, oy + 4 + i, timber);
    put(data, stride, ox + gapR - 1, oy + 5 + i, shade(timber, -18));
  }
  put(data, stride, ox + gapL + 1, oy + 7, timber);
  put(data, stride, ox + gapL + 2, oy + 8, shade(timber, 16));
  put(data, stride, ox + gapR - 2, oy + 9, timber);
  put(data, stride, ox + gapR - 3, oy + 10, crack);

  // Broken masonry and rubble piled on the threshold.
  const chips: Array<[number, number]> = [
    [5, 13], [6, 12], [7, 13], [8, 14], [9, 13], [10, 12], [4, 14], [11, 14], [7, 11], [8, 12], [6, 14], [9, 14],
  ];
  for (const [x, y] of chips) put(data, stride, ox + x, oy + y, (x + y + variant) % 2 ? rubble : chip);
  put(data, stride, ox + 6, oy + 10, crack);
  put(data, stride, ox + 9, oy + 11, crack);

  // Dust, torch sparks, and a warm rim on the broken jambs.
  put(data, stride, ox + 5, oy + 8, dust, 190);
  put(data, stride, ox + 8, oy + 6, dust, 160);
  put(data, stride, ox + 11, oy + 9, dust, 170);
  put(data, stride, ox + 7, oy + 4, spark);
  put(data, stride, ox + 10, oy + 3, ember);
  put(data, stride, ox + 3, oy + 2, ember);
  if (variant % 2 === 0) put(data, stride, ox + 8, oy + 2, spark);

  if (!southFace) return;
  for (let drop = 0; drop < 8; drop++) {
    for (let x = 0; x < 16; x++) {
      const jamb = x < gapL || x >= gapR;
      if (jamb) {
        put(data, stride, ox + x, oy + 16 + drop, drop > 5 ? look.dk : shade(look.wall, -8 - drop));
      } else if (drop < 2) {
        put(data, stride, ox + x, oy + 16 + drop, shade(floor, -8));
      } else if (drop === 2 && (x + variant) % 2 === 0) {
        put(data, stride, ox + x, oy + 16 + drop, rubble);
      }
    }
  }
  put(data, stride, ox + 6, oy + 18, chip);
  put(data, stride, ox + 9, oy + 19, rubble);
  put(data, stride, ox + 8, oy + 17, spark);
}

export function drawBreachOverlay(
  ctx: CanvasRenderingContext2D,
  tiles: Array<{ tx: number; ty: number; ground: number }>,
  view: { x: number; y: number },
  tileWidth: number,
  map?: MapData,
): void {
  const image = ctx.getImageData(0, 0, ctx.canvas.width, ctx.canvas.height);
  tiles.forEach((tile, index) => {
    const x = tile.tx * tileWidth - view.x;
    const y = tile.ty * tileWidth - view.y;
    if (x + tileWidth < 0 || y + tileWidth + 8 < 0 || x >= ctx.canvas.width || y >= ctx.canvas.height) return;
    const southFace = map ? !isWallMass(map.ground[(tile.ty + 1) * map.width + tile.tx] ?? 0) : true;
    paintBreachTile(image.data, ctx.canvas.width, Math.round(x), Math.round(y), tile.ground, index, floorTone(map, tile.tx, tile.ty), southFace);
  });
  ctx.putImageData(image, 0, 0);
}
