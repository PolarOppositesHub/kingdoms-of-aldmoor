import { describe, expect, it } from 'vitest';
import { shouldOfferUpdate } from './swUpdate';

describe('service worker update toast', () => {
  it('stays quiet on the first install', () => {
    expect(shouldOfferUpdate(false, 'installed')).toBe(false);
    expect(shouldOfferUpdate(false, 'activated')).toBe(false);
  });

  it('offers a reload when a page that already had a worker gets a new one', () => {
    expect(shouldOfferUpdate(true, 'installing')).toBe(false);
    expect(shouldOfferUpdate(true, 'installed')).toBe(true);
    expect(shouldOfferUpdate(true, 'activated')).toBe(true);
  });
});
