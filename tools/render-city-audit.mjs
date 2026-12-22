import { readFileSync, mkdirSync, writeFileSync } from 'node:fs';
import { PNG } from 'pngjs';

const root = '/agent/repos/kingdoms-of-aldmoor';
const sheet = PNG.sync.read(readFileSync(`${root}/src/assets/tiles.png`));
const propsSheet = PNG.sync.read(readFileSync(`${root}/src/assets/props.png`));
const atlas = JSON.parse(readFileSync(`${root}/src/assets/atlas.json`, 'utf8'));
const COLS = 8, TILE = 16, MARGIN = 1, SPACING = 2;
const SCENERY_FRAMES = ['', 'pine_snow', 'pine_snow_b', 'pine_dark', 'pine_dark_b', 'tree_green', 'tree_green_b', 'rock', 'rock_small', 'rock_coast', 'bush', 'bush_green', 'bush_dark'];

function blitProp(out, frame, footX, footY, scale) {
  if (!frame) return;
  const dx = Math.round(footX - frame.anchorX * scale);
  const dy = Math.round(footY - frame.anchorY * scale);
  for (let y = 0; y < frame.h; y++) {
    for (let x = 0; x < frame.w; x++) {
      const si = ((frame.y + y) * propsSheet.width + (frame.x + x)) * 4;
      if (!propsSheet.data[si + 3]) continue;
      for (let oy = 0; oy < scale; oy++) {
        for (let ox = 0; ox < scale; ox++) {
          const px = dx + x * scale + ox;
          const py = dy + y * scale + oy;
          if (px < 0 || py < 0 || px >= out.width || py >= out.height) continue;
          const di = (py * out.width + px) * 4;
          out.data[di] = propsSheet.data[si];
          out.data[di + 1] = propsSheet.data[si + 1];
          out.data[di + 2] = propsSheet.data[si + 2];
          out.data[di + 3] = 255;
        }
      }
    }
  }
}

function tileOrigin(id) {
  const index = id - 1;
  const col = index % COLS;
  const row = Math.floor(index / COLS);
  return {
    x: MARGIN + col * (TILE + SPACING),
    y: MARGIN + row * (TILE + SPACING),
  };
}

function blitTile(out, id, dx, dy, scale) {
  if (!id) return;
  const { x: sx, y: sy } = tileOrigin(id);
  for (let y = 0; y < TILE; y++) {
    for (let x = 0; x < TILE; x++) {
      const si = ((sy + y) * sheet.width + (sx + x)) * 4;
      const a = sheet.data[si + 3];
      if (!a) continue;
      for (let oy = 0; oy < scale; oy++) {
        for (let ox = 0; ox < scale; ox++) {
          const px = dx + x * scale + ox;
          const py = dy + y * scale + oy;
          if (px < 0 || py < 0 || px >= out.width || py >= out.height) continue;
          const di = (py * out.width + px) * 4;
          out.data[di] = sheet.data[si];
          out.data[di + 1] = sheet.data[si + 1];
          out.data[di + 2] = sheet.data[si + 2];
          out.data[di + 3] = 255;
        }
      }
    }
  }
}

const cities = [
  ['hoffender', 'src/assets/hoffender.tmj', 84, 114, 77, 77],
  ['graymoor', 'src/assets/zones/thornhaven.tmj', 82, 10, 109, 89],
  ['thornhaven-castle', 'src/assets/zones/thornhaven.tmj', 24, 102, 62, 74],
  ['blackpine', 'src/assets/zones/valdoria.tmj', 144, 72, 83, 103],
  ['eldenmoor', 'src/assets/zones/eldenmoor.tmj', 58, 150, 142, 103],
  ['brightforge', 'src/assets/zones/brightforge.tmj', 74, 30, 110, 90],
  ['wyrmrest', 'src/assets/zones/wyrmrest.tmj', 64, 64, 130, 134],
  ['ironhollow', 'src/assets/zones/ironhollow.tmj', 90, 50, 94, 98],
  ['canipure', 'src/assets/zones/canipure.tmj', 142, 72, 80, 104],
  ['grokthul', 'src/assets/zones/grokthul.tmj', 74, 30, 110, 90],
  ['grokthul-peaks', 'src/assets/zones/grokthul_peaks.tmj', 90, 150, 86, 72],
  ['ashdeep', 'src/assets/zones/ashdeep.tmj', 74, 30, 109, 97],
  ['veilspire', 'src/assets/zones/veilspire.tmj', 82, 34, 93, 85],
  ['bramblebrook', 'src/assets/zones/bramblebrook.tmj', 90, 50, 85, 81],
  ['saltmere', 'src/assets/zones/saltmere.tmj', 74, 30, 109, 89],
  ['zorvath', 'src/assets/zones/badlands.tmj', 82, 22, 93, 81],
  ['waystation', 'src/assets/zones/elden_outskirts.tmj', 90, 182, 77, 61],
  ['mistwood', 'src/assets/zones/mistwood.tmj', 18, 194, 78, 54],
  ['ashen', 'src/assets/zones/ashen_fields.tmj', 10, 90, 70, 78],
  ['broken-hold', 'src/assets/zones/kharn_dolum.tmj', 90, 170, 77, 73],
  ['dark-lands', 'src/assets/zones/dark_lands.tmj', 90, 182, 78, 66],
  ['illindral', 'src/assets/zones/illindral.tmj', 42, 150, 165, 97],
  ['rotmaw', 'src/assets/zones/gloomreach.tmj', 22, 82, 93, 93],
  ['zasar', 'src/assets/zones/zasar.tmj', 66, 162, 125, 81],
  ['sunder', 'src/assets/zones/sunder_landing.tmj', 82, 106, 101, 77],
  ['morzul', 'src/assets/zones/morzul.tmj', 66, 178, 125, 69],
  ['ashfall', 'src/assets/zones/ashfall.tmj', 94, 182, 70, 62],
  ['scalded', 'src/assets/zones/scalded.tmj', 90, 170, 86, 66],
  ['spires', 'src/assets/zones/spires.tmj', 90, 192, 78, 62],
  ['frostfang', 'src/assets/zones/frostfang.tmj', 94, 168, 64, 64],
  ['dread', 'src/assets/zones/dread_march.tmj', 90, 34, 77, 61],
];

mkdirSync('/tmp/city-audit', { recursive: true });
const scale = 2;
for (const [name, file, hintX, hintY, hintW, hintH] of cities) {
  const raw = JSON.parse(readFileSync(`${root}/${file}`, 'utf8'));
  const ground = raw.layers.find((l) => l.name === 'ground').data;
  const scenery = raw.layers.find((l) => l.name === 'scenery')?.data;
  const objects = raw.layers.find((l) => l.name === 'objects')?.objects ?? [];
  let minX = hintX;
  let minY = hintY;
  let maxX = hintX + hintW - 1;
  let maxY = hintY + hintH - 1;
  for (let y = Math.max(0, hintY - 28); y < Math.min(raw.height, hintY + hintH + 28); y++) {
    for (let x = Math.max(0, hintX - 28); x < Math.min(raw.width, hintX + hintW + 28); x++) {
      const tile = ground[y * raw.width + x];
      if (tile < 250 || tile > 405) continue;
      minX = Math.min(minX, x);
      minY = Math.min(minY, y);
      maxX = Math.max(maxX, x);
      maxY = Math.max(maxY, y);
    }
  }
  const x0 = Math.max(0, minX - 4);
  const y0 = Math.max(0, minY - 4);
  const w = Math.min(raw.width - x0, maxX - x0 + 5);
  const h = Math.min(raw.height - y0, maxY - y0 + 5);
  const out = new PNG({ width: w * TILE * scale, height: h * TILE * scale });
  out.data.fill(20);
  for (let y = 0; y < h; y++) {
    for (let x = 0; x < w; x++) {
      const gx = x0 + x;
      const gy = y0 + y;
      if (gx < 0 || gy < 0 || gx >= raw.width || gy >= raw.height) continue;
      const i = gy * raw.width + gx;
      blitTile(out, ground[i], x * TILE * scale, y * TILE * scale, scale);
    }
  }
  for (let y = 0; y < h; y++) {
    for (let x = 0; x < w; x++) {
      const gx = x0 + x;
      const gy = y0 + y;
      if (gx < 0 || gy < 0 || gx >= raw.width || gy >= raw.height) continue;
      const kind = scenery?.[gy * raw.width + gx];
      const frame = kind ? atlas.props[SCENERY_FRAMES[kind]] : null;
      if (!frame) continue;
      blitProp(out, frame, x * TILE * scale + 8 * scale, y * TILE * scale + 14 * scale, scale);
    }
  }
  for (const obj of objects) {
    if ((obj.type || obj.class) !== 'prop') continue;
    const sprite = (obj.properties ?? []).find((prop) => prop.name === 'sprite')?.value || obj.name;
    const frame = atlas.props[sprite];
    if (!frame) continue;
    const tx = obj.x / TILE - x0;
    const ty = obj.y / TILE - y0;
    const dx = Math.round(tx * TILE * scale - frame.anchorX * scale);
    const dy = Math.round(ty * TILE * scale - frame.anchorY * scale);
    for (let y = 0; y < frame.h; y++) {
      for (let x = 0; x < frame.w; x++) {
        const si = ((frame.y + y) * propsSheet.width + (frame.x + x)) * 4;
        if (!propsSheet.data[si + 3]) continue;
        for (let oy = 0; oy < scale; oy++) {
          for (let ox = 0; ox < scale; ox++) {
            const px = dx + x * scale + ox;
            const py = dy + y * scale + oy;
            if (px < 0 || py < 0 || px >= out.width || py >= out.height) continue;
            const di = (py * out.width + px) * 4;
            out.data[di] = propsSheet.data[si];
            out.data[di + 1] = propsSheet.data[si + 1];
            out.data[di + 2] = propsSheet.data[si + 2];
            out.data[di + 3] = 255;
          }
        }
      }
    }
  }
  const path = `/tmp/city-audit/${name}.png`;
  writeFileSync(path, PNG.sync.write(out));
  console.log(path, out.width, out.height);
}

function drumSheet(startId, path) {
  const drum = new PNG({ width: 48 * 4, height: 48 * 4 });
  drum.data.fill(30);
  for (let row = 0; row < 3; row++) {
    for (let col = 0; col < 3; col++) {
      blitTile(drum, startId + row * 3 + col, col * 16 * 4, row * 16 * 4, 4);
    }
  }
  writeFileSync(path, PNG.sync.write(drum));
}
drumSheet(289, '/tmp/city-audit/barb-drum.png');
drumSheet(298, '/tmp/city-audit/human-drum.png');
drumSheet(307, '/tmp/city-audit/elf-drum.png');
drumSheet(325, '/tmp/city-audit/dwarf-drum.png');
console.log('drum');
