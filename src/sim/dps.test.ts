import { describe, expect, it } from 'vitest';
import { DPS_FIGHT_GAP_MS, DPS_WINDOW_MS, emptyDpsMeter, notePlayerDamage, readDps } from './dps';

describe('DPS meter', () => {
  it('sums recent and fight damage, then starts a new fight after a gap', () => {
    let meter = emptyDpsMeter();
    expect(readDps(meter, 0).active).toBe(false);

    meter = notePlayerDamage(meter, 0, 40);
    meter = notePlayerDamage(meter, 2_000, 20);
    const mid = readDps(meter, 2_000);
    expect(mid.active).toBe(true);
    expect(mid.total).toBe(60);
    expect(mid.seconds).toBe(2);
    expect(mid.fight).toBe(30);
    expect(mid.recent).toBe(30);

    meter = notePlayerDamage(meter, 7_000, 10);
    const held = readDps(meter, 9_000);
    expect(held.active).toBe(true);
    expect(held.total).toBe(70);
    expect(held.recent).toBeCloseTo(30 / 7);

    const quiet = readDps(meter, 7_000 + DPS_FIGHT_GAP_MS + 1);
    expect(quiet.active).toBe(false);
    expect(quiet.total).toBe(0);

    const next = notePlayerDamage(meter, 7_000 + DPS_FIGHT_GAP_MS + 1, 15);
    const restarted = readDps(next, 7_000 + DPS_FIGHT_GAP_MS + 1);
    expect(restarted.total).toBe(15);
    expect(restarted.fight).toBe(15);
    expect(next.fightStart).toBe(7_000 + DPS_FIGHT_GAP_MS + 1);
  });

  it('ignores empty hits and drops samples that leave the recent window', () => {
    expect(notePlayerDamage(emptyDpsMeter(), 0, 0).total).toBe(0);
    let meter = notePlayerDamage(emptyDpsMeter(), 0, 5);
    meter = notePlayerDamage(meter, 5_000, 9);
    meter = notePlayerDamage(meter, 9_000, 7);
    expect(meter.total).toBe(21);
    expect(meter.fightStart).toBe(0);
    expect(meter.samples).toEqual([
      { t: 5_000, amount: 9 },
      { t: 9_000, amount: 7 },
    ]);
  });
});
