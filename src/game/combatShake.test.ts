import { describe, expect, it } from 'vitest';
import { playerCombatShake } from './combatShake';

describe('player combat shake', () => {
  it('shakes only when the player crits a foe', () => {
    expect(playerCombatShake({ type: 'damage', crit: true, sourceId: 'player', targetId: 'mob_1' }, 'player')).toBe(true);
    expect(playerCombatShake({ type: 'damage', crit: false, sourceId: 'player', targetId: 'mob_1' }, 'player')).toBe(false);
    expect(playerCombatShake({ type: 'damage', crit: true, sourceId: 'mob_guard', targetId: 'mob_1' }, 'player')).toBe(false);
    expect(playerCombatShake({ type: 'damage', crit: true, sourceId: 'mob_archer', targetId: 'mob_wolf' }, 'player')).toBe(false);
    expect(playerCombatShake({ type: 'damage', crit: true, sourceId: 'player', targetId: 'player' }, 'player')).toBe(false);
    expect(playerCombatShake({ type: 'miss', sourceId: 'player', targetId: 'mob_1' }, 'player')).toBe(false);
  });
});
