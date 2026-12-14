/** Camera follow. A small room is framed in the open play area. A large map follows the hero. */

export interface Rect {
  x: number;
  y: number;
  w: number;
  h: number;
}

export const ZOOM_MIN = 1.75;
export const ZOOM_MAX = 5;

export function clampZoom(value: number): number {
  return Math.round(Math.max(ZOOM_MIN, Math.min(ZOOM_MAX, value)) * 4) / 4;
}

/**
 * Pinch band for this view. A zoom saved on a wide screen stays inside the
 * band here, and still shows at least four tiles on the short side.
 */
export function zoomBand(viewW: number, viewH: number): { min: number; max: number } {
  const w = Number.isFinite(viewW) && viewW > 0 ? viewW : 390;
  const h = Number.isFinite(viewH) && viewH > 0 ? viewH : 844;
  const fit = Math.min(w, h) / (4 * 16);
  const maxRaw = Math.min(ZOOM_MAX, Math.max(ZOOM_MIN, fit));
  const max = Math.floor(maxRaw * 4) / 4;
  const min = Math.min(ZOOM_MIN, max);
  const lo = Math.ceil(min * 4) / 4;
  return { min: lo, max: Math.max(lo, max) };
}

/** Quarter-step zoom that is legal on this screen. */
export function clampZoomForView(value: number, viewW: number, viewH: number): number {
  if (!Number.isFinite(value)) return defaultZoom(viewW, viewH);
  const band = zoomBand(viewW, viewH);
  const snapped = Math.round(Math.min(band.max, Math.max(band.min, value)) * 4) / 4;
  return Math.min(band.max, Math.max(band.min, snapped));
}

export interface ZoomPlace {
  mapW: number;
  mapH: number;
  viewW: number;
  viewH: number;
  clear: Rect;
}

/**
 * Zoom to draw. A chosen zoom is kept indoors and outdoors, then clamped
 * for this screen. With no choice, a tight room still frames itself.
 */
export function zoomForPlace(chosen: number | null, place: ZoomPlace): number {
  if (chosen == null || !Number.isFinite(chosen)) {
    return isTightRoom(place.mapW, place.mapH) ? interiorZoom(place.mapW, place.mapH, place.clear) : defaultZoom(place.viewW, place.viewH);
  }
  return clampZoomForView(chosen, place.viewW, place.viewH);
}

/**
 * Which saved zoom to use. The device record wins for the character who
 * wrote it, because that write is newer than the last full save. Another
 * character keeps their own zoom, and a hero with none inherits the device.
 */
export function preferStoredZoom(input: {
  characterZoom: number | null;
  deviceZoom: number | null;
  deviceSlotId: string | null;
  activeSlotId: string | null;
}): number | null {
  const character = input.characterZoom != null && Number.isFinite(input.characterZoom) ? clampZoom(input.characterZoom) : null;
  const device = input.deviceZoom != null && Number.isFinite(input.deviceZoom) ? clampZoom(input.deviceZoom) : null;
  const sameSlot = input.deviceSlotId != null && input.deviceSlotId === input.activeSlotId;
  if (sameSlot && device != null) return device;
  if (character != null) return character;
  return device;
}

/**
 * Outdoor zoom. A 7-tile facade still fits, and the hero stays large on a phone and an iPad.
 */
/** Halfway between the smallest and largest zoom this screen allows. */
export function defaultZoom(viewW: number, viewH: number): number {
  const band = zoomBand(viewW, viewH);
  const mid = (band.min + band.max) / 2;
  const snapped = Math.round(mid * 4) / 4;
  return Math.min(band.max, Math.max(band.min, snapped));
}

/** Rooms built as one interior, not a town or a dungeon floor. */
export function isTightRoom(mapW: number, mapH: number): boolean {
  return mapW <= 24 * 16 && mapH <= 24 * 16;
}

/**
 * Largest open rectangle in the view, avoiding HUD windows.
 * The grid is coarse on purpose: the result only has to clear the windows.
 */
export function clearRect(viewW: number, viewH: number, blocks: Rect[]): Rect {
  const cols = 48;
  const rows = 48;
  const cw = viewW / cols;
  const ch = viewH / rows;
  const blocked = (x: number, y: number) => blocks.some((block) => x >= block.x && x < block.x + block.w && y >= block.y && y < block.y + block.h);
  const height = new Array<number>(cols).fill(0);
  let best = { area: 0, c: 0, r: 0, w: cols, h: rows };
  for (let r = 0; r < rows; r++) {
    for (let c = 0; c < cols; c++) {
      const hit = blocked((c + 0.5) * cw, (r + 0.5) * ch);
      height[c] = hit ? 0 : height[c] + 1;
    }
    const stack: number[] = [];
    for (let c = 0; c <= cols; c++) {
      const h = c === cols ? 0 : height[c];
      while (stack.length > 0 && height[stack[stack.length - 1]] > h) {
        const hh = height[stack.pop() as number];
        const left = stack.length > 0 ? stack[stack.length - 1] + 1 : 0;
        const width = c - left;
        const area = hh * width;
        if (area > best.area) best = { area, c: left, r: r - hh + 1, w: width, h: hh };
      }
      stack.push(c);
    }
  }
  if (best.area <= 0) return { x: 0, y: 0, w: viewW, h: viewH };
  const pad = 6;
  const x = best.c * cw + pad;
  const y = best.r * ch + pad;
  return {
    x,
    y,
    w: Math.max(64, best.w * cw - pad * 2),
    h: Math.max(64, best.h * ch - pad * 2),
  };
}

/** Fit a tight room into the open play area, a little inside the edges. */
export function interiorZoom(mapW: number, mapH: number, clear: Rect): number {
  const availW = Math.max(64, clear.w - 12);
  const availH = Math.max(64, clear.h - 12);
  const zoom = Math.min(availW / mapW, availH / mapH);
  return Math.max(1.25, Math.min(6, Math.floor(zoom * 4) / 4));
}

export interface FollowInput {
  heroX: number;
  heroY: number;
  mapW: number;
  mapH: number;
  viewW: number;
  viewH: number;
  zoom: number;
  /** Screen rectangle the hero or the room should sit in. */
  clear: Rect;
}

/**
 * Phaser's world point at the middle of the camera is scroll + cameraSize / 2.
 * Screen position of a world point is (world - viewOrigin) * zoom.
 * A room smaller than the zoomed view is centered in `clear`.
 * A tight room that does not fit keeps the hero at the center of `clear`.
 * A larger map puts the hero at the center of `clear` and clamps to the map.
 */
export function followScroll(input: FollowInput): { scrollX: number; scrollY: number } {
  const zoom = input.zoom > 0 ? input.zoom : 1;
  const camW = input.viewW;
  const camH = input.viewH;
  const displayW = camW / zoom;
  const displayH = camH / zoom;
  const fits = input.mapW <= displayW + 0.5 && input.mapH <= displayH + 0.5;
  const focusX = fits ? input.mapW / 2 : input.heroX;
  const focusY = fits ? input.mapH / 2 : input.heroY;
  const screenX = input.clear.x + input.clear.w / 2;
  const screenY = input.clear.y + input.clear.h / 2;
  const tight = isTightRoom(input.mapW, input.mapH);
  const axis = (focus: number, screen: number, map: number, cam: number, display: number) => {
    let scroll = focus - cam / 2 + display / 2 - screen / zoom;
    if (!fits && !tight && map > display) {
      const min = display / 2 - cam / 2;
      const max = map - display / 2 - cam / 2;
      scroll = Math.min(max, Math.max(min, scroll));
    }
    return Math.round(scroll);
  };
  return {
    scrollX: axis(focusX, screenX, input.mapW, camW, displayW),
    scrollY: axis(focusY, screenY, input.mapH, camH, displayH),
  };
}

/** Screen pixel of a world coordinate under the Phaser scroll model. */
export function screenOf(world: number, scroll: number, cam: number, zoom: number): number {
  const display = cam / zoom;
  const origin = scroll + cam / 2 - display / 2;
  return (world - origin) * zoom;
}
