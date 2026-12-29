import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { describe, expect, it } from 'vitest';
import { loadContent } from './content';
import { parseTiledMap, type TiledJson } from './map';
import { applySave, captureSave, migrateSave, SAVE_VERSION } from './save';
import { createWorld, getPlayer } from './state';
import {
  discoveredIds,
  hydrateVisited,
  parentBreadcrumb,
  parentChartId,
  recordVisit,
  UNCHARTED_MAP_HINT,
  visitPlace,
  worldMarkerPlace,
  zoneMapUncharted,
} from './discovery';
import { nodeLook, selectorCharts, visibleLandLinks, visibleSeaLinks, worldNodes } from './worldMap';
import { chunkWalked, recordWalk, tileClear } from './fog';

const preRedesign = {
  version: 3,
  savedAt: 1710000000000,
  zoneId: 'hoffender',
  x: 1600,
  y: 2100,
  facing: 's' as const,
  raceId: 'barbarian',
  classId: 'warrior',
  sex: 'female' as const,
  name: 'Bram',
  level: 4,
  xp: 120,
  hp: 40,
  mana: 0,
  focus: 0,
  copper: 85,
  baseStats: { str: 15, sta: 12, agi: 10, dex: 9, wis: 8, int: 6, cha: 8 },
  bags: [{ itemId: 'threadbare_sack', slots: [null, null, null, null] }, null, null, null, null, null, null, null],
  equipment: {
    head: null,
    chest: 'cracked_leather_tunic',
    hands: null,
    legs: null,
    feet: 'cracked_leather_boots',
    primary: 'worn_axe',
    secondary: null,
  },
  quests: { wolf_pelts: { stage: 'active' as const, progress: 1 } },
  learned: ['kick'],
  loadout: ['kick', '', '', '', ''],
  charts: ['bay'],
  petOrder: 'follow' as const,
  petStance: 'follow' as const,
  factions: { hoffender: 10 },
  bindZone: 'hoffender',
  bindX: 1500,
  bindY: 2000,
};

function hoffenderMap() {
  const raw = JSON.parse(readFileSync(join(process.cwd(), 'src/assets/hoffender.tmj'), 'utf8')) as TiledJson;
  return parseTiledMap(raw);
}

describe('map discovery and save compatibility', () => {
  it('keeps SAVE_VERSION 3 and loads a pre-redesign v3 save', () => {
    expect(SAVE_VERSION).toBe(3);
    const save = migrateSave(preRedesign);
    expect(save).toBeTruthy();
    expect(save?.version).toBe(3);
    expect(save?.visited).toBeUndefined();
    const content = loadContent();
    const map = hoffenderMap();
    const state = createWorld(content, map, 3);
    expect(applySave(state, content, map, save!)).not.toBeNull();
    const discovered = [...discoveredIds(state)].sort();
    expect(discovered).toEqual(['bay', 'hoffender']);
    expect(state.charts).toEqual(['bay']);
  });

  it('hydrates v1 and v2 saves from current place, bind, charts, and interior parent', () => {
    const v1 = migrateSave({ ...preRedesign, version: 1, charts: ['cairns'] });
    expect(v1).toBeTruthy();
    const hydrated = hydrateVisited({
      zoneId: 'inn',
      x: 40,
      y: 40,
      charts: ['cairns'],
      bindZone: 'hoffender',
      bindX: 1500,
      bindY: 2000,
    });
    expect(hydrated.sort()).toEqual(['cairns', 'hoffender']);
    const v2 = migrateSave({ ...preRedesign, version: 2, zoneId: 'inn', charts: [] });
    expect(v2?.version).toBe(3);
  });

  it('records a newly visited place and keeps it after reload', () => {
    const content = loadContent();
    const map = hoffenderMap();
    const state = createWorld(content, map, 9);
    const player = getPlayer(state);
    player.x = 20 * 16;
    player.y = 200 * 16;
    recordVisit(state, map);
    expect(state.visited).toContain('bay');
    const saved = captureSave(state, 5);
    expect(saved.visited).toContain('bay');
    const again = createWorld(content, map, 9);
    applySave(again, content, map, saved);
    expect(discoveredIds(again).has('bay')).toBe(true);
  });

  it('uses Easy and Regular looks for undiscovered zones', () => {
    const discovered = new Set(['hoffender']);
    expect(nodeLook('thornhaven', discovered, 'hoffender', true)).toBe('easy-undiscovered');
    expect(nodeLook('thornhaven', discovered, 'hoffender', false)).toBe('regular-hidden');
    expect(nodeLook('hoffender', discovered, 'hoffender', false)).toBe('current');
    expect(nodeLook('hoffender', new Set(['bay']), 'wyrmrest', false)).toBe('discovered');
  });

  it('draws land and sea routes only when both endpoint zones are discovered', () => {
    const one = new Set(['hoffender']);
    expect(visibleLandLinks(one)).toEqual([]);
    expect(visibleSeaLinks(one)).toEqual([]);
    const both = new Set(['hoffender', 'wyrmrest', 'bay', 'thornhaven_fields']);
    expect(visibleLandLinks(both).some(([a, b]) => (a === 'hoffender' && b === 'wyrmrest') || (a === 'wyrmrest' && b === 'hoffender'))).toBe(true);
    expect(visibleSeaLinks(both).some((link) => (link.a === 'hoffender' && link.b === 'thornhaven') || (link.a === 'thornhaven' && link.b === 'hoffender'))).toBe(true);
    expect(visibleSeaLinks(new Set(['bay'])).length).toBe(0);
    expect(visibleSeaLinks(new Set(['cairns'])).length).toBe(0);
  });

  it('keeps interior maps on the parent breadcrumb and world marker', () => {
    expect(parentChartId('inn')).toBe('hoffender');
    expect(parentBreadcrumb('inn')).toBe('in Hoffender - Frostmere Wilds');
    expect(worldMarkerPlace('inn', 2, 2)).toBe('hoffender');
    expect(parentChartId('blackice3')).toBe('the_fang');
    expect(parentBreadcrumb('blackice1')).toBe('in The Fang - Frostfang Reach');
    expect(worldMarkerPlace('blackice2', 10, 10)).toBe('the_fang');
    expect(selectorCharts(new Set(['hoffender', 'inn'])).includes('inn')).toBe(false);
  });

  it('places one world-map node on each charted zone', () => {
    expect(worldNodes()).toHaveLength(36);
    expect(new Set(worldNodes().map((node) => node.id)).size).toBe(36);
  });

  it('clears fog only for the walked chunk, and a bought chart clears its bounds', () => {
    const content = loadContent();
    const map = hoffenderMap();
    const state = createWorld(content, map, 11);
    const player = getPlayer(state);
    player.x = 100 * 16;
    player.y = 140 * 16;
    state.walked = {};
    recordWalk(state, map);
    expect(chunkWalked(state, 'hoffender', 100, 140, map.width, map.height)).toBe(true);
    expect(chunkWalked(state, 'hoffender', 20, 20, map.width, map.height)).toBe(false);
    expect(tileClear(state, map, 100, 140)).toBe(true);
    expect(tileClear(state, map, 20, 20)).toBe(false);
    state.charts = ['hoffender'];
    expect(tileClear(state, map, 100, 140)).toBe(true);
    expect(tileClear(state, map, 20, 20)).toBe(false);
    state.charts = ['frostmere_road'];
    expect(tileClear(state, map, 100, 140)).toBe(true);
  });

  it('loads an old v3 save and reveals the current chunk without a walked field', () => {
    const save = migrateSave(preRedesign);
    expect(save?.walked).toBeUndefined();
    const content = loadContent();
    const map = hoffenderMap();
    const state = createWorld(content, map, 3);
    applySave(state, content, map, save!);
    const player = getPlayer(state);
    const tx = Math.floor(player.x / map.tileWidth);
    const ty = Math.floor(player.y / map.tileWidth);
    expect(chunkWalked(state, 'hoffender', tx, ty, map.width, map.height)).toBe(true);
    expect(tileClear(state, map, 20, 200)).toBe(true);
  });

  it('ignores unknown visited ids', () => {
    const content = loadContent();
    const map = hoffenderMap();
    const state = createWorld(content, map, 4);
    visitPlace(state, 'not-a-place');
    expect(state.visited.includes('not-a-place')).toBe(false);
  });

  it('marks a zone uncharted until a chart for that ground is owned', () => {
    const content = loadContent();
    const map = hoffenderMap();
    const state = createWorld(content, map, 5);
    expect(zoneMapUncharted(state, 'hoffender')).toBe(true);
    expect(zoneMapUncharted(state, 'inn')).toBe(true);
    expect(UNCHARTED_MAP_HINT).toMatch(/cartographer\/merchant/);
    state.charts = ['hoffender'];
    expect(zoneMapUncharted(state, 'hoffender')).toBe(false);
    expect(zoneMapUncharted(state, 'inn')).toBe(false);
  });
});
