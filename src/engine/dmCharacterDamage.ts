// src/engine/dmCharacterDamage.ts
// One hit, and "Kill", on whichever hit points are at risk: a beast form's or the character's own. Every screen that deals damage to a
// character uses these. A plain module, so it is tested without a screen (Jest cannot import a route file).
import { Entity, CampaignRules } from './types';
import { applyWildShapeDamage, endWildShape } from './combatWildShape';
import { applyDamage } from './combatDamage';
import { formHasHitPoints } from './formHitPoints';
import { recomputeDerived } from './pipeline';

export function dmDamageMutation(
  entity: Entity, rules: CampaignRules, amount: number, damageType?: string, isNonmagicalAttack?: boolean,
): Entity {
  return entity.wildShapeState?.active
    ? applyWildShapeDamage(entity, amount, rules, damageType, isNonmagicalAttack)
    : applyDamage(entity, amount, rules, damageType);
}

/** "Kill": the hit points at risk go to 0. A form with its own falls, and the character beneath it is unhurt. */
export function dropToZero(entity: Entity, rules: CampaignRules): Entity {
  if (formHasHitPoints(entity)) return endWildShape(entity, rules);
  const down = { ...entity, resources: { ...entity.resources, hp: { ...entity.resources.hp, current: 0 } } };
  return entity.wildShapeState?.active ? endWildShape(down, rules) : recomputeDerived(down, rules);
}
