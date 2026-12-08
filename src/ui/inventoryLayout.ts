/** Inventory window geometry. Phone portrait stacks Character over Bags. Every other screen puts them side by side. */

import type { ItemDef } from '../sim/types';
import { diceText, type CompareLine } from '../sim/wear';

export type Box = { x: number; y: number; w: number; h: number };
export type FrameInset = { top: number; right: number; bottom: number; left: number };

const ZERO: FrameInset = { top: 0, right: 0, bottom: 0, left: 0 };

/** Sheet border, top and bottom, in pixels. Matches `.sheet.gear` border-box. */
export const GEAR_BORDER = 4;
export const GEAR_HEADER = 44;
export const GEAR_PAD = 8;
export const SECTION_GAP = 4;
export const CONTROL = 44;
export const GRID_ROWS = 4;
export const CELL_MAX = 52;
export const CELL_MIN = 44;

/** Height inside the sheet body, under the title bar. */
export function bodyBudget(windowH: number): number {
  return windowH - GEAR_BORDER - GEAR_HEADER - GEAR_PAD;
}

export function characterNeeds(slot: number): number {
  const stats = 32;
  const doll = slot * 3 + SECTION_GAP * 2;
  return stats + SECTION_GAP + doll;
}

export function bagsNeeds(holderRows: number, cell: number, gridRows = GRID_ROWS, holderGap = SECTION_GAP): number {
  const holders = holderRows * CONTROL + Math.max(0, holderRows - 1) * holderGap;
  const grid = gridRows * cell + Math.max(0, gridRows - 1) * SECTION_GAP;
  return holders + SECTION_GAP + CONTROL + SECTION_GAP + grid;
}

export function merchantListHeight(rows: number): number {
  if (rows <= 0) return 0;
  return rows * CONTROL + Math.max(0, rows - 1) * SECTION_GAP;
}

/** Hint line, gap, paged rows, gap, pager. */
export function merchantNeeds(rows: number): number {
  const hint = 20;
  return hint + SECTION_GAP + merchantListHeight(rows) + SECTION_GAP + CONTROL;
}

export function merchantRowsFor(windowH: number): number {
  const room = bodyBudget(windowH) - 20 - SECTION_GAP - CONTROL - SECTION_GAP;
  if (room < CONTROL) return 1;
  return Math.max(1, Math.floor((room + SECTION_GAP) / (CONTROL + SECTION_GAP)));
}

/** iPhone portrait. iPad portrait is tall, but wider than a phone, so it sits side by side. */
export function inventoryStacked(viewWidth: number, viewHeight: number): boolean {
  return viewWidth <= 430 && viewHeight > viewWidth;
}

export function bagGridShape(viewWidth: number, viewHeight: number): { cols: number; rows: number } {
  return inventoryStacked(viewWidth, viewHeight) ? { cols: 6, rows: GRID_ROWS } : { cols: 8, rows: GRID_ROWS };
}

/** One row when eight 44px holders fit. Otherwise they wrap, still at 44px. */
export function holderStrip(gridWidth: number): { cols: number; rows: number; gap: number } {
  if (gridWidth >= 8 * CONTROL) {
    const leftover = gridWidth - 8 * CONTROL;
    return { cols: 8, rows: 1, gap: Math.min(SECTION_GAP, Math.floor(leftover / 7)) };
  }
  const cols = Math.max(1, Math.min(7, Math.floor((gridWidth + SECTION_GAP) / (CONTROL + SECTION_GAP))));
  return { cols, rows: Math.ceil(8 / cols), gap: SECTION_GAP };
}

function cellForWidth(gridWidth: number, cols: number): number {
  const room = gridWidth - SECTION_GAP * Math.max(0, cols - 1);
  return Math.floor(room / Math.max(1, cols));
}

function gridWidth(windowW: number): number {
  return Math.max(0, windowW - GEAR_BORDER - GEAR_PAD);
}

export type GearLayout = {
  stacked: boolean;
  character: Box;
  bags: Box;
  cols: number;
  rows: number;
  cell: number;
  slot: number;
  holderRows: number;
  holderCols: number;
  holderGap: number;
};

function place(x: number, y: number, w: number, h: number): Box {
  return { x: Math.round(x), y: Math.round(y), w: Math.round(w), h: Math.round(h) };
}

/**
 * Default Character and Bags boxes for this viewport. Saved positions still win.
 * The numbers are chosen so the paperdoll, the holder strip, and one bag page
 * fit inside the windows with nothing left to scroll.
 */
export function gearLayout(viewWidth: number, viewHeight: number, inset: FrameInset = ZERO): GearLayout {
  const left = inset.left;
  const top = inset.top;
  const frameW = Math.max(32, viewWidth - inset.left - inset.right);
  const frameH = Math.max(32, viewHeight - inset.top - inset.bottom);
  const margin = 4;
  const between = 4;
  const stacked = inventoryStacked(viewWidth, viewHeight);
  const shape = bagGridShape(viewWidth, viewHeight);
  const minChar = characterNeeds(CELL_MIN) + GEAR_BORDER + GEAR_HEADER + GEAR_PAD;

  if (stacked) {
    const width = frameW - margin * 2;
    const avail = frameH - margin * 2 - between;
    const strip = holderStrip(gridWidth(width));
    const byWidth = cellForWidth(gridWidth(width), shape.cols);
    let cell = Math.min(CELL_MAX, Math.max(CELL_MIN, byWidth));
    let charH = Math.min(280, Math.max(minChar, avail - (bagsNeeds(strip.rows, cell, shape.rows, strip.gap) + GEAR_BORDER + GEAR_HEADER + GEAR_PAD)));
    const bagsHFor = (characterH: number) => avail - characterH;
    while (charH > minChar && bagsNeeds(strip.rows, cell, shape.rows, strip.gap) > bodyBudget(bagsHFor(charH))) charH -= 1;
    while (cell > CELL_MIN && bagsNeeds(strip.rows, cell, shape.rows, strip.gap) > bodyBudget(bagsHFor(charH))) cell -= 1;
    cell = Math.min(cell, Math.max(CELL_MIN, byWidth));
    let slot = CELL_MAX;
    while (slot > CELL_MIN && characterNeeds(slot) > bodyBudget(charH)) slot -= 1;
    const bagsH = Math.max(32, avail - charH);
    return {
      stacked,
      character: place(left + margin, top + margin, width, charH),
      bags: place(left + margin, top + margin + charH + between, width, bagsH),
      cols: shape.cols,
      rows: shape.rows,
      cell,
      slot,
      holderRows: strip.rows,
      holderCols: strip.cols,
      holderGap: strip.gap,
    };
  }

  const height = frameH - margin * 2;
  const widestBags = (cell: number) => cell * shape.cols + SECTION_GAP * (shape.cols - 1) + GEAR_BORDER + GEAR_PAD;
  const bagsMin = widestBags(CELL_MIN);
  let charW = Math.min(320, Math.max(220, Math.round(frameW * 0.36)));
  const roomForBags = frameW - margin * 2 - between - charW;
  if (roomForBags < bagsMin) charW = Math.max(200, frameW - margin * 2 - between - bagsMin);
  const bagsW = frameW - margin * 2 - between - charW;
  const strip = holderStrip(gridWidth(bagsW));
  const byWidth = cellForWidth(gridWidth(bagsW), shape.cols);
  let cell = Math.min(CELL_MAX, Math.max(CELL_MIN, byWidth));
  while (cell > CELL_MIN && bagsNeeds(strip.rows, cell, shape.rows, strip.gap) > bodyBudget(height)) cell -= 1;
  cell = Math.min(cell, Math.max(CELL_MIN, byWidth));
  let slot = CELL_MAX;
  while (slot > CELL_MIN && characterNeeds(slot) > bodyBudget(height)) slot -= 1;
  return {
    stacked,
    character: place(left + margin, top + margin, charW, height),
    bags: place(left + margin + charW + between, top + margin, bagsW, height),
    cols: shape.cols,
    rows: shape.rows,
    cell,
    slot,
    holderRows: strip.rows,
    holderCols: strip.cols,
    holderGap: strip.gap,
  };
}

export function merchantBox(viewWidth: number, viewHeight: number, inset: FrameInset = ZERO): Box {
  const frameW = Math.max(32, viewWidth - inset.left - inset.right);
  const frameH = Math.max(32, viewHeight - inset.top - inset.bottom);
  const margin = 8;
  const w = Math.min(440, Math.max(32, frameW - margin * 2));
  const h = Math.max(32, frameH - margin * 2);
  return place(inset.left + Math.round((frameW - w) / 2), inset.top + margin, w, h);
}

export function detailBox(viewWidth: number, viewHeight: number, inset: FrameInset = ZERO): Box {
  const frameW = Math.max(32, viewWidth - inset.left - inset.right);
  const frameH = Math.max(32, viewHeight - inset.top - inset.bottom);
  const margin = 8;
  const w = Math.min(480, Math.max(32, frameW - margin * 2));
  const h = Math.max(32, frameH - margin * 2);
  return place(inset.left + Math.round((frameW - w) / 2), inset.top + margin, w, h);
}

export function layoutFits(layout: GearLayout): boolean {
  const charOk = characterNeeds(layout.slot) <= bodyBudget(layout.character.h) + 0.5;
  const bagsOk = bagsNeeds(layout.holderRows, layout.cell, layout.rows, layout.holderGap) <= bodyBudget(layout.bags.h) + 0.5;
  const inside =
    layout.character.x >= 0 &&
    layout.character.y >= 0 &&
    layout.bags.x >= 0 &&
    layout.bags.y >= 0;
  const cellsOk = layout.cell >= CELL_MIN && layout.cell <= CELL_MAX && layout.slot >= CELL_MIN;
  return charOk && bagsOk && inside && cellsOk && layout.holderRows >= 1;
}

export type BagSlotRef = { bag: number; slot: number; bagNo: number };

export function combinedSlots(bags: ReadonlyArray<{ slots: readonly unknown[] } | null>): BagSlotRef[] {
  const out: BagSlotRef[] = [];
  bags.forEach((held, index) => {
    if (!held) return;
    held.slots.forEach((_, slot) => {
      out.push({ bag: index, slot, bagNo: index + 1 });
    });
  });
  return out;
}

export function pageCount(total: number, pageSize: number): number {
  if (pageSize <= 0) return 1;
  if (total <= 0) return 1;
  return Math.ceil(total / pageSize);
}

export function clampPage(page: number, pages: number): number {
  const last = Math.max(0, pages - 1);
  if (!Number.isFinite(page)) return 0;
  return Math.min(last, Math.max(0, Math.floor(page)));
}

export function pageForSlot(index: number, pageSize: number): number {
  if (pageSize <= 0 || index < 0) return 0;
  return Math.floor(index / pageSize);
}

export type PopStat = { label: string; value: string; delta?: string; tone?: 'up' | 'down' };

/** Three or four facts for the anchored popover, with the compare delta when one exists. */
export function keyStats(item: ItemDef, compare: readonly CompareLine[] = []): PopStat[] {
  const stats: PopStat[] = [];
  const toneOf = (label: string) => compare.find((row) => row.label.toLowerCase() === label.toLowerCase());
  const push = (label: string, value: string) => {
    if (stats.length >= 4 || !value) return;
    const row = toneOf(label);
    stats.push({ label, value, ...(row ? { delta: row.delta, tone: row.tone } : {}) });
  };
  if (item.kind === 'consumable') {
    if (item.heal) push('Heal', String(item.heal));
    return stats;
  }
  if (item.kind === 'bag') {
    if (item.slots) push('Slots', String(item.slots));
    return stats;
  }
  if (item.kind === 'armor' || item.ac) push('AC', item.ac ? String(item.ac) : '0');
  if (item.damage) push('Damage', diceText(item.damage));
  if (item.delayMs) push('Delay', `${(item.delayMs / 1000).toFixed(1)}s`);
  const bonus = item.bonuses ?? {};
  for (const key of ['str', 'sta', 'agi', 'dex', 'wis', 'int', 'cha'] as const) {
    const value = bonus[key];
    if (!value) continue;
    push(key.toUpperCase(), value > 0 ? `+${value}` : String(value));
  }
  if (bonus.hp) push('HP', bonus.hp > 0 ? `+${bonus.hp}` : String(bonus.hp));
  if (bonus.mana) push('Mana', bonus.mana > 0 ? `+${bonus.mana}` : String(bonus.mana));
  return stats.slice(0, 4);
}
