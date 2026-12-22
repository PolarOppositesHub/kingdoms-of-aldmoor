/**
 * Apply the walled-city visual pass to the maps already stored in the repo.
 * Does not redraw tiles or rebuild unrelated zones from the generators.
 */
import { readdirSync, readFileSync, writeFileSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { PNG } from 'pngjs';
import { CITIES, enlivenWalledCities } from './walled-city.mjs';

const root = join(dirname(fileURLToPath(import.meta.url)), '..');
const assetDir = join(root, 'src', 'assets');
const zoneDir = join(assetDir, 'zones');

function gridFrom(data, w, h) {
  const rows = [];
  for (let y = 0; y < h; y++) rows.push(data.slice(y * w, y * w + w));
  return rows;
}

function flatten(rows) {
  const out = [];
  for (const row of rows) for (const cell of row) out.push(cell);
  return out;
}

function readMap(file, id) {
  const raw = JSON.parse(readFileSync(file, 'utf8'));
  const layer = (name) => raw.layers.find((entry) => entry.name === name);
  const ground = layer('ground');
  const collision = layer('collision');
  const safe = layer('safe');
  const scenery = layer('scenery');
  const objects = (layer('objects')?.objects ?? []).map((obj) => {
    const props = Object.fromEntries((obj.properties ?? []).map((prop) => [prop.name, prop.value]));
    return {
      kind: obj.type || obj.class || '',
      name: obj.name,
      x: obj.x,
      y: obj.y,
      ...props,
    };
  });
  return {
    raw,
    map: {
      id,
      ground: gridFrom(ground.data, raw.width, raw.height),
      solid: gridFrom(collision.data, raw.width, raw.height),
      safe: gridFrom(safe.data, raw.width, raw.height),
      scenery: scenery?.data ? gridFrom(scenery.data, raw.width, raw.height) : null,
      objects,
    },
  };
}

function writeMap(file, packed) {
  const { raw, map } = packed;
  const layer = (name) => raw.layers.find((entry) => entry.name === name);
  layer('ground').data = flatten(map.ground);
  layer('collision').data = flatten(map.solid);
  layer('safe').data = flatten(map.safe);
  if (map.scenery && layer('scenery')) layer('scenery').data = flatten(map.scenery);
  let oid = raw.nextobjectid ?? 1;
  layer('objects').objects = map.objects.map((obj) => {
    const properties = [];
    if (obj.defId) properties.push({ name: 'defId', type: 'string', value: obj.defId });
    if (obj.sprite) properties.push({ name: 'sprite', type: 'string', value: obj.sprite });
    if (obj.text) properties.push({ name: 'text', type: 'string', value: obj.text });
    if (obj.toZone) properties.push({ name: 'toZone', type: 'string', value: obj.toZone });
    if (obj.toX !== undefined) properties.push({ name: 'toX', type: 'float', value: obj.toX });
    if (obj.toY !== undefined) properties.push({ name: 'toY', type: 'float', value: obj.toY });
    if (obj.ambient) properties.push({ name: 'ambient', type: 'bool', value: true });
    return {
      id: oid++,
      name: obj.name,
      type: obj.kind,
      x: obj.x,
      y: obj.y,
      width: 0,
      height: 0,
      rotation: 0,
      visible: true,
      point: true,
      properties,
    };
  });
  raw.nextobjectid = oid;
  writeFileSync(file, JSON.stringify(raw));
}

function patchTileset(file, image) {
  const raw = JSON.parse(readFileSync(file, 'utf8'));
  const tileset = raw.tilesets?.[0];
  if (!tileset) return;
  tileset.imageheight = image.height;
  tileset.imagewidth = image.width;
  tileset.tilecount = Math.floor(((image.width - 2) / 18) ) * Math.ceil(288 / 8);
  // Keep the authored tile count in step with the grown sheet: 8 columns, 16px tiles, 1px margin, 2px spacing.
  const cols = 8;
  const rows = Math.round((image.height - 2 + 2) / 18);
  tileset.tilecount = cols * rows;
  tileset.columns = cols;
  writeFileSync(file, JSON.stringify(raw));
}

const tiles = PNG.sync.read(readFileSync(join(assetDir, 'tiles.png')));
const files = [
  ['hoffender', join(assetDir, 'hoffender.tmj')],
  ...readdirSync(zoneDir).filter((name) => name.endsWith('.tmj')).map((name) => [name.replace(/\.tmj$/, ''), join(zoneDir, name)]),
];

const packed = files.map(([id, file]) => ({ file, ...readMap(file, id) }));
enlivenWalledCities(packed.map((entry) => entry.map));
for (const entry of packed) {
  const city = [
    'hoffender', 'thornhaven', 'valdoria', 'eldenmoor', 'brightforge', 'wyrmrest', 'ironhollow', 'canipure',
    'grokthul', 'grokthul_peaks', 'ashdeep', 'veilspire', 'bramblebrook', 'saltmere', 'badlands',
    'elden_outskirts', 'mistwood', 'ashen_fields', 'kharn_dolum', 'dark_lands', 'illindral', 'gloomreach',
    'zasar', 'sunder_landing', 'morzul', 'ashfall', 'scalded', 'spires', 'frostfang', 'dread_march',
  ].includes(entry.map.id);
  if (city) writeMap(entry.file, entry);
  else patchTileset(entry.file, tiles);
}
for (const entry of packed) patchTileset(entry.file, tiles);

const chartPath = join(assetDir, 'chart-bounds.json');
const charts = JSON.parse(readFileSync(chartPath, 'utf8'));
const townChart = {
  hoffender: 'hoffender',
  thornhaven: 'graymoor',
  valdoria: 'blackpine',
  eldenmoor: 'eldenmoor',
  brightforge: 'brightforge',
  wyrmrest: 'wyrmrest',
  ironhollow: 'ironhollow',
  canipure: 'canipure',
  grokthul: 'grokthul',
  grokthul_peaks: 'grokthul_peaks',
  ashdeep: 'ashdeep',
  veilspire: 'veilspire',
  bramblebrook: 'bramblebrook',
  saltmere: 'saltmere',
  badlands: 'zorvath_watch',
  elden_outskirts: 'waystation',
  mistwood: 'mistwood',
  ashen_fields: 'ashen_fields',
  kharn_dolum: 'broken_hold',
  dark_lands: 'dark_lands',
  illindral: 'illindral',
  gloomreach: 'rotmaw',
  zasar: 'zasar',
  sunder_landing: 'sunder_fort',
  morzul: 'morzul_camp',
  ashfall: 'emberwatch',
  scalded: 'thanes_rest',
  spires: 'spires',
  frostfang: 'hearthpass',
  dread_march: 'cinder_rest',
};
for (const [zone, chartId] of Object.entries(townChart)) {
  const packedMap = packed.find((entry) => entry.map.id === zone);
  const chart = charts[chartId];
  if (!packedMap || !chart) continue;
  const { ground } = packedMap.map;
  const spec = CITIES.find((entry) => entry.zone === zone);
  // Thornhaven keeps Graymoor and the castle apart. The Graymoor chart must not swallow castle walls.
  const boxes = zone === 'thornhaven' ? [spec?.boxes[0]].filter(Boolean) : (spec?.boxes ?? []);
  let minX = chart.x;
  let minY = chart.y;
  let maxX = chart.x + chart.w - 1;
  let maxY = chart.y + chart.h - 1;
  for (let y = 0; y < ground.length; y++) {
    for (let x = 0; x < ground[0].length; x++) {
      const tile = ground[y][x];
      if (tile < 250 || tile > 405) continue;
      const nearHold = boxes.some(([x0, y0, x1, y1]) => x >= x0 - 28 && y >= y0 - 28 && x <= x1 + 28 && y <= y1 + 28);
      if (!nearHold) continue;
      if (zone === 'thornhaven') {
        const castle = [30, 108, 78, 168];
        const grayDist = Math.max(0, 88 - x, x - 184, 16 - y, y - 92);
        const castleDist = Math.max(0, castle[0] - x, x - castle[2], castle[1] - y, y - castle[3]);
        if (castleDist < grayDist) continue;
      }
      minX = Math.min(minX, x - 3);
      minY = Math.min(minY, y - 3);
      maxX = Math.max(maxX, x + 3);
      maxY = Math.max(maxY, y + 3);
    }
  }
  chart.x = Math.max(0, minX);
  chart.y = Math.max(0, minY);
  chart.w = Math.min(ground[0].length - chart.x, maxX - chart.x + 1);
  chart.h = Math.min(ground.length - chart.y, maxY - chart.y + 1);
}
writeFileSync(chartPath, `${JSON.stringify(charts, null, 2)}\n`);
console.log(`patched tileset ${tiles.width}x${tiles.height} on ${packed.length} maps`);
