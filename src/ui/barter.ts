/**
 * Baldur's Gate style barter. The tray is session UI. Trade fires the
 * existing buy, sell, and sellBag intents. Prices come from tradePrice.
 */

import { buybackLots, type BuybackLot } from '../sim/buyback';
import { tradePrice } from '../sim/pricing';
import type { GameApi } from '../game/api';
import type { GameState, ItemDef } from '../sim/types';
import { formatCoin } from '../sim/formulas';
import { affixLabels, modsOfStack, rarityOf, rarityValue, setLines } from '../sim/gear';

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

/** Stage every junk stack on the tray. The player still has to press Trade. */
export function offerJunk(state: GameState, api: GameApi): number {
  let added = 0;
  for (const stack of junkStacks(state, api)) {
    const existing = lines.find((line) => line.side === 'give' && line.bag === stack.bag && line.slot === stack.slot);
    const list = rarityValue(stack.item.value, rarityOf(stack.item, state.bags[stack.bag]?.slots[stack.slot]?.rarity));
    if (existing) {
      if (existing.qty !== stack.qty || existing.list !== list) {
        existing.qty = stack.qty;
        existing.list = list;
        added += 1;
      }
    } else {
      lines.push({ key: `g-${stack.bag}-${stack.slot}`, side: 'give', itemId: stack.item.id, qty: stack.qty, bag: stack.bag, slot: stack.slot, list });
      added += 1;
    }
  }
  if (added) bump();
  return added;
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

function itemTone(state: GameState, api: GameApi, itemId: string, bag?: number, slot?: number): { rarity: string; junk: boolean } {
  const item = api.content.items[itemId];
  const stack = bag !== undefined && slot !== undefined ? state.bags[bag]?.slots[slot] : undefined;
  const rarity = rarityOf(item, stack?.rarity);
  return { rarity, junk: item?.kind === 'junk' || rarity === 'gray' };
}

function trayHtml(state: GameState, api: GameApi): string {
  const { npc } = vendorOf(state, api);
  const npcId = npc?.defId ?? '';
  const rows = lines
    .map((line) => {
      const item = api.content.items[line.itemId];
      const side = line.side === 'give' ? 'sell' : line.side === 'back' ? 'buyback' : 'buy';
      const price = tradePrice({ npcId, list: line.list, side, qty: line.qty });
      const cap = line.side === 'give' ? stackCap(state, line) : 99;
      const verb = line.side === 'give' ? 'Give' : 'Get';
      const tone = itemTone(state, api, line.itemId, line.bag, line.slot);
      const tag = tone.junk && line.side === 'give' ? '<span class="junk-tag">Junk</span>' : '';
      return `<li class="rarity-${tone.rarity}">
        <span class="line-name"><strong>${verb}</strong> <span class="rarity-${tone.rarity}">${escapeHtml(item?.name ?? line.itemId)}</span>${tag}</span>
        ${qtyPicker(line, cap)}
        <span class="line-price">${escapeHtml(formatCoin(price, api.content.economy))}</span>
        <button type="button" class="barter-drop" data-action="barter-drop" data-key="${escapeHtml(line.key)}" aria-label="Remove ${escapeHtml(item?.name ?? 'item')}">×</button>
      </li>`;
    })
    .join('');
  const empty = lines.length === 0;
  return `<section class="barter-tray${empty ? ' is-empty' : ''}" aria-label="Trade tray">
    <h3>Trade</h3>
    <ul class="barter-lines">${rows || '<li class="empty">Nothing offered.</li>'}</ul>
  </section>`;
}

export function barterFoot(state: GameState, api: GameApi): string {
  const deal = barterDeal(state, api);
  const netLabel = deal.net === 0 ? 'Even' : deal.net > 0 ? `You receive ${formatCoin(deal.net, api.content.economy)}` : `You pay ${formatCoin(-deal.net, api.content.economy)}`;
  const disabled = !lines.length || !deal.affordable ? 'disabled' : '';
  const clearDisabled = lines.length ? '' : 'disabled';
  return `<footer class="barter-foot">
    <p class="barter-net">${escapeHtml(netLabel)}</p>
    <p class="barter-coin">Your coin ${escapeHtml(formatCoin(state.copper, api.content.economy))}</p>
    <button type="button" data-action="barter-junk">Sell all junk</button>
    <button type="button" data-action="barter-clear" ${clearDisabled}>Clear tray</button>
    <button type="button" class="barter-trade" data-action="barter-trade" ${disabled}>Trade</button>
  </footer>`;
}

function stackCap(state: GameState, line: TrayLine): number {
  if (line.bag === undefined || line.slot === undefined) return line.qty;
  return state.bags[line.bag]?.slots[line.slot]?.qty ?? line.qty;
}

function goodsHtml(state: GameState, api: GameApi): { html: string; rows: number } {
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
    const rarity = rarityOf(item);
    rows.push(`<li class="shop-row rarity-${rarity}"><button type="button" class="inspect-name" ${act}><span><strong class="rarity-${rarity}">${escapeHtml(item.name)}</strong></span></button><button type="button" ${act}>${escapeHtml(label)}</button></li>`);
  }
  const empty = rows.length === 0;
  return {
    rows: rows.length,
    html: `<section class="barter-col barter-merchant${empty ? ' is-empty' : ''}" aria-label="Merchant goods"><h3>Merchant</h3><ul class="shop-list">${rows.join('') || '<li class="empty">Nothing for sale.</li>'}</ul></section>`,
  };
}

function bagsHtml(state: GameState, api: GameApi): { html: string; rows: number } {
  const rows: string[] = [];
  state.bags.forEach((bag, bagIndex) => {
    if (!bag) return;
    bag.slots.forEach((stack, slot) => {
      if (!stack) return;
      const item = api.content.items[stack.itemId];
      if (!item) return;
      const rarity = rarityOf(item, stack.rarity);
      const list = rarityValue(item.value, rarity);
      const price = tradePrice({ npcId: '', list, side: 'sell', qty: 1 });
      const tag = item.kind === 'junk' ? '<span class="junk-tag">Junk</span>' : '';
      const mods = affixLabels(modsOfStack(stack));
      const sets = setLines(state.equipment, item.id);
      const hint = [...mods, ...sets].join(' · ');
      rows.push(`<li class="shop-row rarity-${rarity}"><span class="line-name"><strong class="rarity-${rarity}">${escapeHtml(item.name)}</strong> ×${stack.qty}${tag}${hint ? `<small>${escapeHtml(hint)}</small>` : ''}</span><button type="button" data-action="barter-give" data-bag="${bagIndex}" data-slot="${slot}" data-item="${escapeHtml(item.id)}" data-list="${list}" data-cap="${stack.qty}">${escapeHtml(formatCoin(price, api.content.economy))}</button></li>`);
    });
    const empty = bag.slots.every((slot) => !slot);
    if (empty) {
      const item = api.content.items[bag.itemId];
      rows.push(`<li class="shop-row"><span><strong>${escapeHtml(item?.name ?? 'Bag')}</strong> empty</span><button type="button" data-action="sell-bag" data-holder="${bagIndex}">Sell bag</button></li>`);
    }
  });
  const empty = rows.length === 0;
  return {
    rows: rows.length,
    html: `<section class="barter-col barter-bags${empty ? ' is-empty' : ''}" aria-label="Your goods"><h3>Your goods</h3><ul class="shop-list">${rows.join('') || '<li class="empty">Your bags are empty.</li>'}</ul></section>`,
  };
}

function buybackHtml(state: GameState, api: GameApi): { html: string; rows: number } {
  const npc = state.actors.find((actor) => actor.id === state.ui.npcId);
  const lots = buybackLots(npc?.defId ?? '');
  const rows = lots
    .map((lot) => {
      const item = api.content.items[lot.itemId];
      const price = tradePrice({ npcId: npc?.defId ?? '', list: lot.unit, side: 'buyback', qty: 1 });
      const rarity = rarityOf(item);
      return `<li class="shop-row rarity-${rarity}"><span class="line-name"><strong class="rarity-${rarity}">${escapeHtml(item?.name ?? lot.itemId)}</strong> ×${lot.qty}</span><button type="button" data-action="barter-back" data-item="${escapeHtml(lot.itemId)}" data-list="${lot.unit}" data-cap="${lot.qty}">${escapeHtml(formatCoin(price, api.content.economy))}</button></li>`;
    });
  const empty = rows.length === 0;
  return {
    rows: rows.length,
    html: `<section class="barter-col barter-back${empty ? ' is-empty' : ''}" aria-label="Buyback"><h3>Buyback</h3><ul class="shop-list">${rows.join('') || '<li class="empty">Nothing to buy back.</li>'}</ul></section>`,
  };
}

export function portraitBarter(width: number, _height = 0): boolean {
  return width < 700;
}

export function barterHtml(state: GameState, api: GameApi, box: { w: number; h: number }): string {
  const { npc, vendor } = vendorOf(state, api);
  resetBarter(npc?.defId ?? '');
  const title = vendor?.title ?? 'Barter';
  const coin = formatCoin(state.copper, api.content.economy);
  const mode = portraitBarter(box.w, box.h) ? 'tabs' : 'columns';
  const showGoods = mode === 'columns' ? tab !== 'buyback' : tab === 'goods';
  const showBags = mode === 'columns' || tab === 'yours';
  const showBack = tab === 'buyback';
  const goods = goodsHtml(state, api);
  const bags = bagsHtml(state, api);
  const back = buybackHtml(state, api);
  const leftRows = showBack && mode === 'columns' ? back.rows : goods.rows;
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
  return `<div class="sheet gear shop-sheet barter-sheet" data-sheet="merchant" data-barter="${mode}" data-tab="${tab}" style="--goods-rows:${leftRows};--bags-rows:${showBags ? bags.rows : 0}">
    <header class="sheet-bar">
      <div class="sheet-titles"><h2>${escapeHtml(title)} <span class="char-coin">${escapeHtml(coin)}</span></h2></div>
      <button type="button" class="sheet-x" data-action="close" aria-label="Close ${escapeHtml(title)}"><span aria-hidden="true">×</span></button>
    </header>
    <div class="sheet-body">
      ${tabs}
      <div class="barter" style="${mode === 'columns' ? `grid-template-columns:minmax(160px, ${leftRows}fr) minmax(240px, 300px) minmax(160px, ${bags.rows}fr)` : ''}">
        ${showGoods ? goods.html : ''}
        ${showBack ? back.html : ''}
        ${trayHtml(state, api)}
        ${showBags ? bags.html : ''}
      </div>
      ${barterFoot(state, api)}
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
