import { describe, expect, it } from 'vitest';
import { freshTrackerDrop, stepTrackerDrop, TRACKER_AUTO_MS } from './trackerDrop';

const still = { moving: false, x: 10, y: 20 };

describe('one-line quest tracker', () => {
  it('does not open just because a save already has a goal', () => {
    const first = stepTrackerDrop(freshTrackerDrop(), { now: 0, goalKey: 'Break the goblin raid', tap: false, ...still });
    expect(first.open).toBe(false);
    expect(first.primed).toBe(true);
  });

  it('opens for a few seconds when a goal changes, then closes', () => {
    const primed = stepTrackerDrop(freshTrackerDrop(), { now: 0, goalKey: 'Break the goblin raid', tap: false, ...still });
    const opened = stepTrackerDrop(primed, { now: 1000, goalKey: 'Clear the wolf den|+1', tap: false, ...still });
    expect(opened.open).toBe(true);
    expect(opened.until).toBe(1000 + TRACKER_AUTO_MS);
    const held = stepTrackerDrop(opened, { now: 1000 + TRACKER_AUTO_MS - 1, goalKey: opened.goalKey, tap: false, ...still });
    expect(held.open).toBe(true);
    const closed = stepTrackerDrop(held, { now: 1000 + TRACKER_AUTO_MS, goalKey: opened.goalKey, tap: false, ...still });
    expect(closed.open).toBe(false);
  });

  it('toggles on a tap and closes when the hero starts walking', () => {
    const primed = stepTrackerDrop(freshTrackerDrop(), { now: 0, goalKey: 'Clear the wolf den', tap: false, ...still });
    const open = stepTrackerDrop(primed, { now: 50, goalKey: primed.goalKey, tap: true, ...still });
    expect(open.open).toBe(true);
    expect(open.until).toBe(0);
    const shut = stepTrackerDrop(open, { now: 80, goalKey: open.goalKey, tap: true, ...still });
    expect(shut.open).toBe(false);
    const again = stepTrackerDrop(shut, { now: 90, goalKey: shut.goalKey, tap: true, ...still });
    const walked = stepTrackerDrop(again, { now: 100, goalKey: again.goalKey, tap: false, moving: true, x: 40, y: 20 });
    expect(walked.open).toBe(false);
  });
});
