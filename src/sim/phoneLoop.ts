/**
 * Short phone sessions: camp runs, daily bounties, offline jobs, and the auction.
 * No login streaks. Offline work resolves from real elapsed time, then stops.
 */

import { addItem, countItem } from './bags';
import { tradePrice } from './pricing';
import { grantXp } from './systems';
import type { ContentDb, GameState, ItemStack } from './types';
import type { Emit } from './events';

export const AUCTION_NPC = 'auctioneer';
export const JOB_CAP_MS = 8 * 60 * 60 * 1000;
export const SALE_STEP_MS = 20 * 60 * 1000;

export type BountyKind = 'kill' | 'named' | 'gather' | 'camp';
export type JobKind = 'gather' | 'scout' | 'craft';

export interface Bounty {
  id: string;
  kind: BountyKind;
  title: string;
  detail: string;
  target: string;
  need: number;
  progress: number;
  claimed: boolean;
  rewardCopper: number;
  rewardXp: number;
}

export interface AuctionLot {
  id: string;
  itemId: string;
  qty: number;
  price: number;
  seller: 'player' | 'board';
  listedAt: number;
  sold: boolean;
}

export interface CampJob {
  kind: JobKind;
  startedAt: number;
  helper: string;
}

export interface CampRun {
  id: string;
  title: string;
  zoneId: string;
  x: number;
  y: number;
  mobIds: string[];
  need: number;
  killed: number;
  rewardCopper: number;
  rewardXp: number;
  returnZone: string;
  returnX: number;
  returnY: number;
  done: boolean;
}

export interface WelcomeLine {
  text: string;
}

export interface WelcomeBack {
  lines: WelcomeLine[];
  copper: number;
}

export interface PhoneState {
  day: string;
  bounties: Bounty[];
  lots: AuctionLot[];
  job: CampJob | null;
  run: CampRun | null;
  welcome: WelcomeBack | null;
  lastSeenAt: number;
}

export interface RunDef {
  id: string;
  title: string;
  minLevel: number;
  maxLevel: number;
  zoneId: string;
  x: number;
  y: number;
  mobIds: string[];
  need: number;
}

const RUNS: RunDef[] = [
  { id: 'frostmere-teeth', title: 'Frostmere teeth', minLevel: 1, maxLevel: 8, zoneId: 'hoffender', x: 1680, y: 980, mobIds: ['young_wolf', 'wolf'], need: 6 },
  { id: 'brook-rows', title: 'Brook rows', minLevel: 1, maxLevel: 10, zoneId: 'bramblebrook', x: 2100, y: 1800, mobIds: ['field_boar', 'mud_wolf'], need: 6 },
  { id: 'greenreach-edge', title: 'Greenreach edge', minLevel: 1, maxLevel: 10, zoneId: 'canipure', x: 700, y: 2000, mobIds: ['wolf', 'young_wolf'], need: 6 },
  { id: 'south-lane', title: 'South lane', minLevel: 1, maxLevel: 10, zoneId: 'thornhaven', x: 2800, y: 1800, mobIds: ['young_wolf', 'wolf'], need: 6 },
  { id: 'weald-hunt', title: 'Weald hunt', minLevel: 1, maxLevel: 10, zoneId: 'eldenmoor', x: 2000, y: 900, mobIds: ['wolf', 'young_wolf'], need: 6 },
  { id: 'lightbrune-slopes', title: 'Lightbrune slopes', minLevel: 1, maxLevel: 12, zoneId: 'brightforge', x: 2000, y: 2800, mobIds: ['wolf', 'young_wolf'], need: 6 },
  { id: 'hills-camp', title: 'Ironhollow hills', minLevel: 16, maxLevel: 28, zoneId: 'ironhollow', x: 1800, y: 2800, mobIds: ['wolf', 'young_wolf'], need: 7 },
  { id: 'ashfall-watch', title: 'Ashfall watch', minLevel: 28, maxLevel: 40, zoneId: 'ashfall', x: 2000, y: 2000, mobIds: ['wolf', 'young_wolf'], need: 7 },
  { id: 'march-camp', title: 'Dread March camp', minLevel: 24, maxLevel: 40, zoneId: 'dread_march', x: 2000, y: 2000, mobIds: ['wolf', 'young_wolf'], need: 7 },
  { id: 'morzul-road', title: 'Morzul road', minLevel: 36, maxLevel: 50, zoneId: 'morzul', x: 2000, y: 2400, mobIds: ['wolf', 'young_wolf'], need: 8 },
];

export function emptyPhone(now = 0): PhoneState {
  return { day: '', bounties: [], lots: [], job: null, run: null, welcome: null, lastSeenAt: now };
}

export function dayKey(now: number): string {
  const date = new Date(now);
  const month = `${date.getUTCMonth() + 1}`.padStart(2, '0');
  const day = `${date.getUTCDate()}`.padStart(2, '0');
  return `${date.getUTCFullYear()}-${month}-${day}`;
}

function hash(text: string): number {
  let value = 2166136261;
  for (let i = 0; i < text.length; i += 1) {
    value ^= text.charCodeAt(i);
    value = Math.imul(value, 16777619);
  }
  return value >>> 0;
}

function pick<T>(list: T[], seed: number, salt: number): T {
  return list[(seed + salt * 17) % list.length];
}

export function itemSellPrice(content: ContentDb, itemId: string, qty = 1): number {
  const value = content.items[itemId]?.value ?? 0;
  return tradePrice({ npcId: AUCTION_NPC, list: value, side: 'sell', qty });
}

export function itemBuyPrice(content: ContentDb, itemId: string, qty = 1): number {
  const value = Math.max(1, (content.items[itemId]?.value ?? 1) * 2);
  return tradePrice({ npcId: AUCTION_NPC, list: value, side: 'buy', qty });
}

function purse(content: ContentDb, itemId: string, qty: number): number {
  return Math.max(itemSellPrice(content, itemId, qty), tradePrice({ npcId: AUCTION_NPC, list: 4, side: 'sell', qty: 1 }));
}

export function runsForLevel(level: number): RunDef[] {
  const fit = RUNS.filter((run) => level >= run.minLevel && level <= run.maxLevel);
  return (fit.length ? fit : RUNS.filter((run) => run.minLevel <= 8)).slice(0, 4);
}

function bountyBoard(content: ContentDb, state: GameState, day: string): Bounty[] {
  const seed = hash(`${day}:${state.raceId}:${state.level}`);
  const runs = runsForLevel(state.level);
  const run = pick(runs, seed, 1);
  const killNeed = 5 + (seed % 3);
  const gatherNeed = 3 + (seed % 3);
  const named = Object.values(content.mobs).find((mob) => mob.named && Math.abs(mob.level - state.level) <= 6);
  const gatherId = content.items.iron_ore ? 'iron_ore' : 'wolf_pelt';
  const killId = run.mobIds[0];
  const killName = content.mobs[killId]?.name ?? 'beast';
  const rows: Bounty[] = [
    {
      id: `${day}-kill`,
      kind: 'kill',
      title: `Cull ${killNeed} ${killName}`,
      detail: `Hunt ${killName} and bring word back to the board.`,
      target: killId,
      need: killNeed,
      progress: 0,
      claimed: false,
      rewardCopper: purse(content, 'wolf_pelt', killNeed),
      rewardXp: 20 + state.level * 6,
    },
    {
      id: `${day}-gather`,
      kind: 'gather',
      title: `Gather ${gatherNeed} ${content.items[gatherId]?.name ?? gatherId}`,
      detail: 'Break ore or pick up the goods the board asked for.',
      target: gatherId,
      need: gatherNeed,
      progress: 0,
      claimed: false,
      rewardCopper: purse(content, gatherId, gatherNeed),
      rewardXp: 16 + state.level * 4,
    },
    {
      id: `${day}-camp`,
      kind: 'camp',
      title: `Clear ${run.title}`,
      detail: 'Finish the short camp run posted for today.',
      target: run.id,
      need: 1,
      progress: 0,
      claimed: false,
      rewardCopper: purse(content, 'wolf_pelt', 8),
      rewardXp: 30 + state.level * 8,
    },
  ];
  if (named) {
    rows[0] = {
      id: `${day}-named`,
      kind: 'named',
      title: `Hunt ${named.name}`,
      detail: `${named.name} is named. One kill fills the contract.`,
      target: named.id,
      need: 1,
      progress: 0,
      claimed: false,
      rewardCopper: purse(content, 'cracked_fang', 2),
      rewardXp: 40 + state.level * 8,
    };
  }
  return rows;
}

function boardLots(content: ContentDb, day: string, now: number): AuctionLot[] {
  const stock = ['trail_ration', 'wolf_pelt', 'iron_ore', 'threadbare_sack'].filter((id) => content.items[id]);
  return stock.map((itemId, index) => ({
    id: `${day}-board-${itemId}`,
    itemId,
    qty: itemId === 'threadbare_sack' ? 1 : 2,
    price: itemBuyPrice(content, itemId, itemId === 'threadbare_sack' ? 1 : 2),
    seller: 'board' as const,
    listedAt: now - index * 1000,
    sold: false,
  }));
}

export function ensurePhone(state: GameState, content: ContentDb, now: number): void {
  if (!state.phone) state.phone = emptyPhone(now);
  const day = dayKey(now);
  if (state.phone.day !== day) {
    state.phone.day = day;
    state.phone.bounties = bountyBoard(content, state, day);
    const kept = state.phone.lots.filter((lot) => lot.seller === 'player' && !lot.sold);
    state.phone.lots = [...kept, ...boardLots(content, day, now)];
  }
  if (!state.phone.lots.some((lot) => lot.seller === 'board' && !lot.sold)) {
    state.phone.lots.push(...boardLots(content, day, now));
  }
}

export function readPhone(raw: unknown): PhoneState {
  const phone = emptyPhone();
  if (!raw || typeof raw !== 'object') return phone;
  const row = raw as Partial<PhoneState>;
  phone.day = typeof row.day === 'string' ? row.day : '';
  phone.lastSeenAt = typeof row.lastSeenAt === 'number' && Number.isFinite(row.lastSeenAt) ? row.lastSeenAt : 0;
  if (Array.isArray(row.bounties)) {
    phone.bounties = row.bounties.filter((entry): entry is Bounty => Boolean(entry && typeof entry.id === 'string' && typeof entry.need === 'number'));
  }
  if (Array.isArray(row.lots)) {
    phone.lots = row.lots.filter((entry): entry is AuctionLot => Boolean(entry && typeof entry.id === 'string' && typeof entry.itemId === 'string'));
  }
  if (row.job && typeof row.job === 'object' && (row.job.kind === 'gather' || row.job.kind === 'scout' || row.job.kind === 'craft')) {
    phone.job = {
      kind: row.job.kind,
      startedAt: typeof row.job.startedAt === 'number' ? row.job.startedAt : 0,
      helper: typeof row.job.helper === 'string' ? row.job.helper : 'camp hand',
    };
  }
  if (row.run && typeof row.run === 'object' && typeof row.run.id === 'string') phone.run = row.run as CampRun;
  return phone;
}

function addWelcome(phone: PhoneState, text: string, copper = 0): void {
  if (!phone.welcome) phone.welcome = { lines: [], copper: 0 };
  phone.welcome.lines.push({ text });
  phone.welcome.copper += copper;
}

function grantStack(state: GameState, content: ContentDb, itemId: string, qty: number): number {
  return addItem(state, content, itemId, qty);
}

export function resolveOffline(state: GameState, content: ContentDb, now: number, savedAt: number): WelcomeBack | null {
  ensurePhone(state, content, now);
  const phone = state.phone;
  phone.welcome = null;
  const from = savedAt > 0 ? savedAt : phone.lastSeenAt;
  const elapsed = from > 0 ? Math.max(0, now - from) : 0;
  if (elapsed >= SALE_STEP_MS) {
    for (const lot of phone.lots) {
      if (lot.seller !== 'player' || lot.sold) continue;
      const fair = Math.max(1, itemSellPrice(content, lot.itemId, lot.qty));
      const ratio = lot.price / fair;
      const steps = Math.floor(elapsed / SALE_STEP_MS);
      const chance = Math.max(0.08, Math.min(0.92, 1.15 - ratio * 0.45));
      let sold = false;
      for (let i = 0; i < steps && !sold; i += 1) {
        const roll = (hash(`${lot.id}:${from}:${i}`) % 1000) / 1000;
        if (roll < chance / Math.max(1, steps * 0.65)) sold = true;
      }
      if (!sold && ratio <= 1 && elapsed >= JOB_CAP_MS) sold = true;
      if (!sold) continue;
      lot.sold = true;
      const paid = tradePrice({ npcId: AUCTION_NPC, list: lot.price, side: 'sell', qty: 1 });
      state.copper += paid;
      const name = content.items[lot.itemId]?.name ?? lot.itemId;
      addWelcome(phone, `Sold ${lot.qty} ${name} for ${paid} copper.`, paid);
    }
    phone.lots = phone.lots.filter((lot) => !(lot.seller === 'player' && lot.sold));
  }
  if (phone.job && elapsed > 0) {
    const worked = Math.min(JOB_CAP_MS, elapsed, Math.max(0, now - phone.job.startedAt));
    const hours = worked / (60 * 60 * 1000);
    if (hours >= 0.25) {
      const helper = phone.job.helper;
      if (phone.job.kind === 'gather') {
        const qty = Math.max(1, Math.min(8, Math.floor(hours * 1.5)));
        const itemId = content.items.iron_ore ? 'iron_ore' : 'wolf_pelt';
        const left = grantStack(state, content, itemId, qty);
        const got = qty - left;
        if (got > 0) addWelcome(phone, `${helper} gathered ${got} ${content.items[itemId]?.name ?? itemId}.`);
      } else if (phone.job.kind === 'scout') {
        const xp = Math.max(8, Math.floor(hours * (10 + state.level)));
        state.xp += 0;
        addWelcome(phone, `${helper} scouted the road.`);
        grantXp(state, content, xp, () => undefined);
      } else {
        const qty = Math.max(1, Math.min(4, Math.floor(hours)));
        const itemId = content.items.trail_ration ? 'trail_ration' : 'wolf_pelt';
        const left = grantStack(state, content, itemId, qty);
        const got = qty - left;
        if (got > 0) addWelcome(phone, `${helper} finished ${got} ${content.items[itemId]?.name ?? itemId}.`);
      }
      if (hours >= 8) phone.job = null;
    }
  }
  phone.lastSeenAt = now;
  const summary = phone.welcome as WelcomeBack | null;
  if (!summary || summary.lines.length === 0) {
    phone.welcome = null;
    return null;
  }
  return summary;
}

export function notePhoneKill(state: GameState, content: ContentDb, mobId: string, emit: Emit): void {
  if (!state.phone) return;
  for (const bounty of state.phone.bounties) {
    if (bounty.claimed || bounty.progress >= bounty.need) continue;
    if ((bounty.kind === 'kill' || bounty.kind === 'named') && bounty.target === mobId) {
      bounty.progress = Math.min(bounty.need, bounty.progress + 1);
      emit({ type: 'log', text: `${bounty.title}: ${bounty.progress}/${bounty.need}.` });
    }
  }
  const run = state.phone.run;
  if (!run || run.done) return;
  if (run.zoneId !== state.zoneId) return;
  if (run.mobIds.length && !run.mobIds.includes(mobId) && !content.mobs[mobId]) return;
  if (run.mobIds.length && !run.mobIds.includes(mobId)) {
    // Any kill in the run zone still counts, so a mixed camp still finishes on a phone.
  }
  run.killed = Math.min(run.need, run.killed + 1);
  emit({ type: 'log', text: `${run.title}: ${run.killed}/${run.need}.` });
  if (run.killed >= run.need) finishRun(state, content, emit);
}

export function notePhoneGather(state: GameState, itemId: string, qty: number, emit: Emit): void {
  if (!state.phone) return;
  for (const bounty of state.phone.bounties) {
    if (bounty.claimed || bounty.kind !== 'gather' || bounty.target !== itemId) continue;
    bounty.progress = Math.min(bounty.need, bounty.progress + qty);
    emit({ type: 'log', text: `${bounty.title}: ${bounty.progress}/${bounty.need}.` });
  }
}

export function refreshGatherBounties(state: GameState): void {
  if (!state.phone) return;
  for (const bounty of state.phone.bounties) {
    if (bounty.kind !== 'gather' || bounty.claimed) continue;
    bounty.progress = Math.min(bounty.need, countItem(state, bounty.target));
  }
}

function finishRun(state: GameState, content: ContentDb, emit: Emit): void {
  const run = state.phone.run;
  if (!run || run.done) return;
  run.done = true;
  state.copper += run.rewardCopper;
  grantXp(state, content, run.rewardXp, emit);
  const lootId = content.items.wolf_pelt ? 'wolf_pelt' : Object.keys(content.items)[0];
  if (lootId) grantStack(state, content, lootId, 2);
  for (const bounty of state.phone.bounties) {
    if (bounty.kind === 'camp' && bounty.target === run.id) bounty.progress = 1;
  }
  state.ui = { panel: 'runend', npcId: null, nodeId: run.id, title: run.title, body: `${run.killed} fallen. ${run.rewardCopper} copper and ${run.rewardXp} experience.` };
  emit({ type: 'log', text: `${run.title} is clear.` });
  emit({ type: 'coin', copper: run.rewardCopper });
}

export function startRun(state: GameState, content: ContentDb, runId: string, now: number, emit: Emit): void {
  ensurePhone(state, content, now);
  const def = RUNS.find((run) => run.id === runId);
  if (!def) return;
  const player = state.actors.find((actor) => actor.id === state.playerId);
  state.phone.run = {
    id: def.id,
    title: def.title,
    zoneId: def.zoneId,
    x: def.x,
    y: def.y,
    mobIds: def.mobIds,
    need: def.need,
    killed: 0,
    rewardCopper: purse(content, 'wolf_pelt', def.need),
    rewardXp: 24 + state.level * 7,
    returnZone: state.zoneId,
    returnX: player?.x ?? def.x,
    returnY: player?.y ?? def.y,
    done: false,
  };
  state.ui = { panel: 'none', npcId: null, nodeId: null, title: null, body: null };
  emit({ type: 'zone', zoneId: def.zoneId, x: def.x, y: def.y });
  emit({ type: 'log', text: `${def.title}. Clear ${def.need} foes, then take the purse.` });
}

export function leaveRun(state: GameState, emit: Emit): void {
  const run = state.phone?.run;
  if (!run) return;
  const zoneId = run.returnZone;
  const x = run.returnX;
  const y = run.returnY;
  state.phone.run = null;
  state.ui = { panel: 'none', npcId: null, nodeId: null, title: null, body: null };
  emit({ type: 'zone', zoneId, x, y });
}

export function claimBounty(state: GameState, content: ContentDb, id: string, emit: Emit): void {
  refreshGatherBounties(state);
  const bounty = state.phone?.bounties.find((entry) => entry.id === id);
  if (!bounty || bounty.claimed || bounty.progress < bounty.need) return;
  bounty.claimed = true;
  state.copper += bounty.rewardCopper;
  grantXp(state, content, bounty.rewardXp, emit);
  emit({ type: 'coin', copper: bounty.rewardCopper });
  emit({ type: 'log', text: `Bounty paid: ${bounty.rewardCopper} copper.` });
}

export function startJob(state: GameState, kind: JobKind, now: number, emit: Emit): void {
  if (!state.phone) return;
  if (state.phone.job) {
    emit({ type: 'log', text: 'A camp job is already out.' });
    return;
  }
  const petClass = state.classId === 'warden' || state.classId === 'magician';
  const helper = petClass && !state.petAway ? (state.classId === 'warden' ? 'Your wolf' : 'The ember') : 'A camp hand';
  state.phone.job = { kind, startedAt: now, helper };
  emit({ type: 'log', text: `${helper} takes the ${kind} job. It works while you are away, up to eight hours.` });
}

export function cancelJob(state: GameState, emit: Emit): void {
  if (!state.phone?.job) return;
  state.phone.job = null;
  emit({ type: 'log', text: 'The camp job is called off.' });
}

export function listAuction(state: GameState, content: ContentDb, bag: number, slot: number, price: number, now: number, emit: Emit): void {
  const stack = state.bags[bag]?.slots[slot];
  if (!stack) return;
  const item = content.items[stack.itemId];
  if (!item) return;
  const fair = Math.max(1, itemSellPrice(content, stack.itemId, 1));
  const qty = stack.qty;
  const unitAsk = Math.max(1, Math.floor((Math.floor(price) || fair * qty) / qty) || fair);
  state.bags[bag]!.slots[slot] = null;
  state.phone.lots.push({
    id: `player-${now}-${stack.itemId}-${slot}`,
    itemId: stack.itemId,
    qty,
    price: tradePrice({ npcId: AUCTION_NPC, list: unitAsk, side: 'sell', qty }),
    seller: 'player',
    listedAt: now,
    sold: false,
  });
  emit({ type: 'log', text: `Listed ${qty} ${item.name} for ${state.phone.lots[state.phone.lots.length - 1].price} copper.` });
}

export function cancelListing(state: GameState, content: ContentDb, id: string, emit: Emit): void {
  const index = state.phone.lots.findIndex((lot) => lot.id === id && lot.seller === 'player' && !lot.sold);
  if (index < 0) return;
  const lot = state.phone.lots[index];
  const left = grantStack(state, content, lot.itemId, lot.qty);
  if (left > 0) {
    emit({ type: 'log', text: 'Your bags are full.' });
    return;
  }
  state.phone.lots.splice(index, 1);
  emit({ type: 'log', text: 'Listing taken back.' });
}

export function buyLot(state: GameState, content: ContentDb, id: string, emit: Emit): void {
  const lot = state.phone.lots.find((entry) => entry.id === id && !entry.sold);
  if (!lot || lot.seller !== 'board') return;
  const price = tradePrice({ npcId: AUCTION_NPC, list: lot.price, side: 'buy', qty: 1 });
  if (state.copper < price) {
    emit({ type: 'log', text: "You don't have the coin." });
    return;
  }
  const left = grantStack(state, content, lot.itemId, lot.qty);
  if (left > 0) {
    emit({ type: 'log', text: 'Your bags are full.' });
    return;
  }
  state.copper -= price;
  lot.sold = true;
  emit({ type: 'coin', copper: -price });
  emit({ type: 'log', text: `Bought ${lot.qty} ${content.items[lot.itemId]?.name ?? lot.itemId}.` });
}

export function dismissWelcome(state: GameState): void {
  if (state.phone) state.phone.welcome = null;
  if (state.ui.panel === 'welcome' || state.ui.panel === 'runend') {
    state.ui = { panel: 'none', npcId: null, nodeId: null, title: null, body: null };
  }
}

export function firstListable(state: GameState): { bag: number; slot: number; stack: ItemStack } | null {
  for (let bag = 0; bag < state.bags.length; bag += 1) {
    const held = state.bags[bag];
    if (!held) continue;
    for (let slot = 0; slot < held.slots.length; slot += 1) {
      const stack = held.slots[slot];
      if (stack) return { bag, slot, stack };
    }
  }
  return null;
}
