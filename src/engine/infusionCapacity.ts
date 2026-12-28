// ============================================================================
// FILE: src/engine/infusionCapacity.ts
// How many items a character can have infused at once: the infusion table by the level of the class that infuses (not character
// level, read from the class's own record), plus any bonus an active feature gives through a `stat_modifier` on target 'infusion_capacity' (a feat that adds two).
// A character with no levels in such a class and no bonus has none.
// ============================================================================
import type { CharClass, Entity } from './types';
import { officialClasses } from '../content/runtimeRules';
import { infuserOf } from './infusionLevel';
import { collectAllEffects } from './pipeline';

export const INFUSION_CAPACITY_TARGET = 'infusion_capacity';

export function infusionCapacity(entity: Entity, classDefs: readonly CharClass[] = officialClasses()): number {
  const base = infuserOf(entity, classDefs)?.items ?? 0;
  let bonus = 0;
  for (const ae of collectAllEffects(entity)) {
    const fx = ae.effect;
    if (fx.target === INFUSION_CAPACITY_TARGET && fx.operation === 'add' && typeof fx.value === 'number') bonus += fx.value;
  }
  return Math.max(0, base + bonus);
}
