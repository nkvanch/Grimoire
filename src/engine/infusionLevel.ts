// The level an infusion is measured by: that of the class that infuses, by the table in the class's own record.
import { classTableNumber, officialClasses } from '../content/runtimeRules';
import { isInfusionFeature } from './infusionRules';
import { getClassLevels } from './multiclass';
import type { CharClass, Effect, Entity, Feature } from './types';

/** The class that infuses: its level, and how many items it can have infused. */
export const infuserOf = (entity: Entity, classDefs: readonly CharClass[] = officialClasses()) =>
  getClassLevels(entity).flatMap(c => {
    const items = classTableNumber('infusedItemsByLevel', c, classDefs);
    return items === undefined ? [] : [{ level: c.level, items }];
  })[0];

/** The level an infusion's own level is compared with: that of the class that infuses, or the character's when a feat taught it. */
export const infusionLevel = (entity: Entity, classDefs: readonly CharClass[] = officialClasses()): number =>
  infuserOf(entity, classDefs)?.level ?? entity.identity.level;

/** Whether an item's effect has reached the level it starts at: an infusion's by the class that infuses, any other by the character. */
export const itemEffectReached = (effect: Effect, feature: Feature, entity: Entity): boolean =>
  !effect.minLevel || (isInfusionFeature(feature) ? infusionLevel(entity) : entity.identity.level) >= effect.minLevel;
