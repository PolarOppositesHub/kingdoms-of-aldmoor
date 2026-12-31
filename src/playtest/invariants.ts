import { expect } from 'vitest';
import type { Page } from 'playwright';
import { saveBugShot, type HealthLog } from './harness';

export interface OverlapHit {
  a: string;
  b: string;
}

const HUD_SELECTORS: Array<[string, string]> = [
  ['menu', '#menu-open'],
  ['maps', '#maps'],
  ['pack', '#pack'],
  ['lock', '#hud-lock'],
  ['vitals', '[data-hud="vitals"]'],
  ['tracker', '#quest-tracker'],
  ['target', '#target-box'],
  ['pad', '[data-hud="pad"]'],
  ['util', '[data-hud="util"]'],
  ['next', '#next'],
  ['talk', '#talk'],
  ['item', '#item'],
  ['torch', '#torch-place'],
  ['atk', '.atk'],
  ['log', '#log'],
  ['place', '#place'],
  ['toast', '#toast'],
  ['minimap', '#minimap'],
];

export async function hudOverlaps(page: Page): Promise<OverlapHit[]> {
  return page.evaluate((selectors) => {
    const visible = (el: Element | null) => {
      if (!(el instanceof HTMLElement) || el.hidden) return null;
      const style = getComputedStyle(el);
      if (style.display === 'none' || style.visibility === 'hidden' || Number(style.opacity) === 0) return null;
      const box = el.getBoundingClientRect();
      if (box.width < 2 || box.height < 2) return null;
      return box;
    };
    const hits = (a: DOMRect, b: DOMRect) =>
      a.left < b.right - 1 && a.right > b.left + 1 && a.top < b.bottom - 1 && a.bottom > b.top + 1;
    const boxes = selectors
      .map(([name, sel]) => {
        const box = visible(document.querySelector(sel));
        return box ? { name, box } : null;
      })
      .filter((row): row is { name: string; box: DOMRect } => Boolean(row));
    const found: Array<{ a: string; b: string }> = [];
    for (let i = 0; i < boxes.length; i += 1) {
      for (let j = i + 1; j < boxes.length; j += 1) {
        const left = boxes[i]!;
        const right = boxes[j]!;
        if (left.name === 'util' && ['next', 'talk', 'item', 'torch', 'atk'].includes(right.name)) continue;
        if (right.name === 'util' && ['next', 'talk', 'item', 'torch', 'atk'].includes(left.name)) continue;
        if (left.name === 'vitals' && right.name === 'place') continue;
        if (right.name === 'vitals' && left.name === 'place') continue;
        if (hits(left.box, right.box)) found.push({ a: left.name, b: right.name });
      }
    }
    const sheet = document.querySelector<HTMLElement>('#panel:not([hidden]) .sheet, [data-sheet]:not([hidden])');
    if (sheet) {
      const sheetBox = visible(sheet);
      const close = sheet.querySelector<HTMLElement>('[data-action="close"], .sheet-x');
      const closeBox = visible(close);
      if (sheetBox && closeBox && (closeBox.right < sheetBox.left - 2 || closeBox.left > sheetBox.right + 2 || closeBox.bottom < sheetBox.top - 2 || closeBox.top > sheetBox.bottom + 2)) {
        found.push({ a: 'sheet', b: 'close-off-sheet' });
      }
    }
    return found;
  }, HUD_SELECTORS);
}

export async function textSelectReport(page: Page): Promise<{ hudNone: boolean; inputText: boolean }> {
  return page.evaluate(() => {
    const hud = document.querySelector('#hud');
    const hudSelect = hud ? getComputedStyle(hud).userSelect : 'none';
    const field = document.querySelector('input, textarea');
    const inputSelect = field ? getComputedStyle(field).userSelect : 'text';
    return { hudNone: hudSelect === 'none', inputText: !field || inputSelect === 'text' || inputSelect === 'auto' };
  });
}

export async function assertNoSelect(page: Page, label: string): Promise<void> {
  const report = await textSelectReport(page);
  expect(report.hudNone, `${label} HUD user-select`).toBe(true);
}

export async function assertHealth(page: Page, health: HealthLog, label: string): Promise<void> {
  const problems = [...health.pageErrors, ...health.consoleErrors, ...health.failedRequests];
  if (problems.length) await saveBugShot(page, `${label}-health`);
  expect(health.pageErrors, `${label} pageerror`).toEqual([]);
  expect(health.consoleErrors, `${label} console.error`).toEqual([]);
  expect(health.failedRequests, `${label} failed assets`).toEqual([]);
}

export async function assertHudClear(page: Page, label: string): Promise<void> {
  const hits = await hudOverlaps(page);
  if (hits.length) await saveBugShot(page, `${label}-overlap`);
  expect(hits, `${label} HUD overlap ${hits.map((hit) => `${hit.a}/${hit.b}`).join(', ')}`).toEqual([]);
}

export async function playerOnMap(page: Page): Promise<{ inside: boolean; blocked: boolean; x: number; y: number; zoneId: string }> {
  return page.evaluate(() => {
    const api = (window as unknown as Window & {
      __ALDMOOR__: {
        getState: () => { zoneId: string; playerId: string; actors: Array<{ id: string; x: number; y: number }> };
        map: { width: number; height: number; tileWidth: number; collision: number[] };
      };
    }).__ALDMOOR__;
    const state = api.getState();
    const player = state.actors.find((actor) => actor.id === state.playerId)!;
    const map = api.map;
    const maxX = map.width * map.tileWidth;
    const maxY = map.height * map.tileWidth;
    const inside = player.x >= 0 && player.y >= 0 && player.x <= maxX && player.y <= maxY;
    const tx = Math.floor(player.x / map.tileWidth);
    const ty = Math.floor(player.y / map.tileWidth);
    const blocked = tx < 0 || ty < 0 || tx >= map.width || ty >= map.height || map.collision[ty * map.width + tx] === 1;
    return { inside, blocked, x: player.x, y: player.y, zoneId: state.zoneId };
  });
}
