// ============================================================================
// FILE: src/engine/knownInfusions.ts
// The infusions a character knows: the one list every screen and printed copy reads, and learning, giving up and swapping them.
// Which item carries one is kept by inventory.ts (applyItemInfusion); how many items at once is infusionCapacity.ts.
// ============================================================================
import { infusions } from '../content/runtimeRules';
import { infusionCapacity } from './infusionCapacity';
import { infusionLevel } from './infusionLevel';
import { asksForDamageType, CHOOSE_DAMAGE_TYPE } from './infusionRules';
import { applyItemInfusion, removeItemInfusion } from './inventory';
import { recomputeDerived } from './pipeline';
import type { CampaignRules, ChoiceState, Entity, Feature, ItemInstance } from './types';

export type KnownInfusion = {
  id: string;
  name: string;
  description: string;
  minLevel: number;
  itemType: string;
  /** What it adds to its item; null when the table plays it from its text. */
  feature: Feature | null;
  /** Made by a person or brought by a pack. */
  homebrew?: true;
  /** The app counts its effect on the item. */
  applied: boolean;
  /** The owned item it is on. */
  on: ItemInstance | null;
};

export function knownInfusions(entity: Entity): KnownInfusion[] {
  const known = entity.knownInfusionIds ?? [];
  if (known.length === 0) return [];
  const records = new Map(infusions().map(i => [i.id, i]));
  const owned = [...entity.inventory.equipped, ...entity.inventory.carried];
  return known.map(id => {
    const record = records.get(id) ?? { id, name: id, description: '', minLevel: 0, itemType: '', feature: null }; // its pack is not installed
    return { ...record, applied: !!record.feature, on: owned.find(i => i.infusedWith === id) ?? null };
  });
}

/** Those the character could learn now: of its level, and not known yet. */
export function learnableInfusions(entity: Entity) {
  const level = infusionLevel(entity);
  const known = entity.knownInfusionIds ?? [];
  return infusions().filter(i => i.minLevel <= level && !known.includes(i.id));
}

const taught = (c: ChoiceState): boolean => c.resolved && c.definition.kind === 'infusion';

/** How many infusions the character's levels and feats have taught. */
export const infusionLimit = (entity: Entity): number => entity.choices.filter(taught).reduce((n, c) => n + c.definition.count, 0);

/**
 * Puts a known infusion on one owned item, within its level and the number of items the character can have infused at once. Each is on
 * one item at a time. One that guards against a damage type needs to be told which.
 */
export function infuseItem(entity: Entity, itemId: string, infusionId: string, damageType?: string, instanceId?: string): Entity {
  const infusion = infusions().find(i => i.id === infusionId);
  if (!infusion || !entity.knownInfusionIds?.includes(infusionId) || infusion.minLevel > infusionLevel(entity)) return entity;
  const infused = [...entity.inventory.equipped, ...entity.inventory.carried].filter(i => i.infusedWith);
  if (infused.length >= infusionCapacity(entity) || infused.some(i => i.infusedWith === infusionId)) return entity;
  let feature = infusion.feature;
  if (feature && asksForDamageType(feature)) {
    if (!damageType) return entity;
    const effects = feature.effects.map(e => (e.target === CHOOSE_DAMAGE_TYPE ? { ...e, target: damageType } : e));
    feature = { ...feature, effects };
  }
  return applyItemInfusion(entity, itemId, infusionId, feature, instanceId);
}

function offItsItem(entity: Entity, id: string): Entity {
  return [...entity.inventory.equipped, ...entity.inventory.carried]
    .filter(i => i.infusedWith === id)
    .reduce((e, i) => removeItemInfusion(e, i.itemId, i.id), entity);
}

/** Learns one more. It fills the place a forgotten one left in the choice that taught it; past the limit it is known without one. */
export function learnInfusion(entity: Entity, id: string, rules: CampaignRules): Entity {
  if (!learnableInfusions(entity).some(i => i.id === id)) return entity;
  const open = entity.choices.find(c => taught(c) && c.selections.length < c.definition.count);
  return recomputeDerived(
    {
      ...entity,
      knownInfusionIds: [...(entity.knownInfusionIds ?? []), id],
      choices: entity.choices.map(c => (c === open ? { ...c, selections: [...c.selections, id] } : c)),
    },
    rules,
  );
}

/** Gives one up. It comes off the item that carries it. */
export function forgetInfusion(entity: Entity, id: string, rules: CampaignRules): Entity {
  if (!entity.knownInfusionIds?.includes(id)) return entity;
  return recomputeDerived(
    {
      ...offItsItem(entity, id),
      knownInfusionIds: entity.knownInfusionIds.filter(k => k !== id),
      choices: entity.choices.map(c => (taught(c) ? { ...c, selections: c.selections.filter(s => s !== id) } : c)),
    },
    rules,
  );
}

/**
 * Gives up one learned infusion for another (allowed when a level is gained; the app does not track when, like its other swaps).
 * The choice that taught the old one records the new one, and the old one comes off any item that carries it.
 */
export function swapInfusion(entity: Entity, oldId: string, newId: string, rules: CampaignRules): Entity {
  const known = entity.knownInfusionIds ?? [];
  if (!known.includes(oldId) || known.includes(newId)) return entity;
  const swap = (ids: string[]) => ids.map(id => (id === oldId ? newId : id));
  return recomputeDerived(
    {
      ...offItsItem(entity, oldId),
      knownInfusionIds: swap(known),
      choices: entity.choices.map(c => (c.definition.kind === 'infusion' ? { ...c, selections: swap(c.selections) } : c)),
    },
    rules,
  );
}
