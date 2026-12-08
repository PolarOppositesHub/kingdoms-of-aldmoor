import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { createServer, type ViteDevServer } from 'vite';
import { chromium, type Browser, type Page } from 'playwright';
import { copyFileSync, mkdirSync } from 'node:fs';

const PORT = 4188;
const VIEWPORTS: Array<[number, number]> = [
  [320, 700],
  [340, 760],
  [375, 667],
  [390, 844],
  [844, 390],
  [1024, 768],
  [820, 1180],
  [1440, 900],
];

let server: ViteDevServer;
let browser: Browser;

async function enterWorld(page: Page): Promise<void> {
  await page.goto(`http://127.0.0.1:${PORT}/?debug=1`, { waitUntil: 'domcontentloaded' });
  await page.waitForFunction(() => (window as unknown as { __ALDMOOR__?: unknown }).__ALDMOOR__, undefined, { timeout: 20000 });
  await page.click('#new-btn');
  await page.click('#random-name');
  await page.click('#enter');
  await page.waitForFunction(() => document.getElementById('gate')?.hidden === true, undefined, { timeout: 10000 });
}

async function stockBags(page: Page): Promise<void> {
  await page.evaluate(() => {
    const api = (window as unknown as { __ALDMOOR__: { getState: () => any; push: (intent: { type: string; quiet?: boolean }) => void } }).__ALDMOOR__;
    const state = api.getState();
    const goods = ['iron_helm', 'wool_bandage', 'iron_breastplate', 'bearded_handaxe', 'trail_ration', 'yarrow_draught', 'iron_shield', 'leather_cap'];
    for (let bag = 0; bag < 6; bag += 1) {
      state.bags[bag] = {
        itemId: 'hide_satchel',
        slots: Array.from({ length: 8 }, (_, slot) => ({ itemId: goods[(bag + slot) % goods.length]!, qty: slot === 1 ? 4 : 1 })),
      };
    }
    state.equipment.head = 'iron_helm';
    api.push({ type: 'openPack' });
  });
  await page.waitForSelector('[data-sheet="character"]', { timeout: 5000 });
  await page.waitForSelector('[data-sheet="bags"] .bag-cell[data-item]', { timeout: 5000 });
}

async function measure(page: Page): Promise<{ overflow: string[]; tops: number[] }> {
  return page.evaluate(() => {
    const nodes = [...document.querySelectorAll<HTMLElement>('[data-sheet="character"], [data-sheet="bags"], [data-sheet="merchant"], [data-sheet="gear"], [data-sheet="character"] .sheet-body, [data-sheet="bags"] .sheet-body, [data-sheet="merchant"] .sheet-body, [data-sheet="gear"] .sheet-body, #item-popover')];
    const overflow = nodes
      .filter((node) => !node.hidden && node.scrollHeight > node.clientHeight + 1)
      .map((node) => `${node.dataset.sheet ?? node.id} ${node.className} ${node.scrollHeight}>${node.clientHeight}`);
    return { overflow, tops: nodes.map((node) => node.scrollTop) };
  });
}

describe('inventory windows do not scroll', () => {
  beforeAll(async () => {
    server = await createServer({ server: { port: PORT, strictPort: true, host: '127.0.0.1' } });
    await server.listen();
    browser = await chromium.launch();
  }, 30000);

  afterAll(async () => {
    await browser?.close();
    await server?.close();
  });

  it('keeps every inventory and merchant sheet inside itself, and a tap does not move the scroll', async () => {
    mkdirSync('/opt/cursor/artifacts', { recursive: true });
    const page = await browser.newPage({ viewport: { width: 390, height: 844 }, hasTouch: true });
    const errors: string[] = [];
    page.on('pageerror', (error) => errors.push(String(error)));
    await enterWorld(page);
    await stockBags(page);

    for (const [index, [width, height]] of VIEWPORTS.entries()) {
      await page.setViewportSize({ width, height });
      await page.waitForTimeout(250);
      const fit = await measure(page);
      expect(fit.overflow, `${width}x${height} inventory`).toEqual([]);
      const placed = await page.evaluate(() =>
        [...document.querySelectorAll<HTMLElement>('[data-sheet="character"], [data-sheet="bags"]')].map((sheet) => {
          const box = sheet.getBoundingClientRect();
          return { kind: sheet.dataset.sheet, right: box.right, bottom: box.bottom, top: box.top, left: box.left };
        }),
      );
      for (const sheet of placed) {
        expect(sheet.left, `${width}x${height} ${sheet.kind}`).toBeGreaterThanOrEqual(-1);
        expect(sheet.top, `${width}x${height} ${sheet.kind}`).toBeGreaterThanOrEqual(-1);
        expect(sheet.right, `${width}x${height} ${sheet.kind}`).toBeLessThanOrEqual(width + 1);
        expect(sheet.bottom, `${width}x${height} ${sheet.kind}`).toBeLessThanOrEqual(height + 1);
      }
      const before = fit.tops;
      const filled = page.locator('[data-sheet="bags"] .bag-cell[data-item]:not([data-item=""])');
      const count = await filled.count();
      const cell = filled.nth(count ? index % count : 0);
      const label = (await cell.getAttribute('aria-label')) ?? '';
      const itemName = label.split(',')[0] ?? '';
      const opened = async () => {
        await cell.evaluate((node) => (node as HTMLButtonElement).click());
        await page.waitForFunction((name) => {
          const tip = document.getElementById('item-popover');
          return Boolean(tip && !tip.hidden && name && tip.textContent?.toLowerCase().includes(name.toLowerCase()));
        }, itemName, { timeout: 4000 });
      };
      try {
        await opened();
      } catch {
        await opened();
      }
      const after = await measure(page);
      expect(after.overflow, `${width}x${height} after tap`).toEqual([]);
      expect(after.tops, `${width}x${height} scroll`).toEqual(before);
      const head = await page.evaluate(() => {
        const slot = document.querySelector('.slot-head')?.getBoundingClientRect();
        const doll = document.querySelector('.doll-stage')?.getBoundingClientRect();
        if (!slot || !doll) return 'missing';
        const clear = slot.right <= doll.left + 1 || slot.left >= doll.right - 1 || slot.bottom <= doll.top + 1 || slot.top >= doll.bottom - 1;
        return clear ? 'clear' : `slot ${Math.round(slot.left)},${Math.round(slot.top)} ${Math.round(slot.width)}x${Math.round(slot.height)} doll ${Math.round(doll.left)},${Math.round(doll.top)} ${Math.round(doll.width)}x${Math.round(doll.height)}`;
      });
      expect(head, `${width}x${height} head slot`).toBe('clear');
      const tiny = await page.evaluate(() => {
        const visible = (button: HTMLElement) => {
          const box = button.getBoundingClientRect();
          return box.width > 0 && box.height > 0 && getComputedStyle(button).visibility !== 'hidden';
        };
        return [...document.querySelectorAll<HTMLElement>('[data-sheet="character"] button, [data-sheet="bags"] button, #item-popover button')]
          .filter(visible)
          .filter((button) => {
            const box = button.getBoundingClientRect();
            return box.width < 43.5 || box.height < 43.5;
          })
          .map((button) => `${button.getAttribute('aria-label') ?? button.textContent} ${Math.round(button.getBoundingClientRect().width)}x${Math.round(button.getBoundingClientRect().height)}`);
      });
      expect(tiny, `${width}x${height} buttons`).toEqual([]);
      if ([390, 320, 844, 1024, 820].includes(width)) {
        const name = width === 1024 ? 'ipad-landscape' : width === 820 ? 'ipad-portrait' : `${width}x${height}`;
        await page.screenshot({ path: `/opt/cursor/artifacts/inventory-${name}.png` });
      }
    }

    await page.setViewportSize({ width: 390, height: 844 });
    await page.evaluate(() => {
      const api = (window as unknown as { __ALDMOOR__: { getState: () => any } }).__ALDMOOR__;
      const state = api.getState();
      const npc = state.actors.find((actor: { kind: string; defId: string; id: string }) => actor.kind === 'npc');
      if (!npc) throw new Error('no npc');
      npc.defId = 'ivar';
      state.ui = { panel: 'merchant', npcId: npc.id, nodeId: null, title: null, body: null };
    });
    await page.waitForSelector('[data-sheet="merchant"] .shop-row');
    for (const [width, height] of VIEWPORTS) {
      await page.setViewportSize({ width, height });
      await page.waitForTimeout(80);
      const fit = await measure(page);
      expect(fit.overflow, `${width}x${height} merchant`).toEqual([]);
      const before = fit.tops;
      await page.locator('[data-sheet="merchant"] .inspect-name').first().evaluate((node) => (node as HTMLButtonElement).click());
      await page.waitForTimeout(50);
      const after = await measure(page);
      expect(after.tops, `${width}x${height} merchant tap`).toEqual(before);
      expect(after.overflow, `${width}x${height} merchant popover`).toEqual([]);
    }
    expect(errors, errors.join('\n')).toEqual([]);
    await page.close();

    const context = await browser.newContext({
      viewport: { width: 390, height: 844 },
      hasTouch: true,
      recordVideo: { dir: '/tmp/inventory-video', size: { width: 390, height: 844 } },
    });
    const videoPage = await context.newPage();
    await enterWorld(videoPage);
    await stockBags(videoPage);
    await videoPage.waitForTimeout(400);
    const filled = videoPage.locator('[data-sheet="bags"] .bag-cell[data-item]:not([data-item=""])');
    await filled.nth(0).click();
    await videoPage.waitForTimeout(700);
    if ((await filled.count()) > 1) await filled.nth(1).click({ force: true });
    await videoPage.waitForTimeout(400);
    const nextPage = videoPage.locator('[data-action="bag-page"][data-dir="1"]');
    if (await nextPage.count()) await nextPage.click({ force: true });
    await videoPage.waitForTimeout(700);
    if (await filled.count()) await filled.nth(0).click({ force: true });
    await videoPage.waitForTimeout(800);
    const video = videoPage.video();
    await videoPage.close();
    await context.close();
    const recorded = await video?.path();
    if (recorded) copyFileSync(recorded, '/opt/cursor/artifacts/inventory-tap-390x844.webm');
  }, 120000);
});
