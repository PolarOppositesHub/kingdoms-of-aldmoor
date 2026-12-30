import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { describe, expect, it } from 'vitest';
import { loadContent } from './content';
import { applyIntent } from './intents';
import { bodyBlocked, parseTiledMap, tryMove, type TiledJson } from './map';
import { configurePlayer, createWorld, getPlayer } from './state';
import { addItem, countItem } from './bags';
import { cityGatesClosed } from './cityGates';
import { hasRooftops } from './rooftopAccess';
import { isDoorTile } from './rooftops';

const content = loadContent();

function load(zone: string) {
  const path = zone === 'hoffender' ? join(process.cwd(), 'src', 'assets', 'hoffender.tmj') : join(process.cwd(), 'src', 'assets', 'zones', `${zone}.tmj`);
  return parseTiledMap(JSON.parse(readFileSync(path, 'utf8')) as TiledJson);
}

describe('v0.4.1 playtest fixes', () => {
  it('stocks Syla from the warden shelf', () => {
    const syla = content.merchant.vendors.find((vendor) => vendor.npcId === 'syla');
    expect(syla?.stock.length ?? 0).toBeGreaterThan(0);
  });

  it('lets a wool bandage heal and spend a wrap at 35 health', () => {
    const map = load('hoffender');
    const state = createWorld(content, map, 4, true);
    configurePlayer(state, content, 'warrior');
    state.prologue = 'done';
    const player = getPlayer(state);
    player.maxHp = 88;
    player.hp = 35;
    addItem(state, content, 'wool_bandage', 2);
    const before = countItem(state, 'wool_bandage');
    const bag = state.bags.findIndex((held) => held?.slots.some((slot) => slot?.itemId === 'wool_bandage'));
    const slot = state.bags[bag]!.slots.findIndex((held) => held?.itemId === 'wool_bandage');
    applyIntent(state, { type: 'use', bag, slot }, content, map);
    expect(player.hp).toBe(45);
    expect(countItem(state, 'wool_bandage')).toBe(before - 1);
  }, 15000);

  it('walks Eldenmoor gate 2 and Zasar gate 2 on open ground', () => {
    for (const zone of ['eldenmoor', 'zasar'] as const) {
      const map = load(zone);
      expect(map.cityGates?.length ?? 0).toBeGreaterThan(1);
      const gate = map.cityGates![1]!;
      const from = gate.outer;
      const to = gate.inner;
      let x = from.x;
      let y = from.y;
      for (let i = 0; i < 40; i++) {
        const dx = Math.sign(to.x - x) * 6;
        const dy = Math.sign(to.y - y) * 6;
        const moved = tryMove(map, x, y, dx, dy, 5, 3, false);
        x = moved.x;
        y = moved.y;
        if (Math.hypot(to.x - x, to.y - y) < 12) break;
      }
      expect(Math.hypot(to.x - x, to.y - y), `${zone} ${gate.id}`).toBeLessThan(28);
      expect(bodyBlocked(map, to.x, to.y, 2, 2, false), `${zone} inner`).toBe(false);
      expect(cityGatesClosed(map)).toBe(false);
    }
  }, 20000);

  it('keeps Hoffender hall doors and the Illindral house door free of roof decks', () => {
    const hoff = load('hoffender');
    expect(hasRooftops(hoff)).toBe(true);
    for (const spot of [
      [1768, 2894],
      [2072, 2894],
      [2296, 2894],
    ] as const) {
      const tx = Math.floor(spot[0] / 16);
      const ty = Math.floor(spot[1] / 16);
      expect(isDoorTile(hoff.ground[ty * hoff.width + tx] ?? 0) || hoff.collision[ty * hoff.width + tx] === 0).toBe(true);
      expect(bodyBlocked(hoff, spot[0], spot[1] + 24, 5, 3, false), `hoff ${spot[0]}`).toBe(false);
    }
    const ill = load('illindral');
    expect(hasRooftops(ill)).toBe(false);
    expect(bodyBlocked(ill, 984, 2686 + 24, 5, 3, false)).toBe(false);
  });

  it('keeps both halves of a pointed dark-elf door after the city load pass', () => {
    const ill = load('illindral');
    let pairs = 0;
    for (let y = 0; y < ill.height; y++) {
      for (let x = 0; x < ill.width - 1; x++) {
        const left = ill.ground[y * ill.width + x] ?? 0;
        const right = ill.ground[y * ill.width + x + 1] ?? 0;
        if (left !== 188) continue;
        pairs += 1;
        expect(right, `illindral door top ${x},${y}`).toBe(189);
        expect(isDoorTile(left) && isDoorTile(right)).toBe(true);
      }
    }
    expect(pairs).toBeGreaterThan(20);
  });
});
