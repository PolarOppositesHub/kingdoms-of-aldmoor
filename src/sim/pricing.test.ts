import { describe, expect, it } from 'vitest';
import { clearBuyback, rememberSale, takeBuyback } from './buyback';
import { tradePrice } from './pricing';

describe('trade prices', () => {
  it('sends every copper amount through one function', () => {
    expect(tradePrice({ npcId: 'brenna', list: 12, side: 'buy', qty: 3 })).toBe(36);
    expect(tradePrice({ npcId: 'ivar', list: 10, side: 'buy' })).toBe(8);
    expect(tradePrice({ npcId: 'brenna', list: 7, side: 'sell', qty: 2 })).toBe(14);
    expect(tradePrice({ npcId: 'brenna', list: 7, side: 'buyback', qty: 2 })).toBe(14);
  });

  it('remembers a sale for buyback without writing a save', () => {
    clearBuyback();
    rememberSale('brenna', 'wolf_pelt', 2, 4);
    expect(takeBuyback('brenna', 'wolf_pelt', 1)).toEqual({ unit: 4, qty: 1 });
    expect(takeBuyback('brenna', 'wolf_pelt', 5)).toEqual({ unit: 4, qty: 1 });
    expect(takeBuyback('brenna', 'wolf_pelt', 1)).toBeNull();
  });
});
