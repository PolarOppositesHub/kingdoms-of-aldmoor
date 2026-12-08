/**
 * Re-seats the Saltmere -> Valdoria arrival after the coastline pass.
 * The curved Valdoria shore left the old landing (tile 253,152) in a bay with
 * no open ground to walk west into. Tile 247,154 is dry land, clear of every
 * door, and a held west key carries a traveler inland without zoning back.
 * Idempotent. Run from the repo root: node tools/fix-saltmere-crossing.mjs
 */
import { readFileSync, writeFileSync } from 'node:fs';

const FILE = 'src/assets/zones/saltmere.tmj';
const LAND_X = 247 * 16 + 8;
const LAND_Y = 154 * 16 + 14;

const raw = readFileSync(FILE, 'utf8');
const map = JSON.parse(raw);
let hit = 0;
for (const layer of map.layers) {
  if (layer.type !== 'objectgroup') continue;
  for (const obj of layer.objects) {
    if (obj.name !== 'To Valdoria') continue;
    const prop = (name) => obj.properties.find((p) => p.name === name);
    if (prop('toZone')?.value !== 'valdoria') continue;
    prop('toX').value = LAND_X;
    prop('toY').value = LAND_Y;
    hit++;
  }
}
if (hit !== 1) throw new Error(`expected one Saltmere To Valdoria door, found ${hit}`);
writeFileSync(FILE, JSON.stringify(map));
console.log(`saltmere To Valdoria arrival -> ${LAND_X},${LAND_Y}`);
