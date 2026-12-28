// The ability scores a race, subrace or background lets the player raise: what each pick gets, and the feature that raises them.
import { applyStatModifiers } from './derivedStats';
import { collectAllEffects } from './collectEffects';
import type { Ability, CampaignRules, Entity, FeatureInstance, Race } from './types';

type FlexibleAsi = NonNullable<Race['flexibleAsi']>;

/** What the pick made at `index` gets when `count` are made: +1 to each of three, +1 to each of two, or +2 and +1. */
export function flexibleAsiAmount(mode: FlexibleAsi['mode'], count: number, index: number): number {
  if (mode.kind === 'two_distinct_plus_one' || (mode.kind === 'two_one_or_three_one' && count === 3)) return 1;
  return index === 0 ? 2 : 1;
}

/** The feature that raises the picked abilities, each no higher than the table's cap allows from the score it has now (ABILITY-CAP-1). */
export function flexibleAsiFeature(
  entity: Entity,
  source: { kind: 'race' | 'background'; refId: string },
  asi: FlexibleAsi,
  picks: Ability[],
  rules: CampaignRules,
): FeatureInstance {
  const cap = rules.maxAbilityScore ?? Infinity;
  const now = applyStatModifiers(entity.stats, collectAllEffects(entity));
  return {
    id: `${source.refId}_flexible_asi`,
    name: 'Ability Score Increase',
    description: asi.prompt,
    source,
    level: null,
    actions: [],
    choices: [],
    passive: true,
    effects: picks.map((ability, index) => ({
      type: 'stat_modifier' as const,
      target: ability,
      operation: 'add' as const,
      value: Math.min(flexibleAsiAmount(asi.mode, picks.length, index), Math.max(0, cap - now[ability])),
      condition: null,
    })),
    isActive: true,
  };
}
