import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import type { Page } from 'playwright';
import {
  PLAYTEST_VIEWS,
  closePanels,
  enterWorld,
  enterZone,
  openGamePage,
  openPanel,
  startPlaytest,
  stopPlaytest,
  type PlaytestSession,
} from './harness';

/**
 * Playtest regressions. BUG-MAPS-01 stays here as a passing check so a later
 * Maps session change cannot reopen on the previous World view.
 */
describe('playtest known bugs', () => {
  let session: PlaytestSession;

  beforeAll(async () => {
    session = await startPlaytest();
  }, 60000);

  afterAll(async () => {
    await stopPlaytest(session);
  });

  async function expectInnZoneMaps(page: Page): Promise<void> {
    await page.waitForSelector('[data-sheet="maps"]');
    const title = (await page.locator('[data-sheet="maps"] h2').textContent()) ?? '';
    const crumb = (await page.locator('[data-sheet="maps"] .maps-crumb').textContent().catch(() => '')) ?? '';
    const zoneOn = await page.locator('[data-sheet="maps"] [data-maps="zone"]').getAttribute('aria-pressed');
    expect(title).toMatch(/Frosthearth Inn/);
    expect(crumb).toMatch(/in Hoffender - Frostmere Wilds/);
    expect(zoneOn).toBe('true');
  }

  async function openWorldThenClose(
    page: Page,
    close: 'button' | 'escape' | 'backdrop' | 'journal',
  ): Promise<void> {
    await openPanel(page, 'maps');
    await page.waitForSelector('[data-sheet="maps"]');
    await page.click('[data-maps="world"]');
    await page.waitForTimeout(120);
    expect(await page.locator('[data-maps="world"]').getAttribute('aria-pressed')).toBe('true');
    if (close === 'button') await page.click('[data-sheet="maps"] [data-action="close"]');
    else if (close === 'escape') await page.keyboard.press('Escape');
    else if (close === 'backdrop') await page.locator('#sheet-backdrop').click({ position: { x: 4, y: 4 } });
    else {
      await openPanel(page, 'journal');
      await page.waitForSelector('[data-sheet="journal"]');
      await closePanels(page);
    }
    await page.waitForSelector('[data-sheet="maps"]', { state: 'hidden', timeout: 8000 }).catch(() => undefined);
    await page.waitForTimeout(200);
  }

  for (const view of PLAYTEST_VIEWS) {
    it(`BUG-MAPS-01: reopening Maps after close should reset to the current zone and show an interior parent breadcrumb at ${view.id}`, async () => {
      const { page } = await openGamePage(session, view);
      await enterWorld(page, view.id === '390x844' ? 'MapBug' : view.id === '844x390' ? 'MapLand' : 'MapDesk');
      await openWorldThenClose(page, 'button');
      await enterZone(page, 'inn');
      await openPanel(page, 'maps');
      await expectInnZoneMaps(page);
      await page.click('[data-maps="world"]');
      await page.waitForTimeout(120);
      expect(await page.locator('[data-sheet="maps"] h2').textContent()).toBe('World Map');
      await page.click('[data-maps="zone"]');
      await page.waitForTimeout(120);
      await expectInnZoneMaps(page);
      await page.close();
    }, 120000);
  }

  it('BUG-MAPS-01: Maps reopen resets after Escape, backdrop, or switching to another sheet', async () => {
    const { page } = await openGamePage(session, { id: '390x844', width: 390, height: 844 });
    await enterWorld(page, 'MapClose');
    for (const close of ['escape', 'backdrop', 'journal'] as const) {
      await enterZone(page, 'hoffender');
      await openWorldThenClose(page, close);
      await enterZone(page, 'inn');
      await openPanel(page, 'maps');
      await expectInnZoneMaps(page);
      await page.click('[data-sheet="maps"] [data-action="close"]');
      await page.waitForTimeout(160);
    }
    await page.close();
  }, 180000);
});
