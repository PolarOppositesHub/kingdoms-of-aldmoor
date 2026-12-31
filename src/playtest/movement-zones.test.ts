import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { parentBreadcrumb } from '../sim/discovery';
import { expectFramed, expectHeroCentered } from './camera';
import {
  PLAYTEST_VIEWS,
  closePanels,
  enterWorld,
  enterZone,
  openGamePage,
  openPanel,
  readPlayer,
  readView,
  standAt,
  startPlaytest,
  stopPlaytest,
  waitForZones,
  walkDoor,
  type PlaytestSession,
} from './harness';
import { assertHealth, assertHudClear, playerOnMap } from './invariants';
import { doorsOf, exitDoorOf, isInteriorMap, loadPlaytestMaps, parentDoorFor } from './maps';

const maps = loadPlaytestMaps();
const HOFFENDER_INTERIORS = [
  'inn',
  'shop',
  'needles',
  'forge',
  'smithy',
  'mead',
  'warrior',
  'warden',
  'wizard',
  'shaman',
  'rogue',
  'berserker',
  'house',
  'room_hoffender_1',
  'room_hoffender_2',
  'room_hoffender_3',
];

describe('playtest movement, collision, and zones', () => {
  let session: PlaytestSession;

  beforeAll(async () => {
    session = await startPlaytest();
  }, 60000);

  afterAll(async () => {
    await stopPlaytest(session);
  });

  for (const view of PLAYTEST_VIEWS) {
    it(`walks with keyboard, D-pad, and tap-to-move at ${view.id}`, async () => {
      const { page, health } = await openGamePage(session, view);
      await enterWorld(page, view.id === '390x844' ? 'MovePort' : view.id === '844x390' ? 'MoveLand' : 'MoveDesk');
      await page.evaluate(() => {
        const api = (window as unknown as Window & { __ALDMOOR__: { getState: () => { tapToMove: boolean }; content: unknown } }).__ALDMOOR__;
        api.getState().tapToMove = true;
      });
      await standAt(page, 1864, 2280);
      await page.waitForTimeout(200);
      const start = await readPlayer(page);
      await page.keyboard.down('d');
      await page.waitForFunction(
        (x) => {
          const api = (window as unknown as Window & { __ALDMOOR__?: { getState: () => { playerId: string; actors: Array<{ id: string; x: number }> } } }).__ALDMOOR__;
          const player = api?.getState().actors.find((actor) => actor.id === api.getState().playerId);
          return Boolean(player && player.x > x + 8);
        },
        start.x,
        { timeout: 4000 },
      );
      await page.keyboard.up('d');
      await page.waitForTimeout(120);
      const keyed = await readPlayer(page);
      expect(keyed.x, `${view.id} keyboard`).toBeGreaterThan(start.x + 8);

      await page.evaluate(() => {
        (window as unknown as Window & { __aldmoorTest?: { openPanel: (id: string) => void } }).__aldmoorTest?.openPanel('settings');
      });
      await page.waitForSelector('[data-action="set-move"][data-value="dpad"]');
      await page.click('[data-action="set-move"][data-value="dpad"]');
      await closePanels(page);
      const beforePad = await readPlayer(page);
      expect(await page.locator('#pad').getAttribute('data-scheme')).toBe('dpad');
      await page.evaluate(() => {
        const button = document.querySelector('#pad .dir.right');
        button?.dispatchEvent(new PointerEvent('pointerdown', { bubbles: true, cancelable: true, pointerId: 1, pointerType: 'touch' }));
      });
      await page.waitForFunction(
        ({ x, y }) => {
          const api = (window as unknown as Window & { __ALDMOOR__?: { getState: () => { playerId: string; actors: Array<{ id: string; x: number; y: number }> } } }).__ALDMOOR__;
          const player = api?.getState().actors.find((actor) => actor.id === api.getState().playerId);
          return Boolean(player && Math.hypot(player.x - x, player.y - y) > 6);
        },
        { x: beforePad.x, y: beforePad.y },
        { timeout: 4000 },
      );
      await page.evaluate(() => {
        const button = document.querySelector('#pad .dir.right');
        button?.dispatchEvent(new PointerEvent('pointerup', { bubbles: true, cancelable: true, pointerId: 1, pointerType: 'touch' }));
      });
      const padded = await readPlayer(page);
      expect(Math.hypot(padded.x - beforePad.x, padded.y - beforePad.y), `${view.id} dpad`).toBeGreaterThan(6);

      const beforeTap = await readPlayer(page);
      const canvas = await page.locator('#map-slot canvas').boundingBox();
      expect(canvas).toBeTruthy();
      await page.mouse.click(canvas!.x + canvas!.width / 2, canvas!.y + canvas!.height / 2 + 36);
      await page.waitForFunction(
        ({ x, y }) => {
          const api = (window as unknown as Window & { __ALDMOOR__?: { getState: () => { playerId: string; actors: Array<{ id: string; x: number; y: number }> } } }).__ALDMOOR__;
          const player = api?.getState().actors.find((actor) => actor.id === api.getState().playerId);
          return Boolean(player && Math.hypot(player.x - x, player.y - y) > 4);
        },
        { x: beforeTap.x, y: beforeTap.y },
        { timeout: 4000 },
      );
      const tapped = await readPlayer(page);
      expect(Math.hypot(tapped.x - beforeTap.x, tapped.y - beforeTap.y), `${view.id} tap-to-move`).toBeGreaterThan(4);

      const ground = await playerOnMap(page);
      expect(ground.inside).toBe(true);
      expect(ground.blocked).toBe(false);
      await assertHudClear(page, `${view.id}-move`);
      await assertHealth(page, health, `${view.id}-move`);
      await page.close();
    }, 120000);

    it(`stops at Hoffender walls and map edges at ${view.id}`, async () => {
      const { page, health } = await openGamePage(session, view);
      await enterWorld(page, view.id === '390x844' ? 'WallPort' : view.id === '844x390' ? 'WallLand' : 'WallDesk');
      await standAt(page, 24, 24);
      await page.waitForTimeout(80);
      await page.keyboard.down('a');
      await page.keyboard.down('w');
      await page.waitForTimeout(700);
      await page.keyboard.up('a');
      await page.keyboard.up('w');
      const edge = await playerOnMap(page);
      expect(edge.inside, `${view.id} stayed on map`).toBe(true);
      expect(edge.x).toBeGreaterThanOrEqual(0);
      expect(edge.y).toBeGreaterThanOrEqual(0);
      await assertHealth(page, health, `${view.id}-collision`);
      await page.close();
    }, 120000);
  }

  for (const view of PLAYTEST_VIEWS) {
    it(`enters and exits every Hoffender interior with a framed camera at ${view.id}`, async () => {
      const { page, health } = await openGamePage(session, view);
      await enterWorld(page, view.id === '390x844' ? 'InPort' : view.id === '844x390' ? 'InLand' : 'InDesk');
      await waitForZones(page);
      const city = maps.get('hoffender')!;
      for (const interiorId of HOFFENDER_INTERIORS) {
        const door = city.spawns.find((spawn) => spawn.kind === 'door' && spawn.toZone === interiorId);
        expect(door, `${interiorId} door`).toBeTruthy();
        await walkDoor(page, door!.x, door!.y, interiorId);
        const viewDump = await readView(page);
        expect(viewDump.zoneId).toBe(interiorId);
        expectFramed(viewDump, `${view.id} ${interiorId}`);
        expectHeroCentered(viewDump, `${view.id} ${interiorId}`);
        const ground = await playerOnMap(page);
        expect(ground.inside, `${interiorId} inside`).toBe(true);
        const interior = maps.get(interiorId)!;
        const exit = exitDoorOf(interior)!;
        await walkDoor(page, exit.x, exit.y, 'hoffender');
        const back = await readView(page);
        expectFramed(back, `${view.id} ${interiorId} return`);
      }
      await assertHealth(page, health, `${view.id}-hoffender-interiors`);
      await page.close();
    }, 240000);
  }

  it('enters and exits every interior in the renderer and keeps parent breadcrumbs', async () => {
    const { page, health } = await openGamePage(session, PLAYTEST_VIEWS[2]);
    await enterWorld(page, 'AllRooms');
    await waitForZones(page);
    const problems: string[] = [];
    for (const interior of [...maps.values()].filter(isInteriorMap)) {
      const parent = parentDoorFor(maps, interior.zoneId);
      if (!parent) {
        problems.push(`${interior.zoneId} missing parent door`);
        continue;
      }
      try {
        await enterZone(page, parent.parentId);
        await walkDoor(page, parent.door.x, parent.door.y, interior.zoneId);
        const dump = await readView(page);
        expectFramed(dump, `desktop ${interior.zoneId}`);
        const exit = exitDoorOf(interior);
        if (!exit?.toZone) {
          problems.push(`${interior.zoneId} missing exit`);
          continue;
        }
        await walkDoor(page, exit.x, exit.y, exit.toZone === 'house' ? parent.parentId : exit.toZone);
      } catch (error) {
        problems.push(`${interior.zoneId}: ${error instanceof Error ? error.message : String(error)}`);
        await page.screenshot({ path: `test-results/playtest/interior-${interior.zoneId}.png` }).catch(() => undefined);
        await enterZone(page, 'hoffender').catch(() => undefined);
      }
    }
    expect(problems, problems.join('\n')).toEqual([]);
    const crumbs = ['inn', 'needles', 'house', 'bright_shop', 'elden_inn', 'can_shop', 'bram_shop', 'grok_shop', 'ill_shop', 'zas_shop'];
    for (const zoneId of crumbs) {
      await enterZone(page, zoneId);
      await openPanel(page, 'maps');
      await page.waitForSelector('[data-sheet="maps"]', { timeout: 8000 });
      const zoneTab = page.locator('[data-sheet="maps"] [data-maps="zone"]');
      if (await zoneTab.count()) await zoneTab.click();
      await page.waitForTimeout(80);
      const crumb = (await page.locator('[data-sheet="maps"] .maps-crumb').textContent().catch(() => '')) ?? '';
      const expected = parentBreadcrumb(zoneId, Object.fromEntries(maps));
      if (expected && crumb !== expected) problems.push(`${zoneId} breadcrumb "${crumb}" expected "${expected}"`);
      await closePanels(page);
    }
    expect(problems, problems.join('\n')).toEqual([]);
    await assertHealth(page, health, 'all-interiors');
    await page.close();
  }, 900000);

  for (const view of PLAYTEST_VIEWS) {
    it(`crosses Hoffender outdoor zone lines and snaps the camera at ${view.id}`, async () => {
      const { page, health } = await openGamePage(session, view);
      await enterWorld(page, view.id === '390x844' ? 'ZonePort' : view.id === '844x390' ? 'ZoneLand' : 'ZoneDesk');
      await waitForZones(page);
      const city = maps.get('hoffender')!;
      const outdoor = doorsOf(city).filter((door) => {
        const dest = maps.get(door.toZone!);
        return dest && dest.width >= 80;
      });
      expect(outdoor.length).toBeGreaterThan(2);
      for (const door of outdoor) {
        await enterZone(page, 'hoffender');
        await walkDoor(page, door.x, door.y, door.toZone!);
        const dump = await readView(page);
        expect(dump.zoneId).toBe(door.toZone);
        expectFramed(dump, `${view.id} ${door.toZone}`);
        const dest = maps.get(door.toZone!)!;
        const back = dest.spawns.find((spawn) => spawn.kind === 'door' && spawn.toZone === 'hoffender');
        if (back) {
          await walkDoor(page, back.x, back.y, 'hoffender');
          const home = await readView(page);
          expectFramed(home, `${view.id} return ${door.toZone}`);
        }
      }
      await page.evaluate(() => (window as unknown as Window & { __SET_ZOOM__?: (zoom: number) => void }).__SET_ZOOM__?.(5));
      await enterZone(page, 'needles');
      const zoomed = await readView(page);
      expect(zoomed.zoom).toBe(5);
      expectFramed(zoomed, `${view.id} needles zoomed`);
      await assertHealth(page, health, `${view.id}-zonelines`);
      await page.close();
    }, 240000);
  }
});
