import { describe, expect, it } from 'vitest';
import { bugFileError, bugReportRecord, BUG_BYTE_LIMIT, BUG_FILE_LIMIT, type BugContext } from './bugReport';

const context: BugContext = {
  description: 'The gate guard never spoke when I walked up.',
  zoneId: 'hoffender',
  x: 10,
  y: 20,
  gm: 'off',
  character: 'Reallycooldude',
  level: 2,
  race: 'Human',
  classes: 'Magician',
  abilities: '1 Shard, 2 empty, 3 empty, 4 empty, 5 empty',
  orientation: 'landscape',
  screen: '844x390',
  dpr: '2',
  layoutLocked: 'yes',
  layout: 'phone-landscape',
  easyMode: 'off',
  autoAttack: 'on',
  target: 'young wolf',
  pet: 'no',
};

describe('bug report fields', () => {
  it('keeps the old fields and adds the setup the report needs', () => {
    const record = bugReportRecord(context);
    expect(record.description).toMatch(/gate guard/);
    expect(record.build).toBeTruthy();
    expect(record.zone).toBe('hoffender');
    expect(record.coordinates).toBe('10,20');
    expect(record.gm).toBe('off');
    expect(record.character).toBe('Reallycooldude');
    expect(record.level).toBe('2');
    expect(record.race).toBe('Human');
    expect(record.classes).toBe('Magician');
    expect(record.abilities).toMatch(/Shard/);
    expect(record.orientation).toBe('landscape');
    expect(record.screen).toBe('844x390');
    expect(record.dpr).toBe('2');
    expect(record.layoutLocked).toBe('yes');
    expect(record.layout).toBe('phone-landscape');
    expect(record.easyMode).toBe('off');
    expect(record.autoAttack).toBe('on');
    expect(record.target).toBe('young wolf');
    expect(record.pet).toBe('no');
    expect(record).not.toHaveProperty('password');
    expect(record).not.toHaveProperty('email');
    expect(JSON.stringify(record).toLowerCase()).not.toMatch(/password/);
  });

  it('rejects too many or too large attachments', () => {
    expect(bugFileError([])).toBeNull();
    expect(bugFileError(Array.from({ length: BUG_FILE_LIMIT }, () => ({ size: 10 })))).toBeNull();
    expect(bugFileError(Array.from({ length: BUG_FILE_LIMIT + 1 }, () => ({ size: 10 })))).toMatch(/4/);
    expect(bugFileError([{ size: BUG_BYTE_LIMIT + 1 }])).toMatch(/8 MB/);
  });
});
