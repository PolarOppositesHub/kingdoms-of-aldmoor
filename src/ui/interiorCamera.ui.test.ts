/**
 * Interior and outdoor camera framing. Zoning into a shop must keep the room
 * or the hero in the middle of the view, without shoving half the map off-screen.
 */
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { createServer, type ViteDevServer } from 'vite';
import { chromium, type Browser, type Page } from 'playwright';

const VIEWS = [
  [320, 700],
  [390, 844],
  [844, 390],
  [1024, 1366],
  [1366, 1024],
  [1280, 800],
] as const;

interface ViewDump {
  zoom: number;
  chosen: number | null;
  scrollX: number;
  scrollY: number;
  camW: number;
  camH: number;
  scaleW: number;
  scaleH: number;
  heroX: number;
  heroY: number;
  heroScreenX: number;
  heroScreenY: number;
  mapW: number;
  mapH: number;
  zoneId: string;
}

async function enterWorld(page: Page): Promise<void> {
  await page.waitForSelector('#menu-open', { state: 'attached', timeout: 60000 });
  await page.waitForFunction(() => Boolean((window as Window & { __aldmoorTest?: unknown }).__aldmoorTest), undefined, { timeout: 60000 });
  await page.evaluate(() => {
    const name = document.querySelector<HTMLInputElement>('#hero-name');
    if (name) {
      name.value = 'CamHero';
      name.dispatchEvent(new Event('input', { bubbles: true }));
    }
    const enter = document.getElementById('enter') as HTMLButtonElement | null;
    if (enter) {
      enter.disabled = false;
      enter.click();
    }
  });
  await page.waitForFunction(() => document.getElementById('gate')?.hidden === true, undefined, { timeout: 60000 });
  await page.waitForFunction(() => (document.querySelector('#place')?.textContent ?? '').includes(' - '), undefined, { timeout: 20000 });
}

async function readView(page: Page): Promise<ViewDump> {
  const view = await page.evaluate(() => (window as Window & { __VIEW__?: () => ViewDump }).__VIEW__?.() ?? null);
  if (!view) throw new Error('missing camera view');
  return view;
}

function screenOf(world: number, scroll: number, cam: number, zoom: number): number {
  const display = cam / zoom;
  const origin = scroll + cam / 2 - display / 2;
  return (world - origin) * zoom;
}

function expectFramed(view: ViewDump, label: string): void {
  expect(view.camW, `${label} camW`).toBe(view.scaleW);
  expect(view.camH, `${label} camH`).toBe(view.scaleH);
  const left = screenOf(0, view.scrollX, view.camW, view.zoom);
  const right = screenOf(view.mapW, view.scrollX, view.camW, view.zoom);
  const top = screenOf(0, view.scrollY, view.camH, view.zoom);
  const bottom = screenOf(view.mapH, view.scrollY, view.camH, view.zoom);
  const displayW = view.camW / view.zoom;
  const displayH = view.camH / view.zoom;
  const axis = (start: number, end: number, cam: number, map: number, display: number, axisLabel: string) => {
    if (map <= display + 0.5) {
      expect(start, `${label} ${axisLabel} fitted`).toBeGreaterThan(-3);
      expect(end, `${label} ${axisLabel} fitted`).toBeLessThan(cam + 3);
      expect(Math.abs((start + end) / 2 - cam / 2), `${label} ${axisLabel} room center`).toBeLessThan(8);
      expect(Math.abs(start - (cam - end)), `${label} ${axisLabel} even void`).toBeLessThan(8);
    } else {
      expect(start, `${label} ${axisLabel} covers`).toBeLessThanOrEqual(4);
      expect(end, `${label} ${axisLabel} covers`).toBeGreaterThanOrEqual(cam - 4);
    }
  };
  axis(left, right, view.camW, view.mapW, displayW, 'x');
  axis(top, bottom, view.camH, view.mapH, displayH, 'y');
  expect(view.heroScreenX, `${label} hero x`).toBeGreaterThan(-12);
  expect(view.heroScreenY, `${label} hero y`).toBeGreaterThan(-12);
  expect(view.heroScreenX, `${label} hero x`).toBeLessThan(view.camW + 12);
  expect(view.heroScreenY, `${label} hero y`).toBeLessThan(view.camH + 12);
}

function expectHeroCentered(view: ViewDump, label: string): void {
  const displayW = view.camW / view.zoom;
  const displayH = view.camH / view.zoom;
  if (view.mapW > displayW + 0.5) {
    const pad = Math.min(view.heroX, view.mapW - view.heroX) * view.zoom;
    if (pad > view.camW / 2 + 4) expect(Math.abs(view.heroScreenX - view.camW / 2), `${label} hero center x`).toBeLessThan(10);
  }
  if (view.mapH > displayH + 0.5) {
    const pad = Math.min(view.heroY, view.mapH - view.heroY) * view.zoom;
    if (pad > view.camH / 2 + 4) expect(Math.abs(view.heroScreenY - view.camH / 2), `${label} hero center y`).toBeLessThan(10);
  }
}

describe('interior camera framing', () => {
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

  it('keeps the hero and rooms centered after zoning, including The Needle Shop', async () => {
    for (const [width, height] of VIEWS) {
      const page = await browser.newPage({ viewport: { width, height } });
      await page.addInitScript(() => localStorage.clear());
      await page.goto(`${origin}/?debug=1&hour=12`, { waitUntil: 'domcontentloaded' });
      await enterWorld(page);
      await page.waitForTimeout(200);

      const outdoor = await readView(page);
      expect(outdoor.zoneId).toBe('hoffender');
      expectFramed(outdoor, `${width}x${height} outdoor`);
      expectHeroCentered(outdoor, `${width}x${height} outdoor`);

      await page.evaluate(() => (window as Window & { __aldmoorTest?: { enterZone: (id: string) => void } }).__aldmoorTest?.enterZone('needles'));
      await page.waitForFunction(() => (window as Window & { __VIEW__?: () => { zoneId: string } }).__VIEW__?.().zoneId === 'needles', undefined, { timeout: 15000 });
      await page.waitForTimeout(200);
      const needles = await readView(page);
      expect(needles.zoneId).toBe('needles');
      expect(needles.mapW).toBe(224);
      expect(needles.mapH).toBe(192);
      expectFramed(needles, `${width}x${height} needles default`);
      expectHeroCentered(needles, `${width}x${height} needles default`);

      if (width === 390 && height === 844) {
        await page.evaluate(() => (window as Window & { __SET_ZOOM__?: (zoom: number) => void }).__SET_ZOOM__?.(5));
        await page.waitForTimeout(200);
        const zoomed = await readView(page);
        expect(zoomed.zoom).toBe(5);
        expectFramed(zoomed, '390x844 needles zoomed');
        expectHeroCentered(zoomed, '390x844 needles zoomed');

        await page.evaluate(() => (window as Window & { __aldmoorTest?: { standAt: (x: number, y: number) => void } }).__aldmoorTest?.standAt(192, 40));
        await page.waitForTimeout(200);
        const corner = await readView(page);
        expectFramed(corner, '390x844 needles corner');
        expect(corner.heroScreenX).toBeGreaterThan(8);
        expect(corner.heroScreenY).toBeGreaterThan(8);
      }

      await page.evaluate(() => (window as Window & { __aldmoorTest?: { enterZone: (id: string) => void } }).__aldmoorTest?.enterZone('house'));
      await page.waitForFunction(() => (window as Window & { __VIEW__?: () => { zoneId: string } }).__VIEW__?.().zoneId === 'house', undefined, { timeout: 15000 });
      await page.waitForTimeout(200);
      const house = await readView(page);
      expect(house.zoneId).toBe('house');
      expectFramed(house, `${width}x${height} house`);
      expectHeroCentered(house, `${width}x${height} house`);

      await page.evaluate(() => (window as Window & { __aldmoorTest?: { enterZone: (id: string) => void } }).__aldmoorTest?.enterZone('hoffender'));
      await page.waitForFunction(() => (window as Window & { __VIEW__?: () => { zoneId: string } }).__VIEW__?.().zoneId === 'hoffender', undefined, { timeout: 15000 });
      await page.waitForTimeout(200);
      const back = await readView(page);
      expectFramed(back, `${width}x${height} outdoor return`);
      expectHeroCentered(back, `${width}x${height} outdoor return`);
      expect(Math.abs(back.scrollX), `${width}x${height} snapped off interior`).toBeGreaterThan(100);

      await page.close();
    }
  }, 240000);
});
