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
  barb: { wall: '#8d5a38', wallDk: '#3a2418', wallHi: '#d09a62', roof: '#e6eef4', roofDk: '#9aafc0', trim: '#9a3034', timber: true },
  human: { wall: '#8a7d72', wallDk: '#4e463f', wallHi: '#d2c3b2', roof: '#5c6a78', roofDk: '#2e3844', trim: '#e6c15a' },
  elf: { wall: '#f4f1ea', wallDk: '#b7c0c8', wallHi: '#ffffff', roof: '#2a5080', roofDk: '#14283f', trim: '#e8eef6' },
  wood: { wall: '#6a4a30', wallDk: '#2e2016', wallHi: '#a07850', roof: '#245c32', roofDk: '#14301c', trim: '#c4a060', timber: true },
  dwarf: { wall: '#5a5048', wallDk: '#2a2420', wallHi: '#8a8078', roof: '#3a342e', roofDk: '#1c1814', trim: '#e6c15a' },
  darkbrune: { wall: '#2a2428', wallDk: '#100c10', wallHi: '#5a4038', roof: '#1c1418', roofDk: '#0a0808', trim: '#e07030' },
  mistbrune: { wall: '#d5dde6', wallDk: '#7a8a9a', wallHi: '#f7fbff', roof: '#8aa0b8', roofDk: '#3a4a5c', trim: '#d5c6f0' },
  ogre: { wall: '#6a6458', wallDk: '#2e2a24', wallHi: '#a09888', roof: '#6a4030', roofDk: '#2a1810', trim: '#d8d0c0', hide: true },
  halfling: { wall: '#c4a574', wallDk: '#6a4a28', wallHi: '#f0ddb0', roof: '#6a8f45', roofDk: '#2c4a22', trim: '#2f6b3a' },
  darkelf: { wall: '#24182e', wallDk: '#100814', wallHi: '#6a5080', roof: '#140c1c', roofDk: '#08040c', trim: '#c9a0e0' },
  troll: { wall: '#3e5234', wallDk: '#1c2818', wallHi: '#7a9460', roof: '#4a3828', roofDk: '#241810', trim: '#e6dcc4' },
  kharn: { wall: '#5a534c', wallDk: '#2a2622', wallHi: '#8a8078', roof: '#3a2018', roofDk: '#1a100c', trim: '#c4b090' },
  zasar: { wall: '#c4a060', wallDk: '#6a4a28', wallHi: '#f0ddb0', roof: '#3a6a48', roofDk: '#1c3824', trim: '#d4a017' },
};

function paintCurtain(pal) {
  const img = tile();
  fill(img, hex(pal.wall));
  for (let y = 5; y < 16; y++) {
    img.set(0, y, hex(pal.wallDk));
    img.set(15, y, hex(pal.wallDk));
    if (!pal.timber && y % 4 === 0) {
      for (let x = 1; x < 15; x++) img.set(x, y, hex(pal.wallDk));
    }
    if (pal.timber && y % 3 === 0) {
      for (let x = 1; x < 15; x++) img.set(x, y, hex(pal.wallDk));
    }
  }
  // Flat wall-top: merlons over a continuous parapet walk.
  for (let x = 0; x < 16; x++) {
    img.set(x, 4, hex(pal.wallHi));
    img.set(x, 3, hex(pal.wall));
  }
  for (let x = 0; x < 16; x += 4) {
    for (let y = 0; y < 3; y++) {
      img.set(x, y, hex(pal.wallDk));
      img.set(x + 1, y, hex(pal.wall));
      img.set(x + 2, y, hex(pal.wallHi));
    }
  }
  img.set(7, 8, hex(pal.trim));
  img.set(8, 8, hex(pal.trim));
  if (pal.hide) {
    img.set(4, 10, hex('#e6dcc4'));
    img.set(11, 12, hex('#e6dcc4'));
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
  fill(img, hex(pal.wallDk));
  for (let y = 0; y < 16; y++) {
    for (let x = 0; x < 16; x++) {
      if (!inDisk(x, y, 7.5, 8, 7.2)) continue;
      const edge = !inDisk(x, y, 7.5, 8, 6.1);
      img.set(x, y, hex(edge ? pal.wallDk : pal.wall));
      if (!edge && x < 7 && y < 8) img.set(x, y, hex(pal.wallHi));
    }
  }
  for (let y = 0; y < 16; y++) {
    for (let x = 0; x < 16; x++) {
      if (inDisk(x, y, 7.5, 7.5, 6.4) && !inDisk(x, y, 7.5, 7.5, 5.2) && y < 5) {
        img.set(x, y, hex(pal.wallHi));
      }
    }
  }
  img.set(7, 8, hex(pal.trim));
  img.set(8, 9, hex('#1c1418'));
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

export function cityTiles(culture) {
  const key = KEY[culture] ?? 'HUMAN';
  return {
    curtain: T[`${key}_CURTAIN`],
    tower: T[`${key}_TOWER`],
    cap: T[`${key}_CAP`],
  };
}

export function paintCityTiles() {
  const out = new Map();
  for (const [culture, pal] of Object.entries(PAL)) {
    const ids = cityTiles(culture);
    out.set(ids.curtain, paintCurtain(pal));
    out.set(ids.tower, paintTower(pal));
    out.set(ids.cap, paintCap(pal));
  }
  return out;
}

export const CITY_WALL_IDS = new Set([
  T.STONE, T.PALISADE, T.WALL, T.FENCE, T.GATE, T.POST, T.STONE_FRONT,
  ...[...paintCityTiles().keys()],
]);
