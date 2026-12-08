import { readdirSync, readFileSync } from 'node:fs';
import { join } from 'node:path';
import { describe, expect, it } from 'vitest';

/** Phrases that were notes to the developer and must not show up as player-facing copy. */
const LEAKED = [
  /quests first/i,
  /active quests first/i,
  /stay tucked/i,
  /tucked until you open/i,
  /note to the developer/i,
  /build instruction/i,
  /for the owner/i,
  /TODO:/,
  /FIXME/,
];

function uiSources(): string[] {
  const root = join(process.cwd(), 'src', 'ui');
  return readdirSync(root)
    .filter((name) => name.endsWith('.ts') && !name.endsWith('.test.ts'))
    .map((name) => join(root, name));
}

describe('player-facing copy', () => {
  it('does not leave developer notes in the journal or any other sheet', () => {
    const hits: string[] = [];
    for (const file of uiSources()) {
      const text = readFileSync(file, 'utf8');
      for (const pattern of LEAKED) {
        if (pattern.test(text)) hits.push(`${file} matches ${pattern}`);
      }
    }
    expect(hits).toEqual([]);
  });
});
