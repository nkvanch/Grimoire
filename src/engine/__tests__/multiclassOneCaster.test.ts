// A multiclass character with spellcasting from one class follows that class's own slot table, not the shared multiclass table
// (PHB multiclassing: the shared table is for spellcasting from more than one class). Audit 2026-12-08, finding 7.
import { slotsFromCountArray } from '../../content/classes/spellSlotTables';
import { DEFAULT_RULES, makeEmptyEntity } from '../defaults';
import { levelUpClass } from '../leveling';
import { pinnedAt } from '../ruleset/operationRevision';
import { asClassId, type ClassProgression, type Entity } from '../types';

type Counts = Parameters<typeof slotsFromCountArray>[0];
const counts = (...first: number[]): Counts => [...first, 0, 0, 0, 0, 0, 0, 0, 0, 0].slice(0, 9) as Counts;
const character = (classes: [string, number, string?][], slots: Counts, used1 = 0): Entity => {
  const base = makeEmptyEntity('e1');
  const made = slotsFromCountArray(slots);
  return {
    ...base,
    identity: {
      ...base.identity,
      classes: classes.map(([id, level, sub]) => ({ classId: asClassId(id), subclassId: sub ?? null, level })),
      level: classes.reduce((n, c) => n + c[1], 0),
    },
    spellcasting: {
      ability: 'cha',
      slots: { ...made, '1': { ...made['1'], used: used1 } },
      cantrips: [],
      known: [],
      prepared: [],
      concentrating: null,
    },
  } as Entity;
};
const oneLevel = (classId: string, level: number): ClassProgression => ({
  classId,
  entries: [{ level, hpDie: 10, grants: [], choices: [] }],
});
const totals = (e: Entity) => (['1', '2', '3', '4'] as const).map(t => e.spellcasting?.slots[t].total);

describe('spell slots of a multiclass character with one casting class', () => {
  it('a character pinned to level_up 4 keeps the shared table', () => {
    const pinned = pinnedAt(character([['paladin', 5]], counts(4, 2)), 'dnd5e.level_up', 4);
    expect(totals(levelUpClass(pinned, 'fighter', oneLevel('fighter', 1), DEFAULT_RULES))).toEqual([3, 0, 0, 0]);
  });

  it('a Paladin 5 who takes a Fighter level keeps the Paladin table: 4 and 2', () => {
    const e = levelUpClass(character([['paladin', 5]], counts(4, 2)), 'fighter', oneLevel('fighter', 1), DEFAULT_RULES);
    expect(totals(e)).toEqual([4, 2, 0, 0]);
  });

  it('follows the Paladin table as the Paladin levels go up beside the other class', () => {
    const e = levelUpClass(
      character(
        [
          ['paladin', 8],
          ['fighter', 1],
        ],
        counts(4, 3),
      ),
      'paladin',
      oneLevel('paladin', 9),
      DEFAULT_RULES,
    );
    expect(totals(e)).toEqual([4, 3, 2, 0]);
  });

  it('puts right a character saved with the shared table at its next level', () => {
    const e = levelUpClass(
      character(
        [
          ['paladin', 5],
          ['fighter', 1],
        ],
        counts(3),
        2,
      ),
      'fighter',
      oneLevel('fighter', 2),
      DEFAULT_RULES,
    );
    expect(totals(e)).toEqual([4, 2, 0, 0]);
    expect(e.spellcasting?.slots['1'].used).toBe(2);
  });

  it('a class that has no spellcasting yet does not count: Paladin 5 / Ranger 1 is still the Paladin table', () => {
    const e = levelUpClass(character([['paladin', 5]], counts(4, 2)), 'ranger', oneLevel('ranger', 1), DEFAULT_RULES);
    expect(totals(e)).toEqual([4, 2, 0, 0]);
  });

  it('two casting classes still share the multiclass table: Paladin 5 / Ranger 2 is caster level 3', () => {
    const e = levelUpClass(
      character(
        [
          ['paladin', 5],
          ['ranger', 1],
        ],
        counts(4, 2),
      ),
      'ranger',
      oneLevel('ranger', 2),
      DEFAULT_RULES,
    );
    expect(totals(e)).toEqual([4, 2, 0, 0]);
    const wizard = levelUpClass(character([['paladin', 5]], counts(4, 2)), 'wizard', oneLevel('wizard', 1), DEFAULT_RULES);
    expect(totals(wizard)).toEqual([4, 2, 0, 0]); // 2 + 1 = caster level 3
    const deeper = levelUpClass(
      character(
        [
          ['paladin', 4],
          ['wizard', 1],
        ],
        counts(3),
      ),
      'wizard',
      oneLevel('wizard', 2),
      DEFAULT_RULES,
    );
    expect(totals(deeper)).toEqual([4, 3, 0, 0]); // 2 + 2 = caster level 4; neither class's own table says this
  });
});
