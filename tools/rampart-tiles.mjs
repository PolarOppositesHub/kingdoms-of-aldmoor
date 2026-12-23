/**
 * Walkable rampart, crenellated parapet, and ladder tiles.
 * Original 16px art. Culture colors follow the curtain palettes.
 */
import { createImage, hex } from './pixel.mjs';

function tile() {
  return createImage(16, 16);
}

const PAL = {
  barb: { wall: '#8d5a38', wallDk: '#3a2418', wallHi: '#d09a62', deck: '#c4a070', deckDk: '#6a4030', timber: true },
  human: { wall: '#8a7d72', wallDk: '#4e463f', wallHi: '#d2c3b2', deck: '#9a8b7c', deckDk: '#5a5048' },
  elf: { wall: '#cfc6b4', wallDk: '#6a7380', wallHi: '#f4f1ea', deck: '#e4ddd0', deckDk: '#8a9098' },
  wood: { wall: '#6a4a30', wallDk: '#2e2016', wallHi: '#a07850', deck: '#8a6240', deckDk: '#3e2a1c', timber: true },
  dwarf: { wall: '#5a5048', wallDk: '#2a2420', wallHi: '#8a8078', deck: '#6e655c', deckDk: '#3a342e' },
  darkbrune: { wall: '#2a2428', wallDk: '#100c10', wallHi: '#5a4038', deck: '#3a3034', deckDk: '#1c1418' },
  mistbrune: { wall: '#b7c3d0', wallDk: '#5a6a7a', wallHi: '#e8eef4', deck: '#c5d0da', deckDk: '#6a7a8a' },
  ogre: { wall: '#6a6458', wallDk: '#2e2a24', wallHi: '#a09888', deck: '#7a7468', deckDk: '#3e3a32' },
  halfling: { wall: '#c4a574', wallDk: '#6a4a28', wallHi: '#f0ddb0', deck: '#d4b888', deckDk: '#8a6840' },
  darkelf: { wall: '#24182e', wallDk: '#100814', wallHi: '#6a5080', deck: '#3a2848', deckDk: '#1c1024' },
  troll: { wall: '#3e5234', wallDk: '#1c2818', wallHi: '#7a9460', deck: '#4e6240', deckDk: '#2a3824' },
  kharn: { wall: '#5a534c', wallDk: '#2a2622', wallHi: '#8a8078', deck: '#6a635c', deckDk: '#3a3632' },
  zasar: { wall: '#c4a060', wallDk: '#6a4a28', wallHi: '#f0ddb0', deck: '#d4b878', deckDk: '#8a6838' },
};

export const RAMPART_CULTURES = Object.keys(PAL);

/** First rampart id. Each culture uses rampart, parapet, ladder, ladder-top. */
export const RAMPART_START = 406;

export function rampartIds(culture) {
  const index = Math.max(0, RAMPART_CULTURES.indexOf(culture));
  const start = RAMPART_START + index * 4;
  return { rampart: start, parapet: start + 1, ladder: start + 2, ladderTop: start + 3 };
}

export const RAMPART_IDS = new Set();
export const PARAPET_IDS = new Set();
export const LADDER_IDS = new Set();
export const LADDER_TOP_IDS = new Set();
for (const culture of RAMPART_CULTURES) {
  const ids = rampartIds(culture);
  RAMPART_IDS.add(ids.rampart);
  PARAPET_IDS.add(ids.parapet);
  LADDER_IDS.add(ids.ladder);
  LADDER_TOP_IDS.add(ids.ladderTop);
}

function paintRampart(pal) {
  const img = tile();
  for (let y = 0; y < 16; y++) {
    for (let x = 0; x < 16; x++) {
      const plank = pal.timber ? y % 4 : Math.floor(y / 4);
      let color = pal.deck;
      if (pal.timber) {
        if (y % 4 === 0) color = pal.deckDk;
        else if (y % 4 === 1) color = pal.wallHi;
      } else if (plank % 2 === 0 && y % 4 === 0) color = pal.deckDk;
      else if ((x + plank * 3) % 8 === 0) color = pal.wallDk;
      if (y === 0 || y === 15) color = pal.wallDk;
      img.set(x, y, hex(color));
    }
  }
  for (let x = 1; x < 15; x += 5) img.set(x, 8, hex(pal.wallHi));
  return img;
}

function paintParapet(pal) {
  const img = tile();
  for (let y = 0; y < 16; y++) {
    for (let x = 0; x < 16; x++) {
      let color = pal.wall;
      if (y > 11) color = pal.wallDk;
      if (pal.timber) {
        const log = x % 4;
        if (log === 0) color = pal.wallDk;
        if (log === 1) color = pal.wallHi;
      } else {
        const course = Math.floor(y / 4);
        if (y % 4 === 0) color = pal.wallDk;
        if (((x + (course % 2) * 4) % 8) === 0) color = pal.wallDk;
      }
      img.set(x, y, hex(color));
    }
  }
  for (let x = 0; x < 16; x++) {
    const merlon = pal.timber ? x % 4 !== 3 : x % 5 < 3;
    img.set(x, 0, hex(merlon ? pal.wallHi : pal.wallDk));
    img.set(x, 1, hex(merlon ? pal.wall : pal.wallDk));
    if (merlon) img.set(x, 2, hex(pal.wallHi));
  }
  return img;
}

function paintLadder(pal, top) {
  const img = tile();
  const ground = top ? pal.deck : pal.wallDk;
  for (let y = 0; y < 16; y++) {
    for (let x = 0; x < 16; x++) img.set(x, y, hex(ground));
  }
  const rail = hex('#6a4428');
  const railHi = hex('#d0a060');
  const rung = hex('#c4924a');
  const rungDk = hex('#3a2418');
  for (let y = 0; y < 16; y++) {
    img.set(4, y, rail);
    img.set(5, y, railHi);
    img.set(10, y, railHi);
    img.set(11, y, rail);
  }
  for (const y of [2, 6, 10, 14]) {
    for (let x = 5; x < 11; x++) img.set(x, y, rung);
    for (let x = 5; x < 11; x++) img.set(x, y + 1, rungDk);
  }
  if (top) {
    for (let x = 3; x < 13; x++) img.set(x, 0, hex(pal.wallHi));
  }
  return img;
}

export function paintRampartTiles() {
  const out = new Map();
  for (const culture of RAMPART_CULTURES) {
    const pal = PAL[culture];
    const ids = rampartIds(culture);
    out.set(ids.rampart, paintRampart(pal));
    out.set(ids.parapet, paintParapet(pal));
    out.set(ids.ladder, paintLadder(pal, false));
    out.set(ids.ladderTop, paintLadder(pal, true));
  }
  return out;
}
