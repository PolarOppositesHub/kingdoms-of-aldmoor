import { readdirSync, readFileSync } from 'node:fs';
import { join } from 'node:path';
import { describe, expect, it } from 'vitest';
import { applyIntent } from './intents';
import { applyHero, createWorld, getPlayer } from './state';
import { bodyBlocked, parseTiledMap, type TiledJson } from './map';
import { loadContent } from './content';

const PHONE_GAP = 12;

/** Keep this in step with tools/world-fix.mjs levelOk. */
function levelOk(zone: string, tx: number, ty: number, level: number): boolean {
  if (zone === 'thornhaven') {
    const lane = Math.abs(tx - 128) < 24 && ty > 98 && ty < 230;
    const haven = tx >= 22 && tx <= 86 && ty >= 102 && ty <= 176;
    if (lane || haven) return level >= 1 && level <= 10;
    return level >= 10 && level <= 18;
  }
  if (zone === 'eldenmoor') {
    const inCity = tx >= 65 && tx <= 191 && ty >= 157 && ty <= 245;
    if (inCity) return false;
    return level >= 1 && level <= 10;
  }
  if (zone === 'frostfang') {
    if (ty > 210) return level >= 1 && level <= 12;
    if (ty < 40) return level >= 18 && level <= 20;
    return level >= 10 && level <= 20;
  }
  if (zone === 'badlands') {
    if (ty < 110) return level >= 8 && level <= 14;
    return level >= 14 && level <= 26;
  }
  if (zone === 'bramblebrook') {
    if (ty < 150 && tx > 40 && tx < 220) return level >= 1 && level <= 8;
    return level >= 6 && level <= 16;
  }
  if (zone === 'deeproad') return level >= 8 && level <= 18;
  if (zone === 'ashdeep') return level >= 12 && level <= 22;
  if (zone === 'veilspire') return level >= 22 && level <= 32;
  if (zone === 'saltmere') return level >= 22 && level <= 32;
  if (zone === 'wyrmrest') return level >= 30 && level <= 37;
  if (zone === 'elden_outskirts') {
    if (ty > 160) return level >= 6 && level <= 12;
    return level >= 10 && level <= 18;
  }
  if (zone === 'mistwood') {
    if (tx < 120) return level >= 14 && level <= 22;
    return level >= 20 && level <= 28;
  }
  if (zone === 'ashen_fields') {
    if (tx < 100) return level >= 22 && level <= 30;
    return level >= 28 && level <= 36;
  }
  if (zone === 'kharn_dolum') {
    if (ty > 150) return level >= 32 && level <= 42;
    return level >= 42 && level <= 50;
  }
  if (zone === 'dark_lands') {
    if (ty > 170) return level >= 10 && level <= 18;
    return level >= 16 && level <= 26;
  }
  if (zone === 'illindral') {
    if (ty < 70) return level >= 6 && level <= 14;
    return level >= 1 && level <= 8;
  }
  if (zone === 'gloomreach') {
    if (tx < 150) return level >= 1 && level <= 10;
    return level >= 10 && level <= 20;
  }
  if (zone === 'zasar') {
    if (ty > 150) return level >= 1 && level <= 8;
    return level >= 6 && level <= 12;
  }
  if (zone === 'scalebreak') return level >= 8 && level <= 18;
  if (zone === 'sunder_landing') return level >= 16 && level <= 28;
  if (zone === 'dread_march') return level >= 24 && level <= 40;
  if (zone === 'morzul') {
    if (ty > 170) return level >= 36 && level <= 44;
    return level >= 42 && level <= 50;
  }
  const band: Record<string, [number, number]> = {
    hoffender: [1, 10],
    brightforge: [1, 10],
    canipure: [1, 10],
    grokthul: [1, 10],
    ironhollow: [18, 28],
    valdoria: [16, 26],
    ashfall: [30, 37],
    scalded: [36, 43],
    spires: [42, 50],
    grokthul_peaks: [28, 35],
  };
  const row = band[zone];
  if (!row) return false;
  return level >= row[0] && level <= row[1];
}

const content = loadContent();
const zoneDir = join(process.cwd(), 'src', 'assets', 'zones');
const maps = new Map<string, ReturnType<typeof parseTiledMap>>();
maps.set('hoffender', parseTiledMap(JSON.parse(readFileSync(join(process.cwd(), 'src', 'assets', 'hoffender.tmj'), 'utf8')) as TiledJson));
for (const file of readdirSync(zoneDir).filter((name) => name.endsWith('.tmj'))) {
  const map = parseTiledMap(JSON.parse(readFileSync(join(zoneDir, file), 'utf8')) as TiledJson);
  maps.set(map.zoneId, map);
}

const OUTDOOR = [...maps.values()].filter((map) => map.width >= 200 && map.height >= 200);

function walkable(map: ReturnType<typeof parseTiledMap>, tx: number, ty: number): boolean {
  if (tx < 0 || ty < 0 || tx >= map.width || ty >= map.height) return false;
  return map.collision[ty * map.width + tx] === 0;
}

function expectsMob(zone: string, tx: number, ty: number): boolean {
  return [1, 5, 8, 10, 12, 16, 18, 22, 26, 28, 31, 36, 42, 50].some((level) => levelOk(zone, tx, ty, level));
}

const STARTS: Record<string, string> = {
  barbarian: 'hoffender',
  human: 'thornhaven',
  dwarf: 'brightforge',
  high_elf: 'eldenmoor',
  wood_elf: 'canipure',
  ogre: 'grokthul',
  halfling: 'bramblebrook',
  dark_elf: 'illindral',
  troll: 'gloomreach',
  zasarizian: 'zasar',
};

describe('southern roads, coverage, and halflings', () => {
  it('lands every overland exit on the opposite edge, on open ground', () => {
    for (const map of OUTDOOR) {
      for (const door of map.spawns) {
        if (door.kind !== 'door' || !door.toZone || door.toX === undefined || door.toY === undefined) continue;
        const dest = maps.get(door.toZone);
        if (!dest || dest.width < 200 || dest.height < 200) continue;
        const sx = Math.floor(door.x / map.tileWidth);
        const sy = Math.floor(door.y / map.tileWidth);
        const dist = { w: sx, e: map.width - 1 - sx, n: sy, s: map.height - 1 - sy };
        const edge = (Object.entries(dist).sort((a, b) => a[1] - b[1])[0][0] ?? 'n') as 'n' | 's' | 'e' | 'w';
        const want = { w: 'e', e: 'w', n: 's', s: 'n' }[edge];
        const tx = Math.floor(door.toX / dest.tileWidth);
        const ty = Math.floor(door.toY / dest.tileWidth);
        const inset = want === 'w' ? tx : want === 'e' ? dest.width - 1 - tx : want === 'n' ? ty : dest.height - 1 - ty;
        expect(inset, `${map.zoneId} ${door.name} -> ${door.toZone} ${want}`).toBeLessThanOrEqual(20);
        expect(bodyBlocked(dest, door.toX, door.toY, 5, 3, false), `${door.name} landing`).toBe(false);
      }
    }
  });

  it('can reach every walkable outdoor tile from a door or a spawn', () => {
    for (const map of OUTDOOR) {
      const seen = new Uint8Array(map.width * map.height);
      const queue: Array<[number, number]> = [];
      const push = (tx: number, ty: number) => {
        if (!walkable(map, tx, ty)) return;
        const index = ty * map.width + tx;
        if (seen[index]) return;
        seen[index] = 1;
        queue.push([tx, ty]);
      };
      for (const spawn of map.spawns) {
        if (spawn.kind !== 'door' && spawn.kind !== 'spawn' && spawn.kind !== 'bind' && spawn.kind !== 'ladder') continue;
        push(Math.floor(spawn.x / map.tileWidth), Math.floor(spawn.y / map.tileWidth));
      }
      for (let i = 0; i < queue.length; i++) {
        const [tx, ty] = queue[i];
        push(tx + 1, ty);
        push(tx - 1, ty);
        push(tx, ty + 1);
        push(tx, ty - 1);
        const here = map.spawns.find((spawn) => spawn.kind === 'ladder' && Math.floor(spawn.x / map.tileWidth) === tx && Math.floor(spawn.y / map.tileWidth) === ty);
        if (here?.toX !== undefined && here.toY !== undefined) {
          push(Math.floor(here.toX / map.tileWidth), Math.floor(here.toY / map.tileWidth));
        }
      }
      let missed = 0;
      for (let ty = 0; ty < map.height; ty++) {
        for (let tx = 0; tx < map.width; tx++) {
          if (walkable(map, tx, ty) && !seen[ty * map.width + tx]) missed += 1;
        }
      }
      expect(missed, map.zoneId).toBe(0);
    }
  }, 30000);

  it('keeps an attackable mob within a phone screen of open ground outside town', () => {
    expect(PHONE_GAP).toBeLessThanOrEqual(14);
    for (const map of OUTDOOR) {
      const mobs = map.spawns.filter((spawn) => spawn.kind === 'mob').map((spawn) => ({
        x: Math.floor(spawn.x / map.tileWidth),
        y: Math.floor(spawn.y / map.tileWidth),
      }));
      expect(mobs.length, map.zoneId).toBeGreaterThan(0);
      let worst = 0;
      let worstAt = '';
      for (let ty = 1; ty < map.height - 1; ty++) {
        for (let tx = 1; tx < map.width - 1; tx++) {
          if (!walkable(map, tx, ty) || map.safe[ty * map.width + tx]) continue;
          const tile = map.ground[ty * map.width + tx] ?? 0;
          if (tile >= 406 && tile <= 457) continue;
          if (tile >= 250 && tile <= 405) continue;
          if (tile >= 458 && tile <= 522) continue;
          if (!expectsMob(map.zoneId, tx, ty)) continue;
          let best = 999;
          for (const mob of mobs) {
            const gap = Math.max(Math.abs(mob.x - tx), Math.abs(mob.y - ty));
            if (gap < best) best = gap;
            if (best <= PHONE_GAP) break;
          }
          if (best > worst) {
            worst = best;
            worstAt = `${tx},${ty}`;
          }
        }
      }
      expect(worst, `${map.zoneId} ${worstAt}`).toBeLessThanOrEqual(PHONE_GAP);
    }
  }, 20000);

  it('puts level 1–5 quarry just outside every starting gate', () => {
    for (const [raceId, zone] of Object.entries(STARTS)) {
      const map = maps.get(zone)!;
      const home = content.roster.races.find((race) => race.id === raceId);
      expect(home?.playable, raceId).toBe(true);
      expect(home?.homeZone ?? zone).toBe(zone);
      const spawn = map.spawns.find((entry) => entry.kind === 'spawn')!;
      const sx = Math.floor((home?.homeX ?? spawn.x) / map.tileWidth);
      const sy = Math.floor((home?.homeY ?? spawn.y) / map.tileWidth);
      const seen = new Uint8Array(map.width * map.height);
      const queue: Array<[number, number]> = [];
      if (map.safe[sy * map.width + sx]) {
        seen[sy * map.width + sx] = 1;
        queue.push([sx, sy]);
      }
      const gates: Array<[number, number]> = [];
      for (let i = 0; i < queue.length; i++) {
        const [tx, ty] = queue[i];
        for (const [dx, dy] of [[1, 0], [-1, 0], [0, 1], [0, -1]] as const) {
          const nx = tx + dx;
          const ny = ty + dy;
          if (nx < 0 || ny < 0 || nx >= map.width || ny >= map.height) continue;
          if (map.safe[ny * map.width + nx]) {
            const index = ny * map.width + nx;
            if (!seen[index]) {
              seen[index] = 1;
              queue.push([nx, ny]);
            }
          } else if (walkable(map, nx, ny)) gates.push([nx, ny]);
        }
      }
      expect(gates.length, raceId).toBeGreaterThan(0);
      const low = map.spawns.filter((entry) => entry.kind === 'mob' && content.mobs[entry.defId].level <= 5);
      let nearest = 999;
      for (const [gx, gy] of gates) {
        for (const mob of low) {
          const gap = Math.max(Math.abs(Math.floor(mob.x / 16) - gx), Math.abs(Math.floor(mob.y / 16) - gy));
          if (gap < nearest) nearest = gap;
        }
      }
      expect(nearest, raceId).toBeLessThanOrEqual(8);
      const lows = low.map((mob) => ({ x: Math.floor(mob.x / 16), y: Math.floor(mob.y / 16) }));
      const goals = new Set(lows.map((mob) => mob.y * map.width + mob.x));
      const seenWalk = new Uint8Array(map.width * map.height);
      const queueWalk = [sx, sy, 0];
      seenWalk[sy * map.width + sx] = 1;
      let walked = 9999;
      for (let i = 0; i < queueWalk.length; i += 3) {
        const x = queueWalk[i];
        const y = queueWalk[i + 1];
        const dist = queueWalk[i + 2];
        if (goals.has(y * map.width + x)) {
          walked = dist;
          break;
        }
        for (const [dx, dy] of [[1, 0], [-1, 0], [0, 1], [0, -1]] as const) {
          const nx = x + dx;
          const ny = y + dy;
          if (!walkable(map, nx, ny)) continue;
          const index = ny * map.width + nx;
          if (seenWalk[index]) continue;
          seenWalk[index] = 1;
          queueWalk.push(nx, ny, dist + 1);
        }
      }
      expect(walked, `${raceId} walk to first level 1-5`).toBeLessThanOrEqual(40);
    }
    expect(content.mobs.lane_hare.aggroRange).toBe(0);
    expect(content.mobs.meadow_hare.aggroRange).toBe(0);
    expect(content.mobs.snow_hare.aggroRange).toBe(0);
  });

  it('spawns each named boss once', () => {
    const counts = new Map<string, number>();
    for (const map of maps.values()) {
      for (const spawn of map.spawns) {
        if (spawn.kind !== 'mob') continue;
        const def = content.mobs[spawn.defId];
        if (!def?.named && !def?.rare) continue;
        counts.set(spawn.defId, (counts.get(spawn.defId) ?? 0) + 1);
      }
    }
    const bosses = Object.values(content.mobs).filter((mob) => mob.named || mob.rare);
    expect(bosses.length).toBeGreaterThan(30);
    for (const mob of bosses) {
      expect(counts.get(mob.id) ?? 0, mob.name).toBe(1);
    }
  });

  it('gives every race a continuous road from 1 to the cap', () => {
    const band = (zone: string) => {
      const levels = maps.get(zone)!.spawns.filter((spawn) => spawn.kind === 'mob' && spawn.defId !== 'wall_guard' && spawn.defId !== 'wall_archer').map((spawn) => content.mobs[spawn.defId].level);
      return { lo: Math.min(...levels), hi: Math.max(...levels) };
    };
    const neighbors = new Map<string, Set<string>>();
    for (const map of maps.values()) {
      if (!map.spawns.some((spawn) => spawn.kind === 'mob') && !STARTS[map.zoneId]) continue;
      for (const door of map.spawns) {
        if (door.kind !== 'door' || !door.toZone) continue;
        const dest = maps.get(door.toZone);
        if (!dest?.spawns.some((spawn) => spawn.kind === 'mob')) continue;
        if (!neighbors.has(map.zoneId)) neighbors.set(map.zoneId, new Set());
        neighbors.get(map.zoneId)!.add(door.toZone);
      }
    }
    const routes: Record<string, string> = {};
    for (const [raceId, start] of Object.entries(STARTS)) {
      const home = content.roster.races.find((race) => race.id === raceId)!;
      const homeMap = maps.get(start)!;
      const wake = homeMap.spawns.find((spawn) => spawn.kind === 'spawn')!;
      const sx = Math.floor((home.homeX ?? wake.x) / homeMap.tileWidth);
      const sy = Math.floor((home.homeY ?? wake.y) / homeMap.tileWidth);
      const goals = new Set(
        homeMap.spawns
          .filter((spawn) => spawn.kind === 'mob' && content.mobs[spawn.defId].level <= 5)
          .map((spawn) => Math.floor(spawn.y / 16) * homeMap.width + Math.floor(spawn.x / 16)),
      );
      const seenWalk = new Uint8Array(homeMap.width * homeMap.height);
      const queueWalk = [sx, sy, 0];
      seenWalk[sy * homeMap.width + sx] = 1;
      let walked = 9999;
      for (let n = 0; n < queueWalk.length; n += 3) {
        const x = queueWalk[n];
        const y = queueWalk[n + 1];
        const dist = queueWalk[n + 2];
        if (goals.has(y * homeMap.width + x)) {
          walked = dist;
          break;
        }
        for (const [dx, dy] of [[1, 0], [-1, 0], [0, 1], [0, -1]] as const) {
          const nx = x + dx;
          const ny = y + dy;
          if (!walkable(homeMap, nx, ny)) continue;
          const index = ny * homeMap.width + nx;
          if (seenWalk[index]) continue;
          seenWalk[index] = 1;
          queueWalk.push(nx, ny, dist + 1);
        }
      }
      expect(walked, `${raceId} steps from the start to a level 1-5 mob`).toBeLessThanOrEqual(40);
      const queue = [{ zone: start, reached: band(start).hi, path: [start] }];
      const best = new Map<string, number>([[start, band(start).hi]]);
      let found: string[] | null = null;
      for (let i = 0; i < queue.length; i++) {
        const cur = queue[i];
        if (cur.reached >= 50) {
          found = cur.path;
          break;
        }
        for (const next of neighbors.get(cur.zone) ?? []) {
          const nextBand = band(next);
          if (nextBand.lo > cur.reached + 8) continue;
          const reached = Math.max(cur.reached, nextBand.hi);
          if ((best.get(next) ?? -1) >= reached) continue;
          best.set(next, reached);
          queue.push({ zone: next, reached, path: [...cur.path, next] });
        }
      }
      expect(found, raceId).toBeTruthy();
      const lines = found!.map((zone) => {
        const row = band(zone);
        return `${maps.get(zone)!.townName}/${maps.get(zone)!.wildsName} ${row.lo}-${row.hi}`;
      });
      routes[raceId] = lines.join(' → ');
      let reached = 0;
      for (const zone of found!) {
        const row = band(zone);
        expect(row.lo, `${raceId} ${zone}`).toBeLessThanOrEqual(Math.max(reached, row.hi) + 8);
        reached = Math.max(reached, row.hi);
      }
      expect(reached, raceId).toBeGreaterThanOrEqual(50);
    }
    console.log(JSON.stringify(routes, null, 2));
  });

  it('opens Bramblebrook to halflings and sells drills instead of granting them', () => {
    const race = content.roster.races.find((entry) => entry.id === 'halfling');
    expect(race?.playable).toBe(true);
    expect(race?.homeZone).toBe('bramblebrook');
    const bonus = { str: 0, sta: 0, agi: 0, dex: 0, wis: 0, int: 0, cha: 0 };
    for (const id of ['rogue', 'warden', 'druid', 'cleric', 'warrior']) {
      expect(applyHero(createWorld(content, maps.get('bramblebrook')!, 2), content, 'halfling', id, bonus), id).toBe(true);
    }
    expect(applyHero(createWorld(content, maps.get('bramblebrook')!, 3), content, 'halfling', 'wizard', bonus)).toBe(false);
    const born = createWorld(content, maps.get('hoffender')!, 4);
    const events = applyIntent(born, { type: 'createHero', raceId: 'halfling', classId: 'druid', bonus }, content, maps.get('hoffender')!);
    expect(born.bindZone).toBe('bramblebrook');
    expect(events.find((event) => event.type === 'zone')).toMatchObject({ zoneId: 'bramblebrook' });
    expect(born.learned).toContain('briar_mend');
    expect(born.learned).not.toContain('green_crown');
    expect(getPlayer(born).sprite).toBe('body_halfling_m');
    expect(getPlayer(born).scale).toBeLessThan(0.8);
    const hall = maps.get('bram_druid')!;
    const buyer = createWorld(content, hall, 5);
    applyHero(buyer, content, 'halfling', 'druid', bonus);
    const trainer = buyer.actors.find((actor) => actor.defId === 'daisy')!;
    getPlayer(buyer).x = trainer.x;
    getPlayer(buyer).y = trainer.y + 8;
    buyer.copper = 5000;
    applyIntent(buyer, { type: 'talkTo', id: trainer.id }, content, hall);
    applyIntent(buyer, { type: 'choice', index: 0 }, content, hall);
    expect(buyer.ui.panel).toBe('merchant');
    expect(content.mobs.zorvath.named).toBe(true);
    expect(content.mobs.zorvath.rare).toBe(true);
    expect(content.mobs.grum_ashhand.named).toBe(true);
    expect(content.mobs.vellum_rune.named).toBe(true);
    expect(content.dialogue.maren.start.text).toMatch(/King Aldric/);
    expect(content.dialogue.brom.start.text).toMatch(/Brightforge/);
  });

  it('opens Zasar to Zasarizians and keeps Vaelen a single rare', () => {
    const race = content.roster.races.find((entry) => entry.id === 'zasarizian');
    expect(race?.playable).toBe(true);
    expect(race?.homeZone).toBe('zasar');
    const bonus = { str: 0, sta: 0, agi: 0, dex: 0, wis: 0, int: 0, cha: 0 };
    for (const id of ['warrior', 'berserker', 'shaman', 'cleric', 'warden']) {
      expect(applyHero(createWorld(content, maps.get('zasar')!, 2), content, 'zasarizian', id, bonus), id).toBe(true);
    }
    expect(applyHero(createWorld(content, maps.get('zasar')!, 3), content, 'zasarizian', 'wizard', bonus)).toBe(false);
    const born = createWorld(content, maps.get('hoffender')!, 4);
    const events = applyIntent(born, { type: 'createHero', raceId: 'zasarizian', classId: 'shaman', bonus }, content, maps.get('hoffender')!);
    expect(born.bindZone).toBe('zasar');
    expect(events.find((event) => event.type === 'zone')).toMatchObject({ zoneId: 'zasar' });
    expect(born.learned.length).toBeGreaterThan(0);
    expect(born.factions.zasariz).toBe(1);
    expect(getPlayer(born).sprite).toBe('body_zasarizian_m');
    expect(getPlayer(born).scale).toBeGreaterThan(1);
    expect(content.mobs.vaelen.named).toBe(true);
    expect(content.mobs.vaelen.rare).toBe(true);
    expect(content.mobs.vaelen.level).toBe(50);
    expect(content.dialogue.vel.start.text).toMatch(/older than the gods/);
    expect(content.dialogue.brann.start.text).not.toMatch(/not open/);
    const scale = Object.values(content.items).filter((item) => item.armorType === 'scale');
    expect(scale.length).toBeGreaterThanOrEqual(20);
    const forge = content.merchant.vendors.find((vendor) => vendor.npcId === 'skarn');
    expect(forge?.races).toEqual(['zasarizian']);
    expect(forge?.stock.length).toBe(scale.length);
  });

  it('lands Vescara crossings beside the door that leads back', () => {
    const tileGap = (door: { toX?: number; toY?: number }, other: { x: number; y: number }) => {
      const tx = Math.floor((door.toX ?? 0) / 16);
      const ty = Math.floor((door.toY ?? 0) / 16);
      return Math.max(Math.abs(tx - Math.floor(other.x / 16)), Math.abs(ty - Math.floor(other.y / 16)));
    };
    const pairs = [
      ['sunder_landing', 'dread_march'],
      ['dread_march', 'morzul'],
      ['scalebreak', 'sunder_landing'],
      ['eldenmoor', 'sunder_landing'],
      ['saltmere', 'sunder_landing'],
    ] as const;
    for (const [from, to] of pairs) {
      const outbound = maps.get(from)!.spawns.find((door) => door.kind === 'door' && door.toZone === to);
      const inbound = maps.get(to)!.spawns.find((door) => door.kind === 'door' && door.toZone === from);
      expect(outbound, `${from} -> ${to}`).toBeTruthy();
      expect(inbound, `${to} -> ${from}`).toBeTruthy();
      expect(tileGap(outbound!, inbound!), `${from} arrives beside ${to}`).toBeLessThanOrEqual(15);
      expect(tileGap(inbound!, outbound!), `${to} arrives beside ${from}`).toBeLessThanOrEqual(15);
    }
    const dread = maps.get('dread_march')!;
    const dreadNorth = dread.spawns.find((door) => door.kind === 'door' && door.toZone === 'sunder_landing')!;
    const dreadSouth = dread.spawns.find((door) => door.kind === 'door' && door.toZone === 'morzul')!;
    expect(Math.floor(dreadNorth.y / 16)).toBeLessThan(20);
    expect(Math.floor(dreadSouth.y / 16)).toBeGreaterThan(230);
    const morzulNorth = maps.get('morzul')!.spawns.find((door) => door.kind === 'door' && door.toZone === 'dread_march')!;
    expect(Math.floor(morzulNorth.y / 16)).toBeLessThan(20);
    const marchSign = dread.spawns.find((sign) => sign.kind === 'sign' && sign.name === 'The Dread March');
    expect(marchSign?.text).toMatch(/North returns to Sunder Landing/);
    expect(marchSign?.text).toMatch(/South is Morzul/);
    const harborSign = maps.get('sunder_landing')!.spawns.find((sign) => sign.kind === 'sign' && sign.name === 'Sunder Landing');
    expect(harborSign?.text).toMatch(/southwest pier is the ferry to Eldenmoor/);
    expect(harborSign?.text).toMatch(/South is the north end of the Dread March/);
    const silk = JSON.parse(readFileSync(join(process.cwd(), 'src', 'content', 'placeholder-rooms.json'), 'utf8')) as { building: string }[];
    expect(silk.some((room) => room.building === 'Morzul Silk Store')).toBe(true);
    expect(silk.some((room) => room.building === 'Morzul Silk store')).toBe(false);
  });

  it('keeps every sea coast curved, walked, and tied to its docks', () => {
    const coasts = ['hoffender', 'thornhaven', 'valdoria', 'eldenmoor', 'canipure', 'saltmere', 'sunder_landing'];
    const water = new Set([7, 8]);
    const skip = new Set([4, 5, 9, 23, 28, 29, 45, 53, 54, 62, 63, 65, 142, 143]);
    const shoreTile = (id: number) => (id >= 219 && id <= 233) || (id >= 235 && id <= 249);
    for (const zone of coasts) {
      const map = maps.get(zone)!;
      const sea = new Uint8Array(map.width * map.height);
      const queue: number[] = [];
      const pushSea = (x: number, y: number) => {
        if (x < 0 || y < 0 || x >= map.width || y >= map.height) return;
        const index = y * map.width + x;
        if (sea[index] || !water.has(map.ground[index])) return;
        sea[index] = 1;
        queue.push(x, y);
      };
      for (let x = 0; x < map.width; x++) {
        for (const y of [0, 1, 2, map.height - 1, map.height - 2, map.height - 3]) pushSea(x, y);
      }
      for (let y = 0; y < map.height; y++) {
        for (const x of [0, 1, 2, map.width - 1, map.width - 2, map.width - 3]) pushSea(x, y);
      }
      for (let i = 0; i < queue.length; i += 2) {
        const x = queue[i];
        const y = queue[i + 1];
        pushSea(x + 1, y);
        pushSea(x - 1, y);
        pushSea(x, y + 1);
        pushSea(x, y - 1);
      }
      const seaCount = sea.reduce((sum, cell) => sum + cell, 0);
      expect(seaCount, zone).toBeGreaterThan(200);

      const natural = (x: number, y: number) => {
        if (x <= 1 || y <= 1 || x >= map.width - 2 || y >= map.height - 2) return false;
        const id = map.ground[y * map.width + x];
        if (water.has(id) || skip.has(id)) return false;
        return true;
      };
      const wet = (x: number, y: number) => x >= 0 && y >= 0 && x < map.width && y < map.height && sea[y * map.width + x] === 1;
      let run = 1;
      const note = (length: number) => {
        if (length > run) run = length;
      };
      for (let x = 2; x < map.width - 2; x++) {
        let stretch = 0;
        for (let y = 2; y < map.height - 2; y++) {
          const side = (wet(x - 1, y) || wet(x + 1, y)) && natural(x, y);
          stretch = side ? stretch + 1 : 0;
          note(stretch);
        }
      }
      for (let y = 2; y < map.height - 2; y++) {
        let stretch = 0;
        for (let x = 2; x < map.width - 2; x++) {
          const side = (wet(x, y - 1) || wet(x, y + 1)) && natural(x, y);
          stretch = side ? stretch + 1 : 0;
          note(stretch);
        }
      }
      expect(run, `${zone} straight shore`).toBeLessThanOrEqual(6);

      let edges = 0;
      for (let i = 0; i < map.ground.length; i++) if (shoreTile(map.ground[i])) edges++;
      expect(edges, `${zone} shore transitions`).toBeGreaterThan(24);

      const seenDock = new Uint8Array(map.width * map.height);
      for (let y = 1; y < map.height - 1; y++) {
        for (let x = 1; x < map.width - 1; x++) {
          const start = y * map.width + x;
          if (seenDock[start] || map.ground[start] !== 9) continue;
          const dock: Array<[number, number]> = [[x, y]];
          seenDock[start] = 1;
          let touches = false;
          for (let i = 0; i < dock.length; i++) {
            const [tx, ty] = dock[i];
            for (const [dx, dy] of [[1, 0], [-1, 0], [0, 1], [0, -1]] as const) {
              const nx = tx + dx;
              const ny = ty + dy;
              if (nx < 0 || ny < 0 || nx >= map.width || ny >= map.height) continue;
              if (sea[ny * map.width + nx]) touches = true;
              const index = ny * map.width + nx;
              if (map.ground[index] === 9 && !seenDock[index]) {
                seenDock[index] = 1;
                dock.push([nx, ny]);
              }
            }
          }
          expect(touches, `${zone} dock at ${x},${y}`).toBe(true);
          expect(dock.length, `${zone} dock`).toBeGreaterThan(4);
        }
      }

      for (const spawn of map.spawns) {
        if (spawn.kind !== 'door' && spawn.kind !== 'spawn' && spawn.kind !== 'bind' && spawn.kind !== 'npc') continue;
        const tx = Math.floor(spawn.x / map.tileWidth);
        const ty = Math.floor(spawn.y / map.tileWidth);
        const index = ty * map.width + tx;
        expect(water.has(map.ground[index]), `${zone} ${spawn.kind} ${spawn.name}`).toBe(false);
        expect(map.collision[index], `${zone} ${spawn.name}`).toBe(0);
        expect(bodyBlocked(map, spawn.x, spawn.y, 5, 3, false), `${zone} ${spawn.name} footing`).toBe(false);
      }
    }
  });
});
