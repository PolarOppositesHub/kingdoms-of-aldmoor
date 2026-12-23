/**
 * Place and region names for the HUD, charts, and journal.
 * Map geometry stays on v28. This only names what is already drawn.
 * A chart rectangle is a place. The smallest chart that contains the
 * hero wins, so a town inside a larger road keeps its own name.
 */

import bounds from '../assets/chart-bounds.json';

export interface ChartBox {
  zone: string;
  x: number;
  y: number;
  w: number;
  h: number;
}

export interface PlaceHit {
  place: string;
  zone: string;
  chartId: string | null;
}

const CHARTS = bounds as Record<string, ChartBox>;

/** Region named in the "Place - Zone" label. */
const REGION_BY_ZONE: Record<string, string> = {
  hoffender: 'Frostmere Wilds',
  barrow: 'Frostmere Wilds',
  blackice1: 'Frostmere Wilds',
  blackice2: 'Frostmere Wilds',
  blackice3: 'Frostmere Wilds',
  frostfang: 'Frostfang Reach',
  thornhaven: 'Kingdom of Valdoria',
  valdoria: 'Kingdom of Valdoria',
  wyrmrest: 'Wyrmrest Marches',
  ashfall: 'Wyrmrest Marches',
  scalded: 'Wyrmrest Marches',
  spires: 'Wyrmrest Marches',
  grokthul: 'Ogre Highlands',
  grokthul_peaks: 'Ogre Highlands',
  brightforge: 'Dwarven Mountains',
  ashdeep: 'Dwarven Mountains',
  veilspire: 'Dwarven Mountains',
  deeproad: 'Dwarven Mountains',
  ironhollow: 'Ironhollow',
  canipure: 'Great Forest',
  bramblebrook: 'Halfling Shire',
  saltmere: 'Saltmere Coast',
  badlands: 'Ogre Badlands',
  eldenmoor: 'Vaelmoor',
  elden_outskirts: 'Vaelmoor',
  mistwood: 'Vaelmoor',
  ashen_fields: 'Dwarven Ruins',
  kharn_dolum: 'Dwarven Ruins',
  kharn_delve: 'Dwarven Ruins',
  dark_lands: 'Dark Elf Lands',
  illindral: 'Dark Elf Lands',
  gloomreach: 'Troll Fens',
  zasar: 'Tribal Lands',
  scalebreak: 'Tribal Lands',
  sunder_landing: 'Vescara',
  dread_march: 'Vescara',
  morzul: 'Vescara',
};

/** Chart id to the place a player reads. "The" stays capitalized. */
export const CHART_PLACES: Record<string, string> = {
  hoffender: 'Hoffender',
  frostmere_road: 'Frostmere Road',
  frostmere_deep: 'Deep Frostmere',
  whitepine: 'Whitepine Fringe',
  cairns: 'Icebound Cairns',
  rimeheart: 'Rimeheart',
  bay: 'Hoffender Bay',
  barrow: 'The Barrow',
  hearthpass: 'Hearth Pass',
  broken_fangs: 'Broken Fangs',
  tarn_shards: 'Tarn of Shards',
  the_fang: 'The Fang',
  graymoor: 'Graymoor Hold',
  thornhaven_fields: 'Thornhaven',
  blackpine: 'Blackpine Tower',
  valdoria_road: 'Valdoria Road',
  eldenmoor: 'Eldenmoor',
  eldenweald: 'Eldenweald',
  rime_mouth: 'The Rime Mouth',
  shatter_gallery: 'The Shatter Gallery',
  black_vault: 'The Black Vault',
  brightforge: 'Brightforge',
  brightforge_slopes: 'Lightbrune Slopes',
  wyrmrest: 'Wyrmrest',
  ashfall: 'Ashfall Moors',
  emberwatch: 'Emberwatch',
  scalded: 'The Scalded Vale',
  thanes_rest: "Thane's Rest",
  spires: 'Wyrmrest Spires',
  ironhollow: 'Ironhollow Keep',
  ironhollow_hills: 'Ironhollow Hills',
  canipure: 'Canipure',
  greenreach: 'The Greenreach',
  grokthul: 'Grokthul Hold',
  grokthul_valley: 'Grokthul Valley',
  grokthul_peaks: 'Grokthul Peaks',
  ashdeep: 'Ashdeep',
  asdeep: 'Ashdeep',
  ashdeep_slopes: 'Ashdeep Slopes',
  veilspire: 'Veilspire',
  mist_peak: 'The Mist Peak',
  deeproad: 'The Deeproad',
  bramblebrook: 'Bramblebrook',
  brook_fields: 'The Brook Fields',
  saltmere: 'Saltmere',
  salt_coast: 'The Salt Coast',
  badlands: 'The Ogre Badlands',
  zorvath_watch: 'Zorvath Watch',
  waystation: 'The Waystation',
  elden_outskirts: 'Eldenmoor Outskirts',
  mistwood: 'Mistwood Road',
  ashen_fields: 'The Ashen Fields',
  kharn_dolum: 'Kharn Dolum',
  broken_hold: 'The Broken Hold',
  dark_lands: 'The Dark Elf Lands',
  illindral: 'Illindral',
  night_gate: 'The Night Gate',
  gloomreach: 'Gloomreach Fens',
  rotmaw: 'Rotmaw',
  zasar: 'Zasar',
  tribal_lands: 'The Tribal Lands',
  scalebreak: 'The Scalebreak',
  sunder_landing: 'Sunder Landing',
  sunder_fort: 'The Landing Fort',
  dread_march: 'The Dread March',
  cinder_rest: 'Cinder Rest',
  morzul: 'Morzul',
  morzul_camp: 'The Morzul Camp',
};

/**
 * Interiors and guild halls that are not charts. Names invented for Build 2
 * are listed in the pull request.
 */
const INTERIORS: Record<string, { place: string; region: string }> = {
  inn: { place: 'The Frosthearth Inn', region: 'Frostmere Wilds' },
  mead: { place: 'The Mead Hall', region: 'Frostmere Wilds' },
  warrior: { place: 'The Warrior Hall', region: 'Frostmere Wilds' },
  shaman: { place: 'The Shaman Hall', region: 'Frostmere Wilds' },
  rogue: { place: 'The Rogue Hall', region: 'Frostmere Wilds' },
  wizard: { place: 'The Wizard Hall', region: 'Frostmere Wilds' },
  warden: { place: 'The Warden Hall', region: 'Frostmere Wilds' },
  berserker: { place: 'The Berserker Hall', region: 'Frostmere Wilds' },
  forge: { place: "Ivar's Forge", region: 'Frostmere Wilds' },
  smithy: { place: 'The Smithy', region: 'Frostmere Wilds' },
  shop: { place: "Brenna's Shop", region: 'Frostmere Wilds' },
  needles: { place: 'The Needle Shop', region: 'Frostmere Wilds' },
  ash_shop: { place: 'The Ashdeep Shop', region: 'Dwarven Mountains' },
  salt_shop: { place: 'The Saltmere Shop', region: 'Saltmere Coast' },
  sunder_shop: { place: 'The Landing Shop', region: 'Vescara' },
  morzul_shop: { place: 'The Morzul Shop', region: 'Vescara' },
  kharn_delve: { place: 'The Kharn Delve', region: 'Dwarven Ruins' },
  house: { place: 'A Town House', region: 'Aldmoor' },
};

const PREFIX_HALLS: Array<{ prefix: string; place: string; region: string }> = [
  { prefix: 'bram_', place: 'A Bramblebrook Hall', region: 'Halfling Shire' },
  { prefix: 'bright_', place: 'A Brightforge Hall', region: 'Dwarven Mountains' },
  { prefix: 'elden_', place: 'An Eldenmoor Hall', region: 'Vaelmoor' },
  { prefix: 'can_', place: 'A Canipure Hall', region: 'Great Forest' },
  { prefix: 'grok_', place: 'A Grokthul Hall', region: 'Ogre Highlands' },
  { prefix: 'ill_', place: 'An Illindral Hall', region: 'Dark Elf Lands' },
  { prefix: 'rot_', place: 'A Rotmaw Hall', region: 'Troll Fens' },
  { prefix: 'zas_', place: 'A Zasar Hall', region: 'Tribal Lands' },
];

const ROOM_REGION: Array<{ prefix: string; region: string; place: string }> = [
  { prefix: 'room_hoffender_', region: 'Frostmere Wilds', place: 'A Hoffender Room' },
  { prefix: 'room_thornhaven_', region: 'Kingdom of Valdoria', place: 'A Thornhaven Room' },
  { prefix: 'room_valdoria_', region: 'Kingdom of Valdoria', place: 'A Valdoria Road Room' },
  { prefix: 'room_wyrmrest_', region: 'Wyrmrest Marches', place: 'A Wyrmrest Room' },
  { prefix: 'room_ironhollow_', region: 'Ironhollow', place: 'An Ironhollow Room' },
  { prefix: 'room_brightforge_', region: 'Dwarven Mountains', place: 'A Brightforge Room' },
  { prefix: 'room_ashdeep_', region: 'Dwarven Mountains', place: 'An Ashdeep Room' },
  { prefix: 'room_veilspire_', region: 'Dwarven Mountains', place: 'A Veilspire Room' },
  { prefix: 'room_canipure_', region: 'Great Forest', place: 'A Canipure Room' },
  { prefix: 'room_grokthul_', region: 'Ogre Highlands', place: 'A Grokthul Room' },
  { prefix: 'room_bramblebrook_', region: 'Halfling Shire', place: 'A Bramblebrook Room' },
  { prefix: 'room_saltmere_', region: 'Saltmere Coast', place: 'A Saltmere Room' },
  { prefix: 'room_badlands_', region: 'Ogre Badlands', place: 'A Badlands Room' },
  { prefix: 'room_eldenmoor_', region: 'Vaelmoor', place: 'An Eldenmoor Room' },
  { prefix: 'room_elden_outskirts_', region: 'Vaelmoor', place: 'An Outskirts Room' },
  { prefix: 'room_mistwood_', region: 'Vaelmoor', place: 'A Mistwood Room' },
  { prefix: 'room_ashen_fields_', region: 'Dwarven Ruins', place: 'An Ashen Room' },
  { prefix: 'room_kharn_dolum_', region: 'Dwarven Ruins', place: 'A Kharn Dolum Room' },
  { prefix: 'room_dark_lands_', region: 'Dark Elf Lands', place: 'A Darklands Room' },
  { prefix: 'room_illindral_', region: 'Dark Elf Lands', place: 'An Illindral Room' },
  { prefix: 'room_gloomreach_', region: 'Troll Fens', place: 'A Gloomreach Room' },
  { prefix: 'room_zasar_', region: 'Tribal Lands', place: 'A Zasar Room' },
  { prefix: 'room_sunder_landing_', region: 'Vescara', place: 'A Landing Room' },
  { prefix: 'room_morzul_', region: 'Vescara', place: 'A Morzul Room' },
  { prefix: 'room_scalded_', region: 'Wyrmrest Marches', place: 'A Scalded Room' },
];

export function regionName(zoneId: string): string {
  if (REGION_BY_ZONE[zoneId]) return REGION_BY_ZONE[zoneId];
  const interior = interiorHit(zoneId);
  if (interior) return interior.zone;
  return 'Aldmoor';
}

function interiorHit(zoneId: string): { place: string; zone: string } | null {
  const known = INTERIORS[zoneId];
  if (known) return { place: known.place, zone: known.region };
  for (const row of PREFIX_HALLS) {
    if (zoneId.startsWith(row.prefix)) return { place: row.place, zone: row.region };
  }
  for (const row of ROOM_REGION) {
    if (zoneId.startsWith(row.prefix)) return { place: row.place, zone: row.region };
  }
  return null;
}

function contains(box: ChartBox, tx: number, ty: number): boolean {
  return tx >= box.x && ty >= box.y && tx < box.x + box.w && ty < box.y + box.h;
}

/** Smallest chart covering this tile, if any. */
export function chartAt(zoneId: string, tx: number, ty: number): { id: string; box: ChartBox } | null {
  let best: { id: string; box: ChartBox } | null = null;
  let bestArea = Infinity;
  for (const [id, box] of Object.entries(CHARTS)) {
    if (box.zone !== zoneId || !contains(box, tx, ty)) continue;
    const area = box.w * box.h;
    if (area < bestArea) {
      best = { id, box };
      bestArea = area;
    }
  }
  return best;
}

function subPlace(zoneId: string, tx: number, ty: number, mapW: number, mapH: number, chartId: string | null): string | null {
  const bay = CHARTS.bay;
  if (chartId === 'bay' && bay && ty >= bay.y + Math.floor(bay.h * 0.5)) return 'Hoffender Docks';
  if (zoneId === 'thornhaven' && chartId !== 'graymoor' && tx < 70 && ty >= 80) return 'Thornhaven West Dock';
  if (zoneId === 'valdoria' && mapW > 0 && mapH > 0) {
    const nx = tx / mapW;
    const ny = ty / mapH;
    if (nx >= 0.86 && ny >= 0.3 && ny <= 0.58) return 'Valdoria East Dock';
  }
  return null;
}

/** "Hoffender - Frostmere Wilds". */
export function formatPlace(place: string, zone: string): string {
  return `${place} - ${zone}`;
}

export function locate(zoneId: string, tx: number, ty: number, mapW = 256, mapH = 256): PlaceHit {
  const chart = chartAt(zoneId, tx, ty);
  const sub = subPlace(zoneId, tx, ty, mapW, mapH, chart?.id ?? null);
  if (sub) {
    const zone = chart ? regionName(chart.box.zone) : regionName(zoneId);
    return { place: sub, zone, chartId: chart?.id ?? null };
  }
  if (chart) {
    const place = CHART_PLACES[chart.id] ?? titleFromId(chart.id);
    return { place, zone: regionName(chart.box.zone), chartId: chart.id };
  }
  const interior = interiorHit(zoneId);
  if (interior) return { place: interior.place, zone: interior.zone, chartId: null };
  return { place: titleFromId(zoneId), zone: regionName(zoneId), chartId: null };
}

export function locationLabel(zoneId: string, tx: number, ty: number, mapW = 256, mapH = 256): string {
  const hit = locate(zoneId, tx, ty, mapW, mapH);
  return formatPlace(hit.place, hit.zone);
}

/** Display name for a purchased chart. */
export function chartPlaceName(chartId: string): string {
  return CHART_PLACES[chartId] ?? titleFromId(chartId);
}

function titleFromId(id: string): string {
  const words = id
    .replace(/^room_/, '')
    .replace(/_/g, ' ')
    .replace(/\b\w/g, (letter) => letter.toUpperCase());
  return words.replace(/\bThe\b/g, 'The');
}
