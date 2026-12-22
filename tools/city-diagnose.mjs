import { readFileSync, mkdirSync, writeFileSync } from 'node:fs';
import { PNG } from 'pngjs';

const root = '/agent/repos/kingdoms-of-aldmoor';
const sheet = PNG.sync.read(readFileSync(`${root}/src/assets/tiles.png`));
const propsSheet = PNG.sync.read(readFileSync(`${root}/src/assets/props.png`));
const atlas = JSON.parse(readFileSync(`${root}/src/assets/atlas.json`, 'utf8'));
const COLS = 8, TILE = 16, MARGIN = 1, SPACING = 2;
const SNOW = new Set([1, 2, 3, 6, 49, 54, 55, 63]);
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
  return {
    x: MARGIN + (index % COLS) * (TILE + SPACING),
    y: MARGIN + Math.floor(index / COLS) * (TILE + SPACING),
  };
}

function blitTile(out, id, dx, dy, scale) {
  if (!id) return;
  const { x: sx, y: sy } = tileOrigin(id);
  for (let y = 0; y < TILE; y++) {
    for (let x = 0; x < TILE; x++) {
      const si = ((sy + y) * sheet.width + (sx + x)) * 4;
      if (!sheet.data[si + 3]) continue;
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
  ['hoffender', 'src/assets/hoffender.tmj', 84, 114, 77, 77, 122, 119],
  ['graymoor', 'src/assets/zones/thornhaven.tmj', 82, 10, 109, 89, 136, 16],
  ['thornhaven-castle', 'src/assets/zones/thornhaven.tmj', 24, 102, 62, 74, 54, 108],
  ['blackpine', 'src/assets/zones/valdoria.tmj', 144, 72, 83, 103, 185, 78],
  ['eldenmoor', 'src/assets/zones/eldenmoor.tmj', 58, 150, 142, 103, 128, 156],
  ['brightforge', 'src/assets/zones/brightforge.tmj', 74, 30, 110, 90, 128, 36],
  ['wyrmrest', 'src/assets/zones/wyrmrest.tmj', 64, 64, 130, 134, 128, 70],
  ['ironhollow', 'src/assets/zones/ironhollow.tmj', 90, 50, 94, 98, 136, 56],
  ['canipure', 'src/assets/zones/canipure.tmj', 142, 72, 80, 104, 181, 78],
  ['grokthul', 'src/assets/zones/grokthul.tmj', 74, 30, 110, 90, 128, 36],
  ['grokthul-peaks', 'src/assets/zones/grokthul_peaks.tmj', 90, 150, 86, 72, 132, 156],
  ['ashdeep', 'src/assets/zones/ashdeep.tmj', 74, 30, 109, 97, 128, 36],
  ['veilspire', 'src/assets/zones/veilspire.tmj', 82, 34, 93, 85, 128, 40],
  ['bramblebrook', 'src/assets/zones/bramblebrook.tmj', 90, 50, 85, 81, 132, 56],
  ['saltmere', 'src/assets/zones/saltmere.tmj', 74, 30, 109, 89, 128, 36],
  ['zorvath', 'src/assets/zones/badlands.tmj', 82, 22, 93, 81, 128, 28],
  ['waystation', 'src/assets/zones/elden_outskirts.tmj', 90, 182, 77, 61, 128, 188],
  ['mistwood', 'src/assets/zones/mistwood.tmj', 18, 194, 78, 54, 56, 200],
  ['ashen', 'src/assets/zones/ashen_fields.tmj', 10, 90, 70, 78, 44, 96],
  ['broken-hold', 'src/assets/zones/kharn_dolum.tmj', 90, 170, 77, 73, 128, 176],
  ['dark-lands', 'src/assets/zones/dark_lands.tmj', 90, 182, 78, 66, 128, 188],
  ['illindral', 'src/assets/zones/illindral.tmj', 42, 150, 165, 97, 124, 156],
  ['rotmaw', 'src/assets/zones/gloomreach.tmj', 22, 82, 93, 93, 68, 88],
  ['zasar', 'src/assets/zones/zasar.tmj', 66, 162, 125, 81, 128, 168],
  ['sunder', 'src/assets/zones/sunder_landing.tmj', 82, 106, 101, 77, 132, 112],
  ['morzul', 'src/assets/zones/morzul.tmj', 66, 178, 125, 69, 128, 184],
  ['ashfall', 'src/assets/zones/ashfall.tmj', 94, 182, 70, 62, 128, 188],
  ['scalded', 'src/assets/zones/scalded.tmj', 90, 170, 86, 66, 132, 176],
  ['spires', 'src/assets/zones/spires.tmj', 90, 192, 78, 62, 128, 198],
  ['frostfang', 'src/assets/zones/frostfang.tmj', 94, 168, 64, 64, 125, 174],
  ['dread', 'src/assets/zones/dread_march.tmj', 90, 34, 77, 61, 128, 40],
];

mkdirSync('/tmp/city-close', { recursive: true });

function load(file) {
  const raw = JSON.parse(readFileSync(`${root}/${file}`, 'utf8'));
  return {
    raw,
    ground: raw.layers.find((l) => l.name === 'ground').data,
    scenery: raw.layers.find((l) => l.name === 'scenery')?.data,
    w: raw.width,
    h: raw.height,
  };
}

function crop(map, x0, y0, w, h, scale, path) {
  const out = new PNG({ width: w * TILE * scale, height: h * TILE * scale });
  out.data.fill(18);
  for (let y = 0; y < h; y++) {
    for (let x = 0; x < w; x++) {
      const gx = x0 + x;
      const gy = y0 + y;
      if (gx < 0 || gy < 0 || gx >= map.w || gy >= map.h) continue;
      const i = gy * map.w + gx;
      blitTile(out, map.ground[i], x * TILE * scale, y * TILE * scale, scale);
    }
  }
  for (let y = 0; y < h; y++) {
    for (let x = 0; x < w; x++) {
      const gx = x0 + x;
      const gy = y0 + y;
      if (gx < 0 || gy < 0 || gx >= map.w || gy >= map.h) continue;
      const kind = map.scenery?.[gy * map.w + gx];
      const frame = kind ? atlas.props[SCENERY_FRAMES[kind]] : null;
      if (!frame) continue;
      blitProp(out, frame, x * TILE * scale + 8 * scale, y * TILE * scale + 14 * scale, scale);
    }
  }
  const objects = map.raw.layers.find((l) => l.name === 'objects')?.objects ?? [];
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
  writeFileSync(path, PNG.sync.write(out));
}

const report = [];
for (const [name, file, hx, hy, hw, hh, gx, gy] of cities) {
  const map = load(file);
  let minX = hx, minY = hy, maxX = hx + hw - 1, maxY = hy + hh - 1;
  const walls = [];
  let oneByOne = 0;
  let drums = 0;
  let snowInside = 0;
  let farmInside = 0;
  let propsInside = 0;
  const objects = map.raw.layers.find((l) => l.name === 'objects')?.objects ?? [];
  for (const obj of objects) {
    if ((obj.type || obj.class) !== 'prop') continue;
    const tx = Math.floor(obj.x / 16);
    const ty = Math.floor(obj.y / 16);
    if (tx >= hx && tx <= hx + hw && ty >= hy && ty <= hy + hh) propsInside += 1;
  }
  for (let y = Math.max(0, hy - 28); y < Math.min(map.h, hy + hh + 28); y++) {
    for (let x = Math.max(0, hx - 28); x < Math.min(map.w, hx + hw + 28); x++) {
      const tile = map.ground[y * map.w + x];
      if (tile >= 250 && tile <= 405) {
        walls.push([x, y, tile]);
        minX = Math.min(minX, x);
        minY = Math.min(minY, y);
        maxX = Math.max(maxX, x);
        maxY = Math.max(maxY, y);
        if (tile >= 250 && tile <= 288 && (tile - 250) % 3 !== 0) oneByOne += 1;
        if (tile >= 289) drums += 1;
      }
      if (SNOW.has(tile) && x >= hx && x <= hx + hw && y >= hy && y <= hy + hh) snowInside += 1;
      if ((tile === 56 || tile === 50) && x >= hx && x <= hx + hw && y >= hy && y <= hy + hh) farmInside += 1;
    }
  }
  const xs = walls.map(([x]) => x);
  const ys = walls.map(([, y]) => y);
  const boxW = Math.max(...xs) - Math.min(...xs) + 1;
  const boxH = Math.max(...ys) - Math.min(...ys) + 1;
  const north = walls.filter(([, y]) => y === Math.min(...ys)).length;
  const south = walls.filter(([, y]) => y === Math.max(...ys)).length;
  const west = walls.filter(([x]) => x === Math.min(...xs)).length;
  const east = walls.filter(([x]) => x === Math.max(...xs)).length;
  const rim = north + south + west + east;
  const peri = boxW * 2 + boxH * 2 - 4;
  const wallSet = new Set(walls.map(([x, y]) => `${x},${y}`));
  let linked = 0;
  let isolated = 0;
  for (const [x, y] of walls) {
    const n = [[x + 1, y], [x - 1, y], [x, y + 1], [x, y - 1]].filter(([nx, ny]) => wallSet.has(`${nx},${ny}`)).length;
    if (n >= 1) linked += 1;
    if (n === 0) isolated += 1;
  }
  // longest straight run on any row/col
  let longest = 0;
  const byRow = new Map();
  const byCol = new Map();
  for (const [x, y] of walls) {
    if (!byRow.has(y)) byRow.set(y, []);
    if (!byCol.has(x)) byCol.set(x, []);
    byRow.get(y).push(x);
    byCol.get(x).push(y);
  }
  const run = (vals) => {
    vals.sort((a, b) => a - b);
    let best = 1, cur = 1;
    for (let i = 1; i < vals.length; i++) {
      if (vals[i] === vals[i - 1] + 1) cur += 1;
      else cur = 1;
      best = Math.max(best, cur);
    }
    return vals.length ? best : 0;
  };
  for (const vals of byRow.values()) longest = Math.max(longest, run(vals));
  for (const vals of byCol.values()) longest = Math.max(longest, run(vals));

  report.push({
    name,
    walls: walls.length,
    drums,
    oneByOne,
    snowInside,
    farmInside,
    propsInside,
    rimRatio: +(rim / peri).toFixed(2),
    longest,
    box: `${boxW}x${boxH}`,
    linked: +(linked / Math.max(1, walls.length)).toFixed(2),
    isolated,
  });

  crop(map, gx - 14, gy - 10, 28, 22, 3, `/tmp/city-close/${name}-gate.png`);
  crop(map, hx + Math.floor(hw / 2) - 12, hy + Math.floor(hh / 2) - 8, 24, 18, 3, `/tmp/city-close/${name}-street.png`);
}

console.table(report);
writeFileSync('/tmp/city-close/report.json', JSON.stringify(report, null, 2));
