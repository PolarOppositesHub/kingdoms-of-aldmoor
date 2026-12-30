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

async function enterWorld(target: Page, heroName: string): Promise<void> {
  await target.waitForSelector('#menu-open', { state: 'attached', timeout: 60000 });
  await target.waitForFunction(() => Boolean((window as Window & { __aldmoorTest?: unknown }).__aldmoorTest), undefined, { timeout: 60000 });
  const clickEnter = async () => {
    await target.evaluate((nameValue) => {
      const name = document.querySelector<HTMLInputElement>('#hero-name');
      if (name) {
        name.value = nameValue;
        name.dispatchEvent(new Event('input', { bubbles: true }));
      }
      const enter = document.getElementById('enter') as HTMLButtonElement | null;
      if (enter) {
        enter.disabled = false;
        enter.click();
      }
    }, heroName);
  };
  await clickEnter();
  try {
    await target.waitForFunction(() => document.getElementById('gate')?.hidden === true, undefined, { timeout: 45000 });
  } catch {
    await clickEnter();
    await target.waitForFunction(() => document.getElementById('gate')?.hidden === true, undefined, { timeout: 45000 });
  }
}

async function settle(page: Page): Promise<void> {
  await page.evaluate(async () => {
    await document.fonts.ready;
    const toast = document.getElementById('toast');
    const level = document.getElementById('level-up');
    const offer = document.getElementById('reward-offer');
    const banner = document.getElementById('loot-banner');
    const siege = document.getElementById('siege-banner');
    const later = document.getElementById('reward-later');
    if (toast) toast.hidden = true;
    if (level) level.hidden = true;
    if (later) later.click();
    if (offer) offer.hidden = true;
    if (banner) banner.hidden = true;
    if (siege) siege.hidden = true;
    const hooks = (window as Window & { __aldmoorTest?: { refit: () => void } }).__aldmoorTest;
    hooks?.refit();
    await new Promise<void>((resolve) => requestAnimationFrame(() => requestAnimationFrame(() => resolve())));
  });
  await page.waitForTimeout(120);
}

function keepShot(path: string, png: Buffer): void {
  mkdirSync(join(path, '..'), { recursive: true });
  if (!existsSync(path) || process.env.UPDATE_SHOTS === '1') {
    writeFileSync(path, png);
    return;
  }
  const baseline = PNG.sync.read(readFileSync(path));
  const current = PNG.sync.read(png);
  const ratio = diffRatio(current, baseline);
  if (ratio >= 0.08 && current.width === baseline.width && current.height === baseline.height) {
    const diff = new PNG({ width: current.width, height: current.height });
    for (let i = 0; i < current.data.length; i += 4) {
      const changed =
        Math.abs(current.data[i] - baseline.data[i]) > 18 ||
        Math.abs(current.data[i + 1] - baseline.data[i + 1]) > 18 ||
        Math.abs(current.data[i + 2] - baseline.data[i + 2]) > 18;
      diff.data[i] = changed ? 255 : current.data[i];
      diff.data[i + 1] = changed ? 0 : current.data[i + 1];
      diff.data[i + 2] = changed ? 0 : current.data[i + 2];
      diff.data[i + 3] = 255;
    }
    const failed = join(process.cwd(), 'test-results', 'visual');
    mkdirSync(failed, { recursive: true });
    const name = path.split('/').slice(-2).join('-');
    writeFileSync(join(failed, `${name}-actual.png`), png);
    writeFileSync(join(failed, `${name}-diff.png`), PNG.sync.write(diff));
  }
  expect(ratio, path).toBeLessThan(0.08);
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
    await page.goto(`http://127.0.0.1:${port}/?debug=1&hour=12`, { waitUntil: 'domcontentloaded' });
    await enterWorld(page, 'Bram');
    await page.waitForFunction(() => (document.querySelector('#place')?.textContent ?? '').includes(' - '), undefined, { timeout: 20000 });
  }, 180000);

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
          help: hits(document.querySelector('#help-dock:not([hidden]) #help')),
          menu: hits(document.querySelector('#menu-open')),
          lockInZone: overlap(hits(document.querySelector('#hud-lock'))),
          helpInZone: overlap(hits(document.querySelector('#help-dock:not([hidden]) #help'))),
          menuInZone: overlap(hits(document.querySelector('#menu-open'))),
          hotImage: hotStyle?.backgroundImage ?? '',
          orbs,
        };
      });
      expect(hud.place).toMatch(/ - /);
      expect(hud.lock && hud.lock.w).toBeGreaterThanOrEqual(44);
      expect(hud.lock && hud.lock.h).toBeGreaterThanOrEqual(44);
      expect(hud.help).toBeNull();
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
      const phoneHud = await page.evaluate(() => {
        const hits = (a: DOMRect, b: DOMRect | null) =>
          Boolean(b && a.width > 1 && b.width > 1 && a.top < b.bottom - 0.5 && a.bottom > b.top + 0.5 && a.left < b.right - 0.5 && a.right > b.left + 0.5);
        const box = (sel: string) => document.querySelector(sel)?.getBoundingClientRect() ?? null;
        const maps = box('[data-hud="maps"]');
        const vitals = box('[data-hud="vitals"]');
        const tracker = box('#quest-tracker');
        const clock = box('#world-clock');
        const sit = box('.sit-btn');
        const item = box('#item');
        const torch = box('#torch-place');
        const inset = 6;
        const onScreen = (rect: DOMRect | null) =>
          Boolean(rect && rect.width > 1 && rect.left >= inset - 0.5 && rect.right <= window.innerWidth - inset + 0.5 && rect.top >= -0.5 && rect.bottom <= window.innerHeight + 0.5);
        return {
          mapsOverVitals: Boolean(maps && vitals && hits(maps, vitals)),
          mapsOverTracker: Boolean(maps && tracker && hits(maps, tracker)),
          clockClipped: Boolean(clock && vitals && (clock.right > vitals.right + 0.5 || clock.left < vitals.left - 0.5 || clock.bottom > vitals.bottom + 0.5)),
          sitOnScreen: onScreen(sit),
          itemOnScreen: onScreen(item),
          torchOnScreen: onScreen(torch),
        };
      });
      expect(phoneHud.mapsOverVitals, `${width}x${height} maps over vitals`).toBe(false);
      expect(phoneHud.mapsOverTracker, `${width}x${height} maps over tracker`).toBe(false);
      expect(phoneHud.clockClipped, `${width}x${height} clock clipped`).toBe(false);
      expect(phoneHud.torchOnScreen, `${width}x${height} torch`).toBe(true);
      if (Math.min(width, height) <= 500) {
        expect(phoneHud.sitOnScreen, `${width}x${height} sit`).toBe(true);
        expect(phoneHud.itemOnScreen, `${width}x${height} item`).toBe(true);
      }
      const actionClear = await page.evaluate(() => {
        const hits = (a: DOMRect, b: DOMRect | null) =>
          Boolean(b && a.width > 1 && b.width > 1 && a.top < b.bottom - 0.5 && a.bottom > b.top + 0.5 && a.left < b.right - 0.5 && a.right > b.left + 0.5);
        const box = (sel: string) => document.querySelector(sel)?.getBoundingClientRect() ?? null;
        const hot = box('[data-hud="hotbar-a"]:not([hidden])') ?? box('[data-hud="hotbar-b"]:not([hidden])');
        const ids = ['.util-atk', '#next', '#talk', '#item', '#torch-place'];
        const covered: string[] = [];
        const tops: number[] = [];
        for (const id of ids) {
          const el = document.querySelector(id);
          const rect = el?.getBoundingClientRect() ?? null;
          if (el && (getComputedStyle(el).display === 'none' || (rect && rect.width < 2))) continue;
          if (!rect || rect.width < 2 || rect.height < 2) covered.push(`${id} missing`);
          else {
            tops.push(Math.round(rect.top));
            if (hits(rect, hot)) covered.push(`${id} hotbar`);
            if (rect.bottom > window.innerHeight + 0.5 || rect.right > window.innerWidth + 0.5) covered.push(`${id} clipped`);
          }
        }
        return { covered, rows: new Set(tops).size };
      });
      expect(actionClear.covered, `${width}x${height} actions`).toEqual([]);
      if (Math.min(width, height) > 500) expect(actionClear.rows, `${width}x${height} action rows`).toBe(1);
      const tracker = await page.evaluate(() => {
        const el = document.querySelector('#quest-tracker');
        if (!el) return null;
        const rect = el.getBoundingClientRect();
        const zoneW = parseFloat(getComputedStyle(document.documentElement).getPropertyValue('--exclusion-w')) || 120;
        const zoneH = parseFloat(getComputedStyle(document.documentElement).getPropertyValue('--exclusion-h')) || 48;
        const zone = { x: window.innerWidth - zoneW, y: 0, w: zoneW, h: zoneH };
        const overlap = rect.x < zone.x + zone.w && rect.x + rect.width > zone.x && rect.y < zone.y + zone.h && rect.y + rect.height > zone.y;
        const toggle = el.querySelector('.tracker-toggle');
        const toggleRect = toggle?.getBoundingClientRect();
        return {
          text: el.textContent ?? '',
          overlap,
          w: rect.width,
          h: rect.height,
          toggle: toggleRect ? Math.min(toggleRect.width, toggleRect.height) : 0,
        };
      });
      expect(tracker, 'quest tracker').toBeTruthy();
      expect(tracker!.overlap, 'tracker exclusion').toBe(false);
      expect(tracker!.text).toMatch(/goblin|den|Quests/i);
      expect(tracker!.toggle).toBeGreaterThanOrEqual(44);
      const clear = await page.evaluate(() => {
        const trackerEl = document.querySelector('#quest-tracker');
        const vitals = document.querySelector('[data-hud="vitals"]');
        if (!trackerEl || !vitals) return null;
        const a = trackerEl.getBoundingClientRect();
        const b = vitals.getBoundingClientRect();
        const hits = a.x < b.x + b.width && a.x + a.width > b.x && a.y < b.y + b.height && a.y + a.height > b.y;
        return { hits, y: a.y, h: a.height };
      });
      expect(clear?.hits, 'tracker over vitals').toBe(false);
      const covered = await page.evaluate(() => {
        const hits = (a: DOMRect, b: DOMRect | null) =>
          Boolean(b && a.width > 1 && b.width > 1 && a.top < b.bottom - 0.5 && a.bottom > b.top + 0.5 && a.left < b.right - 0.5 && a.right > b.left + 0.5);
        const box = (sel: string) => document.querySelector(sel)?.getBoundingClientRect() ?? null;
        const tracker = document.querySelector('#quest-tracker')?.getBoundingClientRect();
        const main = document.querySelector('.tracker-main');
        const blockers = ['#hud-lock', '#menu-open'].map((sel) => box(sel));
        const names = ['lock', 'menu'];
        const over: string[] = [];
        if (tracker) {
          blockers.forEach((blocker, index) => {
            if (hits(tracker, blocker)) over.push(names[index]);
          });
        }
        const clipped = Boolean(main && main.scrollWidth > main.clientWidth + 1);
        return { over, clipped };
      });
      if (width === 320 && height === 700 || width === 340 && height === 760 || width === 375 && height === 667 || width === 844 && height === 390) {
        expect(covered.over, `${width}x${height} tracker`).toEqual([]);
        expect(covered.clipped, `${width}x${height} goal`).toBe(false);
      }

      // The map camera can sit a few pixels off between runs. Tile edges then
      // fail the ratio even when the HUD is the same picture. Hold the canvas
      // out of this shot so the regression is the interface.
      await page.evaluate(() => {
        const canvas = document.querySelector('#map-slot canvas');
        if (canvas instanceof HTMLElement) canvas.style.visibility = 'hidden';
      });
      const png = await page.screenshot({ type: 'png' });
      await page.evaluate(() => {
        const canvas = document.querySelector('#map-slot canvas');
        if (canvas instanceof HTMLElement) canvas.style.visibility = '';
      });
      keepShot(shotName(width, height, 'hud'), png);
    }, 30000);
  }

  it('keeps the first play frame clear of the nameplate on a phone', async () => {
    for (const [width, height] of [[390, 844], [320, 700]] as const) {
      const phone = await browser.newPage();
      await phone.addInitScript(() => localStorage.clear());
      await phone.setViewportSize({ width, height });
      await phone.goto(`http://127.0.0.1:${port}/?debug=1&hour=12`, { waitUntil: 'domcontentloaded' });
      await enterWorld(phone, 'Playtest');
      await settle(phone);
      const placed = await phone.evaluate(() => {
        const hits = (a: DOMRect, b: DOMRect | null) =>
          Boolean(b && a.width > 1 && b.width > 1 && a.top < b.bottom - 0.5 && a.bottom > b.top + 0.5 && a.left < b.right - 0.5 && a.right > b.left + 0.5);
        const box = (sel: string) => document.querySelector(sel)?.getBoundingClientRect() ?? null;
        const maps = box('[data-hud="maps"]');
        const vitals = box('[data-hud="vitals"]');
        const tracker = box('#quest-tracker');
        const clock = box('#world-clock');
        const sit = box('.sit-btn');
        const item = box('#item');
        const torch = box('#torch-place');
        const inset = 6;
        const onScreen = (rect: DOMRect | null) =>
          Boolean(rect && rect.width > 1 && rect.left >= inset - 0.5 && rect.right <= window.innerWidth - inset + 0.5);
        return {
          mapsFit: document.querySelector('[data-hud="maps"]')?.classList.contains('is-fit') ?? false,
          mapsOverVitals: Boolean(maps && vitals && hits(maps, vitals)),
          mapsOverTracker: Boolean(maps && tracker && hits(maps, tracker)),
          clockClipped: Boolean(clock && vitals && (clock.right > vitals.right + 0.5 || clock.left < vitals.left - 0.5)),
          clockText: document.querySelector('#world-clock')?.textContent ?? '',
          sitOnScreen: onScreen(sit),
          sitRight: sit?.right ?? 0,
          itemOnScreen: onScreen(item),
          torchOnScreen: onScreen(torch),
          who: document.querySelector('#who')?.textContent ?? '',
        };
      });
      const tag = `${width}x${height} first frame`;
      expect(placed.mapsFit, tag).toBe(true);
      expect(placed.mapsOverVitals, tag).toBe(false);
      expect(placed.mapsOverTracker, tag).toBe(false);
      expect(placed.clockClipped, tag).toBe(false);
      expect(placed.clockText, tag).toMatch(/Day|Night|Dawn|Dusk/);
      expect(placed.sitOnScreen, tag).toBe(true);
      expect(placed.sitRight, tag).toBeLessThanOrEqual(width - 6);
      expect(placed.itemOnScreen, tag).toBe(true);
      expect(placed.torchOnScreen, tag).toBe(true);
      expect(placed.who, tag).toMatch(/Playtest/);
      await phone.close();
    }
  }, 180000);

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
      if (id === 'journal') {
        expect(box!.text).toMatch(/Active Quests/);
        expect(box!.text).not.toMatch(/Roads/);
        expect(box!.text).not.toMatch(/quay/i);
      }
      if (id === 'controls') expect(box!.text).toMatch(/Zoom/);
      if (id === 'settings') expect(box!.text).toMatch(/Report a bug/);
      if (id === 'settings') expect(box!.text).toMatch(/Easy mode/);
      if (id === 'settings') expect(box!.text).toMatch(/Always show build number/);
      if (id === 'settings') expect(box!.text).toMatch(/v\d+\.\d+\.\d+/);
    }
  }, 30000);

  // These used to share one 60s test. On the GitHub runner that sequence — two
  // full game boots and seven screenshots — already sat against the limit, so
  // the runner cut it off while the checks were still going. Each piece keeps
  // its own assertions and its own minute.
  it('shows the one-line quest tracker open and collapsed', async () => {
    const narrow = await browser.newPage();
    await narrow.addInitScript(() => localStorage.clear());
    await narrow.setViewportSize({ width: 320, height: 700 });
    await narrow.goto(`http://127.0.0.1:${port}/?debug=1&hour=12`, { waitUntil: 'domcontentloaded' });
    await enterWorld(narrow, 'Bram');
    await narrow.evaluate(() => {
      const hooks = (window as Window & { __aldmoorTest?: { seedSide: () => void } }).__aldmoorTest;
      hooks?.seedSide();
    });
    await settle(narrow);
    const opened = await narrow.evaluate(() => {
      const el = document.querySelector('#quest-tracker');
      const toggle = el?.querySelector('.tracker-toggle');
      const rect = toggle?.getBoundingClientRect();
      return {
        one: el?.classList.contains('is-one') ?? false,
        open: el?.classList.contains('is-open') ?? false,
        text: el?.textContent ?? '',
        h: rect ? rect.height : 0,
      };
    });
    expect(opened.one).toBe(true);
    expect(opened.open).toBe(true);
    expect(opened.text).toMatch(/\+1/);
    expect(opened.text).toMatch(/Wolf pelts/);
    expect(opened.h).toBeGreaterThanOrEqual(44);
    for (const [width, height] of [[320, 700], [340, 760], [375, 667], [844, 390]] as const) {
      await narrow.setViewportSize({ width, height });
      await settle(narrow);
      const placed = await narrow.evaluate(() => {
        const tracker = document.querySelector('#quest-tracker');
        const toggle = tracker?.querySelector<HTMLButtonElement>('.tracker-toggle');
        // The first open closes itself after a few seconds. A click is a manual open and stays.
        if (tracker?.classList.contains('is-open')) toggle?.click();
        toggle?.click();
        const hits = (a: DOMRect, b: DOMRect | null) =>
          Boolean(b && a.width > 1 && b.width > 1 && a.top < b.bottom - 0.5 && a.bottom > b.top + 0.5 && a.left < b.right - 0.5 && a.right > b.left + 0.5);
        const box = (sel: string) => document.querySelector(sel)?.getBoundingClientRect() ?? null;
        const drop = document.querySelector('.tracker-drop')?.getBoundingClientRect() ?? null;
        const main = document.querySelector('.tracker-main');
        const blockers = ['#hud-lock', '#menu-open'].map((sel) => box(sel));
        const names = ['lock', 'menu'];
        const over: string[] = [];
        const dropEl = document.querySelector('.tracker-drop');
        if (drop && dropEl && !dropEl.hasAttribute('hidden')) {
          blockers.forEach((blocker, index) => {
            if (hits(drop, blocker)) over.push(names[index]);
          });
        }
        const lines = [...document.querySelectorAll<HTMLElement>('.tracker-drop p')].filter((line) => line.getClientRects().length > 0);
        const clipped = lines.some((line) => line.scrollWidth > line.clientWidth + 1);
        const mainClipped = Boolean(main && main.scrollWidth > main.clientWidth + 1);
        return { over, clipped, mainClipped, open: tracker?.classList.contains('is-open') ?? false };
      });
      expect(placed.open, `${width}x${height} open`).toBe(true);
      expect(placed.over, `${width}x${height} list`).toEqual([]);
      expect(placed.clipped, `${width}x${height} lines`).toBe(false);
      expect(placed.mainClipped, `${width}x${height} goal`).toBe(false);
      if (width === 320 && height === 700) keepShot(shotName(320, 700, 'tracker-open'), await narrow.screenshot({ type: 'png' }));
    }
    await narrow.setViewportSize({ width: 320, height: 700 });
    // The list also closes itself after a few seconds. Tap only if it is still open,
    // so a slow screenshot does not turn the closing tap into a second open.
    await narrow.evaluate(() => {
      const el = document.querySelector('#quest-tracker');
      if (el?.classList.contains('is-open')) el.querySelector<HTMLButtonElement>('.tracker-toggle')?.click();
    });
    await settle(narrow);
    const closed = await narrow.evaluate(() => {
      const el = document.querySelector('#quest-tracker');
      const toggle = el?.querySelector('.tracker-toggle');
      const rect = toggle?.getBoundingClientRect();
      return { open: el?.classList.contains('is-open') ?? false, h: rect ? rect.height : 0 };
    });
    expect(closed.open).toBe(false);
    expect(closed.h).toBeGreaterThanOrEqual(44);
    keepShot(shotName(320, 700, 'tracker-collapsed'), await narrow.screenshot({ type: 'png' }));
    await narrow.close();

    const trackerPage = await browser.newPage();
    await trackerPage.addInitScript(() => localStorage.clear());
    await trackerPage.setViewportSize({ width: 390, height: 844 });
    await trackerPage.goto(`http://127.0.0.1:${port}/?debug=1&hour=12`, { waitUntil: 'domcontentloaded' });
    await enterWorld(trackerPage, 'Bram');
    await trackerPage.keyboard.press('Escape');
    await settle(trackerPage);
    // The map camera can sit a few pixels off between runs. Hold the canvas
    // out of this shot so the regression is the tracker and the rest of the HUD.
    await trackerPage.evaluate(() => {
      const canvas = document.querySelector('#map-slot canvas');
      if (canvas instanceof HTMLElement) canvas.style.visibility = 'hidden';
    });
    keepShot(shotName(390, 844, 'tracker'), await trackerPage.screenshot({ type: 'png' }));
    await trackerPage.close();
  }, 180000);

  it('shows the barter window on a phone and on a desktop', async () => {
    const shop = await browser.newPage();
    await shop.addInitScript(() => localStorage.clear());
    await shop.setViewportSize({ width: 390, height: 844 });
    await shop.goto(`http://127.0.0.1:${port}/?debug=1&hour=12`, { waitUntil: 'domcontentloaded' });
    await enterWorld(shop, 'Bram');
    await shop.keyboard.press('Escape');
    await settle(shop);
    await shop.evaluate(() => {
      const hooks = (window as Window & { __aldmoorTest?: { openBarter: (filled?: boolean) => void } }).__aldmoorTest;
      hooks?.openBarter(false);
    });
    await settle(shop);
    const empty = await shop.evaluate(() => document.querySelector('.barter-foot')?.textContent ?? '');
    expect(empty).toMatch(/Sell all junk/);
    expect(empty).toMatch(/Clear tray/);
    expect(empty).toMatch(/Trade/);
    keepShot(shotName(390, 844, 'barter-empty'), await shop.screenshot({ type: 'png' }));

    await shop.evaluate(() => {
      const hooks = (window as Window & { __aldmoorTest?: { openBarter: (filled?: boolean) => void } }).__aldmoorTest;
      hooks?.openBarter(true);
    });
    await settle(shop);
    keepShot(shotName(390, 844, 'barter-tray'), await shop.screenshot({ type: 'png' }));

    await shop.setViewportSize({ width: 1440, height: 900 });
    await shop.evaluate(() => {
      const hooks = (window as Window & { __aldmoorTest?: { openBarter: (filled?: boolean) => void } }).__aldmoorTest;
      hooks?.openBarter(false);
    });
    await settle(shop);
    const columns = await shop.evaluate(() => document.querySelector('.barter-sheet')?.getAttribute('data-barter'));
    expect(columns).toBe('columns');
    keepShot(shotName(1440, 900, 'barter-columns'), await shop.screenshot({ type: 'png' }));
    await shop.close();
  }, 180000);

  it('shows character select on a phone and an iPad', async () => {
    const roster = await browser.newPage();
    await roster.setViewportSize({ width: 390, height: 844 });
    await roster.addInitScript(() => {
      const hero = {
        version: 3,
        savedAt: 1,
        zoneId: 'hoffender',
        x: 1600,
        y: 2100,
        facing: 's',
        raceId: 'barbarian',
        classId: 'warrior',
        sex: 'female',
        name: 'Bram',
        level: 4,
        xp: 12,
        hp: 40,
        mana: 0,
        focus: 0,
        copper: 20,
        baseStats: { str: 14, sta: 12, agi: 10, dex: 10, wis: 8, int: 6, cha: 8 },
        bags: [{ itemId: 'threadbare_sack', slots: [null, null, null, null] }, null, null, null, null, null, null, null],
        equipment: { head: null, chest: 'cracked_leather_tunic', hands: null, legs: null, feet: 'cracked_leather_boots', primary: 'worn_axe', secondary: null },
        quests: { wolf_pelts: { stage: 'active', progress: 1 } },
        learned: ['kick'],
        loadout: ['kick', '', '', '', ''],
        charts: ['hoffender'],
        petOrder: 'follow',
        petStance: 'follow',
        factions: {},
        bindZone: 'hoffender',
        bindX: 1500,
        bindY: 2000,
      };
      const slots = ['Bram', 'Svea', 'Torin', 'Mira'].map((name, index) => ({
        id: `c${index}`,
        save: { ...hero, name, classId: index % 2 ? 'shaman' : 'warrior', level: index + 1 },
      }));
      localStorage.setItem('aldmoor-roster', JSON.stringify({ activeId: 'c0', slots }));
    });
    await roster.goto(`http://127.0.0.1:${port}/?debug=1&hour=12`, { waitUntil: 'domcontentloaded' });
    await roster.waitForSelector('#menu-open', { state: 'attached', timeout: 60000 });
    await roster.locator('#roster-btn').click({ timeout: 60000, force: true });
    await roster.waitForSelector('#roster-screen:not([hidden])');
    await settle(roster);
    const hiddenHud = await roster.evaluate(() => getComputedStyle(document.getElementById('hud')!).display);
    expect(hiddenHud).toBe('none');
    const createVisible = await roster.evaluate(() => {
      const button = document.getElementById('roster-create');
      if (!button) return false;
      const rect = button.getBoundingClientRect();
      return rect.height >= 44 && rect.bottom <= window.innerHeight + 1;
    });
    expect(createVisible).toBe(true);
    keepShot(shotName(390, 844, 'roster'), await roster.screenshot({ type: 'png' }));
    await roster.setViewportSize({ width: 1366, height: 1024 });
    await settle(roster);
    keepShot(shotName(1366, 1024, 'roster'), await roster.screenshot({ type: 'png' }));
    await roster.close();
  }, 180000);

  it('centers the hero on the pedestal ring', async () => {
    const roster = await browser.newPage();
    await roster.setViewportSize({ width: 390, height: 844 });
    await roster.addInitScript(() => {
      const hero = {
        version: 3,
        savedAt: 1,
        zoneId: 'illindral',
        x: 1600,
        y: 2100,
        facing: 's',
        raceId: 'dark_elf',
        classId: 'rogue',
        sex: 'female',
        name: 'Veyrik',
        level: 1,
        xp: 12,
        hp: 40,
        mana: 0,
        focus: 0,
        copper: 20,
        baseStats: { str: 10, sta: 10, agi: 14, dex: 14, wis: 8, int: 8, cha: 8 },
        bags: [{ itemId: 'threadbare_sack', slots: [null, null, null, null] }, null, null, null, null, null, null, null],
        equipment: { head: null, chest: 'cracked_leather_tunic', hands: null, legs: null, feet: 'cracked_leather_boots', primary: 'skinning_knife', secondary: null },
        quests: {},
        learned: ['sneak'],
        loadout: ['sneak', '', '', '', ''],
        charts: [],
        petOrder: 'follow',
        petStance: 'follow',
        factions: {},
        bindZone: 'illindral',
        bindX: 1500,
        bindY: 2000,
      };
      const slots = ['Veyrik', 'Svea', 'Torin', 'Mira'].map((name, index) => ({
        id: `c${index}`,
        save: {
          ...hero,
          name,
          raceId: index === 1 ? 'wood_elf' : index === 2 ? 'human' : 'dark_elf',
          classId: index === 1 ? 'ranger' : index === 2 ? 'warrior' : 'rogue',
          level: index + 1,
        },
      }));
      localStorage.setItem('aldmoor-roster', JSON.stringify({ activeId: 'c0', slots }));
    });
    await roster.goto(`http://127.0.0.1:${port}/?debug=1&hour=12`, { waitUntil: 'domcontentloaded' });
    await roster.waitForSelector('#menu-open', { state: 'attached', timeout: 60000 });
    await roster.locator('#roster-btn').click({ timeout: 60000, force: true });
    await roster.waitForSelector('.hero-ring');
    const views = [
      [390, 844],
      [844, 390],
      [667, 375],
      [669, 902],
      [1024, 1366],
      [1366, 1024],
    ] as const;
    for (const [width, height] of views) {
      await roster.setViewportSize({ width, height });
      await settle(roster);
      const placed = await roster.evaluate(() => {
        const doll = document.querySelector('.doll-stage')?.getBoundingClientRect();
        const ring = document.querySelector('.hero-ring')?.getBoundingClientRect();
        return {
          dollMid: doll ? (doll.left + doll.right) / 2 : 0,
          ringMid: ring ? (ring.left + ring.right) / 2 : 0,
          feetGap: doll && ring ? ring.top - doll.bottom : 99,
          more: Boolean(document.getElementById('roster-more')),
        };
      });
      const label = `${width}x${height}`;
      expect(Math.abs(placed.dollMid - placed.ringMid), label).toBeLessThan(4);
      expect(placed.feetGap, label).toBeLessThanOrEqual(-6);
      expect(placed.feetGap, label).toBeGreaterThan(-40);
      expect(placed.more, label).toBe(false);
    }
    await roster.close();
  }, 180000);

  it('keeps hero rows clear of the arrows and action buttons', async () => {
    const roster = await browser.newPage();
    const hero = {
      version: 3,
      savedAt: 1,
      zoneId: 'hoffender',
      x: 1600,
      y: 2100,
      facing: 's',
      raceId: 'dark_elf',
      classId: 'rogue',
      sex: 'female',
      name: 'Veyrik',
      level: 1,
      xp: 12,
      hp: 40,
      mana: 0,
      focus: 0,
      copper: 20,
      baseStats: { str: 10, sta: 10, agi: 14, dex: 14, wis: 8, int: 8, cha: 8 },
      bags: [{ itemId: 'threadbare_sack', slots: [null, null, null, null] }, null, null, null, null, null, null, null],
      equipment: { head: null, chest: 'cracked_leather_tunic', hands: null, legs: null, feet: 'cracked_leather_boots', primary: 'skinning_knife', secondary: null },
      quests: {},
      learned: ['sneak'],
      loadout: ['sneak', '', '', '', ''],
      charts: [],
      petOrder: 'follow',
      petStance: 'follow',
      factions: {},
      bindZone: 'hoffender',
      bindX: 1500,
      bindY: 2000,
    };
    const views = [
      [320, 700],
      [340, 760],
      [375, 667],
      [390, 844],
      [844, 390],
      [667, 375],
      [669, 902],
      [1024, 1366],
      [1366, 1024],
      [1440, 900],
    ] as const;
    const readRows = () => {
      const list = document.getElementById('roster-list');
      if (!list) return { problems: ['missing list'], full: [] as string[] };
      const listBox = list.getBoundingClientRect();
      const arrows = document.querySelector('.roster-switch');
      const arrowBox = arrows && getComputedStyle(arrows).display !== 'none' ? arrows.getBoundingClientRect() : null;
      const actions = [...document.querySelectorAll<HTMLElement>('.roster-actions button')];
      const hits = (a: { top: number; bottom: number; left: number; right: number }, b: DOMRect | null) =>
        Boolean(b && a.top < b.bottom - 0.5 && a.bottom > b.top + 0.5 && a.left < b.right - 0.5 && a.right > b.left + 0.5);
      const problems: string[] = [];
      const full: string[] = [];
      for (const el of list.querySelectorAll('button')) {
        const box = el.getBoundingClientRect();
        const name = el.querySelector('strong')?.textContent ?? '';
        const top = Math.max(box.top, listBox.top);
        const bottom = Math.min(box.bottom, listBox.bottom);
        if (bottom - top <= 1) continue;
        const entire = box.top >= listBox.top - 0.6 && box.bottom <= listBox.bottom + 0.6;
        if (!entire) problems.push(`${name} is cut off`);
        else full.push(name);
        const visible = { top, bottom, left: box.left, right: box.right };
        if (hits(visible, arrowBox)) problems.push(`${name} sits under the arrows`);
        for (const action of actions) {
          if (hits(visible, action.getBoundingClientRect())) problems.push(`${name} sits under ${action.id}`);
        }
        const place = el.querySelector('small');
        if (entire && place && place.scrollWidth > place.clientWidth + 1) problems.push(`${name} hides its location`);
      }
      for (const button of [...document.querySelectorAll<HTMLElement>('.roster-actions button, .roster-switch button')]) {
        const box = button.getBoundingClientRect();
        if (box.height < 1 || getComputedStyle(button).display === 'none') continue;
        if (box.height < 44 || box.width < 44) problems.push(`${button.id} is under 44px`);
        if (box.bottom > window.innerHeight + 1 || box.top < -1) problems.push(`${button.id} is off screen`);
      }
      const stage = document.getElementById('roster-stage')?.getBoundingClientRect();
      const doll = document.querySelector('.doll-stage')?.getBoundingClientRect();
      const stand = document.querySelector('.stand')?.getBoundingClientRect();
      if (!stage || !doll || !stand) problems.push('missing preview');
      else if (doll.top < stage.top - 0.5 || doll.top < stand.top - 0.5) problems.push('hero is cut off at the top of the preview');
      return { problems, full };
    };
    const open = async (count: number) => {
      const names = ['Veyrik', 'Svea', 'Torin', 'Mira', 'Nell'].slice(0, count);
      const slots = names.map((name, index) => ({
        id: `c${index}`,
        save: {
          ...hero,
          name,
          level: index + 1,
          raceId: index === 1 ? 'wood_elf' : index === 2 ? 'human' : 'dark_elf',
          classId: index === 1 ? 'ranger' : index === 2 ? 'warrior' : 'rogue',
        },
      }));
      await roster.addInitScript((rosterFile) => {
        localStorage.setItem('aldmoor-roster', JSON.stringify(rosterFile));
      }, { activeId: 'c0', slots });
      await roster.goto(`http://127.0.0.1:${port}/?debug=1&hour=12`, { waitUntil: 'domcontentloaded' });
      await roster.waitForSelector('#menu-open', { state: 'attached', timeout: 60000 });
      await roster.locator('#roster-btn').click({ timeout: 60000, force: true });
      await roster.waitForSelector('.hero-ring');
    };
    await open(4);
    for (const [width, height] of views) {
      await roster.setViewportSize({ width, height });
      await roster.evaluate(() => {
        const list = document.getElementById('roster-list');
        if (list) list.scrollTop = 0;
      });
      await settle(roster);
      const placed = await roster.evaluate(readRows);
      const label = `4 heroes ${width}x${height}`;
      expect(placed.problems, label).toEqual([]);
      const least = width === 375 && height === 667 || width === 844 && height === 390 || width === 667 && height === 375 ? 3 : 4;
      expect(placed.full.length, label).toBeGreaterThanOrEqual(least);
      const scrolled = await roster.evaluate(() => {
        const list = document.getElementById('roster-list');
        if (list) list.scrollTop = list.scrollHeight;
        return true;
      });
      expect(scrolled).toBe(true);
      await settle(roster);
      const tail = await roster.evaluate(readRows);
      expect(tail.problems, `${label} scrolled`).toEqual([]);
      expect(tail.full, `${label} scrolled`).toContain('Mira');
    }
    await open(3);
    for (const [width, height] of [[844, 390], [667, 375]] as const) {
      await roster.setViewportSize({ width, height });
      await settle(roster);
      const placed = await roster.evaluate(readRows);
      const label = `3 heroes ${width}x${height}`;
      expect(placed.problems, label).toEqual([]);
      expect(placed.full, label).toEqual(['Veyrik', 'Svea', 'Torin']);
    }
    await roster.close();
  }, 240000);

  it('reaches a fifth hero with the cycle arrows in both orientations', async () => {
    const roster = await browser.newPage();
    const hero = {
      version: 3,
      savedAt: 1,
      zoneId: 'hoffender',
      x: 1600,
      y: 2100,
      facing: 's',
      raceId: 'dark_elf',
      classId: 'rogue',
      sex: 'female',
      name: 'Veyrik',
      level: 1,
      xp: 12,
      hp: 40,
      mana: 0,
      focus: 0,
      copper: 20,
      baseStats: { str: 10, sta: 10, agi: 14, dex: 14, wis: 8, int: 8, cha: 8 },
      bags: [{ itemId: 'threadbare_sack', slots: [null, null, null, null] }, null, null, null, null, null, null, null],
      equipment: { head: null, chest: 'cracked_leather_tunic', hands: null, legs: null, feet: 'cracked_leather_boots', primary: 'skinning_knife', secondary: null },
      quests: {},
      learned: ['sneak'],
      loadout: ['sneak', '', '', '', ''],
      charts: [],
      petOrder: 'follow',
      petStance: 'follow',
      factions: {},
      bindZone: 'hoffender',
      bindX: 1500,
      bindY: 2000,
    };
    const names = ['Veyrik', 'Svea', 'Torin', 'Mira', 'Nell'];
    const slots = names.map((name, index) => ({
      id: `c${index}`,
      save: {
        ...hero,
        name,
        level: index + 1,
        raceId: index === 1 ? 'wood_elf' : index === 2 ? 'human' : 'dark_elf',
        classId: index === 1 ? 'ranger' : index === 2 ? 'warrior' : 'rogue',
      },
    }));
    await roster.addInitScript((rosterFile) => {
      localStorage.setItem('aldmoor-roster', JSON.stringify(rosterFile));
    }, { activeId: 'c0', slots });
    await roster.goto(`http://127.0.0.1:${port}/?debug=1&hour=12`, { waitUntil: 'domcontentloaded' });
    await roster.waitForSelector('#menu-open', { state: 'attached', timeout: 60000 });
    await roster.locator('#roster-btn').click({ timeout: 60000, force: true });
    await roster.waitForSelector('.hero-ring');
    for (const [width, height] of [[390, 844], [844, 390], [1366, 1024]] as const) {
      await roster.setViewportSize({ width, height });
      await settle(roster);
      await roster.evaluate(() => document.querySelector<HTMLButtonElement>('#roster-list button')?.click());
      for (let step = 0; step < 4; step += 1) {
        const hit = await roster.evaluate(() => {
          const button = document.getElementById('roster-next');
          if (!button) return 'missing';
          const box = button.getBoundingClientRect();
          const top = document.elementFromPoint(box.left + box.width / 2, box.top + box.height / 2);
          if (!(top === button || button.contains(top))) return top?.id || top?.className || 'other';
          if (box.width < 44 || box.height < 44) return 'small';
          button.click();
          return 'button';
        });
        expect(hit, `${width}x${height} next`).toBe('button');
      }
      const reached = await roster.evaluate(() => {
        const title = document.querySelector('.stage-caption h2')?.textContent ?? '';
        const row = [...document.querySelectorAll<HTMLElement>('#roster-list button')].find((button) => button.querySelector('strong')?.textContent === 'Nell');
        const list = document.getElementById('roster-list')?.getBoundingClientRect();
        const box = row?.getBoundingClientRect();
        const visible = Boolean(box && list && box.top >= list.top - 0.6 && box.bottom <= list.bottom + 0.6);
        return { title, visible };
      });
      expect(reached.title, `${width}x${height} fifth hero`).toBe('Nell');
      expect(reached.visible, `${width}x${height} fifth row`).toBe(true);
    }
    await roster.close();
  }, 180000);

  it('keeps the optional build label off the HUD and the dead corner', async () => {
    await page.evaluate(() => localStorage.setItem('aldmoor-show-build', '1'));
    for (const [width, height] of VIEWS) {
      await page.setViewportSize({ width, height });
      await page.keyboard.press('Escape');
      await settle(page);
      const placed = await page.evaluate(() => {
        const chip = document.getElementById('build-chip');
        if (!chip || chip.hidden) return null;
        const style = getComputedStyle(chip);
        const rect = chip.getBoundingClientRect();
        const zoneW = parseFloat(getComputedStyle(document.documentElement).getPropertyValue('--exclusion-w')) || 120;
        const zoneH = parseFloat(getComputedStyle(document.documentElement).getPropertyValue('--exclusion-h')) || 48;
        const zone = { x: window.innerWidth - zoneW, y: 0, w: zoneW, h: zoneH };
        const overlap = (el: Element | null) => {
          if (!(el instanceof HTMLElement) || el.hidden) return false;
          const shown = getComputedStyle(el);
          if (shown.display === 'none' || shown.visibility === 'hidden') return false;
          const box = el.getBoundingClientRect();
          if (box.width < 1 || box.height < 1) return false;
          return rect.x < box.x + box.width && rect.x + rect.width > box.x && rect.y < box.y + box.height && rect.y + rect.height > box.y;
        };
        return {
          text: chip.textContent ?? '',
          events: style.pointerEvents,
          inZone: rect.x < zone.x + zone.w && rect.x + rect.width > zone.x && rect.y < zone.y + zone.h && rect.y + rect.height > zone.y,
          vitals: overlap(document.querySelector('[data-hud="vitals"]')),
          hot: overlap(document.querySelector('[data-hud="hotbar-b"]')) || overlap(document.querySelector('[data-hud="hotbar-a"]')),
          tracker: overlap(document.querySelector('#quest-tracker')),
          log: overlap(document.querySelector('[data-hud="log"]')),
        };
      });
      const tag = `${width}x${height}`;
      expect(placed, tag).toBeTruthy();
      expect(placed!.text, tag).toMatch(/^v\d+\.\d+\.\d+/);
      expect(placed!.events, tag).toBe('none');
      expect(placed!.inZone, `${tag} exclusion`).toBe(false);
      expect(placed!.vitals, `${tag} vitals`).toBe(false);
      expect(placed!.hot, `${tag} hotbar`).toBe(false);
      expect(placed!.tracker, `${tag} tracker`).toBe(false);
      expect(placed!.log, `${tag} log`).toBe(false);
    }
  }, 90000);
});
