// A character whose feature carries a list-valued effect (a spell_list:<class> effect adds spells) must validate, not be quarantined on load.
import { makeEmptyEntity, DEFAULT_RULES } from '../defaults';
import { recomputeDerived } from '../pipeline';
import { validateEntityShape } from '../homebrewValidator';
import type { Entity, Feature } from '../types';

const withEffectValue = (value: unknown): Entity => {
  const e = makeEmptyEntity('list');
  const f = {
    id: 'expanded', name: 'Expanded Spell List', description: '', source: { kind: 'subclass', refId: 'x' }, level: 1,
    effects: [{ type: 'stat_modifier', target: 'spell_list:warlock', operation: 'add', value, condition: null }],
    actions: [], choices: [], passive: true, isActive: true,
  } as unknown as Feature;
  return recomputeDerived({ ...e, features: [f as never] }, DEFAULT_RULES);
};

describe('list-valued effects', () => {
  it('a list of spell ids validates', () => {
    expect(validateEntityShape(withEffectValue(['burning_hands', 'fireball'])).valid).toBe(true);
  });
  it('an empty list validates', () => {
    expect(validateEntityShape(withEffectValue([])).valid).toBe(true);
  });
  it('a list of anything else, or an object, is still refused', () => {
    expect(validateEntityShape(withEffectValue([1, 2])).valid).toBe(false);
    expect(validateEntityShape(withEffectValue({ ids: ['a'] })).valid).toBe(false);
  });
});
