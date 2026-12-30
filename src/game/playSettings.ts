/** Device movement preferences. Missing means off. Only "1" and "0" are explicit. */
export const TAP_MOVE_KEY = 'aldmoor-tap-move';
export const AUTO_MOVE_KEY = 'aldmoor-auto-move';
/** Guidance arrow and map pin. Missing means off. */
export const EASY_MODE_KEY = 'aldmoor-easy-mode';
/** On-screen build label. Missing means off, so old devices stay quiet. */
export const SHOW_BUILD_KEY = 'aldmoor-show-build';
/** Screen shake and heavy hit motion. Missing follows the operating system. */
export const REDUCE_MOTION_KEY = 'aldmoor-reduce-motion';
/** Optional HUD Help button. Missing means off, so the default HUD stays clear. */
export const SHOW_HELP_KEY = 'aldmoor-show-help';

export function reduceMotion(): boolean {
  try {
    const stored = localStorage.getItem(REDUCE_MOTION_KEY);
    if (stored === '1') return true;
    if (stored === '0') return false;
  } catch {
    /* private mode */
  }
  try {
    return window.matchMedia('(prefers-reduced-motion: reduce)').matches;
  } catch {
    return false;
  }
}

export function playToggleFromStored(value: string | null | undefined): boolean {
  return value === '1';
}

export function readPlayToggle(key: string): boolean {
  try {
    return playToggleFromStored(localStorage.getItem(key));
  } catch {
    return false;
  }
}

export function writePlayToggle(key: string, on: boolean): void {
  try {
    localStorage.setItem(key, on ? '1' : '0');
  } catch {
    /* private mode */
  }
}
