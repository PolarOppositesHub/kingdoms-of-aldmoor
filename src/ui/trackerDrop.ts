/** One-line quest tracker. A tap or a goal change opens the list. Moving or the timer closes it. */

export const TRACKER_AUTO_MS = 3000;
const MOVE_PX = 12;

export interface TrackerDrop {
  open: boolean;
  /** When this is in the future, the list closes on its own. 0 means a manual open. */
  until: number;
  goalKey: string;
  /** False until the first goals have been seen, so loading a save does not pop the list. */
  primed: boolean;
  x: number;
  y: number;
  moving: boolean;
}

export function freshTrackerDrop(): TrackerDrop {
  return { open: false, until: 0, goalKey: '', primed: false, x: 0, y: 0, moving: false };
}

export interface TrackerDropInput {
  now: number;
  goalKey: string;
  tap: boolean;
  moving: boolean;
  x: number;
  y: number;
}

export function stepTrackerDrop(prev: TrackerDrop, input: TrackerDropInput): TrackerDrop {
  const next: TrackerDrop = { ...prev };
  if (!prev.primed) {
    next.primed = true;
    next.goalKey = input.goalKey;
    next.x = input.x;
    next.y = input.y;
    next.moving = input.moving;
    return next;
  }
  const goalChanged = input.goalKey !== prev.goalKey;
  if (goalChanged) {
    next.goalKey = input.goalKey;
    next.open = true;
    next.until = input.now + TRACKER_AUTO_MS;
    next.x = input.x;
    next.y = input.y;
    next.moving = input.moving;
  }
  if (input.tap && !goalChanged) {
    next.open = !prev.open;
    next.until = 0;
    if (next.open) {
      next.x = input.x;
      next.y = input.y;
      next.moving = input.moving;
    }
  }
  if (!next.open) {
    next.moving = input.moving;
    return next;
  }
  const started = input.moving && !next.moving;
  const walked = Math.hypot(input.x - next.x, input.y - next.y) >= MOVE_PX;
  if (started || walked) {
    next.open = false;
    next.until = 0;
  } else if (next.until > 0 && input.now >= next.until) {
    next.open = false;
    next.until = 0;
  }
  next.moving = input.moving;
  return next;
}
