import { readdirSync, readFileSync } from 'node:fs';
import { join } from 'node:path';
import { describe, expect, it } from 'vitest';
import { loadContent } from './content';
import { applyIntent } from './intents';
import { alignNamedBuildingExits } from './buildingExits';
import { bodyBlocked, parseTiledMap, tryMove, type TiledJson } from './map';
import { pickRegularMob, simulateCharmFight, simulateSoloFight } from './combatSim';
import { blankActor, configurePlayer, createWorld, getPlayer } from './state';
import { SAVE_VERSION } from './save';
import { maxFocus, maxMana } from './formulas';
import { step } from './step';
import type { MapData } from './types';

const content = loadContent();
const CLASSES = ['warrior', 'berserker', 'rogue', 'wizard', 'cleric', 'enchanter', 'druid', 'shaman', 'paladin', 'ranger', 'warden', 'magician'] as const;
const PURE_DPS = new Set(['ranger', 'rogue', 'berserker', 'wizard']);
const HEALERS = new Set(['cleric', 'druid', 'shaman', 'enchanter']);

function load(zone: string) {
  const path = zone === 'hoffender' ? join(process.cwd(), 'src', 'assets', 'hoffender.tmj') : join(process.cwd(), 'src', 'assets', 'zones', `${zone}.tmj`);
  return parseTiledMap(JSON.parse(readFileSync(path, 'utf8')) as TiledJson);
}

function loadAll() {
  const maps = new Map<string, MapData>();
  maps.set('hoffender', load('hoffender'));
  for (const file of readdirSync(join(process.cwd(), 'src/assets/zones')).filter((name) => name.endsWith('.tmj'))) {
    const map = parseTiledMap(JSON.parse(readFileSync(join(process.cwd(), 'src/assets/zones', file), 'utf8')) as TiledJson);
    maps.set(map.zoneId, map);
  }
  alignNamedBuildingExits(maps);
  return maps;
}

function arena(): MapData {
  const width = 20;
  const height = 20;
  return {
    width,
    height,
    tileWidth: 16,
    collision: new Uint8Array(width * height),
    swim: new Uint8Array(width * height),
    safe: new Uint8Array(width * height),
    ground: new Uint16Array(width * height).fill(1),
    scenery: new Uint8Array(width * height),
    spawns: [],
    bind: { x: 80, y: 80 },
    zoneId: 'test',
    townName: 'Test',
    wildsName: 'Test',
  };
}

function walkTo(map: MapData, from: { x: number; y: number }, to: { x: number; y: number }) {
  let x = from.x;
  let y = from.y;
  for (let i = 0; i < 80; i++) {
    const dx = Math.sign(to.x - x) * 4;
    const dy = Math.sign(to.y - y) * 4;
    if (dx === 0 && dy === 0) break;
    const moved = tryMove(map, x, y, dx, dy, 5, 3, false, undefined, false);
    if (moved.x === x && moved.y === y) break;
    x = moved.x;
    y = moved.y;
    if (Math.hypot(to.x - x, to.y - y) < 8) break;
  }
  return Math.hypot(to.x - x, to.y - y);
}

describe('v0.4.2 combat and traversal', () => {
  it('keeps SAVE_VERSION 3 and lets every loaded ability fire when ready', () => {
    expect(SAVE_VERSION).toBe(3);
    expect(Object.keys(content.abilities).length).toBe(173);
    const map = arena();
    for (const ability of Object.values(content.abilities)) {
      const classId = ability.classId ?? ability.classes?.[0];
      if (!classId || !content.classes[classId]) continue;
      const state = createWorld(content, map, 3, true);
      configurePlayer(state, content, classId);
      state.prologue = 'done';
      state.level = Math.max(state.level, ability.level);
      const player = getPlayer(state);
      player.level = state.level;
      player.x = 80;
      player.y = 80;
      state.learned = [...new Set([...state.learned, ability.id])];
      state.loadout = [ability.id, '', '', '', ''];
      state.mana = Math.max(state.mana, maxMana(content, classId, state.level, state.stats), ability.mana ?? 0);
      state.maxMana = Math.max(state.maxMana, state.mana);
      state.focusMax = Math.max(state.focusMax, maxFocus(content, classId, state.level), ability.mana ?? 0);
      state.focus = state.focusMax;
      const kind = ability.kind ?? 'strike';
      if (ability.fromSneak) state.sneakMs = 8000;
      if (kind !== 'heal' && kind !== 'ward' && kind !== 'summon' && kind !== 'conjure') {
        const foe = blankActor({
          id: 'foe',
          kind: 'mob',
          defId: 'night_spider',
          name: 'night spider',
          sprite: 'spider',
          x: 96,
          y: 80,
          hp: 40,
          maxHp: 40,
          level: 1,
        });
        state.actors.push(foe);
        state.targetId = foe.id;
      }
      const beforeMana = state.mana;
      const beforeFocus = state.focus;
      applyIntent(state, { type: 'ability', id: ability.id }, content, map);
      const spent = state.mana < beforeMana || state.focus < beforeFocus || (ability.mana ?? 0) <= 0 || content.classes[classId]?.resource === 'none';
      expect(spent || (state.cooldowns[ability.id] ?? 0) > 0, `${ability.id} ${classId}`).toBe(true);
    }
  }, 30000);

  it('refuses named, rare, and higher-level charms without spending the cast', () => {
    const map = arena();
    const state = createWorld(content, map, 5, true);
    configurePlayer(state, content, 'enchanter');
    state.prologue = 'done';
    state.level = 30;
    const player = getPlayer(state);
    player.level = 30;
    player.x = 80;
    player.y = 80;
    state.learned = [...state.learned, 'borrowed_will'];
    state.loadout = ['borrowed_will', '', '', '', ''];
    state.mana = 80;
    state.maxMana = 80;
    const named = Object.values(content.mobs).find((mob) => mob.named);
    const high = Object.values(content.mobs).find((mob) => !mob.named && !mob.rare && mob.level >= 32);
    expect(named).toBeTruthy();
    const boss = blankActor({
      id: 'named',
      kind: 'mob',
      defId: named!.id,
      name: named!.name,
      sprite: 'wolf',
      x: 100,
      y: 80,
      hp: 80,
      maxHp: 80,
      level: named!.level,
    });
    state.actors.push(boss);
    state.targetId = boss.id;
    const mana = state.mana;
    applyIntent(state, { type: 'ability', id: 'borrowed_will' }, content, map);
    expect(boss.charmMs).toBe(0);
    expect(state.mana).toBe(mana);
    expect(state.cooldowns.borrowed_will ?? 0).toBe(0);
    expect(state.log.some((line) => /named|will not be charmed/i.test(line))).toBe(true);

    if (high) {
      boss.alive = false;
      const tough = blankActor({
        id: 'high',
        kind: 'mob',
        defId: high.id,
        name: high.name,
        sprite: 'wolf',
        x: 100,
        y: 80,
        hp: 80,
        maxHp: 80,
        level: high.level,
      });
      state.actors.push(tough);
      state.targetId = tough.id;
      applyIntent(state, { type: 'ability', id: 'borrowed_will' }, content, map);
      expect(tough.charmMs).toBe(0);
      expect(state.mana).toBe(mana);
      expect(state.log.some((line) => /too high a level/i.test(line))).toBe(true);
    }
  });

  it('warns when a charm is about to break and lets an enchanter finish with a charmed foe', () => {
    const map = arena();
    const state = createWorld(content, map, 8, true);
    configurePlayer(state, content, 'enchanter');
    state.prologue = 'done';
    state.level = 24;
    const player = getPlayer(state);
    player.x = 80;
    player.y = 80;
    const held = blankActor({
      id: 'held',
      kind: 'mob',
      defId: 'night_spider',
      name: 'night spider',
      sprite: 'spider',
      x: 100,
      y: 80,
      hp: 40,
      maxHp: 40,
      level: 1,
    });
    held.pet = true;
    held.charmMs = 4100;
    state.actors.push(held);
    for (let i = 0; i < 4; i++) step(state, content, map);
    expect(state.log.some((line) => line.includes('Your hold on') && line.includes('slipping'))).toBe(true);

    const fight = simulateCharmFight(content, 30, 11, 45);
    expect(fight.won, `charm fight t=${fight.seconds.toFixed(1)} hp=${fight.playerHp} mob=${fight.mobHp}`).toBe(true);
    expect(fight.seconds).toBeLessThanOrEqual(45);
  }, 30000);

  it('lets a solo rogue backstab from the front, keep late scaling, and hit harder from a flank', () => {
    const map = arena();
    const setup = (facing: 'n' | 's', level: number) => {
      const state = createWorld(content, map, 4, true);
      configurePlayer(state, content, 'rogue');
      state.prologue = 'done';
      state.level = level;
      const player = getPlayer(state);
      player.level = level;
      player.x = 80;
      player.y = 96;
      state.focus = 80;
      state.focusMax = 80;
      const ability = level >= 24 ? 'kingsbane' : 'backstab';
      state.learned = [...state.learned, ability];
      state.loadout = [ability, '', '', '', ''];
      const foe = blankActor({
        id: 'foe',
        kind: 'mob',
        defId: 'night_spider',
        name: 'night spider',
        sprite: 'spider',
        x: 80,
        y: 80,
        hp: 400,
        maxHp: 400,
        level,
        facing,
      });
      state.actors.push(foe);
      state.targetId = foe.id;
      return { state, foe, ability };
    };

    const front = setup('s', 30);
    const frontHp = front.foe.hp;
    applyIntent(front.state, { type: 'ability', id: front.ability }, content, map);
    const frontHit = frontHp - front.foe.hp;
    expect(frontHit).toBeGreaterThan(20);
    expect(front.state.log.some((line) => /front/i.test(line))).toBe(true);

    const flank = setup('n', 30);
    const flankHp = flank.foe.hp;
    applyIntent(flank.state, { type: 'ability', id: flank.ability }, content, map);
    const flankHit = flankHp - flank.foe.hp;
    expect(flankHit).toBeGreaterThan(frontHit);
    expect(flank.state.log.some((line) => /flank/i.test(line))).toBe(true);

    const early = setup('s', 18);
    applyIntent(early.state, { type: 'ability', id: early.ability }, content, map);
    expect(frontHit).toBeGreaterThan(early.foe.maxHp - early.foe.hp);
    expect(content.abilities.kingsbane?.blurb ?? '').toMatch(/front|flank/i);
  });

  it('keeps geared solo fights inside the class windows with no timeouts or deaths', () => {
    for (const level of [18, 30, 40, 50]) {
      const mob = pickRegularMob(content, level);
      for (const classId of CLASSES) {
        const fight = simulateSoloFight(content, classId, level, mob, 11, 50, { sneak: classId !== 'rogue' ? true : false });
        expect(fight.won, `${classId} lv${level} t=${fight.seconds.toFixed(1)} hp=${fight.playerHp} dead=${!fight.won}`).toBe(true);
        expect(fight.playerHp).toBeGreaterThan(0);
        if (PURE_DPS.has(classId)) expect(fight.seconds, `${classId} lv${level} dps`).toBeLessThanOrEqual(36);
        if (HEALERS.has(classId)) {
          expect(fight.seconds, `${classId} lv${level} dps bar`).toBeLessThanOrEqual(40);
          const defend = simulateSoloFight(content, classId, level, mob, 11, 50, { mode: 'defend' });
          expect(defend.won, `${classId} lv${level} defend t=${defend.seconds.toFixed(1)}`).toBe(true);
          expect(defend.seconds, `${classId} lv${level} defend`).toBeLessThanOrEqual(45);
        } else {
          expect(fight.seconds, `${classId} lv${level}`).toBeLessThanOrEqual(45);
        }
      }
    }
  }, 120000);

  it('opens Hoffender south guild doors, the Thornhaven smith annex exit, and Eldenmoor gate 2', () => {
    const hoff = load('hoffender');
    for (const spot of [
      [1768, 2894],
      [2072, 2894],
      [2296, 2894],
    ] as const) {
      expect(walkTo(hoff, { x: spot[0], y: spot[1] + 40 }, { x: spot[0], y: spot[1] }), `hoff ${spot[0]}`).toBeLessThan(12);
      expect(bodyBlocked(hoff, spot[0], spot[1], 5, 3, false)).toBe(false);
    }
    const hoffDoors = hoff.spawns.filter((spawn) => spawn.kind === 'door' && spawn.toZone && !['thornhaven', 'frostfang', 'wyrmrest', 'barrow'].includes(spawn.toZone));
    expect(hoffDoors.length).toBeGreaterThanOrEqual(21);
    for (const door of hoffDoors) {
      expect(bodyBlocked(hoff, door.x, door.y, 5, 3, false), door.name).toBe(false);
    }

    const maps = loadAll();
    const city = maps.get('thornhaven')!;
    const door = city.spawns.find((spawn) => spawn.toZone === 'room_thornhaven_2');
    expect(door).toBeTruthy();
    const room = maps.get('room_thornhaven_2')!;
    const exit = room.spawns.find((spawn) => spawn.kind === 'door' && spawn.toZone === 'thornhaven');
    expect(exit?.toX).toBeTypeOf('number');
    expect(bodyBlocked(city, exit!.toX!, exit!.toY!, 5, 3, false)).toBe(false);
    expect(Math.hypot(exit!.toX! - door!.x, exit!.toY! - door!.y)).toBeLessThanOrEqual(48);

    const elden = load('eldenmoor');
    const gate = elden.cityGates?.find((entry) => entry.id === 'eldenmoor-gate-2');
    expect(gate).toBeTruthy();
    expect(bodyBlocked(elden, 1208, 2504, 5, 3, false)).toBe(false);
    expect(bodyBlocked(elden, 1224, 2504, 5, 3, false)).toBe(false);
    expect(walkTo(elden, gate!.outer, gate!.inner), 'eldenmoor-gate-2').toBeLessThan(16);
    expect(walkTo(elden, { x: 1224, y: 2540 }, { x: 1224, y: 2470 })).toBeLessThan(16);
  }, 60000);
});
