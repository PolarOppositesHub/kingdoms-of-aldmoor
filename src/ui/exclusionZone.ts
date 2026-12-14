/**
 * Top-right corner the unfolded iPhone Duo does not deliver taps to
 * (camera / status-bar). One rectangle, shared by every window, sheet,
 * modal, and popover. Safe-area insets are a floor: when Safari reports 0
 * the corner is still reserved.
 */

export type ZoneBox = { x: number; y: number; w: number; h: number };
export type ZoneInset = { top: number; right: number; bottom: number; left: number };

/** Width of the dead corner, in CSS pixels. */
export const TOP_RIGHT_EXCLUSION_WIDTH = 120;

/** Minimum height of the dead corner when the top safe-area inset is smaller. */
export const TOP_RIGHT_EXCLUSION_MIN_HEIGHT = 48;

/** Close mark. Matches `.sheet-x`. */
export const SHEET_CLOSE_SIZE = 44;

const GEAR_CHROME = new Set(['character', 'bags', 'merchant', 'gear']);

function finite(value: number): number {
  return Number.isFinite(value) ? value : 0;
}

function overlaps(a: ZoneBox, b: ZoneBox): boolean {
  return a.x < b.x + b.w && a.x + a.w > b.x && a.y < b.y + b.h && a.y + a.h > b.y;
}

/**
 * Dead rectangle in the top-right of the viewport.
 * Height is max(safe-area-inset-top, 48). Width is 120.
 */
export function topRightExclusionZone(viewWidth: number, viewHeight: number, inset: ZoneInset): ZoneBox {
  const width = Math.max(0, finite(viewWidth));
  const height = Math.max(0, finite(viewHeight));
  const w = Math.min(TOP_RIGHT_EXCLUSION_WIDTH, width);
  const h = Math.min(height, Math.max(finite(inset.top), TOP_RIGHT_EXCLUSION_MIN_HEIGHT));
  return { x: Math.round(width - w), y: 0, w: Math.round(w), h: Math.round(h) };
}

/**
 * Safe frame for sheets. The top edge is the bottom of the exclusion zone,
 * so a full-height window starts below the dead corner and its height is
 * the room that remains.
 */
export function sheetFrameInset(viewWidth: number, viewHeight: number, inset: ZoneInset): ZoneInset {
  const zone = topRightExclusionZone(viewWidth, viewHeight, inset);
  return {
    top: Math.max(finite(inset.top), zone.y + zone.h),
    right: finite(inset.right),
    bottom: finite(inset.bottom),
    left: finite(inset.left),
  };
}

/**
 * Close mark and the header-button slots on both edges of the title bar.
 * Gear windows put the close mark on the leading edge today; every other
 * sheet puts it on the trailing edge. Both slots are reserved so a header
 * button, tab, or a later close mark cannot land in the dead corner.
 */
export function sheetHeaderControls(kind: string, box: ZoneBox): ZoneBox[] {
  const gear = GEAR_CHROME.has(kind);
  const border = gear ? 2 : 3;
  const pad = gear ? 4 : 8;
  const size = SHEET_CLOSE_SIZE;
  const y = box.y + border + (gear ? 0 : pad);
  const leading: ZoneBox = { x: box.x + border + (gear ? pad : 6), y: gear ? box.y + border : box.y + 8, w: size, h: size };
  const trailing: ZoneBox = { x: box.x + box.w - border - pad - size, y, w: size, h: size };
  return [leading, trailing].map((control) => ({
    x: Math.round(control.x),
    y: Math.round(control.y),
    w: control.w,
    h: control.h,
  }));
}

function shifted(controls: readonly ZoneBox[], dx: number, dy: number): ZoneBox[] {
  return controls.map((control) => ({ ...control, x: control.x + dx, y: control.y + dy }));
}

function hitsZone(controls: readonly ZoneBox[], zone: ZoneBox): ZoneBox[] {
  return controls.filter((control) => overlaps(control, zone));
}

/**
 * Move a box so `controls` (positions relative to the box's current origin)
 * sit outside the exclusion zone. Prefer sliding down, and keep the size
 * when the box still fits. Shorten only when a full-height box would run
 * off the bottom. Slide left when there is no vertical room.
 */
export function seatBox(box: ZoneBox, controls: readonly ZoneBox[], viewWidth: number, viewHeight: number, inset: ZoneInset): ZoneBox {
  const zone = topRightExclusionZone(viewWidth, viewHeight, inset);
  const hitting = hitsZone(controls, zone);
  if (!hitting.length) return box;
  const bottom = Math.max(0, finite(viewHeight));
  const right = Math.max(0, finite(viewWidth));
  const dy = Math.max(0, ...hitting.map((control) => zone.y + zone.h - control.y));
  const belowY = box.y + dy;
  if (belowY >= 0 && belowY + box.h <= bottom && !hitsZone(shifted(controls, 0, dy), zone).length) {
    return { ...box, y: Math.round(belowY) };
  }
  const dx = Math.max(0, ...hitting.map((control) => control.x + control.w - zone.x));
  const leftX = box.x - dx;
  if (leftX >= 0 && leftX + box.w <= right && !hitsZone(shifted(controls, leftX - box.x, 0), zone).length) {
    return { ...box, x: Math.round(leftX) };
  }
  let y = belowY;
  let h = box.h;
  const floor = Math.min(box.h, 120);
  if (y + h > bottom) h = Math.max(floor, bottom - y);
  if (y < 0) y = 0;
  if (y + h > bottom) h = Math.max(floor, bottom - y);
  if (y + h > bottom) {
    y = Math.max(0, bottom - h);
  }
  let x = box.x;
  const afterDrop = hitsZone(shifted(controls, 0, y - box.y), zone);
  if (afterDrop.length) {
    const slide = Math.max(0, ...afterDrop.map((control) => control.x + control.w - zone.x));
    x = Math.max(0, box.x - slide);
  }
  if (x + box.w > right) x = Math.max(0, right - box.w);
  return { x: Math.round(x), y: Math.round(y), w: Math.round(box.w), h: Math.round(h) };
}

/** Keep a sheet's close mark and header buttons out of the dead corner. */
export function seatSheet(box: ZoneBox, kind: string, viewWidth: number, viewHeight: number, inset: ZoneInset): ZoneBox {
  return seatBox(box, sheetHeaderControls(kind, box), viewWidth, viewHeight, inset);
}

/** Keep a modal or popover, and every control inside it, out of the dead corner. */
export function clearBoxOfExclusion(box: ZoneBox, viewWidth: number, viewHeight: number, inset: ZoneInset): ZoneBox {
  return seatBox(box, [box], viewWidth, viewHeight, inset);
}
