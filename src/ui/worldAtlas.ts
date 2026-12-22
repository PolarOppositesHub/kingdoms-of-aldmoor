/**
 * Hand-inked parchment atlas for the World Map.
 * Coastlines are deterministic and stay aligned to zone nodes and ports.
 * No baked-in place names: live nodes, labels, and routes sit on top.
 */

import { WORLD_CONTINENTS, WORLD_MAP_SIZE, worldNodes } from '../sim/worldMap';

type Point = { x: number; y: number };

const INK = '#3a2818';
const SEA = '#3a5560';
const PARCHMENT = '#e4d3ae';

const ISLAND_SEEDS: Array<{ x: number; y: number; rx: number; ry: number; seed: number }> = [
  { x: 16, y: 210, rx: 20, ry: 13, seed: 11 },
  { x: 20, y: 455, rx: 16, ry: 22, seed: 17 },
  { x: 28, y: 640, rx: 22, ry: 14, seed: 23 },
  { x: 210, y: 1024, rx: 26, ry: 14, seed: 29 },
  { x: 430, y: 1028, rx: 20, ry: 12, seed: 31 },
  { x: 700, y: 1012, rx: 24, ry: 15, seed: 37 },
  { x: 836, y: 250, rx: 16, ry: 24, seed: 41 },
  { x: 844, y: 470, rx: 22, ry: 14, seed: 43 },
  { x: 828, y: 760, rx: 18, ry: 22, seed: 47 },
  { x: 1574, y: 180, rx: 20, ry: 14, seed: 53 },
  { x: 1582, y: 340, rx: 14, ry: 20, seed: 59 },
  { x: 1570, y: 860, rx: 22, ry: 14, seed: 61 },
  { x: 1180, y: 500, rx: 18, ry: 12, seed: 67 },
  { x: 1320, y: 1020, rx: 24, ry: 13, seed: 71 },
];

const MOUNTAINS: Array<{ x: number; y: number; s: number }> = [
  { x: 210, y: 188, s: 11 }, { x: 236, y: 176, s: 13 }, { x: 258, y: 192, s: 10 },
  { x: 318, y: 58, s: 12 }, { x: 348, y: 48, s: 14 }, { x: 372, y: 62, s: 10 },
  { x: 612, y: 58, s: 12 }, { x: 642, y: 46, s: 15 }, { x: 668, y: 62, s: 11 },
  { x: 548, y: 118, s: 10 }, { x: 292, y: 612, s: 12 }, { x: 318, y: 598, s: 14 },
  { x: 392, y: 668, s: 13 }, { x: 424, y: 656, s: 11 }, { x: 488, y: 748, s: 12 },
  { x: 518, y: 736, s: 10 }, { x: 1204, y: 96, s: 12 }, { x: 1232, y: 86, s: 14 },
  { x: 1256, y: 102, s: 10 }, { x: 1072, y: 742, s: 11 }, { x: 1100, y: 730, s: 13 },
];

const FORESTS: Array<{ x: number; y: number }> = [
  { x: 118, y: 268 }, { x: 142, y: 286 }, { x: 704, y: 392 }, { x: 728, y: 408 },
  { x: 752, y: 388 }, { x: 708, y: 438 }, { x: 742, y: 452 }, { x: 980, y: 168 },
  { x: 1008, y: 186 }, { x: 1036, y: 164 }, { x: 1372, y: 338 }, { x: 1396, y: 352 },
  { x: 188, y: 742 }, { x: 214, y: 758 },
];

const HILLS: Array<{ x: number; y: number; w: number }> = [
  { x: 330, y: 340, w: 28 }, { x: 368, y: 356, w: 22 }, { x: 520, y: 430, w: 26 },
  { x: 548, y: 448, w: 20 }, { x: 600, y: 560, w: 24 }, { x: 1120, y: 250, w: 22 },
  { x: 1288, y: 640, w: 26 }, { x: 1340, y: 668, w: 20 },
];

const RIVERS: Array<Array<[number, number]>> = [
  [[230, 230], [206, 280], [188, 330], [168, 368]],
  [[300, 600], [340, 680], [420, 760], [500, 840], [548, 898]],
  [[470, 360], [560, 372], [650, 390], [742, 408]],
  [[1040, 120], [990, 180], [950, 240], [908, 292]],
  [[1080, 760], [1020, 720], [970, 680], [938, 646]],
];

let coastCache: Point[][] | null = null;
let islandCache: Point[][] | null = null;
let grainPattern: CanvasPattern | null = null;

function hash(seed: number): number {
  const x = Math.sin(seed * 127.1 + 311.7) * 43758.5453;
  return x - Math.floor(x);
}

function dist(a: Point, b: Point): number {
  return Math.hypot(a.x - b.x, a.y - b.y);
}

function centroid(points: Point[]): Point {
  let x = 0;
  let y = 0;
  for (const point of points) {
    x += point.x;
    y += point.y;
  }
  return { x: x / points.length, y: y / points.length };
}

function inside(point: Point, poly: Point[]): boolean {
  let hit = false;
  for (let i = 0, j = poly.length - 1; i < poly.length; j = i++) {
    const a = poly[i];
    const b = poly[j];
    const crosses = (a.y > point.y) !== (b.y > point.y)
      && point.x < ((b.x - a.x) * (point.y - a.y)) / ((b.y - a.y) || 1e-6) + a.x;
    if (crosses) hit = !hit;
  }
  return hit;
}

function nearestIndex(points: Point[], target: Point): number {
  let best = 0;
  let bestDist = Infinity;
  for (let i = 0; i < points.length; i++) {
    const d = dist(points[i], target);
    if (d < bestDist) {
      bestDist = d;
      best = i;
    }
  }
  return best;
}

function midpointDisplace(points: Point[], iterations: number, roughness: number, seed: number): Point[] {
  let current = points.map((point) => ({ ...point }));
  let amp = roughness;
  for (let iter = 0; iter < iterations; iter++) {
    const next: Point[] = [];
    for (let i = 0; i < current.length; i++) {
      const a = current[i];
      const b = current[(i + 1) % current.length];
      next.push(a);
      const mx = (a.x + b.x) / 2;
      const my = (a.y + b.y) / 2;
      const dx = b.x - a.x;
      const dy = b.y - a.y;
      const len = Math.hypot(dx, dy) || 1;
      const nx = -dy / len;
      const ny = dx / len;
      const jitter = (hash(seed + iter * 97 + i * 13) - 0.5) * 2 * amp * len;
      next.push({ x: mx + nx * jitter, y: my + ny * jitter });
    }
    current = next;
    amp *= 0.52;
  }
  return current;
}

function carveBay(points: Point[], port: Point, depth: number): void {
  const index = nearestIndex(points, port);
  const span = 10;
  for (let k = -span; k <= span; k++) {
    const i = (index + k + points.length) % points.length;
    const falloff = 1 - Math.abs(k) / (span + 1);
    const dx = port.x - points[i].x;
    const dy = port.y - points[i].y;
    const len = Math.hypot(dx, dy) || 1;
    const target = 26;
    const pull = Math.min(Math.max(depth, len - target) * falloff, Math.max(0, len - target));
    points[i] = { x: points[i].x + (dx / len) * pull, y: points[i].y + (dy / len) * pull };
  }
}

function notchCoast(points: Point[], seed: number): void {
  const center = centroid(points);
  for (let i = 0; i < points.length; i += 11) {
    const point = points[i];
    const dx = point.x - center.x;
    const dy = point.y - center.y;
    const len = Math.hypot(dx, dy) || 1;
    const sign = hash(seed + i * 5) > 0.55 ? 1 : -1;
    const amount = 6 + hash(seed + i * 7) * 10;
    points[i] = { x: point.x + (dx / len) * sign * amount, y: point.y + (dy / len) * sign * amount };
  }
}

function keepNodesOnLand(points: Point[], nodes: Point[]): void {
  const center = centroid(points);
  for (let pass = 0; pass < 8; pass++) {
    let moved = false;
    for (const node of nodes) {
      if (inside(node, points)) continue;
      moved = true;
      const index = nearestIndex(points, node);
      for (let k = -4; k <= 4; k++) {
        const i = (index + k + points.length) % points.length;
        const dx = points[i].x - center.x;
        const dy = points[i].y - center.y;
        const len = Math.hypot(dx, dy) || 1;
        points[i] = { x: points[i].x + (dx / len) * 16, y: points[i].y + (dy / len) * 16 };
      }
    }
    if (!moved) break;
  }
}

function islandBlob(seed: { x: number; y: number; rx: number; ry: number; seed: number }): Point[] {
  const points: Point[] = [];
  const steps = 14;
  for (let i = 0; i < steps; i++) {
    const angle = (i / steps) * Math.PI * 2;
    const wobble = 0.72 + hash(seed.seed + i * 9) * 0.5;
    points.push({
      x: seed.x + Math.cos(angle) * seed.rx * wobble,
      y: seed.y + Math.sin(angle) * seed.ry * wobble,
    });
  }
  return midpointDisplace(points, 2, 0.18, seed.seed);
}

function coasts(): Point[][] {
  if (coastCache) return coastCache;
  const nodes = worldNodes();
  coastCache = WORLD_CONTINENTS.map((continent, continentIndex) => {
    const skeleton = continent.points.map(([x, y]) => ({ x, y }));
    const jagged = midpointDisplace(skeleton, 5, 0.30, 80 + continentIndex * 19);
    notchCoast(jagged, 40 + continentIndex * 13);
    const localNodes = nodes.filter((node) => {
      if (inside({ x: node.x, y: node.y }, skeleton)) return true;
      if (continent.id === 'Maerthun') return node.x < 840;
      if (continent.id === 'Vaelmoor') return node.x >= 840 && node.y < 500;
      return node.x >= 840 && node.y >= 500;
    });
    for (const node of localNodes) {
      if (node.port) carveBay(jagged, { x: node.x, y: node.y }, 64);
    }
    keepNodesOnLand(jagged, localNodes.map((node) => ({ x: node.x, y: node.y })));
    return jagged;
  });
  return coastCache;
}

function islands(): Point[][] {
  if (!islandCache) islandCache = ISLAND_SEEDS.map(islandBlob);
  return islandCache;
}

export function atlasContainsLand(x: number, y: number): boolean {
  const point = { x, y };
  return coasts().some((poly) => inside(point, poly)) || islands().some((poly) => inside(point, poly));
}

function trace(ctx: CanvasRenderingContext2D, points: Point[], ox: number, oy: number, fit: number): void {
  if (!points.length) return;
  ctx.beginPath();
  ctx.moveTo(ox + points[0].x * fit, oy + points[0].y * fit);
  for (let i = 1; i < points.length; i++) ctx.lineTo(ox + points[i].x * fit, oy + points[i].y * fit);
  ctx.closePath();
}

function smoothCoast(points: Point[], passes: number): Point[] {
  let current = points.map((point) => ({ ...point }));
  for (let pass = 0; pass < passes; pass++) {
    current = current.map((point, i) => {
      const prev = current[(i - 1 + current.length) % current.length];
      const next = current[(i + 1) % current.length];
      return {
        x: prev.x * 0.25 + point.x * 0.5 + next.x * 0.25,
        y: prev.y * 0.25 + point.y * 0.5 + next.y * 0.25,
      };
    });
  }
  return current;
}

function offsetCoast(points: Point[], amount: number): Point[] {
  const center = centroid(points);
  return points.map((point, i) => {
    const prev = points[(i - 1 + points.length) % points.length];
    const next = points[(i + 1) % points.length];
    const dx = next.x - prev.x;
    const dy = next.y - prev.y;
    const len = Math.hypot(dx, dy) || 1;
    let nx = -dy / len;
    let ny = dx / len;
    if ((point.x - center.x) * nx + (point.y - center.y) * ny < 0) {
      nx = -nx;
      ny = -ny;
    }
    return { x: point.x + nx * amount, y: point.y + ny * amount };
  });
}

function grain(ctx: CanvasRenderingContext2D): CanvasPattern | null {
  if (grainPattern) return grainPattern;
  const tile = document.createElement('canvas');
  tile.width = 96;
  tile.height = 96;
  const g = tile.getContext('2d');
  if (!g) return null;
  const image = g.createImageData(96, 96);
  for (let i = 0; i < image.data.length; i += 4) {
    const n = hash(i * 0.17 + 19);
    const shade = 90 + Math.floor(n * 70);
    image.data[i] = shade;
    image.data[i + 1] = shade - 8;
    image.data[i + 2] = shade - 18;
    image.data[i + 3] = 28 + Math.floor(n * 22);
  }
  g.putImageData(image, 0, 0);
  grainPattern = ctx.createPattern(tile, 'repeat');
  return grainPattern;
}

function drawRhumb(ctx: CanvasRenderingContext2D, cssW: number, cssH: number): void {
  const cx = cssW * 0.78;
  const cy = cssH * 0.22;
  ctx.save();
  ctx.strokeStyle = 'rgba(58, 40, 24, 0.10)';
  ctx.lineWidth = 1;
  for (let i = 0; i < 16; i++) {
    const angle = (i / 16) * Math.PI * 2;
    ctx.beginPath();
    ctx.moveTo(cx, cy);
    ctx.lineTo(cx + Math.cos(angle) * Math.max(cssW, cssH) * 1.4, cy + Math.sin(angle) * Math.max(cssW, cssH) * 1.4);
    ctx.stroke();
  }
  ctx.restore();
}

function drawCompassRose(ctx: CanvasRenderingContext2D, x: number, y: number): void {
  ctx.save();
  ctx.translate(x, y);
  ctx.strokeStyle = INK;
  ctx.fillStyle = '#f3ead4';
  ctx.lineWidth = 1.2;
  ctx.beginPath();
  ctx.arc(0, 0, 28, 0, Math.PI * 2);
  ctx.fill();
  ctx.stroke();
  ctx.beginPath();
  ctx.arc(0, 0, 22, 0, Math.PI * 2);
  ctx.stroke();
  for (let i = 0; i < 16; i++) {
    const angle = (i / 16) * Math.PI * 2 - Math.PI / 2;
    const long = i % 2 === 0;
    const outer = i % 4 === 0 ? 26 : long ? 20 : 13;
    const inner = 5;
    ctx.save();
    ctx.rotate(angle);
    ctx.beginPath();
    ctx.moveTo(0, -outer);
    ctx.lineTo(3.2, -inner);
    ctx.lineTo(0, 0);
    ctx.lineTo(-3.2, -inner);
    ctx.closePath();
    ctx.fillStyle = i === 0 ? '#7a2e22' : long ? INK : '#6b5340';
    ctx.fill();
    ctx.restore();
  }
  ctx.fillStyle = INK;
  ctx.beginPath();
  ctx.arc(0, 0, 2.4, 0, Math.PI * 2);
  ctx.fill();
  ctx.font = '11px Tinos, serif';
  ctx.textAlign = 'center';
  ctx.fillText('N', 0, -32);
  ctx.restore();
}

function nearNode(x: number, y: number, pad: number): boolean {
  return worldNodes().some((node) => Math.hypot(node.x - x, node.y - y) < pad);
}

function drawMountain(ctx: CanvasRenderingContext2D, x: number, y: number, size: number): void {
  ctx.beginPath();
  ctx.moveTo(x - size, y + size * 0.55);
  ctx.lineTo(x, y - size);
  ctx.lineTo(x + size, y + size * 0.55);
  ctx.closePath();
  ctx.stroke();
  ctx.beginPath();
  ctx.moveTo(x, y - size);
  ctx.lineTo(x + size * 0.18, y + size * 0.55);
  ctx.lineTo(x + size, y + size * 0.55);
  ctx.closePath();
  ctx.fill();
}

function drawPine(ctx: CanvasRenderingContext2D, x: number, y: number): void {
  ctx.beginPath();
  ctx.moveTo(x, y - 8);
  ctx.lineTo(x + 5, y + 1);
  ctx.lineTo(x - 5, y + 1);
  ctx.closePath();
  ctx.stroke();
  ctx.beginPath();
  ctx.moveTo(x, y - 3);
  ctx.lineTo(x + 6, y + 6);
  ctx.lineTo(x - 6, y + 6);
  ctx.closePath();
  ctx.stroke();
  ctx.beginPath();
  ctx.moveTo(x, y + 6);
  ctx.lineTo(x, y + 10);
  ctx.stroke();
}

function drawTerrain(ctx: CanvasRenderingContext2D, ox: number, oy: number, fit: number): void {
  ctx.save();
  ctx.strokeStyle = 'rgba(74, 50, 30, 0.30)';
  ctx.fillStyle = 'rgba(74, 50, 30, 0.22)';
  ctx.lineWidth = Math.max(0.9, 1.25 * fit);
  ctx.lineJoin = 'round';
  for (const peak of MOUNTAINS) {
    if (nearNode(peak.x, peak.y, 28)) continue;
    drawMountain(ctx, ox + peak.x * fit, oy + peak.y * fit, peak.s * fit * 1.25);
  }
  for (const tree of FORESTS) {
    if (nearNode(tree.x, tree.y, 24)) continue;
    drawPine(ctx, ox + tree.x * fit, oy + tree.y * fit);
    drawPine(ctx, ox + (tree.x + 10) * fit, oy + (tree.y + 6) * fit);
  }
  ctx.strokeStyle = 'rgba(74, 50, 30, 0.26)';
  for (const hill of HILLS) {
    if (nearNode(hill.x, hill.y, 24)) continue;
    const x = ox + hill.x * fit;
    const y = oy + hill.y * fit;
    ctx.beginPath();
    ctx.arc(x, y, hill.w * fit, Math.PI, 0);
    ctx.stroke();
  }
  ctx.strokeStyle = 'rgba(62, 78, 86, 0.34)';
  ctx.lineWidth = Math.max(1.1, 1.6 * fit);
  for (const river of RIVERS) {
    ctx.beginPath();
    ctx.moveTo(ox + river[0][0] * fit, oy + river[0][1] * fit);
    for (let i = 1; i < river.length; i++) {
      const prev = river[i - 1];
      const next = river[i];
      ctx.quadraticCurveTo(
        ox + ((prev[0] + next[0]) / 2 + 8) * fit,
        oy + ((prev[1] + next[1]) / 2) * fit,
        ox + next[0] * fit,
        oy + next[1] * fit,
      );
    }
    ctx.stroke();
  }
  ctx.restore();
}

function drawLandmass(ctx: CanvasRenderingContext2D, points: Point[], ox: number, oy: number, fit: number, fill: string): void {
  const ripple = smoothCoast(points, 3);
  for (let i = 4; i >= 1; i--) {
    trace(ctx, offsetCoast(ripple, 6.5 * i), ox, oy, fit);
    ctx.strokeStyle = `rgba(58, 40, 24, ${0.16 + i * 0.05})`;
    ctx.lineWidth = Math.max(0.7, 0.95 * fit);
    ctx.stroke();
  }
  trace(ctx, points, ox, oy, fit);
  ctx.fillStyle = fill;
  ctx.fill();
  ctx.save();
  ctx.clip();
  ctx.strokeStyle = 'rgba(176, 132, 68, 0.38)';
  ctx.lineWidth = Math.max(6, 11 * fit);
  ctx.stroke();
  ctx.restore();
  trace(ctx, points, ox, oy, fit);
  ctx.strokeStyle = INK;
  ctx.lineWidth = Math.max(1.2, 1.7 * fit);
  ctx.lineJoin = 'round';
  ctx.stroke();
}

function drawVignette(ctx: CanvasRenderingContext2D, cssW: number, cssH: number): void {
  const gradient = ctx.createRadialGradient(cssW / 2, cssH / 2, Math.min(cssW, cssH) * 0.28, cssW / 2, cssH / 2, Math.max(cssW, cssH) * 0.72);
  gradient.addColorStop(0, 'rgba(42, 28, 16, 0)');
  gradient.addColorStop(1, 'rgba(42, 28, 16, 0.28)');
  ctx.fillStyle = gradient;
  ctx.fillRect(0, 0, cssW, cssH);
}

export function drawWorldAtlas(
  ctx: CanvasRenderingContext2D,
  cssW: number,
  cssH: number,
  ox: number,
  oy: number,
  fit: number,
): void {
  ctx.fillStyle = SEA;
  ctx.fillRect(0, 0, cssW, cssH);
  drawRhumb(ctx, cssW, cssH);

  const land = coasts();
  for (let i = 0; i < land.length; i++) {
    drawLandmass(ctx, land[i], ox, oy, fit, WORLD_CONTINENTS[i]?.fill ?? PARCHMENT);
  }
  for (const island of islands()) {
    drawLandmass(ctx, island, ox, oy, fit, '#dccba4');
  }

  ctx.save();
  ctx.beginPath();
  for (const poly of [...land, ...islands()]) {
    if (!poly.length) continue;
    ctx.moveTo(ox + poly[0].x * fit, oy + poly[0].y * fit);
    for (let i = 1; i < poly.length; i++) ctx.lineTo(ox + poly[i].x * fit, oy + poly[i].y * fit);
    ctx.closePath();
  }
  ctx.clip();
  drawTerrain(ctx, ox, oy, fit);
  ctx.restore();

  const pattern = grain(ctx);
  if (pattern) {
    ctx.save();
    ctx.globalAlpha = 0.22;
    ctx.fillStyle = pattern;
    ctx.fillRect(0, 0, cssW, cssH);
    ctx.restore();
  }
  drawVignette(ctx, cssW, cssH);
}

export function drawAtlasFog(
  ctx: CanvasRenderingContext2D,
  cssW: number,
  cssH: number,
  ox: number,
  oy: number,
  fit: number,
  openZones: Set<string>,
): void {
  const fog = document.createElement('canvas');
  fog.width = Math.max(1, Math.round(cssW));
  fog.height = Math.max(1, Math.round(cssH));
  const fogCtx = fog.getContext('2d');
  if (!fogCtx) return;
  fogCtx.fillStyle = 'rgba(196, 184, 158, 0.58)';
  fogCtx.fillRect(0, 0, cssW, cssH);
  fogCtx.fillStyle = 'rgba(226, 214, 186, 0.20)';
  for (let i = 0; i < 18; i++) {
    fogCtx.beginPath();
    fogCtx.ellipse(((i * 89) % cssW) + 12, ((i * 61) % cssH) + 10, 78, 30, (i % 5) * 0.3, 0, Math.PI * 2);
    fogCtx.fill();
  }
  fogCtx.globalCompositeOperation = 'destination-out';
  for (const zoneId of openZones) {
    const node = worldNodes().find((entry) => entry.id === zoneId);
    if (!node) continue;
    const x = ox + node.x * fit;
    const y = oy + node.y * fit;
    const radius = Math.max(68, 148 * fit);
    const gradient = fogCtx.createRadialGradient(x, y, radius * 0.34, x, y, radius);
    gradient.addColorStop(0, 'rgba(0, 0, 0, 1)');
    gradient.addColorStop(0.58, 'rgba(0, 0, 0, 0.78)');
    gradient.addColorStop(1, 'rgba(0, 0, 0, 0)');
    fogCtx.fillStyle = gradient;
    fogCtx.beginPath();
    fogCtx.arc(x, y, radius, 0, Math.PI * 2);
    fogCtx.fill();
  }
  ctx.drawImage(fog, 0, 0, cssW, cssH);
}

export function drawAtlasCompass(ctx: CanvasRenderingContext2D, x: number, y: number): void {
  drawCompassRose(ctx, x, y);
}

export const ATLAS_MAP_SIZE = WORLD_MAP_SIZE;
