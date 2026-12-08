import { readFileSync, readdirSync } from 'node:fs';
import { join } from 'node:path';
import { describe, expect, it } from 'vitest';
import { loadContent } from './content';
import { applyIntent } from './intents';
import { bodyBlocked, parseTiledMap, type TiledJson } from './map';
import { applySave, migrateSave } from './save';
import {
  DOCK_GID,
  DOOR_GAP,
  LEVEL_GAP,
  SEA_ROUTES,
  STORY_CLOSED,
  dockById,
  fareOf,
  isSeaDoor,
  landingFor,
  levelWarning,
  openVoyage,
  portById,
  registerSeaZones,
  routeById,
  routesFrom,
} from './sea';
import { commitZone, createWorld, getPlayer } from './state';
import { step } from './step';

const content = loadContent();
const zoneDir = join(process.cwd(), 'src', 'assets', 'zones');
const maps = new Map<string, ReturnType<typeof parseTiledMap>>();
maps.set('hoffender', parseTiledMap(JSON.parse(readFileSync(join(process.cwd(), 'src', 'assets', 'hoffender.tmj'), 'utf8')) as TiledJson));
for (const file of readdirSync(zoneDir).filter((name) => name.endsWith('.tmj'))) {
  const map = parseTiledMap(JSON.parse(readFileSync(join(zoneDir, file), 'utf8')) as TiledJson);
  maps.set(map.zoneId, map);
}
registerSeaZones(maps.values());

function pair(from: string, to: string, kind?: 'ferry' | 'charter') {
  const route = SEA_ROUTES.find((entry) => entry.fromPort === from && entry.toPort === to && (!kind || entry.kind === kind));
  if (!route) throw new Error(`missing ${from} -> ${to}`);
  return route;
}

describe('sea charters', () => {
  it('prices charters by distance and leaves the ferries free', () => {
    expect(fareOf(pair('hoffender', 'thornhaven', 'charter'))).toBe(160);
    expect(fareOf(pair('thornhaven', 'saltmere', 'charter'))).toBe(320);
    expect(fareOf(pair('saltmere', 'valdoria', 'charter'))).toBe(160);
    expect(fareOf(pair('saltmere', 'canipure', 'charter'))).toBe(290);
    expect(fareOf(pair('saltmere', 'eldenmoor', 'charter'))).toBe(380);
    expect(fareOf(pair('valdoria', 'canipure', 'charter'))).toBe(140);
    expect(fareOf(pair('valdoria', 'sunder_landing', 'charter'))).toBe(260);
    expect(fareOf(pair('canipure', 'sunder_landing', 'charter'))).toBe(340);
    expect(fareOf(pair('saltmere', 'sunder_landing', 'ferry'))).toBe(0);
    expect(fareOf(pair('eldenmoor', 'sunder_landing', 'ferry'))).toBe(0);
    expect(fareOf(pair('valdoria', 'eldenmoor', 'ferry'))).toBe(0);
    expect(fareOf(pair('canipure', 'eldenmoor', 'ferry'))).toBe(0);
    const charters = SEA_ROUTES.filter((route) => route.kind === 'charter' && route.fromPort < route.toPort).sort((a, b) => a.leagues - b.leagues);
    for (let i = 1; i < charters.length; i++) {
      expect(fareOf(charters[i])).toBeGreaterThanOrEqual(fareOf(charters[i - 1]));
    }
    for (const route of SEA_ROUTES) {
      const back = routeById(`${route.toPort}:${route.toDock}|${route.fromPort}:${route.fromDock}`);
      expect(back, route.id).toBeTruthy();
      expect(fareOf(back!)).toBe(fareOf(route));
      expect(back!.leagues).toBe(route.leagues);
    }
  });

  it('gives the harbors more than one sailing, and keeps Thornhaven off the golden route', () => {
    expect(routesFrom('saltmere').length).toBeGreaterThanOrEqual(4);
    expect(routesFrom('valdoria').length).toBeGreaterThanOrEqual(3);
    expect(routesFrom('canipure').length).toBeGreaterThanOrEqual(3);
    expect(routesFrom('eldenmoor').length).toBeGreaterThanOrEqual(3);
    expect(routesFrom('sunder_landing').length).toBeGreaterThanOrEqual(3);
    expect(new Set(routesFrom('sunder_landing').map((route) => route.fromDock)).size).toBe(2);
    expect(new Set(routesFrom('eldenmoor').map((route) => route.fromDock)).size).toBe(2);
    expect(routesFrom('thornhaven').map((route) => route.toPort).sort()).toEqual(['hoffender', 'saltmere']);
    expect(routesFrom('hoffender').map((route) => route.toPort)).toEqual(['thornhaven']);
    expect(routesFrom('thornhaven').some((route) => route.toPort === 'eldenmoor' || route.toPort === 'sunder_landing')).toBe(false);
  });

  it('does not sell a passage past a story gate', () => {
    for (const zone of STORY_CLOSED) {
      expect(SEA_ROUTES.some((route) => route.fromPort === zone || route.toPort === zone), zone).toBe(false);
    }
    expect(LEVEL_GAP).toBe(8);
    expect(levelWarning(1, 22)).toMatch(/level 22/);
    expect(levelWarning(13, 22)).toMatch(/level 13/);
    expect(levelWarning(14, 22)).toBeNull();
    expect(levelWarning(1, 1)).toBeNull();
  });

  it('lands every route on a walkable dock tile and does not ping-pong', () => {
    expect(SEA_ROUTES.length).toBeGreaterThanOrEqual(20);
    for (const route of SEA_ROUTES) {
      const landing = landingFor(route);
      expect(landing, route.id).toBeTruthy();
      const map = maps.get(landing!.zoneId)!;
      expect(bodyBlocked(map, landing!.x, landing!.y, 5, 3, false), route.id).toBe(false);
      const tx = Math.floor(landing!.x / map.tileWidth);
      const ty = Math.floor(landing!.y / map.tileWidth);
      expect(map.ground[ty * map.width + tx], route.id).toBe(DOCK_GID);
      const dest = portById(route.toPort)!;
      const dock = dockById(dest, route.toDock)!;
      const spec = dock.anchor;
      const anchor = spec.kind === 'sign'
        ? map.spawns.find((spawn) => spawn.kind === 'sign' && spawn.name === spec.name)
        : map.spawns.find((spawn) => spawn.kind === 'door' && spawn.name === spec.name && spawn.toZone === spec.toZone);
      expect(anchor, route.id).toBeTruthy();
      expect(Math.hypot(anchor!.x - landing!.x, anchor!.y - landing!.y), route.id).toBeLessThanOrEqual(12 * 16 + 8);
      for (const door of map.spawns) {
        if (door.kind !== 'door') continue;
        expect(Math.hypot(door.x - landing!.x, door.y - landing!.y), `${route.id} ${door.name}`).toBeGreaterThanOrEqual(DOOR_GAP);
      }
      const state = createWorld(content, map, 5);
      commitZone(state, content, map, landing!.x, landing!.y);
      state.portalLockMs = 0;
      state.ui.panel = 'none';
      const events = step(state, content, map);
      expect(events.some((event) => event.type === 'zone'), route.id).toBe(false);
      expect(state.zoneId, route.id).toBe(map.zoneId);
      expect(getPlayer(state).x, route.id).toBe(landing!.x);
      expect(getPlayer(state).y, route.id).toBe(landing!.y);
    }
  });

  it('deducts charter coin once and does not charge a ferry', () => {
    const map = maps.get('saltmere')!;
    const charter = pair('saltmere', 'valdoria', 'charter');
    const state = createWorld(content, map, 6);
    state.copper = fareOf(charter) + 7;
    state.level = 30;
    getPlayer(state).level = 30;
    openVoyage(state, 'saltmere', 'south_pier');
    const paid = applyIntent(state, { type: 'sail', routeId: charter.id }, content, map);
    expect(state.copper).toBe(7);
    const voyage = paid.find((event) => event.type === 'voyage');
    expect(voyage).toMatchObject({ type: 'voyage', zoneId: 'valdoria' });
    expect(state.zoneId).toBe('saltmere');
    expect(paid.some((event) => event.type === 'coin')).toBe(true);
    applyIntent(state, { type: 'sail', routeId: charter.id }, content, map);
    expect(state.copper).toBe(7);

    const broke = createWorld(content, map, 7);
    broke.copper = fareOf(charter) - 1;
    broke.level = 30;
    openVoyage(broke, 'saltmere', 'south_pier');
    const refused = applyIntent(broke, { type: 'sail', routeId: charter.id }, content, map);
    expect(broke.copper).toBe(fareOf(charter) - 1);
    expect(refused.some((event) => event.type === 'voyage')).toBe(false);
    expect(broke.log.at(-1)).toMatch(/coin/);

    const ferry = pair('saltmere', 'sunder_landing', 'ferry');
    const rider = createWorld(content, map, 8);
    rider.copper = 50;
    openVoyage(rider, 'saltmere', 'south_pier');
    const crossed = applyIntent(rider, { type: 'sail', routeId: ferry.id }, content, map);
    expect(rider.copper).toBe(50);
    expect(crossed.find((event) => event.type === 'voyage')).toMatchObject({ zoneId: 'sunder_landing' });
  });

  it('warns on a shore far above the hero and still sails', () => {
    const map = maps.get('thornhaven')!;
    const route = pair('thornhaven', 'saltmere', 'charter');
    const state = createWorld(content, map, 9);
    state.level = 1;
    state.copper = fareOf(route);
    openVoyage(state, 'thornhaven', 'west_quay');
    expect(levelWarning(state.level, portById('saltmere')!.caution)).toMatch(/level 22/);
    const events = applyIntent(state, { type: 'sail', routeId: route.id }, content, map);
    expect(state.copper).toBe(0);
    expect(events.find((event) => event.type === 'voyage')).toMatchObject({ zoneId: 'saltmere' });
    const landing = landingFor(route)!;
    commitZone(state, content, maps.get('saltmere')!, landing.x, landing.y);
    state.portalLockMs = 0;
    expect(step(state, content, maps.get('saltmere')!).some((event) => event.type === 'zone')).toBe(false);
  });

  it('opens the list from a harbor master and from the ferry, and will not cast off in a fight', () => {
    const shop = maps.get('salt_shop')!;
    const buyer = createWorld(content, shop, 10);
    const pell = buyer.actors.find((actor) => actor.defId === 'pell');
    expect(pell).toBeTruthy();
    getPlayer(buyer).x = pell!.x;
    getPlayer(buyer).y = pell!.y + 8;
    applyIntent(buyer, { type: 'talkTo', id: pell!.id }, content, shop);
    const index = content.dialogue.pell.start.choices.findIndex((choice) => choice.action === 'charter');
    expect(index).toBeGreaterThanOrEqual(0);
    applyIntent(buyer, { type: 'choice', index }, content, shop);
    expect(buyer.ui.panel).toBe('voyage');
    expect(buyer.ui.nodeId).toBe('saltmere');
    expect(routesFrom('saltmere').length).toBeGreaterThan(1);

    const salt = maps.get('saltmere')!;
    const door = salt.spawns.find((spawn) => spawn.kind === 'door' && spawn.name === 'Sundering ferry')!;
    const west = salt.spawns.find((spawn) => spawn.kind === 'door' && spawn.toZone === 'valdoria')!;
    expect(isSeaDoor('saltmere', door)).toBe(true);
    expect(isSeaDoor('saltmere', west)).toBe(false);
    const sailor = createWorld(content, salt, 11);
    getPlayer(sailor).x = door.x;
    getPlayer(sailor).y = door.y;
    sailor.portalLockMs = 0;
    const boarded = step(sailor, content, salt);
    expect(boarded.some((event) => event.type === 'zone')).toBe(false);
    expect(sailor.ui.panel).toBe('voyage');
    expect(sailor.zoneId).toBe('saltmere');
    applyIntent(sailor, { type: 'close' }, content, salt);
    expect(sailor.ui.panel).toBe('none');
    expect(Math.hypot(getPlayer(sailor).x - door.x, getPlayer(sailor).y - door.y)).toBeGreaterThanOrEqual(DOOR_GAP);

    const hunter = createWorld(content, salt, 12);
    const mob = hunter.actors.find((actor) => actor.kind === 'mob' && actor.alive);
    expect(mob).toBeTruthy();
    mob!.hate.push({ id: hunter.playerId, amount: 20 });
    hunter.copper = 1000;
    hunter.level = 30;
    openVoyage(hunter, 'saltmere', 'south_pier');
    const stuck = applyIntent(hunter, { type: 'sail', routeId: pair('saltmere', 'sunder_landing', 'ferry').id }, content, salt);
    expect(stuck.some((event) => event.type === 'voyage')).toBe(false);
    expect(hunter.copper).toBe(1000);
    expect(hunter.log.at(-1)).toMatch(/hunting/);
  });

  it('still loads a save from before charters', () => {
    const raw = {
      version: 1,
      raceId: 'human',
      classId: 'warrior',
      sex: 'male',
      level: 3,
      xp: 10,
      hp: 40,
      mana: 0,
      focus: 0,
      copper: 40,
      zoneId: 'thornhaven',
      x: 400,
      y: 400,
      facing: 's',
      baseStats: { str: 10, sta: 10, agi: 10, dex: 10, wis: 10, int: 10, cha: 10 },
      equipment: { head: null, chest: null, hands: null, legs: null, feet: null, primary: 'worn_axe', secondary: null },
      inventory: [],
      quests: { wolf_pelts: { stage: 'none', progress: 0 } },
    };
    expect(migrateSave(raw)?.copper).toBe(40);
    expect(migrateSave(raw)?.zoneId).toBe('thornhaven');
    const state = createWorld(content, maps.get('thornhaven')!, 13);
    expect(applySave(state, content, maps.get('thornhaven')!, raw)).not.toBeNull();
    expect(state.copper).toBe(40);
    expect(state.level).toBe(3);
    expect(state.classId).toBe('warrior');
  });
});
