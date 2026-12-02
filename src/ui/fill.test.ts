import { describe, expect, it } from 'vitest';
import { fillFromStored, sideColumnWidth } from './fill';

describe('fill the screen', () => {
  it('fills when the player has not saved a preference', () => {
    expect(fillFromStored(null)).toBe(true);
    expect(fillFromStored(undefined)).toBe(true);
    expect(fillFromStored('')).toBe(true);
    expect(fillFromStored('1')).toBe(true);
  });

  it('keeps the letterbox only when fill was explicitly turned off', () => {
    expect(fillFromStored('0')).toBe(false);
  });

  it('gives a landscape iPad no side columns unless fill is off', () => {
    expect(sideColumnWidth(1366, 1024, true)).toBe(0);
    expect(sideColumnWidth(1366, 1024, false)).toBeGreaterThan(0);
    expect(sideColumnWidth(1440, 900, true)).toBe(0);
    expect(sideColumnWidth(390, 844, true)).toBe(0);
    expect(sideColumnWidth(390, 844, false)).toBe(0);
  });
});
