/** Device preference for letterboxing. Missing means fill the screen. */

export const FILL_KEY = 'aldmoor-fill';

/**
 * Fill is on unless the player explicitly saved it off.
 * `null` (no key) and any value other than `"0"` fill the screen.
 */
export function fillFromStored(stored: string | null | undefined): boolean {
  return stored !== '0';
}

export function isWideLayout(viewWidth: number, viewHeight: number): boolean {
  return viewHeight > 0 && viewWidth / viewHeight > 0.92;
}

/** Width of each black side column. Zero when the screen is filled or the layout is portrait. */
export function sideColumnWidth(viewWidth: number, viewHeight: number, fill: boolean): number {
  if (!isWideLayout(viewWidth, viewHeight) || fill) return 0;
  return Math.max(156, Math.min(220, Math.round(viewWidth * 0.24)));
}
