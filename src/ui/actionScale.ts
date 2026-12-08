/**
 * Size of the wrapping buttons in the pet window, the action row, and the
 * stone hotbar. Wide windows keep one row and let the buttons grow. Narrow
 * or short windows wrap, then shrink each control down to a floor so the
 * row still fits inside the window.
 */

export const ACTION_FLOOR = 28;
export const ACTION_ABSOLUTE_FLOOR = 20;
export const ACTION_CAP = 72;
export const ACTION_GAP = 4;
export const PET_BUTTONS = 8;
export const PET_CHROME = 40;
export const PET_PAD = 6;
export const PET_BORDER = 3;

export interface ActionGrid {
  size: number;
  cols: number;
  rows: number;
  fits: boolean;
}

export function actionGrid(availW: number, availH: number, count: number, size: number, gap = ACTION_GAP): { cols: number; rows: number; needW: number; needH: number } {
  const n = Math.max(1, Math.floor(count) || 1);
  const cell = Math.max(1, size);
  const gutter = Math.max(0, gap);
  const cols = Math.max(1, Math.floor((Math.max(0, availW) + gutter) / (cell + gutter)));
  const rows = Math.max(1, Math.ceil(n / cols));
  const used = Math.min(cols, n);
  return {
    cols,
    rows,
    needW: used * cell + Math.max(0, used - 1) * gutter,
    needH: rows * cell + Math.max(0, rows - 1) * gutter,
  };
}

/** Largest square control in [absoluteFloor, cap] whose wrapped grid fits the box. */
export function fitActionSize(
  availW: number,
  availH: number,
  count: number,
  opts?: { floor?: number; absoluteFloor?: number; cap?: number; gap?: number },
): ActionGrid {
  const floor = opts?.floor ?? ACTION_FLOOR;
  const absoluteFloor = Math.min(floor, opts?.absoluteFloor ?? ACTION_ABSOLUTE_FLOOR);
  const cap = Math.max(floor, opts?.cap ?? ACTION_CAP);
  const gap = opts?.gap ?? ACTION_GAP;
  const w = Math.max(0, availW);
  const h = Math.max(0, availH);
  const n = Math.max(1, Math.floor(count) || 1);
  const oneRow = Math.floor((w - Math.max(0, n - 1) * gap) / n);
  const oneSize = Math.min(cap, Math.floor(h), oneRow);
  if (oneSize >= 44 && oneRow >= 44) {
    return { size: oneSize, cols: n, rows: 1, fits: true };
  }
  const top = Math.max(absoluteFloor, Math.min(cap, Math.floor(w), Math.floor(h)));
  for (let size = top; size >= absoluteFloor; size -= 1) {
    const grid = actionGrid(w, h, n, size, gap);
    if (grid.needW <= w + 0.5 && grid.needH <= h + 0.5) {
      return { size, cols: grid.cols, rows: grid.rows, fits: true };
    }
  }
  const grid = actionGrid(w, h, n, absoluteFloor, gap);
  return {
    size: absoluteFloor,
    cols: grid.cols,
    rows: grid.rows,
    fits: grid.needW <= w + 0.5 && grid.needH <= h + 0.5,
  };
}

/** Outer window height that holds `count` floor-sized buttons plus chrome. */
export function reflowMinHeight(outerWidth: number, count: number, chrome: number, pad: number, border: number, floor = ACTION_FLOOR, gap = ACTION_GAP): number {
  const innerW = Math.max(floor, outerWidth - border * 2 - pad * 2);
  const packed = actionGrid(innerW, 100000, count, floor, gap);
  return border * 2 + pad * 2 + chrome + packed.needH;
}

export const PET_MIN_H = reflowMinHeight(96, PET_BUTTONS, PET_CHROME, PET_PAD, PET_BORDER);
