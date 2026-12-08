import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { createServer, type ViteDevServer } from 'vite';
import { chromium, type Browser, type Page } from 'playwright';

/**
 * CSS viewports from WebKit, “WebKit Features for Safari 27.1” (23 Oct 2026).
 * Width is constant. SVH is the height with Safari’s controls showing; LVH is
 * the height with them collapsed. https://webkit.org/blog/18486/webkit-features-for-safari-27-1/
 */
const DUO = {
  foldedPortrait: [
    [382, 580],
    [382, 618],
  ],
  foldedLandscape: [
    [594, 368],
    [594, 406],
  ],
  unfoldedPortrait: [
    [669, 867],
    [669, 902],
  ],
  unfoldedLandscape: [
    [951, 585],
    [951, 620],
  ],
} as const;

const VIEWPORTS: Array<[number, number, number]> = [
  [320, 700, 0],
  [340, 760, 0],
  [375, 667, 0],
  [390, 844, 0],
  [844, 390, 0],
  [1024, 768, 0],
  [820, 1180, 0],
  ...DUO.foldedPortrait.map(([width, height]) => [width, height, 0] as [number, number, number]),
  ...DUO.foldedLandscape.map(([width, height]) => [width, height, 0] as [number, number, number]),
  ...DUO.unfoldedPortrait.map(([width, height]) => [width, height, 0] as [number, number, number]),
  ...DUO.unfoldedLandscape.map(([width, height]) => [width, height, 0] as [number, number, number]),
  // Short portrait where the map buttons used to be placed on top of Menu.
  [320, 390, 0],
  [340, 390, 0],
  [360, 580, 47],
];

describe('hud button hit testing', () => {
  let server: ViteDevServer;
  let browser: Browser;
  let page: Page;

  beforeAll(async () => {
    server = await createServer({
      server: { host: '127.0.0.1', port: 0, strictPort: false },
      logLevel: 'error',
    });
    await server.listen();
    const address = server.httpServer?.address();
    const port = typeof address === 'object' && address ? address.port : 5173;
    browser = await chromium.launch();
    page = await browser.newPage();
    await page.addInitScript(() => localStorage.clear());
    await page.goto(`http://127.0.0.1:${port}/?debug=1`, { waitUntil: 'domcontentloaded' });
    await page.waitForSelector('#menu-open', { timeout: 20000 });
  }, 60000);

  afterAll(async () => {
    await browser?.close();
    await server?.close();
  });

  it('hits every primary HUD button at its center', async () => {
    for (const [width, height, topInset] of VIEWPORTS) {
      await page.setViewportSize({ width, height });
      const misses = await page.evaluate((inset) => {
        const gate = document.getElementById('gate');
        if (gate) gate.hidden = true;
        const toast = document.getElementById('toast');
        if (toast) toast.hidden = true;
        const root = document.documentElement;
        root.style.setProperty('--sat', `${inset}px`);
        root.style.setProperty('--sab', inset ? '34px' : '0px');
        root.style.setProperty('--sal', '0px');
        root.style.setProperty('--sar', '0px');
        window.dispatchEvent(new Event('resize'));
        const nameOf = (el: Element | null) => {
          if (!el) return 'null';
          const id = (el as HTMLElement).id ? `#${(el as HTMLElement).id}` : '';
          const cls =
            typeof (el as HTMLElement).className === 'string'
              ? `.${(el as HTMLElement).className.trim().split(/\s+/).slice(0, 2).join('.')}`
              : '';
          return `${el.tagName.toLowerCase()}${id}${cls}`;
        };
        const selectors = ['#menu-open', '#maps', '#pack', '#next', '#talk', '#item', '#help', '#hud-lock', '.sit-btn', '.atk', '.spell'];
        const found: string[] = [];
        for (const button of document.querySelectorAll<HTMLElement>(selectors.join(','))) {
          if (button.closest('#gate, #panel, #game-menu')) continue;
          const style = getComputedStyle(button);
          if (style.display === 'none' || style.visibility === 'hidden') continue;
          const rect = button.getBoundingClientRect();
          if (rect.width < 2 || rect.height < 2) continue;
          const x = rect.left + rect.width / 2;
          const y = rect.top + rect.height / 2;
          const top = document.elementFromPoint(x, y);
          const owns = top === button || (top ? button.contains(top) : false);
          const label = button.id || button.getAttribute('aria-label') || button.className;
          if (!owns) found.push(`${label} -> ${nameOf(top)}`);
        }
        const menu = document.getElementById('menu-open');
        const row = document.querySelector<HTMLElement>('.menu-row');
        if (menu && row) {
          const rect = row.getBoundingClientRect();
          const edge = document.elementFromPoint(rect.right - 6, rect.top + rect.height / 2);
          if (edge !== menu && !menu.contains(edge)) found.push(`menu edge -> ${nameOf(edge)}`);
        }
        return found;
      }, topInset);
      expect(misses, `${width}x${height} safe-top ${topInset}`).toEqual([]);
    }
  }, 60000);
});
