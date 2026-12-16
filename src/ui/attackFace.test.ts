import { describe, expect, it } from 'vitest';
import { attackFace } from './attackFace';

describe('attack button face', () => {
  it('reads ON when auto attack is on and ATK or SHOT when it is off', () => {
    expect(attackFace(false, false, false)).toEqual({ label: 'ATK', aria: 'Attack', on: false });
    expect(attackFace(false, true, false).label).toBe('SHOT');
    expect(attackFace(true, false, false).label).toBe('ON');
    expect(attackFace(true, true, false).on).toBe(true);
    expect(attackFace(true, false, true).on).toBe(false);
    expect(attackFace(true, false, true).label).toBe('ATK');
  });
});
