import { describe, expect, it } from 'vitest';
import { addItem, countItem, findStack } from './bags';
import { loadContent } from './content';
import { applyIntent } from './intents';
import { parseTiledMap, type TiledJson } from './map';
import { applySave, captureSave } from './save';
import { blankActor, createWorld, getPlayer } from './state';
import { acceptQuest, movement, openDialogue } from './systems';
import type { ContentDb, DialogueNode, GameState, MapData, NpcDef } from './types';
import hoffenderRaw from '../assets/hoffender.tmj?raw';

const content = loadContent();

const MAIN_STORY = [
  'teeth_at_the_gate',
  'missing_scout',
  'icebound_cairns',
  'rimeheart',
  'the_open_road',
  'pass_wolves',
  'ogre_scouts',
  'grimhilds_toll',
  'tarn_shards',
  'one_tusk',
  'the_fang',
  'cold_mouth',
  'gallery_magister',
  'the_black_vault',
] as const;

function arena(): MapData {
  const width = 12;
  const height = 12;
  const collision = new Uint8Array(width * height);
  return {
    width,
    height,
    tileWidth: 16,
    collision,
    swim: new Uint8Array(width * height),
    safe: new Uint8Array(width * height),
    ground: new Uint16Array(width * height).fill(1),
    scenery: new Uint8Array(width * height),
    spawns: [],
    bind: { x: 40, y: 40 },
    zoneId: 'test',
    townName: 'Hoffender',
    wildsName: 'Frostmere Wilds',
  };
}

function giversFor(db: ContentDb, questId: string): NpcDef[] {
  const found: NpcDef[] = [];
  for (const npc of Object.values(db.npcs)) {
    const tree = db.dialogue[npc.dialogue];
    if (!tree) continue;
    const offers = Object.values(tree).some((node) => node.choices.some((choice) => choice.action === 'acceptQuest' && choice.quest === questId));
    if (offers) found.push(npc);
  }
  return found;
}

function pathToAccept(tree: Record<string, DialogueNode>, startId: string, questId: string): number[] | null {
  const seen = new Set<string>();
  const queue: { nodeId: string; choices: number[] }[] = [{ nodeId: startId, choices: [] }];
  while (queue.length) {
    const step = queue.shift();
    if (!step || seen.has(step.nodeId)) continue;
    seen.add(step.nodeId);
    const node = tree[step.nodeId];
    if (!node) continue;
    for (let index = 0; index < node.choices.length; index++) {
      const choice = node.choices[index];
      if (choice.action === 'acceptQuest' && choice.quest === questId) return [...step.choices, index];
    }
    for (let index = 0; index < node.choices.length; index++) {
      const choice = node.choices[index];
      if (choice.action || !choice.next || choice.next === step.nodeId) continue;
      queue.push({ nodeId: choice.next, choices: [...step.choices, index] });
    }
  }
  return null;
}

/** Talk to each giver until one offers the quest again, then take it. */
function reaccept(state: GameState, db: ContentDb, map: MapData, questId: string): string {
  const givers = giversFor(db, questId);
  if (!givers.length) return `${questId} has no giver`;
  for (const npc of givers) {
    const tree = db.dialogue[npc.dialogue];
    const actor = blankActor({
      id: 'npc_offer',
      kind: 'npc',
      defId: npc.id,
      name: npc.name,
      sprite: 'body_m',
      x: 48,
      y: 48,
    });
    state.actors = state.actors.filter((entry) => entry.id !== 'npc_offer');
    state.actors.push(actor);
    const previous = state.raceId;
    if (tree.outsider) state.raceId = 'wood_elf';
    openDialogue(state, db, actor, () => undefined);
    state.raceId = previous;
    const path = pathToAccept(tree, state.ui.nodeId ?? '', questId);
    if (!path) continue;
    for (const index of path) applyIntent(state, { type: 'choice', index }, db, map);
    if (state.quests[questId]?.stage === 'active') return '';
    return `${questId} via ${npc.id} stayed ${state.quests[questId]?.stage ?? 'missing'}`;
  }
  return `${questId} is not offered again`;
}

function mark(state: GameState, id: string, stage: 'none' | 'active' | 'done', progress = 0): void {
  state.quests[id] = { stage, progress };
}

describe('abandoning quests', () => {
  const map = arena();

  it('leaves hunted pelts and takes back only what the quest gave, including a worn copy', () => {
    const state = createWorld(content, map, 4);
    const scout = content.quests.find((quest) => quest.id === 'missing_scout');
    expect(scout).toBeTruthy();
    content.items.scout_writ = {
      id: 'scout_writ',
      name: 'scout writ',
      kind: 'armor',
      value: 1,
      stack: 1,
      blurb: 'A folded note Sigrun hands over with the camp task.',
      weight: 0.2,
      slot: 'head',
      ac: 1,
      armorType: 'leather',
    };
    const previous = scout!.grants;
    scout!.grants = [{ itemId: 'scout_writ', qty: 1 }];
    try {
      addItem(state, content, 'wolf_pelt', 4);
      acceptQuest(state, content, 'missing_scout', () => undefined);
      expect(state.quests.missing_scout.stage).toBe('active');
      expect(state.quests.missing_scout.granted?.scout_writ).toBe(1);
      expect(countItem(state, 'scout_writ')).toBe(1);

      const saved = captureSave(state);
      const loaded = createWorld(content, map, 5);
      applySave(loaded, content, map, saved);
      loaded.bags[1] = { itemId: 'threadbare_sack', slots: [null, null, null, null] };
      expect(loaded.quests.missing_scout.granted?.scout_writ).toBe(1);
      expect(countItem(loaded, 'scout_writ')).toBe(1);
      state.quests.missing_scout.progress = 1;
      loaded.quests.missing_scout.progress = 1;
      applyIntent(loaded, { type: 'abandonQuest', id: 'missing_scout' }, content, map);
      expect(loaded.quests.missing_scout).toEqual({ stage: 'none', progress: 0 });
      expect(countItem(loaded, 'scout_writ')).toBe(0);
      expect(countItem(loaded, 'wolf_pelt')).toBe(4);

      acceptQuest(loaded, content, 'missing_scout', () => undefined);
      expect(countItem(loaded, 'scout_writ')).toBe(1);
      addItem(loaded, content, 'scout_writ', 1);
      const held = findStack(loaded, 'scout_writ');
      expect(held).toBeTruthy();
      loaded.bags[held!.bag]!.slots[held!.slot] = null;
      loaded.equipment.head = 'scout_writ';
      expect(countItem(loaded, 'scout_writ')).toBe(1);
      applyIntent(loaded, { type: 'abandonQuest', id: 'missing_scout' }, content, map);
      expect(loaded.equipment.head).toBeNull();
      expect(countItem(loaded, 'scout_writ')).toBe(1);
      expect(countItem(loaded, 'wolf_pelt')).toBe(4);
      expect(loaded.log.at(-1)).toMatch(/taken back/);
    } finally {
      if (previous) scout!.grants = previous;
      else delete scout!.grants;
      delete content.items.scout_writ;
    }
  });

  it('takes back a quest-only objective and leaves a finished quest alone', () => {
    const state = createWorld(content, map, 6);
    const rime = content.quests.find((quest) => quest.id === 'rimeheart');
    expect(rime).toBeTruthy();
    const previous = rime!.itemId;
    content.items.camp_note = {
      id: 'camp_note',
      name: 'camp note',
      kind: 'junk',
      value: 1,
      stack: 20,
      blurb: 'A page that exists only for this task.',
      weight: 0.1,
    };
    rime!.itemId = 'camp_note';
    try {
      addItem(state, content, 'camp_note', 2);
      addItem(state, content, 'wolf_pelt', 3);
      mark(state, 'rimeheart', 'active', 1);
      applyIntent(state, { type: 'abandonQuest', id: 'rimeheart' }, content, map);
      expect(state.quests.rimeheart).toEqual({ stage: 'none', progress: 0 });
      expect(countItem(state, 'camp_note')).toBe(0);
      expect(countItem(state, 'wolf_pelt')).toBe(3);

      mark(state, 'wolf_pelts', 'done', 4);
      applyIntent(state, { type: 'abandonQuest', id: 'wolf_pelts' }, content, map);
      expect(state.quests.wolf_pelts).toEqual({ stage: 'done', progress: 4 });
      applyIntent(state, { type: 'abandonQuest', id: 'missing_scout' }, content, map);
      expect(state.quests.missing_scout.stage).toBe('none');
    } finally {
      rime!.itemId = previous;
      delete content.items.camp_note;
    }
  });

  it('loads a save written before granted quest items existed', () => {
    const state = createWorld(content, map, 7);
    mark(state, 'wolf_pelts', 'done', 4);
    mark(state, 'the_fang', 'active', 1);
    const raw = captureSave(state);
    delete raw.quests.the_fang.granted;
    delete raw.quests.wolf_pelts.granted;
    const restored = createWorld(content, map, 8);
    expect(applySave(restored, content, map, raw)).not.toBeNull();
    expect(restored.quests.wolf_pelts).toEqual({ stage: 'done', progress: 4 });
    expect(restored.quests.the_fang.stage).toBe('active');
    expect(restored.quests.the_fang.progress).toBe(1);
    expect(restored.quests.the_fang.granted).toBeUndefined();
    expect(restored.quests.cold_mouth.stage).toBe('none');
    expect(restored.quests.the_black_vault.stage).toBe('none');
  });

  it('reads the frozen journal again after the scout quest is abandoned and taken up', () => {
    const world = parseTiledMap(JSON.parse(hoffenderRaw) as TiledJson);
    const sign = world.spawns.find((spawn) => spawn.kind === 'sign' && spawn.name === 'Frozen journal');
    expect(sign).toBeTruthy();
    const state = createWorld(content, world, 9);
    const player = getPlayer(state);
    player.x = sign!.x;
    player.y = sign!.y;
    mark(state, 'teeth_at_the_gate', 'done', 5);
    mark(state, 'missing_scout', 'active', 1);
    applyIntent(state, { type: 'abandonQuest', id: 'missing_scout' }, content, world);
    expect(state.quests.missing_scout).toEqual({ stage: 'none', progress: 0 });
    const problem = reaccept(state, content, world, 'missing_scout');
    expect(problem).toBe('');
    expect(state.quests.missing_scout.progress).toBe(0);
    state.ui = { panel: 'none', npcId: null, nodeId: null, title: null, body: null };
    state.input.pendingSign = 'Frozen journal';
    state.input.x = 0;
    state.input.y = 0;
    movement(state, content, world, (event) => {
      if (event.type === 'log') state.log.push(event.text);
    });
    expect(state.quests.missing_scout.progress).toBe(1);
    expect(state.log.at(-1)).toMatch(/journal is in your hands/);
  });

  it('abandons each main-story quest and the giver offers it again', () => {
    for (const id of MAIN_STORY) expect(content.quests.some((quest) => quest.id === id)).toBe(true);
    const state = createWorld(content, map, 10);
    for (let index = 0; index < MAIN_STORY.length; index++) {
      const id = MAIN_STORY[index];
      for (const quest of content.quests) mark(state, quest.id, 'none', 0);
      for (let prior = 0; prior < index; prior++) {
        const earlier = content.quests.find((quest) => quest.id === MAIN_STORY[prior]);
        mark(state, MAIN_STORY[prior], 'done', earlier?.need ?? 1);
      }
      mark(state, id, 'active', 3);
      applyIntent(state, { type: 'abandonQuest', id }, content, map);
      expect(state.quests[id], id).toEqual({ stage: 'none', progress: 0 });
      const problem = reaccept(state, content, map, id);
      expect(problem, id).toBe('');
      expect(state.quests[id].stage, id).toBe('active');
      expect(state.quests[id].progress, id).toBe(0);
    }
  });

  it('still offers every quest after abandon when the rest of the journal is done', () => {
    const state = createWorld(content, map, 11);
    for (const def of content.quests) {
      for (const quest of content.quests) {
        mark(state, quest.id, quest.id === def.id ? 'active' : 'done', quest.id === def.id ? 2 : quest.need);
      }
      applyIntent(state, { type: 'abandonQuest', id: def.id }, content, map);
      expect(state.quests[def.id], def.id).toEqual({ stage: 'none', progress: 0 });
      const problem = reaccept(state, content, map, def.id);
      expect(problem, def.id).toBe('');
      expect(state.quests[def.id].progress, def.id).toBe(0);
    }
  });
});
