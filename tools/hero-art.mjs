/**
 * Field heroes are 24×40. The inventory portrait is 48×80. Gear is a separate row per piece.
 * Each playable race has its own body, and gear rows that sit on that body.
 * Original pixel art. Nothing here is traced from another game.
 */
import { blit, createImage, hex, silhouette } from './pixel.mjs';

const INK = hex('#1c1418');
const WHITE = hex('#f4f7fb');
const BOOT = hex('#3a241c');
const SHOE = hex('#6a5348');
const WRAP = hex('#d7c4a4');
const WRAP_HI = hex('#f0e2c8');
const WOOD = hex('#8d5a38');
const IRON = hex('#d7dee6');
const BOW_STRING = hex('#efe6c8');
const TUSK = hex('#efe6c8');
const TUSK_SH = hex('#b7aa84');
const EAR_INNER = hex('#e8a0a0');
const EYE_OGRE = hex('#d4c46a');
const LIP = hex('#a85a62');
const WATER_DEEP = hex('#1a4d66');
const WATER_HI = hex('#7ec8e8');
const WATER_EDGE = hex('#143f54');

/** Field-frame row where the water covers the legs. Pixels at this y and below are the waterline. */
export const SWIM_LINE = 26;

function eraseFrom(img, y0) {
  const start = Math.max(0, y0) * img.w * 4;
  if (start < img.data.length) img.data.fill(0, start);
}

/** Hide the lower body and paint the waterline the legs disappear under. */
function submerge(img, line = SWIM_LINE) {
  const marks = [];
  for (let x = 0; x < img.w; x++) {
    if (img.get(x, line - 1)[3] || img.get(x, line - 2)[3] || img.get(x, line - 3)[3] || img.get(x, line)[3]) marks.push(x);
  }
  eraseFrom(img, line);
  if (!marks.length) return;
  const min = Math.max(0, marks[0] - 2);
  const max = Math.min(img.w - 1, marks[marks.length - 1] + 2);
  for (let x = min; x <= max; x++) {
    img.set(x, line - 1, WATER_HI);
    img.set(x, line, WATER_DEEP);
  }
  img.set(min, line, WATER_EDGE);
  img.set(max, line, WATER_EDGE);
}

export const FIELD = { w: 24, h: 40 };
export const PORTRAIT = { w: 48, h: 80 };

const GEAR_PARTS = [
  'chest_leather',
  'chest_cloth',
  'chest_chain',
  'chest_plate',
  'chest_fur',
  'legs_leather',
  'legs_cloth',
  'legs_chain',
  'legs_plate',
  'feet_boot',
  'feet_shoe',
  'hands_glove',
  'hands_wrap',
  'helm_cap',
  'helm_coif',
  'helm_plate',
  'weapon_axe',
  'weapon_blade',
  'weapon_staff',
  'weapon_bow',
];

/** Chest and legs have a female cut. Other gear is shared, so old saves still find their rows. */
export const FEMALE_GEAR_PARTS = GEAR_PARTS.filter((part) => part.startsWith('chest_') || part.startsWith('legs_'));

/** Unprefixed rows are the barbarian, which is what older saves still name body_m / body_f. */
export const GEAR_ROWS = ['body_m', 'wolf_helm_m', 'body_f', 'wolf_helm_f', ...GEAR_PARTS, ...FEMALE_GEAR_PARTS.map((part) => `${part}_f`)];

function tone(spec) {
  const c = (h) => hex(h);
  return {
    ...spec,
    skin: c(spec.skin),
    skinHi: c(spec.skinHi),
    skinSh: c(spec.skinSh),
    hair: c(spec.hair),
    hairHi: c(spec.hairHi),
    beard: spec.beard ? c(spec.beard) : null,
    band: c(spec.band),
    bandHi: c(spec.bandHi),
    leaf: spec.leaf ? c(spec.leaf) : null,
    leafHi: spec.leafHi ? c(spec.leafHi) : null,
    browColor: c(spec.browColor),
    wart: c(spec.wart),
    belt: c(spec.belt),
    boot: c(spec.boot),
    eye: c(spec.eye),
    cloth: [c(spec.cloth[0]), c(spec.cloth[1])],
    leather: [c(spec.leather[0]), c(spec.leather[1])],
    chain: [c(spec.chain[0]), c(spec.chain[1])],
    plate: [c(spec.plate[0]), c(spec.plate[1])],
    fur: [c(spec.fur[0]), c(spec.fur[1])],
  };
}

const RAW_RACES = {
  barbarian: {
    id: 'barbarian',
    shoulder: 8,
    chestTop: 14,
    chestH: 9,
    hip: 23,
    foot: 37,
    headY: 6,
    headHalf: 5,
    ears: 'round',
    beardKind: 'wild',
    brow: 1,
    skin: '#c47858',
    skinHi: '#e8a888',
    skinSh: '#8a4838',
    hair: '#4a2010',
    hairHi: '#c47840',
    beard: '#3a1808',
    band: '#8a3030',
    bandHi: '#e6c15a',
    leaf: '#8a3030',
    leafHi: '#e6c15a',
    browColor: '#5a2820',
    wart: '#8a4838',
    belt: '#3a2418',
    boot: '#2a1814',
    eye: '#1c1418',
    cloth: ['#6a4030', '#c48458'],
    leather: ['#5c3018', '#a86a3c'],
    chain: ['#7a8490', '#c5ced6'],
    plate: ['#8a6840', '#e6c15a'],
    fur: ['#8a5a32', '#c49464'],
  },
  human: {
    id: 'human',
    shoulder: 6,
    chestTop: 15,
    chestH: 8,
    hip: 24,
    foot: 36,
    headY: 8,
    headHalf: 4,
    ears: 'round',
    beardKind: 'short',
    brow: 0,
    skin: '#e4b08a',
    skinHi: '#f6d4b6',
    skinSh: '#c48462',
    hair: '#3a2418',
    hairHi: '#6b4030',
    beard: '#4a3020',
    band: '#5c4030',
    bandHi: '#8a6040',
    leaf: '#5c4030',
    leafHi: '#8a6040',
    browColor: '#6a4030',
    wart: '#c48462',
    belt: '#5c3a28',
    boot: '#3a241c',
    eye: '#1c1418',
    cloth: ['#3d5e78', '#7ea0c0'],
    leather: ['#6a3a28', '#a86a44'],
    chain: ['#8b97a3', '#d5dee6'],
    plate: ['#8a7048', '#e6c15a'],
    fur: ['#8a5a32', '#c49464'],
  },
  dwarf: {
    id: 'dwarf',
    shoulder: 8,
    chestTop: 18,
    chestH: 8,
    hip: 27,
    foot: 37,
    headY: 11,
    headHalf: 5,
    ears: 'none',
    beardKind: 'huge',
    brow: 1,
    skin: '#e8b898',
    skinHi: '#f6d4b8',
    skinSh: '#b07858',
    hair: '#6a3a18',
    hairHi: '#e0a060',
    beard: '#5c3010',
    band: '#8a3030',
    bandHi: '#e6c15a',
    leaf: '#8a3030',
    leafHi: '#e6c15a',
    browColor: '#4a2818',
    wart: '#b07858',
    belt: '#3a2418',
    boot: '#2a1814',
    eye: '#1c1418',
    cloth: ['#5c4030', '#a07848'],
    leather: ['#5a3018', '#8a5030'],
    chain: ['#6a7078', '#b0b8c0'],
    plate: ['#7a5830', '#d4a050'],
    fur: ['#6a4028', '#a07048'],
  },
  high_elf: {
    id: 'high_elf',
    shoulder: 5,
    chestTop: 13,
    chestH: 8,
    hip: 23,
    foot: 37,
    headY: 5,
    headHalf: 3,
    ears: 'point',
    beardKind: 'none',
    brow: 0,
    skin: '#f4d8c4',
    skinHi: '#fff0e4',
    skinSh: '#e0b8a0',
    hair: '#d5dbe8',
    hairHi: '#f7fbff',
    beard: '#d5dbe8',
    band: '#8eb4d4',
    bandHi: '#f4f7fb',
    leaf: '#8eb4d4',
    leafHi: '#f4f7fb',
    browColor: '#c4b4b0',
    wart: '#e0b8a0',
    belt: '#2a4a6a',
    boot: '#2a3848',
    eye: '#1c2838',
    cloth: ['#243e5c', '#d5e6f4'],
    leather: ['#4a4038', '#c8c0b4'],
    chain: ['#9aa8b8', '#f4f7fb'],
    plate: ['#c5ced8', '#f7fbff'],
    fur: ['#6a645c', '#d8d2c8'],
  },
  wood_elf: {
    id: 'wood_elf',
    shoulder: 5,
    chestTop: 14,
    chestH: 8,
    hip: 24,
    foot: 37,
    headY: 6,
    headHalf: 3,
    ears: 'point',
    beardKind: 'none',
    brow: 0,
    skin: '#c49662',
    skinHi: '#e0bc88',
    skinSh: '#8a6240',
    hair: '#2e4a28',
    hairHi: '#7aaa50',
    beard: '#2e4a28',
    band: '#3e6b40',
    bandHi: '#8aaa58',
    leaf: '#3e6b40',
    leafHi: '#9ac86a',
    browColor: '#3a3020',
    wart: '#8a6240',
    belt: '#4a3018',
    boot: '#3a2418',
    eye: '#1c2414',
    cloth: ['#2c4a30', '#8ab86a'],
    leather: ['#5c3a22', '#a07848'],
    chain: ['#5a6850', '#b0c090'],
    plate: ['#6a5840', '#c4a878'],
    fur: ['#4a3828', '#7a6848'],
  },
  halfling: {
    id: 'halfling',
    shoulder: 6,
    chestTop: 20,
    chestH: 6,
    hip: 30,
    foot: 38,
    headY: 13,
    headHalf: 5,
    ears: 'round',
    beardKind: 'none',
    brow: 0,
    bigFeet: true,
    curly: true,
    skin: '#f0c090',
    skinHi: '#ffd8b0',
    skinSh: '#c08058',
    hair: '#6a3a18',
    hairHi: '#e0a060',
    beard: '#6a3a18',
    band: '#2f6b3a',
    bandHi: '#e6d3a1',
    leaf: '#2f6b3a',
    leafHi: '#c5d98a',
    browColor: '#5a3018',
    wart: '#e0a070',
    belt: '#3a2414',
    boot: '#6a3a18',
    eye: '#2a2418',
    cloth: ['#2f6b3a', '#e6d3a1'],
    leather: ['#6a4428', '#c4a574'],
    chain: ['#8a8070', '#e6d8c0'],
    plate: ['#8a6840', '#f0ddb0'],
    fur: ['#6a5030', '#c4a574'],
  },
  ogre: {
    id: 'ogre',
    shoulder: 10,
    chestTop: 18,
    chestH: 9,
    hip: 28,
    foot: 38,
    headY: 6,
    headHalf: 5,
    ears: 'small',
    beardKind: 'none',
    brow: 2,
    tusks: true,
    skin: '#6d7a5c',
    skinHi: '#9aaa86',
    skinSh: '#3e4a36',
    hair: '#242820',
    hairHi: '#3a4030',
    beard: '#242820',
    band: '#3a3020',
    bandHi: '#6a5840',
    leaf: '#3a3020',
    leafHi: '#6a5840',
    browColor: '#242820',
    wart: '#4a5a32',
    belt: '#2a2418',
    boot: '#241c18',
    eye: '#d4c46a',
    cloth: ['#4a4030', '#6a5840'],
    leather: ['#3a3024', '#6a5040'],
    chain: ['#5a6058', '#8a9088'],
    plate: ['#4a5048', '#9aa090'],
    fur: ['#4a3828', '#6a5840'],
  },
  dark_elf: {
    id: 'dark_elf',
    shoulder: 5,
    chestTop: 13,
    chestH: 8,
    hip: 23,
    foot: 37,
    headY: 5,
    headHalf: 3,
    ears: 'point',
    beardKind: 'none',
    brow: 0,
    skin: '#6a4578',
    skinHi: '#c09ad0',
    skinSh: '#3a2448',
    hair: '#140818',
    hairHi: '#e070d0',
    beard: '#140818',
    band: '#c9a0e0',
    bandHi: '#ffd0f4',
    leaf: '#c9a0e0',
    leafHi: '#ffd0f4',
    browColor: '#2a1830',
    wart: '#4a2858',
    belt: '#1a1020',
    boot: '#140c18',
    eye: '#ff5088',
    cloth: ['#2a1840', '#c9a0e0'],
    leather: ['#241420', '#6a4060'],
    chain: ['#3a3050', '#b0a0c8'],
    plate: ['#2a2438', '#d0c0e0'],
    fur: ['#241820', '#5a4058'],
  },
  troll: {
    id: 'troll',
    shoulder: 9,
    chestTop: 16,
    chestH: 10,
    hip: 28,
    foot: 38,
    headY: 7,
    headHalf: 5,
    ears: 'ragged',
    beardKind: 'none',
    brow: 2,
    ugly: true,
    skin: '#4f6a3a',
    skinHi: '#8aaa62',
    skinSh: '#2a401c',
    hair: '#1c2414',
    hairHi: '#3a4428',
    beard: '#1c2414',
    band: '#3a3020',
    bandHi: '#c4b48a',
    leaf: '#3a3020',
    leafHi: '#c4b48a',
    browColor: '#1c2414',
    wart: '#6a8a40',
    belt: '#241810',
    boot: '#1c140e',
    eye: '#e6d25a',
    cloth: ['#3a3424', '#6a5a40'],
    leather: ['#3a2818', '#6a4830'],
    chain: ['#4a5244', '#9aa090'],
    plate: ['#3a4034', '#8a9078'],
    fur: ['#3a3020', '#6a5840'],
  },
  zasarizian: {
    id: 'zasarizian',
    shoulder: 8,
    chestTop: 14,
    chestH: 9,
    hip: 25,
    foot: 40,
    headY: 6,
    headHalf: 4,
    ears: 'none',
    beardKind: 'none',
    brow: 1,
    skin: '#3d6b42',
    skinHi: '#9dcc78',
    skinSh: '#1c3820',
    hair: '#c4923a',
    hairHi: '#f0c56a',
    beard: '#1c3820',
    band: '#c4923a',
    bandHi: '#f0c56a',
    leaf: '#c4923a',
    leafHi: '#f0c56a',
    browColor: '#142818',
    wart: '#2a5030',
    belt: '#3a2814',
    boot: '#24180e',
    eye: '#ffb020',
    cloth: ['#243028', '#c4a060'],
    leather: ['#3a2818', '#6a4830'],
    chain: ['#5a6840', '#d4b06a'],
    plate: ['#3a4030', '#c8ccd0'],
    fur: ['#3a3020', '#6a5840'],
  },
};

export const RACE_LOOK = Object.fromEntries(Object.entries(RAW_RACES).map(([id, spec]) => [id, tone(spec)]));

export const RACE_IDS = Object.keys(RACE_LOOK);

function box(img, x, y, w, h, c) {
  for (let yy = 0; yy < h; yy++) {
    for (let xx = 0; xx < w; xx++) img.set(x + xx, y + yy, c);
  }
}

function finish(img) {
  silhouette(img, INK);
  return img;
}

function hands(img, cx, y, s, dir, step, color, hi, palm) {
  const p = palm * s;
  const shift = Math.round(step / 2);
  if (dir === 'n') {
    box(img, cx - 8 * s + shift, y, p, 4 * s, color);
    box(img, cx + 5 * s - shift, y, p, 4 * s, hi);
    return;
  }
  if (dir === 'e') {
    box(img, cx + 6 * s, y, p + s, 4 * s, hi);
    box(img, cx - 3 * s, y - s, 2 * s, 3 * s, color);
    return;
  }
  box(img, cx - 9 * s - shift, y, p, 4 * s, color);
  box(img, cx + 6 * s + shift, y, p, 4 * s, hi);
}

/** Pointed ears. The tip sits several pixels outside the skull so it survives a phone zoom. */
function pointedEars(img, cx, hy, s, hh, skin, hi, inner, dir) {
  const y = hy + 2 * s;
  // East faces right. A side-view ear sweeps back behind the skull, so the
  // long ear is on the left. West is that frame flipped.
  const trail = dir === 'e';
  const steps = trail ? 5 : 4;
  const draw = (sign) => {
    for (let i = 0; i < steps; i++) {
      const x = sign < 0 ? cx - hh - s - i * s : cx + hh + i * s;
      const yy = y - i * s;
      img.set(x, yy, i === steps - 1 ? hi : skin);
      if (i < steps - 1) img.set(x, yy + s, inner);
    }
  };
  if (trail) {
    draw(-1);
    return;
  }
  draw(-1);
  draw(1);
}

function roundEars(img, cx, hy, s, hh, skin, hi) {
  for (let dy = 0; dy < 3; dy++) {
    img.set(cx - hh - s, hy + (1 + dy) * s, skin);
    img.set(cx - hh - 2 * s, hy + (2 + dy) * s, skin);
    img.set(cx + hh, hy + (1 + dy) * s, hi);
    img.set(cx + hh + s, hy + (2 + dy) * s, hi);
  }
}

function sturdyRace(id) {
  return id === 'ogre' || id === 'troll' || id === 'dwarf';
}

/** long, braid, pony, curl, thick, frill. Picked so each people reads at phone zoom. */
function hairStyle(id) {
  if (id === 'high_elf' || id === 'dark_elf') return 'long';
  if (id === 'wood_elf' || id === 'dwarf') return 'braid';
  if (id === 'ogre' || id === 'troll') return 'thick';
  if (id === 'zasarizian') return 'frill';
  if (id === 'halfling') return 'curl';
  return 'pony';
}

function waistOf(sh, s, sturdy) {
  const pinch = sturdy ? s : Math.min(2 * s, Math.max(s, sh - 3 * s));
  return Math.max(2 * s, sh - pinch);
}

/** A column of hair. Curls wobble. Braids alternate a highlight. Stops before a hand. */
function hairColumn(img, x, y0, y1, s, hair, hairHi, style, stopAt) {
  const end = Math.max(y0, Math.min(y1, stopAt));
  for (let y = y0; y < end; y += s) {
    const i = Math.floor((y - y0) / s);
    const wobble = style === 'curl' ? (i % 2) * s : 0;
    const ink = style === 'braid' ? (Math.floor(i / 2) % 2 === 0 ? hairHi : hair) : i % 3 === 0 ? hairHi : hair;
    box(img, x + wobble, y, s, s, ink);
  }
}

/**
 * Feminine hair that stays outside the torso, so a chest layer cannot cover it.
 * Front, side, and back each keep a lock or a tail.
 */
function femaleHair(img, o) {
  const { race, cx, hy, hh, sh, hip, s, dir, hair, hairHi, chestTop, chestH, armH, palm } = o;
  const style = hairStyle(race.id);
  if (style === 'frill') {
    // Gold cheek fins to the shoulder, and a longer crest behind.
    const fin = chestTop + 4 * s;
    for (let y = hy + s; y < fin; y += s) {
      const i = Math.floor((y - hy) / s);
      const kick = i % 2 === 0 ? s : 0;
      box(img, cx - sh - s - kick, y, s, s, i % 2 ? hairHi : hair);
      box(img, cx + sh + kick, y, s, s, i % 2 ? hairHi : hair);
    }
    if (dir !== 's') {
      box(img, cx - s, hy + 2 * s, 2 * s, hip - hy, hair);
      for (let y = hy + 3 * s; y < hip; y += 2 * s) box(img, cx, y, s, s, hairHi);
    }
    return;
  }
  if (style === 'thick') {
    // A tied topknot and a braid. Side room is one pixel on an ogre, so the braid crosses the chest.
    const tie = race.bandHi;
    const yStart = hy + 4 * s;
    const wrist = chestTop + armH;
    const handL = cx - 9 * s;
    const handR = cx + 6 * s;
    box(img, cx - s, hy - 4 * s, 2 * s, 3 * s, hair);
    box(img, cx - 2 * s, hy - 3 * s, s, 2 * s, hairHi);
    box(img, cx + s, hy - 3 * s, s, 2 * s, hairHi);
    box(img, cx - s, hy - 2 * s, 2 * s, s, tie);
    for (const x of [cx - sh - 2 * s, cx - sh - s, cx + sh - s, cx + sh]) {
      for (let y = yStart; y < hip; y += s) {
        const i = Math.floor((y - yStart) / s);
        if (y >= wrist && ((x >= handL && x < handL + palm) || (x >= handR && x < handR + palm))) break;
        box(img, x, y, s, s, i % 3 === 2 ? tie : hair);
      }
    }
    if (dir === 's') {
      for (let y = chestTop; y < hip; y += s) {
        const i = Math.floor((y - chestTop) / s);
        box(img, cx - s, y, s, s, i % 2 === 0 ? tie : hair);
        box(img, cx, y, s, s, i % 2 === 0 ? hair : hairHi);
      }
    }
    if (dir === 'n') {
      box(img, cx - s, hy + 2 * s, 2 * s, hip - hy, hair);
      for (let y = hy + 4 * s; y < hip; y += 3 * s) box(img, cx - s, y, 2 * s, s, tie);
    }
    return;
  }
  const wrist = chestTop + armH;
  const reach = style === 'thick'
    ? chestTop + Math.max(4 * s, chestH - s)
    : style === 'pony' || style === 'curl'
      ? Math.min(hip, wrist + 2 * s)
      : Math.min(hip + s, wrist + 4 * s);
  const y0 = hy + 4 * s;
  const handL = cx - 9 * s;
  const handR = cx + 6 * s;
  const blocks = (x, y) => y >= wrist && ((x >= handL && x < handL + palm) || (x >= handR && x < handR + palm));
  const stop = (x) => (blocks(x, wrist) ? wrist : reach + s);
  // Outer arm pixel, then one pixel further out. The weapon sits on the right, so the left lock is the long one.
  const left = [cx - sh - 2 * s, cx - sh - s];
  const right = [cx + sh - s, cx + sh];
  const drawSide = (xs, far) => {
    xs.forEach((x) => {
      const y1 = far ? y0 + 5 * s : reach;
      hairColumn(img, x, y0, y1, s, hair, hairHi, style, stop(x));
    });
  };
  if (dir === 'e') {
    // Ponytail behind the skull, outside the chest. West is this frame flipped.
    hairColumn(img, cx - sh - 2 * s, hy + 2 * s, reach, s, hair, hairHi, style, stop(cx - sh - 2 * s));
    hairColumn(img, cx - sh - s, hy + 2 * s, reach, s, hair, hairHi, style, stop(cx - sh - s));
    box(img, cx - hh - s, hy + s, s, 3 * s, hair);
    box(img, cx + hh - 2 * s, hy, 2 * s, 2 * s, hair);
    return;
  }
  const shortRight = style === 'pony' || style === 'curl';
  drawSide(left, false);
  drawSide(right, shortRight);
  // Join the locks to the temples so they read as hair, not stripes.
  box(img, cx - hh - s, hy + 2 * s, s, 4 * s, hair);
  box(img, cx + hh, hy + 2 * s, s, 4 * s, hairHi);
  if (style === 'curl') {
    box(img, cx - hh - 2 * s, hy + 3 * s, s, s, hairHi);
    box(img, cx + hh + s, hy + 3 * s, s, s, hairHi);
    box(img, cx - hh - s, hy + 5 * s, s, s, hair);
    box(img, cx + hh, hy + 5 * s, s, hair);
  }
  if (dir === 'n') {
    const tail = style === 'thick' ? 3 * s : 2 * s;
    box(img, cx - s, hy + 2 * s, tail, reach - hy, hair);
    for (let y = hy + 3 * s; y < reach; y += 2 * s) box(img, cx, y, s, s, hairHi);
  }
}

/** Back-view tail drawn on the chest layer so the robe does not hide it. */
function femaleBackTail(img, cx, chestTop, reach, s, hair, hairHi, style) {
  const tail = style === 'thick' ? 3 * s : 2 * s;
  box(img, cx - s, chestTop, tail, Math.max(s, reach - chestTop), hair);
  for (let y = chestTop; y < reach; y += 2 * s) box(img, cx, y, s, s, hairHi);
}

function paintFemaleTorso(img, cx, chestTop, sh, chestH, s, sturdy, skinSh, skin, dir, raceId) {
  const waist = waistOf(sh, s, sturdy);
  const bustH = Math.max(2 * s, Math.floor(chestH * 0.55));
  const lowerH = Math.max(s, chestH - bustH);
  box(img, cx - sh, chestTop, sh * 2, bustH, skinSh);
  box(img, cx - sh + s, chestTop + s, Math.max(s, sh * 2 - 2 * s), Math.max(s, bustH - s), skin);
  box(img, cx - waist, chestTop + bustH, waist * 2, lowerH, skinSh);
  box(img, cx - waist + s, chestTop + bustH, Math.max(s, waist * 2 - 2 * s), lowerH, skin);
  if (dir === 's' && raceId !== 'ogre' && raceId !== 'troll') {
    const y = chestTop + bustH - s;
    box(img, cx - 2 * s, y, s, s, skin);
    box(img, cx + s, y, s, s, skin);
    box(img, cx - 2 * s, y + s, s, s, skinSh);
    box(img, cx + s, y + s, s, s, skinSh);
  }
  if (dir === 'e' && !sturdy) {
    const y = chestTop + 2 * s;
    box(img, cx + sh, y, s, 2 * s, skin);
    box(img, cx + sh, y + 2 * s, s, s, skinSh);
  }
}

function paintFemaleChest(img, o) {
  const { cx, chestTop, sh, chestH, s, hip, foot, pair, part, dir, race, hair, hairHi, palm } = o;
  const sturdy = sturdyRace(race.id);
  const waist = waistOf(sh, s, sturdy);
  const armorH = Math.max(2 * s, chestH - s);
  const bustH = Math.max(2 * s, Math.floor(armorH * 0.5));
  const lowerH = Math.max(s, armorH - bustH);
  const fill = (x, y, w, h) => {
    box(img, x, y, w, h, pair[0]);
    if (w > 2 * s && h > s) box(img, x + s, y, Math.max(s, w - 2 * s), Math.max(s, h - s), pair[1]);
  };
  fill(cx - sh, chestTop, sh * 2, bustH);
  fill(cx - waist, chestTop + bustH, waist * 2, lowerH);
  if (part === 'chest_plate') box(img, cx - s, chestTop + 2 * s, 2 * s, Math.max(s, bustH - s), pair[1]);
  if (part === 'chest_fur') box(img, cx - sh, chestTop, 2 * s, 2 * s, pair[1]);
  if (dir === 's' && part !== 'chest_plate' && race.id !== 'ogre' && race.id !== 'troll') {
    const y = chestTop + bustH - s;
    box(img, cx - 2 * s, y, s, s, pair[1]);
    box(img, cx + s, y, s, s, pair[1]);
    box(img, cx - 2 * s, y + s, s, s, pair[0]);
    box(img, cx + s, y + s, s, s, pair[0]);
  }
  if (dir === 'e' && !sturdy) {
    const y = chestTop + 2 * s;
    box(img, cx + sh, y, s, 2 * s, pair[0]);
    box(img, cx + sh, y + 2 * s, s, s, pair[1]);
  }
  const hemY = chestTop + armorH - s;
  if (part === 'chest_cloth' && !sturdy) {
    const flare = 2 * s;
    const top = chestTop + chestH - s;
    const hem = Math.min(foot - 6 * s, hip + 4 * s);
    const handL = cx - 9 * s + palm;
    const handR = cx + 6 * s;
    const left = Math.max(handL, cx - waist - flare);
    const right = Math.min(handR, cx + waist + flare);
    const width = Math.max(waist * 2, right - left);
    const h = Math.max(2 * s, hem - top);
    fill(left, top, width, h);
    box(img, left, top + h - s, width, s, pair[0]);
  } else {
    const flare = s;
    box(img, cx - waist - flare, hemY, (waist + flare) * 2, s, pair[0]);
  }
  const style = hairStyle(race.id);
  if (dir === 's' && style === 'thick') {
    const tie = race.bandHi;
    for (let y = chestTop; y < hip; y += s) {
      const i = Math.floor((y - chestTop) / s);
      box(img, cx - s, y, s, s, i % 2 === 0 ? tie : hair);
      box(img, cx, y, s, s, i % 2 === 0 ? hair : hairHi);
    }
  }
  if (dir === 'n' || (dir === 'e' && style === 'frill')) {
    const reach = style === 'frill' || style === 'thick'
      ? hip
      : Math.min(hip + s, chestTop + chestH + 8 * s);
    femaleBackTail(img, cx, chestTop, reach, s, hair, style === 'thick' ? race.bandHi : hairHi, style);
  }
}

function paintFemaleLegs(img, o) {
  const { cx, hip, foot, legW, s, step, pair, part, race } = o;
  const sturdy = sturdyRace(race.id);
  const rightInk = pair[1] ?? pair[0];
  const len = Math.max(s, foot - hip - 2 * s);
  if (part === 'legs_cloth' && !sturdy) {
    const skirtH = Math.max(4 * s, Math.floor(len * 0.6));
    const flare = 2 * s;
    const left = cx - legW - flare;
    const width = (legW + flare) * 2 + s;
    box(img, left, hip, width, skirtH, pair[0]);
    box(img, left + s, hip + s, Math.max(s, width - 2 * s), s, pair[1]);
    box(img, left, hip + skirtH - s, width, s, pair[0]);
    const y2 = hip + skirtH;
    const rest = Math.max(s, foot - y2 - 2 * s);
    box(img, cx - legW - Math.max(0, step), y2, legW, rest, pair[0]);
    box(img, cx + s + Math.max(0, -step), y2, legW, rest, pair[0]);
    return;
  }
  const flare = s;
  const topH = Math.min(2 * s, len);
  box(img, cx - legW - flare - Math.max(0, step), hip, legW + flare, topH, pair[0]);
  box(img, cx + s - flare + Math.max(0, -step), hip, legW + flare, topH, rightInk);
  const y2 = hip + topH;
  const rest = Math.max(s, foot - y2 - 2 * s);
  box(img, cx - legW - Math.max(0, step), y2, legW, rest, pair[0]);
  box(img, cx + s + Math.max(0, -step), y2, legW, rest, rightInk);
}

function paint(w, h, sex, dir, pose, part, palette, raceId = 'barbarian') {
  const img = createImage(w, h);
  const race = RACE_LOOK[raceId] ?? RACE_LOOK.barbarian;
  const female = sex === 'female';
  const portrait = h > 50;
  const s = portrait ? 2 : 1;
  const swim = pose === 'swim0' || pose === 'swim1';
  const bob = pose === 'swim1' ? -2 * s : pose === 'idle1' || pose === 'walk1' ? -s : 0;
  const step = pose === 'walk0' ? 2 * s : pose === 'walk1' ? -2 * s : pose === 'swim0' ? 3 * s : pose === 'swim1' ? -3 * s : 0;
  const armLift = pose === 'swim0' ? -s : pose === 'swim1' ? -3 * s : 0;
  const cx = portrait ? 24 : 12;
  const yOf = (n) => n + bob;
  const skin = palette?.skin ?? race.skin;
  const skinHi = palette?.skinHi ?? race.skinHi;
  const skinSh = palette?.skinSh ?? race.skinSh;
  const hair = palette?.hair ?? race.hair;
  const hairHi = palette?.hairHi ?? race.hairHi;
  const beardInk = palette?.beard && palette.beard !== true ? palette.beard : race.beard;
  const hh = race.headHalf * s;
  const shoulderCut = female && race.id !== 'ogre' && race.id !== 'dwarf' && race.id !== 'troll' ? 1 : 0;
  const sh = (race.shoulder - shoulderCut) * s;
  const squat = pose === 'crouch' ? 6 * s : pose === 'sit' ? 10 * s : pose === 'fall' ? 11 * s : pose === 'dead' ? 15 * s : 0;
  const foot = race.foot * s;
  const chestTop = Math.min(foot - 8 * s, yOf(race.chestTop * s) + squat);
  const chestH = race.chestH * s;
  const hip = Math.min(foot - 3 * s, race.hip * s + squat);
  const hy = Math.min(chestTop - 3 * s, yOf(race.headY * s) + squat);
  const legW = race.id === 'dwarf' || race.id === 'ogre' || race.id === 'troll' ? 4 * s : 3 * s;

  if (pose === 'dead') {
    const ground = Math.min(h - 3 * s, foot - 3 * s);
    if (part === 'body') {
      box(img, 1 * s, ground, 18 * s, 3 * s, skinSh);
      box(img, 1 * s, ground - 4 * s, 5 * s, 4 * s, hair);
      if (female) box(img, 5 * s, ground - 2 * s, 4 * s, 2 * s, hairHi);
      img.set(2 * s, ground - 2 * s, race.eye);
      img.set(4 * s, ground - 2 * s, race.eye);
      if (race.id === 'zasarizian') box(img, 16 * s, ground, 6 * s, 2 * s, skinSh);
      if (race.ears === 'point') pointedEars(img, 3 * s, ground - 5 * s, s, 2 * s, skin, skinHi, EAR_INNER, 's');
    } else if (part.startsWith('chest_') || part.startsWith('legs_')) {
      const key = part.startsWith('chest_') ? part.slice('chest_'.length) : part.slice('legs_'.length);
      const pair = race[key] ?? race.leather;
      box(img, 6 * s, ground, 9 * s, 2 * s, pair[0]);
    } else if (part.startsWith('weapon_')) {
      box(img, 15 * s, ground - 2 * s, 7 * s, s, IRON);
    } else if (part.startsWith('feet_')) {
      box(img, 16 * s, ground, 4 * s, 2 * s, race.boot);
    }
    return finish(img);
  }

  if (part === 'body') {
    if (female) {
      paintFemaleLegs(img, { cx, hip, foot, legW, s, step, pair: [skinSh, skin], part: 'body', race });
    } else {
      box(img, cx - legW - Math.max(0, step), hip, legW, Math.max(s, foot - hip - 2 * s), skinSh);
      box(img, cx + s + Math.max(0, -step), hip, legW, Math.max(s, foot - hip - 2 * s), skin);
    }
    const bootH = race.bigFeet ? 5 * s : 3 * s;
    const bootExtra = race.bigFeet ? 2 * s : 0;
    box(img, cx - legW - s - bootExtra - Math.max(0, step), foot - bootH, legW + s + bootExtra, bootH, race.boot);
    box(img, cx + Math.max(0, -step), foot - bootH, legW + s + bootExtra, bootH, race.boot);
    if (female) paintFemaleTorso(img, cx, chestTop, sh, chestH, s, sturdyRace(race.id), skinSh, skin, dir, race.id);
    else {
      box(img, cx - sh, chestTop, sh * 2, chestH, skinSh);
      box(img, cx - sh + s, chestTop + s, Math.max(s, sh * 2 - 2 * s), Math.max(s, chestH - 2 * s), skin);
    }
    if (race.id === 'ogre') {
      img.set(cx - 3 * s, chestTop + 3 * s, skinHi);
      img.set(cx + 2 * s, chestTop + 2 * s, skinSh);
      img.set(cx + 4 * s, chestTop + 5 * s, race.wart);
      img.set(cx - 4 * s, chestTop + 4 * s, race.wart);
    }
    const armH = race.id === 'ogre' || race.id === 'troll' ? 9 * s : 6 * s;
    const reach = swim ? step : 0;
    box(img, cx - sh - s - Math.max(0, reach), chestTop + s + armLift, 2 * s, armH, skinSh);
    box(img, cx + sh - s + Math.max(0, -reach), chestTop + s + armLift, 2 * s, armH, skin);
    hands(img, cx, chestTop + armH + armLift, s, dir, step, skinSh, skinHi, race.id === 'ogre' || race.id === 'troll' ? 4 : 3);
    if (pose === 'sit') {
      box(img, cx + s, hip - s, 7 * s, 3 * s, skin);
      box(img, cx + 6 * s, foot - 4 * s, 3 * s, 4 * s, race.boot);
    }
    if (pose === 'fall') {
      box(img, cx + 4 * s, hy, 4 * s, 5 * s, hair);
      box(img, cx + 2 * s, chestTop, 6 * s, 4 * s, skinSh);
    }
    if (pose === 'dead') {
      box(img, 2 * s, foot - 7 * s, 18 * s, 5 * s, skinSh);
      box(img, 2 * s, foot - 11 * s, 6 * s, 5 * s, hair);
      img.set(4 * s, foot - 8 * s, race.eye);
      if (race.ears === 'point') pointedEars(img, 5 * s, foot - 12 * s, s, 2 * s, skin, skinHi, EAR_INNER, 's');
    }
    box(img, cx - 3 * s, chestTop + chestH - s, 6 * s, s, race.belt);
    const headH = race.id === 'ogre' ? 9 * s : 8 * s;
    box(img, cx - hh, hy, hh * 2, headH, skin);
    if (race.id === 'ogre') {
      box(img, cx - hh - s, hy + 5 * s, hh * 2 + 2 * s, 4 * s, skinSh);
      box(img, cx - hh, hy + 5 * s, hh * 2, 3 * s, skin);
    }
    const hairRise = race.id === 'barbarian' ? 3 * s : 2 * s;
    box(img, cx - hh - s, hy - hairRise, hh * 2 + 2 * s, hairRise + s, hair);
    box(img, cx - hh, hy - s, hh * 2, s, hairHi);
    if (race.id === 'barbarian') {
      img.set(cx - 2 * s, hy - hairRise - s, hairHi);
      img.set(cx + s, hy - hairRise - 2 * s, hair);
      img.set(cx + 3 * s, hy - hairRise - s, hairHi);
    }
    if (race.id !== 'zasarizian') {
      box(img, cx - hh - s, hy, s, 4 * s, hair);
      box(img, cx + hh, hy, s, 4 * s, hair);
    }
    const eyeY = hy + (race.brow ? 3 * s : 2 * s);
    const gap = race.id === 'ogre' ? s : 2 * s;
    img.set(cx - gap, eyeY, race.eye);
    img.set(cx + gap, eyeY, race.eye);
    if (portrait) {
      img.set(cx - gap, eyeY - s, WHITE);
      img.set(cx + gap, eyeY - s, WHITE);
    }
    if (race.brow) box(img, cx - hh + s, eyeY - 2 * s, Math.max(s, hh * 2 - 2 * s), race.brow * s, race.browColor);
    if (race.beardKind === 'huge' && beardInk && !female) {
      box(img, cx - hh - s, hy + 3 * s, hh * 2 + 2 * s, 7 * s, beardInk);
      box(img, cx - hh + s, hy + 9 * s, Math.max(s, hh * 2 - 2 * s), 5 * s, beardInk);
      box(img, cx - s, hy + 13 * s, 2 * s, 3 * s, beardInk);
      box(img, cx - s, hy + 5 * s, s, 8 * s, hairHi);
    } else if (race.beardKind === 'huge' && beardInk && female) {
      box(img, cx - 2 * s, hy + 5 * s, 4 * s, 2 * s, beardInk);
      box(img, cx - s, hy + 7 * s, 2 * s, 2 * s, beardInk);
      box(img, cx, hy + 6 * s, s, s, hairHi);
    } else if (!female && race.beardKind === 'wild' && beardInk) {
      box(img, cx - hh, hy + 4 * s, hh * 2, 4 * s, beardInk);
      box(img, cx - s, hy + 8 * s, 2 * s, 3 * s, beardInk);
    } else if (!female && race.beardKind === 'short' && palette?.beard !== false && beardInk) {
      box(img, cx - 2 * s, hy + 5 * s, 4 * s, 2 * s, beardInk);
    }
    if (race.tusks) {
      box(img, cx - hh - s, hy + 6 * s, 3 * s, 2 * s, skinSh);
      box(img, cx + hh - 2 * s, hy + 6 * s, 3 * s, 2 * s, skin);
      box(img, cx - 3 * s, hy + 6 * s, 2 * s, 3 * s, TUSK);
      box(img, cx + s, hy + 6 * s, 2 * s, 3 * s, TUSK);
      img.set(cx - 3 * s, hy + 9 * s, TUSK_SH);
      img.set(cx + 2 * s, hy + 9 * s, TUSK);
      img.set(cx - hh + s, hy + 3 * s, race.wart);
      img.set(cx + hh - 2 * s, hy + 2 * s, race.wart);
      img.set(cx + 2 * s, hy + 4 * s, race.wart);
    }
    if (race.id === 'high_elf') {
      box(img, cx - hh, hy + s, hh * 2, s, race.band);
      img.set(cx, hy, race.bandHi);
    } else if (race.id === 'wood_elf') {
      img.set(cx + hh - s, hy - s, race.leaf);
      img.set(cx + hh, hy - 2 * s, race.leafHi);
      img.set(cx + hh - s, hy - 2 * s, race.leafHi);
    } else if (race.id === 'barbarian') {
      box(img, cx - hh, hy + s, hh * 2, s, race.band);
    } else if (race.id === 'human') {
      box(img, cx - hh, hy + s, hh * 2, Math.max(s, 1), hex('#e6c15a'));
      img.set(cx, hy, hex('#1d4e89'));
      box(img, cx - sh, chestTop - s, sh * 2, s, hex('#1d4e89'));
      img.set(cx, chestTop - s, hex('#e6c15a'));
    }
    if (race.curly) {
      img.set(cx - hh, hy - 2 * s, hairHi);
      img.set(cx + hh - s, hy - 2 * s, hairHi);
      img.set(cx - s, hy - 3 * s, hair);
      img.set(cx + s, hy - 3 * s, hair);
    }
    if (race.id === 'halfling') {
      box(img, cx - sh, chestTop, sh * 2, s, hex('#2f6b3a'));
      box(img, cx - sh, chestTop + s, sh * 2, s, hex('#e6d3a1'));
    }
    if (race.id === 'dark_elf') {
      box(img, cx - hh, hy + s, hh * 2, s, race.band);
      img.set(cx, hy, race.bandHi);
      img.set(cx - gap, eyeY, hex('#ff5088'));
      img.set(cx + gap, eyeY, hex('#ff5088'));
    }
    if (race.id === 'zasarizian') {
      img.set(cx, hy - hairRise - 2 * s, race.bandHi);
      img.set(cx - s, hy - hairRise - s, race.band);
      img.set(cx + s, hy - hairRise - s, race.band);
      box(img, cx - 2 * s, hy + 5 * s, 5 * s, 3 * s, skinHi);
      img.set(cx, hy + 7 * s, skinSh);
      img.set(cx - gap, eyeY, hex('#ffb020'));
      img.set(cx + gap, eyeY, hex('#ffb020'));
      img.set(cx - 3 * s, chestTop + 2 * s, race.band);
      img.set(cx + 2 * s, chestTop + 4 * s, race.bandHi);
      img.set(cx, chestTop + chestH - 3 * s, race.band);
      box(img, cx - sh - 4 * s, hip, 4 * s, 2 * s, skinSh);
      box(img, cx - sh - 6 * s, hip + 2 * s, 3 * s, 2 * s, skin);
      if (pose === 'sit') box(img, cx - sh - 2 * s, hip + 2 * s, 5 * s, 2 * s, skinSh);
    }
    if (race.ugly) {
      img.set(cx - hh + s, hy + 3 * s, race.wart);
      img.set(cx + hh - 2 * s, hy + 2 * s, race.wart);
      img.set(cx, hy + 5 * s, race.wart);
      box(img, cx - 3 * s, hy + 6 * s, 6 * s, 2 * s, skinSh);
      img.set(cx - 2 * s, hy + 8 * s, hex('#e6dcc4'));
    }
    if (race.ears === 'point') pointedEars(img, cx, hy, s, hh, skin, skinHi, EAR_INNER, dir);
    else if (race.ears === 'ragged') {
      img.set(cx - hh - s, hy + 3 * s, skinSh);
      img.set(cx - hh - 2 * s, hy + 4 * s, skin);
      img.set(cx - hh - s, hy + 5 * s, race.wart);
      img.set(cx + hh, hy + 2 * s, skinHi);
      img.set(cx + hh + s, hy + 4 * s, skinSh);
      img.set(cx + hh, hy + 5 * s, race.wart);
    }
    else if (race.ears === 'round') roundEars(img, cx, hy, s, hh, skin, skinHi);
    else if (race.ears === 'small') {
      img.set(cx - hh - s, hy + 4 * s, skinSh);
      img.set(cx + hh, hy + 4 * s, skinSh);
    }
    if (dir === 'n') {
      box(img, cx - hh, hy - s, hh * 2, 7 * s, hair);
      if (race.ears === 'point') pointedEars(img, cx, hy, s, hh, skin, skinHi, EAR_INNER, 's');
    }
    if (dir === 'e') {
      box(img, cx + hh - s, hy + s, 2 * s, 3 * s, skinHi);
    }
    if (female && dir !== 'n') {
      const lashY = race.brow >= 2 ? eyeY : eyeY - s;
      box(img, cx - gap - s, lashY, s, s, INK);
      box(img, cx + gap + s, lashY, s, s, INK);
      const lips = dir === 's' && race.beardKind !== 'huge' && !race.tusks && !race.ugly && race.id !== 'zasarizian';
      if (lips) box(img, cx - s, eyeY + 3 * s, 2 * s, s, LIP);
    }
    if (female) {
      const palm = (race.id === 'ogre' || race.id === 'troll' ? 4 : 3) * s;
      femaleHair(img, { race, cx, hy, hh, sh, hip, s, dir, hair, hairHi, chestTop, chestH, armH, palm });
    }
    // Paint the trailing ear after the hair so a braid or ponytail cannot hide it.
    if (dir === 'e' && race.ears === 'point') pointedEars(img, cx, hy, s, hh, skin, skinHi, EAR_INNER, 'e');
  } else if (part === 'wolf_helm') {
    box(img, cx - hh - s, hy - 3 * s, hh * 2 + 2 * s, 4 * s, hex('#8a8178'));
    box(img, cx - hh - 2 * s, hy - 5 * s, 2 * s, 3 * s, hex('#c8c0b6'));
    box(img, cx + hh, hy - 5 * s, 2 * s, 3 * s, hex('#c8c0b6'));
    if (dir !== 'n') {
      img.set(cx - 2 * s, hy, hex('#6a3030'));
      img.set(cx + s, hy, hex('#6a3030'));
    }
  } else if (part.startsWith('chest_')) {
    const key = part.slice('chest_'.length);
    const pair = race[key] ?? race.leather;
    if (female) {
      const palm = (race.id === 'ogre' || race.id === 'troll' ? 4 : 3) * s;
      paintFemaleChest(img, { cx, chestTop, sh, chestH, s, hip, foot, pair, part, dir, race, hair, hairHi, palm });
    } else {
      box(img, cx - sh, chestTop, sh * 2, Math.max(s, chestH - s), pair[0]);
      box(img, cx - sh + 2 * s, chestTop + s, Math.max(s, sh * 2 - 4 * s), Math.max(s, chestH - 3 * s), pair[1]);
      if (part === 'chest_plate') box(img, cx - s, chestTop + 2 * s, 2 * s, Math.max(s, chestH - 4 * s), pair[1]);
      if (part === 'chest_fur') box(img, cx - sh, chestTop, 2 * s, 2 * s, pair[1]);
    }
    if (race.id === 'wood_elf' && part === 'chest_cloth') {
      img.set(cx - 2 * s, chestTop + 2 * s, race.leafHi);
      img.set(cx + s, chestTop + 3 * s, race.leaf);
    }
    if (race.id === 'high_elf' && (part === 'chest_cloth' || part === 'chest_plate')) {
      img.set(cx, chestTop + 2 * s, race.bandHi);
    }
  } else if (part.startsWith('legs_')) {
    const key = part.slice('legs_'.length);
    const pair = race[key] ?? race.leather;
    if (female) paintFemaleLegs(img, { cx, hip, foot, legW, s, step, pair: [pair[0], pair[0]], part, race });
    else {
      box(img, cx - legW - Math.max(0, step), hip, legW, Math.max(s, foot - hip - 2 * s), pair[0]);
      box(img, cx + s + Math.max(0, -step), hip, legW, Math.max(s, foot - hip - 2 * s), pair[0]);
    }
  } else if (part === 'feet_boot' || part === 'feet_shoe') {
    const c = part === 'feet_shoe' ? SHOE : BOOT;
    box(img, cx - legW - s - Math.max(0, step), foot - 4 * s, legW + s, 4 * s, c);
    box(img, cx + Math.max(0, -step), foot - 4 * s, legW + s, 4 * s, c);
  } else if (part === 'hands_glove' || part === 'hands_wrap') {
    const c = part === 'hands_wrap' ? WRAP : race.leather[0];
    const hi = part === 'hands_wrap' ? WRAP_HI : race.leather[1];
    const armH = race.id === 'ogre' || race.id === 'troll' ? 9 * s : 6 * s;
    hands(img, cx, chestTop + armH + armLift, s, dir, step, c, hi, race.id === 'ogre' || race.id === 'troll' ? 4 : 3);
  } else if (part === 'helm_cap' || part === 'helm_coif' || part === 'helm_plate') {
    const key = part === 'helm_plate' ? 'plate' : part === 'helm_coif' ? 'chain' : 'leather';
    const c = race[key][0];
    box(img, cx - hh - s, hy - 4 * s, hh * 2 + 2 * s, 4 * s, c);
    box(img, cx - hh, hy - s, hh * 2, 2 * s, c);
    if (part === 'helm_plate' && dir !== 'n') box(img, cx - 2 * s, hy, 4 * s, s, race[key][1]);
  } else if (part.startsWith('weapon_')) {
    const armH = race.id === 'ogre' || race.id === 'troll' ? 9 * s : 6 * s;
    const handY = chestTop + armH + armLift;
    const shift = dir === 's' ? Math.round(step / 2) : 0;
    const hx = dir === 'n' ? cx + 7 * s : cx + 8 * s + shift;
    if (part === 'weapon_axe') {
      box(img, hx, handY - 10 * s, s, 16 * s, WOOD);
      box(img, hx - 2 * s, handY - 12 * s, 5 * s, 4 * s, IRON);
    } else if (part === 'weapon_blade') {
      box(img, hx, handY - 12 * s, s, 12 * s, IRON);
      box(img, hx - s, handY, 3 * s, 2 * s, WOOD);
    } else if (part === 'weapon_bow') {
      // The bow hangs at the side and reads as slung on the back. On the east
      // profile that is the trailing side. Axe, blade, and staff stay in the
      // leading hand. West is this frame flipped.
      const trail = dir === 'e';
      const bx = trail ? cx - 9 * s : hx;
      const sign = trail ? -1 : 1;
      for (let i = -7; i <= 6; i++) {
        const bend = Math.abs(i) > 3 ? s : 0;
        img.set(bx + sign * bend, handY + i * s, WOOD);
      }
      img.set(bx - sign * s, handY - 7 * s, WOOD);
      img.set(bx - sign * s, handY + 6 * s, WOOD);
      for (let i = -6; i <= 5; i++) img.set(bx - sign * 2 * s, handY + i * s, BOW_STRING);
    } else {
      box(img, hx, handY - 14 * s, s, 18 * s, WOOD);
      box(img, hx - s, handY - 14 * s, 3 * s, 2 * s, IRON);
    }
  }
  if (swim) submerge(img, SWIM_LINE * s);
  return finish(img);
}

function flip(img) {
  const out = createImage(img.w, img.h);
  blit(out, img, 0, 0, { flipX: true });
  return out;
}

function rowPlan() {
  const rows = [
    { name: 'body_m', part: 'body', sex: 'male', race: 'barbarian' },
    { name: 'wolf_helm_m', part: 'wolf_helm', sex: 'male', race: 'barbarian' },
    { name: 'body_f', part: 'body', sex: 'female', race: 'barbarian' },
    { name: 'wolf_helm_f', part: 'wolf_helm', sex: 'female', race: 'barbarian' },
  ];
  for (const part of GEAR_PARTS) rows.push({ name: part, part, sex: 'male', race: 'barbarian' });
  for (const part of FEMALE_GEAR_PARTS) rows.push({ name: `${part}_f`, part, sex: 'female', race: 'barbarian' });
  for (const race of RACE_IDS) {
    if (race === 'barbarian') continue;
    rows.push({ name: `body_${race}_m`, part: 'body', sex: 'male', race });
    rows.push({ name: `body_${race}_f`, part: 'body', sex: 'female', race });
    rows.push({ name: `${race}_wolf_helm_m`, part: 'wolf_helm', sex: 'male', race });
    rows.push({ name: `${race}_wolf_helm_f`, part: 'wolf_helm', sex: 'female', race });
    for (const part of GEAR_PARTS) rows.push({ name: `${race}_${part}`, part, sex: 'male', race });
    for (const part of FEMALE_GEAR_PARTS) rows.push({ name: `${race}_${part}_f`, part, sex: 'female', race });
  }
  return rows;
}

function sheet(kind) {
  const { w, h } = kind === 'field' ? FIELD : PORTRAIT;
  const dirs = kind === 'field' ? ['s', 'e', 'n', 'w'] : ['s'];
  const poses = kind === 'field' ? ['idle0', 'idle1', 'walk0', 'walk1', 'crouch', 'sit', 'fall', 'dead', 'swim0', 'swim1'] : ['idle0', 'idle1'];
  const per = dirs.length * poses.length;
  const plan = rowPlan();
  // Field sheets are one WebGL texture. Pack frames left to right so the
  // sheet stays under 4096px. Frame index is still row * per + pose, because
  // frames are stored with no gaps: Phaser's index equals that number.
  const total = plan.length * per;
  let columns = per;
  if (kind === 'field') {
    const maxLines = Math.floor(4096 / h);
    columns = Math.ceil(total / maxLines);
    if (columns * w > 4096) throw new Error(`hero sheet needs ${columns} columns of ${w}px`);
  }
  const lines = Math.ceil(total / columns);
  if (kind === 'field' && lines * h > 4096) throw new Error(`hero sheet is ${lines * h}px tall`);
  const out = createImage(columns * w, lines * h);
  plan.forEach((row, index) => {
    let local = 0;
    for (const dir of dirs) {
      for (const pose of poses) {
        const frame = index * per + local;
        const img = paint(w, h, row.sex, dir === 'w' ? 'e' : dir, pose, row.part, null, row.race);
        blit(out, dir === 'w' ? flip(img) : img, (frame % columns) * w, Math.floor(frame / columns) * h);
        local += 1;
      }
    }
  });
  const rows = {};
  plan.forEach((row, index) => {
    rows[row.name] = index;
  });
  return { sheet: out, meta: { frameW: w, frameH: h, dirs, poses, framesPerDir: poses.length, rows } };
}

/** Each townsperson is one baked row of the detailed model, with their own hair and kit. */
export const PEOPLE = [
  { id: 'brenna', race: 'barbarian', sex: 'female', hair: '#6b3030', hairHi: '#a85048', chest: 'chest_leather', legs: 'legs_leather', feet: 'feet_boot' },
  { id: 'hilda', race: 'barbarian', sex: 'female', hair: '#c4a574', hairHi: '#e6d2a4', chest: 'chest_cloth', legs: 'legs_cloth', feet: 'feet_shoe', beard: false },
  { id: 'torvald', race: 'barbarian', sex: 'male', hair: '#d8d0c4', hairHi: '#f4f0e6', beard: '#e6e0d4', chest: 'chest_cloth', legs: 'legs_cloth', feet: 'feet_boot' },
  { id: 'soren', race: 'barbarian', sex: 'male', hair: '#2c1810', chest: 'chest_chain', legs: 'legs_chain', feet: 'feet_boot', helm: 'helm_coif', weapon: 'weapon_axe' },
  { id: 'freya', race: 'barbarian', sex: 'female', hair: '#e6c15a', hairHi: '#ffe7ad', chest: 'chest_fur', legs: 'legs_leather', feet: 'feet_boot', helm: 'helm_cap' },
  { id: 'eirik', race: 'barbarian', sex: 'male', hair: '#3a2418', beard: '#5c3a28', chest: 'chest_plate', legs: 'legs_plate', feet: 'feet_boot', helm: 'helm_plate', weapon: 'weapon_axe' },
  { id: 'ivar', race: 'barbarian', sex: 'male', hair: '#1c1418', beard: '#3a2418', chest: 'chest_leather', legs: 'legs_leather', feet: 'feet_boot', weapon: 'weapon_axe' },
  { id: 'marta', race: 'barbarian', sex: 'female', hair: '#8a4030', hairHi: '#c47058', chest: 'chest_cloth', legs: 'legs_cloth', feet: 'feet_shoe' },
  { id: 'signe', race: 'barbarian', sex: 'female', hair: '#2a2438', hairHi: '#6a6080', chest: 'chest_cloth', legs: 'legs_cloth', feet: 'feet_shoe' },
  { id: 'ingrid', race: 'human', sex: 'female', hair: '#1a2840', hairHi: '#3c5878', skin: '#f3d2b4', skinHi: '#ffe4cc', chest: 'chest_cloth', legs: 'legs_cloth', feet: 'feet_shoe', weapon: 'weapon_staff' },
  { id: 'torunn', race: 'barbarian', sex: 'female', hair: '#4a2018', hairHi: '#8a4030', chest: 'chest_fur', legs: 'legs_leather', feet: 'feet_boot' },
  { id: 'sable', race: 'barbarian', sex: 'female', hair: '#1c1418', hairHi: '#3a3038', chest: 'chest_leather', legs: 'legs_leather', feet: 'feet_boot', weapon: 'weapon_blade' },
  { id: 'hroth', race: 'barbarian', sex: 'male', hair: '#6a2018', hairHi: '#a84830', beard: '#4a1814', chest: 'chest_leather', legs: 'legs_leather', feet: 'feet_boot', weapon: 'weapon_axe' },
  { id: 'bjorn', race: 'barbarian', sex: 'male', hair: '#c8c0b6', hairHi: '#f4f0e6', beard: '#a09890', chest: 'chest_cloth', legs: 'legs_cloth', feet: 'feet_boot', hands: 'hands_wrap' },
  { id: 'sigrid', race: 'barbarian', sex: 'female', hair: '#3a241c', hairHi: '#6b4030', chest: 'chest_chain', legs: 'legs_chain', feet: 'feet_boot', weapon: 'weapon_blade' },
  { id: 'sefa', race: 'barbarian', sex: 'female', hair: '#4a3020', hairHi: '#8a6040', chest: 'chest_cloth', legs: 'legs_cloth', feet: 'feet_shoe' },
  { id: 'nils', race: 'human', sex: 'male', hair: '#2a2018', hairHi: '#5c4030', beard: '#3a2c24', skin: '#f0c8a4', skinHi: '#ffe0c0', chest: 'chest_leather', legs: 'legs_leather', feet: 'feet_boot', helm: 'helm_cap' },
  { id: 'sigrun', race: 'barbarian', sex: 'female', hair: '#6a3030', hairHi: '#a85848', chest: 'chest_chain', legs: 'legs_leather', feet: 'feet_boot', helm: 'helm_coif', weapon: 'weapon_axe' },
  { id: 'brand', race: 'barbarian', sex: 'male', hair: '#8a8078', hairHi: '#d8d0c4', beard: '#c8c0b6', chest: 'chest_fur', legs: 'legs_leather', feet: 'feet_boot', helm: 'helm_cap' },
  { id: 'yrsa', race: 'barbarian', sex: 'female', hair: '#3a2018', hairHi: '#6b4030', chest: 'chest_leather', legs: 'legs_leather', feet: 'feet_boot', weapon: 'weapon_axe' },
  { id: 'hjorvin', race: 'barbarian', sex: 'male', hair: '#c4a060', hairHi: '#e6c15a', beard: '#8a5a30', chest: 'chest_cloth', legs: 'legs_cloth', feet: 'feet_boot' },
  { id: 'kara', race: 'barbarian', sex: 'female', hair: '#6a3030', hairHi: '#a84840', chest: 'chest_fur', legs: 'legs_leather', feet: 'feet_boot', helm: 'helm_cap', weapon: 'weapon_axe' },
  { id: 'orm', race: 'barbarian', sex: 'male', hair: '#8a8078', hairHi: '#d8d0c4', beard: '#6a645c', chest: 'chest_leather', legs: 'legs_leather', feet: 'feet_boot', helm: 'helm_cap' },
  { id: 'odda', race: 'human', sex: 'female', hair: '#3a2418', hairHi: '#6b4030', chest: 'chest_plate', legs: 'legs_plate', feet: 'feet_boot', weapon: 'weapon_blade' },
  { id: 'nell', race: 'human', sex: 'female', hair: '#6a4030', hairHi: '#a07050', chest: 'chest_cloth', legs: 'legs_cloth', feet: 'feet_shoe' },
  { id: 'osric', race: 'human', sex: 'male', hair: '#2a2018', hairHi: '#5c4030', beard: '#3a2820', chest: 'chest_plate', legs: 'legs_plate', feet: 'feet_boot', weapon: 'weapon_blade' },
  { id: 'pike', race: 'human', sex: 'male', hair: '#1c1418', chest: 'chest_chain', legs: 'legs_chain', feet: 'feet_boot', helm: 'helm_coif', weapon: 'weapon_axe' },
  { id: 'cress', race: 'human', sex: 'female', hair: '#5a3028', hairHi: '#a06048', chest: 'chest_chain', legs: 'legs_chain', feet: 'feet_boot', weapon: 'weapon_blade' },
  { id: 'wynn', race: 'human', sex: 'female', hair: '#6a5040', hairHi: '#c4a080', chest: 'chest_cloth', legs: 'legs_cloth', feet: 'feet_shoe' },
  { id: 'joren', race: 'human', sex: 'male', hair: '#3a3028', hairHi: '#6a5848', beard: '#4a3828', chest: 'chest_cloth', legs: 'legs_cloth', feet: 'feet_boot' },
  { id: 'liriel', race: 'high_elf', sex: 'female', hair: '#e8eef8', hairHi: '#ffffff', chest: 'chest_cloth', legs: 'legs_cloth', feet: 'feet_shoe' },
  { id: 'maeriel', race: 'high_elf', sex: 'female', hair: '#d5dbe8', hairHi: '#f7fbff', chest: 'chest_cloth', legs: 'legs_cloth', feet: 'feet_shoe', weapon: 'weapon_staff' },
  { id: 'tael', race: 'high_elf', sex: 'male', hair: '#c5ced8', hairHi: '#f4f7fb', beard: false, chest: 'chest_cloth', legs: 'legs_cloth', feet: 'feet_shoe' },
  { id: 'sere', race: 'high_elf', sex: 'male', hair: '#b9c6d4', hairHi: '#eef3f8', beard: false, chest: 'chest_chain', legs: 'legs_chain', feet: 'feet_boot', weapon: 'weapon_blade' },
  { id: 'halden', race: 'high_elf', sex: 'male', hair: '#e6e0d4', hairHi: '#f7fbff', beard: false, chest: 'chest_cloth', legs: 'legs_cloth', feet: 'feet_shoe' },
  { id: 'selne', race: 'high_elf', sex: 'female', hair: '#f4f7fb', hairHi: '#ffffff', chest: 'chest_plate', legs: 'legs_plate', feet: 'feet_boot', weapon: 'weapon_staff' },
  { id: 'miris', race: 'high_elf', sex: 'female', hair: '#c8d4e4', hairHi: '#f4f7fb', chest: 'chest_cloth', legs: 'legs_cloth', feet: 'feet_shoe', weapon: 'weapon_staff' },
  { id: 'adel', race: 'high_elf', sex: 'male', hair: '#d8dee8', hairHi: '#f7fbff', beard: false, chest: 'chest_plate', legs: 'legs_plate', feet: 'feet_boot', weapon: 'weapon_blade' },
  { id: 'quen', race: 'high_elf', sex: 'male', hair: '#b8c4d0', hairHi: '#e8eef4', beard: false, chest: 'chest_cloth', legs: 'legs_cloth', feet: 'feet_shoe', weapon: 'weapon_staff' },
  { id: 'anwen', race: 'human', sex: 'female', hair: '#6a3030', hairHi: '#a85848', chest: 'chest_leather', legs: 'legs_leather', feet: 'feet_boot' },
  { id: 'durgan', race: 'dwarf', sex: 'male', hair: '#c48848', hairHi: '#e6c15a', beard: '#8a5018', chest: 'chest_plate', legs: 'legs_plate', feet: 'feet_boot', helm: 'helm_plate' },
  { id: 'sella', race: 'dwarf', sex: 'female', hair: '#a06030', hairHi: '#e0a060', beard: '#6a3810', chest: 'chest_chain', legs: 'legs_chain', feet: 'feet_boot', weapon: 'weapon_axe' },
  { id: 'dunn', race: 'dwarf', sex: 'male', hair: '#5c3010', beard: '#3a2010', chest: 'chest_chain', legs: 'legs_chain', feet: 'feet_boot', helm: 'helm_coif', weapon: 'weapon_axe' },
  { id: 'otta', race: 'dwarf', sex: 'female', hair: '#8a4820', hairHi: '#d09050', beard: '#5c3010', chest: 'chest_chain', legs: 'legs_chain', feet: 'feet_boot' },
  { id: 'brim', race: 'dwarf', sex: 'male', hair: '#6a3818', beard: '#4a2810', chest: 'chest_plate', legs: 'legs_plate', feet: 'feet_boot', weapon: 'weapon_axe' },
  { id: 'kelda', race: 'dwarf', sex: 'female', hair: '#e0c080', hairHi: '#f4e0b0', beard: '#a07040', chest: 'chest_plate', legs: 'legs_plate', feet: 'feet_boot', weapon: 'weapon_staff' },
  { id: 'orrin', race: 'dwarf', sex: 'male', hair: '#8a6840', beard: '#5c4020', chest: 'chest_plate', legs: 'legs_plate', feet: 'feet_boot', weapon: 'weapon_blade' },
  { id: 'nala', race: 'dwarf', sex: 'female', hair: '#3a2418', hairHi: '#6a4830', beard: '#2a1810', chest: 'chest_leather', legs: 'legs_leather', feet: 'feet_boot', weapon: 'weapon_blade' },
  { id: 'bram', race: 'dwarf', sex: 'male', hair: '#8a2020', beard: '#5a1010', chest: 'chest_leather', legs: 'legs_leather', feet: 'feet_boot', weapon: 'weapon_axe' },
  { id: 'henge', race: 'dwarf', sex: 'male', hair: '#6a5030', beard: '#4a3018', chest: 'chest_leather', legs: 'legs_leather', feet: 'feet_boot' },
  { id: 'brynn', race: 'human', sex: 'female', hair: '#4a3028', hairHi: '#8a6050', chest: 'chest_chain', legs: 'legs_chain', feet: 'feet_boot', weapon: 'weapon_blade' },
  { id: 'vess', race: 'dwarf', sex: 'female', hair: '#5c4030', hairHi: '#a08060', beard: '#3a2818', chest: 'chest_chain', legs: 'legs_chain', feet: 'feet_boot' },
  { id: 'ember_keel', race: 'dwarf', sex: 'male', hair: '#4a3020', beard: '#2a1810', chest: 'chest_leather', legs: 'legs_leather', feet: 'feet_boot', helm: 'helm_cap' },
  { id: 'ember_scout', race: 'barbarian', sex: 'male', hair: '#6a3030', beard: '#4a2018', chest: 'chest_fur', legs: 'legs_leather', feet: 'feet_boot', weapon: 'weapon_axe' },
  { id: 'thane_rest', race: 'dwarf', sex: 'male', hair: '#c0b8a8', hairHi: '#f0ece4', beard: '#a09888', chest: 'chest_chain', legs: 'legs_chain', feet: 'feet_boot' },
  { id: 'gate_holm', race: 'human', sex: 'male', hair: '#2a2018', chest: 'chest_chain', legs: 'legs_chain', feet: 'feet_boot', helm: 'helm_coif', weapon: 'weapon_axe' },
  { id: 'gate_moss', race: 'human', sex: 'female', hair: '#5a4030', hairHi: '#a07858', chest: 'chest_chain', legs: 'legs_chain', feet: 'feet_boot', weapon: 'weapon_blade' },
  { id: 'wry_warrior', race: 'human', sex: 'male', hair: '#3a2418', beard: '#5c3a28', chest: 'chest_plate', legs: 'legs_plate', feet: 'feet_boot', weapon: 'weapon_axe' },
  { id: 'wry_shaman', race: 'barbarian', sex: 'female', hair: '#6a3030', hairHi: '#a85848', chest: 'chest_fur', legs: 'legs_leather', feet: 'feet_boot', weapon: 'weapon_staff' },
  { id: 'wry_rogue', race: 'human', sex: 'male', hair: '#1c1418', beard: false, chest: 'chest_leather', legs: 'legs_leather', feet: 'feet_boot', weapon: 'weapon_blade' },
  { id: 'wry_berserker', race: 'barbarian', sex: 'male', hair: '#8a2018', beard: '#5a1010', chest: 'chest_leather', legs: 'legs_leather', feet: 'feet_boot', weapon: 'weapon_axe' },
  { id: 'wry_warden', race: 'barbarian', sex: 'male', hair: '#c8c0b6', beard: '#8a8078', chest: 'chest_cloth', legs: 'legs_cloth', feet: 'feet_boot', hands: 'hands_wrap' },
  { id: 'wry_wizard', race: 'high_elf', sex: 'male', hair: '#d5dbe8', hairHi: '#f7fbff', beard: false, chest: 'chest_cloth', legs: 'legs_cloth', feet: 'feet_shoe', weapon: 'weapon_staff' },
  { id: 'wry_cleric', race: 'high_elf', sex: 'female', hair: '#f4f7fb', hairHi: '#ffffff', chest: 'chest_plate', legs: 'legs_plate', feet: 'feet_boot', weapon: 'weapon_staff' },
  { id: 'wry_enchanter', race: 'high_elf', sex: 'female', hair: '#c8d4e4', hairHi: '#f4f7fb', chest: 'chest_cloth', legs: 'legs_cloth', feet: 'feet_shoe', weapon: 'weapon_staff' },
  { id: 'wry_paladin', race: 'high_elf', sex: 'male', hair: '#e6e0d4', hairHi: '#f7fbff', beard: false, chest: 'chest_plate', legs: 'legs_plate', feet: 'feet_boot', weapon: 'weapon_blade' },
  { id: 'wry_magician', race: 'high_elf', sex: 'male', hair: '#b8c4d0', hairHi: '#e8eef4', beard: false, chest: 'chest_cloth', legs: 'legs_cloth', feet: 'feet_shoe', weapon: 'weapon_staff' },
  { id: 'wry_druid', race: 'wood_elf', sex: 'female', hair: '#3e6b40', hairHi: '#8ab86a', chest: 'chest_cloth', legs: 'legs_cloth', feet: 'feet_shoe', weapon: 'weapon_staff' },
  { id: 'wry_ranger', race: 'wood_elf', sex: 'male', hair: '#5c4030', hairHi: '#8a6848', beard: false, chest: 'chest_leather', legs: 'legs_leather', feet: 'feet_boot', weapon: 'weapon_bow' },
  { id: 'vaela', race: 'wood_elf', sex: 'female', hair: '#e0c878', hairHi: '#f4e8b0', chest: 'chest_cloth', legs: 'legs_cloth', feet: 'feet_shoe', weapon: 'weapon_staff' },
  { id: 'sylven', race: 'wood_elf', sex: 'male', hair: '#2e4a28', hairHi: '#6a9a48', beard: false, chest: 'chest_leather', legs: 'legs_leather', feet: 'feet_boot', weapon: 'weapon_blade' },
  { id: 'moss', race: 'wood_elf', sex: 'female', hair: '#6a8a48', hairHi: '#b0d080', chest: 'chest_cloth', legs: 'legs_cloth', feet: 'feet_shoe' },
  { id: 'larkin', race: 'wood_elf', sex: 'male', hair: '#c8b080', hairHi: '#f0e0b0', beard: false, chest: 'chest_cloth', legs: 'legs_cloth', feet: 'feet_boot', hands: 'hands_wrap' },
  { id: 'thistle', race: 'wood_elf', sex: 'female', hair: '#1c2414', hairHi: '#3e5a30', chest: 'chest_leather', legs: 'legs_leather', feet: 'feet_boot', weapon: 'weapon_blade' },
  { id: 'briar', race: 'wood_elf', sex: 'female', hair: '#3e6b40', hairHi: '#9ac86a', chest: 'chest_cloth', legs: 'legs_cloth', feet: 'feet_shoe', weapon: 'weapon_staff' },
  { id: 'rowan', race: 'wood_elf', sex: 'male', hair: '#5a4030', hairHi: '#a07850', beard: false, chest: 'chest_leather', legs: 'legs_leather', feet: 'feet_boot', weapon: 'weapon_bow' },
  { id: 'oak', race: 'wood_elf', sex: 'male', hair: '#2a3820', hairHi: '#5a7840', beard: false, chest: 'chest_leather', legs: 'legs_leather', feet: 'feet_boot', weapon: 'weapon_bow' },
  { id: 'fern', race: 'wood_elf', sex: 'female', hair: '#6a5030', hairHi: '#c4a060', chest: 'chest_leather', legs: 'legs_leather', feet: 'feet_boot' },
  { id: 'edric', race: 'human', sex: 'male', hair: '#3a2818', hairHi: '#6a4830', beard: '#4a3020', chest: 'chest_plate', legs: 'legs_plate', feet: 'feet_boot', weapon: 'weapon_blade' },
  { id: 'oswin', race: 'human', sex: 'male', hair: '#2a2018', beard: '#3a2820', chest: 'chest_chain', legs: 'legs_chain', feet: 'feet_boot', helm: 'helm_coif', weapon: 'weapon_axe' },
  { id: 'cald', race: 'human', sex: 'male', hair: '#1c1418', beard: '#3a2418', chest: 'chest_leather', legs: 'legs_leather', feet: 'feet_boot', weapon: 'weapon_axe' },
  { id: 'bessa', race: 'human', sex: 'female', hair: '#6a4030', hairHi: '#c09070', chest: 'chest_cloth', legs: 'legs_cloth', feet: 'feet_shoe' },
  { id: 'grukka', race: 'ogre', sex: 'female', hair: '#242820', hairHi: '#4a5440', chest: 'chest_leather', legs: 'legs_leather', feet: 'feet_boot', weapon: 'weapon_staff' },
  { id: 'skaal', race: 'ogre', sex: 'male', hair: '#1c2018', hairHi: '#3a4030', chest: 'chest_chain', legs: 'legs_chain', feet: 'feet_boot', weapon: 'weapon_axe' },
  { id: 'bruk', race: 'ogre', sex: 'male', hair: '#242820', chest: 'chest_plate', legs: 'legs_plate', feet: 'feet_boot', weapon: 'weapon_axe' },
  { id: 'shala', race: 'ogre', sex: 'female', hair: '#3a4030', hairHi: '#5a6450', chest: 'chest_fur', legs: 'legs_leather', feet: 'feet_boot', weapon: 'weapon_staff' },
  { id: 'ruk', race: 'ogre', sex: 'male', hair: '#4a2018', hairHi: '#6a4030', chest: 'chest_leather', legs: 'legs_leather', feet: 'feet_boot', weapon: 'weapon_axe' },
  { id: 'ugga', race: 'ogre', sex: 'female', hair: '#2a3024', hairHi: '#4a5440', chest: 'chest_cloth', legs: 'legs_cloth', feet: 'feet_boot' },
  { id: 'gash', race: 'ogre', sex: 'male', hair: '#1c1814', chest: 'chest_chain', legs: 'legs_chain', feet: 'feet_boot', helm: 'helm_cap', weapon: 'weapon_axe' },
  { id: 'mara', race: 'ogre', sex: 'female', hair: '#3a3428', hairHi: '#5a5448', chest: 'chest_leather', legs: 'legs_leather', feet: 'feet_boot' },
  { id: 'folk_barb_guard', race: 'barbarian', sex: 'male', hair: '#3a2418', beard: '#5c3a28', chest: 'chest_chain', legs: 'legs_chain', feet: 'feet_boot', helm: 'helm_cap', weapon: 'weapon_axe' },
  { id: 'folk_barb_folk', race: 'barbarian', sex: 'female', hair: '#c4a574', hairHi: '#e6d2a4', chest: 'chest_fur', legs: 'legs_leather', feet: 'feet_boot' },
  { id: 'folk_barb_merchant', race: 'barbarian', sex: 'male', hair: '#6a3030', beard: '#4a2018', chest: 'chest_leather', legs: 'legs_leather', feet: 'feet_boot' },
  { id: 'folk_barb_elder', race: 'barbarian', sex: 'female', hair: '#d8d0c4', hairHi: '#f4f0e6', chest: 'chest_cloth', legs: 'legs_cloth', feet: 'feet_shoe' },
  { id: 'folk_human_guard', race: 'human', sex: 'male', hair: '#2a2018', beard: '#3a2820', chest: 'chest_chain', legs: 'legs_chain', feet: 'feet_boot', helm: 'helm_coif', weapon: 'weapon_blade' },
  { id: 'folk_human_folk', race: 'human', sex: 'female', hair: '#6a4030', hairHi: '#c4a080', chest: 'chest_cloth', legs: 'legs_cloth', feet: 'feet_shoe' },
  { id: 'folk_human_merchant', race: 'human', sex: 'male', hair: '#4a3020', beard: '#5c4030', chest: 'chest_leather', legs: 'legs_leather', feet: 'feet_boot' },
  { id: 'folk_human_elder', race: 'human', sex: 'female', hair: '#c8b090', hairHi: '#f0e0c0', chest: 'chest_cloth', legs: 'legs_cloth', feet: 'feet_shoe' },
  { id: 'folk_elf_guard', race: 'high_elf', sex: 'male', hair: '#d5dbe8', hairHi: '#f7fbff', beard: false, chest: 'chest_chain', legs: 'legs_chain', feet: 'feet_boot', weapon: 'weapon_blade' },
  { id: 'folk_elf_folk', race: 'high_elf', sex: 'female', hair: '#f4f7fb', hairHi: '#ffffff', chest: 'chest_cloth', legs: 'legs_cloth', feet: 'feet_shoe' },
  { id: 'folk_elf_merchant', race: 'high_elf', sex: 'male', hair: '#c5ced8', hairHi: '#eef3f8', beard: false, chest: 'chest_cloth', legs: 'legs_cloth', feet: 'feet_shoe' },
  { id: 'folk_elf_elder', race: 'high_elf', sex: 'female', hair: '#e6e0d4', hairHi: '#ffffff', chest: 'chest_cloth', legs: 'legs_cloth', feet: 'feet_shoe' },
  { id: 'folk_wood_guard', race: 'wood_elf', sex: 'male', hair: '#2e4a28', hairHi: '#6a9a48', beard: false, chest: 'chest_leather', legs: 'legs_leather', feet: 'feet_boot', weapon: 'weapon_bow' },
  { id: 'folk_wood_folk', race: 'wood_elf', sex: 'female', hair: '#6a5030', hairHi: '#c4a060', chest: 'chest_cloth', legs: 'legs_cloth', feet: 'feet_shoe' },
  { id: 'folk_wood_merchant', race: 'wood_elf', sex: 'male', hair: '#3e6b40', hairHi: '#9ac86a', beard: false, chest: 'chest_leather', legs: 'legs_leather', feet: 'feet_boot' },
  { id: 'folk_wood_elder', race: 'wood_elf', sex: 'female', hair: '#c8b080', hairHi: '#f0e0b0', chest: 'chest_cloth', legs: 'legs_cloth', feet: 'feet_shoe' },
  { id: 'folk_dwarf_guard', race: 'dwarf', sex: 'male', hair: '#6a3818', beard: '#4a2810', chest: 'chest_chain', legs: 'legs_chain', feet: 'feet_boot', helm: 'helm_cap', weapon: 'weapon_axe' },
  { id: 'folk_dwarf_folk', race: 'dwarf', sex: 'female', hair: '#a06030', hairHi: '#e0a060', beard: '#6a3810', chest: 'chest_leather', legs: 'legs_leather', feet: 'feet_boot' },
  { id: 'folk_dwarf_merchant', race: 'dwarf', sex: 'male', hair: '#8a6840', beard: '#5c4020', chest: 'chest_leather', legs: 'legs_leather', feet: 'feet_boot' },
  { id: 'folk_dwarf_elder', race: 'dwarf', sex: 'female', hair: '#e0c080', hairHi: '#f4e0b0', beard: '#a07040', chest: 'chest_cloth', legs: 'legs_cloth', feet: 'feet_boot' },
  { id: 'folk_ogre_guard', race: 'ogre', sex: 'male', hair: '#1c1814', chest: 'chest_chain', legs: 'legs_chain', feet: 'feet_boot', weapon: 'weapon_axe' },
  { id: 'folk_ogre_folk', race: 'ogre', sex: 'female', hair: '#3a4030', hairHi: '#5a6450', chest: 'chest_leather', legs: 'legs_leather', feet: 'feet_boot' },
  { id: 'folk_ogre_merchant', race: 'ogre', sex: 'male', hair: '#242820', chest: 'chest_cloth', legs: 'legs_cloth', feet: 'feet_boot' },
  { id: 'folk_ogre_elder', race: 'ogre', sex: 'female', hair: '#4a5440', hairHi: '#6a7460', chest: 'chest_fur', legs: 'legs_leather', feet: 'feet_boot', weapon: 'weapon_staff' },
  { id: 'aldric', race: 'human', sex: 'male', hair: '#c4a060', hairHi: '#e6c15a', beard: '#8a6840', chest: 'chest_plate', legs: 'legs_plate', feet: 'feet_boot', helm: 'helm_plate', weapon: 'weapon_blade' },
  { id: 'wren', race: 'human', sex: 'female', hair: '#3e6b40', hairHi: '#8ab86a', chest: 'chest_cloth', legs: 'legs_cloth', feet: 'feet_shoe', weapon: 'weapon_staff' },
  { id: 'keel', race: 'human', sex: 'male', hair: '#5a4030', hairHi: '#a07850', beard: '#4a3020', chest: 'chest_leather', legs: 'legs_leather', feet: 'feet_boot', weapon: 'weapon_bow' },
  { id: 'drinker_human', race: 'human', sex: 'male', hair: '#5a4030', beard: '#3a2820', chest: 'chest_cloth', legs: 'legs_cloth', feet: 'feet_shoe', mug: true },
  { id: 'drinker_barbarian', race: 'barbarian', sex: 'male', hair: '#6a3030', beard: '#4a2018', chest: 'chest_fur', legs: 'legs_leather', feet: 'feet_boot', mug: true },
  { id: 'drinker_high_elf', race: 'high_elf', sex: 'female', hair: '#f4f7fb', hairHi: '#ffffff', chest: 'chest_cloth', legs: 'legs_cloth', feet: 'feet_shoe', mug: true },
  { id: 'drinker_wood_elf', race: 'wood_elf', sex: 'female', hair: '#6a5030', hairHi: '#c4a060', chest: 'chest_cloth', legs: 'legs_cloth', feet: 'feet_shoe', mug: true },
  { id: 'drinker_dwarf', race: 'dwarf', sex: 'male', hair: '#8a6840', beard: '#5c4020', chest: 'chest_leather', legs: 'legs_leather', feet: 'feet_boot', mug: true },
  { id: 'drinker_ogre', race: 'ogre', sex: 'male', hair: '#242820', chest: 'chest_leather', legs: 'legs_leather', feet: 'feet_boot', mug: true },
  { id: 'folk_halfling_guard', race: 'halfling', sex: 'male', hair: '#6a3a18', hairHi: '#e0a060', beard: false, chest: 'chest_leather', legs: 'legs_leather', feet: 'feet_boot', weapon: 'weapon_blade' },
  { id: 'folk_halfling_folk', race: 'halfling', sex: 'female', hair: '#a06030', hairHi: '#e8c080', beard: false, chest: 'chest_cloth', legs: 'legs_cloth', feet: 'feet_shoe' },
  { id: 'folk_halfling_merchant', race: 'halfling', sex: 'male', hair: '#8a6840', hairHi: '#e0c080', beard: false, chest: 'chest_cloth', legs: 'legs_cloth', feet: 'feet_shoe' },
  { id: 'folk_halfling_elder', race: 'halfling', sex: 'female', hair: '#e0c080', hairHi: '#fff0d0', beard: false, chest: 'chest_cloth', legs: 'legs_cloth', feet: 'feet_shoe' },
  { id: 'drinker_halfling', race: 'halfling', sex: 'male', hair: '#6a3a18', hairHi: '#e0a060', beard: false, chest: 'chest_cloth', legs: 'legs_cloth', feet: 'feet_shoe', mug: true },
  { id: 'posy', race: 'halfling', sex: 'female', hair: '#c4783a', hairHi: '#f0d090', beard: false, chest: 'chest_cloth', legs: 'legs_cloth', feet: 'feet_shoe' },
  { id: 'hob', race: 'halfling', sex: 'male', hair: '#4a2810', hairHi: '#a06030', beard: false, chest: 'chest_leather', legs: 'legs_leather', feet: 'feet_boot', weapon: 'weapon_axe' },
  { id: 'pip', race: 'halfling', sex: 'female', hair: '#2a2018', hairHi: '#6a5038', beard: false, chest: 'chest_leather', legs: 'legs_leather', feet: 'feet_shoe', weapon: 'weapon_blade' },
  { id: 'burr', race: 'halfling', sex: 'male', hair: '#3e6b40', hairHi: '#8aaa58', beard: false, chest: 'chest_leather', legs: 'legs_leather', feet: 'feet_boot', weapon: 'weapon_staff' },
  { id: 'daisy', race: 'halfling', sex: 'female', hair: '#e0a060', hairHi: '#f4e0b0', beard: false, chest: 'chest_cloth', legs: 'legs_cloth', feet: 'feet_shoe', weapon: 'weapon_staff' },
  { id: 'milo', race: 'halfling', sex: 'male', hair: '#d8d0c4', hairHi: '#f4f0e6', beard: false, chest: 'chest_chain', legs: 'legs_chain', feet: 'feet_boot', weapon: 'weapon_staff' },
  { id: 'berry', race: 'halfling', sex: 'female', hair: '#8a3030', hairHi: '#d07060', beard: false, chest: 'chest_cloth', legs: 'legs_cloth', feet: 'feet_shoe' },
  { id: 'maren', race: 'human', sex: 'female', hair: '#1a2840', hairHi: '#6a88b0', chest: 'chest_plate', legs: 'legs_plate', feet: 'feet_boot', weapon: 'weapon_blade' },
  { id: 'pell', race: 'human', sex: 'male', hair: '#5a4030', hairHi: '#c4a080', beard: '#3a2820', chest: 'chest_leather', legs: 'legs_leather', feet: 'feet_boot' },
  { id: 'brom', race: 'dwarf', sex: 'male', hair: '#2a1814', beard: '#1a100c', chest: 'chest_plate', legs: 'legs_plate', feet: 'feet_boot', helm: 'helm_plate', weapon: 'weapon_axe' },
  { id: 'kell', race: 'dwarf', sex: 'female', hair: '#a84820', hairHi: '#e07030', beard: '#6a3010', chest: 'chest_leather', legs: 'legs_leather', feet: 'feet_boot' },
  { id: 'mistra', race: 'dwarf', sex: 'female', hair: '#d5dde6', hairHi: '#f7fbff', beard: '#b7c4d4', chest: 'chest_cloth', legs: 'legs_cloth', feet: 'feet_boot', weapon: 'weapon_staff' },
  { id: 'dorr', race: 'dwarf', sex: 'male', hair: '#6a5030', beard: '#4a3018', chest: 'chest_leather', legs: 'legs_leather', feet: 'feet_boot', helm: 'helm_cap' },
  { id: 'rukka', race: 'ogre', sex: 'female', hair: '#3a4030', hairHi: '#6a7460', chest: 'chest_leather', legs: 'legs_leather', feet: 'feet_boot', weapon: 'weapon_axe' },
  { id: 'folk_dark_elf_guard', race: 'dark_elf', sex: 'male', hair: '#140818', hairHi: '#e070d0', beard: false, chest: 'chest_chain', legs: 'legs_chain', feet: 'feet_boot', weapon: 'weapon_blade' },
  { id: 'folk_dark_elf_folk', race: 'dark_elf', sex: 'female', hair: '#1a1020', hairHi: '#c080e0', beard: false, chest: 'chest_cloth', legs: 'legs_cloth', feet: 'feet_shoe' },
  { id: 'folk_dark_elf_merchant', race: 'dark_elf', sex: 'male', hair: '#2a1840', hairHi: '#a060c0', beard: false, chest: 'chest_cloth', legs: 'legs_cloth', feet: 'feet_shoe' },
  { id: 'folk_dark_elf_elder', race: 'dark_elf', sex: 'female', hair: '#c9a0e0', hairHi: '#ffd0f4', beard: false, chest: 'chest_cloth', legs: 'legs_cloth', feet: 'feet_shoe' },
  { id: 'folk_troll_guard', race: 'troll', sex: 'male', hair: '#1c2414', chest: 'chest_leather', legs: 'legs_leather', feet: 'feet_boot', weapon: 'weapon_axe' },
  { id: 'folk_troll_folk', race: 'troll', sex: 'female', hair: '#243018', hairHi: '#4a5830', chest: 'chest_cloth', legs: 'legs_cloth', feet: 'feet_boot' },
  { id: 'folk_troll_merchant', race: 'troll', sex: 'male', hair: '#1c1810', chest: 'chest_leather', legs: 'legs_leather', feet: 'feet_boot' },
  { id: 'folk_troll_elder', race: 'troll', sex: 'female', hair: '#3a4428', hairHi: '#6a7450', chest: 'chest_fur', legs: 'legs_leather', feet: 'feet_boot', weapon: 'weapon_staff' },
  { id: 'veyra', race: 'dark_elf', sex: 'female', hair: '#e8d0f0', hairHi: '#ffffff', beard: false, chest: 'chest_cloth', legs: 'legs_cloth', feet: 'feet_shoe' },
  { id: 'nyx', race: 'dark_elf', sex: 'female', hair: '#140818', hairHi: '#c080e0', beard: false, chest: 'chest_cloth', legs: 'legs_cloth', feet: 'feet_shoe', weapon: 'weapon_staff' },
  { id: 'quill', race: 'dark_elf', sex: 'male', hair: '#1a1020', hairHi: '#8060a0', beard: false, chest: 'chest_leather', legs: 'legs_leather', feet: 'feet_boot', weapon: 'weapon_blade' },
  { id: 'cala', race: 'dark_elf', sex: 'female', hair: '#c9a0e0', hairHi: '#ffd0f4', beard: false, chest: 'chest_plate', legs: 'legs_plate', feet: 'feet_boot', weapon: 'weapon_staff' },
  { id: 'whisper', race: 'dark_elf', sex: 'female', hair: '#2a1840', hairHi: '#a070d0', beard: false, chest: 'chest_cloth', legs: 'legs_cloth', feet: 'feet_shoe', weapon: 'weapon_staff' },
  { id: 'kael', race: 'dark_elf', sex: 'male', hair: '#100810', hairHi: '#604080', beard: false, chest: 'chest_chain', legs: 'legs_chain', feet: 'feet_boot', weapon: 'weapon_blade' },
  { id: 'vell', race: 'dark_elf', sex: 'male', hair: '#3a2850', hairHi: '#c090d0', beard: false, chest: 'chest_cloth', legs: 'legs_cloth', feet: 'feet_shoe' },
  { id: 'bog', race: 'troll', sex: 'male', hair: '#1c2414', chest: 'chest_leather', legs: 'legs_leather', feet: 'feet_boot', weapon: 'weapon_axe' },
  { id: 'yawk', race: 'troll', sex: 'female', hair: '#243018', hairHi: '#4a5830', chest: 'chest_leather', legs: 'legs_leather', feet: 'feet_boot', weapon: 'weapon_blade' },
  { id: 'gruk', race: 'troll', sex: 'male', hair: '#14180e', chest: 'chest_chain', legs: 'legs_chain', feet: 'feet_boot', weapon: 'weapon_axe' },
  { id: 'mudd', race: 'troll', sex: 'female', hair: '#2a3418', hairHi: '#5a6840', chest: 'chest_cloth', legs: 'legs_cloth', feet: 'feet_boot', weapon: 'weapon_staff' },
  { id: 'ragg', race: 'troll', sex: 'male', hair: '#1c140e', chest: 'chest_leather', legs: 'legs_leather', feet: 'feet_boot', weapon: 'weapon_axe' },
  { id: 'snik', race: 'troll', sex: 'male', hair: '#243020', chest: 'chest_leather', legs: 'legs_leather', feet: 'feet_boot', weapon: 'weapon_blade' },
  { id: 'gnat', race: 'troll', sex: 'female', hair: '#3a4428', hairHi: '#6a7458', chest: 'chest_cloth', legs: 'legs_cloth', feet: 'feet_boot' },
  { id: 'gul', race: 'troll', sex: 'male', hair: '#10140c', chest: 'chest_fur', legs: 'legs_leather', feet: 'feet_boot', weapon: 'weapon_axe' },
  { id: 'brann', race: 'dwarf', sex: 'male', hair: '#8a6840', beard: '#5c4020', chest: 'chest_leather', legs: 'legs_leather', feet: 'feet_boot', helm: 'helm_cap' },
  { id: 'folk_zasarizian_guard', race: 'zasarizian', sex: 'male', hair: '#c4923a', hairHi: '#f0c56a', beard: false, chest: 'chest_chain', legs: 'legs_chain', feet: 'feet_boot', weapon: 'weapon_axe' },
  { id: 'folk_zasarizian_folk', race: 'zasarizian', sex: 'female', hair: '#e0b060', hairHi: '#f6d898', beard: false, chest: 'chest_cloth', legs: 'legs_cloth', feet: 'feet_boot' },
  { id: 'folk_zasarizian_merchant', race: 'zasarizian', sex: 'male', hair: '#a87830', hairHi: '#e0b060', beard: false, chest: 'chest_leather', legs: 'legs_leather', feet: 'feet_boot' },
  { id: 'folk_zasarizian_elder', race: 'zasarizian', sex: 'female', hair: '#f0c56a', hairHi: '#fff0c8', beard: false, chest: 'chest_cloth', legs: 'legs_cloth', feet: 'feet_boot', weapon: 'weapon_staff' },
  { id: 'vessk', race: 'zasarizian', sex: 'male', hair: '#f0c56a', hairHi: '#fff0c8', beard: false, chest: 'chest_chain', legs: 'legs_chain', feet: 'feet_boot', weapon: 'weapon_axe' },
  { id: 'sszar', race: 'zasarizian', sex: 'male', hair: '#c4923a', hairHi: '#f0c56a', beard: false, chest: 'chest_chain', legs: 'legs_chain', feet: 'feet_boot', weapon: 'weapon_axe' },
  { id: 'rassk', race: 'zasarizian', sex: 'female', hair: '#a87830', hairHi: '#e0b060', beard: false, chest: 'chest_leather', legs: 'legs_leather', feet: 'feet_boot', weapon: 'weapon_axe' },
  { id: 'issha', race: 'zasarizian', sex: 'female', hair: '#f0c56a', hairHi: '#fff0c8', beard: false, chest: 'chest_cloth', legs: 'legs_cloth', feet: 'feet_boot', weapon: 'weapon_staff' },
  { id: 'caliss', race: 'zasarizian', sex: 'male', hair: '#e0b060', hairHi: '#f6d898', beard: false, chest: 'chest_plate', legs: 'legs_plate', feet: 'feet_boot', weapon: 'weapon_staff' },
  { id: 'syla', race: 'zasarizian', sex: 'female', hair: '#c4923a', hairHi: '#f0c56a', beard: false, chest: 'chest_leather', legs: 'legs_leather', feet: 'feet_boot', weapon: 'weapon_staff' },
  { id: 'kesh', race: 'zasarizian', sex: 'male', hair: '#a87830', hairHi: '#e0b060', beard: false, chest: 'chest_cloth', legs: 'legs_cloth', feet: 'feet_boot' },
  { id: 'skarn', race: 'zasarizian', sex: 'male', hair: '#8a6828', hairHi: '#c4923a', beard: false, chest: 'chest_chain', legs: 'legs_chain', feet: 'feet_boot' },
  { id: 'isk', race: 'zasarizian', sex: 'female', hair: '#f0c56a', hairHi: '#fff0c8', beard: false, chest: 'chest_leather', legs: 'legs_leather', feet: 'feet_boot' },
  { id: 'brask', race: 'zasarizian', sex: 'male', hair: '#c4923a', hairHi: '#f0c56a', beard: false, chest: 'chest_cloth', legs: 'legs_cloth', feet: 'feet_boot' },
  { id: 'cinder', race: 'zasarizian', sex: 'female', hair: '#a87830', hairHi: '#e0b060', beard: false, chest: 'chest_leather', legs: 'legs_leather', feet: 'feet_boot' },
  { id: 'vel', race: 'zasarizian', sex: 'male', hair: '#f0c56a', hairHi: '#fff0c8', beard: false, chest: 'chest_cloth', legs: 'legs_cloth', feet: 'feet_boot', weapon: 'weapon_staff' },
  { id: 'nim', race: 'zasarizian', sex: 'female', hair: '#e0b060', hairHi: '#f6d898', beard: false, chest: 'chest_cloth', legs: 'legs_cloth', feet: 'feet_boot' },
];

function compositePerson(w, h, person, dir, pose) {
  const race = person.race ?? 'barbarian';
  const palette = {
    skin: person.skin ? hex(person.skin) : undefined,
    skinHi: person.skinHi ? hex(person.skinHi) : undefined,
    hair: hex(person.hair),
    hairHi: hex(person.hairHi ?? person.hair),
    beard: person.beard === false ? false : person.beard ? hex(person.beard) : undefined,
  };
  const base = paint(w, h, person.sex, dir === 'w' ? 'e' : dir, pose, 'body', palette, race);
  const layers = [person.legs, person.feet, person.chest, person.hands, person.helm, person.weapon].filter(Boolean);
  for (const part of layers) {
    const overlay = paint(w, h, person.sex, dir === 'w' ? 'e' : dir, pose, part, palette, race);
    blit(base, overlay, 0, 0);
  }
  if (person.mug && dir !== 'n') {
    const cx = 16;
    const y = 20;
    for (let yy = 0; yy < 4; yy++) for (let xx = 0; xx < 3; xx++) base.set(cx + xx, y + yy, hex('#e6c15a'));
    base.set(cx + 3, y + 1, hex('#f4f0e6'));
    base.set(cx + 1, y + 4, hex('#8d5a38'));
  }
  return dir === 'w' ? flip(base) : base;
}

export function buildPeopleArt() {
  const { w, h } = FIELD;
  const dirs = ['s', 'e', 'n', 'w'];
  const poses = ['idle0', 'idle1', 'walk0', 'walk1'];
  const cols = dirs.length * poses.length;
  const out = createImage(cols * w, PEOPLE.length * h);
  const rows = {};
  PEOPLE.forEach((person, row) => {
    rows[person.id] = row;
    let col = 0;
    for (const dir of dirs) {
      for (const pose of poses) {
        blit(out, compositePerson(w, h, person, dir, pose), col * w, row * h);
        col += 1;
      }
    }
  });
  return { sheet: out, meta: { frameW: w, frameH: h, dirs, poses, framesPerDir: poses.length, rows } };
}

export function buildHeroArt() {
  return { field: sheet('field'), portrait: sheet('portrait') };
}

export function paintFrame(w, h, sex, dir, pose, part, raceId) {
  return paint(w, h, sex, dir, pose, part, null, raceId);
}
