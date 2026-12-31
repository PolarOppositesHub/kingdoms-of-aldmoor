import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import {
  PLAYTEST_VIEWS,
  closePanels,
  enterWorld,
  enterZone,
  openGamePage,
  readPlayer,
  startPlaytest,
  stopPlaytest,
  waitForZones,
  type PlaytestSession,
} from './harness';
import { assertHealth, assertHudClear } from './invariants';

async function talkTo(page: import('playwright').Page, defId: string): Promise<void> {
  await page.evaluate((id) => {
    const api = (window as unknown as Window & {
      __ALDMOOR__: {
        getState: () => { actors: Array<{ id: string; defId: string; x: number; y: number; kind: string }> };
        push: (intent: { type: string; id?: string; x?: number; y?: number }) => void;
      };
    }).__ALDMOOR__;
    const npc = api.getState().actors.find((actor) => actor.defId === id);
    if (!npc) throw new Error(`missing npc ${id}`);
    api.push({ type: 'debugTeleport', x: npc.x, y: npc.y + 16 });
  }, defId);
  await page.waitForFunction((id) => {
    const api = (window as unknown as Window & {
      __ALDMOOR__?: {
        getState: () => { playerId: string; actors: Array<{ id: string; defId: string; x: number; y: number }> };
      };
    }).__ALDMOOR__;
    const state = api?.getState();
    const player = state?.actors.find((actor) => actor.id === state.playerId);
    const npc = state?.actors.find((actor) => actor.defId === id);
    return Boolean(player && npc && Math.hypot(player.x - npc.x, player.y - npc.y) <= 24);
  }, defId, { timeout: 8000 });
  await page.evaluate(() => {
    document.getElementById('talk')?.click();
  });
  await page.waitForFunction(() => {
    const api = (window as unknown as Window & { __ALDMOOR__?: { getState: () => { ui: { panel: string } } } }).__ALDMOOR__;
    const panel = api?.getState().ui.panel;
    return panel === 'dialogue' || panel === 'merchant' || Boolean(document.querySelector('[data-sheet="dialogue"], [data-sheet="merchant"]'));
  }, undefined, { timeout: 8000 });
}

describe('playtest NPCs, dialogue, shops, and barter', () => {
  let session: PlaytestSession;

  beforeAll(async () => {
    session = await startPlaytest();
  }, 60000);

  afterAll(async () => {
    await stopPlaytest(session);
  });

  for (const view of PLAYTEST_VIEWS) {
    it(`talks to Hoffender NPCs and closes dialogue at ${view.id}`, async () => {
      const { page, health } = await openGamePage(session, view);
      await enterWorld(page, view.id === '390x844' ? 'TalkPort' : view.id === '844x390' ? 'TalkLand' : 'TalkDesk');
      await waitForZones(page);
      await talkTo(page, 'freya');
      expect(await page.locator('[data-sheet="dialogue"], [data-panel="dialogue"], #panel').count()).toBeGreaterThan(0);
      const speech = await page.locator('#panel').textContent();
      expect(speech?.length ?? 0).toBeGreaterThan(8);
      const choice = page.locator('[data-action="choice"]').first();
      if (await choice.count()) await choice.click();
      await closePanels(page);
      const after = await readPlayer(page);
      expect(after.panel).toBe('none');
      await talkTo(page, 'freya');
      await closePanels(page);
      await talkTo(page, 'freya');
      await closePanels(page);
      expect((await readPlayer(page)).panel).toBe('none');
      await assertHudClear(page, `${view.id}-dialogue`);
      await assertHealth(page, health, `${view.id}-dialogue`);
      await page.close();
    }, 120000);

    it(`buys, sells, and handles empty gold or a full pack at ${view.id}`, async () => {
      const { page, health } = await openGamePage(session, view);
      await enterWorld(page, view.id === '390x844' ? 'ShopPort' : view.id === '844x390' ? 'ShopLand' : 'ShopDesk');
      await waitForZones(page);
      await enterZone(page, 'shop');
      await talkTo(page, 'brenna');
      const shopBtn = page.getByRole('button', { name: /wares|shop|buy|trade|goods|show/i }).first();
      if (await shopBtn.count()) await shopBtn.click();
      await page.evaluate(() => {
        const api = (window as unknown as Window & {
          __ALDMOOR__: { getState: () => { ui: { panel: string; npcId: string | null }; copper: number; actors: Array<{ id: string; defId: string }> } };
        }).__ALDMOOR__;
        const state = api.getState();
        const npc = state.actors.find((actor) => actor.defId === 'brenna');
        if (npc) {
          state.ui.panel = 'merchant';
          state.ui.npcId = npc.id;
        }
        state.copper = 80;
      });
      await page.waitForSelector('[data-action="barter-get"]', { timeout: 8000 });
      const before = await readPlayer(page);
      await page.locator('[data-action="barter-get"][data-item="trail_ration"]').last().click();
      await page.click('[data-action="barter-trade"]');
      await page.waitForTimeout(200);
      const bought = await readPlayer(page);
      expect(bought.copper).toBeLessThan(before.copper);
      expect(bought.bags.some((bag) => bag?.some((slot) => slot?.itemId === 'trail_ration'))).toBe(true);

      await page.evaluate(() => {
        const api = (window as unknown as Window & { __ALDMOOR__: { getState: () => { copper: number } } }).__ALDMOOR__;
        api.getState().copper = 0;
      });
      await page.locator('[data-action="barter-get"][data-item="wool_bandage"]').last().click();
      const trade = page.locator('[data-action="barter-trade"]');
      if (await trade.isEnabled()) await trade.click();
      await page.waitForTimeout(150);
      expect((await readPlayer(page)).copper).toBe(0);

      await page.evaluate(() => {
        const api = (window as unknown as Window & {
          __ALDMOOR__: {
            getState: () => {
              copper: number;
              bags: Array<{ itemId: string; slots: Array<{ itemId: string; qty: number } | null> } | null>;
            };
          };
        }).__ALDMOOR__;
        const state = api.getState();
        state.copper = 200;
        for (let bag = 0; bag < state.bags.length; bag += 1) {
          state.bags[bag] = {
            itemId: 'hide_satchel',
            slots: Array.from({ length: 8 }, () => ({ itemId: 'iron_helm', qty: 1 })),
          };
        }
      });
      await page.locator('[data-action="barter-get"][data-item="trail_ration"]').last().click();
      if (await trade.isEnabled()) await trade.click();
      await page.waitForTimeout(150);
      const stuffed = await readPlayer(page);
      expect(stuffed.bags.every((bag) => bag?.every((slot) => slot?.itemId === 'iron_helm'))).toBe(true);

      await page.evaluate(() => {
        const api = (window as unknown as Window & {
          __ALDMOOR__: { getState: () => { bags: Array<{ slots: Array<{ itemId: string; qty: number } | null> } | null> } };
        }).__ALDMOOR__;
        const bags = api.getState().bags;
        if (bags[0]) bags[0].slots[0] = { itemId: 'wolf_pelt', qty: 1 };
      });
      await page.evaluate(() => {
        (window as unknown as Window & { __aldmoorTest?: { openBarter: (filled?: boolean) => void } }).__aldmoorTest?.openBarter(false);
      });
      await page.waitForSelector('[data-sheet="merchant"]', { timeout: 8000 });
      await page.evaluate(() => {
        document.querySelector<HTMLButtonElement>('[data-action="barter-tab"][data-tab="yours"]')?.click();
      });
      await page.waitForTimeout(120);
      const give = page.locator('[data-action="barter-give"]').first();
      if (await give.count()) {
        await give.click();
        await page.click('[data-action="barter-trade"]');
        await page.waitForTimeout(150);
      }
      await closePanels(page);
      expect((await readPlayer(page)).panel).toBe('none');
      await page.evaluate(() => {
        const hooks = (window as unknown as Window & { __aldmoorTest?: { openBarter: (filled?: boolean) => void } }).__aldmoorTest;
        hooks?.openBarter(false);
        hooks?.openBarter(true);
      });
      await page.waitForTimeout(120);
      await closePanels(page);
      await assertHealth(page, health, `${view.id}-shop`);
      await page.close();
    }, 150000);
  }
});
