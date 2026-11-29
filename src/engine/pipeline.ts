// ============================================================================
// FILE: src/engine/pipeline.ts
// recomputeDerived() is pure and cheap — call it after every mutation. It is the derived stats (derivedStats.ts)
// plus the action cards (actionCards.ts); everything else this module exports comes from derivedStats.ts.
// ============================================================================
import { Entity, CampaignRules } from './types';
import { recomputeStats } from './derivedStats';
import { generateAllActionCards } from './actionCards';
import { CardGenOptions } from './actionCardLayers';
import { withPinned, withPinnedList } from '../content/pinnedOverlay';

export * from './derivedStats';
export * from './abilityMath';
export * from './collectEffects';
export * from './weaponAttackBonuses';
export * from './skillsAndSaves';

export function recomputeDerived(
  entity: Entity, rules: CampaignRules,
  content: Pick<CardGenOptions, 'classDefs' | 'homebrewSpells' | 'races' | 'items'> = {},
): Entity {
  // a pinned character is worked out from the versions it was pinned with (content/pinnedOverlay.ts): every lookup inside sees them
  return withPinned(entity, () => {
    const kept = {
      ...content,
      ...(content.classDefs ? { classDefs: withPinnedList('class', content.classDefs) } : {}),
      ...(content.races ? { races: withPinnedList('race', content.races) } : {}),
      ...(content.items ? { items: withPinnedList('item', content.items) } : {}),
      ...(content.homebrewSpells ? { homebrewSpells: withPinnedList('spell', content.homebrewSpells) } : {}),
    } as typeof content;
    const withDerived = recomputeStats(entity, rules, kept);
    return { ...withDerived, actionCards: generateAllActionCards(withDerived, rules, kept) };
  });
}
