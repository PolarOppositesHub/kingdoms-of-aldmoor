import { describe, expect, it } from 'vitest';
import { loadContent } from './content';
import { applyIntent } from './intents';
import { PROLOGUE_PLACES } from './prologuePlaces';
import { gateGuardSpeech, raidCountLine } from './prologue';
import { resolveStrike } from './systems';
import { createWorld, getPlayer } from './state';
import { step } from './step';
import { FERRY_HINT } from './wayfinding';
import type { MapData, Stats } from './types';

const content = loadContent();
const bonus: Stats = { str: 0, sta: 0, agi: 0, dex: 0, wis: 0, int: 0, cha: 0 };

function cityMap(zoneId: string): MapData {
  const width = 40;
  const height = 40;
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
    bind: { x: 320, y: 320 },
    zoneId,
    townName: zoneId,
    wildsName: zoneId,
  };
}

function classFor(raceId: string): string {
  const cls = content.roster.classes.find((entry) => entry.playable && entry.races.includes(raceId));
  return cls?.id ?? 'warrior';
}

describe('opening raid in every home city', () => {
  it('keeps dock directions off the quest journal wording', () => {
    expect(FERRY_HINT.toLowerCase()).not.toContain('quay');
    expect(FERRY_HINT).toContain('west dock');
  });

  it('lets the guard fight and count each city\'s raiders, and hands over a green weapon', () => {
    for (const place of PROLOGUE_PLACES) {
      const map = cityMap(place.zoneId);
      const state = createWorld(content, map, 5);
      applyIntent(
        state,
        { type: 'createHero', raceId: place.raceId, classId: classFor(place.raceId), bonus, name: 'Bram' },
        content,
        map,
      );
      expect(state.prologue, place.zoneId).toBe('due');
      for (let i = 0; i < 4; i++) step(state, content, map);
      const raiders = state.actors.filter((actor) => actor.defId === place.raiderId && actor.alive);
      const guard = state.actors.find((actor) => actor.ally && actor.defId === 'town_guard' && actor.alive);
      expect(raiders.length, place.zoneId).toBeGreaterThan(0);
      expect(guard, place.zoneId).toBeTruthy();
      expect(guard!.hate.some((hate) => raiders.some((raider) => raider.id === hate.id)), place.zoneId).toBe(true);

      const before = state.raid?.killed ?? 0;
      resolveStrike(state, content, map, guard!, raiders[0], { n: 1, sides: 1, bonus: 80 }, 40, true, 'strike', () => undefined);
      expect(state.raid?.killed, place.zoneId).toBe(before + 1);
      expect(raidCountLine(state, content)).toMatch(new RegExp(`${state.raid?.killed}/${state.raid?.total}`));

      const player = getPlayer(state);
      player.x = guard!.x;
      player.y = guard!.y + 8;
      applyIntent(state, { type: 'talkTo', id: guard!.id }, content, map);
      expect(state.ui.panel).toBe('dialogue');
      expect(state.ui.nodeId).toBe('gate-guard');
      expect(gateGuardSpeech(state, content).length).toBeGreaterThan(8);

      for (const raider of state.actors.filter((actor) => actor.defId === place.raiderId && actor.alive)) {
        raider.hp = 0;
        raider.alive = false;
      }
      state.ui.panel = 'none';
      step(state, content, map);
      expect(state.prologue, place.zoneId).toBe('done');
      const weapon = content.classes[state.classId]?.weapon;
      expect(weapon, place.zoneId).toBeTruthy();
      const green = state.bags.some((bag) => bag?.slots.some((slot) => slot?.itemId === weapon && slot.rarity === 'green'));
      expect(green, place.zoneId).toBe(true);
      expect(state.rewardPrompt?.itemId, place.zoneId).toBe(weapon);
    }
  });
});
