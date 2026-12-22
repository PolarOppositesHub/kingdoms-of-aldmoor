/**
 * Vescara, southeast across the Sundering Sea.
 * Zasar, the Scalebreak, Sunder Landing, the Dread March, and Morzul.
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

const SC = { ROCK: 7, ROCK_SMALL: 8, BUSH: 10, BUSH_DARK: 12, TREE: 5 };

export const HOMES = {
  zasarizian: { zone: 'zasar', tx: 128, ty: 200 },
};

function noise(g, salt, paints) {
  for (let y = 0; y < H; y++) {
    for (let x = 0; x < W; x++) g[y][x] = paints(x, y, hash(x, y, salt));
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

function scrub(x, y, roll) {
  if (Math.abs(x - 128) < 5) return null;
  if (roll < 0.03) return { frame: SC.ROCK, solid: true, kind: 'rock' };
  if (roll > 0.97) return { frame: SC.BUSH_DARK, solid: true, kind: 'bush' };
  return null;
}

function buildZasar() {
  const g = grid(W, H, T.SAND);
  const solid = grid(W, H, 0);
  const safe = grid(W, H, 0);
  const road = grid(W, H, 0);
  noise(g, 71, (_x, y, n) => (y > 150 ? (n < 0.45 ? T.SAND : T.GRASS_B) : n < 0.4 ? T.ROCK_GROUND : n < 0.7 ? T.SAND : T.GRASS_B));
  const scenery = paintScenery(g, solid, road, safe, scrub);
  stroke(g, solid, road, scenery.grid, [[128, 8], [128, 80], [128, 168]], 2);
  yard(g, solid, safe, scenery, 72, 168, 184, 236, T.STONE, T.COBBLE, [[120, 168, 16, 1]]);
  const halls = [];
  const doors = [
    [84, 180, 'zas_warrior', 'Scale Hall', 'sszar', 'Axes, a kick, and a heavy swing. Sszar sells them. The door returns to Zasar.'],
    [116, 180, 'zas_berserk', 'Rage Pit', 'rassk', 'Two hatchets and the rage that follows a blow. Rassk sells them. The door returns to Zasar.'],
    [148, 180, 'zas_shaman', 'Mystic Circle', 'issha', 'A slow, a mend, and a burn that stays. Issha sells the rites. The door returns to Zasar.'],
    [84, 212, 'zas_cleric', 'Amber Shrine', 'caliss', 'A quiet mend and a harder word for bones. Caliss sells the pages. The door returns to Zasar.'],
    [116, 212, 'zas_warden', 'Thorn Lodge', 'syla', 'A staff, a wolf, and a light mend. Syla sells them. The door returns to Zasar.'],
    [148, 212, 'zas_shop', 'Kesh\'s Stores', 'kesh', 'Rations, bandages, and the charts of Vescara. The door returns to Zasar.'],
  ];
  for (const [tx, ty, id, title, npc, blurb] of doors) {
    stampBuilding(g, solid, scenery, tx - 4, ty - 6, 8, 7, 'ogre', { enter: true, doorX: tx });
    hall(halls, id, title, 'zasar', tx, ty, npc, npc, blurb);
  }
  dressTown(g, solid, road, scenery, {
    name: 'Zasar',
    style: 'ogre',
    min: 0,
    reserved: doors.map(([tx, ty]) => [tx, ty]).concat([[128, 200], [108, 196], [140, 204]]),
    houses: [{ x: 96, y: 196, w: 7, h: 6 }],
    streets: [[80, 198, 176, 199]],
    lamps: [[88, 174], [160, 174]],
    gardens: [],
  });
  const m = maker('zasar', 'Zasar', 'The Tribal Lands');
  const back = feet(8, 8);
  for (const [tx, ty, id, title] of doors) {
    m.add('door', title, tx, ty, { toZone: id, toX: back.x, toY: back.y, sprite: 'sign_hall' });
  }
  m.add('door', 'To the Scalebreak', 128, 8, { toZone: 'scalebreak', toX: feet(128, 240).x, toY: feet(128, 240).y, sprite: 'sign_wilds' });
  m.add('spawn', 'circle', HOMES.zasarizian.tx, HOMES.zasarizian.ty);
  m.add('bind', 'zasar-circle', 120, 204);
  m.add('npc', 'vessk', 140, 196, { defId: 'vessk', sprite: 'vessk' });
  m.add('npc', 'skarn', 100, 204, { defId: 'skarn', sprite: 'skarn' });
  m.add('prop', 'fire', 128, 208, { sprite: 'firepit' });
  m.add('prop', 'forge', 96, 208, { sprite: 'forge' });
  m.add('sign', 'Zasar', 88, 174, {
    sprite: 'sign_hall',
    text: 'Zasar, seat of the Zasarizians. Chieftain Vessk keeps the circle. Dust lizards and scrub hares stand just north of the gate. The Scalebreak is the hunting ground beyond. Drills are bought in the halls. Scale armor is Skarn\'s, and only ours. The circle is safe.',
  });
  m.add('label', 'Zasar', 128, 188);
  m.add('label', 'The Tribal Lands', 70, 80);
  return { map: finishTown(m, g, solid, safe, scenery, 'zasar'), halls };
}

function buildScalebreak() {
  const g = grid(W, H, T.ROCK_GROUND);
  const solid = grid(W, H, 0);
  const safe = grid(W, H, 0);
  const road = grid(W, H, 0);
  noise(g, 73, (_x, _y, n) => (n < 0.45 ? T.ROCK_GROUND : n < 0.75 ? T.SAND : T.GRASS_B));
  const scenery = paintScenery(g, solid, road, safe, (x, y, roll) => {
    if (Math.abs(x - 128) < 5 || (y > 80 && y < 140 && x > 200)) return null;
    if (roll < 0.035) return { frame: SC.ROCK, solid: true, kind: 'rock' };
    if (roll > 0.975) return { frame: SC.BUSH, solid: true, kind: 'bush' };
    return null;
  });
  stroke(g, solid, road, scenery.grid, [[128, 8], [128, 128], [128, 248]], 2);
  stroke(g, solid, road, scenery.grid, [[128, 140], [200, 140], [246, 140]], 2);
  for (let y = 28; y <= 52; y++) {
    for (let x = 28; x <= 52; x++) {
      safe[y][x] = 1;
      solid[y][x] = 0;
      g[y][x] = T.PATH;
      if (scenery.grid[y]) scenery.grid[y][x] = 0;
    }
  }
  const m = maker('scalebreak', 'Scale Watch', 'The Scalebreak');
  m.add('door', 'To Zasar', 128, 246, { toZone: 'zasar', toX: feet(128, 16).x, toY: feet(128, 16).y, sprite: 'sign_wilds' });
  m.add('door', 'To Sunder Landing', 246, 140, { toZone: 'sunder_landing', toX: feet(16, 140).x, toY: feet(16, 140).y, sprite: 'sign_wilds' });
  m.add('sign', 'Scale Watch', 36, 32, {
    sprite: 'sign_wilds',
    text: 'Scale Watch. A fire in the ridges, safe enough to sit. Stags keep to the grass around it. The road itself does not.',
  });
  m.add('sign', 'The Scalebreak', 112, 40, {
    sprite: 'sign_wilds',
    text: 'The Scalebreak. Hunting ground of Zasar. Stags on the ridges, jackals in the scrub, and Scalemaw where the rocks close. South returns to Zasar. East is Sunder Landing and the sea.',
  });
  m.add('label', 'The Scalebreak', 70, 160);
  return { map: finishWild(m, g, solid, safe, scenery), halls: [] };
}

function buildLanding() {
  const g = grid(W, H, T.SAND);
  const solid = grid(W, H, 0);
  const safe = grid(W, H, 0);
  const road = grid(W, H, 0);
  noise(g, 77, (_x, y, n) => (y < 40 ? T.SAND : n < 0.55 ? T.SAND : T.GRASS_B));
  for (let y = 1; y < 28; y++) {
    for (let x = 1; x < W - 1; x++) {
      if (x >= 148 && x <= 176) continue;
      g[y][x] = (x + y) % 2 === 0 ? T.WATER : T.WATER_B;
      solid[y][x] = 1;
    }
  }
  for (let y = 4; y <= 36; y++) {
    for (let x = 148; x <= 176; x++) {
      g[y][x] = T.DOCK;
      solid[y][x] = 0;
      safe[y][x] = 1;
    }
  }
  for (let y = 196; y <= 222; y++) {
    for (let x = 4; x <= 28; x++) {
      g[y][x] = T.DOCK;
      solid[y][x] = 0;
      safe[y][x] = 1;
    }
  }
  const scenery = paintScenery(g, solid, road, safe, (x, y, roll) => {
    if (y < 40 || Math.abs(x - 128) < 6 || Math.abs(x - 160) < 6) return null;
    if (roll < 0.02) return { frame: SC.ROCK_SMALL, solid: true, kind: 'rock' };
    return null;
  });
  stroke(g, solid, road, scenery.grid, [[160, 30], [160, 90], [128, 120], [128, 248]], 2);
  stroke(g, solid, road, scenery.grid, [[16, 140], [80, 140], [128, 148]], 2);
  stroke(g, solid, road, scenery.grid, [[128, 176], [80, 196], [16, 209]], 2);
  yard(g, solid, safe, scenery, 88, 112, 176, 176, T.STONE, T.COBBLE, [
    [120, 112, 16, 1],
    [120, 176, 16, 1],
    [88, 140, 1, 12],
  ]);
  stampBuilding(g, solid, scenery, 104, 128, 8, 7, 'human', { enter: true, doorX: 108 });
  stampBuilding(g, solid, scenery, 140, 128, 8, 7, 'ogre', { enter: false });
  dressTown(g, solid, road, scenery, {
    name: 'Sunder Landing',
    style: 'human',
    min: 0,
    reserved: [[128, 148], [108, 134], [160, 20], [12, 209], [16, 140]],
    houses: [{ x: 128, y: 150, w: 7, h: 6 }],
    streets: [[96, 146, 168, 147]],
    lamps: [[100, 120], [164, 120]],
    gardens: [],
  });
  const m = maker('sunder_landing', 'Sunder Landing', 'The Harbor Road');
  const halls = [];
  hall(halls, 'sunder_shop', 'Harbor Stores', 'sunder_landing', 108, 134, 'brask', 'brask', 'Brask keeps rations and the landing charts. The door returns to the fort.');
  m.add('door', 'Harbor Stores', 108, 134, { toZone: 'sunder_shop', toX: feet(8, 8).x, toY: feet(8, 8).y, sprite: 'sign_inn' });
  m.add('door', 'Ferry to Saltmere', 160, 10, { toZone: 'saltmere', toX: feet(128, 240).x, toY: feet(128, 240).y, sprite: 'sign_wilds' });
  m.add('door', 'Ferry to Eldenmoor', 10, 209, { toZone: 'eldenmoor', toX: feet(240, 209).x, toY: feet(240, 209).y, sprite: 'sign_wilds' });
  m.add('door', 'To the Scalebreak', 10, 140, { toZone: 'scalebreak', toX: feet(236, 140).x, toY: feet(236, 140).y, sprite: 'sign_wilds' });
  m.add('door', 'To the Dread March', 128, 246, { toZone: 'dread_march', toX: feet(128, 16).x, toY: feet(128, 16).y, sprite: 'sign_wilds' });
  m.add('spawn', 'fort', 128, 148);
  m.add('bind', 'sunder-fort', 140, 156);
  m.add('npc', 'isk', 164, 24, { defId: 'isk', sprite: 'isk' });
  m.add('prop', 'banner', 128, 124, { sprite: 'banner' });
  m.add('sign', 'Sunder Landing', 96, 118, {
    sprite: 'sign_hall',
    text: 'Sunder Landing, fortified port of Vescara. The north pier is the ferry to Saltmere. The west road, level with the fort, is the Scalebreak and Zasar. The southwest pier is the ferry to Eldenmoor. Both ships come back to the pier they left. South is the north end of the Dread March. Morzul is the far, south end of that march. The fort is safe. The road is not.',
  });
  m.add('sign', 'North pier', 168, 16, {
    sprite: 'sign_wilds',
    text: 'Sundering ferry to Saltmere, on the south coast of Maerthun. Step on the ship when you mean to go. It returns to this pier.',
  });
  m.add('sign', 'Southwest pier', 22, 200, {
    sprite: 'sign_wilds',
    text: 'Sundering ferry to Eldenmoor, on Vaelmoor. This is not the golden trade route. That ship still ties at Valdoria. This one returns to this pier. The Scalebreak road is the west track further north.',
  });
  m.add('label', 'Sunder Landing', 128, 100);
  return { map: finishTown(m, g, solid, safe, scenery, 'sunder'), halls };
}

function buildDread() {
  const g = grid(W, H, T.ROCK_GROUND);
  const solid = grid(W, H, 0);
  const safe = grid(W, H, 0);
  const road = grid(W, H, 0);
  noise(g, 79, (_x, _y, n) => (n < 0.5 ? T.ROCK_GROUND : n < 0.8 ? T.DUNGEON : T.MUD));
  const scenery = paintScenery(g, solid, road, safe, (x, roll) => {
    if (Math.abs(x - 128) < 5) return null;
    if (roll < 0.04) return { frame: SC.ROCK, solid: true, kind: 'rock' };
    return null;
  });
  stroke(g, solid, road, scenery.grid, [[128, 8], [128, 128], [128, 248]], 2);
  yard(g, solid, safe, scenery, 96, 40, 160, 88, T.PALISADE, T.MUD, [
    [120, 40, 16, 1],
    [120, 88, 16, 1],
  ]);
  const m = maker('dread_march', 'Cinder Rest', 'The Dread March');
  m.add('door', 'To Sunder Landing', 128, 8, { toZone: 'sunder_landing', toX: feet(128, 236).x, toY: feet(128, 236).y, sprite: 'sign_wilds' });
  m.add('door', 'To Morzul', 128, 246, { toZone: 'morzul', toX: feet(128, 16).x, toY: feet(128, 16).y, sprite: 'sign_wilds' });
  m.add('bind', 'cinder-rest', 128, 60);
  m.add('npc', 'cinder', 140, 56, { defId: 'cinder', sprite: 'cinder' });
  m.add('prop', 'fire', 116, 64, { sprite: 'firepit' });
  m.add('sign', 'The Dread March', 104, 44, {
    sprite: 'sign_wilds',
    text: 'The Dread March. Ash between the harbor and the Shadow King. Cinder Rest is the safe fire. North returns to Sunder Landing. South is Morzul. The Pale Cantor walks the middle of the march and does not hurry back.',
  });
  m.add('label', 'The Dread March', 70, 160);
  m.add('label', 'Cinder Rest', 128, 36);
  return { map: finishWild(m, g, solid, safe, scenery), halls: [] };
}

function chasm(g, solid, scenery, cx, cy, rx, ry) {
  for (let y = cy - ry; y <= cy + ry; y++) {
    for (let x = cx - rx; x <= cx + rx; x++) {
      if (!g[y] || x < 2 || y < 2 || x >= W - 2 || y >= H - 2) continue;
      const dx = (x - cx) / rx;
      const dy = (y - cy) / ry;
      if (dx * dx + dy * dy > 1) continue;
      g[y][x] = T.CAVE;
      solid[y][x] = 1;
      if (scenery?.grid?.[y]) scenery.grid[y][x] = 0;
    }
  }
}

function buildMorzul() {
  const g = grid(W, H, T.DUNGEON);
  const solid = grid(W, H, 0);
  const safe = grid(W, H, 0);
  const road = grid(W, H, 0);
  noise(g, 83, (_x, y, n) => (y > 170 ? (n < 0.6 ? T.ROCK_GROUND : T.DUNGEON) : n < 0.55 ? T.DUNGEON : T.ROCK_GROUND));
  const scenery = paintScenery(g, solid, road, safe, (x, y, roll) => {
    if (Math.abs(x - 128) < 6 || y > 180) return null;
    if (roll < 0.03) return { frame: SC.ROCK, solid: true, kind: 'rock' };
    return null;
  });
  stroke(g, solid, road, scenery.grid, [[128, 8], [128, 48], [128, 180], [128, 248]], 2);
  chasm(g, solid, scenery, 196, 64, 28, 18);
  yard(g, solid, safe, scenery, 72, 184, 184, 240, T.STONE, T.COBBLE, [[120, 184, 16, 1]]);
  stampBuilding(g, solid, scenery, 96, 200, 8, 7, 'darkelf', { enter: true, doorX: 100 });
  stampBuilding(g, solid, scenery, 140, 200, 8, 7, 'darkelf', { enter: false });
  dressTown(g, solid, road, scenery, {
    name: 'Morzul Camp',
    style: 'darkelf',
    min: 0,
    reserved: [[128, 210], [112, 208], [100, 206], [150, 80]],
    houses: [{ x: 148, y: 214, w: 7, h: 6 }],
    streets: [[80, 212, 176, 213]],
    lamps: [[88, 190], [168, 190]],
    gardens: [],
  });
  const m = maker('morzul', 'Morzul', 'The Throne Road');
  const halls = [];
  hall(halls, 'morzul_shop', 'Camp Stores', 'morzul', 100, 206, 'nim', 'nim', 'Nim sells rations and the Morzul chart. The door returns to the camp.');
  m.add('door', 'Camp Stores', 100, 206, { toZone: 'morzul_shop', toX: feet(8, 8).x, toY: feet(8, 8).y, sprite: 'sign_inn' });
  m.add('door', 'To the Dread March', 128, 8, { toZone: 'dread_march', toX: feet(128, 236).x, toY: feet(128, 236).y, sprite: 'sign_wilds' });
  m.add('sign', 'North gate', 112, 16, {
    sprite: 'sign_wilds',
    text: 'North gate of Morzul. The door is the south end of the Dread March. The throne is south of this gate. The camp is further south. The sealed vault is east of the throne road.',
  });
  m.add('spawn', 'camp', 128, 214);
  m.add('bind', 'morzul-camp', 140, 220);
  m.add('npc', 'vel', 116, 208, { defId: 'vel', sprite: 'vel' });
  m.add('prop', 'fire', 132, 224, { sprite: 'firepit' });
  m.add('prop', 'banner', 128, 52, { sprite: 'banner' });
  m.add('sign', 'Morzul camp', 84, 190, {
    sprite: 'sign_hall',
    text: 'A camp under the walls of Morzul, city of the Shadow King. The yard is safe. North, the road climbs to the throne. King Vaelen the Undying sits it, and he is a long time coming back. Read the stones. Do not try the vault.',
  });
  m.add('sign', 'Mural of the binding', 108, 96, {
    sprite: 'sign_hall',
    text: 'A mural in cracked obsidian. Scales older than crowns coil under a city that is not yet built. The Kharn cut the same warning in their lost hold: under Morzul, a thing older than the gods turns in its sleep.',
  });
  m.add('sign', 'Tablet of the Shadow King', 148, 70, {
    sprite: 'sign_hall',
    text: 'A tablet at the foot of the throne road. "Vaelen took the shadow crown and called himself undying. He is a king. He is not the sleeper. The sleeper was bound before the gods had names."',
  });
  m.add('sign', 'The sealed vault', 168, 78, {
    sprite: 'sign_hall',
    text: 'The lip of a sealed chasm. No stair. No keyhole a hand can use. Heat without fire comes up through the seal. Whatever sleeps under Morzul is still bound. The stones in Kharn Dolum named this place, and they were right to be afraid.',
  });
  m.add('label', 'Morzul', 128, 40);
  m.add('label', 'The Camp', 128, 176);
  return { map: finishTown(m, g, solid, safe, scenery, 'morzul'), halls };
}

export function linkVescara(maps) {
  const byId = Object.fromEntries(maps.map((map) => [map.id, map]));
  const salt = byId.saltmere;
  const elden = byId.eldenmoor;
  if (!salt || !elden) throw new Error('Vescara ferries need Saltmere and Eldenmoor');
  for (let y = 150; y <= 248; y++) {
    for (let x = 120; x <= 136; x++) {
      salt.ground[y][x] = T.DOCK;
      salt.solid[y][x] = 0;
      if (salt.safe?.[y]) salt.safe[y][x] = 1;
      if (salt.scenery?.[y]) salt.scenery[y][x] = 0;
    }
  }
  salt.objects.push({
    kind: 'door',
    name: 'Sundering ferry',
    x: feet(128, 246).x,
    y: feet(128, 246).y,
    toZone: 'sunder_landing',
    toX: feet(160, 16).x,
    toY: feet(160, 16).y,
    sprite: 'sign_wilds',
  });
  salt.objects.push({
    kind: 'sign',
    name: 'Sundering pier',
    x: feet(112, 156).x,
    y: feet(112, 156).y,
    sprite: 'sign_wilds',
    text: 'The Sundering ferry. The pier runs south to the ship. It crosses to Sunder Landing on Vescara. The same ship comes back. Eldenmoor keeps the other crossing.',
  });
  for (let x = 210; x <= 248; x++) {
    for (const y of [207, 208, 209, 210]) {
      if (!elden.ground[y]) continue;
      elden.ground[y][x] = T.DOCK;
      elden.solid[y][x] = 0;
      if (elden.safe?.[y]) elden.safe[y][x] = 1;
      if (elden.scenery?.[y]) elden.scenery[y][x] = 0;
    }
  }
  elden.objects.push({
    kind: 'door',
    name: 'Sundering ferry',
    x: feet(244, 209).x,
    y: feet(244, 209).y,
    toZone: 'sunder_landing',
    toX: feet(16, 48).x,
    toY: feet(16, 48).y,
    sprite: 'sign_wilds',
  });
  elden.objects.push({
    kind: 'sign',
    name: 'Sundering ferry',
    x: feet(220, 204).x,
    y: feet(220, 204).y,
    sprite: 'sign_wilds',
    text: 'A second ship, past the golden trade route. This one crosses the Sundering Sea to Sunder Landing on Vescara. It is not the ship to Valdoria. It comes back to this dock.',
  });
}

export function buildPhase5() {
  const zasar = buildZasar();
  const scale = buildScalebreak();
  const landing = buildLanding();
  const dread = buildDread();
  const morzul = buildMorzul();
  const maps = [zasar.map, ...zasar.halls, scale.map, landing.map, ...landing.halls, dread.map, morzul.map, ...morzul.halls];
  return {
    maps,
    charts: {
      zasar: { zone: 'zasar', x: 66, y: 162, w: 125, h: 81 },
      tribal_lands: { zone: 'zasar', x: 16, y: 16, w: 224, h: 150 },
      scalebreak: { zone: 'scalebreak', x: 16, y: 16, w: 224, h: 224 },
      sunder_landing: { zone: 'sunder_landing', x: 16, y: 16, w: 224, h: 224 },
      sunder_fort: { zone: 'sunder_landing', x: 82, y: 106, w: 101, h: 77 },
      dread_march: { zone: 'dread_march', x: 16, y: 16, w: 224, h: 224 },
      cinder_rest: { zone: 'dread_march', x: 90, y: 34, w: 77, h: 61 },
      morzul: { zone: 'morzul', x: 16, y: 16, w: 224, h: 170 },
      morzul_camp: { zone: 'morzul', x: 66, y: 178, w: 125, h: 69 },
    },
  };
}
