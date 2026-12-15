import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { createServer, type ViteDevServer } from 'vite';
import { chromium, type Browser, type Page } from 'playwright';

const VIEWS = [
  [320, 700],
  [390, 844],
  [844, 390],
  [669, 902],
  [1024, 1366],
  [1280, 800],
] as const;

type FieldReport = {
  w: number;
  h: number;
  top: number;
  bottom: number;
  left: number;
  right: number;
  hit: boolean;
  inExclusion: boolean;
  closeInExclusion: boolean;
  fontSize: number;
  enterKey: string | null;
};

function fieldReport(): FieldReport {
  const input = document.querySelector<HTMLInputElement>('[data-gm="password"]');
  if (!input) {
    return { w: 0, h: 0, top: 0, bottom: 0, left: 0, right: 0, hit: false, inExclusion: false, closeInExclusion: false, fontSize: 0, enterKey: null };
  }
  const rect = input.getBoundingClientRect();
  const root = getComputedStyle(document.documentElement);
  const zoneW = parseFloat(root.getPropertyValue('--exclusion-w')) || 120;
  const zoneH = parseFloat(root.getPropertyValue('--exclusion-h')) || 48;
  const zone = { x: window.innerWidth - zoneW, y: 0, w: zoneW, h: zoneH };
  const overlaps = (box: { left: number; top: number; right: number; bottom: number }) =>
    box.left < zone.x + zone.w && box.right > zone.x && box.top < zone.y + zone.h && box.bottom > zone.y;
  const hit = document.elementFromPoint(rect.left + rect.width / 2, rect.top + rect.height / 2);
  const close = input.closest('.sheet')?.querySelector('.sheet-x')?.getBoundingClientRect();
  return {
    w: rect.width,
    h: rect.height,
    top: rect.top,
    bottom: rect.bottom,
    left: rect.left,
    right: rect.right,
    hit: hit === input,
    inExclusion: overlaps(rect),
    closeInExclusion: close ? overlaps(close) : false,
    fontSize: parseFloat(getComputedStyle(input).fontSize),
    enterKey: input.getAttribute('enterkeyhint'),
  };
}

describe('game master password field', () => {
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
    const context = await browser.newContext({ hasTouch: true, isMobile: true, viewport: { width: 390, height: 844 } });
    await context.addInitScript(() => localStorage.clear());
    page = await context.newPage();
    page.on('pageerror', (error) => {
      console.error('PAGE', error);
    });
    await page.goto(`http://127.0.0.1:${port}/?debug=1`, { waitUntil: 'domcontentloaded' });
    await page.waitForSelector('#menu-open', { state: 'attached', timeout: 30000 });
    await page.click('#new-btn');
    await page.waitForSelector('#hero-name');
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
      const hooks = (window as Window & { __aldmoorTest?: { openPanel: (id: string) => void } }).__aldmoorTest;
      hooks?.openPanel('settings');
    });
    await page.waitForSelector('[data-gm="password"]', { timeout: 8000 });
  }, 60000);

  afterAll(async () => {
    await browser?.close();
    await server?.close();
  });

  async function showField(): Promise<void> {
    await page.evaluate(() => {
      const active = document.activeElement;
      if (active instanceof HTMLElement && active.dataset.gm === 'password') active.blur();
      const hooks = (window as Window & { __aldmoorTest?: { setKeyboardBand: (band: { top: number; bottom: number } | null) => void; openPanel: (id: string) => void } }).__aldmoorTest;
      hooks?.setKeyboardBand(null);
      hooks?.openPanel('settings');
    });
    await page.waitForFunction(() => {
      const input = document.querySelector<HTMLInputElement>('[data-gm="password"]');
      if (!input) return false;
      if (input.dataset.stable === '1') {
        input.scrollIntoView({ block: 'center', inline: 'nearest' });
        return true;
      }
      input.dataset.stable = '1';
      return false;
    });
  }

  it('opens the field from a tap, keeps focus across a frame, and submits from Enter', async () => {
    await page.setViewportSize({ width: 390, height: 844 });
    await showField();
    const box = await page.locator('[data-gm="password"]').boundingBox();
    if (!box) throw new Error('password field has no box');
    expect(box.height).toBeGreaterThanOrEqual(44);
    await page.evaluate(() => {
      const input = document.querySelector<HTMLInputElement>('[data-gm="password"]');
      if (input) input.dataset.mark = 'stay';
    });
    await page.touchscreen.tap(box.x + box.width / 2, box.y + box.height / 2);
    await page.evaluate(() => new Promise((resolve) => requestAnimationFrame(() => requestAnimationFrame(resolve))));
    const focused = await page.evaluate(() => {
      const input = document.activeElement;
      return input instanceof HTMLInputElement && input.dataset.gm === 'password' && input.dataset.mark === 'stay';
    });
    expect(focused).toBe(true);

    await page.setViewportSize({ width: 391, height: 844 });
    await page.evaluate(() => new Promise((resolve) => requestAnimationFrame(() => requestAnimationFrame(resolve))));
    const kept = await page.evaluate(() => {
      const input = document.querySelector<HTMLInputElement>('[data-gm="password"]');
      return input?.dataset.mark === 'stay' && document.activeElement === input;
    });
    expect(kept).toBe(true);

    await page.keyboard.type('wrong-password');
    await page.keyboard.press('Enter');
    await page.waitForFunction(() => document.querySelector('[data-gm="lock-note"]')?.textContent === 'That password does not unlock it.');
    const stillLocked = await page.locator('[data-gm="password"]').count();
    expect(stillLocked).toBe(1);

    await page.evaluate(async () => {
      const digest = await crypto.subtle.digest('SHA-256', new TextEncoder().encode('test-only'));
      const hex = [...new Uint8Array(digest)].map((byte) => byte.toString(16).padStart(2, '0')).join('');
      const hooks = (window as Window & { __aldmoorTest?: { setGmHash: (hash: string | null) => void } }).__aldmoorTest;
      hooks?.setGmHash(hex);
    });
    await page.locator('[data-gm="password"]').fill('test-only');
    await page.keyboard.press('Enter');
    await page.waitForSelector('[data-action="gm-toggle"]', { timeout: 8000 });
    expect(await page.locator('[data-gm="password"]').count()).toBe(0);
    await page.evaluate(() => {
      const hooks = (window as Window & { __aldmoorTest?: { setGmHash: (hash: string | null) => void } }).__aldmoorTest;
      hooks?.setGmHash(null);
      localStorage.setItem('aldmoor-gm-auth', '0');
    });
  }, 60000);

  it('keeps a 44px field out of the dead corner, including while the keyboard is open', async () => {
    for (const [width, height] of VIEWS) {
      await page.setViewportSize({ width, height });
      await page.evaluate(() => window.dispatchEvent(new Event('resize')));
      await showField();
      const plain = await page.evaluate(fieldReport);
      expect(plain.h, `${width}x${height} height`).toBeGreaterThanOrEqual(44);
      expect(plain.fontSize, `${width}x${height} font`).toBeGreaterThanOrEqual(16);
      expect(plain.hit, `${width}x${height} hit`).toBe(true);
      expect(plain.inExclusion, `${width}x${height} exclusion`).toBe(false);
      expect(plain.closeInExclusion, `${width}x${height} close`).toBe(false);
      expect(plain.enterKey).toBe('go');
      expect(plain.top).toBeGreaterThanOrEqual(0);
      expect(plain.bottom).toBeLessThanOrEqual(height + 1);

      const keyboard = height >= 700 ? 336 : 180;
      const bandBottom = height - keyboard;
      await page.locator('[data-gm="password"]').focus();
      await page.evaluate((bottom) => {
        const hooks = (window as Window & {
          __aldmoorTest?: {
            setKeyboardBand: (band: { top: number; bottom: number } | null) => void;
            seatPassword: () => void;
          };
        }).__aldmoorTest;
        hooks?.setKeyboardBand({ top: 0, bottom });
        hooks?.seatPassword();
      }, bandBottom);
      const seated = await page.evaluate(fieldReport);
      expect(seated.h, `${width}x${height} keyboard height`).toBeGreaterThanOrEqual(44);
      expect(seated.hit, `${width}x${height} keyboard hit`).toBe(true);
      expect(seated.top, `${width}x${height} keyboard top`).toBeGreaterThanOrEqual(-1);
      expect(seated.bottom, `${width}x${height} keyboard bottom`).toBeLessThanOrEqual(bandBottom + 1);
      expect(seated.inExclusion, `${width}x${height} keyboard exclusion`).toBe(false);
      expect(seated.closeInExclusion, `${width}x${height} keyboard close`).toBe(false);
    }
  }, 60000);

  it('keeps the bug report textarea focused when the viewport changes', async () => {
    await page.setViewportSize({ width: 390, height: 844 });
    await page.evaluate(() => {
      const active = document.activeElement;
      if (active instanceof HTMLElement) active.blur();
      const hooks = (window as Window & { __aldmoorTest?: { setKeyboardBand: (band: { top: number; bottom: number } | null) => void; openPanel: (id: string) => void } }).__aldmoorTest;
      hooks?.setKeyboardBand(null);
      hooks?.openPanel('settings');
    });
    await page.waitForSelector('[data-bug="body"]', { timeout: 8000 });
    const box = await page.locator('[data-bug="body"]').boundingBox();
    if (!box) throw new Error('bug report field has no box');
    await page.touchscreen.tap(box.x + 12, box.y + 12);
    await page.locator('[data-bug="body"]').fill('The gate guard never spoke.');
    await page.setViewportSize({ width: 390, height: 520 });
    await page.evaluate(() => new Promise((resolve) => requestAnimationFrame(() => requestAnimationFrame(resolve))));
    const kept = await page.evaluate(() => {
      const field = document.activeElement;
      return field instanceof HTMLTextAreaElement && field.dataset.bug === 'body' && field.value === 'The gate guard never spoke.';
    });
    expect(kept).toBe(true);
  }, 30000);
});
