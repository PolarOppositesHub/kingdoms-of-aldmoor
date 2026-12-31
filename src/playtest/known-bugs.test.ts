import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { enterWorld, enterZone, openGamePage, openPanel, startPlaytest, stopPlaytest, type PlaytestSession } from './harness';

/**
 * Known game bugs found by the playtest suite.
 * These stay as expected failures so CI stays green and a later fix flips them.
 */
describe('playtest known bugs', () => {
  let session: PlaytestSession;

  beforeAll(async () => {
    session = await startPlaytest();
  }, 60000);

  afterAll(async () => {
    await stopPlaytest(session);
  });

  it.fails('BUG-MAPS-01: reopening Maps after close should reset to the current zone and show an interior parent breadcrumb', async () => {
    const { page } = await openGamePage(session, { id: '390x844', width: 390, height: 844 });
    await enterWorld(page, 'MapBug');
    await openPanel(page, 'maps');
    await page.waitForSelector('[data-sheet="maps"]');
    await page.click('[data-maps="world"]');
    await page.waitForTimeout(120);
    await page.click('[data-sheet="maps"] [data-action="close"]');
    await page.waitForTimeout(200);
    await enterZone(page, 'inn');
    await openPanel(page, 'maps');
    await page.waitForSelector('[data-sheet="maps"]');
    const title = (await page.locator('[data-sheet="maps"] h2').textContent()) ?? '';
    const crumb = (await page.locator('[data-sheet="maps"] .maps-crumb').textContent().catch(() => '')) ?? '';
    expect(title).toMatch(/Frosthearth Inn|Hoffender/);
    expect(crumb).toMatch(/Hoffender/);
    await page.close();
  }, 120000);
});
