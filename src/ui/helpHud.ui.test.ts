import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { createServer, type ViteDevServer } from 'vite';
import { chromium, type Browser, type Page } from 'playwright';

async function enterWorld(page: Page): Promise<void> {
  await page.waitForSelector('#menu-open', { state: 'attached', timeout: 30000 });
  await page.waitForFunction(() => Boolean((window as Window & { __aldmoorTest?: unknown }).__aldmoorTest), undefined, { timeout: 30000 });
  await page.evaluate(() => {
    const name = document.querySelector<HTMLInputElement>('#hero-name');
    if (name) {
      name.value = 'HelpHud';
      name.dispatchEvent(new Event('input', { bubbles: true }));
    }
    const enter = document.getElementById('enter') as HTMLButtonElement | null;
    if (enter) {
      enter.disabled = false;
      enter.click();
    }
  });
  await page.waitForFunction(() => document.getElementById('gate')?.hidden === true, undefined, { timeout: 30000 });
}

describe('v0.4.2 help and HUD', () => {
  let server: ViteDevServer;
  let browser: Browser;
  let origin = '';

  beforeAll(async () => {
    server = await createServer({ server: { host: '127.0.0.1', port: 0, strictPort: false }, logLevel: 'error' });
    await server.listen();
    const address = server.httpServer?.address();
    const port = typeof address === 'object' && address ? address.port : 5173;
    origin = `http://127.0.0.1:${port}`;
    browser = await chromium.launch();
  }, 60000);

  afterAll(async () => {
    await browser?.close();
    await server?.close();
  });

  it('keeps Help in the Menu with four tabs, hides the HUD mark by default, and can show a movable button', async () => {
    const page = await browser.newPage({ viewport: { width: 390, height: 844 } });
    await page.addInitScript(() => localStorage.clear());
    await page.goto(`${origin}/?debug=1`, { waitUntil: 'domcontentloaded' });
    await enterWorld(page);
    const hidden = await page.evaluate(() => {
      const dock = document.querySelector<HTMLElement>('#help-dock');
      return { hidden: dock?.hidden ?? true, hud: dock?.dataset.hud ?? '' };
    });
    expect(hidden.hidden).toBe(true);
    expect(hidden.hud).toBe('help');

    await page.click('#menu-open');
    await page.click('#menu-help');
    await page.waitForSelector('[data-sheet="help"]');
    const tabs = await page.locator('.help-tab').allTextContents();
    expect(tabs).toEqual(['Controls & Movement', 'Combat & Abilities', 'World & Cities', 'Saves & Tips']);
    await page.click('.help-tab[data-tab="combat"]');
    expect(await page.locator('.help-card').textContent()).toMatch(/rogue|Charm|action bar/i);

    await page.evaluate(() => {
      const hooks = (window as Window & { __aldmoorTest?: { openPanel: (id: string) => void } }).__aldmoorTest;
      hooks?.openPanel('settings');
    });
    await page.waitForSelector('[data-action="toggle-help-hud"]');
    await page.click('[data-action="toggle-help-hud"]');
    const shown = await page.evaluate(() => {
      const dock = document.querySelector<HTMLElement>('#help-dock');
      const button = document.querySelector('#help');
      return {
        hidden: dock?.hidden ?? true,
        hud: dock?.getAttribute('data-hud'),
        w: button?.getBoundingClientRect().width ?? 0,
      };
    });
    expect(shown.hidden).toBe(false);
    expect(shown.hud).toBe('help');
    expect(shown.w).toBeGreaterThanOrEqual(44);
    await page.close();
  }, 120000);
});
