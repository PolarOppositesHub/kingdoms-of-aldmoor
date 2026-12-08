/** Device movement preferences. Missing means off. Only "1" and "0" are explicit. */
export const TAP_MOVE_KEY = 'aldmoor-tap-move';
export const AUTO_MOVE_KEY = 'aldmoor-auto-move';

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
