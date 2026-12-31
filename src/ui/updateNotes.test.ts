import { describe, expect, it } from 'vitest';
import { latestPatchNote, PATCH_NOTES } from '../content/patchNotes';
import { updateNoteMarkup, updateNotesMarkup } from './updateNotes';

describe('patch notes markup', () => {
  it('paints the latest update open and older updates collapsed, newest first', () => {
    const html = updateNotesMarkup(PATCH_NOTES);
    const ids = [...html.matchAll(/data-note="([^"]+)"/g)].map((match) => match[1]);
    expect(ids).toEqual(PATCH_NOTES.map((note) => note.id));
    expect(html).toContain('class="notes-entry is-latest"');
    expect(html).toContain('Past updates');
    expect(html.indexOf('Patch Notes')).toBeLessThan(html.indexOf('Rampart Watch'));
    expect(html.indexOf('Rampart Watch')).toBeLessThan(html.indexOf('Hoffender Enlarged'));
    const latest = updateNoteMarkup(PATCH_NOTES[0]!, true);
    const older = updateNoteMarkup(PATCH_NOTES[1]!, false);
    expect(latest).toContain('aria-expanded="true"');
    expect(latest).not.toContain(' hidden');
    expect(latest).toContain('Latest');
    expect(older).toContain('aria-expanded="false"');
    expect(older).toContain(' hidden');
    expect(html).toContain(`${latestPatchNote().version} · Dec 31, 2026`);
    expect(html.indexOf('Loot and Itemization')).toBeLessThan(html.indexOf('Walkways and Doors'));
    expect(html.indexOf('Walkways and Doors')).toBeLessThan(html.indexOf('Town Doors and HUD'));
    expect(html.indexOf('Town Doors and HUD')).toBeLessThan(html.indexOf('Siege Breaches'));
    expect(html.indexOf('Siege Breaches')).toBeLessThan(html.indexOf('Clear Phone HUD'));
    expect(html.indexOf('Clear Phone HUD')).toBeLessThan(html.indexOf('Rooftop Shortcuts'));
    expect(html.indexOf('Rooftop Shortcuts')).toBeLessThan(html.indexOf('Steady Hands'));
    expect(html.indexOf('Steady Hands')).toBeLessThan(html.indexOf('Day, Night, and City Gates'));
    expect(html.indexOf('Day, Night, and City Gates')).toBeLessThan(html.indexOf('Patch Notes'));
    expect(html).toContain('v0.1.0 · Oct 30, 2026');
  });

  it('escapes note text before it reaches the page', () => {
    const html = updateNoteMarkup(
      {
        id: 'escape-check',
        label: 'A <B> & C',
        version: 'v0.1.0',
        date: '2026-12-24',
        notes: ['Watch the "gate" & the <wall>.'],
      },
      true,
    );
    expect(html).toContain('A &lt;B&gt; &amp; C');
    expect(html).toContain('Watch the &quot;gate&quot; &amp; the &lt;wall&gt;.');
    expect(html).not.toContain('<B>');
  });
});
