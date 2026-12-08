import { closeLoop, trimSilence } from './loopAudio';
import { AUDIO_DEFAULTS, loadAudioPrefs, saveAudioPrefs, type AudioPrefs } from './audioSettings';
import type { RegionId } from './regions';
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
  | 'door';

const SFX: SoundName[] = ['hit', 'hurt', 'miss', 'coin', 'level', 'aggro', 'death', 'ui', 'cast', 'snare', 'step', 'step2', 'door'];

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
};

export interface AudioBus {
  unlock(): void;
  toggleMute(): boolean;
  readonly muted: boolean;
  readonly prefs: AudioPrefs;
  setVolume(bus: 'master' | 'sfx' | 'ambience' | 'music', value: number): void;
  play(name: SoundName): void;
  setAmbience(region: RegionId | null): void;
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
  let synthGain: GainNode | null = null;
  let prefs = loadAudioPrefs(storageRead);
  const samples = new Map<SoundName, AudioBuffer>();
  const beds = new Map<RegionId, AudioBuffer>();
  let loadingSfx = false;
  let voices = 0;
  let wanted: RegionId | null = null;
  const inflight = new Set<RegionId>();
  let loopSource: AudioBufferSourceNode | null = null;
  let loopGain: GainNode | null = null;
  let loopRegion: RegionId | null = null;
  const musicBuffers = new Map<MusicSlot, AudioBuffer>();
  const musicInflight = new Set<MusicSlot>();
  let musicSource: AudioBufferSourceNode | null = null;
  let musicTrackGain: GainNode | null = null;
  let musicSlotNow: MusicSlot | null = null;
  let placeRegion: RegionId | null = null;
  let placeZone = '';
  let combatLatched = false;
  let combatHoldUntil = 0;
  const synthNodes: AudioNode[] = [];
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

  function prepareBed(audio: AudioContext, decoded: AudioBuffer): AudioBuffer {
    const data = trimSilence(decoded.getChannelData(0), 0.0008);
    const fade = Math.floor(decoded.sampleRate * 0.04);
    const looped = closeLoop(data, fade);
    const buffer = audio.createBuffer(1, looped.length, decoded.sampleRate);
    buffer.getChannelData(0).set(looped);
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

  function stopSynth(seconds: number): void {
    const audio = context();
    if (audio && synthGain) synthGain.gain.setTargetAtTime(0.0001, audio.currentTime, Math.max(0.03, seconds / 3));
    const nodes = synthNodes.splice(0);
    const audioCtx = ctx;
    if (!audioCtx) return;
    window.setTimeout(() => {
      for (const node of nodes) {
        if (node instanceof OscillatorNode || node instanceof AudioBufferSourceNode) {
          try {
            node.stop();
          } catch {
            /* already stopped */
          }
        }
        node.disconnect();
      }
    }, seconds * 1000 + 40);
  }

  function stopLoop(seconds: number): void {
    const audio = context();
    const source = loopSource;
    const gain = loopGain;
    loopSource = null;
    loopGain = null;
    loopRegion = null;
    if (!audio || !source || !gain) return;
    gain.gain.setTargetAtTime(0.0001, audio.currentTime, Math.max(0.03, seconds / 3));
    source.stop(audio.currentTime + seconds + 0.05);
  }

  function startSynth(region: RegionId): void {
    const audio = context();
    if (!audio || !ambienceGain) return;
    stopSynth(0.2);
    stopLoop(0.25);
    synthGain = audio.createGain();
    synthGain.gain.setValueAtTime(0.0001, audio.currentTime);
    synthGain.gain.exponentialRampToValueAtTime(1, audio.currentTime + 0.6);
    synthGain.connect(ambienceGain);
    loopRegion = region;
    const add = (freq: number, type: OscillatorType, gain: number) => {
      const osc = audio.createOscillator();
      const amp = audio.createGain();
      osc.type = type;
      osc.frequency.value = freq;
      amp.gain.value = gain;
      osc.connect(amp);
      amp.connect(synthGain!);
      osc.start();
      synthNodes.push(osc, amp);
    };
    if (region === 'town') {
      add(130.81, 'triangle', 0.05);
      add(164.81, 'triangle', 0.035);
      add(196, 'square', 0.012);
    } else if (region === 'wilds') {
      add(110, 'triangle', 0.04);
      add(164.81, 'sine', 0.025);
      add(220, 'triangle', 0.015);
    } else if (region === 'dungeon') {
      add(73.42, 'sawtooth', 0.02);
      add(77.78, 'triangle', 0.025);
      add(110, 'sine', 0.015);
    } else {
      add(98, 'sine', 0.04);
      add(146.83, 'triangle', 0.028);
      add(196, 'sine', 0.014);
    }
    const length = Math.floor(audio.sampleRate * 1.5);
    const buffer = audio.createBuffer(1, length, audio.sampleRate);
    const data = buffer.getChannelData(0);
    for (let i = 0; i < length; i++) data[i] = (Math.random() * 2 - 1) * (0.6 + 0.4 * Math.sin((i / length) * Math.PI * 2));
    const src = audio.createBufferSource();
    src.buffer = buffer;
    src.loop = true;
    const filter = audio.createBiquadFilter();
    filter.type = 'lowpass';
    filter.frequency.value = region === 'sea' ? 500 : region === 'dungeon' ? 280 : 640;
    const amp = audio.createGain();
    amp.gain.value = region === 'town' ? 0.03 : 0.05;
    src.connect(filter);
    filter.connect(amp);
    amp.connect(synthGain);
    src.start();
    synthNodes.push(src, filter, amp);
  }

  function startLoop(region: RegionId, buffer: AudioBuffer): void {
    const audio = context();
    if (!audio || !ambienceGain) return;
    if (loopSource && loopRegion === region && !synthNodes.length) return;
    stopSynth(0.35);
    stopLoop(0.35);
    const gain = audio.createGain();
    gain.gain.setValueAtTime(0.0001, audio.currentTime);
    gain.gain.exponentialRampToValueAtTime(0.62, audio.currentTime + 0.7);
    const src = audio.createBufferSource();
    src.buffer = buffer;
    src.loop = true;
    src.connect(gain);
    gain.connect(ambienceGain);
    src.start();
    loopSource = src;
    loopGain = gain;
    loopRegion = region;
  }

  function beginAmbience(region: RegionId): void {
    const audio = context();
    if (!audio) return;
    const cached = beds.get(region);
    if (cached) {
      startLoop(region, cached);
      return;
    }
    if (!loopSource && synthNodes.length === 0) startSynth(region);
    if (inflight.has(region)) return;
    inflight.add(region);
    void fetch(fileUrl('ambience', region))
      .then((res) => {
        if (!res.ok) throw new Error(String(res.status));
        return res.arrayBuffer();
      })
      .then((raw) => audio.decodeAudioData(raw))
      .then((decoded) => {
        const prepared = prepareBed(audio, decoded);
        beds.set(region, prepared);
        if (wanted !== region) return;
        startLoop(region, prepared);
      })
      .catch(() => {
        if (wanted === region && synthNodes.length === 0) startSynth(region);
      })
      .finally(() => {
        inflight.delete(region);
      });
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
    if (wanted) beginAmbience(wanted);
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
    setAmbience(region) {
      const sameBed = region !== null && region === wanted && (inflight.has(region) || (loopSource !== null && loopRegion === region));
      if (region === wanted && (!ctx || sameBed)) return;
      wanted = region;
      if (!region) {
        stopLoop(0.4);
        stopSynth(0.4);
        return;
      }
      if (!ctx) return;
      beginAmbience(region);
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
