/**
 * Ground target ring with classic 16-bit depth.
 * The far arc sits behind the sprite; the near arc wraps the feet.
 */

export interface TargetRingSize {
  glowW: number;
  glowH: number;
  ringW: number;
  ringH: number;
}

export interface RingActor {
  kind: 'player' | 'npc' | 'mob';
  scale?: number;
  ally?: boolean;
}

/** Ellipse size in world pixels. Tall folk get a wider ground oval than rats. */
export function targetRingSize(actor: RingActor, bodyHeight = 24): TargetRingSize {
  const scale = actor.scale && actor.scale > 0 ? actor.scale : 1;
  const tall = actor.kind === 'npc' || actor.kind === 'player' || actor.ally === true || bodyHeight >= 32;
  const glowW = (tall ? 34 : 26) * scale;
  const glowH = (tall ? 14 : 11) * scale;
  const ringW = (tall ? 24 : 18) * scale;
  const ringH = (tall ? 10 : 8) * scale;
  return { glowW, glowH, ringW, ringH };
}

/** Sample points along the back (upper) or front (lower) half of an ellipse. */
export function halfEllipsePoints(
  cx: number,
  cy: number,
  width: number,
  height: number,
  half: 'back' | 'front',
  steps = 20,
): Array<{ x: number; y: number }> {
  const rx = width / 2;
  const ry = height / 2;
  const start = half === 'front' ? 0 : Math.PI;
  const end = half === 'front' ? Math.PI : Math.PI * 2;
  const points: Array<{ x: number; y: number }> = [];
  for (let i = 0; i <= steps; i += 1) {
    const t = start + ((end - start) * i) / steps;
    points.push({ x: cx + Math.cos(t) * rx, y: cy + Math.sin(t) * ry });
  }
  return points;
}

export function ringDepths(spriteDepth: number): { back: number; front: number } {
  return { back: spriteDepth - 0.45, front: spriteDepth + 1.55 };
}
