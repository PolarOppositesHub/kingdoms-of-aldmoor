/**
 * Original audio for Kingdoms of Aldmoor.
 *
 * Every buffer in this file is synthesized here. Nothing is sampled from
 * another recording, game, or library. The WAVs are thrown away after ffmpeg
 * encodes them to mono AAC (.m4a) so the shipped files stay small.
 *
 * License: original work for this project. Commercial use inside the app is
 * allowed by the project owners. No third-party audio license applies.
 *
 *   node tools/build-audio.mjs
 */
import { spawnSync } from 'node:child_process';
import { mkdirSync, mkdtempSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';

const SR = 22050;
const ROOT = new URL('..', import.meta.url).pathname;

function mulberry32(seed) {
  let a = seed >>> 0;
  return () => {
    a = (a + 0x6d2b79f5) | 0;
    let t = Math.imul(a ^ (a >>> 15), 1 | a);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

function secondsOf(samples) {
  return samples.length / SR;
}

function make(seconds) {
  return new Float32Array(Math.floor(SR * seconds));
}

function wave(type, phase) {
  const p = phase - Math.floor(phase);
  if (type === 'square') return p < 0.5 ? 1 : -1;
  if (type === 'triangle') return p < 0.5 ? 4 * p - 1 : 3 - 4 * p;
  if (type === 'saw') return p * 2 - 1;
  return Math.sin(2 * Math.PI * p);
}

/** Frequency that completes an integer number of cycles across this buffer. */
function fit(freq, samples) {
  const seconds = secondsOf(samples);
  return Math.max(1, Math.round(freq * seconds) / seconds);
}

function addOsc(into, freq, type, gain, tremCycles = 0) {
  const f = fit(freq, into);
  for (let i = 0; i < into.length; i++) {
    const trem = tremCycles ? 0.84 + 0.16 * Math.sin((2 * Math.PI * tremCycles * i) / into.length) : 1;
    into[i] += wave(type, f * (i / SR)) * gain * trem;
  }
}

function addNote(into, start, dur, freq, type, gain) {
  const attack = Math.min(0.02, dur * 0.2);
  const release = Math.min(0.09, dur * 0.35);
  const a0 = Math.max(0, Math.floor(start * SR));
  const a1 = Math.min(into.length, Math.floor((start + dur) * SR));
  for (let i = a0; i < a1; i++) {
    const t = (i - a0) / SR;
    let env = 1;
    if (t < attack) env = t / attack;
    else if (t > dur - release) env = Math.max(0, (dur - t) / release);
    into[i] += wave(type, freq * (i / SR)) * env * gain;
  }
}

function lowpass(samples, cutoff) {
  const dt = 1 / SR;
  const a = dt / (1 / (2 * Math.PI * cutoff) + dt);
  let y1 = 0;
  let y2 = 0;
  const out = new Float32Array(samples.length);
  for (let i = 0; i < samples.length; i++) {
    y1 += a * (samples[i] - y1);
    y2 += a * (y1 - y2);
    out[i] = y2;
  }
  return out;
}

function highpass(samples, cutoff) {
  const dt = 1 / SR;
  const rc = 1 / (2 * Math.PI * cutoff);
  const a = rc / (rc + dt);
  let prevX = 0;
  let prevY = 0;
  const out = new Float32Array(samples.length);
  for (let i = 0; i < samples.length; i++) {
    const y = a * (prevY + samples[i] - prevX);
    prevX = samples[i];
    prevY = y;
    out[i] = y;
  }
  return out;
}

/** Noise whose first and last samples meet, so a loop does not click. */
function loopedNoise(seconds, rand) {
  const n = Math.floor(SR * seconds);
  const fade = Math.floor(SR * 0.2);
  const raw = new Float32Array(n + fade);
  for (let i = 0; i < raw.length; i++) raw[i] = rand() * 2 - 1;
  const out = raw.slice(0, n);
  for (let i = 0; i < fade; i++) {
    const k = i / fade;
    out[i] = raw[i] * k + raw[n + i] * (1 - k);
  }
  return out;
}

function noiseBurst(seconds, rand) {
  const out = make(seconds);
  for (let i = 0; i < out.length; i++) out[i] = rand() * 2 - 1;
  return out;
}

function decay(samples, rate) {
  const out = new Float32Array(samples.length);
  for (let i = 0; i < samples.length; i++) out[i] = samples[i] * Math.exp((-rate * i) / SR);
  return out;
}

function mix(into, from, gain = 1) {
  const n = Math.min(into.length, from.length);
  for (let i = 0; i < n; i++) into[i] += from[i] * gain;
}

function softClip(samples, drive) {
  const out = new Float32Array(samples.length);
  for (let i = 0; i < samples.length; i++) out[i] = Math.tanh(samples[i] * drive);
  return out;
}

function crush(samples, bits) {
  const steps = 2 ** bits;
  const out = new Float32Array(samples.length);
  for (let i = 0; i < samples.length; i++) {
    const x = Math.max(-1, Math.min(1, samples[i]));
    out[i] = Math.round((x * 0.5 + 0.5) * (steps - 1)) / (steps - 1) * 2 - 1;
  }
  return out;
}

function normalize(samples, peak) {
  let max = 0;
  for (let i = 0; i < samples.length; i++) max = Math.max(max, Math.abs(samples[i]));
  if (max < 1e-5) return samples;
  const gain = peak / max;
  const out = new Float32Array(samples.length);
  for (let i = 0; i < samples.length; i++) out[i] = samples[i] * gain;
  return out;
}

function envShape(seconds, attack, release) {
  const out = make(seconds);
  const n = out.length;
  const a = Math.floor(SR * attack);
  const r = Math.floor(SR * release);
  for (let i = 0; i < n; i++) {
    let e = 1;
    if (i < a) e = i / Math.max(1, a);
    if (i > n - r) e = Math.max(0, (n - i) / Math.max(1, r));
    out[i] = e;
  }
  return out;
}

function applyEnv(samples, attack, release) {
  const env = envShape(secondsOf(samples), attack, release);
  const out = new Float32Array(samples.length);
  for (let i = 0; i < samples.length; i++) out[i] = samples[i] * env[i];
  return out;
}

function finishSfx(samples, bits = 12) {
  return normalize(crush(softClip(samples, 1.35), bits), 0.89);
}

function finishBed(samples) {
  const faded = applyEnv(samples, 0.02, 0.02);
  return normalize(crush(softClip(lowpass(faded, 4800), 1.15), 12), 0.72);
}

function hit() {
  const rand = mulberry32(0x1a11);
  const out = make(0.16);
  mix(out, decay(lowpass(noiseBurst(0.16, rand), 1400), 28), 0.85);
  mix(out, decay(renderOsc(0.16, 78, 'sine'), 16), 0.7);
  mix(out, decay(renderOsc(0.1, 168, 'square'), 36), 0.28);
  mix(out, decay(renderOsc(0.14, 340, 'square'), 22), 0.12);
  return finishSfx(out);
}

function hurt() {
  const rand = mulberry32(0x1a12);
  const out = make(0.2);
  let phase = 0;
  for (let i = 0; i < out.length; i++) {
    const t = i / SR;
    const f = 210 * Math.pow(0.35, t / 0.2);
    phase += f / SR;
    out[i] += wave('saw', phase) * Math.exp(-t * 7) * 0.45;
  }
  mix(out, decay(lowpass(noiseBurst(0.2, rand), 900), 10), 0.35);
  return finishSfx(out);
}

function miss() {
  const rand = mulberry32(0x1a13);
  const out = make(0.08);
  mix(out, decay(highpass(noiseBurst(0.08, rand), 900), 22), 0.7);
  return finishSfx(out, 13);
}

function coin() {
  const out = make(0.34);
  addNote(out, 0.0, 0.16, 880, 'square', 0.35);
  addNote(out, 0.0, 0.16, 1320, 'triangle', 0.18);
  addNote(out, 0.09, 0.2, 1174, 'square', 0.32);
  addNote(out, 0.09, 0.2, 1760, 'triangle', 0.14);
  const rand = mulberry32(0x1a14);
  mix(out, decay(highpass(noiseBurst(0.05, rand), 2000), 40), 0.15);
  return finishSfx(out, 13);
}

function level() {
  const out = make(0.86);
  const notes = [523.25, 659.25, 783.99, 1046.5];
  notes.forEach((freq, index) => {
    const t = index * 0.14;
    addNote(out, t, 0.28, freq, 'square', 0.28);
    addNote(out, t, 0.32, freq / 2, 'triangle', 0.22);
    addNote(out, t, 0.22, freq * 2, 'triangle', 0.06);
  });
  return finishSfx(out, 13);
}

function aggro() {
  const rand = mulberry32(0x1a15);
  const out = make(0.24);
  mix(out, decay(lowpass(noiseBurst(0.24, rand), 420), 6), 0.8);
  mix(out, decay(renderOsc(0.24, 70, 'saw'), 5), 0.4);
  return finishSfx(out);
}

function death() {
  const rand = mulberry32(0x1a16);
  const out = make(0.78);
  let phase = 0;
  for (let i = 0; i < out.length; i++) {
    const t = i / SR;
    const f = 246 * Math.pow(0.22, t / 0.78);
    phase += f / SR;
    out[i] += wave('triangle', phase) * Math.exp(-t * 2.2) * 0.55;
    out[i] += wave('square', phase * 0.5) * Math.exp(-t * 2.6) * 0.18;
  }
  mix(out, decay(lowpass(noiseBurst(0.78, rand), 500), 3.2), 0.4);
  return finishSfx(out);
}

function ui() {
  const rand = mulberry32(0x1a17);
  const out = make(0.045);
  mix(out, decay(renderOsc(0.045, 740, 'square'), 55), 0.45);
  mix(out, decay(highpass(noiseBurst(0.02, rand), 1500), 80), 0.35);
  return finishSfx(out, 13);
}

function cast() {
  const rand = mulberry32(0x1a18);
  const out = make(0.4);
  let phase = 0;
  for (let i = 0; i < out.length; i++) {
    const t = i / SR;
    const f = 420 * Math.pow(3.2, t / 0.4);
    phase += f / SR;
    const env = Math.sin(Math.PI * Math.min(1, t / 0.4)) * Math.exp(-t * 1.5);
    out[i] += wave('sine', phase) * env * 0.35;
    out[i] += wave('square', phase * 0.5) * env * 0.12;
  }
  const spark = highpass(noiseBurst(0.4, rand), 1800);
  for (let i = 0; i < out.length; i++) out[i] += spark[i] * Math.exp((-4 * i) / SR) * 0.18;
  return finishSfx(out, 13);
}

function snare() {
  const rand = mulberry32(0x1a19);
  const out = make(0.28);
  for (let i = 0; i < out.length; i++) {
    const t = i / SR;
    const f = 520 * Math.pow(0.4, t / 0.28);
    out[i] += wave('triangle', f * t) * Math.exp(-t * 6) * 0.4;
  }
  mix(out, decay(highpass(noiseBurst(0.18, rand), 1200), 12), 0.35);
  return finishSfx(out);
}

function step(seed, body) {
  const rand = mulberry32(seed);
  const out = make(0.09);
  mix(out, decay(lowpass(noiseBurst(0.09, rand), body), 26), 0.9);
  mix(out, decay(renderOsc(0.06, body / 4, 'sine'), 30), 0.35);
  return finishSfx(out);
}

function door() {
  const rand = mulberry32(0x1a1d);
  const out = make(0.46);
  const creak = noiseBurst(0.46, rand);
  let y = 0;
  for (let i = 0; i < out.length; i++) {
    const t = i / SR;
    const cutoff = 280 + 520 * Math.sin(Math.PI * Math.min(1, t / 0.32));
    const dt = 1 / SR;
    const a = dt / (1 / (2 * Math.PI * cutoff) + dt);
    y += a * (creak[i] - y);
    const env = t < 0.3 ? Math.sin((Math.PI * t) / 0.3) : Math.exp(-(t - 0.3) * 8);
    out[i] += y * env * 0.85;
  }
  const thud = decay(renderOsc(0.2, 72, 'sine'), 14);
  for (let i = 0; i < thud.length; i++) {
    const at = Math.floor(0.26 * SR) + i;
    if (at < out.length) out[at] += thud[i] * 0.7;
  }
  return finishSfx(out);
}

function renderOsc(seconds, freq, type) {
  const out = make(seconds);
  for (let i = 0; i < out.length; i++) out[i] = wave(type, freq * (i / SR));
  return out;
}

function town() {
  const rand = mulberry32(0x7101);
  const out = make(8);
  addOsc(out, 65.41, 'square', 0.16, 1);
  addOsc(out, 130.81, 'triangle', 0.1, 1);
  addOsc(out, 164.81, 'triangle', 0.08, 2);
  addOsc(out, 196.0, 'triangle', 0.07, 1);
  addOsc(out, 261.63, 'sine', 0.04, 2);
  const melody = [
    [0.45, 523.25],
    [0.95, 659.25],
    [1.45, 783.99],
    [1.95, 659.25],
    [2.5, 440],
    [3.0, 523.25],
    [3.5, 659.25],
    [4.05, 587.33],
    [4.6, 349.23],
    [5.1, 440],
    [5.6, 523.25],
    [6.1, 440],
    [6.55, 392],
    [7.0, 493.88],
  ];
  for (const [time, freq] of melody) addNote(out, time, 0.42, freq, 'square', 0.07);
  mix(out, lowpass(loopedNoise(8, rand), 500), 0.045);
  return finishBed(out);
}

function wilds() {
  const rand = mulberry32(0x7102);
  const out = make(8);
  addOsc(out, 55, 'triangle', 0.14, 1);
  addOsc(out, 110, 'sine', 0.1, 1);
  addOsc(out, 164.81, 'triangle', 0.06, 2);
  addOsc(out, 220, 'sine', 0.035, 1);
  addNote(out, 1.2, 0.7, 659.25, 'triangle', 0.06);
  addNote(out, 3.4, 0.8, 523.25, 'triangle', 0.05);
  addNote(out, 5.8, 0.7, 440, 'sine', 0.05);
  const wind = lowpass(loopedNoise(8, rand), 700);
  for (let i = 0; i < out.length; i++) {
    const gust = 0.55 + 0.45 * Math.sin((2 * Math.PI * i) / out.length);
    out[i] += wind[i] * 0.2 * gust;
  }
  return finishBed(out);
}

function dungeon() {
  const rand = mulberry32(0x7103);
  const out = make(8);
  addOsc(out, 51.91, 'triangle', 0.16, 1);
  addOsc(out, 73.42, 'saw', 0.05, 1);
  addOsc(out, 77.78, 'sine', 0.08, 2);
  addOsc(out, 103.83, 'triangle', 0.05, 1);
  mix(out, lowpass(loopedNoise(8, rand), 280), 0.08);
  const dripAt = [0.7, 2.15, 3.05, 4.8, 6.4, 7.15];
  dripAt.forEach((time, index) => {
    const drop = decay(highpass(noiseBurst(0.12, mulberry32(0x7200 + index)), 1400), 30);
    const tone = decay(renderOsc(0.12, 900 + index * 70, 'sine'), 24);
    const at = Math.floor(time * SR);
    for (let i = 0; i < drop.length && at + i < out.length; i++) out[at + i] += drop[i] * 0.16 + tone[i] * 0.05;
  });
  return finishBed(out);
}

function sea() {
  const rand = mulberry32(0x7104);
  const out = make(8);
  addOsc(out, 98, 'sine', 0.1, 1);
  addOsc(out, 146.83, 'triangle', 0.08, 1);
  addOsc(out, 196, 'sine', 0.05, 2);
  const surf = lowpass(loopedNoise(8, rand), 550);
  for (let i = 0; i < out.length; i++) {
    const t = i / out.length;
    const swell = 0.35 + 0.65 * (0.5 - 0.5 * Math.cos(2 * Math.PI * t));
    const chop = 0.75 + 0.25 * Math.sin(4 * Math.PI * t);
    out[i] += surf[i] * 0.28 * swell * chop;
  }
  addNote(out, 2.2, 1.1, 392, 'sine', 0.04);
  addNote(out, 5.4, 1.1, 329.63, 'triangle', 0.04);
  return finishBed(out);
}

function wavBytes(samples) {
  const n = samples.length;
  const buf = Buffer.alloc(44 + n * 2);
  buf.write('RIFF', 0);
  buf.writeUInt32LE(36 + n * 2, 4);
  buf.write('WAVE', 8);
  buf.write('fmt ', 12);
  buf.writeUInt32LE(16, 16);
  buf.writeUInt16LE(1, 20);
  buf.writeUInt16LE(1, 22);
  buf.writeUInt32LE(SR, 24);
  buf.writeUInt32LE(SR * 2, 28);
  buf.writeUInt16LE(2, 32);
  buf.writeUInt16LE(16, 34);
  buf.write('data', 36);
  buf.writeUInt32LE(n * 2, 40);
  for (let i = 0; i < n; i++) {
    const s = Math.max(-1, Math.min(1, samples[i]));
    buf.writeInt16LE((s < 0 ? s * 32768 : s * 32767) | 0, 44 + i * 2);
  }
  return buf;
}

function encode(samples, outPath, bitrate) {
  const dir = mkdtempSync(join(tmpdir(), 'aldmoor-audio-'));
  const wavPath = join(dir, 'in.wav');
  writeFileSync(wavPath, wavBytes(samples));
  const result = spawnSync(
    'ffmpeg',
    ['-y', '-loglevel', 'error', '-i', wavPath, '-c:a', 'aac', '-b:a', bitrate, '-ar', String(SR), '-ac', '1', '-movflags', '+faststart', outPath],
    { stdio: 'inherit' },
  );
  rmSync(dir, { recursive: true, force: true });
  if (result.status !== 0) throw new Error(`ffmpeg failed for ${outPath}`);
}

const sfxDir = join(ROOT, 'public/audio/sfx');
const bedDir = join(ROOT, 'public/audio/ambience');
mkdirSync(sfxDir, { recursive: true });
mkdirSync(bedDir, { recursive: true });

const sfx = {
  hit: hit(),
  hurt: hurt(),
  miss: miss(),
  coin: coin(),
  level: level(),
  aggro: aggro(),
  death: death(),
  ui: ui(),
  cast: cast(),
  snare: snare(),
  step: step(0x1a1a, 380),
  step2: step(0x1a1b, 260),
  door: door(),
};

for (const [name, samples] of Object.entries(sfx)) encode(samples, join(sfxDir, `${name}.m4a`), '48k');

const beds = { town: town(), wilds: wilds(), dungeon: dungeon(), sea: sea() };
for (const [name, samples] of Object.entries(beds)) encode(samples, join(bedDir, `${name}.m4a`), '32k');

console.log('wrote original AAC effects and ambience');
