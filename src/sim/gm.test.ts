import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { describe, expect, it } from 'vitest';
import { loadContent } from './content';
import { applyIntent } from './intents';
import { parseTiledMap, type TiledJson } from './map';
import { applySave, captureSave } from './save';
import { blankActor, createWorld, getPlayer } from './state';
import { step } from './step';
import { resolveStrike } from './systems';
import { EQUIP_SLOTS } from './types';
import { DAY_CYCLE_MS } from './worldClock';
import {
  GM_MAX_COPPER,
  GM_PASSWORD_SHA256,
  bestGearId,
  disableGm,
  enableGm,
  gmPasswordMatches,
  readGmOn,
  sha256Hex,
  useGmPasswordHashForTests,
  skipBoatTimer,
  setTimeOfDay,
  writeGmOn,
  zoneLineTiles,
} from './gm';
import { classesForAbility, wearRefusal } from './wear';

const content = loadContent();
const hoffender = parseTiledMap(JSON.parse(readFileSync(join(process.cwd(), 'src', 'assets', 'hoffender.tmj'), 'utf8')) as TiledJson);

function memory() {
  const box = new Map<string, string>();
  return {
    getItem: (key: string) => box.get(key) ?? null,
    setItem: (key: string, value: string) => {
      box.set(key, value);
    },
  };
}

describe('game master', () => {
  it('rejects a wrong password and checks the digest with the web crypto hash', async () => {
    expect(GM_PASSWORD_SHA256).toMatch(/^[0-9a-f]{64}$/);
    expect(await sha256Hex('abc')).toBe('ba7816bf8f01cfea414140de5dae2223b00361a396177a9cb410ff61f20015ad');
    expect(await gmPasswordMatches('nope')).toBe(false);
    expect(await gmPasswordMatches('')).toBe(false);
    expect(await sha256Hex('nope')).not.toBe(GM_PASSWORD_SHA256);
    expect(await sha256Hex('')).not.toBe(GM_PASSWORD_SHA256);
  });

  it('accepts an injected test digest and restores the built-in check', async () => {
    const fixture = 'test-only';
    const hash = await sha256Hex(fixture);
    useGmPasswordHashForTests(hash);
    try {
      expect(await gmPasswordMatches(fixture)).toBe(true);
      expect(await gmPasswordMatches('nope')).toBe(false);
      expect(await gmPasswordMatches('')).toBe(false);
    } finally {
      useGmPasswordHashForTests(null);
    }
    expect(await gmPasswordMatches(fixture)).toBe(false);
    expect(GM_PASSWORD_SHA256).toMatch(/^[0-9a-f]{64}$/);
  });

  it('applies the boosted hero and restores the exact save', () => {
    const state = createWorld(content, hoffender, 4);
    const player = getPlayer(state);
    state.level = 3;
    state.xp = 12;
    state.copper = 40;
    player.level = 3;
    player.hp = 9;
    player.x = 120;
    player.y = 180;
    player.facing = 'e';
    state.learned = ['kick'];
    state.loadout = ['kick', '', '', '', ''];
    state.quests.wolf_pelts = { stage: 'active', progress: 2 };
    const before = {
      level: state.level,
      xp: state.xp,
      copper: state.copper,
      hp: player.hp,
      x: player.x,
      y: player.y,
      facing: player.facing,
      learned: [...state.learned],
      equipment: { ...state.equipment },
      quests: state.quests.wolf_pelts,
    };

    enableGm(state, content);
    expect(state.level).toBe(content.tuning.levelCap);
    expect(state.copper).toBe(GM_MAX_COPPER);
    expect(getPlayer(state).level).toBe(50);
    for (const slot of EQUIP_SLOTS) {
      const worn = state.equipment[slot];
      const candidates = Object.values(content.items).filter((item) => item.slot === slot && !wearRefusal(state, item));
      if (!candidates.length) {
        expect(worn).toBeNull();
        continue;
      }
      expect(worn).toBe(bestGearId(state, content, slot));
      expect(wearRefusal(state, content.items[worn!])).toBeNull();
    }
    for (const ability of Object.values(content.abilities)) {
      const mine = classesForAbility(content, ability.id).includes(state.classId);
      expect(state.learned.includes(ability.id)).toBe(mine);
    }

    const saved = captureSave(state);
    expect(saved.level).toBe(before.level);
    expect(saved.xp).toBe(before.xp);
    expect(saved.copper).toBe(before.copper);
    expect(saved.hp).toBe(before.hp);
    expect(saved.x).toBe(before.x);
    expect(saved.y).toBe(before.y);
    expect(saved.facing).toBe(before.facing);
    expect(saved.learned).toEqual(before.learned);
    expect(saved.equipment).toEqual(before.equipment);
    expect(saved.quests.wolf_pelts).toEqual(before.quests);
    expect(saved.gmSnapshot?.level).toBe(3);
    expect(saved.gmSnapshot?.copper).toBe(40);

    const loaded = createWorld(content, hoffender, 9);
    expect(applySave(loaded, content, hoffender, saved)).not.toBeNull();
    expect(loaded.level).toBe(3);
    expect(loaded.copper).toBe(40);
    expect(loaded.xp).toBe(12);
    expect(getPlayer(loaded).x).toBe(120);
    expect(getPlayer(loaded).y).toBe(180);
    expect(loaded.gm.on).toBe(false);
    expect(loaded.learned).toContain('kick');

    state.copper = 1;
    state.level = 50;
    getPlayer(state).x = 400;
    const hop = disableGm(state, content);
    expect(hop).toBeNull();
    expect(state.level).toBe(before.level);
    expect(state.xp).toBe(before.xp);
    expect(state.copper).toBe(before.copper);
    expect(getPlayer(state).hp).toBe(before.hp);
    expect(getPlayer(state).x).toBe(before.x);
    expect(getPlayer(state).y).toBe(before.y);
    expect(getPlayer(state).facing).toBe(before.facing);
    expect(state.learned).toEqual(before.learned);
    expect(state.equipment).toEqual(before.equipment);
    expect(state.quests.wolf_pelts).toEqual(before.quests);
    expect(state.gm.snapshot).toBeNull();
    const restored = captureSave(state);
    expect(restored.gmSnapshot).toBeUndefined();
    expect(restored.level).toBe(3);
    expect(restored.copper).toBe(40);
  });

  it('loads an old save that has no game master fields', () => {
    const state = createWorld(content, hoffender, 2);
    state.level = 4;
    state.copper = 15;
    const raw = captureSave(state);
    delete raw.gmSnapshot;
    const loaded = createWorld(content, hoffender, 3);
    expect(applySave(loaded, content, hoffender, raw)).not.toBeNull();
    expect(loaded.level).toBe(4);
    expect(loaded.copper).toBe(15);
    expect(loaded.gm.on).toBe(false);
  });

  it('keeps every mob passive while the tools are on, and still lets you strike them', () => {
    const width = 20;
    const height = 20;
    const map = {
      width,
      height,
      tileWidth: 16,
      collision: new Uint8Array(width * height),
      safe: new Uint8Array(width * height),
      ground: new Uint16Array(width * height).fill(1),
      scenery: new Uint8Array(width * height),
      swim: new Uint8Array(width * height),
      spawns: [],
      bind: { x: 40, y: 40 },
      zoneId: 'test',
      townName: 'Test',
      wildsName: 'Test Wilds',
    };
    const state = createWorld(content, map, 6);
    const player = getPlayer(state);
    player.x = 160;
    player.y = 160;
    const foe = blankActor({
      id: 'gm_deer',
      kind: 'mob',
      defId: 'pine_stag',
      name: 'pine stag',
      sprite: 'stag',
      x: player.x + 8,
      y: player.y,
      level: 16,
      hp: 80,
      maxHp: 80,
      alive: true,
    });
    state.actors.push(foe);
    state.gm.on = true;
    const hp = player.hp;
    for (let i = 0; i < 20; i++) step(state, content, map);
    expect(foe.hate).toEqual([]);
    expect(player.hp).toBe(hp);
    foe.hate.push({ id: player.id, amount: 20 });
    for (let i = 0; i < 15; i++) step(state, content, map);
    expect(player.hp).toBe(hp);
    expect(foe.hate).toEqual([]);
    state.targetId = foe.id;
    resolveStrike(state, content, map, player, foe, { n: 1, sides: 8, bonus: 4 }, 40, true, 'strike', () => {});
    expect(foe.hp).toBeLessThan(80);
    applyIntent(state, { type: 'gmKill' }, content, map);
    expect(foe.alive).toBe(false);
  });

  it('marks the tiles that change zones, including an outdoor edge door', () => {
    const tiles = zoneLineTiles(hoffender);
    expect(tiles.length).toBeGreaterThan(0);
    const door = hoffender.spawns.find((spawn) => spawn.kind === 'door' && spawn.toZone);
    expect(door).toBeTruthy();
    const tx = Math.floor(door!.x / hoffender.tileWidth);
    const ty = Math.floor(door!.y / hoffender.tileWidth);
    expect(tiles.some((tile) => tile.tx === tx && tile.ty === ty)).toBe(true);
    const far = tiles.some((tile) => Math.hypot(tile.tx - tx, tile.ty - ty) > 4);
    expect(far || tiles.length > 1).toBe(true);
    const quiet = { tx: 2, ty: 2 };
    const nearDoor = hoffender.spawns.some((spawn) => {
      if ((spawn.kind !== 'door' && spawn.kind !== 'zone') || !spawn.toZone) return false;
      return Math.hypot(spawn.x - (quiet.tx + 0.5) * 16, spawn.y - (quiet.ty + 0.5) * 16) <= 14;
    });
    if (!nearDoor) expect(tiles.some((tile) => tile.tx === quiet.tx && tile.ty === quiet.ty)).toBe(false);
  });

  it('remembers the switch on this device and sets the world clock', () => {
    const store = memory();
    expect(readGmOn(store)).toBe(false);
    writeGmOn(true, store);
    expect(readGmOn(store)).toBe(true);
    writeGmOn(false, store);
    expect(readGmOn(store)).toBe(false);
    const state = createWorld(content, hoffender, 1);
    expect(skipBoatTimer(state)).toBeUndefined();
    setTimeOfDay(state, 22);
    expect(state.clockMs).toBeGreaterThan(0);
    expect(Math.round((state.clockMs / DAY_CYCLE_MS) * 24)).toBe(22);
  });
});
