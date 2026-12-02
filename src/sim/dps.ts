import type { DpsMeter } from './types';

/** Sliding window for the "recent" number. */
export const DPS_WINDOW_MS = 8_000;

/** A gap this long ends the fight. The next hit starts a new one. */
export const DPS_FIGHT_GAP_MS = 6_000;

export type DpsReadout = {
  active: boolean;
  /** Damage per second across the recent window. */
  recent: number;
  /** Total fight damage divided by time since the first hit. */
  fight: number;
  total: number;
  seconds: number;
};

export function emptyDpsMeter(): DpsMeter {
  return { fightStart: null, lastHit: 0, total: 0, samples: [] };
}

/** Record one packet of damage dealt by the player. A long pause starts a new fight. */
export function notePlayerDamage(meter: DpsMeter, timeMs: number, amount: number): DpsMeter {
  if (amount <= 0 || !Number.isFinite(amount) || !Number.isFinite(timeMs)) return meter;
  const fresh = meter.fightStart === null || timeMs - meter.lastHit > DPS_FIGHT_GAP_MS;
  const fightStart = fresh ? timeMs : meter.fightStart ?? timeMs;
  const total = (fresh ? 0 : meter.total) + amount;
  const samples = (fresh ? [] : meter.samples).filter((sample) => timeMs - sample.t <= DPS_WINDOW_MS);
  samples.push({ t: timeMs, amount });
  return { fightStart, lastHit: timeMs, total, samples };
}

export function readDps(meter: DpsMeter, nowMs: number): DpsReadout {
  const idle: DpsReadout = { active: false, recent: 0, fight: 0, total: 0, seconds: 0 };
  if (meter.fightStart === null || meter.total <= 0) return idle;
  if (nowMs - meter.lastHit > DPS_FIGHT_GAP_MS) return idle;
  const samples = meter.samples.filter((sample) => nowMs - sample.t <= DPS_WINDOW_MS && sample.t <= nowMs);
  const windowDamage = samples.reduce((sum, sample) => sum + sample.amount, 0);
  const spanMs = samples.length ? Math.max(1000, Math.min(DPS_WINDOW_MS, nowMs - samples[0].t)) : 1000;
  const elapsedMs = Math.max(1000, nowMs - meter.fightStart);
  return {
    active: true,
    recent: windowDamage / (spanMs / 1000),
    fight: meter.total / (elapsedMs / 1000),
    total: meter.total,
    seconds: elapsedMs / 1000,
  };
}
