/** Items sold to the open merchant during this session. Not written into the save. */

export interface BuybackLot {
  npcId: string;
  itemId: string;
  qty: number;
  unit: number;
}

const lots: BuybackLot[] = [];

export function rememberSale(npcId: string, itemId: string, qty: number, unit: number): void {
  const count = Math.floor(qty);
  const price = Math.max(0, Math.round(unit));
  if (!npcId || !itemId || count < 1) return;
  const existing = lots.find((lot) => lot.npcId === npcId && lot.itemId === itemId && lot.unit === price);
  if (existing) existing.qty += count;
  else lots.unshift({ npcId, itemId, qty: count, unit: price });
  if (lots.length > 24) lots.length = 24;
}

export function buybackLots(npcId: string): BuybackLot[] {
  return lots.filter((lot) => lot.npcId === npcId && lot.qty > 0).map((lot) => ({ ...lot }));
}

/** Take up to `qty` off the ledger. Returns the unit price that was paid. */
export function takeBuyback(npcId: string, itemId: string, qty: number): { unit: number; qty: number } | null {
  const want = Math.floor(qty);
  if (want < 1) return null;
  const lot = lots.find((entry) => entry.npcId === npcId && entry.itemId === itemId && entry.qty > 0);
  if (!lot) return null;
  const taken = Math.min(lot.qty, want);
  lot.qty -= taken;
  return { unit: lot.unit, qty: taken };
}

export function clearBuyback(): void {
  lots.length = 0;
}
