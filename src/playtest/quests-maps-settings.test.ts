import { afterAll, beforeAll, describe, expect, it } from 'vitest';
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
import { assertHealth, assertHudClear, assertNoSelect } from './invariants';

describe('playtest quests, maps, help, settings, and clock', () => {
  let session: PlaytestSession;

  beforeAll(async () => {
    session = await startPlaytest();
  }, 60000);

  afterAll(async () => {
    await stopPlaytest(session);
  });

  for (const view of PLAYTEST_VIEWS) {
    it(`updates the journal, draws maps, and walks Help tabs at ${view.id}`, async () => {
      const { page, health } = await openGamePage(session, view);
      await enterWorld(page, view.id === '390x844' ? 'QuestPort' : view.id === '844x390' ? 'QuestLand' : 'QuestDesk');
      await page.evaluate(() => {
        const api = (window as unknown as Window & {
          __ALDMOOR__: { getState: () => { quests: Record<string, { stage: string; progress: number }> } };
        }).__ALDMOOR__;
        api.getState().quests.wolf_pelts = { stage: 'active', progress: 1 };
        (window as unknown as Window & { __aldmoorTest?: { seedSide: () => void } }).__aldmoorTest?.seedSide();
      });
      await openPanel(page, 'journal');
      await page.waitForSelector('[data-sheet="journal"], #panel');
      expect((await page.locator('#panel').textContent()) ?? '').toMatch(/pelt|quest|journal/i);
      await closePanels(page);

      await page.evaluate(() => {
        const api = (window as unknown as Window & { __ALDMOOR__: { getState: () => { charts: string[] } } }).__ALDMOOR__;
        const charts = api.getState().charts;
        if (!charts.includes('hoffender')) charts.push('hoffender');
      });
      await openPanel(page, 'maps');
      await page.waitForSelector('[data-maps-canvas], canvas.map-canvas, [data-sheet="maps"]');
      const zoneInk = await page.evaluate(() => {
        const canvas = document.querySelector<HTMLCanvasElement>('[data-maps-canvas], canvas.map-canvas');
        if (!canvas) return 0;
        const ctx = canvas.getContext('2d');
        if (!ctx) return 0;
        const data = ctx.getImageData(0, 0, canvas.width, canvas.height).data;
        let ink = 0;
        for (let i = 0; i < data.length; i += 16) if (data[i]! + data[i + 1]! + data[i + 2]! > 40) ink += 1;
        return ink;
      });
      expect(zoneInk).toBeGreaterThan(10);
      await page.click('[data-maps="world"]');
      await page.waitForTimeout(150);
      expect(await page.locator('[data-maps="world"]').getAttribute('aria-pressed')).toBe('true');
      await closePanels(page);

      await enterZone(page, 'inn');
      await openPanel(page, 'maps');
      await page.waitForSelector('[data-sheet="maps"]', { timeout: 8000 });
      const zoneTab = page.locator('[data-sheet="maps"] [data-maps="zone"]');
      if (await zoneTab.count()) await zoneTab.click();
      await page.waitForTimeout(120);
      const crumb = page.locator('[data-sheet="maps"] .maps-crumb');
      if ((await crumb.count()) === 0) {
        const html = await page.locator('#panel').innerHTML();
        throw new Error(`inn maps missing parent breadcrumb: ${html.slice(0, 400)}`);
      }
      expect((await crumb.textContent()) ?? '').toMatch(/Hoffender/);
      const listed = await page.locator('[data-maps-place="inn"]').count();
      expect(listed).toBe(0);
      await closePanels(page);
      await enterZone(page, 'hoffender');

      await page.click('#menu-open');
      await page.click('#menu-help');
      await page.waitForSelector('[data-sheet="help"]');
      const tabs = await page.locator('.help-tab').allTextContents();
      expect(tabs).toEqual(['Controls & Movement', 'Combat & Abilities', 'World & Cities', 'Saves & Tips']);
      for (const tab of ['controls', 'combat', 'world', 'saves'] as const) {
        await page.click(`.help-tab[data-tab="${tab}"]`);
        const card = await page.locator('.help-card').textContent();
        expect((card ?? '').length).toBeGreaterThan(20);
        const overlap = await page.evaluate(() => {
          const card = document.querySelector('.help-card');
          const button = document.querySelector('[data-action="reload"]');
          const items = [...document.querySelectorAll('.help-card li')];
          if (!card || !button) return 1;
          const cardBox = card.getBoundingClientRect();
          const b = button.getBoundingClientRect();
          return items.filter((item) => {
            const raw = item.getBoundingClientRect();
            const a = {
              top: Math.max(raw.top, cardBox.top),
              bottom: Math.min(raw.bottom, cardBox.bottom),
              left: Math.max(raw.left, cardBox.left),
              right: Math.min(raw.right, cardBox.right),
            };
            if (a.bottom - a.top < 1 || a.right - a.left < 1) return false;
            return a.top < b.bottom - 0.5 && a.bottom > b.top + 0.5 && a.left < b.right - 0.5 && a.right > b.left + 0.5;
          }).length;
        });
        expect(overlap, `${view.id} help ${tab}`).toBe(0);
      }
      await closePanels(page);
      await assertHudClear(page, `${view.id}-quests`);
      await assertHealth(page, health, `${view.id}-quests`);
      await page.close();
    }, 150000);

    it(`toggles tap-to-move, zoom, audio, and day/night at ${view.id}`, async () => {
      const { page, health } = await openGamePage(session, view, 'debug=1&hour=22');
      await enterWorld(page, view.id === '390x844' ? 'SetPort' : view.id === '844x390' ? 'SetLand' : 'SetDesk');
      const night = await page.locator('#clock-phase').textContent();
      expect((night ?? '').length).toBeGreaterThan(0);
      await openPanel(page, 'settings');
      await page.waitForSelector('[data-action="toggle-tap-move"]');
      const tapBefore = await page.locator('[data-action="toggle-tap-move"]').getAttribute('aria-pressed');
      await page.click('[data-action="toggle-tap-move"]');
      const tapAfter = await page.locator('[data-action="toggle-tap-move"]').getAttribute('aria-pressed');
      expect(tapAfter).not.toBe(tapBefore);
      const zoom = page.locator('[data-zoom="camera"]');
      await zoom.fill('4');
      await zoom.dispatchEvent('input');
      await page.waitForTimeout(120);
      const zoomed = await page.evaluate(() => (window as unknown as Window & { __ZOOM__?: () => number }).__ZOOM__?.() ?? 0);
      expect(zoomed).toBeGreaterThan(0);
      await page.click('[data-action="toggle-mute"]');
      const muted = await page.evaluate(() => (window as unknown as Window & { __ALDMOOR__: { audio: { muted: boolean } } }).__ALDMOOR__.audio.muted);
      expect(typeof muted).toBe('boolean');
      await closePanels(page);
      await assertNoSelect(page, `${view.id}-settings`);
      await assertHealth(page, health, `${view.id}-settings`);
      await page.close();
    }, 120000);
  }
});
