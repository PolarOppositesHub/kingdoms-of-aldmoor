import type { ContentDb, GameState, Intent, MapData } from './types';
import { collect } from './events';
import { dist } from './formulas';
import { findActor, getPlayer, applyHero, refreshGear, syncCompanion } from './state';
import { defaultUi, normalizeUi } from '../ui/theme';
import { isSwimming } from './map';
import { rememberSale, takeBuyback } from './buyback';
import { tradePrice } from './pricing';
import { abandonQuest, acceptQuest, addHate, addItem, grantXp, knownAbilities, learnAbility, nearestMob, openDialogue, openInspect, performAbility, sellAllOf, slayTarget, standUp, turnInPelts, turnInQuest } from './systems';
import { rewardPhrase } from './copy';
import { clampZoom } from '../game/camera';
import { applyGmPowers, disableGm, enableGm, gmGiveItem, gmResetQuests, gmSetLevel } from './gm';
import { countItem, moveBag, moveItem, removeBag, removeOne, takeItems } from './bags';
import { LOADOUT_CAP } from './types';
import { wearRefusal } from './wear';
import { berthForSign, openVoyage, planSail, portForClerk, stepOffBerth } from './sea';
import { defaultCharacterName, validateCharacterName } from './names';
import { modsOfStack, rarityOf, rarityValue } from './gear';
import { PROLOGUE_QUEST, chestInReach, directionLine, gateGuardSpeech, isGateGuard, nearestChest } from './prologue';
import { climbLadder, ladderAt } from './ramparts';
import { actorHigh } from './underpass';
import { gateHailText, nearPostern, nearestCityGate, passThroughGate, passThroughPostern, posternText, prepareCityGates } from './cityGates';
import { gatesClosedAt, worldHour } from './worldClock';
import { buyLot, cancelJob, cancelListing, claimBounty, dismissWelcome, ensurePhone, leaveRun, listAuction, refreshGatherBounties, startJob, startRun } from './phoneLoop';
import { nearestPlacedLight, pickupTorch, placeTorch } from './placedLights';

function nearestSign(map: MapData, x: number, y: number, maxDist: number) {
  let best: { name: string; text?: string; x: number; y: number; d: number } | null = null;
  for (const spawn of map.spawns) {
    if (spawn.kind !== 'sign') continue;
    const gap = Math.hypot(spawn.x - x, spawn.y - y);
    if (gap > maxDist) continue;
    if (!best || gap < best.d) best = { name: spawn.name, text: spawn.text, x: spawn.x, y: spawn.y, d: gap };
  }
  return best;
}

/** A second tap on the same target inside this window does not clear it. */
export const TARGET_GRACE_MS = 1000;

function noteTarget(state: GameState, id: string): void {
  state.targetId = id;
  state.targetAt = state.timeMs;
}

/** Stop auto-attack and hide the target. The pet's order is left alone. */
function dropTarget(state: GameState): void {
  const chasing = state.autoAttack;
  state.targetId = null;
  state.autoAttack = false;
  if (chasing && !state.input.pendingInteract && !state.input.pendingSign) {
    state.input.dest = null;
    getPlayer(state).path = [];
  }
}

/** True when this tap was on the actor already targeted, so the caller should stop. */
function retapTarget(state: GameState, id: string): boolean {
  if (state.targetId !== id) return false;
  if (state.timeMs - state.targetAt < TARGET_GRACE_MS) return true;
  dropTarget(state);
  return true;
}

function clampAxis(value: number): number {
  if (value > 0.4) return 1;
  if (value < -0.4) return -1;
  return 0;
}

export function applyIntent(state: GameState, intent: Intent, content: ContentDb, map: MapData) {
  return collect(state, (emit) => {
    const player = getPlayer(state);
    const busy = state.ui.panel !== 'none';

    switch (intent.type) {
      case 'move': {
        if (state.dead || busy) return;
        state.input.x = clampAxis(intent.x);
        state.input.y = clampAxis(intent.y);
        if (state.input.x !== 0 || state.input.y !== 0) {
          standUp(state, emit);
          state.input.dest = null;
          state.input.pendingInteract = null;
          state.input.pendingSign = null;
        }
        return;
      }
      case 'moveTo': {
        if (state.dead || busy || !state.tapToMove) return;
        standUp(state, emit);
        state.input.dest = { x: intent.x, y: intent.y };
        state.input.pendingInteract = null;
        state.input.pendingSign = null;
        player.pathTx = -999;
        return;
      }
      case 'target': {
        const actor = findActor(state, intent.id);
        if (!actor || !actor.alive || actor.pet || actor.ally) return;
        if (actor.kind !== 'mob' && actor.kind !== 'player') return;
        if (retapTarget(state, actor.id)) return;
        noteTarget(state, actor.id);
        return;
      }
      case 'clearTarget':
        dropTarget(state);
        return;
      case 'cycleTarget': {
        const nearby = state.actors
          .filter((actor) => actor.kind === 'mob' && actor.alive && !actor.ally && dist(actor, player) < 320)
          .sort((a, b) => dist(a, player) - dist(b, player));
        if (!nearby.length) {
          state.targetId = null;
          emit({ type: 'log', text: 'Nothing nearby to fight.' });
          return;
        }
        const index = nearby.findIndex((actor) => actor.id === state.targetId);
        noteTarget(state, nearby[(index + 1) % nearby.length].id);
        return;
      }
      case 'toggleSit': {
        if (state.dead || busy) return;
        if (isSwimming(map, player.x, player.y)) {
          state.sitting = false;
          emit({ type: 'log', text: "You can't sit in the water." });
          return;
        }
        if (state.sitting) {
          state.sitting = false;
          emit({ type: 'log', text: 'You stand.' });
          return;
        }
        if (state.input.x !== 0 || state.input.y !== 0 || state.input.dest) {
          emit({ type: 'log', text: 'You are still moving.' });
          return;
        }
        state.sitting = true;
        state.autoAttack = false;
        emit({ type: 'log', text: 'You sit and let your breath come back.' });
        return;
      }
      case 'setAutoOffOnKill': {
        state.autoAttackOffOnKill = intent.on;
        return;
      }
      case 'setTapMove': {
        state.tapToMove = intent.on;
        if (!intent.on && !state.input.pendingInteract && !state.input.pendingSign) {
          state.input.dest = null;
          player.path = [];
        }
        return;
      }
      case 'setAutoMove': {
        state.autoMoveTarget = intent.on;
        if (!intent.on && state.autoAttack && !state.input.pendingInteract && !state.input.pendingSign) {
          state.input.dest = null;
          player.path = [];
        }
        return;
      }
      case 'toggleAutoAttack': {
        if (state.dead || busy) return;
        if (isSwimming(map, player.x, player.y)) {
          state.autoAttack = false;
          emit({ type: 'log', text: "You can't fight in the water." });
          return;
        }
        state.autoAttack = !state.autoAttack;
        if (state.autoAttack) standUp(state, emit);
        if (!state.autoAttack) return;
        const current = findActor(state, state.targetId);
        if (!current || !current.alive || current.kind !== 'mob') {
          const near = nearestMob(state, player.x, player.y, 240, null);
          if (near) noteTarget(state, near.id);
          else state.targetId = null;
          if (!near) emit({ type: 'log', text: 'Nothing nearby to fight.' });
        }
        if (player.attackMs <= 0) player.attackMs = content.tuning.swingWindupMs;
        return;
      }
      case 'ability': {
        if (state.dead || busy) return;
        performAbility(state, content, map, intent.id, emit);
        return;
      }
      case 'createHero': {
        const made = applyHero(state, content, intent.raceId, intent.classId, intent.bonus, intent.sex ?? state.sex);
        if (!made) return;
        const named = typeof intent.name === 'string' ? validateCharacterName(intent.name, []) : null;
        player.name = named?.ok ? named.name : defaultCharacterName(intent.raceId, intent.classId);
        const race = content.roster.races.find((entry) => entry.id === intent.raceId);
        if (intent.raceId === 'zasarizian') state.factions.zasariz = Math.max(1, state.factions.zasariz ?? 0);
        state.uiPrefs = defaultUi(intent.raceId);
        if (race?.homeZone && race.homeX !== undefined && race.homeY !== undefined && race.homeZone !== state.zoneId) {
          state.bindZone = race.homeZone;
          state.bind = { x: race.homeX, y: race.homeY };
          const arrived: Record<string, string> = {
            dwarf: 'Brightforge is at your back. The Lightbrune Slopes, and whatever keeps to the rock, wait past the south gate.',
            high_elf: 'The tiers of Eldenmoor are at your back. The Eldenweald, and whatever keeps to the grass, waits past the north gate.',
            wood_elf: 'Canipure is at your back. The Greenreach, and whatever keeps to the trees, waits past the west boughs.',
            ogre: 'Grokthul Hold is at your back. The valley is young. The peaks, and the dragons, are north.',
            human: 'Thornhaven is at your back. King Aldric is in the castle yard. The east gate leads to the south lane, where the young start.',
            zasarizian: 'Zasar is at your back. Dust lizards wait past the north gate. The sea, and Morzul, are a long road east.',
          };
          state.uiPrefs = defaultUi(race.id);
          state.log = [arrived[race.id] ?? 'You wake at home.'];
          emit({ type: 'zone', zoneId: race.homeZone, x: race.homeX, y: race.homeY });
        }
        state.prologue = 'due';
        return;
      }
      case 'talkTo': {
        if (state.dead) return;
        const npc = findActor(state, intent.id);
        if (!npc) return;
        if (isGateGuard(npc)) {
          noteTarget(state, npc.id);
          if (dist(player, npc) <= content.tuning.interactRange) {
            state.ui = { panel: 'dialogue', npcId: npc.id, nodeId: 'gate-guard', title: 'Gate guard', body: gateGuardSpeech(state, content) };
          } else {
            state.input.pendingInteract = npc.id;
            state.input.dest = { x: npc.x, y: npc.y };
            player.pathTx = -999;
          }
          return;
        }
        if (npc.kind !== 'npc') return;
        if (retapTarget(state, npc.id)) return;
        noteTarget(state, npc.id);
        if (dist(player, npc) <= content.tuning.interactRange) openDialogue(state, content, npc, emit);
        else {
          state.input.pendingInteract = npc.id;
          state.input.dest = { x: npc.x, y: npc.y };
          player.pathTx = -999;
        }
        return;
      }
      case 'interact': {
        if (state.dead || busy) return;
        let closest: { id: string; d: number } | null = null;
        let walk: { id: string; d: number; x: number; y: number } | null = null;
        for (const actor of state.actors) {
          if (actor.kind !== 'npc' && !isGateGuard(actor)) continue;
          const gap = dist(player, actor);
          if (gap <= content.tuning.interactRange && (!closest || gap < closest.d)) closest = { id: actor.id, d: gap };
          if (gap <= 180 && (!walk || gap < walk.d)) walk = { id: actor.id, d: gap, x: actor.x, y: actor.y };
        }
        if (closest) {
          const npc = findActor(state, closest.id);
          if (npc && isGateGuard(npc)) {
            state.ui = { panel: 'dialogue', npcId: npc.id, nodeId: 'gate-guard', title: 'Gate guard', body: gateGuardSpeech(state, content) };
          } else if (npc) openDialogue(state, content, npc, emit);
          return;
        }
        const planted = nearestPlacedLight(state, player.x, player.y, 28);
        if (planted) {
          if (pickupTorch(state, content, planted.id)) emit({ type: 'log', text: 'You pull the torch up and put it away.' });
          else emit({ type: 'log', text: 'Your bags are full.' });
          return;
        }
        const chest = chestInReach(state, content);
        if (chest) {
          if (!chest.ready) {
            emit({ type: 'log', text: 'The chest is strapped shut. The den is not clear yet.' });
            return;
          }
          turnInQuest(state, content, PROLOGUE_QUEST, emit);
          state.ground = state.ground.filter((pile) => pile.id !== chest.id);
          emit({ type: 'log', text: 'The chest opens. Coin, and a cap folded on top.' });
          return;
        }
        const standingLadder = ladderAt(map, player.x, player.y, actorHigh(map, player));
        const ladderTile = standingLadder && Math.hypot(standingLadder.x - player.x, standingLadder.y - player.y) <= 12;
        if (ladderTile && standingLadder?.toX !== undefined && standingLadder.toY !== undefined) {
          climbLadder(player, map, standingLadder);
          state.input.dest = null;
          state.portalLockMs = 900;
          state.ladderHold = true;
          emit({ type: 'log', text: 'You climb the ladder.' });
          return;
        }
        const sign = nearestSign(map, player.x, player.y, 36);
        if (sign) {
          const berth = berthForSign(map.zoneId, sign.name);
          if (berth) {
            openVoyage(state, berth.portId, berth.dockId);
            return;
          }
          openInspect(state, sign.name, sign.text ?? sign.name);
          return;
        }
        const closeLadder = ladderAt(map, player.x, player.y, actorHigh(map, player));
        if (closeLadder && closeLadder.toX !== undefined && closeLadder.toY !== undefined) {
          climbLadder(player, map, closeLadder);
          state.input.dest = null;
          state.portalLockMs = 900;
          state.ladderHold = true;
          emit({ type: 'log', text: 'You climb the ladder.' });
          return;
        }
        if (walk) {
          state.input.pendingInteract = walk.id;
          state.input.pendingSign = null;
          state.input.dest = { x: walk.x, y: walk.y };
          player.pathTx = -999;
          return;
        }
        const chestWalk = nearestChest(state, player.x, player.y);
        if (chestWalk && chestWalk.d <= 180) {
          state.input.dest = { x: chestWalk.x, y: chestWalk.y };
          state.input.pendingInteract = null;
          state.input.pendingSign = null;
          player.pathTx = -999;
          return;
        }
        const farSign = nearestSign(map, player.x, player.y, 160);
        if (farSign) {
          state.input.pendingSign = farSign.name;
          state.input.pendingInteract = null;
          state.input.dest = { x: farSign.x, y: farSign.y };
          player.pathTx = -999;
          return;
        }
        const ladder = ladderAt(map, player.x, player.y, actorHigh(map, player));
        if (ladder && ladder.toX !== undefined && ladder.toY !== undefined) {
          climbLadder(player, map, ladder);
          state.input.dest = null;
          state.portalLockMs = 900;
          state.ladderHold = true;
          emit({ type: 'log', text: 'You climb the ladder.' });
          return;
        }
        prepareCityGates(map);
        if (nearPostern(map, player.x, player.y, 36)) {
          state.ui = { panel: 'dialogue', npcId: null, nodeId: 'city-postern', title: 'Postern door', body: posternText() };
          return;
        }
        if (gatesClosedAt(worldHour(state)) && nearestCityGate(map, player.x, player.y, 52)) {
          state.ui = { panel: 'dialogue', npcId: null, nodeId: 'city-gate', title: 'Night gate', body: gateHailText(state, map) };
          return;
        }
        let nearLadder: { x: number; y: number; d: number } | null = null;
        for (const spawn of map.spawns) {
          if (spawn.kind !== 'ladder') continue;
          const gap = dist(player, spawn);
          if (gap <= 160 && (!nearLadder || gap < nearLadder.d)) nearLadder = { x: spawn.x, y: spawn.y, d: gap };
        }
        if (nearLadder) {
          state.input.dest = { x: nearLadder.x, y: nearLadder.y };
          state.input.pendingInteract = null;
          state.input.pendingSign = null;
          player.pathTx = -999;
          return;
        }
        if (nearPostern(map, player.x, player.y, 160) && map.cityPostern) {
          const inside = Math.hypot(player.x - map.cityPostern.inner.x, player.y - map.cityPostern.inner.y);
          const outside = Math.hypot(player.x - map.cityPostern.outer.x, player.y - map.cityPostern.outer.y);
          const dest = inside <= outside ? map.cityPostern.inner : map.cityPostern.outer;
          state.input.dest = { x: dest.x, y: dest.y };
          state.input.pendingInteract = null;
          state.input.pendingSign = null;
          player.pathTx = -999;
          return;
        }
        emit({ type: 'log', text: 'Nothing here to look at.' });
        return;
      }
      case 'openCamp':
        if (state.dead) return;
        ensurePhone(state, content, intent.now);
        refreshGatherBounties(state);
        state.ui = { panel: 'camp', npcId: null, nodeId: null, title: null, body: null };
        state.input.x = 0;
        state.input.y = 0;
        state.input.dest = null;
        return;
      case 'startRun':
        startRun(state, content, intent.id, intent.now, emit);
        return;
      case 'leaveRun':
        leaveRun(state, emit);
        return;
      case 'claimBounty':
        claimBounty(state, content, intent.id, emit);
        return;
      case 'startJob':
        ensurePhone(state, content, intent.now);
        startJob(state, intent.kind, intent.now, emit);
        return;
      case 'cancelJob':
        cancelJob(state, emit);
        return;
      case 'listAuction':
        ensurePhone(state, content, intent.now);
        listAuction(state, content, intent.bag, intent.slot, intent.price, intent.now, emit);
        return;
      case 'cancelListing':
        cancelListing(state, content, intent.id, emit);
        return;
      case 'buyLot':
        buyLot(state, content, intent.id, emit);
        return;
      case 'dismissWelcome':
        dismissWelcome(state);
        return;
      case 'askDirections': {
        const npc = findActor(state, state.ui.npcId);
        const line = directionLine(state);
        if (npc) emit({ type: 'bark', actorId: npc.id, text: line });
        emit({ type: 'log', text: line });
        state.ui = { panel: 'dialogue', npcId: state.ui.npcId, nodeId: 'aldmoor-directions', title: npc?.name ?? 'Directions', body: line };
        return;
      }
      case 'choice': {
        if (state.ui.panel !== 'dialogue' || !state.ui.npcId || !state.ui.nodeId) return;
        const npc = findActor(state, state.ui.npcId);
        if (!npc) return;
        const def = content.npcs[npc.defId];
        const node = def ? content.dialogue[def.dialogue]?.[state.ui.nodeId] : undefined;
        const choice = node?.choices[intent.index];
        if (!choice) return;
        if (choice.action === 'merchant' && def && content.merchant.vendors.some((vendor) => vendor.npcId === def.id)) {
          state.ui.panel = 'merchant';
          return;
        }
        if (choice.action === 'acceptQuest' && choice.quest) {
          acceptQuest(state, content, choice.quest, emit);
          state.ui = { panel: 'none', npcId: null, nodeId: null, title: null, body: null };
          return;
        }
        if (choice.action === 'turnIn' && choice.quest === 'wolf_pelts') {
          turnInPelts(state, content, emit, choice.reward === 'jerkin' ? 'jerkin' : 'helm');
          state.ui = { panel: 'none', npcId: null, nodeId: null, title: null, body: null };
          return;
        }
        if (choice.action === 'turnIn' && choice.quest) {
          turnInQuest(state, content, choice.quest, emit);
          state.ui = { panel: 'none', npcId: null, nodeId: null, title: null, body: null };
          return;
        }
        if (choice.action === 'sellAll' && choice.itemId) {
          sellAllOf(state, content, choice.itemId, emit);
          return;
        }
        if (choice.action === 'charter') {
          const port = def ? portForClerk(def.id) : undefined;
          if (!port) {
            emit({ type: 'log', text: 'No boat is tied here.' });
            return;
          }
          openVoyage(state, port.id, port.docks[0]?.id ?? null);
          return;
        }
        if (choice.action === 'bind') {
          state.bind = { x: npc.x, y: npc.y + 18 };
          state.bindZone = state.zoneId;
          const bindText: Record<string, string> = {
            frostfang: 'You bind at the Hearth Pass fire. If you fall, you wake here.',
            eldenmoor: 'You bind at the Silver Stair. If you fall, you wake in the yard.',
            thornhaven: 'You bind at Thornhaven. If you fall, you wake in the castle yard.',
            valdoria: "You bind at Osric's castle on Valdoria Road. If you fall, you wake in the yard.",
            brightforge: 'You bind at Brightforge. If you fall, you wake in the yard.',
            wyrmrest: 'You bind at Wyrmrest. If you fall, you wake in the court.',
            ashfall: 'You bind at Emberwatch. If you fall, you wake in the yard.',
            scalded: "You bind at Thane's Rest. If you fall, you wake in the yard.",
            spires: 'You bind on the Last Step. If you fall, you wake here.',
            canipure: 'You bind at the Canipure stair. If you fall, you wake in the boughs.',
            ironhollow: 'You bind at Ironhollow Keep. If you fall, you wake in the court.',
            grokthul: 'You bind at the Grokthul fire. If you fall, you wake in the yard.',
            grokthul_peaks: 'You bind at Tuskwatch. If you fall, you wake in the yard.',
            bramblebrook: 'You bind at Bramblebrook. If you fall, you wake on the green.',
            saltmere: 'You bind at Saltmere. If you fall, you wake in the yard.',
            ashdeep: 'You bind at Ashdeep. If you fall, you wake in the court.',
            veilspire: 'You bind at Veilspire. If you fall, you wake in the court.',
            deeproad: 'You bind at the Deeproad station. If you fall, you wake under the stone.',
            badlands: 'You bind at Grokthul Watch. If you fall, you wake in the yard.',
          };
          emit({ type: 'log', text: bindText[state.zoneId] ?? 'You bind here.' });
          state.ui = { panel: 'none', npcId: null, nodeId: null, title: null, body: null };
          return;
        }
        if (choice.action === 'close' || !choice.next) {
          state.ui = { panel: 'none', npcId: null, nodeId: null, title: null, body: null };
          return;
        }
        state.ui.nodeId = choice.next;
        return;
      }
      case 'buy': {
        if (state.ui.panel !== 'merchant' || !state.ui.npcId) return;
        const npc = findActor(state, state.ui.npcId);
        if (!npc) return;
        if (intent.buyback) {
          const taken = takeBuyback(npc.defId, intent.itemId, 1);
          const item = content.items[intent.itemId];
          if (!taken || !item) return;
          const price = tradePrice({ npcId: npc.defId, list: taken.unit, side: 'buyback', qty: taken.qty });
          if (state.copper < price) {
            rememberSale(npc.defId, intent.itemId, taken.qty, taken.unit);
            emit({ type: 'log', text: "You don't have the coin." });
            return;
          }
          const left = addItem(state, content, item.id, taken.qty);
          if (left > 0) {
            rememberSale(npc.defId, intent.itemId, taken.qty, taken.unit);
            emit({ type: 'log', text: 'Your bags are full.' });
            return;
          }
          state.copper -= price;
          emit({ type: 'log', text: `You buy back ${taken.qty === 1 ? rewardPhrase(item.name) : `${taken.qty} ${item.name}`} for ${price} copper.` });
          return;
        }
        const vendor = content.merchant.vendors.find((entry) => entry.npcId === npc.defId);
        if (!vendor) return;
        const stock = vendor.stock.find((row) => row.itemId === intent.itemId);
        const item = content.items[intent.itemId];
        if (!stock || !item) return;
        if (vendor.races && !vendor.races.includes(state.raceId)) {
          emit({ type: 'log', text: 'They will not sell that to you.' });
          return;
        }
        if (stock.races && !stock.races.includes(state.raceId)) {
          emit({ type: 'log', text: 'That is not for sale to you.' });
          return;
        }
        if (item.teaches) {
          const price = tradePrice({ npcId: npc.defId, list: stock.price, side: 'buy' });
          if (state.copper < price) {
            emit({ type: 'log', text: "You don't have the coin." });
            return;
          }
          if (!learnAbility(state, content, item.teaches, emit)) return;
          state.copper -= price;
          emit({ type: 'log', text: `You pay ${price} copper.` });
          return;
        }
        if (item.chart) {
          const price = tradePrice({ npcId: npc.defId, list: stock.price, side: 'buy' });
          if (state.charts.includes(item.chart)) {
            emit({ type: 'log', text: 'You already have that chart.' });
            return;
          }
          if (state.copper < price) {
            emit({ type: 'log', text: "You don't have the coin." });
            return;
          }
          state.copper -= price;
          state.charts.push(item.chart);
          emit({ type: 'log', text: `You buy the ${item.name}. It is in your map case.` });
          return;
        }
        const price = tradePrice({ npcId: npc.defId, list: stock.price, side: 'buy' });
        if (state.copper < price) {
          emit({ type: 'log', text: "You don't have the coin." });
          return;
        }
        const left = addItem(state, content, item.id, 1);
        if (left > 0) {
          emit({ type: 'log', text: 'Your bags are full.' });
          return;
        }
        state.copper -= price;
        emit({ type: 'log', text: `You buy a ${item.name} for ${price} copper.` });
        return;
      }
      case 'sell': {
        if (state.ui.panel !== 'merchant') return;
        const bag = state.bags[intent.bag];
        const stack = bag?.slots[intent.slot];
        if (!bag || !stack) return;
        const item = content.items[stack.itemId];
        if (!item) return;
        const requested = intent.qty === undefined ? 1 : Math.floor(intent.qty);
        if (!Number.isFinite(requested) || requested < 1) return;
        const itemId = stack.itemId;
        const unit = rarityValue(item.value, rarityOf(item, stack.rarity));
        const qty = Math.min(requested, countItem(state, itemId));
        if (qty < 1) return;
        let left = qty;
        const fromHere = Math.min(stack.qty, left);
        stack.qty -= fromHere;
        left -= fromHere;
        if (stack.qty <= 0) bag.slots[intent.slot] = null;
        if (left > 0) takeItems(state, itemId, left);
        const seller = findActor(state, state.ui.npcId);
        const paid = tradePrice({ npcId: seller?.defId ?? '', list: unit, side: 'sell', qty });
        state.copper += paid;
        rememberSale(seller?.defId ?? '', itemId, qty, unit);
        const name = qty === 1 ? rewardPhrase(item.name) : `${qty} ${item.name}${item.name.endsWith('s') ? '' : 's'}`;
        emit({ type: 'log', text: `You sell ${name} for ${paid} copper.` });
        return;
      }
      case 'sellBag': {
        if (state.ui.panel !== 'merchant') return;
        const id = removeBag(state, intent.holder);
        if (!id) {
          emit({ type: 'log', text: 'Empty the bag before you sell it.' });
          return;
        }
        const item = content.items[id];
        const seller = findActor(state, state.ui.npcId);
        const paid = tradePrice({ npcId: seller?.defId ?? '', list: item?.value ?? 0, side: 'sell' });
        state.copper += paid;
        if (item) rememberSale(seller?.defId ?? '', item.id, 1, item.value);
        emit({ type: 'log', text: `You sell the ${item?.name ?? 'bag'}.` });
        return;
      }
      case 'use': {
        if (state.dead) return;
        if (state.itemLockMs > 0) {
          emit({ type: 'log', text: 'You are still binding the last cloth.' });
          return;
        }
        const held = state.bags[intent.bag]?.slots[intent.slot];
        if (!held) return;
        const item = content.items[held.itemId];
        if (!item || item.kind !== 'consumable' || !item.heal) return;
        if (player.hp >= player.maxHp) {
          emit({ type: 'log', text: 'You are already at full health.' });
          return;
        }
        const healed = Math.min(item.heal, player.maxHp - player.hp);
        player.hp += healed;
        removeOne(state, intent.bag, intent.slot);
        state.itemLockMs = content.tuning.itemLockMs;
        emit({ type: 'heal', targetId: player.id, amount: healed });
        emit({ type: 'log', text: `The ${item.name} restores ${healed} health.` });
        return;
      }
      case 'equip': {
        const held = state.bags[intent.bag]?.slots[intent.slot];
        if (!held) return;
        const item = content.items[held.itemId];
        if (!item?.slot) return;
        const refusal = wearRefusal(state, item);
        if (refusal) {
          emit({ type: 'log', text: refusal });
          return;
        }
        const slot = item.slot;
        const previous = state.equipment[slot];
        const incoming = modsOfStack(held);
        const previousMods = state.worn[slot];
        removeOne(state, intent.bag, intent.slot);
        if (previous) {
          const leftover = addItem(state, content, previous, 1, previousMods);
          if (leftover > 0) {
            addItem(state, content, item.id, 1, incoming);
            emit({ type: 'log', text: 'Your bags are full.' });
            return;
          }
        }
        state.equipment[slot] = item.id;
        if (incoming) state.worn[slot] = incoming;
        else delete state.worn[slot];
        if (slot === 'primary' && item.delayMs && player.attackMs > item.delayMs) player.attackMs = item.delayMs;
        refreshGear(state, content);
        emit({ type: 'log', text: `You equip the ${item.name}.` });
        return;
      }
      case 'unequip': {
        const worn = state.equipment[intent.slot];
        if (!worn) return;
        const mods = state.worn[intent.slot];
        const left = addItem(state, content, worn, 1, mods);
        if (left > 0) {
          emit({ type: 'log', text: 'Your bags are full.' });
          return;
        }
        state.equipment[intent.slot] = null;
        delete state.worn[intent.slot];
        refreshGear(state, content);
        const name = content.items[worn]?.name ?? 'item';
        emit({ type: 'log', text: `You take off the ${name}.` });
        return;
      }
      case 'moveItem': {
        moveItem(state, content, intent.fromBag, intent.fromSlot, intent.toBag, intent.toSlot);
        return;
      }
      case 'moveBag': {
        moveBag(state, intent.from, intent.to);
        return;
      }
      case 'pet': {
        const petClass = state.classId === 'warden' || state.classId === 'magician' || state.classId === 'enchanter';
        if (!petClass) return;
        const voice = state.classId === 'warden' ? 'Your wolf' : state.classId === 'magician' ? 'The ember' : 'The borrowed foe';
        if (intent.order === 'dismiss') {
          const charmed = state.actors.find((actor) => actor.pet && actor.charmMs > 0);
          if (charmed && state.classId === 'enchanter') {
            charmed.pet = false;
            charmed.charmMs = 0;
            charmed.hate.push({ id: player.id, amount: 6 });
            emit({ type: 'log', text: 'The hush breaks.' });
            return;
          }
          if (state.petAway) return;
          state.petAway = true;
          state.petHold = null;
          state.petFocus = null;
          state.petYield = false;
          state.petStance = 'follow';
          state.petOrder = 'follow';
          state.actors = state.actors.filter((actor) => !actor.pet);
          emit({ type: 'log', text: state.classId === 'warden' ? 'Your wolf slips back into the trees.' : 'The ember fades.' });
          return;
        }
        if (intent.order === 'call') {
          if (state.classId === 'enchanter') {
            emit({ type: 'log', text: 'A borrowed foe does not come when called.' });
            return;
          }
          if (state.classId === 'magician' && !knownAbilities(state, content).includes('call_ember')) {
            emit({ type: 'log', text: 'You have not learned to call the ember.' });
            return;
          }
          state.petAway = false;
          state.petHold = null;
          state.petFocus = null;
          state.petYield = false;
          state.petStance = 'follow';
          state.petOrder = 'follow';
          syncCompanion(state, content);
          emit({ type: 'log', text: state.classId === 'warden' ? 'Your wolf comes back to your side.' : 'The ember takes shape again.' });
          return;
        }
        if (intent.order === 'taunt') {
          if (state.petAway) {
            state.petAway = false;
            syncCompanion(state, content);
          }
          const pet = state.actors.find((actor) => actor.pet && actor.alive);
          const def = pet ? content.mobs[pet.defId] : undefined;
          if (!pet || !def?.petTaunt) return;
          const target = findActor(state, state.targetId);
          if (!target || target.kind !== 'mob' || !target.alive || target.pet) {
            emit({ type: 'log', text: `${voice} has nothing to taunt.` });
            return;
          }
          addHate(state, content, map, target, pet.id, 40 + pet.level * 4, emit);
          emit({ type: 'log', text: `${voice} taunts ${target.name}.` });
          return;
        }
        if (state.petAway) {
          state.petAway = false;
          syncCompanion(state, content);
        }
        const pet = state.actors.find((actor) => actor.pet && actor.alive);
        if (intent.order === 'backoff') {
          state.petOrder = state.petStance;
          state.petFocus = null;
          state.petYield = true;
          emit({ type: 'log', text: `${voice} backs off.` });
          return;
        }
        if (intent.order === 'attack') {
          state.petYield = false;
          const target = findActor(state, state.targetId);
          if (!target || target.kind !== 'mob' || !target.alive || target.pet) {
            emit({ type: 'log', text: `${voice} has nothing to attack.` });
            state.petOrder = state.petStance;
            state.petFocus = null;
            return;
          }
          state.petOrder = 'attack';
          state.petFocus = target.id;
          emit({ type: 'log', text: `${voice} goes for ${target.name}.` });
          return;
        }
        state.petStance = intent.order;
        state.petOrder = intent.order;
        state.petFocus = null;
        state.petYield = false;
        if ((intent.order === 'guard' || intent.order === 'sit') && pet) state.petHold = { x: pet.x, y: pet.y };
        else state.petHold = null;
        const line =
          intent.order === 'guard'
            ? `${voice} guards here.`
            : intent.order === 'sit'
              ? `${voice} sits.`
              : intent.order === 'hold'
                ? `${voice} holds.`
                : `${voice} follows.`;
        emit({ type: 'log', text: line });
        return;
      }
      case 'openMaps':
        if (state.dead) return;
        state.ui = { panel: 'maps', npcId: null, nodeId: null, title: null, body: null };
        state.input.x = 0;
        state.input.y = 0;
        state.input.dest = null;
        return;
      case 'openBook':
        if (state.dead) return;
        state.ui = { panel: 'book', npcId: null, nodeId: null, title: null, body: null };
        state.input.x = 0;
        state.input.y = 0;
        state.input.dest = null;
        return;
      case 'setLoadout': {
        const known = knownAbilities(state, content);
        const slots: string[] = [];
        const seen = new Set<string>();
        for (let index = 0; index < LOADOUT_CAP; index += 1) {
          const id = intent.slots[index] ?? '';
          if (!id || !known.includes(id) || seen.has(id)) {
            slots.push('');
            continue;
          }
          seen.add(id);
          slots.push(id);
        }
        state.loadout = slots;
        return;
      }
      case 'openJournal':
        if (state.dead) return;
        state.ui = { panel: 'journal', npcId: null, nodeId: null, title: null, body: null };
        state.input.x = 0;
        state.input.y = 0;
        state.input.dest = null;
        return;
      case 'abandonQuest': {
        abandonQuest(state, content, intent.id, emit);
        return;
      }
      case 'openPack': {
        if (state.dead) return;
        const modal = state.ui.panel !== 'none' && state.ui.panel !== 'pack';
        if (!intent.quiet && typeof window !== 'undefined') window.dispatchEvent(new Event('aldmoor-pack'));
        if (modal) return;
        state.ui = { panel: 'pack', npcId: null, nodeId: null, title: null, body: null };
        state.input.x = 0;
        state.input.y = 0;
        state.input.dest = null;
        return;
      }
      case 'openHelp':
        state.ui = { panel: 'help', npcId: null, nodeId: null, title: null, body: null };
        state.input.x = 0;
        state.input.y = 0;
        return;
      case 'openControls':
        state.ui = { panel: 'controls', npcId: null, nodeId: null, title: null, body: null };
        state.input.x = 0;
        state.input.y = 0;
        state.input.dest = null;
        return;
      case 'setZoom':
        if (!Number.isFinite(intent.zoom)) return;
        state.cameraZoom = clampZoom(intent.zoom);
        return;
      case 'openSettings':
        state.ui = { panel: 'settings', npcId: null, nodeId: null, title: null, body: null };
        state.input.x = 0;
        state.input.y = 0;
        state.input.dest = null;
        return;
      case 'openGm':
        if (!state.gm?.on) return;
        state.ui = { panel: 'gm', npcId: null, nodeId: null, title: null, body: null };
        state.input.x = 0;
        state.input.y = 0;
        state.input.dest = null;
        return;
      case 'gmOn':
        enableGm(state, content);
        emit({ type: 'log', text: 'Game master tools are on.' });
        return;
      case 'gmOff': {
        const hop = disableGm(state, content);
        emit({ type: 'log', text: 'Game master tools are off.' });
        if (hop) emit({ type: 'zone', zoneId: hop.zoneId, x: hop.x, y: hop.y, facing: hop.facing });
        if (state.ui.panel === 'gm') state.ui = { panel: 'none', npcId: null, nodeId: null, title: null, body: null };
        return;
      }
      case 'gmPowers':
        applyGmPowers(state, intent);
        return;
      case 'gmTeleport':
        if (!state.gm?.on) return;
        if (intent.zoneId === state.zoneId) {
          player.x = intent.x;
          player.y = intent.y;
          player.path = [];
          player.pathTx = -999;
          state.input.dest = null;
          state.portalLockMs = 800;
          return;
        }
        emit({ type: 'zone', zoneId: intent.zoneId, x: intent.x, y: intent.y });
        return;
      case 'gmLevel':
        gmSetLevel(state, content, intent.level);
        return;
      case 'gmKill':
        if (!state.gm?.on) return;
        if (!slayTarget(state, content, map, emit)) emit({ type: 'log', text: 'Nothing targeted.' });
        return;
      case 'gmResetQuests':
        gmResetQuests(state, content);
        emit({ type: 'log', text: 'Quests are cleared.' });
        return;
      case 'gmSpawnItem': {
        if (!state.gm?.on) return;
        const name = content.items[intent.itemId]?.name ?? 'that';
        const left = gmGiveItem(state, content, intent.itemId, intent.rarity);
        emit({ type: 'log', text: left > 0 ? `No room for ${name}.` : `${name} is in your bags.` });
        return;
      }
      case 'setUi':
        state.uiPrefs = normalizeUi(intent.prefs, state.raceId);
        return;
      case 'gatePass': {
        if (passThroughGate(state, map)) {
          state.ui = { panel: 'none', npcId: null, nodeId: null, title: null, body: null };
          emit({ type: 'log', text: 'The keeper lets you through the barred gate.' });
        }
        return;
      }
      case 'placeTorch': {
        if (state.dead) return;
        if (placeTorch(state, content, map)) emit({ type: 'log', text: 'You plant the torch in the ground.' });
        else emit({ type: 'log', text: 'You need a torch, and a clear patch of ground.' });
        return;
      }
      case 'pickupTorch': {
        if (state.dead) return;
        if (pickupTorch(state, content, intent.id)) emit({ type: 'log', text: 'You pull the torch up and put it away.' });
        else emit({ type: 'log', text: 'There is no torch here to pick up.' });
        return;
      }
      case 'posternPass': {
        if (passThroughPostern(state, map)) {
          state.ui = { panel: 'none', npcId: null, nodeId: null, title: null, body: null };
          emit({ type: 'log', text: 'You slip through the postern.' });
        }
        return;
      }
      case 'close':
        if (state.ui.panel === 'voyage') {
          const shifted = stepOffBerth(map, player.x, player.y);
          player.x = shifted.x;
          player.y = shifted.y;
          player.path = [];
          state.portalLockMs = 1000;
        }
        state.ui = { panel: 'none', npcId: null, nodeId: null, title: null, body: null };
        return;
      case 'sail': {
        const plan = planSail(state, intent.routeId);
        if (!plan.ok) {
          emit({ type: 'log', text: plan.reason });
          return;
        }
        state.copper -= plan.fare;
        state.portalLockMs = 2000;
        if (plan.fare > 0) emit({ type: 'coin', copper: -plan.fare });
        emit({ type: 'log', text: plan.log });
        emit({ type: 'voyage', zoneId: plan.zoneId, x: plan.x, y: plan.y, title: plan.title, detail: plan.detail, ms: plan.ms });
        state.ui = { panel: 'none', npcId: null, nodeId: null, title: null, body: null };
        player.path = [];
        state.input.dest = null;
        state.input.x = 0;
        state.input.y = 0;
        return;
      }
      case 'debugZone': {
        if (!state.debug) return;
        emit({ type: 'zone', zoneId: intent.zoneId, x: intent.x, y: intent.y });
        return;
      }
      case 'debugTeleport': {
        if (!state.debug) return;
        player.x = intent.x;
        player.y = intent.y;
        player.path = [];
        player.pathTx = -999;
        state.input.dest = null;
        return;
      }
      case 'debugGrantXp': {
        if (!state.debug) return;
        grantXp(state, content, Math.max(0, Math.floor(intent.amount)), emit);
        return;
      }
      default:
        return;
    }
  });
}
