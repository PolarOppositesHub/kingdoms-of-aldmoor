/** Which quest-journal sections are open. Kept on the device, not in the character save. */

export const JOURNAL_FOLD_KEY = 'aldmoor-journal-folds';

export type JournalFolds = { active: boolean; done: boolean };

export function defaultJournalFolds(): JournalFolds {
  return { active: true, done: false };
}

export function parseJournalFolds(raw: string | null): JournalFolds {
  const base = defaultJournalFolds();
  if (!raw) return base;
  try {
    const parsed = JSON.parse(raw) as Partial<JournalFolds> | null;
    if (!parsed || typeof parsed !== 'object') return base;
    return {
      active: typeof parsed.active === 'boolean' ? parsed.active : base.active,
      done: typeof parsed.done === 'boolean' ? parsed.done : base.done,
    };
  } catch {
    return base;
  }
}

export function serializeJournalFolds(folds: JournalFolds): string {
  return JSON.stringify({ active: folds.active, done: folds.done });
}
