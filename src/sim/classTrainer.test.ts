import { describe, expect, it } from 'vitest';
import { activeClassIds, classTrainerIds, trainerRefusal } from './classTrainer';
import { loadContent } from './content';

const content = loadContent();

describe('class trainers', () => {
  it('lets a cleric talk only to the cleric trainer', () => {
    const cleric = content.npcs.kelda ?? Object.values(content.npcs).find((npc) => npc.title === 'cleric trainer');
    const warrior = Object.values(content.npcs).find((npc) => npc.title === 'warrior trainer');
    expect(cleric).toBeTruthy();
    expect(warrior).toBeTruthy();
    expect(classTrainerIds(content, cleric!)).toEqual(['cleric']);
    expect(trainerRefusal(content, cleric!, ['cleric'])).toBeNull();
    expect(trainerRefusal(content, warrior!, ['cleric'])).toMatch(/trains Warriors only/);
    expect(trainerRefusal(content, { id: 'henge', name: 'Henge', title: 'provisioner' }, ['cleric'])).toBeNull();
  });

  it('follows every class on the hero, including an optional list from an older multi-class save', () => {
    expect(activeClassIds({ classId: 'cleric' })).toEqual(['cleric']);
    expect(activeClassIds({ classId: 'cleric', classes: ['cleric', 'wizard'] })).toEqual(['cleric', 'wizard']);
    const warrior = Object.values(content.npcs).find((npc) => npc.title === 'warrior trainer')!;
    expect(trainerRefusal(content, warrior, activeClassIds({ classId: 'wizard', classes: ['wizard', 'warrior'] }))).toBeNull();
  });

  it('treats a mercenary who sells one class of drills as that class trainer', () => {
    const bog = content.npcs.bog;
    expect(bog?.title).toBe('mercenary trainer');
    expect(classTrainerIds(content, bog!)).toEqual(['warrior']);
    expect(trainerRefusal(content, bog!, ['warrior'])).toBeNull();
    expect(trainerRefusal(content, bog!, ['rogue'])).toMatch(/Warriors only/);
  });
});
