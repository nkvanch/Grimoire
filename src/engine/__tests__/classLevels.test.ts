// A class can bring its own levels (rawProgression). The hit die is the class's: a level says it only when it is another one. The import checks
// every level, so a file with a broken one is refused with the place named.
import { getProgressionForClass } from '../../content/classes/progressions';
import { levelUpClass } from '../leveling';
import { validateClass, validateSubclass } from '../homebrewValidator';
import { makeEmptyEntity, DEFAULT_RULES } from '../defaults';
import type { CharClass } from '../types';

const cls = (levels: unknown): CharClass =>
  ({
    id: 'warden',
    name: 'Warden',
    hitDie: 10,
    features: [],
    rawProgression: { classId: 'warden', entries: levels },
  }) as unknown as CharClass;
const level = (n: number, more: object = {}) => ({ level: n, choices: [], grants: [], ...more });

describe('the levels a class brings', () => {
  it("a level that names no hit die has the class's", () => {
    const warden = cls([level(1), level(2, { hpDie: 8 }), { level: 3 }, level(4, { hpDie: 0 })]);
    let e = makeEmptyEntity('w');
    e = { ...e, identity: { ...e.identity, level: 0 } };
    for (let i = 0; i < 4; i++)
      e = levelUpClass(e, 'warden', getProgressionForClass(warden), { ...DEFAULT_RULES, hpMode: 'max' }, warden, [warden]);
    expect(e.resources.hp.maximum).toBe(10 + 8 + 10 + 10); // Constitution 10
  });

  const errors = (levels: unknown) => validateClass(cls(levels)).errors;
  it('are checked one by one', () => {
    expect(errors([level(1), level(2)])).toEqual([]);
    expect(errors([level(1), { level: 2 }, level(3, { hpDie: 0 })])).toEqual([]); // a level with nothing in it, one that names no die
    expect(errors('none')).toEqual(['rawProgression.entries: must be a list of levels']);
    expect(errors([])).toEqual(['rawProgression.entries: has no level 1']);
    expect(errors([level(1), level(2, { hpDie: 7 })])).toEqual(['level 2: the hit die must be 4, 6, 8, 10, or 12']);
    expect(errors([level(1), level(2, { hpDie: 'd8' })])).toEqual(['level 2: the hit die must be 4, 6, 8, 10, or 12']);
    expect(errors([level(1), level(1)])).toEqual(['level 1: is there twice']);
    expect(errors([level(1), level(21)])).toEqual(['rawProgression.entries[1]: the level must be a whole number from 1 to 20']);
    expect(errors([level(1), null])).toEqual(['rawProgression.entries[1]: must be a level']);
    expect(errors([level(1), level(2, { grants: {} })])).toEqual(['level 2: grants must be a list']);
    expect(errors([level(1), level(2, { choices: 'x' })])).toEqual(['level 2: choices must be a list']);
    expect(errors([level(1), level(2, { grants: [null] })])).toEqual(['level 2: grants[0] must have a kind and a value']);
    expect(errors([level(1), level(2, { grants: [{ kind: 'resource', value: { resourceId: 'x', name: 'X' } }] })])).toEqual([
      'level 2: grants[0] must say how many uses "X" has',
    ]);
    expect(errors([level(1), level(2, { grants: [{ kind: 'feature', value: { id: 'x', name: 'X', effects: [] } }] })])).toEqual([
      'level 2: grants[0] has a feature that is not complete: source: required',
    ]);
    expect(errors([level(1), level(2, { choices: [{ id: 'a' }] })])).toEqual(['level 2: choices[0] must have an id, a kind and a count']);
    expect(errors([level(1, { grants: [{ kind: 'starting_item', value: 'dagger' }] })])).toEqual([]); // an item is given by its id
  });

  it('are checked in a subclass too, which starts later', () => {
    const order = (entries: unknown) => validateSubclass({ id: 'order', name: 'Order', classId: 'warden', entries }).errors;
    expect(order([level(3), level(7)])).toEqual([]);
    expect(order([level(3), level(3)])).toEqual(['level 3: is there twice']);
    expect(order([level(3), level(7, { grants: [{ kind: 'resource', value: { resourceId: 'x', name: 'X' } }] })])).toEqual([
      'level 7: grants[0] must say how many uses "X" has',
    ]);
  });
});
