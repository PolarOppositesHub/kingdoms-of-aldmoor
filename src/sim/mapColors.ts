/** Tile colors for the map case. Ids match tools/frostmere-map.mjs. */

const SNOW = '#e6eef4';
const PATH = '#8a5a3c';
const WATER = '#1a4d66';
const ICE = '#d5e6f0';
const WOOD = '#8d5a38';
const ROOF = '#f4f8fb';
const STONE = '#8b97a3';
const PINE = '#2c4a30';
const GRASS = '#6e8f5a';
const MUD = '#6b5344';

const COLORS: Record<number, string> = {
  1: SNOW,
  2: '#d5e0ea',
  3: '#c3d2de',
  4: PATH,
  5: '#a87448',
  6: ICE,
  7: WATER,
  8: '#143f54',
  9: '#8d5a38',
  10: WOOD,
  11: '#5c3a26',
  12: '#f0c56a',
  13: '#6b4428',
  14: ROOF,
  15: '#d0dce6',
  16: ROOF,
  17: ROOF,
  18: ROOF,
  19: ROOF,
  20: ROOF,
  21: '#c5d0da',
  22: '#9a3034',
  23: '#5c3a26',
  24: '#3a2418',
  25: '#6a4038',
  26: '#9a3034',
  27: '#6b4428',
  28: STONE,
  29: '#6a7580',
  30: '#4a4038',
  31: '#f0c56a',
  32: '#8d5a38',
  45: '#c4a574',
  46: GRASS,
  47: '#7f9a62',
  48: MUD,
  49: '#c5d0c8',
  50: '#24362c',
  51: STONE,
  52: '#d9c59a',
  53: '#5c656e',
  54: '#b7d4e4',
  55: '#c5d4e0',
  56: '#8a9a62',
  57: PINE,
  58: '#1e3324',
  59: '#6a7580',
  60: '#3e6b40',
  61: '#1c1418',
  62: '#556068',
  63: ICE,
  64: '#3a342e',
  65: '#7ec8e8',
  126: '#6a5a48',
  127: '#c4b49a',
  128: '#d5dee8',
  129: '#8d5a38',
  130: '#3a2818',
  131: '#e6c15a',
  132: '#4a4038',
  133: '#4a4038',
  134: '#f0c56a',
  135: '#4a4038',
  136: '#4a4038',
  137: '#9a3034',
  138: '#6b4030',
  139: '#e6dcc4',
  140: '#d8d0c0',
  141: '#3e6b40',
  142: '#f4f1ea',
  143: '#8a847c',
  144: '#6a6458',
  145: '#245c32',
};

/** Wall, roof, and door colors for each culture's 12-tile facade run. */
const FACADES: Array<[number, string, string]> = [
  [66, '#8a7d72', '#5c6a78'],
  [78, '#f4f1ea', '#2a5080'],
  [90, '#6a4a30', '#245c32'],
  [102, '#5a5048', '#3a342e'],
  [114, '#6a6458', '#6a4030'],
  [146, '#c4a574', '#6a8f45'],
  [158, '#2a2428', '#1c1418'],
  [170, '#d5dde6', '#8aa0b8'],
  [182, '#24182e', '#140c1c'],
  [194, '#3e5234', '#4a3828'],
  [206, '#5a534c', '#3a2018'],
];

/** Curtain, round tower, and tower cap, three ids per culture, starting at 250. */
const CURTAINS: Array<[number, string, string]> = [
  [250, '#6b4428', '#d5e6f0'],
  [253, '#6a625c', '#5c6a78'],
  [256, '#cfc6b4', '#2a5080'],
  [259, '#6a4a30', '#245c32'],
  [262, '#5a5048', '#3a342e'],
  [265, '#2a2428', '#1c1418'],
  [268, '#b7c3d0', '#8aa0b8'],
  [271, '#6a6458', '#6a4030'],
  [274, '#c4a574', '#6a8f45'],
  [277, '#24182e', '#140c1c'],
  [280, '#3e5234', '#4a3828'],
  [283, '#5a534c', '#3a2018'],
  [286, '#c4a060', '#3a6a48'],
];

function facadeColor(id: number): string | null {
  for (const [start, wall, roof] of FACADES) {
    if (id < start || id > start + 11) continue;
    const part = id - start;
    if (part >= 3 && part <= 5) return roof;
    return wall;
  }
  return null;
}

function curtainColor(id: number): string | null {
  for (const [start, wall, cap] of CURTAINS) {
    if (id < start || id > start + 2) continue;
    return id === start + 2 ? cap : wall;
  }
  if (id >= 289 && id <= 405) {
    const culture = Math.floor((id - 289) / 9);
    const part = (id - 289) % 9;
    const row = CURTAINS[culture];
    if (!row) return null;
    return row[1];
  }
  return null;
}

export function tileColor(id: number): string {
  if (id >= 33 && id <= 44) return '#6b4428';
  if (id >= 218 && id < 234) return '#d9c59a';
  if (id >= 234 && id < 250) return '#8b97a3';
  if (id >= 406 && id <= 457) {
    const part = (id - 406) % 4;
    if (part === 0) return '#8a6a40';
    if (part === 1) return '#5c4a38';
    return '#c4924a';
  }
  if (id >= 458 && id <= 522) {
    const part = (id - 458) % 5;
    if (part === 2) return '#c4924a';
    if (part === 3) return '#a87448';
    if (part === 4) return '#f0c56a';
    if (part === 1) return '#6a4a30';
    return '#8a6a40';
  }
  return COLORS[id] ?? facadeColor(id) ?? curtainColor(id) ?? GRASS;
}
