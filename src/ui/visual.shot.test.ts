/**
 * Screenshot and geometry checks for the HUD and the main windows.
 * Runs in vitest with Playwright. `UPDATE_SHOTS=1` writes baselines.
 */
import { mkdirSync, readFileSync, writeFileSync, existsSync } from 'node:fs';
import { join } from 'node:path';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { createServer, type ViteDevServer } from 'vite';
import { chromium, type Browser, type Page } from 'playwright';
import { PNG } from 'pngjs';

const VIEWS = [
  [320, 700],
  [340, 760],
  [375, 667],
  [390, 844],
  [844, 390],
  [669, 902],
  [1024, 1366],
  [1366, 1024],
  [1440, 900],
] as const;

const ROOT = join(process.cwd(), 'src/ui/visual');

function shotName(width: number, height: number, screen: string): string {
  const folder = width === 1024 && height === 1366 ? 'ipad-1024x1366' : width === 1366 && height === 1024 ? 'ipad-1366x1024' : width === 1440 ? 'desktop-1440x900' : `${width}x${height}`;
  return join(ROOT, folder, `${screen}.png`);
}

function diffRatio(left: PNG, right: PNG): number {
  if (left.width !== right.width || left.height !== right.height) return 1;
  let changed = 0;
  const total = left.width * left.height;
  for (let i = 0; i < left.data.length; i += 4) {
    if (Math.abs(left.data[i] - right.data[i]) > 18 || Math.abs(left.data[i + 1] - right.data[i + 1]) > 18 || Math.abs(left.data[i + 2] - right.data[i + 2]) > 18) changed += 1;
  }
  return changed / total;
}

async function settle(page: Page): Promise<void> {
  await page.evaluate(async () => {
    await document.fonts.ready;
    const hooks = (window as Window & { __aldmoorTest?: { refit: () => void } }).__aldmoorTest;
    hooks?.refit();
  });
  await page.waitForTimeout(80);
}

describe('HUD screenshot regression', () => {
  let server: ViteDevServer;
  let browser: Browser;
  let page: Page;
  let port = 5173;

  beforeAll(async () => {
    server = await createServer({ server: { host: '127.0.0.1', port: 0, strictPort: false }, logLevel: 'error' });
    await server.listen();
    const address = server.httpServer?.address();
    port = typeof address === 'object' && address ? address.port : 5173;
    browser = await chromium.launch();
    page = await browser.newPage();
    await page.addInitScript(() => localStorage.clear());
    await page.goto(`http://127.0.0.1:${port}/?debug=1`, { waitUntil: 'domcontentloaded' });
    await page.waitForSelector('#menu-open', { timeout: 30000 });
    await page.evaluate(() => {
      const name = document.querySelector<HTMLInputElement>('#hero-name');
      if (name) {
        name.value = 'Bram';
        name.dispatchEvent(new Event('input', { bubbles: true }));
      }
      const enter = document.getElementById('enter') as HTMLButtonElement | null;
      if (enter) {
        enter.disabled = false;
        enter.click();
      }
    });
    await page.waitForFunction(() => document.getElementById('gate')?.hidden === true, undefined, { timeout: 20000 });
    await page.waitForFunction(() => (document.querySelector('#place')?.textContent ?? '').includes(' - '), undefined, { timeout: 20000 });
  }, 90000);

  afterAll(async () => {
    await browser?.close();
    await server?.close();
  });

  for (const [width, height] of VIEWS) {
    it(`keeps the HUD tappable at ${width}x${height}`, async () => {
      await page.setViewportSize({ width, height });
      await page.keyboard.press('Escape');
      await settle(page);
      const hud = await page.evaluate(() => {
        const zoneW = parseFloat(getComputedStyle(document.documentElement).getPropertyValue('--exclusion-w')) || 120;
        const zoneH = parseFloat(getComputedStyle(document.documentElement).getPropertyValue('--exclusion-h')) || 48;
        const zone = { x: window.innerWidth - zoneW, y: 0, w: zoneW, h: zoneH };
        const hits = (el: Element | null) => {
          if (!el) return null;
          const rect = el.getBoundingClientRect();
          return { w: rect.width, h: rect.height, x: rect.x, y: rect.y };
        };
        const overlap = (a: { x: number; y: number; w: number; h: number } | null) =>
          Boolean(a && a.x < zone.x + zone.w && a.x + a.w > zone.x && a.y < zone.y + zone.h && a.y + a.h > zone.y);
        const lockEl = document.querySelector('#hud-lock');
        const lockStyle = lockEl ? getComputedStyle(lockEl) : null;
        const hot = document.querySelector('.hotbar-b');
        const hotStyle = hot ? getComputedStyle(hot) : null;
        const orbs = [...document.querySelectorAll('.arc .orb')]
          .filter((orb) => getComputedStyle(orb).display !== 'none')
          .map((orb) => {
            const rect = orb.getBoundingClientRect();
            return { w: rect.width, h: rect.height };
          });
        return {
          place: document.querySelector('#place')?.textContent ?? '',
          lock: hits(document.querySelector('#hud-lock')),
          lockDisplay: lockStyle?.display ?? '',
          lockParent: lockEl?.parentElement ? getComputedStyle(lockEl.parentElement).display : '',
          help: hits(document.querySelector('#help')),
          menu: hits(document.querySelector('#menu-open')),
          lockInZone: overlap(hits(document.querySelector('#hud-lock'))),
          helpInZone: overlap(hits(document.querySelector('#help'))),
          menuInZone: overlap(hits(document.querySelector('#menu-open'))),
          hotImage: hotStyle?.backgroundImage ?? '',
          orbs,
        };
      });
      expect(hud.place).toMatch(/ - /);
      expect(hud.lock && hud.lock.w).toBeGreaterThanOrEqual(44);
      expect(hud.lock && hud.lock.h).toBeGreaterThanOrEqual(44);
      expect(hud.help && hud.help.w).toBeGreaterThanOrEqual(44);
      expect(hud.help && hud.help.h).toBeGreaterThanOrEqual(44);
      expect(hud.menu && hud.menu.h).toBeGreaterThanOrEqual(44);
      expect(hud.lockInZone).toBe(false);
      expect(hud.helpInZone).toBe(false);
      expect(hud.menuInZone).toBe(false);
      const phone = Math.min(width, height) <= 500 && Math.max(width, height) <= 1000;
      if (phone) {
        expect(hud.orbs.length).toBeGreaterThan(0);
        for (const orb of hud.orbs) {
          expect(Math.round(orb.w)).toBeGreaterThanOrEqual(44);
          expect(Math.round(orb.h)).toBeGreaterThanOrEqual(44);
        }
      }
      expect(hud.hotImage === 'none' || !hud.hotImage.includes('repeating-linear-gradient')).toBe(true);

      const png = await page.screenshot({ type: 'png' });
      const path = shotName(width, height, 'hud');
      if (process.env.UPDATE_SHOTS === '1' || !existsSync(path)) {
        mkdirSync(join(path, '..'), { recursive: true });
        if (process.env.UPDATE_SHOTS === '1') writeFileSync(path, png);
      } else {
        const baseline = PNG.sync.read(readFileSync(path));
        const current = PNG.sync.read(png);
        expect(diffRatio(current, baseline), path).toBeLessThan(0.08);
      }
    }, 30000);
  }

  it('opens the main windows without clipping the first row', async () => {
    await page.setViewportSize({ width: 390, height: 844 });
    for (const id of ['journal', 'book', 'settings', 'controls'] as const) {
      await page.evaluate((panel) => {
        const hooks = (window as Window & { __aldmoorTest?: { openPanel: (name: string) => void } }).__aldmoorTest;
        hooks?.openPanel(panel);
      }, id);
      await settle(page);
      const box = await page.evaluate((panel) => {
        const sheet = document.querySelector(`[data-sheet="${panel}"]`);
        if (!sheet) return null;
        const rect = sheet.getBoundingClientRect();
        return { w: rect.width, h: rect.height, y: rect.y, text: sheet.textContent ?? '' };
      }, id);
      expect(box, id).toBeTruthy();
      expect(box!.h, id).toBeGreaterThan(120);
      expect(box!.y, id).toBeGreaterThanOrEqual(40);
      if (id === 'journal') expect(box!.text).toMatch(/Valdoria Road/);
      if (id === 'controls') expect(box!.text).toMatch(/Zoom/);
      if (id === 'settings') expect(box!.text).toMatch(/Report a bug/);
    }
  }, 30000);
});
