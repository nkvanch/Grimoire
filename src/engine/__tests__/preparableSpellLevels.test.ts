// The spell levels a class can prepare.
import { makeEmptyEntity, DEFAULT_RULES } from '../defaults';
import { acquireClass } from '../leveling';
import { highestPreparableLevel } from '../levelingSpells';
import { recomputeDerived } from '../pipeline';
import { ALL_CHAR_CLASSES_CATALOG } from '../../content/classes';
import { asClassId, type Entity } from '../types';

const levels = (...classes: [string, number][]): Entity => {
  const e = makeEmptyEntity('i');
  return {
    ...e,
    identity: {
      ...e.identity,
      level: classes.reduce((n, c) => n + c[1], 0),
      classId: classes[0][0],
      classes: classes.map(([id, level]) => ({ classId: asClassId(id), subclassId: null, level })),
    },
  };
};

describe('the spell levels a class can prepare', () => {
  it('are those of the class, not of the slots several classes add up to', () => {
    expect(highestPreparableLevel(levels(['wizard', 9], ['cleric', 1]), 'cleric', ALL_CHAR_CLASSES_CATALOG)).toBe(1);
  });
  it('go by the slots for a class whose table is only in its progression', () => {
    const cls = ALL_CHAR_CLASSES_CATALOG.find(c => c.id === 'cleric_2024')!;
    const e = recomputeDerived(acquireClass(makeEmptyEntity('c'), cls, DEFAULT_RULES), DEFAULT_RULES);
    expect(highestPreparableLevel(e, 'cleric_2024', ALL_CHAR_CLASSES_CATALOG)).toBe(1);
  });
});
