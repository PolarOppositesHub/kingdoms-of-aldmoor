import { describe, expect, it } from 'vitest';
import { halfEllipsePoints, ringDepths, targetRingSize } from './targetRing';

describe('target ring depth', () => {
  it('sizes a wider oval for tall folk than for a rat', () => {
    const rat = targetRingSize({ kind: 'mob', scale: 1 }, 18);
    const guard = targetRingSize({ kind: 'npc', scale: 1.1 }, 40);
    expect(guard.ringW).toBeGreaterThan(rat.ringW);
    expect(guard.glowW).toBeGreaterThan(rat.glowW);
    expect(rat.ringH).toBeLessThan(rat.ringW);
  });

  it('splits the oval into a back arc above the feet and a front arc below', () => {
    const back = halfEllipsePoints(100, 50, 24, 10, 'back');
    const front = halfEllipsePoints(100, 50, 24, 10, 'front');
    expect(back.every((point) => point.y <= 50.01)).toBe(true);
    expect(front.every((point) => point.y >= 49.99)).toBe(true);
    expect(Math.min(...back.map((point) => point.y))).toBeLessThan(Math.max(...front.map((point) => point.y)));
  });

  it('draws the back arc behind the sprite and the front arc at the feet', () => {
    const depth = ringDepths(400);
    expect(depth.back).toBeLessThan(400);
    expect(depth.front).toBeGreaterThan(400);
  });
});
