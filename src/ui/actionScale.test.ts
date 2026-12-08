import { describe, expect, it } from 'vitest';
import { ACTION_FLOOR, fitActionSize, PET_BORDER, PET_BUTTONS, PET_CHROME, PET_MIN_H, PET_PAD } from './actionScale';

describe('fitActionSize', () => {
  it('keeps one row of large buttons when the window is wide', () => {
    const grid = fitActionSize(640, 80, 7);
    expect(grid.rows).toBe(1);
    expect(grid.size).toBeGreaterThanOrEqual(44);
    expect(grid.fits).toBe(true);
  });

  it('wraps into more rows when the window is narrow and still tall', () => {
    const grid = fitActionSize(120, 240, 7);
    expect(grid.rows).toBeGreaterThan(1);
    expect(grid.size).toBeGreaterThanOrEqual(44);
    expect(grid.fits).toBe(true);
  });

  it('shrinks below 44px, down to the floor, so a short pet window still holds every button', () => {
    const innerW = 96 - PET_BORDER * 2 - PET_PAD * 2;
    const innerH = PET_MIN_H - PET_BORDER * 2 - PET_PAD * 2 - PET_CHROME;
    const grid = fitActionSize(innerW, innerH, PET_BUTTONS);
    expect(PET_MIN_H).toBeGreaterThan(64);
    expect(grid.fits).toBe(true);
    expect(grid.size).toBeGreaterThanOrEqual(ACTION_FLOOR);
    expect(grid.size).toBeLessThan(44);
    expect(grid.rows).toBeGreaterThan(1);
  });

  it('does not go under the absolute floor when the box cannot hold 28px controls', () => {
    const grid = fitActionSize(70, 24, 4);
    expect(grid.size).toBeGreaterThanOrEqual(20);
    expect(grid.size).toBeLessThan(ACTION_FLOOR);
  });
});
