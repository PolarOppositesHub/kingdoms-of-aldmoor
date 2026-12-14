import { describe, expect, it } from 'vitest';
import { edgeCross, registerEdgeMaps, type Edge } from './edges';
import type { MapData, Spawn } from './types';

function tile(edge: Edge, along: number, inset: number, w: number, h: number): { tx: number; ty: number } {
  if (edge === 'n') return { tx: along, ty: inset };
  if (edge === 's') return { tx: along, ty: h - 1 - inset };
  if (edge === 'w') return { tx: inset, ty: along };
  return { tx: w - 1 - inset, ty: along };
}

function world(id: string, w: number, h: number, block: (tx: number, ty: number) => boolean, doors: Spawn[]): MapData {
  const n = w * h;
  const collision = new Uint8Array(n);
  const ground = new Uint16Array(n);
  for (let ty = 0; ty < h; ty += 1) {
    for (let tx = 0; tx < w; tx += 1) {
      const i = ty * w + tx;
      collision[i] = block(tx, ty) ? 1 : 0;
      ground[i] = 1;
    }
  }
  return {
    width: w,
    height: h,
    tileWidth: 16,
    collision,
    swim: new Uint8Array(n),
    safe: new Uint8Array(n),
    ground,
    scenery: new Uint8Array(n),
    spawns: doors,
    bind: { x: 80, y: 80 },
    zoneId: id,
    townName: id,
    wildsName: id,
  };
}

function door(name: string, to: string, edge: Edge, along: number, w: number, h: number): Spawn {
  const spot = tile(edge, along, 2, w, h);
  return {
    kind: 'door',
    name,
    x: spot.tx * 16 + 8,
    y: spot.ty * 16 + 14,
    defId: name,
    sprite: 'door',
    toZone: to,
    toX: 80,
    toY: 80,
  };
}

describe('outdoor edge crossings', () => {
  const w = 200;
  const h = 200;
  const north = world('north', w, h, () => false, [door('south', 'south', 's', 40, w, h)]);
  const south = world('south', w, h, () => false, [door('north', 'north', 'n', 40, w, h)]);
  const blocked = world(
    'blocked',
    w,
    h,
    (tx) => tx >= w - 2,
    [door('gap', 'south', 'e', 100, w, h)],
  );
  // Cut a real opening in the east wall.
  for (let ty = 98; ty <= 102; ty += 1) {
    blocked.collision[ty * w + (w - 1)] = 0;
    blocked.collision[ty * w + (w - 2)] = 0;
  }

  it('crosses an open edge anywhere and arrives on the matching fraction', () => {
    registerEdgeMaps(new Map([['north', north], ['south', south]]));
    const hop = edgeCross(north, 40 * 16 + 8, (h - 1) * 16 + 14);
    expect(hop?.zoneId).toBe('south');
    expect(hop?.facing).toBe('s');
    const arrived = Math.floor((hop?.x ?? 0) / 16);
    expect(Math.abs(arrived - 40)).toBeLessThanOrEqual(16);
    expect(edgeCross(north, 40 * 16 + 8, 80 * 16)).toBeNull();
  });

  it('keeps a blocked edge to its real opening', () => {
    registerEdgeMaps(new Map([['blocked', blocked], ['south', south]]));
    const opening = edgeCross(blocked, (w - 1) * 16 + 8, 100 * 16 + 14);
    expect(opening?.zoneId).toBe('south');
    const wall = edgeCross(blocked, (w - 1) * 16 + 8, 20 * 16 + 14);
    expect(wall).toBeNull();
    const inland = edgeCross(blocked, (w - 6) * 16 + 8, 100 * 16 + 14);
    expect(inland).toBeNull();
  });
});
