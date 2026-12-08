/** Inventory window geometry. Phone portrait stacks Character over Bags. Landscape, iPad, and desktop put them side by side. Windows hug their contents. Slots grow with the screen, and bag columns fill the panel width. */

import type { ItemDef } from '../sim/types';
import { diceText, type CompareLine } from '../sim/wear';

export type Box = { x: number; y: number; w: number; h: number };
export type FrameInset = { top: number; right: number; bottom: number; left: number };

const ZERO: FrameInset = { top: 0, right: 0, bottom: 0, left: 0 };

/** Sheet border, top and bottom, in pixels. Matches `.sheet.gear` border-box. */
export const GEAR_BORDER = 4;
/** Merchant title bar. Character and Bags use WINDOW_HEADER. */
export const GEAR_HEADER = 44;
/** Character and Bags title bar: grip, pixel title, serif subtitle, close. */
export const WINDOW_HEADER = 52;
export const GEAR_PAD = 8;
export const SECTION_GAP = 4;
export const CONTROL = 44;
export const GRID_ROWS = 4;
export const CELL_MIN = 44;
export const SLOT_MAX = 96;
const HOLDER_CAP = 56;
const RULE = 9;
const MAX_COLS = 12;

/** Height inside the sheet body, under the title bar. */
export function bodyBudget(windowH: number): number {
  return windowH - GEAR_BORDER - GEAR_HEADER - GEAR_PAD;
}

/** Four slot rows around the paper doll. Stats sit beside that grid, so they do not add height. */
export function characterNeeds(slot: number): number {
  return slot * 4 + SECTION_GAP * 3;
}

export function bagsNeeds(holderRows: number, cell: number, gridRows = GRID_ROWS, holderGap = SECTION_GAP, holder = CONTROL): number {
  const holders = holderRows * holder + Math.max(0, holderRows - 1) * holderGap;
  const grid = gridRows * cell + Math.max(0, gridRows - 1) * SECTION_GAP;
  return holders + RULE + grid;
}

export function windowBudget(windowH: number, header = WINDOW_HEADER): number {
  return windowH - GEAR_BORDER - header - GEAR_PAD;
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

/** How far slots grow past a phone. 1 on a handset, larger on iPad and desktop. */
export function inventoryScale(viewWidth: number, viewHeight: number): number {
  const short = Math.min(viewWidth, viewHeight);
  if (short <= 520) return 1;
  return Math.min(1.85, short / 540);
}

export function bagGridShape(viewWidth: number, viewHeight: number): { cols: number; rows: number } {
  const layout = gearLayout(viewWidth, viewHeight);
  return { cols: layout.cols, rows: layout.rows };
}

type HolderStrip = { cols: number; rows: number; gap: number; size: number };

/** One row when eight 44px holders fit. Otherwise they wrap. The row fills the panel. */
export function holderStrip(gridWidth: number): HolderStrip {
  const gap = SECTION_GAP;
  if (gridWidth >= 8 * CONTROL + gap * 7) {
    const size = Math.min(HOLDER_CAP, Math.floor((gridWidth - gap * 7) / 8));
    return { cols: 8, rows: 1, gap, size: Math.max(CONTROL, size) };
  }
  const cols = Math.max(1, Math.min(7, Math.floor((gridWidth + gap) / (CONTROL + gap))));
  const rows = Math.ceil(8 / cols);
  const size = Math.min(HOLDER_CAP, Math.floor((gridWidth - gap * Math.max(0, cols - 1)) / Math.max(1, cols)));
  return { cols, rows, gap, size: Math.max(CONTROL, size) };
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
  stat: number;
  icon: number;
  holder: number;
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
function overlaps(a: Box, b: Box): boolean {
  return a.x < b.x + b.w && a.x + a.w > b.x && a.y < b.y + b.h && a.y + a.h > b.y;
}

function cuts(box: Box, block: Box, gap: number): Box[] {
  if (!overlaps(box, block)) return [box];
  const options: Box[] = [];
  const right = block.x - gap - box.x;
  if (right >= 160) options.push({ ...box, w: right });
  const leftX = block.x + block.w + gap;
  const leftW = box.x + box.w - leftX;
  if (leftW >= 160) options.push({ ...box, x: leftX, w: leftW });
  const bottom = block.y - gap - box.y;
  if (bottom >= 160) options.push({ ...box, h: bottom });
  const topY = block.y + block.h + gap;
  const topH = box.y + box.h - topY;
  if (topH >= 160) options.push({ ...box, y: topY, h: topH });
  return options.length ? options : [box];
}

function windowHoldsGear(box: Box, kind: 'character' | 'bags'): boolean {
  if (kind === 'character') return box.w >= 220 && characterNeeds(CELL_MIN) <= windowBudget(box.h);
  const inner = gridWidth(box.w);
  const strip = holderStrip(inner);
  const shaped = gridFor(inner, CELL_MIN);
  return bagsNeeds(strip.rows, shaped.cell, 2, strip.gap, strip.size) <= windowBudget(box.h);
}

function gearDeficit(box: Box, kind: 'character' | 'bags'): number {
  if (windowHoldsGear(box, kind)) return 0;
  if (kind === 'character') return Math.max(0, characterNeeds(CELL_MIN) - windowBudget(box.h)) + Math.max(0, 220 - box.w);
  const inner = gridWidth(box.w);
  const strip = holderStrip(inner);
  const shaped = gridFor(inner, CELL_MIN);
  const need = bagsNeeds(strip.rows, Math.max(CELL_MIN, shaped.cell), 2, strip.gap, strip.size);
  return Math.max(0, need - windowBudget(box.h)) + (shaped.cell < CELL_MIN ? 200 : 0);
}

/** Cut one edge so the window no longer covers an obstacle. Prefer a piece that still holds its contents. */
function separateFrom(box: Box, block: Box, gap: number, kind: 'character' | 'bags'): Box {
  const options = cuts(box, block, gap);
  options.sort((a, b) => gearDeficit(a, kind) - gearDeficit(b, kind) || b.w * b.h - a.w * a.h);
  return options[0];
}

function targetSlot(scale: number): number {
  return Math.round(Math.min(SLOT_MAX, Math.max(CELL_MIN, 48 * scale)));
}

function statFor(scale: number, inner: number, slot: number): number {
  const want = Math.round(Math.min(120, Math.max(68, 76 * scale)));
  const doll = Math.max(52, Math.round(slot * 1.15));
  const room = inner - slot * 2 - doll - SECTION_GAP * 3;
  return Math.max(60, Math.min(want, Math.max(60, room)));
}

function slotFor(inner: number, target: number, stat: number): number {
  let slot = target;
  const fits = (size: number) => size * 2 + Math.max(52, Math.round(size * 1.15)) + stat + SECTION_GAP * 3 <= inner;
  while (slot > CELL_MIN && !fits(slot)) slot -= 1;
  return slot;
}

/** Columns that fill `inner` with cells near `target`, and no empty gutter wider than one column. */
function gridFor(inner: number, target: number): { cols: number; cell: number } {
  const gap = SECTION_GAP;
  let cols = Math.round(inner / Math.max(1, target + gap));
  cols = Math.max(4, Math.min(MAX_COLS, cols || 4));
  while (cols > 4 && Math.floor((inner - gap * (cols - 1)) / cols) < CELL_MIN) cols -= 1;
  const cell = Math.floor((inner - gap * Math.max(0, cols - 1)) / Math.max(1, cols));
  return { cols, cell: Math.max(CELL_MIN, cell) };
}

function iconFor(cell: number): number {
  return Math.round(Math.min(64, Math.max(22, cell * 0.52)));
}

/** A few pixels so subpixel grid rows and the divider do not spill into a scrollbar. */
const SLACK = 6;
/** Clear strip of the world between Character and Bags when they sit side by side. */
const SIDE_GAP = 12;

function charBoxHeight(slot: number): number {
  return GEAR_BORDER + WINDOW_HEADER + GEAR_PAD + characterNeeds(slot) + SLACK;
}

function bagsBoxHeight(strip: HolderStrip, cell: number, rows: number): number {
  return GEAR_BORDER + WINDOW_HEADER + GEAR_PAD + bagsNeeds(strip.rows, cell, rows, strip.gap, strip.size) + SLACK;
}

function fitBags(inner: number, budgetH: number, target: number): { cols: number; cell: number; rows: number; strip: HolderStrip } {
  const strip = holderStrip(inner);
  const shaped = gridFor(inner, target);
  let cols = shaped.cols;
  let cell = shaped.cell;
  let rows = GRID_ROWS;
  const need = () => bagsNeeds(strip.rows, cell, rows, strip.gap, strip.size);
  const budget = windowBudget(budgetH);
  while (rows > 1 && need() > budget) rows -= 1;
  if (need() > budget) {
    const fixed = strip.rows * strip.size + Math.max(0, strip.rows - 1) * strip.gap + RULE + Math.max(0, rows - 1) * SECTION_GAP;
    cell = Math.max(CELL_MIN, Math.min(cell, Math.floor((budget - fixed) / Math.max(1, rows))));
  }
  return { cols, cell, rows, strip };
}

function refit(laid: GearLayout): GearLayout {
  const inner = gridWidth(laid.bags.w);
  const fitted = fitBags(inner, laid.bags.h, Math.max(CELL_MIN, laid.cell));
  const charInner = gridWidth(laid.character.w);
  let slot = slotFor(charInner, laid.slot, laid.stat);
  let stat = statFor(1, charInner, slot);
  slot = slotFor(charInner, slot, stat);
  while (slot > CELL_MIN && characterNeeds(slot) > windowBudget(laid.character.h)) slot -= 1;
  stat = statFor(1, charInner, slot);
  return {
    ...laid,
    character: place(laid.character.x, laid.character.y, laid.character.w, laid.character.h),
    bags: place(laid.bags.x, laid.bags.y, laid.bags.w, laid.bags.h),
    cols: fitted.cols,
    rows: fitted.rows,
    cell: fitted.cell,
    slot,
    stat,
    icon: iconFor(Math.min(slot, fitted.cell)),
    holder: fitted.strip.size,
    holderRows: fitted.strip.rows,
    holderCols: fitted.strip.cols,
    holderGap: fitted.strip.gap,
  };
}

export function gearLayout(viewWidth: number, viewHeight: number, inset: FrameInset = ZERO, avoid: readonly Box[] = []): GearLayout {
  const frameW = Math.max(32, viewWidth - inset.left - inset.right);
  const frameH = Math.max(32, viewHeight - inset.top - inset.bottom);
  const margin = 4;
  const stacked = inventoryStacked(viewWidth, viewHeight);
  const between = stacked ? 4 : SIDE_GAP;
  const scale = inventoryScale(viewWidth, viewHeight);
  const target = targetSlot(scale);
  const availW = Math.max(32, frameW - margin * 2);
  const availH = Math.max(32, frameH - margin * 2);
  const originX = inset.left + margin;
  const originY = inset.top + margin;

  if (stacked) {
    const inner = gridWidth(availW);
    let stat = statFor(scale, inner, target);
    let slot = slotFor(inner, target, stat);
    stat = statFor(scale, inner, slot);
    let charH = charBoxHeight(slot);
    const maxChar = Math.max(charBoxHeight(CELL_MIN), Math.floor(availH * 0.5));
    while (slot > CELL_MIN && charH > maxChar) {
      slot -= 1;
      charH = charBoxHeight(slot);
    }
    const bagsTop = originY + charH + between;
    const bagsMax = Math.max(160, inset.top + frameH - margin - bagsTop);
    const fitted = fitBags(inner, bagsMax, Math.max(slot, target));
    const bagsH = Math.min(bagsMax, bagsBoxHeight(fitted.strip, fitted.cell, fitted.rows));
    return finish(
      blank({
        stacked,
        character: place(originX, originY, availW, charH),
        bags: place(originX, bagsTop, availW, bagsH),
        cols: fitted.cols,
        rows: fitted.rows,
        cell: fitted.cell,
        slot,
        stat,
        icon: iconFor(Math.min(slot, fitted.cell)),
        holder: fitted.strip.size,
        holderRows: fitted.strip.rows,
        holderCols: fitted.strip.cols,
        holderGap: fitted.strip.gap,
      }),
      avoid,
      frameRight(viewWidth, inset),
      frameBottom(viewHeight, inset),
    );
  }

  let stat = statFor(scale, 420, target);
  const doll = Math.max(64, Math.round(target * 1.35));
  let charW = Math.min(Math.floor(availW * 0.42), GEAR_BORDER + GEAR_PAD + target * 2 + doll + stat + SECTION_GAP * 3);
  const minBags = GEAR_BORDER + GEAR_PAD + CELL_MIN * 4 + SECTION_GAP * 3;
  if (availW - between - charW < minBags) charW = Math.max(240, availW - between - minBags);
  const bagsW = availW - between - charW;
  const charInner = gridWidth(charW);
  let slot = slotFor(charInner, target, stat);
  stat = statFor(scale, charInner, slot);
  slot = slotFor(charInner, slot, stat);
  while (slot > CELL_MIN && charBoxHeight(slot) > availH) slot -= 1;
  const charH = Math.min(availH, charBoxHeight(slot));
  const fitted = fitBags(gridWidth(bagsW), availH, Math.max(slot, target));
  const bagsH = Math.min(availH, bagsBoxHeight(fitted.strip, fitted.cell, fitted.rows));
  return finish(
    blank({
      stacked,
      character: place(originX, originY, charW, charH),
      bags: place(originX + charW + between, originY, bagsW, bagsH),
      cols: fitted.cols,
      rows: fitted.rows,
      cell: fitted.cell,
      slot,
      stat,
      icon: iconFor(Math.min(slot, fitted.cell)),
      holder: fitted.strip.size,
      holderRows: fitted.strip.rows,
      holderCols: fitted.strip.cols,
      holderGap: fitted.strip.gap,
    }),
    avoid,
    frameRight(viewWidth, inset),
    frameBottom(viewHeight, inset),
  );
}

function blank(layout: GearLayout): GearLayout {
  return layout;
}

function frameRight(viewWidth: number, inset: FrameInset): number {
  return viewWidth - inset.right;
}

function frameBottom(viewHeight: number, inset: FrameInset): number {
  return viewHeight - inset.bottom;
}

function finish(laid: GearLayout, avoid: readonly Box[], right: number, bottom: number): GearLayout {
  if (!avoid.length) return pullApart(laid, right);
  const gap = 4;
  let character = laid.character;
  let bags = laid.bags;
  for (const block of avoid) {
    character = separateFrom(character, block, gap, 'character');
    bags = separateFrom(bags, block, gap, 'bags');
  }
  if (laid.stacked && overlaps(character, bags)) {
    const y = character.y + character.h + gap;
    bags = { ...bags, y, h: Math.max(160, bottom - 4 - y) };
    for (const block of avoid) bags = separateFrom(bags, block, gap, 'bags');
  }
  if (!laid.stacked && overlaps(character, bags)) {
    const x = character.x + character.w + SIDE_GAP;
    bags = { ...bags, x, w: Math.max(160, right - 4 - x) };
    for (const block of avoid) bags = separateFrom(bags, block, gap, 'bags');
  }
  const cleared = tighten(refit({ ...laid, character, bags }), avoid, bottom);
  const next = pullApart(cleared, right);
  const hits = avoid.some((block) => overlaps(next.character, block) || overlaps(next.bags, block));
  if (hits || overlaps(next.character, next.bags)) return pullApart(cleared, right);
  return next;
}

/**
 * Side-by-side windows keep a gap. Bags stays where obstacle avoidance put it
 * when that spot is already clear, and the character window narrows (slots
 * scale down) so the stat column is not underneath Bags.
 */
function pullApart(laid: GearLayout, right: number): GearLayout {
  if (laid.stacked) return laid;
  const limit = right - 4;
  const minChar = GEAR_BORDER + GEAR_PAD + CELL_MIN * 2 + 52 + 64 + SECTION_GAP * 3;
  let character = { ...laid.character };
  let bags = { ...laid.bags };
  const wantX = character.x + character.w + SIDE_GAP;
  if (bags.x < wantX) {
    const shrinkTo = bags.x - SIDE_GAP - character.x;
    if (shrinkTo >= minChar) character = { ...character, w: Math.round(shrinkTo) };
    else {
      character = { ...character, w: Math.round(Math.min(character.w, minChar)) };
      bags = { ...bags, x: character.x + character.w + SIDE_GAP };
    }
  } else if (bags.x > wantX && character.w > minChar) {
    bags = { ...bags, x: wantX };
  }
  if (bags.x + bags.w > limit) bags = { ...bags, w: Math.max(32, limit - bags.x) };
  const fitted = refit({ ...laid, character, bags });
  if (fitted.bags.x + 1 >= fitted.character.x + fitted.character.w + SIDE_GAP) return fitted;
  return {
    ...fitted,
    bags: { ...fitted.bags, x: fitted.character.x + fitted.character.w + SIDE_GAP },
  };
}

/** Drop leftover panel height once the contents have a size. Moving bags up stays clear of the menu and the map buttons. */
function tighten(laid: GearLayout, avoid: readonly Box[], bottom: number): GearLayout {
  const charH = Math.min(laid.character.h, charBoxHeight(laid.slot));
  const character = { ...laid.character, h: charH };
  const strip: HolderStrip = { cols: laid.holderCols, rows: laid.holderRows, gap: laid.holderGap, size: laid.holder };
  const bagsH = Math.min(laid.bags.h, bagsBoxHeight(strip, laid.cell, laid.rows));
  let bags = { ...laid.bags, h: bagsH };
  if (laid.stacked) {
    const y = character.y + character.h + 4;
    const candidate = { ...bags, y, h: bagsH };
    const blocked = avoid.some((block) => overlaps(candidate, block)) || overlaps(candidate, character);
    if (!blocked && candidate.y + candidate.h <= bottom) bags = candidate;
  }
  return { ...laid, character, bags };
}

/**
 * Keep a dragged Character or Bags window inside the safe area and off the
 * menu and map buttons. The window keeps its size; only the origin moves.
 */
export function clampGearMove(box: Box, viewWidth: number, viewHeight: number, inset: FrameInset = ZERO, obstacles: readonly Box[] = []): Box {
  const left = Number.isFinite(inset.left) ? inset.left : 0;
  const top = Number.isFinite(inset.top) ? inset.top : 0;
  const right = (Number.isFinite(viewWidth) ? viewWidth : 0) - (Number.isFinite(inset.right) ? inset.right : 0);
  const bottom = (Number.isFinite(viewHeight) ? viewHeight : 0) - (Number.isFinite(inset.bottom) ? inset.bottom : 0);
  const gap = 4;
  const w = box.w;
  const h = box.h;
  const maxX = Math.max(left, right - w);
  const maxY = Math.max(top, bottom - h);
  let x = Math.min(maxX, Math.max(left, box.x));
  let y = Math.min(maxY, Math.max(top, box.y));
  const inside = (next: Box) => next.x >= left - 0.5 && next.y >= top - 0.5 && next.x + next.w <= right + 0.5 && next.y + next.h <= bottom + 0.5;
  for (let pass = 0; pass < obstacles.length + 1; pass += 1) {
    let moved = false;
    for (const block of obstacles) {
      const current = { x, y, w, h };
      if (!overlaps(current, block)) continue;
      const candidates = [
        { x, y: block.y - gap - h },
        { x, y: block.y + block.h + gap },
        { x: block.x - gap - w, y },
        { x: block.x + block.w + gap, y },
      ];
      let best: { x: number; y: number } | null = null;
      let bestD = Number.POSITIVE_INFINITY;
      for (const candidate of candidates) {
        const cx = Math.min(maxX, Math.max(left, candidate.x));
        const cy = Math.min(maxY, Math.max(top, candidate.y));
        const next = { x: cx, y: cy, w, h };
        if (!inside(next) || overlaps(next, block)) continue;
        const distance = Math.hypot(cx - x, cy - y);
        if (distance < bestD) {
          bestD = distance;
          best = { x: cx, y: cy };
        }
      }
      if (!best) continue;
      x = best.x;
      y = best.y;
      moved = true;
    }
    if (!moved) break;
  }
  return { x: Math.round(x), y: Math.round(y), w: Math.round(w), h: Math.round(h) };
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
  const charOk = characterNeeds(layout.slot) <= windowBudget(layout.character.h) + 1;
  const bagsOk = bagsNeeds(layout.holderRows, layout.cell, layout.rows, layout.holderGap, layout.holder) <= windowBudget(layout.bags.h) + 1;
  const inside =
    layout.character.x >= 0 &&
    layout.character.y >= 0 &&
    layout.bags.x >= 0 &&
    layout.bags.y >= 0;
  const cellsOk = layout.cell >= CELL_MIN && layout.slot >= CELL_MIN && layout.holder >= CONTROL;
  const inner = gridWidth(layout.bags.w);
  const used = layout.cols * layout.cell + SECTION_GAP * Math.max(0, layout.cols - 1);
  const filled = inner - used >= 0 && inner - used < layout.cols;
  return charOk && bagsOk && inside && cellsOk && filled && layout.holderRows >= 1;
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
