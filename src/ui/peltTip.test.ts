import { describe, expect, it } from 'vitest';
import { peltSaleTip } from './peltTip';

describe('pelt sale tip', () => {
  it('names Brenna only in Hoffender', () => {
    expect(peltSaleTip('hoffender', 'hoffender')).toMatch(/Brenna/);
    expect(peltSaleTip('house', 'hoffender', 'hoffender')).toMatch(/Brenna/);
  });

  it('names the local shop outside Hoffender and never leaks Brenna', () => {
    expect(peltSaleTip('eldenmoor', 'eldenmoor')).toMatch(/Linden Goods|Tael/);
    expect(peltSaleTip('elden_inn', 'eldenmoor')).toMatch(/Linden Goods|Tael/);
    expect(peltSaleTip('brightforge', 'brightforge')).toMatch(/Lightbrune|Henge/);
    expect(peltSaleTip('bramblebrook', 'bramblebrook')).toMatch(/Berry/);
    for (const city of ['thornhaven', 'brightforge', 'eldenmoor', 'canipure', 'grokthul', 'bramblebrook', 'illindral', 'gloomreach', 'zasar']) {
      expect(peltSaleTip(city, city), city).not.toMatch(/Brenna/);
    }
  });
});
