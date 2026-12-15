/**
 * Original gnoll for Kingdoms of Aldmoor.
 * A hyena-headed humanoid in the 16×24 actor style (same grid as kobold and bandit).
 * Mobs on this sheet have two frames per facing: idle, then a walk step.
 * Attack is a lunge and death is the same body fading. Those are not extra frames.
 *
 * East faces right. The snout and the club lead on the right. The mane trails on the left.
 * West is that east frame flipped, so the club leads on the left.
 * South and north are drawn, not mirrored.
 *
 * Run: node tools/gnoll-art.mjs
 * Packs one row onto the existing actor sheets. It does not regenerate any other frame.
 */
import { readFileSync, writeFileSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath, pathToFileURL } from 'node:url';
import { PNG } from 'pngjs';
import { blit, createImage, fromRows, hex, scale, writePng } from './pixel.mjs';

const root = join(dirname(fileURLToPath(import.meta.url)), '..');

const PAL = {
  '.': null,
  K: hex('#1c1418'),
  a: hex('#3a241c'),
  f: hex('#c49464'),
  n: hex('#a86e4c'),
  d: hex('#4a301f'),
  F: hex('#7a4e32'),
  u: hex('#efe8dc'),
  w: hex('#efe8dc'),
  E: hex('#e2a03a'),
  W: hex('#f4f7fb'),
  R: hex('#9a3034'),
  r: hex('#d2554c'),
  o: hex('#8d5a38'),
  L: hex('#d09a62'),
  B: hex('#241c1e'),
};

function sprite(lines) {
  return fromRows(lines, PAL, 16);
}

/** Idle, then the walk step. East faces right: snout and club lead. */
const GNOLL_S = sprite([
  '................',
  '...KK......KK...',
  '..KffK....KffK..',
  '..KffKKKKKKffK..',
  '..KdEKWnnWKEdK..',
  '...KnnnnnnnnK...',
  '....KnndddnnK...',
  '.....KnuuunK....',
  '......KuaaK.....',
  '...KKddddddKK...',
  '..KdRnnnnnnRdK..',
  '..KRnnFnFnFnnRK.',
  '.KoKKnnnnnnKKK..',
  '.LoKKKnnnnKKK...',
  '.ooK..KKKKKK....',
  '..K...KdK..KdK..',
  '......KddKKddK..',
  '.....KdK....KdK.',
  '......K......K..',
  '.....B......B...',
  '................',
  '................',
  '................',
  '................',
]);

const GNOLL_S2 = sprite([
  '................',
  '...KK......KK...',
  '..KffK....KffK..',
  '..KffKKKKKKffK..',
  '..KdEKWnnWKEdK..',
  '...KnnnnnnnnK...',
  '....KnndddnnK...',
  '.....KnuuunK....',
  '......KuaaK.....',
  '...KKddddddKK...',
  '..KdRnnnnnnRdK..',
  '..KRnnFnFnFnnRK.',
  '.oKKKnnnnnnKK...',
  'LoKK.KnnnnK.....',
  'ooK...KKKKK.....',
  '.K...KddKKKddK..',
  '.....KdK....KdK.',
  '....KdK......KdK',
  '....K..........K',
  '...B..........B.',
  '................',
  '................',
  '................',
  '................',
]);

const GNOLL_E = sprite([
  '................',
  '......KK........',
  '.....KffK.......',
  '....KdffKK......',
  '...KddfEEK......',
  '...KdnnnnnK.....',
  '....KnnnuuKK....',
  '.....KnwwaKK....',
  '......KddKK.....',
  '.....KRnnnK.....',
  '....KRRnnnKK....',
  '...K.RnnnnKKoK..',
  '..KK.KnnnKKoooK.',
  '.....KnnnK.LoK..',
  '......KKKK..KK..',
  '.....KdddK......',
  '....KdddKK......',
  '...KddKK........',
  '..KddK..........',
  '...KKK..........',
  '....B...........',
  '................',
  '................',
  '................',
]);

const GNOLL_E2 = sprite([
  '................',
  '......KK........',
  '.....KffK.......',
  '....KdffKK......',
  '...KddfEEK......',
  '...KdnnnnnK.....',
  '....KnnnuuKK....',
  '.....KnwwaKK....',
  '......KddKK.....',
  '.....KRnnnK..oK.',
  '....KRRnnnKoooK.',
  '...K.RnnnnK.LoK.',
  '..KK.KnnnKK..KK.',
  '.....KnnnK......',
  '......KKKK......',
  '....KdddK.......',
  '...KdddKK.......',
  '..KddK..K.......',
  '.KddK...K.......',
  '..KK............',
  '.B.....B........',
  '................',
  '................',
  '................',
]);

const GNOLL_N = sprite([
  '................',
  '...KK......KK...',
  '..KddK....KddK..',
  '..KddddddddddK..',
  '..KddddddddddK..',
  '...KddddddddK...',
  '....KddddddK....',
  '.....KKKKKK.....',
  '...KKddddddKK...',
  '..KddddddddddK..',
  '..KddddddddddK..',
  '...KRFddFRKdK...',
  '....KddddddK.oK.',
  '.....KKKKK.oooK.',
  '....KddKddK.LoK.',
  '...KddK..KddKK..',
  '..KddK....KddK..',
  '..KdK......KdK..',
  '...K........K...',
  '..B..........B..',
  '................',
  '................',
  '................',
  '................',
]);

const GNOLL_N2 = sprite([
  '................',
  '...KK......KK...',
  '..KddK....KddK..',
  '..KddddddddddK..',
  '..KddddddddddK..',
  '...KddddddddK...',
  '....KddddddK....',
  '.....KKKKKK.....',
  '...KKddddddKK...',
  '..KddddddddddK..',
  '..KddddddddddK..',
  '...KRFddFRKdK...',
  '....KdddddK..oK.',
  '.....KKKK..oooK.',
  '...KddKKdK..LoK.',
  '..KddK...KddK...',
  '.KddK.....KddK..',
  '.KdK.......KdK..',
  '..K.........K...',
  '.B...........B..',
  '................',
  '................',
  '................',
  '................',
]);

/** South, east, and north. West is the east frame flipped by the packer. */
export function gnollPoses() {
  return {
    s: [GNOLL_S, GNOLL_S2],
    e: [GNOLL_E, GNOLL_E2],
    n: [GNOLL_N, GNOLL_N2],
  };
}

const FW = 16;
const FH = 24;
const DIRS = 4;
const FRAMES = 2;

function samePixels(left, right, count) {
  for (let i = 0; i < count; i++) {
    if (left[i] !== right[i]) return false;
  }
  return true;
}

function paintSwimFrame(src, frameX, frameY, stroke) {
  const line = 15;
  const bob = stroke === 0 ? 0 : 1;
  const shift = stroke === 0 ? -1 : 1;
  const deep = [26, 77, 102, 255];
  const hi = [126, 200, 232, 255];
  const edge = [20, 63, 84, 255];
  const marks = [];
  const img = createImage(FW, FH);
  const sample = (lx, ly) => {
    if (lx < 0 || ly < 0 || lx >= FW || ly >= FH) return [0, 0, 0, 0];
    const i = ((frameY + ly) * src.width + (frameX + lx)) * 4;
    return [src.data[i], src.data[i + 1], src.data[i + 2], src.data[i + 3]];
  };
  for (let y = 0; y < FH; y++) {
    for (let x = 0; x < FW; x++) {
      const srcY = y + bob;
      let srcX = x;
      if (y < line - 1) srcX = x - shift;
      const c = sample(srcX, srcY);
      if (y >= line || c[3] === 0) continue;
      img.set(x, y, c);
      marks.push(x);
    }
  }
  if (!marks.length) return img;
  const min = Math.max(0, Math.min(...marks) - 1);
  const max = Math.min(FW - 1, Math.max(...marks) + 1);
  for (let x = min; x <= max; x++) {
    img.set(x, line - 1, hi);
    img.set(x, line, deep);
  }
  img.set(min, line, edge);
  img.set(max, line, edge);
  return img;
}

function checker(w, h, cell) {
  const img = createImage(w, h);
  const a = hex('#2a2428');
  const b = hex('#3a3438');
  for (let y = 0; y < h; y++) {
    for (let x = 0; x < w; x++) img.set(x, y, ((Math.floor(x / cell) + Math.floor(y / cell)) % 2 === 0 ? a : b));
  }
  return img;
}

async function pack() {
  const poses = gnollPoses();
  const rowImg = createImage(FW * DIRS * FRAMES, FH);
  const order = [
    [poses.s[0], false],
    [poses.s[1], false],
    [poses.e[0], false],
    [poses.e[1], false],
    [poses.n[0], false],
    [poses.n[1], false],
    [poses.e[0], true],
    [poses.e[1], true],
  ];
  order.forEach(([img, flip], index) => {
    blit(rowImg, img, index * FW, 0, { flipX: flip });
  });

  const actorsPath = join(root, 'src/assets/actors.png');
  const swimPath = join(root, 'src/assets/actors-swim.png');
  const atlasPath = join(root, 'src/assets/atlas.json');
  const actors = PNG.sync.read(readFileSync(actorsPath));
  const swim = PNG.sync.read(readFileSync(swimPath));
  const atlas = JSON.parse(readFileSync(atlasPath, 'utf8'));
  const rows = atlas.actors.rows;
  if (actors.width !== FW * DIRS * FRAMES) throw new Error(`actors.png width ${actors.width} is not ${FW * DIRS * FRAMES}`);
  if (swim.width !== actors.width || swim.height !== actors.height) {
    throw new Error(`actors-swim ${swim.width}x${swim.height} does not match actors ${actors.width}x${actors.height}`);
  }
  const currentRows = actors.height / FH;
  if (!Number.isInteger(currentRows)) throw new Error('actors.png height is not a whole number of frames');

  let rowIndex = rows.gnoll;
  let baseHeight = actors.height;
  if (rowIndex === undefined) {
    if (rows.rat !== currentRows - 1) throw new Error('refusing to append: rat is not the last actor row');
    rowIndex = currentRows;
    baseHeight = actors.height;
  } else {
    if (rowIndex !== currentRows - 1) throw new Error(`gnoll row ${rowIndex} is not the last row of a ${currentRows}-row sheet`);
    baseHeight = rowIndex * FH;
  }

  const next = new PNG({ width: actors.width, height: (rowIndex + 1) * FH });
  next.data.set(actors.data.subarray(0, baseHeight * actors.width * 4));
  if (!samePixels(next.data, actors.data, baseHeight * actors.width * 4)) {
    throw new Error('copy of the existing actor frames did not match');
  }
  for (let y = 0; y < FH; y++) {
    for (let x = 0; x < rowImg.w; x++) {
      const c = rowImg.get(x, y);
      const i = ((baseHeight + y) * next.width + x) * 4;
      if (!c || c[3] === 0) {
        next.data[i] = 0;
        next.data[i + 1] = 0;
        next.data[i + 2] = 0;
        next.data[i + 3] = 0;
        continue;
      }
      next.data[i] = c[0];
      next.data[i + 1] = c[1];
      next.data[i + 2] = c[2];
      next.data[i + 3] = c[3];
    }
  }
  if (!samePixels(next.data, actors.data, baseHeight * actors.width * 4)) {
    throw new Error('existing actor frames changed while the gnoll row was painted');
  }

  const nextSwim = new PNG({ width: swim.width, height: next.height });
  nextSwim.data.set(swim.data.subarray(0, baseHeight * swim.width * 4));
  if (!samePixels(nextSwim.data, swim.data, baseHeight * swim.width * 4)) {
    throw new Error('copy of the existing swim frames did not match');
  }
  for (let col = 0; col < DIRS * FRAMES; col++) {
    const painted = paintSwimFrame(next, col * FW, baseHeight, col % 2);
    blitPng(nextSwim, painted, col * FW, baseHeight);
  }
  if (!samePixels(nextSwim.data, swim.data, baseHeight * swim.width * 4)) {
    throw new Error('existing swim frames changed while the gnoll row was painted');
  }

  rows.gnoll = rowIndex;
  writeFileSync(actorsPath, PNG.sync.write(next));
  writeFileSync(swimPath, PNG.sync.write(nextSwim));
  writeFileSync(atlasPath, `${JSON.stringify(atlas, null, 2)}\n`);
  const writtenActors = PNG.sync.read(readFileSync(actorsPath));
  const writtenSwim = PNG.sync.read(readFileSync(swimPath));
  const kept = baseHeight * actors.width * 4;
  if (!samePixels(writtenActors.data, actors.data, kept)) throw new Error('actors.png old frames changed on disk');
  if (!samePixels(writtenSwim.data, swim.data, kept)) throw new Error('actors-swim.png old frames changed on disk');

  const big = 6;
  const gap = 12;
  const cell = FW * big;
  const page = checker(cell * DIRS * FRAMES, FH + gap + FH * big, 8);
  for (let i = 0; i < DIRS * FRAMES; i++) {
    const frame = createImage(FW, FH);
    for (let y = 0; y < FH; y++) {
      for (let x = 0; x < FW; x++) frame.set(x, y, rowImg.get(i * FW + x, y));
    }
    const ox = i * cell + Math.floor((cell - FW) / 2);
    blit(page, frame, ox, 0);
    blit(page, scale(frame, big), i * cell, FH + gap);
  }
  await writePng('/tmp/gnoll-contact.png', page);
  console.log(`gnoll row ${rowIndex} on actors ${next.width}x${next.height}; earlier rows unchanged`);
}

function blitPng(dst, src, dx, dy) {
  for (let y = 0; y < src.h; y++) {
    for (let x = 0; x < src.w; x++) {
      const c = src.get(x, y);
      if (!c || c[3] === 0) continue;
      const i = ((dy + y) * dst.width + (dx + x)) * 4;
      dst.data[i] = c[0];
      dst.data[i + 1] = c[1];
      dst.data[i + 2] = c[2];
      dst.data[i + 3] = c[3];
    }
  }
}

const isMain = process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href;
if (isMain) {
  pack().catch((err) => {
    console.error(err);
    process.exit(1);
  });
}
