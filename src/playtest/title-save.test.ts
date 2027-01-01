import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { SAVE_VERSION } from '../sim/save';
import {
  PLAYTEST_VIEWS,
  enterWorld,
  openGamePage,
  persistSave,
  readPlayer,
  startPlaytest,
  stopPlaytest,
  type PlaytestSession,
} from './harness';
import { assertHealth, assertHudClear, assertNoSelect } from './invariants';

describe('playtest title, new game, and saves', () => {
  let session: PlaytestSession;

  beforeAll(async () => {
    session = await startPlaytest();
  }, 60000);

  afterAll(async () => {
    await stopPlaytest(session);
  });

  for (const view of PLAYTEST_VIEWS) {
    it(`opens the title, starts a new game, and keeps the HUD usable at ${view.id}`, async () => {
      const { page, health } = await openGamePage(session, view);
      expect(await page.locator('#title-screen .title-menu button').allTextContents()).toEqual([
        'Play',
        'Character Select',
        'New Character',
        'Patch Notes',
        'Settings',
      ]);
      await page.click('#title-notes-btn');
      await page.waitForSelector('#notes-screen:not([hidden])');
      expect(await page.locator('.notes-entry.is-latest').textContent()).toMatch(/v0\.4\.6/);
      await page.click('#notes-back');
      await page.click('#title-settings-btn');
      await page.waitForSelector('#settings-screen:not([hidden])');
      await page.click('#settings-back');
      await enterWorld(page, view.id === '390x844' ? 'Portrait' : view.id === '844x390' ? 'Landscape' : 'Desktop');
      const snap = await readPlayer(page);
      expect(snap.zoneId).toBe('hoffender');
      expect(snap.hp).toBeGreaterThan(0);
      expect(snap.name.length).toBeGreaterThan(2);
      await assertHudClear(page, `${view.id}-new-game`);
      await assertNoSelect(page, `${view.id}-new-game`);
      await assertHealth(page, health, `${view.id}-new-game`);
      await page.close();
    }, 120000);
  }

  it('persists zone, position, vitals, gold, bags, gear, and quests across reload', async () => {
    const view = PLAYTEST_VIEWS[0];
    const page = await session.browser.newPage({ viewport: { width: view.width, height: view.height }, hasTouch: true });
    const health = { consoleErrors: [] as string[], pageErrors: [] as string[], failedRequests: [] as string[] };
    page.on('pageerror', (error) => health.pageErrors.push(String(error)));
    await page.addInitScript(() => {
      if (!sessionStorage.getItem('aldmoor-playtest-boot')) {
        localStorage.clear();
        sessionStorage.setItem('aldmoor-playtest-boot', '1');
      }
    });
    await page.goto(`${session.origin}/?debug=1&hour=12`, { waitUntil: 'domcontentloaded' });
    await enterWorld(page, 'SaveHero');
    await page.evaluate(() => {
      const api = (window as unknown as Window & {
        __ALDMOOR__: {
          getState: () => {
            copper: number;
            mana: number;
            xp: number;
            equipment: Record<string, string | null>;
            bags: Array<{ slots: Array<{ itemId: string; qty: number } | null> } | null>;
            quests: Record<string, { stage: string; progress: number }>;
            actors: Array<{ id: string; hp: number; x: number; y: number }>;
            playerId: string;
          };
          push: (intent: { type: string; x?: number; y?: number; zoneId?: string }) => void;
        };
      }).__ALDMOOR__;
      const state = api.getState();
      const player = state.actors.find((actor) => actor.id === state.playerId)!;
      state.copper = 77;
      player.hp = Math.max(8, player.hp - 5);
      state.xp = 12;
      state.quests.wolf_pelts = { stage: 'active', progress: 2 };
      if (state.bags[0]) state.bags[0].slots[0] = { itemId: 'wolf_pelt', qty: 2 };
      api.push({ type: 'debugTeleport', x: player.x + 24, y: player.y });
    });
    await persistSave(page);
    const before = await readPlayer(page);
    await page.reload({ waitUntil: 'domcontentloaded' });
    await page.waitForSelector('#play-btn');
    expect((await page.locator('#play-btn').textContent())?.trim()).toBe('Continue');
    await page.click('#play-btn');
    await page.waitForFunction(() => document.getElementById('gate')?.hidden === true, undefined, { timeout: 45000 });
    await page.waitForFunction(() => Boolean((window as unknown as Window & { __ALDMOOR__?: unknown }).__ALDMOOR__), undefined, { timeout: 30000 });
    const after = await readPlayer(page);
    expect(after.zoneId).toBe(before.zoneId);
    expect(after.copper).toBe(77);
    expect(after.hp).toBe(before.hp);
    expect(after.xp).toBe(12);
    expect(after.quests.wolf_pelts?.stage).toBe('active');
    expect(after.bags[0]?.[0]?.itemId).toBe('wolf_pelt');
    expect(after.equipment.primary).toBe(before.equipment.primary);
    expect(Math.hypot(after.x - before.x, after.y - before.y)).toBeLessThan(8);
    const stored = await page.evaluate(() => {
      const raw = localStorage.getItem('aldmoor-roster');
      return raw ? (JSON.parse(raw) as { slots: Array<{ save: { version: number } }> }) : null;
    });
    expect(stored?.slots[0]?.save.version).toBe(SAVE_VERSION);
    await assertHealth(page, health, 'reload-save');
    await page.close();
  }, 120000);

  it('loads a pre-Build 2 version 3 roster save and ignores a corrupt roster blob', async () => {
    const view = PLAYTEST_VIEWS[2];
    const page = await session.browser.newPage({ viewport: { width: view.width, height: view.height } });
    const health = { consoleErrors: [] as string[], pageErrors: [] as string[], failedRequests: [] as string[] };
    page.on('pageerror', (error) => health.pageErrors.push(String(error)));
    await page.addInitScript(() => {
      localStorage.clear();
      const save = {
        version: 3,
        savedAt: 1710000000000,
        zoneId: 'hoffender',
        x: 1600,
        y: 2100,
        facing: 's',
        raceId: 'barbarian',
        classId: 'warrior',
        sex: 'female',
        name: 'Bram',
        level: 4,
        xp: 120,
        hp: 40,
        mana: 0,
        focus: 0,
        copper: 85,
        baseStats: { str: 15, sta: 12, agi: 10, dex: 9, wis: 8, int: 6, cha: 8 },
        bags: [
          { itemId: 'threadbare_sack', slots: [{ itemId: 'wolf_pelt', qty: 3 }, { itemId: 'trail_ration', qty: 1 }, null, null] },
          null,
          null,
          null,
          null,
          null,
          null,
          null,
        ],
        equipment: { head: null, chest: 'cracked_leather_tunic', hands: null, legs: null, feet: 'cracked_leather_boots', primary: 'worn_axe', secondary: null },
        quests: { wolf_pelts: { stage: 'active', progress: 1 } },
        learned: ['kick'],
        loadout: ['kick', '', '', '', ''],
        charts: ['hoffender'],
        petOrder: 'follow',
        petStance: 'follow',
        factions: { hoffender: 10 },
        bindZone: 'hoffender',
        bindX: 1500,
        bindY: 2000,
        autoAttackOffOnKill: true,
        cameraZoom: 3.5,
      };
      localStorage.setItem('aldmoor-roster', JSON.stringify({ activeId: 'c0', slots: [{ id: 'c0', save }] }));
    });
    await page.goto(`${session.origin}/?debug=1&hour=12`, { waitUntil: 'domcontentloaded' });
    await page.waitForSelector('#play-btn');
    expect((await page.locator('#play-btn').textContent())?.trim()).toBe('Continue');
    await page.click('#play-btn');
    await page.waitForFunction(() => document.getElementById('gate')?.hidden === true, undefined, { timeout: 45000 });
    const snap = await readPlayer(page);
    expect(snap.name).toBe('Bram');
    expect(snap.copper).toBe(85);
    expect(snap.level).toBe(4);
    expect(snap.quests.wolf_pelts?.stage).toBe('active');
    await page.close();

    const broken = await session.browser.newPage({ viewport: { width: 390, height: 844 } });
    const brokenHealth = { consoleErrors: [] as string[], pageErrors: [] as string[], failedRequests: [] as string[] };
    broken.on('pageerror', (error) => brokenHealth.pageErrors.push(String(error)));
    await broken.addInitScript(() => {
      localStorage.clear();
      localStorage.setItem('aldmoor-roster', '{not json');
    });
    await broken.goto(`${session.origin}/?debug=1`, { waitUntil: 'domcontentloaded' });
    await broken.waitForSelector('#play-btn');
    expect((await broken.locator('#play-btn').textContent())?.trim()).toBe('Play');
    expect(brokenHealth.pageErrors).toEqual([]);
    await broken.close();
  }, 120000);
});
