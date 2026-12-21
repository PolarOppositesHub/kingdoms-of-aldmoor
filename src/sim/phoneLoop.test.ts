import { describe, expect, it } from 'vitest';
import { loadContent } from './content';
import { parseTiledMap, type TiledJson } from './map';
import { applyIntent } from './intents';
import { createWorld, getPlayer } from './state';
import { captureSave, migrateSave } from './save';
import { buyLot, claimBounty, ensurePhone, itemBuyPrice, itemSellPrice, listAuction, notePhoneKill, resolveOffline, startJob, startRun } from './phoneLoop';
import { tradePrice } from './pricing';
import { readFileSync } from 'node:fs';
import { join } from 'node:path';

const content = loadContent();
const map = parseTiledMap(JSON.parse(readFileSync(join(process.cwd(), 'src/assets/hoffender.tmj'), 'utf8')) as TiledJson);

function hero() {
  const state = createWorld(content, map, 11);
  state.bags[0] = { itemId: 'threadbare_sack', slots: [{ itemId: 'wolf_pelt', qty: 3 }, null, null, null] };
  return state;
}

describe('phone loop', () => {
  it('posts daily bounties without any streak field', () => {
    const state = hero();
    ensurePhone(state, content, Date.UTC(2026, 11, 21));
    expect(state.phone.bounties.length).toBe(3);
    expect(JSON.stringify(state.phone)).not.toMatch(/streak/i);
    expect(state.phone.bounties.every((row) => row.need > 0 && row.rewardCopper > 0)).toBe(true);
  });

  it('routes auction prices through tradePrice', () => {
    expect(itemSellPrice(content, 'wolf_pelt', 2)).toBe(tradePrice({ npcId: 'auctioneer', list: content.items.wolf_pelt.value, side: 'sell', qty: 2 }));
    expect(itemBuyPrice(content, 'trail_ration', 1)).toBe(tradePrice({ npcId: 'auctioneer', list: content.items.trail_ration.value * 2, side: 'buy', qty: 1 }));
    const state = hero();
    ensurePhone(state, content, Date.UTC(2026, 11, 21));
    const board = state.phone.lots.find((lot) => lot.seller === 'board' && lot.itemId === 'trail_ration')!;
    expect(board.price).toBe(itemBuyPrice(content, 'trail_ration', board.qty));
    state.copper = 1000;
    buyLot(state, content, board.id, () => undefined);
    expect(state.copper).toBe(1000 - tradePrice({ npcId: 'auctioneer', list: board.price, side: 'buy', qty: 1 }));
  });

  it('lists loot, sells it offline, and fills a welcome summary only when something happened', () => {
    const state = hero();
    const now = Date.UTC(2026, 11, 21, 12);
    ensurePhone(state, content, now);
    listAuction(state, content, 0, 0, itemSellPrice(content, 'wolf_pelt', 3), now, () => undefined);
    expect(state.phone.lots.some((lot) => lot.seller === 'player')).toBe(true);
    const quiet = hero();
    ensurePhone(quiet, content, now);
    expect(resolveOffline(quiet, content, now + 1000, now)).toBeNull();
    const later = now + 9 * 60 * 60 * 1000;
    const welcome = resolveOffline(state, content, later, now);
    expect(welcome?.lines.length).toBeGreaterThan(0);
    expect(welcome?.lines.map((line) => line.text).join(' ')).toMatch(/Sold/);
    expect(welcome?.lines.map((line) => line.text).join(' ')).not.toMatch(/streak/i);
  });

  it('starts a short camp run and pays the purse when the count is met', () => {
    const state = hero();
    const events: string[] = [];
    startRun(state, content, 'frostmere-teeth', Date.UTC(2026, 11, 21), (event) => {
      if (event.type === 'zone') events.push(event.zoneId);
    });
    expect(state.phone.run?.need).toBe(6);
    expect(events).toContain('hoffender');
    state.zoneId = 'hoffender';
    for (let i = 0; i < 6; i += 1) notePhoneKill(state, content, 'young_wolf', () => undefined);
    expect(state.phone.run?.done).toBe(true);
    expect(state.ui.panel).toBe('runend');
    expect(state.copper).toBeGreaterThan(0);
  });

  it('sends a camp job and resolves it from elapsed time with a cap', () => {
    const state = hero();
    const now = Date.UTC(2026, 11, 21, 8);
    ensurePhone(state, content, now);
    startJob(state, 'gather', now, () => undefined);
    const welcome = resolveOffline(state, content, now + 3 * 60 * 60 * 1000, now);
    expect(welcome?.lines.map((line) => line.text).join(' ')).toMatch(/gathered/);
    const capped = hero();
    ensurePhone(capped, content, now);
    startJob(capped, 'gather', now, () => undefined);
    resolveOffline(capped, content, now + 30 * 60 * 60 * 1000, now);
    expect(capped.phone.job).toBeNull();
  });

  it('claims a finished bounty and keeps the board on the save', () => {
    const state = hero();
    ensurePhone(state, content, Date.UTC(2026, 11, 21));
    const bounty = state.phone.bounties[0];
    bounty.progress = bounty.need;
    claimBounty(state, content, bounty.id, () => undefined);
    expect(bounty.claimed).toBe(true);
    const save = captureSave(state, 5);
    expect(save.phone?.bounties[0].claimed).toBe(true);
    expect(migrateSave(save)?.phone?.bounties[0].claimed).toBe(true);
  });

  it('opens the camp sheet from an intent', () => {
    const state = hero();
    applyIntent(state, { type: 'openCamp', now: Date.UTC(2026, 11, 21) }, content, map);
    expect(state.ui.panel).toBe('camp');
    expect(getPlayer(state).name).toBeTruthy();
  });
});
