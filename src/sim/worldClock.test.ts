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
  dayPhase,
  defaultClockMs,
  formatClock,
  gatesClosedAt,
  hourToClockMs,
  lightingAt,
  parseHourQuery,
  setWorldHour,
  worldHour,
} from './worldClock';

const content = loadContent();
const hoffender = parseTiledMap(JSON.parse(readFileSync(join(process.cwd(), 'src', 'assets', 'hoffender.tmj'), 'utf8')) as TiledJson);

describe('world clock', () => {
  it('names dawn, day, dusk, and night from the hour', () => {
    expect(dayPhase(6)).toBe('dawn');
    expect(dayPhase(12)).toBe('day');
    expect(dayPhase(18)).toBe('dusk');
    expect(dayPhase(22)).toBe('night');
    expect(dayPhase(3)).toBe('night');
    expect(gatesClosedAt(12)).toBe(false);
    expect(gatesClosedAt(22)).toBe(true);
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
    const dusk = lightingAt(18);
    expect(day.washAlpha).toBe(0);
    expect(day.lamps).toBe(0);
    expect(dusk.dusk).toBeGreaterThan(0.4);
    expect(dusk.lamps).toBeGreaterThan(0.4);
    expect(night.night).toBe(1);
    expect(night.washAlpha).toBeGreaterThan(0.3);
    expect(night.washAlpha).toBeLessThan(0.45);
    expect(clockMsToHour(hourToClockMs(18.5))).toBeCloseTo(18.5, 5);
  });
});
