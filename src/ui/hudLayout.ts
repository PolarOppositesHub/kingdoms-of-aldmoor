/** Per-device HUD positions and sizes. Kept out of the character save so old heroes still load. */

import { clampGearMove, detailBox, gearLayout, merchantBox, type GearLayout } from './inventoryLayout';
import { PET_MIN_H } from './actionScale';
import {
  clearBoxOfExclusion,
  seatSheet,
  sheetFrameInset,
  sheetHeaderControls,
  topRightExclusionZone,
  TOP_RIGHT_EXCLUSION_MIN_HEIGHT,
  TOP_RIGHT_EXCLUSION_WIDTH,
} from './exclusionZone';
import { scaleReflowWindow, scheduleLabelFit, setButtonLabel } from './fitButtons';

export {
  clearBoxOfExclusion,
  seatSheet,
  sheetFrameInset,
  sheetHeaderControls,
  topRightExclusionZone,
  TOP_RIGHT_EXCLUSION_MIN_HEIGHT,
  TOP_RIGHT_EXCLUSION_WIDTH,
};

export const HUD_LAYOUT_KEY = 'aldmoor-hud-layout';

export const HUD_IDS = ['vitals', 'target', 'pet', 'hotbar-a', 'hotbar-b', 'pad', 'sit', 'maps', 'log', 'util', 'menu', 'dps', 'tracker', 'help'] as const;

export const SHEET_IDS = ['dialogue', 'merchant', 'pack', 'help', 'controls', 'inspect', 'journal', 'book', 'maps', 'settings', 'voyage', 'gm', 'character', 'bags', 'gear', 'camp', 'welcome', 'runend'] as const;

export const GEAR_WINDOWS = ['character', 'bags'] as const;

export type HudId = (typeof HUD_IDS)[number];
export type SheetId = (typeof SHEET_IDS)[number];
export type GearWindow = (typeof GEAR_WINDOWS)[number];
export type HudMode = 'portrait' | 'wide';
/** Saved layouts. Phone, tablet, and desktop no longer share one wide spot list. */
export type LayoutBucket = 'phone-portrait' | 'phone-landscape' | 'tablet-portrait' | 'tablet-landscape' | 'desktop';
export type HudPoint = { x: number; y: number };
export type HudBox = { x: number; y: number; w: number; h: number };
export type HudSpot = HudPoint & { w?: number; h?: number };
export type SheetSpot = { w: number; h: number; x?: number; y?: number };
export type HudInset = { top: number; right: number; bottom: number; left: number };
export type HudLimits = { minW: number; minH: number; maxW: number; maxH: number; square?: boolean };
export type HudFit = { hotbar?: 'bar' | 'arc' };

export type HudLayoutFile = {
  v: 1;
  locked: boolean;
  portrait: Partial<Record<HudId, HudSpot>>;
  wide: Partial<Record<HudId, HudSpot>>;
  sheets: Partial<Record<SheetId, SheetSpot>>;
  /** Character and Bags left open on this device. Not part of the character save. */
  windows: GearWindow[];
  /** Combined-bag page. Not part of the character save. */
  bagPage: number;
  /**
   * Spots saved for one screen class. Missing keys fall back to portrait or wide,
   * so a layout file from before this split still loads.
   */
  buckets?: Partial<Record<LayoutBucket, Partial<Record<HudId, HudSpot>>>>;
  sheetBuckets?: Partial<Record<LayoutBucket, Partial<Record<SheetId, SheetSpot>>>>;
  /** Padlock position. Missing means the default corner, clear of the status bar. */
  lock?: Partial<Record<LayoutBucket, HudSpot>>;
  /** Minimap position. Missing means the default seat beside the movement pad. */
  minimap?: Partial<Record<LayoutBucket, HudSpot>>;
  /** Viewport size when that screen class was last customized. Used to scale spots after a resize. */
  bucketViews?: Partial<Record<LayoutBucket, { w: number; h: number }>>;
};

const EMPTY_INSET: HudInset = { top: 0, right: 0, bottom: 0, left: 0 };

export const HUD_LIMITS: Record<HudId, HudLimits> = {
  vitals: { minW: 92, minH: 40, maxW: 420, maxH: 220 },
  target: { minW: 100, minH: 56, maxW: 460, maxH: 240 },
  pet: { minW: 96, minH: Math.min(120, PET_MIN_H), maxW: 1600, maxH: 640 },
  'hotbar-a': { minW: 108, minH: 48, maxW: 1600, maxH: 320 },
  'hotbar-b': { minW: 96, minH: 104, maxW: 380, maxH: 420 },
  pad: { minW: 56, minH: 56, maxW: 200, maxH: 200, square: true },
  sit: { minW: 28, minH: 28, maxW: 96, maxH: 96, square: true },
  maps: { minW: 32, minH: 56, maxW: 156, maxH: 200 },
  log: { minW: 88, minH: 56, maxW: 560, maxH: 280 },
  util: { minW: 88, minH: 44, maxW: 1600, maxH: 320 },
  menu: { minW: 44, minH: 44, maxW: 240, maxH: 200 },
  dps: { minW: 88, minH: 36, maxW: 280, maxH: 140 },
  tracker: { minW: 88, minH: 44, maxW: 280, maxH: 168 },
  help: { minW: 44, minH: 44, maxW: 64, maxH: 64, square: true },
};

/**
 * Natural size of each window's contents. The painted scale is
 * min(box / design) on both axes, so shrinking or growing the window
 * resizes every control together and the design still fits inside the box.
 */
export const HUD_DESIGN: Record<HudId, { w: number; h: number }> = {
  vitals: { w: 236, h: 89 },
  target: { w: 236, h: 112 },
  pet: { w: 168, h: 204 },
  'hotbar-a': { w: 250, h: 90 },
  'hotbar-b': { w: 210, h: 200 },
  pad: { w: 118, h: 118 },
  sit: { w: 56, h: 56 },
  maps: { w: 48, h: 156 },
  log: { w: 240, h: 72 },
  util: { w: 420, h: 64 },
  menu: { w: 88, h: 52 },
  dps: { w: 148, h: 64 },
  tracker: { w: 188, h: 96 },
  help: { w: 44, h: 44 },
};

/**
 * Windows whose buttons wrap with the real box and scale down to fit it.
 * Wide: one row stretched across the window. Narrow: more rows. Short: each
 * control shrinks toward 28px so the grid stays inside the window.
 */
export const REFLOW_HUD: ReadonlySet<HudId> = new Set(['pet', 'util', 'hotbar-a']);

/** How many rows a wrapping button row needs. Gap and minimum match the pet, action, and hotbar CSS. */
export function actionWrapRows(width: number, count: number, min = 44, gap = 4, pad = 16): number {
  const inner = Math.max(min, width - pad);
  const perRow = Math.max(1, Math.floor((inner + gap) / (min + gap)));
  return Math.max(1, Math.ceil(Math.max(0, count) / perRow));
}

/** Uniform scale that fits the design (and anything taller) inside a window. */
export function hudContentScale(id: HudId, width: number, height: number, contentWidth = HUD_DESIGN[id].w, contentHeight = HUD_DESIGN[id].h): number {
  if (width <= 0 || height <= 0 || contentWidth <= 0 || contentHeight <= 0) return 1;
  return Math.min(width / contentWidth, height / contentHeight);
}

const RESIZE_LABEL: Record<HudId, string> = {
  vitals: 'Resize player bars',
  target: 'Resize target window',
  pet: 'Resize pet window',
  'hotbar-a': 'Resize hotbar',
  'hotbar-b': 'Resize arc hotbar',
  pad: 'Resize movement pad',
  sit: 'Resize sit button',
  maps: 'Resize map buttons',
  log: 'Resize log',
  util: 'Resize action buttons',
  menu: 'Resize menu',
  dps: 'Resize DPS meter',
  tracker: 'Resize quest tracker',
  help: 'Resize help button',
};

export function defaultHudLayout(): HudLayoutFile {
  return { v: 1, locked: true, portrait: {}, wide: {}, sheets: {}, windows: [], bagPage: 0, buckets: {}, sheetBuckets: {}, lock: {}, minimap: {}, bucketViews: {} };
}

const LAYOUT_BUCKETS: readonly LayoutBucket[] = ['phone-portrait', 'phone-landscape', 'tablet-portrait', 'tablet-landscape', 'desktop'];

/** Portrait phones and closed foldables. Wider than a classic handset, still too narrow for a one-row action bar beside the hotbar. */
export function widePortraitPhone(viewWidth: number, viewHeight: number): boolean {
  return viewHeight > viewWidth && viewWidth <= 640 && viewHeight <= 1100;
}

export function layoutBucket(viewWidth: number, viewHeight: number): LayoutBucket {
  const short = Math.min(viewWidth, viewHeight);
  const long = Math.max(viewWidth, viewHeight);
  const wide = viewHeight > 0 && viewWidth / viewHeight > 0.92;
  if (short <= 500 || widePortraitPhone(viewWidth, viewHeight)) return wide ? 'phone-landscape' : 'phone-portrait';
  if (!wide) return 'tablet-portrait';
  // A wide tablet is closer to square than a desktop monitor.
  if (short > 0 && long / short >= 1.45) return 'desktop';
  return 'tablet-landscape';
}

export function bucketMode(bucket: LayoutBucket): HudMode {
  return bucket === 'phone-portrait' || bucket === 'tablet-portrait' ? 'portrait' : 'wide';
}

function isBucket(value: string): value is LayoutBucket {
  return (LAYOUT_BUCKETS as readonly string[]).includes(value);
}

function scaleSpot(spot: HudSpot, fromW: number, fromH: number, toW: number, toH: number): HudSpot {
  if (fromW <= 0 || fromH <= 0 || (fromW === toW && fromH === toH)) return spot;
  const next: HudSpot = {
    x: Math.round(spot.x * (toW / fromW)),
    y: Math.round(spot.y * (toH / fromH)),
  };
  if (spot.w) next.w = Math.max(32, Math.round(spot.w * (toW / fromW)));
  if (spot.h) next.h = Math.max(32, Math.round(spot.h * (toH / fromH)));
  return next;
}

function spotSpan(id: HudId, spot: HudSpot): { right: number; bottom: number } {
  return {
    right: spot.x + (spot.w ?? HUD_DESIGN[id].w),
    bottom: spot.y + (spot.h ?? HUD_DESIGN[id].h),
  };
}

/** Guess the screen a pixel layout was saved on from the far edge of its windows. */
export function inferSavedView(spots: Partial<Record<HudId, HudSpot>> | undefined): { w: number; h: number } | null {
  if (!spots) return null;
  let right = 0;
  let bottom = 0;
  let any = false;
  for (const id of HUD_IDS) {
    const spot = spots[id];
    if (!spot) continue;
    any = true;
    const span = spotSpan(id, spot);
    right = Math.max(right, span.right);
    bottom = Math.max(bottom, span.bottom);
  }
  if (!any || right < 32 || bottom < 32) return null;
  return { w: Math.round(right + 8), h: Math.round(bottom + 8) };
}

function layoutHuggedRight(spots: Partial<Record<HudId, HudSpot>> | undefined, inferredW: number): boolean {
  if (!spots) return false;
  const ids: HudId[] = ['maps', 'hotbar-b', 'hotbar-a', 'menu'];
  return ids.some((id) => {
    const spot = spots[id];
    if (!spot) return false;
    return inferredW - spotSpan(id, spot).right <= 24;
  });
}

/**
 * Pixel spots saved before the viewport was recorded. Stretch them when that
 * old rim is clearly a smaller screen, so Menu, maps, and the hotbar do not
 * stay stranded short of the live right edge.
 */
function scaleUnscopedSpot(
  spot: HudSpot,
  spots: Partial<Record<HudId, HudSpot>> | undefined,
  viewWidth: number,
  viewHeight: number,
): HudSpot {
  const inferred = inferSavedView(spots);
  if (!inferred) return spot;
  const widthClose = Math.abs(inferred.w - viewWidth) <= 16;
  const heightClose = Math.abs(inferred.h - viewHeight) <= 16;
  if (widthClose && heightClose) return spot;
  if (!widthClose && !layoutHuggedRight(spots, inferred.w)) return spot;
  return scaleSpot(spot, inferred.w, inferred.h, viewWidth, viewHeight);
}

function legacySpotFits(spot: HudSpot, id: HudId, viewWidth: number, viewHeight: number): boolean {
  const w = spot.w ?? HUD_DESIGN[id].w;
  const h = spot.h ?? HUD_DESIGN[id].h;
  return spot.x >= -1 && spot.y >= -1 && spot.x + Math.min(w, viewWidth) <= viewWidth + 2 && spot.y + Math.min(h, viewHeight) <= viewHeight + 2;
}

function phoneBucket(bucket: LayoutBucket): boolean {
  return bucket === 'phone-portrait' || bucket === 'phone-landscape';
}

export function hudSpotFor(file: HudLayoutFile, id: HudId, viewWidth: number, viewHeight: number): HudSpot | undefined {
  const bucket = layoutBucket(viewWidth, viewHeight);
  const own = file.buckets?.[bucket]?.[id];
  if (own) {
    const saved = file.bucketViews?.[bucket];
    const scaled = saved
      ? scaleSpot(own, saved.w, saved.h, viewWidth, viewHeight)
      : scaleUnscopedSpot(own, file.buckets?.[bucket], viewWidth, viewHeight);
    return scaled;
  }
  // Phone layouts from before the bucket split still load, but only on a phone
  // of the same orientation. Stretch them onto the live screen when they were
  // saved against a narrower rim, then drop any spot that still cannot fit.
  // A tablet or foldable inner screen must not inherit those phone coordinates.
  if (!phoneBucket(bucket)) return undefined;
  const legacy = file[bucketMode(bucket)][id];
  if (!legacy) return undefined;
  const scaled = scaleUnscopedSpot(legacy, file[bucketMode(bucket)], viewWidth, viewHeight);
  if (!legacySpotFits(scaled, id, viewWidth, viewHeight)) return undefined;
  return scaled;
}

export function sheetSpotFor(file: HudLayoutFile, kind: SheetId, viewWidth: number, viewHeight: number): SheetSpot | undefined {
  const bucket = layoutBucket(viewWidth, viewHeight);
  const own = file.sheetBuckets?.[bucket]?.[kind];
  if (own) return own;
  if (!phoneBucket(bucket)) return undefined;
  return file.sheets[kind];
}

export function playSize(): { width: number; height: number } {
  const viewport = typeof window !== 'undefined' ? window.visualViewport : null;
  const innerW = typeof window !== 'undefined' ? window.innerWidth : 0;
  const innerH = typeof window !== 'undefined' ? window.innerHeight : 0;
  const vvW = viewport?.width ?? innerW;
  const vvH = viewport?.height ?? innerH;
  let appW = 0;
  let appH = 0;
  if (typeof document !== 'undefined') {
    const app = document.getElementById('app');
    if (app) {
      appW = app.clientWidth;
      appH = app.clientHeight;
    }
    const rootW = document.documentElement.clientWidth;
    // Width follows the live window. An undersized #app must not leave a dead
    // strip on the right of a wide portrait or foldable screen.
    const width = Math.max(appW, vvW, innerW, rootW);
    // Height stays with the visible playfield so a keyboard does not push the
    // HUD below the fold.
    const height = appH > 0 ? appH : Math.max(vvH, innerH);
    if (width > 0 && height > 0) return { width: Math.round(width), height: Math.round(height) };
  }
  return { width: Math.round(Math.max(vvW, innerW)), height: Math.round(vvH || innerH) };
}

/** Drop saved spots and sizes. The lock stays where the player left it. */
export function resetHudLayout(file: HudLayoutFile): HudLayoutFile {
  const next = defaultHudLayout();
  next.locked = file.locked;
  return next;
}

function isHudId(value: string): value is HudId {
  return (HUD_IDS as readonly string[]).includes(value);
}

function isSheetId(value: string): value is SheetId {
  return (SHEET_IDS as readonly string[]).includes(value);
}

function isGearWindow(value: string): value is GearWindow {
  return (GEAR_WINDOWS as readonly string[]).includes(value);
}

function readWindows(value: unknown): GearWindow[] {
  if (!Array.isArray(value)) return [];
  const windows: GearWindow[] = [];
  for (const entry of value) {
    if (typeof entry !== 'string' || !isGearWindow(entry) || windows.includes(entry)) continue;
    windows.push(entry);
  }
  return windows;
}

function readPage(value: unknown): number {
  if (typeof value !== 'number' || !Number.isFinite(value) || value < 0) return 0;
  return Math.floor(value);
}

function readDim(value: unknown): number | undefined {
  if (typeof value !== 'number' || !Number.isFinite(value) || value <= 0) return undefined;
  return Math.round(value);
}

function readPoint(value: unknown): HudPoint | null {
  if (!value || typeof value !== 'object') return null;
  const point = value as Partial<HudPoint>;
  if (typeof point.x !== 'number' || typeof point.y !== 'number') return null;
  if (!Number.isFinite(point.x) || !Number.isFinite(point.y)) return null;
  return { x: point.x, y: point.y };
}

function readSpot(value: unknown): HudSpot | null {
  const point = readPoint(value);
  if (!point) return null;
  const raw = value as Partial<HudSpot>;
  const w = readDim(raw.w);
  const h = readDim(raw.h);
  return { x: point.x, y: point.y, ...(w ? { w } : {}), ...(h ? { h } : {}) };
}

function readSpots(value: unknown): Partial<Record<HudId, HudSpot>> {
  const spots: Partial<Record<HudId, HudSpot>> = {};
  if (!value || typeof value !== 'object') return spots;
  for (const [key, point] of Object.entries(value)) {
    if (!isHudId(key)) continue;
    const next = readSpot(point);
    if (next) spots[key] = next;
  }
  return spots;
}

function readSheet(value: unknown): SheetSpot | null {
  if (!value || typeof value !== 'object') return null;
  const raw = value as Partial<SheetSpot>;
  const w = readDim(raw.w);
  const h = readDim(raw.h);
  if (!w || !h) return null;
  const spot: SheetSpot = { w, h };
  if (typeof raw.x === 'number' && Number.isFinite(raw.x)) spot.x = Math.round(raw.x);
  if (typeof raw.y === 'number' && Number.isFinite(raw.y)) spot.y = Math.round(raw.y);
  return spot;
}

function readSheets(value: unknown): Partial<Record<SheetId, SheetSpot>> {
  const sheets: Partial<Record<SheetId, SheetSpot>> = {};
  if (!value || typeof value !== 'object') return sheets;
  for (const [key, spot] of Object.entries(value)) {
    if (!isSheetId(key)) continue;
    const next = readSheet(spot);
    if (next) sheets[key] = next;
  }
  return sheets;
}

function readBuckets(value: unknown): Partial<Record<LayoutBucket, Partial<Record<HudId, HudSpot>>>> {
  const buckets: Partial<Record<LayoutBucket, Partial<Record<HudId, HudSpot>>>> = {};
  if (!value || typeof value !== 'object') return buckets;
  for (const [key, spots] of Object.entries(value)) {
    if (!isBucket(key)) continue;
    buckets[key] = readSpots(spots);
  }
  return buckets;
}

function readSheetBuckets(value: unknown): Partial<Record<LayoutBucket, Partial<Record<SheetId, SheetSpot>>>> {
  const buckets: Partial<Record<LayoutBucket, Partial<Record<SheetId, SheetSpot>>>> = {};
  if (!value || typeof value !== 'object') return buckets;
  for (const [key, spots] of Object.entries(value)) {
    if (!isBucket(key)) continue;
    buckets[key] = readSheets(spots);
  }
  return buckets;
}

function readLock(value: unknown): Partial<Record<LayoutBucket, HudSpot>> {
  const lock: Partial<Record<LayoutBucket, HudSpot>> = {};
  if (!value || typeof value !== 'object') return lock;
  for (const [key, spot] of Object.entries(value)) {
    if (!isBucket(key)) continue;
    const next = readSpot(spot);
    if (next) lock[key] = next;
  }
  return lock;
}

function readBucketViews(value: unknown): Partial<Record<LayoutBucket, { w: number; h: number }>> {
  const views: Partial<Record<LayoutBucket, { w: number; h: number }>> = {};
  if (!value || typeof value !== 'object') return views;
  for (const [key, raw] of Object.entries(value)) {
    if (!isBucket(key) || !raw || typeof raw !== 'object') continue;
    const row = raw as { w?: unknown; h?: unknown };
    const w = readDim(row.w);
    const h = readDim(row.h);
    if (w && h) views[key] = { w, h };
  }
  return views;
}

export function parseHudLayout(raw: string | null): HudLayoutFile {
  const fresh = defaultHudLayout();
  if (!raw) return fresh;
  try {
    const parsed = JSON.parse(raw) as Partial<HudLayoutFile>;
    if (!parsed || typeof parsed !== 'object' || parsed.v !== 1) return fresh;
    fresh.locked = parsed.locked !== false;
    fresh.portrait = readSpots(parsed.portrait);
    fresh.wide = readSpots(parsed.wide);
    fresh.sheets = readSheets(parsed.sheets);
    fresh.windows = readWindows(parsed.windows);
    fresh.bagPage = readPage(parsed.bagPage);
    fresh.buckets = readBuckets(parsed.buckets);
    fresh.sheetBuckets = readSheetBuckets(parsed.sheetBuckets);
    fresh.lock = readLock(parsed.lock);
    fresh.minimap = readLock(parsed.minimap);
    fresh.bucketViews = readBucketViews(parsed.bucketViews);
    return fresh;
  } catch {
    return fresh;
  }
}

export function sheetLimits(kind: SheetId): HudLimits {
  if (kind === 'character') return { minW: 220, minH: 180, maxW: 720, maxH: 1280 };
  if (kind === 'bags') return { minW: 180, minH: 160, maxW: 1600, maxH: 1280 };
  if (kind === 'gear') return { minW: 240, minH: 180, maxW: 520, maxH: 1280 };
  if (kind === 'merchant') return { minW: 280, minH: 280, maxW: 980, maxH: 1280 };
  if (kind === 'pack') return { minW: 260, minH: 240, maxW: 520, maxH: 900 };
  if (kind === 'maps') return { minW: 240, minH: 200, maxW: 1600, maxH: 1400 };
  return { minW: 240, minH: 180, maxW: 560, maxH: 860 };
}

function finiteInset(value: number): number {
  return Number.isFinite(value) ? value : 0;
}

/**
 * Keep a window on the screen. It may sit flush with the left, right, top, or
 * bottom edge. Safe-area insets are not a drag gutter. A window larger than
 * the screen stays pinned to the origin so a sliver of it remains visible.
 */
export function clampHudPoint(
  x: number,
  y: number,
  width: number,
  height: number,
  viewWidth: number,
  viewHeight: number,
  _inset: HudInset = EMPTY_INSET,
): HudPoint {
  const minX = 0;
  const minY = 0;
  const safeRight = Number.isFinite(viewWidth) ? viewWidth : 0;
  const safeBottom = Number.isFinite(viewHeight) ? viewHeight : 0;
  const roomX = Math.max(0, safeRight - minX);
  const roomY = Math.max(0, safeBottom - minY);
  const keepX = Math.min(Math.max(width, 1), Math.max(32, roomX));
  const keepY = Math.min(Math.max(height, 1), Math.max(32, roomY));
  const maxX = minX + Math.max(0, roomX - (roomX >= width ? width : keepX));
  const maxY = minY + Math.max(0, roomY - (roomY >= height ? height : keepY));
  let nextX = Math.round(Math.min(maxX, Math.max(minX, x)));
  let nextY = Math.round(Math.min(maxY, Math.max(minY, y)));
  const zone = topRightExclusionZone(viewWidth, viewHeight, _inset);
  const box = { x: nextX, y: nextY, w: width, h: height };
  const handle = { x: nextX + Math.max(0, width - 44), y: nextY, w: Math.min(44, width), h: Math.min(44, height) };
  const hits = windowsOverlap(box, zone) || windowsOverlap(handle, zone);
  if (hits) {
    const below = zone.y + zone.h;
    if (nextY < below && below + height <= safeBottom) nextY = below;
    else if (nextX + width > zone.x) nextX = Math.max(minX, zone.x - width);
    if (nextY + height > safeBottom) nextY = Math.max(minY, safeBottom - height);
  }
  return { x: nextX, y: nextY };
}

function clampDim(value: number, min: number, max: number): number {
  return Math.min(Math.max(value, min), Math.max(min, max));
}

/**
 * Fit a width and height to the window's limits and to the room that is
 * actually on screen. Limits give way when the viewport is smaller than them.
 */
export function clampHudBox(box: HudBox, limits: HudLimits, viewWidth: number, viewHeight: number, inset: HudInset = EMPTY_INSET): HudBox {
  const minX = 0;
  const minY = 0;
  const maxX = Number.isFinite(viewWidth) ? viewWidth : 0;
  const maxY = Number.isFinite(viewHeight) ? viewHeight : 0;
  const roomW = Math.max(32, maxX - minX);
  const roomH = Math.max(32, maxY - minY);
  const minW = Math.min(limits.minW, roomW);
  const minH = Math.min(limits.minH, roomH);
  const maxW = Math.max(minW, Math.min(limits.maxW, roomW));
  const maxH = Math.max(minH, Math.min(limits.maxH, roomH));
  let w = clampDim(box.w, minW, maxW);
  let h = clampDim(box.h, minH, maxH);
  if (limits.square) {
    const side = clampDim(Math.max(w, h), Math.max(minW, minH), Math.min(maxW, maxH));
    w = side;
    h = side;
  }
  const point = clampHudPoint(box.x, box.y, w, h, viewWidth, viewHeight, inset);
  if (point.x + w > maxX) w = Math.max(32, maxX - point.x);
  if (point.y + h > maxY) h = Math.max(32, maxY - point.y);
  if (limits.square) {
    const side = Math.min(w, h);
    w = side;
    h = side;
  }
  return { x: point.x, y: point.y, w: Math.round(w), h: Math.round(h) };
}

/**
 * Bottom-right resize. The top-left stays put and the size stops at the
 * screen edge and at the window's min and max.
 */
export function resizeHudBox(
  start: HudBox,
  dx: number,
  dy: number,
  limits: HudLimits,
  viewWidth: number,
  viewHeight: number,
  inset: HudInset = EMPTY_INSET,
): HudBox {
  let dw = dx;
  let dh = dy;
  if (limits.square) {
    const delta = Math.abs(dx) >= Math.abs(dy) ? dx : dy;
    dw = delta;
    dh = delta;
  }
  const minX = 0;
  const minY = 0;
  const maxX = Number.isFinite(viewWidth) ? viewWidth : 0;
  const maxY = Number.isFinite(viewHeight) ? viewHeight : 0;
  let x = Math.max(minX, start.x);
  let y = Math.max(minY, start.y);
  const roomW = Math.max(32, maxX - x);
  const roomH = Math.max(32, maxY - y);
  const minW = Math.min(limits.minW, roomW);
  const minH = Math.min(limits.minH, roomH);
  const maxW = Math.max(minW, Math.min(limits.maxW, roomW));
  const maxH = Math.max(minH, Math.min(limits.maxH, roomH));
  let w = clampDim(start.w + dw, minW, maxW);
  let h = clampDim(start.h + dh, minH, maxH);
  if (limits.square) {
    const side = clampDim(Math.min(w, h), Math.max(minW, minH), Math.min(maxW, maxH, roomW, roomH));
    w = side;
    h = side;
  }
  if (x + w > maxX) w = Math.max(32, maxX - x);
  if (y + h > maxY) h = Math.max(32, maxY - y);
  if (limits.square) {
    const side = Math.min(w, h);
    w = side;
    h = side;
  }
  return { x: Math.round(x), y: Math.round(y), w: Math.round(w), h: Math.round(h) };
}

export function windowsOverlap(a: HudBox, b: HudBox): boolean {
  return a.x < b.x + b.w && a.x + a.w > b.x && a.y < b.y + b.h && a.y + a.h > b.y;
}

/** Lock button and the help button. The tracker stays out of this column. */
export function hudChromeBox(viewWidth: number, viewHeight: number, inset: HudInset = EMPTY_INSET): HudBox {
  const zone = topRightExclusionZone(viewWidth, viewHeight, inset);
  const gap = 8;
  const button = 44;
  const top = Math.max(finiteInset(inset.top), 0);
  return { x: zone.x - gap - button, y: top, w: button + gap, h: gap + button + gap + button };
}

export const SNAP_PX = 12;

/** Pull a dragged window onto a neighbor's edge, or flush against it, when it is close. */
export function snapHudBox(box: HudBox, others: readonly HudBox[], viewWidth: number, viewHeight: number): HudBox {
  const xs = [0, viewWidth - box.w];
  const ys = [0, viewHeight - box.h];
  for (const other of others) {
    xs.push(other.x, other.x + other.w - box.w, other.x + other.w, other.x - box.w);
    ys.push(other.y, other.y + other.h - box.h, other.y + other.h, other.y - box.h);
  }
  const pick = (value: number, edges: number[]) => {
    let best = value;
    let bestD = SNAP_PX + 1;
    for (const edge of edges) {
      if (!Number.isFinite(edge)) continue;
      const gap = Math.abs(edge - value);
      if (gap <= SNAP_PX && gap < bestD) {
        bestD = gap;
        best = edge;
      }
    }
    return Math.round(best);
  };
  return { ...box, x: pick(box.x, xs), y: pick(box.y, ys) };
}

const LOCK_LIMITS: HudLimits = { minW: 44, minH: 44, maxW: 120, maxH: 160 };

export function defaultLockBox(viewWidth: number, viewHeight: number, inset: HudInset = EMPTY_INSET): HudBox {
  const zone = topRightExclusionZone(viewWidth, viewHeight, inset);
  const w = 76;
  const h = 100;
  return clampHudBox(
    { x: Math.max(0, zone.x - 8 - w), y: Math.max(finiteInset(inset.top), 8), w, h },
    LOCK_LIMITS,
    viewWidth,
    viewHeight,
    inset,
  );
}

function safeFrame(viewWidth: number, viewHeight: number, inset: HudInset) {
  const left = finiteInset(inset.left);
  const top = finiteInset(inset.top);
  const right = viewWidth - finiteInset(inset.right);
  const bottom = viewHeight - finiteInset(inset.bottom);
  return { left, top, right, bottom, width: Math.max(0, right - left), height: Math.max(0, bottom - top) };
}

/** Thumb arc on phone-sized screens. Tablets and desktops keep the stone bar. */
export function defaultHotbarStyle(viewWidth: number, viewHeight: number): 'bar' | 'arc' {
  const shortSide = Math.min(viewWidth, viewHeight);
  const longSide = Math.max(viewWidth, viewHeight);
  if (widePortraitPhone(viewWidth, viewHeight)) return 'arc';
  return shortSide <= 500 && longSide <= 1000 ? 'arc' : 'bar';
}

/** An explicit Settings choice wins. Otherwise the viewport picks the bar. */
export function resolveHotbarStyle(viewWidth: number, viewHeight: number, chosen?: 'bar' | 'arc' | null): 'bar' | 'arc' {
  if (chosen === 'bar' || chosen === 'arc') return chosen;
  return defaultHotbarStyle(viewWidth, viewHeight);
}

type Frame = ReturnType<typeof safeFrame>;

function overlapsAny(box: HudBox, others: readonly HudBox[]): boolean {
  return others.some((other) => windowsOverlap(box, other));
}

/**
 * A preferred corner was already taken. Scan for another on-screen box instead
 * of dropping the window on top of one that is already placed. The map buttons
 * sit above the menu in the stacking order, so an overlap there swallows taps.
 */
function findOpenSpot(
  id: HudId,
  anchor: HudBox | undefined,
  occupied: readonly HudBox[],
  frameLeft: number,
  frameTop: number,
  frameRight: number,
  frameBottom: number,
): HudBox | null {
  const limits = HUD_LIMITS[id];
  const spanW = frameRight - frameLeft;
  const spanH = frameBottom - frameTop;
  if (spanW < 32 || spanH < 32) return null;
  const wantW = Math.min(spanW, anchor?.w ?? limits.minW);
  const wantH = Math.min(spanH, anchor?.h ?? limits.minH);
  const minW = Math.min(limits.minW, spanW);
  const minH = Math.min(limits.square ? limits.minW : limits.minH, spanH);
  const sizes: Array<{ w: number; h: number }> = [];
  const addSize = (w: number, h: number) => {
    let width = Math.round(Math.max(minW, Math.min(limits.maxW, w)));
    let height = Math.round(Math.max(minH, Math.min(limits.maxH, h)));
    if (limits.square) {
      const side = Math.min(width, height, spanW, spanH);
      if (side < Math.max(minW, minH)) return;
      width = side;
      height = side;
    }
    if (width > spanW || height > spanH) return;
    if (sizes.some((size) => size.w === width && size.h === height)) return;
    sizes.push({ w: width, h: height });
  };
  addSize(wantW, wantH);
  addSize(wantW * 0.75, wantH * 0.75);
  addSize(minW, minH);
  const originX = anchor?.x ?? frameLeft;
  const originY = anchor?.y ?? frameTop;
  const step = 8;
  for (const size of sizes) {
    const maxX = frameRight - size.w;
    const maxY = frameBottom - size.h;
    const xs: number[] = [];
    const ys: number[] = [];
    for (let x = frameLeft; x <= maxX; x += step) xs.push(x);
    for (let y = frameTop; y <= maxY; y += step) ys.push(y);
    if (xs[xs.length - 1] !== maxX) xs.push(maxX);
    if (ys[ys.length - 1] !== maxY) ys.push(maxY);
    let best: HudBox | null = null;
    let bestDist = Infinity;
    for (const y of ys) {
      for (const x of xs) {
        const box = { x, y, w: size.w, h: size.h };
        if (overlapsAny(box, occupied)) continue;
        const dist = (x - originX) ** 2 + (y - originY) ** 2;
        if (dist < bestDist) {
          bestDist = dist;
          best = box;
        }
      }
    }
    if (best) return best;
  }
  return null;
}

/** Open list under a one-line tracker. The seat has to keep this clear too. */
const TRACKER_DROP = 76;

/**
 * One-line quest tracker. The bar and the list that opens under it stay clear
 * of the lock, the help button, the menu, and every other window.
 * A wider bar wins so the goal is readable. The highest such seat wins.
 */
function placeTracker(occupied: readonly HudBox[], frameLeft: number, frameTop: number, frameRight: number, frameBottom: number): HudBox {
  const exclusion: HudBox = { x: frameRight - TOP_RIGHT_EXCLUSION_WIDTH, y: frameTop, w: TOP_RIGHT_EXCLUSION_WIDTH, h: TOP_RIGHT_EXCLUSION_MIN_HEIGHT };
  const lock: HudBox = { x: exclusion.x - 8 - 76, y: frameTop, w: 84, h: 8 + 44 + 8 + 44 };
  const blocked = [...occupied, exclusion, lock];
  const widths = [240, 220, 200, 180, 160, 136, 120];
  for (const w of widths) {
    if (w > frameRight - frameLeft) continue;
    for (let y = frameTop; y + 44 + 4 + TRACKER_DROP <= frameBottom; y += 8) {
      for (let x = frameLeft; x + w <= frameRight; x += 8) {
        const bar = { x, y, w, h: 44 };
        const list = { x, y: y + 44 + 4, w, h: TRACKER_DROP };
        if (overlapsAny(bar, blocked) || overlapsAny(list, blocked)) continue;
        return bar;
      }
    }
  }
  const spot = findOpenSpot(
    'tracker',
    { x: frameLeft + 8, y: frameTop + 56, w: 160, h: 44 },
    blocked,
    frameLeft,
    frameTop,
    frameRight,
    frameBottom,
  );
  if (spot && !overlapsAny(spot, blocked)) return spot;
  const fallback = { x: frameLeft + 8, y: Math.max(frameTop + 8, frameBottom - 52), w: HUD_LIMITS.tracker.minW, h: HUD_LIMITS.tracker.minH };
  if (!overlapsAny(fallback, blocked)) return fallback;
  return { x: frameLeft + 8, y: frameTop + 56, w: Math.min(160, Math.max(HUD_LIMITS.tracker.minW, frameRight - frameLeft - 16)), h: 44 };
}

/** Park the DPS meter on a free edge. Old layouts omit it and receive this spot. */
function placeDps(occupied: readonly HudBox[], frameLeft: number, frameTop: number, frameRight: number, frameBottom: number): HudBox {
  const limits = HUD_LIMITS.dps;
  const sizes = [
    { w: Math.min(limits.maxW, 168), h: Math.min(limits.maxH, 64) },
    { w: Math.min(limits.maxW, 120), h: limits.minH },
    { w: limits.minW, h: limits.minH },
  ];
  const spanW = Math.max(0, frameRight - frameLeft);
  const spanH = Math.max(0, frameBottom - frameTop);
  let best: HudBox | null = null;
  const edgeGap = (box: HudBox) =>
    Math.min(box.x - frameLeft, box.y - frameTop, frameRight - (box.x + box.w), frameBottom - (box.y + box.h));
  const prefer = (candidate: HudBox) => {
    if (!best) return true;
    const gapC = edgeGap(candidate);
    const gapB = edgeGap(best);
    if (gapC !== gapB) return gapC < gapB;
    const areaC = candidate.w * candidate.h;
    const areaB = best.w * best.h;
    if (areaC !== areaB) return areaC > areaB;
    if (candidate.x !== best.x) return candidate.x > best.x;
    return candidate.y < best.y;
  };
  const consider = (box: HudBox) => {
    if (box.w < limits.minW || box.h < limits.minH) return;
    if (box.x < frameLeft || box.y < frameTop || box.x + box.w > frameRight || box.y + box.h > frameBottom) return;
    if (overlapsAny(box, occupied)) return;
    if (prefer(box)) best = box;
  };
  for (const size of sizes) {
    if (size.w > spanW || size.h > spanH) continue;
    consider({ x: frameRight - size.w, y: frameTop, w: size.w, h: size.h });
    consider({ x: frameLeft, y: frameTop, w: size.w, h: size.h });
    consider({ x: frameRight - size.w, y: frameBottom - size.h, w: size.w, h: size.h });
    consider({ x: frameLeft, y: frameBottom - size.h, w: size.w, h: size.h });
    const step = 16;
    for (let y = frameTop; y + size.h <= frameBottom; y += step) {
      for (let x = frameLeft; x + size.w <= frameRight; x += step) {
        consider({ x, y, w: size.w, h: size.h });
      }
    }
  }
  return (
    best ?? {
      x: frameLeft,
      y: frameTop,
      w: Math.min(limits.minW, Math.max(32, spanW)),
      h: Math.min(limits.minH, Math.max(32, spanH)),
    }
  );
}

/**
 * Edge layout for this safe frame. Health sits top-left, the target under it,
 * the pad bottom-left, and the hotbars bottom-right. The other windows take
 * the remaining rim so the middle stays open.
 */
function box(x: number, y: number, w: number, h: number): HudBox {
  return { x: Math.round(x), y: Math.round(y), w: Math.round(w), h: Math.round(h) };
}

function nudgeClear(moving: HudBox, blockers: readonly HudBox[], frameLeft: number, frameTop: number, frameRight: number, frameBottom: number): HudBox {
  const next = { ...moving };
  for (let step = 0; step < 24; step += 1) {
    const hit = blockers.find((other) => windowsOverlap(next, other));
    if (!hit) break;
    const up = hit.y - 6 - next.h;
    const left = hit.x - 6 - next.w;
    const right = hit.x + hit.w + 6;
    const down = hit.y + hit.h + 6;
    if (up >= frameTop) next.y = up;
    else if (left >= frameLeft) next.x = left;
    else if (right + next.w <= frameRight) next.x = right;
    else if (down + next.h <= frameBottom) next.y = down;
    else break;
  }
  next.x = Math.round(Math.min(Math.max(frameLeft, next.x), Math.max(frameLeft, frameRight - next.w)));
  next.y = Math.round(Math.min(Math.max(frameTop, next.y), Math.max(frameTop, frameBottom - next.h)));
  return next;
}

/**
 * Phone landscape. Keep every control on the rim: vitals and log on top,
 * pad and maps on the bottom-left, actions and the hotbar on the bottom-right.
 */
function layoutPhoneLand(frame: Frame, hotbar: 'bar' | 'arc'): Record<HudId, HudBox> {
  const m = 8;
  const g = 6;
  const left = Math.round(frame.left) + m;
  const top = Math.round(frame.top) + m;
  const right = Math.round(frame.right) - m;
  const bottom = Math.round(frame.bottom) - m;
  const frameLeft = Math.round(frame.left);
  const frameTop = Math.round(frame.top);
  const frameRight = Math.round(frame.right);
  const frameBottom = Math.round(frame.bottom);
  const reserveW = Math.min(172, Math.max(120, Math.round((right - left) * 0.2)));
  const reserve: HudBox = { x: Math.round(frame.right) - reserveW, y: Math.round(frame.top), w: reserveW, h: 104 };
  const vitalsW = Math.min(180, Math.max(132, Math.round((right - left) * 0.22)));
  const vitals = box(left, top, vitalsW, 72);
  const target = box(left, vitals.y + vitals.h + g, vitalsW, 64);
  const pad = box(left, bottom - 76, 76, 76);
  const arcW = Math.min(210, Math.max(168, right - left - 280));
  const arcH = hotbar === 'arc' ? Math.min(190, Math.max(148, bottom - top - 64)) : 80;
  const hotB = box(right - (hotbar === 'arc' ? arcW : 180), bottom - (hotbar === 'arc' ? arcH : 150), hotbar === 'arc' ? arcW : 180, hotbar === 'arc' ? Math.min(arcH, bottom - top) : 150);
  const hotA = box(right - Math.min(248, Math.max(180, right - left - 200)), bottom - 72, Math.min(248, Math.max(180, right - left - 200)), 72);
  const active = hotbar === 'arc' ? hotB : hotA;
  const lockX = Math.round(frame.right) - TOP_RIGHT_EXCLUSION_WIDTH - 8 - 44;
  const menu = box(Math.max(left, lockX - g - 88), top, 88, 52);
  const pet = box(target.x + target.w + g, top, Math.min(160, Math.max(96, menu.x - g - (target.x + target.w + g))), 120);
  const railW = Math.min(200, Math.max(vitalsW, 140));
  const log = box(left, Math.min(pad.y - g - 56, Math.max(target.y + target.h, pet.y + pet.h) + g + 8), railW, 56);
  const rowRoom = active.x - g - (pad.x + pad.w + g);
  const mapsTop = menu.y + menu.h + g;
  const maps = box(right - 52, mapsTop, 52, Math.max(96, Math.min(148, active.y - g - mapsTop)));
  const sit = box(pad.x + pad.w + g, bottom - 44, 44, 44);
  const utilRoom = active.x - g - (sit.x + sit.w + g);
  const utilW = Math.max(120, Math.min(236, utilRoom));
  const util = box(Math.max(sit.x + sit.w + g, active.x - g - utilW), bottom - 52, Math.min(utilW, active.x - g - (sit.x + sit.w + g)), 52);
  const help = box(Math.max(left, lockX), top + 52, 44, 44);
  const dpsBeside = pet.x + pet.w + g;
  const dps = dpsBeside + 88 <= menu.x - g
    ? box(dpsBeside, pet.y + pet.h + g, Math.min(120, menu.x - g - dpsBeside), 36)
    : box(left, Math.min(pad.y - g - 36, Math.max(target.y + target.h, log.y + log.h) + g + 50), Math.min(120, railW), 36);
  const trackerY = Math.max(target.y + target.h, log.y + log.h) + g;
  const tracker = box(left, trackerY, railW, 44);
  const trackerFits = tracker.y + tracker.h + g <= pad.y && !windowsOverlap(tracker, pad) && !windowsOverlap(tracker, log) && !windowsOverlap(tracker, target);
  const seatedTracker = trackerFits ? tracker : box(left, Math.max(target.y + target.h + g, log.y - g - 44), railW, 44);
  return {
    vitals,
    target,
    pet,
    pad,
    sit: nudgeClear(sit, [pad, maps, util, active, log], frameLeft, frameTop, frameRight, frameBottom),
    maps: nudgeClear(maps, [pad, sit, util, active, menu, pet, log], frameLeft, frameTop, frameRight, frameBottom),
    log: nudgeClear(log, [vitals, target, menu, reserve, help, pet, pad], frameLeft, frameTop, frameRight, frameBottom),
    util: nudgeClear(util, [pad, maps, sit, active, log], frameLeft, frameTop, frameRight, frameBottom),
    menu: nudgeClear(menu, [vitals, log, reserve, help], frameLeft, frameTop, frameRight, frameBottom),
    dps,
    tracker: seatedTracker,
    help,
    'hotbar-a': hotA,
    'hotbar-b': hotB,
  };
}

/**
 * Compact portrait phones and closed foldable outer screens. Clusters hug the
 * corners so a letterboxed interior room stays readable in the middle.
 */
function layoutPhonePortrait(frame: Frame, hotbar: 'bar' | 'arc'): Record<HudId, HudBox> {
  const m = 8;
  const g = 6;
  const left = Math.round(frame.left) + m;
  const top = Math.round(frame.top) + m;
  const right = Math.round(frame.right) - m;
  const bottom = Math.round(frame.bottom) - m;
  const frameLeft = Math.round(frame.left);
  const frameTop = Math.round(frame.top);
  const frameRight = Math.round(frame.right);
  const frameBottom = Math.round(frame.bottom);
  const innerW = Math.max(0, right - left);
  const short = frame.height <= 700;
  const cramped = frame.height <= 520;
  const narrow = frame.width <= 360;
  const padSize = cramped ? 68 : narrow ? 72 : short ? 76 : 76;
  const sitSize = 44;
  const menuW = 88;
  const menuH = 52;
  const mapsW = 52;
  const mapsH = 148;
  const lockX = Math.round(frame.right) - TOP_RIGHT_EXCLUSION_WIDTH - 8 - 44;
  const vitalsW = Math.max(HUD_LIMITS.vitals.minW, Math.min(cramped ? 148 : 168, lockX - g - left, Math.round(frame.width * 0.46)));
  const vitalsH = cramped ? 72 : short ? 88 : 96;
  const targetH = cramped ? 64 : short ? 88 : 104;
  const vitals = box(left, top, vitalsW, vitalsH);
  const target = box(left, vitals.y + vitals.h + g, vitalsW, targetH);
  const pad = box(left, bottom - padSize, padSize, padSize);
  const arcMax = Math.max(196, right - (pad.x + pad.w + g));
  const arcW = Math.min(210, Math.max(196, Math.min(arcMax, right - (pad.x + pad.w + g))));
  const arcH = cramped ? Math.min(132, Math.max(112, bottom - top - 220)) : 184;
  const hotB = box(right - arcW, bottom - Math.min(arcH, bottom - top), arcW, Math.min(arcH, bottom - top));
  const barW = Math.min(268, Math.max(HUD_LIMITS['hotbar-a'].minW, right - (pad.x + pad.w + g)));
  const hotA = box(right - barW, bottom - (cramped ? 72 : 88), barW, cramped ? 72 : 88);
  const active = hotbar === 'arc' ? hotB : hotA;
  const petTop = target.y + target.h + g;
  const petRoom = Math.max(HUD_LIMITS.pet.minH, Math.min(pad.y, active.y) - g - petTop - (cramped ? 120 : 220));
  const pet = box(left, petTop, vitalsW, Math.min(cramped ? HUD_LIMITS.pet.minH : short ? 120 : 168, petRoom));
  const menuY = Math.max(top + 52, Math.round(frame.top) + 56);
  let menu = box(Math.min(right - menuW, Math.max(left, lockX - g - menuW)), menuY, menuW, menuH);
  if (windowsOverlap(menu, vitals) || menu.x < vitals.x + vitals.w + g) {
    menu = box(right - menuW, Math.max(menuY, vitals.y + vitals.h + g), menuW, menuH);
  }
  const mapsCap = Math.round(frame.height * 0.3);
  let maps = box(right - mapsW, Math.max(top + 48, Math.min(menu.y + menu.h + g, mapsCap - mapsH)), mapsW, mapsH);
  if (windowsOverlap(maps, menu)) menu = box(Math.max(left, maps.x - g - menuW), Math.max(menuY, top + 52 + 44), menuW, menuH);
  const dockW = Math.max(HUD_LIMITS.util.minW, active.x - g - left);
  const widePhone = frame.width > 430 && frame.width <= 640;
  const utilW = Math.min(innerW, dockW, cramped ? dockW : widePhone ? 168 : 118);
  const utilH = utilW >= 200 ? 52 : 96;
  let util = box(left, pad.y - g - utilH, utilW, utilH);
  if (windowsOverlap(util, active)) util = box(left, active.y - g - utilH, Math.min(innerW, dockW), utilH);
  let sit = box(pad.x + pad.w + g, bottom - sitSize, sitSize, sitSize);
  if (windowsOverlap(sit, active) || sit.x + sit.w + g > active.x) {
    sit = box(left, pad.y - g - sitSize, sitSize, sitSize);
    util = box(left, sit.y - g - utilH, util.w, utilH);
  }
  if (cramped) {
    const floor = target.y + target.h + g;
    const ceil = Math.min(pad.y, active.y) - g;
    const h = Math.min(utilH, Math.max(52, ceil - floor));
    util = box(left, Math.max(floor, Math.min(ceil - h, active.y - g - h)), Math.min(innerW, dockW), h);
    maps = box(right - mapsW, menu.y + menu.h + g, mapsW, Math.min(132, Math.max(96, active.y - g - (menu.y + menu.h + g))));
    sit = box(Math.min(right - sitSize, pad.x + pad.w + g), bottom - sitSize, sitSize, sitSize);
    if (windowsOverlap(sit, active) || windowsOverlap(sit, pad)) sit = box(right - sitSize, Math.max(top, maps.y + maps.h + g), sitSize, sitSize);
  }
  const logH = 56;
  const logW = Math.max(HUD_LIMITS.log.minW, Math.min(168, util.w));
  let log = box(left, util.y - g - logH, logW, logH);
  if (windowsOverlap(log, sit)) log = box(left, Math.min(log.y, sit.y - g - logH), logW, logH);
  if (log.y < pet.y + pet.h + g) log = box(left, pet.y + pet.h + g, logW, logH);
  if (windowsOverlap(log, pad) || log.y + log.h > pad.y - g) {
    log = box(Math.min(right - logW, util.x + util.w + g), Math.max(target.y + target.h + g, util.y), Math.min(logW, Math.max(HUD_LIMITS.log.minW, maps.x - g - (util.x + util.w + g))), logH);
  }
  if (windowsOverlap(log, util) || windowsOverlap(log, sit)) util = box(util.x, Math.max(util.y, log.y + log.h + g), util.w, util.h);
  if (windowsOverlap(log, util)) log = box(left, Math.max(pet.y + pet.h + g, util.y - g - logH), logW, logH);
  if (windowsOverlap(log, util)) util = box(util.x, log.y + log.h + g, util.w, util.h);
  const reserve: HudBox = {
    x: Math.round(frame.right) - Math.min(innerW + m, TOP_RIGHT_EXCLUSION_WIDTH + 52),
    y: Math.round(frame.top),
    w: Math.min(innerW + m, TOP_RIGHT_EXCLUSION_WIDTH + 52),
    h: Math.max(TOP_RIGHT_EXCLUSION_MIN_HEIGHT, 8 + 44 + 8 + 44 + 8),
  };
  if (windowsOverlap(util, active) && util.w > dockW) util = { ...util, w: dockW };
  if (windowsOverlap(util, active)) util = box(left, Math.max(top, active.y - g - util.h), Math.min(innerW, dockW), util.h);
  if (windowsOverlap(sit, util) || windowsOverlap(sit, log) || windowsOverlap(sit, active)) {
    sit = box(left, pad.y - g - sitSize, sitSize, sitSize);
    if (windowsOverlap(sit, util)) util = box(left, sit.y - g - util.h, util.w, util.h);
    if (windowsOverlap(sit, active) || windowsOverlap(sit, util)) sit = box(right - sitSize, bottom - sitSize, sitSize, sitSize);
  }
  if (maps.y + maps.h > Math.round(frame.height * 0.32)) maps = { ...maps, y: Math.max(top + 48, Math.round(frame.height * 0.32) - maps.h) };
  if (windowsOverlap(maps, menu)) menu = box(Math.max(left, maps.x - g - menu.w), Math.max(menu.y, top + 52 + 44), menu.w, menu.h);
  if (windowsOverlap(log, util)) util = { ...util, y: log.y + log.h + g };
  if (windowsOverlap(log, util)) log = { ...log, y: Math.max(frameTop, util.y - g - log.h) };
  if (windowsOverlap(sit, util)) sit = { ...sit, y: Math.min(frameBottom - sit.h, util.y + util.h + g) };
  if (windowsOverlap(sit, pad) || windowsOverlap(sit, util)) sit = box(Math.min(frameRight - sit.w, pad.x + pad.w + g), frameBottom - sit.h, sit.w, sit.h);
  if (windowsOverlap(util, pad)) util = { ...util, y: Math.max(frameTop, pad.y - g - util.h) };
  if (windowsOverlap(util, pad) || windowsOverlap(log, util)) log = { ...log, y: Math.max(frameTop, util.y - g - log.h) };
  util = { ...util, y: Math.min(util.y, frameBottom - util.h), x: Math.max(frameLeft, Math.min(util.x, frameRight - util.w)) };
  const dps = placeDps([vitals, target, pet, pad, sit, maps, log, util, menu, hotA, hotB, reserve], frameLeft, frameTop, frameRight, frameBottom);
  const help = box(Math.max(left, Math.min(lockX - g - 44, menu.x - g - 44)), top + 52, 44, 44);
  const tracker = placeTracker([vitals, target, pet, pad, sit, maps, log, util, menu, dps, hotA, hotB, help, reserve], frameLeft, frameTop, frameRight, frameBottom);
  return { vitals, target, pet, pad, sit, maps, log, util, menu, dps, tracker, help, 'hotbar-a': hotA, 'hotbar-b': hotB };
}

function layoutHud(frame: Frame, hotbar: 'bar' | 'arc'): Record<HudId, HudBox> {
  const compact = (Math.min(frame.width, frame.height) <= 500 && Math.max(frame.width, frame.height) <= 1000) || widePortraitPhone(frame.width, frame.height);
  const fold = !compact && Math.min(frame.width, frame.height) >= 740 && Math.min(frame.width, frame.height) <= 840 && Math.max(frame.width, frame.height) <= 900;
  const snug = compact || fold;
  const short = frame.height <= 480;
  const land = frame.width > frame.height;
  if (land && compact) return layoutPhoneLand(frame, hotbar);
  if (!land && compact) return layoutPhonePortrait(frame, hotbar);
  const m = snug ? 8 : 12;
  const g = snug ? 6 : 10;
  const left = Math.round(frame.left) + m;
  const top = Math.round(frame.top) + m;
  const right = Math.round(frame.right) - m;
  const bottom = Math.round(frame.bottom) - m;
  const innerW = Math.max(0, right - left);
  const stackW = snug
    ? Math.round(Math.max(168, Math.min(200, innerW * 0.5)))
    : Math.round(Math.max(220, Math.min(320, innerW * 0.24)));
  const vitalsH = !snug ? 112 : short ? 80 : 88;
  const targetH = !snug ? 132 : short ? 88 : 96;
  const petH = !snug ? 230 : short ? 120 : 168;
  const padSize = !snug ? Math.min(112, Math.max(96, Math.round(frame.height * 0.12))) : short ? 76 : 80;
  const sitSize = !snug ? 48 : 44;
  const mapsW = short ? 96 : 52;
  const mapsH = short ? 56 : !snug ? 168 : 148;
  const menuW = snug ? 88 : 112;
  const menuH = 52;
  const actionMin = 44;
  const actionGap = 4;
  const actionPad = 8;
  const actionCount = 5;
  const oneRowW = actionCount * actionMin + (actionCount - 1) * actionGap + actionPad;
  // Desktop and iPad keep ATK, Next, Interact, the bandage, and Torch on one labeled row.
  const utilW = !snug ? Math.max(420, oneRowW) : Math.min(Math.max(oneRowW + 72, 280), Math.max(120, Math.round(innerW * 0.48)));
  const actionInner = Math.max(actionMin, utilW - actionPad);
  const actionPer = Math.max(1, Math.floor((actionInner + actionGap) / (actionMin + actionGap)));
  const actionRows = Math.ceil(actionCount / actionPer);
  const utilH = !snug ? (frame.width >= 980 ? 72 : 100) : actionPad + actionRows * actionMin + (actionRows - 1) * actionGap;
  const logH = !snug ? 72 : short ? 56 : 56;
  const logWant = snug ? Math.max(140, Math.min(190, stackW)) : Math.min(340, Math.max(200, Math.round(frame.width * 0.26)));
  const hotBW = Math.min(HUD_LIMITS['hotbar-b'].maxW, !snug ? 250 : short ? 128 : 196);
  const hotBH = Math.min(HUD_LIMITS['hotbar-b'].maxH, !snug ? 250 : short ? 156 : 168);
  const hotAW = Math.min(
    HUD_LIMITS['hotbar-a'].maxW,
    Math.max(HUD_LIMITS['hotbar-a'].minW, !snug ? Math.round(Math.min(460, Math.max(frame.width * 0.32, 260))) : Math.round(Math.min(248, frame.width * 0.42))),
  );
  const hotAH = Math.min(HUD_LIMITS['hotbar-a'].maxH, !snug ? 112 : short ? 72 : 80);

  const pad: HudBox = { x: left, y: bottom - padSize, w: padSize, h: padSize };
  const hotRoom = right - (pad.x + pad.w + g);
  const fitHot = (want: number, min: number, max: number) => Math.round(Math.max(min, Math.min(want, max, Math.max(min, hotRoom))));
  const hotB: HudBox = {
    x: right - fitHot(hotBW, HUD_LIMITS['hotbar-b'].minW, HUD_LIMITS['hotbar-b'].maxW),
    y: bottom - hotBH,
    w: fitHot(hotBW, HUD_LIMITS['hotbar-b'].minW, HUD_LIMITS['hotbar-b'].maxW),
    h: hotBH,
  };
  const hotA: HudBox = {
    x: right - fitHot(hotAW, HUD_LIMITS['hotbar-a'].minW, HUD_LIMITS['hotbar-a'].maxW),
    y: bottom - hotAH,
    w: fitHot(hotAW, HUD_LIMITS['hotbar-a'].minW, HUD_LIMITS['hotbar-a'].maxW),
    h: hotAH,
  };

  const active = hotbar === 'arc' ? hotB : hotA;
  const hotClear = Math.min(hotA.x, hotB.x);
  const stackH = vitalsH + g + targetH + g + petH;
  const beside = stackH > pad.y - g - top;
  const narrow = frame.width <= 390 && frame.height >= frame.width;
  const reserveX = Math.round(frame.right) - 78;
  let width = stackW;
  if (beside) width = Math.round(Math.max(168, Math.min(width, hotClear - g - HUD_LIMITS.pet.minW - left)));
  if (narrow) {
    const maxStack = reserveX - 4 - g - HUD_LIMITS.log.minW - left;
    if (maxStack >= HUD_LIMITS.vitals.minW) width = Math.min(width, maxStack);
  }

  const vitals: HudBox = { x: left, y: top, w: width, h: vitalsH };
  const target: HudBox = { x: left, y: vitals.y + vitals.h + g, w: width, h: targetH };
  const pet: HudBox = beside
    ? {
        x: left + width + g,
        y: target.y,
        w: Math.max(HUD_LIMITS.pet.minW, Math.min(188, hotClear - g - (left + width + g))),
        h: Math.min(Math.max(32, pad.y - g - target.y), Math.max(Math.min(HUD_LIMITS.pet.minH, Math.max(32, pad.y - g - target.y)), Math.min(petH, Math.max(32, pad.y - g - target.y)))),
      }
    : { x: left, y: target.y + target.h + g, w: width, h: petH };
  if (!beside) {
    const roomW = Math.min(HUD_LIMITS.pet.maxW, right - pet.x);
    const roomH = pad.y - g - pet.y;
    pet.w = Math.max(pet.w, Math.min(188, roomW));
    const roomCap = Math.max(32, roomH);
    pet.h = Math.min(roomCap, Math.max(Math.min(HUD_LIMITS.pet.minH, roomCap), Math.min(pet.h, roomCap)));
  }

  const chromeW = 44 + 8;
  const reserveW = Math.min(innerW, TOP_RIGHT_EXCLUSION_WIDTH + chromeW);
  const reserve: HudBox = {
    x: Math.round(frame.right) - reserveW,
    y: Math.round(frame.top),
    w: reserveW,
    h: Math.max(TOP_RIGHT_EXCLUSION_MIN_HEIGHT, 8 + 44 + 8 + 44 + 8),
  };
  const taken: HudBox[] = [vitals, target, pet, pad, active, reserve];
  const frameLeft = Math.round(frame.left);
  const frameTop = Math.round(frame.top);
  const frameRight = Math.round(frame.right);
  const frameBottom = Math.round(frame.bottom);

  const within = (id: HudId, x: number, y: number, w: number, h: number): HudBox | null => {
    const limits = HUD_LIMITS[id];
    if (w < limits.minW || h < limits.minH) return null;
    const box: HudBox = {
      x: Math.round(x),
      y: Math.round(y),
      w: Math.round(Math.min(limits.maxW, w)),
      h: Math.round(Math.min(limits.maxH, h)),
    };
    if (limits.square) {
      const side = Math.min(box.w, box.h);
      if (side < Math.max(limits.minW, limits.minH)) return null;
      box.w = side;
      box.h = side;
    }
    if (box.x < frameLeft || box.y < frameTop || box.x + box.w > frameRight || box.y + box.h > frameBottom) return null;
    return box;
  };

  const place = (id: HudId, options: Array<HudBox | null>): HudBox => {
    const boxes = options.filter((box): box is HudBox => box !== null);
    for (const box of boxes) {
      if (!overlapsAny(box, taken)) return box;
    }
    const free = findOpenSpot(id, boxes[0], taken, frameLeft, frameTop, frameRight, frameBottom);
    if (free) return free;
    return (
      boxes[0] ?? {
        x: left,
        y: top,
        w: HUD_LIMITS[id].minW,
        h: HUD_LIMITS[id].minH,
      }
    );
  };

  const spanLeft = pad.x + pad.w + g;
  const spanRight = hotClear - g;
  const spanW = spanRight - spanLeft;
  const logW = Math.min(logWant, HUD_LIMITS.log.maxW, Math.max(HUD_LIMITS.log.minW, spanW));
  const abovePadW = Math.min(logWant, Math.max(HUD_LIMITS.log.minW, active.x - g - left));
  const abovePad = within('log', left, pad.y - g - logH, abovePadW, logH);
  const columnBottom = pet.y >= target.y + target.h ? pet.y + pet.h : target.y + target.h;
  const log = place('log', [
    abovePad,
    logW >= HUD_LIMITS.log.minW && spanW >= HUD_LIMITS.log.minW ? within('log', spanLeft, bottom - logH, Math.min(logWant, spanW), logH) : null,
    within('log', left, top, Math.min(logWant, Math.max(HUD_LIMITS.log.minW, reserve.x - g - left)), logH),
    within('log', left, columnBottom + g, Math.max(HUD_LIMITS.log.minW, Math.min(logWant, width)), logH),
  ]);
  taken.push(log);

  const menu = place('menu', [
    within('menu', reserve.x - g - menuW, top, menuW, menuH),
    within('menu', right - menuW, reserve.y + reserve.h + g, menuW, menuH),
    within('menu', left + width + g, top, Math.max(menuW, HUD_LIMITS.menu.minW), menuH),
  ]);
  taken.push(menu);

  const maps = place('maps', [
    within('maps', right - mapsW, reserve.y + reserve.h + g, mapsW, mapsH),
    within('maps', reserve.x - g - mapsW, reserve.y + reserve.h + g, mapsW, mapsH),
    within('maps', pad.x + pad.w + g, bottom - mapsH, mapsW, mapsH),
    within('maps', left, Math.max(target.y + target.h, pet.y + pet.h) + g, mapsW, mapsH),
  ]);
  taken.push(maps);

  const bottomUtilW = Math.max(HUD_LIMITS.util.minW, active.x - g - (pad.x + pad.w + g));
  const util = place('util', [
    frame.height >= frame.width ? within('util', pad.x + pad.w + g, Math.max(bottom - utilH, Math.round(frame.height * 0.88)), Math.min(utilW, bottomUtilW), utilH) : null,
    frame.height >= frame.width ? within('util', pad.x + pad.w + g, bottom - utilH, Math.min(utilW, bottomUtilW), utilH) : null,
    within('util', right - utilW, active.y - g - utilH, utilW, utilH),
    within('util', menu.x - g - utilW, top, utilW, utilH),
    within('util', right - utilW, maps.y + maps.h + g, utilW, utilH),
    within('util', Math.min(maps.x, active.x) - g - utilW, active.y - g - utilH, utilW, utilH),
    within('util', left + width + g, top, utilW, utilH),
  ]);
  if (snug && util.h < utilH) {
    const grown = within('util', util.x, Math.max(top, util.y + util.h - utilH), util.w, utilH);
    if (grown && !overlapsAny(grown, taken)) {
      util.y = grown.y;
      util.h = grown.h;
    } else {
      const lifted = within('util', Math.max(left, Math.min(util.x, maps.x - g - util.w)), active.y - g - utilH, util.w, utilH);
      if (lifted && !overlapsAny(lifted, taken)) {
        util.x = lifted.x;
        util.y = lifted.y;
        util.w = lifted.w;
        util.h = lifted.h;
      }
    }
  }
  taken.push(util);

  const sit = place('sit', [
    within('sit', pad.x + pad.w + g, bottom - sitSize, sitSize, sitSize),
    within('sit', util.x + util.w + g, bottom - sitSize, sitSize, sitSize),
    within('sit', active.x - g - sitSize, bottom - sitSize, sitSize, sitSize),
    within('sit', right - sitSize, util.y - g - sitSize, sitSize, sitSize),
    within('sit', active.x - g - sitSize, active.y - g - sitSize, sitSize, sitSize),
    within('sit', util.x - g - sitSize, util.y, sitSize, sitSize),
    within('sit', right - sitSize, maps.y + maps.h + g, sitSize, sitSize),
  ]);

  const dps = placeDps([...taken, sit, hotA, hotB], frameLeft, frameTop, frameRight, frameBottom);
  const help = place('help', [
    within('help', reserve.x - g - 44, top + 52, 44, 44),
    within('help', menu.x - g - 44, top, 44, 44),
    within('help', right - 44, reserve.y + reserve.h + g, 44, 44),
    within('help', left, top, 44, 44),
  ]);
  const tracker = placeTracker([...taken, sit, hotA, hotB, dps, help], frameLeft, frameTop, frameRight, frameBottom);
  return { vitals, target, pet, pad, sit, maps, log, util, menu, dps, tracker, help, 'hotbar-a': hotA, 'hotbar-b': hotB };
}

/**
 * Default window geometry for this viewport and safe area. Phones get compact
 * windows. Tablets and desktops get a larger set. A saved spot still wins.
 */
export function defaultHudBox(
  id: HudId,
  mode: HudMode,
  viewWidth: number,
  viewHeight: number,
  inset: HudInset = EMPTY_INSET,
  fit: HudFit = {},
): HudBox {
  // Saved spots stay split by portrait and wide. The default itself follows the safe frame.
  void mode;
  const frame = safeFrame(viewWidth, viewHeight, inset);
  const style = resolveHotbarStyle(viewWidth, viewHeight, fit.hotbar);
  if (id === 'tracker') return trackerDefault(viewWidth, viewHeight, inset, fit);
  return clampHudBox(layoutHud(frame, style)[id], HUD_LIMITS[id], viewWidth, viewHeight, inset);
}

/** Sit the quest tracker in a gap left after the other windows have been clamped. */
function trackerDefault(viewWidth: number, viewHeight: number, inset: HudInset, fit: HudFit): HudBox {
  const style = resolveHotbarStyle(viewWidth, viewHeight, fit.hotbar);
  const hidden: HudId = style === 'arc' ? 'hotbar-a' : 'hotbar-b';
  const mode = viewWidth / Math.max(1, viewHeight) > 0.92 ? 'wide' : 'portrait';
  // Pet and the damage meter stay hidden until the player has one. A fresh
  // screen should not save them a hole the quest line cannot use.
  const idle = new Set<HudId>(['pet', 'dps', 'help']);
  const occupied = HUD_IDS.filter((id) => id !== 'tracker' && id !== hidden && !idle.has(id)).map((id) => defaultHudBox(id, mode, viewWidth, viewHeight, inset, fit));
  const frame = safeFrame(viewWidth, viewHeight, inset);
  const laid = layoutHud(frame, style).tracker;
  const targetBox = defaultHudBox('target', mode, viewWidth, viewHeight, inset, fit);
  const portraitBand = viewHeight > viewWidth && (Math.min(viewWidth, viewHeight) <= 500 || widePortraitPhone(viewWidth, viewHeight))
    ? { x: inset.left + 8, y: targetBox.y + targetBox.h + 6, w: Math.min(240, viewWidth - inset.left - inset.right - 72), h: 44 }
    : null;
  if (portraitBand && !occupied.some((box) => windowsOverlap(portraitBand, box))) return portraitBand;
  if (!occupied.some((box) => windowsOverlap(laid, box))) return laid;
  return placeTracker(occupied, inset.left, inset.top, viewWidth - inset.right, viewHeight - inset.bottom);
}

export function resolveHudBox(
  id: HudId,
  spot: HudSpot | undefined,
  mode: HudMode,
  viewWidth: number,
  viewHeight: number,
  inset: HudInset = EMPTY_INSET,
  fit: HudFit = {},
): HudBox {
  const base = defaultHudBox(id, mode, viewWidth, viewHeight, inset, fit);
  return clampHudBox(
    {
      x: spot?.x ?? base.x,
      y: spot?.y ?? base.y,
      w: spot?.w ?? base.w,
      h: spot?.h ?? base.h,
    },
    HUD_LIMITS[id],
    viewWidth,
    viewHeight,
    inset,
  );
}

/** Character and Bags placed so they stay off the menu and the map buttons. Header controls are then slid clear of the top-right dead corner without shrinking a window that still fits. */
export function placedGearLayout(viewWidth: number, viewHeight: number, inset: HudInset = EMPTY_INSET): GearLayout {
  const mode: HudMode = viewWidth / Math.max(1, viewHeight) > 0.92 ? 'wide' : 'portrait';
  const menu = defaultHudBox('menu', mode, viewWidth, viewHeight, inset);
  const maps = defaultHudBox('maps', mode, viewWidth, viewHeight, inset);
  const laid = gearLayout(viewWidth, viewHeight, inset, [menu, maps]);
  return seatGearLayout(laid, viewWidth, viewHeight, inset, [menu, maps]);
}

function seatGearLayout(laid: GearLayout, viewWidth: number, viewHeight: number, inset: HudInset, blocks: readonly HudBox[]): GearLayout {
  const obstacles = [...blocks, topRightExclusionZone(viewWidth, viewHeight, inset)];
  let character = seatSheet(laid.character, 'character', viewWidth, viewHeight, inset);
  let bags = seatSheet(laid.bags, 'bags', viewWidth, viewHeight, inset);
  const gap = laid.stacked ? 4 : 12;
  if (laid.stacked && windowsOverlap(character, bags)) bags = { ...bags, y: character.y + character.h + gap };
  if (!laid.stacked && windowsOverlap(character, bags)) bags = { ...bags, x: character.x + character.w + gap };
  const bottom = viewHeight - finiteInset(inset.bottom);
  const right = viewWidth - finiteInset(inset.right);
  if (character.y + character.h > bottom) character = { ...character, h: Math.max(32, bottom - character.y) };
  if (bags.y + bags.h > bottom) bags = { ...bags, h: Math.max(32, bottom - bags.y) };
  if (bags.x + bags.w > right) bags = { ...bags, w: Math.max(32, right - bags.x) };
  character = seatSheet(clampGearMove(character, viewWidth, viewHeight, inset, obstacles), 'character', viewWidth, viewHeight, inset);
  bags = seatSheet(clampGearMove(bags, viewWidth, viewHeight, inset, obstacles), 'bags', viewWidth, viewHeight, inset);
  if (laid.stacked && windowsOverlap(character, bags)) bags = seatSheet({ ...bags, y: character.y + character.h + 4 }, 'bags', viewWidth, viewHeight, inset);
  if (!laid.stacked && windowsOverlap(character, bags)) bags = seatSheet({ ...bags, x: character.x + character.w + 12 }, 'bags', viewWidth, viewHeight, inset);
  return { ...laid, character, bags };
}

function gearObstacles(viewWidth: number, viewHeight: number, inset: HudInset): HudBox[] {
  const current: HudMode = viewWidth / Math.max(1, viewHeight) > 0.92 ? 'wide' : 'portrait';
  return [
    defaultHudBox('menu', current, viewWidth, viewHeight, inset),
    defaultHudBox('maps', current, viewWidth, viewHeight, inset),
    topRightExclusionZone(viewWidth, viewHeight, inset),
  ];
}

/**
 * Content-sized Character or Bags box. A saved origin wins. The window stays
 * in the safe area, off Menu and the map buttons, and its header stays out of
 * the top-right dead corner. Reset drops the saved origin and this default returns.
 */
export function resolveGearSheet(kind: 'character' | 'bags', saved: { x?: number; y?: number } | undefined, viewWidth: number, viewHeight: number, inset: HudInset = EMPTY_INSET): HudBox {
  const base = placedGearLayout(viewWidth, viewHeight, inset)[kind];
  return seatSheet(
    clampGearMove(
      { x: saved?.x ?? base.x, y: saved?.y ?? base.y, w: base.w, h: base.h },
      viewWidth,
      viewHeight,
      inset,
      gearObstacles(viewWidth, viewHeight, inset),
    ),
    kind,
    viewWidth,
    viewHeight,
    inset,
  );
}

/** Drag clamp for a sheet. Character and Bags keep their content size. */
export function clampSheetMove(kind: SheetId, box: HudBox, viewWidth: number, viewHeight: number, inset: HudInset = EMPTY_INSET): HudBox {
  if (kind === 'character' || kind === 'bags') {
    return seatSheet(clampGearMove(box, viewWidth, viewHeight, inset, gearObstacles(viewWidth, viewHeight, inset)), kind, viewWidth, viewHeight, inset);
  }
  const point = clampHudPoint(box.x, box.y, box.w, box.h, viewWidth, viewHeight, inset);
  return seatSheet({ ...point, w: box.w, h: box.h }, kind, viewWidth, viewHeight, inset);
}

export function defaultSheetBox(kind: SheetId, viewWidth: number, viewHeight: number, inset: HudInset = EMPTY_INSET): HudBox {
  const frameInset = sheetFrameInset(viewWidth, viewHeight, inset);
  if (kind === 'character' || kind === 'bags') return resolveGearSheet(kind, undefined, viewWidth, viewHeight, inset);
  if (kind === 'merchant') {
    return seatSheet(clampHudBox(merchantBox(viewWidth, viewHeight, frameInset), sheetLimits(kind), viewWidth, viewHeight, inset), kind, viewWidth, viewHeight, inset);
  }
  if (kind === 'gear') {
    return seatSheet(clampHudBox(detailBox(viewWidth, viewHeight, frameInset), sheetLimits(kind), viewWidth, viewHeight, inset), kind, viewWidth, viewHeight, inset);
  }
  const frame = safeFrame(viewWidth, viewHeight, frameInset);
  const limits = sheetLimits(kind);
  const compact = (Math.min(frame.width, frame.height) <= 500 && Math.max(frame.width, frame.height) <= 1000) || widePortraitPhone(frame.width, frame.height);
  const margin = compact ? 8 : 20;
  const wideShort = frame.width > frame.height && frame.height <= 520;
  const preferW = kind === 'settings' && wideShort
    ? Math.min(680, Math.max(280, frame.width - margin * 2))
    : kind === 'book'
      ? compact ? 360 : 560
      : kind === 'pack' ? (compact ? 336 : 460) : kind === 'maps' ? Math.max(280, frame.width - margin * 2) : compact ? 320 : 500;
  const short = frame.height <= 480;
  const gearSheet = kind === 'pack';
  const heightRatio = gearSheet
    ? short ? 0.92 : compact ? 0.68 : 0.76
    : kind === 'maps' ? 0.96
    : kind === 'voyage' || kind === 'book' ? (compact ? 0.92 : 0.8)
    : kind === 'dialogue' && wideShort ? 0.94
    : kind === 'settings' || kind === 'controls' ? (compact ? 0.94 : 0.74)
    : kind === 'help' ? (compact ? 0.82 : 0.74)
    : compact ? 0.56 : 0.68;
  const preferH = Math.round(frame.height * heightRatio);
  const roomW = Math.max(32, frame.width - margin * 2);
  const roomH = Math.max(32, frame.height - margin * 2);
  const heightCap = kind === 'voyage' || kind === 'book' || kind === 'settings' || kind === 'controls' || kind === 'maps' || kind === 'help' || (kind === 'dialogue' && wideShort)
    ? Math.round(frame.height * 0.96)
    : compact ? 440 : 700;
  const w = Math.min(preferW, limits.maxW, roomW);
  const wantedH = kind === 'settings' && compact ? roomH : preferH;
  const h = Math.min(wantedH, heightCap, limits.maxH, roomH);
  return seatSheet(
    clampHudBox(
      {
        x: frame.left + Math.round(Math.max(0, (frame.width - w) / 2)),
        y: frame.top + Math.round(Math.max(0, (frame.height - h) / 2)),
        w: Math.max(32, w),
        h: Math.max(32, h),
      },
      limits,
      viewWidth,
      viewHeight,
      inset,
    ),
    kind,
    viewWidth,
    viewHeight,
    inset,
  );
}

/**
 * Default spot, or a saved one, nudged so the close mark and header buttons
 * stay out of the top-right dead corner. Old layout files still load; a spot
 * parked in that corner is moved down (and shortened if it would leave the screen).
 */
export function resolveSheetBox(
  kind: SheetId,
  saved: SheetSpot | undefined,
  viewWidth: number,
  viewHeight: number,
  inset: HudInset = EMPTY_INSET,
): HudBox {
  if (kind === 'character' || kind === 'bags') return resolveGearSheet(kind, saved, viewWidth, viewHeight, inset);
  const base = defaultSheetBox(kind, viewWidth, viewHeight, inset);
  return seatSheet(
    clampHudBox(
      {
        x: saved?.x ?? base.x,
        y: saved?.y ?? base.y,
        w: saved?.w ?? base.w,
        h: saved?.h ?? base.h,
      },
      sheetLimits(kind),
      viewWidth,
      viewHeight,
      inset,
    ),
    kind,
    viewWidth,
    viewHeight,
    inset,
  );
}

export type HudLayoutCtl = {
  isLocked: () => boolean;
  setLocked: (locked: boolean) => void;
  reset: () => void;
  refresh: () => void;
  mountSheet: (sheet: HTMLElement, kind: SheetId) => void;
  gearWindows: () => GearWindow[];
  setGearWindows: (windows: GearWindow[]) => void;
  bagPage: () => number;
  setBagPage: (page: number) => void;
  sheetBox: (kind: SheetId) => HudBox;
};

/**
 * A custom property set to `env(safe-area-inset-*)` is what CSS uses for the
 * lock and help buttons. Safari often hands that same property back to script
 * as the unresolved `env(...)` text, or as `0px`, while a real used length
 * still reflects the inset. Take whichever source is larger so the menu does
 * not stay at the top of the layout viewport, under the status bar.
 */
export function resolveSafeInset(customRaw: string, envPixels: number): number {
  const parsed = parseFloat(customRaw);
  const fromVar = Number.isFinite(parsed) ? parsed : 0;
  const fromEnv = Number.isFinite(envPixels) && envPixels > 0 ? envPixels : 0;
  return Math.max(0, fromVar, fromEnv);
}

let safeProbe: HTMLElement | null = null;

function measureEnvInset(edge: 'top' | 'right' | 'bottom' | 'left'): number {
  if (typeof document === 'undefined') return 0;
  if (!safeProbe?.isConnected) {
    safeProbe = document.createElement('div');
    safeProbe.setAttribute('aria-hidden', 'true');
    safeProbe.style.cssText = 'position:fixed;left:0;top:0;visibility:hidden;pointer-events:none;z-index:-1;';
    document.documentElement.appendChild(safeProbe);
  }
  const vertical = edge === 'top' || edge === 'bottom';
  safeProbe.style.width = vertical ? '0' : `env(safe-area-inset-${edge}, 0px)`;
  safeProbe.style.height = vertical ? `env(safe-area-inset-${edge}, 0px)` : '0';
  const value = vertical ? safeProbe.offsetHeight : safeProbe.offsetWidth;
  return Number.isFinite(value) ? value : 0;
}

function readInset(name: string, edge: 'top' | 'right' | 'bottom' | 'left'): number {
  const raw = getComputedStyle(document.documentElement).getPropertyValue(name);
  return resolveSafeInset(raw, measureEnvInset(edge));
}

function insets(): HudInset {
  return {
    top: readInset('--sat', 'top'),
    right: readInset('--sar', 'right'),
    bottom: readInset('--sab', 'bottom'),
    left: readInset('--sal', 'left'),
  };
}

function mode(): HudMode {
  return document.getElementById('app')?.dataset.layout === 'wide' ? 'wide' : 'portrait';
}

function fit(): HudFit {
  return { hotbar: document.documentElement.dataset.hotbar === 'arc' ? 'arc' : 'bar' };
}

function widgets(): HTMLElement[] {
  return [...document.querySelectorAll<HTMLElement>('[data-hud]')];
}

function store(): HudLayoutFile {
  try {
    return parseHudLayout(localStorage.getItem(HUD_LAYOUT_KEY));
  } catch {
    return defaultHudLayout();
  }
}

function persist(file: HudLayoutFile): void {
  try {
    localStorage.setItem(HUD_LAYOUT_KEY, JSON.stringify(file));
  } catch {
    /* private mode */
  }
}

function paintLock(locked: boolean): void {
  document.documentElement.dataset.hudLock = locked ? '1' : '0';
  const button = document.getElementById('hud-lock');
  if (button) {
    button.setAttribute('aria-pressed', locked ? 'true' : 'false');
    button.setAttribute(
      'aria-label',
      locked
        ? 'Layout locked. Unlock to move or resize windows.'
        : 'Layout unlocked. Drag a window to move it, drag its corner to resize, then lock to play.',
    );
  }
  const reset = document.getElementById('hud-reset');
  if (reset) reset.hidden = locked;
  for (const toggle of document.querySelectorAll<HTMLButtonElement>('[data-action="toggle-lock"]')) {
    toggle.setAttribute('aria-pressed', locked ? 'true' : 'false');
    setButtonLabel(toggle, locked ? 'Unlock layout' : 'Lock layout');
  }
}

function paintDensity(viewWidth: number, viewHeight: number): void {
  const frame = safeFrame(viewWidth, viewHeight, insets());
  const short = Math.min(frame.width, frame.height);
  const long = Math.max(frame.width, frame.height);
  const compact = short <= 500 || widePortraitPhone(viewWidth, viewHeight) || (short >= 740 && short <= 840 && long <= 900);
  const roomy = frame.width >= 414 && frame.height >= 900;
  document.documentElement.dataset.hudDensity = compact ? 'compact' : roomy ? 'roomy' : 'regular';
}

function resizeHandle(label: string): string {
  return `<button type="button" class="resize-handle" tabindex="-1" aria-label="${label}"></button>`;
}

function dragHandle(label: string): string {
  return `<button type="button" class="drag-handle" tabindex="-1" aria-label="${label}"><span class="grip" aria-hidden="true"></span></button>`;
}

function ensureResizeHandle(el: HTMLElement, label: string): void {
  if (el.querySelector('.resize-handle')) return;
  el.insertAdjacentHTML('beforeend', resizeHandle(label));
}

function ensureHudScale(el: HTMLElement): HTMLElement {
  const existing = el.querySelector<HTMLElement>(':scope > .hud-scale');
  if (existing) return existing;
  const scale = document.createElement('div');
  scale.className = 'hud-scale';
  for (const node of [...el.childNodes]) {
    if (node instanceof HTMLElement && (node.classList.contains('drag-handle') || node.classList.contains('resize-handle'))) continue;
    scale.appendChild(node);
  }
  const handle = el.querySelector(':scope > .resize-handle');
  if (handle) el.insertBefore(scale, handle);
  else el.appendChild(scale);
  return scale;
}

/**
 * Lay the window's contents out at their design size, then scale that canvas
 * so it fits the resized box. Growing and shrinking both stay proportional,
 * and nothing is clipped by the window edge.
 */
function fitHudScale(el: HTMLElement, id: HudId, tries = 0): void {
  const design = HUD_DESIGN[id];
  const scaleEl = ensureHudScale(el);
  if (id === 'log' || id === 'menu' || id === 'tracker' || REFLOW_HUD.has(id)) {
    scaleEl.style.transform = 'none';
    scaleEl.style.width = '100%';
    scaleEl.style.height = '100%';
    if (REFLOW_HUD.has(id)) {
      scaleReflowWindow(el, id);
      scheduleLabelFit();
    }
    if (id !== 'menu') return;
    const view = viewSize();
    const cardW = Math.min(360, Math.max(1, view.width - 16));
    const cardH = 380;
    const capW = (view.width - 8) / cardW;
    const capH = (view.height - 8) / cardH;
    const overlay = Math.max(0.15, Math.min(1, capW, capH));
    document.documentElement.style.setProperty('--menu-s', overlay.toFixed(4));
    return;
  }
  const innerW = el.clientWidth;
  const innerH = el.clientHeight;
  // The title screen hides the HUD, so the first measure can be 0. Leave the
  // contents filling the box until a real size exists, then scale to fit.
  if (innerW < 2 || innerH < 2) {
    scaleEl.style.transform = 'none';
    scaleEl.style.width = '100%';
    scaleEl.style.height = '100%';
    if (tries < 8) requestAnimationFrame(() => fitHudScale(el, id, tries + 1));
    return;
  }
  scaleEl.style.transform = 'none';
  scaleEl.style.width = `${design.w}px`;
  scaleEl.style.height = `${design.h}px`;
  const contentW = Math.max(design.w, scaleEl.scrollWidth);
  const contentH = Math.max(design.h, scaleEl.scrollHeight);
  if (contentW < 1 || contentH < 1) return;
  const s = Math.min(innerW / contentW, innerH / contentH);
  scaleEl.style.width = `${contentW}px`;
  scaleEl.style.height = `${contentH}px`;
  scaleEl.style.right = 'auto';
  scaleEl.style.bottom = 'auto';
  scaleEl.style.left = '0';
  scaleEl.style.top = '0';
  scaleEl.style.transformOrigin = '0 0';
  scaleEl.style.transform = `scale(${s})`;
  el.style.setProperty('--hud-s', s.toFixed(4));
}

function paintWidget(el: HTMLElement, box: HudBox, placed: boolean, sized: boolean): void {
  el.classList.add('is-fit');
  el.classList.toggle('is-placed', placed);
  el.classList.toggle('is-sized', sized);
  el.style.left = `${box.x}px`;
  el.style.top = `${box.y}px`;
  el.style.width = `${box.w}px`;
  el.style.height = `${box.h}px`;
  const id = el.dataset.hud;
  if (id && isHudId(id)) fitHudScale(el, id);
}

function clearWidget(el: HTMLElement): void {
  el.classList.remove('is-fit', 'is-placed', 'is-sized');
  el.style.left = '';
  el.style.top = '';
  el.style.width = '';
  el.style.height = '';
}

function hidden(el: HTMLElement): boolean {
  if (el.hidden) return true;
  if (getComputedStyle(el).display !== 'none') return false;
  // The title screen hides the map buttons. Place them anyway so the first
  // play frame does not leave that column on top of the nameplate.
  const gate = document.getElementById('gate');
  if (gate && !gate.hidden && el.dataset.hud === 'maps') return false;
  return true;
}

function viewSize(): { width: number; height: number } {
  return playSize();
}

/** Publish the dead-corner size, and outline it when `?exclusion=1` is set. */
function paintExclusionChrome(width: number, height: number, edge: HudInset): void {
  const zone = topRightExclusionZone(width, height, edge);
  const root = document.documentElement;
  root.style.setProperty('--exclusion-w', `${zone.w}px`);
  root.style.setProperty('--exclusion-h', `${zone.h}px`);
  const show = new URLSearchParams(window.location.search).has('exclusion');
  let mark = document.getElementById('exclusion-zone');
  if (!show) {
    mark?.remove();
    return;
  }
  if (!mark) {
    mark = document.createElement('div');
    mark.id = 'exclusion-zone';
    mark.setAttribute('aria-hidden', 'true');
    document.body.appendChild(mark);
  }
  mark.style.cssText = [
    'position:fixed',
    `left:${zone.x}px`,
    `top:${zone.y}px`,
    `width:${zone.w}px`,
    `height:${zone.h}px`,
    'box-sizing:border-box',
    'border:2px dashed #ff5a4a',
    'background:rgba(255,70,50,0.18)',
    'z-index:80',
    'pointer-events:none',
  ].join(';');
}

/** Park the first-walk tip in a free margin so it never covers actions, the minimap, or the log. */
function seatToast(viewWidth: number, viewHeight: number, inset: HudInset): void {
  const toast = document.getElementById('toast');
  if (!toast || toast.hidden) return;
  const blockers: HudBox[] = [];
  for (const el of document.querySelectorAll<HTMLElement>('[data-hud], #hud-lock, #minimap, .hud-failsafe')) {
    if (el.hidden || getComputedStyle(el).display === 'none') continue;
    const rect = el.getBoundingClientRect();
    if (rect.width < 8 || rect.height < 8) continue;
    blockers.push({ x: rect.x, y: rect.y, w: rect.width, h: rect.height });
  }
  const menu = document.querySelector<HTMLElement>('[data-hud="menu"]');
  const menuLeft = menu && !menu.hidden ? menu.getBoundingClientRect().left : viewWidth - inset.right - 8;
  const width = Math.min(220, Math.max(120, Math.min(viewWidth - inset.left - inset.right - 16, menuLeft - inset.left - 14)));
  toast.style.width = `${Math.round(width)}px`;
  toast.style.margin = '0';
  toast.style.height = 'auto';
  toast.style.maxHeight = 'none';
  toast.style.overflow = 'visible';
  const measured = Math.max(36, Math.ceil(toast.scrollHeight || 56));
  const shortPhone = viewHeight <= 700 || viewWidth <= 360;
  const capped = shortPhone ? 40 : Math.min(68, Math.max(44, measured));
  const left = inset.left + 8;
  const top = inset.top + 8;
  const right = viewWidth - inset.right - 8;
  const bottom = viewHeight - inset.bottom - 8;
  const tracker = document.querySelector<HTMLElement>('[data-hud="tracker"], #quest-tracker');
  const vitals = document.querySelector<HTMLElement>('[data-hud="vitals"]');
  const log = document.querySelector<HTMLElement>('[data-hud="log"]');
  const util = document.querySelector<HTMLElement>('[data-hud="util"]');
  const vitalsBottom = vitals && !vitals.hidden ? vitals.getBoundingClientRect().bottom : top;
  const trackerBox = tracker && !tracker.hidden ? tracker.getBoundingClientRect() : null;
  const belowTop = Math.max(vitalsBottom, trackerBox ? trackerBox.bottom : top) + 6;
  const underVitals = vitalsBottom + 6;
  const dockTop = Math.min(
    log && !log.hidden ? log.getBoundingClientRect().top : bottom,
    util && !util.hidden ? util.getBoundingClientRect().top : bottom,
  );
  const land = viewWidth > viewHeight;
  const tipW = land ? Math.min(176, width) : width;
  const place = (tipH: number): HudBox | null => {
    const candidates: HudBox[] = [
      { x: left, y: underVitals, w: tipW, h: tipH },
      { x: left, y: belowTop, w: tipW, h: tipH },
      trackerBox ? { x: Math.max(left, trackerBox.left), y: Math.max(top, trackerBox.bottom + 8), w: tipW, h: tipH } : null,
      trackerBox ? { x: Math.max(left, trackerBox.left), y: Math.max(top, Math.min(trackerBox.bottom + 8, viewHeight - tipH - 8)), w: Math.min(tipW, trackerBox.width), h: tipH } : null,
      trackerBox ? { x: Math.max(left, Math.min(trackerBox.right + 8, right - tipW)), y: Math.max(top, trackerBox.top), w: tipW, h: tipH } : null,
      { x: left, y: land ? top + 76 : top + 100, w: tipW, h: tipH },
      { x: left, y: Math.max(top, dockTop - tipH - 6), w: Math.min(tipW, Math.round(viewWidth * 0.46)), h: tipH },
      { x: left, y: top + 112, w: width, h: tipH },
      { x: Math.max(left, right - width), y: top + 108, w: width, h: tipH },
    ].filter((box): box is HudBox => box !== null);
    const room = roomScreenRect();
    const fits = (box: HudBox) =>
      box.x >= left - 1 && box.y >= top - 1 && box.x + box.w <= right + 1 && box.y + box.h <= bottom + 1
      && !blockers.some((other) => windowsOverlap(box, other))
      && !(room && windowsOverlap(box, room));
    const roomTop = room ? room.y : viewHeight;
    const fitting = candidates.filter(fits).sort((a, b) => {
      const aRoom = a.y + a.h > roomTop + 2 ? 1 : 0;
      const bRoom = b.y + b.h > roomTop + 2 ? 1 : 0;
      if (aRoom !== bRoom) return aRoom - bRoom;
      return a.y - b.y || a.x - b.x;
    });
    if (fitting[0]) return fitting[0];
    const bands = [top, Math.max(top, dockTop - tipH - 6), Math.round(viewHeight * 0.28)];
    for (const startY of bands) {
      for (let y = startY; y + tipH <= bottom; y += 8) {
        for (let x = left; x + tipW <= right; x += 8) {
          const box = { x, y, w: tipW, h: tipH };
          if (fits(box)) return box;
        }
        if (startY !== top && y > startY + 48) break;
      }
    }
    return null;
  };
  const fullH = Math.min(measured, Math.max(36, bottom - top));
  const cappedH = Math.min(capped, land ? 56 : 64);
  const box = place(fullH) ?? place(cappedH) ?? { x: left, y: Math.max(top + 8, vitalsBottom + 6), w: tipW, h: cappedH };
  toast.style.left = `${Math.round(box.x)}px`;
  toast.style.top = `${Math.round(box.y)}px`;
  toast.style.right = 'auto';
  toast.style.bottom = 'auto';
  toast.style.width = `${Math.round(box.w)}px`;
  toast.style.maxHeight = `${Math.round(Math.max(box.h, box.h >= measured ? measured : box.h))}px`;
  toast.style.overflow = measured > box.h + 1 ? 'hidden' : 'visible';
  toast.style.transform = 'none';
  separateToastFromTracker(toast, top, bottom);
  const room = roomScreenRect();
  const placed = toast.getBoundingClientRect();
  if (room && windowsOverlap({ x: placed.left, y: placed.top, w: placed.width, h: placed.height }, room)) {
    const lifted = room.y - placed.height - 6;
    if (lifted >= Math.max(top, vitalsBottom + 6)) toast.style.top = `${Math.round(lifted)}px`;
  }
}

function separateToastFromTracker(toast: HTMLElement, top: number, bottom: number): void {
  const trackerNow = document.querySelector<HTMLElement>('[data-hud="tracker"]');
  if (!trackerNow || trackerNow.hidden) return;
  const tip = toast.getBoundingClientRect();
  const quest = trackerNow.getBoundingClientRect();
  const sharesX = tip.left < quest.right - 1 && tip.right > quest.left + 1;
  const closeY = tip.top < quest.bottom + 8 && tip.bottom > quest.top - 8;
  if (!sharesX || !closeY) return;
  const above = quest.top - tip.height - 8;
  const vitalsNow = document.querySelector<HTMLElement>('[data-hud="vitals"]');
  const floor = vitalsNow && !vitalsNow.hidden ? vitalsNow.getBoundingClientRect().bottom + 6 : top;
  if (above >= floor) toast.style.top = `${Math.round(above)}px`;
  else if (quest.bottom + 8 + tip.height <= bottom + 1) toast.style.top = `${Math.round(quest.bottom + 8)}px`;
  else trackerNow.style.top = `${Math.round(tip.bottom + 8)}px`;
}

function hitsRect(box: HudBox, rect: DOMRect): boolean {
  return box.x < rect.right && box.x + box.w > rect.left && box.y < rect.bottom && box.y + box.h > rect.top;
}

const MINIMAP_LIMITS: HudLimits = { minW: 32, minH: 32, maxW: 96, maxH: 96, square: true };

function minimapSize(viewWidth: number): number {
  return viewWidth <= 400 ? 40 : 56;
}

function savedMinimapSpot(file: HudLayoutFile, width: number, height: number): HudSpot | undefined {
  const bucket = layoutBucket(width, height);
  const raw = file.minimap?.[bucket];
  if (!raw) return undefined;
  return scaledChromeSpot(file, raw, width, height);
}

/** Keep the round minimap in the bottom margin, clear of the pad and the action buttons. */
function seatMinimap(file: HudLayoutFile): void {
  const minimap = document.getElementById('minimap');
  const pad = document.querySelector<HTMLElement>('[data-hud="pad"]');
  if (!minimap || !pad || getComputedStyle(minimap).display === 'none') return;
  const { width, height } = viewSize();
  const size = minimapSize(width);
  minimap.style.width = `${size}px`;
  minimap.style.height = `${size}px`;
  const edge = insets();
  const placed = savedMinimapSpot(file, width, height);
  const unlocked = document.documentElement.dataset.hudLock === '0';
  if (placed) {
    const box = clampHudBox({ x: placed.x, y: placed.y, w: placed.w ?? size, h: placed.h ?? size }, MINIMAP_LIMITS, width, height, edge);
    minimap.style.left = `${box.x}px`;
    minimap.style.top = `${box.y}px`;
    minimap.style.right = 'auto';
    minimap.style.bottom = 'auto';
    minimap.style.width = `${box.w}px`;
    minimap.style.height = `${box.h}px`;
    return;
  }
  const gap = 6;
  const viewW = width - edge.right;
  const viewH = height - edge.bottom;
  const blockers = [...document.querySelectorAll<HTMLElement>('[data-hud="util"], [data-hud="log"], [data-hud="hotbar-a"], [data-hud="hotbar-b"], [data-hud="maps"], #toast')]
    .filter((el) => !el.hidden && getComputedStyle(el).display !== 'none')
    .map((el) => el.getBoundingClientRect());
  const padBox = pad.getBoundingClientRect();
  const sitNow = document.querySelector<HTMLElement>('[data-hud="sit"]');
  const sitBox = sitNow && !sitNow.hidden ? sitNow.getBoundingClientRect() : null;
  const fits = (box: HudBox) =>
    box.x >= 4 && box.y >= 4 && box.x + box.w <= viewW - 4 && box.y + box.h <= viewH - 4
    && !hitsRect(box, padBox)
    && !(sitBoxNow && hitsRect(box, sitBoxNow))
    && !blockers.some((other) => hitsRect(box, other));
  const sitSpot = hudSpotFor(file, 'sit', width, height);
  const keepSit = unlocked || Boolean(sitSpot);
  if (!keepSit && sitNow && sitBox && sitBox.left < padBox.right + size + gap * 2) {
    const hotLeft = Math.min(viewW, ...blockers.filter((rect) => rect.bottom > viewH - padBox.height - 24).map((rect) => rect.left));
    if (padBox.right + gap + size + gap >= hotLeft) {
      const utilBox = blockers.find((rect) => rect.top < padBox.top && rect.left <= padBox.left + 4);
      const seats = [
        { x: (utilBox?.right ?? padBox.right) + gap, y: Math.max(8, padBox.top - sitBox.height - gap) },
        { x: padBox.right + gap, y: Math.max(8, padBox.top - sitBox.height - gap) },
        { x: Math.min(viewW - sitBox.width - 8, hotLeft + gap), y: viewH - sitBox.height - 8 },
      ];
      const clear = seats.find((seat) => {
        const box = { x: seat.x, y: seat.y, w: sitBox.width, h: sitBox.height };
        if (box.x < 4 || box.x + box.w > viewW - 4 || box.y < 4) return false;
        if (hitsRect(box, padBox)) return false;
        return !blockers.some((other) => hitsRect(box, other));
      });
      if (clear) {
        sitNow.style.left = `${Math.round(clear.x)}px`;
        sitNow.style.top = `${Math.round(clear.y)}px`;
      }
    }
  }
  const sitBoxNow = sitNow && !sitNow.hidden ? sitNow.getBoundingClientRect() : null;
  const beside = sitBoxNow && sitBoxNow.left >= padBox.right - 2 ? sitBoxNow.right : padBox.right;
  const spots: HudBox[] = [
    { x: beside + gap, y: viewH - size - 8, w: size, h: size },
    { x: padBox.right + gap, y: viewH - size - 8, w: size, h: size },
    { x: beside + gap, y: Math.max(8, (sitBox?.top ?? padBox.top) - size - gap), w: size, h: size },
    { x: padBox.right + gap, y: Math.max(8, padBox.top - size - gap), w: size, h: size },
    { x: 8, y: viewH - size - 8, w: size, h: size },
    { x: padBox.left, y: Math.max(8, padBox.top - size - gap), w: size, h: size },
    { x: padBox.right + gap, y: Math.max(8, padBox.bottom - size), w: size, h: size },
  ];
  let chosen = spots.find(fits) ?? null;
  if (!chosen && spots[1] && hitsRect(spots[1], padBox)) {
    const nextLeft = spots[1].x + size + gap;
    const hotLeft = Math.min(viewW, ...blockers.filter((rect) => rect.bottom > viewH - padBox.height - 24).map((rect) => rect.left));
    if (fits({ ...spots[1], x: spots[1].x }) === false && nextLeft + padBox.width + 4 < hotLeft) {
      const shifted = { x: nextLeft, y: padBox.top, w: padBox.width, h: padBox.height };
      if (!blockers.some((other) => hitsRect(shifted, other))) {
        pad.style.left = `${Math.round(nextLeft)}px`;
        chosen = spots[1];
      }
    }
  }
  if (!chosen) {
    const low = Math.max(8, viewH - size - 96);
    for (let y = viewH - size - 8; y >= low && !chosen; y -= 8) {
      for (let x = 8; x + size <= viewW - 8; x += 8) {
        const spot = { x, y, w: size, h: size };
        if (fits(spot)) {
          chosen = spot;
          break;
        }
      }
    }
  }
  if (!chosen) {
    for (let y = viewH - size - 8; y >= 8 && !chosen; y -= 8) {
      for (let x = 8; x + size <= viewW - 8; x += 8) {
        const spot = { x, y, w: size, h: size };
        if (fits(spot)) {
          chosen = spot;
          break;
        }
      }
    }
  }
  const box = chosen ?? { x: Math.round(padBox.right + gap), y: Math.round(viewH - size - 8), w: size, h: size };
  if (!chosen && blockers.some((other) => hitsRect(box, other))) {
    box.x = Math.round(Math.max(8, padBox.left));
    box.y = Math.round(Math.max(8, padBox.top - size - gap));
  }
  minimap.style.left = `${Math.round(box.x)}px`;
  minimap.style.top = `${Math.round(box.y)}px`;
  minimap.style.bottom = 'auto';
  if (box.y < viewH - size - 16) {
    const lowY = viewH - size - 8;
    for (let x = 8; x + size <= viewW - 8; x += 8) {
      const low = { x, y: lowY, w: size, h: size };
      const sitNowBox = sitNow && !sitNow.hidden ? sitNow.getBoundingClientRect() : null;
      if (low.x >= 4 && !hitsRect(low, pad.getBoundingClientRect()) && !(sitNowBox && hitsRect(low, sitNowBox)) && !blockers.some((other) => hitsRect(low, other))) {
        minimap.style.left = `${Math.round(low.x)}px`;
        minimap.style.top = `${Math.round(low.y)}px`;
        break;
      }
    }
  }
  const padNow = pad.getBoundingClientRect();
  const sit = document.querySelector<HTMLElement>('[data-hud="sit"]');
  if (!keepSit && sit && !sit.hidden) {
    const sitBox = sit.getBoundingClientRect();
    const mapBox = minimap.getBoundingClientRect();
    const padHit = sitBox.left < padNow.right && sitBox.right > padNow.left && sitBox.top < padNow.bottom && sitBox.bottom > padNow.top;
    const mapHit = sitBox.left < mapBox.right && sitBox.right > mapBox.left && sitBox.top < mapBox.bottom && sitBox.bottom > mapBox.top;
    if (padHit || mapHit) {
      const obstacles = [...document.querySelectorAll<HTMLElement>('[data-hud="hotbar-a"], [data-hud="hotbar-b"], [data-hud="util"], [data-hud="log"], #toast')]
        .filter((el) => !el.hidden && getComputedStyle(el).display !== 'none')
        .map((el) => el.getBoundingClientRect());
      const seats = [
        { x: Math.max(padNow.right, mapBox.right) + gap, y: viewH - sitBox.height - 8 },
        { x: padNow.right + gap, y: Math.max(8, padNow.top - sitBox.height - gap) },
        { x: mapBox.right + gap, y: Math.max(8, mapBox.top - sitBox.height - gap) },
        { x: Math.max(8, padNow.left), y: Math.max(8, padNow.top - sitBox.height - gap) },
      ];
      const clear = seats.find((seat) => {
        const box = { x: seat.x, y: seat.y, w: sitBox.width, h: sitBox.height };
        if (box.x < 4 || box.y < 4 || box.x + box.w > viewW - 4 || box.y + box.h > viewH - 4) return false;
        if (hitsRect(box, padNow) || hitsRect(box, mapBox)) return false;
        return !obstacles.some((other) => hitsRect(box, other));
      });
      if (clear && clear.y >= viewH - 120) {
        sit.style.left = `${Math.round(clear.x)}px`;
        sit.style.top = `${Math.round(clear.y)}px`;
      } else {
        for (let y = viewH - sitBox.height - 8; y >= 8; y -= 8) {
          let placed = false;
          for (let x = 8; x + sitBox.width <= viewW - 8; x += 8) {
            const seat = { x, y, w: sitBox.width, h: sitBox.height };
            if (hitsRect(seat, padNow) || hitsRect(seat, mapBox)) continue;
            if (obstacles.some((other) => hitsRect(seat, other))) continue;
            sit.style.left = `${Math.round(x)}px`;
            sit.style.top = `${Math.round(y)}px`;
            placed = true;
            break;
          }
          if (placed) break;
        }
      }
    }
  }
  const sitEnd = document.querySelector<HTMLElement>('[data-hud="sit"]');
  if (!keepSit && sitEnd && !sitEnd.hidden && sitEnd.getBoundingClientRect().top < viewH - 120) {
    const sitBox = sitEnd.getBoundingClientRect();
    const padNow = pad.getBoundingClientRect();
    const mapBox = minimap.getBoundingClientRect();
    const obstacles = [...document.querySelectorAll<HTMLElement>('[data-hud="hotbar-a"], [data-hud="hotbar-b"], [data-hud="util"], [data-hud="log"], #toast')]
      .filter((el) => !el.hidden && getComputedStyle(el).display !== 'none')
      .map((el) => el.getBoundingClientRect());
    for (let y = viewH - sitBox.height - 8; y >= viewH - 120; y -= 8) {
      let placed = false;
      for (let x = 8; x + sitBox.width <= viewW - 8; x += 8) {
        const seat = { x, y, w: sitBox.width, h: sitBox.height };
        if (hitsRect(seat, padNow) || hitsRect(seat, mapBox)) continue;
        if (obstacles.some((other) => hitsRect(seat, other))) continue;
        sitEnd.style.left = `${Math.round(x)}px`;
        sitEnd.style.top = `${Math.round(y)}px`;
        placed = true;
        break;
      }
      if (placed) break;
    }
  }
}

type ViewDump = {
  zoom: number;
  scrollX: number;
  scrollY: number;
  camW: number;
  camH: number;
  mapW: number;
  mapH: number;
};

function roomScreenRect(): HudBox | null {
  const view = (window as unknown as { __VIEW__?: () => ViewDump }).__VIEW__?.();
  if (!view || !(view.zoom > 0) || view.mapW > 24 * 16 || view.mapH > 24 * 16) return null;
  const screenOf = (world: number, scroll: number, cam: number) => {
    const display = cam / view.zoom;
    const origin = scroll + cam / 2 - display / 2;
    return (world - origin) * view.zoom;
  };
  const left = screenOf(0, view.scrollX, view.camW);
  const top = screenOf(0, view.scrollY, view.camH);
  const right = screenOf(view.mapW, view.scrollX, view.camW);
  const bottom = screenOf(view.mapH, view.scrollY, view.camH);
  if (!(right > left + 8) || !(bottom > top + 8)) return null;
  return { x: left, y: top, w: right - left, h: bottom - top };
}

function boxHitsRoom(box: HudBox, room: HudBox): boolean {
  return box.x < room.x + room.w - 2 && box.x + box.w > room.x + 2 && box.y < room.y + room.h - 2 && box.y + box.h > room.y + 2;
}

function mobileRoomRim(width: number, height: number): boolean {
  const short = Math.min(width, height);
  const long = Math.max(width, height);
  return short <= 500 || widePortraitPhone(width, height) || (short >= 740 && short <= 840 && long <= 900);
}

/** Slide a default window into the rim around a letterboxed interior room. */
function seatClearOfRoom(file: HudLayoutFile, width: number, height: number): void {
  if (!mobileRoomRim(width, height)) return;
  const room = roomScreenRect();
  if (!room) return;
  const nodes = [...document.querySelectorAll<HTMLElement>('[data-hud], #toast, #minimap, #hud-lock')];
  const blockers = (self: HTMLElement): HudBox[] =>
    nodes.flatMap((el) => {
      if (el === self || el.hidden || getComputedStyle(el).display === 'none') return [];
      const rect = el.getBoundingClientRect();
      if (rect.width < 8 || rect.height < 8) return [];
      return [{ x: rect.x, y: rect.y, w: rect.width, h: rect.height }];
    });
  for (const el of nodes) {
    if (el.id === 'hud-lock' || el.hidden || getComputedStyle(el).display === 'none') continue;
    if (el.id === 'minimap' && savedMinimapSpot(file, width, height)) continue;
    const id = el.dataset.hud;
    if (id && isHudId(id) && hudSpotFor(file, id, width, height)) continue;
    const rect = el.getBoundingClientRect();
    if (rect.width < 8 || rect.height < 8) continue;
    const current = { x: rect.x, y: rect.y, w: rect.width, h: rect.height };
    if (!boxHitsRoom(current, room)) continue;
    const others = blockers(el);
    const fits = (box: HudBox) =>
      box.x >= 0 && box.y >= 0 && box.x + box.w <= width + 1 && box.y + box.h <= height + 1
      && !boxHitsRoom(box, room)
      && !others.some((other) => windowsOverlap(box, other));
    let chosen: HudBox | null = null;
    let best = Infinity;
    for (let y = 4; y + current.h <= height - 4; y += 6) {
      for (let x = 4; x + current.w <= width - 4; x += 6) {
        const box = { x, y, w: current.w, h: current.h };
        if (!fits(box)) continue;
        const dist = Math.abs(box.x - current.x) + Math.abs(box.y - current.y);
        if (dist < best) {
          best = dist;
          chosen = box;
        }
      }
    }
    if (!chosen && current.h > 40) {
      for (let h = current.h - 4; h >= 36 && !chosen; h -= 4) {
        const slim = { ...current, h };
        for (let y = 4; y + slim.h <= height - 4 && !chosen; y += 6) {
          for (let x = 4; x + slim.w <= width - 4; x += 6) {
            const box = { x, y, w: slim.w, h: slim.h };
            if (!fits(box)) continue;
            chosen = box;
          }
        }
      }
      if (chosen) {
        el.style.height = `${Math.round(chosen.h)}px`;
        el.style.maxHeight = `${Math.round(chosen.h)}px`;
      }
    }
    if (!chosen && el.id === 'toast' && current.h > 36) {
      const slim = { ...current, h: 36, w: Math.min(current.w, width - 16) };
      for (let y = 4; y + slim.h <= height - 4 && !chosen; y += 6) {
        for (let x = 4; x + slim.w <= width - 4; x += 6) {
          const box = { x, y, w: slim.w, h: slim.h };
          if (!fits(box)) continue;
          chosen = box;
          break;
        }
      }
      if (chosen) el.style.height = `${Math.round(chosen.h)}px`;
    }
    if (!chosen) continue;
    el.style.left = `${Math.round(chosen.x)}px`;
    el.style.top = `${Math.round(chosen.y)}px`;
    el.style.right = 'auto';
    el.style.bottom = 'auto';
    if (el.id === 'toast') el.style.maxHeight = `${Math.round(chosen.h)}px`;
  }
}

function scaledChromeSpot(file: HudLayoutFile, spot: HudSpot, width: number, height: number): HudSpot {
  const bucket = layoutBucket(width, height);
  const saved = file.bucketViews?.[bucket];
  if (saved) return scaleSpot(spot, saved.w, saved.h, width, height);
  const spots = file.buckets?.[bucket] ?? (phoneBucket(bucket) ? file[bucketMode(bucket)] : undefined);
  return scaleUnscopedSpot(spot, spots, width, height);
}

function paintLockWidget(file: HudLayoutFile, width: number, height: number, edge: HudInset): void {
  const el = document.querySelector<HTMLElement>('.hud-failsafe');
  if (!el) return;
  const bucket = layoutBucket(width, height);
  const raw = file.lock?.[bucket];
  const saved = raw ? scaledChromeSpot(file, raw, width, height) : undefined;
  const box = saved
    ? clampHudBox({ x: saved.x, y: saved.y, w: saved.w ?? 76, h: saved.h ?? 100 }, LOCK_LIMITS, width, height, edge)
    : defaultLockBox(width, height, edge);
  el.classList.add('is-placed');
  el.style.left = `${box.x}px`;
  el.style.top = `${box.y}px`;
  el.style.width = `${box.w}px`;
  el.style.height = `${box.h}px`;
}

function applyFile(file: HudLayoutFile): void {
  paintLock(file.locked);
  const { width, height } = viewSize();
  paintDensity(width, height);
  const current = mode();
  const style = fit();
  const edge = insets();
  const shown: HudBox[] = [];
  let trackerEl: HTMLElement | null = null;
  for (const el of widgets()) {
    const id = el.dataset.hud;
    if (!id || !isHudId(id)) continue;
    ensureResizeHandle(el, RESIZE_LABEL[id]);
    if (hidden(el)) continue;
    if (id === 'tracker') {
      trackerEl = el;
      continue;
    }
    const spot = hudSpotFor(file, id, width, height);
    const box = resolveHudBox(id, spot, current, width, height, edge, style);
    paintWidget(el, box, Boolean(spot), Boolean(spot?.w || spot?.h));
    shown.push(box);
  }
  if (trackerEl) {
    const spot = hudSpotFor(file, 'tracker', width, height);
    const laid = defaultHudBox('tracker', current, width, height, edge, style);
    const targetHidden = document.getElementById('target-box')?.hidden === true;
    const reseat = !spot && (shown.some((other) => windowsOverlap(laid, other)) || (targetHidden && height >= width));
    const box = spot
      ? resolveHudBox('tracker', spot, current, width, height, edge, style)
      : reseat
        ? placeTracker(shown, edge.left, edge.top, width - edge.right, height - edge.bottom)
        : laid;
    paintWidget(trackerEl, box, Boolean(spot), Boolean(spot?.w || spot?.h));
  }
  paintLockWidget(file, width, height, edge);
  seatToast(width, height, edge);
  seatMinimap(file);
  seatClearOfRoom(file, width, height);
  for (const sheet of document.querySelectorAll<HTMLElement>('[data-sheet]')) {
    const kind = sheet.dataset.sheet;
    if (!kind || !isSheetId(kind)) continue;
    paintSheet(sheet, kind, file, width, height, edge);
  }
  paintExclusionChrome(width, height, edge);
}

function paintSheet(sheet: HTMLElement, kind: SheetId, file: HudLayoutFile, width: number, height: number, edge: HudInset): void {
  if (kind !== 'character' && kind !== 'bags') ensureResizeHandle(sheet, 'Resize window');
  if (!sheet.querySelector('.drag-handle')) {
    sheet.insertAdjacentHTML('afterbegin', dragHandle('Move window'));
  }
  const saved = sheetSpotFor(file, kind, width, height);
  const box = resolveSheetBox(kind, saved, width, height, edge);
  sheet.classList.add('is-fit');
  sheet.classList.toggle('is-sized', Boolean(saved));
  sheet.classList.toggle('is-placed', saved?.x !== undefined && saved?.y !== undefined);
  sheet.style.position = 'fixed';
  sheet.style.left = `${box.x}px`;
  sheet.style.top = `${box.y}px`;
  sheet.style.width = `${box.w}px`;
  sheet.style.maxHeight = 'none';
  if (kind === 'bags') fitBagsWindow(sheet, box.h);
  else sheet.style.height = `${box.h}px`;
  const painted = sheet.getBoundingClientRect();
  const floor = height - finiteInset(edge.bottom);
  if (painted.bottom > floor + 0.5) {
    const shift = painted.bottom - floor;
    const top = Math.max(finiteInset(edge.top), painted.top - shift);
    sheet.style.top = `${Math.round(top)}px`;
    const next = sheet.getBoundingClientRect();
    if (next.bottom > floor + 0.5) sheet.style.height = `${Math.max(32, Math.round(floor - next.top))}px`;
  }
}

/** The bag grid only draws the rows on this page. The window hugs that grid, including when a pager sits in the header. */
function fitBagsWindow(sheet: HTMLElement, fallback: number): void {
  const body = sheet.querySelector<HTMLElement>('.sheet-body');
  if (body) {
    body.style.flex = 'none';
    body.style.height = 'auto';
  }
  sheet.style.height = 'auto';
  const measured = Math.ceil(sheet.getBoundingClientRect().height);
  const height = measured >= 80 ? measured : fallback;
  sheet.style.height = `${height}px`;
  const overflow = Math.max(0, sheet.scrollHeight - sheet.clientHeight, body ? body.scrollHeight - body.clientHeight : 0);
  if (overflow > 0) sheet.style.height = `${height + overflow}px`;
}

type Gesture = {
  kind: 'move' | 'resize';
  id: string;
  sheet: boolean;
  pointer: number;
  x: number;
  y: number;
  originX: number;
  originY: number;
  w: number;
  h: number;
  moved: boolean;
  grip: boolean;
};

export function bindHudLayout(): HudLayoutCtl {
  let file = store();
  let gesture: Gesture | null = null;
  let frame = 0;
  let pending: { x: number; y: number } | null = null;
  let lastGrip: { id: string; time: number } | null = null;

  const refresh = () => {
    file = store();
    applyFile(file);
  };

  const liveBox = (current: Gesture, clientX: number, clientY: number): HudBox => {
    const { width, height } = viewSize();
    const edge = insets();
    if (current.kind === 'resize') {
      const limits = current.sheet && isSheetId(current.id) ? sheetLimits(current.id) : isHudId(current.id) ? HUD_LIMITS[current.id] : HUD_LIMITS.log;
      const resized = resizeHudBox(
        { x: current.originX, y: current.originY, w: current.w, h: current.h },
        clientX - current.x,
        clientY - current.y,
        limits,
        width,
        height,
        edge,
      );
      if (current.sheet && isSheetId(current.id)) return seatSheet(resized, current.id, width, height, edge);
      return resized;
    }
    const point = {
      x: current.originX + clientX - current.x,
      y: current.originY + clientY - current.y,
      w: current.w,
      h: current.h,
    };
    const snapped = snapHudBox(point, neighborBoxes(current.id), width, height);
    if (current.id === 'lock') return clampHudBox(snapped, LOCK_LIMITS, width, height, edge);
    if (current.id === 'minimap') return clampHudBox(snapped, MINIMAP_LIMITS, width, height, edge);
    if (current.sheet && isSheetId(current.id)) return clampSheetMove(current.id, snapped, width, height, edge);
    const clamped = clampHudPoint(snapped.x, snapped.y, snapped.w, snapped.h, width, height, edge);
    return { ...clamped, w: snapped.w, h: snapped.h };
  };

  const neighborBoxes = (selfId: string): HudBox[] => {
    const boxes: HudBox[] = [];
    const nodes = [...widgets(), ...document.querySelectorAll<HTMLElement>('.hud-failsafe')];
    for (const el of nodes) {
      if (el.dataset.hud === selfId) continue;
      if (selfId === 'lock' && el.classList.contains('hud-failsafe')) continue;
      if (hidden(el)) continue;
      const rect = el.getBoundingClientRect();
      if (rect.width < 8 || rect.height < 8) continue;
      boxes.push({ x: rect.left, y: rect.top, w: rect.width, h: rect.height });
    }
    return boxes;
  };

  const paintGesture = (current: Gesture, clientX: number, clientY: number) => {
    const box = liveBox(current, clientX, clientY);
    if (current.sheet) {
      const sheet = document.querySelector<HTMLElement>(`[data-sheet="${current.id}"]`);
      if (!sheet) return;
      sheet.classList.add('is-sized', 'is-placed');
      sheet.style.position = 'fixed';
      sheet.style.left = `${box.x}px`;
      sheet.style.top = `${box.y}px`;
      sheet.style.width = `${box.w}px`;
      sheet.style.height = `${box.h}px`;
      return;
    }
    if (current.id === 'lock') {
      const lock = document.querySelector<HTMLElement>('.hud-failsafe');
      if (!lock) return;
      lock.classList.add('is-placed');
      lock.style.left = `${box.x}px`;
      lock.style.top = `${box.y}px`;
      lock.style.width = `${box.w}px`;
      lock.style.height = `${box.h}px`;
      return;
    }
    if (current.id === 'minimap') {
      const minimap = document.getElementById('minimap');
      if (!minimap) return;
      minimap.style.left = `${box.x}px`;
      minimap.style.top = `${box.y}px`;
      minimap.style.right = 'auto';
      minimap.style.bottom = 'auto';
      minimap.style.width = `${box.w}px`;
      minimap.style.height = `${box.h}px`;
      return;
    }
    const widget = widgets().find((el) => el.dataset.hud === current.id);
    if (!widget) return;
    const { width, height } = viewSize();
    const saved = isHudId(current.id) ? hudSpotFor(file, current.id, width, height) : undefined;
    paintWidget(widget, box, true, current.kind === 'resize' || Boolean(saved?.w));
  };

  const commit = (current: Gesture, clientX: number, clientY: number) => {
    const box = liveBox(current, clientX, clientY);
    const next = store();
    const { width, height } = viewSize();
    const bucket = layoutBucket(width, height);
    if (current.id === 'lock') {
      next.lock = { ...next.lock, [bucket]: { x: box.x, y: box.y, w: box.w, h: box.h } };
      next.bucketViews = { ...next.bucketViews, [bucket]: { w: width, h: height } };
    } else if (current.id === 'minimap') {
      next.minimap = { ...next.minimap, [bucket]: { x: box.x, y: box.y, w: box.w, h: box.h } };
      next.bucketViews = { ...next.bucketViews, [bucket]: { w: width, h: height } };
    } else if (current.sheet && isSheetId(current.id)) {
      const prev = sheetSpotFor(next, current.id, width, height);
      next.sheetBuckets = {
        ...next.sheetBuckets,
        [bucket]: {
          ...next.sheetBuckets?.[bucket],
          [current.id]: { x: box.x, y: box.y, w: box.w, h: box.h, ...(prev ? {} : {}) },
        },
      };
    } else if (isHudId(current.id)) {
      const prev = hudSpotFor(next, current.id, width, height);
      const spot: HudSpot = { x: box.x, y: box.y };
      if (current.kind === 'resize') {
        spot.w = box.w;
        spot.h = box.h;
      } else {
        if (prev?.w) spot.w = prev.w;
        if (prev?.h) spot.h = prev.h;
      }
      next.buckets = { ...next.buckets, [bucket]: { ...next.buckets?.[bucket], [current.id]: spot } };
      next.bucketViews = { ...next.bucketViews, [bucket]: { w: width, h: height } };
    }
    file = next;
    persist(next);
    applyFile(next);
  };

  document.addEventListener(
    'pointerdown',
    (event) => {
      if (event.button !== 0 || gesture) return;
      const target = event.target as HTMLElement | null;
      if (!target) return;
      const minimapHost = target.closest<HTMLElement>('#minimap');
      if (minimapHost && !file.locked && getComputedStyle(minimapHost).display !== 'none') {
        event.preventDefault();
        event.stopPropagation();
        const rect = minimapHost.getBoundingClientRect();
        gesture = {
          kind: 'move',
          id: 'minimap',
          sheet: false,
          pointer: event.pointerId,
          x: event.clientX,
          y: event.clientY,
          originX: rect.left,
          originY: rect.top,
          w: rect.width,
          h: rect.height,
          moved: false,
          grip: false,
        };
        minimapHost.setPointerCapture(event.pointerId);
        return;
      }
      const lockHost = target.closest<HTMLElement>('.hud-failsafe');
      if (lockHost && target.closest('.drag-handle') && !file.locked) {
        event.preventDefault();
        event.stopPropagation();
        const rect = lockHost.getBoundingClientRect();
        gesture = {
          kind: 'move',
          id: 'lock',
          sheet: false,
          pointer: event.pointerId,
          x: event.clientX,
          y: event.clientY,
          originX: rect.left,
          originY: rect.top,
          w: rect.width,
          h: rect.height,
          moved: false,
          grip: false,
        };
        lockHost.setPointerCapture(event.pointerId);
        return;
      }
      const handle = target.closest<HTMLElement>('.resize-handle, .drag-handle');
      const host = target.closest<HTMLElement>('[data-hud], [data-sheet]');
      if (!host) return;
      const resizing = Boolean(target.closest('.resize-handle'));
      const sheet = Boolean(host.dataset.sheet);
      const gearId = host.dataset.sheet;
      const gearGrip = sheet && !resizing && (gearId === 'character' || gearId === 'bags') && Boolean(target.closest('.drag-handle'));
      if (resizing && (gearId === 'character' || gearId === 'bags')) return;
      if (sheet && !handle) return;
      if (file.locked && !gearGrip) return;
      if (!resizing && target.closest('.resize-handle')) return;
      const id = sheet ? host.dataset.sheet : host.dataset.hud;
      if (!id || (sheet ? !isSheetId(id) : !isHudId(id))) return;
      event.preventDefault();
      event.stopPropagation();
      const rect = host.getBoundingClientRect();
      gesture = {
        kind: resizing ? 'resize' : 'move',
        id,
        sheet,
        pointer: event.pointerId,
        x: event.clientX,
        y: event.clientY,
        originX: rect.left,
        originY: rect.top,
        w: rect.width,
        h: rect.height,
        moved: false,
        grip: gearGrip,
      };
      host.setPointerCapture(event.pointerId);
    },
    true,
  );

  const flush = () => {
    frame = 0;
    if (!gesture || !pending) return;
    paintGesture(gesture, pending.x, pending.y);
  };

  document.addEventListener('pointermove', (event) => {
    if (!gesture || event.pointerId !== gesture.pointer) return;
    if (Math.hypot(event.clientX - gesture.x, event.clientY - gesture.y) < 3) return;
    gesture.moved = true;
    pending = { x: event.clientX, y: event.clientY };
    if (!frame) frame = requestAnimationFrame(flush);
  });

  const endGesture = (event: PointerEvent) => {
    if (!gesture || event.pointerId !== gesture.pointer) return;
    const current = gesture;
    gesture = null;
    pending = null;
    if (frame) cancelAnimationFrame(frame);
    frame = 0;
    if (!current.moved && current.grip && (current.id === 'character' || current.id === 'bags') && isSheetId(current.id)) {
      const now = performance.now();
      if (lastGrip && lastGrip.id === current.id && now - lastGrip.time < 400) {
        lastGrip = null;
        const next = store();
        delete next.sheets[current.id];
        const { width, height } = viewSize();
        const bucket = layoutBucket(width, height);
        const sheetBucket = next.sheetBuckets?.[bucket];
        if (sheetBucket && isSheetId(current.id)) delete sheetBucket[current.id];
        file = next;
        persist(next);
        applyFile(next);
        return;
      }
      lastGrip = { id: current.id, time: now };
      return;
    }
    if (!current.moved) return;
    lastGrip = null;
    commit(current, event.clientX, event.clientY);
  };
  document.addEventListener('pointerup', endGesture);
  document.addEventListener('pointercancel', endGesture);

  const onResize = () => {
    if (gesture) return;
    // Clamped spots are painted only. Writing them back used to erase the layout
    // for the size the player is about to return to.
    file = store();
    applyFile(file);
  };
  window.addEventListener('resize', onResize);
  window.addEventListener('orientationchange', onResize);
  window.addEventListener('aldmoor-view', onResize);
  window.visualViewport?.addEventListener('resize', onResize);

  applyFile(file);
  // The safe area can still be 0 on the first pass and settle a frame later,
  // without a resize. Read it again so the menu is not left under the status bar.
  requestAnimationFrame(() => {
    requestAnimationFrame(() => {
      if (!gesture) applyFile(store());
    });
  });
  // Entering the world hides the title screen and reveals the map buttons.
  // That does not fire resize, so lay the HUD out again on the first play frame.
  const gate = document.getElementById('gate');
  if (gate) {
    const syncPlayLayout = () => {
      if (gate.hidden && !gesture) applyFile(store());
    };
    const observer = new MutationObserver(syncPlayLayout);
    observer.observe(gate, { attributes: true, attributeFilter: ['hidden'] });
    syncPlayLayout();
  }
  return {
    isLocked: () => store().locked,
    setLocked: (locked: boolean) => {
      const next = store();
      next.locked = locked;
      file = next;
      persist(next);
      paintLock(locked);
    },
    reset: () => {
      file = resetHudLayout(store());
      persist(file);
      applyFile(file);
    },
    refresh,
    gearWindows: () => store().windows,
    setGearWindows: (windows: GearWindow[]) => {
      const next = store();
      next.windows = readWindows(windows);
      file = next;
      persist(next);
    },
    bagPage: () => store().bagPage,
    setBagPage: (page: number) => {
      const next = store();
      next.bagPage = readPage(page);
      file = next;
      persist(next);
    },
    sheetBox: (kind: SheetId) => {
      const { width, height } = viewSize();
      return resolveSheetBox(kind, file.sheets[kind], width, height, insets());
    },
    mountSheet: (sheet: HTMLElement, kind: SheetId) => {
      sheet.dataset.sheet = kind;
      ensureResizeHandle(sheet, 'Resize window');
      if (!sheet.querySelector('.drag-handle')) sheet.insertAdjacentHTML('afterbegin', dragHandle('Move window'));
      if (gesture?.sheet && gesture.id === kind) return;
      const { width, height } = viewSize();
      paintSheet(sheet, kind, file, width, height, insets());
    },
  };
}
