import { readFileSync, statSync } from 'node:fs';
import { describe, expect, it } from 'vitest';
import { AUDIO_DEFAULTS, AUDIO_KEY, MUTE_KEY, loadAudioPrefs, saveAudioPrefs } from './audioSettings';
import { closeLoop, trimSilence } from './loopAudio';
import { regionFor } from './regions';

describe('audio prefs stay on the device', () => {
  it('keeps an older mute flag and fills in default volumes', () => {
    const store = new Map<string, string>([[MUTE_KEY, '1'], ['aldmoor-roster', '{"slots":[]}']]);
    const prefs = loadAudioPrefs((key) => store.get(key) ?? null);
    expect(prefs.muted).toBe(true);
    expect(prefs.master).toBe(AUDIO_DEFAULTS.master);
    expect(prefs.sfx).toBe(AUDIO_DEFAULTS.sfx);
    expect(prefs.ambience).toBe(AUDIO_DEFAULTS.ambience);
    expect(store.get('aldmoor-roster')).toBe('{"slots":[]}');
  });

  it('round-trips volumes without touching a character save', () => {
    const store = new Map<string, string>([['aldmoor-roster', '{"version":1}']]);
    saveAudioPrefs((key, value) => store.set(key, value), { muted: false, master: 0.4, sfx: 0, ambience: 1 });
    const prefs = loadAudioPrefs((key) => store.get(key) ?? null);
    expect(prefs).toEqual({ muted: false, master: 0.4, sfx: 0, ambience: 1 });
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
    expect(partial.muted).toBe(false);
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

describe('shipped audio', () => {
  const sfx = ['hit', 'hurt', 'miss', 'coin', 'level', 'aggro', 'death', 'ui', 'cast', 'snare', 'step', 'step2', 'door'];
  const beds = ['town', 'wilds', 'dungeon', 'sea'];

  it('is compressed AAC and stays small', () => {
    let total = 0;
    for (const name of [...sfx.map((file) => `public/audio/sfx/${file}.m4a`), ...beds.map((file) => `public/audio/ambience/${file}.m4a`)]) {
      const size = statSync(name).size;
      const header = readFileSync(name).subarray(4, 8).toString('ascii');
      expect(header, name).toBe('ftyp');
      expect(size, name).toBeGreaterThan(400);
      total += size;
    }
    expect(total).toBeLessThan(350_000);
  });
});
