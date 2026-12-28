/**
 * Continuous 24-hour world clock.
 * One game day lasts 90 real minutes. Older saves omit the clock and wake at noon.
 */

import type { GameState } from './types';

export type DayPhase = 'dawn' | 'day' | 'dusk' | 'night';

/**
 * Hour boundaries for one world day. Night wraps past midnight.
 * Future seasons can swap in another schedule without rewriting clock math.
 */
export interface DaySchedule {
  /** Real milliseconds in one game day. */
  cycleMs: number;
  /** Dawn begins, and night ends. */
  dawnStart: number;
  /** Full day begins. */
  dayStart: number;
  /** Dusk begins. */
  duskStart: number;
  /** Night begins, and city gates close. */
  nightStart: number;
}

/**
 * Default year-round split: 16 hours of daylight (dawn through dusk) and 8 hours of night.
 * At 90 real minutes per day that is 60 minutes of daylight and 30 minutes of night.
 */
export const DEFAULT_DAY_SCHEDULE: DaySchedule = {
  cycleMs: 90 * 60 * 1000,
  dawnStart: 5,
  dayStart: 7,
  duskStart: 19,
  nightStart: 21,
};

/** Real milliseconds in one game day. */
export const DAY_CYCLE_MS = DEFAULT_DAY_SCHEDULE.cycleMs;

/** Noon. New heroes and older saves start here so daytime play stays the default. */
export const DEFAULT_HOUR = 12;

export interface WorldLighting {
  phase: DayPhase;
  hour: number;
  /** 0 in full day, 1 at deep night. */
  night: number;
  /** 0 outside dawn/dusk, 1 at the peak of the warm wash. */
  dusk: number;
  /** Overlay color as 0xRRGGBB. */
  wash: number;
  /** Overlay alpha. Kept light enough that tiles and actors stay readable. */
  washAlpha: number;
  /** 0 by day, 1 after the lamps are fully lit. */
  lamps: number;
}

function wrapHour(hour: number): number {
  if (!Number.isFinite(hour)) return DEFAULT_HOUR;
  const wrapped = hour % 24;
  return wrapped < 0 ? wrapped + 24 : wrapped;
}

function wrapCycle(clockMs: number, cycleMs: number): number {
  return ((clockMs % cycleMs) + cycleMs) % cycleMs;
}

function span(from: number, to: number): number {
  return Math.max(0.0001, to - from);
}

export function hourToClockMs(hour: number, schedule: DaySchedule = DEFAULT_DAY_SCHEDULE): number {
  return (wrapHour(hour) / 24) * schedule.cycleMs;
}

export function clockMsToHour(clockMs: number, schedule: DaySchedule = DEFAULT_DAY_SCHEDULE): number {
  if (!Number.isFinite(clockMs)) return DEFAULT_HOUR;
  return (wrapCycle(clockMs, schedule.cycleMs) / schedule.cycleMs) * 24;
}

export function defaultClockMs(): number {
  return hourToClockMs(DEFAULT_HOUR);
}

export function readClockMs(raw: unknown, schedule: DaySchedule = DEFAULT_DAY_SCHEDULE): number {
  if (typeof raw !== 'number' || !Number.isFinite(raw)) return defaultClockMs();
  return wrapCycle(raw, schedule.cycleMs);
}

export function worldHour(state: Pick<GameState, 'clockMs'>): number {
  return clockMsToHour(state.clockMs ?? defaultClockMs());
}

export function dayPhase(hour: number, schedule: DaySchedule = DEFAULT_DAY_SCHEDULE): DayPhase {
  const h = wrapHour(hour);
  if (h >= schedule.dawnStart && h < schedule.dayStart) return 'dawn';
  if (h >= schedule.dayStart && h < schedule.duskStart) return 'day';
  if (h >= schedule.duskStart && h < schedule.nightStart) return 'dusk';
  return 'night';
}

export function isNightHour(hour: number, schedule: DaySchedule = DEFAULT_DAY_SCHEDULE): boolean {
  return dayPhase(hour, schedule) === 'night';
}

export function gatesClosedAt(hour: number, schedule: DaySchedule = DEFAULT_DAY_SCHEDULE): boolean {
  return isNightHour(hour, schedule);
}

export function phaseLabel(phase: DayPhase): string {
  if (phase === 'dawn') return 'Dawn';
  if (phase === 'dusk') return 'Dusk';
  if (phase === 'night') return 'Night';
  return 'Day';
}

export function formatClock(hour: number): string {
  const h = wrapHour(hour);
  const whole = Math.floor(h);
  const minutes = Math.floor((h - whole) * 60);
  return `${String(whole).padStart(2, '0')}:${String(minutes).padStart(2, '0')}`;
}

function lerp(a: number, b: number, t: number): number {
  return a + (b - a) * Math.max(0, Math.min(1, t));
}

function mixColor(a: number, b: number, t: number): number {
  const ar = (a >> 16) & 255;
  const ag = (a >> 8) & 255;
  const ab = a & 255;
  const br = (b >> 16) & 255;
  const bg = (b >> 8) & 255;
  const bb = b & 255;
  const r = Math.round(lerp(ar, br, t));
  const g = Math.round(lerp(ag, bg, t));
  const bl = Math.round(lerp(ab, bb, t));
  return (r << 16) | (g << 8) | bl;
}

/** Smooth lighting for the current hour. Night stays deep blue, never muddy. */
export function lightingAt(hour: number, schedule: DaySchedule = DEFAULT_DAY_SCHEDULE): WorldLighting {
  const h = wrapHour(hour);
  const phase = dayPhase(h, schedule);
  let night = 0;
  let dusk = 0;
  if (phase === 'dawn') {
    const mid = (schedule.dawnStart + schedule.dayStart) / 2;
    dusk = h < mid ? (h - schedule.dawnStart) / span(schedule.dawnStart, mid) : (schedule.dayStart - h) / span(mid, schedule.dayStart);
    night = h < mid ? 1 - (h - schedule.dawnStart) / span(schedule.dawnStart, mid) : 0;
  } else if (phase === 'dusk') {
    const mid = (schedule.duskStart + schedule.nightStart) / 2;
    dusk = h < mid ? (h - schedule.duskStart) / span(schedule.duskStart, mid) : (schedule.nightStart - h) / span(mid, schedule.nightStart);
    night = h < mid ? 0 : (h - mid) / span(mid, schedule.nightStart);
  } else if (phase === 'night') {
    night = 1;
  }
  const dayWash = 0xfff4d8;
  const duskWash = 0xe0893a;
  const nightWash = 0x1a2f6b;
  let wash = dayWash;
  let washAlpha = 0;
  if (night > 0 && dusk > 0) {
    wash = mixColor(duskWash, nightWash, night);
    washAlpha = lerp(0.16, 0.38, night);
  } else if (night > 0) {
    wash = nightWash;
    washAlpha = 0.38 * night;
  } else if (dusk > 0) {
    wash = duskWash;
    washAlpha = 0.2 * dusk;
  }
  const lamps = Math.max(night, dusk * 0.85);
  return { phase, hour: h, night, dusk, wash, washAlpha, lamps };
}

export function setWorldHour(state: GameState, hour: number, freeze = false): void {
  state.clockMs = hourToClockMs(hour);
  if (freeze) state.clockFrozen = true;
}

export function advanceClock(state: GameState, dtMs: number, schedule: DaySchedule = DEFAULT_DAY_SCHEDULE): void {
  if (state.clockFrozen) return;
  const next = (state.clockMs ?? defaultClockMs()) + Math.max(0, dtMs);
  state.clockMs = wrapCycle(next, schedule.cycleMs);
}

/** `?hour=22` or `?hour=12.5`. Invalid values are ignored. */
export function parseHourQuery(search: string | null | undefined): number | null {
  if (!search) return null;
  const params = new URLSearchParams(search.startsWith('?') ? search.slice(1) : search);
  const raw = params.get('hour');
  if (raw == null || raw.trim() === '') return null;
  const hour = Number(raw);
  if (!Number.isFinite(hour)) return null;
  return wrapHour(hour);
}

export function applyHourQuery(state: GameState, search: string | null | undefined): boolean {
  const hour = parseHourQuery(search);
  if (hour == null) return false;
  setWorldHour(state, hour, true);
  return true;
}
