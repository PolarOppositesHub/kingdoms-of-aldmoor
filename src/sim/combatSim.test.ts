import { describe, expect, it } from 'vitest';
import { loadContent } from './content';
import { weaponDps, weaponBand } from './balancePass';
import { pickRegularMob, simulateSoloFight } from './combatSim';
import { SAVE_VERSION } from './save';
import { objectName, rewardPhrase, subject } from './systems';
import { blankActor } from './state';

const content = loadContent();

const CLASSES = ['warrior', 'berserker', 'rogue', 'wizard', 'cleric', 'enchanter', 'druid', 'shaman', 'paladin', 'ranger', 'warden', 'magician'] as const;

describe('v0.4.1 combat scaling', () => {
  it('raises T2–T5 weapon DPS and keeps SAVE_VERSION 3', () => {
    expect(SAVE_VERSION).toBe(3);
    const t5 = ['chase_t5_edge', 'chase_t5_swift', 'chase_t5_hook'].map((id) => content.items[id]!);
    for (const item of t5) {
      expect(weaponBand(item), item.id).toBe(5);
      expect(weaponDps(item), item.id).toBeGreaterThanOrEqual(14);
      expect(weaponDps(item), item.id).toBeLessThanOrEqual(24);
    }
    expect(weaponDps(content.items.chase_t2_edge!)).toBeGreaterThan(3.5);
    expect(content.abilities.frenzy?.mana).toBe(16);
    expect(content.abilities.execution?.mana).toBe(28);
    expect(content.abilities.last_howl?.mana).toBe(31);
    expect(content.abilities.red_line?.mana).toBe(19);
    expect(content.abilities.gut_howl?.mana).toBe(26);
    expect(content.abilities.red_end?.mana).toBe(34);
    expect(content.abilities.creeping_rot?.verb).toBe('rot');
    expect(content.abilities.red_end!.cooldownMs).toBeLessThanOrEqual(6000);
    const redAvg = content.abilities.red_end!.damage.n * (content.abilities.red_end!.damage.sides + 1) / 2 + content.abilities.red_end!.damage.bonus;
    const shardAvg = content.abilities.shardbolt!.damage.n * (content.abilities.shardbolt!.damage.sides + 1) / 2 + content.abilities.shardbolt!.damage.bonus;
    expect(redAvg / (content.abilities.red_end!.cooldownMs / 1000)).toBeGreaterThan(shardAvg / (content.abilities.shardbolt!.cooldownMs / 1000));
    expect(content.abilities.shardbolt!.level).toBe(1);
  });

  it('trims regular mobs above 15 and leaves named health alone', () => {
    const knight = content.mobs.shadow_knight!;
    expect(knight.named).toBeFalsy();
    expect(knight.hp).toBeLessThan(1056);
    expect(knight.hp).toBeGreaterThan(560);
    const named = Object.values(content.mobs).find((mob) => mob.named && mob.level >= 46);
    expect(named?.hp ?? 0).toBeGreaterThan(2000);
  });

  it('lets a geared solo hero finish same-level regular fights in the early, mid, and high bands', () => {
    const bands = [
      { level: 2, max: 35 },
      { level: 18, max: 42 },
      { level: 30, max: 42 },
      { level: 40, max: 42 },
      { level: 50, max: 42 },
    ];
    for (const band of bands) {
      const mob = pickRegularMob(content, band.level);
      const roster = band.level === 2 ? (['warrior', 'rogue', 'wizard', 'berserker'] as const) : CLASSES;
      for (const classId of roster) {
        const fight = simulateSoloFight(content, classId, band.level, mob, 11, 45);
        expect(fight.won, `${classId} lv${band.level} vs ${mob.id} t=${fight.seconds.toFixed(1)} hp=${fight.playerHp} mob=${fight.mobHp} oom=${fight.oom}`).toBe(true);
        expect(fight.oom, `${classId} lv${band.level} oom`).toBe(false);
        expect(fight.seconds, `${classId} lv${band.level} ttk`).toBeGreaterThanOrEqual(1);
        expect(fight.seconds, `${classId} lv${band.level} ttk`).toBeLessThanOrEqual(band.max);
        const retry = simulateSoloFight(content, classId, band.level, mob, 19, 45);
        expect(retry.won, `${classId} lv${band.level} seed19 vs ${mob.id} t=${retry.seconds.toFixed(1)} oom=${retry.oom}`).toBe(true);
      }
    }
  }, 120000);

  it('keeps geared solo win rates high across mid and late seeds', () => {
    const seeds = [3, 7, 11, 19, 23, 29, 31];
    for (const level of [18, 30, 40, 50]) {
      const mob = pickRegularMob(content, level);
      for (const classId of CLASSES) {
        let wins = 0;
        for (const seed of seeds) {
          const fight = simulateSoloFight(content, classId, level, mob, seed, 45);
          if (fight.won) wins += 1;
        }
        expect(wins / seeds.length, `${classId} lv${level} win rate`).toBeGreaterThanOrEqual(5 / 7);
      }
    }
  }, 120000);
});

describe('combat copy', () => {
  it('does not double The on titled foes and skips a on plural kit', () => {
    const cantor = blankActor({ id: 'c', kind: 'mob', defId: 'pale_cantor', name: 'The Pale Cantor', sprite: 'cultist', x: 0, y: 0 });
    expect(objectName(cantor)).toBe('the Pale Cantor');
    expect(subject(cantor)).toBe('the Pale Cantor');
    expect(rewardPhrase('ridge gloves')).toBe('ridge gloves');
    expect(rewardPhrase('wolf pelt')).toBe('a wolf pelt');
  });
});
