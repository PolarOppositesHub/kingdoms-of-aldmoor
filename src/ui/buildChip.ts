/** Where the optional on-screen build label may sit. */
import { BUILD_LABEL } from '../game/buildId';
import { SHOW_BUILD_KEY, readPlayToggle } from '../game/playSettings';

export interface ChipBox {
  x: number;
  y: number;
  w: number;
  h: number;
}

export function boxesOverlap(a: ChipBox, b: ChipBox): boolean {
  return a.w > 0 && a.h > 0 && b.w > 0 && b.h > 0 && a.x < b.x + b.w && a.x + a.w > b.x && a.y < b.y + b.h && a.y + a.h > b.y;
}

/**
 * First clear spot, scanning from the bottom-left upward.
 * The top-right exclusion zone and the HUD blocks are refused.
 * If the screen is full, the label sits just below that corner, on the left.
 */
export function pickBuildChipPosition(
  viewW: number,
  viewH: number,
  chipW: number,
  chipH: number,
  blocks: readonly ChipBox[],
  exclusion: ChipBox,
): { x: number; y: number } {
  const margin = 6;
  const gap = 4;
  const width = Math.max(1, chipW);
  const height = Math.max(1, chipH);
  const grown = (block: ChipBox): ChipBox => ({ x: block.x - gap, y: block.y - gap, w: block.w + gap * 2, h: block.h + gap * 2 });
  const fits = (box: ChipBox) =>
    box.x >= margin &&
    box.y >= margin &&
    box.x + box.w <= viewW - margin &&
    box.y + box.h <= viewH - margin &&
    !boxesOverlap(box, grown(exclusion)) &&
    blocks.every((block) => !boxesOverlap(box, grown(block)));

  const step = 8;
  const maxX = Math.max(margin, viewW - width - margin);
  const minY = margin;
  for (let y = Math.max(minY, viewH - height - margin); y >= minY; y -= step) {
    for (let x = margin; x <= maxX; x += step) {
      const box = { x, y, w: width, h: height };
      if (fits(box)) return { x, y };
    }
  }
  return { x: margin, y: Math.min(Math.max(margin, exclusion.h + margin), Math.max(margin, viewH - height - margin)) };
}

const BLOCKS = [
  '#quest-tracker',
  '[data-hud="vitals"]',
  '[data-hud="hotbar-a"]',
  '[data-hud="hotbar-b"]',
  '[data-hud="pad"]',
  '[data-hud="target"]',
  '[data-hud="log"]',
  '.actions',
  '#menu-open',
  '#help',
  '#hud-lock',
  '#toast',
  '#level-up',
];

function blockOf(el: Element | null): ChipBox | null {
  if (!(el instanceof HTMLElement) || el.hidden) return null;
  const style = getComputedStyle(el);
  if (style.display === 'none' || style.visibility === 'hidden') return null;
  const rect = el.getBoundingClientRect();
  if (rect.width < 1 || rect.height < 1) return null;
  return { x: rect.x, y: rect.y, w: rect.width, h: rect.height };
}

/** Show or hide the build label and keep it off the HUD and the dead corner. */
export function syncBuildChip(): void {
  const chip = document.getElementById('build-chip');
  if (!chip) return;
  if (!readPlayToggle(SHOW_BUILD_KEY)) {
    chip.hidden = true;
    return;
  }
  chip.hidden = false;
  if (chip.textContent !== BUILD_LABEL) chip.textContent = BUILD_LABEL;
  const rect = chip.getBoundingClientRect();
  const chipW = Math.max(8, Math.ceil(rect.width));
  const chipH = Math.max(8, Math.ceil(rect.height));
  const root = getComputedStyle(document.documentElement);
  const zoneW = parseFloat(root.getPropertyValue('--exclusion-w')) || 120;
  const zoneH = parseFloat(root.getPropertyValue('--exclusion-h')) || 48;
  const blocks = BLOCKS.map((selector) => blockOf(document.querySelector(selector))).filter((box): box is ChipBox => box !== null);
  const spot = pickBuildChipPosition(window.innerWidth, window.innerHeight, chipW, chipH, blocks, {
    x: window.innerWidth - zoneW,
    y: 0,
    w: zoneW,
    h: zoneH,
  });
  chip.style.left = `${spot.x}px`;
  chip.style.top = `${spot.y}px`;
}
