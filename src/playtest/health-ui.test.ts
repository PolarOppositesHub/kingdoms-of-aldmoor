import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import {
  PLAYTEST_VIEWS,
  closePanels,
  enterWorld,
  openGamePage,
  openPanel,
  startPlaytest,
  stopPlaytest,
  type PlaytestSession,
} from './harness';
import { assertHealth, assertHudClear, assertNoSelect, hudOverlaps } from './invariants';

const PANELS = ['journal', 'book', 'settings', 'help', 'maps', 'pack'] as const;

describe('playtest global health and UI invariants', () => {
  let session: PlaytestSession;

  beforeAll(async () => {
    session = await startPlaytest();
  }, 60000);

  afterAll(async () => {
    await stopPlaytest(session);
  });

  for (const view of PLAYTEST_VIEWS) {
    it(`keeps HUD, sheets, and assets healthy at ${view.id}`, async () => {
      const { page, health } = await openGamePage(session, view);
      await enterWorld(page, view.id === '390x844' ? 'HudPort' : view.id === '844x390' ? 'HudLand' : 'HudDesk');
      await assertHudClear(page, `${view.id}-hud`);
      await assertNoSelect(page, `${view.id}-hud`);

      const nameSelect = await page.evaluate(() => {
        const hud = document.querySelector('#who');
        if (!hud) return true;
        const event = new Event('selectstart', { bubbles: true, cancelable: true });
        hud.dispatchEvent(event);
        return event.defaultPrevented;
      });
      expect(nameSelect).toBe(true);

      for (const panel of PANELS) {
        await openPanel(page, panel);
        await page.waitForTimeout(100);
        const hits = await hudOverlaps(page);
        expect(hits, `${view.id} ${panel} hud`).toEqual([]);
        const sheet = page.locator('#panel');
        expect(await sheet.isHidden()).toBe(false);
        const close = page.locator('#panel [data-action="close"]').first();
        if (await close.count()) {
          const box = await close.boundingBox();
          expect(box?.width ?? 0).toBeGreaterThan(8);
        }
        await closePanels(page);
      }

      await page.click('#menu-open');
      await page.waitForSelector('#menu-help');
      const menuHits = await page.evaluate(() => {
        const menu = document.querySelector('#menu-open')?.getBoundingClientRect();
        const help = document.querySelector('#menu-help')?.getBoundingClientRect();
        return Boolean(menu && help && help.width > 8 && help.height > 8);
      });
      expect(menuHits).toBe(true);
      await page.keyboard.press('Escape');

      const images = await page.evaluate(() =>
        [...document.images].filter((img) => img.naturalWidth === 0 && img.src).map((img) => img.src),
      );
      expect(images, `${view.id} broken images`).toEqual([]);
      await assertHealth(page, health, `${view.id}-health`);
      await page.close();
    }, 150000);
  }
});
