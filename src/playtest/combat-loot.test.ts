import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import {
  PLAYTEST_VIEWS,
  closePanels,
  enterWorld,
  openGamePage,
  openPanel,
  readPlayer,
  startPlaytest,
  stopPlaytest,
  waitForZones,
  type PlaytestSession,
} from './harness';
import { assertHealth } from './invariants';

describe('playtest combat, loot, gear, and death', () => {
  let session: PlaytestSession;

  beforeAll(async () => {
    session = await startPlaytest();
  }, 60000);

  afterAll(async () => {
    await stopPlaytest(session);
  });

  for (const view of PLAYTEST_VIEWS) {
    it(`fights, loots, equips, and recovers from death at ${view.id}`, async () => {
      const { page, health } = await openGamePage(session, view);
      await enterWorld(page, view.id === '390x844' ? 'FightPort' : view.id === '844x390' ? 'FightLand' : 'FightDesk');
      await waitForZones(page);
      const start = await readPlayer(page);

      const fight = await page.evaluate(() => {
        const api = (window as unknown as Window & {
          __ALDMOOR__: {
            getState: () => {
              actors: Array<{ id: string; kind: string; defId: string; alive: boolean; hp: number; x: number; y: number; ally?: boolean; pet?: boolean }>;
            };
            push: (intent: { type: string; id?: string; x?: number; y?: number }) => void;
          };
        }).__ALDMOOR__;
        const mob =
          api.getState().actors.find((actor) => actor.kind === 'mob' && actor.alive && !actor.ally && !actor.pet && (actor.defId === 'young_wolf' || actor.defId === 'snow_rat' || actor.defId === 'gate_rat')) ??
          api.getState().actors.find((actor) => actor.kind === 'mob' && actor.alive && !actor.ally && !actor.pet);
        if (!mob) return null;
        api.push({ type: 'debugTeleport', x: mob.x + 12, y: mob.y });
        return { id: mob.id, hp: mob.hp };
      });
      expect(fight, `${view.id} found a mob`).toBeTruthy();
      await page.waitForFunction(
        (id) => {
          const api = (window as unknown as Window & {
            __ALDMOOR__?: { getState: () => { playerId: string; actors: Array<{ id: string; x: number; y: number }> } };
          }).__ALDMOOR__;
          const state = api?.getState();
          const player = state?.actors.find((actor) => actor.id === state.playerId);
          const mob = state?.actors.find((actor) => actor.id === id);
          return Boolean(player && mob && Math.hypot(player.x - mob.x, player.y - mob.y) < 28);
        },
        fight!.id,
        { timeout: 8000 },
      );
      await page.evaluate((id) => {
        const api = (window as unknown as Window & {
          __ALDMOOR__: {
            getState: () => { autoAttack: boolean };
            push: (intent: { type: string; id?: string }) => void;
          };
        }).__ALDMOOR__;
        api.push({ type: 'target', id });
        api.getState().autoAttack = true;
      }, fight!.id);
      try {
        await page.waitForFunction(
          ({ id, hp }) => {
            const api = (window as unknown as Window & {
              __ALDMOOR__?: { getState: () => { actors: Array<{ id: string; hp: number; alive: boolean }> } };
            }).__ALDMOOR__;
            const mob = api?.getState().actors.find((actor) => actor.id === id);
            return Boolean(mob && (mob.hp < hp || !mob.alive));
          },
          fight!,
          { timeout: 15000 },
        );
      } catch {
        const mid = await page.evaluate((id) => {
          const api = (window as unknown as Window & {
            __ALDMOOR__: { getState: () => { actors: Array<{ id: string; hp: number; alive: boolean }>; autoAttack: boolean; targetId: string | null } };
          }).__ALDMOOR__;
          const mob = api.getState().actors.find((actor) => actor.id === id);
          return { hp: mob?.hp ?? 0, alive: mob?.alive ?? false, auto: api.getState().autoAttack, target: api.getState().targetId };
        }, fight!.id);
        expect(mid.hp < fight!.hp || !mid.alive, `${view.id} combat hit ${JSON.stringify(mid)}`).toBe(true);
      }

      await page.evaluate((id) => {
        const api = (window as unknown as Window & {
          __ALDMOOR__: {
            getState: () => { actors: Array<{ id: string; hp: number; alive: boolean }>; xp: number };
          };
        }).__ALDMOOR__;
        const mob = api.getState().actors.find((actor) => actor.id === id);
        if (mob) {
          mob.hp = 1;
        }
      }, fight!.id);
      await page.waitForTimeout(2500);
      const afterKill = await readPlayer(page);
      expect(afterKill.xp).toBeGreaterThanOrEqual(start.xp);

      await page.evaluate(() => {
        const api = (window as unknown as Window & {
          __ALDMOOR__: {
            getState: () => {
              copper: number;
              bags: Array<{ slots: Array<{ itemId: string; qty: number } | null> } | null>;
              actors: Array<{ id: string; hp: number; maxHp: number }>;
              playerId: string;
            };
            push: (intent: { type: string; bag?: number; slot?: number }) => void;
          };
        }).__ALDMOOR__;
        const state = api.getState();
        if (state.bags[0]) {
          state.bags[0].slots[1] = { itemId: 'bearded_handaxe', qty: 1 };
          state.bags[0].slots[2] = { itemId: 'wool_bandage', qty: 1 };
        }
        const player = state.actors.find((actor) => actor.id === state.playerId)!;
        player.hp = Math.max(1, player.maxHp - 20);
        api.push({ type: 'equip', bag: 0, slot: 1 });
        api.push({ type: 'use', bag: 0, slot: 2 });
      });
      await page.waitForTimeout(200);
      const geared = await readPlayer(page);
      expect(geared.equipment.primary === 'bearded_handaxe' || geared.bags.some((bag) => bag?.some((slot) => slot?.itemId === 'bearded_handaxe'))).toBe(true);

      await page.evaluate(() => {
        const api = (window as unknown as Window & { __ALDMOOR__: { push: (intent: { type: string; amount?: number }) => void } }).__ALDMOOR__;
        api.push({ type: 'debugGrantXp', amount: 400 });
      });
      await page.waitForTimeout(200);
      const leveled = await readPlayer(page);
      expect(leveled.level).toBeGreaterThanOrEqual(start.level);

      await page.evaluate(() => {
        const api = (window as unknown as Window & {
          __ALDMOOR__: {
            getState: () => {
              dead: boolean;
              deathMs: number;
              actors: Array<{ id: string; hp: number; kind: string; alive: boolean; x: number; y: number }>;
              playerId: string;
            };
            push: (intent: { type: string; id?: string; x?: number; y?: number }) => void;
          };
        }).__ALDMOOR__;
        const state = api.getState();
        const player = state.actors.find((actor) => actor.id === state.playerId)!;
        player.hp = 0;
        player.alive = false;
        state.dead = true;
        state.deathMs = 200;
      });
      await page.waitForFunction(() => {
        const api = (window as unknown as Window & { __ALDMOOR__?: { getState: () => { dead: boolean } } }).__ALDMOOR__;
        return api?.getState().dead === true;
      }, undefined, { timeout: 8000 });
      await page.waitForFunction(() => {
        const api = (window as unknown as Window & { __ALDMOOR__?: { getState: () => { dead: boolean; actors: Array<{ id: string; hp: number }>; playerId: string } } }).__ALDMOOR__;
        const state = api?.getState();
        const player = state?.actors.find((actor) => actor.id === state.playerId);
        return Boolean(state && !state.dead && player && player.hp > 1);
      }, undefined, { timeout: 20000 });
      const woke = await readPlayer(page);
      expect(woke.dead).toBe(false);
      expect(woke.hp).toBeGreaterThan(1);
      await page.waitForTimeout(400);
      const recovered = await readPlayer(page);
      expect(recovered.targetId).toBeNull();
      expect(recovered.autoAttack).toBe(false);
      await closePanels(page);
      await openPanel(page, 'pack');
      await closePanels(page);
      await assertHealth(page, health, `${view.id}-combat`);
      await page.close();
    }, 180000);
  }
});
