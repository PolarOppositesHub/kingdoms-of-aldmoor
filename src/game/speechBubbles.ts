/** Place tavern and town speech bubbles so nearby lines do not stack on one another. */

export interface BubbleBox {
  x: number;
  y: number;
  w: number;
  h: number;
}

export const MAX_NEARBY_BUBBLES = 3;
export const BUBBLE_NEAR_PX = 96;

export function bubbleOverlaps(a: BubbleBox, b: BubbleBox, pad = 3): boolean {
  return a.x < b.x + b.w + pad && a.x + a.w + pad > b.x && a.y < b.y + b.h + pad && a.y + a.h + pad > b.y;
}

export function nearbyBubbleCount(origin: { x: number; y: number }, existing: readonly BubbleBox[], radius = BUBBLE_NEAR_PX): number {
  return existing.filter((box) => Math.hypot(box.x + box.w / 2 - origin.x, box.y + box.h - origin.y) <= radius).length;
}

/**
 * Seat a bubble above the speaker. If that seat hits another bubble, lift it.
 * Returns null when too many nearby lines are already showing.
 */
export function placeSpeechBubble(
  origin: { x: number; y: number },
  size: { w: number; h: number },
  existing: readonly BubbleBox[],
): BubbleBox | null {
  if (nearbyBubbleCount(origin, existing) >= MAX_NEARBY_BUBBLES) return null;
  let box: BubbleBox = {
    x: origin.x - size.w / 2,
    y: origin.y - 36 - size.h,
    w: size.w,
    h: size.h,
  };
  for (let step = 0; step < 8; step += 1) {
    const hit = existing.find((other) => bubbleOverlaps(box, other));
    if (!hit) return box;
    box = { ...box, y: hit.y - box.h - 4 };
  }
  return existing.some((other) => bubbleOverlaps(box, other)) ? null : box;
}
