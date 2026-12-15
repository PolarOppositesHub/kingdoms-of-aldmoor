import { describe, expect, it } from 'vitest';
import { boxesOverlap, pickBuildChipPosition, type ChipBox } from './buildChip';

describe('on-screen build label', () => {
  const exclusion: ChipBox = { x: 390 - 120, y: 0, w: 120, h: 48 };
  const chip = { w: 168, h: 16 };

  it('stays out of the top-right corner, the health bars, the hotbar, and the tracker', () => {
    const blocks: ChipBox[] = [
      { x: 8, y: 8, w: 180, h: 72 },
      { x: 200, y: 56, w: 160, h: 96 },
      { x: 8, y: 844 - 120, w: 104, h: 104 },
      { x: 180, y: 844 - 200, w: 190, h: 180 },
    ];
    const spot = pickBuildChipPosition(390, 844, chip.w, chip.h, blocks, exclusion);
    const box = { ...spot, ...chip };
    expect(boxesOverlap(box, exclusion)).toBe(false);
    for (const block of blocks) expect(boxesOverlap(box, block)).toBe(false);
  });

  it('uses the bottom edge when the middle of it is open', () => {
    const spot = pickBuildChipPosition(844, 390, 140, 16, [{ x: 8, y: 300, w: 80, h: 80 }], { x: 844 - 120, y: 0, w: 120, h: 48 });
    expect(spot.y).toBeGreaterThan(300);
    expect(spot.x).toBeLessThan(200);
  });
});
