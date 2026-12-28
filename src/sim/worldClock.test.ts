import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { describe, expect, it } from 'vitest';
import { loadContent } from './content';
import { parseTiledMap, type TiledJson } from './map';
import { applySave, captureSave, migrateSave, SAVE_VERSION } from './save';
import { createWorld } from './state';
import { step } from './step';
import {
  applyHourQuery,
  clockMsToHour,
  DAY_CYCLE_MS,
  dayPhase,
  DEFAULT_DAY_SCHEDULE,
  defaultClockMs,
  formatClock,
  gatesClosedAt,
  hourToClockMs,
  lightingAt,
  parseHourQuery,
  readClockMs,
  setWorldHour,
  worldHour,
} from './worldClock';

const content = loadContent();
const hoffender = parseTiledMap(JSON.parse(readFileSync(join(process.cwd(), 'src', 'assets', 'hoffender.tmj'), 'utf8')) as TiledJson);

describe('world clock', () => {
  it('runs a 90-minute day with 16 hours of daylight and 8 hours of night', () => {
    expect(DAY_CYCLE_MS).toBe(90 * 60 * 1000);
    expect(DEFAULT_DAY_SCHEDULE.cycleMs).toBe(DAY_CYCLE_MS);
    expect(DEFAULT_DAY_SCHEDULE.dawnStart).toBe(5);
    expect(DEFAULT_DAY_SCHEDULE.dayStart).toBe(7);
    expect(DEFAULT_DAY_SCHEDULE.duskStart).toBe(19);
    expect(DEFAULT_DAY_SCHEDULE.nightStart).toBe(21);
    const daylightHours = DEFAULT_DAY_SCHEDULE.nightStart - DEFAULT_DAY_SCHEDULE.dawnStart;
    const nightHours = 24 - daylightHours;
    expect(daylightHours).toBe(16);
    expect(nightHours).toBe(8);
    expect((daylightHours / 24) * DAY_CYCLE_MS).toBe(60 * 60 * 1000);
    expect((nightHours / 24) * DAY_CYCLE_MS).toBe(30 * 60 * 1000);
  });

  it('names dawn, day, dusk, and night from the hour', () => {
    expect(dayPhase(5)).toBe('dawn');
    expect(dayPhase(6)).toBe('dawn');
    expect(dayPhase(7)).toBe('day');
    expect(dayPhase(12)).toBe('day');
    expect(dayPhase(18)).toBe('day');
    expect(dayPhase(19)).toBe('dusk');
    expect(dayPhase(20)).toBe('dusk');
    expect(dayPhase(21)).toBe('night');
    expect(dayPhase(22)).toBe('night');
    expect(dayPhase(3)).toBe('night');
    expect(dayPhase(4.9)).toBe('night');
    expect(gatesClosedAt(12)).toBe(false);
    expect(gatesClosedAt(20.9)).toBe(false);
    expect(gatesClosedAt(21)).toBe(true);
    expect(gatesClosedAt(4.9)).toBe(true);
    expect(gatesClosedAt(5)).toBe(false);
    expect(formatClock(12)).toBe('12:00');
  });

  it('starts new heroes at noon and advances smoothly', () => {
    const state = createWorld(content, hoffender, 3);
    expect(worldHour(state)).toBeCloseTo(12, 5);
    const before = state.clockMs;
    for (let i = 0; i < 30; i++) step(state, content, hoffender);
    expect(state.clockMs).toBeGreaterThan(before);
    expect(SAVE_VERSION).toBe(3);
  });

  it('loads older saves at noon and keeps SAVE_VERSION 3', () => {
    const state = createWorld(content, hoffender, 4);
    setWorldHour(state, 21);
    const saved = captureSave(state, 9);
    expect(saved.clockMs).toBe(hourToClockMs(21));
    const older = { ...saved };
    delete older.clockMs;
    const migrated = migrateSave(older);
    expect(migrated?.version).toBe(3);
    expect(migrated?.clockMs).toBe(defaultClockMs());
    const loaded = createWorld(content, hoffender, 5);
    expect(applySave(loaded, content, hoffender, older)).not.toBeNull();
    expect(worldHour(loaded)).toBeCloseTo(12, 5);
    const again = createWorld(content, hoffender, 6);
    applySave(again, content, hoffender, saved);
    expect(worldHour(again)).toBeCloseTo(21, 5);
  });

  it('wraps saved clockMs values against the 90-minute cycle', () => {
    const oldNoon = 12 * 60 * 1000;
    expect(readClockMs(oldNoon)).toBe(oldNoon);
    expect(readClockMs(DAY_CYCLE_MS + 1500)).toBe(1500);
    expect(readClockMs(-250)).toBe(DAY_CYCLE_MS - 250);
    expect(clockMsToHour(hourToClockMs(21))).toBeCloseTo(21, 5);
  });

  it('reads a deterministic hour query and freezes the clock', () => {
    expect(parseHourQuery('?hour=22')).toBe(22);
    expect(parseHourQuery('hour=12')).toBe(12);
    expect(parseHourQuery('?exclusion=1')).toBeNull();
    const state = createWorld(content, hoffender, 7);
    expect(applyHourQuery(state, '?hour=22')).toBe(true);
    expect(worldHour(state)).toBeCloseTo(22, 5);
    expect(state.clockFrozen).toBe(true);
    const frozen = state.clockMs;
    step(state, content, hoffender);
    expect(state.clockMs).toBe(frozen);
  });

  it('keeps night lighting readable and lamps lit after dusk', () => {
    const night = lightingAt(22);
    const day = lightingAt(12);
    const dusk = lightingAt(20);
    expect(day.washAlpha).toBe(0);
    expect(day.lamps).toBe(0);
    expect(dusk.dusk).toBeGreaterThan(0.4);
    expect(dusk.lamps).toBeGreaterThan(0.4);
    expect(night.night).toBe(1);
    expect(night.washAlpha).toBeGreaterThan(0.3);
    expect(night.washAlpha).toBeLessThan(0.45);
    expect(clockMsToHour(hourToClockMs(20))).toBeCloseTo(20, 5);
  });
});
