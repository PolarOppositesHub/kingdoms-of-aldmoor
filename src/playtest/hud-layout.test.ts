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
    const widgets = [...document.querySelectorAll<HTMLElement>('[data-hud], #hud-lock')]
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
          id: el.dataset.hud ?? 'lock',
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
      await assertHudClear(page, `${view.id}-default`);
      assertHudGeometry(await dumpHud(page), `${view.id}-default`);
      await resetLayout(page);
      await assertHudClear(page, `${view.id}-reset`);
      assertHudGeometry(await dumpHud(page), `${view.id}-reset`);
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
});
