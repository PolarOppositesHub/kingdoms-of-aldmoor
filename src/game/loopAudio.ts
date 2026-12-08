/** Sample helpers shared by the audio bus. Pure, so tests can run without Web Audio. */

export function trimSilence(data: Float32Array, threshold = 0.001): Float32Array {
  let start = 0;
  let end = data.length;
  while (start < end && Math.abs(data[start]) < threshold) start += 1;
  while (end > start && Math.abs(data[end - 1]) < threshold) end -= 1;
  if (end <= start) return new Float32Array([0]);
  return data.slice(start, end);
}

/**
 * Pull the end of a decoded loop onto its first sample so AAC padding and
 * encoder delay do not click when the buffer repeats.
 */
export function closeLoop(samples: Float32Array, fade: number): Float32Array {
  if (samples.length < 2) return samples.slice();
  const span = Math.max(1, Math.min(fade, samples.length - 1));
  const out = samples.slice();
  const first = out[0] ?? 0;
  for (let i = 0; i < span; i++) {
    const k = span === 1 ? 1 : i / (span - 1);
    const w = 0.5 - 0.5 * Math.cos(Math.PI * k);
    const at = out.length - span + i;
    out[at] = (out[at] ?? 0) * (1 - w) + first * w;
  }
  out[out.length - 1] = first;
  return out;
}
