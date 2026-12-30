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

type Viewport = { width: number; height: number; top: number; right: number; bottom: number; left: number };

function bare(width: number, height: number): Viewport {
  return { width, height, top: 0, right: 0, bottom: 0, left: 0 };
}

/** Top status bar plus a top-right corner inset, the shape of an unfolded portrait screen. */
function corner(width: number, height: number, top = 59, right = 47): Viewport {
  return { width, height, top, right, bottom: 34, left: 0 };
}

const VIEWPORTS: Viewport[] = [
  bare(320, 700),
  bare(340, 760),
  bare(375, 667),
  bare(390, 844),
  bare(844, 390),
  bare(1024, 768),
  bare(820, 1180),
  ...DUO.foldedPortrait.map(([width, height]) => bare(width, height)),
  ...DUO.foldedLandscape.map(([width, height]) => bare(width, height)),
  ...DUO.unfoldedPortrait.map(([width, height]) => bare(width, height)),
  ...DUO.unfoldedLandscape.map(([width, height]) => bare(width, height)),
  // Short portrait where the map buttons used to be placed on top of Menu.
  bare(320, 390),
  bare(340, 390),
  corner(360, 580, 47, 0),
  // Unfolded portrait: tall and wide, menu at the top. Status bar and a right corner inset.
  corner(669, 902, 59, 0),
  corner(669, 951, 59, 47),
  corner(832, 1036),
  corner(900, 1100),
  corner(1024, 1366, 24, 0),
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
    await page.waitForSelector('#menu-open', { state: 'attached', timeout: 45000 });
  }, 120000);

  afterAll(async () => {
    await browser?.close();
    await server?.close();
  });

  it('hits every primary HUD button at its center, clear of the safe area', async () => {
    for (const view of VIEWPORTS) {
      await page.setViewportSize({ width: view.width, height: view.height });
      const misses = await page.evaluate((inset) => {
        const gate = document.getElementById('gate');
        if (gate) gate.hidden = true;
        const toast = document.getElementById('toast');
        if (toast) toast.hidden = true;
        const root = document.documentElement;
        root.style.setProperty('--sat', `${inset.top}px`);
        root.style.setProperty('--sar', `${inset.right}px`);
        root.style.setProperty('--sab', `${inset.bottom}px`);
        root.style.setProperty('--sal', `${inset.left}px`);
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
        const selectors = ['#menu-open', '#maps', '#pack', '#next', '#talk', '#item', '#torch-place', '#help', '#hud-lock', '.sit-btn', '.atk', '.spell'];
        const found: string[] = [];
        const safe = {
          left: inset.left,
          top: inset.top,
          right: window.innerWidth - inset.right,
          bottom: window.innerHeight - inset.bottom,
        };
        for (const button of document.querySelectorAll<HTMLElement>(selectors.join(','))) {
          if (button.closest('#gate, #panel, #game-menu')) continue;
          const style = getComputedStyle(button);
          if (style.display === 'none' || style.visibility === 'hidden') continue;
          const rect = button.getBoundingClientRect();
          if (rect.width < 2 || rect.height < 2) continue;
          const label = button.id || button.getAttribute('aria-label') || button.className;
          const x = rect.left + rect.width / 2;
          const y = rect.top + rect.height / 2;
          const top = document.elementFromPoint(x, y);
          const owns = top === button || (top ? button.contains(top) : false);
          if (!owns) found.push(`${label} -> ${nameOf(top)}`);
          if (rect.left < safe.left - 0.5 || rect.top < safe.top - 0.5 || rect.right > safe.right + 0.5 || rect.bottom > safe.bottom + 0.5) {
            found.push(`${label} outside safe area ${Math.round(rect.left)},${Math.round(rect.top)} ${Math.round(rect.width)}x${Math.round(rect.height)}`);
          }
        }
        const menu = document.getElementById('menu-open');
        if (menu) {
          const rect = menu.getBoundingClientRect();
          for (const [x, y, spot] of [
            [rect.left + 4, rect.top + 4, 'tl'],
            [rect.right - 4, rect.top + 4, 'tr'],
            [rect.left + 4, rect.bottom - 4, 'bl'],
            [rect.right - 4, rect.bottom - 4, 'br'],
          ] as const) {
            const hit = document.elementFromPoint(x, y);
            if (hit !== menu && !menu.contains(hit)) found.push(`menu ${spot} -> ${nameOf(hit)}`);
          }
        }
        return found;
      }, view);
      expect(misses, `${view.width}x${view.height} top ${view.top} right ${view.right}`).toEqual([]);
    }
  }, 60000);
});
