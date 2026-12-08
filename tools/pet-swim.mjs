/**
 * Swim frames for every actors-sheet row, including pets.
 * Two frames per facing: a bob and a stroke, with the lower body replaced by a waterline.
 * The sheet uses the same grid as actors.png so frame indexes do not move.
 */
import { readFileSync, writeFileSync } from 'node:fs';
import { PNG } from 'pngjs';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';

const root = join(dirname(fileURLToPath(import.meta.url)), '..');
const srcPath = join(root, 'src/assets/actors.png');
const outPath = join(root, 'src/assets/actors-swim.png');
const fw = 16;
const fh = 24;
const line = 15;

const png = PNG.sync.read(readFileSync(srcPath));
const out = new PNG({ width: png.width, height: png.height });
const cols = png.width / fw;
const rows = png.height / fh;

function sample(frameX, frameY, lx, ly) {
  if (lx < 0 || ly < 0 || lx >= fw || ly >= fh) return [0, 0, 0, 0];
  const i = ((frameY + ly) * png.width + (frameX + lx)) * 4;
  return [png.data[i], png.data[i + 1], png.data[i + 2], png.data[i + 3]];
}

function put(x, y, c) {
  if (c[3] === 0 || x < 0 || y < 0 || x >= out.width || y >= out.height) return;
  const i = (y * out.width + x) * 4;
  out.data[i] = c[0];
  out.data[i + 1] = c[1];
  out.data[i + 2] = c[2];
  out.data[i + 3] = c[3];
}

const deep = [26, 77, 102, 255];
const hi = [126, 200, 232, 255];
const edge = [20, 63, 84, 255];

for (let row = 0; row < rows; row++) {
  for (let col = 0; col < cols; col++) {
    const frameX = col * fw;
    const frameY = row * fh;
    const stroke = col % 2;
    const bob = stroke === 0 ? 0 : 1;
    const shift = stroke === 0 ? -1 : 1;
    const marks = [];
    for (let y = 0; y < fh; y++) {
      for (let x = 0; x < fw; x++) {
        const srcY = y + bob;
        let srcX = x;
        if (y < line - 1) srcX = x - shift;
        const c = sample(frameX, frameY, srcX, srcY);
        if (y >= line || c[3] === 0) continue;
        put(frameX + x, frameY + y, c);
        marks.push(x);
      }
    }
    if (!marks.length) continue;
    const min = Math.max(0, Math.min(...marks) - 1);
    const max = Math.min(fw - 1, Math.max(...marks) + 1);
    for (let x = min; x <= max; x++) {
      put(frameX + x, frameY + line - 1, hi);
      put(frameX + x, frameY + line, deep);
    }
    put(frameX + min, frameY + line, edge);
    put(frameX + max, frameY + line, edge);
  }
}

writeFileSync(outPath, PNG.sync.write(out));
console.log(`actors-swim ${out.width}x${out.height} from ${cols}x${rows} frames`);
