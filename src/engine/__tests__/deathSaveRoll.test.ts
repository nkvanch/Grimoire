// Audit 2026-12-08, finding 18: the death save step and the concentration DC were worked out in sheet components. They are engine
// functions now, so these rules are tested here and every screen uses the same ones.
import { makeEmptyEntity, DEFAULT_RULES } from '../defaults';
import { recomputeDerived } from '../pipeline';
import { rollDeathSave } from '../combatDamage';
import { concentrationSaveDc } from '../concentration';
import type { Entity } from '../types';

const dying = (successes = 0, failures = 0, hp = 0): Entity => {
  const e = makeEmptyEntity('ds');
  return recomputeDerived(
    {
      ...e,
      resources: {
        ...e.resources,
        hp: { current: hp, maximum: 12, temp: 0 },
        deathSaves: { successes, failures, stable: successes >= 3 },
      },
    },
    DEFAULT_RULES,
  );
};
const saves = (e: Entity) => e.resources.deathSaves;

describe('rollDeathSave', () => {
  it('a natural 20 brings the character back with 1 HP and both counters cleared', () => {
    const e = rollDeathSave(dying(1, 2), 20, DEFAULT_RULES);
    expect(e.resources.hp.current).toBe(1);
    expect(saves(e)).toMatchObject({ successes: 0, failures: 0 });
  });
  it('a natural 1 counts as two failures', () => {
    expect(saves(rollDeathSave(dying(), 1, DEFAULT_RULES)).failures).toBe(2);
    expect(saves(rollDeathSave(dying(0, 2), 1, DEFAULT_RULES)).failures).toBe(3);
  });
  it('10 or more is a success, and the third leaves the character stable at 0 HP', () => {
    const e = rollDeathSave(dying(2, 1), 10, DEFAULT_RULES);
    expect(saves(e)).toMatchObject({ successes: 3, failures: 1, stable: true });
    expect(e.resources.hp.current).toBe(0);
  });
  it('9 or less is a failure', () => {
    expect(saves(rollDeathSave(dying(1, 0), 9, DEFAULT_RULES))).toMatchObject({ successes: 1, failures: 1 });
  });
  it('does nothing once the character is stable, dead or above 0 HP, a natural 20 included', () => {
    for (const e of [dying(3, 0), dying(0, 3), dying(0, 0, 5)]) {
      expect(rollDeathSave(e, 20, DEFAULT_RULES)).toBe(e);
      expect(rollDeathSave(e, 5, DEFAULT_RULES)).toBe(e);
    }
  });
});

it('the concentration save DC is half the damage, at least 10; the 2024 rules stop it at 30', () => {
  expect(concentrationSaveDc(5)).toBe(10);
  expect(concentrationSaveDc(25)).toBe(12);
  expect(concentrationSaveDc(80)).toBe(40);
  expect(concentrationSaveDc(80, 'dnd5e-2024')).toBe(30);
});
