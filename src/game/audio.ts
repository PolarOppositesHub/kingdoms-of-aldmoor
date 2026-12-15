import { closeLoop, trimSilence } from './loopAudio';
import { AUDIO_DEFAULTS, loadAudioPrefs, saveAudioPrefs, type AudioPrefs } from './audioSettings';
import type { RegionId } from './regions';
import { AMBIENCE_FILES, type AmbienceBed, type Atmosphere } from './ambience';
import { MUSIC_TRACKS, combatLatch, musicSlot, type MusicSlot } from './townMusic';

export type SoundName =
  | 'hit'
  | 'hurt'
  | 'miss'
  | 'coin'
  | 'level'
  | 'aggro'
  | 'death'
  | 'ui'
  | 'cast'
  | 'snare'
  | 'step'
  | 'step2'
  | 'door'
  | 'burst'
  | 'loot'
  | 'chime';

const SFX: SoundName[] = ['hit', 'hurt', 'miss', 'coin', 'level', 'aggro', 'death', 'ui', 'cast', 'snare', 'step', 'step2', 'door', 'burst', 'loot', 'chime'];

const SAMPLE_GAIN: Record<SoundName, number> = {
  hit: 0.9,
  hurt: 0.75,
  miss: 0.5,
  coin: 0.6,
  level: 0.62,
  aggro: 0.6,
  death: 0.72,
  ui: 0.38,
  cast: 0.58,
  snare: 0.52,
  step: 0.32,
  step2: 0.3,
  door: 0.62,
  burst: 0.55,
  loot: 0.5,
  chime: 0.62,
};

export interface AudioBus {
  unlock(): void;
  toggleMute(): boolean;
  readonly muted: boolean;
  readonly prefs: AudioPrefs;
  setVolume(bus: 'master' | 'sfx' | 'ambience' | 'music', value: number): void;
  play(name: SoundName): void;
  /** Place, shore, and hearth. The same bed keeps playing across zone changes. */
  setAtmosphere(next: Atmosphere): void;
  /** Town, wilds, or silence. The same score keeps playing across zone changes. */
  setPlace(region: RegionId | null, zoneId: string): void;
  /** Fades combat music in on aggro and out a few seconds after the fight. */
  setCombat(fighting: boolean): void;
}

function storageRead(key: string): string | null {
  try {
    return localStorage.getItem(key);
  } catch {
    return null;
  }
}

function storageWrite(key: string, value: string): void {
  try {
    localStorage.setItem(key, value);
  } catch {
    /* private mode */
  }
}

export function createAudio(): AudioBus {
  let ctx: AudioContext | null = null;
  let master: GainNode | null = null;
  let sfxGain: GainNode | null = null;
  let ambienceGain: GainNode | null = null;
  let musicGain: GainNode | null = null;
  let prefs = loadAudioPrefs(storageRead);
  const samples = new Map<SoundName, AudioBuffer>();
  let loadingSfx = false;
  let voices = 0;
  const bedBuffers = new Map<AmbienceBed, AudioBuffer>();
  const bedInflight = new Set<AmbienceBed>();
  type LayerName = 'place' | 'sea' | 'fire';
  const layers: Record<LayerName, { bed: AmbienceBed; source: AudioBufferSourceNode; gain: GainNode } | null> = {
    place: null,
    sea: null,
    fire: null,
  };
  let atmo: Atmosphere = { place: null, placeLevel: 0, sea: null, seaLevel: 0, fireLevel: 0 };
  let atmoKey = '';
  const musicBuffers = new Map<MusicSlot, AudioBuffer>();
  const musicInflight = new Set<MusicSlot>();
  let musicSource: AudioBufferSourceNode | null = null;
  let musicTrackGain: GainNode | null = null;
  let musicSlotNow: MusicSlot | null = null;
  let placeRegion: RegionId | null = null;
  let placeZone = '';
  let combatLatched = false;
  let combatHoldUntil = 0;
  let armed = false;

  function persist(): void {
    saveAudioPrefs(storageWrite, prefs);
  }

  function applyGains(): void {
    if (!ctx || !master || !sfxGain || !ambienceGain || !musicGain) return;
    const now = ctx.currentTime;
    master.gain.setTargetAtTime(prefs.muted ? 0 : prefs.master, now, 0.02);
    sfxGain.gain.setTargetAtTime(prefs.sfx, now, 0.02);
    ambienceGain.gain.setTargetAtTime(prefs.ambience, now, 0.02);
    musicGain.gain.setTargetAtTime(prefs.music, now, 0.02);
  }

  function context(): AudioContext | null {
    if (!ctx) return null;
    if (ctx.state === 'suspended') void ctx.resume();
    return ctx;
  }

  function fileUrl(kind: 'sfx' | 'ambience' | 'music', name: string): string {
    const base = import.meta.env.BASE_URL || './';
    return `${base}audio/${kind}/${name}.m4a`;
  }

  function prepareSfx(audio: AudioContext, decoded: AudioBuffer): AudioBuffer {
    const data = trimSilence(decoded.getChannelData(0), 0.0015);
    const buffer = audio.createBuffer(1, data.length, decoded.sampleRate);
    buffer.getChannelData(0).set(data);
    return buffer;
  }

  function prepareMusic(audio: AudioContext, decoded: AudioBuffer): AudioBuffer {
    const channels = Math.min(2, decoded.numberOfChannels);
    const raw: Float32Array[] = [];
    for (let c = 0; c < channels; c++) raw.push(decoded.getChannelData(c));
    let start = 0;
    let end = raw[0]?.length ?? 0;
    const quiet = (index: number) => raw.every((channel) => Math.abs(channel[index] ?? 0) < 0.0008);
    while (start < end && quiet(start)) start += 1;
    while (end > start && quiet(end - 1)) end -= 1;
    const length = Math.max(2, end - start);
    const fade = Math.floor(decoded.sampleRate * 0.03);
    const buffer = audio.createBuffer(channels, length, decoded.sampleRate);
    for (let c = 0; c < channels; c++) {
      const slice = raw[c]?.slice(start, end) ?? new Float32Array(length);
      const sized = slice.length === length ? slice : new Float32Array(length);
      buffer.getChannelData(c).set(closeLoop(sized, fade));
    }
    return buffer;
  }

  function wantedMusic(): MusicSlot | null {
    return musicSlot(placeRegion, placeZone, combatLatched);
  }

  function retireMusic(source: AudioBufferSourceNode, gain: GainNode, seconds: number): void {
    const audio = ctx;
    if (!audio) return;
    const now = audio.currentTime;
    gain.gain.cancelScheduledValues(now);
    gain.gain.setValueAtTime(Math.max(0.0001, gain.gain.value), now);
    gain.gain.linearRampToValueAtTime(0.0001, now + seconds);
    source.stop(now + seconds + 0.05);
    window.setTimeout(() => {
      source.disconnect();
      gain.disconnect();
    }, seconds * 1000 + 80);
  }

  function stopMusic(seconds: number): void {
    if (musicSource && musicTrackGain) retireMusic(musicSource, musicTrackGain, seconds);
    musicSource = null;
    musicTrackGain = null;
    musicSlotNow = null;
  }

  function musicFade(next: MusicSlot | null): number {
    if (next === 'combat') return 0.9;
    if (musicSlotNow === 'combat') return 1.6;
    return 1.25;
  }

  function startMusic(slot: MusicSlot, buffer: AudioBuffer, fade: number): void {
    const audio = context();
    if (!audio || !musicGain) return;
    if (musicSlotNow === slot && musicSource) return;
    const previousSource = musicSource;
    const previousGain = musicTrackGain;
    const gain = audio.createGain();
    const now = audio.currentTime;
    gain.gain.setValueAtTime(0.0001, now);
    gain.gain.linearRampToValueAtTime(1, now + fade);
    const src = audio.createBufferSource();
    src.buffer = buffer;
    src.loop = true;
    src.connect(gain);
    gain.connect(musicGain);
    src.start();
    musicSource = src;
    musicTrackGain = gain;
    musicSlotNow = slot;
    if (previousSource && previousGain) retireMusic(previousSource, previousGain, fade);
  }

  function followMusic(): void {
    const next = wantedMusic();
    if (next === musicSlotNow && (next === null || musicSource || musicInflight.has(next))) return;
    const fade = musicFade(next);
    if (!next || !MUSIC_TRACKS[next]) {
      stopMusic(fade);
      return;
    }
    const cached = musicBuffers.get(next);
    if (cached) {
      startMusic(next, cached, fade);
      return;
    }
    if (musicInflight.has(next)) return;
    const audio = context();
    if (!audio) return;
    const requested = next;
    const file = MUSIC_TRACKS[requested];
    if (!file) return;
    musicInflight.add(requested);
    void fetch(fileUrl('music', file))
      .then((res) => {
        if (!res.ok) throw new Error(String(res.status));
        return res.arrayBuffer();
      })
      .then((raw) => audio.decodeAudioData(raw))
      .then((decoded) => {
        const prepared = prepareMusic(audio, decoded);
        musicBuffers.set(requested, prepared);
        if (wantedMusic() !== requested) return;
        startMusic(requested, prepared, musicFade(requested));
      })
      .catch(() => {
        /* a missing score stays silent; ambience still plays */
      })
      .finally(() => {
        musicInflight.delete(requested);
      });
  }

  function loadSfx(audio: AudioContext): void {
    if (loadingSfx) return;
    loadingSfx = true;
    for (const name of SFX) {
      void fetch(fileUrl('sfx', name))
        .then((res) => {
          if (!res.ok) throw new Error(String(res.status));
          return res.arrayBuffer();
        })
        .then((raw) => audio.decodeAudioData(raw))
        .then((decoded) => {
          samples.set(name, prepareSfx(audio, decoded));
        })
        .catch(() => {
          /* procedural fallback covers a missing file */
        });
    }
  }

  function tone(freq: number, dur: number, type: OscillatorType, gain: number, slide = 0): void {
    const audio = context();
    if (!audio || !sfxGain || prefs.muted) return;
    const osc = audio.createOscillator();
    const amp = audio.createGain();
    osc.type = type;
    osc.frequency.setValueAtTime(freq, audio.currentTime);
    if (slide) osc.frequency.exponentialRampToValueAtTime(Math.max(40, freq + slide), audio.currentTime + dur);
    amp.gain.setValueAtTime(gain, audio.currentTime);
    amp.gain.exponentialRampToValueAtTime(0.001, audio.currentTime + dur);
    osc.connect(amp);
    amp.connect(sfxGain);
    osc.start();
    osc.stop(audio.currentTime + dur + 0.02);
  }

  function noise(dur: number, gain: number, freq: number): void {
    const audio = context();
    if (!audio || !sfxGain || prefs.muted) return;
    const length = Math.max(1, Math.floor(audio.sampleRate * dur));
    const buffer = audio.createBuffer(1, length, audio.sampleRate);
    const data = buffer.getChannelData(0);
    for (let i = 0; i < length; i++) data[i] = (Math.random() * 2 - 1) * (1 - i / length);
    const src = audio.createBufferSource();
    src.buffer = buffer;
    const filter = audio.createBiquadFilter();
    filter.type = 'lowpass';
    filter.frequency.value = freq;
    const amp = audio.createGain();
    amp.gain.setValueAtTime(gain, audio.currentTime);
    amp.gain.exponentialRampToValueAtTime(0.001, audio.currentTime + dur);
    src.connect(filter);
    filter.connect(amp);
    amp.connect(sfxGain);
    src.start();
  }

  function playSynth(name: SoundName): void {
    if (name === 'hit') {
      noise(0.06, 0.18, 400);
      tone(180, 0.08, 'square', 0.05);
    } else if (name === 'hurt') tone(120, 0.14, 'sawtooth', 0.05, -70);
    else if (name === 'miss') noise(0.04, 0.08, 1800);
    else if (name === 'coin') {
      tone(880, 0.07, 'square', 0.04);
      tone(1320, 0.1, 'square', 0.04);
    } else if (name === 'level') {
      tone(523, 0.1, 'square', 0.05);
      tone(659, 0.12, 'square', 0.05);
      tone(784, 0.16, 'square', 0.05);
    } else if (name === 'aggro') {
      noise(0.12, 0.12, 220);
      tone(90, 0.16, 'sawtooth', 0.04, -30);
    } else if (name === 'death') tone(220, 0.3, 'triangle', 0.06, -160);
    else if (name === 'ui') tone(660, 0.04, 'square', 0.03);
    else if (name === 'cast') tone(740, 0.09, 'sine', 0.05, 420);
    else if (name === 'snare') {
      tone(220, 0.18, 'triangle', 0.05, -80);
      noise(0.12, 0.06, 900);
    } else if (name === 'step' || name === 'step2') noise(0.05, 0.1, name === 'step' ? 320 : 220);
    else if (name === 'door') {
      noise(0.18, 0.1, 700);
      tone(90, 0.16, 'triangle', 0.05, -40);
    } else if (name === 'burst') {
      noise(0.12, 0.16, 500);
      tone(180, 0.1, 'square', 0.04, -80);
    } else if (name === 'loot') {
      tone(520, 0.06, 'square', 0.04);
      tone(780, 0.08, 'square', 0.035);
    } else if (name === 'chime') {
      tone(880, 0.1, 'sine', 0.05);
      tone(1320, 0.16, 'sine', 0.04);
      tone(1760, 0.2, 'sine', 0.03);
    }
  }

  function playSample(name: SoundName, buffer: AudioBuffer): void {
    const audio = context();
    if (!audio || !sfxGain || prefs.muted) return;
    if (voices >= 12 && name !== 'level' && name !== 'death' && name !== 'door') return;
    const src = audio.createBufferSource();
    src.buffer = buffer;
    if (name === 'hit' || name === 'hurt' || name === 'miss' || name === 'step' || name === 'step2' || name === 'aggro') {
      src.playbackRate.value = 0.94 + Math.random() * 0.12;
    }
    const amp = audio.createGain();
    amp.gain.value = SAMPLE_GAIN[name];
    src.connect(amp);
    amp.connect(sfxGain);
    voices += 1;
    src.onended = () => {
      voices = Math.max(0, voices - 1);
    };
    src.start();
  }

  function layerWant(name: 'place' | 'sea' | 'fire'): { bed: AmbienceBed | null; level: number } {
    if (name === 'place') return { bed: atmo.place, level: atmo.placeLevel };
    if (name === 'sea') return { bed: atmo.sea, level: atmo.seaLevel };
    return { bed: atmo.fireLevel > 0.02 ? 'fire' : null, level: atmo.fireLevel };
  }

  function dropLayer(name: 'place' | 'sea' | 'fire', seconds: number): void {
    const current = layers[name];
    layers[name] = null;
    if (!current || !ctx) return;
    const now = ctx.currentTime;
    current.gain.gain.cancelScheduledValues(now);
    current.gain.gain.setValueAtTime(Math.max(0.0001, current.gain.gain.value), now);
    current.gain.gain.linearRampToValueAtTime(0.0001, now + seconds);
    current.source.stop(now + seconds + 0.05);
    window.setTimeout(() => {
      current.source.disconnect();
      current.gain.disconnect();
    }, seconds * 1000 + 80);
  }

  function loadBed(bed: AmbienceBed): void {
    const audio = context();
    if (!audio || bedInflight.has(bed) || bedBuffers.has(bed)) return;
    bedInflight.add(bed);
    void fetch(fileUrl('ambience', AMBIENCE_FILES[bed]))
      .then((res) => {
        if (!res.ok) throw new Error(String(res.status));
        return res.arrayBuffer();
      })
      .then((raw) => audio.decodeAudioData(raw))
      .then((decoded) => {
        bedBuffers.set(bed, prepareMusic(audio, decoded));
        followAtmosphere();
      })
      .catch(() => {
        /* a missing bed stays quiet */
      })
      .finally(() => {
        bedInflight.delete(bed);
      });
  }

  function applyLayer(name: 'place' | 'sea' | 'fire'): void {
    const audio = context();
    if (!audio || !ambienceGain) return;
    const want = layerWant(name);
    const trim = name === 'fire' ? 0.52 : name === 'sea' ? 0.8 : 0.7;
    const current = layers[name];
    if (!want.bed || want.level <= 0.02) {
      if (current) dropLayer(name, 1.15);
      return;
    }
    const level = want.level * trim;
    if (current && current.bed === want.bed) {
      const now = audio.currentTime;
      current.gain.gain.cancelScheduledValues(now);
      current.gain.gain.setValueAtTime(Math.max(0.0001, current.gain.gain.value), now);
      current.gain.gain.linearRampToValueAtTime(level, now + 0.4);
      return;
    }
    const cached = bedBuffers.get(want.bed);
    if (!cached) {
      loadBed(want.bed);
      return;
    }
    const now = audio.currentTime;
    const gain = audio.createGain();
    gain.gain.setValueAtTime(0.0001, now);
    gain.gain.linearRampToValueAtTime(level, now + 1.15);
    const src = audio.createBufferSource();
    src.buffer = cached;
    src.loop = true;
    src.connect(gain);
    gain.connect(ambienceGain);
    src.start();
    if (current) dropLayer(name, 1.15);
    layers[name] = { bed: want.bed, source: src, gain };
  }

  function followAtmosphere(): void {
    applyLayer('place');
    applyLayer('sea');
    applyLayer('fire');
  }

  function unlock(): void {
    if (!ctx) {
      const Ctx = window.AudioContext || (window as unknown as { webkitAudioContext?: typeof AudioContext }).webkitAudioContext;
      if (!Ctx) return;
      ctx = new Ctx();
      master = ctx.createGain();
      sfxGain = ctx.createGain();
      ambienceGain = ctx.createGain();
      musicGain = ctx.createGain();
      master.gain.value = prefs.muted ? 0 : prefs.master;
      sfxGain.gain.value = prefs.sfx;
      ambienceGain.gain.value = prefs.ambience;
      musicGain.gain.value = prefs.music;
      sfxGain.connect(master);
      ambienceGain.connect(master);
      musicGain.connect(master);
      master.connect(ctx.destination);
      const silent = ctx.createBuffer(1, 1, ctx.sampleRate);
      const blip = ctx.createBufferSource();
      blip.buffer = silent;
      blip.connect(master);
      blip.start();
      loadSfx(ctx);
    }
    if (ctx.state === 'suspended') void ctx.resume();
    followAtmosphere();
    followMusic();
  }

  function armGesture(): void {
    if (armed || typeof window === 'undefined') return;
    armed = true;
    const onGesture = () => {
      unlock();
    };
    window.addEventListener('pointerdown', onGesture, true);
    window.addEventListener('touchend', onGesture, true);
    window.addEventListener('keydown', onGesture, true);
  }

  armGesture();

  return {
    unlock,
    toggleMute() {
      prefs = { ...prefs, muted: !prefs.muted };
      applyGains();
      persist();
      return prefs.muted;
    },
    get muted() {
      return prefs.muted;
    },
    get prefs() {
      return { ...prefs };
    },
    setVolume(bus, value) {
      const next = Number(value);
      const fallback =
        bus === 'master' ? AUDIO_DEFAULTS.master : bus === 'sfx' ? AUDIO_DEFAULTS.sfx : bus === 'ambience' ? AUDIO_DEFAULTS.ambience : AUDIO_DEFAULTS.music;
      const clamped = Number.isFinite(next) ? Math.min(1, Math.max(0, next)) : fallback;
      prefs = { ...prefs, [bus]: clamped };
      applyGains();
      persist();
    },
    play(name) {
      if (!ctx || prefs.muted) return;
      const buffer = samples.get(name);
      if (buffer) playSample(name, buffer);
      else playSynth(name);
    },
    setAtmosphere(next) {
      const key = [next.place, next.placeLevel.toFixed(2), next.sea, next.seaLevel.toFixed(2), next.fireLevel.toFixed(2)].join('|');
      if (key === atmoKey) return;
      atmoKey = key;
      atmo = next;
      if (ctx) followAtmosphere();
    },
    setPlace(region, zoneId) {
      if (region === placeRegion && zoneId === placeZone) return;
      placeRegion = region;
      placeZone = zoneId;
      if (ctx) followMusic();
    },
    setCombat(fighting) {
      const next = combatLatch(fighting, combatLatched, combatHoldUntil, performance.now());
      const changed = next.latched !== combatLatched;
      combatLatched = next.latched;
      combatHoldUntil = next.holdUntil;
      if (changed && ctx) followMusic();
    },
  };
}
