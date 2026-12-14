import { askPrice } from './systems';

export type PriceSide = 'buy' | 'sell' | 'buyback';

export interface PriceQuery {
  npcId: string;
  /** Listed buy price, or the item's copper value when selling. */
  list: number;
  side: PriceSide;
  qty?: number;
}

/**
 * Every merchant copper amount. Buy uses the vendor's ask. Sell and buyback
 * use the item value. Haggling will change this function later, not the callers.
 */
export function tradePrice(query: PriceQuery): number {
  const qty = Math.max(0, Math.floor(query.qty ?? 1));
  if (qty < 1) return 0;
  const list = Number.isFinite(query.list) ? Math.max(0, Math.round(query.list)) : 0;
  const unit = query.side === 'buy' ? askPrice(query.npcId, list) : list;
  return unit * qty;
}
