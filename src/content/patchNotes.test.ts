import { readFileSync } from 'node:fs';
import { describe, expect, it } from 'vitest';
import {
  formatPatchDate,
  latestPatchNote,
  PATCH_NOTES,
  PATCH_NOTES_VERSION,
  patchNotesAreNewestFirst,
  comparePatchVersions,
  patchVersionsAreUniqueDescending,
} from './patchNotes';

describe('patch notes chronicle', () => {
  it('keeps a newest-first history with unique ids and player-facing bullets', () => {
    expect(PATCH_NOTES.length).toBeGreaterThan(8);
    expect(patchNotesAreNewestFirst()).toBe(true);
    const ids = PATCH_NOTES.map((note) => note.id);
    expect(new Set(ids).size).toBe(ids.length);
    for (const note of PATCH_NOTES) {
      expect(note.id).toMatch(/^[a-z0-9-]+$/);
      expect(note.label.length).toBeGreaterThan(2);
      expect(note.version).toMatch(/^v\d+\.\d+\.\d+$/);
      expect(note.date).toMatch(/^\d{4}-\d{2}-\d{2}$/);
      expect(note.notes.length).toBeGreaterThan(0);
      expect(note.label).not.toMatch(/Update Notes/);
      for (const line of note.notes) {
        expect(line.trim().length).toBeGreaterThan(8);
        expect(line).not.toMatch(/TODO|FIXME|SAVE_VERSION|npm run|Update Notes/i);
      }
    }
  });

  it('gives every entry a unique version in strictly descending order', () => {
    expect(patchVersionsAreUniqueDescending()).toBe(true);
    const versions = PATCH_NOTES.map((note) => note.version);
    expect(new Set(versions).size).toBe(versions.length);
    for (let i = 1; i < versions.length; i += 1) {
      expect(comparePatchVersions(versions[i - 1]!, versions[i]!), `${versions[i - 1]} should be newer than ${versions[i]}`).toBeGreaterThan(0);
    }
    expect(PATCH_NOTES.at(-1)?.version).toBe('v0.1.0');
  });

  it('puts the current update first and matches the package version', () => {
    const pkg = JSON.parse(readFileSync(new URL('../../package.json', import.meta.url), 'utf8')) as { version: string };
    const latest = latestPatchNote();
    expect(latest.id).toBe('wide-portrait-hud-edge');
    expect(latest.label).toBe('Wide Phone HUD');
    expect(PATCH_NOTES.some((note) => note.id === 'responsive-hud-reset')).toBe(true);
    expect(PATCH_NOTES.some((note) => note.id === 'maps-session-reset')).toBe(true);
    expect(PATCH_NOTES.some((note) => note.id === 'interior-camera')).toBe(true);
    expect(PATCH_NOTES.some((note) => note.id === 'class-identity-and-help')).toBe(true);
    expect(PATCH_NOTES.some((note) => note.id === 'balance-and-bridges')).toBe(true);
    expect(PATCH_NOTES.some((note) => note.id === 'loot-and-itemization')).toBe(true);
    expect(PATCH_NOTES.some((note) => note.id === 'walkways-and-doors')).toBe(true);
    expect(PATCH_NOTES.some((note) => note.id === 'town-walkthrough')).toBe(true);
    expect(PATCH_NOTES.some((note) => note.id === 'siege-breaches')).toBe(true);
    expect(PATCH_NOTES.some((note) => note.id === 'phone-hud-clear')).toBe(true);
    expect(PATCH_NOTES.some((note) => note.id === 'rooftop-shortcuts')).toBe(true);
    expect(PATCH_NOTES.some((note) => note.id === 'steady-hands')).toBe(true);
    expect(PATCH_NOTES.some((note) => note.id === 'day-night-gates')).toBe(true);
    expect(PATCH_NOTES.some((note) => note.id === 'patch-notes')).toBe(true);
    expect(PATCH_NOTES_VERSION).toBe(pkg.version);
    expect(latest.version).toBe(`v${pkg.version}`);
    expect(PATCH_NOTES.some((note) => note.id === 'rampart-watch')).toBe(true);
    expect(PATCH_NOTES.some((note) => note.id === 'city-ramparts')).toBe(true);
    expect(PATCH_NOTES.some((note) => note.id === 'walled-cities')).toBe(true);
    expect(PATCH_NOTES.some((note) => note.id === 'maps-atlas')).toBe(true);
    expect(PATCH_NOTES.some((note) => note.id === 'hoffender-m1')).toBe(true);
    expect(PATCH_NOTES.at(-1)?.id).toBe('hoffender-m1');
  });

  it('formats dates for the notes screen', () => {
    expect(formatPatchDate('2026-12-24')).toBe('Dec 24, 2026');
    expect(formatPatchDate('2026-10-30')).toBe('Oct 30, 2026');
    expect(formatPatchDate('not-a-date')).toBe('not-a-date');
  });
});
