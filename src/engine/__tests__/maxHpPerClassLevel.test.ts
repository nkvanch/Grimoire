// A per-level HP bonus counts the levels in the class the feature comes from (Draconic Resilience: per Sorcerer level),
// and the character's total level only when it comes from elsewhere (Dwarven Toughness).
import { makeEmptyEntity, DEFAULT_RULES } from '../defaults';
import { recomputeDerived } from '../pipeline';
import { foldKnownBonuses } from '../derivedStats';
import { ActiveEffect, Entity, Feature, FeatureSource, asClassId, asSubclassId } from '../types';

function perLevelHp(id: string, source: FeatureSource): Feature {
  return {
    id,
    name: id,
    description: '',
    source,
    level: 1,
    actions: [],
    choices: [],
    passive: true,
    effects: [{ type: 'stat_modifier', target: 'max_hp', operation: 'add', value: 0, addPerLevel: 1, condition: null }],
  };
}

function fighter5Sorcerer1(features: Feature[]): Entity {
  const e = makeEmptyEntity('t');
  return {
    ...e,
    features: features as Entity['features'],
    identity: {
      ...e.identity,
      level: 6,
      classId: 'fighter',
      classes: [
        { classId: asClassId('fighter'), subclassId: null, level: 5 },
        { classId: asClassId('sorcerer'), subclassId: asSubclassId('draconic_bloodline'), level: 1 },
      ],
    },
  };
}

const bonus = (e: Entity): number =>
  foldKnownBonuses(
    e.features.flatMap(f => f.effects.map((effect): ActiveEffect => ({ effect, sourceName: f.name, sourceId: f.id, appliedAt: 1 }))),
    e,
  ).reduce((n, ae) => n + (ae.effect.value as number), 0);

describe('addPerLevel counts the right level', () => {
  it('a subclass feature counts that class only', () => {
    expect(bonus(fighter5Sorcerer1([perLevelHp('draconic_resilience', { kind: 'subclass', refId: 'draconic_bloodline' })]))).toBe(1);
  });
  it('a class feature counts that class only', () => {
    expect(bonus(fighter5Sorcerer1([perLevelHp('x', { kind: 'class', refId: 'sorcerer' })]))).toBe(1);
  });
  it('a race feature counts the total level', () => {
    expect(bonus(fighter5Sorcerer1([perLevelHp('dwarven_toughness', { kind: 'race', refId: 'hill_dwarf' })]))).toBe(6);
  });
});

describe('a character saved before the per-level HP effects existed', () => {
  it('gets the HP from its old copy of Dwarven Toughness (the copy has no effects)', () => {
    const e = makeEmptyEntity('t');
    const old: Feature = { ...perLevelHp('dwarven_toughness', { kind: 'race', refId: 'hill_dwarf' }), level: null, effects: [] };
    const saved: Entity = {
      ...e,
      features: [{ ...old, isActive: true }] as Entity['features'],
      identity: { ...e.identity, level: 3 },
      resources: { ...e.resources, hp: { current: 20, maximum: 20, temp: 0 } },
    };
    expect(recomputeDerived(saved, DEFAULT_RULES).resources.hp).toMatchObject({ maximum: 23, bonusApplied: 3 });
  });
});
