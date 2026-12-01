/**
 * Vaelmoor, east of the sea from Maerthun.
 * Eldenmoor Outskirts, Mistwood Road, Ashen Fields, Kharn Dolum,
 * the Dark Elf Lands, Illindral, and Gloomreach Fens / Rotmaw.
 * Original layout. Tile ids match tools/frostmere-map.mjs.
 */
import { T } from './frostmere-map.mjs';
import { frameGate, layGround, stampBuilding } from './buildings.mjs';
import { dressTown } from './town-fill.mjs';
import { placeTownFolk } from './town-place.mjs';
import {
  H,
  W,
  border,
  clearPatch,
  feet,
  grid,
  hash,
  interior,
  maker,
  paintScenery,
  stroke,
  wallBox,
} from './canon-map.mjs';

const SC = { PINE_DARK: 3, TREE: 5, TREE_B: 6, ROCK: 7, ROCK_SMALL: 8, BUSH: 10, BUSH_DARK: 12 };

export const HOMES = {
  dark_elf: { zone: 'illindral', tx: 120, ty: 162 },
  troll: { zone: 'gloomreach', tx: 64, ty: 124 },
};

function noise(g, salt, paints) {
  for (let y = 0; y < H; y++) {
    for (let x = 0; x < W; x++) g[y][x] = paints(x, y, hash(x, y, salt));
  }
}

function pond(g, solid, road, scenery, cx, cy, rx, ry) {
  for (let y = cy - ry; y <= cy + ry; y++) {
    for (let x = cx - rx; x <= cx + rx; x++) {
      if (!g[y] || road?.[y]?.[x] || x < 2 || y < 2 || x >= W - 2 || y >= H - 2) continue;
      const dx = (x - cx) / rx;
      const dy = (y - cy) / ry;
      if (dx * dx + dy * dy > 1) continue;
      g[y][x] = (x + y) % 2 === 0 ? T.WATER : T.WATER_B;
      solid[y][x] = 1;
      if (scenery?.grid?.[y]) scenery.grid[y][x] = 0;
    }
  }
}

function hall(list, id, title, zone, tx, ty, npc, sprite, blurb) {
  list.push(interior(id, title, zone, feet(tx, ty + 1), [[npc, sprite, 6, 4]], blurb));
}

function yard(g, solid, safe, scenery, x0, y0, x1, y1, wall, floor, gates) {
  wallBox(g, solid, safe, x0, y0, x1, y1, wall, floor, gates);
  clearPatch(scenery, x0 + 1, y0 + 1, x1 - 1, y1 - 1);
  for (const [gx, gy, gw, gh] of gates) frameGate(g, solid, gx, gy, gw, gh);
  layGround(g, solid, x0 + 1, y0 + 1, x1 - 1, y1 - 1, floor);
}

function finishWild(m, g, solid, safe, scenery) {
  border(g, solid);
  return m.finish(g, solid, safe, scenery);
}

function finishTown(m, g, solid, safe, scenery, folk) {
  placeTownFolk(m, g, solid, folk);
  border(g, solid);
  return m.finish(g, solid, safe, scenery);
}

function buildOutskirts() {
  const g = grid(W, H, T.GRASS);
  const solid = grid(W, H, 0);
  const safe = grid(W, H, 0);
  const road = grid(W, H, 0);
  noise(g, 41, (_x, y, n) => (y > 170 ? (n < 0.55 ? T.GRASS : T.GRASS_B) : n < 0.4 ? T.GRASS : n < 0.7 ? T.GRASS_B : T.PINE_GROUND));
  const scenery = paintScenery(g, solid, road, safe, (x, y, roll) => {
    if (Math.abs(x - 128) < 6) return null;
    if (roll < 0.04) return { frame: SC.TREE, solid: true, kind: 'tree' };
    if (roll > 0.97) return { frame: SC.BUSH, solid: true, kind: 'bush' };
    return null;
  });
  stroke(g, solid, road, scenery.grid, [[128, 8], [128, 80], [128, 248]], 2);
  yard(g, solid, safe, scenery, 96, 188, 160, 236, T.STONE, T.PATH, [[120, 188, 16, 1]]);
  stampBuilding(g, solid, scenery, 108, 200, 8, 7, 'elf', { enter: true, doorX: 112 });
  dressTown(g, solid, road, scenery, {
    name: 'Waystation',
    style: 'elf',
    min: 1,
    reserved: [[128, 210], [112, 206]],
    houses: [{ x: 132, y: 204, w: 7, h: 6 }],
    streets: [[104, 214, 152, 215]],
    lamps: [[108, 196], [148, 196]],
    gardens: [],
  });
  const m = maker('elden_outskirts', 'The Waystation', 'Eldenmoor Outskirts');
  m.add('door', 'To Eldenmoor', 128, 246, { toZone: 'eldenmoor', toX: feet(128, 16).x, toY: feet(128, 16).y, sprite: 'sign_wilds' });
  m.add('door', 'To Mistwood Road', 128, 8, { toZone: 'mistwood', toX: feet(128, 240).x, toY: feet(128, 240).y, sprite: 'sign_wilds' });
  m.add('bind', 'waystation', 128, 216);
  m.add('sign', 'Eldenmoor Outskirts', 108, 192, {
    sprite: 'sign_hall',
    text: 'Eldenmoor Outskirts. The north gate of Eldenmoor is south of this yard. The grass here is still young work: hares and deer, then wolves. Mistwood Road begins at the north edge. The yard is safe.',
  });
  m.add('label', 'The Waystation', 128, 198);
  m.add('label', 'Eldenmoor Outskirts', 80, 100);
  return { map: finishWild(m, g, solid, safe, scenery), halls: [] };
}

function buildMistwood() {
  const g = grid(W, H, T.PINE_GROUND);
  const solid = grid(W, H, 0);
  const safe = grid(W, H, 0);
  const road = grid(W, H, 0);
  noise(g, 43, (_x, _y, n) => (n < 0.5 ? T.PINE_GROUND : n < 0.8 ? T.GRASS_B : T.MUD));
  const scenery = paintScenery(g, solid, road, safe, (x, y, roll) => {
    if (y > 200 && Math.abs(x - 40) < 30) return null;
    if (roll < 0.06) return { frame: SC.PINE_DARK, solid: true, kind: 'tree' };
    if (roll > 0.98) return { frame: SC.BUSH_DARK, solid: true, kind: 'bush' };
    return null;
  });
  stroke(g, solid, road, scenery.grid, [[128, 8], [128, 128], [128, 248]], 2);
  stroke(g, solid, road, scenery.grid, [[128, 128], [220, 128], [246, 128]], 2);
  yard(g, solid, safe, scenery, 24, 200, 88, 240, T.PALISADE, T.PATH, [[48, 200, 12, 1]]);
  stampBuilding(g, solid, scenery, 36, 210, 8, 7, 'wood', { enter: true, doorX: 40 });
  const m = maker('mistwood', 'Mistwood Camp', 'Mistwood Road');
  m.add('door', 'To the Outskirts', 128, 246, { toZone: 'elden_outskirts', toX: feet(128, 16).x, toY: feet(128, 16).y, sprite: 'sign_wilds' });
  m.add('door', 'To the Ashen Fields', 246, 128, { toZone: 'ashen_fields', toX: feet(16, 128).x, toY: feet(16, 128).y, sprite: 'sign_wilds' });
  m.add('bind', 'mistwood-camp', 56, 220);
  m.add('sign', 'Mistwood Road', 40, 204, {
    sprite: 'sign_hall',
    text: 'Mistwood Road. A pine track between Eldenmoor Outskirts, south, and the Ashen Fields, east. Deer keep to the camp. Spiders and wolves take the deeper wood. The camp is safe.',
  });
  m.add('label', 'Mistwood Camp', 56, 216);
  m.add('label', 'Mistwood Road', 140, 80);
  return { map: finishWild(m, g, solid, safe, scenery), halls: [] };
}

function buildAshen() {
  const g = grid(W, H, T.SAND);
  const solid = grid(W, H, 0);
  const safe = grid(W, H, 0);
  const road = grid(W, H, 0);
  noise(g, 47, (_x, _y, n) => (n < 0.35 ? T.SAND : n < 0.6 ? T.ROCK_GROUND : n < 0.85 ? T.MUD : T.GRASS_B));
  const scenery = paintScenery(g, solid, road, safe, (_x, _y, roll) => (roll < 0.03 ? { frame: SC.ROCK, solid: true, kind: 'rock' } : null));
  stroke(g, solid, road, scenery.grid, [[8, 128], [128, 128], [246, 128]], 2);
  stroke(g, solid, road, scenery.grid, [[128, 128], [128, 40], [128, 8]], 2);
  yard(g, solid, safe, scenery, 16, 96, 72, 160, T.STONE, T.PATH, [[72, 120, 1, 12]]);
  stampBuilding(g, solid, scenery, 28, 108, 8, 7, 'dwarf', { enter: true, doorX: 32 });
  const m = maker('ashen_fields', 'Ash Camp', 'Ashen Fields');
  m.add('door', 'To Mistwood Road', 8, 128, { toZone: 'mistwood', toX: feet(236, 128).x, toY: feet(236, 128).y, sprite: 'sign_wilds' });
  m.add('door', 'To Kharn Dolum', 128, 8, { toZone: 'kharn_dolum', toX: feet(128, 240).x, toY: feet(128, 240).y, sprite: 'sign_wilds' });
  m.add('door', 'To the Dark Elf Lands', 246, 128, { toZone: 'dark_lands', toX: feet(16, 128).x, toY: feet(16, 128).y, sprite: 'sign_wilds' });
  m.add('bind', 'ash-camp', 48, 128);
  m.add('sign', 'Ashen Fields', 24, 104, {
    sprite: 'sign_hall',
    text: 'Ashen Fields. West is Mistwood Road. North, the broken hold of Kharn Dolum. East, the Dark Elf Lands. The ash is quiet near this camp and angry further out. The camp is safe.',
  });
  m.add('label', 'Ash Camp', 48, 116);
  m.add('label', 'Ashen Fields', 150, 180);
  return { map: finishWild(m, g, solid, safe, scenery), halls: [] };
}

function buildKharn() {
  const g = grid(W, H, T.ROCK_GROUND);
  const solid = grid(W, H, 0);
  const safe = grid(W, H, 0);
  const road = grid(W, H, 0);
  noise(g, 53, (x, y, n) => {
    const deep = y < 120;
    if (deep) return n < 0.45 ? T.DUNGEON : n < 0.75 ? T.ROCK_GROUND : T.GLOW;
    return n < 0.5 ? T.ROCK_GROUND : n < 0.8 ? T.MUD : T.SAND;
  });
  const scenery = paintScenery(g, solid, road, safe, (_x, _y, roll) => (roll < 0.035 ? { frame: SC.ROCK, solid: true, kind: 'rock' } : roll > 0.99 ? { frame: SC.ROCK_SMALL, solid: true, kind: 'rock' } : null));
  stroke(g, solid, road, scenery.grid, [[128, 248], [128, 180], [128, 40], [128, 8]], 2);
  yard(g, solid, safe, scenery, 96, 176, 160, 236, T.STONE, T.PATH, [[120, 176, 16, 1]]);
  stampBuilding(g, solid, scenery, 104, 188, 8, 7, 'kharn', { enter: true, doorX: 108 });
  stampBuilding(g, solid, scenery, 136, 188, 8, 7, 'kharn', { enter: true, doorX: 140 });
  stampBuilding(g, solid, scenery, 112, 48, 10, 8, 'kharn', { enter: true, doorX: 116 });
  const m = maker('kharn_dolum', 'Kharn Dolum', 'The Broken Hold');
  const halls = [];
  hall(halls, 'kharn_delve', 'The Delver\'s Room', 'kharn_dolum', 108, 194, 'brann', 'brann', 'Brann Kharn reads the stones. The door returns to Kharn Dolum.');
  m.add('door', 'To the Ashen Fields', 128, 246, { toZone: 'ashen_fields', toX: feet(128, 16).x, toY: feet(128, 16).y, sprite: 'sign_wilds' });
  m.add('door', "Delver's Room", 108, 194, { toZone: 'kharn_delve', toX: feet(8, 8).x, toY: feet(8, 8).y, sprite: 'sign_hall' });
  m.add('bind', 'kharn-yard', 128, 210);
  m.add('sign', 'Kharn Dolum', 112, 180, {
    sprite: 'sign_hall',
    text: 'Kharn Dolum, hold of the Kharn, the fourth dwarf clan. The Dark Elves drove them out. The yard is safe. The deep north is not. Read the stones before you go down.',
  });
  m.add('sign', 'Carving of the driving', 100, 168, {
    sprite: 'sign_hall',
    text: 'A carving in the gate stone, still sharp. "The Kharn kept this door. The night-eyed houses came with trolls at their heel. We are the fourth clan. Brightforge, Ashdeep, and Veilspire did not see us fall."',
  });
  m.add('sign', 'Inscription of Morzul', 144, 160, {
    sprite: 'sign_hall',
    text: 'An inscription under a cracked rune. "Do not dig for pride. Under Morzul, across the Sundering Sea, a dragon-serpent older than the gods turns in its sleep. The dark elves wanted our halls. The thing under Morzul wants no halls at all. The crossing may open. The vault must not."',
  });
  m.add('sign', 'Floor carving', 128, 70, {
    sprite: 'sign_hall',
    text: 'A floor carving, half buried. "Torvak Stoneking set this line so the clan would remember. The thing beneath Morzul is not a king and not a god we named. Leave it sealed. The road south is ash. The road down is a grave."',
  });
  m.add('label', 'Kharn Dolum', 128, 200);
  m.add('label', 'The Broken Hold', 70, 90);
  return { map: finishWild(m, g, solid, safe, scenery), halls };
}

function buildDarkLands() {
  const g = grid(W, H, T.GRASS_B);
  const solid = grid(W, H, 0);
  const safe = grid(W, H, 0);
  const road = grid(W, H, 0);
  noise(g, 59, (_x, _y, n) => (n < 0.4 ? T.GRASS_B : n < 0.7 ? T.PINE_GROUND : T.MUD));
  const scenery = paintScenery(g, solid, road, safe, (_x, _y, roll) => {
    if (roll < 0.045) return { frame: SC.PINE_DARK, solid: true, kind: 'tree' };
    if (roll > 0.985) return { frame: SC.BUSH_DARK, solid: true, kind: 'bush' };
    return null;
  });
  stroke(g, solid, road, scenery.grid, [[8, 128], [128, 128], [128, 246]], 2);
  stroke(g, solid, road, scenery.grid, [[128, 80], [246, 40]], 2);
  yard(g, solid, safe, scenery, 96, 188, 160, 240, T.STONE, T.PATH, [[120, 188, 16, 1]]);
  stampBuilding(g, solid, scenery, 108, 200, 8, 7, 'darkelf', { enter: true, doorX: 112 });
  const m = maker('dark_lands', 'Night March', 'Dark Elf Lands');
  m.add('door', 'To the Ashen Fields', 8, 128, { toZone: 'ashen_fields', toX: feet(236, 128).x, toY: feet(236, 128).y, sprite: 'sign_wilds' });
  m.add('door', 'To Illindral', 128, 246, { toZone: 'illindral', toX: feet(128, 16).x, toY: feet(128, 16).y, sprite: 'sign_wilds' });
  m.add('door', 'To Gloomreach', 246, 40, { toZone: 'gloomreach', toX: feet(128, 16).x, toY: feet(128, 16).y, sprite: 'sign_wilds' });
  m.add('bind', 'night-march', 128, 214);
  m.add('sign', 'Dark Elf Lands', 108, 192, {
    sprite: 'sign_hall',
    text: 'The Dark Elf Lands. South is Illindral, city of the noble Houses. West is the Ashen Fields. Northeast, the track drops into Gloomreach Fens and Rotmaw. Deer near the post. Sentries further out. The post is safe.',
  });
  m.add('label', 'Night March', 128, 206);
  m.add('label', 'Dark Elf Lands', 70, 80);
  return { map: finishWild(m, g, solid, safe, scenery), halls: [] };
}

function buildIllindral() {
  const g = grid(W, H, T.GRASS_B);
  const solid = grid(W, H, 0);
  const safe = grid(W, H, 0);
  const road = grid(W, H, 0);
  noise(g, 61, (x, y, n) => (y > 150 && x < 210 ? T.ROCK_GROUND : n < 0.5 ? T.GRASS_B : T.PINE_GROUND));
  const scenery = paintScenery(g, solid, road, safe, (x, y, roll) => {
    if (y > 150 && x < 220) return null;
    if (roll < 0.03) return { frame: SC.PINE_DARK, solid: true, kind: 'tree' };
    return null;
  });
  stroke(g, solid, road, scenery.grid, [[128, 8], [128, 150], [128, 210]], 2);
  stroke(g, solid, road, scenery.grid, [[176, 200], [220, 200], [246, 160]], 2);
  yard(g, solid, safe, scenery, 48, 156, 200, 240, T.STONE, T.PATH, [
    [112, 156, 16, 1],
    [200, 188, 1, 12],
  ]);
  stampBuilding(g, solid, scenery, 64, 168, 8, 7, 'darkelf', { enter: true, doorX: 68 });
  stampBuilding(g, solid, scenery, 96, 168, 8, 7, 'darkelf', { enter: true, doorX: 100 });
  stampBuilding(g, solid, scenery, 128, 168, 8, 7, 'darkelf', { enter: true, doorX: 132 });
  stampBuilding(g, solid, scenery, 160, 168, 8, 7, 'darkelf', { enter: true, doorX: 164 });
  stampBuilding(g, solid, scenery, 64, 206, 8, 7, 'darkelf', { enter: true, doorX: 68 });
  stampBuilding(g, solid, scenery, 112, 214, 8, 7, 'darkelf', { enter: true, doorX: 116 });
  stampBuilding(g, solid, scenery, 152, 206, 8, 7, 'troll', { enter: true, doorX: 156 });
  stampBuilding(g, solid, scenery, 176, 206, 8, 7, 'troll', { enter: true, doorX: 180 });
  dressTown(g, solid, road, scenery, {
    name: 'Illindral',
    style: 'darkelf',
    min: 1,
    reserved: [[128, 198], [100, 174], [132, 174], [164, 174], [68, 174], [68, 212], [156, 212], [180, 212], [140, 190]],
    houses: [{ x: 96, y: 214, w: 7, h: 6 }],
    streets: [[56, 196, 190, 197]],
    lamps: [[80, 160], [150, 160], [170, 198]],
    gardens: [],
  });
  const m = maker('illindral', 'Illindral', 'The Night Gate');
  const halls = [];
  hall(halls, 'ill_wizard', 'House of Pages', 'illindral', 68, 174, 'nyx', 'nyx', 'Nyx Vire sells the wizard pages. Nothing is learned by growing. The door returns to Illindral.');
  hall(halls, 'ill_rogue', 'House of Knives', 'illindral', 100, 174, 'quill', 'quill', 'Quill Sable sells the rogue drills. The door returns to Illindral.');
  hall(halls, 'ill_cleric', 'House of Quiet', 'illindral', 132, 174, 'cala', 'cala', 'Cala Nocturne sells the cleric pages. The door returns to Illindral.');
  hall(halls, 'ill_enchanter', 'House of Voices', 'illindral', 164, 174, 'whisper', 'whisper', 'Whisper Vire sells the enchanter pages. The door returns to Illindral.');
  hall(halls, 'ill_warrior', 'House of Blades', 'illindral', 68, 212, 'kael', 'kael', 'Kael Dusk sells the warrior drills. The door returns to Illindral.');
  hall(halls, 'ill_shop', 'Night Stores', 'illindral', 116, 220, 'vell', 'vell', 'Vell keeps rations and the Vaelmoor charts. The door returns to Illindral.');
  hall(halls, 'ill_quarter_warrior', 'Mercenary Pit', 'illindral', 156, 212, 'bog', 'bog', 'Bog sells warrior drills for trolls who take Illindral\'s coin. The door returns to the quarter.');
  hall(halls, 'ill_quarter_rogue', 'Mercenary Knives', 'illindral', 180, 212, 'yawk', 'yawk', 'Yawk sells rogue drills in the troll quarter. The door returns to the quarter.');
  m.add('door', 'To the Dark Elf Lands', 128, 8, { toZone: 'dark_lands', toX: feet(128, 236).x, toY: feet(128, 236).y, sprite: 'sign_wilds' });
  m.add('door', 'To Rotmaw', 246, 160, { toZone: 'gloomreach', toX: feet(16, 124).x, toY: feet(16, 124).y, sprite: 'sign_wilds' });
  m.add('door', 'House of Pages', 68, 174, { toZone: 'ill_wizard', toX: feet(8, 8).x, toY: feet(8, 8).y, sprite: 'sign_hall' });
  m.add('door', 'House of Knives', 100, 174, { toZone: 'ill_rogue', toX: feet(8, 8).x, toY: feet(8, 8).y, sprite: 'sign_hall' });
  m.add('door', 'House of Quiet', 132, 174, { toZone: 'ill_cleric', toX: feet(8, 8).x, toY: feet(8, 8).y, sprite: 'sign_hall' });
  m.add('door', 'House of Voices', 164, 174, { toZone: 'ill_enchanter', toX: feet(8, 8).x, toY: feet(8, 8).y, sprite: 'sign_hall' });
  m.add('door', 'House of Blades', 68, 212, { toZone: 'ill_warrior', toX: feet(8, 8).x, toY: feet(8, 8).y, sprite: 'sign_hall' });
  m.add('door', 'Night Stores', 116, 220, { toZone: 'ill_shop', toX: feet(8, 8).x, toY: feet(8, 8).y, sprite: 'sign_inn' });
  m.add('door', 'Mercenary Pit', 156, 212, { toZone: 'ill_quarter_warrior', toX: feet(8, 8).x, toY: feet(8, 8).y, sprite: 'sign_hall' });
  m.add('door', 'Mercenary Knives', 180, 212, { toZone: 'ill_quarter_rogue', toX: feet(8, 8).x, toY: feet(8, 8).y, sprite: 'sign_hall' });
  m.add('spawn', 'court', 120, 162);
  m.add('bind', 'illindral-court', 120, 204);
  m.add('npc', 'veyra', 140, 190, { defId: 'veyra', sprite: 'veyra' });
  m.add('prop', 'fire', 112, 196, { sprite: 'firepit' });
  m.add('sign', 'Illindral', 80, 160, {
    sprite: 'sign_hall',
    text: 'Illindral, city of the dark elves on Vaelmoor. No single crown. A council of noble Houses keeps the court: Nocturne, Vire, and Sable among them. Speaker Veyra stands here. The halls sell drills. Nothing arrives because you grew. North is the Dark Elf Lands. The east gate is the troll mercenary quarter, and the road to Rotmaw. The court is safe. Hares and moths stand just outside the north gate.',
  });
  m.add('sign', 'Troll quarter', 168, 200, {
    sprite: 'sign_hall',
    text: 'Troll mercenary quarter. Rotmaw sends fighters. Bog and Yawk sell the drills a troll buys. The road east leaves the city and reaches Gloomreach Fens.',
  });
  m.add('label', 'Illindral', 120, 164);
  m.add('label', 'Troll Quarter', 176, 204);
  return { map: finishTown(m, g, solid, safe, scenery, 'illindral'), halls };
}

function buildGloomreach() {
  const g = grid(W, H, T.MUD);
  const solid = grid(W, H, 0);
  const safe = grid(W, H, 0);
  const road = grid(W, H, 0);
  noise(g, 67, (_x, y, n) => (y < 80 ? (n < 0.5 ? T.MUD : T.GRASS_B) : n < 0.45 ? T.MUD : n < 0.7 ? T.GRASS_B : T.SAND));
  const scenery = paintScenery(g, solid, road, safe, (_x, _y, roll) => (roll < 0.02 ? { frame: SC.BUSH_DARK, solid: true, kind: 'bush' } : roll > 0.99 ? { frame: SC.ROCK_SMALL, solid: true, kind: 'rock' } : null));
  stroke(g, solid, road, scenery.grid, [[8, 124], [64, 124], [160, 140], [246, 180]], 2);
  stroke(g, solid, road, scenery.grid, [[128, 8], [128, 80], [160, 140]], 2);
  pond(g, solid, road, scenery, 180, 200, 28, 16);
  pond(g, solid, road, scenery, 210, 80, 18, 12);
  pond(g, solid, road, scenery, 70, 200, 16, 10);
  yard(g, solid, safe, scenery, 28, 88, 108, 168, T.PALISADE, T.MUD, [
    [28, 116, 1, 12],
    [96, 148, 12, 1],
  ]);
  layGround(g, solid, 30, 90, 106, 166, T.MUD);
  stampBuilding(g, solid, scenery, 40, 100, 8, 7, 'troll', { enter: true, doorX: 44 });
  stampBuilding(g, solid, scenery, 72, 100, 8, 7, 'troll', { enter: true, doorX: 76 });
  stampBuilding(g, solid, scenery, 40, 132, 8, 7, 'troll', { enter: true, doorX: 44 });
  stampBuilding(g, solid, scenery, 72, 132, 8, 7, 'troll', { enter: true, doorX: 76 });
  stampBuilding(g, solid, scenery, 56, 144, 8, 7, 'troll', { enter: true, doorX: 60 });
  dressTown(g, solid, road, scenery, {
    name: 'Rotmaw',
    style: 'troll',
    min: 1,
    reserved: [[64, 124], [44, 106], [76, 106], [44, 138], [76, 138], [56, 148]],
    houses: [{ x: 84, y: 148, w: 7, h: 6 }],
    streets: [[36, 122, 100, 123]],
    lamps: [[36, 96], [96, 96]],
    gardens: [],
  });
  const m = maker('gloomreach', 'Rotmaw', 'Gloomreach Fens');
  const halls = [];
  hall(halls, 'rot_warrior', 'Pit of Axes', 'gloomreach', 44, 106, 'gruk', 'gruk', 'Gruk sells warrior drills. You buy them. The door returns to Rotmaw.');
  hall(halls, 'rot_shaman', 'Pit of Mud', 'gloomreach', 76, 106, 'mudd', 'mudd', 'Mudd sells shaman rites. Nothing is learned by growing. The door returns to Rotmaw.');
  hall(halls, 'rot_berserker', 'Pit of Rage', 'gloomreach', 44, 138, 'ragg', 'ragg', 'Ragg sells berserker drills. The door returns to Rotmaw.');
  hall(halls, 'rot_rogue', 'Pit of Knives', 'gloomreach', 76, 138, 'snik', 'snik', 'Snik sells rogue drills. The door returns to Rotmaw.');
  hall(halls, 'rot_shop', 'Rot Stores', 'gloomreach', 60, 150, 'gnat', 'gnat', 'Gnat sells rations and the fen charts. The door returns to Rotmaw.');
  m.add('door', 'To Illindral', 8, 124, { toZone: 'illindral', toX: feet(232, 160).x, toY: feet(232, 160).y, sprite: 'sign_wilds' });
  m.add('door', 'To the Dark Elf Lands', 128, 8, { toZone: 'dark_lands', toX: feet(232, 40).x, toY: feet(232, 40).y, sprite: 'sign_wilds' });
  m.add('door', 'Pit of Axes', 44, 106, { toZone: 'rot_warrior', toX: feet(8, 8).x, toY: feet(8, 8).y, sprite: 'sign_hall' });
  m.add('door', 'Pit of Mud', 76, 106, { toZone: 'rot_shaman', toX: feet(8, 8).x, toY: feet(8, 8).y, sprite: 'sign_hall' });
  m.add('door', 'Pit of Rage', 44, 138, { toZone: 'rot_berserker', toX: feet(8, 8).x, toY: feet(8, 8).y, sprite: 'sign_hall' });
  m.add('door', 'Pit of Knives', 76, 138, { toZone: 'rot_rogue', toX: feet(8, 8).x, toY: feet(8, 8).y, sprite: 'sign_hall' });
  m.add('door', 'Rot Stores', 60, 150, { toZone: 'rot_shop', toX: feet(8, 8).x, toY: feet(8, 8).y, sprite: 'sign_inn' });
  m.add('spawn', 'camp', 64, 124);
  m.add('bind', 'rotmaw-fire', 56, 128);
  m.add('npc', 'gul', 88, 118, { defId: 'gul', sprite: 'gul' });
  m.add('prop', 'fire', 72, 128, { sprite: 'firepit' });
  m.add('sign', 'Rotmaw', 36, 96, {
    sprite: 'sign_hall',
    text: 'Rotmaw, troll camp in Gloomreach Fens. Chief Gul keeps the fire. West, the road runs to Illindral\'s troll mercenary quarter. North, the fen track climbs into the Dark Elf Lands. Toads and rats at the gate. The deep fen is meaner. The camp is safe.',
  });
  m.add('label', 'Rotmaw', 64, 108);
  m.add('label', 'Gloomreach Fens', 170, 160);
  return { map: finishTown(m, g, solid, safe, scenery, 'gloomreach'), halls };
}

export function buildPhase4() {
  const outskirts = buildOutskirts();
  const mist = buildMistwood();
  const ashen = buildAshen();
  const kharn = buildKharn();
  const dark = buildDarkLands();
  const ill = buildIllindral();
  const fen = buildGloomreach();
  const maps = [
    outskirts.map,
    mist.map,
    ashen.map,
    kharn.map,
    ...kharn.halls,
    dark.map,
    ill.map,
    ...ill.halls,
    fen.map,
    ...fen.halls,
  ];
  return {
    maps,
    charts: {
      elden_outskirts: { zone: 'elden_outskirts', x: 16, y: 16, w: 224, h: 200 },
      waystation: { zone: 'elden_outskirts', x: 96, y: 188, w: 64, h: 48 },
      mistwood: { zone: 'mistwood', x: 16, y: 16, w: 224, h: 224 },
      ashen_fields: { zone: 'ashen_fields', x: 16, y: 16, w: 224, h: 224 },
      kharn_dolum: { zone: 'kharn_dolum', x: 16, y: 16, w: 224, h: 200 },
      broken_hold: { zone: 'kharn_dolum', x: 96, y: 176, w: 64, h: 60 },
      dark_lands: { zone: 'dark_lands', x: 16, y: 16, w: 224, h: 210 },
      illindral: { zone: 'illindral', x: 48, y: 156, w: 152, h: 84 },
      night_gate: { zone: 'illindral', x: 16, y: 8, w: 220, h: 140 },
      gloomreach: { zone: 'gloomreach', x: 16, y: 16, w: 224, h: 220 },
      rotmaw: { zone: 'gloomreach', x: 28, y: 88, w: 80, h: 80 },
    },
  };
}
