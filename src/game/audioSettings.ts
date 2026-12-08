/** Device audio prefs. These are not part of a character save. */

export const MUTE_KEY = 'aldmoor-muted';
export const AUDIO_KEY = 'aldmoor-audio';

export const AUDIO_DEFAULTS = {
  master: 0.8,
  sfx: 0.85,
  ambience: 0.6,
  music: 0.5,
} as const;

export interface AudioPrefs {
  muted: boolean;
  master: number;
  sfx: number;
  ambience: number;
  music: number;
}

export function clampUnit(value: unknown, fallback: number): number {
  const n = typeof value === 'number' ? value : typeof value === 'string' ? Number(value) : Number.NaN;
  if (!Number.isFinite(n)) return fallback;
  return Math.min(1, Math.max(0, n));
}

export function loadAudioPrefs(read: (key: string) => string | null): AudioPrefs {
  const prefs: AudioPrefs = {
    muted: read(MUTE_KEY) === '1',
    master: AUDIO_DEFAULTS.master,
    sfx: AUDIO_DEFAULTS.sfx,
    ambience: AUDIO_DEFAULTS.ambience,
    music: AUDIO_DEFAULTS.music,
  };
  const raw = read(AUDIO_KEY);
  if (!raw) return prefs;
  try {
    const parsed = JSON.parse(raw) as Partial<Record<'master' | 'sfx' | 'ambience' | 'music', unknown>>;
    if (!parsed || typeof parsed !== 'object') return prefs;
    prefs.master = clampUnit(parsed.master, prefs.master);
    prefs.sfx = clampUnit(parsed.sfx, prefs.sfx);
    prefs.ambience = clampUnit(parsed.ambience, prefs.ambience);
    prefs.music = clampUnit(parsed.music, prefs.music);
  } catch {
    /* keep defaults; a bad value must not block older settings */
  }
  return prefs;
}

export function saveAudioPrefs(write: (key: string, value: string) => void, prefs: AudioPrefs): void {
  write(MUTE_KEY, prefs.muted ? '1' : '0');
  write(
    AUDIO_KEY,
    JSON.stringify({
      master: clampUnit(prefs.master, AUDIO_DEFAULTS.master),
      sfx: clampUnit(prefs.sfx, AUDIO_DEFAULTS.sfx),
      ambience: clampUnit(prefs.ambience, AUDIO_DEFAULTS.ambience),
      music: clampUnit(prefs.music, AUDIO_DEFAULTS.music),
    }),
  );
}
