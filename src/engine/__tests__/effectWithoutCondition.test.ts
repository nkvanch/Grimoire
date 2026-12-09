// An imported character can carry an effect with no `condition` field at all (the import check lets it through). That is the same
// as "no condition": the effect applies, and working out the character must not throw (audit 2026-12-08, finding 1).
import { makeEmptyEntity, DEFAULT_RULES } from '../defaults';
import { recomputeDerived } from '../pipeline';
import type { Entity } from '../types';

const acBonus = { type: 'stat_modifier', target: 'ac', operation: 'add', value: 1 }; // no `condition` key
const feature = {
  id: 'imported',
  name: 'Imported',
  description: '',
  source: { kind: 'feat', refId: 'imported' },
  level: null,
  passive: true,
  actions: [],
  choices: [],
  effects: [acBonus],
  isActive: true,
};

describe('an effect with no condition field', () => {
  it('on a feature: applies like an effect with condition null', () => {
    const plain = recomputeDerived(makeEmptyEntity('e'), DEFAULT_RULES);
    const withFeature = { ...makeEmptyEntity('e'), features: [feature] } as unknown as Entity;
    expect(recomputeDerived(withFeature, DEFAULT_RULES).derived.ac).toBe(plain.derived.ac + 1);
  });

  it('on a worn item: applies like an effect with condition null', () => {
    const base = makeEmptyEntity('e');
    const plain = recomputeDerived(base, DEFAULT_RULES);
    const ring = { itemId: 'imported-ring', id: 'ring-1', quantity: 1, equipped: true, attuned: true, features: [feature] };
    const withItem = { ...base, inventory: { ...base.inventory, equipped: [ring] } } as unknown as Entity;
    expect(recomputeDerived(withItem, DEFAULT_RULES).derived.ac).toBe(plain.derived.ac + 1);
  });
});
