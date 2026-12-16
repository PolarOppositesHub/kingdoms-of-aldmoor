import { readdirSync, readFileSync } from 'node:fs';
import { join } from 'node:path';
import { describe, expect, it } from 'vitest';
import { loadContent } from './content';
import { parseTiledMap, type TiledJson } from './map';
import { blankActor, createWorld, getPlayer } from './state';
import { step } from './step';
import { resolveStrike } from './systems';
import { applyTownFringe, TOWN_FRINGE_RADIUS, townFringeDistance } from './townFringe';
import { isHarmlessWildlife } from './wildlife';
import type { MapData } from './types';

const content = loadContent();
const zoneDir = join(process.cwd(), 'src', 'assets', 'zones');

function loadMaps(): MapData[] {
  const maps = [parseTiledMap(JSON.parse(readFileSync(join(process.cwd(), 'src', 'assets', 'hoffender.tmj'), 'utf8')) as TiledJson)];
  for (const file of readdirSync(zoneDir).filter((name) => name.endsWith('.tmj'))) {
    maps.push(parseTiledMap(JSON.parse(readFileSync(join(zoneDir, file), 'utf8')) as TiledJson));
  }
  return maps;
}

describe('town fringe and wildlife', () => {
  it('keeps every town gate and the first stretch of land at level 1–5', () => {
    const offenders: string[] = [];
    let towns = 0;
    let moved = 0;
    let replaced = 0;
    let stuck = 0;
    for (const map of loadMaps()) {
      const dist = townFringeDistance(map);
      if (!dist) continue;
      towns += 1;
      const tally = applyTownFringe(map, content);
      moved += tally.moved;
      replaced += tally.replaced;
      stuck += tally.stuck;
      for (const spawn of map.spawns) {
        if (spawn.kind !== 'mob') continue;
        const tx = Math.floor(spawn.x / map.tileWidth);
        const ty = Math.floor(spawn.y / map.tileWidth);
        if (tx < 0 || ty < 0 || tx >= map.width || ty >= map.height) continue;
        const away = dist[ty * map.width + tx];
        if (away < 0 || away > TOWN_FRINGE_RADIUS) continue;
        const def = content.mobs[spawn.defId];
        if (!def || def.level < 6) continue;
        offenders.push(`${map.zoneId} ${def.name} lv${def.level} at ${tx},${ty} (${away} tiles)`);
      }
    }
    expect(towns).toBeGreaterThan(5);
    expect(TOWN_FRINGE_RADIUS).toBeGreaterThanOrEqual(16);
    expect({ moved, replaced, stuck }).toMatchObject({ replaced: 0, stuck: 0 });
    expect(moved).toBeGreaterThan(0);
    expect(offenders).toEqual([]);
  }, 20000);

  it('does not let deer, stags, hares, or birds aggro, and they fight back only after a blow', () => {
    for (const mob of Object.values(content.mobs)) {
      if (!isHarmlessWildlife(mob)) continue;
      expect(mob.aggroRange, mob.id).toBe(0);
      expect(mob.assistRange, mob.id).toBe(0);
    }
    expect(isHarmlessWildlife(content.mobs.pine_stag)).toBe(true);
    const width = 24;
    const height = 24;
    const map: MapData = {
      width,
      height,
      tileWidth: 16,
      collision: new Uint8Array(width * height),
      safe: new Uint8Array(width * height),
      ground: new Uint16Array(width * height).fill(1),
      scenery: new Uint8Array(width * height),
      swim: new Uint8Array(width * height),
      spawns: [],
      bind: { x: 48, y: 48 },
      zoneId: 'test',
      townName: 'Test',
      wildsName: 'Test',
    };
    const state = createWorld(content, map, 8);
    const player = getPlayer(state);
    player.x = 160;
    player.y = 160;
    const savedRange = content.mobs.pine_stag.aggroRange;
    content.mobs.pine_stag.aggroRange = 200;
    const foe = blankActor({
      id: 'fringe_stag',
      kind: 'mob',
      defId: 'pine_stag',
      name: 'pine stag',
      sprite: 'stag',
      x: player.x + 12,
      y: player.y,
      level: content.mobs.pine_stag.level,
      hp: 40,
      maxHp: 40,
    });
    state.actors.push(foe);
    for (let i = 0; i < 12; i++) step(state, content, map);
    expect(foe.hate).toEqual([]);
    content.mobs.pine_stag.aggroRange = savedRange;
    const before = player.hp;
    resolveStrike(state, content, map, player, foe, { n: 1, sides: 4, bonus: 2 }, 30, true, 'strike', () => {});
    expect(foe.hp).toBeLessThan(40);
    expect(foe.hate.some((hate) => hate.id === player.id)).toBe(true);
    for (let i = 0; i < 8; i++) step(state, content, map);
    expect(foe.hate.length > 0 || player.hp < before).toBe(true);
  });
});
