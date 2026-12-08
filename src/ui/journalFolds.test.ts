import { describe, expect, it } from 'vitest';
import { defaultJournalFolds, parseJournalFolds, serializeJournalFolds } from './journalFolds';

describe('quest journal sections', () => {
  it('opens active quests and keeps completed quests minimized', () => {
    expect(defaultJournalFolds()).toEqual({ active: true, done: false });
    expect(parseJournalFolds(null)).toEqual({ active: true, done: false });
    expect(parseJournalFolds('')).toEqual({ active: true, done: false });
    expect(parseJournalFolds('not json')).toEqual({ active: true, done: false });
    expect(parseJournalFolds('{"active":"no","done":1}')).toEqual({ active: true, done: false });
  });

  it('remembers a saved collapse state', () => {
    const stored = serializeJournalFolds({ active: false, done: true });
    expect(parseJournalFolds(stored)).toEqual({ active: false, done: true });
    expect(parseJournalFolds('{"active":false,"done":false,"extra":true}')).toEqual({ active: false, done: false });
  });
});
