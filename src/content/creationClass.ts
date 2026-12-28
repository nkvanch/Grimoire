// src/content/creationClass.ts
// The class and level of a character that is still being made: taking a class at the starting level the person asked for, and the
// starting level changed afterwards.
import { acquireClass, levelUpClass, resetCreationClass } from '../engine/leveling';
import { recomputeDerived } from '../engine/pipeline';
import type { CampaignRules, CharClass, ClassProgression, ContentDB, Entity, HomebrewSubclass } from '../engine/types';
import { getProgressionForClass, mergeSubclassIntoProgression } from './classes/progressions';
import { additionalEquipment, reopenEquipmentChoice } from './items/equipmentDisplay';
import { getSubclassEntryMerged } from './subclasses/subclassBrowse';

const recompute = (entity: Entity, rules: CampaignRules, db: ContentDB) =>
  recomputeDerived(entity, rules, { classDefs: db.classes, homebrewSpells: db.spells, races: db.races, items: db.items });

function levelTo(
  entity: Entity,
  cls: CharClass,
  progression: ClassProgression,
  target: number,
  rules: CampaignRules,
  db: ContentDB,
): Entity {
  let updated = entity;
  for (let level = updated.identity.level + 1; level <= target; level++)
    updated = levelUpClass(updated, cls.id, progression, rules, cls, db.classes);
  return recompute(updated, rules, db);
}

/**
 * The character without the gear of the class chosen before. While a character is made, what they carry was added by hand, or came with a
 * pick (the background's kit), or came with the class, and only the class's part goes.
 */
function withoutClassGear(draft: Entity): Entity {
  let entity = draft;
  for (const c of draft.choices) if (c.grantedAt > 0) entity = reopenEquipmentChoice(entity, c.id);
  const kept = new Set([...entity.choices.flatMap(c => c.grantedItemInstanceIds ?? []), ...additionalEquipment(entity).map(i => i.id)]);
  return { ...entity, inventory: { ...entity.inventory, carried: entity.inventory.carried.filter(i => kept.has(i.id)) } };
}

/** `cls` taken from the start, at level `target`. What a class chosen before gave is gone, and its later steps are asked again. */
export function takeClassInCreation(draft: Entity, cls: CharClass, target: number, rules: CampaignRules, db: ContentDB): Entity {
  const notes = (() => {
    try {
      return JSON.parse(draft.notes || '{}');
    } catch {
      return {};
    }
  })();
  const clean = {
    ...resetCreationClass(withoutClassGear(draft), cls.hitDie),
    notes: JSON.stringify({ ...notes, equipmentVisited: false, spellsVisited: false }),
  };
  return levelTo(acquireClass(clean, cls, rules, db.classes), cls, getProgressionForClass(cls), target, rules, db);
}

/** The levels still missing up to `target`, with those of the subclass already chosen. Every choice made so far stays. */
export function raiseCreationLevel(
  draft: Entity,
  cls: CharClass,
  target: number,
  rules: CampaignRules,
  db: ContentDB,
  homebrewSubclasses: HomebrewSubclass[],
): Entity {
  const sub = draft.identity.subclassId ? getSubclassEntryMerged(cls.id, draft.identity.subclassId, homebrewSubclasses) : null;
  const progression = getProgressionForClass(cls);
  return levelTo(draft, cls, sub ? mergeSubclassIntoProgression(progression, sub.progression) : progression, target, rules, db);
}
