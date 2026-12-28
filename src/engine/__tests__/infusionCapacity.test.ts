// Infusion capacity follows the levels of the class that infuses and accepts a feature's bonus (the creator audit's Infusion Adept finding).
import { makeEmptyEntity, DEFAULT_RULES } from '../defaults';
import { recomputeDerived } from '../pipeline';
import { infusionCapacity } from '../infusionCapacity';
import { asClassId } from '../types';
import type { CharClass, Entity, Feature } from '../types';

// a class that infuses, by the table in its own record
const infusing = [{ id: 'gearwright', infusedItemsByLevel: [0, 2, 2, 2, 2, 3, 3, 3, 3, 4, 4, 4, 4, 5, 5, 5, 5, 6, 6, 6] }] as unknown as CharClass[];

const bonus = (n: number): Feature & { isActive: boolean } => ({
  id: 'adept', name: 'Adept', description: '', source: { kind: 'feat', refId: 'adept' }, level: null, passive: true, actions: [], choices: [],
  effects: [{ type: 'stat_modifier', target: 'infusion_capacity', operation: 'add', value: n, condition: null }], isActive: true,
} as never);
const character = (classes: { id: string; level: number }[], features: Feature[] = []): Entity => {
  const e = makeEmptyEntity('i');
  const total = classes.reduce((s, c) => s + c.level, 0);
  return recomputeDerived({
    ...e, identity: { ...e.identity, level: total, classId: classes[0].id, classes: classes.map(c => ({ classId: asClassId(c.id), subclassId: null, level: c.level })) },
    features: features as never,
  }, DEFAULT_RULES);
};

describe('infusion capacity', () => {
  it('follows the table of the class by its level', () => {
    expect(infusionCapacity(character([{ id: 'gearwright', level: 1 }]), infusing)).toBe(0);
    expect(infusionCapacity(character([{ id: 'gearwright', level: 2 }]), infusing)).toBe(2);
    expect(infusionCapacity(character([{ id: 'gearwright', level: 6 }]), infusing)).toBe(3);
    expect(infusionCapacity(character([{ id: 'gearwright', level: 18 }]), infusing)).toBe(6);
  });
  it('uses the levels of that class, not character level, in a multiclass', () => {
    expect(infusionCapacity(character([{ id: 'fighter', level: 8 }, { id: 'gearwright', level: 2 }]), infusing)).toBe(2);
  });
  it('a character with no levels in it has none', () => {
    expect(infusionCapacity(character([{ id: 'fighter', level: 10 }]), infusing)).toBe(0);
  });
  it('a bonus adds to an existing capacity', () => {
    expect(infusionCapacity(character([{ id: 'gearwright', level: 6 }], [bonus(2)]), infusing)).toBe(5);
  });
  it('a bonus creates a capacity where there was none', () => {
    expect(infusionCapacity(character([{ id: 'fighter', level: 4 }], [bonus(2)]), infusing)).toBe(2);
  });
});
