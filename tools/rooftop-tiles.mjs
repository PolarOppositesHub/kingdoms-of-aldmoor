/**
 * Walkable rooftop decks, edge lips, catwalks, stairs, and cache crates.
 * Original 16px art. Culture colors follow the city roof palettes.
 */
import { createImage, hex } from './pixel.mjs';

function tile() {
  return createImage(16, 16);
}

const PAL = {
  barb: { roof: '#c4a070', roofDk: '#6a4030', roofHi: '#e0c090', plank: '#8d5a38', plankHi: '#d09a62', plankDk: '#3a2418', timber: true },
  human: { roof: '#5c6a78', roofDk: '#2e3844', roofHi: '#8a9aaa', plank: '#8a7d72', plankHi: '#d2c3b2', plankDk: '#4e463f' },
  elf: { roof: '#2a5080', roofDk: '#14283f', roofHi: '#4a78b0', plank: '#cfc6b4', plankHi: '#f4f1ea', plankDk: '#6a7380' },
  wood: { roof: '#245c32', roofDk: '#14301c', roofHi: '#3e8a4a', plank: '#6a4a30', plankHi: '#a07850', plankDk: '#2e2016', timber: true },
  dwarf: { roof: '#3a342e', roofDk: '#1c1814', roofHi: '#6a6258', plank: '#5a5048', plankHi: '#8a8078', plankDk: '#2a2420' },
  darkbrune: { roof: '#1c1418', roofDk: '#0a0808', roofHi: '#3a3034', plank: '#2a2428', plankHi: '#5a4038', plankDk: '#100c10' },
  mistbrune: { roof: '#8aa0b8', roofDk: '#3a4a5c', roofHi: '#c5d4e4', plank: '#b7c3d0', plankHi: '#e8eef4', plankDk: '#5a6a7a' },
  ogre: { roof: '#6a4030', roofDk: '#2a1810', roofHi: '#8a5840', plank: '#6a6458', plankHi: '#a09888', plankDk: '#2e2a24' },
  halfling: { roof: '#6a8f45', roofDk: '#2c4a22', roofHi: '#8fb86a', plank: '#c4a574', plankHi: '#f0ddb0', plankDk: '#6a4a28' },
  darkelf: { roof: '#140c1c', roofDk: '#08040c', roofHi: '#3a2848', plank: '#24182e', plankHi: '#6a5080', plankDk: '#100814' },
  troll: { roof: '#4a3828', roofDk: '#241810', roofHi: '#6a5440', plank: '#3e5234', plankHi: '#7a9460', plankDk: '#1c2818' },
  kharn: { roof: '#3a2018', roofDk: '#1a100c', roofHi: '#5a3828', plank: '#5a534c', plankHi: '#8a8078', plankDk: '#2a2622' },
  zasar: { roof: '#3a6a48', roofDk: '#1c3824', roofHi: '#5a8a62', plank: '#c4a060', plankHi: '#f0ddb0', plankDk: '#6a4a28' },
};

export const ROOFTOP_CULTURES = Object.keys(PAL);

/** First rooftop id. Each culture uses deck, edge, catwalk, stair, cache. */
export const ROOFTOP_START = 458;

export function rooftopIds(culture) {
  const index = Math.max(0, ROOFTOP_CULTURES.indexOf(culture));
  const start = ROOFTOP_START + index * 5;
  return { deck: start, edge: start + 1, catwalk: start + 2, stair: start + 3, cache: start + 4 };
}

export const ROOFTOP_END = ROOFTOP_START + ROOFTOP_CULTURES.length * 5 - 1;

function paintDeck(pal, lip) {
  const img = tile();
  for (let y = 0; y < 16; y++) {
    for (let x = 0; x < 16; x++) {
      let color = pal.roof;
      if (pal.timber) {
        if (y % 4 === 0) color = pal.roofDk;
        else if (y % 4 === 1) color = pal.roofHi;
        else if ((x + y) % 7 === 0) color = pal.plank;
      } else {
        const course = Math.floor(y / 3);
        if (y % 3 === 0) color = pal.roofDk;
        else if (((x + (course % 2) * 4) % 8) === 0) color = pal.roofDk;
        else if ((x + y) % 11 === 0) color = pal.roofHi;
      }
      img.set(x, y, hex(color));
    }
  }
  for (let x = 2; x < 14; x += 5) img.set(x, 7, hex(pal.roofHi));
  if (lip) {
    for (let x = 0; x < 16; x++) {
      img.set(x, 14, hex(pal.roofDk));
      img.set(x, 15, hex(pal.plankDk));
    }
    for (let y = 0; y < 16; y++) {
      img.set(0, y, hex(pal.roofDk));
      img.set(15, y, hex(pal.roofDk));
    }
  } else {
    for (let x = 1; x < 15; x++) img.set(x, 0, hex(pal.roofHi));
  }
  return img;
}

function paintCatwalk(pal) {
  const img = tile();
  for (let y = 0; y < 16; y++) {
    for (let x = 0; x < 16; x++) {
      let color = pal.plank;
      if (y % 4 === 0) color = pal.plankDk;
      else if (y % 4 === 1) color = pal.plankHi;
      img.set(x, y, hex(color));
    }
  }
  const rail = hex('#6a4428');
  const railHi = hex('#d0a060');
  for (let y = 0; y < 16; y++) {
    img.set(1, y, rail);
    img.set(2, y, railHi);
    img.set(13, y, railHi);
    img.set(14, y, rail);
  }
  for (const y of [3, 8, 13]) {
    img.set(1, y, railHi);
    img.set(14, y, railHi);
  }
  return img;
}

function paintStair(pal) {
  const img = tile();
  for (let y = 0; y < 16; y++) {
    for (let x = 0; x < 16; x++) img.set(x, y, hex(pal.roofDk));
  }
  for (let step = 0; step < 4; step++) {
    const y0 = 12 - step * 3;
    const shade = step % 2 === 0 ? pal.plankHi : pal.plank;
    for (let y = y0; y < y0 + 3 && y < 16; y++) {
      for (let x = 2; x < 14; x++) img.set(x, y, hex(y === y0 ? pal.roofHi : shade));
    }
  }
  for (let y = 0; y < 16; y++) {
    img.set(1, y, hex('#6a4428'));
    img.set(14, y, hex('#6a4428'));
  }
  return img;
}

function paintCache(pal) {
  const img = paintDeck(pal, false);
  const wood = hex('#8d5a38');
  const woodHi = hex('#d09a62');
  const woodDk = hex('#3a2418');
  const iron = hex('#d7dee6');
  for (let y = 5; y < 13; y++) {
    for (let x = 4; x < 12; x++) img.set(x, y, wood);
  }
  for (let x = 4; x < 12; x++) {
    img.set(x, 5, woodHi);
    img.set(x, 12, woodDk);
  }
  for (let y = 5; y < 13; y++) {
    img.set(4, y, woodDk);
    img.set(11, y, woodDk);
  }
  img.set(7, 8, iron);
  img.set(8, 8, iron);
  img.set(7, 9, hex('#8b97a3'));
  img.set(8, 9, hex('#8b97a3'));
  return img;
}

export function paintRooftopTiles() {
  const out = new Map();
  for (const culture of ROOFTOP_CULTURES) {
    const pal = PAL[culture];
    const ids = rooftopIds(culture);
    out.set(ids.deck, paintDeck(pal, false));
    out.set(ids.edge, paintDeck(pal, true));
    out.set(ids.catwalk, paintCatwalk(pal));
    out.set(ids.stair, paintStair(pal));
    out.set(ids.cache, paintCache(pal));
  }
  return out;
}
