/**
 * Baldur's Gate style barter. The tray is session UI. Trade fires the
 * existing buy, sell, and sellBag intents. Prices come from tradePrice.
 */

import { buybackLots, type BuybackLot } from '../sim/buyback';
import { tradePrice } from '../sim/pricing';
import type { GameApi } from '../game/api';
import type { GameState, ItemDef } from '../sim/types';
import { formatCoin } from '../sim/formulas';

export type BarterTab = 'goods' | 'buyback' | 'yours';

export interface TrayLine {
  key: string;
  side: 'give' | 'get' | 'back';
  itemId: string;
  qty: number;
  bag?: number;
  slot?: number;
  list: number;
}

let tab: BarterTab = 'goods';
let lines: TrayLine[] = [];
let merchantId = '';
let stamp = 0;

export function barterStamp(): number {
  return stamp;
}

export function barterTab(): BarterTab {
  return tab;
}

export function setBarterTab(next: BarterTab): void {
  tab = next;
  stamp += 1;
}

export function resetBarter(npcId: string): void {
  if (merchantId === npcId) return;
  merchantId = npcId;
  lines = [];
  tab = 'goods';
  stamp += 1;
}

export function barterLines(): TrayLine[] {
  return lines.map((line) => ({ ...line }));
}

function bump(): void {
  stamp += 1;
}

export function addGive(bag: number, slot: number, itemId: string, qty: number, list: number): void {
  const have = Math.max(1, Math.floor(qty));
  const existing = lines.find((line) => line.side === 'give' && line.bag === bag && line.slot === slot);
  if (existing) existing.qty = Math.min(have, existing.qty + 1);
  else lines.push({ key: `g-${bag}-${slot}`, side: 'give', itemId, qty: 1, bag, slot, list });
  bump();
}

export function addGet(itemId: string, list: number, cap = 99): void {
  const existing = lines.find((line) => line.side === 'get' && line.itemId === itemId);
  if (existing) existing.qty = Math.min(cap, existing.qty + 1);
  else lines.push({ key: `b-${itemId}`, side: 'get', itemId, qty: 1, list });
  bump();
}

export function addBack(itemId: string, list: number, cap: number): void {
  const existing = lines.find((line) => line.side === 'back' && line.itemId === itemId);
  if (existing) existing.qty = Math.min(cap, existing.qty + 1);
  else lines.push({ key: `r-${itemId}`, side: 'back', itemId, qty: 1, list });
  bump();
}

export function shiftLine(key: string, dir: number, cap: number): void {
  const line = lines.find((entry) => entry.key === key);
  if (!line) return;
  line.qty = Math.max(1, Math.min(cap, line.qty + dir));
  bump();
}

export function dropLine(key: string): void {
  lines = lines.filter((line) => line.key !== key);
  bump();
}

export function clearTray(): void {
  lines = [];
  bump();
}

function escapeHtml(value: string): string {
  return value.replace(/[&<>"']/g, (ch) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' })[ch] ?? ch);
}

function vendorOf(state: GameState, api: GameApi) {
  const npc = state.actors.find((actor) => actor.id === state.ui.npcId);
  const vendor = npc ? api.content.merchant.vendors.find((entry) => entry.npcId === npc.defId) : undefined;
  return { npc, vendor };
}

export interface BarterDeal {
  gain: number;
  cost: number;
  net: number;
  affordable: boolean;
}

export function barterDeal(state: GameState, api: GameApi): BarterDeal {
  const { npc } = vendorOf(state, api);
  const npcId = npc?.defId ?? '';
  let gain = 0;
  let cost = 0;
  for (const line of lines) {
    if (line.side === 'give') gain += tradePrice({ npcId, list: line.list, side: 'sell', qty: line.qty });
    else cost += tradePrice({ npcId, list: line.list, side: line.side === 'back' ? 'buyback' : 'buy', qty: line.qty });
  }
  const net = gain - cost;
  return { gain, cost, net, affordable: net >= 0 || state.copper + net >= 0 };
}

function qtyPicker(line: TrayLine, cap: number): string {
  return `<span class="qty-ctl">
    <button type="button" data-action="barter-qty" data-key="${escapeHtml(line.key)}" data-dir="-1" data-cap="${cap}" aria-label="Fewer">−</button>
    <span class="qty-read">${line.qty}</span>
    <button type="button" data-action="barter-qty" data-key="${escapeHtml(line.key)}" data-dir="1" data-cap="${cap}" aria-label="More">+</button>
  </span>`;
}

function trayHtml(state: GameState, api: GameApi): string {
  const { npc } = vendorOf(state, api);
  const npcId = npc?.defId ?? '';
  const deal = barterDeal(state, api);
  const rows = lines
    .map((line) => {
      const item = api.content.items[line.itemId];
      const side = line.side === 'give' ? 'sell' : line.side === 'back' ? 'buyback' : 'buy';
      const price = tradePrice({ npcId, list: line.list, side, qty: line.qty });
      const cap = line.side === 'give' ? stackCap(state, line) : 99;
      const verb = line.side === 'give' ? 'Give' : 'Get';
      return `<li>
        <span><strong>${verb}</strong> ${escapeHtml(item?.name ?? line.itemId)}</span>
        ${qtyPicker(line, cap)}
        <span>${escapeHtml(formatCoin(price, api.content.economy))}</span>
        <button type="button" data-action="barter-drop" data-key="${escapeHtml(line.key)}" aria-label="Remove ${escapeHtml(item?.name ?? 'item')}">×</button>
      </li>`;
    })
    .join('');
  const netLabel = deal.net === 0 ? 'Even' : deal.net > 0 ? `You receive ${formatCoin(deal.net, api.content.economy)}` : `You pay ${formatCoin(-deal.net, api.content.economy)}`;
  const disabled = !lines.length || !deal.affordable ? 'disabled' : '';
  return `<section class="barter-tray" aria-label="Trade tray">
    <h3>Trade</h3>
    <ul class="barter-lines">${rows || '<li class="empty">Nothing offered.</li>'}</ul>
    <p class="barter-net">${escapeHtml(netLabel)}</p>
    <p class="barter-coin">Your coin ${escapeHtml(formatCoin(state.copper, api.content.economy))}</p>
    <button type="button" data-action="barter-junk">Sell all junk</button>
    <button type="button" class="barter-trade" data-action="barter-trade" ${disabled}>Trade</button>
  </section>`;
}

function stackCap(state: GameState, line: TrayLine): number {
  if (line.bag === undefined || line.slot === undefined) return line.qty;
  return state.bags[line.bag]?.slots[line.slot]?.qty ?? line.qty;
}

function goodsHtml(state: GameState, api: GameApi): string {
  const { npc, vendor } = vendorOf(state, api);
  const known = new Set(state.learned);
  const rows: string[] = [];
  for (const row of vendor?.stock ?? []) {
    const item = api.content.items[row.itemId];
    if (!item) continue;
    if (row.races && !row.races.includes(state.raceId)) continue;
    if (vendor?.races && !vendor.races.includes(state.raceId)) continue;
    const taught = item.teaches ? api.content.abilities[item.teaches] : undefined;
    const locked = Boolean(taught && state.level < (taught?.level ?? 0));
    const already = Boolean(taught && known.has(taught.id));
    const price = tradePrice({ npcId: npc?.defId ?? '', list: row.price, side: 'buy', qty: 1 });
    const label = locked ? `Lv ${taught?.level ?? 1}` : already ? 'Known' : formatCoin(price, api.content.economy);
    const act = locked || already ? 'disabled' : `data-action="barter-get" data-item="${escapeHtml(item.id)}" data-list="${row.price}"`;
    rows.push(`<li class="shop-row"><button type="button" class="inspect-name" ${act}><span><strong>${escapeHtml(item.name)}</strong></span></button><button type="button" ${act}>${escapeHtml(label)}</button></li>`);
  }
  return `<section class="barter-col barter-merchant" aria-label="Merchant goods"><h3>Merchant</h3><ul class="shop-list">${rows.join('') || '<li>Nothing for sale.</li>'}</ul></section>`;
}

function bagsHtml(state: GameState, api: GameApi): string {
  const rows: string[] = [];
  state.bags.forEach((bag, bagIndex) => {
    if (!bag) return;
    bag.slots.forEach((stack, slot) => {
      if (!stack) return;
      const item = api.content.items[stack.itemId];
      if (!item) return;
      const price = tradePrice({ npcId: '', list: item.value, side: 'sell', qty: 1 });
      rows.push(`<li class="shop-row"><span><strong>${escapeHtml(item.name)}</strong> ×${stack.qty}</span><button type="button" data-action="barter-give" data-bag="${bagIndex}" data-slot="${slot}" data-item="${escapeHtml(item.id)}" data-list="${item.value}" data-cap="${stack.qty}">${escapeHtml(formatCoin(price, api.content.economy))}</button></li>`);
    });
    const empty = bag.slots.every((slot) => !slot);
    if (empty) {
      const item = api.content.items[bag.itemId];
      rows.push(`<li class="shop-row"><span><strong>${escapeHtml(item?.name ?? 'Bag')}</strong> empty</span><button type="button" data-action="sell-bag" data-holder="${bagIndex}">Sell bag</button></li>`);
    }
  });
  return `<section class="barter-col barter-bags" aria-label="Your goods"><h3>Your goods</h3><ul class="shop-list">${rows.join('') || '<li>Your bags are empty.</li>'}</ul></section>`;
}

function buybackHtml(state: GameState, api: GameApi): string {
  const npc = state.actors.find((actor) => actor.id === state.ui.npcId);
  const lots = buybackLots(npc?.defId ?? '');
  const rows = lots
    .map((lot) => {
      const item = api.content.items[lot.itemId];
      const price = tradePrice({ npcId: npc?.defId ?? '', list: lot.unit, side: 'buyback', qty: 1 });
      return `<li class="shop-row"><span><strong>${escapeHtml(item?.name ?? lot.itemId)}</strong> ×${lot.qty}</span><button type="button" data-action="barter-back" data-item="${escapeHtml(lot.itemId)}" data-list="${lot.unit}" data-cap="${lot.qty}">${escapeHtml(formatCoin(price, api.content.economy))}</button></li>`;
    })
    .join('');
  return `<section class="barter-col barter-back" aria-label="Buyback"><h3>Buyback</h3><ul class="shop-list">${rows || '<li>Nothing to buy back.</li>'}</ul></section>`;
}

export function portraitBarter(width: number, height: number): boolean {
  return width < 700 && height >= width;
}

export function barterHtml(state: GameState, api: GameApi, width: number, height: number): string {
  const { npc, vendor } = vendorOf(state, api);
  resetBarter(npc?.defId ?? '');
  const title = vendor?.title ?? 'Barter';
  const coin = formatCoin(state.copper, api.content.economy);
  const mode = portraitBarter(width, height) ? 'tabs' : 'columns';
  const showGoods = mode === 'columns' ? tab !== 'buyback' : tab === 'goods';
  const showBags = mode === 'columns' || tab === 'yours';
  const showBack = tab === 'buyback';
  const pressed = (id: BarterTab) => (tab === id ? 'true' : 'false');
  const tabs =
    mode === 'tabs'
      ? `<div class="barter-tabs" role="tablist">
          <button type="button" data-action="barter-tab" data-tab="goods" aria-pressed="${pressed('goods')}">Merchant</button>
          <button type="button" data-action="barter-tab" data-tab="yours" aria-pressed="${pressed('yours')}">Your goods</button>
          <button type="button" data-action="barter-tab" data-tab="buyback" aria-pressed="${pressed('buyback')}">Buyback</button>
        </div>`
      : `<div class="barter-tabs" role="tablist">
          <button type="button" data-action="barter-tab" data-tab="goods" aria-pressed="${tab === 'buyback' ? 'false' : 'true'}">Goods</button>
          <button type="button" data-action="barter-tab" data-tab="buyback" aria-pressed="${pressed('buyback')}">Buyback</button>
        </div>`;
  return `<div class="sheet gear shop-sheet barter-sheet" data-sheet="merchant" data-barter="${mode}" data-tab="${tab}">
    <header class="sheet-bar">
      <div class="sheet-titles"><h2>${escapeHtml(title)} <span class="char-coin">${escapeHtml(coin)}</span></h2></div>
      <button type="button" class="sheet-x" data-action="close" aria-label="Close ${escapeHtml(title)}"><span aria-hidden="true">×</span></button>
    </header>
    <div class="sheet-body">
      ${tabs}
      <div class="barter">
        ${showGoods ? goodsHtml(state, api) : ''}
        ${showBack ? buybackHtml(state, api) : ''}
        ${trayHtml(state, api)}
        ${showBags ? bagsHtml(state, api) : ''}
      </div>
    </div>
  </div>`;
}

export function junkStacks(state: GameState, api: GameApi): Array<{ bag: number; slot: number; qty: number; item: ItemDef }> {
  const found: Array<{ bag: number; slot: number; qty: number; item: ItemDef }> = [];
  state.bags.forEach((bag, bagIndex) => {
    bag?.slots.forEach((stack, slot) => {
      if (!stack) return;
      const item = api.content.items[stack.itemId];
      if (item?.kind === 'junk') found.push({ bag: bagIndex, slot, qty: stack.qty, item });
    });
  });
  return found;
}

export function buybackOffer(npcId: string, itemId: string): BuybackLot | undefined {
  return buybackLots(npcId).find((lot) => lot.itemId === itemId);
}
