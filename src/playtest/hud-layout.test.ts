import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import {
  enterWorld,
  openGamePage,
  startPlaytest,
  stopPlaytest,
  type PlaytestSession,
} from './harness';
import { assertHudClear } from './invariants';

const HUD_VIEWS = [
  { id: '320x740', width: 320, height: 740 },
  { id: '360x780', width: 360, height: 780 },
  { id: '375x667', width: 375, height: 667 },
  { id: '390x844', width: 390, height: 844 },
  { id: '393x852', width: 393, height: 852 },
  { id: '430x932', width: 430, height: 932 },
  { id: '440x956', width: 440, height: 956 },
  { id: '480x720', width: 480, height: 720 },
  { id: '540x810', width: 540, height: 810 },
  { id: '600x900', width: 600, height: 900 },
  { id: '844x390', width: 844, height: 390 },
  { id: '932x430', width: 932, height: 430 },
  { id: '768x840', width: 768, height: 840 },
  { id: '840x768', width: 840, height: 768 },
  { id: '1280x800', width: 1280, height: 800 },
] as const;

type HudDump = {
  width: number;
  height: number;
  widgets: Array<{ id: string; x: number; y: number; w: number; h: number }>;
};

async function dumpHud(page: import('playwright').Page): Promise<HudDump> {
  return page.evaluate(() => {
    const toast = document.getElementById('toast');
    const minimap = document.getElementById('minimap');
    const extras = [toast, minimap].filter((el): el is HTMLElement => Boolean(el));
    const widgets = [...document.querySelectorAll<HTMLElement>('[data-hud], #hud-lock'), ...extras]
      .filter((el) => {
        if (el.hidden) return false;
        const style = getComputedStyle(el);
        if (style.display === 'none' || style.visibility === 'hidden') return false;
        const box = el.getBoundingClientRect();
        return box.width >= 8 && box.height >= 8;
      })
      .map((el) => {
        const box = el.getBoundingClientRect();
        return {
          id: el.dataset.hud ?? el.id ?? 'lock',
          x: box.x,
          y: box.y,
          w: box.width,
          h: box.height,
        };
      });
    return { width: window.innerWidth, height: window.innerHeight, widgets };
  });
}

function overlaps(a: { x: number; y: number; w: number; h: number }, b: { x: number; y: number; w: number; h: number }): boolean {
  return a.x < b.x + b.w - 1 && a.x + a.w > b.x + 1 && a.y < b.y + b.h - 1 && a.y + a.h > b.y + 1;
}

async function assertRoomClear(page: import('playwright').Page, label: string): Promise<void> {
  const hit = await page.evaluate(() => {
    const view = (window as unknown as { __VIEW__?: () => { zoom: number; scrollX: number; scrollY: number; camW: number; camH: number; mapW: number; mapH: number } }).__VIEW__?.();
    const short = Math.min(window.innerWidth, window.innerHeight);
    const long = Math.max(window.innerWidth, window.innerHeight);
    const mobile = short <= 500 || (window.innerHeight >= window.innerWidth && window.innerWidth <= 640) || (short >= 740 && short <= 840 && long <= 900);
    if (!mobile || !view || !(view.zoom > 0) || view.mapW > 24 * 16 || view.mapH > 24 * 16) return '';
    const screenOf = (world: number, scroll: number, cam: number) => {
      const display = cam / view.zoom;
      const origin = scroll + cam / 2 - display / 2;
      return (world - origin) * view.zoom;
    };
    const room = {
      left: screenOf(0, view.scrollX, view.camW),
      top: screenOf(0, view.scrollY, view.camH),
      right: screenOf(view.mapW, view.scrollX, view.camW),
      bottom: screenOf(view.mapH, view.scrollY, view.camH),
    };
    const nodes = [...document.querySelectorAll<HTMLElement>('[data-hud], #toast, #minimap, #quest-tracker')];
    for (const el of nodes) {
      if (el.hidden) continue;
      const style = getComputedStyle(el);
      if (style.display === 'none' || style.visibility === 'hidden') continue;
      const box = el.getBoundingClientRect();
      if (box.width < 8 || box.height < 8) continue;
      const overlap = box.left < room.right - 2 && box.right > room.left + 2 && box.top < room.bottom - 2 && box.bottom > room.top + 2;
      if (overlap) return el.dataset.hud ?? el.id;
    }
    return '';
  });
  expect(hit, `${label} room covered by ${hit}`).toBe('');
}

async function assertHeroClear(page: import('playwright').Page, label: string): Promise<void> {
  const hit = await page.evaluate(() => {
    const view = (window as unknown as { __VIEW__?: () => { heroScreenX: number; heroScreenY: number } }).__VIEW__?.();
    if (!view) return 'missing view';
    const hero = { left: view.heroScreenX - 16, right: view.heroScreenX + 16, top: view.heroScreenY - 22, bottom: view.heroScreenY + 10 };
    const nodes = [...document.querySelectorAll<HTMLElement>('[data-hud], #toast, #minimap, #quest-tracker')];
    for (const el of nodes) {
      if (el.hidden) continue;
      const style = getComputedStyle(el);
      if (style.display === 'none' || style.visibility === 'hidden') continue;
      const box = el.getBoundingClientRect();
      if (box.width < 8 || box.height < 8) continue;
      const overlap = box.left < hero.right && box.right > hero.left && box.top < hero.bottom && box.bottom > hero.top;
      if (overlap) return el.dataset.hud ?? el.id;
    }
    return '';
  });
  expect(hit, `${label} hero covered by ${hit}`).toBe('');
}

function assertHudGeometry(dump: HudDump, label: string): void {
  const play = { x: dump.width * 0.36, y: dump.height * 0.36, w: dump.width * 0.28, h: dump.height * 0.28 };
  for (const widget of dump.widgets) {
    expect(widget.x, `${label} ${widget.id} left`).toBeGreaterThanOrEqual(-1);
    expect(widget.y, `${label} ${widget.id} top`).toBeGreaterThanOrEqual(-1);
    expect(widget.x + widget.w, `${label} ${widget.id} right`).toBeLessThanOrEqual(dump.width + 1);
    expect(widget.y + widget.h, `${label} ${widget.id} bottom`).toBeLessThanOrEqual(dump.height + 1);
  }
  for (let i = 0; i < dump.widgets.length; i += 1) {
    for (let j = i + 1; j < dump.widgets.length; j += 1) {
      const a = dump.widgets[i]!;
      const b = dump.widgets[j]!;
      expect(overlaps(a, b), `${label} ${a.id} overlaps ${b.id}`).toBe(false);
    }
  }
  for (const widget of dump.widgets) {
    if (widget.id === 'hotbar-a' || widget.id === 'hotbar-b' || widget.id === 'pad' || widget.id === 'log' || widget.id === 'tracker' || widget.id === 'vitals' || widget.id === 'target') continue;
    const cx = widget.x + widget.w / 2;
    const cy = widget.y + widget.h / 2;
    const centerInside = cx >= play.x && cx <= play.x + play.w && cy >= play.y && cy <= play.y + play.h;
    expect(centerInside, `${label} ${widget.id} center covers the playfield`).toBe(false);
  }
}

async function resetLayout(page: import('playwright').Page): Promise<void> {
  const locked = await page.evaluate(() => document.documentElement.dataset.hudLock === '1');
  if (locked) await page.click('#hud-lock');
  await page.click('#hud-reset');
  await page.waitForTimeout(120);
  await page.click('#hud-lock');
  await page.waitForTimeout(80);
}

describe('responsive HUD layout and reset', () => {
  let session: PlaytestSession;

  beforeAll(async () => {
    session = await startPlaytest();
  }, 60000);

  afterAll(async () => {
    await stopPlaytest(session);
  });

  for (const view of HUD_VIEWS) {
    it(`keeps default and reset HUD clear at ${view.id}`, async () => {
      const { page } = await openGamePage(session, view);
      await enterWorld(page, `Hud${view.width}`);
      await page.evaluate(async () => {
        await (window as unknown as { __ALDMOOR__?: { whenZonesReady: () => Promise<void> } }).__ALDMOOR__?.whenZonesReady();
        (window as unknown as { __aldmoorTest?: { enterZone?: (id: string) => void } }).__aldmoorTest?.enterZone?.('forge');
        const toast = document.getElementById('toast');
        if (toast) {
          toast.textContent = 'The pad walks. Tap to move is in Settings. North of the gate is the Frostmere Wilds.';
          toast.hidden = false;
        }
        window.dispatchEvent(new Event('aldmoor-view'));
      });
      await page.waitForTimeout(250);
      await assertHudClear(page, `${view.id}-default`);
      assertHudGeometry(await dumpHud(page), `${view.id}-default`);
      await assertHeroClear(page, `${view.id}-default`);
      await assertRoomClear(page, `${view.id}-default`);
      await resetLayout(page);
      await assertHudClear(page, `${view.id}-reset`);
      assertHudGeometry(await dumpHud(page), `${view.id}-reset`);
      await assertRoomClear(page, `${view.id}-reset`);
      await page.close();
    }, 120000);
  }

  it('reflows the HUD when rotating and folding without leftover coordinates', async () => {
    const { page } = await openGamePage(session, HUD_VIEWS[3]!);
    await enterWorld(page, 'HudFold');
    assertHudGeometry(await dumpHud(page), 'portrait-start');

    await page.setViewportSize({ width: 844, height: 390 });
    await page.waitForTimeout(250);
    assertHudGeometry(await dumpHud(page), 'landscape-rotate');

    await page.setViewportSize({ width: 768, height: 840 });
    await page.waitForTimeout(250);
    assertHudGeometry(await dumpHud(page), 'fold-inner');

    await page.setViewportSize({ width: 360, height: 780 });
    await page.waitForTimeout(250);
    assertHudGeometry(await dumpHud(page), 'fold-outer');

    await resetLayout(page);
    assertHudGeometry(await dumpHud(page), 'fold-outer-reset');
    await page.close();
  }, 150000);

  for (const view of [
    { id: '480x720', width: 480, height: 720 },
    { id: '540x810', width: 540, height: 810 },
  ] as const) {
    it(`keeps right-anchored HUD controls on the right edge at ${view.id}`, async () => {
      const { page } = await openGamePage(session, view);
      await enterWorld(page, `Edge${view.width}`);
      const report = await page.evaluate(() => {
        const width = window.innerWidth;
        const ids = ['menu', 'maps', 'hotbar-a', 'hotbar-b'] as const;
        const boxes = ids.flatMap((id) => {
          const el = document.querySelector<HTMLElement>(`[data-hud="${id}"]`);
          if (!el || el.hidden || getComputedStyle(el).display === 'none') return [];
          const box = el.getBoundingClientRect();
          return [{ id, right: box.right, gap: width - box.right }];
        });
        const lock = document.querySelector('.hud-failsafe')?.getBoundingClientRect();
        return {
          width,
          boxes,
          lockGap: lock ? width - lock.right : width,
          rightMost: Math.max(0, ...boxes.map((box) => box.right), lock?.right ?? 0),
        };
      });
      const dead = report.width - report.rightMost;
      expect(dead, `${view.id} dead strip ${dead}px`).toBeLessThanOrEqual(report.width * 0.15);
      expect(dead, `${view.id} right-anchored controls sit near the edge`).toBeLessThanOrEqual(24);
      const maps = report.boxes.find((box) => box.id === 'maps');
      const hot = report.boxes.find((box) => box.id === 'hotbar-b') ?? report.boxes.find((box) => box.id === 'hotbar-a');
      expect(maps, `${view.id} maps`).toBeTruthy();
      expect(hot, `${view.id} hotbar`).toBeTruthy();
      expect(maps!.gap, `${view.id} maps gap`).toBeLessThanOrEqual(24);
      expect(hot!.gap, `${view.id} hotbar gap`).toBeLessThanOrEqual(24);
      await page.close();
    }, 120000);

    it(`keeps action buttons readable and clear of the hotbar at ${view.id}`, async () => {
      const { page } = await openGamePage(session, view);
      await enterWorld(page, `Acts${view.width}`);
      const report = await page.evaluate(() => {
        const visible = (el: Element | null) => {
          if (!(el instanceof HTMLElement) || el.hidden) return null;
          const style = getComputedStyle(el);
          if (style.display === 'none' || style.visibility === 'hidden') return null;
          const box = el.getBoundingClientRect();
          if (box.width < 2 || box.height < 2) return null;
          return { el, box };
        };
        const hot = visible(document.querySelector('[data-hud="hotbar-b"]')) ?? visible(document.querySelector('[data-hud="hotbar-a"]'));
        const pad = visible(document.querySelector('[data-hud="pad"]'));
        const util = visible(document.querySelector('[data-hud="util"]'));
        const names: Array<[string, string]> = [
          ['Next', '#next'],
          ['Interact', '#talk'],
          ['wool bandage', '#item'],
          ['Torch', '#torch-place'],
          ['ATK', '[data-hud="util"] .util-atk, .primary-atk, .atk'],
        ];
        const overlaps = (a: DOMRect, b: DOMRect) =>
          a.left < b.right - 1 && a.right > b.left + 1 && a.top < b.bottom - 1 && a.bottom > b.top + 1;
        const buttons = names.map(([name, sel]) => {
          const hit = [...document.querySelectorAll(sel)].map((el) => visible(el)).find((row) => row) ?? null;
          if (!hit) return { name, missing: true, text: '', w: 0, h: 0, clipped: true, hitsHot: false, hitsPad: false };
          const text = (hit.el.textContent ?? '').replace(/\s+/g, ' ').trim();
          return {
            name,
            missing: false,
            text,
            w: hit.box.width,
            h: hit.box.height,
            clipped: hit.el.scrollWidth > hit.el.clientWidth + 1,
            hitsHot: Boolean(hot && overlaps(hit.box, hot.box) && !hot.el.contains(hit.el)),
            hitsPad: Boolean(pad && overlaps(hit.box, pad.box)),
          };
        });
        return {
          hot: hot ? { right: hot.box.right } : null,
          utilOverlapsHot: Boolean(util && hot && overlaps(util.box, hot.box)),
          utilOverlapsPad: Boolean(util && pad && overlaps(util.box, pad.box)),
          buttons,
        };
      });
      expect(report.hot, `${view.id} hotbar`).toBeTruthy();
      expect(report.hot!.right, `${view.id} hotbar right edge`).toBeGreaterThanOrEqual(view.width - 24);
      expect(report.utilOverlapsHot, `${view.id} actions overlap hotbar`).toBe(false);
      expect(report.utilOverlapsPad, `${view.id} actions overlap pad`).toBe(false);
      for (const button of report.buttons) {
        expect(button.missing, `${view.id} ${button.name} missing`).toBe(false);
        if (button.missing) continue;
        expect(button.w, `${view.id} ${button.name} width`).toBeGreaterThanOrEqual(52);
        expect(button.h, `${view.id} ${button.name} height`).toBeGreaterThanOrEqual(40);
        expect(button.clipped, `${view.id} ${button.name} clipped "${button.text}"`).toBe(false);
        expect(button.hitsHot, `${view.id} ${button.name} overlaps hotbar`).toBe(false);
        expect(button.hitsPad, `${view.id} ${button.name} overlaps pad`).toBe(false);
        if (button.name !== 'ATK') {
          expect(button.text.toLowerCase(), `${view.id} ${button.name} label`).toContain(button.name.toLowerCase().split(' ')[0]!);
        }
      }
      await page.close();
    }, 120000);
  }

  it('stretches a saved narrow phone layout onto a wider portrait screen', async () => {
    const { page } = await openGamePage(session, { id: '500x750', width: 500, height: 750 });
    await page.evaluate(() => {
      localStorage.setItem('aldmoor-hud-layout', JSON.stringify({
        v: 1,
        locked: true,
        portrait: {
          menu: { x: 236, y: 104, w: 88, h: 52 },
          maps: { x: 330, y: 105, w: 52, h: 148 },
          'hotbar-b': { x: 172, y: 560, w: 210, h: 184 },
        },
        wide: {},
        sheets: {},
      }));
    });
    await page.reload({ waitUntil: 'domcontentloaded' });
    await enterWorld(page, 'Staleedge');
    const maps = await page.locator('[data-hud="maps"]').boundingBox();
    const hot = await page.locator('[data-hud="hotbar-b"]').boundingBox();
    expect(maps).toBeTruthy();
    expect(hot).toBeTruthy();
    expect(maps!.x + maps!.width, 'maps reach the live right edge').toBeGreaterThanOrEqual(500 - 24);
    expect(hot!.x + hot!.width, 'hotbar reaches the live right edge').toBeGreaterThanOrEqual(500 - 24);
    await page.close();
  }, 120000);

  it('lets Sit stay where it was dropped, including near the right edge', async () => {
    const { page } = await openGamePage(session, { id: '390x844', width: 390, height: 844 });
    await enterWorld(page, 'Sitdrop');
    await page.click('#hud-lock');
    await page.waitForTimeout(120);
    const sit = page.locator('[data-hud="sit"]');
    const before = await sit.boundingBox();
    expect(before).toBeTruthy();
    const targetX = 390 - 52;
    const targetY = 360;
    await page.mouse.move(before!.x + before!.width / 2, before!.y + before!.height / 2);
    await page.mouse.down();
    await page.mouse.move(targetX, targetY, { steps: 16 });
    await page.mouse.up();
    await page.waitForTimeout(200);
    const after = await sit.boundingBox();
    expect(after).toBeTruthy();
    expect(Math.abs(after!.x + after!.width / 2 - targetX), 'sit x stays near the drop').toBeLessThan(36);
    expect(Math.abs(after!.y + after!.height / 2 - targetY), 'sit y stays near the drop').toBeLessThan(36);
    expect(after!.y, 'sit does not snap back to the bottom').toBeLessThan(700);
    await page.close();
  }, 120000);

  it('lets the minimap move while the layout is unlocked and resets it', async () => {
    const { page } = await openGamePage(session, { id: '390x844', width: 390, height: 844 });
    await enterWorld(page, 'Minimapdrag');
    const mini = page.locator('#minimap');
    await expect.poll(async () => mini.evaluate((el) => getComputedStyle(el).display)).not.toBe('none');
    const start = await mini.boundingBox();
    expect(start).toBeTruthy();
    await page.click('#hud-lock');
    await page.waitForTimeout(120);
    await page.mouse.move(start!.x + start!.width / 2, start!.y + start!.height / 2);
    await page.mouse.down();
    await page.mouse.move(220, 300, { steps: 16 });
    await page.mouse.up();
    await page.waitForTimeout(200);
    const moved = await mini.boundingBox();
    expect(moved).toBeTruthy();
    expect(Math.abs(moved!.x - start!.x) + Math.abs(moved!.y - start!.y), 'minimap moved').toBeGreaterThan(40);
    expect(Math.abs(moved!.x + moved!.width / 2 - 220), 'minimap x').toBeLessThan(40);
    expect(Math.abs(moved!.y + moved!.height / 2 - 300), 'minimap y').toBeLessThan(40);
    await page.click('#hud-reset');
    await page.waitForTimeout(160);
    const reset = await mini.boundingBox();
    expect(reset).toBeTruthy();
    expect(Math.abs(reset!.x - start!.x), 'reset minimap x').toBeLessThan(24);
    expect(Math.abs(reset!.y - start!.y), 'reset minimap y').toBeLessThan(24);
    await page.close();
  }, 120000);
});
