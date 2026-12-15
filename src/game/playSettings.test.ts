import { describe, expect, it } from 'vitest';
import { playToggleFromStored } from './playSettings';

describe('movement setting storage', () => {
  it('stays off until this device stores an explicit on', () => {
    expect(playToggleFromStored(null)).toBe(false);
    expect(playToggleFromStored(undefined)).toBe(false);
    expect(playToggleFromStored('')).toBe(false);
    expect(playToggleFromStored('true')).toBe(false);
    expect(playToggleFromStored('0')).toBe(false);
    expect(playToggleFromStored('1')).toBe(true);
  });

  it('keeps the build label off until this device asks for it', () => {
    expect(playToggleFromStored(null)).toBe(false);
    expect(playToggleFromStored('0')).toBe(false);
    expect(playToggleFromStored('1')).toBe(true);
  });
});
