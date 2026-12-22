/**
 * Curtain walls, round towers, and tower caps for the walled cities.
 * Original 16px tiles. Wall-tops keep a flat parapet so a later rampart pass
 * can sit on the same run without redrawing the curtain.
 */
import { createImage, hex } from './pixel.mjs';
import { T } from './frostmere-map.mjs';

function tile() {
  return createImage(16, 16);
}

function fill(img, c) {
  for (let y = 0; y < 16; y++) for (let x = 0; x < 16; x++) img.set(x, y, c);
}

const PAL = {
  barb: { wall: '#8d5a38', wallDk: '#3a2418', wallHi: '#d09a62', roof: '#c4a070', roofDk: '#6a4030', trim: '#9a3034', timber: true, footing: '#e6eef4' },
  human: { wall: '#8a7d72', wallDk: '#4e463f', wallHi: '#d2c3b2', roof: '#5c6a78', roofDk: '#2e3844', trim: '#e6c15a', footing: '#6e8f5a' },
  elf: { wall: '#cfc6b4', wallDk: '#6a7380', wallHi: '#f4f1ea', roof: '#2a5080', roofDk: '#14283f', trim: '#e8eef6', footing: '#6e8f5a' },
  wood: { wall: '#6a4a30', wallDk: '#2e2016', wallHi: '#a07850', roof: '#245c32', roofDk: '#14301c', trim: '#c4a060', timber: true, footing: '#6e8f5a' },
  dwarf: { wall: '#5a5048', wallDk: '#2a2420', wallHi: '#8a8078', roof: '#3a342e', roofDk: '#1c1814', trim: '#e6c15a', footing: '#8b97a3' },
  darkbrune: { wall: '#2a2428', wallDk: '#100c10', wallHi: '#5a4038', roof: '#1c1418', roofDk: '#0a0808', trim: '#e07030', footing: '#8b97a3' },
  mistbrune: { wall: '#b7c3d0', wallDk: '#5a6a7a', wallHi: '#e8eef4', roof: '#8aa0b8', roofDk: '#3a4a5c', trim: '#d5c6f0', footing: '#6e8f5a' },
  ogre: { wall: '#6a6458', wallDk: '#2e2a24', wallHi: '#a09888', roof: '#6a4030', roofDk: '#2a1810', trim: '#d8d0c0', hide: true, footing: '#6b5344' },
  halfling: { wall: '#c4a574', wallDk: '#6a4a28', wallHi: '#f0ddb0', roof: '#6a8f45', roofDk: '#2c4a22', trim: '#2f6b3a', footing: '#6e8f5a' },
  darkelf: { wall: '#24182e', wallDk: '#100814', wallHi: '#6a5080', roof: '#140c1c', roofDk: '#08040c', trim: '#c9a0e0', footing: '#6e8f5a' },
  troll: { wall: '#3e5234', wallDk: '#1c2818', wallHi: '#7a9460', roof: '#4a3828', roofDk: '#241810', trim: '#e6dcc4', footing: '#6b5344' },
  kharn: { wall: '#5a534c', wallDk: '#2a2622', wallHi: '#8a8078', roof: '#3a2018', roofDk: '#1a100c', trim: '#c4b090', footing: '#6b5344' },
  zasar: { wall: '#c4a060', wallDk: '#6a4a28', wallHi: '#f0ddb0', roof: '#3a6a48', roofDk: '#1c3824', trim: '#d4a017', footing: '#6e8f5a' },
};

function masonryColor(pal, x, y) {
  if (pal.timber) {
    // Upright palisade logs, never horizontal floorboards.
    const log = x % 4;
    if (y === 0) return pal.wallHi;
    if (log === 0) return pal.wallDk;
    if (log === 1) return pal.wallHi;
    if (y > 12) return pal.wallDk;
    return pal.wall;
  }
  const course = Math.floor(y / 4);
  const row = y % 4;
  const shift = (course % 2) * 4;
  if (y === 0) return pal.wallHi;
  if (row === 0) return pal.wallDk;
  if (((x + shift) % 8) === 0) return pal.wallDk;
  if (row === 1 && ((x + shift) % 8) === 3) return pal.wallHi;
  if (y > 13) return pal.wallDk;
  return pal.wall;
}

function paintCurtain(pal) {
  const img = tile();
  // 3/4 curtain: lit parapet on the crown, vertical face below, darker footing.
  for (let y = 0; y < 16; y++) {
    for (let x = 0; x < 16; x++) img.set(x, y, hex(masonryColor(pal, x, y)));
  }
  if (pal.timber) {
    for (let x = 1; x < 16; x += 4) {
      img.set(x, 0, hex(pal.wallHi));
      img.set(x + 1, 0, hex(pal.wall));
      img.set(x, 1, hex(pal.wallDk));
    }
  } else {
    for (let x = 1; x < 15; x += 4) {
      img.set(x, 0, hex(pal.wallHi));
      img.set(x + 1, 0, hex(pal.wallHi));
      img.set(x + 2, 1, hex(pal.wallDk));
    }
  }
  if (pal.hide) {
    img.set(5, 6, hex('#e6dcc4'));
    img.set(12, 13, hex('#e6dcc4'));
  }
  return img;
}

function inDisk(x, y, cx, cy, r) {
  const dx = x - cx;
  const dy = y - cy;
  return dx * dx + dy * dy <= r * r;
}

function paintTower(pal) {
  const img = tile();
  for (let y = 0; y < 16; y++) {
    for (let x = 0; x < 16; x++) img.set(x, y, hex(masonryColor(pal, x, y)));
  }
  for (const x of [1, 6, 11]) {
    img.set(x, 0, hex(pal.wallHi));
    img.set(x + 1, 0, hex(pal.wallHi));
    img.set(x, 1, hex(pal.wall));
    img.set(x + 1, 1, hex(pal.wall));
    img.set(x + 2, 1, hex(pal.wallDk));
  }
  img.set(7, 8, hex('#1c1418'));
  img.set(7, 9, hex('#1c1418'));
  img.set(8, 9, hex(pal.wallDk));
  return img;
}

function paintCap(pal) {
  const img = tile();
  fill(img, hex(pal.wallDk));
  for (let y = 0; y < 16; y++) {
    for (let x = 0; x < 16; x++) {
      if (!inDisk(x, y, 7.5, 8, 7.2)) continue;
      const ring = !inDisk(x, y, 7.5, 8, 5.4);
      img.set(x, y, hex(ring ? pal.roofDk : pal.roof));
      if (!ring && y < 7) img.set(x, y, hex(pal.roof));
    }
  }
  img.set(7, 7, hex(pal.trim));
  img.set(8, 7, hex(pal.trim));
  return img;
}

const KEY = {
  barb: 'BARB',
  human: 'HUMAN',
  elf: 'ELF',
  wood: 'WOOD',
  dwarf: 'DWARF',
  darkbrune: 'DARKBRUNE',
  mistbrune: 'MISTBRUNE',
  ogre: 'OGRE',
  halfling: 'HALFLING',
  darkelf: 'DARKELF',
  troll: 'TROLL',
  kharn: 'KHARN',
  zasar: 'ZASAR',
};

const DRUM = ['NW', 'N', 'NE', 'W', 'C', 'E', 'SW', 'S', 'SE'];

export function cityTiles(culture) {
  const key = KEY[culture] ?? 'HUMAN';
  return {
    curtain: T[`${key}_CURTAIN`],
    tower: T[`${key}_TOWER`],
    cap: T[`${key}_CAP`],
    drum: DRUM.map((part) => T[`${key}_DRUM_${part}`]),
  };
}

function inRoundedRect(x, y, x0, y0, x1, y1, radius) {
  if (x < x0 || x > x1 || y < y0 || y > y1) return false;
  const cx = x < x0 + radius ? x0 + radius : x > x1 - radius ? x1 - radius : x;
  const cy = y < y0 + radius ? y0 + radius : y > y1 - radius ? y1 - radius : y;
  const dx = x - cx;
  const dy = y - cy;
  return dx * dx + dy * dy <= radius * radius;
}

/** One 48×48 bastion, sliced into nine tiles so the mass joins the curtain. */
function paintDrum(pal) {
  const sheet = createImage(48, 48);

  // Corners keep the curtain masonry so the bastion joins the wall instead of
  // sitting on a contrasting pad or reading as a pasted circle.
  for (let y = 0; y < 48; y++) {
    for (let x = 0; x < 48; x++) sheet.set(x, y, hex(masonryColor(pal, x, y)));
  }

  for (let y = 0; y < 48; y++) {
    for (let x = 0; x < 48; x++) {
      if (!inRoundedRect(x, y, 1, 2, 46, 46, 6)) continue;
      const rim = !inRoundedRect(x, y, 3, 4, 44, 44, 5);
      let color = masonryColor(pal, x, y);
      if (rim) color = pal.wallDk;
      sheet.set(x, y, hex(color));
    }
  }

  // Crenellated crown, then a tall cylindrical face that darkens toward the footing.
  for (let x = 5; x <= 39; x += 6) {
    for (let ox = 0; ox < 4; ox++) {
      sheet.set(x + ox, 1, hex(pal.wallHi));
      sheet.set(x + ox, 2, hex(pal.wallHi));
      sheet.set(x + ox, 3, hex(pal.wall));
      sheet.set(x + ox, 4, hex(pal.wall));
      sheet.set(x + ox, 5, hex(pal.wallDk));
    }
    sheet.set(x + 4, 3, hex(pal.wallDk));
    sheet.set(x + 5, 3, hex(pal.wallDk));
    sheet.set(x + 4, 4, hex(pal.wallDk));
    sheet.set(x + 5, 4, hex(pal.wallDk));
  }
  for (let y = 28; y < 46; y++) {
    for (let x = 4; x < 44; x++) {
      if (!inRoundedRect(x, y, 1, 2, 46, 46, 6)) continue;
      const shade = y > 40 ? pal.wallDk : y > 36 ? pal.wall : masonryColor(pal, x, y);
      sheet.set(x, y, hex(shade));
    }
  }
  for (let x = 6; x < 42; x++) sheet.set(x, 45, hex(pal.wallDk));

  // Narrow arrow slits, not a turret doorway.
  for (const x of [16, 30]) {
    sheet.set(x, 23, hex(pal.wallDk));
    sheet.set(x, 24, hex('#1c1418'));
    sheet.set(x, 25, hex('#1c1418'));
    sheet.set(x, 26, hex('#1c1418'));
    sheet.set(x + 1, 24, hex(pal.wallDk));
    sheet.set(x + 1, 25, hex(pal.wallDk));
    sheet.set(x + 1, 26, hex(pal.wallDk));
  }

  const parts = [];
  for (let row = 0; row < 3; row++) {
    for (let col = 0; col < 3; col++) {
      const img = tile();
      for (let y = 0; y < 16; y++) {
        for (let x = 0; x < 16; x++) img.set(x, y, sheet.get(col * 16 + x, row * 16 + y));
      }
      parts.push(img);
    }
  }
  return parts;
}

export function paintCityTiles() {
  const out = new Map();
  for (const [culture, pal] of Object.entries(PAL)) {
    const ids = cityTiles(culture);
    out.set(ids.curtain, paintCurtain(pal));
    out.set(ids.tower, paintTower(pal));
    out.set(ids.cap, paintCap(pal));
    const drum = paintDrum(pal);
    ids.drum.forEach((id, index) => out.set(id, drum[index]));
  }
  return out;
}

export const CITY_WALL_IDS = new Set([
  T.STONE, T.PALISADE, T.WALL, T.FENCE, T.GATE, T.POST, T.STONE_FRONT,
  ...[...paintCityTiles().keys()],
]);
