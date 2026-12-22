import { describe, expect, it } from 'vitest';
import { blendsTerrain, roundedCut, terrainGroup } from './autotile';

describe('rounded autotile masks', () => {
  it('groups water, roads, snow, and curtain walls', () => {
    expect(terrainGroup(7)).toBe('water');
    expect(terrainGroup(4)).toBe('path');
    expect(terrainGroup(143)).toBe('path');
    expect(terrainGroup(1)).toBe('snow');
    expect(terrainGroup(46)).toBe('grass');
    expect(terrainGroup(250)).toBe('wall');
    expect(terrainGroup(13)).toBe('building');
    expect(blendsTerrain(4)).toBe(true);
    expect(blendsTerrain(13)).toBe(false);
  });

  it('cuts a pixel-snapped outer corner and leaves the tile center alone', () => {
    expect(roundedCut(0, 0, true, false, false, true, false, false, false, false)).toBe('n');
    expect(roundedCut(8, 8, true, true, true, true, false, false, false, false)).toBeNull();
    expect(roundedCut(8, 0, true, false, false, false, false, false, false, false)).toBe('n');
  });

  it('fills a concave inner fillet when the diagonal neighbor is open', () => {
    expect(roundedCut(0, 0, false, false, false, false, false, true, false, false)).toBe('nw');
    expect(roundedCut(8, 8, false, false, false, false, false, true, false, false)).toBeNull();
  });
});
