/** Inventory window geometry. Phone portrait stacks Character over Bags. Landscape, iPad, and desktop put them side by side. Slots stay near phone size. Each window is only as big as its doll, slots, stats, or bag grid. */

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
/** Phone slot. iPad may use a slightly larger one. Desktop stays at the phone size. */
export const PHONE_SLOT = 48;
export const TABLET_SLOT = 52;
const BAG_COLS = 8;
const BAG_ROWS = 4;
const RULE = 9;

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

/**
 * Slot size. Phones and desktops use the phone size. A tablet gets a few
 * extra pixels. Nothing grows to fill the viewport.
 */
export function gearCellSize(viewWidth: number, viewHeight: number): number {
  const short = Math.min(viewWidth, viewHeight);
  const long = Math.max(viewWidth, viewHeight);
  if (short >= 700 && long <= 1366) return TABLET_SLOT;
  return PHONE_SLOT;
}

export function bagGridShape(viewWidth: number, viewHeight: number): { cols: number; rows: number } {
  const layout = gearLayout(viewWidth, viewHeight);
  return { cols: layout.cols, rows: layout.rows };
}

type HolderStrip = { cols: number; rows: number; gap: number; size: number };

/**
 * Eight bag holders on one row when a button at least 44px fits in the grid.
 * They shrink a little before the item cells do. When eight will not fit,
 * use two rows of four so the last holder is never sitting alone.
 */
export function holderStrip(gridWidth: number, size = PHONE_SLOT): HolderStrip {
  const eight = packHolders(gridWidth, 8, size);
  if (eight) return { cols: 8, rows: 1, gap: eight.gap, size: eight.size };
  const four = packHolders(gridWidth, 4, size) ?? { size: CELL_MIN, gap: 2 };
  return { cols: 4, rows: 2, gap: four.gap, size: four.size };
}

function packHolders(maxInner: number, cols: number, cell: number): { size: number; gap: number } | null {
  const gaps = [SECTION_GAP, 3, 2, 1];
  for (let size = cell; size >= CELL_MIN; size -= 1) {
    for (const gap of gaps) {
      if (cols * size + (cols - 1) * gap <= maxInner) return { size, gap };
    }
  }
  for (let size = cell; size >= CELL_MIN; size -= 1) {
    if (cols * size <= maxInner) return { size, gap: 0 };
  }
  return null;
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
  doll: number;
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
  if (kind === 'character') return box.w >= 200 && characterNeeds(CELL_MIN) <= windowBudget(box.h);
  const inner = gridWidth(box.w);
  const cell = CELL_MIN;
  const cols = Math.max(4, Math.min(BAG_COLS, Math.floor((inner + SECTION_GAP) / (cell + SECTION_GAP))));
  const strip = holderStrip(cols * cell + (cols - 1) * SECTION_GAP, cell);
  return bagsNeeds(strip.rows, cell, 2, strip.gap, strip.size) <= windowBudget(box.h);
}

function gearDeficit(box: Box, kind: 'character' | 'bags'): number {
  if (windowHoldsGear(box, kind)) return 0;
  if (kind === 'character') return Math.max(0, charBoxHeight(CELL_MIN) - box.h) + Math.max(0, 220 - box.w) * 4;
  const inner = gridWidth(box.w);
  const cols = Math.max(4, Math.min(BAG_COLS, Math.floor((inner + SECTION_GAP) / (CELL_MIN + SECTION_GAP))));
  const strip = holderStrip(gridSpan(cols, CELL_MIN), CELL_MIN);
  const need = bagsBoxHeight(strip, CELL_MIN, 1);
  return Math.max(0, need - box.h) * 8 + Math.max(0, 200 - box.w);
}

/** Cut one edge so the window no longer covers an obstacle. Prefer a piece that still holds its contents. */
function separateFrom(box: Box, block: Box, gap: number, kind: 'character' | 'bags'): Box {
  const options = cuts(box, block, gap);
  options.sort((a, b) => gearDeficit(a, kind) - gearDeficit(b, kind) || b.w * b.h - a.w * a.h);
  return options[0];
}

function metricsFor(viewWidth: number, viewHeight: number): { slot: number; cell: number; doll: number; stat: number } {
  const cell = gearCellSize(viewWidth, viewHeight);
  return { slot: cell, cell, doll: cell === TABLET_SLOT ? 80 : 72, stat: 76 };
}

function characterWidth(slot: number, doll: number, stat: number): number {
  return GEAR_BORDER + GEAR_PAD + slot * 2 + doll + stat + SECTION_GAP * 3;
}

function gridSpan(cols: number, cell: number): number {
  return cols * cell + Math.max(0, cols - 1) * SECTION_GAP;
}

function bagsWidth(cols: number, cell: number): number {
  return GEAR_BORDER + GEAR_PAD + gridSpan(cols, cell);
}

function iconFor(cell: number): number {
  return Math.round(Math.min(32, Math.max(22, cell * 0.5)));
}

function fitColumns(cell: number, maxWindowW: number): number {
  const maxInner = Math.max(cell, maxWindowW - GEAR_BORDER - GEAR_PAD);
  let cols = BAG_COLS;
  while (cols > 4 && gridSpan(cols, cell) > maxInner) cols -= 1;
  return cols;
}

/** A few pixels so subpixel grid rows and the divider do not spill into a scrollbar. */
const SLACK = 12;
/** Clear strip of the world between Character and Bags when they sit side by side. */
const SIDE_GAP = 12;

function charBoxHeight(slot: number): number {
  return GEAR_BORDER + WINDOW_HEADER + GEAR_PAD + characterNeeds(slot) + SLACK;
}

function bagsBoxHeight(strip: HolderStrip, cell: number, rows: number): number {
  return GEAR_BORDER + WINDOW_HEADER + GEAR_PAD + bagsNeeds(strip.rows, cell, rows, strip.gap, strip.size) + SLACK;
}

function compose(viewWidth: number, viewHeight: number): GearLayout {
  const frameW = Math.max(32, viewWidth - 0);
  const frameH = Math.max(32, viewHeight - 0);
  const margin = 4;
  const stacked = inventoryStacked(viewWidth, viewHeight);
  const between = stacked ? 4 : SIDE_GAP;
  const metrics = metricsFor(viewWidth, viewHeight);
  const availW = Math.max(32, frameW - margin * 2);
  const availH = Math.max(32, frameH - margin * 2);
  const originX = margin;
  const originY = margin;
  const charW = Math.min(availW, characterWidth(metrics.slot, metrics.doll, metrics.stat));
  const charH = Math.min(availH, charBoxHeight(metrics.slot));
  const maxBagsW = stacked ? availW : Math.max(160, availW - charW - between);
  const maxBagsH = stacked ? Math.max(120, availH - charH - between) : availH;
  const cols = fitColumns(metrics.cell, maxBagsW);
  const strip = holderStrip(gridSpan(cols, metrics.cell), metrics.cell);
  const rows = fitRows(strip, metrics.cell, maxBagsH);
  const bagsW = Math.min(maxBagsW, bagsWidth(cols, metrics.cell));
  const bagsH = Math.min(maxBagsH, bagsBoxHeight(strip, metrics.cell, rows));
  const character = place(originX, originY, charW, charH);
  const bags = stacked
    ? place(originX, originY + charH + between, bagsW, bagsH)
    : place(originX + charW + between, originY, bagsW, bagsH);
  return {
    stacked,
    character,
    bags,
    cols,
    rows,
    cell: metrics.cell,
    slot: metrics.slot,
    stat: metrics.stat,
    doll: metrics.doll,
    icon: iconFor(metrics.cell),
    holder: strip.size,
    holderRows: strip.rows,
    holderCols: strip.cols,
    holderGap: strip.gap,
  };
}

function fitRows(strip: HolderStrip, cell: number, maxWindowH: number): number {
  let rows = BAG_ROWS;
  while (rows > 1 && bagsBoxHeight(strip, cell, rows) > maxWindowH) rows -= 1;
  return rows;
}

/** Keep the fixed cell size. If a cut left the box narrower than 8 columns, drop columns, then shrink the box back onto the grid. */
function refit(laid: GearLayout): GearLayout {
  const cell = Math.max(CELL_MIN, Math.min(TABLET_SLOT, laid.cell));
  const cols = fitColumns(cell, laid.bags.w);
  const strip = holderStrip(gridSpan(cols, cell), cell);
  const rows = fitRows(strip, cell, laid.bags.h);
  const bagsW = Math.min(laid.bags.w, bagsWidth(cols, cell));
  const bagsH = Math.min(laid.bags.h, bagsBoxHeight(strip, cell, rows));
  let slot = laid.slot;
  let doll = laid.doll;
  let stat = laid.stat;
  while (slot > CELL_MIN && charBoxHeight(slot) > laid.character.h + 1) slot -= 1;
  while (characterWidth(slot, doll, stat) > laid.character.w && (slot > CELL_MIN || doll > 56 || stat > 60)) {
    if (doll > 56) doll -= 2;
    else if (stat > 60) stat -= 1;
    else slot -= 1;
  }
  const charW = Math.min(laid.character.w, characterWidth(slot, doll, stat));
  const charH = Math.min(laid.character.h, charBoxHeight(slot));
  return {
    ...laid,
    character: place(laid.character.x, laid.character.y, charW, charH),
    bags: place(laid.bags.x, laid.bags.y, bagsW, bagsH),
    cols,
    rows,
    cell,
    slot,
    stat,
    doll,
    icon: iconFor(cell),
    holder: strip.size,
    holderRows: strip.rows,
    holderCols: strip.cols,
    holderGap: strip.gap,
  };
}

export function gearLayout(viewWidth: number, viewHeight: number, inset: FrameInset = ZERO, avoid: readonly Box[] = []): GearLayout {
  const draft = compose(viewWidth - inset.left - inset.right, viewHeight - inset.top - inset.bottom);
  const shift = (box: Box): Box => ({ ...box, x: box.x + inset.left, y: box.y + inset.top });
  return finish(
    { ...draft, character: shift(draft.character), bags: shift(draft.bags) },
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
  if (laid.stacked && overlaps(character, bags)) bags = { ...bags, y: character.y + character.h + gap };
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
  if (character.y + character.h > bottom - 4) character = { ...character, h: Math.max(80, bottom - 4 - character.y) };
  if (bags.y + bags.h > bottom - 4) bags = { ...bags, h: Math.max(80, bottom - 4 - bags.y) };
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
  const w = Math.min(viewWidth >= 800 ? 920 : frameW - margin * 2, Math.max(32, frameW - margin * 2));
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
