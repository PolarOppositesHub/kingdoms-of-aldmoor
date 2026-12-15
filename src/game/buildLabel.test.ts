import { describe, expect, it } from 'vitest';
import { formatBuildLabel } from './buildLabel';

describe('build label', () => {
  const day = new Date(Date.UTC(2026, 11, 14, 23, 30));

  it('joins the package version, a short sha, and the UTC date', () => {
    expect(formatBuildLabel('0.9.0', '222bebbafa49', day)).toBe('v0.9.0 · 222bebb · Dec 14');
    expect(formatBuildLabel('v0.1.0', 'abcdef1', day)).toBe('v0.1.0 · abcdef1 · Dec 14');
  });

  it('drops the sha when git is missing', () => {
    expect(formatBuildLabel('0.1.0', '', day)).toBe('v0.1.0 · Dec 14');
    expect(formatBuildLabel('0.1.0', null, day)).toBe('v0.1.0 · Dec 14');
    expect(formatBuildLabel('0.1.0', 'not-a-sha', day)).toBe('v0.1.0 · Dec 14');
  });
});
