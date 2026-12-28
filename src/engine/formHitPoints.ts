// The hit points that damage and healing reach. A 2014 beast form has its own, and the character's wait untouched beneath it. A 2024
// form keeps the character's own hit points; its state then says so with `beastHpMax` 0.
import type { Entity } from './types';

/** True while the form's own hit points take the damage. */
export const formHasHitPoints = (entity: Entity): boolean => !!entity.wildShapeState?.active && entity.wildShapeState.beastHpMax > 0;

export function hitPointsAtRisk(entity: Entity): { current: number; maximum: number; ofForm: boolean } {
  const form = entity.wildShapeState;
  return form && formHasHitPoints(entity)
    ? { current: form.beastHp, maximum: form.beastHpMax, ofForm: true }
    : { current: entity.resources.hp.current, maximum: entity.resources.hp.maximum, ofForm: false };
}
