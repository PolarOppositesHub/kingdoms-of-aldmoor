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
  visitPlace,
  worldMarkerPlace,
} from './discovery';
import { nodeLook, selectorCharts, visibleLandLinks, visibleSeaLinks, worldNodes } from './worldMap';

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

  it('uses Easy and Regular looks for undiscovered nodes', () => {
    const discovered = new Set(['hoffender']);
    expect(nodeLook('thornhaven_fields', discovered, 'hoffender', true)).toBe('easy-undiscovered');
    expect(nodeLook('thornhaven_fields', discovered, 'hoffender', false)).toBe('regular-hidden');
    expect(nodeLook('hoffender', discovered, 'hoffender', false)).toBe('current');
    expect(nodeLook('bay', new Set(['bay']), 'hoffender', false)).toBe('discovered');
  });

  it('draws land and sea routes only when both endpoints are discovered', () => {
    const one = new Set(['hoffender']);
    expect(visibleLandLinks(one)).toEqual([]);
    expect(visibleSeaLinks(one)).toEqual([]);
    const both = new Set(['hoffender', 'wyrmrest', 'bay', 'thornhaven_fields']);
    expect(visibleLandLinks(both).some(([a, b]) => (a === 'hoffender' && b === 'wyrmrest') || (a === 'wyrmrest' && b === 'hoffender'))).toBe(true);
    expect(visibleSeaLinks(both).some((link) => (link.a === 'bay' && link.b === 'thornhaven_fields') || (link.a === 'thornhaven_fields' && link.b === 'bay'))).toBe(true);
    expect(visibleSeaLinks(new Set(['bay'])).length).toBe(0);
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

  it('places all 67 chart nodes on the world map', () => {
    expect(worldNodes()).toHaveLength(67);
    expect(new Set(worldNodes().map((node) => node.id)).size).toBe(67);
  });

  it('ignores unknown visited ids', () => {
    const content = loadContent();
    const map = hoffenderMap();
    const state = createWorld(content, map, 4);
    visitPlace(state, 'not-a-place');
    expect(state.visited.includes('not-a-place')).toBe(false);
  });
});
