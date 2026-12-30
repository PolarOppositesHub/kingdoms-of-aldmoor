import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { createServer, type ViteDevServer } from 'vite';
import { chromium, type Browser, type Page } from 'playwright';

const VIEWS = [
  [320, 700],
  [340, 760],
  [375, 667],
  [390, 844],
  [844, 390],
  [669, 902],
  [1024, 1366],
  [768, 1024],
  [1024, 768],
  [1280, 800],
] as const;

const PANELS = ['journal', 'book', 'settings', 'help', 'maps', 'pack', 'gm'] as const;

function overflowScript(): string[] {
  const found: string[] = [];
  const buttons = document.querySelectorAll<HTMLButtonElement>('button');
  for (const button of buttons) {
    if (button.closest('[hidden]')) continue;
    const style = getComputedStyle(button);
    if (style.display === 'none' || style.visibility === 'hidden') continue;
    const rect = button.getBoundingClientRect();
    if (rect.width < 2 || rect.height < 2) continue;
    const name = `${(button.textContent || '').trim().slice(0, 24) || button.getAttribute('aria-label') || button.id || 'button'}`;
    const boxOver = button.scrollWidth > button.clientWidth + 1 || button.scrollHeight > button.clientHeight + 1;
    const label = button.querySelector<HTMLElement>('.fit-label, .menu-word, .sit-label, .slot-name');
    const labelOver =
      label &&
      getComputedStyle(label).display !== 'none' &&
      !label.hidden &&
      (label.scrollWidth > label.clientWidth + 1 || label.scrollHeight > label.clientHeight + 1);
    if (boxOver || labelOver) {
      found.push(
        `${name} ${Math.round(rect.width)}x${Math.round(rect.height)} scroll ${button.scrollWidth}x${button.scrollHeight} mode ${button.dataset.fitMode ?? ''}`,
      );
    }
  }
  return found;
}

let fontsReady = false;

async function settle(page: Page): Promise<void> {
  await page.evaluate(async (needFonts) => {
    if (needFonts) await document.fonts.ready;
    const hooks = (window as Window & { __aldmoorTest?: { refit: () => void } }).__aldmoorTest;
    hooks?.refit();
    await new Promise<void>((resolve) => requestAnimationFrame(() => requestAnimationFrame(() => resolve())));
  }, !fontsReady);
  fontsReady = true;
}

describe('button labels stay inside their buttons', () => {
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
    page.on('pageerror', (error) => {
      console.error('PAGE', error);
    });
    await page.addInitScript(() => localStorage.clear());
    await page.goto(`http://127.0.0.1:${port}/?debug=1`, { waitUntil: 'domcontentloaded' });
    await page.waitForSelector('#menu-open', { state: 'attached', timeout: 30000 });
  }, 60000);

  afterAll(async () => {
    await browser?.close();
    await server?.close();
  });

  it('keeps title, roster, create, and settings labels inside at phone sizes', async () => {
    for (const [width, height] of VIEWS) {
      await page.setViewportSize({ width, height });
      await page.evaluate(() => window.dispatchEvent(new Event('resize')));
      await settle(page);
      const title = await page.evaluate(overflowScript);
      expect(title, `title ${width}x${height}`).toEqual([]);
      await page.click('#roster-btn');
      await page.waitForSelector('#roster-screen:not([hidden])');
      await settle(page);
      const roster = await page.evaluate(overflowScript);
      expect(roster, `roster ${width}x${height}`).toEqual([]);
      await page.click('#roster-back');
      await page.click('#title-settings-btn');
      await page.waitForSelector('#settings-screen:not([hidden])');
      await settle(page);
      const settings = await page.evaluate(overflowScript);
      expect(settings, `title settings ${width}x${height}`).toEqual([]);
      await page.click('#settings-back');
      await page.click('#title-notes-btn');
      await page.waitForSelector('#notes-screen:not([hidden])');
      await settle(page);
      const notes = await page.evaluate(overflowScript);
      expect(notes, `title patch notes ${width}x${height}`).toEqual([]);
      await page.click('#notes-back');
      await page.click('#new-btn');
      await page.waitForSelector('#create-screen:not([hidden])');
      await settle(page);
      const created = await page.evaluate(overflowScript);
      expect(created, `create ${width}x${height}`).toEqual([]);
      await page.click('#create-back');
      await page.waitForSelector('#title-screen:not([hidden])');
    }
  }, 480000);

  it('keeps every sheet and HUD control inside its button on the small viewports', async () => {
    await page.setViewportSize({ width: 390, height: 844 });
    await page.click('#new-btn');
    await page.waitForSelector('#create-screen:not([hidden]) #hero-name');
    await page.fill('#hero-name', 'Bram');
    await page.dispatchEvent('#hero-name', 'input');
    await page.click('button[data-class="warden"]');
    await page.waitForFunction(() => {
      const enter = document.querySelector<HTMLButtonElement>('#enter');
      return Boolean(enter && !enter.disabled);
    });
    await page.click('#enter');
    await page.waitForFunction(() => document.getElementById('gate')?.hidden === true);
    await page.evaluate(() => {
      const hooks = (window as Window & { __aldmoorTest?: { unlockGm: () => void } }).__aldmoorTest;
      hooks?.unlockGm();
    });
    await page.waitForSelector('[data-sheet="gm"]', { timeout: 10000 });

    for (const [width, height] of VIEWS) {
      await page.setViewportSize({ width, height });
      await page.evaluate(() => window.dispatchEvent(new Event('resize')));
      for (const id of PANELS) {
        await page.evaluate((name) => {
          const hooks = (window as Window & { __aldmoorTest?: { openPanel: (id: string) => void } }).__aldmoorTest;
          hooks?.openPanel(name);
        }, id);
        const selector = id === 'pack' ? '[data-sheet="character"]' : `[data-sheet="${id}"]`;
        await page.waitForSelector(selector, { timeout: 8000 });
        await page.evaluate(async () => {
          const hooks = (window as Window & { __aldmoorTest?: { refit: () => void } }).__aldmoorTest;
          hooks?.refit();
          await new Promise((resolve) => requestAnimationFrame(() => requestAnimationFrame(resolve)));
          hooks?.refit();
        });
        const misses = await page.evaluate(overflowScript);
        expect(misses, `${id} ${width}x${height}`).toEqual([]);
      }
      const hud = await page.evaluate(overflowScript);
      expect(hud, `hud ${width}x${height}`).toEqual([]);
    }
  }, 420000);

  it('scales pet buttons down inside the minimum window and up to one row when wide', async () => {
    await page.setViewportSize({ width: 390, height: 844 });
    await page.evaluate(() => {
      document.querySelectorAll<HTMLButtonElement>('[data-action="close"]').forEach((button) => button.click());
    });
    await page.waitForTimeout(80);
    const lock = page.locator('#hud-lock');
    if ((await lock.getAttribute('aria-pressed')) !== 'false') await lock.click();
    const handle = page.locator('#pet-panel .resize-handle');
    await handle.waitFor({ state: 'visible' });
    const start = await handle.boundingBox();
    if (!start) throw new Error('pet resize handle missing');
    await page.mouse.move(start.x + start.width / 2, start.y + start.height / 2);
    await page.mouse.down();
    await page.mouse.move(8, 8, { steps: 10 });
    await page.mouse.up();
    await page.waitForTimeout(120);
    const shrunk = await page.evaluate(() => {
      const panel = document.querySelector<HTMLElement>('#pet-panel');
      const buttons = [...document.querySelectorAll<HTMLButtonElement>('#pet-panel .pet-commands button')].filter((button) => !button.hidden);
      const panelBox = panel?.getBoundingClientRect();
      const outside: string[] = [];
      const sizes: string[] = [];
      if (!panelBox) return { outside: ['missing panel'], sizes, size: panel?.dataset ? '' : '' };
      for (const button of buttons) {
        const rect = button.getBoundingClientRect();
        const name = button.dataset.fitLabel || button.textContent || 'pet';
        if (rect.left < panelBox.left - 1 || rect.right > panelBox.right + 1 || rect.top < panelBox.top - 1 || rect.bottom > panelBox.bottom + 1) {
          outside.push(`${name} outside`);
        }
        if (rect.width < 20 || rect.height < 20) outside.push(`${name} ${Math.round(rect.width)}x${Math.round(rect.height)}`);
        if (rect.height >= 44) outside.push(`${name} stayed tall ${Math.round(rect.height)}`);
        sizes.push(`${Math.round(rect.width)}x${Math.round(rect.height)}`);
      }
      const host = document.querySelector<HTMLElement>('.pet-commands');
      return { outside, sizes, action: host?.dataset.actionSize ?? '', panel: `${Math.round(panelBox.width)}x${Math.round(panelBox.height)}` };
    });
    expect(shrunk.outside, JSON.stringify(shrunk)).toEqual([]);
    expect(Number(shrunk.action)).toBeGreaterThanOrEqual(20);
    expect(Number(shrunk.action)).toBeLessThan(44);

    await page.setViewportSize({ width: 840, height: 960 });
    const wideHandle = await page.locator('#pet-panel .resize-handle').boundingBox();
    if (!wideHandle) throw new Error('pet resize handle missing');
    await page.mouse.move(wideHandle.x + wideHandle.width / 2, wideHandle.y + wideHandle.height / 2);
    await page.mouse.down();
    await page.mouse.move(wideHandle.x + 640, wideHandle.y + 40, { steps: 8 });
    await page.mouse.up();
    await page.waitForTimeout(120);
    const wide = await page.evaluate(() => {
      const buttons = [...document.querySelectorAll<HTMLButtonElement>('#pet-panel .pet-commands button')].filter((button) => !button.hidden);
      const tops = buttons.map((button) => Math.round(button.getBoundingClientRect().top));
      const host = document.querySelector<HTMLElement>('.pet-commands');
      const panel = document.querySelector<HTMLElement>('#pet-panel')?.getBoundingClientRect();
      return {
        rows: new Set(tops).size,
        action: Number(host?.dataset.actionSize ?? '0'),
        count: buttons.length,
        panel: panel ? `${Math.round(panel.width)}x${Math.round(panel.height)}` : '',
      };
    });
    expect(wide.count, JSON.stringify(wide)).toBeGreaterThan(4);
    expect(wide.rows, JSON.stringify(wide)).toBe(1);
    expect(wide.action, JSON.stringify(wide)).toBeGreaterThanOrEqual(44);
  }, 60000);
});
