import { describe, expect, it } from 'vitest';
import { abbreviateLabel, autoAbbreviate, fitLabel, iconKey, MIN_LABEL_FONT_PX, type Measure } from './labelFit';

/** Half an em per character, so the cases stay obvious. */
const measure: Measure = (text, fontPx) => text.length * fontPx * 0.5;

describe('abbreviateLabel', () => {
  it('uses the authored short forms', () => {
    expect(abbreviateLabel('Invulnerable')).toBe('Invuln');
    expect(abbreviateLabel('Teleport')).toBe('TP');
    expect(abbreviateLabel('Inventory')).toBe('Inv');
    expect(abbreviateLabel('No-clip')).toBe('Clip');
    expect(abbreviateLabel('Debug overlay')).toBe('Debug');
    expect(abbreviateLabel('Reset to race default (Barbarian)')).toBe('Race');
  });

  it('cuts an unknown label down to initials or a short stem', () => {
    expect(abbreviateLabel('Mysterious Bauble')).toBe('MB');
    expect(autoAbbreviate('Rations')).toBe('Rtns');
    expect(abbreviateLabel('Rations ×3').length).toBeLessThan('Rations ×3'.length);
  });
});

describe('fitLabel', () => {
  it('keeps the full label when it fits', () => {
    const result = fitLabel('Sit', { width: 80, height: 40, fontPx: 16 }, measure);
    expect(result.mode).toBe('full');
    expect(result.text).toBe('Sit');
    expect(result.fontPx).toBe(16);
  });

  it('shrinks the font before it abbreviates, and never goes under 11px', () => {
    const result = fitLabel('Invulnerable', { width: 70, height: 40, fontPx: 16 }, measure);
    expect(result.mode).toBe('shrink');
    expect(result.text).toBe('Invulnerable');
    expect(result.fontPx).toBeGreaterThanOrEqual(MIN_LABEL_FONT_PX);
    expect(result.fontPx).toBeLessThan(16);
    const tiny = fitLabel('Hold', { width: 200, height: 40, fontPx: 8 }, measure);
    expect(tiny.fontPx).toBeGreaterThanOrEqual(MIN_LABEL_FONT_PX);
  });

  it('uses the short form when the full word cannot fit at 11px', () => {
    const result = fitLabel('Invulnerable', { width: 40, height: 20, fontPx: 16 }, measure);
    expect(result.mode).toBe('short');
    expect(result.text).toBe('Invuln');
    expect(result.label).toBe('Invulnerable');
  });

  it('switches to an icon when even the short form cannot fit', () => {
    const result = fitLabel('Invulnerable', { width: 12, height: 16, fontPx: 16, captionRoom: false }, measure);
    expect(result.mode).toBe('icon');
    expect(result.text).toBe('');
    expect(result.icon).toBe('shield');
    expect(result.label).toBe('Invulnerable');
    expect(iconKey('Teleport')).toBe('portal');
    expect(iconKey('Inventory')).toBe('pack');
  });

  it('puts a caption under the control when the layout has room', () => {
    const result = fitLabel('Invulnerable', { width: 40, height: 8, fontPx: 16, captionRoom: true }, measure);
    expect(result.mode).toBe('caption');
    expect(result.text).toBe('Invuln');
    expect(result.icon).toBe('shield');
    expect(result.label).toBe('Invulnerable');
  });

  it('wraps a full label that fits on two lines before it shortens the words', () => {
    const result = fitLabel('Hold fast', { width: 40, height: 40, fontPx: 11 }, measure);
    expect(result.mode).toBe('full');
    expect(result.text).toBe('Hold fast');
    expect(result.wrap).toBe(true);
  });
});
