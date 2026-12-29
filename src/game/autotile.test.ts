import { describe, expect, it } from 'vitest';
import { blendsTerrain, ladderAxis, ladderRise, roundedCut, terrainGroup, wallLook } from './autotile';

describe('rounded autotile masks', () => {
  it('groups water, roads, snow, and curtain walls', () => {
    expect(terrainGroup(7)).toBe('water');
    expect(terrainGroup(4)).toBe('path');
    expect(terrainGroup(143)).toBe('path');
    expect(terrainGroup(1)).toBe('snow');
    expect(terrainGroup(46)).toBe('grass');
    expect(terrainGroup(250)).toBe('wall');
    expect(terrainGroup(406)).toBe('wall');
    expect(terrainGroup(408)).toBe('building');
    expect(terrainGroup(13)).toBe('building');
    expect(terrainGroup(458)).toBe('building');
    expect(blendsTerrain(458)).toBe(false);
    expect(blendsTerrain(4)).toBe(true);
    expect(blendsTerrain(13)).toBe(false);
    expect(blendsTerrain(250)).toBe(false);
    expect(blendsTerrain(59)).toBe(false);
  });

  it('rounds an outer corner and leaves straight edges and the tile center alone', () => {
    expect(roundedCut(0, 0, true, false, false, true, false, false, false, false)).toBe('n');
    expect(roundedCut(8, 8, true, true, true, true, false, false, false, false)).toBeNull();
    expect(roundedCut(8, 0, true, false, false, false, false, false, false, false)).toBeNull();
  });

  it('orients ladders to the wall they climb', () => {
    const west = (x: number, y: number) => (x === 4 && y === 6 ? 409 : x === 5 && y === 6 ? 408 : 0);
    const north = (x: number, y: number) => (x === 8 && y === 3 ? 409 : x === 8 && y === 4 ? 408 : 0);
    expect(ladderAxis(west, 4, 6)).toBe('ew');
    expect(ladderAxis(west, 5, 6)).toBe('ew');
    expect(ladderAxis(north, 8, 3)).toBe('ns');
    expect(ladderAxis(north, 8, 4)).toBe('ns');
    expect(ladderRise(west, 5, 6)).toBe(-1);
    const east = (x: number, y: number) => (x === 5 && y === 6 ? 408 : x === 6 && y === 6 ? 409 : 0);
    expect(ladderRise(east, 5, 6)).toBe(1);
    expect(ladderRise(east, 6, 6)).toBe(1);
  });

  it('keeps Hoffender timber darker than the old pale ladder rails', () => {
    const look = wallLook(406);
    expect(look?.timber).toBe(true);
    expect(look?.wall[0]).toBeLessThan(180);
    expect(look?.hi[0]).toBeLessThan(220);
  });

  it('does not stamp a detached corner tab for an inner diagonal', () => {
    expect(roundedCut(0, 0, false, false, false, false, false, true, false, false)).toBeNull();
    expect(roundedCut(8, 8, false, false, false, false, false, true, false, false)).toBeNull();
  });
});
