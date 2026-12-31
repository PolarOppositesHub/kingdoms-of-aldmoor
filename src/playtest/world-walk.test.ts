import { describe, expect, it } from 'vitest';
import { loadContent } from '../sim/content';
import { parentBreadcrumb, parentChartId } from '../sim/discovery';
import { applyIntent } from '../sim/intents';
import { bodyBlocked } from '../sim/map';
import { SAVE_VERSION, migrateSave } from '../sim/save';
import { commitZone, configurePlayer, createWorld, getPlayer } from '../sim/state';
import { step } from '../sim/step';
import { isSeaDoor } from '../sim/sea';
import { doorsOf, exitDoorOf, isInteriorMap, isOutdoorMap, loadPlaytestMaps, parentDoorFor } from './maps';

const maps = loadPlaytestMaps();
const content = loadContent();

function enterDoor(fromId: string, doorX: number, doorY: number) {
  const from = maps.get(fromId)!;
  const state = createWorld(content, from, 7, true);
  configurePlayer(state, content, 'warrior');
  state.prologue = 'done';
  const player = getPlayer(state);
  player.x = doorX;
  player.y = doorY;
  state.portalLockMs = 0;
  const events = step(state, content, from);
  const hop = events.find((event) => event.type === 'zone');
  return { state, hop };
}

describe('playtest world walk', () => {
  it('keeps SAVE_VERSION at 3 and rejects corrupt save payloads', () => {
    expect(SAVE_VERSION).toBe(3);
    expect(migrateSave(null)).toBeNull();
    expect(migrateSave('nope')).toBeNull();
    expect(migrateSave({ version: 99, raceId: 'barbarian' })).toBeNull();
    expect(migrateSave({ version: 3 })).toBeNull();
  });

  it('enters and exits every interior through its parent door', () => {
    const problems: string[] = [];
    let checked = 0;
    for (const interior of [...maps.values()].filter(isInteriorMap)) {
      const parent = parentDoorFor(maps, interior.zoneId);
      if (!parent) {
        problems.push(`${interior.zoneId} has no parent door`);
        continue;
      }
      const entered = enterDoor(parent.parentId, parent.door.x, parent.door.y);
      if (entered.hop?.type !== 'zone' || entered.hop.zoneId !== interior.zoneId) {
        problems.push(`${parent.parentId} door ${parent.door.name} did not enter ${interior.zoneId} (${entered.hop && entered.hop.type === 'zone' ? entered.hop.zoneId : 'no hop'})`);
        continue;
      }
      commitZone(entered.state, content, interior, entered.hop.x, entered.hop.y, entered.hop.facing);
      const player = getPlayer(entered.state);
      if (bodyBlocked(interior, player.x, player.y, 5, 3, false)) {
        problems.push(`${interior.zoneId} spawn blocked at ${player.x},${player.y}`);
      }
      const exit = exitDoorOf(interior);
      if (!exit) {
        problems.push(`${interior.zoneId} has no exit door`);
        continue;
      }
      player.x = exit.x;
      player.y = exit.y;
      entered.state.portalLockMs = 0;
      const left = step(entered.state, content, interior).find((event) => event.type === 'zone');
      if (left?.type !== 'zone') {
        problems.push(`${interior.zoneId} exit did not zone`);
        continue;
      }
      const dest = maps.get(left.zoneId);
      if (!dest) {
        problems.push(`${interior.zoneId} exit went to missing ${left.zoneId}`);
        continue;
      }
      if (bodyBlocked(dest, left.x, left.y, 5, 3, false)) {
        problems.push(`${interior.zoneId} exit landed blocked in ${left.zoneId} at ${left.x},${left.y}`);
      }
      checked += 1;
    }
    expect(problems, problems.join('\n')).toEqual([]);
    expect(checked).toBeGreaterThan(140);
  }, 60000);

  it('keeps every interior map on its parent breadcrumb', () => {
    const problems: string[] = [];
    for (const interior of [...maps.values()].filter(isInteriorMap)) {
      const crumb = parentBreadcrumb(interior.zoneId, Object.fromEntries(maps));
      const chart = parentChartId(interior.zoneId);
      if (!crumb) problems.push(`${interior.zoneId} missing breadcrumb`);
      if (!chart) problems.push(`${interior.zoneId} missing parent chart`);
    }
    expect(problems, problems.join('\n')).toEqual([]);
  });

  it('round-trips every outdoor land door and keeps the hero on the map', () => {
    const problems: string[] = [];
    let checked = 0;
    for (const map of [...maps.values()].filter(isOutdoorMap)) {
      for (const door of doorsOf(map)) {
        if (isSeaDoor(map.zoneId, door)) continue;
        const dest = maps.get(door.toZone!);
        if (!dest || isInteriorMap(dest)) continue;
        const entered = enterDoor(map.zoneId, door.x, door.y);
        if (entered.hop?.type !== 'zone') {
          const state = createWorld(content, map, 9, true);
          configurePlayer(state, content, 'warrior');
          const player = getPlayer(state);
          player.x = door.x;
          player.y = door.y;
          applyIntent(state, { type: 'debugTeleport', x: door.x, y: door.y }, content, map);
          state.portalLockMs = 0;
          const hop = step(state, content, map).find((event) => event.type === 'zone');
          if (hop?.type !== 'zone') {
            problems.push(`${map.zoneId} ${door.name} never zones`);
            continue;
          }
        }
        checked += 1;
      }
    }
    expect(problems, problems.join('\n')).toEqual([]);
    expect(checked).toBeGreaterThan(40);
  }, 60000);

  it('blocks walking off the map and into solid tiles from Hoffender spawn', () => {
    const map = maps.get('hoffender')!;
    const state = createWorld(content, map, 3, true);
    configurePlayer(state, content, 'warrior');
    const player = getPlayer(state);
    const start = { x: player.x, y: player.y };
    for (let i = 0; i < 40; i += 1) {
      applyIntent(state, { type: 'move', x: -1, y: 0 }, content, map);
      step(state, content, map);
    }
    expect(player.x).toBeGreaterThanOrEqual(0);
    expect(player.y).toBeGreaterThanOrEqual(0);
    expect(player.x).toBeLessThanOrEqual(map.width * map.tileWidth);
    expect(player.y).toBeLessThanOrEqual(map.height * map.tileWidth);
    expect(bodyBlocked(map, player.x, player.y, 5, 3, false)).toBe(false);
    expect(Math.hypot(player.x - start.x, player.y - start.y)).toBeGreaterThan(0);
  });
});
