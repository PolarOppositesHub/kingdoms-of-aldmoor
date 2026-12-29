import { readFileSync, statSync } from 'node:fs';
import { describe, expect, it } from 'vitest';
import { readdirSync } from 'node:fs';
import { AUDIO_DEFAULTS, AUDIO_KEY, MUTE_KEY, loadAudioPrefs, saveAudioPrefs } from './audioSettings';
import { closeLoop, trimSilence } from './loopAudio';
import { regionFor } from './regions';
import { atmosphereFor, hearthGain, shoreGain } from './ambience';
import { coastDistance } from '../sim/swim';
import { COMBAT_HOLD_MS, combatLatch, dungeonScore, musicSlot, townSide } from './townMusic';

describe('audio prefs stay on the device', () => {
  it('keeps an older mute flag and fills in default volumes', () => {
    const store = new Map<string, string>([[MUTE_KEY, '1'], ['aldmoor-roster', '{"slots":[]}']]);
    const prefs = loadAudioPrefs((key) => store.get(key) ?? null);
    expect(prefs.muted).toBe(true);
    expect(prefs.master).toBe(AUDIO_DEFAULTS.master);
    expect(prefs.sfx).toBe(AUDIO_DEFAULTS.sfx);
    expect(prefs.ambience).toBe(AUDIO_DEFAULTS.ambience);
    expect(prefs.music).toBe(AUDIO_DEFAULTS.music);
    expect(store.get('aldmoor-roster')).toBe('{"slots":[]}');
  });

  it('round-trips volumes without touching a character save', () => {
    const store = new Map<string, string>([['aldmoor-roster', '{"version":1}']]);
    saveAudioPrefs((key, value) => store.set(key, value), { muted: false, master: 0.4, sfx: 0, ambience: 1, music: 0.2 });
    const prefs = loadAudioPrefs((key) => store.get(key) ?? null);
    expect(prefs).toEqual({ muted: false, master: 0.4, sfx: 0, ambience: 1, music: 0.2 });
    expect(store.get(MUTE_KEY)).toBe('0');
    expect(store.get('aldmoor-roster')).toBe('{"version":1}');
    const saved = JSON.parse(store.get(AUDIO_KEY) ?? '{}') as Record<string, unknown>;
    expect(saved.muted).toBeUndefined();
  });

  it('ignores a broken or partial volume blob', () => {
    expect(loadAudioPrefs(() => '{').master).toBe(AUDIO_DEFAULTS.master);
    const partial = loadAudioPrefs((key) => (key === AUDIO_KEY ? '{"master":0.25,"sfx":"loud","ambience":4}' : null));
    expect(partial.master).toBe(0.25);
    expect(partial.sfx).toBe(AUDIO_DEFAULTS.sfx);
    expect(partial.ambience).toBe(1);
    expect(partial.music).toBe(AUDIO_DEFAULTS.music);
    expect(partial.muted).toBe(false);
    const older = loadAudioPrefs((key) => (key === AUDIO_KEY ? '{"master":0.5,"sfx":0.5,"ambience":0.4}' : null));
    expect(older.music).toBe(0.5);
    expect(older.ambience).toBe(0.4);
  });
});

describe('region beds', () => {
  it('splits towns, wilds, dungeons, and the sea', () => {
    expect(regionFor('hoffender', true)).toBe('town');
    expect(regionFor('hoffender', false)).toBe('wilds');
    expect(regionFor('frostfang', true)).toBe('town');
    expect(regionFor('frostfang', false)).toBe('wilds');
    expect(regionFor('inn', true)).toBe('town');
    expect(regionFor('room_hoffender_1', false)).toBe('town');
    expect(regionFor('room_saltmere_1', false)).toBe('town');
    expect(regionFor('salt_shop', true)).toBe('town');
    expect(regionFor('sunder_shop', true)).toBe('town');
    expect(regionFor('saltmere', true)).toBe('town');
    expect(regionFor('saltmere', false)).toBe('sea');
    expect(regionFor('sunder_landing', true)).toBe('town');
    expect(regionFor('sunder_landing', false)).toBe('sea');
    for (const zone of ['barrow', 'blackice1', 'blackice2', 'blackice3', 'deeproad', 'kharn_delve']) {
      expect(regionFor(zone, true)).toBe('dungeon');
      expect(regionFor(zone, false)).toBe('dungeon');
    }
  });
});

describe('loop joints', () => {
  it('trims encoder silence and joins the loop ends', () => {
    const raw = new Float32Array(80);
    raw[0] = 0;
    raw[1] = 0;
    raw[79] = 0;
    for (let i = 2; i < 79; i++) raw[i] = Math.sin(i / 3);
    const trimmed = trimSilence(raw, 0.001);
    expect(trimmed.length).toBe(77);
    const loop = closeLoop(trimmed, 8);
    expect(loop[0]).toBeCloseTo(loop[loop.length - 1] ?? 0, 5);
  });
});

describe('town and wilderness scores', () => {
  const evilPlaces = [
    'badlands',
    'dark_lands',
    'dread_march',
    'gloomreach',
    'grok_berserker',
    'grok_shaman',
    'grok_shop',
    'grok_warrior',
    'grokthul',
    'grokthul_peaks',
    'ill_cleric',
    'ill_enchanter',
    'ill_quarter_rogue',
    'ill_quarter_warrior',
    'ill_rogue',
    'ill_shop',
    'ill_warrior',
    'ill_wizard',
    'illindral',
    'morzul',
    'morzul_shop',
    'room_badlands_1',
    'room_badlands_2',
    'room_badlands_3',
    'room_dark_lands_1',
    'room_gloomreach_1',
    'room_grokthul_1',
    'room_grokthul_2',
    'room_grokthul_3',
    'room_grokthul_4',
    'room_illindral_1',
    'room_morzul_1',
    'room_morzul_2',
    'room_zasar_1',
    'rot_berserker',
    'rot_rogue',
    'rot_shaman',
    'rot_shop',
    'rot_warrior',
    'scalebreak',
    'zas_berserk',
    'zas_cleric',
    'zas_shaman',
    'zas_shop',
    'zas_warden',
    'zas_warrior',
    'zasar',
  ];

  it('gives good home cities Village Consort and evil home cities The Old Tower Inn', () => {
    for (const zone of ['hoffender', 'thornhaven', 'brightforge', 'eldenmoor', 'canipure', 'bramblebrook']) {
      expect(townSide(zone), zone).toBe('good');
      expect(musicSlot('town', zone, false)).toBe('town-good');
    }
    for (const zone of ['illindral', 'gloomreach', 'grokthul', 'zasar']) {
      expect(townSide(zone), zone).toBe('evil');
      expect(musicSlot('town', zone, false)).toBe('town-evil');
    }
  });

  it('keeps neutral ports and Kharn on Village Consort, and inns with their city', () => {
    for (const zone of ['sunder_landing', 'sunder_shop', 'room_sunder_landing_1', 'saltmere', 'salt_shop', 'kharn_dolum', 'room_kharn_dolum_1', 'elden_inn', 'inn', 'mead']) {
      expect(townSide(zone), zone).toBe('good');
    }
    expect(townSide('ill_shop')).toBe('evil');
    expect(townSide('room_illindral_1')).toBe('evil');
    expect(townSide('rot_shop')).toBe('evil');
    expect(musicSlot('wilds', 'illindral', false)).toBe('wilds');
    expect(musicSlot('dungeon', 'deeproad', false)).toBe('dungeon-drums');
    expect(musicSlot('sea', 'saltmere', false)).toBeNull();
    expect(musicSlot('town', 'hoffender', true)).toBe('combat');
    expect(musicSlot('wilds', 'frostfang', true)).toBe('combat');
  });

  it('maps every shipped place, including rooms', () => {
    const zones = readdirSync('src/assets/zones')
      .filter((file) => file.endsWith('.tmj'))
      .map((file) => file.replace(/\.tmj$/, ''));
    zones.push('hoffender');
    expect(zones.filter((zone) => townSide(zone) === 'evil').sort()).toEqual(evilPlaces);
  });

  it('holds combat music for a few seconds after the fight', () => {
    const started = combatLatch(true, false, 0, 1000);
    expect(started).toEqual({ latched: true, holdUntil: 0 });
    const holding = combatLatch(false, true, 0, 2000);
    expect(holding.latched).toBe(true);
    expect(holding.holdUntil).toBe(2000 + COMBAT_HOLD_MS);
    expect(combatLatch(false, true, holding.holdUntil, holding.holdUntil - 1).latched).toBe(true);
    expect(combatLatch(true, true, holding.holdUntil, holding.holdUntil - 1)).toEqual({ latched: true, holdUntil: 0 });
    expect(combatLatch(false, true, holding.holdUntil, holding.holdUntil).latched).toBe(false);
  });
});

describe('dungeon scores', () => {
  it('matches mines, crypts, the Black Ice floors, and keeps neighbors apart', () => {
    expect(dungeonScore('deeproad')).toBe('dungeon-drums');
    expect(dungeonScore('kharn_delve')).toBe('dungeon-drums');
    expect(dungeonScore('barrow')).toBe('dungeon-dark');
    expect(dungeonScore('blackice1')).toBe('dungeon-ossuary');
    expect(dungeonScore('blackice2')).toBe('dungeon-temple');
    expect(dungeonScore('blackice3')).toBe('dungeon-catacombs');
    expect(dungeonScore('blackice1')).not.toBe(dungeonScore('blackice2'));
    expect(dungeonScore('blackice2')).not.toBe(dungeonScore('blackice3'));
    expect(musicSlot('dungeon', 'barrow', true)).toBe('combat');
  });
});

describe('ambience placement', () => {
  it('uses the square outdoors, the hearth indoors, and the shore only near the sea', () => {
    const town = atmosphereFor({ region: 'town', zoneId: 'hoffender', outdoor: true, shoreTiles: 2, firePx: 30 });
    expect(town.place).toBe('town-square');
    expect(town.sea).toBe('sea-gentle');
    expect(town.fireLevel).toBe(1);
    const inland = atmosphereFor({ region: 'wilds', zoneId: 'hoffender', outdoor: true, shoreTiles: 80, firePx: null });
    expect(inland.place).toBe('wilds-forest');
    expect(inland.sea).toBeNull();
    const coast = atmosphereFor({ region: 'wilds', zoneId: 'thornhaven', outdoor: true, shoreTiles: 3, firePx: null });
    expect(coast.sea).toBe('sea-surf');
    expect(coast.place).toBe('wilds-open');
    const inn = atmosphereFor({ region: 'town', zoneId: 'inn', outdoor: false, shoreTiles: 32767, firePx: null });
    expect(inn.place).toBeNull();
    expect(inn.fireLevel).toBeGreaterThan(0.5);
    expect(atmosphereFor({ region: 'dungeon', zoneId: 'blackice1', outdoor: true, shoreTiles: 32767, firePx: null }).place).toBe('dungeon-cave');
    expect(atmosphereFor({ region: 'dungeon', zoneId: 'barrow', outdoor: false, shoreTiles: 32767, firePx: null }).place).toBe('dungeon-grotto');
    expect(atmosphereFor({ region: 'dungeon', zoneId: 'blackice2', outdoor: true, shoreTiles: 32767, firePx: null }).place).not.toBe('dungeon-cave');
  });

  it('fades the sea and the hearth with distance', () => {
    expect(shoreGain(0)).toBe(1);
    expect(shoreGain(100)).toBe(0);
    expect(shoreGain(32767)).toBe(0);
    expect(hearthGain(10, false)).toBe(1);
    expect(hearthGain(400, false)).toBe(0);
    expect(hearthGain(null, true)).toBeGreaterThan(0);
    expect(hearthGain(null, false)).toBe(0);
    const ground = new Uint16Array(64);
    const collision = new Uint8Array(64);
    ground[3 * 8 + 3] = 7;
    expect(coastDistance({ width: 8, height: 8, collision, ground })[0]).toBe(32767);
    ground[0] = 7;
    const coast = coastDistance({ width: 8, height: 8, collision, ground });
    expect(coast[0]).toBe(0);
    expect(coast[3]).toBeLessThan(8);
  });
});

describe('shipped audio', () => {
  const sfx = ['hit', 'hurt', 'miss', 'coin', 'level', 'aggro', 'death', 'ui', 'cast', 'snare', 'step', 'step2', 'door', 'loot', 'chime', 'burst'];
  const beds = ['town-square', 'wilds-forest', 'wilds-open', 'dungeon-cave', 'dungeon-grotto', 'sea-gentle', 'sea-surf', 'fire'];
  const scores = ['town-good', 'town-evil', 'wilds', 'combat', 'dungeon-drums', 'dungeon-dark', 'dungeon-ossuary', 'dungeon-temple', 'dungeon-catacombs'];

  it('is compressed AAC and stays small', () => {
    let total = 0;
    for (const name of sfx.map((file) => `public/audio/sfx/${file}.m4a`)) {
      const size = statSync(name).size;
      const header = readFileSync(name).subarray(4, 8).toString('ascii');
      expect(header, name).toBe('ftyp');
      expect(size, name).toBeGreaterThan(400);
      total += size;
    }
    expect(total).toBeLessThan(350_000);
    let ambience = 0;
    for (const name of beds) {
      const file = `public/audio/ambience/${name}.m4a`;
      const size = statSync(file).size;
      const header = readFileSync(file).subarray(4, 8).toString('ascii');
      expect(header, file).toBe('ftyp');
      expect(size, file).toBeGreaterThan(8_000);
      ambience += size;
    }
    expect(ambience).toBeLessThan(8_000_000);
    let music = 0;
    for (const name of scores) {
      const file = `public/audio/music/${name}.m4a`;
      const size = statSync(file).size;
      const header = readFileSync(file).subarray(4, 8).toString('ascii');
      expect(header, file).toBe('ftyp');
      expect(size, file).toBeGreaterThan(20_000);
      music += size;
    }
    expect(music).toBeLessThan(28_000_000);
  });
});
