/**
 * Southern Maerthun: Ashdeep, Veilspire, the Deeproad, Bramblebrook,
 * Saltmere, and the Zorvath badlands.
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

const SC = { PINE_SNOW: 1, PINE_DARK: 3, TREE: 5, TREE_B: 6, ROCK: 7, ROCK_SMALL: 8, BUSH: 10, BUSH_GREEN: 11, BUSH_DARK: 12 };

export const HOMES = {
  halfling: { zone: 'bramblebrook', tx: 128, ty: 88 },
};

function noise(g, salt, paints) {
  for (let y = 0; y < H; y++) {
    for (let x = 0; x < W; x++) g[y][x] = paints(x, y, hash(x, y, salt));
  }
}

function pond(g, solid, scenery, cx, cy, rx, ry) {
  for (let y = cy - ry; y <= cy + ry; y++) {
    for (let x = cx - rx; x <= cx + rx; x++) {
      if (!g[y] || x < 1 || y < 1 || x >= W - 1 || y >= H - 1) continue;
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

function finishTown(m, g, solid, safe, scenery, folk) {
  placeTownFolk(m, g, solid, folk);
  border(g, solid);
  return m.finish(g, solid, safe, scenery);
}

function buildAshdeep() {
  const g = grid(W, H, T.ROCK_GROUND);
  const solid = grid(W, H, 0);
  const safe = grid(W, H, 0);
  const road = grid(W, H, 0);
  noise(g, 71, (_x, y, n) => (y < 140 ? (n < 0.5 ? T.ROCK_GROUND : n < 0.75 ? T.MUD : T.SAND) : n < 0.4 ? T.ROCK_GROUND : n < 0.7 ? T.MUD : T.GLOW));
  const scenery = paintScenery(g, solid, road, safe, (_x, y, roll) => {
    if (roll < 0.03) return { frame: SC.ROCK, solid: true, kind: 'rock' };
    if (y > 150 && roll > 0.97) return { frame: SC.ROCK_SMALL, solid: true, kind: 'rock' };
    return null;
  });
  stroke(g, solid, road, scenery.grid, [[128, 6], [128, 40], [128, 140], [128, 250]], 1);
  stroke(g, solid, road, scenery.grid, [[128, 160], [40, 180], [16, 180]], 1);
  stroke(g, solid, road, scenery.grid, [[128, 100], [220, 100], [248, 100]], 1);
  wallBox(g, solid, safe, 80, 36, 176, 120, T.STONE, T.PATH, [
    [120, 36, 16, 1],
    [120, 120, 16, 1],
    [80, 70, 1, 12],
  ]);
  clearPatch(scenery, 81, 37, 175, 119);
  frameGate(g, solid, 120, 36, 16, 1);
  frameGate(g, solid, 120, 120, 16, 1);
  frameGate(g, solid, 80, 70, 1, 12);
  layGround(g, solid, 82, 38, 174, 118, T.ROCK_GROUND);
  stampBuilding(g, solid, scenery, 96, 48, 8, 7, 'darkbrune', { enter: true, doorX: 100 });
  stampBuilding(g, solid, scenery, 140, 48, 8, 7, 'darkbrune', { enter: true, doorX: 144 });
  stampBuilding(g, solid, scenery, 112, 96, 8, 7, 'darkbrune', { enter: true, doorX: 116 });
  dressTown(g, solid, road, scenery, {
    name: 'Ashdeep',
    style: 'darkbrune',
    min: 2,
    reserved: [[128, 72], [112, 100], [150, 80], [100, 54], [144, 54], [116, 102], [96, 70], [140, 90]],
    houses: [
      { x: 88, y: 70, w: 7, h: 6 },
      { x: 156, y: 70, w: 7, h: 6 },
      { x: 88, y: 96, w: 7, h: 6 },
    ],
    streets: [[84, 64, 172, 65], [84, 88, 172, 89]],
    lamps: [[92, 66], [160, 66], [100, 90]],
    gardens: [],
  });
  const m = maker('ashdeep', 'Ashdeep', 'Ashdeep Slopes');
  const halls = [];
  hall(halls, 'ash_shop', 'Ash Stores', 'ashdeep', 116, 102, 'kell', 'kell', 'Kell Ashpan sells rations and the mountain charts. The door returns to Ashdeep.');
  m.add('door', 'To Brightforge', 128, 8, { toZone: 'brightforge', toX: feet(128, 240).x, toY: feet(128, 240).y, sprite: 'sign_wilds' });
  m.add('door', 'To Veilspire', 128, 248, { toZone: 'veilspire', toX: feet(128, 16).x, toY: feet(128, 16).y, sprite: 'sign_wilds' });
  m.add('door', 'To Bramblebrook', 246, 100, { toZone: 'bramblebrook', toX: feet(16, 128).x, toY: feet(16, 128).y, sprite: 'sign_wilds' });
  m.add('door', 'The Deeproad', 86, 76, { toZone: 'deeproad', toX: feet(232, 128).x, toY: feet(232, 128).y, sprite: 'sign_wilds' });
  m.add('door', 'Ash Stores', 116, 102, { toZone: 'ash_shop', toX: feet(8, 8).x, toY: feet(8, 8).y, sprite: 'sign_inn' });
  m.add('spawn', 'court', 128, 72);
  m.add('bind', 'ashdeep-court', 120, 78);
  m.add('npc', 'brom', 128, 64, { defId: 'brom', sprite: 'brom' });
  m.add('prop', 'fire', 140, 70, { sprite: 'firepit' });
  m.add('sign', 'Ashdeep', 100, 44, {
    sprite: 'sign_hall',
    text: 'Ashdeep, hold of the Darkbrune. Proud miners and friendly rivals of Brightforge. King Brom keeps the court. North is the Lightbrune pass. South is Veilspire. West, the Deeproad. East, the river road to Bramblebrook. The court is safe.',
  });
  m.add('label', 'Ashdeep', 128, 50);
  m.add('label', 'Ashdeep Slopes', 80, 180);
  const map = finishTown(m, g, solid, safe, scenery, 'ashdeep');
  return { map, halls };
}

function buildVeilspire() {
  const g = grid(W, H, T.SNOW);
  const solid = grid(W, H, 0);
  const safe = grid(W, H, 0);
  const road = grid(W, H, 0);
  noise(g, 77, (x, y, n) => {
    const peak = Math.hypot(x - 128, y - 80) < 70;
    if (peak) return n < 0.5 ? T.SNOW : T.SNOW_B;
    return n < 0.45 ? T.ROCK_GROUND : n < 0.7 ? T.SNOW_C : T.DEEP_SNOW;
  });
  for (let y = 2; y < H - 2; y++) {
    for (let x = 2; x < W - 2; x++) {
      const rim = x < 28 || x > 228 || y > 210;
      if (rim && hash(x, y, 9) > 0.35 && Math.abs(x - 128) > 8 && Math.abs(y - 128) > 8) {
        g[y][x] = T.CLIFF;
        solid[y][x] = 1;
      }
    }
  }
  const scenery = paintScenery(g, solid, road, safe, (_x, _y, roll) => (roll < 0.02 ? { frame: SC.ROCK_SMALL, solid: true, kind: 'rock' } : null));
  stroke(g, solid, road, scenery.grid, [[128, 6], [128, 40], [128, 160], [128, 248]], 1);
  stroke(g, solid, road, scenery.grid, [[128, 90], [200, 110], [246, 120]], 1);
  stroke(g, solid, road, scenery.grid, [[128, 90], [50, 110], [16, 120]], 1);
  wallBox(g, solid, safe, 88, 40, 168, 112, T.STONE, T.PATH, [
    [120, 40, 16, 1],
    [120, 112, 16, 1],
    [88, 70, 1, 12],
  ]);
  clearPatch(scenery, 89, 41, 167, 111);
  frameGate(g, solid, 120, 40, 16, 1);
  frameGate(g, solid, 120, 112, 16, 1);
  frameGate(g, solid, 88, 70, 1, 12);
  layGround(g, solid, 90, 42, 166, 110, T.SNOW);
  stampBuilding(g, solid, scenery, 100, 52, 8, 7, 'mistbrune', { enter: true, doorX: 104 });
  stampBuilding(g, solid, scenery, 140, 52, 8, 7, 'mistbrune', { enter: false });
  dressTown(g, solid, road, scenery, {
    name: 'Veilspire',
    style: 'mistbrune',
    min: 1,
    reserved: [[128, 78], [112, 96], [104, 58], [148, 80]],
    houses: [
      { x: 96, y: 84, w: 7, h: 6 },
      { x: 150, y: 84, w: 7, h: 6 },
    ],
    streets: [[92, 70, 164, 71]],
    lamps: [[100, 72], [156, 72]],
    gardens: [],
  });
  const m = maker('veilspire', 'Veilspire', 'The Mist Peak');
  m.add('door', 'To Ashdeep', 128, 8, { toZone: 'ashdeep', toX: feet(128, 236).x, toY: feet(128, 236).y, sprite: 'sign_wilds' });
  m.add('door', 'To Saltmere', 128, 248, { toZone: 'saltmere', toX: feet(128, 16).x, toY: feet(128, 16).y, sprite: 'sign_wilds' });
  m.add('door', 'To the Ashfall Moors', 246, 120, { toZone: 'ashfall', toX: feet(20, 128).x, toY: feet(20, 128).y, sprite: 'sign_wilds' });
  m.add('door', 'The Deeproad', 94, 76, { toZone: 'deeproad', toX: feet(128, 232).x, toY: feet(128, 232).y, sprite: 'sign_wilds' });
  m.add('spawn', 'court', 128, 78);
  m.add('bind', 'veilspire-court', 120, 84);
  m.add('npc', 'mistra', 140, 74, { defId: 'mistra', sprite: 'mistra' });
  m.add('prop', 'fire', 112, 80, { sprite: 'firepit' });
  m.add('sign', 'Veilspire', 104, 48, {
    sprite: 'sign_hall',
    text: 'Veilspire, hold of the Mistbrune, on the high peak. Runesmiths and seers. Seer Mistra keeps the court. North is Ashdeep. South drops toward Saltmere. East, a high road meets the Ashfall Moors. The Deeproad is the west mine. The court is safe.',
  });
  m.add('label', 'Veilspire', 128, 60);
  m.add('label', 'The Mist Peak', 70, 170);
  const map = finishTown(m, g, solid, safe, scenery, 'veilspire');
  return { map, halls: [] };
}

function buildDeeproad() {
  const g = grid(W, H, T.CAVE);
  const solid = grid(W, H, 1);
  const safe = grid(W, H, 0);
  const road = grid(W, H, 0);
  const carve = (x, y) => {
    if (x < 2 || y < 2 || x >= W - 2 || y >= H - 2) return;
    g[y][x] = (x + y) % 7 === 0 ? T.GLOW : T.DUNGEON;
    solid[y][x] = 0;
  };
  const bore = (points, radius) => {
    for (let i = 0; i < points.length - 1; i++) {
      const [x0, y0] = points[i];
      const [x1, y1] = points[i + 1];
      const len = Math.hypot(x1 - x0, y1 - y0);
      const steps = Math.max(1, Math.ceil(len * 2));
      for (let s = 0; s <= steps; s++) {
        const t = s / steps;
        const cx = Math.round(x0 + (x1 - x0) * t);
        const cy = Math.round(y0 + (y1 - y0) * t);
        for (let dy = -radius; dy <= radius; dy++) {
          for (let dx = -radius; dx <= radius; dx++) if (Math.max(Math.abs(dx), Math.abs(dy)) <= radius) carve(cx + dx, cy + dy);
        }
      }
    }
  };
  bore([[128, 8], [128, 128], [128, 248]], 3);
  bore([[8, 128], [128, 128], [248, 128]], 3);
  bore([[128, 128], [48, 180], [40, 200]], 2);
  for (let y = 108; y <= 148; y++) {
    for (let x = 108; x <= 148; x++) {
      const edge = x === 108 || x === 148 || y === 108 || y === 148;
      const gate = (y === 108 || y === 148) && x >= 124 && x <= 132;
      const gate2 = (x === 108 || x === 148) && y >= 124 && y <= 132;
      carve(x, y);
      g[y][x] = edge && !gate && !gate2 ? T.STONE : T.PATH;
      solid[y][x] = edge && !gate && !gate2 ? 1 : 0;
      safe[y][x] = edge ? 0 : 1;
      road[y][x] = gate || gate2 ? 1 : 0;
    }
  }
  const scenery = { grid: grid(W, H, 0) };
  const m = maker('deeproad', 'The Deeproad', 'The Deeproad');
  m.add('door', 'To Brightforge', 128, 8, { toZone: 'brightforge', toX: feet(48, 230).x, toY: feet(48, 230).y, sprite: 'sign_wilds' });
  m.add('door', 'To Ashdeep', 246, 128, { toZone: 'ashdeep', toX: feet(96, 76).x, toY: feet(96, 76).y, sprite: 'sign_wilds' });
  m.add('door', 'To Veilspire', 128, 248, { toZone: 'veilspire', toX: feet(104, 76).x, toY: feet(104, 76).y, sprite: 'sign_wilds' });
  m.add('spawn', 'station', 128, 128);
  m.add('bind', 'deeproad-station', 120, 132);
  m.add('npc', 'dorr', 136, 124, { defId: 'dorr', sprite: 'dorr' });
  m.add('prop', 'fire', 116, 124, { sprite: 'firepit' });
  m.add('sign', 'The Deeproad', 112, 116, {
    sprite: 'sign_hall',
    text: 'The Deeproad. Mine tunnels under the Dwarven Mountains. North returns to Brightforge. East climbs into Ashdeep. South climbs into Veilspire. Foreman Dorr keeps this station. The station is safe. Cavegrinder is not.',
  });
  m.add('label', 'The Deeproad', 70, 70);
  const map = finishTown(m, g, solid, safe, scenery, 'deeproad');
  return { map, halls: [] };
}

function buildBramblebrook() {
  const g = grid(W, H, T.GRASS);
  const solid = grid(W, H, 0);
  const safe = grid(W, H, 0);
  const road = grid(W, H, 0);
  noise(g, 81, (x, y, n) => (n < 0.45 ? T.GRASS : n < 0.7 ? T.FARM : n < 0.85 ? T.GRASS_B : T.MUD));
  const scenery = paintScenery(g, solid, road, safe, (x, y, roll) => {
    if (roll > 0.96) return { frame: x < 40 ? SC.TREE : SC.BUSH_GREEN, solid: roll > 0.985, kind: roll > 0.985 ? 'tree' : 'bush' };
    return null;
  });
  pond(g, solid, scenery, 200, 190, 18, 10);
  pond(g, solid, scenery, 60, 200, 12, 8);
  stroke(g, solid, road, scenery.grid, [[128, 6], [128, 56], [128, 140], [128, 250]], 1);
  stroke(g, solid, road, scenery.grid, [[16, 128], [96, 110], [128, 100]], 1);
  stroke(g, solid, road, scenery.grid, [[128, 100], [200, 120], [248, 128]], 1);
  wallBox(g, solid, safe, 96, 56, 168, 124, T.FENCE, T.PATH, [
    [120, 56, 16, 1],
    [120, 124, 16, 1],
    [96, 88, 1, 12],
    [168, 88, 1, 12],
  ]);
  clearPatch(scenery, 97, 57, 167, 123);
  frameGate(g, solid, 120, 56, 16, 1);
  frameGate(g, solid, 120, 124, 16, 1);
  frameGate(g, solid, 96, 88, 1, 12);
  frameGate(g, solid, 168, 88, 1, 12);
  layGround(g, solid, 98, 58, 166, 122, T.GRASS, T.FARM);
  stampBuilding(g, solid, scenery, 104, 64, 8, 7, 'halfling', { enter: true, doorX: 108 });
  stampBuilding(g, solid, scenery, 140, 64, 8, 7, 'halfling', { enter: true, doorX: 144 });
  stampBuilding(g, solid, scenery, 104, 100, 8, 7, 'halfling', { enter: true, doorX: 108 });
  stampBuilding(g, solid, scenery, 140, 100, 8, 7, 'halfling', { enter: true, doorX: 144 });
  stampBuilding(g, solid, scenery, 108, 84, 8, 6, 'halfling', { enter: true, doorX: 112 });
  stampBuilding(g, solid, scenery, 148, 102, 8, 7, 'halfling', { enter: true, doorX: 152 });
  dressTown(g, solid, road, scenery, {
    name: 'Bramblebrook',
    style: 'halfling',
    min: 1,
    reserved: [
      [128, 88], [120, 96], [108, 70], [144, 70], [108, 106], [144, 106], [124, 89],
      [112, 80], [150, 80], [112, 112], [150, 96],
    ],
    houses: [
      { x: 100, y: 78, w: 6, h: 6 },
      { x: 154, y: 78, w: 6, h: 6 },
    ],
    streets: [[100, 78, 164, 79], [124, 60, 128, 120]],
    lamps: [[104, 80], [156, 80]],
    gardens: [{ x: 100, y: 112, w: 8, h: 5, floor: T.FARM }],
  });
  const m = maker('bramblebrook', 'Bramblebrook', 'The Brook Fields');
  const halls = [];
  const back = (tx, ty) => feet(tx, ty);
  hall(halls, 'bram_warrior', 'Warrior Burrow', 'bramblebrook', 108, 70, 'hob', 'hob', 'Hob Underbough sells the warrior drills. Buying is the only way they are learned. The round door returns to Bramblebrook.');
  hall(halls, 'bram_rogue', 'Rogue Burrow', 'bramblebrook', 144, 70, 'pip', 'pip', 'Pip Quickhedge sells the rogue drills. The level on the line is the lock. The door returns to Bramblebrook.');
  hall(halls, 'bram_warden', 'Warden Burrow', 'bramblebrook', 108, 106, 'burr', 'burr', 'Burr Greenrow sells the warden drills. Nothing arrives because you grew. The door returns to Bramblebrook.');
  hall(halls, 'bram_druid', 'Druid Burrow', 'bramblebrook', 144, 106, 'daisy', 'daisy', 'Daisy Millfen sells mends, roots, and bark. The list runs to fifty. The door returns to Bramblebrook.');
  hall(halls, 'bram_cleric', 'Cleric Burrow', 'bramblebrook', 124, 89, 'milo', 'milo', 'Milo Lamplow sells the cleric drills. The door returns to Bramblebrook.');
  hall(halls, 'bram_shop', 'Berry\'s Stores', 'bramblebrook', 150, 96, 'berry', 'berry', 'Berry Cooper sells bread, bandages, and the valley charts. The door returns to Bramblebrook.');
  m.add('door', 'To Ironhollow', 128, 8, { toZone: 'ironhollow', toX: feet(136, 236).x, toY: feet(136, 236).y, sprite: 'sign_wilds' });
  m.add('door', 'To Saltmere', 128, 248, { toZone: 'saltmere', toX: feet(180, 20).x, toY: feet(180, 20).y, sprite: 'sign_wilds' });
  m.add('door', 'To Ashdeep', 10, 128, { toZone: 'ashdeep', toX: feet(236, 100).x, toY: feet(236, 100).y, sprite: 'sign_wilds' });
  m.add('door', 'To Canipure', 246, 128, { toZone: 'canipure', toX: feet(128, 236).x, toY: feet(128, 236).y, sprite: 'sign_wilds' });
  m.add('door', 'Warrior Burrow', 108, 70, { toZone: 'bram_warrior', toX: back(8, 8).x, toY: back(8, 8).y, sprite: 'sign_hall' });
  m.add('door', 'Rogue Burrow', 144, 70, { toZone: 'bram_rogue', toX: back(8, 8).x, toY: back(8, 8).y, sprite: 'sign_hall' });
  m.add('door', 'Warden Burrow', 108, 106, { toZone: 'bram_warden', toX: back(8, 8).x, toY: back(8, 8).y, sprite: 'sign_hall' });
  m.add('door', 'Druid Burrow', 144, 106, { toZone: 'bram_druid', toX: back(8, 8).x, toY: back(8, 8).y, sprite: 'sign_hall' });
  m.add('door', 'Cleric Burrow', 112, 89, { toZone: 'bram_cleric', toX: back(8, 8).x, toY: back(8, 8).y, sprite: 'sign_hall' });
  m.add('door', 'Berry\'s Stores', 152, 108, { toZone: 'bram_shop', toX: back(8, 8).x, toY: back(8, 8).y, sprite: 'sign_inn' });
  m.add('spawn', 'green', HOMES.halfling.tx, HOMES.halfling.ty);
  m.add('bind', 'bramblebrook-green', 120, 96);
  m.add('npc', 'posy', 136, 88, { defId: 'posy', sprite: 'posy' });
  m.add('prop', 'fire', 116, 92, { sprite: 'firepit' });
  m.add('sign', 'Bramblebrook', 104, 60, {
    sprite: 'sign_hall',
    text: 'Bramblebrook, the halfling town in the river valleys under Ironhollow Keep. Mayor Posy keeps the green. The burrows sell drills. Nothing is learned by growing. North is Ironhollow. South is Saltmere and the coast. West is Ashdeep. East is the wood that becomes Canipure. The green is safe. The rows are not.',
  });
  m.add('label', 'Bramblebrook', 128, 74);
  m.add('label', 'The Brook Fields', 70, 180);
  const map = finishTown(m, g, solid, safe, scenery, 'bramblebrook');
  return { map, halls };
}

function buildSaltmere() {
  const g = grid(W, H, T.GRASS);
  const solid = grid(W, H, 0);
  const safe = grid(W, H, 0);
  const road = grid(W, H, 0);
  noise(g, 83, (_x, y, n) => (y > 150 ? (n < 0.5 ? T.SAND : T.GRASS_B) : n < 0.5 ? T.GRASS : n < 0.75 ? T.GRASS_B : T.FARM));
  for (let y = 170; y < H - 1; y++) {
    for (let x = 1; x < W - 1; x++) {
      const shore = 188 + Math.floor(hash(x, 3, 4) * 8);
      if (y > shore) {
        g[y][x] = (x + y) % 2 === 0 ? T.WATER : T.WATER_B;
        solid[y][x] = 1;
      }
    }
  }
  const scenery = paintScenery(g, solid, road, safe, (_x, y, roll) => {
    if (y < 160 && roll > 0.97) return { frame: SC.TREE, solid: true, kind: 'tree' };
    if (roll < 0.015) return { frame: SC.ROCK_SMALL, solid: true, kind: 'rock' };
    return null;
  });
  stroke(g, solid, road, scenery.grid, [[128, 6], [128, 40], [128, 140]], 1);
  stroke(g, solid, road, scenery.grid, [[180, 8], [180, 40], [160, 80]], 1);
  stroke(g, solid, road, scenery.grid, [[128, 100], [40, 120], [16, 140]], 1);
  for (let y = 150; y <= 168; y++) {
    for (let x = 112; x <= 144; x++) {
      g[y][x] = T.DOCK;
      solid[y][x] = 0;
      road[y][x] = 1;
      scenery.grid[y][x] = 0;
    }
  }
  wallBox(g, solid, safe, 80, 36, 176, 112, T.STONE, T.PATH, [
    [120, 36, 16, 1],
    [120, 112, 16, 1],
    [176, 70, 1, 12],
  ]);
  clearPatch(scenery, 81, 37, 175, 111);
  frameGate(g, solid, 120, 36, 16, 1);
  frameGate(g, solid, 120, 112, 16, 1);
  frameGate(g, solid, 176, 70, 1, 12);
  layGround(g, solid, 82, 38, 174, 110, T.COBBLE);
  stampBuilding(g, solid, scenery, 96, 48, 8, 7, 'human', { enter: true, doorX: 100 });
  stampBuilding(g, solid, scenery, 148, 48, 8, 7, 'human', { enter: true, doorX: 152 });
  dressTown(g, solid, road, scenery, {
    name: 'Saltmere',
    style: 'human',
    min: 1,
    reserved: [[128, 72], [140, 80], [112, 96], [100, 54], [152, 54], [160, 78]],
    houses: [
      { x: 88, y: 80, w: 7, h: 6 },
      { x: 156, y: 80, w: 7, h: 6 },
    ],
    streets: [[84, 66, 172, 67]],
    lamps: [[92, 68], [164, 68]],
    gardens: [{ x: 88, y: 96, w: 8, h: 5, floor: T.GRASS }],
  });
  const m = maker('saltmere', 'Saltmere', 'The Salt Coast');
  const halls = [];
  hall(halls, 'salt_shop', 'Harbor Stores', 'saltmere', 152, 54, 'pell', 'pell', 'Captain Pell sells harbor stores and the coast charts. The door returns to Saltmere.');
  m.add('door', 'To Veilspire', 128, 8, { toZone: 'veilspire', toX: feet(128, 236).x, toY: feet(128, 236).y, sprite: 'sign_wilds' });
  m.add('door', 'To Bramblebrook', 180, 10, { toZone: 'bramblebrook', toX: feet(128, 236).x, toY: feet(128, 236).y, sprite: 'sign_wilds' });
  m.add('door', 'To Valdoria', 16, 140, { toZone: 'valdoria', toX: feet(128, 236).x, toY: feet(128, 236).y, sprite: 'sign_wilds' });
  m.add('door', 'Harbor Stores', 152, 54, { toZone: 'salt_shop', toX: feet(8, 8).x, toY: feet(8, 8).y, sprite: 'sign_inn' });
  m.add('spawn', 'yard', 128, 72);
  m.add('bind', 'saltmere-yard', 116, 80);
  m.add('npc', 'maren', 140, 68, { defId: 'maren', sprite: 'maren' });
  m.add('prop', 'banner', 128, 48, { sprite: 'banner' });
  m.add('sign', 'Saltmere', 96, 44, {
    sprite: 'sign_hall',
    text: 'Saltmere Castle, on the south coast. Lady Maren Saltmere keeps the harbor and answers to King Aldric Valdor, as Ironhollow Keep does. North is the mist road to Veilspire, and the river road to Bramblebrook. West is Valdoria. The south pier is the ferry to Vescara. The beach below the dock is wrecker ground. The yard is safe.',
  });
  m.add('label', 'Saltmere', 128, 90);
  m.add('label', 'The Salt Coast', 70, 160);
  const map = finishTown(m, g, solid, safe, scenery, 'saltmere');
  return { map, halls };
}

function buildBadlands() {
  const g = grid(W, H, T.SAND);
  const solid = grid(W, H, 0);
  const safe = grid(W, H, 0);
  const road = grid(W, H, 0);
  noise(g, 91, (_x, y, n) => (n < 0.4 ? T.SAND : n < 0.65 ? T.MUD : n < 0.85 ? T.ROCK_GROUND : T.GRASS_B));
  const scenery = paintScenery(g, solid, road, safe, (_x, _y, roll) => (roll < 0.025 ? { frame: SC.ROCK, solid: true, kind: 'rock' } : null));
  stroke(g, solid, road, scenery.grid, [[128, 6], [128, 80], [128, 250]], 1);
  stroke(g, solid, road, scenery.grid, [[128, 80], [220, 100], [248, 120]], 1);
  wallBox(g, solid, safe, 88, 28, 168, 96, T.PALISADE, T.MUD, [
    [120, 28, 16, 1],
    [120, 96, 16, 1],
  ]);
  clearPatch(scenery, 89, 29, 167, 95);
  frameGate(g, solid, 120, 28, 16, 1);
  frameGate(g, solid, 120, 96, 16, 1);
  layGround(g, solid, 90, 30, 166, 94, T.MUD);
  stampBuilding(g, solid, scenery, 104, 40, 8, 7, 'ogre', { enter: true, doorX: 108 });
  stampBuilding(g, solid, scenery, 140, 40, 8, 7, 'ogre', { enter: false });
  dressTown(g, solid, road, scenery, {
    name: 'Grokthul Watch',
    style: 'ogre',
    min: 1,
    reserved: [[128, 60], [116, 72], [108, 46], [150, 70], [100, 80]],
    houses: [
      { x: 96, y: 70, w: 8, h: 7 },
      { x: 148, y: 70, w: 8, h: 7 },
    ],
    streets: [[92, 56, 164, 57]],
    lamps: [[100, 58], [156, 58]],
    gardens: [],
  });
  const m = maker('badlands', 'Grokthul Watch', 'The Ogre Badlands');
  m.add('door', 'To Grokthul Hold', 128, 8, { toZone: 'grokthul', toX: feet(128, 236).x, toY: feet(128, 236).y, sprite: 'sign_wilds' });
  m.add('door', 'To the Grokthul Peaks', 246, 120, { toZone: 'grokthul_peaks', toX: feet(20, 140).x, toY: feet(20, 140).y, sprite: 'sign_wilds' });
  m.add('spawn', 'watch', 128, 60);
  m.add('bind', 'badland-watch', 116, 68);
  m.add('npc', 'rukka', 140, 58, { defId: 'rukka', sprite: 'rukka' });
  m.add('prop', 'fire', 112, 64, { sprite: 'firepit' });
  m.add('sign', 'Grokthul Watch', 100, 36, {
    sprite: 'sign_hall',
    text: 'Grokthul Watch, a safe yard on the edge of the badlands. The Zorvath clan rules the dry ground south of here. They are enemies of the Grokthul, and they are not Vargan Frostfang\'s ogres. North returns to Grokthul Hold. East climbs toward the Grokthul Peaks. Hares by the gate. Raiders further out. Warlord Zorvath keeps the far camp.',
  });
  m.add('label', 'Grokthul Watch', 128, 48);
  m.add('label', 'The Ogre Badlands', 70, 170);
  const map = finishTown(m, g, solid, safe, scenery, 'badlands');
  return { map, halls: [] };
}

export function buildPhase3() {
  const ash = buildAshdeep();
  const veil = buildVeilspire();
  const deep = buildDeeproad();
  const brook = buildBramblebrook();
  const salt = buildSaltmere();
  const bad = buildBadlands();
  const maps = [ash.map, ...ash.halls, veil.map, deep.map, brook.map, ...brook.halls, salt.map, ...salt.halls, bad.map];
  return {
    maps,
    charts: {
      ashdeep: { zone: 'ashdeep', x: 74, y: 30, w: 109, h: 97 },
      ashdeep_slopes: { zone: 'ashdeep', x: 16, y: 140, w: 224, h: 100 },
      veilspire: { zone: 'veilspire', x: 82, y: 34, w: 93, h: 85 },
      mist_peak: { zone: 'veilspire', x: 30, y: 120, w: 196, h: 110 },
      deeproad: { zone: 'deeproad', x: 16, y: 16, w: 224, h: 224 },
      bramblebrook: { zone: 'bramblebrook', x: 90, y: 50, w: 85, h: 81 },
      brook_fields: { zone: 'bramblebrook', x: 16, y: 140, w: 224, h: 100 },
      saltmere: { zone: 'saltmere', x: 74, y: 30, w: 109, h: 89 },
      salt_coast: { zone: 'saltmere', x: 16, y: 120, w: 224, h: 70 },
      zorvath_watch: { zone: 'badlands', x: 82, y: 22, w: 93, h: 81 },
      badlands: { zone: 'badlands', x: 16, y: 110, w: 224, h: 130 },
    },
  };
}
