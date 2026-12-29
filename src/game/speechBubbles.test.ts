import { describe, expect, it } from 'vitest';
import { bubbleOverlaps, placeSpeechBubble } from './speechBubbles';

describe('speech bubbles', () => {
  it('lifts a second nearby bubble so the two boxes stay apart', () => {
    const first = placeSpeechBubble({ x: 80, y: 90 }, { w: 70, h: 22 }, []);
    expect(first).toBeTruthy();
    const second = placeSpeechBubble({ x: 96, y: 94 }, { w: 70, h: 22 }, first ? [first] : []);
    expect(second).toBeTruthy();
    expect(bubbleOverlaps(first!, second!)).toBe(false);
    expect(second!.y).toBeLessThan(first!.y);
  });

  it('holds a fourth nearby line until an earlier bubble fades', () => {
    const boxes = [];
    for (let i = 0; i < 3; i += 1) {
      const next = placeSpeechBubble({ x: 80 + i * 8, y: 90 }, { w: 64, h: 20 }, boxes);
      expect(next).toBeTruthy();
      boxes.push(next!);
    }
    expect(placeSpeechBubble({ x: 88, y: 92 }, { w: 64, h: 20 }, boxes)).toBeNull();
  });
});
