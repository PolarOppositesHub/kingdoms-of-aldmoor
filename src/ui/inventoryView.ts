import type { GameApi } from '../game/api';
import { formatCoin } from '../sim/formulas';
import { itemIconKey } from '../sim/icons';
import { bodySprite, playerVisuals, raceScale } from '../sim/appearance';
import type { EquipSlot, GameState, ItemDef } from '../sim/types';
import { askPrice, knownAbilities } from '../sim/systems';
import { armorLabel, classListLabel, gripLabel, inspectGear, SLOT_LABEL, wearRefusal } from '../sim/wear';
import { affixLabels, modsOfStack, rarityOf, setLines, wornMods } from '../sim/gear';
import iconsUrl from '../assets/icons.png?url';
import iconMeta from '../assets/icons.json';
import actorsUrl from '../assets/actors.png?url';
import portraitUrl from '../assets/portrait.png?url';
import atlas from '../assets/atlas.json';
import {
  clampPage,
  combinedSlots,
  keyStats,
  pageCount,
  pageForSlot,
  type BagSlotRef,
  type GearLayout,
} from './inventoryLayout';

export type ItemFocus = {
  itemId: string;
  source: 'worn' | 'bag' | 'shop';
  bag?: number;
  slot?: number;
  equipSlot?: EquipSlot;
  /** The bag holder itself, not a slot inside it. */
  holder?: number;
};

export type PanelFocus = ItemFocus | { emptySlot: EquipSlot } | null;

const DOLL_SCALE = 2;
const portrait = (atlas as { portrait?: { frameW: number; frameH: number; dirs: string[]; framesPerDir: number; rows: Record<string, number> } }).portrait;

function escapeHtml(value: string): string {
  return value.replaceAll('&', '&amp;').replaceAll('<', '&lt;').replaceAll('>', '&gt;').replaceAll('"', '&quot;');
}

function iconStyle(id: string): string | null {
  const key = itemIconKey(id, iconMeta.frames);
  const frame = key ? iconMeta.frames[key as keyof typeof iconMeta.frames] : undefined;
  if (!frame) return null;
  return `--fx:${frame.x};--fy:${frame.y};--sw:${iconMeta.sheetW};--sh:${iconMeta.sheetH};background-image:url(${iconsUrl})`;
}

function iconHtml(itemId: string, className = 'icon'): string {
  const style = iconStyle(itemId);
  if (!style) return `<span class="${className} icon-missing"></span>`;
  return `<span class="${className}" style="${style}"></span>`;
}

function actorLayerStyle(rowName: string): string {
  const sheet = portrait ?? { ...atlas.actors, rows: atlas.actors.rows as Record<string, number> };
  const row = sheet.rows[rowName] ?? 0;
  const frameW = sheet.frameW * DOLL_SCALE;
  const frameH = sheet.frameH * DOLL_SCALE;
  const cols = sheet.dirs.length * sheet.framesPerDir;
  const sheetW = cols * frameW;
  const sheetH = Object.keys(sheet.rows).length * frameH;
  const url = portrait ? portraitUrl : actorsUrl;
  return `--frame-y:-${row * frameH}px;--step:${frameW}px;width:${frameW}px;height:${frameH}px;background-image:url(${url});background-size:${sheetW}px ${sheetH}px;`;
}

function dollFigure(state: GameState, api: GameApi, layout: GearLayout): string {
  const body = bodySprite(state.raceId, state.sex);
  const layers = playerVisuals(state, api.content)
    .map((visual) => `<span class="doll-layer" style="${actorLayerStyle(visual.row)}"></span>`)
    .join('');
  const race = raceScale(api.content, state.raceId);
  const base = (layout.slot * 2 + 4) / 160;
  const scale = Math.max(0.35, base * Math.min(race, 1.05) / Math.max(race, 1));
  return `<div class="doll-stage"><div class="doll-fit" style="transform:scale(${scale.toFixed(3)});transform-origin:bottom center">
    <span class="doll-shadow"></span>
    <span class="doll-layer doll-body" style="${actorLayerStyle(body)}"></span>
    ${layers}
  </div></div>`;
}

function grip(label: string): string {
  return `<button type="button" class="drag-handle" aria-label="${escapeHtml(label)}"><span class="grip" aria-hidden="true"></span></button>`;
}

function sheetChrome(kind: string, title: string, sub: string, body: string, style: string, extra = '', pager = ''): string {
  return `<div class="sheet gear ${extra}" data-sheet="${kind}" style="${style}">
    <header class="sheet-bar">
      ${grip(`Move ${title}`)}
      <div class="sheet-titles"><h2>${escapeHtml(title)}</h2>${sub ? `<p>${escapeHtml(sub)}</p>` : ''}</div>
      ${pager}
      <button type="button" class="sheet-x" data-action="close" aria-label="Close ${escapeHtml(title)}"><span aria-hidden="true">×</span></button>
    </header>
    <div class="sheet-body">${body}</div>
  </div>`;
}

function gearVars(layout: GearLayout, which: 'character' | 'bags'): string {
  const icon = `--icon:${layout.icon}px`;
  if (which === 'character') return `--slot:${layout.slot}px;--doll:${layout.doll}px;--stat:${layout.stat}px;${icon}`;
  return `--cell:${layout.cell}px;--cols:${layout.cols};--rows:${layout.rows};--holder:${layout.holder}px;--holder-cols:${layout.holderCols};--holder-rows:${layout.holderRows};--holder-gap:${layout.holderGap}px;${icon}`;
}

export function characterHtml(state: GameState, api: GameApi, layout: GearLayout): string {
  const player = state.actors.find((actor) => actor.id === state.playerId);
  const name = player?.name?.trim() || 'Hero';
  const hp = player ? String(Math.round(player.hp)) : '—';
  const raceName = api.content.roster.races.find((entry) => entry.id === state.raceId)?.name ?? state.raceId;
  const className = api.content.classes[state.classId]?.name ?? state.classId;
  const coin = formatCoin(state.copper, api.content.economy);
  const slot = (id: EquipSlot) => {
    const worn = state.equipment[id];
    const item = worn ? api.content.items[worn] : undefined;
    const rarity = item ? rarityOf(item, wornMods(state, id)?.rarity) : null;
    return `<button type="button" class="slot-frame slot-${id}${rarity ? ` rarity-${rarity}` : ''}" data-action="focus-slot" data-source="worn" data-equip-slot="${id}" data-item="${worn ?? ''}" data-inspect="${worn ?? ''}" data-drop="equip" aria-label="${SLOT_LABEL[id]}${item ? `, ${item.name}` : ', empty'}">
      <span class="slot-art">${item ? iconHtml(item.id) : ''}</span>
      <small>${SLOT_LABEL[id]}</small>
    </button>`;
  };
  const stat = (label: string, value: string) => `<div class="stat-box"><span>${label}</span><b>${escapeHtml(value)}</b></div>`;
  const body = `<div class="char-body">
    <div class="paper-doll">
      ${slot('ring')}
      ${slot('head')}
      ${slot('charm')}
      ${slot('chest')}
      ${dollFigure(state, api, layout)}
      ${slot('hands')}
      ${slot('legs')}
      ${slot('feet')}
      ${slot('primary')}
      ${slot('light')}
      ${slot('secondary')}
    </div>
    <div class="stat-col">
      ${stat('AC', String(state.ac))}
      ${stat('HP', hp)}
      ${stat('STR', String(state.stats.str))}
      ${stat('STA', String(state.stats.sta))}
      <p class="char-coin">${escapeHtml(coin)}</p>
    </div>
  </div>`;
  return sheetChrome('character', 'Character', `${name} · Lv ${state.level} ${raceName} ${className}`, body, gearVars(layout, 'character'), 'char-sheet');
}

function pager(action: string, page: number, pages: number, label: string): string {
  if (pages <= 1) return '';
  const prev = page <= 0 ? 'disabled' : '';
  const next = page >= pages - 1 ? 'disabled' : '';
  return `<div class="bag-pager">
    <button type="button" data-action="${action}" data-dir="-1" ${prev} aria-label="Previous ${label}">‹</button>
    <span>${page + 1}/${pages}</span>
    <button type="button" data-action="${action}" data-dir="1" ${next} aria-label="Next ${label}">›</button>
  </div>`;
}

export function bagsHtml(state: GameState, api: GameApi, layout: GearLayout, page: number): { html: string; page: number } {
  const cells = combinedSlots(state.bags);
  const pageSize = layout.cols * layout.rows;
  const pages = pageCount(cells.length, pageSize);
  const current = clampPage(page, pages);
  const slice = cells.slice(current * pageSize, current * pageSize + pageSize);
  let used = 0;
  let total = 0;
  for (const bag of state.bags) {
    if (!bag) continue;
    total += bag.slots.length;
    for (const stack of bag.slots) if (stack) used += 1;
  }
  const holders = state.bags
    .map((bag, index) => {
      const item = bag ? api.content.items[bag.itemId] : undefined;
      return `<button type="button" class="slot-frame holder${item ? '' : ' is-empty'}" data-action="open-bag" data-holder="${index}" data-drag="bag" data-drop="bag" data-item="${item?.id ?? ''}" data-inspect="${item?.id ?? ''}" data-source="bag" aria-label="${item ? `${item.name}, bag ${index + 1}` : `Empty bag slot ${index + 1}`}">
        <span class="bag-no">${index + 1}</span>
        <span class="slot-art">${item ? iconHtml(item.id) : ''}</span>
      </button>`;
    })
    .join('');
  const grid = slice.length
    ? slice.map((cell) => bagCell(state, api, cell)).join('')
    : '<p class="empty bag-empty">No bags equipped.</p>';
  const body = `<div class="holder-row">${holders}</div><hr class="bag-rule"><div class="bag-grid">${grid}</div>`;
  const sub = `All bags · ${used} / ${total} slots`;
  return { html: sheetChrome('bags', 'Bags', sub, body, gearVars(layout, 'bags'), 'bags-sheet', pager('bag-page', current, pages, 'bag page')), page: current };
}

function bagCell(state: GameState, api: GameApi, cell: BagSlotRef): string {
  const stack = state.bags[cell.bag]?.slots[cell.slot];
  const item = stack ? api.content.items[stack.itemId] : undefined;
  const tint = `bag-tint-${cell.bag % 8}`;
  const rarity = item ? rarityOf(item, stack?.rarity) : null;
  const junk = item?.kind === 'junk' ? '<em class="junk-tag">Junk</em>' : '';
  return `<button type="button" class="slot-frame bag-cell ${tint}${item ? '' : ' is-empty'}${rarity ? ` rarity-${rarity}` : ''}" data-action="focus-item" data-source="bag" data-item="${item?.id ?? ''}" data-inspect="${item?.id ?? ''}" data-bag="${cell.bag}" data-slot="${cell.slot}" data-drag="item" data-drop="item" aria-label="${item ? `${item.name}${item.kind === 'junk' ? ', junk' : ''}, bag ${cell.bagNo}, ${stack?.qty}` : `Empty, bag ${cell.bagNo}`}">
    <span class="bag-no">${cell.bagNo}</span>
    <span class="slot-art">${item ? iconHtml(item.id) : ''}</span>
    ${junk}
    <small>${stack && stack.qty > 1 ? stack.qty : ''}</small>
  </button>`;
}

export function bagPageForHolder(state: GameState, layout: GearLayout, holder: number): number {
  const cells = combinedSlots(state.bags);
  const index = cells.findIndex((cell) => cell.bag === holder);
  return pageForSlot(index, layout.cols * layout.rows);
}

export function merchantPageHtml(state: GameState, api: GameApi, page: number, rows: number): { html: string; page: number } {
  const npc = state.actors.find((actor) => actor.id === state.ui.npcId);
  const vendor = api.content.merchant.vendors.find((entry) => entry.npcId === npc?.defId);
  const known = new Set(knownAbilities(state, api.content));
  const lines: string[] = [];
  for (const row of vendor?.stock ?? []) {
    const item = api.content.items[row.itemId];
    if (!item) continue;
    if (row.races && !row.races.includes(state.raceId)) continue;
    const taught = item.teaches ? api.content.abilities[item.teaches] : undefined;
    const locked = Boolean(taught && state.level < (taught?.level ?? 0));
    const already = Boolean(taught && known.has(taught.id));
    const price = formatCoin(askPrice(npc?.defId ?? '', row.price), api.content.economy);
    const button = locked
      ? `<button type="button" disabled>Lv ${taught?.level}</button>`
      : already
        ? `<button type="button" disabled>Known</button>`
        : `<button type="button" data-action="buy" data-item="${item.id}">${price}</button>`;
    lines.push(`<li class="shop-row${locked ? ' is-locked' : ''}" data-inspect="${item.id}" data-source="shop">
      <button type="button" class="inspect-name" data-action="inspect" data-item="${item.id}" data-source="shop" data-inspect="${item.id}" aria-label="Inspect ${escapeHtml(item.name)}">${iconHtml(item.id)}<span><strong>${escapeHtml(item.name)}</strong></span></button>
      ${button}</li>`);
  }
  const pages = pageCount(lines.length, rows);
  const current = clampPage(page, pages);
  const slice = lines.slice(current * rows, current * rows + rows).join('');
  const hint = 'Tap an item. Open bags to sell.';
  const body = `<p class="shop-hint">${hint}</p><ul class="shop-list">${slice || '<li class="shop-row"><span>Nothing for sale.</span></li>'}</ul>${pager('shop-page', current, pages, 'goods')}`;
  const title = vendor?.title ?? 'Goods';
  const coin = formatCoin(state.copper, api.content.economy);
  return {
    html: `<div class="sheet gear shop-sheet" data-sheet="merchant">
      <header class="sheet-bar">
        <div class="sheet-titles"><h2>${escapeHtml(title)} <span class="char-coin">${escapeHtml(coin)}</span></h2></div>
        <button type="button" class="sheet-x" data-action="close" aria-label="Close ${escapeHtml(title)}"><span aria-hidden="true">×</span></button>
      </header>
      <div class="sheet-body">${body}</div>
    </div>`,
    page: current,
  };
}

function popClose(): string {
  return `<button type="button" class="pop-x" data-action="clear-inspect" aria-label="Close item details"><span aria-hidden="true">×</span></button>`;
}

export function popoverHtml(state: GameState, api: GameApi, focus: PanelFocus, sellQty = 1): string {
  if (!focus) return '';
  if ('emptySlot' in focus) {
    return `<div class="pop-top"><div class="pop-titles"><strong class="pop-name">${SLOT_LABEL[focus.emptySlot]}</strong><small>Empty</small></div>${popClose()}</div><p>Nothing is worn here.</p>`;
  }
  const item = api.content.items[focus.itemId];
  if (!item) return '';
  if (focus.holder !== undefined && focus.slot === undefined) {
    const held = state.bags[focus.holder];
    const empty = Boolean(held && held.slots.every((slot) => !slot));
    const sell = state.ui.panel === 'merchant' && empty
      ? `<button type="button" data-action="sell-bag" data-holder="${focus.holder}">Sell ${formatCoin(item.value, api.content.economy)}</button>`
      : '';
    return `<div class="pop-top">${iconHtml(item.id, 'icon pop-icon')}<div class="pop-titles"><strong class="pop-name">${escapeHtml(item.name)}</strong><small>Bag ${focus.holder + 1}${item.slots ? ` · ${item.slots} slots` : ''}</small></div>${popClose()}</div><div class="pop-actions">${sell}</div>`;
  }
  const wornId = item.slot ? state.equipment[item.slot] : null;
  const worn = wornId ? api.content.items[wornId] : undefined;
  const wearing = focus.source === 'worn' && wornId === item.id;
  const view = inspectGear(state, item, worn ?? null, wearing);
  const kicker = item.kind === 'weapon' || item.kind === 'armor' || item.kind === 'light'
    ? `${item.slot ? SLOT_LABEL[item.slot] : 'Gear'} · ${item.kind === 'light' ? 'Light' : item.armorType ? armorLabel(item.armorType) : item.grip ? gripLabel(item.grip) : item.kind}`
    : view.kicker;
  const loc = focus.bag !== undefined && focus.slot !== undefined ? { bag: focus.bag, slot: focus.slot } : findHeld(state, item.id);
  const stackMods = focus.source === 'worn' && focus.equipSlot ? wornMods(state, focus.equipSlot) : loc ? modsOfStack(state.bags[loc.bag]?.slots[loc.slot]) : undefined;
  const rarity = rarityOf(item, stackMods?.rarity);
  const extra = [...affixLabels(stackMods), ...setLines(state.equipment, item.id)];
  const refusal = wearRefusal(state, item);
  const ask = focus.source === 'shop' ? priced(state, api, item.id) : null;
  const rows = keyStats(item, view.compare)
    .map((stat) => {
      const delta = stat.delta ? `<td class="delta is-${stat.tone ?? 'up'}">${escapeHtml(stat.delta)}</td>` : '<td class="delta"></td>';
      return `<tr><th>${escapeHtml(stat.label)}</th><td>${escapeHtml(stat.value)}</td>${delta}</tr>`;
    })
    .join('');
  const note = worn && !wearing && view.compare.some((row) => row.delta)
    ? `<p class="pop-note">green = change vs ${escapeHtml(worn.name)}</p>`
    : '';
  const actions = [
    wearing && focus.equipSlot ? `<button type="button" data-action="unequip" data-equip-slot="${focus.equipSlot}">Unequip</button>` : '',
    focus.source === 'bag' && item.slot && loc && !refusal ? `<button type="button" class="pop-equip" data-action="equip" data-bag="${loc.bag}" data-slot="${loc.slot}">Equip</button>` : '',
    focus.source === 'bag' && item.kind === 'consumable' && loc ? `<button type="button" data-action="use" data-bag="${loc.bag}" data-slot="${loc.slot}">Use</button>` : '',
    item.id === 'torch' && (focus.source === 'bag' || focus.source === 'worn') ? `<button type="button" data-action="place-torch">Place</button>` : '',
    item.id === 'torch' ? `<button type="button" data-action="pickup-torch">Pick up</button>` : '',
    focus.source === 'bag' && loc && state.ui.panel === 'merchant'
      ? sellControls(state, api, item, loc.bag, loc.slot, sellQty)
      : '',
    ask !== null ? `<button type="button" data-action="buy" data-item="${item.id}">Buy ${formatCoin(ask, api.content.economy)}</button>` : '',
    `<button type="button" data-action="more-stats">More stats</button>`,
  ].join('');
  const bonus = extra.length ? `<p class="pop-note">${extra.map((line) => escapeHtml(line)).join('<br>')}</p>` : '';
  return `<div class="pop-top rarity-${rarity}">${iconHtml(item.id, 'icon pop-icon')}<div class="pop-titles"><strong class="pop-name rarity-${rarity}">${escapeHtml(view.name)}</strong><small>${escapeHtml(kicker)}</small></div>${popClose()}</div>${bonus}${rows ? `<table class="pop-table"><tbody>${rows}</tbody></table>` : ''}${note}<div class="pop-actions">${actions}</div>`;
}

function sellControls(state: GameState, api: GameApi, item: ItemDef, bag: number, slot: number, qty: number): string {
  const stack = state.bags[bag]?.slots[slot];
  const total = stack?.qty ?? 1;
  const shown = Math.max(1, Math.min(total, Math.floor(qty) || 1));
  return `<span class="qty-ctl"><button type="button" data-action="qty" data-dir="-1" data-bag="${bag}" data-slot="${slot}" aria-label="Fewer">−</button><input class="qty-input" type="number" inputmode="numeric" min="1" max="${total}" value="${shown}" data-bag="${bag}" data-slot="${slot}" data-unit="${item.value}" aria-label="Qty"><button type="button" data-action="qty" data-dir="1" data-bag="${bag}" data-slot="${slot}" aria-label="More">+</button></span><button type="button" data-action="sell" data-bag="${bag}" data-slot="${slot}">Sell ${formatCoin(item.value * shown, api.content.economy)}</button>`;
}

function findHeld(state: GameState, itemId: string): { bag: number; slot: number } | null {
  for (let bag = 0; bag < state.bags.length; bag++) {
    const held = state.bags[bag];
    if (!held) continue;
    for (let slot = 0; slot < held.slots.length; slot++) {
      if (held.slots[slot]?.itemId === itemId) return { bag, slot };
    }
  }
  return null;
}

function priced(state: GameState, api: GameApi, itemId: string): number | null {
  if (state.ui.panel !== 'merchant') return null;
  const npc = state.actors.find((actor) => actor.id === state.ui.npcId);
  const vendor = npc ? api.content.merchant.vendors.find((entry) => entry.npcId === npc.defId) : undefined;
  const row = vendor?.stock.find((entry) => entry.itemId === itemId);
  if (!row || !npc) return null;
  return askPrice(npc.defId, row.price);
}

export function detailHtml(state: GameState, api: GameApi, focus: ItemFocus, short: boolean): string {
  const item = api.content.items[focus.itemId];
  if (!item) return '';
  const wornId = item.slot ? state.equipment[item.slot] : null;
  const worn = wornId ? api.content.items[wornId] : undefined;
  const wearing = focus.source === 'worn' && wornId === item.id;
  const view = inspectGear(state, item, worn ?? null, wearing);
  const lines = view.lines
    .map((line) => {
      const value = line.label === 'Value' ? formatCoin(Number(line.value), api.content.economy) : line.value;
      return `<div><dt>${escapeHtml(line.label)}</dt><dd>${escapeHtml(value)}</dd></div>`;
    })
    .join('');
  const compare = !short && view.compareTitle
    ? `<section class="inspect-compare"><h4>${escapeHtml(view.compareTitle)}</h4>${
        view.compare.length
          ? `<ul>${view.compare
              .map((row) => `<li class="is-${row.tone}"><span>${escapeHtml(row.label)}</span><em>${escapeHtml(row.delta)}</em></li>`)
              .join('')}</ul>`
          : ''
      }</section>`
    : '';
  const taught = !short && item.teaches ? classListLabel(api.content, item.teaches) : '';
  return sheetChrome(
    'gear',
    view.name,
    '',
    `<p class="equip-flag ${view.canEquip ? (wearing ? 'is-worn' : 'is-yes') : 'is-no'}">${escapeHtml(view.banner)}</p>
     ${short ? '' : `<p class="gear-blurb">${escapeHtml(view.blurb)}</p>`}
     ${taught ? `<p class="class-line">${escapeHtml(taught)}</p>` : ''}
     <dl class="inspect-grid">${lines}</dl>
     ${compare}`,
    '',
    `gear-detail${short ? ' is-short' : ''}`,
  );
}
